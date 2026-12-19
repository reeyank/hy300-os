export type ThemeId = 'aurora' | 'ember' | 'tide' | 'mono';

export interface Theme {
  id: ThemeId;
  name: string;
  tagline: string;
  /** v2 "Throw": the projector's own voice: home plane, primary buttons, on/selected fills */
  signal: string;
  /** secondary text on a Signal plane */
  signal2: string;
  /** primary text on a Signal plane */
  signalInk: string;
  /** lamp whites on the black wall: primary text + focus plate, secondary, tertiary (each >= 4.5:1 on #000) */
  lamp: string;
  lamp2: string;
  lamp3: string;
  /** legacy v1 fields, kept for API stability; tokens.css locks the CSS they used to drive, so they stay flat */
  accent: string;
  accent2: string;
  accent3: string;
  accentInk: string;
  aurora: [string, string, string, string];
  bgTint: string;
}

interface Light {
  name: string;
  tagline: string;
  signal: string;
  signal2: string;
  signalInk: string;
  lamp: string;
  lamp2: string;
  lamp3: string;
}

/** Fills the legacy fields from the v2 values: the wall stays black, the old accent is the lamp. */
function light(id: ThemeId, l: Light): Theme {
  return {
    id,
    ...l,
    accent: l.lamp,
    accent2: l.lamp2,
    accent3: l.lamp2,
    accentInk: '#000000',
    aurora: [l.signal, '#000000', '#000000', '#000000'],
    bgTint: '#000000',
  };
}

const SIGNAL: Light = {
  name: 'Signal',
  tagline: 'Projector blue on black',
  signal: '#1D2EBD',
  signal2: '#C0C6F0',
  signalInk: '#F0E9DD',
  lamp: '#F0E9DD',
  lamp2: '#A9A196',
  lamp3: '#7C756C',
};

/**
 * Three lights for the same dark room (art direction v2, section 3). A theme changes the lamp temperature and the
 * Signal plane; the wall is always true black and focus is always the lamp. Ids are persisted (settings.theme), so
 * they stay as they were: `tide` is a hidden copy of Signal for anyone who picked it before.
 */
export const THEMES: Record<ThemeId, Theme> = {
  aurora: light('aurora', SIGNAL),
  ember: light('ember', {
    name: 'Tungsten',
    tagline: 'Warm light for late nights',
    signal: '#7C420E',
    signal2: '#F0C9A6',
    signalInk: '#F6E7D2',
    lamp: '#F4E6D0',
    lamp2: '#B0A08A',
    lamp3: '#837562',
  }),
  mono: light('mono', {
    name: 'Daylight',
    tagline: 'No color, only light',
    signal: '#3A3936',
    signal2: '#C4BFB7',
    signalInk: '#F2F0EC',
    lamp: '#F2F0EC',
    lamp2: '#A8A6A2',
    lamp3: '#7B7975',
  }),
  tide: light('tide', SIGNAL),
};

export const THEME_ORDER: ThemeId[] = ['aurora', 'ember', 'mono'];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** CSS custom properties for a theme; ThemeController writes them onto <html> and tokens.css reads them. */
export function themeVars(theme: Theme): Record<string, string> {
  return {
    '--theme-signal': theme.signal,
    '--theme-signal-2': theme.signal2,
    '--theme-signal-ink': theme.signalInk,
    '--theme-signal-soft': rgba(theme.signal, 0.32),
    '--theme-lamp': theme.lamp,
    '--theme-lamp-2': theme.lamp2,
    '--theme-lamp-3': theme.lamp3,
  };
}

/**
 * The flat fill that stands for a theme in small swatches: its Signal color, no gradient. Pickers that have room
 * draw the mini home split instead (settings ThemePreview). `intensity` is kept for API stability and ignored.
 */
export function themeArt(theme: Theme, _intensity = 1): string {
  return theme.signal;
}
