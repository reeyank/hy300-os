/**
 * Spatial (D-pad) focus engine. DOM based: anything with [data-focusable] inside the active scope is a candidate.
 *
 *  - Scope: the newest mounted <FocusScope> (overlays, modals) or the stage root. Focus never leaves the scope.
 *  - Zone: <FocusZone id> groups items (a row, a grid, the dock). Moving inside a zone is preferred; entering a zone
 *    from outside restores the zone's last focused item when the zone has restore enabled.
 *  - Explicit neighbours: data-nav-up/down/left/right="<focusId>" override geometry.
 *  - Scrolling: the nearest [data-scroll="x" | "y" | "both"] ancestor is scrolled so the item stays fully visible.
 */
export type Direction = 'up' | 'down' | 'left' | 'right';

const SELECTOR = '[data-focusable]:not([data-disabled="true"])';
const scopes: HTMLElement[] = [];
const zoneMemory = new Map<string, string>(); // zoneId -> focusId
const routeMemory = new Map<string, string>(); // route key -> focusId
let stageRoot: HTMLElement | null = null;
let currentStageScale = 1;

export function setStageRoot(el: HTMLElement | null) {
  stageRoot = el;
}
export function setStageScale(scale: number) {
  currentStageScale = scale;
}
export function activeRoot(): HTMLElement {
  return scopes[scopes.length - 1] ?? stageRoot ?? document.body;
}
export function pushScope(el: HTMLElement) {
  scopes.push(el);
}
export function popScope(el: HTMLElement) {
  const i = scopes.lastIndexOf(el);
  if (i >= 0) scopes.splice(i, 1);
}

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function candidates(root: HTMLElement = activeRoot()): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter(visible);
}

export function focusedElement(): HTMLElement | null {
  const a = document.activeElement as HTMLElement | null;
  if (a && a.hasAttribute('data-focusable') && activeRoot().contains(a)) return a;
  return null;
}

export function focusedId(): string | null {
  return focusedElement()?.getAttribute('data-focus-id') ?? null;
}

function findById(id: string, root: HTMLElement = activeRoot()): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-focus-id="${CSS.escape(id)}"]`);
}

function zoneOf(el: Element | null): HTMLElement | null {
  return (el?.closest('[data-focus-zone]') as HTMLElement | null) ?? null;
}

/** Keep `el` visible inside its scroll container(s) without scrolling the stage itself. */
export function revealElement(el: HTMLElement, smooth = true) {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== stageRoot) {
    const axis = node.getAttribute('data-scroll');
    if (axis) {
      const pad = Number(node.getAttribute('data-scroll-pad') ?? 48);
      const er = el.getBoundingClientRect();
      const nr = node.getBoundingClientRect();
      const s = currentStageScale || 1;
      const opts: ScrollToOptions = { behavior: smooth ? 'smooth' : 'auto' };
      if (axis === 'x' || axis === 'both') {
        if (er.left < nr.left + pad * s) opts.left = node.scrollLeft - (nr.left + pad * s - er.left) / s;
        else if (er.right > nr.right - pad * s) opts.left = node.scrollLeft + (er.right - (nr.right - pad * s)) / s;
      }
      if (axis === 'y' || axis === 'both') {
        if (er.top < nr.top + pad * s) opts.top = node.scrollTop - (nr.top + pad * s - er.top) / s;
        else if (er.bottom > nr.bottom - pad * s) opts.top = node.scrollTop + (er.bottom - (nr.bottom - pad * s)) / s;
      }
      if (opts.left !== undefined || opts.top !== undefined) node.scrollTo(opts);
    }
    node = node.parentElement;
  }
}

let smoothReveal = true;
export function setSmoothReveal(v: boolean) {
  smoothReveal = v;
}

export function focusElement(el: HTMLElement | null): boolean {
  if (!el) return false;
  el.focus({ preventScroll: true });
  revealElement(el, smoothReveal);
  return document.activeElement === el;
}

export function focusById(id: string): boolean {
  return focusElement(findById(id));
}

/** Focus [data-autofocus] or the first candidate inside root. */
export function focusFirst(root: HTMLElement = activeRoot()): boolean {
  const auto = root.querySelector<HTMLElement>('[data-autofocus]' + SELECTOR.replace('[data-focusable]', ''));
  if (auto && auto.hasAttribute('data-focusable') && visible(auto)) return focusElement(auto);
  return focusElement(candidates(root)[0] ?? null);
}

function centre(r: DOMRect) {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function score(from: DOMRect, to: DOMRect, dir: Direction): number | null {
  const fc = centre(from);
  const tc = centre(to);
  let primary: number;
  let overlap: number;
  let ortho: number;
  const eps = 1;
  switch (dir) {
    case 'right':
      if (tc.x <= fc.x + eps || to.right <= from.right - eps) return null;
      primary = Math.max(0, to.left - from.right);
      overlap = Math.min(from.bottom, to.bottom) - Math.max(from.top, to.top);
      ortho = Math.abs(tc.y - fc.y);
      break;
    case 'left':
      if (tc.x >= fc.x - eps || to.left >= from.left + eps) return null;
      primary = Math.max(0, from.left - to.right);
      overlap = Math.min(from.bottom, to.bottom) - Math.max(from.top, to.top);
      ortho = Math.abs(tc.y - fc.y);
      break;
    case 'down':
      if (tc.y <= fc.y + eps || to.bottom <= from.bottom - eps) return null;
      primary = Math.max(0, to.top - from.bottom);
      overlap = Math.min(from.right, to.right) - Math.max(from.left, to.left);
      ortho = Math.abs(tc.x - fc.x);
      break;
    case 'up':
      if (tc.y >= fc.y - eps || to.top >= from.top + eps) return null;
      primary = Math.max(0, from.top - to.bottom);
      overlap = Math.min(from.right, to.right) - Math.max(from.left, to.left);
      ortho = Math.abs(tc.x - fc.x);
      break;
  }
  return primary + (overlap > 0 ? ortho * 0.3 : ortho * 2 + 400);
}

function best(from: HTMLElement, pool: HTMLElement[], dir: Direction): HTMLElement | null {
  const fr = from.getBoundingClientRect();
  let winner: HTMLElement | null = null;
  let winnerScore = Infinity;
  for (const c of pool) {
    if (c === from) continue;
    const s = score(fr, c.getBoundingClientRect(), dir);
    if (s !== null && s < winnerScore) {
      winnerScore = s;
      winner = c;
    }
  }
  return winner;
}

const NAV_ATTR: Record<Direction, string> = {
  up: 'data-nav-up',
  down: 'data-nav-down',
  left: 'data-nav-left',
  right: 'data-nav-right',
};

/** Move focus one step. Returns true when focus moved. */
export function moveFocus(dir: Direction): boolean {
  const current = focusedElement();
  if (!current) return focusFirst();

  const explicit = current.getAttribute(NAV_ATTR[dir]);
  if (explicit) {
    if (explicit === 'none') return false;
    if (focusById(explicit)) return true;
  }

  const all = candidates();
  const zone = zoneOf(current);
  if (zone) {
    const inZone = all.filter((c) => zoneOf(c) === zone);
    const local = best(current, inZone, dir);
    if (local) return focusElement(local);
    const trap = zone.getAttribute('data-zone-trap');
    if (trap && trap.split(' ').includes(dir)) return false;
  }

  const target = best(
    current,
    all.filter((c) => !zone || zoneOf(c) !== zone),
    dir,
  );
  if (!target) return false;

  const targetZone = zoneOf(target);
  if (targetZone && targetZone.hasAttribute('data-zone-restore')) {
    const remembered = zoneMemory.get(targetZone.getAttribute('data-focus-zone')!);
    const el = remembered ? findById(remembered, targetZone) : null;
    if (el && visible(el)) return focusElement(el);
  }
  return focusElement(target);
}

/**
 * Global focusin listener: remembers the last focused item per zone and per route
 * (`currentRouteKey` is read at focus time, so memory is always attributed to the visible route).
 */
export function installFocusMemory(currentRouteKey: () => string) {
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement;
    const id = el.getAttribute?.('data-focus-id');
    if (!id) return;
    const zone = zoneOf(el);
    if (zone) zoneMemory.set(zone.getAttribute('data-focus-zone')!, id);
    if (!el.closest('[data-focus-scope]')) routeMemory.set(currentRouteKey(), id);
  });
}

/**
 * Restore focus for a route inside `root` (the screen container): last focused item, else [data-autofocus],
 * else the first item. Returns false when root has no focusable yet (lazy screen still loading) so callers retry.
 */
export function restoreRouteFocus(routeKey: string, root: HTMLElement): boolean {
  const id = routeMemory.get(routeKey);
  const remembered = id ? findById(id, activeRoot()) : null;
  if (remembered && visible(remembered)) return focusElement(remembered);
  if (!candidates(root).length) return false;
  return focusFirst(root);
}
