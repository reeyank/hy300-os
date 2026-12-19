import clsx from 'clsx';
import { ArrowDown, ArrowUp, CloudSun, LayoutGrid, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { WIDGETS } from '@/features/widgets/registry';
import { AppIcon, catalogFor, useApps, type AppEntry } from '@/os/apps';
import { SYSTEM_FEATURES, type SystemFeatureId } from '@/os/device';
import { Focusable, FocusZone } from '@/os/focus';
import { DEFAULT_FAVORITES, useOs } from '@/os/store';
import { Button, ListRow, Sheet, Toggle, toast } from '@/ui';
import { Group, LinkRow, SectionHead } from '../controls';
import { StagePortal } from '../StagePortal';
import { TextEditSheet } from '../TextEditSheet';
import s from '../Settings.module.css';

interface FavView {
  id: string;
  label: string;
  app?: AppEntry;
  feature?: SystemFeatureId;
}

function useFavViews(): FavView[] {
  const favorites = useOs((st) => st.favorites);
  const { apps } = useApps();
  return favorites.map((id) => {
    if (id.startsWith('feature:')) {
      const f = SYSTEM_FEATURES[id.slice(8) as SystemFeatureId];
      return { id, label: f?.label ?? id, feature: f?.id };
    }
    const app = apps.find((a) => a.id === id);
    if (app) return { id, label: app.label, app };
    const c = catalogFor(id);
    return { id, label: c?.label ?? id, app: c ? { id, label: c.label, category: c.category, brand: c.brand, isSystem: false, isTv: true } : undefined };
  });
}

function FavArt({ fav }: { fav: FavView }) {
  if (fav.app) return <AppIcon app={fav.app} className={s.favArt} />;
  const Icon = fav.feature ? SYSTEM_FEATURES[fav.feature].icon : LayoutGrid;
  return (
    <span className={clsx(s.favArt, s.favFeature)}>
      <Icon size={30} strokeWidth={1.8} aria-hidden />
    </span>
  );
}

export function HomeSection() {
  const favs = useFavViews();
  const favorites = useOs((st) => st.favorites);
  const setFavorites = useOs((st) => st.setFavorites);
  const toggleFavorite = useOs((st) => st.toggleFavorite);
  const widgets = useOs((st) => st.widgets.enabled);
  const setWidgets = useOs((st) => st.setWidgets);
  const { apps } = useApps();
  const weatherPlace = useOs((st) => st.settings.weatherPlace ?? 'New York');
  const setWeatherPlace = useOs((st) => st.setWeatherPlace);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);

  const editIndex = editing ? favorites.indexOf(editing) : -1;
  const editFav = favs.find((f) => f.id === editing);
  const move = (d: -1 | 1) => {
    const i = editIndex;
    const j = i + d;
    if (i < 0 || j < 0 || j >= favorites.length) return;
    const next = favorites.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setFavorites(next);
  };
  const addable = apps.filter((a) => !favorites.includes(a.id));

  return (
    <>
      <SectionHead title="Home">
        The apps listed on Home, and what sits under the clock.
      </SectionHead>

      <Group title="Favorites" hint="In the order they appear on Home. OK to move or remove.">
        <FocusZone id="set-favs" className={s.groupBody} aria-label="Favorites">
          {favs.map((f, i) => (
            <ListRow
              key={f.id}
              focusId={'set-fav-' + f.id}
              label={f.label}
              meta={String(i + 1)}
              className={s.row}
              onSelect={() => setEditing(f.id)}
              onMenu={() => setEditing(f.id)}
            />
          ))}
          <ListRow focusId="set-fav-add" icon={Plus} label="Add an app" quiet className={s.row} onSelect={() => setAdding(true)} />
        </FocusZone>
      </Group>

      <Group title="Weather">
        <LinkRow
          focusId="set-weather-place"
          icon={CloudSun}
          label="Weather place"
          description="City for the Weather widget on Home."
          value={weatherPlace}
          onSelect={() => setWeatherOpen(true)}
        />
      </Group>

      <Group title="Widgets" hint="The last one you turn on shows on Home">
        {Object.values(WIDGETS).map((w) => {
          const on = widgets.includes(w.id);
          return (
            <Toggle
              key={w.id}
              focusId={'set-widget-' + w.id}
              label={w.name}
              description={w.description}
              checked={on}
              onChange={(v) => setWidgets(v ? [w.id, ...widgets.filter((x) => x !== w.id)] : widgets.filter((x) => x !== w.id))}
            />
          );
        })}
      </Group>

      <Group>
        <LinkRow
          focusId="set-fav-reset"
          icon={RotateCcw}
          label="Restore default favorites"
          description="YouTube, Netflix, Prime Video, Disney+, Spotify, Plex"
          kind="none"
          onSelect={() => {
            setFavorites(DEFAULT_FAVORITES);
            toast('Favorites restored');
          }}
        />
      </Group>

      <TextEditSheet
        open={weatherOpen}
        title="Weather place"
        subtitle="City for the Weather widget on Home."
        initial={weatherPlace}
        maxLength={40}
        suggestions={['New York', 'San Francisco', 'London', 'Mumbai', 'Tokyo']}
        onClose={() => setWeatherOpen(false)}
        onSave={(v) => {
          setWeatherPlace(v);
          toast('Weather place set to ' + v);
        }}
      />

      {editFav && (
        <StagePortal>
          <Sheet open onClose={() => setEditing(null)} placement="center" width={520} className={s.dialog} aria-label={editFav.label}>
            <div className={s.dialogHead}>
              <FavArt fav={editFav} />
              <div>
                <h2 className={s.dialogTitle}>{editFav.label}</h2>
                <p className={s.dialogSub}>
                  Number {editIndex + 1} of {favorites.length} on Home
                </p>
              </div>
            </div>
            <FocusZone id="set-fav-actions" className={s.dialogActions}>
              <Button focusId="set-fav-left" icon={ArrowUp} disabled={editIndex <= 0} onSelect={() => move(-1)} autoFocus={editIndex > 0}>
                Move up
              </Button>
              <Button focusId="set-fav-right" icon={ArrowDown} disabled={editIndex >= favorites.length - 1} onSelect={() => move(1)} autoFocus={editIndex <= 0}>
                Move down
              </Button>
            </FocusZone>
            <div className={s.dialogFoot}>
              <Button
                focusId="set-fav-remove"
                variant="danger"
                icon={Trash2}
                onSelect={() => {
                  toggleFavorite(editFav.id);
                  setEditing(null);
                  toast(editFav.label + ' removed from Home');
                }}
              >
                Remove from Home
              </Button>
              <Button focusId="set-fav-done" variant="primary" onSelect={() => setEditing(null)}>
                Done
              </Button>
            </div>
          </Sheet>
        </StagePortal>
      )}

      {adding && (
        <StagePortal>
          <Sheet open onClose={() => setAdding(false)} placement="center" width={800} className={s.dialog} aria-label="Add to Home">
            <div>
              <h2 className={s.dialogTitle}>Add to Home</h2>
              <p className={s.dialogSub}>{addable.length ? 'Pick an app. It joins the end of your favorites.' : 'Every installed app is already on Home.'}</p>
            </div>
            {addable.length > 0 ? (
              <FocusZone id="set-add-grid" scroll="y" scrollPad={24} className={s.addGrid}>
                {addable.map((a, i) => (
                  <Focusable
                    key={a.id}
                    focusId={'set-add-' + a.id}
                    autoFocus={i === 0}
                    focusStyle="none"
                    className={s.favTile}
                    onSelect={() => {
                      toggleFavorite(a.id);
                      toast(a.label + ' added to Home');
                    }}
                    aria-label={a.label}
                  >
                    <AppIcon app={a} className={s.favArt} />
                    <span className={s.favLabel}>{a.label}</span>
                  </Focusable>
                ))}
              </FocusZone>
            ) : (
              <Button focusId="set-add-close" variant="primary" autoFocus onSelect={() => setAdding(false)}>
                Done
              </Button>
            )}
          </Sheet>
        </StagePortal>
      )}
    </>
  );
}
