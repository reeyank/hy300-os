import { useEffect, useState } from 'react';
import { native, onNativeEvent, type AppInfo, type DeviceInfo, type SystemStatus } from '@/os/bridge';
import { launchFeature, resolveFeature, SYSTEM_FEATURES, type SystemFeatureId } from '@/os/device';
import { useOs } from '@/os/store';
import { toast } from '@/ui';

/** Live system status (network, volume, storage, home role). Refreshes on resume/network changes and every `pollMs`. */
export function useSystemStatus(pollMs = 20_000) {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const active = useOs((st) => st.pageActive);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = () => native.getStatus().then((x) => alive && setStatus(x));
    load();
    const t = setInterval(load, pollMs);
    const off1 = onNativeEvent('network-changed', load);
    const off2 = onNativeEvent('resume', load);
    return () => {
      alive = false;
      clearInterval(t);
      off1();
      off2();
    };
  }, [active, pollMs]);
  return status;
}

export function useDeviceInfo() {
  const [info, setInfo] = useState<DeviceInfo | null>(null);
  useEffect(() => {
    let alive = true;
    native.getInfo().then((x) => alive && setInfo(x));
    return () => {
      alive = false;
    };
  }, []);
  return info;
}

/** Label of the app a built-in feature resolves to ("ScreenCast", "Android settings"), or null when nothing does. */
let appsCache: { at: number; list: Promise<AppInfo[]> } | null = null;
/** listApps() is a JNI round-trip on the projector; share one result across settings for 30 s. */
export function cachedApps(): Promise<AppInfo[]> {
  if (!appsCache || Date.now() - appsCache.at > 30_000) appsCache = { at: Date.now(), list: native.listApps() };
  return appsCache.list;
}

export function useFeatureTarget(id: SystemFeatureId) {
  const [label, setLabel] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    (async () => {
      const apps = await cachedApps();
      const r = await resolveFeature(id, apps);
      if (!alive) return;
      if (!r.target) return setLabel(null);
      const found = (r as { label?: string }).label ?? (r.pkg ? apps.find((a) => a.pkg === r.pkg)?.label : undefined);
      if (found) return setLabel(found);
      setLabel(r.pkg ? 'the built-in app' : 'Android settings');
    })();
    return () => {
      alive = false;
    };
  }, [id]);
  return label;
}

/** Launch a built-in projector feature. Failures only say what happened; they never fall back to stock Android settings. */
export async function openFeature(id: SystemFeatureId): Promise<boolean> {
  if (await launchFeature(id)) return true;
  const f = SYSTEM_FEATURES[id];
  toast(`${f.label} isn't available on this projector.`);
  return false;
}
