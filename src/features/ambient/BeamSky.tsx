import { useMemo, useRef } from 'react';
import { useOs } from '@/os/store';
import { useFrameLoop } from '@/os/perf';
import { css, rng, themePalette, type Rgb } from './art';

/**
 * "Projector light": the beam crossing a dark room, in the theme's Signal color, with lamp-white dust drifting
 * through it. One color per element; the only softness is a single hue fading out. Drawn on a 320x180 canvas
 * (≈230 KB) that the compositor upscales 4x, so motes read as soft, out-of-focus specks.
 * ≤15 fps on tier low, 24 on high; one still frame under reduced motion; paused in the background.
 * This is the only animation loop on the device.
 */
const W = 320;
const H = 180;
// Beam: from the lens (off-frame, top left) widening toward the lower right, leaving the lower left dark for the time.
const LENS = { x: -W * 0.08, y: -H * 0.2 };
const EDGE_A = { x: W * 1.1, y: H * 0.3 };
const EDGE_B = { x: W * 0.62, y: H * 1.15 };

const ANG_A = Math.atan2(EDGE_A.y - LENS.y, EDGE_A.x - LENS.x);
const ANG_B = Math.atan2(EDGE_B.y - LENS.y, EDGE_B.x - LENS.x);
const MID = (ANG_A + ANG_B) / 2;
const HALF = Math.abs(ANG_B - ANG_A) / 2;
const REACH = W * 1.8;

interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  bright: number;
}

/** 0..1: how deep inside the beam a point sits (soft edges). */
function beamMask(x: number, y: number) {
  const off = Math.abs(Math.atan2(y - LENS.y, x - LENS.x) - MID) / HALF;
  return Math.max(0, Math.min(1, (1.1 - off) * 1.6));
}

/**
 * The beam itself never changes, so it is computed once per theme, pixel by pixel: Signal times a soft-edged wedge
 * mask times the falloff with distance from the lens. Written straight to ImageData, so there are no gradient
 * dither patterns or wedge steps to show once the compositor upscales it.
 */
function paintBeam(signal: Rgb): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { alpha: false })!;
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const off = Math.abs(Math.atan2(y - LENS.y, x - LENS.x) - MID) / HALF;
      const edge = Math.max(0, Math.min(1, (1.05 - off) / 0.55));
      const dist = Math.hypot(x - LENS.x, y - LENS.y) / REACH;
      const k = edge * edge * (3 - 2 * edge) * Math.max(0.16, 0.85 - dist * 1.1);
      const p = (y * W + x) * 4;
      d[p] = signal[0] * k;
      d[p + 1] = signal[1] * k;
      d[p + 2] = signal[2] * k;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function BeamSky() {
  const ref = useRef<HTMLCanvasElement>(null);
  const tier = useOs((st) => st.perfTier);
  const theme = useOs((st) => st.settings.theme);
  const pal = useMemo(themePalette, [theme]);
  const beam = useMemo(() => paintBeam(pal.signal), [pal]);
  const motes = useMemo<Mote[]>(() => {
    const r = rng(42);
    return Array.from({ length: tier === 'low' ? 40 : 64 }, () => ({
      x: r() * W,
      y: r() * H,
      r: 0.35 + Math.pow(r(), 3) * 1.5,
      vx: (r() - 0.4) * 1.4,
      vy: -0.4 - r() * 1.0,
      phase: r() * 6.28,
      bright: 0.3 + r() * 0.6,
    }));
  }, [tier]);

  useFrameLoop(
    (t) => {
      const ctx = ref.current?.getContext('2d', { alpha: false });
      if (!ctx) return;
      ctx.drawImage(beam, 0, 0);

      // dust: drifts up and across, lit only where it crosses the beam
      for (const m of motes) {
        const x = (((m.x + m.vx * t + Math.sin(t * 0.3 + m.phase) * 3) % W) + W) % W;
        const y = (((m.y + m.vy * t + Math.cos(t * 0.23 + m.phase) * 2) % H) + H) % H;
        const lit = beamMask(x, y);
        if (lit < 0.03) continue;
        const a = lit * m.bright * (0.55 + 0.45 * Math.sin(t * 0.9 + m.phase));
        ctx.fillStyle = css(pal.lamp, Number(a.toFixed(3)));
        ctx.beginPath();
        ctx.arc(x, y, m.r, 0, 6.283);
        ctx.fill();
      }
    },
    tier === 'low' ? 15 : 24,
  );

  return <canvas ref={ref} width={W} height={H} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden />;
}
