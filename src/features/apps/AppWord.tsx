import clsx from 'clsx';
import { Star } from 'lucide-react';
import { Focusable, type FocusableProps } from '@/os/focus';
import { AppIcon, type AppEntry } from '@/os/apps';
import { uiStyles } from '@/ui';
import s from './apps.module.css';

type Art = Pick<AppEntry, 'label' | 'brand' | 'iconUrl' | 'bannerUrl'>;

/** An app's own square mark on its brand field. The only colour on these screens besides Signal. */
export function AppMark({ app, size = 'sm', dim }: { app: Art; size?: 'sm' | 'lg'; dim?: boolean }) {
  return (
    <span className={clsx(s.mark, size === 'lg' && s.markLg, dim && s.markDim)}>
      <AppIcon app={app} variant="icon" />
    </span>
  );
}

export interface AppWordProps extends Pick<FocusableProps, 'focusId' | 'onSelect' | 'onMenu' | 'autoFocus' | 'nav'> {
  app: Art;
  /** not installed: the word rests one lamp level lower and selecting opens the Play Store */
  missing?: boolean;
  favorite?: boolean;
}

/** One entry of the apps word index: a 24 px mark and the name in Throw Display. Focus is the lamp plate. */
export function AppWord({ app, missing, favorite, ...focus }: AppWordProps) {
  return (
    <Focusable
      focusStyle="none"
      className={clsx(uiStyles.plate, s.word, missing && s.wordMissing)}
      aria-label={app.label + (missing ? ', not installed' : '') + (favorite ? ', on Home' : '')}
      {...focus}
    >
      <AppMark app={app} dim={missing} />
      <span className={s.wordText}>{app.label}</span>
      {favorite && <Star className={s.star} size={14} strokeWidth={0} fill="currentColor" aria-hidden />}
    </Focusable>
  );
}
