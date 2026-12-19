import clsx from 'clsx';
import type { ReactNode } from 'react';
import s from './ui.module.css';

export interface ScreenHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  /** right-aligned actions (IconButtons, pills) */
  actions?: ReactNode;
  className?: string;
}

export function ScreenHeader({ eyebrow, title, subtitle, actions, className }: ScreenHeaderProps) {
  return (
    <header className={clsx(s.header, className)}>
      <div>
        {eyebrow && <div className={s.eyebrow}>{eyebrow}</div>}
        <h1 className={s.title}>{title}</h1>
        {subtitle && <p className={s.subtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={s.headerActions}>{actions}</div>}
    </header>
  );
}
