import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

/**
 * Renders children directly in the 1280x720 stage, above the screen layer and the dock
 * (in-screen sheets would otherwise sit under the dock's stacking context).
 */
export function StagePortal({ children }: { children: ReactNode }) {
  const stage = typeof document !== 'undefined' ? document.getElementById('stage') : null;
  return stage ? createPortal(children, stage) : <>{children}</>;
}
