'use client';
/**
 * 平面図（簡略）。寸法チェーンから組み立てる。線は全部細線、色はレイヤーごと。
 * 寸法の数字・壁をタップすると onEdit(path) を呼ぶ（実測の入力シートが開く）。
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { Model } from '../lib/sz/model';
import { corridor, fmt, type Check, type Resolved } from '../lib/sz/checks';
import { LAYER, MARK, type LayerId } from '../lib/sz/layers';

/** 平面に書く部屋名（狭い区画は短く） */
const SHORT: Record<string, string> = { wash: '', dat: '脱衣', wc: 'トイレ', laun: '洗濯' };

interface Props {
  S: Model; R: Resolved; A: Check[];
  changed: Set<string>;                 // 実測で変えた path
  visible: Set<LayerId>;
  onEdit: (path: string) => void;
  onElev: (key: string) => void;        // 展開方向マークのタップ
}

export default function PlanView({ S, R, A, changed, visible, onEdit, onElev }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(360);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // 最初に1回測る（ResizeObserver の初回通知を待つと、端末によっては狭いまま描かれる）
    setW(el.clientWidth || 360);
    const ro = new ResizeObserver(() => setW(el.clientWidth || 360));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const B = R.bottom.v, T = R.top.v, D = R.depth.v, H = S.h;
  const totalX = Math.max(R.bottom.sum, R.top.sum);
  const totalY = D.sh + D.bas + D.cor + D.kz;
  const m = { l: 14, r: 58, t: 44, b: 52 };
  const Wz = W * zoom;
  const sc = (Wz - m.l - m.r) / totalX;
  const Hh = m.t + totalY * sc + m.b;
  const X = (x: number) => m.l + x * sc;
  const Y = (y: number) => m.t + (totalY - y) * sc;
  const fs = W < 520 && zoom === 1 ? 10 : 12;
  const ng = new Set(A.filter((a) => a.lv === 'ng').map((a) => a.zone));
  const on = (l: LayerId) => visible.has(l);
  const st = (l: LayerId, extra?: { color?: string; dash?: string }) => ({
    stroke: extra?.color ?? LAYER[l].color,
    strokeWidth: LAYER[l].w,
    strokeDasharray: extra?.dash ?? LAYER[l].dash,
    fill: 'none' as const,
    vectorEffect: 'non-scaling-stroke' as const,
  });
  const wcN = S.walls[H.wcNorth]?.t ?? 70;
  const wetD = D.sh + D.bas;
  const cor = corridor(S, R);

  const out: React.ReactNode[] = [];
  const k = (() => { let i = 0; return () => `e${i++}`; })();

  /** 区画（部屋）。NG＝薄い赤、実測で変えた＝薄い橙で塗る。枠は基準線レイヤー */
  const zone = (x: number, y: number, w: number, h: number, label: string, id: string, path?: string) => {
    const fill = ng.has(id) ? MARK.ng : path && changed.has(path) ? MARK.changed : null;
    if (fill) out.push(<rect key={k()} x={X(x)} y={Y(y + h)} width={w * sc} height={h * sc} fill={fill} opacity={0.12} />);
    if (on('moji') && w * sc > 30) {
      out.push(<text key={k()} x={X(x + w / 2)} y={Y(y + h / 2)} fontSize={fs} textAnchor="middle" fill={LAYER.moji.color}>{label}</text>);
    }
  };
  /** 壁。外形だけ細線で描く。タップで構成を変える */
  const wall = (x: number, y: number, w: number, h: number, path?: string) => {
    if (!on('kabe')) return;
    const c = path && changed.has(path) ? MARK.changed : undefined;
    out.push(
      <rect key={k()} x={X(x)} y={Y(y + h)} width={Math.max(w * sc, 1)} height={h * sc} {...st('kabe', { color: c })}
        onClick={path ? () => onEdit(path) : undefined} style={{ cursor: path ? 'pointer' : undefined }} />,
    );
  };
  const kigu = (x: number, y: number, w: number, h: number, label?: string) => {
    if (!on('kigu')) return;
    out.push(<rect key={k()} x={X(x)} y={Y(y + h)} width={w * sc} height={h * sc} {...st('kigu')} />);
    if (label && on('moji')) out.push(<text key={k()} x={X(x + w / 2)} y={Y(y + h / 2) + fs + 2} fontSize={fs - 1} textAnchor="middle" fill={LAYER.kigu.color}>{label}</text>);
  };

  // ── 外周（壁）
  wall(0, 0, totalX, totalY);

  // ── 南側の列
  let x = B.ext;
  for (const sg of S.chains.bottom.segs.slice(1)) {
    const w = B[sg.id];
    if (sg.k === 'wall') wall(x, 0, w, sg.id === 'w2' ? D.sh : wetD, `wt.bottom.${sg.id}`);
    else if (sg.id === 'room') zone(x, 0, w, totalY, '居室', 'room', 'm.bottom.room');
    else zone(x, 0, w, wetD, SHORT[sg.id] ?? sg.l.split('（')[0], sg.id, `m.bottom.${sg.id}`);
    x += w;
  }
  const xWash = B.ext + B.room + B.w1;
  const xDat = xWash + B.wash + B.w2;
  const xWc = xDat + B.dat + B.w3;
  const xLaun = xWc + B.wc + B.w4;
  // トイレ北壁
  wall(xDat + B.dat, wetD, B.w3 + B.wc + B.w4, wcN, 'h.wcNorth');

  // 器具（南側）
  kigu(xWash, 0, Math.min(800, B.wash), Math.min(800, D.sh), 'SU');
  kigu(xWash, D.sh, Math.min(555, B.wash), Math.min(450, D.bas), '洗面');
  kigu(xLaun, 0, Math.min(640, B.laun), 640, 'パン');
  if (on('kigu')) out.push(<ellipse key={k()} cx={X(xWc + B.wc / 2)} cy={Y(420)} rx={190 * sc} ry={300 * sc} {...st('kigu')} />);

  // ── 北側：冷蔵庫・キッチン・クローゼット
  let xt = T.ext + T.room;
  zone(xt, totalY - D.kz, T.fridge, D.kz, '', 'fridge', 'm.top.fridge');
  kigu(xt, totalY - Math.min(650, D.kz), T.fridge, Math.min(650, D.kz), '冷蔵庫');
  xt += T.fridge;
  const xKit = xt;
  zone(xt, totalY - D.kz, T.kit, D.kz, '', 'kit', 'm.top.kit');
  kigu(xt, totalY - H.kitD, T.kit, H.kitD, `キッチン D${H.kitD}`);
  xt += T.kit;
  wall(xt, totalY - D.kz, T.w5, D.kz, 'wt.top.w5');
  xt += T.w5;
  const xClo = xt;
  zone(xt, totalY - D.kz, T.clo, D.kz, 'クローゼット', 'clo', 'm.top.clo');
  // 梁（クローゼットの上）
  if (on('kutai')) {
    out.push(<rect key={k()} x={X(xClo)} y={Y(totalY)} width={(totalX - xClo) * sc} height={D.kz * sc} {...st('kutai')} />);
    if (on('moji')) out.push(<text key={k()} x={X(totalX) - 4} y={Y(totalY) + fs + 2} fontSize={fs - 1} textAnchor="end" fill={LAYER.kutai.color}>梁 SL+{fmt(H.beam)}</text>);
  }

  // ── 建具
  if (on('tategu')) {
    const d0 = S.doors[0], d1 = S.doors[1];
    // トイレ：北壁の真ん中に開口。扉は内開きなら南（トイレ側）、外開きなら北（廊下側）
    const cx = xWc + B.wc / 2, ow = Math.min(d0.W, B.wc);
    const yw = wetD + wcN / 2;
    const hx = d0.hinge === '左' ? cx - ow / 2 : cx + ow / 2;
    const dir = d0.sw === '内開き' ? -1 : 1;
    const leaf = d0.W - 50;
    const tip = d0.hinge === '左' ? cx + ow / 2 : cx - ow / 2;
    out.push(<line key={k()} x1={X(cx - ow / 2)} y1={Y(yw)} x2={X(cx + ow / 2)} y2={Y(yw)} stroke="#fff" strokeWidth={wcN * sc + 1} />);
    out.push(<line key={k()} x1={X(hx)} y1={Y(yw)} x2={X(hx)} y2={Y(yw + dir * leaf)} {...st('tategu')} />);
    out.push(<path key={k()} d={`M ${X(hx)} ${Y(yw + dir * leaf)} A ${leaf * sc} ${leaf * sc} 0 0 ${(dir > 0) === (d0.hinge === '左') ? 1 : 0} ${X(tip)} ${Y(yw)}`} {...st('tategu')} strokeDasharray="3 2" />);
    // クローゼット折戸：南面にジグザグ
    const fw = Math.min(d1.W, T.clo), fx = xClo + (T.clo - fw) / 2, fy = totalY - D.kz;
    const n = 4, step = fw / n, dep = 140;
    let pth = `M ${X(fx)} ${Y(fy)}`;
    for (let i = 1; i <= n; i++) pth += ` L ${X(fx + step * i - step / 2)} ${Y(fy - (i % 2 ? dep : dep / 3))} L ${X(fx + step * i)} ${Y(fy)}`;
    out.push(<path key={k()} d={pth} {...st('tategu')} />);
  }

  // ── 電気（トイレのスイッチ、キッチンのコンセント）
  if (on('denki')) {
    const d0 = S.doors[0];
    const ow = Math.min(d0.W, B.wc);
    const sx = d0.swSide === '左' ? xWc + (B.wc - ow) / 2 - 60 : xWc + (B.wc + ow) / 2 + 60;
    out.push(<circle key={k()} cx={X(sx)} cy={Y(wetD + wcN + 80)} r={3} {...st('denki')} />);
    if (on('moji')) out.push(<text key={k()} x={X(sx)} y={Y(wetD + wcN + 80) - 5} fontSize={fs - 2} textAnchor="middle" fill={LAYER.denki.color}>SW</text>);
    out.push(<circle key={k()} cx={X(xKit + T.kit - 150)} cy={Y(totalY - 40)} r={3} {...st('denki')} />);
  }

  // ── 廊下の有効幅（破線の枠）
  const yCor0 = wetD + wcN;
  if (on('kijun')) out.push(<rect key={k()} x={X(xWash)} y={Y(yCor0 + cor)} width={(totalX - xWash) * sc} height={cor * sc} {...st('kijun', { color: ng.has('cor') ? MARK.ng : undefined })} />);
  if (on('moji')) out.push(<text key={k()} x={X(xWash + (totalX - xWash) / 2)} y={Y(yCor0 + cor / 2) + 4} fontSize={fs} textAnchor="middle" fill={ng.has('cor') ? MARK.ng : LAYER.moji.color}>廊下 有効{fmt(cor)}</text>);

  // ── 寸法チェーン（下＝南、上＝北、右＝奥行き）
  const dimH = (ck: 'bottom' | 'top', y: number, up: boolean) => {
    if (!on('sunpo')) return;
    const c = S.chains[ck];
    let xx = 0;
    out.push(<line key={k()} x1={X(0)} y1={y} x2={X(R[ck].sum)} y2={y} {...st('sunpo')} />);
    out.push(<line key={k()} x1={X(0)} y1={y - 4} x2={X(0)} y2={y + 4} {...st('sunpo')} />);
    c.segs.forEach((sg, i) => {
      const w = R[ck].v[sg.id];
      const path = sg.k === 'wall' ? `wt.${ck}.${sg.id}` : `m.${ck}.${sg.id}`;
      const ch = changed.has(path);
      xx += w;
      out.push(<line key={k()} x1={X(xx)} y1={y - 4} x2={X(xx)} y2={y + 4} {...st('sunpo')} />);
      const mid = X(xx - w / 2);
      if (w * sc < 16 && sg.k === 'wall') return;   // 壁厚は狭いので数字を省く（壁をタップ）
      const ty = up ? y - 6 - (i % 2 && w * sc < 34 ? fs : 0) : y + fs + 4 + (i % 2 && w * sc < 34 ? fs : 0);
      out.push(
        <text key={k()} x={mid} y={ty} fontSize={fs} textAnchor="middle" fill={ch ? MARK.changed : LAYER.sunpo.color}
          fontWeight={ch ? 500 : 400} onClick={() => onEdit(path)} style={{ cursor: 'pointer' }}>{fmt(w)}</text>,
      );
    });
    const tp = `t.${ck}`;
    out.push(
      <text key={k()} x={X(R[ck].sum) + 6} y={y + 4} fontSize={fs - 1} fill={changed.has(tp) ? MARK.changed : LAYER.sunpo.color}
        onClick={() => onEdit(tp)} style={{ cursor: 'pointer' }}>計{fmt(R[ck].sum)}</text>,
    );
  };
  dimH('bottom', Y(0) + 16, false);
  dimH('top', Y(totalY) - 14, true);
  if (on('sunpo')) {
    const xr = X(totalX) + 16;
    let yy = 0;
    out.push(<line key={k()} x1={xr} y1={Y(0)} x2={xr} y2={Y(totalY)} {...st('sunpo')} />);
    out.push(<line key={k()} x1={xr - 4} y1={Y(0)} x2={xr + 4} y2={Y(0)} {...st('sunpo')} />);
    for (const sg of S.chains.depth.segs) {
      const h = D[sg.id];
      yy += h;
      const path = `m.depth.${sg.id}`;
      out.push(<line key={k()} x1={xr - 4} y1={Y(yy)} x2={xr + 4} y2={Y(yy)} {...st('sunpo')} />);
      out.push(<text key={k()} x={xr + 6} y={Y(yy - h / 2) + 4} fontSize={fs} fill={changed.has(path) ? MARK.changed : LAYER.sunpo.color}
        onClick={() => onEdit(path)} style={{ cursor: 'pointer' }}>{fmt(h)}</text>);
    }
  }

  // ── 展開方向マーク（タップでその壁の展開図へ）
  const marks: [string, number, number][] = [
    ['A', xKit + 260, totalY - D.kz - 200],
    ['B', xClo + T.clo * 0.88, totalY - D.kz - 200],
    ['W', xWash + B.wash - 110, D.sh + D.bas / 2],
    ['T', xWc + B.wc / 2, wetD - 120],
  ];
  if (on('moji')) for (const [key, mx, my] of marks) {
    out.push(
      <g key={k()} onClick={() => onElev(key)} style={{ cursor: 'pointer' }}>
        <circle cx={X(mx)} cy={Y(my)} r={8} fill="#fff" stroke={LAYER.moji.color} strokeWidth={0.5} />
        <text x={X(mx)} y={Y(my) + 3.5} fontSize={10} textAnchor="middle" fill={LAYER.moji.color}>{key}</text>
      </g>,
    );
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
