import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Focusable, type FocusableProps } from '@/os/focus';
import s from './ui.module.css';

export interface ButtonProps extends Omit<FocusableProps, 'as' | 'children'> {
  children?: ReactNode;
  icon?: LucideIcon;
  variant?: 'primary' | 'glass' | 'ghost' | 'danger';
  size?: 'md' | 'lg';
}

export function Button({ children, icon: Icon, variant = 'glass', size = 'md', className, ...rest }: ButtonProps) {
  return (
    <Focusable focusStyle="none" className={clsx(s.button, s['btn-' + variant], s['btn-' + size], className)} {...rest}>
      {Icon && <Icon size={size === 'lg' ? 24 : 20} strokeWidth={2} aria-hidden />}
      {children && <span>{children}</span>}
    </Focusable>
  );
}
