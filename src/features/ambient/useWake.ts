import { useEffect, useRef } from 'react';
import { native, onNativeEvent } from '@/os/bridge';
import { useBackHandler } from '@/os/back';
import { useOs } from '@/os/store';

/**
 * Any key, click, remote BACK or real mouse movement leaves ambient and returns to the previous route.
 * Keys are swallowed in the capture phase so the waking press never also moves focus, opens quick settings,
 * or "clicks" something on the screen underneath.
 */
export function useWake() {
  const done = useRef(false);

  const wake = () => {
    if (done.current) return;
    const s = useOs.getState();
    if (s.route.id !== 'ambient') return;
    done.current = true;
    s.setRuntime({ lastInputAt: Date.now() });
    if (!s.back()) s.navigate('home', {}, { reset: true });
  };
  const wakeRef = useRef(wake);
  wakeRef.current = wake;

  useBackHandler(() => {
    wakeRef.current();
    return true;
  });

  useEffect(() => {
    const armedAt = performance.now();
    let travel = 0;
    let lastX = -1;
    let lastY = -1;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat || performance.now() - armedAt < 250) return;
      document.documentElement.dataset.pointer = 'hidden';
      swallowKeyUp(e.key);
      wakeRef.current();
    };
    const onPointer = (e: PointerEvent) => {
      e.preventDefault();
      wakeRef.current();
    };
    // Air-mice and trackpads jitter: wake only on deliberate movement, never in the first second.
    const onMove = (e: MouseEvent) => {
      if (lastX >= 0) travel += Math.abs(e.clientX - lastX) + Math.abs(e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
      if (travel > 48 && performance.now() - armedAt > 1000) wakeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('mousemove', onMove, { passive: true });
    const offKey = onNativeEvent('key', () => wakeRef.current());
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('mousemove', onMove);
      offKey();
    };
  }, []);
}

/** The waking key's keyup lands on the restored screen (Space activates buttons on keyup): eat it. */
function swallowKeyUp(key: string) {
  const eat = (e: KeyboardEvent) => {
    if (e.key !== key) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    off();
  };
  const off = () => {
    window.removeEventListener('keyup', eat, true);
    clearTimeout(t);
  };
  const t = setTimeout(off, 2000);
  window.addEventListener('keyup', eat, true);
}

/** Hold FLAG_KEEP_SCREEN_ON only while ambient is on screen and the launcher is in front. */
export function useKeepScreenOn() {
  const active = useOs((s) => s.pageActive);
  useEffect(() => {
    if (!active) return;
    void native.setKeepScreenOn(true);
    return () => void native.setKeepScreenOn(false);
  }, [active]);
}
