import { catalogFor, getApp, type AppEntry } from '@/os/apps';
import type { Recent } from '@/os/store';

/** "Just now", "12 min ago", "3 hr ago", "Yesterday", "Monday", "Dec 2": a plain fact for row meta. */
export function ago(at: number, now = Date.now()): string {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return min + ' min ago';
  const d = new Date(at);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (d >= today) return Math.floor(min / 60) + ' hr ago';
  const days = Math.ceil((today.getTime() - at) / 86_400_000);
  if (days <= 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** When an app (under any of its packages) was last opened, or undefined. */
export function lastUsed(recents: Recent[], app: Pick<AppEntry, 'id' | 'catalogId'>): number | undefined {
  for (const r of recents) {
    if (r.id === app.id) return r.at;
    if (app.catalogId && (getApp(r.id)?.catalogId ?? catalogFor(r.id)?.id) === app.catalogId) return r.at;
  }
  return undefined;
}
