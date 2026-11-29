'use client';
/**
 * 施工図補助の本体。図面データ（model）に実測（sz_measurements）を重ね、判定を出す。
 * 平面・展開図・一覧のどこで入れても同じ path に保存する。
 * 電波が弱くて保存できなかった実測は端末に預けて、つながったら送る。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { applyOverrides, pathLabel, planValue, type Model } from '../lib/sz/model';
import { checks, fmt, levelName, resolve } from '../lib/sz/checks';
import { LAYERS, type LayerId } from '../lib/sz/layers';
import { overridesFrom, type MeasRow, type Store } from '../lib/sz/store';
import PlanView from './PlanView';
import ElevView, { ELEVS } from './ElevView';
import EditSheet from './EditSheet';
import MeetingPanel from './MeetingPanel';

type Tab = 'plan' | 'elev' | 'list' | 'meet';

interface Props {
  store: Store;
  siteId: string;
  drawingId: string;
  base: Model;
  title: string;
  readOnly: boolean;
  onBack: () => void;
}

interface Pending { drawingId: string; path: string; view: string; elev_key: string | null; plan: number | string | null; value: number | string | null; at: string }
const QKEY = 'sz-pending';
const loadQ = (): Pending[] => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
const saveQ = (q: Pending[]) => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch { /* 預けられなくても画面は動かす */ } };
const LKEY = 'sz-layers';

export default function DrawingApp({ store, siteId, drawingId, base, title, readOnly, onBack }: Props) {
  const [rows, setRows] = useState<MeasRow[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [tab, setTab] = useState<Tab>('plan');
  const [elev, setElev] = useState('A');
  const [edit, setEdit] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [err, setErr] = useState('');
  const [visible, setVisible] = useState<Set<LayerId>>(() => new Set(LAYERS.map((l) => l.id)));

  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(LKEY) || 'null'); if (Array.isArray(v)) setVisible(new Set(v)); } catch { /* 既定のまま */ }
    setPending(loadQ().filter((p) => p.drawingId === drawingId));
    // ?tab=elev&e=B でその画面から開ける（打合せ記録やLINEから直接開くため）
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get('tab');
    if (t === 'plan' || t === 'elev' || t === 'list' || t === 'meet') setTab(t);
    const e = sp.get('e');
    if (e && ELEVS.some((x) => x.key === e)) setElev(e);
    const ed = sp.get('edit');
    if (ed) setEdit(ed);
  }, [drawingId]);
  const toggle = (l: LayerId) => setVisible((s) => {
    const n = new Set(s);
    if (n.has(l)) n.delete(l); else n.add(l);
    try { localStorage.setItem(LKEY, JSON.stringify([...n])); } catch { /* 覚えられなくても切り替えは効く */ }
    return n;
  });

  const reload = useCallback(async () => {
    try { setRows(await store.loadMeasurements(drawingId)); setErr(''); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [store, drawingId]);
  useEffect(() => { void reload(); }, [reload]);

  /** 預けた実測を送る。送れた分だけ消す */
  const flush = useCallback(async () => {
    const q = loadQ();
    const mine = q.filter((p) => p.drawingId === drawingId);
    if (!mine.length) return;
    const left: Pending[] = q.filter((p) => p.drawingId !== drawingId);
    for (const p of mine) {
      try { await store.addMeasurement(drawingId, { path: p.path, view: p.view, elev_key: p.elev_key, plan: p.plan, value: p.value }); }
      catch { left.push(p); }
    }
    saveQ(left);
    setPending(left.filter((p) => p.drawingId === drawingId));
    await reload();
  }, [store, drawingId, reload]);
  useEffect(() => {
    void flush();
    const h = () => { void flush(); };
    window.addEventListener('online', h);
    return () => window.removeEventListener('online', h);
  }, [flush]);

  // 保存済み＋預け中を重ねて「いまの図面」を作る
  const allRows = useMemo<MeasRow[]>(() => [
    ...rows,
    ...pending.map((p, i) => ({
      id: `pending-${i}`, path: p.path, view: p.view, elev_key: p.elev_key, plan_value: null,
      measured_value: typeof p.value === 'number' ? p.value : null, measured_text: typeof p.value === 'string' ? p.value : null,
      measured_by_email: null, measured_at: p.at, undone_at: null, note: '',
    })),
  ], [rows, pending]);
  const ov = useMemo(() => overridesFrom(allRows), [allRows]);
  const { S, meas } = useMemo(() => applyOverrides(base, ov), [base, ov]);
  const R = useMemo(() => resolve(S, meas), [S, meas]);
  const A = useMemo(() => checks(S, R), [S, R]);
  const changed = useMemo(() => new Set(Object.keys(ov).filter((p) => String(planValue(base, p)) !== String(ov[p]))), [ov, base]);

  const cnt = (lv: string) => A.filter((a) => a.lv === lv).length;
  const ord: Record<string, number> = { ng: 0, wa: 1, ok: 2 };
  const sorted = [...A].sort((a, b) => ord[a.lv] - ord[b.lv]);

  const currentOf = (path: string): number | string | null => {
    const p = path.split('.');
    if (p[0] === 'm') return R[p[1]]?.v[p[2]] ?? null;
    if (p[0] === 't') return R[p[1]]?.sum ?? null;
    if (p[0] === 'adj') { const id = String(planValue(S, path)); return S.chains[p[1] as 'bottom'].segs.find((s) => s.id === id)?.l ?? id; }
    return planValue(S, path);
  };
  const viewOf = () => (tab === 'elev' ? 'elev' : tab === 'plan' ? 'plan' : 'form');

  const put = async (path: string, value: number | string | null) => {
    const m = { path, view: viewOf(), elev_key: tab === 'elev' ? elev : null, plan: planValue(base, path), value };
    setEdit(null);
    try {
      await store.addMeasurement(drawingId, m);
      await reload();
    } catch {
      // つながらないときは端末に預ける（画面にはすぐ反映）
      const q = [...loadQ(), { drawingId, ...m, at: new Date().toISOString() }];
      saveQ(q);
      setPending(q.filter((x) => x.drawingId === drawingId));
    }
  };

  /** いちばん新しい実測を取り消す（預け中なら預け中から消す） */
  const undo = async () => {
    if (pending.length) {
      const q = loadQ();
      const idx = q.map((x) => x.drawingId).lastIndexOf(drawingId);
      if (idx >= 0) q.splice(idx, 1);
      saveQ(q);
      setPending(q.filter((x) => x.drawingId === drawingId));
      return;
    }
    const last = [...rows].filter((r) => !r.undone_at).sort((a, b) => (a.measured_at < b.measured_at ? 1 : -1))[0];
    if (!last) return;
    try { await store.undoMeasurement(last.id); await reload(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  const changes = useMemo(() => [...changed].map((p) => {
    const pv = planValue(base, p), cv = currentOf(p);
    const show = (v: number | string | null) => (v == null ? '—' : typeof v === 'number' ? fmt(v) : v);
    return { path: p, label: pathLabel(base, p), plan: show(pv), measured: show(cv) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [changed, base, S, R]);

  const listRows: { group: string; paths: string[] }[] = [
    ...(['bottom', 'top', 'depth'] as const).map((ck) => ({
      group: `${S.chains[ck].name}の寸法`,
      paths: [...S.chains[ck].segs.map((s) => (s.k === 'wall' ? `wt.${ck}.${s.id}` : `m.${ck}.${s.id}`)), `t.${ck}`, `adj.${ck}`],
    })),
    { group: '高さ・躯体', paths: Object.keys(S.h).map((k) => `h.${k}`) },
    { group: '建具', paths: S.doors.flatMap((_, i) => ['W', 'H', 'mik', ...(S.doors[i].id === 'wc' ? ['sw', 'hinge', 'swSide'] : [])].map((k) => `d.${i}.${k}`)) },
    { group: '器具', paths: S.fix.map((_, i) => `fx.${i}`) },
  ];

  return (
    <div className="app">
      <header className="bar">
        <button className="back" onClick={onBack} aria-label="現場の一覧へ">‹</button>
        <div className="ttl"><b>{title}</b><span className="hint">施工図補助{readOnly ? '（閲覧のみ）' : ''}</span></div>
        {!readOnly ? <button className="mini" onClick={() => void undo()} disabled={!rows.some((r) => !r.undone_at) && !pending.length}>元に戻す</button> : null}
      </header>

      <section className="sum">
        <button className={'chip ng' + (cnt('ng') ? '' : ' zero')} onClick={() => setShowAll((v) => !v)}>NG {cnt('ng')}</button>
        <button className={'chip wa' + (cnt('wa') ? '' : ' zero')} onClick={() => setShowAll((v) => !v)}>要確認 {cnt('wa')}</button>
        <button className="chip ok" onClick={() => setShowAll((v) => !v)}>OK {cnt('ok')}</button>
        {pending.length ? <span className="pend">未送信 {pending.length}件（つながったら送ります）</span> : null}
      </section>
      <section className="alerts">
        {sorted.filter((a) => showAll || a.lv !== 'ok').map((a, i) => (
          <div key={i} className={'al ' + a.lv}>
            <b>{levelName(a.lv)}｜{a.t}</b><span className="num">{a.val}</span>
            {a.fix ? <div className="fix">→ {a.fix}</div> : null}
          </div>
        ))}
        {!showAll ? <button className="link" onClick={() => setShowAll(true)}>OKも表示（{cnt('ok')}件）</button> : <button className="link" onClick={() => setShowAll(false)}>OKを隠す</button>}
      </section>
      {err ? <div className="errbar">{err}</div> : null}

      <nav className="tabs" role="tablist">
        {([['plan', '平面'], ['elev', '展開図'], ['list', '一覧'], ['meet', '打合せ']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{l}</button>
        ))}
      </nav>

      {tab === 'plan' || tab === 'elev' ? (
        <div className="layers" aria-label="レイヤー">
          {LAYERS.map((l) => (
            <button key={l.id} className={'lay' + (visible.has(l.id) ? ' on' : '')} onClick={() => toggle(l.id)} aria-pressed={visible.has(l.id)}>
              <i style={{ background: l.color }} />{l.name}
            </button>
          ))}
        </div>
      ) : null}

      <main className="panel">
        {tab === 'plan' ? (
          <>
            <PlanView S={S} R={R} A={A} changed={changed} visible={visible} onEdit={setEdit} onElev={(k) => { setElev(k); setTab('elev'); }} />
            <p className="hint">寸法の数字・壁をタップすると実測を入れられます。A・B・W・T の丸をタップするとその壁の展開図へ。橙＝実測で変えた所、赤＝NG。</p>
          </>
        ) : null}
        {tab === 'elev' ? (
          <>
            <div className="seg">
              {ELEVS.map((e) => <button key={e.key} aria-pressed={elev === e.key} onClick={() => setElev(e.key)}>{e.name}</button>)}
            </div>
            <ElevView elevKey={elev} S={S} R={R} A={A} changed={changed} visible={visible} onEdit={setEdit} />
            <p className="hint">右の高さ・下の幅の数字をタップすると実測を入れられます。平面と同じ値なので、ここで変えると平面と判定も変わります。</p>
          </>
        ) : null}
        {tab === 'list' ? (
          <div className="list">
            {listRows.map((g) => (
              <div key={g.group}>
                <h3>{g.group}</h3>
                <table>
                  <tbody>
                    {g.paths.map((p) => {
                      const pv = p.startsWith('adj.') ? (base.chains[p.split('.')[1] as 'bottom'].segs.find((s) => s.id === planValue(base, p))?.l ?? null) : planValue(base, p);
                      const cv = currentOf(p), ch = changed.has(p);
                      const show = (v: number | string | null) => (v == null ? '—' : typeof v === 'number' ? fmt(v) : v);
                      return (
                        <tr key={p} onClick={() => setEdit(p)}>
                          <td>{pathLabel(base, p).replace(`${S.chains.bottom.name}・`, '').replace(`${S.chains.top.name}・`, '').replace(`${S.chains.depth.name}・`, '')}</td>
                          <td className="r num">{show(pv)}</td>
                          <td className={'r num' + (ch ? ' chg' : '')}>{ch ? show(cv) : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            <h3>壁の構成</h3>
            <table><tbody>{Object.entries(S.walls).map(([k, w]) => <tr key={k}><td>{k}</td><td>{w.n}</td><td className="r num">{fmt(w.t)}</td></tr>)}</tbody></table>
          </div>
        ) : null}
        {tab === 'meet' ? (
          <MeetingPanel store={store} siteId={siteId} drawingId={drawingId} title={title} changes={changes} A={A} readOnly={readOnly} />
        ) : null}
      </main>

      {edit ? (
        <EditSheet path={edit} base={base} S={S} current={currentOf(edit)} plan={planValue(base, edit)}
          changed={changed.has(edit)} readOnly={readOnly}
          onSave={(v) => void put(edit, v)} onReset={() => void put(edit, null)} onClose={() => setEdit(null)} />
      ) : null}
    </div>
  );
}
