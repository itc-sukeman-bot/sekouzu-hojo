'use client';
/** 実測の入力シート（画面下に出る）。数値は数字キーボード、構成や開き勝手は選択肢 */
import { useEffect, useRef, useState } from 'react';
import { pathLabel, type Model } from '../lib/sz/model';
import { fmt } from '../lib/sz/checks';

interface Props {
  path: string;
  base: Model;                    // 図面どおり
  S: Model;                       // 実測を重ねた今の値
  current: number | string | null;
  plan: number | string | null;
  changed: boolean;
  readOnly: boolean;
  onSave: (v: number | string) => void;
  onReset: () => void;
  onClose: () => void;
}

function choices(path: string, S: Model): { v: string; l: string }[] | null {
  const p = path.split('.');
  if (p[0] === 'wt' || path === 'h.wcNorth') return Object.entries(S.walls).map(([k, w]) => ({ v: k, l: `${k}　${w.n}（${w.t}）` }));
  if (path === 'h.floorRoom' || path === 'h.floorWet') return Object.entries(S.floors).map(([k, f]) => ({ v: k, l: `${k}　${f.n}（${f.layers.reduce((a, l) => a + l[1], 0)}）` }));
  if (p[0] === 'adj') return S.chains[p[1] as keyof Model['chains']].segs.filter((s) => s.k === 'room').map((s) => ({ v: s.id, l: s.l }));
  if (p[0] === 'd' && p[2] === 'sw') return ['内開き', '外開き'].map((v) => ({ v, l: v }));
  if (p[0] === 'd' && (p[2] === 'hinge' || p[2] === 'swSide')) return ['左', '右'].map((v) => ({ v, l: v }));
  return null;
}

export default function EditSheet({ path, base, S, current, plan, changed, readOnly, onSave, onReset, onClose }: Props) {
  const opts = choices(path, S);
  const [val, setVal] = useState(current == null ? '' : String(current));
  const [err, setErr] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { setVal(current == null ? '' : String(current)); setErr(''); inp.current?.focus(); }, [path, current]);

  const ok = () => {
    if (opts) { onSave(val); return; }
    const n = Number(val.replace(/[,，]/g, ''));
    if (val.trim() === '' || !Number.isFinite(n)) { setErr('数字を入れてください'); return; }
    if (n < 0 || n > 20000) { setErr('0〜20000mmの範囲で入れてください'); return; }
    onSave(n);
  };
  const show = (v: number | string | null) => (v == null ? '—' : typeof v === 'number' ? fmt(v) : v);

  return (
    <div className="sheet" role="dialog" aria-label={`${pathLabel(base, path)} の実測`}>
      <div className="sheethead">
        <b>{pathLabel(base, path)}</b>
        <button className="x" onClick={onClose} aria-label="閉じる">×</button>
      </div>
      <div className="sheetrow">
        <span>図面 <b className="num">{show(plan)}</b></span>
        <span>いま <b className={'num' + (changed ? ' chg' : '')}>{show(current)}</b></span>
      </div>
      {readOnly ? (
        <p className="hint">共有で見ているので入力できません。</p>
      ) : (
        <>
          {opts ? (
            <select value={val} onChange={(e) => setVal(e.target.value)} aria-label="値">
              {opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          ) : (
            <input ref={inp} className="big num" inputMode="decimal" value={val} aria-label="実測（mm）"
              onChange={(e) => { setVal(e.target.value); setErr(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') ok(); }} />
          )}
          {err ? <div className="err">{err}</div> : null}
          <div className="sheetbtns">
            <button className="btn primary" onClick={ok}>確定</button>
            {changed ? <button className="btn" onClick={onReset}>図面どおりに戻す</button> : null}
          </div>
        </>
      )}
    </div>
  );
}
