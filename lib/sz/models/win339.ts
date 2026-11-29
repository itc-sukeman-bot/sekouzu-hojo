/**
 * 26-155 ウィン青山339号室（1K・約27㎡）。北＝玄関、南＝バルコニー。
 * 起こした図面：eims「選んでいただく箇所」p.4 平面レイアウトプラン After、
 *   LIXIL UB承認図 BW-1014LBE（2026-11-06）、LIXIL 建具承認図 ラシッサS 2点（2026-11-09）、
 *   eims 修正お見積書（2026-07-17：造作キッチンW900・洗面台・洗濯機置場新設・UB交換・フリーフロア4㎡）
 * 値の根拠と仮置きは assumptions に書く。
 */
import { FLOORS, WALLS } from '../model';
import type { BandsModel } from '../grid';

export const WIN339: BandsModel = {
  kind: 'bands',
  project: '26-155 ウィン青山339号室',
  source: 'eims 平面レイアウトプラン After／LIXIL UB承認図 BW-1014LBE／LIXIL 建具承認図 ラシッサS×2／eims 修正見積 2026-07-17',
  assumptions: [
    '浴室の帯の西端「躯体 55」は図面に寸法が無く、帯の幅をほかの帯（2,745）にそろえるための差',
    '洋室は直天井（CH2,544 がスラブ下）と仮定し、上階スラブ下＝SL+2,694。FL＝SL+150、トイレ・洗面・洗濯の CH2,200 も図面に無いので仮置き（要実測）',
    '居室・廊下の床はフロアタイル直貼り、トイレ・洗面・洗濯だけ置床（見積「フリーフロアによる床上げ 4㎡」）。置床の構成は OF2 と仮定',
    '便器の大きさ W400×D710 は仮置き（INAX BC-110STU の図面で確認）',
    '洋室の奥行き 4,680 は図面左の寸法（2,100＋2,215＋365）。右の寸法 4,780 とは 100 違う',
    'CH1,972 は図面の玄関付近の表記。扉の位置の天井高は実測で確認',
    '廊下の有効幅の基準 750 は一般値（事業主のルールがあれば差し替え）',
  ],
  rules: { corridor: 750, downlight: 85, swH: [1100, 1200], closeTol: 20 },
  walls: WALLS,
  floors: {
    FT: { n: 'フロアタイル（既存床に直貼り）', layers: [['フロアタイル', 2.5]], raised: false },
    ...FLOORS,
  },
  bands: [
    {
      id: 'b1', name: '玄関・キッチンの帯', d: 1200,
      segs: [
        { id: 'ps', l: '躯体・PS', p: 1225, k: 'fix' },
        { id: 'kit', l: 'キッチン', p: 660, k: 'room', room: 'kit' },
        { id: 'cor', l: '廊下', p: 860, k: 'room', room: 'cor' },
      ],
      sep: { wt: 'W45', segs: ['ps', 'kit'] },
    },
    {
      id: 'b2', name: '浴室の帯', d: 1100,
      segs: [
        { id: 'col', l: '躯体（寸法なし）', p: 55, k: 'fix' },
        { id: 'ub', l: '浴室（UB）', p: 1760, k: 'room', room: 'ub' },
        { id: 'wub', l: '壁 浴室｜廊下', p: 70, k: 'wall', wt: 'W45' },
        { id: 'cor', l: '廊下', p: 860, k: 'room', room: 'cor' },
      ],
      sep: { wt: 'W45', segs: ['col', 'wub'] },
    },
    {
      id: 'b3', name: 'トイレ・洗面・洗濯の帯', d: 1445,
      segs: [
        { id: 's1', l: '洗面', p: 220, k: 'room', room: 'san' },
        { id: 's2', l: 'トイレ', p: 955, k: 'room', room: 'san' },
        { id: 's3', l: '洗濯', p: 640, k: 'room', room: 'san' },
        { id: 'wsd', l: '壁 洗面室｜廊下（引戸）', p: 70, k: 'wall', wt: 'W45' },
        { id: 'cor', l: '廊下', p: 860, k: 'room', room: 'cor' },
      ],
      sep: { wt: 'W45', segs: ['s1', 'cor'] },
    },
    {
      id: 'b4', name: '洋室の帯', d: 4680,
      segs: [
        { id: 'clo', l: 'クローゼット', p: 380, k: 'room', room: 'clo' },
        { id: 'room', l: '洋室 9畳', p: 2365, k: 'room', room: 'room' },
      ],
    },
  ],
  totals: { y: 8825, note: '図面右の寸法 4,045＋4,780。左の寸法の合計は 8,425 で、右とも 400 違う' },
  rooms: [
    { id: 'kit', n: 'キッチン', ch: 'chCor', floor: 'floorRoom' },
    { id: 'cor', n: '廊下', ch: 'chCor', floor: 'floorRoom', corridor: true },
    { id: 'ub', n: '浴室', ch: 'chCor', noCeil: true },
    { id: 'san', n: 'トイレ・洗面・洗濯', ch: 'chSan', floor: 'floorWet', wet: true },
    { id: 'clo', n: 'クローゼット', ch: 'chClo' },
    { id: 'room', n: '洋室（直天井）', ch: 'chRoom', floor: 'floorRoom', noCeil: true },
  ],
  h: {
    slab: 2694, fl: 150,
    chCor: 1972, chRoom: 2544, chClo: 1995, chSan: 2200,
    beamDoor: 2184, beamWin: 1935,
    ubH: 2494, counter: 850, fridgeH: 800, hanger: 1750,
    floorRoom: 'FT', floorWet: 'OF2', legMin: 50, legMax: 200,
    drainOD: 60, drainSlope: 50, drainRun: 0,
  },
  hl: {
    slab: '上階スラブ下 SL+', fl: '床 FL＝SL+',
    chCor: '廊下・キッチン CH', chRoom: '洋室 CH', chClo: 'クローゼット CH', chSan: 'トイレ・洗面・洗濯 CH',
    beamDoor: '洋室 入口側の梁下 FL', beamWin: '洋室 窓側の下がり FL',
    ubH: 'UB 据付必要高さ SL+', counter: 'キッチン天端 FL', fridgeH: '冷蔵庫（下段）高さ', hanger: 'ハンガーパイプ FL',
    floorRoom: '洋室・廊下の床構成', floorWet: '水回りの床構成', legMin: '支持脚 最小', legMax: '支持脚 最大',
    drainOD: '排水管 外径', drainSlope: '排水勾配 1/', drainRun: '排水 横引き長さ',
  },
  doors: [
    {
      n: '開き戸 W850（廊下｜洋室）', type: 'hinged', W: 850, H: 2033, wallMin: 59, wallMax: 70,
      on: { sep: 'b3', seg: 'cor' }, rooms: ['cor', 'room'],
    },
    {
      n: '上吊片引戸 W1450（廊下｜洗面室）', type: 'sliding', W: 1450, H: 2033, wallMin: 64, wallMax: 70,
      on: { band: 'b3', seg: 'wsd' }, rooms: ['cor', 'san'],
      note: 'LIXIL施工注意：枠の取付に見込み45以上の木枠、壁材に合板。軽量鉄骨と干渉する所は厚さ40以上の木枠',
    },
  ],
  fix: [
    { n: '造作キッチン W900 D600（下段冷蔵庫）', band: 'b1', seg: 'kit', W: 900, D: 600, along: 'y', at: 'end', side: 'W' },
    { n: '洗面 390角', room: 'san', W: 390, D: 390, along: 'x', at: 'start', side: 'N' },
    { n: '便器 INAX BC-110STU', band: 'b3', seg: 's2', W: 400, D: 710, along: 'x', at: 'start', side: 'S' },
    { n: '洗濯機パン 640', band: 'b3', seg: 's3', W: 640, D: 640, along: 'x', at: 'start', side: 'S' },
  ],
  units: [
    { n: 'UB LIXIL BW-1014LBE', band: 'b2', seg: 'ub', needX: 1480, needY: 1110, needH: 'ubH', floorSL: 189 },
  ],
  beams: [
    { n: '洋室 入口側の梁', room: 'room', bottom: 'beamDoor', near: [0] },
    { n: '洋室 窓側の下がり天井', room: 'room', bottom: 'beamWin' },
  ],
  elevs: [
    {
      key: 'K', name: 'キッチン面', room: 'kit', width: { band: 'b1' },
      items: [
        { layer: 'kigu', label: '造作キッチン', lp: 'top', x: 300, w: 900, y0: 0, y1: 'counter' },
        { layer: 'kigu', label: '冷蔵庫', lp: 'bottom', x: 350, w: 500, y0: 0, y1: 'fridgeH' },
      ],
    },
    {
      key: 'D', name: '廊下 南面（洋室の扉）', room: 'cor', width: { band: 'b3', seg: 'cor' },
      items: [{ layer: 'tategu', label: '開き戸', x: 5, w: 'd:0:W', y0: 0, y1: 'd:0:H' }],
    },
    {
      key: 'S', name: '廊下 西面（洗面室の引戸）', room: 'cor', width: { band: 'b3' },
      items: [{ layer: 'tategu', label: '上吊片引戸', x: 0, w: 'd:1:W', y0: 0, y1: 'd:1:H' }],
    },
    {
      key: 'U', name: '浴室（UB）', room: 'ub', width: { band: 'b2', seg: 'ub' },
      items: [{ layer: 'kigu', label: 'UB', x: 0, w: 'u:0:needX', y0: 'SL', y1: 'sl:ubH' }],
    },
    {
      key: 'R', name: '洋室 西面（クローゼット）', room: 'room', width: { band: 'b4' },
      items: [
        { layer: 'tategu', label: 'クローゼット', x: 0, w: 2100, y0: 0, y1: 'chClo' },
        { layer: 'tategu', label: 'クローゼット', x: 2100, w: 2215, y0: 0, y1: 'chClo' },
        { layer: 'tategu', x: 0, w: 4315, y0: 'hanger', y1: 'hanger' },
        { layer: 'kutai', label: '下がり', x: 4315, w: 365, y0: 'beamWin', y1: 'sl:slab' },
      ],
    },
  ],
};
