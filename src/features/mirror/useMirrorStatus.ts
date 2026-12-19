import { useCallback, useEffect, useState } from 'react';
import { isNative, native, onNativeEvent, type NetworkType } from '@/os/bridge';
import { resolveFeature } from '@/os/device';
import { useOs } from '@/os/store';

export type Protocol = 'AirPlay' | 'Miracast' | 'Google Cast' | 'DLNA';

export type Receiver =
  | { phase: 'checking' }
  | { phase: 'found'; label: string; pkg?: string; protocols: Protocol[] }
  | { phase: 'missing' };

export type Network =
  | { phase: 'checking' }
  | { phase: 'online'; type: NetworkType; ssid?: string; ip?: string }
  | { phase: 'offline' };

/** Browser-preview only (?sim=missing|offline|checking) so screenshots can show every state. Ignored on Android. */
export type SimState = 'missing' | 'offline' | 'checking';

/** What each known receiver speaks. Unknown vendor apps fall back to what the HY300 Pro ScreenCast advertises. */
const PROTOCOLS: Record<string, Protocol[]> = {
  'com.ecloud.eshare.server': ['AirPlay', 'Miracast', 'DLNA'],
  'com.hpplay.happyplay.aw': ['AirPlay', 'Miracast', 'DLNA'],
  'com.hpplay.happycast': ['AirPlay', 'Miracast', 'DLNA'],
  'com.waxrain.airplaydmr2': ['AirPlay', 'DLNA'],
  'com.ionitech.airscreen': ['AirPlay', 'Google Cast', 'Miracast', 'DLNA'],
};
const DEFAULT_PROTOCOLS: Protocol[] = ['AirPlay', 'Miracast', 'DLNA'];

/** Free receiver offered when the firmware's ScreenCast is missing (AirPlay + Cast + Miracast + DLNA). */
export const FALLBACK_RECEIVER = { pkg: 'com.ionitech.airscreen', label: 'AirScreen' };

async function loadReceiver(): Promise<Receiver> {
  const apps = await native.listApps();
  const res = await resolveFeature('screencast', apps);
  if (!res.target) return { phase: 'missing' };
  const app = res.pkg ? apps.find((a) => a.pkg === res.pkg) : undefined;
  return {
    phase: 'found',
    label: app?.label ?? res.feature.label,
    pkg: res.pkg,
    protocols: (res.pkg && PROTOCOLS[res.pkg]) || DEFAULT_PROTOCOLS,
  };
}

async function loadNetwork(): Promise<Network> {
  const st = await native.getStatus();
  if (!st) return { phase: 'offline' };
  const n = st.network;
  if (!n.connected || n.type === 'none') return { phase: 'offline' };
  return { phase: 'online', type: n.type, ssid: n.ssid || undefined, ip: n.ip || undefined };
}

/**
 * Live receiver + network state for the mirror hub. Re-checks when the launcher resumes (you may have
 * just installed a receiver or changed Wi‑Fi), on package/network changes, and every 30 s while visible.
 */
export function useMirrorStatus(sim?: string) {
  const [receiver, setReceiver] = useState<Receiver>({ phase: 'checking' });
  const [network, setNetwork] = useState<Network>({ phase: 'checking' });
  const active = useOs((s) => s.pageActive);
  const simState = !isNative && (sim === 'missing' || sim === 'offline' || sim === 'checking') ? (sim as SimState) : null;

  const refresh = useCallback(() => {
    let alive = true;
    if (simState === 'checking') return () => void (alive = false);
    void loadReceiver().then((r) => alive && setReceiver(simState === 'missing' ? { phase: 'missing' } : r));
    void loadNetwork().then((n) => alive && setNetwork(simState === 'offline' ? { phase: 'offline' } : n));
    return () => void (alive = false);
  }, [simState]);

  useEffect(() => {
    if (!active) return;
    let cancel = refresh();
    const again = () => {
      cancel();
      cancel = refresh();
    };
    const t = setInterval(again, 30_000);
    const offs = [onNativeEvent('resume', again), onNativeEvent('packages-changed', again), onNativeEvent('network-changed', again)];
    return () => {
      cancel();
      clearInterval(t);
      offs.forEach((off) => off());
    };
  }, [active, refresh]);

  return { receiver, network, setReceiver };
}

export function wifiName(network: Network): string {
  if (network.phase !== 'online') return 'your Wi‑Fi';
  if (network.type === 'ethernet') return 'the same network';
  return network.ssid ?? 'your Wi‑Fi';
}

export type MirrorStatus = ReturnType<typeof useMirrorStatus>;
