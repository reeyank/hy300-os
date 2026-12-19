import { useEffect, useState } from 'react';
import { useOs } from './store';

/** Current time, ticking on the minute boundary (or every `everyMs`). Pauses while the page is inactive. */
export function useNow(everyMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  const active = useOs((s) => s.pageActive);
  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const delay = everyMs >= 60_000 ? 60_000 - (Date.now() % 60_000) + 20 : everyMs - (Date.now() % everyMs);
      t = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, delay);
    };
    schedule();
    return () => clearTimeout(t);
  }, [everyMs, active]);
  return now;
}

export function formatTime(d: Date, h24: boolean): { time: string; meridiem: string } {
  const m = String(d.getMinutes()).padStart(2, '0');
  if (h24) return { time: String(d.getHours()).padStart(2, '0') + ':' + m, meridiem: '' };
  const h = d.getHours() % 12 || 12;
  return { time: h + ':' + m, meridiem: d.getHours() < 12 ? 'AM' : 'PM' };
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Good night';
}
