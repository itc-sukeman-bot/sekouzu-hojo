/**
 * 寸法の解決と納まり判定。試作HTML（施工図補助 v1）の resolve() / checks() をそのまま移したもの。
 * 判定を足すときはテスト（tests/run.ts）の件数も直すこと。
 */
import { floorThick, type Model } from './model';

export type Level = 'ng' | 'wa' | 'ok';

export interface Check {
  lv: Level;
  t: string;        // 項目
  val: string;      // 値
  fix: string;      // 直す案（OKなら空）
  zone: string;     // 図で赤くする区画
  prov?: boolean;   // 仮置きの値を使った判定（実測が先）
}

export interface Resolved {
  [chain: string]: { v: Record<string, number>; sum: number; close: number };
}

export const fmt = (n: number) =>
  Number.isFinite(n) ? (Math.round(n * 10) / 10).toLocaleString('ja-JP') : '—';

/** 壁は構成から、部屋は実測→図面。全長の実測があれば吸収先で差を受ける */
export function resolve(S: Model, meas: Record<string, number>): Resolved {
  const R: Resolved = {};
  for (const [ck, c] of Object.entries(S.chains)) {
    const v: Record<string, number> = {};
    let sum = 0;
    for (const s of c.segs) {
      const m = meas[`${ck}.${s.id}`];
      const val = s.k === 'wall' ? (S.walls[s.wt ?? 'W45']?.t ?? s.p) : m != null ? m : s.p;
      v[s.id] = val;
      sum += val;
    }
    let close = 0;
    if (c.total != null) {
      close = c.total - sum;
      v[c.adj] = (v[c.adj] ?? 0) + close;
      sum = c.total;
    }
    R[ck] = { v, sum, close };
  }
  return R;
}

/** 廊下の有効幅。キッチン帯からキッチン奥行を引いた残りも廊下に足す */
export function corridor(S: Model, R: Resolved): number {
  const D = R.depth.v;
  const wcN = S.walls[S.h.wcNorth]?.t ?? 70;
  return D.cor - wcN + (D.kz - S.h.kitD);
}

export function checks(S: Model, R: Resolved): Check[] {
  const A: Check[] = [];
  const add = (lv: Level, t: string, val: string, fix: string, zone: string) => A.push({ lv, t, val, fix, zone });
  const B = R.bottom.v, T = R.top.v, D = R.depth.v, H = S.h, RU = S.rules;
  const f = fmt;
  const wcN = S.walls[H.wcNorth]?.t ?? 70;

  const cor = corridor(S, R);
  add(cor >= RU.corridor ? 'ok' : 'ng', '廊下有効幅', `${f(cor)}mm（基準${RU.corridor}以上）`,
    cor >= RU.corridor ? '' : `キッチンを浅く（D${H.kitD}→D${H.kitD - (RU.corridor - cor)}以下）するか、トイレ北壁を片面構成にする（W45S＝${f(cor + wcN - 57.5)}mm）`, 'cor');

  for (const x of S.fix) {
    const [ck, id] = x.seg.split('.');
    const room = R[ck].v[id];
    const ok = x.W <= room;
    add(ok ? 'ok' : 'ng', `${x.n} が入るか`, `必要W${f(x.W)}／あき${f(room)}（余り${f(room - x.W)}）`,
      ok ? '' : '器具サイズ変更か、隣の壁の構成を薄く／位置を振る', id);
  }

  const gap = H.hoodBot - H.counter;
  add(gap >= RU.hoodMin && gap <= RU.hoodMax ? 'ok' : 'ng', 'レンジフードとIHの離隔',
    `${f(gap)}mm（${RU.hoodMin}〜${RU.hoodMax}必須）`, `フード下端をFL${H.counter + 900}前後に`, 'kit');
  const hoodTop = H.hoodBot + H.hoodH;
  add(hoodTop <= H.chRoom ? 'ok' : 'ng', 'フードが天井に収まるか',
    `フード上端FL${f(hoodTop)}／CH${f(H.chRoom)}（幕板${f(H.chRoom - hoodTop)}）`, 'フードを下げるかH寸の小さい型へ', 'kit');

  for (const [lab, ch, z] of [['居室', H.chRoom, 'room'], ['水回り', H.chWet, 'wash']] as const) {
    const fu = H.slab - H.fl - ch;
    add(fu >= RU.downlight ? 'ok' : 'ng', `${lab}の天井懐`, `${f(fu)}mm（ダウンライト${RU.downlight}以上）`,
      fu >= RU.downlight ? '' : `CHを${f(H.slab - H.fl - RU.downlight)}以下に`, z);
  }

  const beamFL = H.beam - H.fl;
  const st = H.shelf + H.shelfT;
  add(st < beamFL ? (beamFL - st < 30 ? 'wa' : 'ok') : 'ng', '枕棚と梁の取合い',
    `棚上端FL${f(st)}／梁下FL${f(beamFL)}（あき${f(beamFL - st)}）`,
    st < beamFL ? 'あき30mm未満。棚を下げるか梁下に合わせて納める' : `棚をFL${f(beamFL - H.shelfT - 10)}以下へ`, 'clo');
  add(H.fl <= H.flMax ? 'ok' : 'ng', '床高', `FL＝SL+${f(H.fl)}（最大SL+${f(H.flMax)}）`, '置き床の高さを見直す', 'room');

  // 二重床：支持脚の高さ＝FL−床構成の厚み。調整範囲に入るか
  for (const [lab, key, z] of [['居室', H.floorRoom, 'room'], ['水回り', H.floorWet, 'wash']] as const) {
    const ft = S.floors?.[key];
    if (!ft) continue;
    const leg = H.fl - floorThick(ft);
    const ok = leg >= H.legMin && leg <= H.legMax;
    add(ok ? 'ok' : 'ng', `${lab}の置床（支持脚）`, `脚${f(leg)}mm＝FL${f(H.fl)}−床${f(floorThick(ft))}（調整${f(H.legMin)}〜${f(H.legMax)}）`,
      ok ? '' : leg < H.legMin ? `FLを SL+${f(H.legMin + floorThick(ft))} 以上にするか、脚の短い型・直貼りに変える` : '脚の長い型に変えるか、FLを下げる', z);
  }
  // 水回りの排水：床下有効（支持脚の高さ）に 管の外径＋勾配の落ち＋10 が入るか
  const wetFt = S.floors?.[H.floorWet];
  if (wetFt) {
    const under = H.fl - floorThick(wetFt);
    if (!(H.drainRun > 0)) {
      add('wa', '排水の勾配', `横引き長さが未入力（床下有効${f(under)}mm）`, '器具から立て管までの横引き長さを測って入れる', 'wash');
    } else {
      const need = H.drainOD + H.drainRun / H.drainSlope + 10;
      add(need <= under ? 'ok' : 'ng', '排水の勾配', `必要${f(need)}＝管${f(H.drainOD)}＋落ち${f(H.drainRun / H.drainSlope)}＋10／床下有効${f(under)}`,
        need <= under ? '' : `FLを SL+${f(need + floorThick(wetFt))} 以上に上げるか、横引きを短く（${f((under - H.drainOD - 10) * H.drainSlope)}以下）`, 'wash');
    }
  }
  add(H.sw >= RU.swH[0] && H.sw <= RU.swH[1] ? 'ok' : 'wa', 'スイッチ高さ', `FL${f(H.sw)}（目安${RU.swH.join('〜')}）`, '', 'room');

  for (const d of S.doors) {
    const wseg = S.chains.top.segs.find((s) => s.id === d.wall);
    const wallT = d.wall === 'wcNorth' ? wcN : (S.walls[wseg?.wt ?? 'W45']?.t ?? 70);
    const avail = d.id === 'wc' ? B.wc : T.clo;
    const z = d.id === 'wc' ? 'wc' : 'clo';
    add(d.W <= avail ? 'ok' : 'ng', `${d.n} 開口幅`, `枠外W${f(d.W)}／取付可能${f(avail)}`, d.W <= avail ? '' : '建具幅を詰めるか壁位置を変更', z);
    const same = Math.abs(d.mik - wallT) <= 0.5;
    add(same ? 'ok' : d.mik > wallT ? 'wa' : 'ng', `${d.n} 枠見込み`, `見込み${f(d.mik)}／壁厚${f(wallT)}`,
      same ? '' : `見込み${f(wallT)}で発注（または見込み調整材・ケーシングで対応）`, z);
    const lim = d.under === 'beam' ? beamFL : H.chWet;
    const limN = d.under === 'beam' ? '梁下' : '天井';
    add(d.H <= lim ? 'ok' : 'ng', `${d.n} 高さ`, `枠外H${f(d.H)}／${limN}FL${f(lim)}`,
      d.H <= lim ? '' : `枠外H${f(lim)}以下に詰めて発注（リズム：扉高さ詰めは日数がかかる）`, z);
    if (d.id === 'wc') {
      const leaf = d.W - 50;
      if (d.sw === '内開き') {
        const room = D.sh + D.bas - 740;
        add(leaf <= room ? 'ok' : 'ng', 'トイレ扉の振り（内開き）', `扉${f(leaf)}／便器前のあき${f(room)}`, leaf <= room ? '' : '外開きか引戸に変更', z);
      } else {
        add(leaf < cor ? 'wa' : 'ng', 'トイレ扉の振り（外開き）', `扉${f(leaf)}が廊下有効${f(cor)}をふさぐ`, '開いた時に通れるか元請と確認', z);
      }
      if (d.hinge !== '—' && d.swSide === d.hinge) add('wa', 'トイレのスイッチ位置', 'スイッチが吊元側（扉の裏）', '戸先側に移す', z);
    }
  }
  return A;
}

export const levelName = (lv: Level, prov?: boolean) => (lv === 'ng' ? (prov ? 'NG（仮）' : 'NG') : lv === 'wa' ? '要確認' : prov ? 'OK（仮）' : 'OK');
