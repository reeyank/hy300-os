import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ThemeId } from '@/design/themes';

/** Route ids. Adding a route = Wave 3 integration change (src/os/routes.tsx). */
export type RouteId = 'home' | 'apps' | 'search' | 'mirror' | 'ambient' | 'settings' | 'onboarding' | 'calibrate' | 'wifi' | 'bluetooth' | 'sound' | 'storage';
export type RouteParams = Record<string, string>;
export interface Route {
  id: RouteId;
  params: RouteParams;
}
/** Global overlays rendered above every screen by the shell. */
export type OverlayId = 'quick-settings';

export type ReduceMotionPref = 'system' | 'on' | 'off';
export type PerfPref = 'auto' | 'low' | 'high';
export type PerfTier = 'low' | 'high';

export interface Profile {
  name: string; // "Friend"
  deviceName: string; // shown to phones when casting, e.g. "HY300 Projector"
  initial: string; // avatar monogram
  onboarded: boolean;
}

export interface Settings {
  theme: ThemeId;
  reduceMotion: ReduceMotionPref;
  perf: PerfPref;
  clock24h: boolean;
  /** shrink the stage to compensate for projector overscan/keystone cropping: 0..0.08 */
  overscan: number;
  /** minutes of inactivity before ambient mode; 0 = never */
  screensaverMinutes: number;
  ambientStyle: 'aurora' | 'clock' | 'gallery';
  sounds: boolean;
  tempUnit: 'c' | 'f';
  /** city for the Weather widget on Home */
  weatherPlace: string;
}

export interface Recent {
  id: string; // app pkg or system feature id
  at: number;
}

export interface WidgetsState {
  /** ordered widget ids from src/features/widgets/registry */
  enabled: string[];
}

export interface OsState {
  profile: Profile;
  settings: Settings;
  /** ordered favorites: app package names or 'feature:*' ids */
  favorites: string[];
  recents: Recent[];
  widgets: WidgetsState;

  // runtime (not persisted)
  route: Route;
  stack: Route[];
  overlay: OverlayId | null;
  perfTier: PerfTier;
  reducedMotion: boolean;
  pageActive: boolean;
  lastInputAt: number;

  // actions
  setProfile: (patch: Partial<Profile>) => void;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  setTheme: (theme: ThemeId) => void;
  setWeatherPlace: (place: string) => void;
  toggleFavorite: (id: string) => void;
  setFavorites: (ids: string[]) => void;
  pushRecent: (id: string) => void;
  setWidgets: (enabled: string[]) => void;
  navigate: (id: RouteId, params?: RouteParams, opts?: { replace?: boolean; reset?: boolean }) => void;
  /** Pops overlay, then route stack. Returns false when already at the root home screen. */
  back: () => boolean;
  openOverlay: (id: OverlayId) => void;
  closeOverlay: () => void;
  setRuntime: (patch: Partial<Pick<OsState, 'perfTier' | 'reducedMotion' | 'pageActive' | 'lastInputAt'>>) => void;
}

export const DEFAULT_FAVORITES = [
  'com.google.android.youtube.tv',
  'com.netflix.ninja',
  'com.amazon.amazonvideo.livingroom',
  'com.disney.disneyplus',
  'com.spotify.tv.android',
  'com.plexapp.android',
];

export const DEFAULT_WIDGETS = ['clock', 'mirror-status', 'up-next'];

const HOME: Route = { id: 'home', params: {} };

export const useOs = create<OsState>()(
  persist(
    (set, get) => ({
      profile: { name: 'Friend', deviceName: "HY300 Projector", initial: 'F', onboarded: false },
      settings: {
        theme: 'aurora',
        reduceMotion: 'system',
        perf: 'auto',
        clock24h: false,
        overscan: 0,
        screensaverMinutes: 10,
        ambientStyle: 'clock',
        sounds: false,
        tempUnit: 'f',
        weatherPlace: 'New York',
      },
      favorites: DEFAULT_FAVORITES,
      recents: [],
      widgets: { enabled: DEFAULT_WIDGETS },

      route: HOME,
      stack: [HOME],
      overlay: null,
      perfTier: 'low',
      reducedMotion: false,
      pageActive: true,
      lastInputAt: Date.now(),

      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      setSetting: (key, value) => set((s) => ({ settings: { ...s.settings, [key]: value } })),
      setTheme: (theme) => set((s) => ({ settings: { ...s.settings, theme } })),
      setWeatherPlace: (weatherPlace) => set((s) => ({ settings: { ...s.settings, weatherPlace } })),
      toggleFavorite: (id) =>
        set((s) => ({
          favorites: s.favorites.includes(id) ? s.favorites.filter((f) => f !== id) : [...s.favorites, id],
        })),
      setFavorites: (ids) => set({ favorites: ids }),
      pushRecent: (id) =>
        set((s) => ({ recents: [{ id, at: Date.now() }, ...s.recents.filter((r) => r.id !== id)].slice(0, 12) })),
      setWidgets: (enabled) => set({ widgets: { enabled } }),

      navigate: (id, params = {}, opts = {}) => {
        const next: Route = { id, params };
        const { stack, route } = get();
        if (route.id === id && JSON.stringify(route.params) === JSON.stringify(params)) return;
        if (opts.reset) return set({ route: next, stack: id === 'home' ? [next] : [HOME, next], overlay: null });
        const base = opts.replace ? stack.slice(0, -1) : stack;
        set({ route: next, stack: [...base, next].slice(-16), overlay: null });
      },
      back: () => {
        const { overlay, stack, route } = get();
        if (overlay) {
          set({ overlay: null });
          return true;
        }
        if (stack.length > 1) {
          const nextStack = stack.slice(0, -1);
          set({ stack: nextStack, route: nextStack[nextStack.length - 1] });
          return true;
        }
        if (route.id !== 'home') {
          set({ stack: [HOME], route: HOME });
          return true;
        }
        return false;
      },
      openOverlay: (id) => set({ overlay: id }),
      closeOverlay: () => set({ overlay: null }),
      setRuntime: (patch) => set(patch),
    }),
    {
      name: 'hy300-os:v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        profile: s.profile,
        settings: s.settings,
        favorites: s.favorites,
        recents: s.recents,
        widgets: s.widgets,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<OsState>;
        return {
          ...current,
          ...p,
          profile: { ...current.profile, ...p.profile },
          settings: { ...current.settings, ...p.settings },
          widgets: { ...current.widgets, ...p.widgets },
        };
      },
    },
  ),
);

/** Non-React access for event handlers and modules. */
export const os = () => useOs.getState();
