'use client';
/**
 * 平面図（v2：帯×区間）。北が上。線は全部細線、色はレイヤーごと。
 *   壁：両面の線＋中のハッチ。躯体は網掛け
 *   建具：枠（見込み）・扉・軌跡（開き戸）／閉じた扉・引き込み先・向き・レール（引戸）／折戸
 *   器具：形で描き分け（キッチン・便器・洗面・洗濯パン）。UB は外寸・据付必要寸法・浴槽・排水口
 *   注記レイヤー：建具の W×H・有効開口・品番、壁の構成と厚み、UB の外寸と据付寸法、器具の大きさ
 * 区間の数字・帯の奥行き（左）・壁・建具・器具・注記をタップすると onEdit(path)。
 */
import { useEffect, useRef, useState } from 'react';
import { DEDICATED, ELEC_NAME, SW_TARGET, doorNo, doorRect, elecPos, elecShort, isDedicatedName, nextCircuitId, nextSwId, type BElec, type ElecKind, fixRect, geoB, hv, type BandsModel, type BDoor, type BFix, type Geo } from '../lib/sz/grid';
import { fmt, type Check } from '../lib/sz/checks';
import { LAYER, MARK, type LayerId } from '../lib/sz/layers';
import { useWidth } from './useWidth';
import { DragTip, useDrag, type DragOut, type DragSpec } from './useDrag';
import { elecSuffix, elecSymbol } from './ElecSymbol';

interface Props {
  S: BandsModel; A: Check[];
  changed: Set<string>; visible: Set<LayerId>;
  onEdit: (path: string) => void; onElev: (key: string) => void;
  /** 編集モード：つまんで動かす（step＝吸着の刻み mm） */
  drag?: { step: number; out: DragOut; link: boolean };
}

const DED = (n: string) => DEDICATED.some((w) => n.includes(w));
const LEAF = 33;   // 扉の厚み
const JAMB = 24;   // 縦枠の見付

type TxtOpt = { size?: number; anchor?: 'start' | 'middle' | 'end'; rot?: boolean; path?: string; bold?: boolean; layer?: LayerId };
type Txt = (x: number, y: number, s: string, color: string, o?: TxtOpt) => void;

export default function PlanBands({ S, A, changed, visible, onEdit, onElev, drag }: Props) {
  const [box, W] = useWidth();
  const [zoom, setZoom] = useState(1);
  const g = geoB(S);
  const Wz = W * zoom;
  const m = { l: 66, r: 46, t: 40, b: 16 };
  const sc = (Wz - m.l - m.r) / g.W;
  const dragger = useDrag(sc, drag?.step ?? 10, drag?.out ?? { onPreview: () => {}, onCommit: () => {}, onTap: () => {} });
  const [sel, setSel] = useState<number | null>(null);         // 編集モードで選んだ電気
  const [placing, setPlacing] = useState<number | null>(null);  // パレットで選んだ器具（置く所をタップ待ち）
  const [link, setLink] = useState<number | null>(null);        // 結ぶ：この器具から、相手をタップ待ち
  const svgRef = useRef<SVGSVGElement>(null);
  // ── スイッチ回路：照明（換気扇・レール）とスイッチを結ぶ。スイッチに記号が無ければ付ける
  const EL = S.elec ?? [];
  const isSw = (e?: BElec) => e?.k === 'switch';
  const isTg = (e?: BElec) => !!e && SW_TARGET.includes(e.k);
  const canLink = (a: number, b: number) => a !== b && !EL[b]?.off && ((isSw(EL[a]) && isTg(EL[b])) || (isTg(EL[a]) && isSw(EL[b])));
  useEffect(() => { if (!drag) { setLink(null); setSel(null); } }, [drag]);
  // 元に戻すなどで、結んでいる・選んでいる器具が無くなったら終える
  useEffect(() => { if (link != null && (!EL[link] || EL[link].off)) setLink(null); if (sel != null && (!EL[sel] || EL[sel].off)) setSel(null); });   // 編集モードを出たら選択・結ぶを終える
  // 今と同じ値は送らない（何も変わらない行を履歴に溜めない）。無いときの値：片切＝0、1連、回路なし・結びなし＝'-'
  const eff = (path: string) => {
    const [, i, f] = path.split('.');
    const e = EL[+i] as unknown as Record<string, unknown> | undefined;
    const v = e?.[f];
    return v != null ? String(v) : f === 'way' ? '0' : f === 'cnt' ? '1' : '-';
  };
  const commit = (ov: Record<string, string | number>) => {
    const o = Object.fromEntries(Object.entries(ov).filter(([p, v]) => !p.startsWith('e.') || eff(p) !== String(v)));
    if (Object.keys(o).length) drag?.out.onCommit(o);
  };
  const linkTap = (b: number) => {
    const a = link!;
    if (a === b) { setLink(null); setSel(a); return; }
    if (!canLink(a, b)) return;
    const si = isSw(EL[a]) ? a : b, li = si === a ? b : a;
    const id = EL[si].id ?? nextSwId(EL);
    const ov: Record<string, string> = {};
    if (!EL[si].id) ov[`e.${si}.id`] = id;
    // スイッチから結ぶときは、もう結んである照明をもう一度押すと外す（続けて何個でも押せる）
    ov[`e.${li}.sw`] = si === a && EL[li].sw === id ? '-' : id;
    commit(ov);
    if (si !== a) { setLink(null); setSel(a); }
  };
  const addCircuit = (forEl: number) => {
    const C = S.circuits ?? [];
    const id = nextCircuitId(C, EL);
    const n = prompt(`新しい回路 ${id} の名前（例：洋室コンセント・エアコン専用）\n名前に「専用」やエアコン・IH・洗濯機などが入ると専用回路になります`, '');
    if (!n || !n.trim()) return;
    commit({ [`cc.${id}`]: JSON.stringify({ n: n.trim(), ...(isDedicatedName(n) ? { ded: true } : {}) }), [`e.${forEl}.c`]: id });
  };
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

  // ── 電気（記号は電灯コンセント図の凡例にならう。大きさは画面で一定、壁の器具は壁に付ける）
  const elecSeen: Record<string, number> = {};
  if (on('denki')) {
    const E = S.elec ?? [];
    const at = (el: (typeof E)[number]) => {
      const p0 = elecPos(g, el);
      if (!p0) return null;
      const r = 5 / sc;   // 記号の半径ぶん内側（壁の面に記号の縁が付く）
      return el.side === 'N' ? { x: p0.x, y: p0.y + r } : el.side === 'S' ? { x: p0.x, y: p0.y - r } : el.side === 'W' ? { x: p0.x + r, y: p0.y } : el.side === 'E' ? { x: p0.x - r, y: p0.y } : p0;
    };
    // 配線（スイッチ → 照明）：細い実線
    const focus = link ?? sel;
    for (const el of E) {
      if (!el.sw || el.off) continue;
      const s0 = E.find((x) => !x.off && x.id === el.sw);
      const hot = focus != null && (E[focus] === el || E[focus] === s0);
      const a1 = at(el), a0 = s0 ? at(s0) : null;
      if (!a1 || !a0) continue;
      const mx = (a0.x + a1.x) / 2, my = (a0.y + a1.y) / 2, bend = 0.18;
      const qx = mx - (a1.y - a0.y) * bend, qy = my + (a1.x - a0.x) * bend;
      out.push(<path key={k()} d={`M${X(a0.x)} ${Y(a0.y)} Q${X(qx)} ${Y(qy)} ${X(a1.x)} ${Y(a1.y)}`} stroke={hot ? '#e08a00' : LAYER.denki.color} strokeWidth={hot ? 1.6 : 0.5} fill="none" opacity={hot ? 1 : 0.7} vectorEffect="non-scaling-stroke" />);
    }
    E.forEach((el, ei) => {
      if (el.off) return;
      const p = at(el);
      if (!p) return;
      const cx = X(p.x), cy = Y(p.y);
      const C = ngT.some((t) => t.startsWith(el.n)) ? MARK.ng : LAYER.denki.color;
      const tp = { onClick: () => onEdit(`e.${ei}.at`), style: { cursor: 'pointer' } };
      if (el.k === 'ac') {
        const v = el.side === 'E' || el.side === 'W';
        const [w, d] = v ? [L(250), L(800)] : [L(800), L(250)];
        const ox = el.side === 'E' ? -w / 2 + 5 : el.side === 'W' ? w / 2 - 5 : 0, oy = el.side === 'S' ? -d / 2 + 5 : el.side === 'N' ? d / 2 - 5 : 0;
        top.push(<rect key={k()} x={cx + ox - w / 2} y={cy + oy - d / 2} width={w} height={d} stroke={C} strokeWidth={0.7} fill="#fff" vectorEffect="non-scaling-stroke" {...tp} />);
        top.push(<text key={k()} x={cx + ox} y={cy + oy + 3} fontSize={8} textAnchor="middle" fill={C}>AC</text>);
      } else if (el.k === 'rail') {
        top.push(<line key={k()} x1={cx} y1={cy} x2={cx} y2={Y(p.y + (el.len ?? 1000))} stroke={C} strokeWidth={2.2} {...tp} />);
      } else {
        top.push(<g key={k()} {...tp}>{elecSymbol(el, cx, cy, C, k)}</g>);
      }
      if (!on('chuki')) return;
      // 添え字と高さ（標準と違う高さだけ H= を出す）。同じ所に重なる器具は文字を下へ
      const key = `${Math.round(cx)}_${Math.round(cy)}`;
      const nth = (elecSeen[key] = (elecSeen[key] ?? -1) + 1);
      const std = el.k === 'switch' || el.k === 'ctrl' || el.k === 'intercom' ? 1200 : el.k.startsWith('outlet') || el.k === 'tv' || el.k === 'lan' || el.k === 'tel' ? 250 : null;
      const hT = el.h != null && el.h !== std && el.k !== 'ac' ? `H=${el.h}` : '';
      const name = el.k === 'lan' ? 'LAN' : el.k === 'rail' ? 'レール' : el.k === 'ac' ? `下端H=${el.h}` : el.k === 'panel' ? '分電盤' : el.k === 'fan' ? (el.n.includes('浴室乾燥') ? '浴乾' : '換気扇') : '';
      const t = [elecSuffix(el), name, hT].filter(Boolean).join(' ') + (DED(el.n) && el.k.startsWith('outlet') ? ' 専用' : '');
      if (!t.trim()) return;
      const left = el.side === 'E';
      const dx = el.k === 'switch' ? 5 + ((el.cnt ?? 1) - 1) * 3 : el.k === 'ac' ? 0 : 8;
      top.push(<text key={k()} x={left ? cx - dx : cx + dx} y={cy + (el.k === 'ac' ? -L(420) : 3) + nth * 10} fontSize={Math.max(8, fsS - 2)} textAnchor={left ? 'end' : 'start'} fill={C} {...tp}>{t}</text>);
    });
  }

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

  // ── 編集モード：つまんで動かす取っ手（橙の点線）。線はその向きにだけ、器具は壁に沿って動く
  const handles: React.ReactNode[] = [];
  if (drag) {
    const f = fmt;
    const grip = (key: string, x: number, y: number, spec: DragSpec, w: number, h: number, round = false) => {
      if (link != null && !key.startsWith('ge')) return;   // 結んでいる間は電気の相手だけ押せる
      handles.push(
        <g key={key} className={'grip' + (key === `ge${sel}` ? ' on' : '')} data-grip={key} onPointerDown={(ev) => dragger.start(ev, spec)} style={{ cursor: spec.axis === 'x' ? 'ew-resize' : spec.axis === 'y' ? 'ns-resize' : 'move', touchAction: 'none' }}>
          {round ? <circle className="hit" cx={x} cy={y} r={22} /> : null}
          {round ? <circle cx={x} cy={y} r={Math.max(w, h) / 2} /> : <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={3} />}
        </g>,
      );
    };
    const segLen = (b: string, sg: string) => { const x = g.band[b]?.seg[sg]; return x ? x.x1 - x.x0 : 0; };
    // 区間の境目・壁：左の部屋を広げたら右の部屋を同じだけ縮める（帯の幅は変えない）
    type BH = { bi: number; band: string; faces: number[]; x: number; pL: string; pR: string; wL: number; wR: number; lL: string; lR: string; tap: string; y0: number; y1: number };
    const bhs: BH[] = [];
    S.bands.forEach((b, bi) => {
      const gb = g.band[b.id];
      b.segs.forEach((sg, i2) => {
        let Lr: typeof sg | undefined, Rr: typeof sg | undefined, x: number, faces: number[];
        if (sg.k === 'wall') { Lr = b.segs[i2 - 1]; Rr = b.segs[i2 + 1]; x = (gb.seg[sg.id].x0 + gb.seg[sg.id].x1) / 2; faces = [gb.seg[sg.id].x0, gb.seg[sg.id].x1]; }
        else if (sg.k === 'room' && b.segs[i2 + 1]?.k === 'room') { Lr = sg; Rr = b.segs[i2 + 1]; x = gb.seg[sg.id].x1; faces = [x]; }
        else return;
        if (!Lr || !Rr || Lr.k !== 'room' || Rr.k !== 'room') return;
        bhs.push({ bi, band: b.id, faces, x, pL: `m.${b.id}.${Lr.id}`, pR: `m.${b.id}.${Rr.id}`, wL: segLen(b.id, Lr.id), wR: segLen(b.id, Rr.id), lL: Lr.l, lR: Rr.l,
          tap: sg.k === 'wall' ? `wt.${b.id}.${sg.id}` : `m.${b.id}.${Lr.id}`, y0: gb.y0, y1: gb.y1 });
      });
    });
    const shares = (a: BH, c: BH) => a.faces.some((fa) => c.faces.some((fc) => Math.abs(fa - fc) < 1));
    // 連動：隣の帯で同じ線（仕上げ面がそろっている境目）を、帯をまたいでつなぐ
    const groupOf = (h: BH) => {
      const gr = [h];
      for (const dir of [-1, 1]) {
        let cur = h;
        for (;;) {
          const nx = bhs.find((o) => o.bi === cur.bi + dir && shares(o, cur));
          if (!nx) break;
          gr.push(nx); cur = nx;
        }
      }
      return gr;
    };
    const dt0 = S.datum;
    for (const h of bhs) {
      const gr = drag.link ? groupOf(h) : [h];
      const lim = (d: number) => Math.max(...gr.map((o) => -(o.wL - 100)), Math.min(...gr.map((o) => o.wR - 100), d));
      const snapX = [
        ...bhs.filter((o) => !gr.includes(o)).flatMap((o) => o.faces.flatMap((fo) => h.faces.map((fh) => ({ d: fo - fh, name: `${S.bands[o.bi].name}の境目` })))),
        ...(dt0 ? h.faces.map((fh) => ({ d: dt0.x - fh, name: '基準墨X0' })) : []),
      ].filter((t) => Math.abs(t.d) > 0.5);
      grip(`gs${h.band}${h.pL}`, X(h.x), Y((h.y0 + h.y1) / 2), {
        paths: gr.flatMap((o) => [o.pL, o.pR]), axis: 'x', tap: h.tap, snapX,
        calc: (dx) => { const d = lim(dx); return gr.flatMap((o) => [o.wL + d, o.wR - d]); },
        label: (v) => `${h.lL} ${f(Number(v[0]))}｜${h.lR} ${f(Number(v[1]))}${gr.length > 1 ? `（${gr.length}帯つなげて）` : ''}`,
      }, 16, Math.max(24, L(h.y1 - h.y0) - 12));
    }
    for (const b of S.bands) {
      // 帯の間の壁：上の帯を深くしたら下の帯を同じだけ浅く
      const nb = S.bands[S.bands.indexOf(b) + 1];
      const sp = g.sep[b.id];
      if (nb && sp) {
        const dU = b.d, dD = nb.d;
        const clamp = (d: number) => Math.max(-(dU - 100), Math.min(dD - 100, d));
        grip(`gb${b.id}`, X(g.W / 2), Y((sp.y0 + sp.y1) / 2), {
          paths: [`mh.${b.id}`, `mh.${nb.id}`], axis: 'y', tap: `ws.${b.id}`,
          calc: (_dx, dy) => { const d = clamp(dy); return [dU + d, dD - d]; },
          label: (v) => `${b.name} ${f(Number(v[0]))}｜${nb.name} ${f(Number(v[1]))}`,
        }, Math.max(40, L(g.W) * 0.5), 16);
      }
    }
    // 建具：壁に沿って位置を動かす（at＝壁の始まりから扉の芯まで）
    S.doors.forEach((d, di) => {
      const r = doorRect(g, d);
      if (!r) return;
      const horiz = 'sep' in d.on;
      const on2 = d.on;
      const len = 'sep' in on2 ? segLen(on2.sep, on2.seg) : g.band[on2.band].y1 - g.band[on2.band].y0;
      const at0 = d.at ?? len / 2;
      const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
      // 壁の境目の取っ手と重ならないよう、扉の取っ手は壁から部屋側へ少しずらす
      grip(`gd${di}`, X(cx) + (horiz ? 0 : 16), Y(cy) + (horiz ? 16 : 0), {
        paths: [`d.${di}.at`], axis: horiz ? 'x' : 'y', tap: `d.${di}.W`,
        calc: (dx, dy) => [Math.max(d.W / 2, Math.min(len - d.W / 2, at0 + (horiz ? dx : dy)))],
        label: (v) => `${doorNo(S, di)} 芯 ${f(Number(v[0]))}（壁の${horiz ? '西' : '北'}端から）`,
      }, horiz ? 44 : 16, horiz ? 16 : 44);
    });
    // 電気：壁の器具は壁に沿って、天井の器具は縦横に。ほかの器具の芯・扉の枠＋100・部屋の中心にそろう
    const E = S.elec ?? [];
    const absOf = (e: BElec) => elecPos(g, e);
    E.forEach((el, ei) => {
      if (el.off) return;
      const p = absOf(el), gr = g.room[el.room];
      if (!p || !gr) return;
      const hz = el.side === 'N' || el.side === 'S';
      const along = hz ? gr.x1 - gr.x0 : gr.y1 - gr.y0;
      const inset = 5 / sc;
      const px = el.side === 'E' ? p.x - inset : el.side === 'W' ? p.x + inset : p.x;
      const py = el.side === 'N' ? p.y + inset : el.side === 'S' ? p.y - inset : p.y;
      const ceil = el.side === 'C';
      const others = E.filter((o, oi) => oi !== ei && !o.off).map((o) => ({ o, q: absOf(o) })).filter((x) => x.q);
      const nm = (o: BElec) => o.n.replace(/（.*）/, '');
      const doorEdges = S.doors.flatMap((d) => { const r = doorRect(g, d); if (!r) return []; return hz ? [{ v: r.x0 - 100, n: `${doorNo(S, S.doors.indexOf(d))}の枠＋100` }, { v: r.x1 + 100, n: `${doorNo(S, S.doors.indexOf(d))}の枠＋100` }] : [{ v: r.y0 - 100, n: `${doorNo(S, S.doors.indexOf(d))}の枠＋100` }, { v: r.y1 + 100, n: `${doorNo(S, S.doors.indexOf(d))}の枠＋100` }]; });
      const snapX = ceil || hz ? [
        ...others.map(({ o, q }) => ({ d: q!.x - p.x, name: nm(o) })),
        ...(ceil ? [{ d: (gr.x0 + gr.x1) / 2 - p.x, name: '部屋の中心' }] : doorEdges.map((t) => ({ d: t.v - p.x, name: t.n }))),
      ] : undefined;
      const snapY = ceil || !hz ? [
        ...others.map(({ o, q }) => ({ d: q!.y - p.y, name: nm(o) })),
        ...(ceil ? [{ d: (gr.y0 + gr.y1) / 2 - p.y, name: '部屋の中心' }] : doorEdges.map((t) => ({ d: t.v - p.y, name: t.n }))),
      ] : undefined;
      if (link != null && !(link === ei || canLink(link, ei))) return;
      if (link != null) {
        const on2 = link !== ei && E[link].k === 'switch' && !!E[link].id && el.sw === E[link].id;
        top.push(<circle key={k()} cx={X(px)} cy={Y(py)} r={link === ei ? 14 : 12} fill={on2 ? 'rgba(224,138,0,0.25)' : 'none'} stroke="#e08a00" strokeWidth={link === ei ? 2.4 : 1.4} strokeDasharray={link === ei ? undefined : '3 2'} pointerEvents="none" />);
      }
      grip(`ge${ei}`, X(px), Y(py), {
        paths: ceil ? [`e.${ei}.at`, `e.${ei}.at2`] : [`e.${ei}.at`], axis: ceil ? 'xy' : hz ? 'x' : 'y', snapX, snapY,
        onTap: () => {
          if (link != null) { linkTap(ei); return; }
          setSel(ei);
          // 選んだ器具が上のパネルに隠れないように（scroll-margin-top の分だけ下に出す）
          requestAnimationFrame(() => svgRef.current?.querySelector(`[data-grip="ge${ei}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
        },
        calc: (dx, dy) => ceil
          ? [Math.max(0, Math.min(gr.x1 - gr.x0, el.at + dx)), Math.max(0, Math.min(gr.y1 - gr.y0, (el.at2 ?? 0) + dy))]
          : [Math.max(0, Math.min(along, el.at + (hz ? dx : dy)))],
        label: (v) => ceil ? `${nm(el)} 西から${f(Number(v[0]))}・北から${f(Number(v[1]))}` : `${nm(el)} 壁の端から${f(Number(v[0]))}`,
      }, 20, 20, true);
    });
  }

  // ── 編集モード：パレットから置く（置く所をタップ）、選んだ器具の複製・削除
  const PALETTE: { k: ElecKind; n: string; h?: number; cnt?: number; lt?: BElec['lt']; sub?: string; ceil?: boolean }[] = [
    { k: 'outlet', n: 'コンセント', h: 250, cnt: 2 }, { k: 'outletE', n: 'コンセント（アース付）', h: 250, cnt: 2 }, { k: 'outletAC', n: 'エアコン用コンセント', h: 2250 },
    { k: 'switch', n: 'スイッチ', h: 1200 }, { k: 'light', n: '照明（DL）', lt: 'DL', ceil: true }, { k: 'light', n: '照明（引掛シーリング）', lt: 'CL', ceil: true },
    { k: 'tv', n: 'TVユニット', h: 250 }, { k: 'lan', n: 'LAN', h: 250 }, { k: 'smoke', n: '火災警報器（煙式）', sub: 'S', ceil: true }, { k: 'fan', n: '換気扇', ceil: true },
  ];
  const commitNew = (el: BElec) => drag?.out.onCommit({ [`e+.${Date.now().toString(36)}`]: JSON.stringify(el) });
  const placeAt = (ev: React.PointerEvent<SVGRectElement>) => {
    if (placing == null) return;
    const pal = PALETTE[placing];
    const r = svgRef.current!.getBoundingClientRect();
    const mx = (ev.clientX - r.left - m.l) / sc, my = (ev.clientY - r.top - m.t) / sc;
    // 押した所を含む部屋（重なるときは小さい方）
    const rooms = Object.entries(g.room).filter(([, q]) => mx >= q.x0 && mx <= q.x1 && my >= q.y0 && my <= q.y1).sort((a, b) => (a[1].x1 - a[1].x0) * (a[1].y1 - a[1].y0) - (b[1].x1 - b[1].x0) * (b[1].y1 - b[1].y0));
    if (!rooms.length) return;
    const [rid, q] = rooms[0];
    const snapS = (v: number) => Math.round(v / (drag?.step ?? 10)) * (drag?.step ?? 10);
    let el: BElec;
    if (pal.ceil) el = { k: pal.k, n: pal.n, room: rid, side: 'C', at: snapS(mx - q.x0), at2: snapS(my - q.y0), lt: pal.lt, sub: pal.sub };
    else {
      const ds = [['N', my - q.y0], ['S', q.y1 - my], ['W', mx - q.x0], ['E', q.x1 - mx]] as const;
      const side = [...ds].sort((a, b) => a[1] - b[1])[0][0];
      const at2 = side === 'N' || side === 'S' ? mx - q.x0 : my - q.y0;
      el = { k: pal.k, n: pal.n, room: rid, side, at: snapS(at2), h: pal.h, cnt: pal.cnt, sub: pal.sub, ...(pal.k === 'switch' ? { id: nextSwId(EL) } : {}) };
    }
    setPlacing(null);
    commitNew(el);
  };
  const selEl = sel != null ? S.elec?.[sel] : undefined;

  return (
    <div className="figwrap">
      <DragTip tip={dragger.tip} />
      {drag ? (
        <div className="palette" role="group" aria-label="電気を足す">
          <span className="hint">{placing != null ? `「${PALETTE[placing].n}」を置く所をタップ` : '足す：'}</span>
          {PALETTE.map((pl, pi) => (
            <button key={pi} aria-pressed={placing === pi} title={pl.n} onClick={() => setPlacing(placing === pi ? null : pi)}>
              <svg width="22" height="18" aria-hidden>{elecSymbol({ k: pl.k, lt: pl.lt, sub: pl.sub, side: pl.ceil ? 'C' : 'S' }, 11, 9, LAYER.denki.color, k, 5)}</svg>
              <span>{pl.n.replace(/（.*）/, '').replace('コンセント', 'ｺﾝｾﾝﾄ')}</span>
            </button>
          ))}
        </div>
      ) : null}
      {drag && link != null && EL[link] ? (
        <div className="selpop linking" role="status">
          <b>{isSw(EL[link]) ? <>「{elecShort(EL[link])}」で点ける照明・換気扇をタップ<small>もう一度タップで外す・結んだ {EL.filter((e) => !e.off && EL[link].id && e.sw === EL[link].id).length}個</small></> : <>「{elecShort(EL[link])}」を点けるスイッチをタップ</>}</b>
          <button className="mini primary" onClick={() => { const a = link; setLink(null); setSel(a); }}>できた</button>
        </div>
      ) : drag && selEl ? (
        <div className="selpop">
          <div className="selrow">
            <b>{selEl.n}{selEl.id ? <span className="tag">{selEl.id}</span> : null}</b>
            <button className="mini" aria-label="閉じる" onClick={() => setSel(null)}>×</button>
          </div>
          {isSw(selEl) ? (
            <>
              <div className="selrow" role="group" aria-label="片切・3路・4路">
                <span className="lbl">種類</span>
                {([0, 3, 4] as const).map((w) => (
                  <button key={w} className="mini" aria-pressed={(selEl.way ?? 0) === w} onClick={() => commit({ [`e.${sel}.way`]: w })}>{w ? `${w}路` : '片切'}</button>
                ))}
              </div>
              <div className="selrow" role="group" aria-label="連数">
                <span className="lbl">連数</span>
                {[1, 2, 3, 4].map((c) => (
                  <button key={c} className="mini" aria-pressed={(selEl.cnt ?? 1) === c} onClick={() => commit({ [`e.${sel}.cnt`]: c })}>{c}</button>
                ))}
              </div>
              <div className="selrow">
                <span className="lbl">点ける</span>
                <span className="val">{(() => { const L2 = EL.filter((e) => !e.off && selEl.id && e.sw === selEl.id); return L2.length ? L2.map((e) => e.n).join('・') : 'まだ無し'; })()}</span>
                <button className="mini primary" onClick={() => { setLink(sel); setSel(null); }}>点ける物を選ぶ</button>
              </div>
            </>
          ) : isTg(selEl) ? (
            <div className="selrow">
              <span className="lbl">スイッチ</span>
              <span className="val">{(() => { const s0 = EL.find((e) => !e.off && selEl.sw && e.id === selEl.sw); return s0 ? `${elecShort(s0)}（${s0.id}）` : selEl.sw ? `${selEl.sw}（見つからない）` : 'まだ無し'; })()}</span>
              <button className="mini primary" onClick={() => { setLink(sel); setSel(null); }}>{selEl.sw ? '結び直す' : 'スイッチを選ぶ'}</button>
              {selEl.sw ? <button className="mini" onClick={() => commit({ [`e.${sel}.sw`]: '-' })}>外す</button> : null}
            </div>
          ) : null}
          <div className="selrow">
            <label className="lbl" htmlFor="elc">回路</label>
            <select id="elc" className="circ" value={selEl.c ?? '-'} onChange={(ev) => { const v = ev.target.value; if (v === '+') addCircuit(sel!); else commit({ [`e.${sel}.c`]: v }); }}>
              <option value="-">なし</option>
              {(S.circuits ?? []).map((c) => <option key={c.id} value={c.id}>{c.id} {c.n}{c.ded ? '（専用）' : ''}</option>)}
              {selEl.c && !(S.circuits ?? []).some((c) => c.id === selEl.c) ? <option value={selEl.c}>{selEl.c}（回路表に無い）</option> : null}
              <option value="+">＋ 新しい回路…</option>
            </select>
            {(() => { const c = S.circuits?.find((x) => x.id === selEl.c); const others = EL.filter((e) => !e.off && e !== selEl && e.c === selEl.c && !['switch', 'ctrl', 'ac'].includes(e.k)); return c?.ded && (SW_TARGET.includes(selEl.k) && selEl.k !== 'fan' || others.length) ? <span className="warn">⚠ 専用回路です{others.length ? `（ほかに${others.length}個）` : ''}</span> : null; })()}
          </div>
          <div className="selrow">
            <button className="mini" onClick={() => { const i2 = sel!; setSel(null); onEdit(selEl.h != null ? `e.${i2}.h` : `e.${i2}.at`); }}>数字で直す</button>
            <button className="mini" onClick={() => { const c = { ...selEl, off: undefined, id: isSw(selEl) ? nextSwId(EL) : undefined, sw: selEl.sw, n: selEl.n }; if (c.side === 'C') c.at2 = (c.at2 ?? 0) + 300; else c.at = c.at + 150; setSel(null); commitNew(c); }}>となりに複製（150mm）</button>
            <button className="mini danger" onClick={() => { if (confirm(`「${selEl.n}」を消します（元に戻すで戻せます）`)) { drag.out.onCommit({ [`e-.${sel}`]: 1 }); } setSel(null); }}>削除</button>
          </div>
        </div>
      ) : null}
      <div className="zoom" role="group" aria-label="拡大">
        {[1, 1.6, 2.4].map((z) => <button key={z} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z === 1 ? '全体' : `×${z}`}</button>)}
      </div>
      <div ref={box} className="fig scroll">
        <svg ref={svgRef} width={Wz} height={Hh} viewBox={`0 0 ${Wz} ${Hh}`} role="img" aria-label="施工図補助 平面図">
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
          {handles.length && placing == null ? <g className="grips">{handles}</g> : null}
          {placing != null ? <rect x={0} y={0} width={Wz} height={Hh} fill="rgba(224,138,0,0.06)" style={{ cursor: 'crosshair', touchAction: 'none' }} onPointerUp={placeAt} /> : null}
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
