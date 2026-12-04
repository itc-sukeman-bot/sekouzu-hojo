import { PIXEL405, applyOverrides, type Overrides } from '../lib/sz/model';
import { checks, corridor, resolve } from '../lib/sz/checks';

let fail = 0, pass = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; }
  else { fail++; console.log(`✗ ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
};
const run = (ov: Overrides) => { const { S, meas } = applyOverrides(PIXEL405, ov); const R = resolve(S, meas); return { S, R, A: checks(S, R) }; };
const count = (A: { lv: string }[]) => ({ ng: A.filter((a) => a.lv === 'ng').length, wa: A.filter((a) => a.lv === 'wa').length, ok: A.filter((a) => a.lv === 'ok').length });

// 1. 初期値は試作と同じ判定
const base = run({});
eq('初期の件数', count(base.A), { ng: 1, wa: 2, ok: 21 });
eq('初期のNGは折戸の高さ', base.A.filter((a) => a.lv === 'ng').map((a) => a.t), ['クローゼット折戸 B1423 高さ']);
eq('初期の要確認は枕棚と排水', base.A.filter((a) => a.lv === 'wa').map((a) => a.t), ['枕棚と梁の取合い', '排水の勾配']);

// 二重床
eq('居室の脚76', base.A.find((a) => a.t === '居室の置床（支持脚）')?.val.startsWith('脚76mm'), true);
eq('水回りの脚86.2', base.A.find((a) => a.t === '水回りの置床（支持脚）')?.val.startsWith('脚86.2mm'), true);
const dr = run({ 'h.drainRun': 2000 });
eq('横引き2000でNG（必要110＞86.2）', dr.A.find((a) => a.t === '排水の勾配')?.lv, 'ng');
const dr2 = run({ 'h.drainRun': 2000, 'h.fl': 150 });
eq('FL150なら排水OK', dr2.A.find((a) => a.t === '排水の勾配')?.lv, 'ok');
const low = run({ 'h.fl': 80 });
eq('FL80で居室の脚36はNG', low.A.find((a) => a.t === '居室の置床（支持脚）')?.lv, 'ng');
const tile = run({ 'h.floorWet': 'OF5' });
eq('タイルにすると脚78', tile.A.find((a) => a.t === '水回りの置床（支持脚）')?.val.startsWith('脚78mm'), true);
eq('南の全長', base.R.bottom.sum, 7000);
eq('廊下有効（D500）', corridor(base.S, base.R), 780);

// 2. キッチン奥行600で廊下680のNG
const k600 = run({ 'h.kitD': 600 });
eq('廊下有効（D600）', corridor(k600.S, k600.R), 680);
eq('D600で廊下NG', k600.A.find((a) => a.t === '廊下有効幅')?.lv, 'ng');

// 3. トイレ北壁をL50にすると有効が5mm減る
const l50 = run({ 'h.wcNorth': 'L50' });
eq('北壁L50で-5', corridor(l50.S, l50.R), 775);
eq('北壁L50で見込みNG', l50.A.find((a) => a.t === 'トイレ ヘムロック720 枠見込み')?.lv, 'ng');

// 4. 全長の実測は吸収先が受ける
const tot = run({ 't.bottom': 7050 });
eq('全長7050で居室+50', tot.R.bottom.v.room, 3675);

// 5. 区間の実測
const wc = run({ 'm.bottom.wc': 620 });
eq('トイレ620で開口OK', wc.A.find((a) => a.t === 'トイレ ヘムロック720 開口幅')?.lv, 'ok');
const wc2 = run({ 'm.bottom.wc': 590 });
eq('トイレ590で開口NG', wc2.A.find((a) => a.t === 'トイレ ヘムロック720 開口幅')?.lv, 'ng');

// 6. 展開図からの高さ変更（梁下を上げると折戸が入る）
const beam = run({ 'h.beam': 2140 });
eq('梁下SL2140で折戸OK', beam.A.find((a) => a.t === 'クローゼット折戸 B1423 高さ')?.lv, 'ok');

// 7. 外開き
const out = run({ 'd.0.sw': '外開き' });
eq('外開きは要確認', out.A.find((a) => a.t === 'トイレ扉の振り（外開き）')?.lv, 'wa');

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

// 8. 実測の行から上書きを作る（最新が有効・取り消しは無視・両方空は図面どおり）
import { overridesFrom, type MeasRow } from '../lib/sz/store';
const row = (path: string, v: number | null, at: string, extra: Partial<MeasRow> = {}): MeasRow => ({
  id: at, path, view: 'plan', elev_key: null, plan_value: null, measured_value: v, measured_text: null,
  measured_by_email: null, measured_at: at, undone_at: null, note: '', ...extra,
});
eq('最新が有効', overridesFrom([row('h.beam', 2100, '1'), row('h.beam', 2140, '2')]), { 'h.beam': 2140 });
eq('取り消しは無視', overridesFrom([row('h.beam', 2100, '1'), row('h.beam', 2140, '2', { undone_at: 'x' })]), { 'h.beam': 2100 });
eq('両方空は図面どおり', overridesFrom([row('h.beam', 2100, '1'), row('h.beam', null, '2')]), {});
eq('文字の上書き', overridesFrom([row('h.wcNorth', null, '1', { measured_text: 'L50' })]), { 'h.wcNorth': 'L50' });
console.log(`${pass} passed, ${fail} failed (with store)`);
if (fail) process.exit(1);

// 9. ウィン青山（v2：帯×区間）
import { WIN339 } from '../lib/sz/models/win339';
import { applyB, checksB, geoB } from '../lib/sz/grid';
const wb = (ov: Overrides) => checksB(applyB(WIN339, ov));
const wA = wb({});
eq('ウィン青山 件数', count(wA), { ng: 4, wa: 5, ok: 28 });
eq('ウィン青山 NG', wA.filter((a) => a.lv === 'ng').map((a) => a.t), [
  'UB LIXIL BW-1014LBE 据付寸法', '開き戸 W850（廊下｜洋室） 高さ', '上吊片引戸 W1450（廊下｜洗面室） 開口幅', '上吊片引戸 W1450（廊下｜洗面室） 高さ']);
eq('帯の幅がそろう', Object.values(geoB(WIN339).band).map((b) => b.sum), [2745, 2745, 2745, 2745]);
eq('浴室の奥行き1110でUB OK', wb({ 'mh.b2': 1110 }).find((a) => a.t.endsWith('据付寸法'))?.lv, 'ok');
eq('トイレ帯1450で引戸OK', wb({ 'mh.b3': 1450 }).find((a) => a.t === '上吊片引戸 W1450（廊下｜洗面室） 開口幅')?.lv, 'ok');
eq('廊下CH2050で扉高さOK', wb({ 'h.chCor': 2050 }).filter((a) => a.t.endsWith(' 高さ')).map((a) => a.lv), ['ok', 'ok']);
eq('壁をL50にすると引戸の壁厚NG', wb({ 'wt.b3.wsd': 'L50' }).find((a) => a.t === '上吊片引戸 W1450（廊下｜洗面室） 壁厚')?.lv, 'ng');
eq('奥行きを足すと縦の差が縮む', wb({ 'mh.b4': 4870 }).some((a) => a.t.startsWith('縦（南北）')), false);
console.log(`${pass} passed, ${fail} failed (with win339)`);
if (fail) process.exit(1);

// 10. 仮置きと内寸計画
eq('仮の天井高で出た扉の高さは NG（仮）', wA.filter((a) => a.lv === 'ng' && a.prov).map((a) => a.t), ['開き戸 W850（廊下｜洋室） 高さ', '上吊片引戸 W1450（廊下｜洗面室） 高さ']);
eq('NG（仮）は発注を書かない', wA.filter((a) => a.prov && a.lv === 'ng').every((a) => !a.fix.includes('で発注') && a.fix.includes('先に実測')), true);
eq('実測すると仮が外れる', wb({ 'h.chCor': 1980, 'h.chSan': 2200 }).find((a) => a.t === '開き戸 W850（廊下｜洋室） 高さ')?.prov, undefined);
import { planLines } from '../lib/sz/grid';
const pl = (ov: Overrides) => planLines(applyB(WIN339, ov));
const y0 = pl({}).find((l) => l.id === 'y')!;
eq('南北：UB+10・引戸+5を洋室で吸収', y0.steps.map((s) => [s.path, s.take]), [['mh.b2', -10], ['mh.b3', -5], ['mh.b4', 15]]);
eq('南北：計画どおりに要る躯体内法', y0.needKutai, 8650 + 100);
const y1 = pl({ 'k.y.kutai': 8700 }).find((l) => l.id === 'y')!;
eq('躯体内法8700：50足りない→洋室で', [y1.status, y1.diff, y1.steps.at(-1)?.take], ['cut', -50, 50]);
const b3 = pl({ 'k.x-b3.kutai': 2800 }).find((l) => l.id === 'x-b3')!;
eq('東西 b3 躯体2800：仕上げ代を先に詰める', b3.steps.map((s) => [s.path, s.take]), [['k.x-b3.finA', 25], ['k.x-b3.finB', 20]]);
const b3f = pl({ 'k.x-b3.kutai': 2300 }).find((l) => l.id === 'x-b3')!;
eq('東西 b3 躯体2300：削っても入らない', b3f.status, 'fail');
eq('割付を入れると内寸の判定がOK', wb({ 'k.y.kutai': 8700, ...Object.fromEntries(y1.steps.map((s) => [s.path, s.to])) }).find((a) => a.t.startsWith('南北'))?.lv, 'ok');
console.log(`${pass} passed, ${fail} failed (with plan)`);
if (fail) process.exit(1);

// 11. 電気
const noLan = { ...WIN339, elec: WIN339.elec!.filter((e) => e.k !== 'lan') };
eq('LANが無いとNG', checksB(applyB(noLan, {})).find((a) => a.t.endsWith('LAN（情報コンセント）'))?.lv, 'ng');
const swi = WIN339.elec!.findIndex((e) => e.n.startsWith('洋室 スイッチ'));
eq('洋室スイッチを扉の前へ動かすとNG', wb({ [`e.${swi}.at`]: 1800 }).some((a) => a.t.startsWith('洋室 スイッチ（レール） が建具と重なる')), true);
const ac = WIN339.elec!.findIndex((e) => e.k === 'ac');
eq('エアコンを下がり天井の下へ動かすとNG', wb({ [`e.${ac}.at`]: 4500 }).find((a) => a.t.endsWith('の取付高さ') && a.t.startsWith('エアコン'))?.lv, 'ng');
eq('電気は全部仮', wb({}).filter((a) => a.t.includes('スイッチ') && a.t.endsWith('の高さ')).every((a) => a.prov), true);
console.log(`${pass} passed, ${fail} failed (with elec)`);
if (fail) process.exit(1);

// 12. 図の上で足す・消す
const lanI = WIN339.elec!.findIndex((e) => e.k === 'lan');
eq('LANを消すとNG', wb({ [`e-.${lanI}`]: 1 }).find((a) => a.t.endsWith('LAN（情報コンセント）'))?.lv, 'ng');
eq('消してから足し直すとOK', wb({ [`e-.${lanI}`]: 1, 'e+.a1': JSON.stringify({ k: 'lan', n: 'LAN', room: 'room', side: 'N', at: 600, h: 250 }) }).find((a) => a.t.endsWith('LAN（情報コンセント）'))?.lv, 'ok');
const added = applyB(WIN339, { 'e+.b': JSON.stringify({ k: 'switch', n: 'X', room: 'room', side: 'E', at: 10, h: 1200 }), 'e+.a': JSON.stringify({ k: 'switch', n: 'Y', room: 'room', side: 'E', at: 10, h: 1200 }) });
eq('足した器具は時刻順に後ろへ', added.elec!.slice(-2).map((e) => e.n), ['Y', 'X']);
eq('足した器具も位置を直せる', applyB(WIN339, { 'e+.a': JSON.stringify({ k: 'switch', n: 'Y', room: 'room', side: 'E', at: 10, h: 1200 }), [`e.${WIN339.elec!.length}.h`]: 1100 }).elec!.at(-1)!.h, 1100);
console.log(`${pass} passed, ${fail} failed (with add)`);
if (fail) process.exit(1);

// 13. スイッチ回路（3路・4路・連数・どのスイッチで点けるか・回路番号）
import { choicesB, nextCircuitId, nextSwId, showElecB } from '../lib/sz/grid';
const NL = WIN339.elec!.length;
const lightI = WIN339.elec!.findIndex((e) => e.n === '洋室 スイッチ（レール）') + 1;   // ライティングレール
const sw5 = WIN339.elec!.findIndex((e) => e.id === 'sw5');
const plainSw = JSON.stringify({ k: 'switch', n: 'スイッチ', room: 'room', side: 'N', at: 300, h: 1200 });
const plainDL = JSON.stringify({ k: 'light', n: '照明（DL）', room: 'room', side: 'C', at: 800, at2: 800, lt: 'DL' });
const s13 = applyB(WIN339, { 'e+.a': plainSw, 'e+.b': plainDL, [`e.${NL}.id`]: 'sw9', [`e.${NL}.way`]: 3, [`e.${NL}.cnt`]: 2, [`e.${NL + 1}.sw`]: 'sw9', [`e.${NL + 1}.c`]: 'C1' });
eq('足したスイッチに記号・3路・2連', [s13.elec![NL].id, s13.elec![NL].way, s13.elec![NL].cnt], ['sw9', 3, 2]);
eq('足した照明を足したスイッチで点ける（文字のまま入る）', [s13.elec![NL + 1].sw, s13.elec![NL + 1].c], ['sw9', 'C1']);
eq('既存の器具も文字で直せる', applyB(WIN339, { [`e.${lightI}.sw`]: 'sw1' }).elec![lightI].sw, 'sw1');
eq('「-」で結びを外す', applyB(WIN339, { [`e.${lightI}.sw`]: '-' }).elec![lightI].sw, undefined);
eq('片切に戻す（0）', applyB(WIN339, { [`e.${WIN339.elec!.findIndex((e) => e.way === 3)}.way`]: 0 }).elec!.find((e) => e.id === 'sw1')!.way, undefined);
eq('4路（文字で来ても数字）', applyB(WIN339, { [`e.${sw5}.way`]: '4' }).elec![sw5].way, 4);
eq('次の記号', [nextSwId(WIN339.elec!), nextSwId(s13.elec!)], ['sw6', 'sw10']);
eq('次の回路番号', nextCircuitId(WIN339.circuits!), `C${Math.max(...WIN339.circuits!.map((c) => Number(c.id.slice(1)))) + 1}`);
const s13c = applyB(WIN339, { 'cc.C10': JSON.stringify({ n: '洋室エアコン専用', ded: true }), 'cc.C9': JSON.stringify({ n: '洋室コンセント' }) });
eq('回路を足す（番号順）', s13c.circuits!.slice(-2).map((c) => [c.id, c.n, !!c.ded]), [['C9', '洋室コンセント', false], ['C10', '洋室エアコン専用', true]]);
eq('回路を直す（同じ id は置き換え）', applyB(WIN339, { 'cc.C1': JSON.stringify({ n: '照明' }) }).circuits!.filter((c) => c.id === 'C1').map((c) => c.n), ['照明']);
eq('回路を外す', applyB(WIN339, { 'cc.C1': '-' }).circuits!.some((c) => c.id === 'C1'), false);
eq('回路の選択肢', choicesB(`e.${NL + 1}.c`, s13c)!.slice(-1)[0].v, 'C10');
eq('スイッチの選択肢に足したスイッチ', choicesB(`e.${NL + 1}.sw`, s13)!.some((o) => o.v === 'sw9'), true);
eq('見せ方', [showElecB(s13, `e.${NL + 1}.sw`, 'sw9'), showElecB(s13, `e.${NL}.way`, 3), showElecB(s13, 'e.0.c', '-')], ['スイッチ（sw9）', '3路', 'なし']);
// 専用回路の判定が足した回路で効く
const acO = WIN339.elec!.findIndex((e) => e.k === 'outletAC');
if (acO >= 0) eq('エアコン用コンセントを足した専用回路へ', wb({ 'cc.C99': JSON.stringify({ n: 'エアコン専用', ded: true }), [`e.${acO}.c`]: 'C99' }).find((a) => a.t.startsWith(WIN339.elec![acO].n) && a.t.endsWith('の専用回路'))?.lv, 'ok');
eq('名前は「-」で消えない', applyB(WIN339, { 'e.6.n': '-' }).elec![6].n, WIN339.elec![6].n);
eq('外した回路の番号は使い回さない', nextCircuitId(applyB(WIN339, { 'cc.C8': '-' }).circuits!, WIN339.elec!), 'C9');
eq('名前の無い回路は足さない', applyB(WIN339, { 'cc.C9': '5' }).circuits!.some((c) => c.id === 'C9'), false);
eq('スイッチを消すと照明側に要確認', wb({ [`e-.${sw5}`]: 1 }).find((a) => a.t.startsWith('ライティングレール') && a.t.endsWith('のスイッチ'))?.lv, 'wa');
eq('見本はスイッチの相手がそろっている', wb({}).some((a) => a.t.endsWith(' のスイッチ')), false);
console.log(`${pass} passed, ${fail} failed (with switch)`);
if (fail) process.exit(1);


// 11. 26-156 栄区飯島町（電気図から起こした 1階・2階）
import { IIJIMA156_1F, IIJIMA156_2F } from '../lib/sz/models/iijima156';
for (const [name, M, W] of [['1階', IIJIMA156_1F, 7493], ['2階', IIJIMA156_2F, 7872.5]] as const) {
  const gm = geoB(M);
  eq(`飯島町${name} 帯の幅が外まわりの寸法にそろう`, Object.values(gm.band).every((b) => Math.abs(b.sum - W) < 0.01), true);
  eq(`飯島町${name} 縦の合計が外まわりの寸法`, gm.Hy, M.totals.y);
  const ids = new Set(M.rooms.map((r) => r.id));
  eq(`飯島町${name} 電気の部屋がある`, (M.elec ?? []).filter((e) => !ids.has(e.room)).map((e) => e.n), []);
  eq(`飯島町${name} 器具が部屋の中`, (M.elec ?? []).filter((e) => {
    const r = gm.room[e.room]; const w = r.x1 - r.x0, d = r.y1 - r.y0;
    if (e.side === 'C') return e.at > w || (e.at2 ?? 0) > d;
    return e.at > (e.side === 'N' || e.side === 'S' ? w : d);
  }).map((e) => e.n), []);
  const A = checksB(applyB(M, {}));
  eq(`飯島町${name} スイッチの結び先がある`, A.filter((a) => a.t.endsWith(' のスイッチ')).map((a) => a.t), []);
}
console.log(`${pass} passed, ${fail} failed (with iijima156)`);
if (fail) process.exit(1);

// 12. 元図トレース（kind: 'trace'）：26-156 の電気を動かす・足す・消す（器具は変わらない id で指す）
import { applyT, checksT, choicesT, currentT, planValueT, validateTrace, type TraceModel } from '../lib/sz/trace';
import { engineFor } from '../lib/sz/engine';
import T1F from '../lib/sz/models/iijima156_1f_trace.json';
import T2F from '../lib/sz/models/iijima156_2f_trace.json';
const t1 = T1F as unknown as TraceModel, t2 = T2F as unknown as TraceModel;
eq('トレース 1階 器具41（TV2 を TV＋コンセントに分けた）', t1.elec.length, 41);
eq('トレース 2階 器具35（Q8 の1口・TV2・TEL2・TV TV の分け）', t2.elec.length, 35);
eq('縮尺は 1階・2階とも同じ', [t1.ptPerMm, t2.ptPerMm], [0.05847, 0.05847]);
eq('見本の図面は確かめに通る', [validateTrace(t1), validateTrace(t2)], [null, null]);
eq('器具の id は重ならない', [new Set(t1.elec.map((e) => e.id)).size, new Set(t2.elec.map((e) => e.id)).size], [41, 35]);
const e0 = t1.elec[0], x0 = e0.x;
const outId = t1.elec.find((e) => e.k === 'out')!.id;
eq('動かす', applyT(t1, { [`t.${e0.id}.x`]: x0 + 300 }).elec[0].x, x0 + 300);
eq('文字を直す', applyT(t1, { [`t.${t1.elec[5].id}.lab`]: '2E 下' }).elec[5].lab, '2E 下');
eq('消す', [applyT(t1, { [`t.${t1.elec[3].id}.k`]: '-' }).elec[3].off, applyT(t1, { [`t.${t1.elec[3].id}.k`]: '-' }).elec.length], [true, 41]);
const add = (id: string, n = 'コンセント（足した）') => ({ [`t+.${id}`]: JSON.stringify({ k: 'out', n, x: 1000, y: 1000, side: 'S', lab: '2' }) });
eq('足す', applyT(t1, add('a1')).elec.length, 42);
eq('元の図面は変えない', t1.elec[0].x, x0);
// 番号でなく id なので、足した行が遅れて届いても（端末の時計ずれ・オフライン）別の器具を動かさない
const late = applyT(t1, { ...add('zz9', '遅い'), ...add('aa1', '早い'), 't.zz9.x': 2000 });
eq('足した器具は id で動かす（届く順に左右されない）', [late.elec.find((e) => e.id === 'zz9')!.x, late.elec.find((e) => e.id === 'aa1')!.x], [2000, 1000]);
eq('足した行が無くなっても、ほかの器具は動かない', applyT(t1, { 't.zz9.x': 2000 }).elec.map((e) => e.x), t1.elec.map((e) => e.x));
eq('壊れた足す行は無視', applyT(t1, { 't+.b1': '{oops', 't+.b2': JSON.stringify({ k: 'bad', n: 'x', x: 1, y: 1 }), 't+.b3': JSON.stringify({ k: 'out', n: '', x: 1, y: 1 }) }).elec.length, 41);
eq('名前は空にできない', applyT(t1, { [`t.${e0.id}.n`]: '  ' }).elec[0].n, e0.n);
eq('位置は数字だけ', applyT(t1, { [`t.${e0.id}.x`]: 'abc' }).elec[0].x, x0);
eq('決めた項目以外は入らない', (applyT(t1, { [`t.${e0.id}.off`]: 1, [`t.${e0.id}.tx`]: 5 }).elec[0] as unknown as Record<string, unknown>).tx, e0.tx);
eq('種類は決まった中から', applyT(t1, { [`t.${e0.id}.k`]: 'xyz' }).elec[0].k, e0.k);
eq('種類を選び直すと消したのが戻る', applyT(t1, { [`t.${outId}.k`]: 'out' }).elec.find((e) => e.id === outId)!.off, undefined);
eq('足した器具の図面どおりの値は足したときの値', planValueT(t1, 't.aa1.x', add('aa1')), 1000);
eq('いまの値：消した器具は「-」', currentT(applyT(t1, { [`t.${outId}.k`]: '-' }), `t.${outId}.k`), '-');
const eng = engineFor(t1); const st = eng.state(add('aa1'));
eq('エンジン：足した器具の名前・図面どおり', [eng.label('t.aa1.x').startsWith('コンセント（足した）'), eng.plan('t.aa1.x')], [true, 1000]);
eq('エンジン：文字で入れる path', [eng.isText?.('t.e01.lab'), eng.isText?.('t.e01.x')], [true, false]);
eq('一覧に消した器具が出る', eng.rows(eng.state({ [`t.${outId}.k`]: '-' })).some((g) => g.paths.includes(`t.${outId}.k`)), true);
void st;
eq('種類の選択肢に削除がある', choicesT(`t.${e0.id}.k`)?.some((c) => c.v === '-'), true);
eq('判定：数（コンセント13・空配管1）', ['コンセントの数', '空配管の数'].map((k) => checksT(t1).find((a) => a.t === k)?.val), ['13', '1']);
eq('判定：消すと数が減る', checksT(applyT(t1, { [`t.${outId}.k`]: '-' })).find((a) => a.t === 'コンセントの数')?.val, '12');
eq('連数・3路は回答で確定（要確認に出さない）', [checksT(t1).filter((a) => a.t.endsWith('連数・3路は推定')).length, checksT(t2).filter((a) => a.t.endsWith('連数・3路は推定')).length], [0, 0]);
eq('確定を外すと推定として要確認', checksT({ ...t1, elec: t1.elec.map((e) => ({ ...e, cf: undefined })) }).filter((a) => a.t.endsWith('連数・3路は推定')).length > 0, true);
eq('答えの出た問いは要確認に残らない', [...checksT(t1), ...checksT(t2)].filter((a) => /⑪|「空」|TV2|TEL2|TV TV|連数不明|丸が不明瞭|推定/.test(a.t + a.val)).map((a) => a.t), []);
eq('照明は推定なし（Q6 全部シーリング）', [...t1.elec, ...t2.elec].filter((e) => e.u).length, 0);
eq('残る要確認は元図のまま・未回答・社内で決めることだけ', [...checksT(t1), ...checksT(t2)].filter((a) => a.lv === 'wa').every((a) => /元図のまま|未回答|社内で決める/.test(a.val)), true);
// 確かめ（貼り付け・読み込み）：スクリプトや外の画像は通さない
const bad = (f: (m: TraceModel) => void) => { const m = JSON.parse(JSON.stringify(t1)) as TraceModel; f(m); return validateTrace(m); };
eq('確かめ：SVG の文字列は通さない（古い形）', bad((m) => { (m.underlay as unknown as { svg: string }).svg = '<script>alert(1)</script>'; (m.underlay as unknown as { paths?: unknown }).paths = undefined; }) != null, true);
eq('確かめ：線に変な文字', bad((m) => { m.underlay.paths[0].d = 'M0 0"/><script>'; }) != null, true);
eq('確かめ：色に url()', bad((m) => { m.underlay.paths[0].f = 'url(javascript:x)'; }) != null, true);
eq('確かめ：画像は PNG の data だけ', [bad((m) => { m.underlay.images[0].href = 'https://evil.example/x.png'; }) != null, bad((m) => { m.underlay.images[0].href = 'data:image/svg+xml;base64,PHN2Zz4='; }) != null], [true, true]);
eq('確かめ：id が重なる', bad((m) => { m.elec[1].id = m.elec[0].id; }) != null, true);
eq('確かめ：縮尺が0', bad((m) => { m.ptPerMm = 0; }) != null, true);
eq('確かめ：起こし方・要確認は文字だけ（画面が落ちない）', [bad((m) => { (m.assumptions as unknown[]) = [{ a: 1 }]; }) != null, bad((m) => { (m.extraQ as unknown[]) = [{ a: 1 }]; }) != null], [true, true]);
eq('連数の巨大な足す行は無視（描画が固まらない）', applyT(t1, { 't+.x1': JSON.stringify({ k: 'sw', n: 'a', x: 1, y: 1, cnt: 1e9 }) }).elec.length, 41);
eq('図面の連数が範囲外・文字なら確かめで弾く', [bad((m) => { m.elec[2].cnt = 1e9; }) != null, bad((m) => { (m.elec[2] as unknown as { cnt: string }).cnt = '1000000000'; }) != null], [true, true]);
eq('表示範囲・ページの大きさが 0 以下は弾く', [bad((m) => { m.view!.w = 0; }) != null, bad((m) => { m.page.w = -1; }) != null], [true, true]);
eq('位置の巨大な値は受け付けない', applyT(t1, { [`t.${e0.id}.x`]: 1e300 }).elec[0].x, x0);
// id は data_*.py に書いて固定。作り直しで変わったら、付いていた直しが外れるので落とす
eq('器具の id（1階）が変わっていない', t1.elec.map((e) => e.id), ["fan588_263", "light624_293", "sw683_284", "sw683_354", "light702_322", "out749_355", "out749_388", "out628_357", "out626_488", "out646_488", "emp668_498", "out685_526", "out603_514", "light626_528", "sw683_567", "ih630_590", "sw640_623", "light628_636", "sw676_765", "light629_718", "light719_802", "sw745_410", "light837_507", "tv930_441", "out930_453", "out911_604", "out932_207", "light855_315", "tv897_380", "out885_380", "sw897_391", "sw748_663", "out748_681", "dl780_640", "dl948_640", "dl792_783", "dl943_775", "light853_705", "tv941_815", "out927_815", "tv975_813"]);
eq('器具の id（2階）が変わっていない', t2.elec.map((e) => e.id), ["light757_176", "out743_176", "sw760_197", "tv762_214", "out774_214", "out928_207", "light838_256", "out798_327", "sw796_339", "acu698_252", "out688_252", "tv710_252", "tv722_252", "rail693_272", "sw720_420", "tel587_425", "out587_437", "out598_463", "light633_483", "sw627_513", "out713_466", "sw773_423", "light861_503", "out788_522", "out935_441", "sw738_645", "light770_749", "sw801_622", "light868_622", "light905_725", "tv983_634", "out983_648", "out983_784", "out840_795", "tel858_814"]);
eq('位置の空文字は受け付けない（0 に飛ばない）', applyT(t1, { [`t.${e0.id}.x`]: '' }).elec[0].x, x0);
eq('既にある id で足した行は「足した」にならない', currentT(applyT(t1, { [`t+.${e0.id}`]: JSON.stringify({ k: 'fan', n: 'x', x: 1, y: 1, side: 'C' }) }), `t+.${e0.id}`), null);
eq('無い器具の行は効かない', currentT(applyT(t1, { 't.nosuch.x': 5 }), 't.nosuch.x'), null);
console.log(`${pass} passed, ${fail} failed (with trace)`);
if (fail) process.exit(1);
