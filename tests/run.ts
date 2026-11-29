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
