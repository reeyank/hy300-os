import clsx from 'clsx';
import { formatTime, useNow } from '@/os/time';
import { useOs } from '@/os/store';
import s from './ui.module.css';

export function Clock({ size = 'md', className }: { size?: 'sm' | 'md' | 'display'; className?: string }) {
  const now = useNow();
  const h24 = useOs((st) => st.settings.clock24h);
  const { time, meridiem } = formatTime(now, h24);
  return (
    <span className={clsx(s.clock, s['clock-' + size], 'tabular', className)}>
      {time}
      {meridiem && <span className={s.meridiem}>{meridiem}</span>}
    </span>
  );
}
