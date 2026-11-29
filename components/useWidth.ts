'use client';
import { useLayoutEffect, useRef, useState } from 'react';

/** 入れ物の幅を測る。最初に1回測ってから、変わるたびに測り直す */
export function useWidth(initial = 360) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || initial);
    const ro = new ResizeObserver(() => setW(el.clientWidth || initial));
    ro.observe(el);
    return () => ro.disconnect();
  }, [initial]);
  return [ref, w] as const;
}
