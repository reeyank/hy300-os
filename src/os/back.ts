import { useEffect, useRef } from 'react';
import { useOs } from './store';

/** Return true when the handler consumed the BACK press. */
type BackHandler = () => boolean;
const stack: { fn: { current: BackHandler } }[] = [];

/**
 * Register a BACK handler while mounted (LIFO: newest first), e.g. closing an in-screen modal or leaving a sub-page.
 * Return false to let the press fall through to the global router (overlay → previous route → home).
 */
export function useBackHandler(handler: BackHandler, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const entry = { fn: ref };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [enabled]);
}

/** Called by the input layer for Escape / Backspace / remote BACK. */
export function handleBack(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].fn.current()) return true;
  }
  return useOs.getState().back();
}
