/**
 * 図面データ v3（kind: 'trace'）：元図トレース。
 * 元図（PDF）の線・文字・手書きを「下敷き」としてそのまま持ち、電気の器具だけを図の上で動かす・足す・消す・直す。
 * 壁・建具・寸法は下敷きなので直せない（直すなら元図から起こし直す）。
 *
 * 位置はページ左上を原点にした mm（元図の縮尺で 1pt＝1/ptPerMm mm）。北が上。
 * 器具は変わらない id で指す（配列の番号は、足した行の届く順でずれるので使わない）。
 * 実測（上書き）の path：
 *   t.<id>.x / t.<id>.y  器具の位置（mm）
 *   t.<id>.lab           図に出す文字（「2E」「TV2」など）
 *   t.<id>.n             器具の名前（空は受け付けない）
 *   t.<id>.k             器具の種類（'-' で削除。値なしの行で元に戻る）
 *   t.<id>.g             結線のグループ（英字）
 *   t+.<id>              器具を足す（器具そのものを JSON で。id は足すときに作る）
 */
import type { Check } from './checks';

export type TKind = 'sw' | 'light' | 'dl' | 'fan' | 'out' | 'ac' | 'acu' | 'tv' | 'tel' | 'ih' | 'rail' | 'emp';
export interface TElec {
  id: string;
  k: TKind; n: string;
  x: number; y: number;              // 位置（mm）
  side: 'N' | 'S' | 'E' | 'W' | 'C' | 'X';   // 付く壁の向き（C＝天井、X＝外）
  g?: string; cnt?: number; way?: string; lab?: string; q?: string; u?: boolean;
  cf?: boolean;                      // スイッチの連数・3路が回答で確定（「推定」を外す）
  y2?: number;                       // レールの終わり（mm）
  tx?: number; ty?: number;          // 元図の赤印の位置（mm）。ずらしたら点と細線で示す
  lx?: number; ly?: number;          // 図の文字の位置（記号からのずれ・mm）
  off?: boolean;                     // 消した
  added?: boolean;                   // 画面で足した
}
/** 下敷きの線：d＝パス、f＝塗り、fo＝塗りの不透明度、fr＝evenodd、s＝線の色、sw＝線の太さ、sd＝破線 */
export interface TPath { d: string; f?: string; fo?: number; fr?: 1; s?: string; sw?: number; sd?: string }
/** 下敷きの文字：t＝文字、z＝大きさ、c＝色、b＝太字、r＝回転（度）、l＝文字の幅（pt） */
export interface TText { t: string; x: number; y: number; z: number; c?: string; b?: 1; r?: number; l?: number }
export interface TImage { href: string; x: number; y: number; w: number; h: number; layer: 'dark' | 'wires' }
export interface TraceModel {
  kind: 'trace';
  project: string;
  source: string;
  assumptions: string[];
  page: { w: number; h: number };    // ページの大きさ（pt）
  ptPerMm: number;                   // 元図の縮尺（pt / mm）
  view?: { x: number; y: number; w: number; h: number };   // 画面に出す範囲（pt）。無ければページ全体
  /** 下敷き：元図から写した線と文字（pt）と、手書き・結線の画像（PNG）。HTML・SVG の文字列は持たない */
  underlay: { paths: TPath[]; texts: TText[]; images: TImage[] };
  elec: TElec[];
  notes?: { t: string; x: number; y: number; why: string; c: string }[];   // 手書きの文字の転記（pt）
  extraQ?: string[];
}
export type Overrides = Record<string, number | string>;

export const T_NAME: Record<TKind, string> = {
  sw: 'スイッチ', light: '照明', dl: 'ダウンライト', fan: '換気扇', out: 'コンセント', ac: 'エアコン用コンセント',
  acu: 'エアコン（本体）', tv: 'TV端子', tel: 'TEL端子', ih: 'インターホン', rail: 'ライティングレール', emp: '空配管',
};
const STR = new Set(['lab', 'n', 'k', 'g']);
const NUM = new Set(['x', 'y']);
export const isTrace = (m: unknown): m is TraceModel => (m as TraceModel)?.kind === 'trace';
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isKind = (v: unknown): v is TKind => typeof v === 'string' && Object.prototype.hasOwnProperty.call(T_NAME, v);
const SIDES = new Set(['N', 'S', 'E', 'W', 'C', 'X']);
const ID = /^[A-Za-z0-9_-]{1,40}$/;
export const MAXCNT = 6;
/** 位置（mm）として受け付ける範囲：±100m。外れた値は捨てる（図の外へ飛んでつまめなくなるのを防ぐ） */
const inRange = (v: unknown): v is number => fin(v) && Math.abs(v) <= 100000;

/** 足す器具の id（時刻＋乱数。端末をまたいでもぶつからない） */
export function newId(): string {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().replace(/-/g, '').slice(0, 10) : Math.random().toString(36).slice(2, 12);
  return `a${Date.now().toString(36)}${r}`;
}

/** 器具1つの形を確かめ、使う項目だけを残す（壊れた・悪意のある行は null） */
export function cleanElec(o: unknown): TElec | null {
  const e = o as Record<string, unknown>;
  if (!e || typeof e !== 'object') return null;
  if (typeof e.id !== 'string' || !ID.test(e.id) || !isKind(e.k) || typeof e.n !== 'string' || !e.n.trim() || !inRange(e.x) || !inRange(e.y)) return null;
  if (e.cnt != null && !(Number.isInteger(e.cnt) && (e.cnt as number) >= 1 && (e.cnt as number) <= MAXCNT)) return null;   // 連数は 1〜6 の整数だけ（巨大な数で描画が固まらないように）
  const out: TElec = { id: e.id, k: e.k, n: e.n.slice(0, 200), x: e.x, y: e.y, side: SIDES.has(e.side as string) ? (e.side as TElec['side']) : 'C' };
  for (const f of ['g', 'lab', 'q', 'way'] as const) if (typeof e[f] === 'string') out[f] = (e[f] as string).slice(0, 200);
  for (const f of ['cnt', 'y2', 'tx', 'ty', 'lx', 'ly'] as const) if (inRange(e[f])) out[f] = e[f] as number;
  if (e.u === true) out.u = true;
  if (e.cf === true) out.cf = true;
  if (e.added === true) out.added = true;
  return out;
}

const COLOR = /^(#[0-9a-fA-F]{3,8}|none)$/;
const PATHD = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+eE-]*$/;
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
/** 図面データ（元図トレース）を確かめる。貼り付け・読み込みの両方で使う。問題が無ければ null、あれば理由 */
export function validateTrace(m: unknown): string | null {
  const t = m as TraceModel;
  if (!isTrace(t)) return '元図トレースではない';
  const strs = (a: unknown) => Array.isArray(a) && a.every((x) => typeof x === 'string');
  if (typeof t.project !== 'string' || typeof t.source !== 'string' || !strs(t.assumptions)) return '名前・出典・起こし方がない（文字の配列）';
  if (t.extraQ != null && !strs(t.extraQ)) return '要確認は文字の配列';
  if (!t.page || !fin(t.page.w) || !fin(t.page.h) || t.page.w <= 0 || t.page.h <= 0 || !fin(t.ptPerMm) || t.ptPerMm <= 0) return 'ページの大きさ・縮尺がない';
  if (t.view && (![t.view.x, t.view.y, t.view.w, t.view.h].every(fin) || t.view.w <= 0 || t.view.h <= 0)) return '表示範囲がおかしい';
  const u = t.underlay;
  if (!u || !Array.isArray(u.paths) || !Array.isArray(u.texts) || !Array.isArray(u.images)) return '下敷きがない（線・文字・画像の配列）';
  for (const p of u.paths) {
    if (!p || typeof p.d !== 'string' || !PATHD.test(p.d)) return '下敷きの線に使えない文字がある';
    if ((p.f != null && !COLOR.test(p.f)) || (p.s != null && !COLOR.test(p.s))) return '下敷きの色がおかしい';
    if (p.sd != null && !/^[0-9.,\s]*$/.test(p.sd)) return '下敷きの破線がおかしい';
    if ((p.sw != null && !fin(p.sw)) || (p.fo != null && !fin(p.fo))) return '下敷きの線の太さがおかしい';
  }
  for (const x of u.texts) {
    if (!x || typeof x.t !== 'string' || !fin(x.x) || !fin(x.y) || !fin(x.z)) return '下敷きの文字がおかしい';
    if (x.c != null && !COLOR.test(x.c)) return '下敷きの文字の色がおかしい';
    if ((x.r != null && !fin(x.r)) || (x.l != null && !fin(x.l))) return '下敷きの文字の向き・幅がおかしい';
  }
  for (const im of u.images) {
    if (!im || typeof im.href !== 'string' || !PNG.test(im.href)) return '下敷きの画像は PNG（data:image/png;base64）だけ';
    if (![im.x, im.y, im.w, im.h].every(fin)) return '下敷きの画像の位置がおかしい';
  }
  if (!Array.isArray(t.elec)) return '器具の一覧がない';
  const ids = new Set<string>();
  for (const e of t.elec) {
    if (!cleanElec(e)) return `器具の形がおかしい（${String((e as TElec)?.n || (e as TElec)?.id || `${t.elec.indexOf(e) + 1}番目`)}）`;
    if (ids.has(e.id)) return `器具の id が重なっている（${e.id}）`;
    ids.add(e.id);
  }
  if (t.notes != null && !Array.isArray(t.notes)) return '転記がおかしい';
  for (const n of t.notes ?? []) if (!n || typeof n.t !== 'string' || !fin(n.x) || !fin(n.y) || (n.why != null && typeof n.why !== 'string') || (n.c != null && !COLOR.test(n.c))) return '転記の文字がおかしい';
  return null;
}

/** 足した器具（t+.<id>）を、id を key に合わせて取り出す */
function addedOf(ov: Overrides): TElec[] {
  const out: TElec[] = [];
  for (const key of Object.keys(ov).filter((x) => x.startsWith('t+.')).sort()) {
    try {
      const e = cleanElec({ ...JSON.parse(String(ov[key])), id: key.slice(3), added: true });
      if (e) out.push(e);
    } catch { /* 壊れた行は無視 */ }
  }
  return out;
}

export function applyT(base: TraceModel, ov: Overrides): TraceModel {
  const S = clone(base);
  const have = new Set(S.elec.map((e) => e.id));
  for (const e of addedOf(ov)) if (!have.has(e.id)) { S.elec.push(e); have.add(e.id); }
  const byId = new Map(S.elec.map((e) => [e.id, e]));
  for (const [path, v] of Object.entries(ov)) {
    const p = path.split('.');
    if (p[0] !== 't' || p.length !== 3 || v == null) continue;
    const e = byId.get(p[1]);
    if (!e) continue;
    const f = p[2];
    if (f === 'k') { if (v === '-') e.off = true; else if (isKind(v)) e.k = v; continue; }
    if (f === 'n') { const s = String(v).trim(); if (s) e.n = s.slice(0, 200); continue; }
    if (STR.has(f)) { (e as unknown as Record<string, string>)[f] = String(v).slice(0, 40); continue; }   // 図の文字・結線の英字（名前は上で 200 字）
    if (NUM.has(f)) { if (typeof v === 'string' && !v.trim()) continue; const n = Number(v); if (inRange(n)) e[f as 'x' | 'y'] = n; }
  }
  return S;
}

/** 図面どおりの値：元の器具は図面から、足した器具は足したときの値から */
function planBase(base: TraceModel, ov: Overrides | undefined, id: string): TElec | undefined {
  return base.elec.find((e) => e.id === id) ?? (ov ? addedOf(ov).find((e) => e.id === id) : undefined);
}
export function planValueT(base: TraceModel, path: string, ov?: Overrides): number | string | null {
  if (path.startsWith('t+.')) return null;
  const p = path.split('.');
  if (p[0] !== 't') return null;
  const e = planBase(base, ov, p[1]) as unknown as Record<string, number | string> | undefined;
  return (e?.[p[2]] ?? null) as number | string | null;
}

/** いまの値（S は上書きを当てたもの） */
export function currentT(S: TraceModel, path: string): number | string | null {
  if (path.startsWith('t+.')) { const e = S.elec.find((x) => x.id === path.slice(3) && x.added); return e ? JSON.stringify(e) : null; }
  const p = path.split('.');
  const e = S.elec.find((x) => x.id === p[1]);
  if (!e) return null;
  if (p[2] === 'k' && e.off) return '-';
  return ((e as unknown as Record<string, number | string>)[p[2]] ?? null) as number | string | null;
}

/** 文字で入れる path か（図の文字・名前・結線の英字） */
export const isTextT = (path: string) => /^t\.[A-Za-z0-9_-]+\.(lab|n|g)$/.test(path);

export function pathLabelT(S: TraceModel, path: string): string {
  if (path.startsWith('t+.')) return '器具を足した';
  const p = path.split('.');
  const e = S.elec.find((x) => x.id === p[1]);
  const K: Record<string, string> = { x: '位置（東西）', y: '位置（南北）', lab: '図の文字', n: '名前', k: '種類', g: '結線のグループ' };
  return `${e?.n ?? '器具'} ${K[p[2]] ?? p[2]}`;
}

export function choicesT(path: string): { v: string; l: string }[] | null {
  const p = path.split('.');
  if (p[0] === 't' && p[2] === 'k') return [...Object.entries(T_NAME).map(([v, l]) => ({ v, l })), { v: '-', l: '（この器具を消す）' }];
  return null;
}

export function showT(S: TraceModel, path: string, v: number | string | null): string {
  if (v == null) return '未';
  if (path.startsWith('t+.')) { try { return `＋${(JSON.parse(String(v)) as TElec).n}`; } catch { return '＋'; } }
  const p = path.split('.');
  if (p[2] === 'k') return v === '-' ? '削除' : T_NAME[v as TKind] ?? String(v);
  if (p[2] === 'x' || p[2] === 'y') return `${Math.round(Number(v))}mm`;
  return String(v);
}

export function rowsT(S: TraceModel): { group: string; paths: string[] }[] {
  const g = new Map<string, string[]>();
  const off: string[] = [];
  for (const e of S.elec) {
    if (e.off) { off.push(`t.${e.id}.k`); continue; }
    const key = T_NAME[e.k] ?? e.k;
    g.set(key, [...(g.get(key) ?? []), `t.${e.id}.lab`, `t.${e.id}.n`, `t.${e.id}.x`, `t.${e.id}.y`]);
  }
  const out = [...g].map(([group, paths]) => ({ group: `電気：${group}`, paths }));
  if (off.length) out.push({ group: '電気：消した器具（種類を選び直すと戻る）', paths: off });
  return out;
}

/** 判定：元図から読み切れない所（要確認）と、推定で置いた所を出す。数は器具の種類ごとに */
export function checksT(S: TraceModel): Check[] {
  const A: Check[] = [];
  const E = S.elec.filter((e) => !e.off);
  for (const e of E) {
    if (e.q) A.push({ lv: 'wa', t: `${e.n}`, val: e.q, fix: '元図を書いた人・すけまんに確認（質疑資料）', zone: '' });
    if (e.u) A.push({ lv: 'wa', t: `${e.n}：元図の丸が不明瞭`, val: '線の終わりを照明と推定', fix: '照明でよいか確認', zone: '' });
    if (e.k === 'sw' && !e.cf && ((e.cnt ?? 1) > 1 || e.way)) A.push({ lv: 'wa', t: `${e.n}：連数・3路は推定`, val: `${(e.cnt ?? 1) > 1 ? `${e.cnt}連` : '片切'}${e.way ? '・3路' : ''}`, fix: '元図に書いていない。確認する', zone: '' });
  }
  const cnt = new Map<string, number>();
  for (const e of E) cnt.set(T_NAME[e.k] ?? e.k, (cnt.get(T_NAME[e.k] ?? e.k) ?? 0) + 1);
  for (const [k, n] of cnt) A.push({ lv: 'ok', t: `${k}の数`, val: `${n}`, fix: '', zone: '' });
  for (const q of S.extraQ ?? []) A.push({ lv: 'wa', t: '要確認', val: q, fix: '', zone: '' });
  return A;
}
