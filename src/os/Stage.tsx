import { type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import { useOs } from './store';
import { setStageRoot, setStageScale } from './focus/engine';
import s from './shell.module.css';

export const STAGE_W = 1280;
export const STAGE_H = 720;

/**
 * Fixed 1280x720 design canvas scaled to the viewport (letterboxed), minus the user's overscan inset.
 * On the HY300 Pro (1280x720 viewport) scale is exactly 1 and no transform is applied.
 */
export function Stage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const overscan = useOs((st) => st.settings.overscan);

  useLayoutEffect(() => {
    const el = ref.current!;
    setStageRoot(el);
    const fit = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scale = Math.min(vw / STAGE_W, vh / STAGE_H) * (1 - 2 * overscan);
      const x = (vw - STAGE_W * scale) / 2;
      const y = (vh - STAGE_H * scale) / 2;
      setStageScale(scale);
      el.style.transform = Math.abs(scale - 1) < 0.001 && x === 0 && y === 0 ? '' : `translate(${x}px, ${y}px) scale(${scale})`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [overscan]);

  useEffect(() => () => setStageRoot(null), []);

  return (
    <div ref={ref} className={s.stage} id="stage">
      {children}
    </div>
  );
}
