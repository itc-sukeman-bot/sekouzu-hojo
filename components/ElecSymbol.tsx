/**
 * 電気の記号（すけまん指定 2026-11-29：電灯コンセント図の「記号凡例表」にならう）。
 *   コンセント：円の壁側半分を塗り、反対側に刃の線2本（E・2E・WP を添える）
 *   エアコン用：二重円の中にコンセント   片切：●（3路・4路は数字を添える、連は●を並べる）
 *   ダウンライト：○に DL   引掛シーリング：○に（ ）   LED埋込：下半分を塗った○
 *   TEL・LAN：壁側を塗った○に●   TV：壁側を塗った○に○   リモコン：壁側を塗った○に R（給・浴乾）
 *   分電盤：長方形に斜めの塗り   インターホン親機：壁側を塗った○に t   火災警報器：□に S（煙式）／○に H（熱式）
 * 形は「壁が下」で描いて、壁の向きに回す。文字は回さない。
 */
import type { ReactNode } from 'react';
import type { BElec } from '../lib/sz/grid';

const ROT: Record<string, number> = { S: 0, N: 180, E: -90, W: 90, C: 0 };

export function elecSymbol(e: Pick<BElec, 'k' | 'cnt' | 'way' | 'lt' | 'sub'> & { side: BElec['side'] }, cx: number, cy: number, color: string, key: () => string, r = 5): ReactNode[] {
  const out: ReactNode[] = [];
  const sw = { stroke: color, strokeWidth: 0.8, fill: 'none', vectorEffect: 'non-scaling-stroke' as const };
  const g = (children: ReactNode[]) => out.push(<g key={key()} transform={`translate(${cx} ${cy}) rotate(${ROT[e.side] ?? 0})`}>{children}</g>);
  const half = <path key="h" d={`M${-r} 0 A${r} ${r} 0 0 0 ${r} 0 Z`} fill={color} stroke="none" />;
  const ring = <circle key="c" cx={0} cy={0} r={r} {...sw} fill="#fff" />;
  const txt = (s: string, x: number, y: number, size = r * 1.1, anchor: 'start' | 'middle' | 'end' = 'middle', fill = color) =>
    out.push(<text key={key()} x={cx + x} y={cy + y} fontSize={size} textAnchor={anchor} fill={fill} fontWeight={600} style={{ pointerEvents: 'none' }}>{s}</text>);
  switch (e.k) {
    case 'outlet': case 'outletE': case 'outlet200': case 'outletWP':
      g([ring, half, <line key="a" x1={-r * 0.32} y1={-r * 0.85} x2={-r * 0.32} y2={0} {...sw} />, <line key="b" x1={r * 0.32} y1={-r * 0.85} x2={r * 0.32} y2={0} {...sw} />]);
      break;
    case 'outletAC':
      g([<circle key="o" cx={0} cy={0} r={r * 1.25} {...sw} fill="#fff" />, <circle key="i" cx={0} cy={0} r={r * 0.85} {...sw} />,
        <path key="h" d={`M${-r * 0.85} 0 A${r * 0.85} ${r * 0.85} 0 0 0 ${r * 0.85} 0 Z`} fill={color} />,
        <line key="a" x1={-r * 0.28} y1={-r * 0.75} x2={-r * 0.28} y2={0} {...sw} />, <line key="b" x1={r * 0.28} y1={-r * 0.75} x2={r * 0.28} y2={0} {...sw} />]);
      break;
    case 'switch': {
      const n = Math.max(1, e.cnt ?? 1);
      for (let i = 0; i < n; i++) {
        const d = (i - (n - 1) / 2) * r * 1.3;
        const [dx, dy] = e.side === 'N' || e.side === 'S' ? [d, 0] : [0, d];
        out.push(<circle key={key()} cx={cx + dx} cy={cy + dy} r={r * 0.55} fill={color} />);
      }
      if (e.way) {
        const hz = e.side === 'N' || e.side === 'S';
        if (e.side === 'E') txt(String(e.way), -r * 1.1, (n - 1) * r * 0.65 + r * 1.1, r * 1.1, 'end');
        else txt(String(e.way), r * 0.9 + (hz ? (n - 1) * r * 0.65 : 0), (hz ? 0 : (n - 1) * r * 0.65) + r * 1.1, r * 1.1, 'start');
      }
      break;
    }
    case 'light':
      if (e.lt === 'CL') {
        out.push(<circle key={key()} cx={cx} cy={cy} r={r * 1.2} {...sw} fill="#fff" />);
        out.push(<path key={key()} d={`M${cx - r * 0.45} ${cy - r * 0.35}v${r * 0.7}M${cx + r * 0.45} ${cy - r * 0.35}v${r * 0.7}`} {...sw} />);
      } else if (e.lt === 'LED') {
        out.push(<circle key={key()} cx={cx} cy={cy} r={r * 1.1} {...sw} fill="#fff" />);
        out.push(<path key={key()} d={`M${cx - r * 1.1} ${cy} A${r * 1.1} ${r * 1.1} 0 0 0 ${cx + r * 1.1} ${cy} Z`} fill={color} />);
      } else {
        out.push(<circle key={key()} cx={cx} cy={cy} r={r * 1.2} {...sw} fill="#fff" />);
        txt('DL', 0, r * 0.4, r * 0.95);
      }
      break;
    case 'tv':
      g([ring, half, <circle key="t" cx={0} cy={0} r={r * 0.45} {...sw} fill="#fff" />]);
      break;
    case 'lan': case 'tel':
      g([ring, half, <circle key="t" cx={0} cy={0} r={r * 0.42} fill={color} stroke="#fff" strokeWidth={0.6} />]);
      break;
    case 'ctrl': case 'intercom':
      g([ring, half]);
      txt(e.k === 'intercom' ? 't' : 'R', 0, -r * 0.12, r * 0.95);
      break;
    case 'panel':
      g([<rect key="r" x={-r * 1.6} y={-r * 0.5} width={r * 3.2} height={r} {...sw} fill="#fff" />, <path key="p" d={`M${-r * 1.6} ${r * 0.5}L${r * 1.6} ${-r * 0.5}L${r * 1.6} ${r * 0.5}Z`} fill={color} />]);
      break;
    case 'smoke':
      if (e.sub === 'H') { out.push(<circle key={key()} cx={cx} cy={cy} r={r} {...sw} fill="#fff" />); txt('H', 0, r * 0.4, r * 1.1); }
      else { out.push(<rect key={key()} x={cx - r} y={cy - r} width={r * 2} height={r * 2} {...sw} fill="#fff" />); txt('S', 0, r * 0.4, r * 1.1); }
      break;
    case 'fan':
      out.push(<circle key={key()} cx={cx} cy={cy} r={r * 1.1} {...sw} fill="#fff" />, <circle key={key()} cx={cx} cy={cy} r={r * 0.35} {...sw} />);
      for (const a of [0, 90, 180, 270]) out.push(<path key={key()} d={`M${cx} ${cy}q${r * 0.5} ${-r * 0.2} ${r * 0.9} ${r * 0.1}`} transform={`rotate(${a} ${cx} ${cy})`} {...sw} />);
      break;
    case 'ac':
      break;   // 本体は呼ぶ側で大きさどおりに描く
    case 'rail':
      break;
  }
  return out;
}

/** 記号の横に添える文字（E・2E・WP・給・浴乾 など） */
export function elecSuffix(e: Pick<BElec, 'k' | 'cnt' | 'sub'>): string {
  const n = e.cnt ?? 2;
  switch (e.k) {
    case 'outletE': return n >= 2 ? '2E' : 'E';
    case 'outletWP': return 'WP';
    case 'outlet200': return '200V';
    case 'outlet': return n === 1 ? '1' : n > 2 ? String(n) : '';
    case 'ctrl': return e.sub ?? '';
    default: return '';
  }
}
