'use client';
/**
 * 平面図（v2：帯×区間）。北が上。線は全部細線、色はレイヤーごと。
 * 区間の数字・帯の奥行き（左）・壁をタップすると onEdit(path)。
 */
import { useState } from 'react';
import { fixRect, geoB, hv, type BandsModel } from '../lib/sz/grid';
import { fmt, type Check } from '../lib/sz/checks';
import { LAYER, MARK, type LayerId } from '../lib/sz/layers';
import { useWidth } from './useWidth';

interface Props {
  S: BandsModel; A: Check[];
  changed: Set<string>; visible: Set<LayerId>;
  onEdit: (path: string) => void; onElev: (key: string) => void;
}

export default function PlanBands({ S, A, changed, visible, onEdit, onElev }: Props) {
  const [box, W] = useWidth();
  const [zoom, setZoom] = useState(1);
  const g = geoB(S);
  const Wz = W * zoom;
  const m = { l: 54, r: 16, t: 16, b: 16 };
  const sc = (Wz - m.l - m.r) / g.W;
  const Hh = m.t + g.Hy * sc + m.b;
  const X = (x: number) => m.l + x * sc;
  const Y = (y: number) => m.t + y * sc;
  const fs = W < 520 && zoom === 1 ? 10 : 12;
  const ng = new Set(A.filter((a) => a.lv === 'ng').map((a) => a.zone));
  const ngT = A.filter((a) => a.lv === 'ng').map((a) => a.t);
  const on = (l: LayerId) => visible.has(l);
  const st = (l: LayerId, color?: string, dash?: string) => ({
    stroke: color ?? LAYER[l].color, strokeWidth: LAYER[l].w, strokeDasharray: dash ?? LAYER[l].dash,
    fill: 'none' as const, vectorEffect: 'non-scaling-stroke' as const,
  });
  const out: React.ReactNode[] = [];
  let i = 0;
  const k = () => `p${i++}`;
  const tap = (path: string) => ({ onClick: () => onEdit(path), style: { cursor: 'pointer' } });

  // 部屋：NG＝薄い赤、実測で変えた＝薄い橙
  const changedRoom = new Set<string>();
  for (const b of S.bands) for (const s of b.segs) if (changed.has(`m.${b.id}.${s.id}`) || changed.has(`mh.${b.id}`)) changedRoom.add(s.room ?? s.id);
  for (const [id, r] of Object.entries(g.room)) {
    const fill = ng.has(id) ? MARK.ng : changedRoom.has(id) ? MARK.changed : null;
    if (fill) out.push(<rect key={k()} x={X(r.x0)} y={Y(r.y0)} width={(r.x1 - r.x0) * sc} height={(r.y1 - r.y0) * sc} fill={fill} opacity={0.1} />);
  }

  // 区間（壁・躯体）と帯の下の壁
  for (const b of S.bands) {
    const gb = g.band[b.id];
    for (const s of b.segs) {
      const sx = gb.seg[s.id];
      if (s.k === 'wall' && on('kabe')) {
        const c = changed.has(`wt.${b.id}.${s.id}`) ? MARK.changed : undefined;
        out.push(<rect key={k()} x={X(sx.x0)} y={Y(gb.y0)} width={Math.max(1, (sx.x1 - sx.x0) * sc)} height={b.d * sc} {...st('kabe', c)} {...tap(`wt.${b.id}.${s.id}`)} />);
      }
      if (s.k === 'fix' && on('kutai')) {
        out.push(<rect key={k()} x={X(sx.x0)} y={Y(gb.y0)} width={(sx.x1 - sx.x0) * sc} height={b.d * sc} {...st('kutai', undefined, '2 3')} />);
        if (on('moji') && (sx.x1 - sx.x0) * sc > 40) out.push(<text key={k()} x={X((sx.x0 + sx.x1) / 2)} y={Y((gb.y0 + gb.y1) / 2) + 4} fontSize={fs - 1} textAnchor="middle" fill={LAYER.kutai.color}>{s.l}</text>);
      }
    }
    // 壁の無い部屋の境目（クローゼットと洋室など）は基準線で区切る
    if (on('kijun')) b.segs.forEach((s, si) => {
      const n = b.segs[si + 1];
      if (s.k === 'room' && n?.k === 'room' && (s.room ?? s.id) !== (n.room ?? n.id)) {
        const xx = gb.seg[s.id].x1;
        out.push(<line key={k()} x1={X(xx)} y1={Y(gb.y0)} x2={X(xx)} y2={Y(gb.y1)} {...st('kijun')} />);
      }
    });
    const sp = g.sep[b.id];
    if (sp && on('kabe')) {
      const c = changed.has(`ws.${b.id}`) ? MARK.changed : undefined;
      out.push(<rect key={k()} x={X(sp.x0)} y={Y(sp.y0)} width={(sp.x1 - sp.x0) * sc} height={Math.max(1, sp.t * sc)} {...st('kabe', c)} {...tap(`ws.${b.id}`)} />);
    }
  }
  if (on('kabe')) out.push(<rect key={k()} x={X(0)} y={Y(0)} width={g.W * sc} height={g.Hy * sc} {...st('kabe')} />);

  // 器具
  S.fix.forEach((x, fi) => {
    const r = fixRect(g, x);
    if (!r || !on('kigu')) return;
    const wx = x.along === 'x' ? x.W : x.D, wy = x.along === 'x' ? x.D : x.W;
    let x0 = r.x0, y0 = r.y0;
    if (x.side === 'S') y0 = r.y1 - wy;
    if (x.side === 'E') x0 = r.x1 - wx;
    if (x.along === 'x' && x.at === 'end') x0 = r.x1 - wx;
    if (x.along === 'y' && x.at === 'end') y0 = r.y1 - wy;
    const bad = ngT.some((t) => t.startsWith(x.n));
    out.push(<rect key={k()} x={X(x0)} y={Y(y0)} width={wx * sc} height={wy * sc} {...st('kigu', bad ? MARK.ng : undefined)} {...tap(`fx.${fi}.W`)} />);
    if (on('moji') && wx * sc > 30) out.push(<text key={k()} x={X(x0 + wx / 2)} y={Y(y0 + wy / 2) + 4} fontSize={fs - 2} textAnchor="middle" fill={bad ? MARK.ng : LAYER.kigu.color}>{x.n.split(' ')[0]}</text>);
  });
  // ユニット（据付必要寸法を破線で）
  S.units.forEach((u, ui) => {
    const b = g.band[u.band], sx = b?.seg[u.seg];
    if (!sx || !on('kigu')) return;
    const bad = ngT.some((t) => t.startsWith(u.n));
    out.push(<rect key={k()} x={X(sx.x0)} y={Y(b.y0)} width={u.needX * sc} height={u.needY * sc} {...st('kigu', bad ? MARK.ng : undefined, '4 2')} {...tap(`u.${ui}.needY`)} />);
    if (on('moji')) out.push(<text key={k()} x={X(sx.x0) + 4} y={Y(b.y0 + u.needY) - 4} fontSize={fs - 2} fill={bad ? MARK.ng : LAYER.kigu.color}>{u.n.split(' ').slice(0, 2).join(' ')} 据付{u.needX}×{u.needY}</text>);
  });

  // 建具
  S.doors.forEach((d) => {
    if (!on('tategu')) return;
    const bad = ngT.some((t) => t.startsWith(d.n));
    const c = bad ? MARK.ng : undefined;
    if ('sep' in d.on) {
      const sp = g.sep[d.on.sep], sx = g.band[d.on.sep]?.seg[d.on.seg];
      if (!sp || !sx) return;
      const cx = (sx.x0 + sx.x1) / 2, w = Math.min(d.W, sx.x1 - sx.x0);
      const yc = sp.y0 + sp.t / 2;
      out.push(<line key={k()} x1={X(cx - w / 2)} y1={Y(yc)} x2={X(cx + w / 2)} y2={Y(yc)} stroke="#fff" strokeWidth={sp.t * sc + 1} />);
      const hx = cx + w / 2, leaf = w - 40;
      out.push(<line key={k()} x1={X(hx)} y1={Y(yc)} x2={X(hx)} y2={Y(yc + leaf)} {...st('tategu', c)} />);
      out.push(<path key={k()} d={`M ${X(hx)} ${Y(yc + leaf)} A ${leaf * sc} ${leaf * sc} 0 0 1 ${X(hx - leaf)} ${Y(yc)}`} {...st('tategu', c)} strokeDasharray="3 2" />);
    } else {
      const b = g.band[d.on.band], sx = b?.seg[d.on.seg];
      if (!sx) return;
      const yc = (b.y0 + b.y1) / 2, w = d.W;
      const xc = (sx.x0 + sx.x1) / 2;
      out.push(<line key={k()} x1={X(xc)} y1={Y(yc - Math.min(w, b.y1 - b.y0) / 2)} x2={X(xc)} y2={Y(yc + Math.min(w, b.y1 - b.y0) / 2)} stroke="#fff" strokeWidth={(sx.x1 - sx.x0) * sc + 1} />);
      // 引戸は廊下側（東）に引き込む
      const xl = sx.x1 + 25;
      out.push(<line key={k()} x1={X(xl)} y1={Y(yc - w / 2)} x2={X(xl)} y2={Y(yc + w / 2)} {...st('tategu', c)} />);
      out.push(<line key={k()} x1={X(xl + 15)} y1={Y(yc - w / 2)} x2={X(xl + 15)} y2={Y(yc + w / 2)} {...st('tategu', c)} strokeDasharray="3 2" />);
    }
  });

  // 部屋名・天井高
  if (on('moji')) for (const r of S.rooms) {
    const gr = g.room[r.id];
    if (!gr) continue;
    const cx = (gr.x0 + gr.x1) / 2, cy = (gr.y0 + gr.y1) / 2;
    const cor = r.corridor ? `　有効${fmt(Math.min(...S.bands.flatMap((b) => b.segs.filter((s) => (s.room ?? s.id) === r.id).map((s) => g.band[b.id].seg[s.id].x1 - g.band[b.id].seg[s.id].x0))))}` : '';
    out.push(<text key={k()} x={X(cx)} y={Y(cy) - 2} fontSize={fs} textAnchor="middle" fill={ng.has(r.id) ? MARK.ng : LAYER.moji.color}>{r.n}{cor}</text>);
    const chPath = `h.${r.ch}`;
    out.push(<text key={k()} x={X(cx)} y={Y(cy) + fs + 1} fontSize={fs - 2} textAnchor="middle" fill={changed.has(chPath) ? MARK.changed : LAYER.sunpo.color} {...tap(chPath)}>CH{fmt(hv(S, r.ch))}</text>);
  }

  // 寸法：帯の奥行き（左）と、各帯の区間（帯の上端の内側）
  if (on('sunpo')) {
    const xl = m.l - 14;
    out.push(<line key={k()} x1={xl} y1={Y(0)} x2={xl} y2={Y(g.Hy)} {...st('sunpo')} />);
    for (const b of S.bands) {
      const gb = g.band[b.id];
      out.push(<line key={k()} x1={xl - 4} y1={Y(gb.y0)} x2={xl + 4} y2={Y(gb.y0)} {...st('sunpo')} />);
      out.push(<line key={k()} x1={xl - 4} y1={Y(gb.y1)} x2={xl + 4} y2={Y(gb.y1)} {...st('sunpo')} />);
      const p = `mh.${b.id}`;
      out.push(<text key={k()} x={xl - 6} y={Y((gb.y0 + gb.y1) / 2) + 4} fontSize={fs} textAnchor="end" fill={changed.has(p) ? MARK.changed : LAYER.sunpo.color} {...tap(p)}>{fmt(b.d)}</text>);
      const yd = Y(gb.y0) + fs + 3;
      for (const s of b.segs) {
        const sx = gb.seg[s.id];
        if (s.k === 'wall') continue;
        const path = `m.${b.id}.${s.id}`;
        const w = (sx.x1 - sx.x0) * sc;
        if (w < 18) continue;
        out.push(<line key={k()} x1={X(sx.x0) + 1} y1={yd + 3} x2={X(sx.x1) - 1} y2={yd + 3} {...st('sunpo')} strokeDasharray="1 2" />);
        out.push(<text key={k()} x={X((sx.x0 + sx.x1) / 2)} y={yd} fontSize={fs - 1} textAnchor="middle" fill={changed.has(path) ? MARK.changed : LAYER.sunpo.color} {...tap(path)}>{fmt(sx.x1 - sx.x0)}</text>);
      }
    }
    out.push(<text key={k()} x={xl - 6} y={Y(g.Hy) + 12} fontSize={fs - 1} textAnchor="end" fill={LAYER.sunpo.color}>計{fmt(g.Hy)}</text>);
  }

  // 展開方向マーク
  if (on('moji')) {
    const per: Record<string, number> = {};
    for (const e of S.elevs) {
      const gr = g.room[e.room];
      if (!gr) continue;
      const n = (per[e.room] = (per[e.room] ?? 0) + 1);
      const mx = gr.x0 + (gr.x1 - gr.x0) * 0.18 + (n - 1) * 260, my = gr.y1 - Math.min(260, (gr.y1 - gr.y0) * 0.2);
      out.push(
        <g key={k()} onClick={() => onElev(e.key)} style={{ cursor: 'pointer' }}>
          <circle cx={X(mx)} cy={Y(my)} r={8} fill="#fff" stroke={LAYER.moji.color} strokeWidth={0.5} />
          <text x={X(mx)} y={Y(my) + 3.5} fontSize={10} textAnchor="middle" fill={LAYER.moji.color}>{e.key}</text>
        </g>,
      );
    }
  }

  return (
    <div className="figwrap">
      <div className="zoom" role="group" aria-label="拡大">
        {[1, 1.6, 2.4].map((z) => <button key={z} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z === 1 ? '全体' : `×${z}`}</button>)}
      </div>
      <div ref={box} className="fig scroll">
        <svg width={Wz} height={Hh} viewBox={`0 0 ${Wz} ${Hh}`} role="img" aria-label="施工図補助 平面図">
          <rect x={0} y={0} width={Wz} height={Hh} fill="#fff" />
          {out}
        </svg>
      </div>
    </div>
  );
}
