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

export interface BSeg { id: string; l: string; p: number; k: 'room' | 'wall' | 'fix'; room?: string; wt?: string }
export interface Band {
  id: string; name: string; d: number;          // 奥行き（南北）
  segs: BSeg[];
  sep?: { wt: string; segs: [string, string] };  // この帯の下（南側）の壁：区間 from〜to の範囲
}
export interface Room { id: string; n: string; ch: string; floor?: string; wet?: boolean; corridor?: boolean; noCeil?: boolean }  // floor は床構成を持つ h のキー
export interface BDoor {
  n: string; type: 'hinged' | 'sliding' | 'folding';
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
export interface BBeam { n: string; room: string; bottom: string; near?: number[] }   // near＝下を通る建具の番号
export interface ElevItem { layer: 'kigu' | 'tategu' | 'denki' | 'kutai'; label?: string; lp?: 'top' | 'mid' | 'bottom'; kind?: 'hinged' | 'sliding' | 'box'; x: number | string; w: number | string; y0: number | string; y1: number | string }
export interface BElev {
  key: string; name: string; room: string;
  width: { band: string; seg?: string } ;        // seg あり＝区間の幅、なし＝帯の奥行き
  items: ElevItem[];
}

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
  h: Record<string, number | string>;
  hl: Record<string, string>;                    // h の日本語名
  doors: BDoor[];
  fix: BFix[];
  units: BUnit[];
  beams: BBeam[];
  elevs: BElev[];
  /** 見積・仕様書から拾った、図に描かない仕様（部屋ごと） */
  specs?: { room: string; items: string[] }[];
}

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

export function applyB(base: BandsModel, ov: Overrides): BandsModel {
  const S = clone(base);
  for (const [path, v] of Object.entries(ov)) {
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
    }
  }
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
  }
  return null;
}

export function pathLabelB(base: BandsModel, path: string): string {
  const p = path.split('.');
  const band = base.bands.find((b) => b.id === p[1]);
  const D: Record<string, string> = { W: '枠外W', H: '枠外H', eff: '有効開口', wallMin: '対象壁厚 最小', wallMax: '対象壁厚 最大', type: '種類' };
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
  const add = (lv: Level, t: string, val: string, fix: string, zone: string) => A.push({ lv, t, val, fix, zone });
  const g = geoB(S);
  const f = fmt;
  const H = S.h;
  const RU = S.rules;
  const room = (id: string) => S.rooms.find((r) => r.id === id);
  const ch = (id: string) => hv(S, room(id)?.ch ?? 'chRoom');
  const slab = Number(H.slab), fl = Number(H.fl);

  // 1. 図面の寸法がそろっているか（帯ごとの幅、縦の合計）
  const sums = S.bands.map((b) => ({ b, sum: g.band[b.id].sum }));
  const maxW = Math.max(...sums.map((x) => x.sum));
  for (const { b, sum } of sums) {
    if (maxW - sum > RU.closeTol) add('wa', `${b.name}の幅がほかの帯と合わない`, `${f(sum)}／最大${f(maxW)}（差${f(maxW - sum)}）`, '図面に寸法の抜けがある。現場で区間を実測して入れる', b.segs.find((s) => s.k === 'room')?.room ?? b.id);
  }
  if (S.totals.y) {
    const d = S.totals.y - g.Hy;
    if (Math.abs(d) > RU.closeTol) add('wa', '縦（南北）の合計が図面の全体寸法と合わない', `帯の合計${f(g.Hy)}／図面${f(S.totals.y)}（差${f(d)}）${S.totals.note ? `　${S.totals.note}` : ''}`, '帯の奥行きを実測して入れる', '');
  }

  // 2. 廊下の有効幅
  for (const r of S.rooms.filter((x) => x.corridor)) {
    const w = roomMinWidth(S, g, r.id);
    add(w >= RU.corridor ? 'ok' : 'ng', `${r.n}の有効幅`, `${f(w)}mm（基準${RU.corridor}以上）`, w >= RU.corridor ? '' : '隣の壁を薄い構成に変えるか、器具を浅くする', r.id);
  }

  // 3. 器具が入るか
  for (const x of S.fix) {
    const r = fixRect(g, x);
    if (!r) continue;
    const bw = r.x1 - r.x0, bd = r.y1 - r.y0;
    const along = x.along === 'x' ? bw : bd, across = x.along === 'x' ? bd : bw;
    const ok = x.W <= along && x.D <= across;
    add(ok ? 'ok' : 'ng', `${x.n} が入るか`, `W${f(x.W)}×D${f(x.D)}／あき${f(along)}×${f(across)}`, ok ? '' : '器具サイズを変えるか、区間を広げる', r.zone);
  }

  // 4. ユニット（UBなど）：据付必要寸法と高さ
  for (const u of S.units) {
    const sx = g.band[u.band]?.seg[u.seg];
    if (!sx) continue;
    const ax = sx.x1 - sx.x0, ay = g.band[u.band].y1 - g.band[u.band].y0;
    const okX = u.needX <= ax, okY = u.needY <= ay;
    add(okX && okY ? 'ok' : 'ng', `${u.n} 据付寸法`, `必要${f(u.needX)}×${f(u.needY)}／あき${f(ax)}×${f(ay)}`,
      okX && okY ? '' : `${!okY ? `南北が${f(u.needY - ay)}足りない` : ''}${!okX ? `東西が${f(u.needX - ax)}足りない` : ''}。壁位置を振るか、壁を薄い構成に（解体後に実測必須）`, sx.s.room ?? u.seg);
    const need = Number(H[u.needH]);
    add(need <= slab ? 'ok' : 'ng', `${u.n} 据付高さ`, `必要SL+${f(need)}／上階スラブ下SL+${f(slab)}（あき${f(slab - need)}）`, need <= slab ? '' : '据付高さの低いタイプに変える', sx.s.room ?? u.seg);
    add(Math.abs(u.floorSL - fl) <= 10 ? 'ok' : 'wa', `${u.n} と床の段差`, `UB床SL+${f(u.floorSL)}／FL＝SL+${f(fl)}（段差${f(u.floorSL - fl)}）`, '入口の段差を元請と確認（またぎ高さ）', sx.s.room ?? u.seg);
  }

  // 5. 天井懐
  for (const r of S.rooms.filter((x) => !x.noCeil)) {
    const c = ch(r.id);
    const fu = slab - fl - c;
    add(fu >= RU.downlight ? 'ok' : 'ng', `${r.n}の天井懐`, `${f(fu)}mm（CH${f(c)}、ダウンライト${RU.downlight}以上）`, fu >= RU.downlight ? '' : `CHを${f(slab - fl - RU.downlight)}以下に`, r.id);
  }

  // 6. 建具：開口、壁厚、高さ（両側の天井・梁）
  S.doors.forEach((d) => {
    let len = 0, wallT = 0, zone = d.rooms[0];
    if ('sep' in d.on) {
      const sp = g.sep[d.on.sep];
      const sx = g.band[d.on.sep]?.seg[d.on.seg];
      len = sx ? sx.x1 - sx.x0 : 0;
      wallT = sp?.t ?? 0;
    } else {
      const sx = g.band[d.on.band]?.seg[d.on.seg];
      len = g.band[d.on.band].y1 - g.band[d.on.band].y0;
      wallT = sx ? sx.x1 - sx.x0 : 0;
    }
    add(d.W <= len ? 'ok' : 'ng', `${d.n} 開口幅`, `枠外W${f(d.W)}／壁の長さ${f(len)}`, d.W <= len ? '' : `W${f(len)}以下に詰めて発注するか、壁を${f(d.W - len)}広げる`, zone);
    if (d.unit) return;
    const okT = wallT >= d.wallMin && wallT <= d.wallMax;
    add(okT ? 'ok' : 'ng', `${d.n} 壁厚`, `壁${f(wallT)}／対象壁厚${f(d.wallMin)}〜${f(d.wallMax)}`, okT ? '' : '対象壁厚に入る壁構成に変えるか、枠の型を変える', zone);
    const lims = d.rooms.map((r) => ({ r, c: ch(r) }));
    S.beams.forEach((b) => { if (b.near?.includes(S.doors.indexOf(d))) lims.push({ r: b.room, c: hv(S, b.bottom) }); });
    const low = lims.reduce((a, b) => (b.c < a.c ? b : a));
    add(d.H <= low.c ? 'ok' : 'ng', `${d.n} 高さ`, `枠外H${f(d.H)}／${room(low.r)?.n ?? low.r}の天井・梁 FL${f(low.c)}`,
      d.H <= low.c ? '' : `枠外H${f(low.c)}以下に詰めて発注するか、扉位置の天井を上げる（図面のCHは扉の位置で実測）`, zone);
    if (d.note) add('wa', `${d.n} 施工注意`, d.note, '', zone);
  });

  // 7. 二重床：支持脚と排水
  for (const r of S.rooms) {
    const ft = r.floor ? S.floors[String(H[r.floor])] : undefined;
    if (!ft || ft.raised === false) continue;
    const leg = fl - floorThick(ft);
    const ok = leg >= Number(H.legMin) && leg <= Number(H.legMax);
    add(ok ? 'ok' : 'ng', `${r.n}の置床（支持脚）`, `脚${f(leg)}mm＝FL${f(fl)}−床${f(floorThick(ft))}（調整${f(Number(H.legMin))}〜${f(Number(H.legMax))}）`, ok ? '' : '脚の型か FL を見直す', r.id);
    if (r.wet) {
      const run = Number(H.drainRun);
      if (!(run > 0)) add('wa', `${r.n}の排水の勾配`, `横引き長さが未入力（床下有効${f(leg)}mm）`, '器具から立て管（PS）までの横引き長さを測って入れる', r.id);
      else {
        const need = Number(H.drainOD) + run / Number(H.drainSlope) + 10;
        add(need <= leg ? 'ok' : 'ng', `${r.n}の排水の勾配`, `必要${f(need)}／床下有効${f(leg)}`, need <= leg ? '' : `FLをSL+${f(need + floorThick(ft))}以上に`, r.id);
      }
    }
  }
  return A;
}

/** 一覧タブに並べる path */
export function listRowsB(S: BandsModel): { group: string; paths: string[] }[] {
  return [
    ...S.bands.map((b) => ({ group: `${b.name}`, paths: [`mh.${b.id}`, ...b.segs.map((s) => (s.k === 'wall' ? `wt.${b.id}.${s.id}` : `m.${b.id}.${s.id}`)), ...(b.sep ? [`ws.${b.id}`] : [])] })),
    { group: '高さ・躯体・床', paths: Object.keys(S.h).map((k) => `h.${k}`) },
    { group: '建具', paths: S.doors.flatMap((d, i) => (d.unit ? ['W'] : ['W', 'H', 'eff', 'wallMin', 'wallMax']).map((k) => `d.${i}.${k}`)) },
    { group: '器具', paths: S.fix.flatMap((_, i) => ['W', 'D'].map((k) => `fx.${i}.${k}`)) },
    { group: 'ユニット', paths: S.units.flatMap((_, i) => ['needX', 'needY', 'outX', 'outY', 'floorSL'].map((k) => `u.${i}.${k}`)) },
  ];
}

export function choicesB(path: string, S: BandsModel): { v: string; l: string }[] | null {
  const p = path.split('.');
  if (p[0] === 'wt' || p[0] === 'ws') return Object.entries(S.walls).map(([k, w]) => ({ v: k, l: `${k}　${w.n}（${w.t}）` }));
  if (p[0] === 'h' && typeof S.h[p[1]] === 'string') {
    if (p[1].startsWith('floor')) return Object.entries(S.floors).map(([k, x]) => ({ v: k, l: `${k}　${x.n}` }));
    return null;
  }
  return null;
}

export { WALLS, FLOORS };
