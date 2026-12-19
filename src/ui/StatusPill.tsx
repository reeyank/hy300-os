import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import s from './ui.module.css';

export interface StatusPillProps {
  icon?: LucideIcon;
  children?: ReactNode;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'accent';
  className?: string;
}

/** Non-interactive status chip (Wi-Fi, casting, storage). */
export function StatusPill({ icon: Icon, children, tone = 'neutral', className }: StatusPillProps) {
  return (
    <span className={clsx(s.pill, s['pill-' + tone], className)}>
      {Icon && <Icon size={16} strokeWidth={2.2} aria-hidden />}
      {children && <span>{children}</span>}
    </span>
  );
}
