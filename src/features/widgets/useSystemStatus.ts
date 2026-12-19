import { useEffect } from 'react';
import { create } from 'zustand';
import { native, onNativeEvent, type SystemStatus } from '@/os/bridge';
import { useOs } from '@/os/store';

/**
 * One shared getStatus() poll for every widget on screen (30 s, paused while the launcher is in the background,
 * refreshed on network changes). Widgets read from this instead of polling the bridge individually.
 */
const useStatusStore = create<{ status: SystemStatus | null }>(() => ({ status: null }));

let users = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let unsubNet: (() => void) | undefined;
const load = () => native.getStatus().then((status) => status && useStatusStore.setState({ status }));

function start() {
  if (timer) return;
  void load();
  timer = setInterval(load, 30_000);
  unsubNet = onNativeEvent('network-changed', () => void load());
}
function stop() {
  clearInterval(timer);
  timer = undefined;
  unsubNet?.();
  unsubNet = undefined;
}

export function useSystemStatus(): SystemStatus | null {
  const active = useOs((s) => s.pageActive);
  useEffect(() => {
    if (!active) return;
    users++;
    start();
    return () => {
      if (--users === 0) stop();
    };
  }, [active]);
  return useStatusStore((s) => s.status);
}

export function formatBytes(b: number): string {
  if (b >= 1e9) return (b / 1e9).toFixed(b >= 1e10 ? 0 : 1).replace(/\.0$/, '') + ' GB';
  return Math.round(b / 1e6) + ' MB';
}
