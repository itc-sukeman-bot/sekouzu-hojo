'use client';
/**
 * 元図トレース（kind: 'trace'）の平面。元図の線・文字・手書きを下敷きに、電気の器具だけを動かす・足す・消す・直す。
 *   - 編集モード：器具をつまんで動かす（離すと保存）。ちょんと押すと、文字・名前・種類を直す／複製／削除
 *   - 「足す」で種類を選び、置く所をタップ
 *   - 赤い小さな点と細線：元図の赤印の位置（器具をずらしたときの元の位置）
 */
import { useMemo, useRef, useState } from 'react';
import type { Check } from '../lib/sz/checks';
import { T_NAME, type TElec, type TKind, type TraceModel } from '../lib/sz/trace';
import { DragTip, useDrag, type DragOut } from './useDrag';
import { useWidth } from './useWidth';

interface Props {
  S: TraceModel; A: Check[];
  changed: Set<string>;
  onEdit: (path: string) => void;
  drag?: { step: number; out: DragOut };
}

const RED = '#d6336c';
const R = 5.6;   // 記号の半径（pt）
const ROT: Record<string, number> = { S: 0, N: 180, E: -90, W: 90 };
const PALETTE: TKind[] = ['out', 'sw', 'light', 'dl', 'tv', 'tel', 'ac', 'acu', 'fan', 'ih'];

/** 記号（座標は pt） */
export function traceSymbol(e: Pick<TElec, 'k' | 'side' | 'cnt' | 'u'> & { y2p?: number }, cx: number, cy: number, hot = false) {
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
      const n = Math.max(1, e.cnt ?? 1), hz = e.side === 'N' || e.side === 'S';
      return <g>{Array.from({ length: n }, (_, i) => { const d = (i - (n - 1) / 2) * R * 1.4; return <circle key={i} cx={hz ? cx + d : cx} cy={hz ? cy : cy + d} r={R * 0.55} fill={hot ? '#e08a00' : RED} />; })}</g>;
    }
    case 'light': return <circle cx={cx} cy={cy} r={R} stroke={st.stroke} strokeWidth={0.9} fill="#fff" strokeDasharray={e.u ? '1.6 1.2' : undefined} />;
    case 'dl': return <g><circle cx={cx} cy={cy} r={R} {...st} /><text x={cx} y={cy + 2.1} fontSize={5.6} textAnchor="middle" fill={RED} fontWeight={700}>DL</text></g>;
    case 'fan': return <g><circle cx={cx} cy={cy} r={R} {...st} /><path d={`M${cx - R * 0.75} ${cy}C${cx - R * 0.4} ${cy - R * 0.9} ${cx - R * 0.1} ${cy + R * 0.9} ${cx} ${cy}C${cx + R * 0.1} ${cy - R * 0.9} ${cx + R * 0.4} ${cy + R * 0.9} ${cx + R * 0.75} ${cy}`} stroke={RED} strokeWidth={0.7} fill="none" /></g>;
    case 'acu': return <g><rect x={cx - R * 1.9} y={cy - R * 0.75} width={R * 3.8} height={R * 1.5} {...st} /><text x={cx} y={cy + 2} fontSize={5.6} textAnchor="middle" fill={RED} fontWeight={700}>AC</text></g>;
    case 'rail': { const y2 = e.y2p ?? cy + 40; return <g><path d={`M${cx} ${cy}V${y2}`} stroke={st.stroke} strokeWidth={2.6} strokeLinecap="round" /><path d={`M${cx - R * 0.8} ${cy}H${cx + R * 0.8}M${cx - R * 0.8} ${y2}H${cx + R * 0.8}`} stroke={RED} strokeWidth={0.8} /></g>; }
    default: return <circle cx={cx} cy={cy} r={R} {...st} />;
  }
}

/** 図に出す文字：「2E」「TV2」などと、結線の英字・推定・要確認 */
export function traceLabel(e: TElec): string {
  const parts: string[] = [];
  if (e.lab) parts.push(e.lab);
  if (e.g) parts.push(e.g);
  if (e.k === 'sw') {
    if ((e.cnt ?? 1) > 1) parts.push(`${e.cnt}連推定`);
    if (e.way) parts.push('3路推定');
  }
  if (e.u) parts.push('推定');
  if (e.q && e.k !== 'sw') parts.push('要確認');
  return parts.join(' ');
}

export default function PlanTrace({ S, changed, onEdit, drag }: Props) {
  const [box, Wbox] = useWidth();
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState<number | null>(null);
  const [placing, setPlacing] = useState<TKind | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const k = S.ptPerMm;
  const V = S.view ?? { x: 0, y: 0, w: S.page.w, h: S.page.h };
  // 「全体」は幅と画面の高さの両方に収める（PC で図全体が1画面に入る）
  const fitH = typeof window !== 'undefined' ? Math.max(360, window.innerHeight - 290) : 800;
  const Wz = Math.max(300, Math.min(Wbox, (fitH * V.w) / V.h)) * zoom;
  const Hz = (Wz * V.h) / V.w;
  const pxPerMm = (Wz / V.w) * k;
  const dragger = useDrag(pxPerMm, drag?.step ?? 10, drag?.out ?? { onPreview: () => {}, onCommit: () => {}, onTap: () => {} });
  const underlay = useMemo(() => ({ __html: S.underlay.svg }), [S.underlay.svg]);
  const E = S.elec;
  const selEl = sel != null ? E[sel] : undefined;

  const commitNew = (el: TElec) => drag?.out.onCommit({ [`t+.${new Date().toISOString()}`]: JSON.stringify(el) });
  const placeAt = (ev: React.PointerEvent) => {
    if (!placing || !svgRef.current) return;
    const r = svgRef.current.getBoundingClientRect();
    const x = (V.x + ((ev.clientX - r.left) / r.width) * V.w) / k, y = (V.y + ((ev.clientY - r.top) / r.height) * V.h) / k;
    const kk = placing;
    setPlacing(null);
    commitNew({ k: kk, n: `${T_NAME[kk]}（足した）`, x: Math.round(x), y: Math.round(y), side: ['light', 'dl', 'fan'].includes(kk) ? 'C' : 'S', lab: kk === 'out' ? '2' : '' });
  };

  return (
    <div className="figwrap">
      <DragTip tip={dragger.tip} />
      {drag ? (
        <div className="palette" role="group" aria-label="電気を足す">
          <span className="hint">{placing ? `「${T_NAME[placing]}」を置く所をタップ` : '足す：'}</span>
          {PALETTE.map((pk) => (
            <button key={pk} aria-pressed={placing === pk} title={T_NAME[pk]} onClick={() => setPlacing(placing === pk ? null : pk)}>
              <svg width="26" height="18" viewBox="-13 -9 26 18" aria-hidden>{traceSymbol({ k: pk, side: ['light', 'dl', 'fan'].includes(pk) ? 'C' : 'S' }, 0, 0)}</svg>
              <span>{T_NAME[pk].replace('コンセント', 'ｺﾝｾﾝﾄ')}</span>
            </button>
          ))}
        </div>
      ) : null}
      {drag && selEl ? (
        <div className="selpop">
          <div className="selrow">
            <b>{selEl.n}</b>
            <button className="mini" aria-label="閉じる" onClick={() => setSel(null)}>×</button>
          </div>
          {selEl.q ? <div className="selrow hint">要確認：{selEl.q}</div> : null}
          <div className="selrow">
            <button className="mini" onClick={() => { const i = sel!; setSel(null); onEdit(`t.${i}.lab`); }}>図の文字を直す</button>
            <button className="mini" onClick={() => { const i = sel!; setSel(null); onEdit(`t.${i}.n`); }}>名前を直す</button>
            <button className="mini" onClick={() => { const i = sel!; setSel(null); onEdit(`t.${i}.k`); }}>種類を変える</button>
            <button className="mini" onClick={() => { const i = sel!; setSel(null); onEdit(`t.${i}.g`); }}>結線の英字</button>
          </div>
          <div className="selrow">
            <button className="mini" onClick={() => { const c: TElec = { ...selEl, off: undefined, x: selEl.x + 300, n: selEl.n }; setSel(null); commitNew(c); }}>となりに複製（300mm）</button>
            <button className="mini danger" onClick={() => { if (confirm(`「${selEl.n}」を消します（元に戻すで戻せます）`)) drag.out.onCommit({ [`t.${sel}.k`]: '-' }); setSel(null); }}>削除</button>
          </div>
        </div>
      ) : null}
      <div className="zoom" role="group" aria-label="拡大">
        {[1, 1.6, 2.4].map((z) => <button key={z} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z === 1 ? '全体' : `×${z}`}</button>)}
      </div>
      <div ref={box} className="fig scroll">
        <svg ref={svgRef} width={Wz} height={Hz} viewBox={`${V.x} ${V.y} ${V.w} ${V.h}`} role="img" aria-label="施工図補助 元図トレース" fontFamily="'IPAGothic','Hiragino Sans',sans-serif">
          <rect x={V.x} y={V.y} width={V.w} height={V.h} fill="#fff" />
          <g dangerouslySetInnerHTML={underlay} />
          {S.underlay.images.map((im, i) => <image key={i} href={im.href} x={im.x} y={im.y} width={im.w} height={im.h} />)}
          {(S.notes ?? []).map((n, i) => <text key={i} x={n.x} y={n.y} fontSize={6.5} fill={n.c} fontWeight={700}>{n.t}</text>)}
          {E.map((e, i) => {
            if (e.off) return null;
            const cx = e.x * k, cy = e.y * k;
            const hot = sel === i || changed.has(`t.${i}.x`) || changed.has(`t.${i}.y`);
            const { tx, ty, lx, ly } = e;
            const lab = traceLabel(e);
            const labX = lx != null ? cx + lx * k : cx + R + 1.5, labY = ly != null ? cy + ly * k : cy + 2.5;
            return (
              <g key={i}>
                {tx != null && ty != null && Math.hypot(tx - e.x, ty - e.y) > 30 ? (
                  <g><path d={`M${tx * k} ${ty * k}L${cx} ${cy}`} stroke={RED} strokeWidth={0.45} /><circle cx={tx * k} cy={ty * k} r={1.1} fill={RED} /></g>
                ) : null}
                {traceSymbol({ ...e, y2p: e.y2 != null ? e.y2 * k : undefined }, cx, cy, hot)}
                {lab ? <text x={labX} y={labY} fontSize={7.4} fill={RED} fontWeight={700} stroke="#fff" strokeWidth={2.2} paintOrder="stroke">{lab}</text> : null}
                {drag && !placing ? (
                  <circle cx={cx} cy={cy} r={R * 1.8} fill={sel === i ? 'rgba(224,138,0,0.18)' : 'transparent'} stroke={sel === i ? '#e08a00' : 'rgba(224,138,0,0.45)'} strokeWidth={0.6}
                    style={{ cursor: 'move', touchAction: 'none' }}
                    onPointerDown={(ev) => dragger.start(ev, {
                      paths: [`t.${i}.x`, `t.${i}.y`], axis: 'xy',
                      calc: (dx, dy) => [Math.round(e.x + dx), Math.round(e.y + dy)],
                      label: (v) => `${e.n}　${Math.round(Number(v[0]) - e.x)}, ${Math.round(Number(v[1]) - e.y)}mm`,
                      onTap: () => setSel(sel === i ? null : i),
                    })} />
                ) : null}
              </g>
            );
          })}
          {placing ? <rect x={V.x} y={V.y} width={V.w} height={V.h} fill="rgba(224,138,0,0.06)" style={{ cursor: 'crosshair', touchAction: 'none' }} onPointerUp={placeAt} /> : null}
        </svg>
      </div>
    </div>
  );
}
