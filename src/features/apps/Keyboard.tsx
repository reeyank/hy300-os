import clsx from 'clsx';
import { Delete, Space, X } from 'lucide-react';
import { Focusable, FocusZone } from '@/os/focus';
import s from './search.module.css';

const KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');

export interface KeyboardProps {
  onChar: (c: string) => void;
  onDelete: () => void;
  onClear: () => void;
  /** Deep-linked search results take initial focus instead of the first key. */
  autoFocus?: boolean;
}

/** D-pad keyboard: a–z and 0–9 as 52 px keys in a 6×6 grid, then space, delete and clear. */
export function Keyboard({ onChar, onDelete, onClear, autoFocus = true }: KeyboardProps) {
  return (
    <FocusZone id="search-kb" className={s.kb} aria-label="Keyboard">
      {KEYS.map((k, i) => (
        <Focusable key={k} focusId={'kb-' + k} autoFocus={autoFocus && i === 0} focusStyle="none" className={s.key} onSelect={() => onChar(k)} aria-label={k}>
          {k}
        </Focusable>
      ))}
      <Focusable focusId="kb-space" focusStyle="none" className={clsx(s.key, s.keyWide)} onSelect={() => onChar(' ')} aria-label="Space">
        <Space size={24} strokeWidth={2} aria-hidden />
      </Focusable>
      <Focusable focusId="kb-delete" focusStyle="none" className={clsx(s.key, s.keyMid)} onSelect={onDelete} aria-label="Delete">
        <Delete size={24} strokeWidth={2} aria-hidden />
      </Focusable>
      <Focusable focusId="kb-clear" focusStyle="none" className={clsx(s.key, s.keyMid)} onSelect={onClear} aria-label="Clear">
        <X size={24} strokeWidth={2} aria-hidden />
      </Focusable>
    </FocusZone>
  );
}
