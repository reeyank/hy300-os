import clsx from 'clsx';
import type { CSSProperties, ReactNode } from 'react';
import s from './ui.module.css';

export interface PlaneProps {
  /** signal = the projector's voice (time, status, projector controls); ash = a barely-lit field */
  tone?: 'signal' | 'ash';
  as?: 'div' | 'section' | 'aside';
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  'aria-label'?: string;
}

/**
 * A large flat field of color that bleeds off the stage edge (home's left plane, side panels).
 * Not a card: no radius, no border, no shadow. Text variables inside switch to the plane's inks.
 */
export function Plane({ tone = 'signal', as = 'div', className, style, children, ...aria }: PlaneProps) {
  const Tag = as;
  return (
    <Tag className={clsx(s.plane, tone === 'ash' && s['plane-ash'], className)} style={style} {...aria}>
      {children}
    </Tag>
  );
}
