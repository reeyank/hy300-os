import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import HomeScreen from '@/features/home/HomeScreen';
import type { RouteId } from './store';

type Screen = ComponentType | LazyExoticComponent<ComponentType>;

const loaders = {
  apps: () => import('@/features/apps/AppsScreen'),
  search: () => import('@/features/apps/SearchScreen'),
  mirror: () => import('@/features/mirror/MirrorScreen'),
  ambient: () => import('@/features/ambient/AmbientScreen'),
  settings: () => import('@/features/settings/SettingsScreen'),
  onboarding: () => import('@/features/onboarding/OnboardingScreen'),
  calibrate: () => import('@/features/calibrate/CalibrateScreen'),
  wifi: () => import('@/features/system/WifiScreen'),
  bluetooth: () => import('@/features/system/BluetoothScreen'),
  sound: () => import('@/features/system/SoundScreen'),
  storage: () => import('@/features/system/StorageScreen'),
} satisfies Record<Exclude<RouteId, 'home'>, () => Promise<{ default: ComponentType }>>;

/** Route → screen. Home is in the initial chunk; everything else is a lazy chunk (smaller boot on 1 GB RAM). */
export const SCREENS: Record<RouteId, Screen> = {
  home: HomeScreen,
  apps: lazy(loaders.apps),
  search: lazy(loaders.search),
  mirror: lazy(loaders.mirror),
  ambient: lazy(loaders.ambient),
  settings: lazy(loaders.settings),
  onboarding: lazy(loaders.onboarding),
  calibrate: lazy(loaders.calibrate),
  wifi: lazy(loaders.wifi),
  bluetooth: lazy(loaders.bluetooth),
  sound: lazy(loaders.sound),
  storage: lazy(loaders.storage),
};

/** Routes that show the global dock. */
export const DOCK_ROUTES: RouteId[] = ['home', 'apps', 'mirror', 'settings', 'search'];

/** Warm lazy chunks after first paint so the first navigation is instant. */
export function preloadScreens() {
  const idle = (cb: () => void) =>
    'requestIdleCallback' in window ? (window as Window & { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(cb) : setTimeout(cb, 1500);
  idle(() => Object.values(loaders).forEach((l) => void l()));
}
