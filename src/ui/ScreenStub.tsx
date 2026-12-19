import type { LucideIcon } from 'lucide-react';
import { ScreenHeader } from './ScreenHeader';
import { GlassCard } from './GlassCard';
import s from './ui.module.css';

/** Placeholder used by Wave 1 for screens a Wave 2 seam has not built yet. */
export function ScreenStub({ title, eyebrow, icon: Icon, note }: { title: string; eyebrow: string; icon: LucideIcon; note: string }) {
  return (
    <div className={s.screen}>
      <ScreenHeader eyebrow={eyebrow} title={title} />
      <GlassCard focusable autoFocus focusId="stub" padding="lg" className={s.stubCard}>
        <Icon size={40} strokeWidth={1.6} aria-hidden />
        <p>{note}</p>
      </GlassCard>
    </div>
  );
}
