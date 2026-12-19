import type { LucideIcon } from 'lucide-react';
import { Bluetooth, Cast, Crop, FolderOpen, Home, MonitorSmartphone, Settings, ShoppingBag, SlidersHorizontal, Volume2, Wifi } from 'lucide-react';
import { INTENT_FLAGS, native, type AppInfo, type HomeApp, type IntentSpec, type SettingsPanel, type TvInput } from '@/os/bridge';
import { useOs, type RouteId, type RouteParams } from '@/os/store';

/**
 * Built-in projector features that MUST keep working (a hard requirement): stock ScreenCast/AirPlay,
 * HDMI/USB input switching, keystone/focus/rotation, Wi-Fi/BT, sound, stock launcher. We never replace them;
 * we deep-link into the stock apps and settings that own them.
 *
 * Candidates are tried in order. Package ids come from public teardowns of the HY300 Pro family (Hotack/Magcubic
 * firmware on Allwinner H713 and the 2026 H726 build, see toolkit/README.md#sources) and are NOT yet confirmed on
 * The target unit (ADB is closed). Every list ends in label matching and a stock Android panel, so an unknown firmware
 * still lands somewhere useful. Replace guesses with inventory results (toolkit/adb/inventory.sh) when ADB works.
 *
 * Known HY300-family packages:
 * - ScreenCast: com.htc.samescreen (Feitu/mphotool front end; com.android.toofifi backend, com.mphotool.airplay/dlna),
 *   com.softwinner.miracastReceiver (Miracast). Older/other builds: eshare, hpplay (Lebo), waxrain, AirScreen.
 * - HDMI: com.softwinner.awlivetv/.MainActivity with --es input_source HDMI<n> (bare launches show "no signal");
 *   com.softwinner.awsource is the vendor source picker; com.softwinner.vis registers the HDMI TvInputServices.
 * - Keystone/focus: inside the Magcubic launcher com.htc.magcubicos on H726 (no separate activity); com.htc.htcsettings
 *   or com.softwinner.tcorrection on H713; Focus and Picture also live in com.android.tv.settings.
 * - TV Settings (com.android.tv.settings/.MainSettings) has no launcher icon on these builds.
 * - Stock launcher: com.htc.magcubicos (H726), com.htc.luminaos, com.htc.htclauncherhighenglishd08 (H713).
 */
export type SystemFeatureId =
  | 'screencast'
  | 'input-source'
  | 'projector-settings'
  | 'wifi'
  | 'bluetooth'
  | 'sound'
  | 'display'
  | 'settings'
  | 'files'
  | 'play-store'
  | 'stock-launcher';

export type LaunchTarget =
  | { pkg: string }
  | { intent: IntentSpec }
  | { settings: SettingsPanel }
  /** case-insensitive regex tested against installed app labels (vendor apps with unknown package ids) */
  | { labelMatch: string; exclude?: string }
  /** vendor HDMI viewer opened on the connected port: intent + extra <extra>=<prefix><port>. Needs bridge v2. */
  | { hdmi: { pkg: string; cls: string; extra: string; prefix: string } }
  /** the first HOME activity that is not HY300 OS (bridge v2), optionally preferring known packages */
  | { stockHome: true };

export interface SystemFeature {
  id: SystemFeatureId;
  label: string;
  description: string;
  icon: LucideIcon;
  targets: LaunchTarget[];
}

const TV_SETTINGS: IntentSpec = { pkg: 'com.android.tv.settings', cls: 'com.android.tv.settings.MainSettings' };
const homeOf = (pkg: string): IntentSpec => ({ action: 'android.intent.action.MAIN', categories: ['android.intent.category.HOME'], pkg });
/** labels that are never a projector/cast tool even if a regex matches */
const NOT_VENDOR_TOOL = 'hy300|chrome|youtube|netflix|projectivy|flauncher|kodi';

export const SYSTEM_FEATURES: Record<SystemFeatureId, SystemFeature> = {
  screencast: {
    id: 'screencast',
    label: 'ScreenCast',
    description: 'AirPlay, Miracast and DLNA from your phone or laptop',
    icon: Cast,
    targets: [
      { pkg: 'com.htc.samescreen' },
      { pkg: 'com.android.toofifi' },
      { pkg: 'com.ecloud.eshare.server' },
      { pkg: 'com.hpplay.happyplay.aw' },
      { pkg: 'com.hpplay.happycast' },
      { pkg: 'com.waxrain.airplaydmr2' },
      { pkg: 'com.ionitech.airscreen' },
      { labelMatch: 'screen ?cast|same ?screen|screen ?mirror|mirroring|airplay|eshare|happy ?cast|lebo|airscreen|投屏|同屏', exclude: NOT_VENDOR_TOOL },
      { pkg: 'com.softwinner.miracastReceiver' },
      { labelMatch: 'miracast|cast', exclude: NOT_VENDOR_TOOL },
    ],
  },
  'input-source': {
    id: 'input-source',
    label: 'Input',
    description: 'Switch to HDMI or USB',
    icon: MonitorSmartphone,
    targets: [
      { hdmi: { pkg: 'com.softwinner.awlivetv', cls: 'com.softwinner.awlivetv.MainActivity', extra: 'input_source', prefix: 'HDMI' } },
      { pkg: 'com.softwinner.awsource' },
      { intent: { pkg: 'com.softwinner.awsource', cls: 'com.softwinner.awsource.MainActivity' } },
      { pkg: 'com.softwinner.tvd' },
      { labelMatch: 'hdmi|input ?source|signal ?source|^source|信号源', exclude: NOT_VENDOR_TOOL },
      { settings: 'input' },
    ],
  },
  'projector-settings': {
    id: 'projector-settings',
    label: 'Projector',
    description: 'Keystone, focus, flip and rotation',
    icon: Crop,
    targets: [
      { pkg: 'com.htc.htcsettings' },
      { pkg: 'com.softwinner.tcorrection' },
      { labelMatch: 'keystone|trapezoid|projector ?set|projection|correction|梯形|投影', exclude: NOT_VENDOR_TOOL + '|launcher' },
      { intent: homeOf('com.htc.magcubicos') },
      { intent: homeOf('com.htc.luminaos') },
      { intent: TV_SETTINGS },
      { settings: 'display' },
    ],
  },
  wifi: { id: 'wifi', label: 'Wi‑Fi', description: 'Networks', icon: Wifi, targets: [] },
  bluetooth: { id: 'bluetooth', label: 'Bluetooth', description: 'Speakers, remotes, controllers', icon: Bluetooth, targets: [] },
  sound: { id: 'sound', label: 'Sound', description: 'Speaker and audio output', icon: Volume2, targets: [] },
  display: { id: 'display', label: 'Display', description: 'Resolution and picture', icon: SlidersHorizontal, targets: [] },
  settings: {
    id: 'settings',
    label: 'Android settings',
    description: 'Everything else',
    icon: Settings,
    targets: [{ intent: TV_SETTINGS }, { settings: 'main' }],
  },
  files: {
    id: 'files',
    label: 'Files',
    description: 'USB drives and local media',
    icon: FolderOpen,
    targets: [
      { pkg: 'com.softwinner.TvdFileManager' },
      { pkg: 'com.hisilicon.explorer' },
      { pkg: 'com.android.documentsui' },
      { pkg: 'com.google.android.documentsui' },
      { labelMatch: 'file|explorer|media ?center|文件', exclude: NOT_VENDOR_TOOL },
    ],
  },
  'play-store': {
    id: 'play-store',
    label: 'Play Store',
    description: 'Install apps',
    icon: ShoppingBag,
    targets: [{ pkg: 'com.android.vending' }, { labelMatch: 'play store|app ?store|market', exclude: NOT_VENDOR_TOOL }],
  },
  'stock-launcher': {
    id: 'stock-launcher',
    label: 'Stock home',
    description: 'Open the original launcher',
    icon: Home,
    targets: [
      { stockHome: true },
      { intent: homeOf('com.htc.magcubicos') },
      { intent: homeOf('com.htc.luminaos') },
      { intent: homeOf('com.htc.htclauncherhighenglishd08') },
      { intent: homeOf('com.google.android.tvlauncher') },
      { intent: homeOf('com.google.android.apps.tv.launcherx') },
      { labelMatch: 'launcher|home', exclude: 'hy300|projectivy|flauncher' },
      { settings: 'home' },
    ],
  },
};

/** Packages to prefer when several stock HOME activities exist (vendor launcher first). */
const STOCK_HOME_ORDER = ['com.htc.magcubicos', 'com.htc.luminaos', 'com.htc.htclauncherhighenglishd08', 'com.google.android.tvlauncher', 'com.google.android.apps.tv.launcherx'];
const HDMI_PORT_KEY = 'hy300-os:shell:hdmi-port';

function matchLabel(apps: AppInfo[], t: { labelMatch: string; exclude?: string }): AppInfo | undefined {
  const re = new RegExp(t.labelMatch, 'i');
  const ex = t.exclude ? new RegExp(t.exclude, 'i') : null;
  return apps.find((a) => re.test(a.label) && !(ex && (ex.test(a.label) || ex.test(a.pkg))));
}

/** Pick the HDMI port to open: a connected one (remember it), else the last one that was connected. */
function pickHdmiPort(inputs: TvInput[]): number | null {
  const hdmi = inputs.filter((i) => i.type === 'hdmi' && i.port != null);
  const live = hdmi.find((i) => i.state === 'connected') ?? hdmi.find((i) => i.state === 'standby');
  try {
    if (live?.port != null) {
      localStorage.setItem(HDMI_PORT_KEY, String(live.port));
      return live.port;
    }
    const last = Number(localStorage.getItem(HDMI_PORT_KEY));
    return hdmi.some((i) => i.port === last) ? last : null;
  } catch {
    return live?.port ?? null;
  }
}

function pickStockHome(homes: HomeApp[]): HomeApp | undefined {
  return [...homes].sort((a, b) => rank(a.pkg) - rank(b.pkg))[0];
  function rank(pkg: string) {
    const i = STOCK_HOME_ORDER.indexOf(pkg);
    return i < 0 ? STOCK_HOME_ORDER.length : i;
  }
}

export interface ResolvedFeature {
  feature: SystemFeature;
  /** always a plain pkg / intent / settings target (hdmi and stockHome are resolved to an intent) */
  target: LaunchTarget | null;
  /** resolved package when the target is an app */
  pkg?: string;
  /** human label of what was found ("ScreenCast", "HDMI 2", "MagcubicOS"), when known */
  label?: string;
}

/** Wave 5: screens HY300 OS owns; launchFeature routes these in-OS instead of opening stock Android settings. */
const IN_OS: Partial<Record<SystemFeatureId, () => boolean>> = {
  wifi: () => inOs('wifi'),
  bluetooth: () => inOs('bluetooth'),
  sound: () => inOs('sound'),
  display: () => inOs('settings', { section: 'display' }),
};

/** The four in-OS route ids arrive in RouteId with the Wave 5 screens (store.ts, W5-B). */
function inOs(route: string, params?: RouteParams): boolean {
  useOs.getState().navigate(route as RouteId, params);
  return true;
}

/** Resolve the first working target for a feature against the installed app list. */
export async function resolveFeature(id: SystemFeatureId, apps?: AppInfo[]): Promise<ResolvedFeature> {
  const feature = SYSTEM_FEATURES[id];
  if (IN_OS[id]) return { feature, target: null, label: 'HY300 OS' };
  const list = apps ?? (await native.listApps());
  const labelOf = (pkg: string) => list.find((a) => a.pkg === pkg)?.label;
  for (const t of feature.targets) {
    if ('pkg' in t) {
      if (list.some((a) => a.pkg === t.pkg)) return { feature, target: t, pkg: t.pkg, label: labelOf(t.pkg) };
    } else if ('labelMatch' in t) {
      const hit = matchLabel(list, t);
      if (hit) return { feature, target: { pkg: hit.pkg }, pkg: hit.pkg, label: hit.label };
    } else if ('hdmi' in t) {
      const port = pickHdmiPort(await native.listTvInputs());
      if (port == null) continue;
      const intent: IntentSpec = {
        pkg: t.hdmi.pkg,
        cls: t.hdmi.cls,
        extras: { [t.hdmi.extra]: t.hdmi.prefix + port },
        flags: INTENT_FLAGS.NEW_TASK | INTENT_FLAGS.CLEAR_TASK,
      };
      if (await native.canLaunch(intent)) return { feature, target: { intent }, pkg: t.hdmi.pkg, label: 'HDMI ' + port };
    } else if ('stockHome' in t) {
      const home = pickStockHome(await native.listHomeApps());
      if (home) {
        const intent: IntentSpec = { ...homeOf(home.pkg), cls: home.cls };
        return { feature, target: { intent }, pkg: home.pkg, label: home.label };
      }
    } else if ('intent' in t) {
      if (await native.canLaunch(t.intent)) return { feature, target: t, pkg: t.intent.pkg, label: t.intent.pkg ? labelOf(t.intent.pkg) : undefined };
    } else if ('settings' in t) {
      return { feature, target: t };
    }
  }
  return { feature, target: null };
}

/** Launch a built-in feature. Returns false when nothing on the device can handle it (show fallback guidance). */
export async function launchFeature(id: SystemFeatureId): Promise<boolean> {
  const inOs = IN_OS[id];
  if (inOs) {
    const ok = inOs();
    if (ok) useOs.getState().pushRecent('feature:' + id);
    return ok;
  }
  const { target } = await resolveFeature(id);
  if (!target) return false;
  let ok = false;
  if ('pkg' in target) ok = await native.launchApp(target.pkg);
  else if ('intent' in target) ok = await native.launchIntent(target.intent);
  else if ('settings' in target) ok = await native.openSettings(target.settings);
  if (ok) useOs.getState().pushRecent('feature:' + id);
  return ok;
}
