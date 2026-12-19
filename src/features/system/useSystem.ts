import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  isNative,
  native,
  onNativeEvent,
  type AudioState,
  type BluetoothBondEventPayload,
  type BluetoothScanEventPayload,
  type BluetoothState,
  type BluetoothStateEventPayload,
  type BtDevice,
  type PermissionResultPayload,
  type PermissionState,
  type StorageState,
  type SystemInfo,
  type WifiScanEventPayload,
  type WifiState,
} from '@/os/bridge';
import { useOs } from '@/os/store';

/* Browser-preview only: ?sim=… derives a deterministic snapshot from the mock so screenshots can show every state.
   Native ignores the sim parameter entirely. */

function wifiSim(sim: string, raw: WifiState): WifiState {
  switch (sim) {
    case 'off':
      return {
        ...raw,
        enabled: false,
        connected: false,
        type: 'none',
        validated: undefined,
        ssid: undefined,
        bssid: undefined,
        signal: undefined,
        frequency: undefined,
        linkSpeedMbps: undefined,
        security: undefined,
        ip: undefined,
        ipv6: undefined,
        gateway: undefined,
        dns: undefined,
        scanning: false,
        lastScanAt: undefined,
        results: [],
        error: 'off',
      };
    case 'noperm':
      return {
        ...raw,
        enabled: true,
        connected: true,
        type: 'wifi',
        validated: true,
        ssid: undefined,
        bssid: undefined,
        frequency: undefined,
        linkSpeedMbps: undefined,
        security: undefined,
        scanning: false,
        results: [],
        error: 'permission',
        permissions: { nearbyWifi: false, fineLocation: false, locationEnabled: false, canScan: false },
      };
    case 'scanning':
      return { ...raw, scanning: true, error: undefined };
    case 'empty':
      return { ...raw, scanning: false, results: [], lastScanAt: Date.now(), error: undefined };
    case 'disconnected':
      return {
        ...raw,
        connected: false,
        type: 'none',
        validated: undefined,
        ssid: undefined,
        bssid: undefined,
        signal: undefined,
        frequency: undefined,
        linkSpeedMbps: undefined,
        security: undefined,
        ip: undefined,
        ipv6: undefined,
        gateway: undefined,
        dns: undefined,
        scanning: false,
        error: undefined,
        results: raw.results.map((n) => ({ ...n, connected: false })),
      };
    case 'error':
    case 'throttled':
      return { ...raw, scanning: false, error: undefined };
    default:
      return raw;
  }
}

const PREVIEW_BT_DISCOVERED: BtDevice[] = [
  { address: '28:95:29:0C:4A:11', name: 'Soundcore 3', type: 'classic', kind: 'speaker', bond: 'none', connected: null },
  { address: '3C:5A:B4:77:01:9E', name: 'Pixel 9', type: 'classic', kind: 'phone', bond: 'none', connected: null },
  { address: '7C:ED:8D:55:A0:2B', name: 'Xbox Wireless Controller', type: 'le', kind: 'controller', bond: 'none', connected: null },
];

function btSim(sim: string, raw: BluetoothState): BluetoothState {
  const bonded = raw.bonded.map((d) => ({ ...d }));
  switch (sim) {
    case 'off':
      return {
        ...raw,
        supported: true,
        enabled: false,
        scanning: false,
        permissions: { connect: true, scan: true },
        bonded: [],
        discovered: [],
        error: 'off',
      };
    case 'noperm':
      return {
        ...raw,
        supported: true,
        enabled: null,
        scanning: false,
        permissions: { connect: false, scan: false },
        bonded: [],
        discovered: [],
        error: 'permission',
      };
    case 'noscan':
      return { ...raw, supported: true, enabled: true, scanning: false, permissions: { connect: true, scan: false }, bonded, discovered: [], error: undefined };
    case 'empty':
      return { ...raw, supported: true, enabled: true, scanning: false, permissions: { connect: true, scan: true }, bonded: [], discovered: [], error: undefined };
    case 'scanning':
      return {
        ...raw,
        supported: true,
        enabled: true,
        scanning: true,
        permissions: { connect: true, scan: true },
        bonded,
        discovered: PREVIEW_BT_DISCOVERED.map((d) => ({ ...d })),
        error: undefined,
      };
    case 'pairing':
      return {
        ...raw,
        supported: true,
        enabled: true,
        scanning: false,
        permissions: { connect: true, scan: true },
        bonded,
        discovered: PREVIEW_BT_DISCOVERED.map((d) => ({ ...d })),
        error: undefined,
      };
    case 'unsupported':
      return {
        ...raw,
        supported: false,
        enabled: null,
        scanning: false,
        permissions: { connect: false, scan: false },
        bonded: [],
        discovered: [],
        error: 'unavailable',
      };
    default:
      return raw;
  }
}

function audioSim(sim: string, raw: AudioState): AudioState {
  switch (sim) {
    case 'muted':
      return { ...raw, volume: { ...raw.volume, muted: true } };
    case 'fixed':
      return { ...raw, volumeFixed: true };
    case 'hdmi': {
      const outputs = raw.outputs.some((o) => o.type === 'hdmi')
        ? raw.outputs.map((o) => ({ ...o, active: o.type === 'hdmi' }))
        : [...raw.outputs, { id: 2, name: 'HDMI audio', type: 'hdmi' as const, active: true }];
      return { ...raw, outputs, currentOutputId: outputs.find((o) => o.active)?.id ?? null };
    }
    case 'usb':
      return {
        ...raw,
        outputs: [
          { id: 1, name: 'Built-in speaker', type: 'builtin_speaker', active: false },
          { id: 3, name: 'USB audio', type: 'usb', active: true },
        ],
        currentOutputId: 3,
      };
    case 'nooutputs':
      return { ...raw, outputs: [], currentOutputId: null };
    case 'unavailable':
      return { volume: { level: 0, max: 0, muted: false }, volumeFixed: false, outputs: [], currentOutputId: null, error: 'unavailable' };
    default:
      return raw;
  }
}

function storageSim(sim: string, raw: StorageState): StorageState {
  switch (sim) {
    case 'low':
      return { ...raw, internal: { totalBytes: 8e9, freeBytes: 0.6e9, usedBytes: 7.4e9 } };
    case 'nousage':
      return { ...raw, volumes: [], usageStats: false, apps: [], appCount: undefined };
    case 'nousb':
      return { ...raw, volumes: [] };
    case 'unavailable':
      return {
        internal: { totalBytes: 0, freeBytes: 0, usedBytes: 0 },
        volumes: [],
        usageStats: false,
        apps: [],
        error: 'unavailable',
      };
    default:
      return raw;
  }
}

export interface WifiHook {
  state: WifiState | null;
  generation: number;
  refresh: () => Promise<void>;
  simActive: boolean;
}

export function useWifiState(sim?: string): WifiHook {
  const active = useOs((s) => s.pageActive);
  const [state, setState] = useState<WifiState | null>(null);
  const [generation, setGeneration] = useState(0);
  const [simLive, setSimLive] = useState(false);
  const simRef = useRef(false);
  const simKey = !isNative && sim ? sim : null;
  const simActive = !!simKey && !simLive;

  const apply = useCallback((raw: WifiState) => (simKey && !simRef.current ? wifiSim(simKey, raw) : raw), [simKey]);
  const refresh = useCallback(async () => {
    const raw = await native.wifi.getState();
    setState(apply(raw));
    setGeneration((g) => g + 1);
  }, [apply]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const run = async () => {
      const raw = await native.wifi.getState();
      if (!alive) return;
      setState(apply(raw));
      setGeneration((g) => g + 1);
    };
    simRef.current = false;
    void run();
    const live = () => {
      if (simKey && !simRef.current) {
        simRef.current = true;
        setSimLive(true);
      }
    };
    const offScan = onNativeEvent('wifi-scan', (p) => {
      if (simKey) live();
      const e = p as WifiScanEventPayload | undefined;
      if (!e) return;
      setState((s) => {
        if (!s) return s;
        const results = e.scanning ? ((e.results?.length ?? 0) > 0 ? e.results : s.results) : (e.results ?? s.results);
        return { ...s, scanning: !!e.scanning, results, lastScanAt: e.at ?? s.lastScanAt, error: undefined };
      });
    });
    const offResume = onNativeEvent('resume', () => void run());
    const offNet = onNativeEvent('network-changed', () => void run());
    const offPerm = onNativeEvent('permission-result', (p) => {
      if ((p as PermissionResultPayload | undefined)?.which !== 'wifi') return;
      live();
      void run();
    });
    return () => {
      alive = false;
      offScan();
      offResume();
      offNet();
      offPerm();
    };
  }, [active, simKey, apply]);

  return { state, generation, refresh, simActive };
}

export interface BluetoothHook {
  state: BluetoothState | null;
  refresh: () => Promise<void>;
  scanFinished: boolean;
  simActive: boolean;
}

export function useBluetoothState(sim?: string): BluetoothHook {
  const active = useOs((s) => s.pageActive);
  const [state, setState] = useState<BluetoothState | null>(null);
  const [scanFinished, setScanFinished] = useState(false);
  const [simLive, setSimLive] = useState(false);
  const simRef = useRef(false);
  const simKey = !isNative && sim ? sim : null;
  const simActive = !!simKey && !simLive;

  const apply = useCallback((raw: BluetoothState) => (simKey && !simRef.current ? btSim(simKey, raw) : raw), [simKey]);
  const refresh = useCallback(async () => {
    const raw = await native.bluetooth.getState();
    setState(apply(raw));
  }, [apply]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const run = async () => {
      const raw = await native.bluetooth.getState();
      if (!alive) return;
      setState(apply(raw));
    };
    simRef.current = false;
    void run();
    const live = () => {
      if (simKey && !simRef.current) {
        simRef.current = true;
        setSimLive(true);
      }
    };
    const offScan = onNativeEvent('bluetooth-scan', (p) => {
      if (simKey) live();
      const e = p as BluetoothScanEventPayload | undefined;
      if (!e) return;
      setScanFinished(!e.scanning);
      setState((s) => (s ? { ...s, scanning: !!e.scanning, discovered: e.devices ?? [], error: undefined } : s));
    });
    const offState = onNativeEvent('bluetooth-state', (p) => {
      if (simKey) live();
      const e = p as BluetoothStateEventPayload | undefined;
      if (e) setState((s) => (s ? { ...s, supported: e.supported, enabled: e.enabled } : s));
      void run();
    });
    const offBond = onNativeEvent('bluetooth-bond', (p) => {
      if (simKey) live();
      const e = p as BluetoothBondEventPayload | undefined;
      if (e?.state === 'bonded') {
        setState((s) =>
          s
            ? {
                ...s,
                bonded: [...s.bonded.filter((d) => d.address !== e.address), ...s.discovered.filter((d) => d.address === e.address).map((d) => ({ ...d, bond: 'bonded' as const }))],
                discovered: s.discovered.filter((d) => d.address !== e.address),
              }
            : s,
        );
      }
      void run();
    });
    const offResume = onNativeEvent('resume', () => void run());
    const offPerm = onNativeEvent('permission-result', (p) => {
      if ((p as PermissionResultPayload | undefined)?.which !== 'bluetooth') return;
      live();
      void run();
    });
    return () => {
      alive = false;
      offScan();
      offState();
      offBond();
      offResume();
      offPerm();
    };
  }, [active, simKey, apply]);

  return { state, refresh, scanFinished, simActive };
}

export interface AudioHook {
  state: AudioState | null;
  setState: Dispatch<SetStateAction<AudioState | null>>;
  refresh: () => Promise<void>;
  simActive: boolean;
}

export function useAudioState(sim?: string): AudioHook {
  const active = useOs((s) => s.pageActive);
  const [state, setState] = useState<AudioState | null>(null);
  const simKey = !isNative && sim ? sim : null;
  const apply = useCallback((raw: AudioState) => (simKey ? audioSim(simKey, raw) : raw), [simKey]);
  const refresh = useCallback(async () => {
    const raw = await native.audio.getState();
    setState(apply(raw));
  }, [apply]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const run = async () => {
      const raw = await native.audio.getState();
      if (alive) setState(apply(raw));
    };
    void run();
    const t = setInterval(() => void run(), 20_000);
    const offs = [onNativeEvent('resume', () => void run()), onNativeEvent('bluetooth-state', () => void run())];
    return () => {
      alive = false;
      clearInterval(t);
      offs.forEach((off) => off());
    };
  }, [active, apply]);

  return { state, setState, refresh, simActive: !!simKey };
}

export interface StorageHook {
  state: StorageState | null;
  refresh: () => Promise<void>;
  simActive: boolean;
}

export function useStorageState(sim?: string): StorageHook {
  const active = useOs((s) => s.pageActive);
  const [state, setState] = useState<StorageState | null>(null);
  const simKey = !isNative && sim ? sim : null;
  const apply = useCallback((raw: StorageState) => (simKey ? storageSim(simKey, raw) : raw), [simKey]);
  const refresh = useCallback(async () => {
    const raw = await native.storage.getState();
    setState(apply(raw));
  }, [apply]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const run = async () => {
      const raw = await native.storage.getState();
      if (alive) setState(apply(raw));
    };
    void run();
    const offs = [onNativeEvent('resume', () => void run()), onNativeEvent('packages-changed', () => void run())];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, [active, apply]);

  return { state, refresh, simActive: !!simKey };
}

export function useSystemInfo(): SystemInfo | null {
  const active = useOs((s) => s.pageActive);
  const [info, setInfo] = useState<SystemInfo | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const run = async () => {
      const next = await native.system.getInfo();
      if (alive) setInfo(next);
    };
    void run();
    const offs = [onNativeEvent('resume', () => void run()), onNativeEvent('network-changed', () => void run())];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, [active]);
  return info;
}

export function usePermissionState(): PermissionState | null {
  const active = useOs((s) => s.pageActive);
  const [state, setState] = useState<PermissionState | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const run = async () => {
      const next = await native.permissions.getState();
      if (alive) setState(next);
    };
    void run();
    const offs = [
      onNativeEvent('resume', () => void run()),
      onNativeEvent('permission-result', (p) => {
        const e = p as PermissionResultPayload | undefined;
        if (e?.state) setState(e.state);
        else void run();
      }),
    ];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, [active]);
  return state;
}
