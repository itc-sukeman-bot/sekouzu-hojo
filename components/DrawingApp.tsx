'use client';
/**
 * 施工図補助の本体。図面データ（model）に実測（sz_measurements）を重ね、判定を出す。
 * 平面・展開図・一覧のどこで入れても同じ path に保存する。
 * 電波が弱くて保存できなかった実測は端末に預けて、つながったら送る。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { levelName } from '../lib/sz/checks';
import { applyB, checksB, normElecB } from '../lib/sz/grid';
import type { DragOut, Val } from './useDrag';
import { engineFor, type AnyModel } from '../lib/sz/engine';
import { LAYERS, type LayerId } from '../lib/sz/layers';
import { overridesFrom, type MeasRow, type Store } from '../lib/sz/store';
import PlanView from './PlanView';
import ElevView, { ELEVS } from './ElevView';
import PlanBands from './PlanBands';
import ElevBands, { elevListB } from './ElevBands';
import EditSheet from './EditSheet';
import MeetingPanel from './MeetingPanel';
import PlanLines from './PlanLines';
import PlanTrace from './PlanTrace';
import { applyT } from '../lib/sz/trace';
import { DoorTable, ElecTable, FinishTable, TitleBlock } from './SheetInfo';

type Tab = 'plan' | 'elev' | 'naisun' | 'list' | 'meet';

interface Props {
  store: Store;
  siteId: string;
  drawingId: string;
  base: AnyModel;
  title: string;
  readOnly: boolean;
  onBack: () => void;
}

interface Pending { drawingId: string; path: string; view: string; elev_key: string | null; plan: number | string | null; value: number | string | null; at: string; note?: string; partial?: boolean }
const QKEY = 'sz-pending';
const loadQ = (): Pending[] => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
const saveQ = (q: Pending[]) => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch { /* 預けられなくても画面は動かす */ } };
const LKEY = 'sz-layers';
const BATCH = 'batch:';
/** 元図トレースで入力シートを開いてよい path か：ある器具の決まった項目、または画面で足した器具（URL を手で作っても無い行は書かない） */
const traceEditable = (S: { elec: { id: string; added?: boolean }[] }, p: string) => {
  const [h, id, f] = p.split('.');
  if (h === 't+') return S.elec.some((e) => e.id === id && e.added) && f === undefined;
  return h === 't' && ['x', 'y', 'lab', 'n', 'k', 'g'].includes(f) && S.elec.some((e) => e.id === id);
};

export default function DrawingApp({ store, siteId, drawingId, base, title, readOnly, onBack }: Props) {
  const [rows, setRows] = useState<MeasRow[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [tab, setTab] = useState<Tab>('plan');
  const [elev, setElev] = useState('A');
  const [edit, setEdit] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [step, setStep] = useState(10);
  const [link, setLink] = useState(true);
  const [preview, setPreview] = useState<Record<string, Val> | null>(null);
  const [err, setErr] = useState('');
  const [visible, setVisible] = useState<Set<LayerId>>(() => new Set(LAYERS.map((l) => l.id)));

  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(LKEY) || 'null'); if (Array.isArray(v)) setVisible(new Set(v)); } catch { /* 既定のまま */ }
    setPending(loadQ().filter((p) => p.drawingId === drawingId));
    // ?tab=elev&e=B でその画面から開ける（打合せ記録やLINEから直接開くため）
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get('tab');
    if (t === 'plan' || t === 'elev' || t === 'naisun' || t === 'list' || t === 'meet') setTab(t);
    const e = sp.get('e');
    if (e) setElev(e);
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
    const sent = new Set<string>();
    for (const p of mine) {
      try { await store.addMeasurement(drawingId, { path: p.path, view: p.view, elev_key: p.elev_key, plan: p.plan, value: p.value, note: p.note }); if (p.note) sent.add(p.note); }
      catch { left.push(p); }
    }
    // まとめの一部だけ送れたら、残りに印を付ける（元に戻すとき DB の送れた行も探すため）
    for (const p of left) if (p.note && sent.has(p.note)) p.partial = true;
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
      measured_by_email: null, measured_at: p.at, undone_at: null, note: p.note ?? '',
    })),
  ], [rows, pending]);
  const ov = useMemo(() => overridesFrom(allRows), [allRows]);
  const eng = useMemo(() => engineFor(base), [base]);
  const st = useMemo(() => eng.state(ov), [eng, ov]);
  const A = st.A;
  // 編集モードで動かしている間だけ、動かした値を重ねて描く（判定もその場で出し直す）
  const view2 = useMemo(() => {
    if (!st.v2) return null;
    if (!preview) return { S: st.v2.S, A };
    const S = applyB(st.v2.S, preview);
    return { S, A: checksB(S) };
  }, [st, A, preview]);
  // 元図トレース：動かしている間だけ重ねる
  const view3 = useMemo(() => (st.v3 ? (preview ? applyT(st.v3.S, preview) : st.v3.S) : null), [st, preview]);
  const elevs = useMemo(() => (st.v2 ? elevListB(st.v2.S) : ELEVS), [st]);
  // 図面に無い面が選ばれていたら最初の面へ（URL で指定した面は残す）
  useEffect(() => { setElev((cur) => (elevs.some((x) => x.key === cur) ? cur : elevs[0].key)); }, [elevs]);
  // この図面に無いタブ（元図トレースの展開図、内寸計画）が URL で選ばれていたら平面へ
  useEffect(() => {
    if ((tab === 'elev' && st.v3) || (tab === 'naisun' && !st.v2)) {
      setTab('plan');
      // URL の tab も消す（再読み込み・共有で同じことが起きないように）
      const sp = new URLSearchParams(window.location.search); sp.delete('tab'); sp.delete('e');
      const q = sp.toString(); window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : ''));
    }
  }, [tab, st]);
  // 元図トレースは「実際に効いた行」だけを変更にする（壊れた行・無い器具の行・空の名前は出さない）
  const changed = useMemo(() => new Set(Object.keys(ov).filter((p) => (st.v3
    ? (p.startsWith('t+.') ? eng.current(st, p) != null : String(eng.current(st, p)) !== String(eng.plan(p)))
    : normElecB(p, eng.plan(p)) !== normElecB(p, ov[p])))), [ov, eng, st]);

  const cnt = (lv: string) => A.filter((a) => a.lv === lv).length;
  const ord: Record<string, number> = { ng: 0, wa: 1, ok: 2 };
  const sorted = [...A].sort((a, b) => ord[a.lv] - ord[b.lv]);

  const currentOf = (path: string) => eng.current(st, path);
  const viewOf = () => (tab === 'elev' ? 'elev' : tab === 'plan' ? 'plan' : 'form');

  /** 内寸計画の割付を図面に入れる（1件ずつ保存） */
  const applySteps = async (steps: { path: string; to: number | string }[]) => {
    for (const x of steps) await put(x.path, x.to);
  };

  /** つまんで動かした結果をまとめて保存（読み直しは最後に1回）。2件以上は同じ「まとめ」の印を付け、元に戻すで一緒に戻す。
   *  値が null の行は「図面どおりに戻す」 */
  const putMany = async (ov2: Record<string, Val | null>) => {
    const items = Object.entries(ov2).filter(([p, v]) => String(currentOf(p)) !== String(v));
    if (!items.length) { setPreview(null); return; }
    const note = items.length > 1 ? `${BATCH}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` : '';
    const done = new Set<string>();
    try {
      for (const [path, value] of items) { await store.addMeasurement(drawingId, { path, view: viewOf(), elev_key: tab === 'elev' ? elev : null, plan: eng.plan(path), value, note }); done.add(path); }
      await reload();
    } catch {
      // 送れなかった分だけ預ける（送れた分を二重に送らない）
      const q = [...loadQ(), ...items.filter(([path]) => !done.has(path)).map(([path, value]) => ({ drawingId, path, view: viewOf(), elev_key: tab === 'elev' ? elev : null, plan: eng.plan(path), value, at: new Date().toISOString(), note, partial: done.size > 0 }))];
      saveQ(q);
      setPending(q.filter((x) => x.drawingId === drawingId));
      // 一部だけ送れたときは、送れた分を読み直して画面と DB をそろえる
      if (done.size) { try { await reload(); } catch { /* 読めなくても預けた分は出す */ } }
    } finally {
      setPreview(null);
    }
  };
  const dragOut: DragOut = { onPreview: setPreview, onCommit: (o) => void putMany(o), onTap: setEdit };
  const drag = editMode && !readOnly ? { step, out: dragOut, link } : undefined;
  /** 高さの一括そろえ（スイッチ・リモコン／低い位置のコンセント） */
  const alignH = (which: 'switch' | 'outlet') => {
    const E = st.v2?.S.elec ?? [];
    const pick = E.map((e, i) => ({ e, i })).filter(({ e }) => !e.off && e.h != null && (which === 'switch' ? e.k === 'switch' || e.k === 'ctrl' : (e.k.startsWith('outlet') || e.k === 'tv' || e.k === 'lan') && e.h <= 400));
    if (!pick.length) return;
    const def = which === 'switch' ? 1200 : 250;
    const a = prompt(`${which === 'switch' ? 'スイッチ・リモコン' : '床近くのコンセント・TV・LAN'} ${pick.length}か所の高さ（FLから中心まで）`, String(def));
    const v = Number(a);
    if (!a || !(v > 0)) return;
    void putMany(Object.fromEntries(pick.map(({ i }) => [`e.${i}.h`, v])));
  };

  const put = async (path: string, value: number | string | null) => {
    const m = { path, view: viewOf(), elev_key: tab === 'elev' ? elev : null, plan: eng.plan(path), value };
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
      let q = loadQ();
      const idx = q.map((x) => x.drawingId).lastIndexOf(drawingId);
      const bn = idx >= 0 ? q[idx].note : '';
      const partial = bn?.startsWith(BATCH) && (q.some((x) => x.drawingId === drawingId && x.note === bn && x.partial) || rows.some((r) => !r.undone_at && r.note === bn));
      if (partial) {
        // まとめの一部が送れているときだけ、DB を読み直して送れた行も一緒に戻す（手元の rows は古いことがある）。
        // DB 側を取り消せなかったときは預け中も消さない（半分だけ戻るのを防ぐ。もう一度押せばやり直せる）。
        // 全部が預け中なら DB に行は無いので、オフラインでも預け中から消すだけで戻せる
        try {
          const fresh = await store.loadMeasurements(drawingId);
          for (const r of fresh.filter((x) => !x.undone_at && x.note === bn)) await store.undoMeasurement(r.id);
        } catch (e) { setErr('元に戻せませんでした（つながったらもう一度）：' + (e instanceof Error ? e.message : String(e))); return; }
        q = q.filter((x) => !(x.drawingId === drawingId && x.note === bn));
      } else if (bn?.startsWith(BATCH)) q = q.filter((x) => !(x.drawingId === drawingId && x.note === bn));
      else if (idx >= 0) q.splice(idx, 1);
      saveQ(q);
      setPending(q.filter((x) => x.drawingId === drawingId));
      if (partial) void reload();
      return;
    }
    const last = [...rows].filter((r) => !r.undone_at).sort((a, b) => (a.measured_at < b.measured_at ? 1 : -1))[0];
    if (!last) return;
    // まとめて保存した行（つまんで動かした x・y など）は一緒に戻す
    const group = last.note?.startsWith(BATCH) ? rows.filter((r) => !r.undone_at && r.note === last.note) : [last];
    try { for (const r of group) await store.undoMeasurement(r.id); await reload(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  const changes = useMemo(() => [...changed].map((p) => {
    return { path: p, label: eng.label(p), plan: eng.show(st, p, eng.plan(p)), measured: eng.show(st, p, currentOf(p)) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [changed, eng, st]);

  const listRows = eng.rows(st);

  return (
    <div className={'app' + (st.v3 ? ' wide' : '')}>
      <header className="bar">
        <button className="back" onClick={onBack} aria-label="現場の一覧へ">‹</button>
        <div className="ttl"><b>{title}</b><span className="hint">施工図補助{readOnly ? '（閲覧のみ）' : ''}</span></div>
        {!readOnly ? <button className="mini" onClick={() => void undo()} disabled={!rows.some((r) => !r.undone_at) && !pending.length}>元に戻す</button> : null}
      </header>

      <section className="sum">
        <button className={'chip ng' + (cnt('ng') ? '' : ' zero')} onClick={() => setOpen((v) => !v)}>NG {cnt('ng')}{A.some((x) => x.lv === 'ng' && x.prov) ? `（仮${A.filter((x) => x.lv === 'ng' && x.prov).length}）` : ''}</button>
        <button className={'chip wa' + (cnt('wa') ? '' : ' zero')} onClick={() => setOpen((v) => !v)}>要確認 {cnt('wa')}</button>
        <button className="chip ok" onClick={() => { setOpen(true); setShowAll(true); }}>OK {cnt('ok')}</button>
        <button className="link" onClick={() => setOpen((v) => !v)}>{open ? '判定をたたむ' : '判定を見る'}</button>
        {pending.length ? <span className="pend">未送信 {pending.length}件（つながったら送ります）</span> : null}
      </section>
      {open ? (
        <section className="alerts">
          {sorted.filter((a) => showAll || a.lv !== 'ok').map((a, i) => (
            <div key={i} className={'al ' + a.lv + (a.prov ? ' prov' : '')}>
              <b>{levelName(a.lv, a.prov)}｜{a.t}</b><span className="num">{a.val}</span>
              {a.fix ? <div className="fix">→ {a.fix}</div> : null}
            </div>
          ))}
          {!showAll ? <button className="link" onClick={() => setShowAll(true)}>OKも表示（{cnt('ok')}件）</button> : <button className="link" onClick={() => setShowAll(false)}>OKを隠す</button>}
        </section>
      ) : null}
      {err ? <div className="errbar">{err}</div> : null}

      <nav className="tabs" role="tablist">
        {([['plan', '平面'], ...(st.v3 ? [] : [['elev', '展開図']]), ...(st.v2 ? [['naisun', '内寸計画']] : []), ['list', '一覧'], ['meet', '打合せ']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{l}</button>
        ))}
      </nav>

      {(tab === 'plan' || tab === 'elev') && st.v2 && !readOnly ? (
        <div className={'editbar' + (editMode ? ' on' : '')}>
          <button className="mini" aria-pressed={editMode} onClick={() => { setEditMode((v) => !v); setPreview(null); }}>{editMode ? '✓ 編集モード' : '✎ 編集モード'}</button>
          {editMode ? (
            <>
              <span className="seg" role="group" aria-label="吸着の刻み">
                {[1, 10, 50].map((n) => <button key={n} aria-pressed={step === n} onClick={() => setStep(n)}>{n}mm</button>)}
              </span>
              <button className="mini" aria-pressed={link} onClick={() => setLink((v) => !v)} title="帯をまたいで同じ線の境目をいっしょに動かす">{link ? '🔗 線をつなげて動かす' : '線は帯ごと'}</button>
              <button className="mini" onClick={() => alignH('switch')}>スイッチ高さ一括</button>
              <button className="mini" onClick={() => alignH('outlet')}>コンセント高さ一括</button>
              <span className="hint">橙の枠をつまんで動かす（近くの器具・線に吸い付く）・離すと保存（元に戻すで戻せる）。電気をちょんと押すと、スイッチの種類・連数、どのスイッチで点けるか、回路、複製・削除</span>
            </>
          ) : <span className="hint">線や器具を図の上で動かして直せます</span>}
        </div>
      ) : null}
      {(tab === 'plan' || tab === 'elev') && !st.v3 ? (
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
            {st.v1 ? <PlanView S={st.v1.S} R={st.v1.R} A={A} changed={changed} visible={visible} onEdit={setEdit} onElev={(k) => { setElev(k); setTab('elev'); }} /> : null}
            {view3 ? <PlanTrace S={view3} A={A} changed={preview ? new Set([...changed, ...Object.keys(preview)]) : changed} onEdit={setEdit} editing={edit}
              drag={editMode && !readOnly ? { step, out: dragOut } : undefined}
              tools={!readOnly ? (
                <>
                  <button className="mini tool" aria-pressed={editMode} onClick={() => { setEditMode((v) => !v); setPreview(null); }}>{editMode ? '✓ 編集モード' : '✎ 編集モード'}</button>
                  {editMode ? (
                    <span className="seg" role="group" aria-label="吸着の刻み">
                      {[1, 10, 50].map((n) => <button key={n} aria-pressed={step === n} onClick={() => setStep(n)}>{n}mm</button>)}
                    </span>
                  ) : null}
                  <span className="hint one" title={editMode ? '電気の記号をつまんで動かす・離すと保存（元に戻すで戻せる）。ちょんと押すと文字・名前・種類を直す／複製／削除。「足す」で器具を置く。壁・建具・寸法は元図の下敷きなので動かない' : '元図を下敷きに、電気の器具を図の上で動かして直せます'}>
                    {editMode ? 'つまんで動かす・押すと直す' : '元図を下敷きに、電気の器具を動かして直せます'}
                  </span>
                </>
              ) : null} /> : null}
            {view3 ? (
              <>
                <h3 className="sh">起こし方</h3>
                <ul className="plain">{view3.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
                <p className="hint">起こした図面：{view3.source}</p>
              </>
            ) : null}
            {view2 ? <PlanBands S={view2.S} A={view2.A} changed={preview ? new Set([...changed, ...Object.keys(preview)]) : changed} visible={visible} onEdit={setEdit} onElev={(k) => { setElev(k); setTab('elev'); }} drag={drag} /> : null}
            {st.v2 ? (
              <>
                <TitleBlock S={st.v2.S} sheet="平面図" />
                <h3 className="sh">建具表</h3><DoorTable S={st.v2.S} />
                <h3 className="sh">仕上表</h3><FinishTable S={st.v2.S} />
                {st.v2.S.elec?.length ? <><h3 className="sh">電気 器具表</h3><ElecTable S={st.v2.S} /></> : null}
              </>
            ) : null}
            {!st.v3 ? <p className="hint">寸法の数字・壁をタップすると実測を入れられます。記号の丸をタップするとその面の展開図へ。橙＝実測で変えた所、赤＝NG、※仮＝図面から読めず仮に置いた値。</p> : null}
          </>
        ) : null}
        {tab === 'elev' ? (
          <>
            <div className="seg">
              {elevs.map((e) => <button key={e.key} aria-pressed={elev === e.key} onClick={() => setElev(e.key)}>{e.name}</button>)}
            </div>
            {st.v1 ? <ElevView elevKey={elev} S={st.v1.S} R={st.v1.R} A={A} changed={changed} visible={visible} onEdit={setEdit} /> : null}
            {view2 ? <ElevBands elevKey={elev} S={view2.S} A={view2.A} changed={preview ? new Set([...changed, ...Object.keys(preview)]) : changed} visible={visible} onEdit={setEdit} drag={drag} /> : null}
            {st.v2 ? <TitleBlock S={st.v2.S} sheet={`展開図 ${elevs.find((x) => x.key === elev)?.name ?? ''}`} /> : null}
            <p className="hint">右の高さ・下の幅の数字をタップすると実測を入れられます。平面と同じ値なので、ここで変えると平面と判定も変わります。</p>
          </>
        ) : null}
        {tab === 'naisun' && st.v2 ? (
          <PlanLines S={st.v2.S} changed={changed} readOnly={readOnly} onEdit={setEdit} onApply={(x) => void applySteps(x)} />
        ) : null}
        {tab === 'list' ? (
          <div className="list">
            {listRows.map((g) => (
              <div key={g.group}>
                <h3>{g.group}</h3>
                <table>
                  <tbody>
                    {g.paths.map((p) => {
                      const pv = eng.plan(p), cv = currentOf(p), ch = changed.has(p);
                      const show = (v: number | string | null) => eng.show(st, p, v);
                      return (
                        <tr key={p} onClick={() => setEdit(p)}>
                          <td>{eng.label(p).replace(`${g.group.replace(/の寸法$/, '')}・`, '')}</td>
                          <td className="r num">{show(pv)}</td>
                          <td className={'r num' + (ch ? ' chg' : '')}>{ch ? show(cv) : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            {!st.v3 ? <h3>壁の構成</h3> : null}
            {!st.v3 ? <table><tbody>{Object.entries((st.v1?.S ?? st.v2!.S).walls).map(([k, w]) => <tr key={k}><td>{k}</td><td>{w.n}</td><td className="r num">{w.t}</td></tr>)}</tbody></table> : null}
            {st.v2 ? (
              <>
                <h3>建具表</h3><DoorTable S={st.v2.S} />
                <h3>仕上表</h3><FinishTable S={st.v2.S} />
                {st.v2.S.elec?.length ? <><h3>電気 器具表</h3><ElecTable S={st.v2.S} /></> : null}
                <h3>仕様・品番（承認図・見積から）</h3>
                <div className="specs">
                  {[...st.v2.S.doors, ...st.v2.S.units, ...st.v2.S.fix].filter((x) => x.spec?.length).map((x) => (
                    <div key={x.n}><b>{x.n}</b><ul>{x.spec!.map((t, j) => <li key={j}>{t}</li>)}</ul></div>
                  ))}
                  {(st.v2.S.specs ?? []).map((x) => (
                    <div key={x.room}><b>{x.room}</b><ul>{x.items.map((t, j) => <li key={j}>{t}</li>)}</ul></div>
                  ))}
                </div>
                <h3>図面から読めず仮に置いた値</h3>
                <ul className="plain">{st.v2.S.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
                <p className="hint">起こした図面：{st.v2.S.source}</p>
              </>
            ) : null}
          </div>
        ) : null}
        {tab === 'meet' ? (
          <MeetingPanel store={store} siteId={siteId} drawingId={drawingId} title={title} changes={changes} A={A} readOnly={readOnly} />
        ) : null}
      </main>

      {edit && !(st.v3 && !traceEditable(st.v3.S, edit)) ? (
        <EditSheet path={edit} label={eng.label(edit)} options={eng.choices(st, edit)}
          current={eng.show(st, edit, currentOf(edit))} currentRaw={currentOf(edit)} plan={eng.show(st, edit, eng.plan(edit))}
          changed={changed.has(edit)} readOnly={readOnly} text={eng.isText?.(edit) ?? false} required={!!st.v3 && /\.n$/.test(edit)}
          onSave={(v) => void put(edit, v)} onReset={() => void put(edit, null)} onClose={() => setEdit(null)} />
      ) : null}
    </div>
  );
}
