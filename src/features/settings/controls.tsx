import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { ExternalLink } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Focusable } from '@/os/focus';
import { ListRow, uiStyles as ui } from '@/ui';
import s from './Settings.module.css';

export function SectionHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className={s.sectionHead}>
      <h2 className={s.sectionTitle}>{title}</h2>
      {children && <p className={s.sectionLede}>{children}</p>}
    </header>
  );
}

export function Group({ title, hint, children, className }: { title?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx(s.group, className)}>
      {(title || hint) && (
        <div className={s.groupHead}>
          {title && <h3 className={s.groupTitle}>{title}</h3>}
          {hint && <span className={s.groupHint}>{hint}</span>}
        </div>
      )}
      <div className={s.groupBody}>{children}</div>
    </section>
  );
}

export interface LinkRowProps {
  icon: LucideIcon;
  label: string;
  description?: ReactNode;
  value?: ReactNode;
  /** 'external' marks a row that leaves HY300 OS for a stock Android screen */
  kind?: 'external' | 'chevron' | 'none';
  onSelect: () => void;
  focusId: string;
  autoFocus?: boolean;
  quiet?: boolean;
}

/** A settings action: one ListRow md. The fact it changes (or where it goes) sits on the right. */
export function LinkRow({ icon, label, description, value, kind = 'chevron', onSelect, focusId, autoFocus, quiet }: LinkRowProps) {
  const meta =
    value != null ? (
      <span className={s.rowValue}>{value}</span>
    ) : kind === 'external' ? (
      <ExternalLink className={s.rowTrail} size={18} strokeWidth={2} aria-label="Opens Android" />
    ) : undefined;
  return <ListRow focusId={focusId} autoFocus={autoFocus} icon={icon} label={label} description={description} meta={meta} quiet={quiet} className={s.row} onSelect={onSelect} />;
}

export interface ChoiceOption<T extends string | number> {
  value: T;
  label: string;
}

export interface ChoiceRowProps<T extends string | number> {
  icon: LucideIcon;
  label: string;
  description?: ReactNode;
  options: ChoiceOption<T>[];
  value: T;
  onChange: (v: T) => void;
  focusId: string;
  autoFocus?: boolean;
}

/**
 * A choice as one remote target: LEFT/RIGHT step through the options (LEFT on the first and RIGHT on the last fall
 * through so focus can leave), OK cycles forward, a click picks an option. The options are words; the chosen one
 * sits on a Signal fill.
 */
export function ChoiceRow<T extends string | number>({ icon: Icon, label, description, options, value, onChange, focusId, autoFocus }: ChoiceRowProps<T>) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowLeft' && i > 0) {
      e.preventDefault();
      onChange(options[i - 1].value);
    } else if (e.key === 'ArrowRight' && i < options.length - 1) {
      e.preventDefault();
      onChange(options[i + 1].value);
    }
  };
  return (
    <div onKeyDown={onKeyDown}>
      <Focusable
        focusId={focusId}
        autoFocus={autoFocus}
        focusStyle="none"
        className={clsx(ui.row, s.row, s.choiceRow)}
        role="radiogroup"
        aria-label={label}
        onSelect={() => onChange(options[(i + 1) % options.length].value)}
      >
        <Icon className={ui.rowIcon} size={22} strokeWidth={2} aria-hidden />
        <span className={ui.rowText}>
          <span className={ui.rowLabel}>{label}</span>
          {description && <span className={ui.rowDesc}>{description}</span>}
        </span>
        <span className={s.segments}>
          {options.map((o) => (
            <span
              key={String(o.value)}
              className={clsx(s.segment, o.value === value && s.segmentOn)}
              onClick={(e) => {
                e.stopPropagation();
                onChange(o.value);
              }}
            >
              {o.label}
            </span>
          ))}
        </span>
      </Focusable>
    </div>
  );
}

/** One fact: a small label over its value. */
export function Fact({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className={s.fact}>
      <span className={s.factLabel}>{label}</span>
      <span className={s.factValue}>{value}</span>
      {sub && <span className={s.factSub}>{sub}</span>}
    </div>
  );
}

export function Meter({ value, tone = 'accent' }: { value: number; tone?: 'accent' | 'warn' }) {
  return (
    <span className={s.meter}>
      <span className={clsx(s.meterFill, tone === 'warn' && s.meterWarn)} style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, value))})` }} />
    </span>
  );
}
