'use client';
/**
 * 平面図（v2：帯×区間）。北が上。線は全部細線、色はレイヤーごと。
 *   壁：両面の線＋中のハッチ。躯体は網掛け
 *   建具：枠（見込み）・扉・軌跡（開き戸）／閉じた扉・引き込み先・向き・レール（引戸）／折戸
 *   器具：形で描き分け（キッチン・便器・洗面・洗濯パン）。UB は外寸・据付必要寸法・浴槽・排水口
 *   注記レイヤー：建具の W×H・有効開口・品番、壁の構成と厚み、UB の外寸と据付寸法、器具の大きさ
 * 区間の数字・帯の奥行き（左）・壁・建具・器具・注記をタップすると onEdit(path)。
 */
import { useState } from 'react';
import { DEDICATED, doorNo, elecPos, fixRect, geoB, hv, type BandsModel, type BDoor, type BFix, type Geo } from '../lib/sz/grid';
import { fmt, type Check } from '../lib/sz/checks';
import { LAYER, MARK, type LayerId } from '../lib/sz/layers';
import { useWidth } from './useWidth';

interface Props {
  S: BandsModel; A: Check[];
  changed: Set<string>; visible: Set<LayerId>;
  onEdit: (path: string) => void; onElev: (key: string) => void;
}

const DED = (n: string) => DEDICATED.some((w) => n.includes(w));
const LEAF = 33;   // 扉の厚み
const JAMB = 24;   // 縦枠の見付

type TxtOpt = { size?: number; anchor?: 'start' | 'middle' | 'end'; rot?: boolean; path?: string; bold?: boolean; layer?: LayerId };
type Txt = (x: number, y: number, s: string, color: string, o?: TxtOpt) => void;

export default function PlanBands({ S, A, changed, visible, onEdit, onElev }: Props) {
  const [box, W] = useWidth();
  const [zoom, setZoom] = useState(1);
  const g = geoB(S);
  const Wz = W * zoom;
  const m = { l: 66, r: 46, t: 40, b: 16 };
  const sc = (Wz - m.l - m.r) / g.W;
  const Hh = m.t + g.Hy * sc + m.b;
  const X = (x: number) => m.l + x * sc;
  const Y = (y: number) => m.t + y * sc;
  const L = (mm: number) => mm * sc;
  const fs = zoom === 1 ? (W < 520 ? 10 : 11) : 12;
  const fsS = Math.max(9, fs - 2);
  const ng = new Set(A.filter((a) => a.lv === 'ng').map((a) => a.zone));
  const ngT = A.filter((a) => a.lv === 'ng').map((a) => a.t);
  const on = (l: LayerId) => visible.has(l);
  const st = (l: LayerId, color?: string, dash?: string) => ({
    stroke: color ?? LAYER[l].color, strokeWidth: LAYER[l].w, strokeDasharray: dash ?? LAYER[l].dash,
    fill: 'none' as const, vectorEffect: 'non-scaling-stroke' as const,
  });
  const out: React.ReactNode[] = [];
  const top: React.ReactNode[] = [];   // 文字は最後に重ねる（線に隠れないように）
  let i = 0;
  const k = () => `p${i++}`;
  const tap = (path: string) => ({ onClick: () => onEdit(path), style: { cursor: 'pointer' } });
  const txt: Txt = (x, y, s, color, o = {}) => {
    if (!on(o.layer ?? 'moji')) return;
    top.push(
      <text key={k()} x={x} y={y} fontSize={o.size ?? fs} textAnchor={o.anchor ?? 'middle'} fill={color} fontWeight={o.bold ? 500 : 400}
        transform={o.rot ? `rotate(-90 ${x} ${y})` : undefined} {...(o.path ? tap(o.path) : {})}>{s}</text>,
    );
  };
  const CH = LAYER.chuki.color;

  // ── 部屋：NG＝薄い赤、実測で変えた＝薄い橙
  const changedRoom = new Set<string>();
  for (const b of S.bands) for (const s of b.segs) if (changed.has(`m.${b.id}.${s.id}`) || changed.has(`mh.${b.id}`)) changedRoom.add(s.room ?? s.id);
  for (const [id, r] of Object.entries(g.room)) {
    const fill = ng.has(id) ? MARK.ng : changedRoom.has(id) ? MARK.changed : null;
    if (fill) out.push(<rect key={k()} x={X(r.x0)} y={Y(r.y0)} width={L(r.x1 - r.x0)} height={L(r.y1 - r.y0)} fill={fill} opacity={0.08} />);
  }

  // ── 壁（両面の線＋ハッチ）と躯体（網掛け）
  const wallRect = (x0: number, y0: number, w: number, h: number, code: string, path: string, vertical: boolean) => {
    if (!on('kabe')) return;
    const c = changed.has(path) ? MARK.changed : undefined;
    out.push(<rect key={k()} x={X(x0)} y={Y(y0)} width={Math.max(1, L(w))} height={Math.max(1, L(h))} fill="url(#hatchWall)" />);
    out.push(<rect key={k()} x={X(x0)} y={Y(y0)} width={Math.max(1, L(w))} height={Math.max(1, L(h))} {...st('kabe', c)} {...tap(path)} />);
    const t = S.walls[code]?.t ?? 0;
    const label = `${code} t${fmt(t)}`;
    if (vertical) {
      if (L(h) > 70) txt(X(x0) - 3, Y(y0 + h * 0.25), label, c ?? CH, { size: fsS, rot: true, path, layer: 'chuki', anchor: 'end' });
    } else if (L(w) > 60) txt(X(x0) + 4, Y(y0) - 2, label, c ?? CH, { size: fsS, anchor: 'start', path, layer: 'chuki' });
  };
  for (const b of S.bands) {
    const gb = g.band[b.id];
    for (const s of b.segs) {
      const sx = gb.seg[s.id];
      if (s.k === 'wall') wallRect(sx.x0, gb.y0, sx.x1 - sx.x0, b.d, s.wt ?? 'W45', `wt.${b.id}.${s.id}`, true);
      if (s.k === 'fix' && on('kutai')) {
        out.push(<rect key={k()} x={X(sx.x0)} y={Y(gb.y0)} width={L(sx.x1 - sx.x0)} height={L(b.d)} fill="url(#hatchRC)" />);
        out.push(<rect key={k()} x={X(sx.x0)} y={Y(gb.y0)} width={L(sx.x1 - sx.x0)} height={L(b.d)} {...st('kutai', undefined, '2 3')} />);
        if (L(sx.x1 - sx.x0) > 40) txt(X((sx.x0 + sx.x1) / 2), Y((gb.y0 + gb.y1) / 2) + 4, s.l, LAYER.kutai.color, { size: fsS, layer: 'kutai' });
      }
    }
    if (on('kijun')) b.segs.forEach((s, si) => {
      const n = b.segs[si + 1];
      if (s.k === 'room' && n?.k === 'room' && (s.room ?? s.id) !== (n.room ?? n.id)) {
        const xx = gb.seg[s.id].x1;
        out.push(<line key={k()} x1={X(xx)} y1={Y(gb.y0)} x2={X(xx)} y2={Y(gb.y1)} {...st('kijun')} />);
      }
    });
    const sp = g.sep[b.id];
    if (sp) wallRect(sp.x0, sp.y0, sp.x1 - sp.x0, sp.t, b.sep!.wt, `ws.${b.id}`, false);
  }
  if (on('kabe')) {
    out.push(<rect key={k()} x={X(0)} y={Y(0)} width={L(g.W)} height={L(g.Hy)} {...st('kabe')} />);
    out.push(<rect key={k()} x={X(0) - 3} y={Y(0) - 3} width={L(g.W) + 6} height={L(g.Hy) + 6} {...st('kabe')} />);
  }

  // ── 器具（形で描き分け）
  const fixBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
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
    const col = bad ? MARK.ng : LAYER.kigu.color;
    fixBoxes.push({ x0, y0, x1: x0 + wx, y1: y0 + wy });
    drawFix(out, x, x0, y0, wx, wy, { X, Y, L, st, k, c: bad ? MARK.ng : undefined, tap: tap(`fx.${fi}.W`) });
    const short = x.shape === 'kitchen' ? 'キッチン' : x.shape === 'toilet' ? '便器' : x.shape === 'washer' ? '洗濯パン' : x.shape === 'basin' ? '洗面' : x.n.split(' ')[0];
    const size = `W${fmt(x.W)}×D${fmt(x.D)}`;
    if (x.shape === 'kitchen' && wy > wx) {
      txt(X(x0 + wx) - fsS - 6, Y(y0 + wy * 0.62), `${short}　${size}`, col, { size: fsS, rot: true });
      txt(X(x0 + wx) - 4, Y(y0 + wy * 0.62), '下段：冷蔵庫', CH, { size: fsS - 1, rot: true, layer: 'chuki' });
    } else {
      txt(X(x0 + wx / 2), Y(y0 + wy) - 3 - fsS, short, col, { size: fsS });
      txt(X(x0 + wx / 2), Y(y0 + wy) - 3, size, CH, { size: fsS - 1, layer: 'chuki', path: `fx.${fi}.W` });
    }
  });

  // ── ユニット（UB）：据付必要寸法（破線）・外寸・浴槽・排水口
  S.units.forEach((u, ui) => {
    const b = g.band[u.band], sx = b?.seg[u.seg];
    if (!sx || !on('kigu')) return;
    const bad = ngT.some((t) => t.startsWith(u.n));
    const c = bad ? MARK.ng : undefined;
    const ox = sx.x0, oy = b.y0;
    out.push(<rect key={k()} x={X(ox)} y={Y(oy)} width={L(u.needX)} height={L(u.needY)} {...st('kigu', c, '5 3')} {...tap(`u.${ui}.needY`)} />);
    const ux = u.outX ?? u.needX - 30, uy = u.outY ?? u.needY - 60;
    const px = ox + (u.needX - ux) / 2, py = oy + (u.needY - uy) / 2;
    out.push(<rect key={k()} x={X(px)} y={Y(py)} width={L(ux)} height={L(uy)} {...st('kigu', c)} {...tap(`u.${ui}.outX`)} />);
    if (u.tub) {
      const tw = u.tub.w, inset = 40;
      const [tx, ty, tW, tH] = u.tub.side === 'W' ? [px + inset, py + inset, tw, uy - inset * 2]
        : u.tub.side === 'E' ? [px + ux - inset - tw, py + inset, tw, uy - inset * 2]
        : u.tub.side === 'N' ? [px + inset, py + inset, ux - inset * 2, tw]
        : [px + inset, py + uy - inset - tw, ux - inset * 2, tw];
      out.push(<rect key={k()} x={X(tx)} y={Y(ty)} width={L(tW)} height={L(tH)} rx={L(80)} {...st('kigu', c)} />);
      out.push(<rect key={k()} x={X(tx + 60)} y={Y(ty + 60)} width={L(tW - 120)} height={L(tH - 120)} rx={L(60)} {...st('kigu', c)} />);
      txt(X(tx + tW / 2), Y(ty + tH / 2) + 4, '浴槽', c ?? LAYER.kigu.color, { size: fsS });
      const dx = u.tub.side === 'W' ? tx + tW + (ux - tW - inset) / 2 : px + ux / 2;
      out.push(<circle key={k()} cx={X(dx)} cy={Y(py + uy / 2)} r={Math.max(2, L(45))} {...st('kigu', c)} />);
      txt(X(dx), Y(py + uy / 2) + L(45) + fsS + 2, '洗い場', c ?? LAYER.kigu.color, { size: fsS - 1 });
    }
    const lx = u.tub?.side === 'W' ? px + 40 + u.tub.w + (ux - u.tub.w - 40) / 2 : px + ux / 2;
    txt(X(lx), Y(py + uy * 0.12) + fsS, u.n.replace('UB ', ''), c ?? LAYER.kigu.color, { size: fsS });
    txt(X(lx), Y(py + uy * 0.12) + fsS * 2 + 2, `外寸${fmt(ux)}×${fmt(uy)}`, c ?? CH, { size: fsS - 1, layer: 'chuki', path: `u.${ui}.outX` });
    txt(X(lx), Y(py + uy * 0.12) + fsS * 3 + 4, `据付必要${fmt(u.needX)}×${fmt(u.needY)}`, c ?? CH, { size: fsS - 1, layer: 'chuki', path: `u.${ui}.needY` });
  });

  // ── 建具
  S.doors.forEach((d, di) => {
    if (!on('tategu')) return;
    const bad = ngT.some((t) => t.startsWith(d.n));
    drawDoor(out, txt, g, d, di, { X, Y, L, st, k, c: bad ? MARK.ng : undefined, tap, fsS, no: doorNo(S, di) });
  });

  // ── 部屋名・面積・天井高・床
  for (const r of S.rooms) {
    const gr = g.room[r.id];
    if (!gr || r.id === 'ub') continue;
    const cx = (gr.x0 + gr.x1) / 2, cy = (gr.y0 + gr.y1) / 2;
    const area = ((gr.x1 - gr.x0) * (gr.y1 - gr.y0)) / 1e6;
    const corW = r.corridor ? Math.min(...S.bands.flatMap((b) => b.segs.filter((s) => (s.room ?? s.id) === r.id).map((s) => g.band[b.id].seg[s.id].x1 - g.band[b.id].seg[s.id].x0))) : 0;
    const big = L(gr.x1 - gr.x0) > 120;
    const ft = r.floor ? S.floors[String(S.h[r.floor])] : undefined;
    // 部屋の真ん中に器具があるときは、器具の無い側（北の端）に寄せる
    const hit = fixBoxes.some((b) => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1);
    let ly = hit ? Y(gr.y0) + fs * 2.6 : Y(cy) - (big ? fs : 2);
    if (hit && !big) { txt(X(gr.x0) + 4, Y(gr.y0) + fs * 2.6, r.n, ng.has(r.id) ? MARK.ng : LAYER.moji.color, { bold: true, anchor: 'start' }); continue; }
    txt(X(cx), ly, r.n, ng.has(r.id) ? MARK.ng : LAYER.moji.color, { bold: true });
    ly += fs + 1;
    if (r.corridor) { txt(X(cx), ly, `有効${fmt(corW)}`, ng.has(r.id) ? MARK.ng : CH, { size: fsS, layer: 'chuki' }); ly += fsS + 2; }
    else if (big) { txt(X(cx), ly, `${area.toFixed(1)}㎡（${(area / 1.62).toFixed(1)}帖）`, CH, { size: fsS, layer: 'chuki' }); ly += fsS + 2; }
    txt(X(cx), ly, `CH${fmt(hv(S, r.ch))}${S.tmp?.includes(`h.${r.ch}`) ? '※仮' : ''}`, changed.has(`h.${r.ch}`) ? MARK.changed : CH, { size: fsS, path: `h.${r.ch}`, layer: 'chuki' });
    ly += fsS + 2;
    if (ft && big) txt(X(cx), ly, `床 ${String(S.h[r.floor!])}`, changed.has(`h.${r.floor}`) ? MARK.changed : LAYER.yuka.color, { size: fsS, path: `h.${r.floor}`, layer: 'yuka' });
  }

  // ── 寸法：帯の奥行き（左）と、各帯の区間（帯の上端の内側）
  if (on('sunpo')) {
    const xl = m.l - 14;
    out.push(<line key={k()} x1={xl} y1={Y(0)} x2={xl} y2={Y(g.Hy)} {...st('sunpo')} />);
    for (const b of S.bands) {
      const gb = g.band[b.id];
      out.push(<line key={k()} x1={xl - 4} y1={Y(gb.y0)} x2={xl + 4} y2={Y(gb.y0)} {...st('sunpo')} />);
      out.push(<line key={k()} x1={xl - 4} y1={Y(gb.y1)} x2={xl + 4} y2={Y(gb.y1)} {...st('sunpo')} />);
      const p = `mh.${b.id}`;
      txt(xl - 6, Y((gb.y0 + gb.y1) / 2) + 4, fmt(b.d) + (S.tmp?.includes(p) ? '※仮' : ''), changed.has(p) ? MARK.changed : LAYER.sunpo.color, { anchor: 'end', path: p, layer: 'sunpo' });
      const yd = Y(gb.y0) + fs + 3;
      for (const s of b.segs) {
        const sx = gb.seg[s.id];
        if (s.k === 'wall') continue;
        const path = `m.${b.id}.${s.id}`;
        if (L(sx.x1 - sx.x0) < 18) continue;
        out.push(<line key={k()} x1={X(sx.x0) + 1} y1={yd + 3} x2={X(sx.x1) - 1} y2={yd + 3} {...st('sunpo')} strokeDasharray="1 2" />);
        txt(X((sx.x0 + sx.x1) / 2), yd, fmt(sx.x1 - sx.x0) + (S.tmp?.includes(path) ? '※仮' : ''), changed.has(path) ? MARK.changed : LAYER.sunpo.color, { size: fsS + 1, path, layer: 'sunpo' });
      }
    }
    txt(xl - 6, Y(g.Hy) + 12, `計${fmt(g.Hy)}`, LAYER.sunpo.color, { size: fsS, anchor: 'end', layer: 'sunpo' });
  }

  // ── 梁・下がり天井（破線、躯体レイヤー）
  if (on('kutai')) for (const bm of S.beams) {
    const gr = g.room[bm.room];
    if (!gr || !bm.side || !bm.w) continue;
    const r = bm.side === 'N' ? [gr.x0, gr.y0, gr.x1 - gr.x0, bm.w] : bm.side === 'S' ? [gr.x0, gr.y1 - bm.w, gr.x1 - gr.x0, bm.w]
      : bm.side === 'W' ? [gr.x0, gr.y0, bm.w, gr.y1 - gr.y0] : [gr.x1 - bm.w, gr.y0, bm.w, gr.y1 - gr.y0];
    out.push(<rect key={k()} x={X(r[0])} y={Y(r[1])} width={L(r[2])} height={L(r[3])} {...st('kutai', undefined, '6 3')} />);
    const p = `h.${bm.bottom}`;
    txt(X(r[0] + r[2]) - 3, Y(r[1] + r[3] / 2) + 3, `${bm.n.replace(/^洋室 /, '')} 下端FL${fmt(hv(S, bm.bottom))}${S.tmp?.includes(p) ? '※仮' : ''}`, changed.has(p) ? MARK.changed : LAYER.kutai.color, { size: fsS - 1, anchor: 'end', path: p, layer: 'kutai' });
  }

  // ── 玄関（入口）
  if (S.entry && on('moji')) {
    const gb = g.band[S.entry.band], sx = gb?.seg[S.entry.seg];
    if (sx) {
      const cx = (sx.x0 + sx.x1) / 2, yE = S.entry.side === 'N' ? gb.y0 : gb.y1, dir = S.entry.side === 'N' ? 1 : -1;
      const y0 = Y(yE) - dir * 20, y1 = Y(yE) + dir * 4;
      top.push(<line key={k()} x1={X(cx)} y1={y0} x2={X(cx)} y2={y1} stroke={LAYER.moji.color} strokeWidth={0.8} />);
      top.push(<polyline key={k()} points={`${X(cx) - 4},${y1 - dir * 6} ${X(cx)},${y1} ${X(cx) + 4},${y1 - dir * 6}`} fill="none" stroke={LAYER.moji.color} strokeWidth={0.8} />);
      txt(X(cx) + 8, Y(yE) - dir * 10, '玄関・入口', LAYER.moji.color, { size: fsS, anchor: 'start', bold: true });
    }
  }

  // ── 基準墨（X0・Y0）と累積寸法（上：X0から、右：Y0から）
  const dt = S.datum ?? { x: 0, y: 0, xName: 'X0＝西端', yName: 'Y0＝北端' };
  if (on('kijun')) {
    out.push(<line key={k()} x1={X(dt.x)} y1={Y(0) - 26} x2={X(dt.x)} y2={Y(g.Hy) + 8} {...st('kijun')} strokeWidth={0.8} />);
    out.push(<line key={k()} x1={X(0) - 8} y1={Y(dt.y)} x2={X(g.W) + 40} y2={Y(dt.y)} {...st('kijun')} strokeWidth={0.8} />);
    top.push(<text key={k()} x={X(dt.x) + 3} y={Y(0) - 30} fontSize={fsS} fill="#777" fontWeight={500}>X0</text>);
    top.push(<text key={k()} x={X(g.W) + 42} y={Y(dt.y) - 2} fontSize={fsS} fill="#777" fontWeight={500} textAnchor="end">Y0</text>);
  }
  if (on('sunpo')) {
    // 上：仕上げ面の位置をすべて集め、X0 からの距離を縦書きで
    const xs = new Set<number>();
    for (const b of S.bands) for (const sg of Object.values(g.band[b.id].seg)) { xs.add(Math.round(sg.x0 * 10) / 10); xs.add(Math.round(sg.x1 * 10) / 10); }
    const ty = Y(0) - 6;
    let lastX = -Infinity;
    for (const x of [...xs].sort((a, b) => a - b)) {
      out.push(<line key={k()} x1={X(x)} y1={ty} x2={X(x)} y2={ty + 4} {...st('sunpo')} />);
      const px = Math.max(X(x) + 3, lastX + fsS);
      lastX = px;
      top.push(<text key={k()} x={px} y={ty - 1} fontSize={fsS - 1} fill={x === dt.x ? '#777' : LAYER.sunpo.color} transform={`rotate(-90 ${px} ${ty - 1})`}>{x === dt.x ? '0' : fmt(x - dt.x)}</text>);
    }
    // 右：帯と壁の境目、Y0 からの距離
    const ys: number[] = [0];
    for (const b of S.bands) { ys.push(g.band[b.id].y1); if (g.sep[b.id]) ys.push(g.sep[b.id].y1); }
    const rx = X(g.W) + 6;
    out.push(<line key={k()} x1={rx} y1={Y(0)} x2={rx} y2={Y(g.Hy)} {...st('sunpo')} />);
    let lastY = -Infinity;
    for (const y of ys) {
      out.push(<line key={k()} x1={rx - 3} y1={Y(y)} x2={rx + 3} y2={Y(y)} {...st('sunpo')} />);
      const py = Math.max(Y(y) + 3, lastY + fsS);
      lastY = py;
      top.push(<text key={k()} x={rx + 4} y={py} fontSize={fsS - 1} fill={LAYER.sunpo.color}>{fmt(y - dt.y)}</text>);
    }
  }

  // ── 電気（記号は画面で一定の大きさ。壁の器具は壁から少し内側に）
  const elecSeen: Record<string, number> = {};
  if (on('denki')) (S.elec ?? []).forEach((el, ei) => {
    const p0 = elecPos(g, el);
    if (!p0) return;
    const inset = 90;
    const p = el.side === 'N' ? { x: p0.x, y: p0.y + inset } : el.side === 'S' ? { x: p0.x, y: p0.y - inset } : el.side === 'W' ? { x: p0.x + inset, y: p0.y } : el.side === 'E' ? { x: p0.x - inset, y: p0.y } : p0;
    const cx = X(p.x), cy = Y(p.y);
    const C = ngT.some((t) => t.startsWith(el.n)) ? MARK.ng : LAYER.denki.color;
    const sw = { stroke: C, strokeWidth: 0.7, fill: 'none', vectorEffect: 'non-scaling-stroke' as const };
    const tp = { onClick: () => onEdit(`e.${ei}.at`), style: { cursor: 'pointer' } };
    // 同じ所に器具が重なるとき（高さ違い）は文字を下へずらす。東の壁の器具は文字を左へ
    const key = `${Math.round(cx)}_${Math.round(cy)}`;
    const nth = (elecSeen[key] = (elecSeen[key] ?? -1) + 1);
    const lab = (t: string, dx = 7, dy = 3) => {
      if (!on('chuki')) return;
      const left = el.side === 'E';
      top.push(<text key={k()} x={left ? cx - Math.abs(dx) : cx + dx} y={cy + dy + nth * 11} fontSize={Math.max(8, fsS - 2)} textAnchor={left ? 'end' : 'start'} fill={C} {...tp}>{t}</text>);
    };
    const hT = el.h != null ? ` H${fmt(el.h)}` : '';
    switch (el.k) {
      case 'outlet': case 'outletE': case 'outlet200': {
        top.push(<circle key={k()} cx={cx} cy={cy} r={4} {...sw} fill="#fff" {...tp} />);
        const v = el.side === 'N' || el.side === 'S';
        top.push(<line key={k()} x1={v ? cx - 4 : cx} y1={v ? cy : cy - 4} x2={v ? cx + 4 : cx} y2={v ? cy : cy + 4} {...sw} />);
        lab(`${el.cnt ?? 1}${el.k === 'outletE' ? 'E' : ''}${el.k === 'outlet200' ? ' 200V' : ''}${DED(el.n) ? ' 専' : ''}${hT}`);
        break;
      }
      case 'switch': top.push(<circle key={k()} cx={cx} cy={cy} r={3} fill={C} {...tp} />); lab(`S${el.cnt ?? ''}${hT}`); break;
      case 'light': top.push(<circle key={k()} cx={cx} cy={cy} r={6} {...sw} {...tp} />, <path key={k()} d={`M${cx - 4} ${cy - 4}L${cx + 4} ${cy + 4}M${cx + 4} ${cy - 4}L${cx - 4} ${cy + 4}`} {...sw} />); break;
      case 'rail': top.push(<line key={k()} x1={cx} y1={cy} x2={cx} y2={Y(p.y + (el.len ?? 1000))} stroke={C} strokeWidth={2} {...tp} />); lab('レール', 5, (Y(p.y + (el.len ?? 1000)) - cy) / 2); break;
      case 'smoke': top.push(<circle key={k()} cx={cx} cy={cy} r={6} {...sw} {...tp} />, <circle key={k()} cx={cx} cy={cy} r={3} {...sw} />); lab('警報器', 8); break;
      case 'tv': top.push(<circle key={k()} cx={cx} cy={cy} r={5} {...sw} fill="#fff" {...tp} />, <circle key={k()} cx={cx} cy={cy} r={2} fill={C} />); lab(`TV${hT}`); break;
      case 'lan': top.push(<rect key={k()} x={cx - 4} y={cy - 4} width={8} height={8} {...sw} fill="#fff" {...tp} />); lab(`LAN${hT}`); break;
      case 'ac': {
        const v = el.side === 'E' || el.side === 'W';
        const [w, d] = v ? [L(250), L(800)] : [L(800), L(250)];
        top.push(<rect key={k()} x={cx - w / 2} y={cy - d / 2} width={w} height={d} {...sw} {...tp} />);
        lab(`AC 下端${fmt(el.h ?? 0)}`, -w / 2 - 2, -d / 2 - 3);
        break;
      }
      case 'panel': top.push(<rect key={k()} x={cx - 3} y={cy - L(200)} width={6} height={L(400)} fill={C} opacity={0.35} stroke={C} strokeWidth={0.6} {...tp} />); lab(`分電盤${hT}`); break;
      case 'fan': top.push(<rect key={k()} x={cx - 5} y={cy - 5} width={10} height={10} {...sw} {...tp} />, <path key={k()} d={`M${cx - 5} ${cy - 5}L${cx + 5} ${cy + 5}M${cx + 5} ${cy - 5}L${cx - 5} ${cy + 5}`} {...sw} />); lab(el.n.includes('浴室乾燥') ? '浴乾' : '換気扇'); break;
      case 'intercom': top.push(<rect key={k()} x={cx - 4} y={cy - 5} width={8} height={10} {...sw} {...tp} />); lab(`ｲﾝﾀｰﾎﾝ${hT}`); break;
      case 'ctrl': top.push(<rect key={k()} x={cx - 3} y={cy - 3} width={6} height={6} fill={C} {...tp} />); lab(`ﾘﾓｺﾝ${hT}`, 5, -4); break;
    }
  });

  // ── 方位（北が上）
  top.push(
    <g key={k()} aria-label="方位 北">
      <circle cx={X(g.W) + 26} cy={16} r={9} fill="#fff" stroke="#555" strokeWidth={0.6} />
      <polygon points={`${X(g.W) + 26},${7} ${X(g.W) + 22},${20} ${X(g.W) + 26},${17} ${X(g.W) + 30},${20}`} fill="#555" />
      <text x={X(g.W) + 37} y={12} fontSize={9} fill="#555">N</text>
    </g>,
  );

  // ── 展開方向マーク
  if (on('moji')) {
    const per: Record<string, number> = {};
    for (const e of S.elevs) {
      const gr = g.room[e.room];
      if (!gr) continue;
      const n = (per[e.room] = (per[e.room] ?? 0) + 1);
      const mx = gr.x0 + Math.min(300, (gr.x1 - gr.x0) * 0.25) + (n - 1) * 280, my = gr.y1 - Math.min(300, (gr.y1 - gr.y0) * 0.22);
      top.push(
        <g key={k()} onClick={() => onElev(e.key)} style={{ cursor: 'pointer' }}>
          {(() => { const dir = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[e.look ?? 'N']; const cx = X(mx), cy = Y(my);
            return <polygon points={`${cx + dir[0] * 14},${cy + dir[1] * 14} ${cx - dir[1] * 7},${cy + dir[0] * 7} ${cx + dir[1] * 7},${cy - dir[0] * 7}`} fill={LAYER.moji.color} />; })()}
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
          <defs>
            <pattern id="hatchWall" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="4" stroke={LAYER.kabe.color} strokeWidth="0.35" />
            </pattern>
            <pattern id="hatchRC" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="5" stroke={LAYER.kutai.color} strokeWidth="0.3" />
              <line x1="0" y1="2.5" x2="5" y2="2.5" stroke={LAYER.kutai.color} strokeWidth="0.3" />
            </pattern>
          </defs>
          <rect x={0} y={0} width={Wz} height={Hh} fill="#fff" />
          {out}
          {top}
        </svg>
      </div>
    </div>
  );
}

interface Ctx {
  X: (x: number) => number; Y: (y: number) => number; L: (mm: number) => number;
  st: (l: LayerId, color?: string, dash?: string) => Record<string, unknown>;
  k: () => string; c?: string;
}

/** 器具の形 */
function drawFix(out: React.ReactNode[], x: BFix, x0: number, y0: number, wx: number, wy: number, o: Ctx & { tap: Record<string, unknown> }) {
  const { X, Y, L, st, k, c } = o;
  const R = (a: number, b: number, w: number, h: number, extra: Record<string, unknown> = {}) =>
    out.push(<rect key={k()} x={X(a)} y={Y(b)} width={L(w)} height={L(h)} {...st('kigu', c)} {...extra} />);
  R(x0, y0, wx, wy, o.tap);
  if (x.shape === 'kitchen') {
    const vertical = wy > wx;
    const len = vertical ? wy : wx, dep = vertical ? wx : wy;
    const sink = Math.min(450, len * 0.45), sd = dep - 170;
    if (vertical) {
      R(x0 + 60, y0 + 80, sd, sink, { rx: L(30) });
      out.push(<circle key={k()} cx={X(x0 + 60 + sd / 2)} cy={Y(y0 + 80 + sink * 0.75)} r={Math.max(1.5, L(22))} {...st('kigu', c)} />);
      out.push(<circle key={k()} cx={X(x0 + dep / 2)} cy={Y(y0 + len - 210)} r={L(110)} {...st('kigu', c)} />);
      out.push(<circle key={k()} cx={X(x0 + dep / 2)} cy={Y(y0 + len - 210)} r={L(70)} {...st('kigu', c)} />);
    } else {
      R(x0 + 80, y0 + 60, sink, sd, { rx: L(30) });
      out.push(<circle key={k()} cx={X(x0 + len - 210)} cy={Y(y0 + dep / 2)} r={L(110)} {...st('kigu', c)} />);
    }
  } else if (x.shape === 'toilet') {
    const tank = 180;
    if (x.side === 'S') {
      R(x0 + 20, y0 + wy - tank, wx - 40, tank, { rx: L(20) });
      out.push(<ellipse key={k()} cx={X(x0 + wx / 2)} cy={Y(y0 + (wy - tank) / 2 + 20)} rx={L(wx / 2 - 30)} ry={L((wy - tank) / 2)} {...st('kigu', c)} />);
      out.push(<ellipse key={k()} cx={X(x0 + wx / 2)} cy={Y(y0 + (wy - tank) / 2 + 40)} rx={L(wx / 2 - 80)} ry={L((wy - tank) / 2 - 60)} {...st('kigu', c)} />);
    } else {
      R(x0 + 20, y0, wx - 40, tank, { rx: L(20) });
      out.push(<ellipse key={k()} cx={X(x0 + wx / 2)} cy={Y(y0 + tank + (wy - tank) / 2 - 20)} rx={L(wx / 2 - 30)} ry={L((wy - tank) / 2)} {...st('kigu', c)} />);
    }
  } else if (x.shape === 'basin') {
    out.push(<ellipse key={k()} cx={X(x0 + wx / 2)} cy={Y(y0 + wy / 2 + 20)} rx={L(wx / 2 - 50)} ry={L(wy / 2 - 70)} {...st('kigu', c)} />);
    out.push(<circle key={k()} cx={X(x0 + wx / 2)} cy={Y(y0 + 50)} r={Math.max(1.5, L(18))} {...st('kigu', c)} />);
  } else if (x.shape === 'washer') {
    R(x0 + 40, y0 + 40, wx - 80, wy - 80, { rx: L(40) });
    out.push(<circle key={k()} cx={X(x0 + wx - 110)} cy={Y(y0 + wy - 110)} r={Math.max(2, L(40))} {...st('kigu', c)} />);
  }
}

/** 建具：開き戸・引戸・折戸 */
function drawDoor(out: React.ReactNode[], txt: Txt, g: Geo, d: BDoor, di: number,
  o: Ctx & { tap: (p: string) => Record<string, unknown>; fsS: number; no: string }) {
  const { X, Y, L, st, k, c } = o;
  const col = c ?? LAYER.tategu.color;
  const CH = c ?? LAYER.chuki.color;
  const mik = d.mik ?? 90;
  const name = `${o.no} ${d.n.split('（')[0].replace(/ W\d+$/, '')}`;
  const spec = d.unit ? `W${fmt(d.W)}` : `W${fmt(d.W)}×H${fmt(d.H)}${d.eff ? ` 有効${fmt(d.eff)}` : ''}`;
  const lp = o.tap(`d.${di}.W`);

  if ('sep' in d.on) {
    const sp = g.sep[d.on.sep], sx = g.band[d.on.sep]?.seg[d.on.seg];
    if (!sp || !sx) return;
    const len = sx.x1 - sx.x0;
    const cx = sx.x0 + (d.at ?? len / 2);
    const w = Math.min(d.W, len);
    const xa = cx - w / 2, xb = cx + w / 2;
    const y0 = sp.y0, t = sp.t, ym = y0 + t / 2;
    out.push(<rect key={k()} x={X(xa)} y={Y(y0) - 0.5} width={L(w)} height={L(t) + 1} fill="#fff" />);
    if (d.type === 'folding') {
      const dir = d.swing === 'N' ? -1 : 1;
      const half = w / 2, depth = half * 0.7;
      out.push(<polyline key={k()} points={`${X(xa)},${Y(ym)} ${X(xa + half / 2)},${Y(ym + dir * depth)} ${X(xa + half)},${Y(ym)}`} {...st('tategu', c)} {...lp} />);
      out.push(<polyline key={k()} points={`${X(xa + half)},${Y(ym)} ${X(xa + half * 1.5)},${Y(ym + dir * depth)} ${X(xb)},${Y(ym)}`} {...st('tategu', c)} />);
      txt(X(cx), Y(ym + dir * (depth + 30)) + (dir > 0 ? o.fsS : -2), `折戸 ${spec}`, CH, { size: o.fsS, path: `d.${di}.W`, layer: 'chuki' });
      return;
    }
    for (const xj of [xa, xb - JAMB]) out.push(<rect key={k()} x={X(xj)} y={Y(ym - mik / 2)} width={L(JAMB)} height={L(mik)} {...st('tategu', c)} />);
    if (d.type === 'hinged') {
      const dir = d.swing === 'N' ? -1 : 1;
      const leaf = w - JAMB * 2 - 8;
      const hx = d.hinge === 'start' ? xa + JAMB : xb - JAMB;
      const tipX = d.hinge === 'start' ? hx + leaf : hx - leaf;
      const ly = ym + dir * (mik / 2);
      out.push(<rect key={k()} x={X(d.hinge === 'start' ? hx : hx - LEAF)} y={Y(dir > 0 ? ly : ly - leaf)} width={L(LEAF)} height={L(leaf)} {...st('tategu', c)} {...lp} />);
      out.push(<path key={k()} d={`M ${X(hx)} ${Y(ly + dir * leaf)} A ${L(leaf)} ${L(leaf)} 0 0 ${(dir > 0) === (d.hinge !== 'start') ? 1 : 0} ${X(tipX)} ${Y(ly)}`} {...st('tategu', c)} strokeDasharray="3 2" />);
      // 有効開口の寸法線（枠の内側）
      if (d.eff) {
        const yy = Y(ym - dir * (mik / 2 + 40));
        out.push(<line key={k()} x1={X(cx - d.eff / 2)} y1={yy} x2={X(cx + d.eff / 2)} y2={yy} {...st('sunpo')} />);
      }
      txt(X(cx), Y(ly + dir * leaf * 0.4), name, col, { size: o.fsS });
      txt(X(cx), Y(ly + dir * leaf * 0.4) + o.fsS + 2, spec, CH, { size: o.fsS - 1, path: `d.${di}.W`, layer: 'chuki' });
    } else {
      const side = d.swing === 'N' ? -1 : 1;
      const yl = ym + side * (t / 2 + 12);
      const half = (w - JAMB * 2) / 2;
      const closedX = d.slideTo === 'start' ? xa + JAMB + half : xa + JAMB;
      out.push(<rect key={k()} x={X(closedX)} y={Y(yl - LEAF / 2)} width={L(half)} height={L(LEAF)} {...st('tategu', c)} {...lp} />);
      txt(X(cx), Y(yl + side * 120), `${name} ${spec}`, CH, { size: o.fsS, path: `d.${di}.W`, layer: 'chuki' });
    }
    return;
  }

  // 縦の壁区間にある建具。y が壁の長手
  const b = g.band[d.on.band], sx = b?.seg[d.on.seg];
  if (!b || !sx) return;
  const len = b.y1 - b.y0;
  const cy = b.y0 + (d.at ?? len / 2);
  const ya = cy - d.W / 2, yb = cy + d.W / 2;      // 枠は W のまま描く（はみ出しが見える）
  const xm = (sx.x0 + sx.x1) / 2, t = sx.x1 - sx.x0;
  const side = d.swing === 'W' ? -1 : 1;
  out.push(<rect key={k()} x={X(sx.x0) - 0.5} y={Y(Math.max(ya, b.y0))} width={L(t) + 1} height={L(Math.min(yb, b.y1) - Math.max(ya, b.y0))} fill="#fff" />);
  for (const yj of [ya, yb - JAMB]) out.push(<rect key={k()} x={X(xm - mik / 2)} y={Y(yj)} width={L(mik)} height={L(JAMB)} {...st('tategu', c)} />);
  if (d.type === 'sliding') {
    const inner = d.W - JAMB * 2;
    const half = inner / 2;
    const openY0 = d.slideTo === 'start' ? ya + JAMB + half : ya + JAMB;
    const parkY0 = d.slideTo === 'start' ? ya + JAMB : ya + JAMB + half;
    const xl = xm + side * (t / 2 + 14) - LEAF / 2;
    // 閉じた扉（実線）・開けた位置（破線）・上吊レール（点線）
    out.push(<rect key={k()} x={X(xl)} y={Y(openY0 - 15)} width={L(LEAF)} height={L(half + 30)} {...st('tategu', c)} {...lp} />);
    out.push(<rect key={k()} x={X(xl + side * (LEAF + 6))} y={Y(parkY0)} width={L(LEAF)} height={L(half)} {...st('tategu', c, '3 2')} />);
    out.push(<line key={k()} x1={X(xl + LEAF / 2)} y1={Y(ya)} x2={X(xl + LEAF / 2)} y2={Y(yb)} {...st('tategu', c, '1 2')} />);
    // 引く向きの矢印
    const ax = X(xl + side * (LEAF * 2 + 50));
    const a0 = Y(openY0 + half * 0.75), a1 = Y(openY0 + half * 0.75 + (d.slideTo === 'start' ? -1 : 1) * half * 0.85);
    out.push(<line key={k()} x1={ax} y1={a0} x2={ax} y2={a1} {...st('tategu', c)} />);
    const ad = d.slideTo === 'start' ? 4 : -4;
    out.push(<polyline key={k()} points={`${ax - 3},${a1 + ad} ${ax},${a1} ${ax + 3},${a1 + ad}`} {...st('tategu', c)} />);
    // 有効開口（開口側）
    if (d.eff) {
      const dx = X(xm) - side * 10;
      out.push(<line key={k()} x1={dx} y1={Y(openY0)} x2={dx} y2={Y(openY0 + d.eff)} {...st('sunpo')} />);
      for (const yy of [openY0, openY0 + d.eff]) out.push(<line key={k()} x1={dx - 3} y1={Y(yy)} x2={dx + 3} y2={Y(yy)} {...st('sunpo')} />);
    }
    const tx = X(xm + side * (t / 2 + 160));
    txt(tx, Y(cy), name, col, { size: o.fsS, rot: true });
    txt(tx + o.fsS + 2, Y(cy), spec, CH, { size: o.fsS - 1, rot: true, path: `d.${di}.W`, layer: 'chuki' });
    if (yb > b.y1 + 0.5) txt(tx + (o.fsS + 2) * 2, Y(cy), `壁より${fmt(d.W - len)}長い`, MARK.ng, { size: o.fsS - 1, rot: true, layer: 'chuki' });
  } else {
    const leaf = d.W - JAMB * 2 - 8;
    const hy = d.hinge === 'start' ? ya + JAMB : yb - JAMB;
    const lx = xm + side * (mik / 2);
    out.push(<rect key={k()} x={X(side > 0 ? lx : lx - leaf)} y={Y(d.hinge === 'start' ? hy : hy - LEAF)} width={L(leaf)} height={L(LEAF)} {...st('tategu', c)} {...lp} />);
    txt(X(lx + side * leaf / 2), Y(cy) + 4, `${name} ${spec}`, CH, { size: o.fsS, path: `d.${di}.W`, layer: 'chuki' });
  }
}
