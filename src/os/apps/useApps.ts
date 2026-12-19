import { useEffect } from 'react';
import { create } from 'zustand';
import { native, onNativeEvent, type AppInfo } from '@/os/bridge';
import { useOs } from '@/os/store';
import { CATALOG, catalogFor, storeUrl, type AppCategory, type Brand, type CatalogEntry } from './catalog';

export interface AppEntry {
  /** package name — the id used in favorites/recents */
  id: string;
  label: string;
  category: AppCategory;
  brand?: Brand;
  iconUrl?: string;
  bannerUrl?: string;
  isSystem: boolean;
  isTv: boolean;
  /** catalog slug when this is a known app */
  catalogId?: string;
  versionName?: string;
  installedAt?: number;
}

interface AppsState {
  apps: AppEntry[];
  loaded: boolean;
  refresh: () => Promise<void>;
}

const SELF = 'app.hy300.os';
/** Stock Android settings shells are never shown as apps; launching one defensively lands in HY300 OS Settings. */
export const STOCK_SETTINGS_PKGS = ['com.android.tv.settings', 'com.android.settings'];

function toEntry(a: AppInfo): AppEntry {
  const c = catalogFor(a.pkg);
  return {
    id: a.pkg,
    label: c?.label ?? a.label,
    category: c?.category ?? (a.isSystem ? 'system' : 'tools'),
    brand: c?.brand,
    iconUrl: a.iconUrl,
    bannerUrl: a.bannerUrl,
    isSystem: a.isSystem,
    isTv: a.isTv,
    catalogId: c?.id,
    versionName: a.versionName,
    installedAt: a.installedAt,
  };
}

/** One entry per known app (TV package wins over phone/alt packages); unknown apps pass through. */
function dedupe(list: AppEntry[]): AppEntry[] {
  const best = new Map<string, AppEntry>();
  const out: AppEntry[] = [];
  for (const e of list) {
    if (!e.catalogId) {
      out.push(e);
      continue;
    }
    const prev = best.get(e.catalogId);
    const pkgs = catalogFor(e.id)!.pkgs;
    if (!prev || pkgs.indexOf(e.id) < pkgs.indexOf(prev.id)) best.set(e.catalogId, e);
  }
  return [...out, ...best.values()];
}

const useAppsStore = create<AppsState>((set) => ({
  apps: [],
  loaded: false,
  refresh: async () => {
    const list = await native.listApps();
    const entries = dedupe(list.filter((a) => a.pkg !== SELF && !STOCK_SETTINGS_PKGS.includes(a.pkg)).map(toEntry)).sort((a, b) => a.label.localeCompare(b.label));
    set({ apps: entries, loaded: true });
  },
}));

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  onNativeEvent('packages-changed', () => void useAppsStore.getState().refresh());
  void useAppsStore.getState().refresh();
}

/** Installed launchable apps (cached, refreshed on package changes). */
export function useApps() {
  useEffect(wire, []);
  return useAppsStore();
}

/**
 * Installed app for an id. Accepts any package of a known app, so a favorite saved as the TV package still
 * resolves when only the phone build is installed.
 */
export function getApp(id: string): AppEntry | undefined {
  const apps = useAppsStore.getState().apps;
  const direct = apps.find((a) => a.id === id);
  if (direct) return direct;
  const c = catalogFor(id);
  return c ? apps.find((a) => a.catalogId === c.id) : undefined;
}

export function isInstalled(id: string): boolean {
  return !!getApp(id);
}

/** Catalog apps that are not installed (built-ins excluded), in catalog order. */
export function missingCatalog(apps: AppEntry[]): CatalogEntry[] {
  const have = new Set(apps.map((a) => a.catalogId).filter(Boolean));
  return CATALOG.filter((c) => !c.builtIn && !have.has(c.id));
}

/** An AppEntry for a catalog app, installed or not (for art and labels). */
export function entryFor(c: CatalogEntry): AppEntry {
  return getApp(c.pkgs[0]) ?? { id: c.pkgs[0], label: c.label, category: c.category, brand: c.brand, isSystem: false, isTv: true, catalogId: c.id };
}

/** Open the store page for a known app; falls back to its website. */
export async function openInStore(idOrEntry: string | CatalogEntry): Promise<boolean> {
  const c = typeof idOrEntry === 'string' ? catalogFor(idOrEntry) : idOrEntry;
  const url = c ? storeUrl(c) : 'market://details?id=' + idOrEntry;
  if (await native.openUrl(url)) return true;
  return c?.url ? native.openUrl(c.url) : false;
}

/**
 * Launch an app by package and record it in recents. Known apps resolve to whichever of their packages is
 * installed; a known app that is not installed opens its store page instead.
 */
export async function launchApp(id: string): Promise<boolean> {
  if (STOCK_SETTINGS_PKGS.includes(id)) {
    useOs.getState().navigate('settings');
    return true;
  }
  const app = getApp(id);
  const pkg = app?.id ?? id;
  const { loaded } = useAppsStore.getState();
  if (!app && loaded && catalogFor(id)) return openInStore(id);
  useOs.getState().pushRecent(pkg);
  return native.launchApp(pkg);
}
