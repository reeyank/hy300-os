import clsx from 'clsx';
import { useState, useSyncExternalStore } from 'react';
import type { AppEntry } from './useApps';
import s from './AppIcon.module.css';

export interface AppIconProps {
  app: Pick<AppEntry, 'label' | 'brand' | 'iconUrl' | 'bannerUrl'>;
  /** 'banner' = 16:9 TV tile art, 'icon' = square mark, 'hero' = fills its parent with the logo set left */
  variant?: 'banner' | 'icon' | 'hero';
  className?: string;
}

/**
 * Brand art (~25 KB of SVG paths) loads as its own chunk right after boot so it stays out of the initial JS
 * budget; tiles paint their brand background first and the mark appears a frame later.
 */
type GlyphArtFn = typeof import('./brandArt').glyphArt;
let glyphArt: GlyphArtFn | null = null;
const artListeners = new Set<() => void>();
void import('./brandArt').then((m) => {
  glyphArt = m.glyphArt;
  artListeners.forEach((l) => l());
});
const subscribeArt = (l: () => void) => {
  artListeners.add(l);
  return () => artListeners.delete(l);
};
const useGlyphArt = () => useSyncExternalStore(subscribeArt, () => glyphArt);

function Monogram({ label, square }: { label: string; square: boolean }) {
  const letter = (label.trim()[0] ?? '?').toUpperCase();
  return (
    <svg viewBox={square ? '0 0 100 100' : '0 0 160 90'} className={s.svg} aria-hidden>
      <text x={square ? 50 : 80} y={square ? 66 : 61} textAnchor="middle" fontSize={square ? 48 : 44} fontWeight={600} fill="var(--lamp-2)">
        {letter}
      </text>
    </svg>
  );
}

/** Brand-aware app art on a flat field: catalog brand art, then the native banner/icon, then a monogram. Pure CSS/SVG, no network. */
export function AppIcon({ app, variant = 'banner', className }: AppIconProps) {
  const [broken, setBroken] = useState(false);
  const glyphArtFn = useGlyphArt();
  const square = variant === 'icon';
  const cls = clsx(s.art, variant === 'banner' && s.banner, square && s.icon, variant === 'hero' && s.hero, className);
  const art = app.brand && glyphArtFn ? glyphArtFn(app.brand.glyph) : undefined;

  if (app.brand) {
    return (
      <div className={cls} style={{ background: app.brand.bg }}>
        <svg viewBox={square ? '0 0 100 100' : '0 0 160 90'} preserveAspectRatio={variant === 'hero' ? 'xMinYMid meet' : 'xMidYMid meet'} className={s.svg} aria-hidden>
          {art && (square ? art.icon : art.banner)}
        </svg>
      </div>
    );
  }
  if (!broken && !square && app.bannerUrl) {
    return <img className={cls} src={app.bannerUrl} alt="" draggable={false} onError={() => setBroken(true)} />;
  }
  if (!broken && app.iconUrl) {
    return (
      <div className={clsx(cls, s.nativeIcon)}>
        <img src={app.iconUrl} alt="" draggable={false} onError={() => setBroken(true)} />
      </div>
    );
  }
  return (
    <div className={clsx(cls, s.monogram)}>
      <Monogram label={app.label} square={square} />
    </div>
  );
}
