import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react';
import { focusElement, focusFirst, popScope, pushScope } from './engine';

export interface FocusScopeProps {
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** focus first/autofocus item on mount (default true) */
  autoFocus?: boolean;
  /** return focus to the previously focused element on unmount (default true) */
  restoreFocus?: boolean;
}

/** Traps D-pad focus inside (modals, sheets, overlays). Nested scopes stack; newest wins. */
export function FocusScope({ children, className, style, autoFocus = true, restoreFocus = true }: FocusScopeProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    pushScope(el);
    if (autoFocus) requestAnimationFrame(() => focusFirst(el));
    return () => {
      popScope(el);
      if (restoreFocus && previous && document.contains(previous)) focusElement(previous);
    };
  }, [autoFocus, restoreFocus]);
  return (
    <div ref={ref} className={className} style={style} data-focus-scope="">
      {children}
    </div>
  );
}
