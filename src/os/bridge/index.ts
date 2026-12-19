import type {
  AppInfo,
  AudioState,
  BluetoothState,
  BtEnableResult,
  BtPairResult,
  BtScanResult,
  DeviceInfo,
  HomeApp,
  IntentSpec,
  MemoryUsage,
  PermissionState,
  PermissionWhich,
  PowerResult,
  PowerState,
  RawNativeBridge,
  RemoteInfo,
  SettingsPanel,
  StorageState,
  SystemInfo,
  SystemStatus,
  TvInput,
  UpdateCheckResult,
  UpdateInstallResult,
  WifiPanelResult,
  WifiScanResult,
  WifiState,
} from './types';
import { createMockBridge, installMockEvents } from './mock';

export * from './types';
export { onNativeEvent, emitNativeEvent } from './events';

declare global {
  interface Window {
    Hy300Native?: RawNativeBridge;
  }
}

/** True when running inside the Android shell. */
export const isNative = typeof window !== 'undefined' && !!window.Hy300Native;

const raw: RawNativeBridge = isNative ? window.Hy300Native! : createMockBridge();
if (!isNative) installMockEvents();

function parse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

function safe<T>(fn: () => T, fallback: T): Promise<T> {
  try {
    return Promise.resolve(fn());
  } catch (e) {
    console.error('[bridge]', e);
    return Promise.resolve(fallback);
  }
}

const wifiUnavailable: WifiState = {
  supported: false,
  enabled: false,
  type: 'none',
  connected: false,
  scanning: false,
  results: [],
  permissions: { nearbyWifi: false, fineLocation: false, locationEnabled: false, canScan: false },
  error: 'unavailable',
};

const bluetoothUnavailable: BluetoothState = {
  supported: false,
  enabled: null,
  scanning: false,
  permissions: { connect: false, scan: false },
  bonded: [],
  discovered: [],
  error: 'unavailable',
};

const audioUnavailable: AudioState = {
  volume: { level: 0, max: 0, muted: false },
  volumeFixed: false,
  outputs: [],
  currentOutputId: null,
  error: 'unavailable',
};

const storageUnavailable: StorageState = {
  internal: { totalBytes: 0, freeBytes: 0, usedBytes: 0 },
  volumes: [],
  usageStats: false,
  apps: [],
  error: 'unavailable',
};

const powerUnavailable: PowerState = {
  state: 'awake',
  awake: true,
  canShutOff: false,
  canWake: false,
  method: 'none',
  canWrite: false,
  writeRequestable: false,
};

const powerUnsupported: PowerResult = {
  ok: false,
  reason: 'unsupported',
  error: "This projector's HY300 OS shell is too old for power controls. Update it once from the installer.",
};

const permissionsFallback: PermissionState = {
  nearbyWifi: false,
  fineLocation: false,
  locationEnabled: false,
  bluetoothScan: false,
  bluetoothConnect: false,
  writeSettings: false,
  usageStats: false,
};

/** Older shell: synthesize what it still knows (getInfo/getStatus) so About never renders blanks. */
function systemInfoFallback(): SystemInfo {
  const info = parse<DeviceInfo | null>(raw.getInfo(), null);
  const status = parse<SystemStatus | null>(raw.getStatus(), null);
  return {
    manufacturer: info?.manufacturer ?? '',
    model: info?.model ?? '',
    androidRelease: info?.release ?? '',
    sdkInt: info?.sdkInt ?? 0,
    uptimeMs: 0,
    hy300Version: info?.appVersion ?? '',
    hy300VersionCode: 0,
    bridgeVersion: info?.bridgeVersion ?? 0,
    displayWidth: info?.displayWidth ?? 0,
    displayHeight: info?.displayHeight ?? 0,
    densityDpi: 0,
    totalRamBytes: info?.totalRamBytes ?? 0,
    storageTotalBytes: status?.storage.totalBytes ?? 0,
    storageFreeBytes: status?.storage.freeBytes ?? 0,
    wifiSsid: status?.network.ssid,
    ip: status?.network.ip,
  };
}

/** The only supported way to call native. All methods are async and never throw. */
export const native = {
  isNative,
  getInfo: (): Promise<DeviceInfo | null> => safe(() => parse<DeviceInfo | null>(raw.getInfo(), null), null),
  getStatus: (): Promise<SystemStatus | null> => safe(() => parse<SystemStatus | null>(raw.getStatus(), null), null),
  listApps: (): Promise<AppInfo[]> => safe(() => parse<AppInfo[]>(raw.listApps(), []), []),
  launchApp: (pkg: string) => safe(() => raw.launchApp(pkg), false),
  launchIntent: (spec: IntentSpec) => safe(() => raw.launchIntent(JSON.stringify(spec)), false),
  canLaunch: (spec: IntentSpec) => safe(() => raw.canLaunch(JSON.stringify(spec)), false),
  openUrl: (url: string) => safe(() => raw.openUrl(url), false),
  openSettings: (panel: SettingsPanel) => safe(() => raw.openSettings(panel), false),
  openWifiSettings: () => safe(() => raw.openWifiSettings(), false),
  setHome: () => safe(() => raw.setHome(), false),
  isDefaultHome: () => safe(() => raw.isDefaultHome(), false),
  setBrightness: (v: number) => safe(() => raw.setBrightness(Math.max(0, Math.min(1, v))), false),
  setVolume: (v: number) => safe(() => raw.setVolume(Math.max(0, Math.min(1, v))), false),
  setKeepScreenOn: (on: boolean) => safe(() => raw.setKeepScreenOn(on), undefined),
  /** v2: HDMI/AV inputs with live state ([] on a v1 shell or a firmware without TV inputs). */
  listTvInputs: (): Promise<TvInput[]> => safe(() => (raw.listTvInputs ? parse<TvInput[]>(raw.listTvInputs(), []) : []), []),
  /** v2: HOME activities other than HY300 OS ([] on a v1 shell). */
  listHomeApps: (): Promise<HomeApp[]> => safe(() => (raw.listHomeApps ? parse<HomeApp[]>(raw.listHomeApps(), []) : []), []),
  /** v2: open the stock launcher. false on a v1 shell (use launchFeature('stock-launcher'), which also covers v1). */
  openStockHome: () => safe(() => (raw.openStockHome ? raw.openStockHome() : false), false),
  /** v2: the launcher process's own memory (null on a v1 shell). */
  getMemoryUsage: (): Promise<MemoryUsage | null> =>
    safe(() => (raw.getMemoryUsage ? parse<MemoryUsage | null>(raw.getMemoryUsage(), null) : null), null),
  /** v3: HY300 Remote server info (null on a v1/v2 shell). */
  getRemoteInfo: (): Promise<RemoteInfo | null> =>
    safe(() => (raw.getRemoteInfo ? parse<RemoteInfo | null>(raw.getRemoteInfo(), null) : null), null),
  /** v3: report launcher state (theme, route, favorites, ...) for the remote's GET /api/state. */
  remotePublishState: (state: unknown) =>
    safe(() => (raw.remotePublishState ? raw.remotePublishState(JSON.stringify(state)) : false), false),
  /** v3: tell the shell the remote command handler is live (flushes commands queued while backgrounded). */
  remoteReady: () => {
    try {
      raw.remoteReady?.();
    } catch {
      /* ignore */
    }
  },
  /** v4: ask the release host for a newer build (plain error result on an older shell). */
  checkForUpdate: (): Promise<UpdateCheckResult> => {
    const info = parse<DeviceInfo | null>(raw.getInfo(), null);
    const current = { versionCode: 0, versionName: info?.appVersion ?? '' };
    if (!raw.checkForUpdate) {
      return Promise.resolve({
        status: 'error',
        current,
        error: "This projector's HY300 OS shell is too old to check for updates. Update it once from the installer, then updates work from here.",
      });
    }
    const fallback: UpdateCheckResult = { status: 'error', current, error: "Couldn't check for updates. Try again." };
    const run = () => safe(() => parse<UpdateCheckResult>(raw.checkForUpdate!(), fallback), fallback);
    // Browser preview: a short pause so the Checking… state is visible like it is on the projector's network.
    if (!isNative) return new Promise((resolve) => window.setTimeout(() => resolve(run()), 500));
    return run();
  },
  /** v5: Wi-Fi state, scan and the official system panel (SSID/IP/gateway/DNS/results + scan status). */
  wifi: {
    getState: (): Promise<WifiState> =>
      safe(
        () =>
          raw.getWifiState
            ? parse<WifiState>(raw.getWifiState(), wifiUnavailable)
            : wifiUnavailable,
        wifiUnavailable,
      ),
    scan: (): Promise<WifiScanResult> =>
      safe(
        () => (raw.scanWifi ? parse<WifiScanResult>(raw.scanWifi(), { ok: false, reason: 'error' }) : { ok: false, reason: 'error' }),
        { ok: false, reason: 'error' },
      ),
    openPanel: (): Promise<WifiPanelResult> =>
      safe(
        () => (raw.openWifiPanel ? parse<WifiPanelResult>(raw.openWifiPanel(), { ok: false, panel: 'none' }) : { ok: false, panel: 'none' }),
        { ok: false, panel: 'none' },
      ),
  },
  /** v5: Bluetooth adapter, bonded/discovered devices, discovery and pairing + the OS-limited settings row. */
  bluetooth: {
    getState: (): Promise<BluetoothState> =>
      safe(
        () =>
          raw.getBluetoothState
            ? parse<BluetoothState>(raw.getBluetoothState(), bluetoothUnavailable)
            : bluetoothUnavailable,
        bluetoothUnavailable,
      ),
    scan: (): Promise<BtScanResult> =>
      safe(
        () => (raw.scanBluetooth ? parse<BtScanResult>(raw.scanBluetooth(), { ok: false, reason: 'unavailable' }) : { ok: false, reason: 'unavailable' }),
        { ok: false, reason: 'unavailable' },
      ),
    stopScan: () => {
      try {
        raw.stopBluetoothScan?.();
      } catch {
        /* ignore */
      }
    },
    pair: (address: string): Promise<BtPairResult> =>
      safe(
        () => (raw.pairBluetooth ? parse<BtPairResult>(raw.pairBluetooth(address), { ok: false, reason: 'fail' }) : { ok: false, reason: 'fail' }),
        { ok: false, reason: 'fail' },
      ),
    requestEnable: (): Promise<BtEnableResult> =>
      safe(
        () => (raw.requestBluetoothEnable ? parse<BtEnableResult>(raw.requestBluetoothEnable(), { ok: false, reason: 'unavailable' }) : { ok: false, reason: 'unavailable' }),
        { ok: false, reason: 'unavailable' },
      ),
    openSettings: () => safe(() => (raw.openBluetoothSettings ? raw.openBluetoothSettings() : false), false),
  },
  /** v5: media volume, mute, test tone and output devices. volumeFixed is true on fixed-volume TV images. */
  audio: {
    getState: (): Promise<AudioState> =>
      safe(
        () => (raw.getAudioState ? parse<AudioState>(raw.getAudioState(), audioUnavailable) : audioUnavailable),
        audioUnavailable,
      ),
    setVolume: (v: number) => safe(() => raw.setVolume(Math.max(0, Math.min(1, v))), false),
    setMuted: (muted: boolean) => safe(() => (raw.setAudioMuted ? raw.setAudioMuted(muted) : false), false),
    testSound: () => safe(() => (raw.playTestSound ? raw.playTestSound() : false), false),
  },
  /** v5: internal storage, mounted volumes and per-app sizes (apps empty without the usage-stats appop). */
  storage: {
    getState: (): Promise<StorageState> =>
      safe(
        () => (raw.getStorageState ? parse<StorageState>(raw.getStorageState(), storageUnavailable) : storageUnavailable),
        storageUnavailable,
      ),
  },
  /** v5: full system facts for About (build, kernel, display, RAM, storage, app/bridge versions). */
  system: {
    getInfo: (): Promise<SystemInfo> =>
      safe(() => {
        if (raw.getSystemInfo) return parse<SystemInfo>(raw.getSystemInfo(), systemInfoFallback());
        return systemInfoFallback();
      }, systemInfoFallback()),
  },
  /** v5: runtime/special permissions the system screens depend on. */
  permissions: {
    getState: (): Promise<PermissionState> =>
      safe(
        () => (raw.getPermissionState ? parse<PermissionState>(raw.getPermissionState(), permissionsFallback) : permissionsFallback),
        permissionsFallback,
      ),
    request: (which: PermissionWhich) =>
      safe(() => (raw.requestPermission ? raw.requestPermission(which) : false), false),
  },
  /** v6: projector power — standby (lamp off) via the screen-timeout idle path, wake via timeout restore + turn-screen-on activity. */
  power: {
    getState: (): Promise<PowerState> =>
      safe(
        () => (raw.getPowerState ? parse<PowerState>(raw.getPowerState(), powerUnavailable) : powerUnavailable),
        powerUnavailable,
      ),
    shutOff: (): Promise<PowerResult> =>
      safe(
        () => (raw.powerShutOff ? parse<PowerResult>(raw.powerShutOff(), powerUnsupported) : powerUnsupported),
        powerUnsupported,
      ),
    wake: (): Promise<PowerResult> =>
      safe(
        () => (raw.powerWake ? parse<PowerResult>(raw.powerWake(), powerUnsupported) : powerUnsupported),
        powerUnsupported,
      ),
    requestWrite: (): Promise<PowerResult> =>
      safe(
        () => (raw.powerRequestWrite ? parse<PowerResult>(raw.powerRequestWrite(), powerUnsupported) : powerUnsupported),
        powerUnsupported,
      ),
  },
  /** v4: download, verify and install an update in place. Progress and results arrive as 'update' events. */
  installUpdate: (url: string, sha256: string): Promise<UpdateInstallResult> => {
    if (!raw.installUpdate) {
      return Promise.resolve({
        started: false,
        error: "This projector's HY300 OS shell is too old to install updates in place. Update it once from the installer.",
      });
    }
    const fallback: UpdateInstallResult = { started: false, error: "The update couldn't be started. Try again." };
    return safe(() => parse<UpdateInstallResult>(raw.installUpdate!(url, sha256), fallback), fallback);
  },
  log: (level: 'debug' | 'info' | 'warn' | 'error', message: string) => {
    try {
      raw.log(level, message);
    } catch {
      /* ignore */
    }
  },
};
