import { CircleCheck, Download, RefreshCw, RotateCcw, TriangleExclamationPoint } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { focusById } from '@/os/focus';
import { ListRow } from '@/ui';
import {
  checkForUpdate,
  formatUpdateSize,
  getUpdateSnapshot,
  installUpdate,
  isUpdateBusy,
  retryUpdate,
  setUpdateVersion,
  subscribeUpdate,
  type UpdatePhase,
} from './updateStore';
import css from './update.module.css';

export const UPDATE_CHECK_FOCUS_ID = 'set-sys-update-check';
export const UPDATE_INSTALL_FOCUS_ID = 'set-sys-update-install';
export const UPDATE_RETRY_FOCUS_ID = 'set-sys-update-retry';
const UPDATE_FOCUS_IDS = new Set([UPDATE_CHECK_FOCUS_ID, UPDATE_INSTALL_FOCUS_ID, UPDATE_RETRY_FOCUS_ID]);

function statusLine(phase: UpdatePhase, versionLabel: string, detail: { latestVersion: string; pct: number; updatedVersion: string; error: string | null }) {
  switch (phase) {
    case 'idle':
      return 'Updates install right here over Wi-Fi. No cable or computer needed.';
    case 'checking':
      return 'Checking…';
    case 'up_to_date':
      return `${versionLabel} is the latest.`;
    case 'available':
      return detail.latestVersion ? `Version ${detail.latestVersion} is ready` : 'A new version is ready';
    case 'downloading':
      return `Downloading ${detail.pct}%`;
    case 'installing':
      return 'Installing… the launcher will restart.';
    case 'success':
      return `Updated to ${detail.updatedVersion}. Restarting…`;
    case 'error':
      return detail.error || "Couldn't check for updates. Try again.";
  }
}

/**
 * Settings → System → Software update: current version, a manual Check for updates row, and — depending on
 * the release host — an Install update / Try again row. All Throw: words on the black wall, the lamp plate
 * is the only focus, progress is text only (no spinner or bar animation).
 */
export function SoftwareUpdate({ version }: { version?: string }) {
  const snap = useSyncExternalStore(subscribeUpdate, getUpdateSnapshot, getUpdateSnapshot);
  const { phase, currentVersion, latest, pct, error, errorFrom, updatedVersion } = snap;
  const busy = isUpdateBusy(phase);
  const versionLabel = currentVersion ? `HY300 OS ${currentVersion}` : 'HY300 OS';

  useEffect(() => {
    setUpdateVersion(version);
  }, [version]);

  const prevPhase = useRef(phase);
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (prev === phase) return;
    const active = document.activeElement as HTMLElement | null;
    const activeId = active?.getAttribute('data-focus-id') ?? null;
    const inUpdateGroup = activeId === null || UPDATE_FOCUS_IDS.has(activeId) || active === document.body;
    if (!inUpdateGroup) return;
    if (phase === 'available') requestAnimationFrame(() => focusById(UPDATE_INSTALL_FOCUS_ID));
    else if (phase === 'error') requestAnimationFrame(() => focusById(UPDATE_RETRY_FOCUS_ID));
    else if (phase === 'downloading') requestAnimationFrame(() => focusById(UPDATE_CHECK_FOCUS_ID));
  }, [phase]);

  const Icon =
    phase === 'up_to_date' || phase === 'success'
      ? CircleCheck
      : phase === 'error'
        ? TriangleExclamationPoint
        : phase === 'available'
          ? Download
          : RefreshCw;
  const iconClass = phase === 'up_to_date' || phase === 'success' ? css.iconOk : phase === 'error' ? css.iconWarn : css.iconLamp;
  const status = statusLine(phase, versionLabel, {
    latestVersion: latest?.versionName ?? '',
    pct,
    updatedVersion: updatedVersion || latest?.versionName || '',
    error,
  });
  const sizeLabel = formatUpdateSize(latest?.size);

  return (
    <div className={css.wrap} data-update-phase={phase}>
      <div className={css.panel}>
        <Icon size={26} strokeWidth={1.9} className={`${css.icon} ${iconClass}`} aria-hidden />
        <div className={css.text}>
          <div className={css.title}>{versionLabel}</div>
          <div className={css.status} role="status" aria-live="polite">
            {status}
          </div>
          {phase === 'available' && latest?.notes && <p className={css.notes}>{latest.notes}</p>}
        </div>
      </div>

      <ListRow
        focusId={UPDATE_CHECK_FOCUS_ID}
        icon={RefreshCw}
        label="Check for updates"
        description="Over Wi-Fi, from the release server"
        className={css.row}
        onSelect={() => {
          if (!busy) void checkForUpdate();
        }}
      />

      {phase === 'available' && latest && (
        <ListRow
          focusId={UPDATE_INSTALL_FOCUS_ID}
          icon={Download}
          label="Install update"
          description={`Version ${latest.versionName}`}
          meta={sizeLabel}
          className={css.row}
          onSelect={() => {
            if (!busy) void installUpdate();
          }}
        />
      )}

      {phase === 'error' && (
        <ListRow
          focusId={UPDATE_RETRY_FOCUS_ID}
          icon={RotateCcw}
          label="Try again"
          description={errorFrom === 'install' ? 'Download and install again' : 'Check for updates again'}
          className={css.row}
          onSelect={() => void retryUpdate()}
        />
      )}
    </div>
  );
}
