/**
 * Known apps with hand-tuned, offline brand art (src/os/apps/brandArt.tsx). Unknown installed apps fall back to
 * their native icon/banner, then a monogram. `pkgs` lists the TV package first, then phone/alt packages; the first
 * installed one wins and the first entry is what the Play Store path opens.
 */
export type Glyph =
  | 'youtube'
  | 'netflix'
  | 'prime'
  | 'disney'
  | 'spotify'
  | 'plex'
  | 'kodi'
  | 'twitch'
  | 'max'
  | 'hulu'
  | 'appletv'
  | 'chrome'
  | 'paramount'
  | 'peacock'
  | 'jellyfin'
  | 'vlc'
  | 'smarttube'
  | 'tubi'
  | 'pluto'
  | 'crunchyroll'
  | 'stremio'
  | 'ytmusic'
  | 'applemusic'
  | 'pandora'
  | 'steam'
  | 'geforce'
  | 'playstore'
  | 'screencast'
  | 'files'
  | 'settings';

export type AppCategory = 'watch' | 'listen' | 'play' | 'tools' | 'system';

export const CATEGORY_ORDER: AppCategory[] = ['watch', 'listen', 'play', 'tools', 'system'];

export const CATEGORY_LABELS: Record<AppCategory, string> = {
  watch: 'Watch',
  listen: 'Listen',
  play: 'Play',
  tools: 'Tools',
  system: 'System',
};

export interface Brand {
  /** flat CSS colour behind the mark (the brand's own field; no gradients or glows) */
  bg: string;
  /** brand colour, used for the glyph */
  fg: string;
  glyph: Glyph;
}

export interface CatalogEntry {
  /** stable slug, e.g. 'youtube' */
  id: string;
  pkgs: string[]; // TV package first, then phone/alt packages
  label: string;
  category: AppCategory;
  brand: Brand;
  /** web fallback when the app is not installed and no store resolves (opened via native.openUrl) */
  url?: string;
  /** short line shown in the app menu and search results */
  tagline?: string;
  /** extra search words */
  keywords?: string[];
  /** listed first on the apps hub, as a larger row */
  featured?: boolean;
  /** built-in projector app: never offered in "Get more" */
  builtIn?: boolean;
}

export const CATALOG: CatalogEntry[] = [
  {
    id: 'youtube',
    pkgs: ['com.google.android.youtube.tv', 'com.google.android.youtube.googletv', 'com.google.android.youtube'],
    label: 'YouTube',
    category: 'watch',
    brand: { bg: '#1b1b1d', fg: '#ff0033', glyph: 'youtube' },
    url: 'https://www.youtube.com/tv',
    tagline: 'Subscriptions, Shorts and live',
    keywords: ['yt', 'video', 'shorts', 'videos'],
    featured: true,
  },
  {
    id: 'netflix',
    pkgs: ['com.netflix.ninja', 'com.netflix.mediaclient'],
    label: 'Netflix',
    category: 'watch',
    brand: { bg: '#141414', fg: '#e50914', glyph: 'netflix' },
    url: 'https://www.netflix.com',
    tagline: 'Pick up where you left off',
    keywords: ['movies', 'shows', 'series', 'nflx'],
    featured: true,
  },
  {
    id: 'prime',
    pkgs: ['com.amazon.amazonvideo.livingroom', 'com.amazon.avod.thirdpartyclient'],
    label: 'Prime Video',
    category: 'watch',
    brand: { bg: '#0d1c2e', fg: '#1a98ff', glyph: 'prime' },
    url: 'https://www.primevideo.com',
    tagline: 'Originals, movies and live sport',
    keywords: ['amazon', 'prime'],
  },
  {
    id: 'disney',
    pkgs: ['com.disney.disneyplus'],
    label: 'Disney+',
    category: 'watch',
    brand: { bg: '#0c2c86', fg: '#dfeaff', glyph: 'disney' },
    url: 'https://www.disneyplus.com',
    tagline: 'Pixar, Marvel, Star Wars',
    keywords: ['disney plus', 'marvel', 'star wars', 'pixar', 'nat geo'],
  },
  {
    id: 'max',
    pkgs: ['com.wbd.stream', 'com.hbo.hbonow'],
    label: 'HBO Max',
    category: 'watch',
    brand: { bg: '#15177a', fg: '#8f93ff', glyph: 'max' },
    url: 'https://www.max.com',
    keywords: ['max', 'hbo'],
  },
  {
    id: 'hulu',
    pkgs: ['com.hulu.livingroomplus', 'com.hulu.plus'],
    label: 'Hulu',
    category: 'watch',
    brand: { bg: '#111513', fg: '#1ce783', glyph: 'hulu' },
    url: 'https://www.hulu.com',
  },
  {
    id: 'appletv',
    pkgs: ['com.apple.atve.androidtv.appletv', 'com.apple.atve.amazon.appletv'],
    label: 'Apple TV',
    category: 'watch',
    brand: { bg: '#1c1c1f', fg: '#f5f5f7', glyph: 'appletv' },
    url: 'https://tv.apple.com',
    keywords: ['apple tv+', 'appletv', 'apple'],
  },
  {
    id: 'paramount',
    pkgs: ['com.cbs.ott', 'com.cbs.app'],
    label: 'Paramount+',
    category: 'watch',
    brand: { bg: '#0a3bb0', fg: '#ffffff', glyph: 'paramount' },
    url: 'https://www.paramountplus.com',
    keywords: ['paramount plus', 'cbs'],
  },
  {
    id: 'peacock',
    pkgs: ['com.peacocktv.peacockandroid'],
    label: 'Peacock',
    category: 'watch',
    brand: { bg: '#161616', fg: '#fccc12', glyph: 'peacock' },
    url: 'https://www.peacocktv.com',
    keywords: ['nbc'],
  },
  {
    id: 'plex',
    pkgs: ['com.plexapp.android'],
    label: 'Plex',
    category: 'watch',
    brand: { bg: '#1f1f1f', fg: '#ebaf00', glyph: 'plex' },
    url: 'https://app.plex.tv',
    tagline: 'Your own library, anywhere',
    keywords: ['media server', 'library'],
  },
  {
    id: 'jellyfin',
    pkgs: ['org.jellyfin.androidtv', 'org.jellyfin.mobile'],
    label: 'Jellyfin',
    category: 'watch',
    brand: { bg: '#0f1a33', fg: '#aa5cc3', glyph: 'jellyfin' },
    keywords: ['media server', 'library'],
  },
  {
    id: 'kodi',
    pkgs: ['org.xbmc.kodi'],
    label: 'Kodi',
    category: 'watch',
    brand: { bg: '#0d2333', fg: '#17b2e7', glyph: 'kodi' },
    keywords: ['media center', 'xbmc'],
  },
  {
    id: 'vlc',
    pkgs: ['org.videolan.vlc'],
    label: 'VLC',
    category: 'watch',
    brand: { bg: '#1c1208', fg: '#ff8800', glyph: 'vlc' },
    keywords: ['player', 'usb', 'files', 'mkv', 'media player'],
  },
  {
    id: 'smarttube',
    pkgs: ['com.teamsmart.videomanager.tv', 'com.liskovsoft.smarttubetv.beta', 'com.liskovsoft.smarttubetv'],
    label: 'SmartTube',
    category: 'watch',
    brand: { bg: '#1b1212', fg: '#ff3d3d', glyph: 'smarttube' },
    url: 'https://smarttubeapp.github.io',
    keywords: ['youtube', 'ad free', 'sponsorblock'],
  },
  {
    id: 'twitch',
    pkgs: ['tv.twitch.android.app', 'tv.twitch.android.viewer'],
    label: 'Twitch',
    category: 'watch',
    brand: { bg: '#3a1a75', fg: '#bf94ff', glyph: 'twitch' },
    url: 'https://www.twitch.tv',
    keywords: ['streams', 'gaming', 'live'],
  },
  {
    id: 'tubi',
    pkgs: ['com.tubitv'],
    label: 'Tubi',
    category: 'watch',
    brand: { bg: '#4b0fc2', fg: '#fff000', glyph: 'tubi' },
    keywords: ['free movies', 'free'],
  },
  {
    id: 'pluto',
    pkgs: ['tv.pluto.android'],
    label: 'Pluto TV',
    category: 'watch',
    brand: { bg: '#191919', fg: '#fff200', glyph: 'pluto' },
    keywords: ['free', 'live tv', 'channels'],
  },
  {
    id: 'crunchyroll',
    pkgs: ['com.crunchyroll.crunchyroid'],
    label: 'Crunchyroll',
    category: 'watch',
    brand: { bg: '#f47521', fg: '#ffffff', glyph: 'crunchyroll' },
    keywords: ['anime'],
  },
  {
    id: 'stremio',
    pkgs: ['com.stremio.one'],
    label: 'Stremio',
    category: 'watch',
    brand: { bg: '#24164f', fg: '#a98bff', glyph: 'stremio' },
  },
  {
    id: 'spotify',
    pkgs: ['com.spotify.tv.android', 'com.spotify.music'],
    label: 'Spotify',
    category: 'listen',
    brand: { bg: '#10241a', fg: '#1ed760', glyph: 'spotify' },
    url: 'https://open.spotify.com',
    tagline: 'Music and podcasts',
    keywords: ['music', 'podcasts', 'songs'],
  },
  {
    id: 'ytmusic',
    pkgs: ['com.google.android.apps.youtube.music'],
    label: 'YouTube Music',
    category: 'listen',
    brand: { bg: '#1a1a1a', fg: '#ff0033', glyph: 'ytmusic' },
    keywords: ['music', 'songs', 'yt music'],
  },
  {
    id: 'applemusic',
    pkgs: ['com.apple.android.music'],
    label: 'Apple Music',
    category: 'listen',
    brand: { bg: '#fa2d48', fg: '#ffffff', glyph: 'applemusic' },
    keywords: ['music', 'songs', 'apple'],
  },
  {
    id: 'pandora',
    pkgs: ['com.pandora.android'],
    label: 'Pandora',
    category: 'listen',
    brand: { bg: '#2449d8', fg: '#ffffff', glyph: 'pandora' },
    keywords: ['music', 'radio'],
  },
  {
    id: 'steam',
    pkgs: ['com.valvesoftware.steamlink'],
    label: 'Steam Link',
    category: 'play',
    brand: { bg: '#1b2838', fg: '#66c0f4', glyph: 'steam' },
    keywords: ['games', 'gaming', 'pc', 'steam'],
  },
  {
    id: 'geforce',
    pkgs: ['com.nvidia.geforcenow'],
    label: 'GeForce NOW',
    category: 'play',
    brand: { bg: '#161a12', fg: '#76b900', glyph: 'geforce' },
    keywords: ['games', 'gaming', 'cloud gaming', 'nvidia'],
  },
  {
    id: 'chrome',
    pkgs: ['com.android.chrome'],
    label: 'Chrome',
    category: 'tools',
    brand: { bg: '#1d2430', fg: '#8ab4f8', glyph: 'chrome' },
    keywords: ['browser', 'web', 'internet', 'google'],
  },
  {
    id: 'playstore',
    pkgs: ['com.android.vending'],
    label: 'Play Store',
    category: 'system',
    brand: { bg: '#18202b', fg: '#34a853', glyph: 'playstore' },
    keywords: ['google play', 'install', 'store', 'market'],
    builtIn: true,
  },
  {
    id: 'screencast',
    pkgs: ['com.ecloud.eshare.server', 'com.hpplay.happyplay.aw', 'com.hpplay.happycast', 'com.waxrain.airplaydmr2'],
    label: 'ScreenCast',
    category: 'system',
    brand: { bg: 'var(--signal)', fg: 'var(--signal-ink)', glyph: 'screencast' },
    tagline: 'AirPlay, Miracast and DLNA',
    keywords: ['airplay', 'mirror', 'miracast', 'cast', 'dlna', 'eshare'],
    builtIn: true,
  },
  {
    id: 'files',
    pkgs: ['com.softwinner.TvdFileManager'],
    label: 'Files',
    category: 'system',
    brand: { bg: '#1d1b18', fg: '#ffc65c', glyph: 'files' },
    keywords: ['file manager', 'usb', 'media', 'explorer'],
    builtIn: true,
  },
  {
    id: 'android-settings',
    pkgs: ['com.android.tv.settings', 'com.android.settings'],
    label: 'Android settings',
    category: 'system',
    brand: { bg: '#191c24', fg: '#c9ced8', glyph: 'settings' },
    keywords: ['settings', 'system', 'android'],
    builtIn: true,
  },
];

const byPkg = new Map<string, CatalogEntry>();
for (const c of CATALOG) for (const p of c.pkgs) byPkg.set(p, c);

export function catalogFor(pkg: string): CatalogEntry | undefined {
  return byPkg.get(pkg);
}

export function catalogById(id: string): CatalogEntry | undefined {
  return CATALOG.find((c) => c.id === id);
}

/** Play Store deep link for a catalog entry (TV package first). */
export function storeUrl(entry: CatalogEntry): string {
  return 'market://details?id=' + entry.pkgs[0];
}
