import { type CSSProperties, type KeyboardEvent, type ReactNode, type Ref, createElement } from 'react';

export interface FocusableProps {
  /** element to render; default 'button' (Enter/click handled natively) */
  as?: 'button' | 'div' | 'li' | 'a' | 'article' | 'section';
  /** stable id used for focus restore, zone memory and explicit nav (data-nav-*) */
  focusId?: string;
  onSelect?: () => void;
  /** long-press OK / context menu (keyboard: 'm', remote MENU) */
  onMenu?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  disabled?: boolean;
  /** built-in focus visual: ring (default), lift (ring + raise), none (component styles :focus itself) */
  focusStyle?: 'ring' | 'lift' | 'none';
  /** explicit neighbours by focusId; 'none' blocks movement in that direction */
  nav?: Partial<Record<'up' | 'down' | 'left' | 'right', string>>;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
  'aria-label'?: string;
  'aria-pressed'?: boolean;
  'aria-checked'?: boolean;
  role?: string;
  title?: string;
}

/**
 * The single primitive for anything the remote can land on. Mouse hover focuses (pointer mode), click/Enter selects.
 * Keep focusable surfaces at least 44x44 px (720p canvas).
 */
export function Focusable({
  as = 'button',
  focusId,
  onSelect,
  onMenu,
  onFocus,
  onBlur,
  autoFocus,
  disabled,
  focusStyle = 'ring',
  nav,
  className,
  style,
  children,
  ref,
  ...aria
}: FocusableProps) {
  const isButton = as === 'button';
  const props: Record<string, unknown> = {
    ref,
    className,
    style,
    tabIndex: disabled ? -1 : 0,
    'data-focusable': '',
    'data-focus-id': focusId,
    'data-focus-style': focusStyle,
    'data-autofocus': autoFocus ? '' : undefined,
    'data-disabled': disabled ? 'true' : undefined,
    'data-nav-up': nav?.up,
    'data-nav-down': nav?.down,
    'data-nav-left': nav?.left,
    'data-nav-right': nav?.right,
    'aria-disabled': disabled || undefined,
    type: isButton ? 'button' : undefined,
    onClick: disabled ? undefined : onSelect,
    onFocus,
    onBlur,
    onMouseEnter: (e: { currentTarget: HTMLElement }) => {
      if (!disabled && document.documentElement.dataset.pointer !== 'hidden') e.currentTarget.focus({ preventScroll: true });
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (disabled) return;
      if (!isButton && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onSelect?.();
      } else if (onMenu && (e.key === 'ContextMenu' || e.key === 'm')) {
        e.preventDefault();
        onMenu();
      }
    },
    onContextMenu: onMenu
      ? (e: { preventDefault: () => void }) => {
          e.preventDefault();
          onMenu();
        }
      : undefined,
    ...aria,
  };
  return createElement(as, props, children);
}
