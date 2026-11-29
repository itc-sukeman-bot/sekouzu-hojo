'use client';
/**
 * 図面の欄外：表題・寸法の決まり・凡例・建具表・仕上表。
 * 職人が図だけ見て読めるように、図に描いた記号の意味と、寸法がどこからどこまでかをここに書く。
 */
import { doorNo, hv, type BandsModel } from '../lib/sz/grid';
import { fmt } from '../lib/sz/checks';
import { LAYER, MARK } from '../lib/sz/layers';

const SIDE: Record<string, string> = { N: '北', S: '南', E: '東', W: '西' };

export function TitleBlock({ S, sheet }: { S: BandsModel; sheet: string }) {
  const dt = S.datum;
  return (
    <div className="tblock">
      <div className="tb1"><b>{S.project}</b><span>{sheet}</span><span>縮尺 画面合わせ（数字が正）</span><span>北が上</span><span>施工図補助 {new Date().toLocaleDateString('ja-JP')}</span></div>
      <div className="tb2">
        <b>寸法の決まり</b>　図の数字はすべて<b>仕上げ面〜仕上げ面（内寸）</b>。壁の厚みは「W45 t70」のように壁に書く。
        上と右の小さい数字は<b>基準墨からの累積</b>：{dt ? <>{dt.xName}、{dt.yName}</> : 'X0＝西端、Y0＝北端'}。墨は基準墨から追い出す（区間を足していかない）。
        <b>※仮</b>＝図面から読めず仮に置いた値（実測してから使う）。
      </div>
      <div className="legend">
        <span><svg width="22" height="10"><rect x="1" y="1" width="20" height="8" fill="url(#lgW)" stroke={LAYER.kabe.color} strokeWidth="0.7" /><defs><pattern id="lgW" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="3" stroke={LAYER.kabe.color} strokeWidth="0.4" /></pattern></defs></svg>新設の間仕切壁</span>
        <span><svg width="22" height="10"><rect x="1" y="1" width="20" height="8" fill="none" stroke={LAYER.kutai.color} strokeWidth="0.7" strokeDasharray="2 2" /></svg>既存躯体・PS（触らない）</span>
        <span><svg width="22" height="10"><rect x="1" y="1" width="20" height="8" fill="none" stroke={LAYER.kutai.color} strokeWidth="0.7" strokeDasharray="6 3" /></svg>梁・下がり天井（上にある）</span>
        <span><svg width="22" height="10"><line x1="1" y1="5" x2="21" y2="5" stroke={LAYER.kijun.color} strokeWidth="0.8" strokeDasharray="8 2 2 2" /></svg>基準墨</span>
        <span><svg width="20" height="12"><polygon points="16,6 6,1 6,11" fill="#333" /><circle cx="7" cy="6" r="5" fill="#fff" stroke="#333" strokeWidth="0.5" /></svg>展開図の記号（三角が見る向き）</span>
        <span><i style={{ background: MARK.changed }} />実測で変えた所</span>
        <span><i style={{ background: MARK.ng }} />NG</span>
      </div>
    </div>
  );
}

export function DoorTable({ S }: { S: BandsModel }) {
  const roomN = (id: string) => S.rooms.find((r) => r.id === id)?.n.replace(/（.*）/, '') ?? id;
  return (
    <table className="dt">
      <colgroup><col style={{ width: 34 }} /><col /><col style={{ width: '30%' }} /><col style={{ width: '34%' }} /></colgroup>
      <thead><tr><th>番号</th><th>種類・場所</th><th>寸法</th><th>向き・品番</th></tr></thead>
      <tbody>
        {S.doors.map((d, i) => {
          const kind = d.type === 'hinged' ? '開き戸' : d.type === 'sliding' ? '片引戸（上吊）' : '折戸';
          const wall = 'sep' in d.on ? '東西の壁' : '南北の壁';
          const dir = d.type === 'hinged' ? `吊元 ${d.hinge === 'start' ? ('sep' in d.on ? '西' : '北') : ('sep' in d.on ? '東' : '南')}・${SIDE[d.swing ?? 'S']}へ開く`
            : d.type === 'sliding' ? `${d.slideTo === 'start' ? ('sep' in d.on ? '西' : '北') : ('sep' in d.on ? '東' : '南')}へ引き込む・扉は${SIDE[d.swing ?? 'E']}側` : `${SIDE[d.swing ?? 'N']}へ折れる`;
          return (
            <tr key={i}>
              <td className="no">{doorNo(S, i)}</td>
              <td>{kind}<span className="sub">{roomN(d.rooms[0])}｜{roomN(d.rooms[1])}（{wall}）</span></td>
              <td className="num">W{fmt(d.W)}{d.unit ? '' : `×H${fmt(d.H)}`}<span className="sub">{d.eff ? `有効${fmt(d.eff)}` : ''}{d.unit ? 'UB付属' : `・壁厚${fmt(d.wallMin)}〜${fmt(d.wallMax)}`}</span></td>
              <td>{dir}<span className="sub">{d.spec?.[1] ?? d.spec?.[0] ?? ''}</span></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function FinishTable({ S }: { S: BandsModel }) {
  return (
    <table className="dt">
      <colgroup><col style={{ width: '20%' }} /><col style={{ width: '22%' }} /><col /><col style={{ width: '18%' }} /></colgroup>
      <thead><tr><th>部屋</th><th>床・巾木</th><th>壁・天井</th><th>天井高</th></tr></thead>
      <tbody>
        {S.rooms.map((r) => {
          const ft = r.floor ? S.floors[String(S.h[r.floor])] : undefined;
          const p = `h.${r.ch}`;
          return (
            <tr key={r.id}>
              <td>{r.n}</td>
              <td>{r.fin?.floor ?? ft?.n ?? '—'}<span className="sub">{r.fin?.base ?? ''}</span></td>
              <td>{r.fin?.wall ?? '—'}<span className="sub">天井 {r.fin?.ceil ?? '—'}</span></td>
              <td className="num">{r.fin?.floor?.startsWith('UB') ? 'UB' : `${r.noCeil ? '直天井 ' : ''}CH${fmt(hv(S, r.ch))}`}{!r.fin?.floor?.startsWith('UB') && S.tmp?.includes(p) ? '※仮' : ''}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
