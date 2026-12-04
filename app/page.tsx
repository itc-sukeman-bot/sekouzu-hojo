'use client';
/**
 * 入口。ログイン → 現場の一覧（工程表の gk_sites）→ 図面 → 本体。
 * 場所は URL の ?site=&d= に持つ（再読み込み・共有しても同じ画面に戻れる）。
 * ?demo を付けると Supabase 無しで見本（ピクセル新宿405）を触れる。保存はされない。
 * ?demo=win（ウィン青山339）、?demo=iijima1・iijima2（26-156 栄区飯島町 1階・2階。元図トレース）も開ける。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { createClient, hasSupabaseConfig } from '../lib/supabase';
import { PIXEL405, type Model } from '../lib/sz/model';
import { WIN339 } from '../lib/sz/models/win339';
import { validateTrace, type TraceModel } from '../lib/sz/trace';
import { isBands, isTrace, type AnyModel } from '../lib/sz/engine';
import { demoStore, supabaseStore, type DrawingRow, type SiteRow, type Store } from '../lib/sz/store';
import DrawingApp from '../components/DrawingApp';
import LoginPage from '../components/LoginPage';

interface Loc { site: string | null; d: string | null }
const readLoc = (): Loc => {
  const sp = new URLSearchParams(window.location.search);
  return { site: sp.get('site'), d: sp.get('d') };
};
const writeLoc = (l: Loc) => {
  const sp = new URLSearchParams(window.location.search);
  for (const k of ['site', 'd'] as const) { const v = l[k]; if (v) sp.set(k, v); else sp.delete(k); }
  const q = sp.toString();
  window.history.pushState(null, '', window.location.pathname + (q ? `?${q}` : ''));
};

export default function Page() {
  const [demo, setDemo] = useState<string | null | undefined>(undefined);
  const [trace, setTrace] = useState<TraceModel | null>(null);
  useEffect(() => { const sp = new URLSearchParams(window.location.search); setDemo(sp.has('demo') ? (sp.get('demo') || '405') : null); }, []);
  // 元図トレースの見本は大きい（1枚 約100KB）ので、開くときだけ読む
  useEffect(() => {
    if (demo !== 'iijima1' && demo !== 'iijima2') return;
    const load = demo === 'iijima1' ? import('../lib/sz/models/iijima156_1f_trace.json') : import('../lib/sz/models/iijima156_2f_trace.json');
    void load.then((m) => setTrace(m.default as unknown as TraceModel));
  }, [demo]);
  const isTr = demo === 'iijima1' || demo === 'iijima2';
  const demoS = useMemo(() => demoStore(demo === 'win' ? WIN339 : isTr ? (trace ?? PIXEL405) : PIXEL405), [demo, isTr, trace]);
  if (demo === undefined) return null;
  if (isTr && !trace) return <div className="notice"><div className="noticebox">読み込み中…</div></div>;
  if (demo) return <Shell store={demoS} me="見本" onSignOut={null} />;
  return <Authed />;
}

function Authed() {
  const supabase = createClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [supabase]);
  const store = useMemo(() => (supabase ? supabaseStore(supabase) : null), [supabase]);

  if (!hasSupabaseConfig()) {
    return (
      <div className="notice"><div className="noticebox">
        <h1>Supabase の設定がまだです</h1>
        <p><code>NEXT_PUBLIC_SUPABASE_URL</code> と <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> を環境変数に入れてください（見積アプリと同じ値）。</p>
        <p>見た目だけ確かめるときは <a href="/?demo">/?demo</a> を開いてください。</p>
      </div></div>
    );
  }
  if (!supabase || !store) return null;
  if (session === undefined) return <div className="notice"><div className="noticebox">読み込み中…</div></div>;
  if (session === null) return <LoginPage supabase={supabase} />;
  return <Shell store={store} me={session.user.email ?? ''} onSignOut={() => void supabase.auth.signOut()} />;
}

function Shell({ store, me, onSignOut }: { store: Store; me: string; onSignOut: (() => void) | null }) {
  const [loc, setLoc] = useState<Loc>({ site: null, d: null });
  useEffect(() => {
    setLoc(readLoc());
    const h = () => setLoc(readLoc());
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, []);
  const go = useCallback((l: Loc) => { writeLoc(l); setLoc(l); }, []);

  if (loc.site && loc.d) return <DrawingLoader store={store} siteId={loc.site} drawingId={loc.d} onBack={() => go({ site: loc.site, d: null })} />;
  if (loc.site) return <SitePage store={store} siteId={loc.site} onOpen={(d) => go({ site: loc.site, d })} onBack={() => go({ site: null, d: null })} />;
  return <SiteList store={store} me={me} onSignOut={onSignOut} onOpen={(s) => go({ site: s, d: null })} />;
}

function SiteList({ store, me, onSignOut, onOpen }: { store: Store; me: string; onSignOut: (() => void) | null; onOpen: (id: string) => void }) {
  const [sites, setSites] = useState<SiteRow[] | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { store.listSites().then(setSites).catch((e) => setErr(e instanceof Error ? e.message : String(e))); }, [store]);
  const shown = (sites ?? []).filter((s) => !q || s.name.includes(q) || s.site_code.includes(q));
  return (
    <div className="app">
      <header className="bar">
        <div className="ttl"><b>施工図補助</b><span className="hint">{me}</span></div>
        {onSignOut ? <button className="mini" onClick={onSignOut}>ログアウト</button> : null}
      </header>
      <main className="panel">
        <input className="search" placeholder="現場名・案件番号で探す" value={q} onChange={(e) => setQ(e.target.value)} aria-label="現場を探す" />
        {err ? <div className="errbar">{err}</div> : null}
        {sites && !sites.length && !err ? <p className="hint">見られる現場がありません。工程表の編集メンバーか、施工図補助のメンバーに入っているか確認してください。</p> : null}
        {sites === null && !err ? <p className="hint">読み込み中…</p> : null}
        <ul className="sites">
          {shown.map((s) => (
            <li key={s.id}>
              <button onClick={() => onOpen(s.id)}>
                <span className="code num">{s.site_code || '—'}</span>
                <span className="nm">{s.name}</span>
                <span className="hint">{s.drawings ? `図面 ${s.drawings}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">現場は工程表（現場管理）と同じ一覧です。ここでは現場を作りません。</p>
      </main>
    </div>
  );
}

function SitePage({ store, siteId, onOpen, onBack }: { store: Store; siteId: string; onOpen: (d: string) => void; onBack: () => void }) {
  const [site, setSite] = useState<{ name: string; site_code: string } | null>(null);
  const [list, setList] = useState<DrawingRow[] | null>(null);
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');
  const [canEdit, setCanEdit] = useState(false);
  const reload = useCallback(() => store.listDrawings(siteId).then(setList).catch((e) => setMsg(String(e))), [store, siteId]);
  useEffect(() => {
    store.siteName(siteId).then(setSite).catch(() => setSite({ name: '（現場が見つかりません）', site_code: '' }));
    store.canEdit(siteId).then(setCanEdit);
    void reload();
  }, [store, siteId, reload]);

  const create = async (model: AnyModel, title: string) => {
    try { const id = await store.createDrawing(siteId, title, model); onOpen(id); }
    catch (e) { setMsg('作れませんでした：' + (e instanceof Error ? e.message : String(e))); }
  };
  const fromPaste = () => {
    try {
      const j = JSON.parse(paste);
      const model: AnyModel = j.model ?? j.state ?? j;
      if (isTrace(model)) {
        const bad = validateTrace(model);
        if (bad) throw new Error(bad);
        void create(model, model.project || '図面');
        return;
      }
      if (isBands(model)) {
        if (!model.bands?.length || !model.h) throw new Error('bands と h が入っていません');
        void create(model, model.project || '図面');
        return;
      }
      if (!model.chains || !model.h) throw new Error('chains と h が入っていません');
      void create({ ...PIXEL405, ...model }, model.project || '図面');
    } catch (e) { setMsg('読めませんでした：' + (e instanceof Error ? e.message : String(e))); }
  };

  return (
    <div className="app">
      <header className="bar">
        <button className="back" onClick={onBack} aria-label="現場の一覧へ">‹</button>
        <div className="ttl"><b>{site?.name ?? '…'}</b><span className="hint num">{site?.site_code}</span></div>
      </header>
      <main className="panel">
        <h3>図面</h3>
        {list && !list.length ? <p className="hint">まだ図面がありません。</p> : null}
        <ul className="sites">
          {(list ?? []).map((d) => (
            <li key={d.id}>
              <button onClick={() => onOpen(d.id)}>
                <span className="nm">{d.title || '図面'}</span>
                <span className="hint">{d.status === 'field' ? '現場合わせ中' : d.status === 'confirmed' ? '確定' : '事前'}・{d.updated_at.slice(0, 10)}</span>
              </button>
            </li>
          ))}
        </ul>
        {canEdit ? (
          <>
            <h3>図面を足す</h3>
            <p className="hint">Claude が作った図面データ（JSON）を貼り付けてください。</p>
            <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"project":"…","chains":{…},"h":{…}}' />
            <div className="sheetbtns">
              <button className="btn primary" onClick={fromPaste} disabled={!paste.trim()}>貼り付けた図面で作る</button>
              <button className="btn" onClick={() => void create(PIXEL405, PIXEL405.project + '（見本）')}>見本（405）で作る</button>
            </div>
          </>
        ) : null}
        {msg ? <div className="errbar">{msg}</div> : null}
      </main>
    </div>
  );
}

function DrawingLoader({ store, siteId, drawingId, onBack }: { store: Store; siteId: string; drawingId: string; onBack: () => void }) {
  const [d, setD] = useState<DrawingRow | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    store.listDrawings(siteId).then((l) => {
      const hit = l.find((x) => x.id === drawingId);
      if (hit) setD(hit); else setErr('図面が見つかりません');
    }).catch((e) => setErr(String(e)));
    store.canEdit(siteId).then(setCanEdit);
  }, [store, siteId, drawingId]);
  if (err) return <div className="notice"><div className="noticebox"><p>{err}</p><button className="btn" onClick={onBack}>戻る</button></div></div>;
  if (!d) return <div className="notice"><div className="noticebox">読み込み中…</div></div>;
  // 古い図面データに無い項目は見本の値で補う（model_version を上げるまでのつなぎ）
  const dm = d.model as AnyModel;
  // 元図トレースは中身を確かめてから描く（DB を直接書き換えられても、変な線・画像は出さない）
  const bad = isTrace(dm) ? validateTrace(dm) : null;
  if (bad) return <div className="notice"><div className="noticebox"><p>この図面は開けません：{bad}</p><button className="btn" onClick={onBack}>戻る</button></div></div>;
  const base: AnyModel = isBands(dm) || isTrace(dm) ? dm
    : { ...PIXEL405, ...dm, h: { ...PIXEL405.h, ...dm.h }, walls: { ...PIXEL405.walls, ...dm.walls }, floors: { ...PIXEL405.floors, ...(dm.floors ?? {}) } };
  return <DrawingApp store={store} siteId={siteId} drawingId={drawingId} base={base} title={d.title} readOnly={!canEdit} onBack={onBack} />;
}
