import { useOs } from '@/os/store';
import { useNow } from '@/os/time';
import { catalogFor, launchApp, useApps, type AppEntry } from '@/os/apps';
import { SYSTEM_FEATURES, launchFeature, type SystemFeatureId } from '@/os/device';
import { TextWidget } from './TextWidget';
import type { WidgetProps } from './types';

interface Item {
  id: string;
  label: string;
  feature?: SystemFeatureId;
}

function toItem(id: string, apps: AppEntry[]): Item | null {
  if (id.startsWith('feature:')) {
    const fid = id.slice(8) as SystemFeatureId;
    if (fid === 'settings' || fid === 'stock-launcher') return null;
    const f = SYSTEM_FEATURES[fid];
    return f ? { id, label: f.label, feature: f.id } : null;
  }
  const label = apps.find((a) => a.id === id)?.label ?? catalogFor(id)?.label;
  return label ? { id, label } : null;
}

/** "12 min ago", "3 hours ago", "yesterday", "4 days ago": lower case, for the middle of a sentence. */
export function ago(at: number, now: number): string {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? '1 hour ago' : h + ' hours ago';
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : d + ' days ago';
}

/** Pick up where you left off: the last thing opened (an app or a built-in). Falls back to the first favorite. */
export function UpNextWidget(props: WidgetProps) {
  const recents = useOs((st) => st.recents);
  const favorites = useOs((st) => st.favorites);
  const navigate = useOs((st) => st.navigate);
  const now = useNow().getTime();
  const { apps } = useApps();

  const recent = recents.map((r) => ({ item: toItem(r.id, apps), at: r.at })).find((x) => x.item);
  const favorite = favorites.map((id) => toItem(id, apps)).find(Boolean);
  const item = recent?.item ?? favorite ?? null;

  if (!item) {
    return <TextWidget {...props} label="Up next" value="All apps" onSelect={() => navigate('apps')} aria-label="Nothing opened yet. OK opens all apps" />;
  }
  const label = recent ? 'Opened ' + ago(recent.at, now) : 'Up next';
  return (
    <TextWidget
      {...props}
      label={label}
      value={item.label}
      onSelect={() => void (item.feature ? launchFeature(item.feature) : launchApp(item.id))}
      aria-label={(recent ? 'Resume ' : 'Open ') + item.label}
    />
  );
}
