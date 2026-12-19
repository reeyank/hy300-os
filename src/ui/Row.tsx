import clsx from 'clsx';
import type { ReactNode } from 'react';
import { FocusZone } from '@/os/focus';
import s from './ui.module.css';

export interface RowProps {
  /** FocusZone id, unique per screen */
  id: string;
  title?: string;
  /** right side of the title line */
  meta?: ReactNode;
  children: ReactNode;
  gap?: number;
  className?: string;
}

/** Titled horizontal shelf. Scrolls to keep the focused item visible; bleeds into the safe margin. */
export function Row({ id, title, meta, children, gap = 20, className }: RowProps) {
  return (
    <section className={clsx(s.shelf, className)}>
      {(title || meta) && (
        <div className={s.shelfHead}>
          {title && <h2 className={s.shelfTitle}>{title}</h2>}
          {meta && <div className={s.shelfMeta}>{meta}</div>}
        </div>
      )}
      <FocusZone id={id} scroll="x" scrollPad={64} className={s.shelfTrack} style={{ gap }}>
        {children}
      </FocusZone>
    </section>
  );
}
