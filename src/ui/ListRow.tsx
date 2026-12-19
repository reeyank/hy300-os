import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Focusable, type FocusableProps } from '@/os/focus';
import s from './ui.module.css';

export interface ListRowProps extends Omit<FocusableProps, 'as' | 'children'> {
  label: ReactNode;
  /** right-aligned fact: "12 min ago", "Home-5G", "Off", a count */
  meta?: ReactNode;
  /** second line under the label (md only) */
  description?: ReactNode;
  icon?: LucideIcon;
  /** lg = a big word in the display face (home list); md = a control or settings row */
  size?: 'lg' | 'md';
  /** rests one lamp level lower (e.g. "All apps" at the end of a list) */
  quiet?: boolean;
}

/** One line of a vertical list. Focus lights the whole row with the lamp plate. */
export function ListRow({ label, meta, description, icon: Icon, size = 'md', quiet, className, focusStyle = 'none', ...rest }: ListRowProps) {
  return (
    <Focusable focusStyle={focusStyle} className={clsx(s.listRow, s['lr-' + size], quiet && s['lr-quiet'], className)} {...rest}>
      {Icon && <Icon className={s.lrIcon} size={size === 'lg' ? 28 : 22} strokeWidth={2} aria-hidden />}
      <span className={s.lrText}>
        <span>{label}</span>
        {description && size === 'md' && <span className={s.lrDesc}>{description}</span>}
      </span>
      {meta != null && <span className={s.lrMeta}>{meta}</span>}
    </Focusable>
  );
}
