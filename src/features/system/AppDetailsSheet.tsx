import { Trash2 } from 'lucide-react';
import { INTENT_FLAGS, native } from '@/os/bridge';
import { AppIcon, useApps } from '@/os/apps';
import { Button, ListRow, Sheet, toast } from '@/ui';
import { dateWords, dash, formatBytes } from './format';
import { useStorageState } from './useSystem';
import s from './system.module.css';

export interface AppDetailsSheetProps {
  pkg: string;
  label?: string;
  onClose: () => void;
}

/** In-OS app facts + Uninstall (the system confirm dialog is the only overlay). Shared by Apps and Storage. */
export function AppDetailsSheet({ pkg, label, onClose }: AppDetailsSheetProps) {
  const { apps } = useApps();
  const { state: storage } = useStorageState();
  const app = apps.find((a) => a.id === pkg);
  const storageApp = storage?.apps.find((a) => a.pkg === pkg);
  const name = app?.label ?? storageApp?.label ?? label ?? pkg;
  const isSystem = app?.isSystem ?? storageApp?.isSystem ?? false;

  let sizeText = dash;
  if (storageApp) sizeText = formatBytes(storageApp.bytes);
  else if (storage && storage.usageStats === false) sizeText = 'Size unavailable';

  const uninstall = async () => {
    onClose();
    const ok = await native.launchIntent({
      action: 'android.intent.action.DELETE',
      data: 'package:' + pkg,
      flags: INTENT_FLAGS.NEW_TASK,
    });
    if (!ok) toast("Android didn't open the uninstall dialog.");
  };

  return (
    <Sheet open onClose={onClose} placement="center" width={520} aria-label={name}>
      <div className={s.sheetBody}>
        <div className={s.sheetHead}>
          <div className={s.sheetMark}>
            <AppIcon app={{ label: name, brand: app?.brand, iconUrl: app?.iconUrl, bannerUrl: app?.bannerUrl }} variant="icon" />
          </div>
          <div>
            <h2 className={s.sheetTitle}>{name}</h2>
            <p className={s.sheetSub}>{isSystem ? 'System app' : 'Installed'}</p>
          </div>
        </div>

        <div className={s.factGrid}>
          <div className={`${s.fact} ${s.factWide}`}>
            <span className={s.factLabel}>Package</span>
            <span className={`${s.factValue} ${s.factWrap}`}>{pkg}</span>
          </div>
          <div className={s.fact}>
            <span className={s.factLabel}>Version</span>
            <span className={s.factValue}>{app?.versionName ?? dash}</span>
          </div>
          <div className={s.fact}>
            <span className={s.factLabel}>Installed</span>
            <span className={s.factValue}>{dateWords(app?.installedAt)}</span>
          </div>
          <div className={s.fact}>
            <span className={s.factLabel}>Size</span>
            <span className={s.factValue}>{sizeText}</span>
          </div>
          <div className={s.fact}>
            <span className={s.factLabel}>System app</span>
            <span className={s.factValue}>{isSystem ? 'Yes' : 'No'}</span>
          </div>
        </div>

        <div className={s.sheetActions}>
          {!isSystem && (
            <ListRow
              focusId="appdetails-uninstall"
              icon={Trash2}
              label="Uninstall"
              meta="Android confirms first"
              onSelect={() => void uninstall()}
            />
          )}
        </div>
        <div className={s.sheetButtons}>
          <Button focusId="appdetails-done" variant="primary" autoFocus onSelect={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
