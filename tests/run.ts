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
eq('初期の件数', count(base.A), { ng: 1, wa: 1, ok: 19 });
eq('初期のNGは折戸の高さ', base.A.filter((a) => a.lv === 'ng').map((a) => a.t), ['クローゼット折戸 B1423 高さ']);
eq('初期の要確認は枕棚', base.A.filter((a) => a.lv === 'wa').map((a) => a.val), ['棚上端FL1,874／梁下FL1,895（あき21）']);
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
