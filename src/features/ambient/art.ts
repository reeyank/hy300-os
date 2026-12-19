/**
 * "Film stills": five scenes painted on the device (no image files) in the theme's own two lights: the Signal color
 * for the land, sea and sky, and lamp white for the one light source in each scene. Flat bands and soft shapes like a
 * screen print, no gradients, grain or vignette, and mostly black so the room stays dark. Each still is painted once
 * into a 960x540 canvas.
 */

/** Small deterministic PRNG (mulberry32) so every painting is reproducible from its seed. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ART_W = 960;
export const ART_H = 540;

export type Rgb = [number, number, number];

/** The two lights every ambient scene is drawn with, read from the active theme. */
export interface Palette {
  signal: Rgb;
  lamp: Rgb;
}

const FALLBACK: Palette = { signal: [29, 46, 189], lamp: [240, 233, 221] };

function parseColor(v: string): Rgb | null {
  const s = v.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const fn = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(s);
  return fn ? [Number(fn[1]), Number(fn[2]), Number(fn[3])] : null;
}

/** Current theme's Signal and lamp (CSS custom properties on <html>). */
export function themePalette(): Palette {
  if (typeof document === 'undefined') return FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  return {
    signal: parseColor(cs.getPropertyValue('--signal')) ?? FALLBACK.signal,
    lamp: parseColor(cs.getPropertyValue('--lamp')) ?? FALLBACK.lamp,
  };
}

/** `c` dimmed toward black by `k` (0 = black, 1 = full). */
export const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
/** a → b by t. */
export const blend = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const css = (c: Rgb, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

type Ctx = CanvasRenderingContext2D;
type Painter = (ctx: Ctx, r: () => number, p: Palette) => void;

/**
 * Flat horizontal bands from y0 to y1, one color each: a stepped sky, not a gradient. Each band is 0.68x the height
 * of the one above, so the steps tighten toward the horizon the way the light does.
 */
function bands(ctx: Ctx, colors: Rgb[], y0 = 0, y1 = ART_H) {
  const q = 0.68;
  const total = (1 - Math.pow(q, colors.length)) / (1 - q);
  let y = y0;
  colors.forEach((c, i) => {
    const h = ((y1 - y0) * Math.pow(q, i)) / total;
    ctx.fillStyle = css(c);
    ctx.fillRect(0, Math.floor(y), ART_W, Math.ceil(h) + 1);
    y += h;
  });
}

function disc(ctx: Ctx, x: number, y: number, rad: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, 6.283);
  ctx.fill();
}

/**
 * The glow around a light, as three flat rings of one color stepping down (screen-print style). Canvas gradients get
 * dithered on dark fields and show as a noisy box once upscaled; flat rings stay clean.
 */
function halo(ctx: Ctx, x: number, y: number, rad: number, c: Rgb, a: number) {
  for (let i = 0; i < 3; i++) disc(ctx, x, y, rad * (1 - i * 0.22), css(c, a / 2));
}

function wave(r: () => number) {
  const f = [0.6 + r() * 1.2, 2 + r() * 3, 6 + r() * 6];
  const ph = [r() * 6.28, r() * 6.28, r() * 6.28];
  const a = [1, 0.35, 0.1];
  return (u: number) => f.reduce((s, fi, i) => s + a[i] * Math.sin(u * fi * 6.283 + ph[i]), 0) / 1.45;
}

function ridge(ctx: Ctx, w: (u: number) => number, base: number, amp: number, fill: string, jag = 0, r?: () => number) {
  ctx.beginPath();
  ctx.moveTo(0, ART_H);
  for (let x = 0; x <= ART_W; x += 6) ctx.lineTo(x, base + w(x / ART_W) * amp + (jag && r ? (r() - 0.5) * jag : 0));
  ctx.lineTo(ART_W, ART_H);
  ctx.fillStyle = fill;
  ctx.fill();
}

const dunes: Painter = (ctx, r, { signal, lamp }) => {
  const hz = ART_H * 0.62;
  bands(ctx, [0.12, 0.2, 0.3, 0.42, 0.56].map((k) => shade(signal, k)), 0, hz + 40);
  const sx = ART_W * (0.6 + r() * 0.2);
  halo(ctx, sx, hz, 84, lamp, 0.14);
  disc(ctx, sx, hz, 34, css(shade(lamp, 0.82)));
  const layers = [0.5, 0.4, 0.3, 0.2, 0.12, 0.05];
  layers.forEach((k, i) => {
    const w = wave(r);
    const base = ART_H * (0.6 + i * 0.075);
    const amp = 18 + i * 10;
    ridge(ctx, w, base, amp, css(shade(signal, k)));
    ctx.beginPath();
    for (let x = 0; x <= ART_W; x += 6) ctx.lineTo(x, base + w(x / ART_W) * amp);
    ctx.strokeStyle = css(lamp, 0.22 - i * 0.035);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  });
};

const lake: Painter = (ctx, r, { signal, lamp }) => {
  const hz = ART_H * 0.6;
  bands(ctx, [0, 0.04, 0.08, 0.13].map((k) => shade(signal, k)), 0, hz);
  ctx.fillStyle = css(shade(signal, 0.06));
  ctx.fillRect(0, hz, ART_W, ART_H - hz);
  for (let i = 0; i < 140; i++) {
    const s = r() > 0.93 ? 2 : 1;
    ctx.fillStyle = css(lamp, 0.12 + r() * 0.45);
    ctx.fillRect(r() * ART_W, Math.pow(r(), 1.5) * hz * 0.75, s, s);
  }
  const mx = ART_W * (0.3 + r() * 0.4);
  const my = hz * 0.38;
  halo(ctx, mx, my, 66, lamp, 0.1);
  disc(ctx, mx, my, 26, css(shade(lamp, 0.9)));
  const far = wave(r);
  ridge(ctx, (u) => Math.abs(far(u)), hz - 70, -40, css(shade(signal, 0.24)));
  ctx.fillStyle = css(shade(signal, 0.24));
  ctx.fillRect(0, hz - 32, ART_W, 32);
  ridge(ctx, (u) => Math.abs(Math.sin(u * 9.4 + 1)) * 0.6 + Math.sin(u * 23) * 0.1, hz - 22, -22, css(shade(signal, 0.1)));
  ctx.fillStyle = css(shade(signal, 0.1));
  ctx.fillRect(0, hz - 8, ART_W, 9);
  for (let i = 0; i < 100; i++) {
    const t = r();
    const y = hz + 4 + t * (ART_H - hz - 8);
    const x = mx + (r() - 0.5) * (16 + t * 140) * 1.5;
    const len = 6 + r() * (24 + t * 80);
    ctx.fillStyle = css(lamp, (0.5 - t * 0.4) * (0.4 + r() * 0.6));
    ctx.fillRect(x - len / 2, y, len, 1.2 + t * 1.6);
  }
};

const bay: Painter = (ctx, r, { signal, lamp }) => {
  const hz = ART_H * 0.6;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ART_W, ART_H);
  // the far shore: a low dark hill line just above the water
  const shore = wave(r);
  ridge(ctx, (u) => Math.abs(shore(u)), hz - 6, -34, css(shade(signal, 0.12)));
  ctx.fillStyle = css(shade(signal, 0.05));
  ctx.fillRect(0, hz, ART_W, ART_H - hz);
  // shore lights: small points of lamp (a few in Signal), each with a tight halo and a broken streak on the water
  for (let i = 0; i < 64; i++) {
    const x = r() * ART_W;
    const y = hz - 3 - Math.pow(r(), 2.2) * 30;
    const c = r() < 0.78 ? lamp : blend(signal, lamp, 0.35);
    const a = 0.35 + r() * 0.5;
    const rad = 1 + r() * 1.6;
    halo(ctx, x, y, rad * 6, c, a * 0.18);
    disc(ctx, x, y, rad, css(c, a));
    const reach = (ART_H - hz) * (0.35 + r() * 0.6);
    for (let yy = hz + 4; yy < hz + reach; yy += 3 + r() * 5) {
      const t = (yy - hz) / reach;
      const len = 1.5 + r() * 5 * (1 - t * 0.5);
      ctx.fillStyle = css(c, a * 0.5 * (1 - t));
      ctx.fillRect(x - len / 2 + (r() - 0.5) * 3, yy, len, 1.4);
    }
  }
};

const ridges: Painter = (ctx, r, { signal, lamp }) => {
  // first light: the lowest band of sky warms a little toward lamp
  bands(ctx, [...[0.18, 0.26, 0.36].map((k) => shade(signal, k)), blend(shade(signal, 0.48), lamp, 0.16)], 0, ART_H * 0.62);
  const layers = [0.44, 0.36, 0.29, 0.22, 0.16, 0.1, 0.05];
  layers.forEach((k, i) => {
    const w = wave(r);
    const base = ART_H * (0.48 + i * 0.065);
    ridge(ctx, w, base, 26 + i * 6, css(shade(signal, k)), 3 + i, r);
  });
};

const sea: Painter = (ctx, r, { signal, lamp }) => {
  const hz = ART_H * 0.62;
  bands(ctx, [0.1, 0.17, 0.26, 0.36, 0.48].map((k) => shade(signal, k)), 0, hz);
  ctx.fillStyle = css(shade(signal, 0.12));
  ctx.fillRect(0, hz, ART_W, ART_H - hz);
  const sx = ART_W * (0.4 + r() * 0.25);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ART_W, hz);
  ctx.clip();
  halo(ctx, sx, hz, 100, lamp, 0.14);
  disc(ctx, sx, hz + 6, 40, css(shade(lamp, 0.86)));
  ctx.restore();
  // thin evening cloud: flat dark slivers across the sky
  for (let i = 0; i < 12; i++) {
    const y = ART_H * (0.08 + r() * 0.38);
    const len = 220 + r() * 420;
    const x0 = r() * ART_W - 160;
    ctx.fillStyle = css(shade(signal, 0.06), 0.7);
    ctx.beginPath();
    ctx.ellipse(x0 + len / 2, y, len / 2, 1.5 + r() * 3, 0, 0, 6.283);
    ctx.fill();
  }
  for (let i = 0; i < 220; i++) {
    const t = Math.pow(r(), 0.8);
    const y = hz + 3 + t * (ART_H - hz - 6);
    const x = sx + (r() - 0.5) * (30 + t * 420);
    const len = 3 + r() * (10 + t * 40);
    ctx.fillStyle = css(lamp, (0.6 - t * 0.45) * r());
    ctx.fillRect(x - len / 2, y, len, 1 + t * 1.5);
  }
};

export interface Artwork {
  title: string;
  paint: Painter;
}

export const ARTWORKS: Artwork[] = [
  { title: 'Dunes at dusk', paint: dunes },
  { title: 'Moonrise over the lake', paint: lake },
  { title: 'Lights across the bay', paint: bay },
  { title: 'Mountains before dawn', paint: ridges },
  { title: 'Last light on the sea', paint: sea },
];

/** Paint artwork `index` (seeded by `seed`) into a 960x540 canvas in the given palette. */
export function paintArtwork(canvas: HTMLCanvasElement, index: number, seed: number, palette: Palette = themePalette()) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  const i = ((index % ARTWORKS.length) + ARTWORKS.length) % ARTWORKS.length;
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ART_W, ART_H);
  ARTWORKS[i].paint(ctx, rng(seed * 7919 + i * 104729), palette);
  ctx.restore();
}
