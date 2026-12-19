import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import type { WidgetDef, WidgetProps, WidgetSize } from './types';
import { ClockWidget } from './ClockWidget';
import { MirrorWidget } from './MirrorWidget';
import { UpNextWidget } from './UpNextWidget';
import { SystemWidget } from './SystemWidget';
import { WeatherWidget } from './WeatherWidget';
import { FocusTimerWidget } from './FocusTimerWidget';
import s from './widgets.module.css';

/**
 * Widget registry (seam 4 owns this folder). Home renders <WidgetHost id> for ids in store.widgets.enabled;
 * Settings lists WIDGETS (in WIDGET_ORDER) to enable/reorder. Public API (frozen): WIDGETS, WidgetHost, WidgetDef, WidgetProps.
 * Additive helpers: WIDGET_ORDER, useEnabledWidgets(), WidgetStack, WidgetDef.hiddenOnHome.
 *
 * Every widget is words only (a label and a value, see TextWidget), made to sit on the home Signal plane. Width
 * follows the slot; the lamp plate is the focus, bleeding 14 px past the text like ListRow.
 */
export const WIDGETS: Record<string, WidgetDef> = {
  clock: {
    id: 'clock',
    name: 'Today',
    description: 'The date and time. OK starts the ambient clock',
    size: 'md',
    component: ClockWidget,
    hiddenOnHome: true,
  },
  'mirror-status': {
    id: 'mirror-status',
    name: 'Mirroring',
    description: 'The name to choose on your iPhone. OK opens ScreenCast',
    size: 'md',
    component: MirrorWidget,
    needsNetwork: true,
  },
  'up-next': { id: 'up-next', name: 'Up next', description: 'What you opened last, one press away', size: 'md', component: UpNextWidget },
  system: { id: 'system', name: 'Storage', description: 'Free space, or memory when it runs low', size: 'md', component: SystemWidget },
  weather: {
    id: 'weather',
    name: 'Weather',
    description: 'Now, high and low for today. Updates every 20 minutes',
    size: 'md',
    component: WeatherWidget,
    needsNetwork: true,
  },
  'focus-timer': {
    id: 'focus-timer',
    name: 'Focus timer',
    description: 'A wall countdown. OK starts it; Menu picks 15, 25 or 50 minutes',
    size: 'md',
    component: FocusTimerWidget,
  },
};

const HIDDEN_ON_HOME = Object.values(WIDGETS)
  .filter((w) => w.hiddenOnHome)
  .map((w) => w.id);

/** Display order for pickers (Settings › Home › Widgets). */
export const WIDGET_ORDER: string[] = ['clock', 'mirror-status', 'up-next', 'system', 'weather', 'focus-timer'];

/** Size of each widget on the 1280x720 canvas, for hosts laying out a slot. */
export const WIDGET_DIMENSIONS: Record<WidgetSize, { width: number; height: number }> = {
  sm: { width: 190, height: 64 },
  md: { width: 336, height: 96 },
  lg: { width: 336, height: 112 },
};

export function WidgetHost({
  id,
  focusId,
  size,
  autoFocus,
  nav,
}: {
  id: string;
  focusId: string;
  /** override the widget's default size */
  size?: WidgetSize;
  autoFocus?: boolean;
  nav?: WidgetProps['nav'];
}) {
  const def = WIDGETS[id];
  if (!def) return null;
  const C = def.component;
  return <C focusId={focusId} size={size ?? def.size} autoFocus={autoFocus} nav={nav} />;
}

/** Enabled widget ids that exist in the registry (unknown/stale ids dropped), optionally excluding some and capped. */
export function useEnabledWidgets(opts: { exclude?: string[]; max?: number } = {}): string[] {
  const enabled = useOs((st) => st.widgets.enabled);
  return enabled.filter((w) => WIDGETS[w] && !opts.exclude?.includes(w)).slice(0, opts.max ?? Infinity);
}

/**
 * Drop-in widget slot for Home: enabled widgets in a FocusZone, laid out in a row or column.
 * focusIds are `widget-<id>` so route focus restore stays stable across sessions.
 */
export function WidgetStack({
  zoneId = 'home-widgets',
  direction = 'column',
  exclude,
  max,
  size,
  className,
}: {
  zoneId?: string;
  direction?: 'row' | 'column';
  exclude?: string[];
  max?: number;
  size?: WidgetSize;
  className?: string;
}) {
  const ids = useEnabledWidgets({ exclude: [...(exclude ?? []), ...HIDDEN_ON_HOME], max });
  if (!ids.length) return null;
  return (
    <FocusZone id={zoneId} className={[s.stack, direction === 'row' ? s.stackRow : s.stackCol, className].filter(Boolean).join(' ')}>
      {ids.map((w) => (
        <WidgetHost key={w} id={w} focusId={'widget-' + w} size={size} />
      ))}
    </FocusZone>
  );
}
