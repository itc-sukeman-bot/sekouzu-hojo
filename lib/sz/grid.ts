/**
 * 図面データ v2（kind: 'bands'）。どんな間取りでも描けるように、
 * 住戸を「北→南に並ぶ帯（band）」、帯の中を「西→東に並ぶ区間（seg）」で表す。
 *   - 区間は部屋（room）・壁（wall）・躯体（fix）。同じ room 名の区間は1つの部屋として扱う
 *   - 帯と帯の間の壁は sep（どの区間の範囲にあるか）で持つ
 *   - 高さは h（FL基準。'sl:' を付けた参照は SL 基準の値から FL を引いて使う）
 * 値の持ち主は1か所：横は区間、縦は帯の奥行き、高さは h。展開図は値を持たない。
 *
 * 実測の path：
 *   m.<band>.<seg> 区間の幅   mh.<band> 帯の奥行き   wt.<band>.<seg> 壁構成   ws.<band> 帯の下の壁構成
 *   h.<key> 高さ・その他       d.<i>.<key> 建具     fx.<i>.<key> 器具       u.<i>.<key> ユニット
 */
import { floorThick, FLOORS, WALLS, type FloorType, type Overrides, type WallType } from './model';
import type { Check, Level } from './checks';
import { fmt } from './checks';

export interface BSeg { id: string; l: string; p: number; k: 'room' | 'wall' | 'fix'; room?: string; wt?: string; min?: number; minWhy?: string }
export interface Band {
  id: string; name: string; d: number;          // 奥行き（南北）
  min?: number; minWhy?: string;                // 奥行きの最小（器具などから出ない理由があるとき）
  segs: BSeg[];
  sep?: { wt: string; segs: [string, string] };  // この帯の下（南側）の壁：区間 from〜to の範囲
}
export interface Room { id: string; n: string; ch: string; floor?: string; wet?: boolean; corridor?: boolean; noCeil?: boolean; cut?: number;
  fin?: { floor?: string; base?: string; wall?: string; ceil?: string } }   // 仕上表（床は floor の構成名を使う）  // cut＝足りないとき削る順（小さいほど先に削る）  // floor は床構成を持つ h のキー
export interface BDoor {
  n: string; type: 'hinged' | 'sliding' | 'folding';
  no?: string;                                   // 建具番号（無ければ D1, D2…）
  W: number; H: number;
  eff?: number;                                  // 有効開口（承認図の値）
  mik?: number;                                  // 枠見込み
  hinge?: 'start' | 'end';                       // 開き戸の吊元：壁の始まり側（西／北）か終わり側（東／南）
  swing?: 'N' | 'S' | 'E' | 'W';                 // 開き戸が開く側・引戸の扉がある側
  slideTo?: 'start' | 'end';                     // 引戸を引き込む向き
  at?: number;                                   // 開口の中心（区間の始まりから。無ければ真ん中）
  unit?: boolean;                                // UBの扉など：壁厚・高さは見ない
  spec?: string[];                               // 品番・仕様（承認図から）
  wallMin: number; wallMax: number;              // メーカーの対象壁厚
  on: { sep: string; seg: string } | { band: string; seg: string };  // sep＝帯の下の壁、band＝縦の壁区間
  rooms: [string, string];                       // 両側の部屋（天井高・梁を見る）
  note?: string;
}
/** 器具。band＋seg なら区間の中、room なら部屋全体の中に置く。along＝幅の向き、at＝寄せる側 */
export interface BFix { n: string; band?: string; seg?: string; room?: string; W: number; D: number; along: 'x' | 'y'; at: 'start' | 'end'; side: 'N' | 'S' | 'E' | 'W'; shape?: 'kitchen' | 'toilet' | 'basin' | 'washer' | 'box'; spec?: string[] }
export interface BUnit {
  n: string; band: string; seg: string; needX: number; needY: number; needH: string; floorSL: number;
  outX?: number; outY?: number;                  // UB外寸（据付必要寸法の内側に描く）
  tub?: { side: 'N' | 'S' | 'E' | 'W'; w: number };   // 浴槽（どの壁側に、幅）
  spec?: string[];
}
export interface BBeam { n: string; room: string; bottom: string; near?: number[]; side?: 'N' | 'S' | 'E' | 'W'; w?: number }   // near＝下を通る建具。side・w＝平面に描く位置（部屋のどの端から幅いくつ）
export interface ElevItem { layer: 'kigu' | 'tategu' | 'denki' | 'kutai'; label?: string; lp?: 'top' | 'mid' | 'bottom'; kind?: 'hinged' | 'sliding' | 'box'; x: number | string; w: number | string; y0: number | string; y1: number | string }
export interface BElev {
  key: string; name: string; room: string;
  width: { band: string; seg?: string; seg2?: string; band2?: string } ;   // seg あり＝区間の幅（seg2 まで続けて）、なし＝帯の奥行き（band2 まで続けて）
  look?: 'N' | 'S' | 'E' | 'W';                  // 部屋に立って見る向き（無ければ北向き）（左右はここから決まる）
  items: ElevItem[];
}

/**
 * 電気。壁の器具は side（部屋のどの壁）と at（その壁の始まり＝西・北の端から）、h（FL から器具の中心）。
 * 天井の器具は side 'C'、at＝部屋の西端から、at2＝北端から。レールは len（at2 から南へ）。
 */
export type ElecKind = 'outlet' | 'outletE' | 'outlet200' | 'outletWP' | 'outletAC' | 'tel' | 'switch' | 'light' | 'rail' | 'panel' | 'intercom' | 'ac' | 'fan' | 'tv' | 'lan' | 'smoke' | 'ctrl';
export interface BElec {
  k: ElecKind; n: string; room: string; side: 'N' | 'S' | 'E' | 'W' | 'C'; at: number; at2?: number; len?: number; h?: number; c?: string; cnt?: number; spec?: string;
  way?: 3 | 4;                 // スイッチ：3路・4路
  lt?: 'DL' | 'CL' | 'LED';    // 照明：ダウンライト・引掛シーリング・LED埋込
  sub?: string;                // 添え字（リモコンの「給」「浴乾」、火災警報器の S 煙式／H 熱式）
  id?: string; sw?: string;    // 照明 → どのスイッチ（id）で点けるか（配線を描く）
  off?: boolean;               // 図の上で消した（番号をずらさないため、配列からは抜かない）
}
export interface BCircuit { id: string; n: string; ded?: boolean; v?: 100 | 200; amp?: number }
/** 電気の文字の項目（e.<番号>.<項目> で直すとき文字のまま入れる） */
export const ELEC_STR = new Set(['sw', 'c', 'id', 'n', 'spec', 'lt', 'sub']);
/** そのうち「なし」（'-'・空）で外せる項目。名前などは外さない */
const ELEC_CLEAR = new Set(['sw', 'c', 'id', 'spec', 'sub']);
/** スイッチで点ける器具 */
export const SW_TARGET: ElecKind[] = ['light', 'rail', 'fan'];
/** 次のスイッチの記号（sw1, sw2…）・次の回路番号（C1, C2…） */
export const nextSwId = (E: BElec[]) => `sw${Math.max(0, ...E.flatMap((e) => [e.id ?? '', e.sw ?? '']).map((id) => /^sw(\d+)$/.exec(id)?.[1]).filter(Boolean).map(Number)) + 1}`;
/** 変わったかを見るとき、無いときの値にそろえる（片切＝0・1連・結びなし／回路なし＝'-'） */
export function normElecB(path: string, v: number | string | null | undefined): string {
  const f = /^e\.\d+\.(way|cnt|sw|c)$/.exec(path)?.[1];
  if (!f) return String(v);
  if (v == null || v === '') return f === 'way' ? '0' : f === 'cnt' ? '1' : '-';
  return String(v);
}
/** 器具が指している回路番号も数える（外した回路の番号を使い回して、残っている器具が黙って入らないように） */
export const nextCircuitId = (C: BCircuit[], E: BElec[] = []) => `C${Math.max(0, ...[...C.map((c) => c.id), ...E.map((e) => e.c ?? '')].map((id) => /^C(\d+)$/.exec(id)?.[1]).filter(Boolean).map(Number)) + 1}`;
/** 名前から専用回路か決める（「専用」や DEDICATED の語が入っていれば専用） */
export const isDedicatedName = (n: string) => n.includes('専用') || DEDICATED.some((w) => n.includes(w));
/** 器具の短い呼び名（括弧の中を落とす） */
export const elecShort = (e: BElec | undefined) => (e?.n ?? '').replace(/（.*）/, '');
export const ELEC_NAME: Record<ElecKind, string> = {
  outlet: 'ダブルコンセント', outletE: 'コンセント 接地極付', outlet200: 'コンセント 200V', outletWP: 'コンセント 防水形', outletAC: 'エアコン用コンセント', tel: 'TELアウトレット', switch: 'スイッチ（片切）', light: '照明', rail: 'ライティングレール',
  panel: '分電盤', intercom: 'インターホン親機', ac: 'エアコン', fan: '換気扇', tv: 'TVユニット（壁）', lan: 'LAN（情報コンセント）', smoke: '住宅用火災警報器', ctrl: 'リモコン・操作盤',
};
/** 専用回路が要る器具（名前に含まれる語） */
export const DEDICATED = ['IH', 'エアコン', '浴室乾燥', '洗濯機', '電子レンジ', '食洗機'];

export interface BandsModel {
  kind: 'bands';
  project: string;
  source: string;                                // 何の図面から起こしたか
  assumptions: string[];                         // 図面から読めず仮に置いた値
  rules: { corridor: number; downlight: number; swH: [number, number]; closeTol: number };
  walls: Record<string, WallType>;
  floors: Record<string, FloorType & { raised?: boolean }>;
  bands: Band[];
  totals: { x?: number; y?: number; note?: string };   // 図面の全体寸法（帯の合計との食い違いを見る）
  rooms: Room[];
  h: Record<string, number | string | null>;    // null＝未入力
  hl: Record<string, string>;                    // h の日本語名
  doors: BDoor[];
  fix: BFix[];
  units: BUnit[];
  beams: BBeam[];
  elevs: BElev[];
  /** 見積・仕様書から拾った、図に描かない仕様（部屋ごと） */
  specs?: { room: string; items: string[] }[];
  /** 図面から読めず仮に置いた値の path。実測が入ると外れる */
  tmp?: string[];
  /** 内寸計画の線ごとの値：図面の芯々・解体後の躯体内法・仕上げ代（躯体面→仕上げ面） */
  /** 墨の基準：X0・Y0（西端・北端からの距離）と名前 */
  datum?: { x: number; y: number; xName: string; yName: string };
  /** 玄関（入口）の位置 */
  entry?: { band: string; seg: string; side: 'N' | 'S' | 'E' | 'W' };
  /** 電気（器具・回路）。elecTmp＝全部仮置き */
  elec?: BElec[]; circuits?: BCircuit[]; elecTmp?: boolean; elecNote?: string;
  frame?: Record<string, { core?: number | null; kutai?: number | null; finA?: number; finB?: number }>;
}

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

export function applyB(base: BandsModel, ov: Overrides): BandsModel {
  const S = clone(base);
  // 図の上で足した器具（e+.<時刻> に器具そのものを JSON で持つ）を先に足す。足した順＝時刻順で番号を決める
  for (const key of Object.keys(ov).filter((x) => x.startsWith('e+.')).sort()) {
    try { const el = JSON.parse(String(ov[key])) as BElec; (S.elec ??= []).push(el); } catch { /* 壊れた行は無視 */ }
  }
  const cc: [string, Overrides[string]][] = [];
  for (const [path, v] of Object.entries(ov)) {
    if (path.startsWith('e+.')) continue;
    if (path.startsWith('e-.')) { const el = S.elec?.[+path.split('.')[1]]; if (el && v != null && String(v) !== '0') el.off = true; continue; }
    const p = path.split('.');
    const band = S.bands.find((b) => b.id === p[1]);
    switch (p[0]) {
      case 'm': { const s = band?.segs.find((x) => x.id === p[2]); if (s) s.p = Number(v); break; }
      case 'mh': if (band) band.d = Number(v); break;
      case 'wt': { const s = band?.segs.find((x) => x.id === p[2]); if (s) s.wt = String(v); break; }
      case 'ws': if (band?.sep) band.sep.wt = String(v); break;
      case 'h': S.h[p[1]] = typeof S.h[p[1]] === 'string' ? String(v) : Number(v); break;
      case 'd': { const d = S.doors[+p[1]] as unknown as Record<string, unknown>; if (d) d[p[2]] = typeof d[p[2]] === 'string' ? String(v) : Number(v); break; }
      case 'fx': { const f = S.fix[+p[1]] as unknown as Record<string, unknown>; if (f) f[p[2]] = Number(v); break; }
      case 'u': { const u = S.units[+p[1]] as unknown as Record<string, unknown>; if (u) u[p[2]] = typeof u[p[2]] === 'string' ? String(v) : Number(v); break; }
      case 'e': {
        const e = S.elec?.[+p[1]] as unknown as Record<string, unknown>;
        if (!e) break;
        // 文字の項目（どのスイッチで点けるか・回路など）は、元に無くても文字で入れる。'-' か空は「なし」
        if (ELEC_STR.has(p[2])) { const s = v == null ? '' : String(v); if (s === '' || s === '-') { if (ELEC_CLEAR.has(p[2])) delete e[p[2]]; } else e[p[2]] = s; }
        else if (p[2] === 'way') { const n = Number(v); if (n === 3 || n === 4) e.way = n; else delete e.way; }
        else e[p[2]] = typeof e[p[2]] === 'string' ? String(v) : Number(v);
        break;
      }
      case 'cc': cc.push([p.slice(1).join('.'), v]); break;
      case 'k': { S.frame ??= {}; const f = (S.frame[p[1]] ??= {}) as Record<string, number>; f[p[2]] = Number(v); break; }
    }
  }
  // 回路（cc.<回路id> に回路そのものを JSON で持つ。同じ id は置き換え、'-' は外す）。番号順に並べる
  for (const [id, v] of cc.sort((a, b) => a[0].localeCompare(b[0], 'ja', { numeric: true }))) {
    const C = (S.circuits ??= []);
    const at = C.findIndex((x) => x.id === id);
    if (v == null || String(v) === '' || String(v) === '-') { if (at >= 0) C.splice(at, 1); continue; }
    try {
      const j = JSON.parse(String(v)) as BCircuit;
      if (!j || typeof j !== 'object' || typeof j.n !== 'string') continue;
      const c = { ...j, id };
      if (at >= 0) C[at] = c; else C.push(c);
    } catch { /* 壊れた行は無視 */ }
  }
  // 仮置き：図面データの tmp と、入れていない仕上げ代。実測が入った所は外す
  const fins = [...frameLines(S).flatMap((l) => [`k.${l}.finA`, `k.${l}.finB`]),
    ...(S.elecTmp ? (S.elec ?? []).flatMap((e, i) => e.off ? [] : [`e.${i}.at`, ...(e.h != null ? [`e.${i}.h`] : []), ...(e.c ? [`e.${i}.c`] : [])]) : [])];
  S.tmp = [...new Set([...(S.tmp ?? []), ...fins])].filter((x) => !(x in ov));
  return S;
}

export function planValueB(base: BandsModel, path: string): number | string | null {
  const p = path.split('.');
  const band = base.bands.find((b) => b.id === p[1]);
  switch (p[0]) {
    case 'm': return band?.segs.find((x) => x.id === p[2])?.p ?? null;
    case 'mh': return band?.d ?? null;
    case 'wt': return band?.segs.find((x) => x.id === p[2])?.wt ?? null;
    case 'ws': return band?.sep?.wt ?? null;
    case 'h': return base.h[p[1]] ?? null;
    case 'd': return ((base.doors[+p[1]] as unknown as Record<string, number | string>) ?? {})[p[2]] ?? null;
    case 'fx': return ((base.fix[+p[1]] as unknown as Record<string, number | string>) ?? {})[p[2]] ?? null;
    case 'u': return ((base.units[+p[1]] as unknown as Record<string, number | string>) ?? {})[p[2]] ?? null;
    case 'e': return ((base.elec?.[+p[1]] as unknown as Record<string, number | string>) ?? {})[p[2]] ?? null;
    case 'cc': { const c = base.circuits?.find((x) => x.id === p.slice(1).join('.')); return c ? JSON.stringify(c) : null; }
    case 'k': {
      const f = base.frame?.[p[1]] ?? {};
      if (p[2] === 'finA' || p[2] === 'finB') return f[p[2]] ?? (base.h.fin as number) ?? 50;
      return (f as Record<string, number | null | undefined>)[p[2]] ?? null;
    }
  }
  return null;
}

/** 内寸計画の線：東西は帯ごと（x-帯id）、南北は1本（y） */
export const frameLines = (S: BandsModel) => [...S.bands.map((b) => `x-${b.id}`), 'y'];
export const frameName = (S: BandsModel, id: string) => (id === 'y' ? '南北（北の躯体〜南の躯体）' : `東西・${S.bands.find((b) => `x-${b.id}` === id)?.name ?? id}`);

export function pathLabelB(base: BandsModel, path: string): string {
  const p = path.split('.');
  const band = base.bands.find((b) => b.id === p[1]);
  const D: Record<string, string> = { W: '枠外W', H: '枠外H', eff: '有効開口', at: '位置（壁の西・北の端から扉の芯）', wallMin: '対象壁厚 最小', wallMax: '対象壁厚 最大', type: '種類' };
  const F: Record<string, string> = { W: '幅', D: '奥行き' };
  const U: Record<string, string> = { needX: '据付 必要（東西）', needY: '据付 必要（南北）', floorSL: '床の高さ SL+', outX: '外寸（東西）', outY: '外寸（南北）' };
  switch (p[0]) {
    case 'm': return `${band?.name}・${band?.segs.find((x) => x.id === p[2])?.l ?? p[2]}`;
    case 'mh': return `${band?.name}・奥行き`;
    case 'wt': return `${band?.segs.find((x) => x.id === p[2])?.l ?? p[2]}の構成`;
    case 'ws': return `${band?.name}の南側の壁の構成`;
    case 'h': return base.hl[p[1]] ?? p[1];
    case 'd': return `${base.doors[+p[1]]?.n ?? '建具'} ${D[p[2]] ?? p[2]}`;
    case 'fx': return `${base.fix[+p[1]]?.n ?? '器具'} ${F[p[2]] ?? p[2]}`;
    case 'u': return `${base.units[+p[1]]?.n ?? 'ユニット'} ${U[p[2]] ?? p[2]}`;
    case 'e': { const e = base.elec?.[+p[1]]; const K: Record<string, string> = { at: '位置（壁の西・北の端から）', at2: '位置（北の端から）', h: '高さ FL+', c: '回路', sw: '点けるスイッチ', way: '片切・3路・4路', cnt: '連数', id: 'スイッチの記号' }; return `${e?.n ?? '電気'} ${K[p[2]] ?? p[2]}`; }
    case 'cc': return `回路 ${p.slice(1).join('.')}`;
    case 'e+': case 'e-': {
      return path.startsWith('e+') ? '電気を足した' : `電気を消した：${base.elec?.[+p[1]]?.n ?? ''}`;
    }
    case 'k': {
      const end = p[1] === 'y' ? { finA: '北', finB: '南' } : { finA: '西', finB: '東' };
      const K: Record<string, string> = { core: '図面の芯々', kutai: '解体後の躯体内法（躯体面〜躯体面）', finA: `仕上げ代 ${end.finA}（躯体面→仕上げ面）`, finB: `仕上げ代 ${end.finB}（躯体面→仕上げ面）` };
      return `${frameName(base, p[1])}・${K[p[2]] ?? p[2]}`;
    }
  }
  return path;
}

/**
 * 高さ・幅の参照を数値にする（FL基準）。
 *   数値そのまま / 'key' → h.key / 'sl:key' → h.key − FL（SL基準の値）/ 'SL' → −FL
 *   'd:i:k' → 建具 i の k / 'u:i:k' → ユニット i の k / 'fx:i:k' → 器具 i の k
 */
export function hv(S: BandsModel, v: number | string): number {
  if (typeof v === 'number') return v;
  if (v === 'SL') return -Number(S.h.fl);
  if (v.startsWith('sl:')) return Number(S.h[v.slice(3)]) - Number(S.h.fl);
  const p = v.split(':');
  if (p[0] === 'd') return Number((S.doors[+p[1]] as unknown as Record<string, number>)?.[p[2]]);
  if (p[0] === 'u') return Number((S.units[+p[1]] as unknown as Record<string, number>)?.[p[2]]);
  if (p[0] === 'fx') return Number((S.fix[+p[1]] as unknown as Record<string, number>)?.[p[2]]);
  return Number(S.h[v]);
}
/** 参照 → 実測を入れる path（入れられないものは null） */
export function refPath(v: number | string): string | null {
  if (typeof v === 'number' || v === 'SL') return null;
  if (v.startsWith('sl:')) return `h.${v.slice(3)}`;
  const p = v.split(':');
  if (p.length === 3) return `${p[0]}.${p[1]}.${p[2]}`;
  return `h.${v}`;
}

export interface Geo {
  W: number; Hy: number;
  band: Record<string, { y0: number; y1: number; seg: Record<string, { x0: number; x1: number; s: BSeg }>; sum: number }>;
  sep: Record<string, { y0: number; y1: number; x0: number; x1: number; t: number }>;
  room: Record<string, { x0: number; x1: number; y0: number; y1: number }>;
}

/** 座標を組み立てる。y は北が0、南へ増える。壁区間の幅は壁構成から */
export function geoB(S: BandsModel): Geo {
  const g: Geo = { W: 0, Hy: 0, band: {}, sep: {}, room: {} };
  let y = 0;
  for (const b of S.bands) {
    let x = 0;
    const seg: Geo['band'][string]['seg'] = {};
    for (const s of b.segs) {
      const w = s.k === 'wall' ? (S.walls[s.wt ?? 'W45']?.t ?? s.p) : s.p;
      seg[s.id] = { x0: x, x1: x + w, s };
      x += w;
    }
    g.band[b.id] = { y0: y, y1: y + b.d, seg, sum: x };
    g.W = Math.max(g.W, x);
    for (const s of b.segs) {
      if (s.k !== 'room') continue;
      const id = s.room ?? s.id;
      const r = g.room[id];
      const sx = seg[s.id];
      g.room[id] = r ? { x0: Math.min(r.x0, sx.x0), x1: Math.max(r.x1, sx.x1), y0: Math.min(r.y0, y), y1: Math.max(r.y1, y + b.d) }
        : { x0: sx.x0, x1: sx.x1, y0: y, y1: y + b.d };
    }
    y += b.d;
    if (b.sep) {
      const t = S.walls[b.sep.wt]?.t ?? 70;
      g.sep[b.id] = { y0: y, y1: y + t, x0: seg[b.sep.segs[0]]?.x0 ?? 0, x1: seg[b.sep.segs[1]]?.x1 ?? x, t };
      y += t;
    }
  }
  g.Hy = y;
  return g;
}

/** 器具を置く範囲（区間か部屋） */
export function fixRect(g: Geo, x: BFix): { x0: number; x1: number; y0: number; y1: number; zone: string } | null {
  if (x.band && x.seg) {
    const b = g.band[x.band], sx = b?.seg[x.seg];
    if (!sx) return null;
    return { x0: sx.x0, x1: sx.x1, y0: b.y0, y1: b.y1, zone: sx.s.room ?? x.seg };
  }
  if (x.room && g.room[x.room]) return { ...g.room[x.room], zone: x.room };
  return null;
}

/** ある部屋の区間（帯ごと）の幅のうち一番狭いもの。廊下の有効幅に使う */
function roomMinWidth(S: BandsModel, g: Geo, room: string): number {
  let m = Infinity;
  for (const b of S.bands) for (const s of b.segs) if ((s.room ?? s.id) === room && s.k === 'room') m = Math.min(m, g.band[b.id].seg[s.id].x1 - g.band[b.id].seg[s.id].x0);
  return m;
}

export function checksB(S: BandsModel): Check[] {
  const A: Check[] = [];
  const tmp = new Set(S.tmp ?? []);
  /** deps＝判定に使った値の path。仮置きが混じれば「NG（仮）」にして、発注ではなく実測を先に書く */
  const add = (lv: Level, t: string, val: string, fix: string, zone: string, deps: string[] = []) => {
    const pv = deps.filter((d) => tmp.has(d));
    if (pv.length) {
      const names = [...new Set(pv.map((d) => pathLabelB(S, d)))].join('、');
      A.push({ lv, t, val, fix: lv === 'ok' ? `仮の値でOK。実測で確かめる：${names}` : `仮の値での判定。発注・加工はまだしない。先に実測：${names}`, zone, prov: true });
    } else A.push({ lv, t, val, fix, zone });
  };
  const g = geoB(S);
  const f = fmt;
  const H = S.h;
  const RU = S.rules;
  const room = (id: string) => S.rooms.find((r) => r.id === id);
  const ch = (id: string) => hv(S, room(id)?.ch ?? 'chRoom');
  const chP = (id: string) => refPath(room(id)?.ch ?? 'chRoom') ?? '';
  const slab = Number(H.slab), fl = Number(H.fl);
  const segP = (b: Band, s: BSeg) => (s.k === 'wall' ? `wt.${b.id}.${s.id}` : `m.${b.id}.${s.id}`);

  // 1. 図面の寸法がそろっているか（帯ごとの幅、縦の合計）
  const sums = S.bands.map((b) => ({ b, sum: g.band[b.id].sum }));
  const maxW = Math.max(...sums.map((x) => x.sum));
  for (const { b, sum } of sums) {
    if (maxW - sum > RU.closeTol) add('wa', `${b.name}の幅がほかの帯と合わない`, `${f(sum)}／最大${f(maxW)}（差${f(maxW - sum)}）`, '図面に寸法の抜けがある。現場で区間を実測して入れる', b.segs.find((s) => s.k === 'room')?.room ?? b.id);
  }
  if (S.totals.y) {
    const d = S.totals.y - g.Hy;
    if (Math.abs(d) > RU.closeTol) add('wa', '縦（南北）の合計が図面の全体寸法と合わない', `帯の合計${f(g.Hy)}／図面${f(S.totals.y)}（差${f(d)}）${S.totals.note ? `　${S.totals.note}` : ''}`, '解体後に南北の躯体内法を測って「計画」タブに入れる（どこで吸収するかが出る）', '');
  }

  // 2. 廊下の有効幅
  for (const r of S.rooms.filter((x) => x.corridor)) {
    const w = roomMinWidth(S, g, r.id);
    const deps = S.bands.flatMap((b) => b.segs.filter((s) => (s.room ?? s.id) === r.id).map((s) => segP(b, s)));
    add(w >= RU.corridor ? 'ok' : 'ng', `${r.n}の有効幅`, `${f(w)}mm（基準${RU.corridor}以上）`, w >= RU.corridor ? '' : '隣の壁を薄い構成に変えるか、器具を浅くする', r.id, deps);
  }

  // 3. 器具が入るか
  S.fix.forEach((x, i) => {
    const r = fixRect(g, x);
    if (!r) return;
    const bw = r.x1 - r.x0, bd = r.y1 - r.y0;
    const along = x.along === 'x' ? bw : bd, across = x.along === 'x' ? bd : bw;
    const ok = x.W <= along && x.D <= across;
    const deps = [`fx.${i}.W`, `fx.${i}.D`, ...(x.band && x.seg ? [`m.${x.band}.${x.seg}`, `mh.${x.band}`] : [])];
    add(ok ? 'ok' : 'ng', `${x.n} が入るか`, `W${f(x.W)}×D${f(x.D)}／あき${f(along)}×${f(across)}`, ok ? '' : '器具サイズを変えるか、区間を広げる', r.zone, deps);
  });

  // 4. ユニット（UBなど）：据付必要寸法と高さ
  S.units.forEach((u, ui) => {
    const sx = g.band[u.band]?.seg[u.seg];
    if (!sx) return;
    const ax = sx.x1 - sx.x0, ay = g.band[u.band].y1 - g.band[u.band].y0;
    const okX = u.needX <= ax, okY = u.needY <= ay;
    add(okX && okY ? 'ok' : 'ng', `${u.n} 据付寸法`, `必要${f(u.needX)}×${f(u.needY)}／あき${f(ax)}×${f(ay)}`,
      okX && okY ? '' : `${!okY ? `南北が${f(u.needY - ay)}足りない` : ''}${!okX ? `東西が${f(u.needX - ax)}足りない` : ''}。解体後に躯体を測り、「計画」タブで削る所を決める`, sx.s.room ?? u.seg,
      [`m.${u.band}.${u.seg}`, `mh.${u.band}`]);
    const need = Number(H[u.needH]);
    add(need <= slab ? 'ok' : 'ng', `${u.n} 据付高さ`, `必要SL+${f(need)}／上階スラブ下SL+${f(slab)}（あき${f(slab - need)}）`, need <= slab ? '' : '据付高さの低いタイプに変える', sx.s.room ?? u.seg, ['h.slab', `h.${u.needH}`]);
    add(Math.abs(u.floorSL - fl) <= 10 ? 'ok' : 'wa', `${u.n} と床の段差`, `UB床SL+${f(u.floorSL)}／FL＝SL+${f(fl)}（段差${f(u.floorSL - fl)}）`, '入口の段差を元請と確認（またぎ高さ）', sx.s.room ?? u.seg, ['h.fl', `u.${ui}.floorSL`]);
  });

  // 5. 天井懐
  for (const r of S.rooms.filter((x) => !x.noCeil)) {
    const c = ch(r.id);
    const fu = slab - fl - c;
    add(fu >= RU.downlight ? 'ok' : 'ng', `${r.n}の天井懐`, `${f(fu)}mm（CH${f(c)}、ダウンライト${RU.downlight}以上）`, fu >= RU.downlight ? '' : `CHを${f(slab - fl - RU.downlight)}以下に`, r.id, ['h.slab', 'h.fl', chP(r.id)]);
  }

  // 6. 建具：開口、壁厚、高さ（両側の天井・梁）
  S.doors.forEach((d, di) => {
    let len = 0, wallT = 0, lenP = '', wallP = '';
    const zone = d.rooms[0];
    if ('sep' in d.on) {
      const sp = g.sep[d.on.sep];
      const sx = g.band[d.on.sep]?.seg[d.on.seg];
      len = sx ? sx.x1 - sx.x0 : 0;
      wallT = sp?.t ?? 0;
      lenP = `m.${d.on.sep}.${d.on.seg}`; wallP = `ws.${d.on.sep}`;
    } else {
      const sx = g.band[d.on.band]?.seg[d.on.seg];
      len = g.band[d.on.band].y1 - g.band[d.on.band].y0;
      wallT = sx ? sx.x1 - sx.x0 : 0;
      lenP = `mh.${d.on.band}`; wallP = `wt.${d.on.band}.${d.on.seg}`;
    }
    add(d.W <= len ? 'ok' : 'ng', `${d.n} 開口幅`, `枠外W${f(d.W)}／壁の長さ${f(len)}（${f(d.W - len)}${d.W > len ? '足りない' : '余り'}）`.replace(/（-/, '（'),
      d.W <= len ? '' : `解体後に壁の長さを実測。足りなければ「計画」タブで壁位置を振るか、W${f(len)}以下で発注`, zone, [lenP, `d.${di}.W`]);
    if (d.unit) return;
    const okT = wallT >= d.wallMin && wallT <= d.wallMax;
    add(okT ? 'ok' : 'ng', `${d.n} 壁厚`, `壁${f(wallT)}／対象壁厚${f(d.wallMin)}〜${f(d.wallMax)}`, okT ? '' : '対象壁厚に入る壁構成に変えるか、枠の型を変える', zone, [wallP]);
    const lims = d.rooms.map((r) => ({ r, c: ch(r), p: chP(r) }));
    S.beams.forEach((b) => { if (b.near?.includes(di)) lims.push({ r: b.room, c: hv(S, b.bottom), p: refPath(b.bottom) ?? '' }); });
    const low = lims.reduce((a, b) => (b.c < a.c ? b : a));
    add(d.H <= low.c ? 'ok' : 'ng', `${d.n} 高さ`, `枠外H${f(d.H)}／${room(low.r)?.n ?? low.r}の天井・梁 FL${f(low.c)}`,
      d.H <= low.c ? '' : `扉の位置で天井高を実測。低ければ枠外H${f(low.c)}以下で発注するか、扉位置の天井を上げる`, zone, [`d.${di}.H`, ...lims.map((x) => x.p)]);
    if (d.note) add('wa', `${d.n} 施工注意`, d.note, '', zone);
  });

  // 7. 二重床：支持脚と排水
  for (const r of S.rooms) {
    const ft = r.floor ? S.floors[String(H[r.floor])] : undefined;
    if (!ft || ft.raised === false) continue;
    const leg = fl - floorThick(ft);
    const ok = leg >= Number(H.legMin) && leg <= Number(H.legMax);
    add(ok ? 'ok' : 'ng', `${r.n}の置床（支持脚）`, `脚${f(leg)}mm＝FL${f(fl)}−床${f(floorThick(ft))}（調整${f(Number(H.legMin))}〜${f(Number(H.legMax))}）`, ok ? '' : '脚の型か FL を見直す', r.id, ['h.fl', `h.${r.floor}`]);
    if (r.wet) {
      const run = Number(H.drainRun);
      if (!(run > 0)) add('wa', `${r.n}の排水の勾配`, `横引き長さ 未入力（床下有効${f(leg)}mm）`, '器具から立て管（PS）までの横引き長さを測って入れる', r.id);
      else {
        const need = Number(H.drainOD) + run / Number(H.drainSlope) + 10;
        add(need <= leg ? 'ok' : 'ng', `${r.n}の排水の勾配`, `必要${f(need)}／床下有効${f(leg)}`, need <= leg ? '' : `FLをSL+${f(need + floorThick(ft))}以上に`, r.id, ['h.fl', 'h.drainRun', `h.${r.floor}`]);
      }
    }
  }

  // 8. 電気
  elecChecks(S, g, add);

  // 9. 内寸計画：解体後の躯体内法が入った線だけ判定に出す
  for (const L of planLines(S)) {
    if (L.kutai == null) continue;
    const z = L.items.find((x) => x.kind === 'room')?.zone ?? '';
    if (L.status === 'ok') add('ok', `${L.name}の内寸`, `使える${f(L.avail!)}／計画${f(L.fixPlan)}（余り${f(L.diff!)}）`, '', z);
    else if (L.status === 'cut') add('ng', `${L.name}の内寸が足りない`, `使える${f(L.avail!)}／計画${f(L.fixPlan)}（${f(-L.diff!)}足りない）`, `削れば入る：${L.steps.map((s) => `${s.label} ${s.take > 0 ? '−' : '+'}${f(Math.abs(s.take))}`).join('、')}（「計画」タブで採用）`, z);
    else add('ng', `${L.name}の内寸が足りない（削っても入らない）`, `使える${f(L.avail!)}／最小でも${f(L.minSum)}`, '器具・ユニットの小さいものに変えるなど、計画を変える', z);
  }
  return A;
}

/** 電気の器具の位置（平面の座標）と、どの壁の面か */
export function elecPos(g: Geo, e: BElec): { x: number; y: number } | null {
  const r = g.room[e.room];
  if (!r) return null;
  switch (e.side) {
    case 'N': return { x: r.x0 + e.at, y: r.y0 };
    case 'S': return { x: r.x0 + e.at, y: r.y1 };
    case 'W': return { x: r.x0, y: r.y0 + e.at };
    case 'E': return { x: r.x1, y: r.y0 + e.at };
    default: return { x: r.x0 + e.at, y: r.y0 + (e.at2 ?? 0) };
  }
}

/** 建具の開口（枠外）を平面の座標で */
export function doorRect(g: Geo, d: BDoor): { x0: number; x1: number; y0: number; y1: number } | null {
  if ('sep' in d.on) {
    const sp = g.sep[d.on.sep], sx = g.band[d.on.sep]?.seg[d.on.seg];
    if (!sp || !sx) return null;
    const cx = sx.x0 + (d.at ?? (sx.x1 - sx.x0) / 2);
    return { x0: cx - d.W / 2, x1: cx + d.W / 2, y0: sp.y0 - 1, y1: sp.y1 + 1 };
  }
  const b = g.band[d.on.band], sx = b?.seg[d.on.seg];
  if (!b || !sx) return null;
  const cy = b.y0 + (d.at ?? (b.y1 - b.y0) / 2);
  return { x0: sx.x0 - 1, x1: sx.x1 + 1, y0: cy - d.W / 2, y1: cy + d.W / 2 };
}

function elecChecks(S: BandsModel, g: Geo, add: (lv: Level, t: string, val: string, fix: string, zone: string, deps?: string[]) => void) {
  const E = S.elec ?? [];
  if (!E.some((e) => !e.off)) return;
  const f = fmt;
  const roomN = (id: string) => S.rooms.find((r) => r.id === id)?.n ?? id;
  E.forEach((e, i) => {
    if (e.off) return;
    const deps = [`e.${i}.at`, `e.${i}.h`];
    // 建具の開口と重なる（壁の器具で、扉の高さより下）
    if (e.side !== 'C') {
      const p = elecPos(g, e);
      if (p) for (const d of S.doors) {
        const r = doorRect(g, d);
        if (!r) continue;
        const pad = 80;   // 枠の外に器具の幅半分＋α
        const onWall = e.side === 'N' || e.side === 'S' ? Math.abs(p.y - (r.y0 + r.y1) / 2) < 120 && p.x > r.x0 - pad && p.x < r.x1 + pad
          : Math.abs(p.x - (r.x0 + r.x1) / 2) < 120 && p.y > r.y0 - pad && p.y < r.y1 + pad;
        if (onWall && (d.unit || (e.h ?? 0) < d.H + 100)) add('ng', `${e.n} が建具と重なる`, `${roomN(e.room)}の${{ N: '北', S: '南', E: '東', W: '西' }[e.side]}の壁・${d.n.split('（')[0]}の開口にかかる`, '器具を建具の枠から100以上離す', e.room, deps);
      }
    }
    if (e.k === 'switch' && e.h != null) {
      const [a, b] = S.rules.swH;
      add(e.h >= a && e.h <= b ? 'ok' : 'wa', `${e.n} の高さ`, `FL${f(e.h)}（目安${f(a)}〜${f(b)}）`, e.h >= a && e.h <= b ? '' : '他のスイッチと高さをそろえる', e.room, [`e.${i}.h`]);
    }
    if (e.k === 'ac' && e.h != null) {
      const room = S.rooms.find((r) => r.id === e.room);
      const top = e.h + 300 + 50;   // 本体高さ約300＋上のあき50
      let lim = room ? hv(S, room.ch) : Infinity, by = 'CH';
      for (const bm of S.beams) {
        if (bm.room !== e.room || !bm.side || !bm.w) continue;
        const gr = g.room[bm.room], p = elecPos(g, e);
        if (!gr || !p) continue;
        const inside = bm.side === 'S' ? p.y > gr.y1 - bm.w - 400 : bm.side === 'N' ? p.y < gr.y0 + bm.w + 400 : bm.side === 'W' ? p.x < gr.x0 + bm.w + 400 : p.x > gr.x1 - bm.w - 400;
        if (inside && hv(S, bm.bottom) < lim) { lim = hv(S, bm.bottom); by = bm.n; }
      }
      add(top <= lim ? 'ok' : 'ng', `${e.n} の取付高さ`, `本体下端FL${f(e.h)}＋本体300＋あき50＝${f(top)}／${by} FL${f(lim)}`, top <= lim ? '' : `下端をFL${f(lim - 350)}以下に下げるか、梁を避けた位置へ`, e.room, [`e.${i}.h`, `e.${i}.at`]);
    }
  });
  // スイッチで点ける器具の相手が見つからない（スイッチを消した・記号を打ち間違えた）
  for (const e of E) {
    if (e.off || !e.sw) continue;
    if (!E.some((x) => !x.off && x.k === 'switch' && x.id === e.sw)) add('wa', `${e.n} のスイッチ`, `${e.sw} が図に無い`, 'どのスイッチで点けるか結び直す', e.room, [`e.${E.indexOf(e)}.sw`]);
  }
  // 専用回路
  const C = S.circuits ?? [];
  for (const e of E) {
    if (e.off) continue;
    // 専用回路を見るのは、器具をつなぐコンセントと UB 付属の浴室乾燥機（エアコン本体・スイッチ・リモコンは同じ回路でよい）
    const target = (e.k.startsWith('outlet') && DEDICATED.some((w) => e.n.startsWith(w) || e.n.includes(`${w} `) || e.n.includes(`${w}専用`))) || (e.k === 'fan' && e.n.includes('浴室乾燥'));
    if (!target) continue;
    const c = C.find((x) => x.id === e.c);
    const others = E.filter((x) => !x.off && x !== e && x.c === e.c && !['switch', 'ctrl', 'ac'].includes(x.k));
    const ok = !!c?.ded && !others.length;
    add(ok ? 'ok' : 'ng', `${e.n} の専用回路`, c ? `回路${c.id} ${c.n}${others.length ? `（ほかに${others.map((x) => x.n).join('・')}）` : ''}` : '回路が未設定', ok ? '' : '分電盤に単独の回路を取る（電気屋と確認）', e.room, [`e.${E.indexOf(e)}.c`]);
  }
  // 居室に要るもの：テレビ・LAN・火災警報器（すけまん指定：TV・LANは必須）
  for (const r of S.rooms.filter((x) => !x.wet && !x.corridor && S.elec!.some((e) => !e.off && e.room === x.id) && /洋室|居室|寝室|LD|リビング/.test(x.n))) {
    for (const [k, why] of [['tv', 'テレビ端子は必須'], ['lan', 'LANは必須'], ['smoke', '寝室は住宅用火災警報器が必要（消防法）']] as const) {
      const has = E.some((e) => !e.off && e.room === r.id && e.k === k);
      add(has ? 'ok' : 'ng', `${r.n}の${ELEC_NAME[k]}`, has ? 'あり' : 'なし', has ? '' : why, r.id);
    }
  }
  // 分電盤の回路数
  const panel = E.find((e) => !e.off && e.k === 'panel');
  if (panel && C.length) add('wa', '分電盤の回路数', `${C.length}回路（専用${C.filter((c) => c.ded).length}）＋予備2で ${C.length + 2}回路以上の盤`, '既存の主幹容量（契約A）と盤の回路数を現調で確認', panel.room);
}

// ───────────── 内寸計画 ─────────────
// 計画は内寸（仕上げ面〜仕上げ面）で立てる。解体前は「図面の芯々 − 芯→仕上げ（仮150〜200）」で見込み、
// 解体後は「躯体内法 − 仕上げ代（躯体面→仕上げ面）」で使える内寸が決まる。
// 足りなければ、削っても困らない所から順に削る（収納 → 居室 → 下地を薄く → 壁の構成 → 廊下 → 水回り）。

export interface PlanItem {
  path: string; label: string; kind: 'room' | 'wall' | 'fix' | 'fin';
  now: number; min: number; why: string; pri: number; zone: string;
  alt?: string;                                  // 壁：薄くできる構成
}
export interface PlanStep { path: string; label: string; take: number; to: number | string }
export interface PlanLine {
  id: string; name: string; axis: 'x' | 'y';
  items: PlanItem[];
  plan: number;                                  // 図面の内寸（仕上げ面〜仕上げ面）
  fixPlan: number;                               // 最小に届かない所を広げた内寸
  finA: number; finB: number; finMin: number; off: [number, number];
  core: number | null; kutai: number | null;
  minSum: number;                                // 全部最小まで削ったときの内寸
  needKutai: number; minKutai: number;           // 躯体内法がこれ以上なら計画どおり／削れば成立
  est?: [number, number];                        // 芯々からの見込み内寸（芯→仕上げ 大〜小）
  avail?: number; diff?: number;                 // 使える内寸と余り（実測、なければ見込み）
  basis: 'kutai' | 'core' | 'none';
  status: 'ok' | 'cut' | 'fail' | 'unknown';
  steps: PlanStep[];
}

const PRI = { clo: 1, room: 2, fin: 3, wall: 4, cor: 5, kit: 6, wet: 7, unit: 9 };
const PRI_NAME: Record<number, string> = { 1: '収納', 2: '居室', 3: '下地を薄く', 4: '壁の構成', 5: '廊下', 6: 'キッチン', 7: '水回り', 9: 'ユニット' };
export const priName = (p: number) => PRI_NAME[p] ?? `${p}`;

/** 壁を薄くできる構成（その壁にある建具の対象壁厚に入るもの） */
function thinnest(S: BandsModel, wt: string, doorsOn: BDoor[]): { k: string; t: number } {
  const cur = { k: wt, t: S.walls[wt]?.t ?? 70 };
  let best = cur;
  for (const [k, w] of Object.entries(S.walls)) {
    if (w.t >= best.t) continue;
    if (doorsOn.some((d) => !d.unit && (w.t < d.wallMin || w.t > d.wallMax))) continue;
    best = { k, t: w.t };
  }
  return best;
}

export function planLines(S: BandsModel): PlanLine[] {
  const g = geoB(S);
  const RU = S.rules;
  const fin = (id: string, k: 'finA' | 'finB') => Number(S.frame?.[id]?.[k] ?? S.h.fin ?? 50);
  const finMin = Number(S.h.finMin ?? 25);
  const off = Number(S.h.offCore ?? 175);
  const offR: [number, number] = [Number(S.h.offMax ?? 200), Number(S.h.offMin ?? 150)];
  const roomPri = (id: string) => {
    const r = S.rooms.find((x) => x.id === id);
    if (r?.cut != null) return r.cut;
    if (S.units.some((u) => (g.band[u.band]?.seg[u.seg]?.s.room ?? u.seg) === id)) return PRI.unit;
    return r?.wet ? PRI.wet : r?.corridor ? PRI.cor : PRI.room;
  };
  const out: PlanLine[] = [];
  const finish = (L: Omit<PlanLine, 'fixPlan' | 'minSum' | 'needKutai' | 'minKutai' | 'basis' | 'status' | 'steps' | 'avail' | 'diff' | 'est'>): PlanLine => {
    const minSum = L.items.reduce((a, x) => a + x.min, 0);
    const fixPlan = L.items.reduce((a, x) => a + Math.max(x.now, x.min), 0);   // 最小に届かない所を直した計画
    const needKutai = fixPlan + L.finA + L.finB;
    const minKutai = minSum + finMin * 2;
    const est = L.core != null ? [L.core - offR[0] * 2, L.core - offR[1] * 2] as [number, number] : undefined;
    let avail: number | undefined, basis: PlanLine['basis'] = 'none';
    if (L.kutai != null) { avail = L.kutai - L.finA - L.finB; basis = 'kutai'; }
    else if (L.core != null) { avail = L.core - off * 2; basis = 'core'; }
    const diff = avail != null ? avail - fixPlan : undefined;
    const steps: PlanStep[] = [];
    // 1) 最小に届かない所を広げる
    for (const x of L.items) if (x.min - x.now > 0.5) steps.push({ path: x.path, label: x.label, take: -(x.min - x.now), to: x.kind === 'wall' ? x.alt! : x.min });
    // 2) 使える内寸（無ければ今の図面の合計）に収まるまで、削っても困らない所から削る
    let need = fixPlan - (avail ?? L.plan);
    let status: PlanLine['status'] = basis === 'none' ? 'unknown' : 'ok';
    if (need > 0.5) {
      const fins: PlanItem[] = basis === 'kutai' ? [
        { path: `k.${L.id}.finA`, label: `仕上げ代 ${L.axis === 'y' ? '北' : '西'}`, kind: 'fin', now: L.finA, min: finMin, why: `最小${finMin}（GL工法など。躯体の精度による）`, pri: PRI.fin, zone: '' },
        { path: `k.${L.id}.finB`, label: `仕上げ代 ${L.axis === 'y' ? '南' : '東'}`, kind: 'fin', now: L.finB, min: finMin, why: `最小${finMin}`, pri: PRI.fin, zone: '' },
      ] : [];
      const cands = [...L.items, ...fins].filter((x) => x.now - x.min > 0.5 && x.pri < PRI.unit).sort((a, b) => a.pri - b.pri || (b.now - b.min) - (a.now - a.min));
      for (const c of cands) {
        if (need <= 0.5) break;
        const slack = c.now - c.min;
        const take = c.kind === 'wall' ? slack : Math.min(slack, need);   // 壁は構成ごと変わる
        steps.push({ path: c.path, label: c.label, take, to: c.kind === 'wall' ? c.alt! : c.now - take });
        need -= take;
      }
      if (basis !== 'none') status = need <= 0.5 ? 'cut' : 'fail';
    }
    return { ...L, fixPlan, minSum, needKutai, minKutai, est, avail, diff, basis, status, steps };
  };

  // 東西：帯ごと
  for (const b of S.bands) {
    const id = `x-${b.id}`;
    const items: PlanItem[] = b.segs.map((s) => {
      const gx = g.band[b.id].seg[s.id];
      const now = gx.x1 - gx.x0;
      const zone = s.room ?? s.id;
      if (s.k === 'fix') return { path: `m.${b.id}.${s.id}`, label: s.l, kind: 'fix', now, min: now, why: '躯体（動かせない）', pri: 99, zone };
      if (s.k === 'wall') {
        const ds = S.doors.filter((d) => 'band' in d.on && d.on.band === b.id && d.on.seg === s.id);
        const th = thinnest(S, s.wt ?? 'W45', ds);
        return { path: `wt.${b.id}.${s.id}`, label: s.l, kind: 'wall', now, min: th.t, alt: th.k, why: th.k !== s.wt ? `${th.k}（${th.t}）にできる${ds.length ? '・建具の対象壁厚内' : ''}` : ds.length ? '建具の対象壁厚でこれ以上薄くできない' : 'いちばん薄い構成', pri: PRI.wall, zone };
      }
      const why: [number, string][] = [];
      if (s.min) why.push([s.min, s.minWhy ?? '指定']);
      const r = S.rooms.find((x) => x.id === zone);
      if (r?.corridor) why.push([RU.corridor, `廊下の基準${RU.corridor}`]);
      S.units.forEach((u) => { if (u.band === b.id && u.seg === s.id) why.push([u.needX, `${u.n.replace('UB ', 'UB ')} 据付${fmt(u.needX)}`]); });
      S.fix.forEach((x) => { if (x.band === b.id && x.seg === s.id) why.push([x.along === 'x' ? x.W : x.D, `${x.n.split(' ')[0]} ${x.along === 'x' ? 'W' : 'D'}${fmt(x.along === 'x' ? x.W : x.D)}`]); });
      S.doors.forEach((d) => { if ('sep' in d.on && d.on.seg === s.id && d.on.sep === b.id) why.push([d.W, `${d.n.split('（')[0]} 枠外W${fmt(d.W)}`]); });
      const top = why.reduce((a, x) => (x[0] > a[0] ? x : a), [0, '最小なし（どこまで削るかは打合せ）'] as [number, string]);
      return { path: `m.${b.id}.${s.id}`, label: s.l, kind: 'room', now, min: top[0], why: top[1], pri: roomPri(zone), zone };
    });
    out.push(finish({ id, name: frameName(S, id), axis: 'x', items, plan: g.band[b.id].sum, finA: fin(id, 'finA'), finB: fin(id, 'finB'), finMin, off: offR,
      core: S.frame?.[id]?.core ?? null, kutai: S.frame?.[id]?.kutai ?? null }));
  }

  // 南北：帯の奥行きと帯の間の壁
  const items: PlanItem[] = [];
  S.bands.forEach((b) => {
    const why: [number, string][] = [];
    if (b.min) why.push([b.min, b.minWhy ?? '指定']);
    S.units.forEach((u) => { if (u.band === b.id) why.push([u.needY, `${u.n.replace('UB ', 'UB ')} 据付${fmt(u.needY)}`]); });
    S.fix.forEach((x) => { if (x.band === b.id) why.push([x.along === 'y' ? x.W : x.D, `${x.n.split(' ')[0]} ${x.along === 'y' ? 'W' : 'D'}${fmt(x.along === 'y' ? x.W : x.D)}`]); });
    S.doors.forEach((d) => { if ('band' in d.on && d.on.band === b.id) why.push([d.W, `${d.n.split('（')[0]} 枠外W${fmt(d.W)}`]); });
    const top = why.reduce((a, x) => (x[0] > a[0] ? x : a), [0, '最小なし（どこまで削るかは打合せ）'] as [number, string]);
    const rooms = b.segs.filter((s) => s.k === 'room').map((s) => s.room ?? s.id);
    const pri = Math.max(...rooms.map(roomPri));   // 帯は中のいちばん削りにくい部屋に合わせる
    items.push({ path: `mh.${b.id}`, label: `${b.name}の奥行き`, kind: 'room', now: b.d, min: top[0], why: top[1], pri, zone: rooms[0] ?? b.id });
    if (b.sep) {
      const ds = S.doors.filter((d) => 'sep' in d.on && d.on.sep === b.id);
      const t = S.walls[b.sep.wt]?.t ?? 70;
      const th = thinnest(S, b.sep.wt, ds);
      items.push({ path: `ws.${b.id}`, label: `${b.name}の南の壁`, kind: 'wall', now: t, min: th.t, alt: th.k, why: th.k !== b.sep.wt ? `${th.k}（${th.t}）にできる` : 'これ以上薄くできない', pri: PRI.wall, zone: '' });
    }
  });
  out.push(finish({ id: 'y', name: frameName(S, 'y'), axis: 'y', items, plan: g.Hy, finA: fin('y', 'finA'), finB: fin('y', 'finB'), finMin, off: offR,
    core: S.frame?.y?.core ?? null, kutai: S.frame?.y?.kutai ?? null }));
  return out;
}

/** 一覧タブに並べる path */
export function listRowsB(S: BandsModel): { group: string; paths: string[] }[] {
  return [
    ...S.bands.map((b) => ({ group: `${b.name}`, paths: [`mh.${b.id}`, ...b.segs.map((s) => (s.k === 'wall' ? `wt.${b.id}.${s.id}` : `m.${b.id}.${s.id}`)), ...(b.sep ? [`ws.${b.id}`] : [])] })),
    { group: '高さ・躯体・床', paths: Object.keys(S.h).map((k) => `h.${k}`) },
    { group: '建具', paths: S.doors.flatMap((d, i) => (d.unit ? ['W'] : ['W', 'H', 'eff', 'wallMin', 'wallMax']).map((k) => `d.${i}.${k}`)) },
    { group: '器具', paths: S.fix.flatMap((_, i) => ['W', 'D'].map((k) => `fx.${i}.${k}`)) },
    { group: 'ユニット', paths: S.units.flatMap((_, i) => ['needX', 'needY', 'outX', 'outY', 'floorSL'].map((k) => `u.${i}.${k}`)) },
    ...(S.elec?.length ? [{ group: '電気（位置・高さ）', paths: S.elec.flatMap((e, i) => e.off ? [] : [`e.${i}.at`, ...(e.side === 'C' ? [`e.${i}.at2`] : []), ...(e.h != null ? [`e.${i}.h`] : [])]) }] : []),
    ...(S.elec?.length ? [{ group: '電気（スイッチ・回路）', paths: S.elec.flatMap((e, i) => e.off ? [] : [
      ...(e.k === 'switch' ? [`e.${i}.way`, `e.${i}.cnt`] : []), ...(SW_TARGET.includes(e.k) ? [`e.${i}.sw`] : []), `e.${i}.c`]) }] : []),
    { group: '内寸計画（躯体と仕上げ代）', paths: frameLines(S).flatMap((l) => ['core', 'kutai', 'finA', 'finB'].map((k) => `k.${l}.${k}`)) },
  ];
}

export function choicesB(path: string, S: BandsModel): { v: string; l: string }[] | null {
  const p = path.split('.');
  if (p[0] === 'wt' || p[0] === 'ws') return Object.entries(S.walls).map(([k, w]) => ({ v: k, l: `${k}　${w.n}（${w.t}）` }));
  if (p[0] === 'e' && p[2] === 'sw') return [{ v: '-', l: 'なし' }, ...(S.elec ?? []).filter((e) => !e.off && e.k === 'switch' && e.id).map((e) => ({ v: e.id!, l: `${elecShort(e)}（${e.id}）` }))];
  if (p[0] === 'e' && p[2] === 'c') return [{ v: '-', l: 'なし' }, ...(S.circuits ?? []).map((c) => ({ v: c.id, l: `${c.id}　${c.n}${c.ded ? '（専用）' : ''}` }))];
  if (p[0] === 'e' && p[2] === 'way') return [{ v: '0', l: '片切' }, { v: '3', l: '3路' }, { v: '4', l: '4路' }];
  if (p[0] === 'h' && typeof S.h[p[1]] === 'string') {
    if (p[1].startsWith('floor')) return Object.entries(S.floors).map(([k, x]) => ({ v: k, l: `${k}　${x.n}` }));
    return null;
  }
  return null;
}

export { WALLS, FLOORS };

export const doorNo = (S: BandsModel, i: number) => S.doors[i]?.no ?? `D${i + 1}`;

/** 展開図の壁の範囲：平面のどの軸で、どこからどこまでか */
export function elevSpan(g: Geo, e: BElev): { axis: 'x' | 'y'; o: number; W: number } {
  const b = g.band[e.width.band];
  if (e.width.seg) {
    const a = b.seg[e.width.seg], z = b.seg[e.width.seg2 ?? e.width.seg];
    return { axis: 'x', o: a.x0, W: z.x1 - a.x0 };
  }
  const z = g.band[e.width.band2 ?? e.width.band];
  return { axis: 'y', o: b.y0, W: z.y1 - b.y0 };
}

/** 電気の文字の項目・回路の見せ方（null＝ふつうに数字で見せる） */
export function showElecB(S: BandsModel, path: string, v: number | string | null): string | null {
  const p = path.split('.');
  if (p[0] === 'cc') {
    if (v == null || v === '-' || v === '') return 'なし';
    try { const c = JSON.parse(String(v)) as BCircuit; return `${p.slice(1).join('.')} ${c.n}${c.ded ? '（専用）' : ''}`; } catch { return String(v); }
  }
  if (p[0] !== 'e') return null;
  if (p[2] === 'way') return v === 3 || v === '3' ? '3路' : v === 4 || v === '4' ? '4路' : '片切';
  if (p[2] === 'sw' || p[2] === 'c') {
    if (v == null || v === '-' || v === '') return 'なし';
    if (p[2] === 'sw') { const s = (S.elec ?? []).find((e) => !e.off && e.id === v); return s ? `${elecShort(s)}（${v}）` : String(v); }
    const c = S.circuits?.find((x) => x.id === v); return c ? `${c.id} ${c.n}` : String(v);
  }
  return null;
}
