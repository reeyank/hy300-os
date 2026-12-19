import { useEffect, useRef } from 'react';
import { native, onNativeEvent } from './bridge';
import { useOs, type PerfTier } from './store';

/**
 * Performance guardrails.
 *  - perfTier 'low' on the projector (1 GB RAM, 4x A53, Mali-G31): no backdrop blur, ≤20 fps ambient canvas,
 *    fewer layers. 'high' only on dev machines. Forced via settings.perf or ?perf=low|high.
 *  - reducedMotion from settings.reduceMotion ('system' follows prefers-reduced-motion).
 *  - pageActive false when hidden / app paused (Netflix in front) — every loop must stop.
 * Writes html[data-perf], html[data-motion] so CSS can adapt without JS.
 */
export async function installPerf() {
  const q = new URLSearchParams(location.search);
  const forced = q.get('perf') as PerfTier | null;
  const info = await native.getInfo();
  const nav = navigator as Navigator & { deviceMemory?: number };
  const weak =
    (info?.totalRamBytes ?? 8e9) < 3e9 || (nav.deviceMemory ?? 8) <= 2 || (navigator.hardwareConcurrency ?? 8) <= 4 || native.isNative;

  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;

  const apply = () => {
    const { settings } = useOs.getState();
    const tier: PerfTier = forced ?? (settings.perf === 'auto' ? (weak ? 'low' : 'high') : settings.perf);
    const motionQ = q.get('motion');
    const reduced = motionQ ? motionQ === 'reduced' : settings.reduceMotion === 'on' || (settings.reduceMotion === 'system' && mq.matches);
    root.dataset.perf = tier;
    root.dataset.motion = reduced ? 'reduced' : 'full';
    const s = useOs.getState();
    if (s.perfTier !== tier || s.reducedMotion !== reduced) s.setRuntime({ perfTier: tier, reducedMotion: reduced });
  };
  apply();
  mq.addEventListener?.('change', apply);
  useOs.subscribe((s, p) => {
    if (s.settings.perf !== p.settings.perf || s.settings.reduceMotion !== p.settings.reduceMotion) apply();
  });

  const setActive = (v: boolean) => useOs.getState().setRuntime({ pageActive: v });
  onNativeEvent('pause', () => setActive(false));
  onNativeEvent('resume', () => setActive(true));
}

/** Cap canvas backing-store resolution. The ambient canvas should render tiny and let CSS upscale it. */
export function capDpr(max = 1) {
  return Math.min(window.devicePixelRatio || 1, max);
}

/**
 * rAF loop throttled to `fps`, automatically paused when the page is inactive or reduced motion is on
 * (then it renders a single frame). `cb` receives elapsed seconds since start.
 */
export function useFrameLoop(cb: (t: number, dt: number) => void, fps = 30, enabled = true) {
  const pageActive = useOs((s) => s.pageActive);
  const reduced = useOs((s) => s.reducedMotion);
  const cbRef = useRef(cb);
  cbRef.current = cb;
  useEffect(() => {
    if (!enabled) return;
    const start = performance.now();
    if (!pageActive || reduced) {
      cbRef.current(reduced ? 8 : (performance.now() - start) / 1000, 0);
      return;
    }
    let raf = 0;
    let last = 0;
    const step = 1000 / fps;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < step - 1) return;
      const dt = last ? (now - last) / 1000 : 0;
      last = now;
      cbRef.current((now - start) / 1000, dt);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pageActive, reduced, fps, enabled]);
}

export const usePerfTier = () => useOs((s) => s.perfTier);
export const useReducedMotion = () => useOs((s) => s.reducedMotion);
export const usePageActive = () => useOs((s) => s.pageActive);
