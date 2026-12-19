import type {
  AppInfo,
  AudioState,
  BluetoothState,
  BtDevice,
  DeviceInfo,
  HomeApp,
  IntentSpec,
  MemoryUsage,
  PermissionState,
  PowerState,
  RawNativeBridge,
  SettingsPanel,
  StorageState,
  SystemInfo,
  SystemStatus,
  TvInput,
  WifiNetwork,
  WifiState,
} from './types';
import { BRIDGE_VERSION } from './types';
import { emitNativeEvent } from './events';

/**
 * Browser preview mock. Mirrors what the HY300 Pro is expected to report so screens look real in Chrome/screenshots.
 * Side effects (launching, settings) emit a 'mock-action' DOM event the shell turns into a toast.
 */
const MOCK_APPS: AppInfo[] = [
  { pkg: 'com.google.android.youtube.tv', label: 'YouTube', isSystem: false, isTv: true },
  { pkg: 'com.netflix.ninja', label: 'Netflix', isSystem: false, isTv: true },
  { pkg: 'com.amazon.amazonvideo.livingroom', label: 'Prime Video', isSystem: false, isTv: true },
  { pkg: 'com.disney.disneyplus', label: 'Disney+', isSystem: false, isTv: true },
  { pkg: 'com.spotify.tv.android', label: 'Spotify', isSystem: false, isTv: true },
  { pkg: 'com.plexapp.android', label: 'Plex', isSystem: false, isTv: true },
  { pkg: 'org.xbmc.kodi', label: 'Kodi', isSystem: false, isTv: true },
  { pkg: 'com.htc.samescreen', label: 'ScreenCast', isSystem: true, isTv: true },
  { pkg: 'com.android.chrome', label: 'Chrome', isSystem: false, isTv: false },
  { pkg: 'com.android.tv.settings', label: 'Settings', isSystem: true, isTv: true },
  { pkg: 'com.softwinner.TvdFileManager', label: 'File Manager', isSystem: true, isTv: true },
  { pkg: 'com.android.vending', label: 'Google Play Store', isSystem: true, isTv: true },
];

/** What the 2026 HY300 Pro (H726) firmware registers: three HDMI services, one wired port (HDMI 2). */
const MOCK_INPUTS: TvInput[] = [
  { id: 'com.softwinner.vis/.HdmiInputService/HW1', label: 'HDMI 1', type: 'hdmi', state: 'disconnected', pkg: 'com.softwinner.vis', isPassthrough: true, port: 1 },
  { id: 'com.softwinner.vis/.HdmiInputService/HW2', label: 'HDMI 2', type: 'hdmi', state: 'connected', pkg: 'com.softwinner.vis', isPassthrough: true, port: 2 },
  { id: 'com.softwinner.vis/.HdmiInputService/HW3', label: 'HDMI 3', type: 'hdmi', state: 'disconnected', pkg: 'com.softwinner.vis', isPassthrough: true, port: 3 },
];

/** Vendor activities without a launcher icon that the HY300 Pro firmware ships (launchable by explicit intent). */
const MOCK_VENDOR: Record<string, string> = {
  'com.softwinner.awlivetv': 'HDMI input',
  'com.htc.magcubicos': 'MagcubicOS',
  'com.android.tv.settings': 'Settings',
};

const MOCK_HOMES: HomeApp[] = [{ pkg: 'com.htc.magcubicos', cls: 'com.htc.magcubicos.activity.MainActivity', label: 'MagcubicOS' }];

const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem('hy300-os:mock:' + k);
      return v == null ? d : (JSON.parse(v) as T);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem('hy300-os:mock:' + k, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  },
};

function act(message: string): boolean {
  window.dispatchEvent(new CustomEvent('hy300:mock-action', { detail: { message } }));
  return true;
}

const MOCK_UPDATE_CURRENT = { versionCode: 10, versionName: '0.6.0' };
const MOCK_UPDATE_LATEST = {
  versionCode: 11,
  versionName: '0.6.1',
  notes: 'Faster Home, Weather widget fixes, and a quieter Remote.',
  size: 381_440,
  url: 'https://hy300-os-releases.exe.xyz/hy300-os-0.6.1.apk',
  sha256: '3f6c0d1a9b7e4c25a8d1f0e6b9c47a2d8e5f1b3c6d9a0e2f4b7c8d1a3e5f7b9c',
  publishedAt: '2026-12-21T17:00:00Z',
};
const MOCK_DOWNLOAD_STEPS = [8, 21, 36, 42, 58, 73, 88, 100];

const MB = 1024 * 1024;
const GB = 1000 * 1000 * 1000;

const MOCK_WIFI_RESULTS: WifiNetwork[] = [
  { ssid: 'Home-5G', bssid: 'a4:2b:8c:1f:3d:90', security: 'wpa2', level: 4, frequency: 5180, connected: true },
  { ssid: 'Home-2.4G', bssid: 'a4:2b:8c:1f:3d:91', security: 'wpa2', level: 3, frequency: 2437 },
  { ssid: 'NETGEAR-A7F2', bssid: 'c0:ff:ee:01:a7:f2', security: 'wpa2', level: 1, frequency: 2412 },
  { ssid: 'xfinitywifi', bssid: '10:05:ca:22:31:44', security: 'open', level: 2, frequency: 5745 },
  { ssid: 'ATT-WIFI-9C3E', bssid: '44:ad:d9:9c:3e:10', security: 'wpa2', level: 2, frequency: 2462 },
];

const MOCK_BT_BONDED: BtDevice[] = [
  { address: 'A4:5E:60:12:34:56', name: 'JBL Flip 6', type: 'classic', kind: 'speaker', bond: 'bonded', connected: null },
  { address: 'F0:13:C3:AB:CD:EF', name: 'Fire TV Remote', type: 'classic', kind: 'remote', bond: 'bonded', connected: null },
];
const MOCK_BT_DISCOVERED: BtDevice[] = [
  { address: '28:95:29:0C:4A:11', name: 'Soundcore 3', type: 'classic', kind: 'speaker', bond: 'none', connected: null },
  { address: '3C:5A:B4:77:01:9E', name: 'Pixel 9', type: 'classic', kind: 'phone', bond: 'none', connected: null },
  { address: '7C:ED:8D:55:A0:2B', name: 'Xbox Wireless Controller', type: 'le', kind: 'controller', bond: 'none', connected: null },
];

const MOCK_PERMISSIONS: PermissionState = {
  nearbyWifi: true,
  fineLocation: true,
  locationEnabled: true,
  bluetoothScan: true,
  bluetoothConnect: true,
  writeSettings: true,
  usageStats: true,
};

const MOCK_STORAGE_APPS = [
  { pkg: 'com.google.android.youtube.tv', label: 'YouTube', bytes: 412 * MB, isSystem: false },
  { pkg: 'com.netflix.ninja', label: 'Netflix', bytes: 388 * MB, isSystem: false },
  { pkg: 'com.android.chrome', label: 'Chrome', bytes: 221 * MB, isSystem: false },
  { pkg: 'com.spotify.tv.android', label: 'Spotify', bytes: 184 * MB, isSystem: false },
  { pkg: 'com.amazon.amazonvideo.livingroom', label: 'Prime Video', bytes: 156 * MB, isSystem: false },
];

/** Preview scenarios: up_to_date (default), available, error, install_error. Override with ?update=… or localStorage. */
function updateScenario(): string {
  try {
    const q = new URLSearchParams(window.location.search).get('update');
    if (q) return q;
  } catch {
    /* ignore */
  }
  return store.get('updateScenario', 'up_to_date');
}

export function createMockBridge(): RawNativeBridge {
  let mockInstalling = false;
  let wifiScanning = false;
  let wifiLastScanAt: number | undefined;
  let btEnabled = true;
  let btScanning = false;
  let btDiscovered: BtDevice[] = [];
  let btBonded: BtDevice[] = MOCK_BT_BONDED.map((d) => ({ ...d }));
  let btScanStart: number | undefined;
  let btScanDone: number | undefined;
  // Power preview scenarios: ?power=asleep | ?power=no-write (default awake + system-settings access);
  // click Shut off / Power on to change.
  const powerParam = (() => {
    try {
      return new URLSearchParams(window.location.search).get('power') || '';
    } catch {
      return '';
    }
  })();
  let powerAwake = powerParam === 'asleep' ? false : store.get('powerAwake', true);
  let powerWrite = powerParam === 'no-write' || powerParam === 'no-admin' ? false : store.get('powerWrite', true);
  const powerState = (): PowerState => ({
    state: powerAwake ? 'awake' : 'asleep',
    awake: powerAwake,
    canShutOff: powerWrite,
    canWake: true,
    method: 'standby',
    canWrite: powerWrite,
    writeRequestable: !powerWrite,
  });
  const powerResult = (ok: boolean, extra: Record<string, unknown> = {}) => JSON.stringify({ ok, ...extra, state: powerState() });
  const info: DeviceInfo = {
    platform: 'browser',
    bridgeVersion: BRIDGE_VERSION,
    appVersion: '0.6.0',
    sdkInt: 0,
    release: '14',
    manufacturer: 'Magcubic',
    model: 'HY300 Pro (preview)',
    displayWidth: 1280,
    displayHeight: 720,
    totalRamBytes: 1024 * 1024 * 1024,
  };
  return {
    getInfo: () => JSON.stringify(info),
    getStatus: () => {
      const s: SystemStatus = {
        time: Date.now(),
        network: { connected: true, type: 'wifi', ssid: 'Home-5G', ip: '192.168.1.48', signal: 4 },
        bluetooth: { enabled: true, connectedDevices: 0 },
        volume: { level: Math.round(store.get('volume', 0.6) * 15), max: 15, muted: store.get('muted', false) },
        brightness: store.get('brightness', 0.8),
        storage: { freeBytes: 3.1e9, totalBytes: 8e9 },
        memory: { availBytes: 3.6e8, totalBytes: 1.07e9, lowMemory: false },
        isDefaultHome: store.get('isHome', false),
      };
      return JSON.stringify(s);
    },
    listApps: () => JSON.stringify(MOCK_APPS),
    launchApp: (pkg) => act('Launching ' + (MOCK_APPS.find((a) => a.pkg === pkg)?.label ?? pkg)),
    launchIntent: (json) => {
      const spec = JSON.parse(json) as IntentSpec;
      if (spec.action === 'android.intent.action.DELETE' && spec.data?.startsWith('package:')) {
        const pkg = spec.data.slice('package:'.length);
        const label = MOCK_APPS.find((a) => a.pkg === pkg)?.label ?? pkg;
        return act('Uninstall ' + label + ' (preview)');
      }
      const name = MOCK_APPS.find((a) => a.pkg === spec.pkg)?.label ?? (spec.pkg && MOCK_VENDOR[spec.pkg]) ?? spec.pkg ?? spec.action;
      return act('Opening ' + name + (spec.extras ? ' ' + Object.values(spec.extras).join(' ') : ''));
    },
    canLaunch: (json) => {
      const spec = JSON.parse(json) as IntentSpec;
      return !spec.pkg || spec.pkg in MOCK_VENDOR || MOCK_APPS.some((a) => a.pkg === spec.pkg);
    },
    openUrl: (url) => act('Open ' + url),
    openSettings: (panel: string) => act('Android settings: ' + (panel as SettingsPanel)),
    openWifiSettings: () => act('Android settings: wifi'),
    setHome: () => {
      store.set('isHome', true);
      return act('HY300 OS set as home');
    },
    isDefaultHome: () => store.get('isHome', false),
    setBrightness: (v) => {
      store.set('brightness', v);
      return true;
    },
    setVolume: (v) => {
      store.set('volume', v);
      return true;
    },
    setKeepScreenOn: () => {},
    listTvInputs: () => JSON.stringify(MOCK_INPUTS),
    listHomeApps: () => JSON.stringify(MOCK_HOMES),
    openStockHome: () => act('Opening MagcubicOS'),
    getMemoryUsage: () => {
      const m: MemoryUsage = {
        appPssKb: 31_000,
        javaHeapKb: 4_200,
        nativeHeapKb: 9_800,
        availBytes: 3.6e8,
        totalBytes: 1.07e9,
        thresholdBytes: 1.3e8,
        lowMemory: false,
        isLowRamDevice: true,
        memoryClassMb: 96,
      };
      return JSON.stringify(m);
    },
    getRemoteInfo: () => {
      const token = 'preview-token-0000000000000000';
      return JSON.stringify({
        port: 8787,
        token,
        urls: [`http://100.64.0.12:8787/?t=${token}`, `http://192.168.1.48:8787/?t=${token}`],
        running: true,
        addresses: [
          { ip: '100.64.0.12', kind: 'tailscale', iface: 'tun0' },
          { ip: '192.168.1.48', kind: 'wifi', iface: 'wlan0' },
        ],
      });
    },
    remotePublishState: (json) => {
      try {
        store.set('remoteState', JSON.parse(json));
      } catch {
        store.set('remoteState', json);
      }
      return true;
    },
    remoteReady: () => {
      // Browser preview: a test or the console can dispatch commands with
      //   window.dispatchEvent(new CustomEvent('hy300:remote-command', { detail: { type: 'announce', text: 'Hi' } }))
      // or call window.__hy300Remote(...) directly once the launcher mounts.
    },
    getWifiState: () => {
      const results = MOCK_WIFI_RESULTS.map((n) => ({ ...n, connected: n.ssid === 'Home-5G' }));
      const s: WifiState = {
        supported: true,
        enabled: true,
        type: 'wifi',
        connected: true,
        validated: true,
        ssid: 'Home-5G',
        bssid: 'a4:2b:8c:1f:3d:90',
        signal: 4,
        frequency: 5180,
        linkSpeedMbps: 433,
        security: 'wpa2',
        ip: '192.168.1.48',
        gateway: '192.168.1.1',
        dns: ['1.1.1.1'],
        scanning: wifiScanning,
        lastScanAt: wifiLastScanAt,
        results,
        permissions: { nearbyWifi: true, fineLocation: true, locationEnabled: true, canScan: true },
      };
      return JSON.stringify(s);
    },
    scanWifi: () => {
      if (!wifiScanning) {
        wifiScanning = true;
        window.setTimeout(() => {
          emitNativeEvent('wifi-scan', { scanning: true, results: [] });
        }, 0);
        window.setTimeout(() => {
          wifiScanning = false;
          wifiLastScanAt = Date.now();
          const results = MOCK_WIFI_RESULTS.map((n) => ({ ...n, connected: n.ssid === 'Home-5G' }));
          emitNativeEvent('wifi-scan', { scanning: false, results, at: wifiLastScanAt });
        }, 50);
      }
      return JSON.stringify({ ok: true });
    },
    openWifiPanel: () => {
      act('Opening Wi‑Fi controls (preview)');
      return JSON.stringify({ ok: true, panel: 'internet' });
    },
    getBluetoothState: () => {
      const s: BluetoothState = {
        supported: true,
        enabled: btEnabled,
        scanning: btScanning,
        adapterName: 'HY300 Pro',
        permissions: { connect: true, scan: true },
        bonded: btBonded.map((d) => ({ ...d })),
        discovered: btDiscovered.map((d) => ({ ...d })),
      };
      return JSON.stringify(s);
    },
    scanBluetooth: () => {
      if (!btEnabled) return JSON.stringify({ ok: false, reason: 'off' });
      if (btScanning) return JSON.stringify({ ok: true });
      btScanning = true;
      btDiscovered = [];
      btScanStart = window.setTimeout(() => {
        emitNativeEvent('bluetooth-scan', { scanning: true, devices: [] });
      }, 0);
      btScanDone = window.setTimeout(() => {
        btScanning = false;
        btDiscovered = MOCK_BT_DISCOVERED.map((d) => ({ ...d }));
        emitNativeEvent('bluetooth-scan', { scanning: false, devices: btDiscovered.map((d) => ({ ...d })) });
      }, 50);
      return JSON.stringify({ ok: true });
    },
    stopBluetoothScan: () => {
      if (btScanStart != null) window.clearTimeout(btScanStart);
      if (btScanDone != null) window.clearTimeout(btScanDone);
      btScanStart = undefined;
      btScanDone = undefined;
      btScanning = false;
      emitNativeEvent('bluetooth-scan', { scanning: false, devices: btDiscovered.map((d) => ({ ...d })) });
    },
    pairBluetooth: (address: string) => {
      if (btBonded.some((d) => d.address === address)) return JSON.stringify({ ok: false, reason: 'bonded' });
      const dev = btDiscovered.find((d) => d.address === address);
      if (!dev) return JSON.stringify({ ok: false, reason: 'not-found' });
      btDiscovered = btDiscovered.filter((d) => d.address !== address);
      btBonded = [...btBonded, { ...dev, bond: 'bonded', connected: null }];
      emitNativeEvent('bluetooth-bond', { address, name: dev.name, state: 'bonded' });
      return JSON.stringify({ ok: true });
    },
    requestBluetoothEnable: () => {
      btEnabled = true;
      emitNativeEvent('bluetooth-state', { supported: true, enabled: true });
      return JSON.stringify({ ok: true });
    },
    openBluetoothSettings: () => act('Android Bluetooth settings (preview)'),
    getAudioState: () => {
      const s: AudioState = {
        volume: { level: Math.round(store.get('volume', 0.6) * 15), max: 15, muted: store.get('muted', false) },
        volumeFixed: false,
        outputs: [
          { id: 1, name: 'Built-in speaker', type: 'builtin_speaker', active: true },
          { id: 2, name: 'HDMI audio', type: 'hdmi', active: false },
        ],
        currentOutputId: 1,
      };
      return JSON.stringify(s);
    },
    setAudioMuted: (muted: boolean) => {
      store.set('muted', muted);
      return true;
    },
    playTestSound: () => act('Playing a test tone (preview)'),
    getStorageState: () => {
      const s: StorageState = {
        internal: { totalBytes: 8 * GB, freeBytes: 3.1 * GB, usedBytes: 8 * GB - 3.1 * GB },
        volumes: [
          { id: 'usb-1', name: 'USB drive', removable: true, primary: false, state: 'mounted', totalBytes: 32 * GB, freeBytes: 18.2 * GB },
        ],
        usageStats: true,
        apps: MOCK_STORAGE_APPS,
        appCount: MOCK_STORAGE_APPS.length,
      };
      return JSON.stringify(s);
    },
    getSystemInfo: () => {
      const s: SystemInfo = {
        manufacturer: 'Magcubic',
        model: 'HY300 Pro',
        brand: 'HY300 Pro (preview)',
        device: 'HY300 Pro (preview)',
        hardware: 'sun50iw15p1',
        androidRelease: '14',
        sdkInt: 0,
        securityPatch: '2026-03-01',
        buildId: 'PREVIEW',
        fingerprint: 'magcubic/hy300pro/hy300pro:14/UP1A.231005.007/PREVIEW:user/release-keys',
        kernelVersion: '5.15.0-preview',
        abi: 'armeabi-v7a',
        uptimeMs: 8_040_000,
        hy300Version: '0.6.0',
        hy300VersionCode: 10,
        bridgeVersion: BRIDGE_VERSION,
        displayWidth: 1280,
        displayHeight: 720,
        densityDpi: 240,
        refreshRate: 60,
        totalRamBytes: 1024 * 1024 * 1024,
        availRamBytes: 386_547_056,
        storageTotalBytes: 8 * GB,
        storageFreeBytes: 3.1 * GB,
        wifiSsid: 'Home-5G',
        ip: '192.168.1.48',
        bluetoothName: 'HY300 Pro',
      };
      return JSON.stringify(s);
    },
    getPermissionState: () => JSON.stringify(MOCK_PERMISSIONS),
    requestPermission: (which: string) => {
      if (which !== 'wifi' && which !== 'bluetooth') return false;
      act(which === 'wifi' ? 'Allow nearby devices (preview)' : 'Allow Bluetooth devices (preview)');
      emitNativeEvent('permission-result', { which, granted: true, state: MOCK_PERMISSIONS });
      return true;
    },
    getPowerState: () => JSON.stringify(powerState()),
    powerShutOff: () => {
      if (!powerAwake) return powerResult(true, { already: true });
      if (!powerWrite) return powerResult(false, { reason: 'no-write', error: "Power control isn't set up yet." });
      powerAwake = false;
      store.set('powerAwake', false);
      emitNativeEvent('power-state', powerState());
      return powerResult(true);
    },
    powerWake: () => {
      if (powerAwake) return powerResult(true, { alreadyAwake: true });
      powerAwake = true;
      store.set('powerAwake', true);
      emitNativeEvent('power-state', powerState());
      return powerResult(true);
    },
    powerRequestWrite: () => {
      powerWrite = true;
      store.set('powerWrite', true);
      emitNativeEvent('power-state', powerState());
      act('Power control set up (preview)');
      return powerResult(true);
    },
    checkForUpdate: () => {
      const current = { versionCode: MOCK_UPDATE_CURRENT.versionCode, versionName: info.appVersion };
      const scenario = updateScenario();
      if (scenario === 'error') {
        return JSON.stringify({ status: 'error', current, error: "Couldn't reach the update server. Check the projector's Wi-Fi and try again." });
      }
      if (scenario === 'available' || scenario === 'install_error') {
        return JSON.stringify({ status: 'available', current, latest: MOCK_UPDATE_LATEST });
      }
      return JSON.stringify({ status: 'up_to_date', current });
    },
    installUpdate: (url, sha256) => {
      if (!/^https:\/\//i.test(url) || !/^[0-9a-f]{64}$/i.test(sha256)) {
        return JSON.stringify({ started: false, error: 'That update link is missing its fingerprint.' });
      }
      if (mockInstalling) return JSON.stringify({ started: false, error: 'An update is already installing.' });
      mockInstalling = true;
      const scenario = updateScenario();
      let step = 0;
      const tick = () => {
        if (scenario === 'install_error' && step === 3) {
          mockInstalling = false;
          emitNativeEvent('update', { stage: 'error', error: "The update file didn't match its fingerprint. Nothing was installed. Try again." });
          return;
        }
        if (step < MOCK_DOWNLOAD_STEPS.length) {
          emitNativeEvent('update', { stage: 'downloading', pct: MOCK_DOWNLOAD_STEPS[step++] });
          window.setTimeout(tick, 150);
          return;
        }
        emitNativeEvent('update', { stage: 'installing' });
        window.setTimeout(() => {
          mockInstalling = false;
          emitNativeEvent('update', { stage: 'success', versionName: MOCK_UPDATE_LATEST.versionName, versionCode: MOCK_UPDATE_LATEST.versionCode });
        }, 900);
      };
      window.setTimeout(tick, 140);
      return JSON.stringify({ started: true });
    },
    log: (level, message) => {
      // eslint-disable-next-line no-console
      (console as unknown as Record<string, (...a: unknown[]) => void>)[level === 'error' ? 'error' : 'log']('[native]', message);
    },
  };
}

/** Mirror browser lifecycle into the same events Android sends. */
export function installMockEvents() {
  document.addEventListener('visibilitychange', () => emitNativeEvent(document.hidden ? 'pause' : 'resume'));
}
