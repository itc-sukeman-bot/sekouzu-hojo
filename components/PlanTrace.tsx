'use client';
/**
 * 元図トレース（kind: 'trace'）の平面。元図の線・文字・手書きを下敷きに、電気の器具だけを動かす・足す・消す・直す。
 *   - 編集モード：器具をつまんで動かす（離すと保存）。ちょんと押すと、文字・名前・種類を直す／複製／削除
 *   - 「足す」で種類を選び、置く所をタップ
 *   - 赤い小さな点と細線：元図の赤印の位置（器具をずらしたときの元の位置）
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Check } from '../lib/sz/checks';
import { MAXCNT, newId, T_NAME, type TElec, type TKind, type TraceModel } from '../lib/sz/trace';
import { DragTip, useDrag, type DragOut } from './useDrag';
import { useWidth } from './useWidth';

interface Props {
  S: TraceModel; A: Check[];
  changed: Set<string>;
  onEdit: (path: string) => void;
  drag?: { step: number; out: DragOut };
  /** 図の上の1行（編集モード・刻み）。拡大のボタンと同じ行に並べる */
  tools?: ReactNode;
  /** いま直している path（シートを開いている間も記号を強調する） */
  editing?: string | null;
}

const RED = '#d6336c';
const R = 5.6;   // 記号の半径（pt）
const ROT: Record<string, number> = { S: 0, N: 180, E: -90, W: 90 };
const PALETTE: TKind[] = ['out', 'sw', 'light', 'dl', 'tv', 'tel', 'ac', 'acu', 'fan', 'ih', 'emp'];

/** 記号（座標は pt） */
export function traceSymbol(e: Pick<TElec, 'k' | 'side'> & Partial<Pick<TElec, 'cnt' | 'u'>> & { y2p?: number }, cx: number, cy: number, hot = false) {
  const st = { stroke: hot ? '#e08a00' : RED, strokeWidth: hot ? 1.4 : 0.8, fill: '#fff' };
  const a = ROT[e.side] ?? 0;
  const half = <path d={`M${-R} 0A${R} ${R} 0 0 0 ${R} 0Z`} fill={RED} />;
  switch (e.k) {
    case 'out': return <g transform={`translate(${cx} ${cy}) rotate(${a})`}><circle r={R} {...st} />{half}<path d={`M${-R * 0.32} ${-R * 0.85}V0M${R * 0.32} ${-R * 0.85}V0`} stroke={RED} strokeWidth={0.8} /></g>;
    case 'ac': return <g transform={`translate(${cx} ${cy}) rotate(${a})`}><circle r={R * 1.1} {...st} /><circle r={R * 0.7} stroke={RED} strokeWidth={0.7} fill="none" /><path d={`M${-R * 0.7} 0A${R * 0.7} ${R * 0.7} 0 0 0 ${R * 0.7} 0Z`} fill={RED} /></g>;
    case 'tv': return <g transform={`translate(${cx} ${cy}) rotate(${a})`}><circle r={R} {...st} />{half}<circle r={R * 0.42} stroke={RED} strokeWidth={0.7} fill="#fff" /></g>;
    case 'tel': return <g transform={`translate(${cx} ${cy}) rotate(${a})`}><circle r={R} {...st} />{half}<circle r={R * 0.32} fill="#fff" /></g>;
    case 'ih': return <g><g transform={`translate(${cx} ${cy}) rotate(${a})`}><circle r={R} {...st} />{half}</g><text x={cx} y={cy + 2} fontSize={5.6} textAnchor="middle" fill="#fff" fontWeight={700}>t</text></g>;
    case 'sw': {
      const n = Math.min(MAXCNT, Math.max(1, Math.floor(Number(e.cnt) || 1))), hz = e.side === 'N' || e.side === 'S';
      return <g>{Array.from({ length: n }, (_, i) => { const d = (i - (n - 1) / 2) * R * 1.4; return <circle key={i} cx={hz ? cx + d : cx} cy={hz ? cy : cy + d} r={R * 0.55} fill={hot ? '#e08a00' : RED} />; })}</g>;
    }
    case 'light': return <circle cx={cx} cy={cy} r={R} stroke={st.stroke} strokeWidth={0.9} fill="#fff" strokeDasharray={e.u ? '1.6 1.2' : undefined} />;
    case 'dl': return <g><circle cx={cx} cy={cy} r={R} {...st} /><text x={cx} y={cy + 2.1} fontSize={5.6} textAnchor="middle" fill={RED} fontWeight={700}>DL</text></g>;
    case 'fan': return <g><circle cx={cx} cy={cy} r={R} {...st} /><path d={`M${cx - R * 0.75} ${cy}C${cx - R * 0.4} ${cy - R * 0.9} ${cx - R * 0.1} ${cy + R * 0.9} ${cx} ${cy}C${cx + R * 0.1} ${cy - R * 0.9} ${cx + R * 0.4} ${cy + R * 0.9} ${cx + R * 0.75} ${cy}`} stroke={RED} strokeWidth={0.7} fill="none" /></g>;
    case 'acu': return <g><rect x={cx - R * 1.9} y={cy - R * 0.75} width={R * 3.8} height={R * 1.5} {...st} /><text x={cx} y={cy + 2} fontSize={5.6} textAnchor="middle" fill={RED} fontWeight={700}>AC</text></g>;
    case 'emp': return <g><rect x={cx - R} y={cy - R} width={R * 2} height={R * 2} stroke={st.stroke} strokeWidth={0.8} strokeDasharray="1.6 1.2" fill="#fff" /><text x={cx} y={cy + 2} fontSize={5.6} textAnchor="middle" fill={RED} fontWeight={700}>空</text></g>;
    case 'rail': { const y2 = e.y2p ?? cy + 40; return <g><path d={`M${cx} ${cy}V${y2}`} stroke={st.stroke} strokeWidth={2.6} strokeLinecap="round" /><path d={`M${cx - R * 0.8} ${cy}H${cx + R * 0.8}M${cx - R * 0.8} ${y2}H${cx + R * 0.8}`} stroke={RED} strokeWidth={0.8} /></g>; }
    default: return <circle cx={cx} cy={cy} r={R} {...st} />;
  }
}

/** 図に出す文字：「2E」「TV2」などと、結線の英字・推定・要確認 */
export function traceLabel(e: TElec): string {
  const parts: string[] = [];
  if (e.lab) parts.push(e.lab);
  if (e.g && e.g !== e.lab) parts.push(e.g);
  if (e.k === 'sw') {
    const sf = e.cf ? '' : '推定';   // 回答で確定したら「推定」を外す
    if ((e.cnt ?? 1) > 1) parts.push(`${e.cnt}連${sf}`);
    if (e.way) parts.push(`3路${sf}`);
  }
  if (e.u) parts.push('推定');
  if (e.q && e.k !== 'sw') parts.push('要確認');
  return parts.join(' ');
}

/** 下敷き（元図の線・文字・画像）。データは React で描く（SVG・HTML の文字列は入れない）。重いので S.underlay が変わらない限り描き直さない */
const Underlay = memo(function Underlay({ u }: { u: TraceModel['underlay'] }) {
  return (
    <g>
      {u.paths.map((p, i) => (
        <path key={i} d={p.d} fill={p.f ?? 'none'} fillOpacity={p.fo} fillRule={p.fr ? 'evenodd' : undefined}
          stroke={p.s ?? 'none'} strokeWidth={p.s ? p.sw : undefined} strokeDasharray={p.sd} />
      ))}
      {u.texts.map((t, i) => (
        <text key={i} x={t.x} y={t.y} fontSize={t.z} fill={t.c ?? '#000'} fontWeight={t.b ? 700 : undefined}
          transform={t.r ? `rotate(${t.r} ${t.x} ${t.y})` : undefined} textLength={t.l} lengthAdjust={t.l ? 'spacingAndGlyphs' : undefined}>{t.t}</text>
      ))}
      {u.images.map((im, i) => <image key={i} href={im.href} x={im.x} y={im.y} width={im.w} height={im.h} />)}
    </g>
  );
});

const ZOOMS = [1, 1.6, 2.4, 4];
const CEIL: TKind[] = ['light', 'dl', 'fan'];

export default function PlanTrace({ S, changed, onEdit, drag, tools, editing }: Props) {
  const [box, Wbox] = useWidth();
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const [placing, setPlacing] = useState<TKind | null>(null);
  const [fitH, setFitH] = useState(700);
  const svgRef = useRef<SVGSVGElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const k = S.ptPerMm;
  const V = S.view ?? { x: 0, y: 0, w: S.page.w, h: S.page.h };
  // 「全体」は図の枠の上端から画面の下までに収める（固定の数字ではなく、実際の位置から）
  useLayoutEffect(() => {
    const f = () => {
      const el = box.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setFitH(Math.max(320, window.innerHeight - top - 12));
    };
    f();
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, [box, drag]);
  const W1 = Math.max(280, Math.min(Wbox - 2, (fitH * V.w) / V.h));
  const Wz = W1 * zoom;
  const Hz = (Wz * V.h) / V.w;
  const sc = Wz / V.w;                 // 画面の px / pt
  const pxPerMm = sc * k;
  const dragger = useDrag(pxPerMm, drag?.step ?? 10, drag?.out ?? { onPreview: () => {}, onCommit: () => {}, onTap: () => {} });
  const E = S.elec;
  const editId = editing?.startsWith('t.') ? editing.split('.')[1] : null;
  const selEl = sel != null ? E.find((e) => e.id === sel && !e.off) : undefined;
  const hitR = Math.max(R * 1.8, 22 / sc);   // 当たり判定：画面上で直径44px以上
  // 図の文字：拡大したら画面上10pxを保つ。全体表示では大きくしすぎると隣と重なるので 9pt まで
  const labFs = Math.max(7.4, Math.min(10 / sc, 9));

  // 拡大・縮小しても、枠の中央が図の同じ所を指すように。
  // 見ている所は図の上の座標（pt）で覚え、人がスクロールしたときだけ更新する（縮小で図が枠より小さくなり
  // ブラウザが位置を切り詰めても、覚えた所は変えない。次に拡大したとき元の所へ戻れる）
  const focal = useRef<{ x: number; y: number } | null>(null);
  const quietUntil = useRef(0);
  const svgOrigin = (el: HTMLDivElement, sv: SVGSVGElement) => {
    const a = el.getBoundingClientRect(), r = sv.getBoundingClientRect();
    return { ox: r.left - a.left + el.scrollLeft, oy: r.top - a.top + el.scrollTop };
  };
  const capture = () => {
    const el = box.current, sv = svgRef.current;
    if (!el || !sv) return;
    const { ox, oy } = svgOrigin(el, sv);
    focal.current = { x: V.x + (el.scrollLeft + el.clientWidth / 2 - ox) / sc, y: V.y + (el.scrollTop + el.clientHeight / 2 - oy) / sc };
  };
  const onScroll = () => { if (performance.now() >= quietUntil.current) capture(); };
  useLayoutEffect(() => {
    const el = box.current, sv = svgRef.current, f = focal.current;
    if (!el || !sv || !f) return;
    const { ox, oy } = svgOrigin(el, sv);
    quietUntil.current = performance.now() + 200;
    el.scrollLeft = ox + (f.x - V.x) * sc - el.clientWidth / 2;
    el.scrollTop = oy + (f.y - V.y) * sc - el.clientHeight / 2;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  // 選んだ記号・直している記号が、メニューやシートの下に隠れないように動かす
  const focusId = editId ?? sel;
  useEffect(() => {
    if (!focusId) return;
    // シート・メニューが描かれてから測る（メニューからシートを開くと focusId は変わらないので editing でも動かす）
    let raf = 0;
    const t = window.setTimeout(() => { raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => {
      const el = box.current;
      const sym = svgRef.current?.querySelector(`[data-id="${CSS.escape(focusId)}"]`);
      if (!el || !sym) return;
      const r = sym.getBoundingClientRect(), fr = el.getBoundingClientRect();
      const covers = [document.querySelector('.sheet'), popRef.current].filter((x): x is Element => !!x && getComputedStyle(x).position === 'fixed');
      const limit = Math.min(fr.bottom, ...covers.map((c) => c.getBoundingClientRect().top)) - 16;
      if (r.bottom > limit) {
        const need = r.bottom - limit;
        el.scrollTop += need;   // 図の枠の中だけで送る（下に余白を足してある）。ページは動かさないのでツールバーは潜らない
      }
      if (r.top < fr.top) el.scrollTop -= fr.top - r.top + 16;
      if (r.left < fr.left || r.right > fr.right) el.scrollLeft += r.left + r.width / 2 - (fr.left + fr.width / 2);
    }); }); }, 30);
    return () => { window.clearTimeout(t); cancelAnimationFrame(raf); };
  }, [focusId, editing, box, Wz]);

  // 編集モードを切ったら、置く待ち・選択を解く
  useEffect(() => { if (!drag) { setPlacing(null); setSel(null); } }, [drag]);

  const toPt = (ev: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: V.x + ((ev.clientX - r.left) / r.width) * V.w, y: V.y + ((ev.clientY - r.top) / r.height) * V.h };
  };
  const commitNew = (el: Omit<TElec, 'id'>) => {
    const id = newId();
    drag?.out.onCommit({ [`t+.${id}`]: JSON.stringify({ ...el, id, added: true }) });
  };
  const placeAt = (ev: React.PointerEvent) => {
    if (!placing || !svgRef.current) return;
    const p = toPt(ev);
    const kk = placing;
    setPlacing(null);
    commitNew({ k: kk, n: `${T_NAME[kk]}（足した）`, x: Math.round(p.x / k), y: Math.round(p.y / k), side: CEIL.includes(kk) ? 'C' : 'S', lab: kk === 'out' ? '2' : '' });
  };
  /** 押した所にいちばん近い器具をつまむ（当たり判定の円が重なっていても、近い方を選ぶ） */
  const grab = (ev: React.PointerEvent) => {
    if (!drag || placing) return;
    const p = toPt(ev);
    let best: TElec | null = null, bd = Infinity;
    for (const e of E) {
      if (e.off) continue;
      const d = Math.hypot(e.x * k - p.x, e.y * k - p.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best || bd > hitR * 1.05) return;
    const e = best;
    dragger.start(ev, {
      paths: [`t.${e.id}.x`, `t.${e.id}.y`], axis: 'xy',
      // 図の外へは出さない（表示範囲の中に収める）
      calc: (dx, dy) => [Math.round(Math.min(Math.max(e.x + dx, V.x / k), (V.x + V.w) / k)), Math.round(Math.min(Math.max(e.y + dy, V.y / k), (V.y + V.h) / k))],
      label: (v) => `${e.n}　${Math.round(Number(v[0]) - e.x)}, ${Math.round(Number(v[1]) - e.y)}mm`,
      onTap: () => setSel(sel === e.id ? null : e.id),
    });
  };
  // シート・下に固定したメニューが出ている間は、図の枠の下に余白を足して、枠の中で記号を上へ送れるようにする
  const covered = !!editing || (!!selEl && typeof window !== 'undefined' && window.innerWidth < 1100);
  const moved = selEl && (changed.has(`t.${selEl.id}.x`) || changed.has(`t.${selEl.id}.y`));

  return (
    <div className="tr">
      <DragTip tip={dragger.tip} />
      <div className="trbar">
        {tools}
        <span className="zoom" role="group" aria-label="拡大">
          {ZOOMS.map((z) => <button key={z} aria-pressed={zoom === z} onClick={() => { if (!focal.current) capture(); setZoom(z); }}>{z === 1 ? '全体' : `×${z}`}</button>)}
        </span>
      </div>
      <div className={'trgrid' + (drag ? ' on' : '')}>
        <div className="trfig">
          {placing ? <div className="trbanner" role="status">「{T_NAME[placing]}」を置く所をタップ<button className="mini" onClick={() => setPlacing(null)}>やめる</button></div> : null}
          <div ref={box} className="fig scroll trscroll" style={{ maxHeight: fitH + 2, paddingBottom: covered ? '55vh' : undefined }}
            onScroll={onScroll}>
            <svg ref={svgRef} width={Wz} height={Hz} viewBox={`${V.x} ${V.y} ${V.w} ${V.h}`} role="img" aria-label="施工図補助 元図トレース" fontFamily="'IPAGothic','Hiragino Sans',sans-serif"
>
              <rect x={V.x} y={V.y} width={V.w} height={V.h} fill="#fff" />
              <Underlay u={S.underlay} />
              {(S.notes ?? []).map((n, i) => <text key={i} x={n.x} y={n.y} fontSize={6.5} fill={n.c} fontWeight={700}>{n.t}</text>)}
              {E.map((e) => {
                if (e.off) return null;
                const cx = e.x * k, cy = e.y * k;
                const hot = sel === e.id || editId === e.id || changed.has(`t.${e.id}.x`) || changed.has(`t.${e.id}.y`);
                const { tx, ty, lx, ly } = e;
                const lab = traceLabel(e);
                const labX = lx != null ? cx + lx * k : cx + R + 1.5, labY = ly != null ? cy + ly * k : cy + 2.5;
                const mine = sel === e.id || editId === e.id;
                return (
                  <g key={e.id} data-id={e.id}>
                    {/* 記号・文字・引出線は押せない（ほかの器具の当たり判定をふさがない）。押せるのは下の当たり判定の円だけ */}
                    <g pointerEvents="none">
                    {tx != null && ty != null && Math.hypot(tx - e.x, ty - e.y) > 30 ? (
                      <g><path d={`M${tx * k} ${ty * k}L${cx} ${cy}`} stroke={RED} strokeWidth={0.45} /><circle cx={tx * k} cy={ty * k} r={1.1} fill={RED} /></g>
                    ) : null}
                    {traceSymbol({ ...e, y2p: e.y2 != null ? e.y2 * k : undefined }, cx, cy, hot)}
                    {lab ? <text x={labX} y={labY} fontSize={labFs} fill={RED} fontWeight={700} stroke="#fff" strokeWidth={labFs * 0.3} paintOrder="stroke">{lab}</text> : null}
                    </g>
                    {drag && !placing ? (
                      <>
                        <circle cx={cx} cy={cy} r={mine ? hitR : Math.min(hitR, R * 1.8 + 3 / sc)} fill={mine ? 'rgba(224,138,0,0.18)' : 'none'}
                          stroke={mine ? '#e08a00' : 'rgba(224,138,0,0.6)'} strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />
                        <circle className="hit" cx={cx} cy={cy} r={hitR} fill="transparent" style={{ cursor: 'move', touchAction: 'none' }} onPointerDown={grab} />
                      </>
                    ) : null}
                  </g>
                );
              })}
              {placing ? <rect x={V.x} y={V.y} width={V.w} height={V.h} fill="rgba(224,138,0,0.06)" style={{ cursor: 'crosshair', touchAction: 'none' }} onPointerUp={placeAt} /> : null}
            </svg>
          </div>
        </div>
        {drag ? (
          <aside className="trside">
            <div className="palette" role="group" aria-label="電気を足す">
              <span className="plab">足す</span>
              {PALETTE.map((pk) => (
                <button key={pk} aria-pressed={placing === pk} title={T_NAME[pk]} onClick={() => { setSel(null); setPlacing(placing === pk ? null : pk); }}>
                  <svg width="26" height="18" viewBox="-13 -9 26 18" aria-hidden>{traceSymbol({ k: pk, side: CEIL.includes(pk) ? 'C' : 'S' }, 0, 0)}</svg>
                  <span>{T_NAME[pk].replace('（本体）', '')}</span>
                </button>
              ))}
            </div>
            {selEl ? (
              <div ref={popRef} className="tpop" role="dialog" aria-label={`${selEl.n} を直す`}>
                <div className="selrow">
                  <b>{selEl.n}</b>
                  <button className="mini x44" aria-label="閉じる" onClick={() => setSel(null)}>×</button>
                </div>
                {selEl.q ? <div className="selrow hint">要確認：{selEl.q}</div> : null}
                <div className="selrow">
                  <button className="mini" onClick={() => onEdit(`t.${selEl.id}.lab`)}>図の文字</button>
                  <button className="mini" onClick={() => onEdit(`t.${selEl.id}.n`)}>名前</button>
                  <button className="mini" onClick={() => onEdit(`t.${selEl.id}.k`)}>種類</button>
                  <button className="mini" onClick={() => onEdit(`t.${selEl.id}.g`)}>結線の英字</button>
                </div>
                <div className="selrow">
                  {moved ? <button className="mini" onClick={() => drag.out.onCommit(Object.fromEntries((['x', 'y'] as const).filter((a) => changed.has(`t.${selEl.id}.${a}`)).map((a) => [`t.${selEl.id}.${a}`, null])))}>元の位置に戻す</button> : null}
                  <button className="mini" onClick={() => {
                    // 複製は位置と形だけ写す（元図の赤印の位置・要確認・推定は写さない）
                    const { id: _i, tx: _tx, ty: _ty, q: _q, u: _u, off: _o, added: _a, lx: _lx, ly: _ly, ...rest } = selEl;
                    commitNew({ ...rest, x: selEl.x + 300, n: `${selEl.n.replace(/（複製）$/, '')}（複製）` });
                    setSel(null);
                  }}>となりに複製</button>
                  <button className="mini danger" onClick={() => { if (confirm(`「${selEl.n}」を消します（元に戻す・一覧の「消した器具」で戻せます）`)) drag.out.onCommit({ [`t.${selEl.id}.k`]: '-' }); setSel(null); }}>削除</button>
                </div>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
