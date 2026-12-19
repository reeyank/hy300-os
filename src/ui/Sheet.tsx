import clsx from 'clsx';
import type { ReactNode } from 'react';
import { FocusScope } from '@/os/focus';
import { useBackHandler } from '@/os/back';
import s from './ui.module.css';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** right = side panel (quick settings), center = dialog, bottom = action sheet */
  placement?: 'right' | 'center' | 'bottom';
  width?: number;
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
}

/** Modal surface with a scrim. Traps focus, BACK closes, focus returns to the opener. */
export function Sheet({ open, onClose, placement = 'center', width, children, className, ...aria }: SheetProps) {
  useBackHandler(() => {
    onClose();
    return true;
  }, open);
  if (!open) return null;
  return (
    <div className={s.scrim} onClick={onClose} role="dialog" aria-modal="true" {...aria}>
      <div className={clsx(s.sheet, s['sheet-' + placement], className)} style={{ width }} onClick={(e) => e.stopPropagation()}>
        <FocusScope>{children}</FocusScope>
      </div>
    </div>
  );
}
