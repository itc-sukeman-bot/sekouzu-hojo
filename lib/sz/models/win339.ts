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
    '内寸計画：仕上げ代（躯体面→仕上げ面）は各50、最小25と仮置き。図面の芯々から見込むときは芯→仕上げ150〜200',
    '洋室は直天井（CH2,544 がスラブ下）と仮定し、上階スラブ下＝SL+2,694。FL＝SL+150、トイレ・洗面・洗濯の CH2,200 も図面に無いので仮置き（要実測）',
    '居室・廊下の床はフロアタイル直貼り、トイレ・洗面・洗濯だけ置床（見積「フリーフロアによる床上げ 4㎡」）。置床の構成は OF2 と仮定',
    '便器の大きさ W400×D710 は仮置き（INAX BC-110STU の図面で確認）',
    '洋室の奥行き 4,680 は図面左の寸法（2,100＋2,215＋365）。右の寸法 4,780 とは 100 違う',
    '洋室入口側の梁の幅300は仮置き（図面に無い）。仕上表の巾木・水回りの壁は見積に無いので仮置き',
    'CH1,972 は図面の玄関付近の表記。扉の位置の天井高は実測で確認',
    '廊下の有効幅の基準 750 は一般値（事業主のルールがあれば差し替え）',
    '引戸は南半分が開口、北へ引き込むと仮定。UB折戸は浴室の南東（洗面室側）、浴槽は西側・幅700と仮定（承認図で確認）',
  ],
  // 図面から読めず仮に置いた値（実測が入ると外れる）。これを使った NG は「NG（仮）」で、発注ではなく実測が先
  tmp: ['h.slab', 'h.fl', 'h.chCor', 'h.chSan', 'h.floorWet', 'mh.b4', 'm.b2.col', 'fx.2.W', 'fx.2.D'],
  datum: { x: 1885, y: 0, xName: 'X0＝廊下の西の仕上げ面（キッチン｜廊下）', yName: 'Y0＝北の仕上げ面（玄関側）' },
  entry: { band: 'b1', seg: 'cor', side: 'N' },
  // 電気：図面が無いので全部仮置き（見積の項目から起こした）。電気屋・現調で確定したら直す
  elecTmp: true,
  elecNote: '電気図は無い。eims 修正見積（スイッチ・電源の移動6・分電盤交換・IH・浴室乾燥機・エアコン・ウォシュレット電源・洗濯機置場・ライティングレール・インターホン位置変更）から一般的な位置・高さで仮置き。UBの換気 UFD-120A は2室換気（洗面・トイレも吸う）と仮定',
  circuits: [
    { id: 'C1', n: '照明（全室）・換気' },
    { id: 'C2', n: '洋室 コンセント' },
    { id: 'C3', n: 'キッチン コンセント・換気扇' },
    { id: 'C4', n: 'IH 1口', ded: true, v: 100, amp: 20 },
    { id: 'C5', n: 'エアコン', ded: true, v: 100, amp: 20 },
    { id: 'C6', n: '浴室乾燥機', ded: true, v: 100, amp: 20 },
    { id: 'C7', n: '洗濯機', ded: true, v: 100, amp: 20 },
    { id: 'C8', n: '洗面・トイレ コンセント' },
  ],
  elec: [
    { k: 'panel', n: '分電盤（交換・漏電ブレーカー付）', room: 'cor', side: 'E', at: 400, h: 1700, spec: '主幹は既存の契約に合わせる。8回路＋予備2以上' },
    { k: 'intercom', n: 'インターホン親機（位置変更）', room: 'cor', side: 'E', at: 950, h: 1400 },
    { k: 'switch', n: '玄関・廊下・キッチン スイッチ（3連・廊下は3路）', room: 'cor', side: 'E', at: 1250, h: 1200, c: 'C1', cnt: 3, way: 3, id: 'sw1' },
    { k: 'switch', n: '廊下 スイッチ（洋室側・3路）', room: 'cor', side: 'E', at: 3550, h: 1200, c: 'C1', way: 3, id: 'sw2' },
    { k: 'light', n: '玄関 照明', room: 'cor', side: 'C', at: 430, at2: 450, c: 'C1', lt: 'DL', sw: 'sw1' },
    { k: 'light', n: '廊下 照明', room: 'cor', side: 'C', at: 430, at2: 2700, c: 'C1', lt: 'DL', sw: 'sw2' },
    { k: 'outletE', n: 'IH 1口 専用コンセント（キッチン内）', room: 'kit', side: 'W', at: 1000, h: 300, c: 'C4', cnt: 1 },
    { k: 'outletE', n: '冷蔵庫 コンセント（下段の奥）', room: 'kit', side: 'W', at: 600, h: 600, c: 'C3', cnt: 1 },
    { k: 'outletE', n: 'キッチン カウンター コンセント', room: 'kit', side: 'W', at: 420, h: 1050, c: 'C3', cnt: 2 },
    { k: 'fan', n: 'IH用ミニ換気扇', room: 'kit', side: 'W', at: 1000, h: 1750, c: 'C3' },
    { k: 'light', n: 'キッチン 手元灯', room: 'kit', side: 'C', at: 330, at2: 750, c: 'C1', lt: 'DL', sw: 'sw1' },
    { k: 'fan', n: '浴室乾燥機（電気式・UB付属）', room: 'ub', side: 'C', at: 1100, at2: 450, c: 'C6' },
    { k: 'light', n: '浴室 照明（UB付属）', room: 'ub', side: 'C', at: 1450, at2: 450, c: 'C1', lt: 'LED', sw: 'sw3' },
    { k: 'ctrl', n: '浴室乾燥機 リモコン', room: 'san', side: 'N', at: 1620, h: 1200, c: 'C6', sub: '浴乾' },
    { k: 'switch', n: '浴室 照明スイッチ', room: 'san', side: 'N', at: 1740, h: 1200, c: 'C1', id: 'sw3' },
    { k: 'outletE', n: '洗面 コンセント', room: 'san', side: 'N', at: 480, h: 1100, c: 'C8', cnt: 2 },
    { k: 'outletE', n: 'ウォシュレット コンセント', room: 'san', side: 'S', at: 700, h: 200, c: 'C8', cnt: 1 },
    { k: 'outletE', n: '洗濯機 専用コンセント', room: 'san', side: 'S', at: 1700, h: 1100, c: 'C7', cnt: 1 },
    { k: 'switch', n: '洗面室・トイレ スイッチ（2連）', room: 'san', side: 'S', at: 1100, h: 1200, c: 'C1', cnt: 2, id: 'sw4' },
    { k: 'light', n: '洗面室 照明', room: 'san', side: 'C', at: 550, at2: 450, c: 'C1', lt: 'DL', sw: 'sw4' },
    { k: 'light', n: 'トイレ 照明', room: 'san', side: 'C', at: 420, at2: 950, c: 'C1', lt: 'DL', sw: 'sw4' },
    { k: 'switch', n: '洋室 スイッチ（レール）', room: 'room', side: 'N', at: 1380, h: 1200, c: 'C1', id: 'sw5' },
    { k: 'rail', n: 'ライティングレール（1本交換）', room: 'room', side: 'C', at: 1180, at2: 1300, len: 1500, c: 'C1', sw: 'sw5' },
    { k: 'smoke', n: '住宅用火災警報器（煙式・電池式）', room: 'room', side: 'C', at: 1180, at2: 3200, sub: 'S' },
    { k: 'outlet', n: '洋室 コンセント（入口側）', room: 'room', side: 'E', at: 900, h: 250, c: 'C2', cnt: 2 },
    { k: 'outlet', n: '洋室 コンセント（テレビ横）', room: 'room', side: 'E', at: 2450, h: 250, c: 'C2', cnt: 2 },
    { k: 'tv', n: 'TVユニット（壁）', room: 'room', side: 'E', at: 2580, h: 250 },
    { k: 'lan', n: 'LAN（情報コンセント）', room: 'room', side: 'E', at: 2700, h: 250 },
    { k: 'outlet', n: '洋室 コンセント（ベッド側）', room: 'room', side: 'N', at: 300, h: 250, c: 'C2', cnt: 2 },
    { k: 'ac', n: 'エアコン 10畳用', room: 'room', side: 'E', at: 3600, h: 2050, c: 'C5', spec: '日立 RAS-KJ28系 同等。天吊り架台・ダクトカバー（見積）' },
    { k: 'outletAC', n: 'エアコン 専用コンセント', room: 'room', side: 'E', at: 3100, h: 2250, c: 'C5' },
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
        { id: 's2', l: 'トイレ', p: 955, k: 'room', room: 'san', min: 750, minWhy: 'トイレ内法の目安750（便器W400＋両脇）' },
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
        { id: 'room', l: '洋室', p: 2365, k: 'room', room: 'room' },
      ],
    },
  ],
  totals: { y: 8825, note: '図面右の寸法 4,045＋4,780。左の寸法の合計は 8,425 で、右とも 400 違う' },
  rooms: [
    { id: 'kit', n: 'キッチン', ch: 'chCor', floor: 'floorRoom', cut: 6, fin: { base: 'ソフト巾木 H60', wall: 'クロス／コンロ・シンク前はタイル', ceil: 'クロス' } },
    { id: 'cor', n: '廊下', ch: 'chCor', floor: 'floorRoom', corridor: true, cut: 5, fin: { base: 'ソフト巾木 H60', wall: 'クロス', ceil: 'クロス' } },
    { id: 'ub', n: '浴室', ch: 'chCor', noCeil: true, fin: { floor: 'UB（FRP 鏡面柄 N86）', wall: 'UB アクセントパネル HT541・ベース LE301', ceil: 'UB 化粧鋼板 UE103' } },
    { id: 'san', n: 'トイレ・洗面・洗濯', ch: 'chSan', floor: 'floorWet', wet: true, cut: 7, fin: { base: 'ソフト巾木 H60', wall: 'クロス（耐水）', ceil: 'クロス' } },
    { id: 'clo', n: 'クローゼット', ch: 'chClo', cut: 1, fin: { floor: '洋室と同じ', wall: 'クロス', ceil: 'クロス' } },
    { id: 'room', n: '洋室（直天井）', ch: 'chRoom', floor: 'floorRoom', noCeil: true, cut: 2, fin: { base: 'ソフト巾木 H60', wall: 'クロス', ceil: 'クロス（直天井）' } },
  ],
  h: {
    slab: 2694, fl: 150,
    chCor: 1972, chRoom: 2544, chClo: 1995, chSan: 2200,
    beamDoor: 2184, beamWin: 1935,
    ubH: 2494, counter: 850, fridgeH: 800, hanger: 1750,
    floorRoom: 'FT', floorWet: 'OF2', legMin: 50, legMax: 200,
    drainOD: 60, drainSlope: 50, drainRun: null,
    fin: 50, finMin: 25, offCore: 175, offMin: 150, offMax: 200,
  },
  hl: {
    slab: '上階スラブ下 SL+', fl: '床 FL＝SL+',
    chCor: '廊下・キッチン CH', chRoom: '洋室 CH', chClo: 'クローゼット CH', chSan: 'トイレ・洗面・洗濯 CH',
    beamDoor: '洋室 入口側の梁下 FL', beamWin: '洋室 窓側の下がり FL',
    ubH: 'UB 据付必要高さ SL+', counter: 'キッチン天端 FL', fridgeH: '冷蔵庫（下段）高さ', hanger: 'ハンガーパイプ FL',
    floorRoom: '洋室・廊下の床構成', floorWet: '水回りの床構成', legMin: '支持脚 最小', legMax: '支持脚 最大',
    drainOD: '排水管 外径', drainSlope: '排水勾配 1/', drainRun: '排水 横引き長さ',
    fin: '仕上げ代（躯体面→仕上げ面）の仮置き', finMin: '仕上げ代の最小（GL工法など）', offCore: '芯→仕上げ（見込み）', offMin: '芯→仕上げ 小', offMax: '芯→仕上げ 大',
  },
  doors: [
    {
      n: '開き戸 W850（廊下｜洋室）', type: 'hinged', W: 850, H: 2033, eff: 723, mik: 90, wallMin: 59, wallMax: 70,
      hinge: 'end', swing: 'S',
      on: { sep: 'b3', seg: 'cor' }, rooms: ['cor', 'room'],
      spec: ['LIXIL ラシッサS 標準ドア LHB 透明＋格子 クリエオーク（AC）', '本体 AC-HB055H-MSDN／枠 AC-AH055HL-MBAT（A枠 90幅・壁厚59〜70）',
        '把手 BE-CM-MAFV スクエアM アイアンブラック（把手位置 FL922）／丁番 BE-0001L-MATM 旗丁番', 'DW793×DH1993、有効開口 A723（扉の厚みを引いた幅。図の「有効」はこれ）・B778'],
    },
    {
      n: '上吊片引戸 W1450（廊下｜洗面室）', type: 'sliding', W: 1450, H: 2033, eff: 687, mik: 90, wallMin: 64, wallMax: 70,
      swing: 'E', slideTo: 'start',
      on: { band: 'b3', seg: 'wsd' }, rooms: ['cor', 'san'],
      spec: ['LIXIL ラシッサS 上吊 片引戸トイレ LAA クリエオーク（AC）Wソフト', '本体 AC-AA08HJA-MEL9／枠 AC-AH16HJL-MWEZ（A枠 90幅・壁厚64〜70）',
        '床見切り AC-YC16Z-MWDJ／引手 BE-HGS-MAFW アイアンブラック（引手位置 FL923）', '引戸錠 BE-HDH-MAFY プッシュ表示錠／DW719×DH1983、有効開口 687'],
      note: 'LIXIL施工注意：枠の取付に見込み45以上の木枠、壁材に合板。軽量鉄骨と干渉する所は厚さ40以上の木枠',
    },
    {
      n: 'UB折戸（ドアアングル外法666）', type: 'folding', W: 666, H: 0, wallMin: 0, wallMax: 999,
      swing: 'N', at: 1100, unit: true,   // UB外寸（西端+15〜1,465）の中に収める
      spec: ['UB付属 折戸：アルミマイト処理（キレイドア）VDY-70020DSR（70）W', 'ドアアングル外法 666'],
      on: { sep: 'b2', seg: 'ub' }, rooms: ['ub', 'san'],
    },
  ],
  fix: [
    { n: '造作キッチン W900 D600（下段冷蔵庫）', band: 'b1', seg: 'kit', W: 900, D: 600, along: 'y', at: 'end', side: 'W', shape: 'kitchen',
      spec: ['水栓 リクシル SF-WM420SYX（JW）／天板 ゴム集成材（メラミン天板仕上げ）', '壁面 タイル貼り／IH用ミニ換気扇（見積計上）／既存撤去・配管接続含む'] },
    { n: '洗面 390角', room: 'san', W: 390, D: 390, along: 'x', at: 'start', side: 'N', shape: 'basin',
      spec: ['造作洗面台（幅500以上）：ポストフォーム天板・置き型洗面器・水栓・壁面ミラー（見積）'] },
    { n: '便器 INAX BC-110STU', band: 'b3', seg: 's2', W: 400, D: 710, along: 'x', at: 'start', side: 'S', shape: 'toilet',
      spec: ['INAX BC-110STU DT-5500BL／BW1 同等品（洋式トイレからの交換）', 'ウォシュレット Panasonic CH951SWS（電源あり）'] },
    { n: '洗濯機パン 640', band: 'b3', seg: 's3', W: 640, D: 640, along: 'x', at: 'start', side: 'S', shape: 'washer',
      spec: ['洗濯機置場新設（配管・電気工事別途）', '□640 防水パン'] },
  ],
  units: [
    { n: 'UB LIXIL BW-1014LBE', band: 'b2', seg: 'ub', needX: 1480, needY: 1110, needH: 'ubH', floorSL: 189, outX: 1450, outY: 1050, tub: { side: 'W', w: 700 },
      spec: ['LIXIL BW-1014LBE-A+H,RL（承認 2026-11-06）', 'UB内寸 1000×1400×H2005／外寸 1050×1450／据付必要 1110×1480×H2494（SL基準）、UB.FL＝SL+189',
        '床 FRP 鏡面柄 N86／壁 アクセントパネル HT541・ベース LE301／天井 化粧鋼板 UE103', '浴槽 FRP 953W×493D×470H（BW、ゴム栓）／排水 ABS樹脂製 封水50mm',
        '水栓 BF-WM147TX-PU（壁付サーモ クロマーレS）／シャワー BF-SL6BG(1.6)-PU/FW1', '換気 UFD-120A（2室換気）／照明 LDA-C1-2A／タオル掛け TB-400E-K', '給水・給湯 Rc1/2 めねじ止め／排水 塩ビ管 VP50／鏡 300×600 追加（承認図に手書き）'] },
  ],
  beams: [
    { n: '洋室 入口側の梁', room: 'room', bottom: 'beamDoor', near: [0], side: 'N', w: 300 },
    { n: '洋室 窓側の下がり天井', room: 'room', bottom: 'beamWin', side: 'S', w: 365 },
  ],
  specs: [
    { room: '洋室', items: ['床 フロアタイル（見積：基本料金 27㎡）', '壁・天井 クロス張替え／照明 ライティングレール1本交換', 'エアコン 10畳用（日立 RAS-KJ28系 同等）・ダクトカバー・電源', 'オープンクローゼット 2か所（ハンガーパイプ・集成材棚板）', '火災報知器・分電盤交換（見積）'] },
    { room: '廊下・キッチン', items: ['給水管 ポリエチレン管に交換（1R、住居内部のみ）', '給排水管切り回し（既存位置）', 'アスベスト解体・撤去・申請費用（見積計上）'] },
  ],
  elevs: [
    {
      key: 'K', name: 'キッチン面（西を見る）', room: 'kit', look: 'W', width: { band: 'b1' },
      items: [
        { layer: 'kigu', label: '造作キッチン', lp: 'top', x: 300, w: 900, y0: 0, y1: 'counter' },
        { layer: 'kigu', label: '冷蔵庫', lp: 'bottom', x: 350, w: 500, y0: 0, y1: 'fridgeH' },
      ],
    },
    {
      key: 'D', name: '廊下 南面（洋室の扉）', room: 'cor', look: 'S', width: { band: 'b3', seg: 'cor' },
      items: [{ layer: 'tategu', label: '開き戸', kind: 'hinged', x: 5, w: 'd:0:W', y0: 0, y1: 'd:0:H' }],
    },
    {
      key: 'S', name: '廊下 西面（洗面室の引戸）', room: 'cor', look: 'W', width: { band: 'b3' },
      items: [{ layer: 'tategu', label: '上吊片引戸', kind: 'sliding', x: 0, w: 'd:1:W', y0: 0, y1: 'd:1:H' }],
    },
    {
      key: 'U', name: '浴室（UB）北を見る', room: 'ub', look: 'N', width: { band: 'b2', seg: 'ub' },
      items: [{ layer: 'kigu', label: 'UB', x: 0, w: 'u:0:needX', y0: 'SL', y1: 'sl:ubH' }],
    },
    { key: 'P', name: '廊下 東面（分電盤・スイッチ）', room: 'cor', look: 'E', width: { band: 'b1', band2: 'b3' }, items: [] },
    { key: 'T', name: '洗面・トイレ・洗濯 南面', room: 'san', look: 'S', width: { band: 'b3', seg: 's1', seg2: 's3' }, items: [
      { layer: 'kigu', label: '便器', lp: 'top', x: 220, w: 400, y0: 0, y1: 780 },
      { layer: 'kigu', label: '洗濯パン', lp: 'top', x: 1175, w: 640, y0: 0, y1: 100 },
    ] },
    { key: 'E', name: '洋室 東面（エアコン・TV・LAN）', room: 'room', look: 'E', width: { band: 'b4' }, items: [
      { layer: 'kutai', label: '下がり', x: 4315, w: 365, y0: 'beamWin', y1: 'sl:slab' },
    ] },
    {
      key: 'R', name: '洋室 西面（クローゼット）', room: 'room', look: 'W', width: { band: 'b4' },
      items: [
        { layer: 'tategu', label: 'クローゼット', x: 0, w: 2100, y0: 0, y1: 'chClo' },
        { layer: 'tategu', label: 'クローゼット', x: 2100, w: 2215, y0: 0, y1: 'chClo' },
        { layer: 'tategu', x: 0, w: 4315, y0: 'hanger', y1: 'hanger' },
        { layer: 'kutai', label: '下がり', x: 4315, w: 365, y0: 'beamWin', y1: 'sl:slab' },
      ],
    },
  ],
};
