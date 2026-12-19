import { Download, Info, Play, Star, StarOff } from 'lucide-react';
import { useState } from 'react';
import { StagePortal } from '@/features/settings/StagePortal';
import { AppDetailsSheet } from '@/features/system/AppDetailsSheet';
import { ListRow, Sheet, toast } from '@/ui';
import { launchApp, openInStore, type AppEntry, type CatalogEntry } from '@/os/apps';
import { AppMark } from './AppWord';
import { isFavorite, toggleFavoriteApp } from './favorites';
import s from './apps.module.css';

export interface MenuTarget {
  app: AppEntry;
  installed: boolean;
  catalog?: CatalogEntry;
}

export async function openTarget(t: MenuTarget) {
  if (t.installed) return void launchApp(t.app.id);
  const ok = t.catalog ? await openInStore(t.catalog) : await openInStore(t.app.id);
  if (!ok) toast("Couldn't open the Play Store");
}

/** MENU on an app: open or get it, add it to Home or take it off, in-OS app details. */
export function AppMenu({ target, onClose }: { target: MenuTarget | null; onClose: () => void }) {
  const [details, setDetails] = useState<{ pkg: string; label: string } | null>(null);
  const fav = target ? isFavorite(target.app) : false;
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <StagePortal>
      <Sheet open={!!target} onClose={onClose} placement="center" width={480} aria-label={target?.app.label}>
        {target && (
          <div className={s.menu}>
            <div className={s.menuHead}>
              <AppMark app={target.app} size="lg" />
              <div className={s.menuText}>
                <h2 className={s.menuTitle}>{target.app.label}</h2>
                <p className={s.menuDetail}>{target.installed ? (fav ? 'Installed and on Home' : 'Installed') : 'Not installed'}</p>
              </div>
            </div>
            <div className={s.menuActions}>
              {target.installed ? (
                <ListRow icon={Play} label="Open" focusId="appmenu-open" autoFocus onSelect={run(() => void openTarget(target))} />
              ) : (
                <ListRow icon={Download} label="Get from Play Store" focusId="appmenu-get" autoFocus onSelect={run(() => void openTarget(target))} />
              )}
              <ListRow
                icon={fav ? StarOff : Star}
                label={fav ? 'Remove from Home' : 'Add to Home'}
                focusId="appmenu-fav"
                onSelect={run(() => {
                  const added = toggleFavoriteApp(target.app);
                  toast(added ? 'Added ' + target.app.label + ' to Home' : 'Removed ' + target.app.label + ' from Home');
                })}
              />
              {target.installed && (
                <ListRow
                  icon={Info}
                  label="App details"
                  focusId="appmenu-details"
                  onSelect={() => {
                    const pkg = target.app.id;
                    const label = target.app.label;
                    onClose();
                    setDetails({ pkg, label });
                  }}
                />
              )}
            </div>
          </div>
        )}
      </Sheet>
      {details && <AppDetailsSheet pkg={details.pkg} label={details.label} onClose={() => setDetails(null)} />}
    </StagePortal>
  );
}
