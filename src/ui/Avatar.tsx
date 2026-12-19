import clsx from 'clsx';
import { useOs } from '@/os/store';
import s from './ui.module.css';

/** The profile initial on a flat Signal square. */
export function Avatar({ size = 44, className }: { size?: number; className?: string }) {
  const initial = useOs((st) => st.profile.initial);
  return (
    <span className={clsx(s.avatar, className)} style={{ width: size, height: size, fontSize: size * 0.44 }} aria-hidden>
      <span>{initial}</span>
    </span>
  );
}
