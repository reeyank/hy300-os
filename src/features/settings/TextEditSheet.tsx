import clsx from 'clsx';
import { ArrowBigUp, Check, Delete, Space, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Focusable, FocusZone } from '@/os/focus';
import { Sheet } from '@/ui';
import { StagePortal } from './StagePortal';
import s from './Keyboard.module.css';

const ROWS = ['qwertyuiop', "asdfghjkl'", 'zxcvbnm-.'];

export interface TextEditSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  initial: string;
  maxLength?: number;
  suggestions?: string[];
  onSave: (value: string) => void;
  onClose: () => void;
}

/**
 * Remote-first text entry: a D-pad keyboard (OK types), quick suggestions, and physical keyboard support
 * (BT/USB keyboards type directly; Escape cancels). Opens above the dock.
 */
export function TextEditSheet(props: TextEditSheetProps) {
  if (!props.open) return null;
  return (
    <StagePortal>
      <Editor {...props} />
    </StagePortal>
  );
}

function Editor({ title, subtitle, initial, maxLength = 24, suggestions = [], onSave, onClose }: TextEditSheetProps) {
  const [text, setText] = useState(initial);
  const [upper, setUpper] = useState(initial.length === 0);
  const ref = useRef({ text, upper });
  ref.current = { text, upper };

  const type = (ch: string) => {
    const cur = ref.current;
    if (cur.text.length >= maxLength) return;
    const c = cur.upper ? ch.toUpperCase() : ch;
    setText(cur.text + c);
    setUpper(ch === ' ');
  };
  const backspace = () => {
    const next = ref.current.text.slice(0, -1);
    setText(next);
    setUpper(next.length === 0 || next.endsWith(' '));
  };
  const clear = () => {
    setText('');
    setUpper(true);
  };
  const value = text.trim().replace(/\s+/g, ' ');
  const save = () => {
    if (!value) return;
    onSave(value);
    onClose();
  };
  // Physical keyboards: type straight into the field (capture phase, before the global remote layer).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        backspace();
      } else if (e.key.length === 1 && /[\p{L}\p{N} '\-.&]/u.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const cur = ref.current;
        if (cur.text.length < maxLength) {
          setText(cur.text + e.key);
          setUpper(false);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxLength]);

  return (
    <Sheet open onClose={onClose} placement="center" width={760} className={s.sheet} aria-label={title}>
      <div className={s.head}>
        <div>
          <h2 className={s.title}>{title}</h2>
          {subtitle && <p className={s.subtitle}>{subtitle}</p>}
        </div>
        <span className={clsx(s.count, 'tabular')}>
          {text.length}/{maxLength}
        </span>
      </div>

      <div className={s.field}>
        <span className={s.fieldText}>{text}</span>
        <span className={s.caret} />
        {!text && <span className={s.placeholder}>Start typing</span>}
      </div>

      {suggestions.length > 0 && (
        <FocusZone id="kb-suggest" className={s.suggest}>
          {suggestions.map((t, i) => (
            <Focusable
              key={t}
              focusId={'kb-suggest-' + i}
              autoFocus={i === 0}
              focusStyle="none"
              className={clsx(s.chip, t === text && s.chipOn)}
              onSelect={() => {
                setText(t.slice(0, maxLength));
                setUpper(false);
              }}
            >
              {t}
            </Focusable>
          ))}
        </FocusZone>
      )}

      <FocusZone id="kb-keys" className={s.keys}>
        {ROWS.map((row, r) => (
          <div key={r} className={s.keyRow} data-kb="">
            {row.split('').map((ch, i) => (
              <Focusable
                key={ch}
                focusId={'kb-' + ch}
                autoFocus={suggestions.length === 0 && r === 0 && i === 0}
                focusStyle="none"
                className={s.key}
                onSelect={() => type(ch)}
              >
                {upper ? ch.toUpperCase() : ch}
              </Focusable>
            ))}
            {r === 2 && (
              <Focusable focusId="kb-backspace" focusStyle="none" className={clsx(s.key, s.keyFn)} onSelect={backspace} aria-label="Delete">
                <Delete size={20} strokeWidth={2} aria-hidden />
              </Focusable>
            )}
          </div>
        ))}
        <div className={s.keyRow} data-kb="">
          <Focusable focusId="kb-shift" focusStyle="none" className={clsx(s.key, s.keyFn, s.keyWide, upper && s.keyLatched)} onSelect={() => setUpper((u) => !u)} aria-label="Shift" aria-pressed={upper}>
            <ArrowBigUp size={20} strokeWidth={2} aria-hidden />
          </Focusable>
          <Focusable focusId="kb-space" focusStyle="none" className={clsx(s.key, s.keyFn, s.keySpace)} onSelect={() => type(' ')} aria-label="Space">
            <Space size={20} strokeWidth={2} aria-hidden />
          </Focusable>
          <Focusable focusId="kb-clear" focusStyle="none" className={clsx(s.key, s.keyFn, s.keyWide)} onSelect={clear} aria-label="Clear">
            <X size={18} strokeWidth={2} aria-hidden />
            <span>Clear</span>
          </Focusable>
          <Focusable focusId="kb-done" focusStyle="none" className={clsx(s.key, s.keyDone)} onSelect={save} disabled={!value} aria-label="Save">
            <Check size={20} strokeWidth={2.4} aria-hidden />
            <span>Save</span>
          </Focusable>
        </div>
      </FocusZone>
    </Sheet>
  );
}
