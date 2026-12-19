import { useOs, type RouteId, type RouteParams } from './store';

const ROUTES: RouteId[] = ['home', 'apps', 'search', 'mirror', 'ambient', 'settings', 'onboarding', 'calibrate', 'wifi', 'bluetooth', 'sound', 'storage'];

export function parseHash(hash: string): { id: RouteId; params: RouteParams } | null {
  const m = /^#\/([a-z-]+)(?:\?(.*))?$/.exec(hash);
  if (!m || !ROUTES.includes(m[1] as RouteId)) return null;
  const params: RouteParams = {};
  new URLSearchParams(m[2] ?? '').forEach((v, k) => (params[k] = v));
  return { id: m[1] as RouteId, params };
}

export function routeToHash(id: RouteId, params: RouteParams): string {
  const q = new URLSearchParams(params).toString();
  return '#/' + id + (q ? '?' + q : '');
}

/** Keeps location.hash in sync with the store (deep links for dev + screenshots: index.html#/apps). */
export function installHashSync() {
  const initial = parseHash(location.hash);
  if (initial && initial.id !== 'home') useOs.getState().navigate(initial.id, initial.params, { reset: true });
  useOs.subscribe((s, prev) => {
    if (s.route === prev.route) return;
    const h = routeToHash(s.route.id, s.route.params);
    if (location.hash !== h) history.replaceState(null, '', h);
  });
  window.addEventListener('hashchange', () => {
    const r = parseHash(location.hash);
    if (r) useOs.getState().navigate(r.id, r.params);
  });
}

export const navigate = (id: RouteId, params?: RouteParams, opts?: { replace?: boolean; reset?: boolean }) =>
  useOs.getState().navigate(id, params, opts);
export const useRoute = () => useOs((s) => s.route);
