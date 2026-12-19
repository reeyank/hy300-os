import clsx from 'clsx';
import type { CSSProperties } from 'react';
import { THEMES, type ThemeId } from '@/design/themes';
import { useOs } from '@/os/store';
import { formatTime, useNow } from '@/os/time';
import s from './Preview.module.css';

const ROWS = ['YouTube', 'Netflix', 'Prime Video', 'Spotify'];

/**
 * The home screen in miniature, painted in any theme: the Signal plane with the time on the left, the lit list
 * on the black wall. Flat CSS only, sized in em so `width` scales everything (1em = width / 40).
 */
export function ThemePreview({ themeId, width = 400, className }: { themeId: ThemeId; width?: number; className?: string }) {
  const theme = THEMES[themeId] ?? THEMES.aurora;
  const h24 = useOs((st) => st.settings.clock24h);
  const now = useNow();
  const { time } = formatTime(now, h24);
  const style = {
    width,
    fontSize: width / 40,
    '--pv-signal': theme.signal,
    '--pv-signal-2': theme.signal2,
    '--pv-signal-ink': theme.signalInk,
    '--pv-lamp': theme.lamp,
    '--pv-lamp-3': theme.lamp3,
  } as CSSProperties;
  return (
    <div className={clsx(s.preview, className)} style={style} aria-hidden>
      <div className={s.plane}>
        <span className={s.time}>{time}</span>
      </div>
      <div className={s.list}>
        {ROWS.map((r, i) => (
          <span key={r} className={i === 0 ? s.rowOn : s.row}>
            {r}
          </span>
        ))}
      </div>
    </div>
  );
}
