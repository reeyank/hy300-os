import { useCallback, useEffect, useState } from 'react';
import { native, onNativeEvent, type PowerResult, type PowerState } from '@/os/bridge';

/** Live power state: loads once, updates on native 'power-state' events and on resume. */
export function usePower() {
  const [state, setState] = useState<PowerState | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      native.power.getState().then((s) => {
        if (alive) setState(s);
      });
    void load();
    const offs = [
      onNativeEvent('power-state', (p) => {
        if (alive && p && typeof p === 'object') setState(p as PowerState);
      }),
      onNativeEvent('resume', () => void load()),
    ];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, []);
  const shutOff = useCallback(async (): Promise<PowerResult> => {
    const r = await native.power.shutOff();
    if (r.state) setState(r.state);
    return r;
  }, []);
  const wake = useCallback(async (): Promise<PowerResult> => {
    const r = await native.power.wake();
    if (r.state) setState(r.state);
    return r;
  }, []);
  const requestWrite = useCallback(async (): Promise<PowerResult> => {
    const r = await native.power.requestWrite();
    if (r.state) setState(r.state);
    return r;
  }, []);
  return { state, shutOff, wake, requestWrite };
}
