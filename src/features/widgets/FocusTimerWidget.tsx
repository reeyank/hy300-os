import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '@/os/back';
import { focusById, focusElement } from '@/os/focus';
import { useOs } from '@/os/store';
import { TextWidget } from './TextWidget';
import type { WidgetProps } from './types';
import s from './widgets.module.css';

const DURATIONS = [15, 25, 50] as const;
type Duration = (typeof DURATIONS)[number];
const DEFAULT_DURATION: Duration = 25;
const DURATION_KEY = 'hy300.focus.duration.v1';

function readDuration(): Duration {
  try {
    const v = Number(localStorage.getItem(DURATION_KEY));
    return DURATIONS.includes(v as Duration) ? (v as Duration) : DEFAULT_DURATION;
  } catch {
    return DEFAULT_DURATION;
  }
}

function writeDuration(minutes: Duration): void {
  try {
    localStorage.setItem(DURATION_KEY, String(minutes));
  } catch {
    /* storage disabled: the choice holds for this mount */
  }
}

function nextDuration(current: Duration): Duration {
  const i = DURATIONS.indexOf(current);
  return DURATIONS[(i + 1) % DURATIONS.length];
}

function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

/** The 1280x720 stage element, so the countdown covers the screen, dock and overlays alike. */
function StagePortal({ children }: { children: ReactNode }) {
  const stage = typeof document !== 'undefined' ? document.getElementById('stage') : null;
  return stage ? createPortal(children, stage) : <>{children}</>;
}

/**
 * Focus timer: rests as "Focus timer / 25 min" on the home plane. OK starts a wall countdown on the Signal plane
 * ("25:00", "Focus. Press Back to stop."), Menu at rest cycles 15/25/50 minutes. BACK stops and returns focus to
 * the widget; when it reaches zero it shows "Time's up" and any remote key or BACK closes it. The countdown pauses
 * while the app is in the background and updates its text once a second (no animation, no fades).
 */
export function FocusTimerWidget(props: WidgetProps) {
  const [duration, setDuration] = useState<Duration>(readDuration);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [remainingMs, setRemainingMs] = useState(duration * 60_000);
  const remainingRef = useRef(duration * 60_000);
  const endsAtRef = useRef<number | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const active = useOs((st) => st.pageActive);
  const durationMs = duration * 60_000;

  const setRemaining = (ms: number) => {
    remainingRef.current = ms;
    setRemainingMs(ms);
  };

  const start = () => {
    const opener = document.activeElement;
    openerRef.current = opener instanceof HTMLElement && opener.hasAttribute('data-focusable') ? opener : null;
    endsAtRef.current = null;
    setDone(false);
    setRemaining(durationMs);
    setRunning(true);
  };

  const close = () => {
    endsAtRef.current = null;
    setRunning(false);
    setDone(false);
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && document.contains(opener)) focusElement(opener);
    else if (props.focusId) focusById(props.focusId);
  };

  const cycleDuration = () => {
    const next = nextDuration(duration);
    setDuration(next);
    writeDuration(next);
  };

  useBackHandler(() => {
    if (!running) return false;
    close();
    return true;
  }, running);

  // Countdown: one timeout per second, anchored to the wall clock. While the app is inactive the remaining time is
  // frozen and on resume it continues from there.
  useEffect(() => {
    if (!running || done) return;
    if (!active) {
      if (endsAtRef.current !== null) {
        const left = Math.max(0, endsAtRef.current - Date.now());
        endsAtRef.current = null;
        setRemaining(left);
        if (left <= 0) setDone(true);
      }
      return;
    }
    if (endsAtRef.current === null) endsAtRef.current = Date.now() + remainingRef.current;
    let timer: number | undefined;
    const tick = () => {
      const endsAt = endsAtRef.current;
      if (endsAt === null) return;
      const left = Math.max(0, endsAt - Date.now());
      if (left <= 0) {
        endsAtRef.current = null;
        setRemaining(0);
        setDone(true);
        return;
      }
      setRemaining(left);
      timer = window.setTimeout(tick, left % 1000 || 1000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [running, done, active]);

  // While the overlay is up, keys never reach the D-pad / shell underneath. BACK (keyboard) stops a running timer;
  // once time is up any key closes it. The native BACK button arrives through useBackHandler above.
  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (done) {
        close();
        return;
      }
      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.key === 'Backspace') close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [running, done]);

  return (
    <>
      <TextWidget
        {...props}
        label="Focus timer"
        value={`${duration} min`}
        onSelect={start}
        onMenu={cycleDuration}
        aria-label={`Focus timer, ${duration} minutes. OK starts the countdown. Menu changes the length`}
      />
      {running && (
        <StagePortal>
          <div
            className={s.timerOverlay}
            data-done={done ? '' : undefined}
            role="dialog"
            aria-modal="true"
            aria-label={done ? "Time's up" : `Focus timer, ${clockText(remainingMs)} remaining`}
            onClick={() => {
              if (done) close();
            }}
          >
            <div className={s.timerTime}>{done ? "Time's up" : clockText(remainingMs)}</div>
            <div className={s.timerSub}>{done ? 'Press any button to close.' : 'Focus. Press Back to stop.'}</div>
          </div>
        </StagePortal>
      )}
    </>
  );
}
