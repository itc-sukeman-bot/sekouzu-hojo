/**
 * 施工図補助の図面データ（sz_drawings.model）。
 *
 * 値の持ち主は1か所だけ（引き継ぎ書「平面と展開図をつなぐルール」）。
 *  - 横の寸法：chains（南・北・奥行きの寸法チェーン）
 *  - 高さ：h
 *  - 建具：doors、器具：fix
 * 展開図は chains と h から組み立てるだけで、自分の値を持たない。
 * 実測は Overrides（path → 値）として上に重ねる。図面データ自体は書き換えない。
 */

export type SegKind = 'fix' | 'room' | 'wall';

export interface Seg {
  id: string;
  l: string;          // 表示名
  p: number;          // 図面の寸法（mm）
  k: SegKind;
  wt?: string;        // 壁のとき構成記号
}

export interface Chain {
  name: string;
  total: number | null;   // 全長の実測
  adj: string;            // 差を吸収する区間 id
  segs: Seg[];
}

export interface Door {
  id: string;
  n: string;
  W: number; H: number; mik: number;
  hinge: string; sw: string; swSide: string;
  wall: string;           // 'wcNorth' か top チェーンの壁 id
  under: 'wet' | 'beam';
  elev: string;           // 描く展開図
}

export interface Fixture {
  id: string;
  n: string;
  W: number;
  seg: string;            // 'bottom.wash' など
}

export interface Heights {
  slab: number; fl: number; flMax: number;
  chRoom: number; chWet: number; beam: number;
  counter: number; hoodBot: number; hoodH: number;
  shelf: number; shelfT: number; sw: number; kitD: number;
  fridgeH: number; basin: number; mirrorBot: number; mirrorH: number;
  wcShelf: number; outlet: number;
  wcNorth: string;
  /** 二重床：居室・水回りの床構成、支持脚の調整範囲、水回りの排水（外径・勾配1/n・横引き長さ。0＝未入力） */
  floorRoom: string; floorWet: string; legMin: number; legMax: number;
  drainOD: number; drainSlope: number; drainRun: number;
}

export interface WallType { n: string; t: number }

/** 二重床（置床）の構成。SL から 支持脚 → 層（下から順）→ FL。支持脚の高さは FL から逆算する */
export interface FloorType { n: string; layers: [string, number][] }
export const floorThick = (f: FloorType) => f.layers.reduce((a, l) => a + l[1], 0);

export interface Model {
  project: string;        // 例 '26-161 ピクセル新宿405号室'
  rules: { corridor: number; hoodMin: number; hoodMax: number; downlight: number; swH: [number, number] };
  walls: Record<string, WallType>;
  floors: Record<string, FloorType>;
  chains: Record<'bottom' | 'top' | 'depth', Chain>;
  h: Heights;
  doors: Door[];
  fix: Fixture[];
}

/** 実測の上書き。数値か文字（壁構成・開き勝手）。null は「上書きなし」 */
export type Overrides = Record<string, number | string>;

export const WALLS: Record<string, WallType> = {
  W45: { n: '木45角＋PB12.5両面', t: 70 },
  W45N: { n: '木45角＋PB9.5両面', t: 64 },
  W45S: { n: '木45角＋PB12.5片面', t: 57.5 },
  W45SN: { n: '木45角＋PB12.5＋シナ5.5両面', t: 81 },
  L45: { n: 'LGS45＋PB12.5両面', t: 70 },
  L50: { n: 'LGS50＋PB12.5両面', t: 75 },
  L65: { n: 'LGS65＋PB12.5両面', t: 90 },
  L50W: { n: 'LGS50＋PB二重両面', t: 94 },
};

export const FLOORS: Record<string, FloorType> = {
  OF1: { n: '置床（PB20＋合板12）＋フローリング12', layers: [['パーティクルボード', 20], ['捨て貼り合板', 12], ['フローリング', 12]] },
  OF2: { n: '置床（PB20＋合板12）＋CF1.8', layers: [['パーティクルボード', 20], ['捨て貼り合板', 12], ['クッションフロア', 1.8]] },
  OF3: { n: '置床（PB20）＋フローリング12', layers: [['パーティクルボード', 20], ['フローリング', 12]] },
  OF4: { n: '置床（PB20＋合板12）＋長尺シート2.5', layers: [['パーティクルボード', 20], ['捨て貼り合板', 12], ['長尺シート', 2.5]] },
  OF5: { n: '置床（PB20＋合板12）＋タイル10', layers: [['パーティクルボード', 20], ['捨て貼り合板', 12], ['タイル（接着）', 10]] },
};

/** ピクセル新宿405（試作と同じ値） */
export const PIXEL405: Model = {
  project: '26-161 ピクセル新宿405号室',
  rules: { corridor: 700, hoodMin: 800, hoodMax: 1000, downlight: 85, swH: [1100, 1200] },
  walls: WALLS,
  floors: FLOORS,
  chains: {
    bottom: {
      name: '南側（下）', total: null, adj: 'room', segs: [
        { id: 'ext', l: '外壁・サッシ', p: 115, k: 'fix' },
        { id: 'room', l: '居室', p: 3625, k: 'room' },
        { id: 'w1', l: '壁 居室｜水回り', p: 70, k: 'wall', wt: 'W45' },
        { id: 'wash', l: 'シャワー・洗面', p: 870, k: 'room' },
        { id: 'w2', l: '壁 シャワー｜脱衣', p: 70, k: 'wall', wt: 'W45' },
        { id: 'dat', l: '脱衣', p: 670, k: 'room' },
        { id: 'w3', l: '壁 脱衣｜トイレ', p: 70, k: 'wall', wt: 'W45' },
        { id: 'wc', l: 'トイレ', p: 650, k: 'room' },
        { id: 'w4', l: '壁 トイレ｜洗濯', p: 70, k: 'wall', wt: 'W45' },
        { id: 'laun', l: '洗濯（860−壁70）', p: 790, k: 'room' },
      ],
    },
    top: {
      name: '北側（上）', total: null, adj: 'room', segs: [
        { id: 'ext', l: '外壁・柱型', p: 430, k: 'fix' },
        { id: 'room', l: '居室', p: 2660, k: 'room' },
        { id: 'fridge', l: '冷蔵庫スペース', p: 650, k: 'room' },
        { id: 'kit', l: 'キッチン', p: 1200, k: 'room' },
        { id: 'w5', l: '壁 キッチン｜クローゼット', p: 70, k: 'wall', wt: 'W45' },
        { id: 'clo', l: 'クローゼット', p: 1915, k: 'room' },
        { id: 'end', l: '端部', p: 75, k: 'fix' },
      ],
    },
    depth: {
      name: '奥行き（南→北）', total: null, adj: 'cor', segs: [
        { id: 'sh', l: 'シャワーユニット側', p: 1010, k: 'room' },
        { id: 'bas', l: '洗面', p: 450, k: 'room' },
        { id: 'cor', l: '廊下（トイレ北壁含む）', p: 750, k: 'room' },
        { id: 'kz', l: 'キッチン帯', p: 600, k: 'room' },
      ],
    },
  },
  h: {
    slab: 2655, fl: 120, flMax: 215, chRoom: 2300, chWet: 2200, beam: 2015,
    counter: 850, hoodBot: 1740, hoodH: 200, shelf: 1850, shelfT: 24, sw: 1200, kitD: 500,
    fridgeH: 1850, basin: 750, mirrorBot: 1050, mirrorH: 508, wcShelf: 1700, outlet: 250,
    wcNorth: 'W45',
    floorRoom: 'OF1', floorWet: 'OF2', legMin: 50, legMax: 200,
    drainOD: 60, drainSlope: 50, drainRun: 0,
  },
  doors: [
    { id: 'wc', n: 'トイレ ヘムロック720', W: 610, H: 2000, mik: 70, hinge: '右', sw: '内開き', swSide: '左', wall: 'wcNorth', under: 'wet', elev: 'T' },
    { id: 'clo', n: 'クローゼット折戸 B1423', W: 1423, H: 2000, mik: 70, hinge: '—', sw: '折戸', swSide: '—', wall: 'w5', under: 'beam', elev: 'B' },
  ],
  fix: [
    { id: 'kit', n: 'キッチン toolbox W1200', W: 1200, seg: 'top.kit' },
    { id: 'fr', n: '冷蔵庫（650角スペース）', W: 650, seg: 'top.fridge' },
    { id: 'sh', n: 'シャワーユニット JSV0808（外寸800と仮定）', W: 800, seg: 'bottom.wash' },
    { id: 'mir', n: 'ミラー BA10449', W: 750, seg: 'bottom.wash' },
    { id: 'pan', n: '洗濯パン PWSP64H2W', W: 640, seg: 'bottom.laun' },
    { id: 'wcb', n: '便器 CF367（幅400と仮定）', W: 400, seg: 'bottom.wc' },
  ],
};

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

/**
 * 実測を重ねた「いまの図面」を作る。path の形：
 *   m.<chain>.<seg>   区間の実測       t.<chain>   全長の実測
 *   adj.<chain>       差の吸収先        wt.<chain>.<seg> 壁構成
 *   h.<key>           高さ             d.<i>.<key> 建具   fx.<i> 器具の必要W
 */
export function applyOverrides(base: Model, ov: Overrides): { S: Model; meas: Record<string, number> } {
  const S = clone(base);
  const meas: Record<string, number> = {};
  for (const [path, v] of Object.entries(ov)) {
    const p = path.split('.');
    const ck = p[1] as keyof Model['chains'];
    switch (p[0]) {
      case 'm': meas[`${p[1]}.${p[2]}`] = Number(v); break;
      case 't': if (S.chains[ck]) S.chains[ck].total = Number(v); break;
      case 'adj': if (S.chains[ck]) S.chains[ck].adj = String(v); break;
      case 'wt': { const s = S.chains[ck]?.segs.find((x) => x.id === p[2]); if (s) s.wt = String(v); break; }
      case 'h': (S.h as unknown as Record<string, number | string>)[p[1]] = typeof (S.h as unknown as Record<string, unknown>)[p[1]] === 'string' ? String(v) : Number(v); break;
      case 'd': { const d = S.doors[+p[1]] as unknown as Record<string, number | string>; if (d) d[p[2]] = typeof d[p[2]] === 'string' ? String(v) : Number(v); break; }
      case 'fx': { const x = S.fix[+p[1]]; if (x) x.W = Number(v); break; }
    }
  }
  return { S, meas };
}

/** 上書きのない「図面どおり」の値。編集シートの初期値と変更点の表示に使う */
export function planValue(base: Model, path: string): number | string | null {
  const p = path.split('.');
  const ck = p[1] as keyof Model['chains'];
  switch (p[0]) {
    case 'm': return base.chains[ck]?.segs.find((s) => s.id === p[2])?.p ?? null;
    case 't': return base.chains[ck]?.segs.reduce((a, s) => a + s.p, 0) ?? null;
    case 'adj': return base.chains[ck]?.adj ?? null;
    case 'wt': return base.chains[ck]?.segs.find((s) => s.id === p[2])?.wt ?? null;
    case 'h': return (base.h as unknown as Record<string, number | string>)[p[1]] ?? null;
    case 'd': return (base.doors[+p[1]] as unknown as Record<string, number | string>)?.[p[2]] ?? null;
    case 'fx': return base.fix[+p[1]]?.W ?? null;
  }
  return null;
}

/** path の日本語名（変更点・打合せ記録に出す） */
export function pathLabel(base: Model, path: string): string {
  const p = path.split('.');
  const ck = p[1] as keyof Model['chains'];
  const H: Record<string, string> = {
    slab: '上階スラブ下 SL+', fl: '床 FL＝SL+', flMax: '床高MAX SL+', chRoom: '居室 CH', chWet: '水回り CH',
    beam: '梁下 SL+', counter: 'キッチン天端 FL', hoodBot: 'フード下端 FL', hoodH: 'フード高さ', shelf: '枕棚 FL',
    shelfT: '枕棚厚', sw: 'スイッチ FL', kitD: 'キッチン奥行 D', fridgeH: '冷蔵庫高さ', basin: '洗面天端 FL',
    mirrorBot: 'ミラー下端 FL', mirrorH: 'ミラー高さ', wcShelf: 'トイレ棚 FL', outlet: 'コンセント FL', wcNorth: 'トイレ北壁の構成',
    floorRoom: '居室の床構成', floorWet: '水回りの床構成', legMin: '支持脚 最小', legMax: '支持脚 最大',
    drainOD: '排水管 外径', drainSlope: '排水勾配 1/', drainRun: '排水 横引き長さ',
  };
  const D: Record<string, string> = { W: '枠外W', H: '枠外H', mik: '見込み', sw: '開き', hinge: '吊元', swSide: 'スイッチ側' };
  switch (p[0]) {
    case 'm': return `${base.chains[ck]?.name}・${base.chains[ck]?.segs.find((s) => s.id === p[2])?.l ?? p[2]}`;
    case 't': return `${base.chains[ck]?.name}・全長`;
    case 'adj': return `${base.chains[ck]?.name}・差の吸収先`;
    case 'wt': return `${base.chains[ck]?.segs.find((s) => s.id === p[2])?.l ?? p[2]}の構成`;
    case 'h': return H[p[1]] ?? p[1];
    case 'd': return `${base.doors[+p[1]]?.n ?? '建具'} ${D[p[2]] ?? p[2]}`;
    case 'fx': return `${base.fix[+p[1]]?.n ?? '器具'} 必要W`;
  }
  return path;
}
