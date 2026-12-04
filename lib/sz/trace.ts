/**
 * 図面データ v3（kind: 'trace'）：元図トレース。
 * 元図（PDF）の線・文字・手書きを「下敷き」としてそのまま持ち、電気の器具だけを図の上で動かす・足す・消す・直す。
 * 壁・建具・寸法は下敷きなので直せない（直すなら元図から起こし直す）。
 *
 * 位置はページ左上を原点にした mm（元図の縮尺で 1pt＝1/ptPerMm mm）。北が上。
 * 実測（上書き）の path：
 *   t.<i>.x / t.<i>.y   器具の位置（mm）
 *   t.<i>.lab           図に出す文字（「2E」「TV2」など）
 *   t.<i>.n             器具の名前
 *   t.<i>.k             器具の種類（'-' で削除）
 *   t.<i>.g             結線のグループ（英字）
 *   t+.<時刻>           器具を足す（器具そのものを JSON で）
 */
import type { Check } from './checks';

export type TKind = 'sw' | 'light' | 'dl' | 'fan' | 'out' | 'ac' | 'acu' | 'tv' | 'tel' | 'ih' | 'rail';
export interface TElec {
  k: TKind; n: string;
  x: number; y: number;              // 位置（mm）
  side: 'N' | 'S' | 'E' | 'W' | 'C' | 'X';   // 付く壁の向き（C＝天井、X＝外）
  g?: string; cnt?: number; way?: string; lab?: string; q?: string; u?: boolean;
  y2?: number;                       // レールの終わり（mm）
  tx?: number; ty?: number;          // 元図の赤印の位置（mm）。ずらしたら点と細線で示す
  lx?: number; ly?: number;          // 図の文字の位置（記号からのずれ・mm）
  off?: boolean;                     // 消した（番号をずらさないため配列からは抜かない）
}
export interface TraceModel {
  kind: 'trace';
  project: string;
  source: string;
  assumptions: string[];
  page: { w: number; h: number };    // ページの大きさ（pt）
  ptPerMm: number;                   // 元図の縮尺（pt / mm）
  view?: { x: number; y: number; w: number; h: number };   // 画面に出す範囲（pt）。無ければページ全体
  /** 下敷き：元図から写した線と文字（SVG の中身。座標は pt）と、手書き・結線の画像（ページ全体に重ねる） */
  underlay: { svg: string; images: { href: string; x: number; y: number; w: number; h: number; layer: 'dark' | 'wires' }[] };
  elec: TElec[];
  notes?: { t: string; x: number; y: number; why: string; c: string }[];   // 手書きの文字の転記（pt）
  extraQ?: string[];
}
export type Overrides = Record<string, number | string>;

export const T_NAME: Record<TKind, string> = {
  sw: 'スイッチ', light: '照明', dl: 'ダウンライト', fan: '換気扇', out: 'コンセント', ac: 'エアコン用コンセント',
  acu: 'エアコン（本体）', tv: 'TV端子', tel: 'TEL端子', ih: 'インターホン', rail: 'ライティングレール',
};
const STR = new Set(['lab', 'n', 'k', 'g']);
export const isTrace = (m: unknown): m is TraceModel => (m as TraceModel)?.kind === 'trace';
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

export function applyT(base: TraceModel, ov: Overrides): TraceModel {
  const S = clone(base);
  for (const key of Object.keys(ov).filter((x) => x.startsWith('t+.')).sort()) {
    try { S.elec.push(JSON.parse(String(ov[key])) as TElec); } catch { /* 壊れた行は無視 */ }
  }
  for (const [path, v] of Object.entries(ov)) {
    const p = path.split('.');
    if (p[0] !== 't') continue;
    const e = S.elec[+p[1]] as unknown as Record<string, unknown> | undefined;
    if (!e || v == null) continue;
    if (p[2] === 'k' && v === '-') { e.off = true; continue; }
    e[p[2]] = STR.has(p[2]) ? String(v) : Number(v);
  }
  return S;
}

export function planValueT(base: TraceModel, path: string): number | string | null {
  if (path.startsWith('t+.')) return null;
  const p = path.split('.');
  if (p[0] !== 't') return null;
  const e = base.elec[+p[1]] as unknown as Record<string, number | string> | undefined;
  return (e?.[p[2]] ?? null) as number | string | null;
}

export function pathLabelT(S: TraceModel, path: string): string {
  if (path.startsWith('t+.')) return '器具を足した';
  const p = path.split('.');
  const e = S.elec[+p[1]];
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
  S.elec.forEach((e, i) => {
    if (e.off) return;
    const key = T_NAME[e.k] ?? e.k;
    g.set(key, [...(g.get(key) ?? []), `t.${i}.lab`, `t.${i}.n`]);
  });
  return [...g].map(([group, paths]) => ({ group: `電気：${group}`, paths }));
}

/** 判定：元図から読み切れない所（要確認）と、推定で置いた所を出す。数は器具の種類ごとに */
export function checksT(S: TraceModel): Check[] {
  const A: Check[] = [];
  const E = S.elec.filter((e) => !e.off);
  for (const e of E) {
    if (e.q) A.push({ lv: 'wa', t: `${e.n}`, val: e.q, fix: '元図を書いた人・すけまんに確認（質疑資料）', zone: '' });
    if (e.u) A.push({ lv: 'wa', t: `${e.n}：元図の丸が不明瞭`, val: '線の終わりを照明と推定', fix: '照明でよいか確認', zone: '' });
    if (e.k === 'sw' && ((e.cnt ?? 1) > 1 || e.way)) A.push({ lv: 'wa', t: `${e.n}：連数・3路は推定`, val: `${(e.cnt ?? 1) > 1 ? `${e.cnt}連` : '片切'}${e.way ? '・3路' : ''}`, fix: '元図に書いていない。確認する', zone: '' });
  }
  const cnt = new Map<string, number>();
  for (const e of E) cnt.set(T_NAME[e.k] ?? e.k, (cnt.get(T_NAME[e.k] ?? e.k) ?? 0) + 1);
  for (const [k, n] of cnt) A.push({ lv: 'ok', t: `${k}の数`, val: `${n}`, fix: '', zone: '' });
  for (const q of S.extraQ ?? []) A.push({ lv: 'wa', t: '要確認', val: q, fix: '', zone: '' });
  return A;
}
