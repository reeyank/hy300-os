import type { LucideIcon } from 'lucide-react';
import { Bluetooth, Cast, Clock, Gauge, HardDrive, Heart, House, Info, LayoutGrid, Monitor, MoonStar, Palette, PanelsTopLeft, Projector, ShoppingBag, Smartphone, Laptop, Type, TvMinimalPlay, Volume2, Wifi } from 'lucide-react';
import { native } from '@/os/bridge';
import { useOs, type RouteId, type RouteParams } from '@/os/store';
import { SYSTEM_FEATURES, launchFeature, type SystemFeatureId } from '@/os/device';
import { THEMES, THEME_ORDER } from '@/design/themes';
import { CATEGORY_LABELS, catalogFor, getApp, launchApp, missingCatalog, openInStore, type AppEntry } from '@/os/apps';
import { toast } from '@/ui';

export type Group = 'apps' | 'projector' | 'places' | 'settings' | 'themes' | 'get' | 'web';

export const GROUP_LABELS: Record<Group, string> = {
  apps: 'Apps',
  projector: 'Projector',
  places: 'In HY300 OS',
  settings: 'Settings',
  themes: 'Themes',
  get: 'Get from Play Store',
  web: 'Search elsewhere',
};
const GROUP_ORDER: Group[] = ['apps', 'projector', 'places', 'settings', 'themes', 'get', 'web'];
const GROUP_CAP: Record<Group, number> = { apps: 8, projector: 5, places: 4, settings: 6, themes: 4, get: 4, web: 2 };

export interface Result {
  id: string;
  group: Group;
  title: string;
  detail?: string;
  keywords?: string[];
  /** brand art for apps */
  app?: AppEntry;
  icon?: LucideIcon;
  /** theme swatch colour */
  swatch?: string;
  action?: string;
  run: () => void;
}

const go = (id: RouteId, params?: RouteParams) => () => useOs.getState().navigate(id, params);

const FEATURE_WORDS: Partial<Record<SystemFeatureId, string[]>> = {
  screencast: ['airplay', 'mirror', 'miracast', 'cast', 'dlna', 'iphone', 'mac', 'screen mirroring'],
  'input-source': ['hdmi', 'usb', 'source', 'input', 'console', 'laptop', 'firestick'],
  'projector-settings': ['keystone', 'focus', 'flip', 'rotate', 'rotation', 'ceiling', 'trapezoid', 'picture', 'image', 'blurry'],
  wifi: ['internet', 'network', 'wireless', 'wifi'],
  bluetooth: ['speaker', 'headphones', 'controller', 'remote', 'pair'],
  sound: ['volume', 'audio', 'speaker'],
  display: ['resolution', 'picture', 'brightness'],
  files: ['usb', 'media', 'movies', 'video files', 'file manager'],
  'play-store': ['install', 'google play', 'store', 'download'],
};

/** Emergency-only features never appear in public search results. */
const HIDDEN_FEATURES = new Set<SystemFeatureId>(['settings', 'stock-launcher']);

function featureResults(deviceName: string): Result[] {
  return (Object.keys(SYSTEM_FEATURES) as SystemFeatureId[])
    .filter((id) => !HIDDEN_FEATURES.has(id))
    .map((id) => {
      const f = SYSTEM_FEATURES[id];
      return {
        id: 'feature-' + id,
        group: 'projector',
        title: f.label,
        detail: f.description,
        keywords: FEATURE_WORDS[id],
        icon: f.icon,
        run: () =>
          void launchFeature(id).then((ok) => {
            if (!ok) toast(f.label + " isn't available on " + deviceName + '. Open Settings to check this projector.');
          }),
      };
    });
}

const PLACES: Result[] = [
  { id: 'place-mirror', group: 'places', title: 'Mirror a screen', detail: 'Steps for iPhone, Mac, Android and Windows', keywords: ['airplay', 'cast', 'mirror', 'screen'], icon: Cast, run: go('mirror') },
  { id: 'place-iphone', group: 'places', title: 'Mirror from iPhone or iPad', detail: 'AirPlay with Screen Mirroring', keywords: ['iphone', 'ipad', 'ios', 'airplay', 'apple'], icon: Smartphone, run: go('mirror', { guide: 'iphone' }) },
  { id: 'place-mac', group: 'places', title: 'Mirror from a Mac', detail: 'AirPlay from Control Center', keywords: ['mac', 'macbook', 'airplay', 'apple', 'laptop'], icon: Laptop, run: go('mirror', { guide: 'mac' }) },
  { id: 'place-android', group: 'places', title: 'Cast from an Android phone', detail: 'Smart View or Cast', keywords: ['android', 'samsung', 'pixel', 'smart view', 'cast', 'phone'], icon: Smartphone, run: go('mirror', { guide: 'android' }) },
  { id: 'place-windows', group: 'places', title: 'Project from Windows', detail: 'Miracast with Win + K', keywords: ['windows', 'pc', 'miracast', 'laptop', 'project'], icon: Laptop, run: go('mirror', { guide: 'windows' }) },
  { id: 'place-ambient', group: 'places', title: 'Ambient mode', detail: 'Screensaver with the time', keywords: ['screensaver', 'idle', 'clock', 'ambient'], icon: MoonStar, run: go('ambient') },
  { id: 'place-apps', group: 'places', title: 'All apps', detail: 'Everything installed', keywords: ['apps', 'applications', 'installed'], icon: LayoutGrid, run: go('apps') },
  { id: 'place-home', group: 'places', title: 'Home', keywords: ['home', 'start'], icon: House, run: () => useOs.getState().navigate('home', {}, { reset: true }) },
  { id: 'place-wifi', group: 'places', title: 'Wi‑Fi', detail: 'Networks, signal and Wi‑Fi controls', keywords: ['internet', 'network', 'wireless', 'wifi', 'join', 'ssid', 'router'], icon: Wifi, run: go('wifi') },
  { id: 'place-bluetooth', group: 'places', title: 'Bluetooth', detail: 'Pair speakers, remotes and controllers', keywords: ['speaker', 'headphones', 'pair', 'controller', 'remote', 'bluetooth'], icon: Bluetooth, run: go('bluetooth') },
  { id: 'place-sound', group: 'places', title: 'Sound', detail: 'Volume, test tone and audio output', keywords: ['volume', 'audio', 'speaker', 'mute', 'test', 'sound'], icon: Volume2, run: go('sound') },
  { id: 'place-storage', group: 'places', title: 'Storage', detail: 'Free space, apps and USB drives', keywords: ['storage', 'space', 'free', 'usb', 'disk', 'apps'], icon: HardDrive, run: go('storage') },
];

/** Settings sections match src/features/settings/SettingsScreen.tsx (seam 5): ?section=<id>. */
const s = (id: string, title: string, section: string, detail: string, icon: LucideIcon, keywords: string[]): Result => ({
  id: 'setting-' + id,
  group: 'settings',
  title,
  detail,
  icon,
  keywords,
  run: go('settings', { section }),
});
const SETTINGS: Result[] = [
  s('personalize', 'Personalize', 'personalize', 'Your name, projector name and theme', Palette, ['name', 'theme', 'color', 'colour', 'look']),
  s('name', 'Your name', 'personalize', 'Personalize', Type, ['name', 'greeting', 'profile']),
  s('device-name', 'Projector name', 'personalize', 'The name phones see when casting', Type, ['device name', 'airplay name', 'rename']),
  s('display', 'Display', 'display', 'Picture fit, motion and clock', Monitor, ['screen', 'fit', 'overscan', 'edges', 'cut off']),
  s('overscan', 'Picture fit', 'display', 'Shrink the picture if edges are cut off', Monitor, ['overscan', 'edges', 'zoom', 'cut off', 'border']),
  s('motion', 'Reduce motion', 'display', 'Display', Gauge, ['animation', 'motion', 'reduce']),
  s('perf', 'Performance mode', 'display', 'Display', Gauge, ['performance', 'speed', 'slow', 'fast', 'lag']),
  s('clock', '24-hour clock', 'display', 'Display', Clock, ['time', 'clock', '24', 'military']),
  s('home', 'Home screen', 'home', 'Favorites and widgets', House, ['favorites', 'widgets', 'home']),
  s('favorites', 'Favorites', 'home', 'Apps on Home', Heart, ['favourites', 'pin', 'shortcuts', 'reorder']),
  s('widgets', 'Widgets', 'home', 'Home screen', PanelsTopLeft, ['widget', 'weather', 'clock', 'storage']),
  s('ambient', 'Screensaver', 'ambient', 'When ambient mode starts and how it looks', MoonStar, ['ambient', 'screensaver', 'timeout', 'idle', 'sleep']),
  s('projector', 'Projector', 'projector', 'Keystone, focus, input and ScreenCast', Projector, ['keystone', 'focus', 'input', 'hdmi', 'screencast', 'rotation']),
  s('network', 'Network', 'network', 'Wi‑Fi, Bluetooth and sound', Wifi, ['wifi', 'internet', 'bluetooth', 'network', 'speaker']),
  s('system', 'System', 'system', 'Home app, about and storage', Info, ['about', 'version', 'default home', 'launcher', 'memory', 'storage']),
  s('about', 'About this projector', 'system', 'Model, build and addresses', Info, ['about', 'version', 'build', 'kernel', 'memory']),
  s('set-home', 'Use HY300 OS as home', 'system', 'System', House, ['default', 'home app', 'launcher', 'set as home']),
];

function themeResults(): Result[] {
  return THEME_ORDER.map((id) => {
    const t = THEMES[id];
    return {
      id: 'theme-' + id,
      group: 'themes',
      title: t.name + ' theme',
      detail: t.tagline,
      keywords: ['theme', 'color', 'colour', t.name.toLowerCase()],
      swatch: String((t as unknown as Record<string, unknown>).signal ?? t.accent),
      action: useOs.getState().settings.theme === id ? 'On' : 'Use',
      run: () => {
        useOs.getState().setTheme(id);
        toast('Theme set to ' + t.name);
      },
    };
  });
}

function appResults(apps: AppEntry[]): Result[] {
  return apps.map((a) => {
    const c = a.catalogId ? catalogFor(a.id) : undefined;
    return {
      id: 'app-' + a.id,
      group: 'apps',
      title: a.label,
      detail: c?.tagline ?? CATEGORY_LABELS[a.category],
      keywords: [...(c?.keywords ?? []), a.id.split('.').slice(-2).join(' ')],
      app: a,
      run: () => void launchApp(a.id),
    };
  });
}

function getResults(apps: AppEntry[]): Result[] {
  return missingCatalog(apps).map((c) => ({
    id: 'get-' + c.id,
    group: 'get',
    title: c.label,
    detail: 'Not installed',
    keywords: c.keywords,
    app: { id: c.pkgs[0], label: c.label, category: c.category, brand: c.brand, isSystem: false, isTv: true, catalogId: c.id },
    action: 'Get',
    run: () =>
      void openInStore(c).then((ok) => {
        if (!ok) toast("Couldn't open the Play Store");
      }),
  }));
}

function webResults(q: string): Result[] {
  const enc = encodeURIComponent(q);
  const yt = getApp('com.google.android.youtube.tv');
  const out: Result[] = [];
  if (yt) out.push({ id: 'web-youtube', group: 'web', title: 'Search YouTube for “' + q + '”', detail: 'Opens YouTube', icon: TvMinimalPlay, run: () => void native.openUrl('https://www.youtube.com/results?search_query=' + enc) });
  out.push({ id: 'web-play', group: 'web', title: 'Search the Play Store for “' + q + '”', detail: 'Find an app to install', icon: ShoppingBag, run: () => void native.openUrl('market://search?q=' + enc + '&c=apps') });
  return out;
}

export function normalize(v: string) {
  return v
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function subsequence(q: string, t: string) {
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length;
}

function scoreOne(q: string, title: string, keywords: string[]): number {
  const t = normalize(title);
  if (t === q) return 120;
  if (t.startsWith(q)) return 100;
  const words = t.split(' ');
  if (words.some((w) => w.startsWith(q))) return 86;
  if (t.replace(/ /g, '').startsWith(q.replace(/ /g, ''))) return 80;
  if (t.includes(q)) return 70;
  const kw = keywords.map(normalize);
  if (kw.some((k) => k === q || k.startsWith(q))) return 62;
  if (q.length >= 2 && words.length > 1 && words.map((w) => w[0]).join('').startsWith(q)) return 55;
  if (q.length >= 3 && kw.some((k) => k.split(' ').some((w) => w.startsWith(q)))) return 45;
  if (q.length >= 3 && t[0] === q[0] && subsequence(q, t.replace(/ /g, ''))) return 24;
  return 0;
}

function score(q: string, r: Result): number {
  const kw = r.keywords ?? [];
  const full = scoreOne(q, r.title, kw);
  if (full || !q.includes(' ')) return full;
  const parts = q.split(' ').filter(Boolean);
  const each = parts.map((p) => scoreOne(p, r.title, kw));
  return each.every((x) => x > 0) ? Math.min(...each) - 10 : 0;
}

const BOOST: Record<Group, number> = { apps: 10, projector: 6, places: 4, settings: 2, themes: 0, get: -4, web: 0 };

export interface Section {
  group: Group;
  title: string;
  results: Result[];
}

/** Ranked, grouped results for a query. Empty query returns suggestions built from recents. */
export function search(raw: string, apps: AppEntry[], deviceName: string): { sections: Section[]; count: number } {
  const q = normalize(raw);
  const all = [...appResults(apps), ...featureResults(deviceName), ...PLACES, ...SETTINGS, ...themeResults(), ...getResults(apps)];
  if (!q) return { sections: suggestions(all), count: 0 };
  const appTitles = new Set(apps.map((a) => normalize(a.label)));
  const scored = all
    .filter((r) => !(r.group === 'projector' && appTitles.has(normalize(r.title))))
    .map((r) => ({ r, v: score(q, r) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v + BOOST[b.r.group] - (a.v + BOOST[a.r.group]));
  const best = new Map<Group, number>();
  for (const x of scored) if (!best.has(x.r.group)) best.set(x.r.group, x.v + BOOST[x.r.group]);
  const groups = GROUP_ORDER.filter((g) => best.has(g)).sort((a, b) => best.get(b)! - best.get(a)!);
  const sections: Section[] = groups.map((g) => ({
    group: g,
    title: GROUP_LABELS[g],
    results: scored.filter((x) => x.r.group === g).slice(0, GROUP_CAP[g]).map((x) => x.r),
  }));
  const count = sections.reduce((n, sec) => n + sec.results.length, 0);
  sections.push({ group: 'web', title: count ? GROUP_LABELS.web : 'Try somewhere else', results: webResults(raw.trim()) });
  return { sections, count };
}

function suggestions(all: Result[]): Section[] {
  const byId = new Map(all.map((r) => [r.id, r]));
  const recents = useOs
    .getState()
    .recents.map((r) => (r.id.startsWith('feature:') ? byId.get('feature-' + r.id.slice(8)) : byId.get('app-' + (getApp(r.id)?.id ?? r.id))))
    .filter((r): r is Result => !!r)
    .slice(0, 4);
  const picks = ['app-' + (getApp('com.google.android.youtube.tv')?.id ?? ''), 'app-' + (getApp('com.netflix.ninja')?.id ?? ''), 'feature-screencast', 'feature-input-source', 'feature-projector-settings', 'place-iphone', 'setting-personalize']
    .map((id) => byId.get(id))
    .filter((r): r is Result => !!r && !recents.includes(r))
    .slice(0, 7 - recents.length);
  const out: Section[] = [];
  if (recents.length) out.push({ group: 'apps', title: 'Recent', results: recents });
  out.push({ group: 'places', title: 'Try', results: picks });
  return out;
}

