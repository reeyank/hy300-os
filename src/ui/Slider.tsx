import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { Focusable } from '@/os/focus';
import s from './ui.module.css';

export interface SliderProps {
  label: string;
  icon?: LucideIcon;
  /** 0..1 */
  value: number;
  onChange: (next: number) => void;
  step?: number;
  /** formatted value shown at the right, default percentage */
  format?: (v: number) => string;
  focusId?: string;
  autoFocus?: boolean;
  className?: string;
}

/** D-pad slider: LEFT/RIGHT adjust while focused (consumes the keys), UP/DOWN move focus. */
export function Slider({ label, icon: Icon, value, onChange, step = 0.05, format, focusId, autoFocus, className }: SliderProps) {
  const clamp = (v: number) => Math.max(0, Math.min(1, Math.round(v / step) * step));
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(clamp(value + (e.key === 'ArrowRight' ? step : -step)));
    }
  };
  return (
    <div onKeyDown={onKeyDown} className={className}>
      <Focusable as="div" role="slider" focusId={focusId} autoFocus={autoFocus} focusStyle="none" className={clsx(s.row, s.sliderRow)} aria-label={label}>
        {Icon && <Icon className={s.rowIcon} size={22} aria-hidden />}
        <span className={s.rowText}>
          <span className={s.rowLabel}>{label}</span>
          <span className={s.track}>
            <span className={s.fill} style={{ transform: `scaleX(${value})` }} />
          </span>
        </span>
        <span className={clsx(s.rowValue, 'tabular')}>{format ? format(value) : Math.round(value * 100) + '%'}</span>
      </Focusable>
    </div>
  );
}
