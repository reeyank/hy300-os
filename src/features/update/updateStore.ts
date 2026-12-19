import { native, onNativeEvent, type UpdateEventPayload, type UpdateLatest } from '@/os/bridge';

/**
 * Software update state for Settings → System. Lives outside React so an install keeps reporting progress
 * if you move around Settings and comes back; the native 'update' events carry download %, install
 * stage and the final result. Manual checks only — nothing polls in the background.
 */
export type UpdatePhase = 'idle' | 'checking' | 'up_to_date' | 'available' | 'downloading' | 'installing' | 'success' | 'error';

export interface UpdateSnapshot {
  phase: UpdatePhase;
  currentVersion: string;
  latest: UpdateLatest | null;
  /** 0..100 while downloading */
  pct: number;
  error: string | null;
  errorFrom: 'check' | 'install' | null;
  updatedVersion: string;
}

const FALLBACK_CHECK_ERROR = "Couldn't check for updates. Check the projector's Wi-Fi and try again.";
const FALLBACK_INSTALL_ERROR = "The update didn't install. Try again.";
const RELOAD_DELAY_MS = 2200;

const INITIAL: UpdateSnapshot = {
  phase: 'idle',
  currentVersion: '',
  latest: null,
  pct: 0,
  error: null,
  errorFrom: null,
  updatedVersion: '',
};

let state: UpdateSnapshot = INITIAL;
let reloadTimer: number | undefined;
const listeners = new Set<() => void>();

function set(patch: Partial<UpdateSnapshot>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (e) {
      console.error('[update] listener failed', e);
    }
  });
}

export function subscribeUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getUpdateSnapshot(): UpdateSnapshot {
  return state;
}

const BUSY_PHASES: UpdatePhase[] = ['checking', 'downloading', 'installing', 'success'];
export const isUpdateBusy = (phase: UpdatePhase) => BUSY_PHASES.includes(phase);

export function setUpdateVersion(version: string | undefined) {
  if (version && version !== state.currentVersion) set({ currentVersion: version });
}

export async function checkForUpdate(): Promise<void> {
  if (isUpdateBusy(state.phase)) return;
  if (reloadTimer !== undefined) {
    window.clearTimeout(reloadTimer);
    reloadTimer = undefined;
  }
  set({ phase: 'checking', error: null, errorFrom: null, pct: 0 });
  let res: Awaited<ReturnType<typeof native.checkForUpdate>> | null = null;
  try {
    res = await native.checkForUpdate();
  } catch {
    res = null;
  }
  // An install started while the check was in flight: leave it alone.
  if (state.phase !== 'checking') return;
  if (!res) {
    set({ phase: 'error', error: FALLBACK_CHECK_ERROR, errorFrom: 'check' });
    return;
  }
  const version = res.current?.versionName || state.currentVersion;
  if (res.status === 'available' && res.latest) {
    set({ currentVersion: version, latest: res.latest, phase: 'available', error: null, errorFrom: null });
  } else if (res.status === 'up_to_date') {
    set({ currentVersion: version, latest: null, phase: 'up_to_date', error: null, errorFrom: null });
  } else {
    set({
      currentVersion: version,
      latest: null,
      phase: 'error',
      error: res.error || FALLBACK_CHECK_ERROR,
      errorFrom: 'check',
    });
  }
}

export async function installUpdate(): Promise<void> {
  const target = state.latest;
  if (!target || isUpdateBusy(state.phase)) return;
  set({ phase: 'downloading', pct: 0, error: null, errorFrom: null });
  let res: Awaited<ReturnType<typeof native.installUpdate>> | null = null;
  try {
    res = await native.installUpdate(target.url, target.sha256);
  } catch {
    res = null;
  }
  if (!res || !res.started) set({ phase: 'error', error: res?.error || FALLBACK_INSTALL_ERROR, errorFrom: 'install' });
}

export async function retryUpdate(): Promise<void> {
  if (state.errorFrom === 'install' && state.latest) await installUpdate();
  else await checkForUpdate();
}

export function formatUpdateSize(bytes: number | undefined): string | undefined {
  if (!bytes || bytes <= 0) return undefined;
  if (bytes >= 1_000_000) return (bytes / 1_000_000).toFixed(1) + ' MB';
  return Math.round(bytes / 1000) + ' KB';
}

function onUpdateEvent(raw: unknown) {
  const ev = raw as UpdateEventPayload | null;
  if (!ev || typeof ev !== 'object' || typeof ev.stage !== 'string') return;
  if (ev.stage === 'downloading') {
    const pct = typeof ev.pct === 'number' ? Math.max(0, Math.min(100, Math.round(ev.pct))) : 0;
    if (state.phase === 'downloading') set({ pct });
    else if (state.phase !== 'installing' && state.phase !== 'success') {
      // An install was already running before this screen mounted: adopt it.
      set({ phase: 'downloading', pct, error: null, errorFrom: null });
    }
  } else if (ev.stage === 'installing') {
    if (state.phase === 'downloading' || state.phase === 'installing') set({ pct: 100, phase: 'installing' });
  } else if (ev.stage === 'success') {
    const updatedVersion = ev.versionName || state.latest?.versionName || '';
    set({ phase: 'success', pct: 100, updatedVersion });
    if (reloadTimer !== undefined) window.clearTimeout(reloadTimer);
    reloadTimer = window.setTimeout(() => window.location.reload(), RELOAD_DELAY_MS);
  } else if (ev.stage === 'error') {
    set({ phase: 'error', error: ev.error || FALLBACK_INSTALL_ERROR, errorFrom: 'install' });
  }
}

onNativeEvent('update', onUpdateEvent);
