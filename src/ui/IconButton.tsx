import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { Focusable, type FocusableProps } from '@/os/focus';
import s from './ui.module.css';

export interface IconButtonProps extends Omit<FocusableProps, 'as' | 'children' | 'aria-label'> {
  icon: LucideIcon;
  /** required: used for aria-label and the focus tooltip */
  label: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'glass' | 'solid' | 'ghost';
  active?: boolean;
  /** show the label under the button while focused */
  showLabel?: boolean;
}

export function IconButton({ icon: Icon, label, size = 'md', variant = 'glass', active, showLabel, className, ...rest }: IconButtonProps) {
  const px = size === 'sm' ? 18 : size === 'lg' ? 28 : 22;
  return (
    <Focusable
      focusStyle="none"
      className={clsx(s.iconButton, s['ib-' + size], s['ib-' + variant], active && s.active, className)}
      aria-label={label}
      aria-pressed={active}
      {...rest}
    >
      <Icon size={px} strokeWidth={2} aria-hidden />
      {showLabel && <span className={s.ibLabel}>{label}</span>}
    </Focusable>
  );
}
