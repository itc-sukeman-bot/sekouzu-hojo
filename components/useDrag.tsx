'use client';
/**
 * 編集モードの「つまんで動かす」。図の上の線・器具を指やマウスでずらし、離したら保存する。
 *   - 動かしている間は onPreview で図に反映（保存はしない）
 *   - 離したら onCommit（値が変わった path だけ）
 *   - ほとんど動かさずに離したら onTap（今までどおり数字を打つシート）
 *   - step mm 刻みで吸着。axis 'auto' は最初に大きく動いた向きに固定する
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type Val = number | string;
export interface DragSpec {
  paths: string[];
  /** ずらした量（mm、右・下が＋。展開図は呼ぶ側で上を＋に直す）から新しい値 */
  calc: (dx: number, dy: number) => Val[];
  /** 動かしている間に出す文字 */
  label: (v: Val[]) => string;
  axis?: 'x' | 'y' | 'xy' | 'auto';
  tap?: string;
  /** ちょんと押したとき（tap より優先） */
  onTap?: () => void;
  /** そろえ先：この量だけずらすと何かにそろう（近づくと吸い付く） */
  snapX?: { d: number; name: string }[];
  snapY?: { d: number; name: string }[];
}
export interface DragOut { onPreview: (ov: Record<string, Val> | null) => void; onCommit: (ov: Record<string, Val | null>) => void; onTap: (path: string) => void }

export function useDrag(scale: number | (() => number), step: number, out: DragOut, yUp = false) {
  const cur = useRef<{ spec: DragSpec; x0: number; y0: number; axis: 'x' | 'y' | 'xy' | null; last: Val[] | null; moved: boolean } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; t: string } | null>(null);
  const outRef = useRef(out);
  useEffect(() => { outRef.current = out; });

  const move = useCallback((ev: PointerEvent) => {
    const c = cur.current;
    if (!c) return;
    let dxp = ev.clientX - c.x0, dyp = ev.clientY - c.y0;
    if (!c.moved && Math.hypot(dxp, dyp) < 5) return;
    c.moved = true;
    if (!c.axis) {
      const a = c.spec.axis ?? 'auto';
      c.axis = a === 'auto' ? (Math.abs(dxp) >= Math.abs(dyp) ? 'x' : 'y') : a;
    }
    if (c.axis === 'x') dyp = 0;
    if (c.axis === 'y') dxp = 0;
    const sc = typeof scale === 'function' ? scale() : scale;
    const snap = (v: number) => Math.round(v / step) * step;
    const rx = dxp / sc, ry = (yUp ? -dyp : dyp) / sc;
    const tol = 10 / sc;   // 指で10px以内に来たらそろえ先に吸い付く
    const near = (r: number, list?: { d: number; name: string }[]) => (list ?? []).filter((t) => Math.abs(t.d - r) < tol).sort((a, b) => Math.abs(a.d - r) - Math.abs(b.d - r))[0];
    const sx = c.axis !== 'y' ? near(rx, c.spec.snapX) : undefined, sy = c.axis !== 'x' ? near(ry, c.spec.snapY) : undefined;
    const dx = sx ? sx.d : snap(rx), dy = sy ? sy.d : snap(ry);
    const vals = c.spec.calc(dx, dy);
    c.last = vals;
    outRef.current.onPreview(Object.fromEntries(c.spec.paths.map((p, i) => [p, vals[i]])));
    const al = [sx?.name, sy?.name].filter(Boolean).join('・');
    setTip({ x: ev.clientX, y: ev.clientY, t: c.spec.label(vals) + (al ? `　⇔ ${al}にそろえ` : '') });
    ev.preventDefault();
  }, [scale, step, yUp]);

  const up = useCallback(() => {
    const c = cur.current;
    cur.current = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    setTip(null);
    if (!c) return;
    if (!c.moved || !c.last) {
      outRef.current.onPreview(null);
      if (c.spec.onTap) c.spec.onTap();
      else if (c.spec.tap) outRef.current.onTap(c.spec.tap);
      return;
    }
    outRef.current.onCommit(Object.fromEntries(c.spec.paths.map((p, i) => [p, c.last![i]])));
  }, [move]);

  const start = useCallback((ev: React.PointerEvent, spec: DragSpec) => {
    ev.stopPropagation();
    ev.preventDefault();
    cur.current = { spec, x0: ev.clientX, y0: ev.clientY, axis: null, last: null, moved: false };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, [move, up]);

  useEffect(() => () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); }, [move, up]);
  return { start, tip };
}

/** 動かしている値を指のそばに出す（画面に固定） */
export function DragTip({ tip }: { tip: { x: number; y: number; t: string } | null }) {
  if (!tip) return null;
  return <div className="dragtip" style={{ left: tip.x, top: tip.y - 44 }}>{tip.t}</div>;
}
