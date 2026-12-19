/**
 * HY300 OS native bridge contract (bridge version 1).
 *
 * Android exposes `window.Hy300Native` via addJavascriptInterface. JavascriptInterface methods can only take
 * and return primitives, so every structured value crosses the bridge as a JSON string. Web code NEVER touches
 * window.Hy300Native directly — always import { native } from '@/os/bridge', which parses JSON, wraps calls in
 * Promises, and falls back to the browser mock when the app runs outside the Android shell.
 *
 * Existing signatures are frozen. Seam 6 (android shell) may ADD methods; bump BRIDGE_VERSION when it does.
 *
 * v2: listTvInputs, listHomeApps, openStockHome, getMemoryUsage, IntentSpec.flags, `key` event scanCode.
 * v3: HY300 Remote: getRemoteInfo, remotePublishState, remoteReady.
 * v4: OTA self-update: checkForUpdate, installUpdate, `update` events.
 * v5: in-OS system screens: Wi-Fi, Bluetooth, audio, storage, system info, permissions + their events.
 * v6: projector power controls: getPowerState, powerShutOff, powerWake, powerRequestWrite + 'power-state'.
 * Newer raw methods are optional so an older installed shell keeps working; `native.*` hides the difference.
 */
export const BRIDGE_VERSION = 6;

/** Raw interface injected by Android (all JSON in/out as strings). */
export interface RawNativeBridge {
  getInfo(): string; // JSON DeviceInfo
  getStatus(): string; // JSON SystemStatus
  listApps(): string; // JSON AppInfo[]
  launchApp(pkg: string): boolean;
  launchIntent(intentJson: string): boolean; // JSON IntentSpec
  canLaunch(intentJson: string): boolean; // JSON IntentSpec — does any activity resolve it?
  openUrl(url: string): boolean;
  openSettings(panel: string): boolean; // SettingsPanel
  openWifiSettings(): boolean;
  setHome(): boolean;
  isDefaultHome(): boolean;
  setBrightness(value: number): boolean; // 0..1
  setVolume(value: number): boolean; // 0..1 of STREAM_MUSIC
  setKeepScreenOn(on: boolean): void;
  log(level: string, message: string): void;
  // v2 (optional on the raw side: absent on a v1 shell)
  listTvInputs?(): string; // JSON TvInput[]
  listHomeApps?(): string; // JSON HomeApp[]
  openStockHome?(): boolean;
  getMemoryUsage?(): string; // JSON MemoryUsage
  // v3 (optional on the raw side: absent on a v1/v2 shell)
  getRemoteInfo?(): string; // JSON RemoteInfo
  remotePublishState?(json: string): boolean; // launcher state for GET /api/state
  remoteReady?(): void; // handler installed / resumed: flush queued remote commands
  // v4 (optional on the raw side: absent on a v1–v3 shell)
  checkForUpdate?(): string; // JSON UpdateCheckResult (
  installUpdate?(url: string, sha256: string): string; // JSON UpdateInstallResult; progress arrives as 'update' events
  // v5 (optional on the raw side: absent on a v1–v4 shell)
  getWifiState?(): string; // JSON WifiState
  scanWifi?(): string; // JSON WifiScanResult
  openWifiPanel?(): string; // JSON WifiPanelResult
  getBluetoothState?(): string; // JSON BluetoothState
  scanBluetooth?(): string; // JSON BtScanResult
  stopBluetoothScan?(): void;
  pairBluetooth?(address: string): string; // JSON BtPairResult
  requestBluetoothEnable?(): string; // JSON BtEnableResult
  openBluetoothSettings?(): boolean;
  getAudioState?(): string; // JSON AudioState
  setAudioMuted?(muted: boolean): boolean;
  playTestSound?(): boolean;
  getStorageState?(): string; // JSON StorageState
  getSystemInfo?(): string; // JSON SystemInfo
  getPermissionState?(): string; // JSON PermissionState
  requestPermission?(which: string): boolean;
  // v6 (optional on the raw side: absent on a v1–v5 shell)
  getPowerState?(): string; // JSON PowerState
  powerShutOff?(): string; // JSON PowerResult
  powerWake?(): string; // JSON PowerResult
  powerRequestWrite?(): string; // JSON PowerResult
}

/** A TV input registered by the projector's vendor TvInputService (HDMI ports on the HY300 Pro). */
export interface TvInput {
  id: string; // e.g. "com.softwinner.vis/.HdmiInputService/HW2"
  label: string;
  type: 'hdmi' | 'composite' | 'component' | 'tuner' | 'vga' | 'other';
  /** live cable state; "connected" means a source is plugged in and powered */
  state: 'connected' | 'standby' | 'disconnected' | 'unknown';
  pkg: string;
  isPassthrough: boolean;
  /** HDMI port number parsed from the id (HW2 → 2), when the vendor encodes it */
  port?: number;
}

/** A HOME activity other than HY300 OS (the stock launcher). */
export interface HomeApp {
  pkg: string;
  cls: string;
  label: string;
}

/** HY300 Remote HTTP server on the projector (bridge v3). Served on port 8787 over the tailnet / LAN. */
export interface RemoteInfo {
  port: number;
  /** per-install secret; every request carries it (?t= or Authorization: Bearer) */
  token: string;
  /** ready-to-open URLs with the token, tailnet first */
  urls: string[];
  running: boolean;
  addresses?: { ip: string; kind: 'tailscale' | 'wifi' | 'network' | string; iface?: string }[];
}

/** OTA self-update (bridge v4): the installed HY300 OS version. */
export interface UpdateCurrent {
  versionCode: number;
  versionName: string;
}

/** A newer release described by the release host's latest.json. */
export interface UpdateLatest {
  versionCode: number;
  versionName: string;
  notes: string;
  size: number;
  url: string;
  sha256: string;
  publishedAt?: string;
}

export interface UpdateCheckResult {
  status: 'available' | 'up_to_date' | 'error';
  current: UpdateCurrent;
  latest?: UpdateLatest;
  error?: string;
}

export interface UpdateInstallResult {
  started: boolean;
  error?: string;
}

/** Payload of the 'update' native event: download progress, install stage, or the final outcome. */
export interface UpdateEventPayload {
  stage: 'downloading' | 'installing' | 'success' | 'error';
  /** 0..100 while downloading */
  pct?: number;
  error?: string;
  /** PackageInstaller status code on failure */
  code?: number;
  versionName?: string;
  versionCode?: number;
}

// --- Bridge v5: in-OS system screens ---

export type WifiSecurity = 'open' | 'wep' | 'wpa' | 'wpa2' | 'wpa3' | 'wpa2/wpa3' | 'unknown';
export interface WifiNetwork {
  ssid: string;
  bssid?: string;
  security: WifiSecurity;
  level: number; // 0..4 (WifiManager.calculateSignalLevel(level, 5))
  frequency?: number; // MHz
  connected?: boolean;
}
export interface WifiState {
  supported: boolean;
  enabled: boolean;
  type: NetworkType; // 'wifi' | 'ethernet' | 'none' | 'other'
  connected: boolean;
  validated?: boolean;
  ssid?: string;
  bssid?: string;
  signal?: number; // 0..4
  frequency?: number;
  linkSpeedMbps?: number;
  security?: WifiSecurity;
  ip?: string;
  ipv6?: string;
  gateway?: string;
  dns?: string[];
  scanning: boolean;
  lastScanAt?: number;
  results: WifiNetwork[];
  permissions: { nearbyWifi: boolean; fineLocation: boolean; locationEnabled: boolean; canScan: boolean };
  error?: 'permission' | 'off' | 'unavailable';
}
export interface WifiScanResult {
  ok: boolean;
  reason?: 'permission' | 'off' | 'throttled' | 'busy' | 'error';
}
export interface WifiPanelResult {
  ok: boolean;
  panel: 'internet' | 'wifi' | 'add-network' | 'settings' | 'none';
}

export type BtDeviceKind =
  | 'speaker'
  | 'headphones'
  | 'phone'
  | 'computer'
  | 'tv'
  | 'controller'
  | 'remote'
  | 'keyboard'
  | 'mouse'
  | 'car'
  | 'wearable'
  | 'other';
export interface BtDevice {
  address: string;
  name?: string;
  type: 'classic' | 'le';
  kind: BtDeviceKind;
  bond: 'bonded' | 'bonding' | 'none';
  connected: boolean | null; // null = unknown (no reliable public API)
}
export interface BluetoothState {
  supported: boolean;
  enabled: boolean | null; // null = cannot read without BLUETOOTH_CONNECT
  scanning: boolean;
  adapterName?: string;
  permissions: { connect: boolean; scan: boolean };
  bonded: BtDevice[];
  discovered: BtDevice[];
  error?: 'permission' | 'off' | 'unavailable';
}
export interface BtScanResult {
  ok: boolean;
  reason?: 'permission' | 'off' | 'busy' | 'error' | 'unavailable';
}
export interface BtPairResult {
  ok: boolean;
  reason?: 'permission' | 'off' | 'bonded' | 'not-found' | 'fail';
}
export interface BtEnableResult {
  ok: boolean;
  reason?: 'already-on' | 'unavailable';
}

export type AudioOutputType = 'builtin_speaker' | 'hdmi' | 'bluetooth' | 'usb' | 'line' | 'ble_speaker' | 'other';
export interface AudioOutput {
  id: number;
  name: string;
  type: AudioOutputType;
  active: boolean;
}
export interface AudioState {
  volume: { level: number; max: number; muted: boolean };
  volumeFixed: boolean;
  outputs: AudioOutput[];
  currentOutputId: number | null;
  error?: 'unavailable';
}

export interface StorageVolumeInfo {
  id: string;
  name: string;
  removable: boolean;
  primary: boolean;
  state: 'mounted' | 'unmounted' | 'removed' | 'checking' | 'bad' | 'ejecting' | 'unknown';
  totalBytes: number | null;
  freeBytes: number | null;
}
export interface StorageAppInfo {
  pkg: string;
  label: string;
  bytes: number;
  dataBytes?: number;
  cacheBytes?: number;
  isSystem?: boolean;
}
export interface StorageState {
  internal: { totalBytes: number; freeBytes: number; usedBytes: number };
  volumes: StorageVolumeInfo[];
  usageStats: boolean;
  apps: StorageAppInfo[]; // top 20 by bytes, [] when !usageStats
  appCount?: number;
  error?: 'unavailable';
}

export interface SystemInfo {
  manufacturer: string;
  model: string;
  brand?: string;
  device?: string;
  hardware?: string;
  androidRelease: string;
  sdkInt: number;
  securityPatch?: string;
  buildId?: string;
  fingerprint?: string;
  kernelVersion?: string;
  abi?: string;
  uptimeMs: number;
  hy300Version: string;
  hy300VersionCode: number;
  bridgeVersion: number;
  displayWidth: number;
  displayHeight: number;
  densityDpi: number;
  refreshRate?: number;
  totalRamBytes: number;
  availRamBytes?: number;
  storageTotalBytes: number;
  storageFreeBytes: number;
  wifiSsid?: string;
  ip?: string;
  bluetoothName?: string;
}

export interface PermissionState {
  nearbyWifi: boolean;
  fineLocation: boolean;
  locationEnabled: boolean;
  bluetoothScan: boolean;
  bluetoothConnect: boolean;
  writeSettings: boolean;
  usageStats: boolean;
}

export type PermissionWhich = 'wifi' | 'bluetooth';

// --- Bridge v6: power controls ---

/** "standby" = lamp off, Android stays awake on Wi-Fi/Tailscale so the remote can wake it again. */
export type PowerMethod = 'standby' | 'none';

export interface PowerState {
  state: 'awake' | 'asleep';
  awake: boolean;
  /** HY300 OS may change system settings (WRITE_SETTINGS; used to shorten the screen timeout for standby). */
  canWrite?: boolean;
  canShutOff: boolean;
  canWake: boolean;
  method: PowerMethod;
  /** whether Android has the Modify system settings screen this firmware can show */
  writeRequestable?: boolean;
}

export interface PowerResult {
  ok: boolean;
  reason?: 'no-write' | 'failed' | 'no-prompt' | 'unsupported' | 'unavailable' | string;
  error?: string;
  already?: boolean;
  alreadyAwake?: boolean;
  state?: PowerState;
}

/** v5 event payloads. */
export interface WifiScanEventPayload {
  scanning: boolean;
  results: WifiNetwork[];
  at?: number;
}
export interface BluetoothStateEventPayload {
  supported: boolean;
  enabled: boolean | null;
}
export interface BluetoothScanEventPayload {
  scanning: boolean;
  devices: BtDevice[];
}
export interface BluetoothBondEventPayload {
  address: string;
  name?: string;
  state: 'bonding' | 'bonded' | 'none';
}
export interface PermissionResultPayload {
  which: PermissionWhich;
  granted: boolean;
  state: PermissionState;
}

/** Memory of the launcher's own process. The WebView renderer is a separate process (measure it over ADB). */
export interface MemoryUsage {
  appPssKb: number;
  javaHeapKb: number | null;
  nativeHeapKb: number | null;
  availBytes: number;
  totalBytes: number;
  thresholdBytes: number;
  lowMemory: boolean;
  isLowRamDevice: boolean;
  memoryClassMb: number;
}

export interface DeviceInfo {
  platform: 'android' | 'browser';
  bridgeVersion: number;
  appVersion: string;
  sdkInt: number; // 0 in browser
  release: string; // Android version string, e.g. "14"
  manufacturer: string;
  model: string;
  /** physical display size in px, e.g. 1280x720 on the HY300 Pro */
  displayWidth: number;
  displayHeight: number;
  /** total device RAM in bytes (≈1 GB on the target) */
  totalRamBytes: number;
}

export interface AppInfo {
  pkg: string;
  label: string;
  /** URL the WebView can load (Android serves /_native/icon/<pkg>.png). Undefined in browser mock. */
  iconUrl?: string;
  /** Leanback 320x180 banner if the app ships one (/_native/banner/<pkg>.png). */
  bannerUrl?: string;
  isSystem: boolean;
  /** has a LEANBACK_LAUNCHER activity */
  isTv: boolean;
  versionName?: string;
  installedAt?: number;
}

export type NetworkType = 'wifi' | 'ethernet' | 'none' | 'other';

export interface SystemStatus {
  time: number;
  network: { connected: boolean; type: NetworkType; ssid?: string; ip?: string; signal?: number /* 0..4 */ };
  bluetooth: { enabled: boolean; connectedDevices: number } | null;
  volume: { level: number; max: number; muted: boolean };
  /** 0..1, or null if the device cannot report it */
  brightness: number | null;
  storage: { freeBytes: number; totalBytes: number };
  memory: { availBytes: number; totalBytes: number; lowMemory: boolean };
  isDefaultHome: boolean;
}

/** Android settings panels. Unknown vendor panels fall back to the main Settings screen. */
export type SettingsPanel =
  | 'main'
  | 'wifi'
  | 'bluetooth'
  | 'display'
  | 'sound'
  | 'apps'
  | 'storage'
  | 'date'
  | 'locale'
  | 'about'
  | 'developer'
  | 'home'
  | 'cast'
  | 'input'; // vendor input-source / HDMI switcher (resolved natively, may fall back to main)

/** Generic intent for vendor features (ScreenCast, keystone, HDMI source). All fields optional except one of action/pkg. */
export interface IntentSpec {
  action?: string;
  pkg?: string;
  cls?: string; // fully-qualified activity class
  data?: string;
  categories?: string[];
  extras?: Record<string, string | number | boolean>;
  /** Intent flags OR-ed in natively (v2; NEW_TASK is always added). See INTENT_FLAGS. */
  flags?: number;
}

export const INTENT_FLAGS = {
  NEW_TASK: 0x10000000,
  CLEAR_TASK: 0x00008000,
  CLEAR_TOP: 0x04000000,
} as const;

/** Events the native side pushes into JS via window.__hy300NativeEvent(type, json?). */
export type NativeEventType =
  | 'back' // remote BACK pressed (shell never finishes the activity; JS decides)
  | 'home' // HOME pressed while already home (re-delivered intent)
  | 'resume'
  | 'pause'
  | 'packages-changed'
  | 'network-changed'
  | 'trim-memory' // payload: { level: number }
  | 'key' // unmapped remote key, payload: KeyEventPayload
  | 'update' // OTA self-update progress/result, payload: UpdateEventPayload
  | 'wifi-scan' // payload: WifiScanEventPayload
  | 'bluetooth-state' // payload: BluetoothStateEventPayload
  | 'bluetooth-scan' // payload: BluetoothScanEventPayload
  | 'bluetooth-bond' // payload: BluetoothBondEventPayload
  | 'permission-result' // payload: PermissionResultPayload
  | 'power-state'; // payload: PowerState

export interface KeyEventPayload {
  keyCode: number;
  name: string; // KeyEvent.keyCodeToString, e.g. "KEYCODE_MENU"
  scanCode?: number; // v2: raw IR scancode, useful for vendor buttons (input/cast) that map to custom keycodes
}

export interface NativeEvent {
  type: NativeEventType;
  payload?: unknown;
}
