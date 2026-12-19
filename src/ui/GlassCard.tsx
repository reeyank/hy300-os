import clsx from 'clsx';
import type { CSSProperties, ReactNode, Ref } from 'react';
import { Focusable, type FocusableProps } from '@/os/focus';
import s from './ui.module.css';

export interface GlassCardProps {
  children?: ReactNode;
  /** visual weight: default glass, raised (stronger fill), accent (theme tinted), solid (opaque, for busy backgrounds) */
  tone?: 'default' | 'raised' | 'accent' | 'solid';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  radius?: 'md' | 'lg' | 'xl';
  /** when set, the card is a focus target */
  onSelect?: () => void;
  focusable?: boolean;
  focusId?: string;
  focusStyle?: FocusableProps['focusStyle'];
  autoFocus?: boolean;
  nav?: FocusableProps['nav'];
  className?: string;
  style?: CSSProperties;
  ref?: Ref<HTMLElement>;
  'aria-label'?: string;
}

export function GlassCard({
  children,
  tone = 'default',
  padding = 'md',
  radius = 'lg',
  onSelect,
  focusable,
  focusId,
  focusStyle = 'lift',
  autoFocus,
  nav,
  className,
  style,
  ref,
  ...aria
}: GlassCardProps) {
  const cls = clsx(s.glass, s['tone-' + tone], s['pad-' + padding], s['radius-' + radius], className);
  if (focusable || onSelect) {
    return (
      <Focusable as="div" className={cls} style={style} onSelect={onSelect} focusId={focusId} focusStyle={focusStyle} autoFocus={autoFocus} nav={nav} ref={ref} {...aria}>
        {children}
      </Focusable>
    );
  }
  return (
    <div className={cls} style={style} ref={ref as Ref<HTMLDivElement>} {...aria}>
      {children}
    </div>
  );
}
