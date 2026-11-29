'use client';
/**
 * 展開図。値は持たず、平面の寸法チェーン（壁の幅）と高さ h から組み立てる。
 * 右側の高さの数字・下の幅の数字をタップすると onEdit(path) を呼ぶ。保存先は平面と同じ path。
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { floorThick, type Model } from '../lib/sz/model';
import { fmt, type Check, type Resolved } from '../lib/sz/checks';
import { LAYER, MARK, type LayerId } from '../lib/sz/layers';

export const ELEVS: { key: string; name: string }[] = [
  { key: 'A', name: 'A キッチン面' },
  { key: 'B', name: 'B クローゼット面' },
  { key: 'W', name: '洗面' },
  { key: 'T', name: 'トイレ（扉側）' },
  { key: 'F', name: '床断面' },
];

interface Item { layer: LayerId; x: number; w: number; y0: number; y1: number; label?: string; zone?: string; dash?: boolean }
interface Level { y: number; label: string; path?: string; layer: LayerId }
interface Width { w: number; label: string; path?: string }

/** 壁ごとの中身。高さの値はすべて S.h か建具から取る（ここで数字を持たない） */
function build(key: string, S: Model, R: Resolved) {
  const H = S.h, B = R.bottom.v, T = R.top.v;
  const items: Item[] = [];
  const levels: Level[] = [];
  const widths: Width[] = [];
  let W = 0, ch = H.chRoom;
  const slabFL = H.slab - H.fl, beamFL = H.beam - H.fl;
  const common = (c: number, chPath: string) => {
    ch = c;
    levels.push({ y: c, label: `CH${fmt(c)}`, path: chPath, layer: 'kabe' });
    levels.push({ y: slabFL, label: `スラブ下 SL+${fmt(H.slab)}`, path: 'h.slab', layer: 'kutai' });
    levels.push({ y: -H.fl, label: `SL（FL−${fmt(H.fl)}）`, path: 'h.fl', layer: 'kutai' });
  };
  if (key === 'A') {
    W = T.fridge + T.kit;
    common(H.chRoom, 'h.chRoom');
    items.push({ layer: 'kigu', x: 0, w: T.fridge, y0: 0, y1: H.fridgeH, label: '冷蔵庫', zone: 'fridge' });
    items.push({ layer: 'kigu', x: T.fridge, w: T.kit, y0: 0, y1: H.counter, label: 'キッチン', zone: 'kit' });
    const hw = Math.min(900, T.kit);
    items.push({ layer: 'kigu', x: T.fridge + (T.kit - hw) / 2, w: hw, y0: H.hoodBot, y1: H.hoodBot + H.hoodH, label: 'フード', zone: 'kit' });
    items.push({ layer: 'denki', x: T.fridge + T.kit - 200, w: 60, y0: 600, y1: 660 });
    levels.push({ y: H.counter, label: `天端 FL${fmt(H.counter)}`, path: 'h.counter', layer: 'kigu' });
    levels.push({ y: H.hoodBot, label: `フード下 FL${fmt(H.hoodBot)}`, path: 'h.hoodBot', layer: 'kigu' });
    levels.push({ y: H.hoodBot + H.hoodH, label: `フード上 H${fmt(H.hoodH)}`, path: 'h.hoodH', layer: 'kigu' });
    levels.push({ y: H.fridgeH, label: `冷蔵庫 H${fmt(H.fridgeH)}`, path: 'h.fridgeH', layer: 'kigu' });
    widths.push({ w: T.fridge, label: fmt(T.fridge), path: 'm.top.fridge' }, { w: T.kit, label: fmt(T.kit), path: 'm.top.kit' });
  } else if (key === 'B') {
    W = T.clo;
    common(H.chRoom, 'h.chRoom');
    const d = S.doors[1];
    const dw = Math.min(d.W, W);
    items.push({ layer: 'kutai', x: 0, w: W, y0: beamFL, y1: slabFL, label: '梁', zone: 'clo', dash: true });
    items.push({ layer: 'tategu', x: 0, w: W, y0: H.shelf, y1: H.shelf + H.shelfT, zone: 'clo' });
    items.push({ layer: 'tategu', x: (W - dw) / 2, w: dw, y0: 0, y1: d.H, label: '折戸', zone: 'clo' });
    levels.push({ y: H.shelf, label: `枕棚 FL${fmt(H.shelf)}`, path: 'h.shelf', layer: 'tategu' });
    levels.push({ y: d.H, label: `折戸 H${fmt(d.H)}`, path: 'd.1.H', layer: 'tategu' });
    levels.push({ y: beamFL, label: `梁下 SL+${fmt(H.beam)}`, path: 'h.beam', layer: 'kutai' });
    widths.push({ w: (W - dw) / 2, label: '' }, { w: dw, label: `折戸W${fmt(d.W)}`, path: 'd.1.W' }, { w: (W - dw) / 2, label: '' });
  } else if (key === 'W') {
    W = B.wash;
    common(H.chWet, 'h.chWet');
    const bw = Math.min(555, W), mw = Math.min(S.fix.find((f) => f.id === 'mir')?.W ?? 750, W);
    items.push({ layer: 'kigu', x: 0, w: bw, y0: 0, y1: H.basin, label: '洗面', zone: 'wash' });
    items.push({ layer: 'kigu', x: 0, w: mw, y0: H.mirrorBot, y1: H.mirrorBot + H.mirrorH, label: 'ミラー', zone: 'wash' });
    items.push({ layer: 'denki', x: Math.max(mw, bw) + 20 <= W - 60 ? Math.max(mw, bw) + 20 : W - 60, w: 50, y0: 1100, y1: 1150 });
    levels.push({ y: H.basin, label: `洗面 FL${fmt(H.basin)}`, path: 'h.basin', layer: 'kigu' });
    levels.push({ y: H.mirrorBot, label: `ミラー下 FL${fmt(H.mirrorBot)}`, path: 'h.mirrorBot', layer: 'kigu' });
    levels.push({ y: H.mirrorBot + H.mirrorH, label: `ミラー H${fmt(H.mirrorH)}`, path: 'h.mirrorH', layer: 'kigu' });
    widths.push({ w: W, label: fmt(W), path: 'm.bottom.wash' });
  } else {
    W = B.wc;
    common(H.chWet, 'h.chWet');
    const d = S.doors[0];
    const dw = Math.min(d.W, W);
    items.push({ layer: 'tategu', x: (W - dw) / 2, w: dw, y0: 0, y1: d.H, label: '扉', zone: 'wc' });
    items.push({ layer: 'tategu', x: 0, w: W, y0: H.wcShelf, y1: H.wcShelf + 20 });
    const sx = d.swSide === '左' ? Math.max(20, (W - dw) / 2 - 90) : Math.min(W - 80, (W + dw) / 2 + 30);
    items.push({ layer: 'denki', x: sx, w: 60, y0: H.sw - 60, y1: H.sw, zone: 'wc' });
    levels.push({ y: d.H, label: `扉 H${fmt(d.H)}`, path: 'd.0.H', layer: 'tategu' });
    levels.push({ y: H.wcShelf, label: `棚 FL${fmt(H.wcShelf)}`, path: 'h.wcShelf', layer: 'tategu' });
    levels.push({ y: H.sw, label: `SW FL${fmt(H.sw)}`, path: 'h.sw', layer: 'denki' });
    widths.push({ w: W, label: fmt(W), path: 'm.bottom.wc' });
  }
  return { W, ch, items, levels, widths, slabFL, fl: H.fl };
}

interface Props {
  elevKey: string; S: Model; R: Resolved; A: Check[];
  changed: Set<string>; visible: Set<LayerId>;
  onEdit: (path: string) => void;
}

export default function ElevView(props: Props) {
  return props.elevKey === 'F' ? <FloorSection {...props} /> : <WallElev {...props} />;
}

function WallElev({ elevKey, S, R, A, changed, visible, onEdit }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [Wpx, setW] = useState(360);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // 最初に1回測る（ResizeObserver の初回通知を待つと、端末によっては狭いまま描かれる）
    setW(el.clientWidth || 360);
    const ro = new ResizeObserver(() => setW(el.clientWidth || 360));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const g = build(elevKey, S, R);
  const ngZones = new Set(A.filter((a) => a.lv === 'ng').map((a) => a.zone));
  const on = (l: LayerId) => visible.has(l);
  const fs = Wpx < 520 ? 10 : 12;
  const m = { l: 14, r: 128, t: 18, b: 40 };
  const topMM = g.slabFL + 60, botMM = -g.fl - 40;
  const sc = Math.min((Wpx - m.l - m.r) / g.W, 420 / (topMM - botMM));
  const Hh = m.t + (topMM - botMM) * sc + m.b;
  const X = (x: number) => m.l + x * sc;
  const Y = (y: number) => m.t + (topMM - y) * sc;
  const st = (l: LayerId, color?: string, dash?: string) => ({
    stroke: color ?? LAYER[l].color, strokeWidth: LAYER[l].w, strokeDasharray: dash ?? LAYER[l].dash,
    fill: 'none' as const, vectorEffect: 'non-scaling-stroke' as const,
  });
  const out: React.ReactNode[] = [];
  let i = 0;
  const k = () => `v${i++}`;

  // 壁の輪郭：床・天井・両端
  if (on('kabe')) {
    out.push(<rect key={k()} x={X(0)} y={Y(g.ch)} width={g.W * sc} height={g.ch * sc} {...st('kabe', changed.has(elevKey === 'W' || elevKey === 'T' ? 'h.chWet' : 'h.chRoom') ? MARK.changed : undefined)} />);
  }
  // 躯体：スラブ下・SL
  if (on('kutai')) {
    out.push(<line key={k()} x1={X(-200)} y1={Y(g.slabFL)} x2={X(g.W + 200)} y2={Y(g.slabFL)} {...st('kutai')} />);
    out.push(<line key={k()} x1={X(-200)} y1={Y(-g.fl)} x2={X(g.W + 200)} y2={Y(-g.fl)} {...st('kutai')} />);
  }
  if (on('kijun')) out.push(<line key={k()} x1={X(-200)} y1={Y(0)} x2={X(g.W + 200)} y2={Y(0)} {...st('kijun')} />);
  // 二重床：FL から下へ仕上げ・下地の層、その下に支持脚（300ピッチ）
  const ft = S.floors?.[elevKey === 'W' || elevKey === 'T' ? S.h.floorWet : S.h.floorRoom];
  if (ft && on('yuka')) {
    let z = 0;
    for (const [, t] of [...ft.layers].reverse()) {
      z -= t;
      out.push(<line key={k()} x1={X(0)} y1={Y(z)} x2={X(g.W)} y2={Y(z)} {...st('yuka')} />);
    }
    const bottom = -floorThick(ft);
    for (let px = 150; px < g.W; px += 300) {
      out.push(<line key={k()} x1={X(px)} y1={Y(bottom)} x2={X(px)} y2={Y(-g.fl)} {...st('yuka')} />);
    }
  }

  for (const it of g.items) {
    if (!on(it.layer)) continue;
    const bad = it.zone && ngZones.has(it.zone);
    out.push(<rect key={k()} x={X(it.x)} y={Y(it.y1)} width={it.w * sc} height={(it.y1 - it.y0) * sc}
      {...st(it.layer, bad && it.layer !== 'kutai' ? MARK.ng : undefined, it.dash ? '5 3' : undefined)} />);
    if (it.label && on('moji') && it.w * sc > 24) {
      out.push(<text key={k()} x={X(it.x + it.w / 2)} y={Y((it.y0 + it.y1) / 2) + 4} fontSize={fs - 1} textAnchor="middle"
        fill={bad ? MARK.ng : LAYER[it.layer].color}>{it.label}</text>);
    }
  }

  // 右側：高さの目盛り（タップで実測）。近い数字は少しずらす
  if (on('sunpo')) {
    const xr = X(g.W) + 10;
    out.push(<line key={k()} x1={xr} y1={Y(g.slabFL)} x2={xr} y2={Y(-g.fl)} {...st('sunpo')} />);
    const sorted = [...g.levels].sort((a, b) => a.y - b.y);
    let lastY = Infinity;
    for (const lv of sorted) {
      const py = Y(lv.y);
      out.push(<line key={k()} x1={xr - 4} y1={py} x2={xr + 4} y2={py} {...st('sunpo')} />);
      out.push(<line key={k()} x1={X(g.W)} y1={py} x2={xr - 4} y2={py} {...st('sunpo')} strokeDasharray="1 2" />);
      const ty = Math.min(py + 4, lastY - fs - 1);
      lastY = ty;
      const ch = lv.path ? changed.has(lv.path) : false;
      out.push(<text key={k()} x={xr + 8} y={ty} fontSize={fs} fill={ch ? MARK.changed : LAYER[lv.layer].color} fontWeight={ch ? 500 : 400}
        onClick={lv.path ? () => onEdit(lv.path!) : undefined} style={{ cursor: lv.path ? 'pointer' : undefined }}>{lv.label}</text>);
    }
    // 下：幅
    const yb = Y(-g.fl) + 16;
    let xx = 0;
    out.push(<line key={k()} x1={X(0)} y1={yb} x2={X(g.W)} y2={yb} {...st('sunpo')} />);
    out.push(<line key={k()} x1={X(0)} y1={yb - 4} x2={X(0)} y2={yb + 4} {...st('sunpo')} />);
    for (const w of g.widths) {
      xx += w.w;
      out.push(<line key={k()} x1={X(xx)} y1={yb - 4} x2={X(xx)} y2={yb + 4} {...st('sunpo')} />);
      if (w.label) {
        const ch = w.path ? changed.has(w.path) : false;
        out.push(<text key={k()} x={X(xx - w.w / 2)} y={yb + fs + 4} fontSize={fs} textAnchor="middle" fill={ch ? MARK.changed : LAYER.sunpo.color}
          onClick={w.path ? () => onEdit(w.path!) : undefined} style={{ cursor: w.path ? 'pointer' : undefined }}>{w.label}</text>);
      }
    }
  }

  return (
    <div ref={box} className="fig">
      <svg width={Wpx} height={Hh} viewBox={`0 0 ${Wpx} ${Hh}`} role="img" aria-label={`展開図 ${elevKey}`}>
        <rect x={0} y={0} width={Wpx} height={Hh} fill="#fff" />
        {out}
      </svg>
    </div>
  );
}

/**
 * 床断面（二重床）。居室と水回りを並べ、SL→支持脚→下地→仕上げ→FL を拡大して描く。
 * 水回りには排水管と勾配の落ちを描き、床下有効に入るかを見せる。
 */
function FloorSection({ S, A, changed, visible, onEdit }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [Wpx, setW] = useState(360);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setW(el.clientWidth || 360);
    const ro = new ResizeObserver(() => setW(el.clientWidth || 360));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = S.h;
  const on = (l: LayerId) => visible.has(l);
  const fs = Wpx < 520 ? 10 : 12;
  const st = (l: LayerId, color?: string) => ({
    stroke: color ?? LAYER[l].color, strokeWidth: LAYER[l].w, strokeDasharray: LAYER[l].dash,
    fill: 'none' as const, vectorEffect: 'non-scaling-stroke' as const,
  });
  const ng = new Set(A.filter((a) => a.lv === 'ng').map((a) => a.t));
  const topMM = H.fl + 45, botMM = -40;
  const sc = Math.min(2.4, 300 / (topMM - botMM));
  const Hh = 20 + (topMM - botMM) * sc + 40;
  const Y = (mm: number) => 20 + (topMM - mm) * sc;   // mm は SL からの高さ
  const colW = (Wpx - 40) / 2;
  const out: React.ReactNode[] = [];
  let i = 0;
  const k = () => `f${i++}`;
  const txt = (x: number, y: number, t: string, color: string, path?: string, anchor: 'start' | 'middle' | 'end' = 'start') => {
    if (!on('moji') && !path) return;
    const ch = path ? changed.has(path) : false;
    out.push(<text key={k()} x={x} y={y} fontSize={fs} textAnchor={anchor} fill={ch ? MARK.changed : color} fontWeight={ch ? 500 : 400}
      onClick={path ? () => onEdit(path) : undefined} style={{ cursor: path ? 'pointer' : undefined }}>{t}</text>);
  };

  const cols: [string, string, string, number][] = [['居室', H.floorRoom, 'h.floorRoom', 20], ['水回り', H.floorWet, 'h.floorWet', 20 + colW]];
  for (const [lab, key, path, x0] of cols) {
    const ft = S.floors?.[key];
    const w = colW - 24;
    const legBad = ng.has(`${lab}の置床（支持脚）`);
    txt(x0, 14, `${lab}　${key}`, LAYER.moji.color, path);
    // SL（スラブ）
    if (on('kutai')) out.push(<line key={k()} x1={x0} y1={Y(0)} x2={x0 + w} y2={Y(0)} {...st('kutai')} />);
    if (!ft) continue;
    const thick = floorThick(ft);
    const leg = H.fl - thick;
    // 支持脚
    if (on('yuka')) {
      for (let px = 18; px < w; px += Math.max(40, w / 4)) {
        out.push(<rect key={k()} x={x0 + px - 3} y={Y(leg)} width={6} height={Math.max(0, leg * sc)} {...st('yuka', legBad ? MARK.ng : undefined)} />);
        out.push(<line key={k()} x1={x0 + px - 9} y1={Y(0)} x2={x0 + px + 9} y2={Y(0)} {...st('yuka')} />);
      }
    }
    // 層（下から）
    let z = leg;
    for (const [nm, t] of ft.layers) {
      if (on('yuka')) out.push(<rect key={k()} x={x0} y={Y(z + t)} width={w} height={Math.max(0.5, t * sc)} {...st('yuka')} />);
      if (on('moji') && t * sc >= fs - 2) txt(x0 + 4, Y(z + t / 2) + 4, `${nm} ${fmt(t)}`, LAYER.yuka.color);
      z += t;
    }
    // FL
    if (on('kijun')) out.push(<line key={k()} x1={x0 - 6} y1={Y(H.fl)} x2={x0 + w + 6} y2={Y(H.fl)} {...st('kijun')} />);
    // 寸法（右）
    if (on('sunpo')) {
      const xr = x0 + w + 4;
      out.push(<line key={k()} x1={xr} y1={Y(0)} x2={xr} y2={Y(H.fl)} {...st('sunpo')} />);
    }
    txt(x0 + w, Y(H.fl) - 4, `FL＝SL+${fmt(H.fl)}`, LAYER.sunpo.color, 'h.fl', 'end');
    txt(x0 + w / 2, Y(leg / 2) + 4, `脚${fmt(leg)}`, legBad ? MARK.ng : LAYER.yuka.color, undefined, 'middle');
    txt(x0 + w / 2, Y(0) + fs + 6, `床${fmt(thick)}／脚${fmt(H.legMin)}〜${fmt(H.legMax)}`, LAYER.sunpo.color, 'h.legMin', 'middle');

    // 排水（水回りだけ）
    if (lab === '水回り') {
      const bad = ng.has('排水の勾配');
      const drop = H.drainRun > 0 ? H.drainRun / H.drainSlope : 0;
      const r = H.drainOD / 2;
      // 上流（器具側）は落ち分だけ高い。左＝上流、右＝立て管側
      const yUp = r + 10 + drop, yDn = r + 10;
      if (on('kigu')) {
        const c = bad ? MARK.ng : LAYER.kigu.color;
        out.push(<line key={k()} x1={x0 + 10} y1={Y(yUp + r)} x2={x0 + w - 10} y2={Y(yDn + r)} {...st('kigu', c)} />);
        out.push(<line key={k()} x1={x0 + 10} y1={Y(yUp - r)} x2={x0 + w - 10} y2={Y(yDn - r)} {...st('kigu', c)} />);
      }
      txt(x0 + w / 2, Y(yUp + r) - 4, H.drainRun > 0 ? `排水φ${fmt(H.drainOD)} 1/${fmt(H.drainSlope)} 横引${fmt(H.drainRun)}` : '排水 横引き長さ未入力', bad ? MARK.ng : LAYER.kigu.color, 'h.drainRun', 'middle');
    }
  }
  return (
    <div ref={box} className="fig">
      <svg width={Wpx} height={Hh} viewBox={`0 0 ${Wpx} ${Hh}`} role="img" aria-label="床断面">
        <rect x={0} y={0} width={Wpx} height={Hh} fill="#fff" />
        {out}
      </svg>
    </div>
  );
}
