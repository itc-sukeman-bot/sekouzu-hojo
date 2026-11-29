'use client';
/**
 * 展開図（v2）。壁の幅は平面の区間・帯から、高さは h・建具・ユニットから取る（展開図は値を持たない）。
 * 右の高さ・下の幅をタップすると onEdit(path)。'F' は床断面。
 */
import { floorThick } from '../lib/sz/model';
import { elecPos, elevSpan, geoB, hv, refPath, type BandsModel } from '../lib/sz/grid';
import { fmt, type Check } from '../lib/sz/checks';
import { LAYER, MARK, type LayerId } from '../lib/sz/layers';
import { useWidth } from './useWidth';

interface Props {
  elevKey: string; S: BandsModel; A: Check[];
  changed: Set<string>; visible: Set<LayerId>;
  onEdit: (path: string) => void;
}

const st = (l: LayerId, color?: string, dash?: string) => ({
  stroke: color ?? LAYER[l].color, strokeWidth: LAYER[l].w, strokeDasharray: dash ?? LAYER[l].dash,
  fill: 'none' as const, vectorEffect: 'non-scaling-stroke' as const,
});

export const elevListB = (S: BandsModel) => [...S.elevs.map((e) => ({ key: e.key, name: e.name })), { key: 'F', name: '床断面' }];

export default function ElevBands(props: Props) {
  return props.elevKey === 'F' ? <FloorCut {...props} /> : <Wall {...props} />;
}

function Wall({ elevKey, S, A, changed, visible, onEdit }: Props) {
  const [box, Wpx] = useWidth();
  const e = S.elevs.find((x) => x.key === elevKey) ?? S.elevs[0];
  if (!e) return null;
  const g = geoB(S);
  const room = S.rooms.find((r) => r.id === e.room);
  const span = elevSpan(g, e);
  const W = span.W;
  const wPath = e.width.seg ? `m.${e.width.band}.${e.width.seg}` : `mh.${e.width.band}`;
  const fl = Number(S.h.fl), slabFL = Number(S.h.slab) - fl;
  const ch = room && !room.noCeil ? hv(S, room.ch) : slabFL;   // 直天井・UB はスラブ下まで
  const on = (l: LayerId) => visible.has(l);
  const fs = Wpx < 520 ? 10 : 12;
  const m = { l: 14, r: 150, t: 18, b: 40 };
  const topMM = slabFL + 60, botMM = -fl - 40;
  const sc = Math.min((Wpx - m.l - m.r) / W, 440 / (topMM - botMM));
  const Hh = m.t + (topMM - botMM) * sc + m.b;
  const X = (x: number) => m.l + x * sc;
  const Y = (y: number) => m.t + (topMM - y) * sc;
  const ngT = A.filter((a) => a.lv === 'ng').map((a) => a.t);
  const out: React.ReactNode[] = [];
  let i = 0;
  const k = () => `w${i++}`;
  const levels: { y: number; label: string; path: string | null; layer: LayerId }[] = [
    ...(room && !room.noCeil ? [{ y: ch, label: `CH${fmt(ch)}`, path: refPath(room.ch), layer: 'kabe' as LayerId }] : []),
    { y: slabFL, label: `スラブ下 SL+${fmt(Number(S.h.slab))}`, path: 'h.slab', layer: 'kutai' },
    { y: -fl, label: `SL（FL−${fmt(fl)}）`, path: 'h.fl', layer: 'kutai' },
  ];

  if (on('kabe')) out.push(<rect key={k()} x={X(0)} y={Y(ch)} width={W * sc} height={ch * sc} {...st('kabe', room && changed.has(`h.${room.ch}`) ? MARK.changed : undefined)} />);
  if (on('kutai')) {
    out.push(<line key={k()} x1={X(-200)} y1={Y(slabFL)} x2={X(W + 200)} y2={Y(slabFL)} {...st('kutai')} />);
    out.push(<line key={k()} x1={X(-200)} y1={Y(-fl)} x2={X(W + 200)} y2={Y(-fl)} {...st('kutai')} />);
  }
  if (on('kijun')) out.push(<line key={k()} x1={X(-200)} y1={Y(0)} x2={X(W + 200)} y2={Y(0)} {...st('kijun')} />);
  // 床の層
  const ft = room?.floor ? S.floors[String(S.h[room.floor])] : undefined;
  if (ft && on('yuka')) {
    let z = 0;
    for (const [, t] of [...ft.layers].reverse()) { z -= t; out.push(<line key={k()} x1={X(0)} y1={Y(z)} x2={X(W)} y2={Y(z)} {...st('yuka')} />); }
    if (ft.raised !== false) for (let px = 150; px < W; px += 300) out.push(<line key={k()} x1={X(px)} y1={Y(-floorThick(ft))} x2={X(px)} y2={Y(-fl)} {...st('yuka')} />);
  }

  // 部屋に立って見る向きから左右を決める。南・西を見るときは図面の座標と左右が逆になる
  const look = e.look ?? 'N';
  const flip = look === 'S' || look === 'W';
  const SIDES: Record<string, [string, string]> = { N: ['西', '東'], S: ['東', '西'], E: ['北', '南'], W: ['南', '北'] };
  const [leftName, rightName] = SIDES[look];
  const xOf = (x: number, w: number) => (flip ? W - x - w : x);
  const doorOf = (it: { w: number | string }) => (typeof it.w === 'string' && it.w.startsWith('d:') ? S.doors[+it.w.split(':')[1]] : undefined);

  for (const it of e.items) {
    if (!on(it.layer)) continue;
    const w = hv(S, it.w), y0 = hv(S, it.y0), y1 = hv(S, it.y1);
    const x = xOf(hv(S, it.x), w);
    const bad = !!it.label && ngT.some((t) => t.includes(it.label!.split(' ')[0]));
    const over = x + w > W + 0.5 || x < -0.5;   // 壁からはみ出す
    const c = bad || over ? MARK.ng : undefined;
    if (y1 - y0 < 1) out.push(<line key={k()} x1={X(x)} y1={Y(y0)} x2={X(x + w)} y2={Y(y0)} {...st(it.layer, c)} />);
    else out.push(<rect key={k()} x={X(x)} y={Y(y1)} width={w * sc} height={(y1 - y0) * sc} {...st(it.layer, c, it.layer === 'kutai' ? '5 3' : undefined)} />);
    // 建具の中身：枠（見付24）・扉・把手（FL922前後）。引戸は閉じた扉と引き込み先、上吊レール
    const d = doorOf(it);
    if (it.kind === 'hinged' || it.kind === 'sliding') {
      const J = 24, ih = y1 - J;
      const iL = x + J, iR = x + w - J;
      out.push(<rect key={k()} x={X(iL)} y={Y(ih)} width={(iR - iL) * sc} height={ih * sc} {...st(it.layer, c)} />);
      if (it.kind === 'hinged') {
        // 吊元は斜線の頂点側、把手は反対側（戸先）
        const hingeLeft = flip ? d?.hinge === 'end' : d?.hinge !== 'end';
        const hx = hingeLeft ? iL : iR, tx = hingeLeft ? iR : iL;
        const grip = hingeLeft ? iR - 60 : iL + 60;
        out.push(<line key={k()} x1={X(grip)} y1={Y(922)} x2={X(grip)} y2={Y(922 - 120)} {...st(it.layer, c)} />);
        out.push(<polyline key={k()} points={`${X(tx)},${Y(ih)} ${X(hx + (hingeLeft ? 20 : -20))},${Y(ih / 2)} ${X(tx)},${Y(0)}`} {...st(it.layer, c, '3 3')} />);
        if (on('chuki')) {
          out.push(<text key={k()} x={X(hx + (hingeLeft ? 30 : -30))} y={Y(ih) + fs + 4} fontSize={fs - 2} textAnchor={hingeLeft ? 'start' : 'end'} fill={LAYER.chuki.color}>吊元</text>);
          out.push(<text key={k()} x={X(grip + (hingeLeft ? -10 : 10))} y={Y(922 - 120) + fs + 2} fontSize={fs - 2} textAnchor={hingeLeft ? 'end' : 'start'} fill={LAYER.chuki.color}>把手FL922</text>);
        }
      } else {
        // 引き込み側（扉をしまう側）と開口側。引手は戸先（開口側の端）
        const parkLeft = flip ? d?.slideTo === 'end' : d?.slideTo !== 'end';
        const half = (iR - iL) / 2, mid = iL + half;
        const [pk0, op0] = parkLeft ? [iL, mid] : [mid, iL];
        out.push(<line key={k()} x1={X(mid)} y1={Y(ih)} x2={X(mid)} y2={Y(0)} {...st(it.layer, c, '3 2')} />);
        const grip = parkLeft ? iR - 60 : iL + 60;
        out.push(<line key={k()} x1={X(grip)} y1={Y(923 + 60)} x2={X(grip)} y2={Y(923 - 60)} {...st(it.layer, c)} />);
        out.push(<line key={k()} x1={X(x)} y1={Y(ih - 40)} x2={X(x + w)} y2={Y(ih - 40)} {...st(it.layer, c, '1 2')} />);
        // 引く向きの矢印（開口側 → 引き込み側）
        const cO = op0 + half / 2, cP = pk0 + half / 2;
        const ay = Y(ih * 0.62), ax0 = X(cO + (cP - cO) * 0.2), ax1 = X(cO + (cP - cO) * 0.8);
        out.push(<line key={k()} x1={ax0} y1={ay} x2={ax1} y2={ay} {...st(it.layer, c)} />);
        out.push(<polyline key={k()} points={`${ax1 + (parkLeft ? 5 : -5)},${ay - 3} ${ax1},${ay} ${ax1 + (parkLeft ? 5 : -5)},${ay + 3}`} {...st(it.layer, c)} />);
        if (on('chuki')) {
          out.push(<text key={k()} x={X(pk0 + half / 2)} y={Y(ih / 2) + 4} fontSize={fs - 2} textAnchor="middle" fill={LAYER.chuki.color}>引き込み</text>);
          out.push(<text key={k()} x={X(op0 + half / 2)} y={Y(ih / 2) + 4} fontSize={fs - 2} textAnchor="middle" fill={LAYER.chuki.color}>開口{d?.eff ? ` 有効${fmt(d.eff)}` : ''}</text>);
          out.push(<text key={k()} x={X(grip + (parkLeft ? -10 : 10))} y={Y(923 - 60) + fs + 2} fontSize={fs - 2} textAnchor={parkLeft ? 'end' : 'start'} fill={LAYER.chuki.color}>引手FL923</text>);
        }
      }
    }
    const ly = it.kind === 'hinged' || it.kind === 'sliding' ? Y((y1 - 24) * 0.85) : it.lp === 'top' ? Y(y1) + fs + 2 : it.lp === 'bottom' ? Y(y0) - 4 : Y((y0 + y1) / 2) + 4;
    if (it.label && on('moji') && w * sc > 24) out.push(<text key={k()} x={X(x + Math.min(w, W) / 2)} y={ly} fontSize={fs - 1} textAnchor="middle" fill={c ?? LAYER[it.layer].color}>{it.label}</text>);
    for (const [ref, v] of [[it.y0, y0], [it.y1, y1]] as const) {
      const p = refPath(ref);
      if (!p || levels.some((l) => l.path === p)) continue;
      let lab: string;
      if (typeof ref === 'string' && ref.startsWith('sl:')) lab = `${S.hl[ref.slice(3)] ?? it.label ?? ''}${fmt(v + fl)}`;
      else if (p.startsWith('h.')) lab = `${S.hl[p.slice(2)] ?? it.label ?? ''} ${fmt(v)}`;
      else lab = `${it.label ?? ''} H${fmt(v)}`;
      levels.push({ y: v, label: lab, path: p, layer: it.layer });
    }
  }

  // 電気：この面（見る向きの壁）にある器具を、平面の位置から置く
  const elecHere = (S.elec ?? []).map((el, ei) => ({ el, ei })).filter(({ el }) => el.room === e.room && el.side === look && el.h != null);
  const labRows: { x0: number; x1: number; y: number }[] = [];
  if (on('denki')) for (const { el, ei } of [...elecHere].sort((p, q) => (q.el.h ?? 0) - (p.el.h ?? 0))) {
    const p = elecPos(g, el);
    if (!p) continue;
    const pos = (span.axis === 'x' ? p.x : p.y) - span.o;
    if (pos < -1 || pos > W + 1) continue;
    const [w, h] = el.k === 'ac' ? [800, 300] : el.k === 'panel' ? [400, 500] : el.k === 'intercom' ? [150, 200] : el.k === 'fan' ? [250, 250] : el.k === 'ctrl' ? [120, 120] : [70 * (el.cnt && el.k === 'switch' ? 1.6 : 1), 120];
    const x = xOf(pos - w / 2, w);
    const y0 = el.k === 'ac' ? el.h! : el.h! - h / 2;
    const tmp = S.tmp?.includes(`e.${ei}.h`);
    out.push(<rect key={k()} x={X(x)} y={Y(y0 + h)} width={w * sc} height={h * sc} {...st('denki')} onClick={() => onEdit(`e.${ei}.h`)} style={{ cursor: 'pointer' }} />);
    if (on('chuki')) {
      const short = el.k === 'ac' ? 'AC' : el.k === 'panel' ? '分電盤' : el.k === 'tv' ? 'TV' : el.k === 'lan' ? 'LAN' : el.k === 'switch' ? `S${el.cnt ?? ''}` : el.k === 'intercom' ? 'ｲﾝﾀｰﾎﾝ' : el.k === 'fan' ? '換気扇' : el.k === 'ctrl' ? 'ﾘﾓｺﾝ' : `C${el.cnt ?? 1}${el.k === 'outletE' ? 'E' : ''}`;
      const t = `${short} ${el.k === 'ac' ? '下端' : ''}FL${fmt(el.h!)}${tmp ? '※仮' : ''}`;
      const tw = t.length * (fs - 3) * 0.62, tx = Math.min(Math.max(X(x + w / 2), X(0) + tw / 2), X(W) - tw / 2);
      let ty = Y(y0 + h) - 3;
      // 近い器具の文字が重なるときは上へ積む
      while (labRows.some((r) => Math.abs(r.y - ty) < fs - 2 && tx + tw / 2 > r.x0 && tx - tw / 2 < r.x1)) ty -= fs - 2;
      labRows.push({ x0: tx - tw / 2, x1: tx + tw / 2, y: ty });
      out.push(<text key={k()} x={tx} y={ty} fontSize={fs - 3} textAnchor="middle" fill={LAYER.denki.color} onClick={() => onEdit(`e.${ei}.h`)} style={{ cursor: 'pointer' }}>{t}</text>);
    }
  }

  if (on('sunpo')) {
    const xr = X(W) + 10;
    out.push(<line key={k()} x1={xr} y1={Y(slabFL)} x2={xr} y2={Y(-fl)} {...st('sunpo')} />);
    let lastY = Infinity;
    for (const lv of [...levels].sort((a, b) => a.y - b.y)) {
      const py = Y(lv.y);
      out.push(<line key={k()} x1={xr - 4} y1={py} x2={xr + 4} y2={py} {...st('sunpo')} />);
      out.push(<line key={k()} x1={X(W)} y1={py} x2={xr - 4} y2={py} {...st('sunpo')} strokeDasharray="1 2" />);
      const ty = Math.min(py + 4, lastY - fs - 1);
      lastY = ty;
      const chg = lv.path ? changed.has(lv.path) : false;
      if (lv.path && S.tmp?.includes(lv.path)) lv.label += '※仮';
      out.push(<text key={k()} x={xr + 8} y={ty} fontSize={fs} fill={chg ? MARK.changed : LAYER[lv.layer].color} fontWeight={chg ? 500 : 400}
        onClick={lv.path ? () => onEdit(lv.path!) : undefined} style={{ cursor: lv.path ? 'pointer' : undefined }}>{lv.label}</text>);
    }
    const yb = Y(-fl) + 16;
    out.push(<line key={k()} x1={X(0)} y1={yb} x2={X(W)} y2={yb} {...st('sunpo')} />);
    out.push(<line key={k()} x1={X(0)} y1={yb - 4} x2={X(0)} y2={yb + 4} {...st('sunpo')} />);
    out.push(<line key={k()} x1={X(W)} y1={yb - 4} x2={X(W)} y2={yb + 4} {...st('sunpo')} />);
    out.push(<text key={k()} x={X(0)} y={yb + fs + 4} fontSize={fs - 1} fill={LAYER.moji.color}>← {leftName}</text>);
    out.push(<text key={k()} x={X(W)} y={yb + fs + 4} fontSize={fs - 1} textAnchor="end" fill={LAYER.moji.color}>{rightName} →</text>);
    out.push(<text key={k()} x={X(W / 2)} y={yb + fs + 4} fontSize={fs} textAnchor="middle" fill={changed.has(wPath) ? MARK.changed : LAYER.sunpo.color}
      onClick={() => onEdit(wPath)} style={{ cursor: 'pointer' }}>壁の長さ {fmt(W)}</text>);
    // 幅が参照（建具・ユニット）の物は、その幅も下に出してタップで直せるようにする
    let row = 1;
    for (const it of e.items) {
      const p = refPath(it.w);
      if (!p) continue;
      const w = hv(S, it.w), x = xOf(hv(S, it.x), w);
      const y2 = yb + (fs + 6) * row + fs;
      out.push(<text key={k()} x={X(x + Math.min(w, W) / 2)} y={y2} fontSize={fs - 1} textAnchor="middle" fill={x + w > W + 0.5 ? MARK.ng : changed.has(p) ? MARK.changed : LAYER[it.layer].color}
        onClick={() => onEdit(p)} style={{ cursor: 'pointer' }}>{it.label} W{fmt(w)}{x + w > W + 0.5 ? `（${fmt(x + w - W)}はみ出す）` : ''}</text>);
      row++;
    }
  }

  const rows = e.items.filter((it) => refPath(it.w)).length;
  const H2 = Hh + rows * (fs + 6);
  // この面に出てくる建具・ユニット・器具の品番・仕様
  const specs: { n: string; items: string[] }[] = [];
  for (const it of e.items) for (const ref of [it.w, it.y1]) {
    if (typeof ref !== 'string') continue;
    const p = ref.split(':');
    const src = p[0] === 'd' ? S.doors[+p[1]] : p[0] === 'u' ? S.units[+p[1]] : undefined;
    if (src?.spec && !specs.some((x) => x.n === src.n)) specs.push({ n: src.n, items: src.spec });
  }
  if (elecHere.length) specs.push({ n: '電気（この面）', items: elecHere.map(({ el }) => `${el.n}　FL${fmt(el.h!)}${el.c ? `　回路${el.c}` : ''}${el.spec ? `　${el.spec}` : ''}`) });
  const gr = g.room[e.room];
  for (const f of S.fix) {
    const inRoom = f.room === e.room || (f.band && f.seg && (g.band[f.band]?.seg[f.seg]?.s.room ?? f.seg) === e.room);
    if (inRoom && f.spec && gr) specs.push({ n: f.n, items: f.spec });
  }
  return (
    <>
      <div ref={box} className="fig">
        <svg width={Wpx} height={H2} viewBox={`0 0 ${Wpx} ${H2}`} role="img" aria-label={`展開図 ${e.name}`}>
          <rect x={0} y={0} width={Wpx} height={H2} fill="#fff" />
          {out}
        </svg>
      </div>
      {specs.length && on('chuki') ? (
        <div className="specs">
          {specs.map((x) => (
            <div key={x.n}><b>{x.n}</b><ul>{x.items.map((t, j) => <li key={j}>{t}</li>)}</ul></div>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** 床断面：床構成を持つ部屋を並べる。SL→支持脚→層→FL。水回りは排水管と勾配 */
function FloorCut({ S, A, changed, visible, onEdit }: Props) {
  const [box, Wpx] = useWidth();
  const H = S.h;
  const fl = Number(H.fl);
  const on = (l: LayerId) => visible.has(l);
  const fs = Wpx < 520 ? 10 : 12;
  const ng = A.filter((a) => a.lv === 'ng').map((a) => a.t);
  // 床構成ごとに1列（同じ構成の部屋はまとめる）
  const cols: { key: string; rooms: string[]; wet: boolean }[] = [];
  for (const r of S.rooms) {
    if (!r.floor) continue;
    const c = cols.find((x) => x.key === r.floor);
    if (c) { c.rooms.push(r.n); c.wet ||= !!r.wet; } else cols.push({ key: r.floor, rooms: [r.n], wet: !!r.wet });
  }
  const topMM = 45, botMM = -fl - 40;          // FL基準（0＝FL、−fl＝SL）
  const sc = Math.min(2.4, 300 / (topMM - botMM));
  const Hh = 30 + (topMM - botMM) * sc + 40;
  const Y = (mm: number) => 30 + (topMM - mm) * sc;
  const colW = (Wpx - 20) / Math.max(1, cols.length);
  const out: React.ReactNode[] = [];
  let i = 0;
  const k = () => `c${i++}`;
  cols.forEach((c, ci) => {
    const x0 = 10 + ci * colW, w = colW - 24;
    const ft = S.floors[String(H[c.key])];
    const p = `h.${c.key}`;
    out.push(<text key={k()} x={x0} y={14} fontSize={fs} fill={changed.has(p) ? MARK.changed : LAYER.moji.color} onClick={() => onEdit(p)} style={{ cursor: 'pointer' }}>{c.rooms.join('・')}</text>);
    out.push(<text key={k()} x={x0} y={14 + fs + 2} fontSize={fs - 1} fill={LAYER.yuka.color} onClick={() => onEdit(p)} style={{ cursor: 'pointer' }}>{String(H[c.key])}　{ft?.n ?? ''}</text>);
    if (on('kutai')) out.push(<line key={k()} x1={x0} y1={Y(-fl) + 0} x2={x0 + w} y2={Y(-fl)} {...st('kutai')} />);
    if (!ft) return;
    const thick = floorThick(ft);
    const raised = ft.raised !== false;
    const base = raised ? -thick : -thick;     // 層の下端（FL基準）
    const legBad = ng.some((t) => t.startsWith(c.rooms[0]) && t.includes('置床'));
    if (raised && on('yuka')) {
      for (let px = 18; px < w; px += Math.max(40, w / 4)) {
        out.push(<rect key={k()} x={x0 + px - 3} y={Y(base)} width={6} height={Math.max(0, (base + fl) * sc)} {...st('yuka', legBad ? MARK.ng : undefined)} />);
      }
    }
    let z = base;
    for (const [nm, t] of ft.layers) {
      if (on('yuka')) out.push(<rect key={k()} x={x0} y={Y(z + t)} width={w} height={Math.max(0.5, t * sc)} {...st('yuka')} />);
      if (on('moji') && t * sc >= fs - 2) out.push(<text key={k()} x={x0 + 4} y={Y(z + t / 2) + 4} fontSize={fs - 1} fill={LAYER.yuka.color}>{nm} {fmt(t)}</text>);
      z += t;
    }
    if (!raised && on('moji')) out.push(<text key={k()} x={x0 + w / 2} y={Y((base - fl) / 2) + 4} fontSize={fs - 1} textAnchor="middle" fill={LAYER.kutai.color}>既存の床（直貼り）</text>);
    if (on('kijun')) out.push(<line key={k()} x1={x0 - 4} y1={Y(0)} x2={x0 + w + 4} y2={Y(0)} {...st('kijun')} />);
    out.push(<text key={k()} x={x0 + w} y={Y(0) - 4} fontSize={fs} textAnchor="end" fill={changed.has('h.fl') ? MARK.changed : LAYER.sunpo.color} onClick={() => onEdit('h.fl')} style={{ cursor: 'pointer' }}>FL＝SL+{fmt(fl)}</text>);
    if (raised) {
      out.push(<text key={k()} x={x0 + w / 2} y={Y((base - fl) / 2) + 4} fontSize={fs} textAnchor="middle" fill={legBad ? MARK.ng : LAYER.yuka.color}>脚{fmt(fl - thick)}</text>);
      out.push(<text key={k()} x={x0 + w / 2} y={Y(-fl) + fs + 6} fontSize={fs - 1} textAnchor="middle" fill={LAYER.sunpo.color} onClick={() => onEdit('h.legMin')} style={{ cursor: 'pointer' }}>床{fmt(thick)}／脚{fmt(Number(H.legMin))}〜{fmt(Number(H.legMax))}</text>);
    }
    if (c.wet && raised) {
      const bad = ng.some((t) => t.includes('排水'));
      const run = Number(H.drainRun), r = Number(H.drainOD) / 2;
      const drop = run > 0 ? run / Number(H.drainSlope) : 0;
      const yUp = -fl + r + 10 + drop, yDn = -fl + r + 10;
      const col = bad ? MARK.ng : LAYER.kigu.color;
      if (on('kigu')) {
        out.push(<line key={k()} x1={x0 + 10} y1={Y(yUp + r)} x2={x0 + w - 10} y2={Y(yDn + r)} {...st('kigu', col)} />);
        out.push(<line key={k()} x1={x0 + 10} y1={Y(yUp - r)} x2={x0 + w - 10} y2={Y(yDn - r)} {...st('kigu', col)} />);
      }
      out.push(<text key={k()} x={x0 + w / 2} y={Y(yUp + r) - 4} fontSize={fs - 1} textAnchor="middle" fill={col} onClick={() => onEdit('h.drainRun')} style={{ cursor: 'pointer' }}>
        {run > 0 ? `排水φ${fmt(Number(H.drainOD))} 1/${fmt(Number(H.drainSlope))} 横引${fmt(run)}` : '排水 横引き長さ未入力'}</text>);
    }
  });
  return (
    <div ref={box} className="fig">
      <svg width={Wpx} height={Hh} viewBox={`0 0 ${Wpx} ${Hh}`} role="img" aria-label="床断面">
        <rect x={0} y={0} width={Wpx} height={Hh} fill="#fff" />
        {out}
      </svg>
    </div>
  );
}
