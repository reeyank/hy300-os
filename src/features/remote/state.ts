import { native, onNativeEvent, type AppInfo, type SystemStatus } from '@/os/bridge';
import { catalogFor } from '@/os/apps';
import { os, useOs } from '@/os/store';
import { THEMES, type ThemeId } from '@/design/themes';
import { useRemoteUi } from './store';

let publishTimer: number | undefined;
let statusCache: SystemStatus | null = null;
let statusAt = 0;
let appsCache: AppInfo[] | null = null;
let appsAt = 0;
let installed = false;
let unsubscribe: (() => void) | null = null;
let unsubscribeUi: (() => void) | null = null;

const STATUS_TTL_MS = 4000;
const APPS_TTL_MS = 4000;

async function statusNow(): Promise<SystemStatus | null> {
  const now = Date.now();
  if (statusCache && now - statusAt < STATUS_TTL_MS) return statusCache;
  const s = await native.getStatus();
  if (s) {
    statusCache = s;
    statusAt = now;
  }
  return statusCache;
}

async function appsNow(): Promise<AppInfo[]> {
  const now = Date.now();
  if (appsCache && now - appsAt < APPS_TTL_MS) return appsCache;
  const list = await native.listApps();
  if (Array.isArray(list)) {
    appsCache = list;
    appsAt = now;
  }
  return appsCache ?? [];
}

interface FavoriteApp {
  id: string;
  pkg: string;
  label: string;
  installed: boolean;
}

/**
 * Favorites as the phone should show them: catalog label, installed package (e.g. com.netflix.ninja resolves to the
 * phone build when that is what is installed) and whether anything is installed at all. Uninstalled catalog apps stay
 * on the list as "Not installed" instead of raw package-name tails and dead launch commands.
 */
function resolveFavorites(favorites: string[], apps: AppInfo[]): FavoriteApp[] {
  const out: FavoriteApp[] = [];
  const seen = new Set<string>();
  for (const id of favorites) {
    if (typeof id !== 'string' || id.startsWith('feature:')) continue;
    const direct = apps.find((a) => a.pkg === id);
    const cat = catalogFor(id);
    const alt = !direct && cat ? apps.find((a) => cat.pkgs.includes(a.pkg)) : undefined;
    const target = direct ?? alt;
    if (!target && !cat) continue;
    const pkg = target?.pkg ?? cat?.pkgs[0] ?? id;
    const label = cat?.label ?? target?.label ?? pkg;
    const key = target?.pkg ?? id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id, pkg, label, installed: !!target });
  }
  return out;
}

/**
 * Snapshot the launcher state the remote page reads at GET /api/state: what is on the wall, which light is in
 * use, names, favorites, recents and live system status. Kept small (well under the 16 KB bridge limit).
 */
export function buildLauncherState(status: SystemStatus | null, apps: AppInfo[] = []) {
  const s = os();
  const theme = THEMES[s.settings.theme] ?? THEMES.aurora;
  const ru = useRemoteUi.getState();
  const overlay = ru.overlay;
  return {
    theme: s.settings.theme as ThemeId,
    themeName: theme.name,
    themeTagline: theme.tagline,
    route: s.route.id,
    routeParams: s.route.params,
    overlay: s.overlay,
    remoteOverlay: ru.connectOpen ? 'connect' : overlay ? overlay.kind : null,
    deviceName: s.profile.deviceName,
    name: s.profile.name,
    favorites: s.favorites.slice(0, 12),
    favoriteApps: resolveFavorites(s.favorites.slice(0, 12), apps),
    recents: s.recents.slice(0, 8),
    ambientStyle: s.settings.ambientStyle,
    screensaverMinutes: s.settings.screensaverMinutes,
    clock24h: s.settings.clock24h,
    reducedMotion: s.reducedMotion,
    pageActive: s.pageActive,
    status: status
      ? {
          brightness: status.brightness,
          volume: status.volume.level,
          volumeMax: status.volume.max,
          muted: status.volume.muted,
          connected: status.network.connected,
          networkType: status.network.type,
          ...(status.network.ssid ? { ssid: status.network.ssid } : {}),
          ...(status.network.ip ? { ip: status.network.ip } : {}),
        }
      : null,
    updatedAt: Date.now(),
  };
}

export async function publishState(immediate = false) {
  if (publishTimer !== undefined) {
    window.clearTimeout(publishTimer);
    publishTimer = undefined;
  }
  const run = async () => {
    publishTimer = undefined;
    const [status, apps] = await Promise.all([statusNow(), appsNow()]);
    native.remotePublishState(buildLauncherState(status, apps));
  };
  if (immediate) await run();
  else publishTimer = window.setTimeout(() => void run(), 250);
}

/** Subscribe to store changes + native lifecycle and push state to the shell. Idempotent. */
export function startStateReporting() {
  if (installed) return;
  installed = true;
  unsubscribe = useOs.subscribe((s, p) => {
    if (
      s.route !== p.route ||
      s.settings.theme !== p.settings.theme ||
      s.profile !== p.profile ||
      s.favorites !== p.favorites ||
      s.recents !== p.recents ||
      s.overlay !== p.overlay ||
      s.pageActive !== p.pageActive ||
      s.reducedMotion !== p.reducedMotion ||
      s.settings.ambientStyle !== p.settings.ambientStyle ||
      s.settings.screensaverMinutes !== p.settings.screensaverMinutes
    ) {
      void publishState();
    }
  });
  unsubscribeUi = useRemoteUi.subscribe((s, p) => {
    if ((s.overlay?.key ?? null) !== (p.overlay?.key ?? null) || s.connectOpen !== p.connectOpen) void publishState();
  });
  onNativeEvent('resume', () => {
    statusAt = 0;
    appsAt = 0;
    void publishState(true);
  });
  onNativeEvent('pause', () => void publishState(true));
  onNativeEvent('network-changed', () => {
    statusAt = 0;
    void publishState();
  });
  void publishState(true);
}

export function stopStateReporting() {
  unsubscribe?.();
  unsubscribe = null;
  unsubscribeUi?.();
  unsubscribeUi = null;
  installed = false;
}
