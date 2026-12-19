import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { Focusable } from '@/os/focus';
import s from './ui.module.css';

export interface ToggleProps {
  label: string;
  description?: string;
  icon?: LucideIcon;
  checked: boolean;
  onChange: (next: boolean) => void;
  focusId?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Full-width settings row with a switch. OK toggles. */
export function Toggle({ label, description, icon: Icon, checked, onChange, focusId, autoFocus, disabled, className }: ToggleProps) {
  return (
    <Focusable
      className={clsx(s.row, className)}
      role="switch"
      aria-checked={checked}
      focusId={focusId}
      autoFocus={autoFocus}
      disabled={disabled}
      focusStyle="none"
      onSelect={() => onChange(!checked)}
    >
      {Icon && <Icon className={s.rowIcon} size={22} aria-hidden />}
      <span className={s.rowText}>
        <span className={s.rowLabel}>{label}</span>
        {description && <span className={s.rowDesc}>{description}</span>}
      </span>
      <span className={s.switchState} aria-hidden>
        {checked ? 'On' : 'Off'}
      </span>
      <span className={clsx(s.switch, checked && s.switchOn)} aria-hidden>
        <span className={s.knob} />
      </span>
    </Focusable>
  );
}
