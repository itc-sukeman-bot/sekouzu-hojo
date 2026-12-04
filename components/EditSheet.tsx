'use client';
/** 実測の入力シート（画面下に出る）。数値は数字キーボード、構成や開き勝手は選択肢 */
import { useEffect, useRef, useState } from 'react';

interface Props {
  path: string;
  label: string;
  options: { v: string; l: string }[] | null;   // 選択肢（壁構成・床構成など）。null なら数字
  current: string;                 // 表示用
  currentRaw: number | string | null;
  plan: string;
  changed: boolean;
  readOnly: boolean;
  /** 文字で入れる（図の文字・名前など） */
  text?: boolean;
  onSave: (v: number | string) => void;
  onReset: () => void;
  onClose: () => void;
}

export default function EditSheet({ path, label, options: opts, current, currentRaw, plan, changed, readOnly, text, onSave, onReset, onClose }: Props) {
  const [val, setVal] = useState(currentRaw == null ? '' : String(currentRaw));
  const [err, setErr] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { setVal(currentRaw == null ? '' : String(currentRaw)); setErr(''); inp.current?.focus(); }, [path, currentRaw]);

  const ok = () => {
    if (opts || text) { onSave(val.trim()); return; }
    const n = Number(val.replace(/[,，]/g, ''));
    if (val.trim() === '' || !Number.isFinite(n)) { setErr('数字を入れてください'); return; }
    if (n < 0 || n > 20000) { setErr('0〜20000mmの範囲で入れてください'); return; }
    onSave(n);
  };

  return (
    <div className="sheet" role="dialog" aria-label={`${label} の実測`}>
      <div className="sheethead">
        <b>{label}</b>
        <button className="x" onClick={onClose} aria-label="閉じる">×</button>
      </div>
      <div className="sheetrow">
        <span>図面 <b className="num">{plan}</b></span>
        <span>いま <b className={'num' + (changed ? ' chg' : '')}>{current}</b></span>
      </div>
      {readOnly ? (
        <p className="hint">共有で見ているので入力できません。</p>
      ) : (
        <>
          {opts ? (
            <select value={val} onChange={(e) => setVal(e.target.value)} aria-label="値">
              {opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          ) : text ? (
            <input ref={inp} className="big" value={val} aria-label="文字"
              onChange={(e) => { setVal(e.target.value); setErr(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') ok(); }} />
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
