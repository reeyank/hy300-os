import clsx from 'clsx';
import type { ReactNode } from 'react';
import { Focusable } from '@/os/focus';
import { uiStyles } from '@/ui';
import type { WidgetProps } from './types';
import s from './widgets.module.css';

/**
 * The one widget shape: a label and a value, words only. Built to sit on the home Signal plane, but it reads the
 * --text-* variables, so it is just as right on black or inside a focused plate (the lamp plate is the focus).
 * An optional meta line (15 px, --text-3) carries quiet state such as "Offline, updated 2 hours ago".
 */
export function TextWidget({
  focusId,
  size,
  autoFocus,
  nav,
  label,
  value,
  meta,
  onSelect,
  onMenu,
  'aria-label': ariaLabel,
}: WidgetProps & {
  label: ReactNode;
  value: ReactNode;
  meta?: ReactNode;
  onSelect?: () => void;
  onMenu?: () => void;
  'aria-label'?: string;
}) {
  return (
    <Focusable
      focusId={focusId}
      autoFocus={autoFocus}
      nav={nav}
      focusStyle="none"
      className={clsx(uiStyles.plate, s.widget, s[size])}
      onSelect={onSelect}
      onMenu={onMenu}
      aria-label={ariaLabel}
    >
      <span className={s.label}>{label}</span>
      <span className={clsx(s.value, 'tabular')}>{value}</span>
      {meta && <span className={s.meta}>{meta}</span>}
    </Focusable>
  );
}
