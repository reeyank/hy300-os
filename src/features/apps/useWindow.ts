import { type RefObject, useEffect, useMemo, useState } from 'react';

const OVERSCAN = 420;
const BAND = 120;

/**
 * Vertical windowing for the apps index: only blocks within the viewport plus OVERSCAN px are mounted, so long
 * app lists keep a lean DOM. The overscan always holds at least one row past the edge, so D-pad DOWN can
 * reach the next row and the focus engine scrolls it into view. Scroll position is tracked in BAND px steps.
 */
export function useWindow<B extends { h: number }>(ref: RefObject<HTMLElement | null>, blocks: B[], resetKey: unknown) {
  const [band, setBand] = useState(0);
  const [viewH, setViewH] = useState(600);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setViewH(el.clientHeight || 600);
    const onScroll = () => setBand(Math.floor(el.scrollTop / BAND));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref]);

  useEffect(() => setBand(0), [resetKey]);

  return useMemo(() => {
    const scrollTop = band * BAND;
    const lo = scrollTop - OVERSCAN;
    const hi = scrollTop + viewH + OVERSCAN + BAND;
    let y = 0;
    const visible: { block: B; top: number }[] = [];
    for (const block of blocks) {
      if (y + block.h >= lo && y <= hi) visible.push({ block, top: y });
      y += block.h;
    }
    return { visible, total: y };
  }, [band, viewH, blocks]);
}
