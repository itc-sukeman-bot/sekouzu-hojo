'use client';
/**
 * 打合せ記録。変更点と判定（OK以外）はその時点のものを丸ごと保存する。
 * 対応事項は1件ずつ工程表へ送れる（RPC sz_send_to_koutei。二重送信しないよう sent を立てる）。
 */
import { useCallback, useEffect, useState } from 'react';
import type { Check } from '../lib/sz/checks';
import { levelName } from '../lib/sz/checks';
import type { Action, MeetingRow, Store } from '../lib/sz/store';

interface Props {
  store: Store;
  siteId: string;
  drawingId: string;
  title: string;
  changes: { path: string; label: string; plan: string; measured: string }[];
  A: Check[];
  readOnly: boolean;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function MeetingPanel({ store, siteId, drawingId, title, changes, A, readOnly }: Props) {
  const [list, setList] = useState<MeetingRow[]>([]);
  const [id, setId] = useState<string | undefined>();
  const [held, setHeld] = useState(today());
  const [who, setWho] = useState('');
  const [dec, setDec] = useState('');
  const [acts, setActs] = useState<Action[]>([]);
  const [trades, setTrades] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [frozen, setFrozen] = useState<Pick<MeetingRow, 'changes' | 'checks'> | null>(null);

  const reload = useCallback(async () => setList(await store.listMeetings(siteId)), [store, siteId]);
  useEffect(() => { void reload(); store.siteTrades(siteId).then(setTrades).catch(() => setTrades([])); }, [reload, store, siteId]);

  const liveChecks = A.filter((a) => a.lv !== 'ok').map((a) => ({ lv: a.lv, t: a.t, val: a.val, fix: a.fix }));
  // 新しい記録はいまの変更点・判定を使う。過去の記録を開いたときは保存した時点のものを見せる
  const showChanges = frozen?.changes ?? changes;
  const showChecks = frozen?.checks ?? liveChecks;

  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 3500); };

  const save = async (nextActs = acts): Promise<string | undefined> => {
    try {
      const nid = await store.saveMeeting({
        id, site_id: siteId, drawing_id: drawingId, held_on: held, attendees: who,
        changes: showChanges, checks: showChecks, decisions: dec, actions: nextActs,
      });
      setId(nid);
      setFrozen({ changes: showChanges, checks: showChecks });
      await reload();
      return nid;
    } catch (e) {
      flash('保存できませんでした：' + (e instanceof Error ? e.message : String(e)));
      return undefined;
    }
  };

  const open = (m: MeetingRow) => {
    setId(m.id); setHeld(m.held_on); setWho(m.attendees); setDec(m.decisions); setActs(m.actions ?? []);
    setFrozen({ changes: m.changes, checks: m.checks });
  };
  const fresh = () => { setId(undefined); setHeld(today()); setWho(''); setDec(''); setActs([]); setFrozen(null); };

  const fromCheck = (c: { t: string; fix: string }) =>
    setActs((a) => [...a, { text: c.fix ? `${c.t}：${c.fix}` : c.t, trade: guessTrade(c.t, trades), date: today(), sent: false }]);

  const send = async (i: number) => {
    const a = acts[i];
    if (!a.text.trim() || !a.date) { flash('内容と日付を入れてください'); return; }
    if (!a.trade) { flash('業種を選んでください'); return; }
    const okGo = window.confirm(
      `工程表の「${a.trade}」の ${a.date} に送ります。\n\n` +
      '工程表を開いたままの端末があると、そちらで保存したときにこの1件が消えることがあります。送ったあと工程表で確認してください。',
    );
    if (!okGo) return;
    try {
      await store.sendToKoutei(siteId, a.trade, a.date, a.text);
      const next = acts.map((x, j) => (j === i ? { ...x, sent: true } : x));
      setActs(next);
      await save(next);
      flash('工程表に送りました');
    } catch (e) {
      flash('送れませんでした：' + (e instanceof Error ? e.message : String(e)));
    }
  };

  const copyText = async () => {
    const t = [
      `【現場打合せ記録】${title}`, `日付：${held}`, `立会者：${who || '—'}`, '',
      '■変更点', ...(showChanges.length ? showChanges.map((c) => `・${c.label}：${c.plan} → ${c.measured}`) : ['・なし（図面どおり）']), '',
      '■判定', ...(showChecks.length ? showChecks.map((c) => `・[${levelName(c.lv as 'ng')}] ${c.t}：${c.val}${c.fix ? `（案：${c.fix}）` : ''}`) : ['・すべてOK']), '',
      '■決定事項', dec || '—', '',
      '■対応', ...(acts.length ? acts.map((a) => `・${a.text}（${a.trade || '—'} ${a.date}）${a.sent ? ' 工程表済' : ''}`) : ['—']),
    ].join('\n');
    try { await navigator.clipboard.writeText(t); flash('コピーしました。LINEに貼れます'); }
    catch { flash('コピーできませんでした'); }
  };

  return (
    <div className="meet">
      <div className="row2">
        <label>日付<input type="date" value={held} onChange={(e) => setHeld(e.target.value)} disabled={readOnly} /></label>
        <label>立会者<input value={who} onChange={(e) => setWho(e.target.value)} placeholder="例：東京管財 大桃様" disabled={readOnly} /></label>
      </div>

      <h3>変更点 {frozen ? <span className="hint">（保存した時点）</span> : null}</h3>
      {showChanges.length ? <ul className="plain">{showChanges.map((c) => <li key={c.path} className="num">{c.label}：{c.plan} → <b className="chg">{c.measured}</b></li>)}</ul> : <p className="hint">図面どおり（変更なし）</p>}

      <h3>判定（OK以外）</h3>
      {showChecks.length ? (
        <ul className="plain">
          {showChecks.map((c, i) => (
            <li key={i} className={c.lv}>
              <b>[{levelName(c.lv as 'ng')}] {c.t}</b> {c.val}{c.fix ? <div className="fix">→ {c.fix}</div> : null}
              {!readOnly ? <button className="mini" onClick={() => fromCheck(c)}>対応に追加</button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="hint">すべてOK</p>}

      <h3>決定事項</h3>
      <textarea rows={4} value={dec} onChange={(e) => setDec(e.target.value)} placeholder="例：折戸は枠外H1880で発注。棚はFL1830に下げる" disabled={readOnly} />

      <h3>対応（工程表へ送れます）</h3>
      {acts.map((a, i) => (
        <div key={i} className="act">
          <input value={a.text} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} disabled={readOnly || a.sent} aria-label="内容" />
          <div className="actrow">
            <select value={a.trade} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, trade: e.target.value } : x)))} disabled={readOnly || a.sent} aria-label="業種">
              <option value="">業種</option>
              {[...new Set([...trades, '大工', '建具', '電気', '設備・水道・ガス', '内装'])].map((t) => <option key={t}>{t}</option>)}
            </select>
            <input type="date" value={a.date} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} disabled={readOnly || a.sent} aria-label="日付" />
            {a.sent ? <span className="sent">工程表済</span> : !readOnly ? (
              <>
                <button className="mini" onClick={() => void send(i)}>工程表へ送る</button>
                <button className="mini" onClick={() => setActs(acts.filter((_, j) => j !== i))} aria-label="削除">削除</button>
              </>
            ) : null}
          </div>
        </div>
      ))}
      {!readOnly ? <button className="btn" onClick={() => setActs([...acts, { text: '', trade: '', date: today(), sent: false }])}>＋ 対応を追加</button> : null}

      <div className="sheetbtns" style={{ marginTop: 14 }}>
        {!readOnly ? <button className="btn primary" onClick={() => void save().then((x) => x && flash('保存しました'))}>記録を保存</button> : null}
        <button className="btn" onClick={() => void copyText()}>LINE用にコピー</button>
        {id ? <button className="btn" onClick={fresh}>新しい記録</button> : null}
      </div>
      {msg ? <div className="toast" role="status">{msg}</div> : null}

      {list.length ? (
        <>
          <h3>これまでの記録</h3>
          <ul className="plain past">
            {list.map((m) => (
              <li key={m.id}>
                <button className="link" onClick={() => open(m)}>{m.held_on}　{m.attendees || '立会者なし'}</button>
                <span className="hint">変更{m.changes.length}・NG{m.checks.filter((c) => c.lv === 'ng').length}・対応{(m.actions ?? []).length}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** 判定の項目から業種の見当をつける。工程表にその業種行があれば優先 */
function guessTrade(t: string, trades: string[]): string {
  const pick = (cands: string[]) => cands.find((c) => trades.includes(c)) ?? cands[0];
  if (/折戸|扉|建具|見込み/.test(t)) return pick(['建具', '大工']);
  if (/スイッチ|コンセント/.test(t)) return pick(['電気']);
  if (/キッチン|フード|シャワー|洗面|便器|洗濯/.test(t)) return pick(['設備・水道・ガス', '大工']);
  return pick(['大工']);
}
