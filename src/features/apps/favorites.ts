import { catalogFor, type AppEntry } from '@/os/apps';
import { useOs } from '@/os/store';

/** Favorites hold package ids; a known app counts as a favorite under any of its packages. */
function matches(fav: string, app: Pick<AppEntry, 'id' | 'catalogId'>) {
  if (fav === app.id) return true;
  return !!app.catalogId && catalogFor(fav)?.id === app.catalogId;
}

export function isFavoriteIn(favorites: string[], app: Pick<AppEntry, 'id' | 'catalogId'>) {
  return favorites.some((f) => matches(f, app));
}

export function isFavorite(app: Pick<AppEntry, 'id' | 'catalogId'>) {
  return isFavoriteIn(useOs.getState().favorites, app);
}

/** Returns true when the app was added. */
export function toggleFavoriteApp(app: Pick<AppEntry, 'id' | 'catalogId'>): boolean {
  const { favorites, setFavorites } = useOs.getState();
  if (isFavoriteIn(favorites, app)) {
    setFavorites(favorites.filter((f) => !matches(f, app)));
    return false;
  }
  setFavorites([...favorites, app.id]);
  return true;
}
