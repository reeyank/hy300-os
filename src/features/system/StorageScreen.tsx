import { AppWindow, FolderOpen, LayoutGrid, Usb } from 'lucide-react';
import { useState } from 'react';
import type { StorageVolumeInfo } from '@/os/bridge';
import { launchFeature } from '@/os/device';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { ListRow, Plane, toast } from '@/ui';
import { AppDetailsSheet } from './AppDetailsSheet';
import { formatBytes } from './format';
import { useStorageState } from './useSystem';
import s from './system.module.css';

function usbMeta(v: StorageVolumeInfo): string {
  if (v.state === 'mounted') {
    if (v.freeBytes != null && v.totalBytes != null) return `${formatBytes(v.freeBytes)} free of ${formatBytes(v.totalBytes)}`;
    return 'Connected';
  }
  if (v.state === 'removed') return 'Removed';
  if (v.state === 'checking') return 'Checking';
  return 'Not ready';
}

/** Storage: internal free space, per-app sizes and USB drives. Files stays the vendor media browser. */
export default function StorageScreen() {
  const sim = useOs((st) => st.route.params.sim);
  const navigate = useOs((st) => st.navigate);
  const { state } = useStorageState(sim);
  const [details, setDetails] = useState<{ pkg: string; label: string } | null>(null);

  const loading = !state;
  const unavailable = !!state && state.error === 'unavailable';
  const live = state && !unavailable ? state : null;
  const internal = live ? live.internal : null;
  const total = internal?.totalBytes ?? 0;
  const free = internal?.freeBytes ?? 0;
  const used = internal?.usedBytes ?? Math.max(0, total - free);
  const low = total > 0 && free / total < 0.1;
  const usedRatio = total > 0 ? Math.max(0, Math.min(1, used / total)) : 0;

  const usageStats = !!live && live.usageStats;
  const apps = live && live.usageStats ? live.apps.slice(0, 20) : [];
  const usbVolumes = live ? live.volumes.filter((v) => v.removable && !v.primary) : [];
  const appCount = live && live.usageStats ? (live.appCount ?? live.apps.length) : null;

  const firstRowId = apps.length > 0 ? 'storage-app-' + apps[0].pkg : usbVolumes.length > 0 ? 'storage-usb-' + usbVolumes[0].id : null;
  const autoId = !state || unavailable ? '' : apps.length > 0 ? 'storage-app-' + apps[0].pkg : usbVolumes.length > 0 ? 'storage-usb-' + usbVolumes[0].id : 'storage-files';

  const openFiles = async () => {
    if (!(await launchFeature('files'))) toast("Files isn't available on this projector.");
  };

  const openUsb = async (v: StorageVolumeInfo) => {
    if (v.state !== 'mounted') {
      toast("USB drive isn't ready.");
      return;
    }
    await openFiles();
  };

  return (
    <div className={s.screen}>
      <Plane as="section" className={s.plane} aria-label="Storage">
        <h1 className={s.planeTitle}>Storage</h1>

        {loading && <p className={s.planeSub}>Checking storage...</p>}

        {unavailable && <p className={s.planeSub}>Update HY300 OS to see storage details here.</p>}

        {internal && (
          <>
            <p className={s.planeHero}>{formatBytes(free)} free</p>
            <p className={s.planeSub}>of {formatBytes(total)} on this projector.</p>
            <div
              className={s.meter}
              data-low={low ? 'true' : 'false'}
              role="progressbar"
              aria-label="Storage used"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(usedRatio * 100)}
            >
              <span className={low ? `${s.meterFill} ${s.meterWarn}` : s.meterFill} style={{ transform: `scaleX(${usedRatio})` }} />
            </div>
            <p className={s.meterUsed}>Used {formatBytes(used)}</p>
            {low && <p className={s.planeNote}>Almost full. Remove an app to free space.</p>}
          </>
        )}

        {state && !unavailable && (
          <FocusZone id="storage-actions" className={s.actions} aria-label="Storage controls">
            <ListRow
              focusId="storage-files"
              autoFocus={autoId === 'storage-files'}
              icon={FolderOpen}
              label="Open Files"
              description="Play videos and photos from a USB drive"
              nav={{ right: firstRowId ?? 'none' }}
              onSelect={() => void openFiles()}
            />
            <ListRow
              focusId="storage-apps"
              autoFocus={autoId === 'storage-apps'}
              icon={LayoutGrid}
              label="All apps"
              meta={appCount != null ? String(appCount) : undefined}
              onSelect={() => navigate('apps')}
            />
          </FocusZone>
        )}

        {state && !unavailable && !usageStats && (
          <p className={`${s.planeNote} ${s.planeNoteAfterActions}`}>
            App sizes aren't available yet. Run the HY300 installer to turn them on.
          </p>
        )}
      </Plane>

      <section className={s.right} aria-label="Storage details">
        {!state ? (
          <p className={s.quiet}>Checking storage...</p>
        ) : unavailable ? (
          <p className={s.quiet}>Storage details aren't available on this build.</p>
        ) : apps.length > 0 || usbVolumes.length > 0 ? (
          <FocusZone id="storage-list" scroll="y" scrollPad={56} className={s.list} aria-label="Storage details">
            {apps.length > 0 && (
              <>
                <h3 className={s.sectionHead}>Apps using space</h3>
                {apps.map((a) => (
                  <ListRow
                    key={a.pkg}
                    focusId={'storage-app-' + a.pkg}
                    autoFocus={autoId === 'storage-app-' + a.pkg}
                    icon={AppWindow}
                    label={a.label}
                    meta={formatBytes(a.bytes)}
                    nav={{ left: 'storage-files' }}
                    onSelect={() => setDetails({ pkg: a.pkg, label: a.label })}
                  />
                ))}
              </>
            )}
            {usbVolumes.length > 0 && (
              <>
                <h3 className={s.sectionHead}>USB drives</h3>
                {usbVolumes.map((v) => (
                  <ListRow
                    key={v.id}
                    focusId={'storage-usb-' + v.id}
                    autoFocus={autoId === 'storage-usb-' + v.id}
                    icon={Usb}
                    label={v.name}
                    meta={usbMeta(v)}
                    nav={apps.length === 0 ? { left: 'storage-files' } : undefined}
                    onSelect={() => void openUsb(v)}
                  />
                ))}
              </>
            )}
          </FocusZone>
        ) : (
          <p className={s.quiet}>Storage details are limited on this build.</p>
        )}
      </section>

      {details && <AppDetailsSheet pkg={details.pkg} label={details.label} onClose={() => setDetails(null)} />}
    </div>
  );
}
