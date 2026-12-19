import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ListRow, toast } from '@/ui';
import { FocusZone, focusById } from '@/os/focus';
import { useBackHandler } from '@/os/back';
import { useOs } from '@/os/store';
import { greeting, useNow } from '@/os/time';
import { catalogFor, getApp, launchApp, useApps } from '@/os/apps';
import { SYSTEM_FEATURES, launchFeature, type SystemFeatureId } from '@/os/device';
import { timeAgo } from './copy';
import s from './Home.module.css';

interface Entry {
  /** favorite or recent id: a package name or 'feature:<id>' */
  id: string;
  focusId: string;
  label: string;
  fav: boolean;
  at?: number;
  missing?: boolean;
}

const MAX_RECENTS = 2;

const HIDDEN_FEATURES = new Set<SystemFeatureId>(['settings', 'stock-launcher']);

function describe(id: string, loaded: boolean): { label: string; missing: boolean } | null {
  if (id.startsWith('feature:')) {
    const fid = id.slice(8) as SystemFeatureId;
    if (HIDDEN_FEATURES.has(fid)) return null;
    const f = SYSTEM_FEATURES[fid];
    return f ? { label: f.label, missing: false } : null;
  }
  const app = getApp(id);
  if (app) return { label: app.label, missing: false };
  const c = catalogFor(id);
  if (c) return { label: c.label, missing: loaded };
  return null;
}

async function open(e: Entry) {
  if (e.id.startsWith('feature:')) {
    const f = SYSTEM_FEATURES[e.id.slice(8) as SystemFeatureId];
    if (!(await launchFeature(f.id))) toast(`${f.label} didn't open on this projector.`);
    return;
  }
  if (e.missing) toast(`${e.label} isn't installed. Opening the Play Store.`);
  if (!(await launchApp(e.id)) && !e.missing) toast(`${e.label} didn't open. Try again from Apps.`);
}

/** Favorites with their recency, up to two other recents, then All apps. The most recent favorite is the autoFocus. */
function useEntries(): { entries: Entry[]; autoId?: string; appCount?: number } {
  const favorites = useOs((st) => st.favorites);
  const recents = useOs((st) => st.recents);
  const { apps, loaded } = useApps();
  return useMemo(() => {
    const at = new Map<string, number>();
    for (const r of recents) if (!at.has(r.id)) at.set(r.id, r.at);
    const lastUsed = (id: string) => at.get(id) ?? at.get(getApp(id)?.id ?? id);

    const entries: Entry[] = [];
    const seen = new Set<string>();
    for (const id of favorites) {
      const d = describe(id, loaded);
      if (!d || seen.has(id)) continue;
      seen.add(id);
      seen.add(getApp(id)?.id ?? id);
      entries.push({ id, focusId: 'fav-' + id, label: d.label, fav: true, at: lastUsed(id), missing: d.missing });
    }
    let extra = 0;
    for (const r of recents) {
      if (extra >= MAX_RECENTS) break;
      if (seen.has(r.id)) continue;
      const d = describe(r.id, loaded);
      if (!d || d.missing || r.id.startsWith('feature:')) continue;
      seen.add(r.id);
      entries.push({ id: r.id, focusId: 'recent-' + r.id, label: d.label, fav: false, at: r.at });
      extra++;
    }
    const newest = entries.filter((e) => e.fav && e.at).sort((a, b) => b.at! - a.at!)[0] ?? entries.find((e) => e.fav);
    return { entries, autoId: newest?.focusId, appCount: loaded ? apps.length : undefined };
  }, [favorites, recents, apps, loaded]);
}

const ALL_APPS_ID = 'fav-all';

interface Moving {
  id: string;
  original: string[];
}

/**
 * Your favorites list on the black wall. Rearrange from the remote:
 *   MENU on a favorite lifts it (Signal plate) · UP/DOWN moves it · OK or MENU drops it · BACK puts it back.
 * Rows glide to their new place on transform only; focus stays on the moving row.
 */
export function AppList({ leftTo, onFocusIn }: { leftTo: string; onFocusIn: (focusId: string) => void }) {
  const now = useNow();
  const name = useOs((st) => st.profile.name);
  const navigate = useOs((st) => st.navigate);
  const favorites = useOs((st) => st.favorites);
  const setFavorites = useOs((st) => st.setFavorites);
  const toggleFavorite = useOs((st) => st.toggleFavorite);
  const { entries, autoId, appCount } = useEntries();
  const [moving, setMoving] = useState<Moving | null>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const flipFrom = useRef<Map<string, number> | null>(null);

  const favIds = entries.filter((e) => e.fav).map((e) => e.id);
  const movingEntry = moving ? entries.find((e) => e.fav && e.id === moving.id) : undefined;

  const shift = (dir: -1 | 1) => {
    if (!moving) return;
    const i = favIds.indexOf(moving.id);
    const other = favIds[i + dir];
    if (i < 0 || !other) return;
    const from = new Map<string, number>();
    rows.current.forEach((el, id) => from.set(id, el.offsetTop));
    flipFrom.current = from;
    const next = [...favorites];
    const a = next.indexOf(moving.id);
    const b = next.indexOf(other);
    [next[a], next[b]] = [next[b], next[a]];
    setFavorites(next);
  };

  // While a row is lifted, the arrows and OK belong to it (capture phase, ahead of the focus engine).
  useEffect(() => {
    if (!moving) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'ArrowUp' || k === 'ArrowDown') shift(k === 'ArrowUp' ? -1 : 1);
      else if (k === 'Enter' || k === ' ' || k === 'ContextMenu' || k === 'm') setMoving(null);
      else if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  useBackHandler(() => {
    if (!moving) return false;
    setFavorites(moving.original);
    setMoving(null);
    return true;
  }, !!moving);

  // FLIP on translateY: each row starts where it was and eases into its new slot.
  useLayoutEffect(() => {
    const from = flipFrom.current;
    flipFrom.current = null;
    if (from) {
      rows.current.forEach((el, id) => {
        const before = from.get(id);
        if (before === undefined) return;
        const dy = before - el.offsetTop;
        if (Math.abs(dy) < 1) return;
        el.style.transition = 'none';
        el.style.transform = `translateY(${dy}px)`;
        void el.offsetWidth;
        el.style.transition = '';
        el.style.transform = '';
      });
    }
    if (moving && document.activeElement?.getAttribute('data-focus-id') !== 'fav-' + moving.id) focusById('fav-' + moving.id);
  }, [favorites, moving]);

  const rowRef = (focusId: string) => (el: HTMLElement | null) => {
    if (el) rows.current.set(focusId, el);
    else rows.current.delete(focusId);
  };

  return (
    <section className={s.main} aria-label="Apps">
      <h1 className={s.hello}>
        {greeting(now)}, {name}
      </h1>
      <FocusZone
        id="home-list"
        scroll="y"
        scrollPad={64}
        className={clsx(s.list, moving && s.listMoving)}
        aria-label="Favorites"
      >
        <div
          className={s.listInner}
          onFocus={(e) => {
            const id = (e.target as HTMLElement).getAttribute('data-focus-id') ?? '';
            if (moving && id !== 'fav-' + moving.id) setMoving(null);
            if (id) onFocusIn(id);
          }}
        >
          {entries.map((e) => {
            const isMoving = moving?.id === e.id && e.fav;
            return (
              <ListRow
                key={e.focusId}
                ref={rowRef(e.focusId)}
                focusId={e.focusId}
                size="lg"
                label={e.label}
                meta={e.missing ? 'Not installed' : e.at ? timeAgo(e.at, now) : undefined}
                autoFocus={e.focusId === autoId}
                className={clsx(s.row, isMoving && s.moving)}
                nav={{ left: leftTo }}
                aria-label={isMoving ? e.label + ', moving' : undefined}
                onSelect={() => (moving ? setMoving(null) : void open(e))}
                onMenu={() => {
                  if (moving) return setMoving(null);
                  if (e.fav) {
                    if (favIds.length > 1) setMoving({ id: e.id, original: favorites });
                    return;
                  }
                  toggleFavorite(e.id);
                  toast(`Added ${e.label} to favorites`);
                }}
              />
            );
          })}
          {entries.length === 0 && (
            <ListRow
              focusId="fav-empty"
              size="lg"
              label="Add favorites"
              meta="Press Menu on any app"
              autoFocus
              className={s.row}
              nav={{ left: leftTo }}
              onSelect={() => navigate('apps')}
            />
          )}
          <ListRow
            focusId={ALL_APPS_ID}
            size="lg"
            quiet
            label="All apps"
            meta={appCount}
            className={s.row}
            nav={{ left: leftTo }}
            onSelect={() => navigate('apps')}
          />
        </div>
      </FocusZone>
      {movingEntry && (
        <p className={s.hint} role="status">
          Move {movingEntry.label} with up and down. OK to drop.
        </p>
      )}
    </section>
  );
}
