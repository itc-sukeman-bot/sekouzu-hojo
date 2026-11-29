'use client';
/**
 * 内寸計画。計画は内寸（仕上げ面〜仕上げ面）で立てる。
 * 解体前：図面の芯々 − 芯→仕上げ（仮150〜200）で見込む。
 * 解体後：躯体内法 − 仕上げ代（躯体面→仕上げ面）が使える内寸。足りなければ削る順に削り、採用すると図面に入る。
 */
import { planLines, priName, type BandsModel, type PlanLine, type PlanStep } from '../lib/sz/grid';
import { fmt } from '../lib/sz/checks';

interface Props {
  S: BandsModel; changed: Set<string>; readOnly: boolean;
  onEdit: (path: string) => void;
  onApply: (steps: PlanStep[]) => void;
}

const sgn = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

function statusOf(L: PlanLine): [string, string] {
  if (L.status === 'ok') return ['ok', `計画どおり入る（余り${fmt(L.diff!)}）${L.basis === 'core' ? '※芯々からの見込み' : ''}`];
  if (L.status === 'cut') return ['wa', `${fmt(-L.diff!)}足りない → 削れば入る${L.basis === 'core' ? '※見込み' : ''}`];
  if (L.status === 'fail') return ['ng', `削っても入らない（最小でも${fmt(L.minSum)}）`];
  if (L.steps.length) return ['wa', '図面の中で最小に届かない所がある'];
  return ['', '解体後に躯体内法を入れる'];
}

export default function PlanLines({ S, changed, readOnly, onEdit, onApply }: Props) {
  const lines = planLines(S);
  const tmp = new Set(S.tmp ?? []);
  const cell = (path: string, v: number | null, label: string) => (
    <button className={'pin' + (changed.has(path) ? ' chg' : '') + (v == null ? ' none' : '')} onClick={() => onEdit(path)}>
      <span>{label}</span><b className="num">{v == null ? '未' : fmt(v)}{v != null && tmp.has(path) ? '※仮' : ''}</b>
    </button>
  );
  return (
    <div className="plan">
      <p className="hint">計画は内寸で立てる。解体後に躯体内法（躯体面〜躯体面）を測って入れると、入るか・どこを削るかが出ます。削る順：{[1, 2, 3, 4, 5, 6, 7].map(priName).join('→')}（UB・器具・建具の最小は削らない）。</p>
      {lines.map((L) => {
        const [cls, txt] = statusOf(L);
        const ends = L.axis === 'y' ? ['北', '南'] : ['西', '東'];
        const noMin = L.items.filter((x) => x.kind === 'room' && x.min === 0).map((x) => x.label);
        return (
          <section key={L.id} className="pl">
            <div className="plh"><b>{L.name}</b><span className={'st ' + cls}>{txt}</span></div>
            <div className="pins">
              {cell(`k.${L.id}.core`, L.core, '図面の芯々')}
              {cell(`k.${L.id}.kutai`, L.kutai, '解体後 躯体内法')}
              {cell(`k.${L.id}.finA`, L.finA, `仕上げ代 ${ends[0]}`)}
              {cell(`k.${L.id}.finB`, L.finB, `仕上げ代 ${ends[1]}`)}
            </div>
            <div className="plth num">
              躯体内法 <b>{fmt(L.needKutai)}</b>以上→計画どおり／
              {noMin.length ? <>削れる下限は未定（最小なし：{noMin.join('・')}）</> : <><b>{fmt(L.minKutai)}</b>以上→削れば入る／未満→計画を変える</>}
              {L.est ? <>　見込み内寸 {fmt(L.est[0])}〜{fmt(L.est[1])}（芯→仕上げ{fmt(L.off[0])}〜{fmt(L.off[1])}）</> : null}
              {L.avail != null ? <>　使える内寸 <b>{fmt(L.avail)}</b></> : null}
            </div>
            <table className="pt">
              <colgroup><col /><col style={{ width: 66 }} /><col style={{ width: 52 }} /><col style={{ width: 46 }} /><col style={{ width: 62 }} /></colgroup>
              <thead><tr><th>区間</th><th className="r">計画</th><th className="r">最小</th><th className="r">削れる</th><th>順</th></tr></thead>
              <tbody>
                {L.items.map((x) => {
                  const short = x.min - x.now > 0.5;
                  return (
                    <tr key={x.path} className={x.kind === 'fix' ? 'fixed' : ''} onClick={() => onEdit(x.path)}>
                      <td><span className="lb">{x.label}</span><span className="why">{x.why}</span></td>
                      <td className={'r num' + (changed.has(x.path) ? ' chg' : '')}>{fmt(x.now)}{tmp.has(x.path) ? '※仮' : ''}</td>
                      <td className="r num">{x.kind === 'room' && x.min === 0 ? '—' : fmt(x.min)}</td>
                      <td className={'r num' + (short ? ' bad' : '')}>{short ? sgn(x.now - x.min) : x.kind === 'fix' || x.pri >= 9 ? '—' : fmt(x.now - x.min)}</td>
                      <td className="pri">{x.kind === 'fix' ? '躯体' : priName(x.pri)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td>計（内寸）</td><td className="r num">{fmt(L.plan)}</td><td className="r num">{noMin.length ? '—' : fmt(L.minSum)}</td><td /><td /></tr></tfoot>
            </table>
            {L.steps.length ? (
              <div className="steps">
                <b>{L.basis === 'none' ? '図面の直し（合計はそのまま）' : '割付案'}</b>
                <ol>{L.steps.map((s) => <li key={s.path}>{s.label} <span className="num">{typeof s.to === 'number' ? `${fmt(s.to + s.take)}→${fmt(s.to)}（${sgn(-s.take)}）` : `→${s.to}（${sgn(-s.take)}）`}</span></li>)}</ol>
                {L.status === 'fail' ? <p className="fix">削っても入らない。器具・ユニットを小さいものに変えるなど、計画を変えて元請と打合せ。</p> : null}
                {!readOnly && L.status !== 'fail' ? <button className="mini" onClick={() => { if (confirm('この割付で図面の寸法を書き換えます（元に戻すで1件ずつ戻せます）')) onApply(L.steps); }}>この割付で図面を直す</button> : null}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
