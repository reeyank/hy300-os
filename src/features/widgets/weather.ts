/**
 * Weather data for the WeatherWidget (Open-Meteo, no API key). Pure helpers plus the cached fetch, kept apart from
 * the UI so the mapping, units, cache freshness and preview sample are easy to reason about and test.
 *
 * The forecast is only fetched inside the native app (see WeatherWidget's isNative gate). In the browser preview
 * the widget shows a deterministic sample reading and never touches the network.
 */

export const WEATHER_CACHE_KEY = 'hy300.weather.v1';
/** A reading older than this (or from a previous calendar day) is refreshed. */
export const WEATHER_FRESH_MS = 20 * 60_000;
const FETCH_TIMEOUT_MS = 8000;

export type TempUnit = 'c' | 'f';

export interface WeatherData {
  tempC: number;
  feelsC?: number;
  code: number;
  highC: number;
  lowC: number;
}

export interface WeatherCache {
  place: string;
  lat: number;
  lon: number;
  fetchedAt: number;
  data: WeatherData;
}

export interface WeatherReading {
  lat: number;
  lon: number;
  data: WeatherData;
}

/** WMO weather interpretation codes → short plain words. */
const WMO: Record<number, string> = {
  0: 'Clear',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Snow showers',
  95: 'Thunderstorms',
  96: 'Thunderstorms',
  99: 'Thunderstorms',
};

export function weatherWords(code: number): string {
  const known = WMO[code];
  if (known) return known;
  if (code >= 95) return 'Thunderstorms';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 51 && code <= 67) return 'Rain';
  return 'Cloudy';
}

export function displayTemp(c: number, unit: TempUnit): number {
  return Math.round(unit === 'f' ? (c * 9) / 5 + 32 : c);
}

export function formatTemp(c: number, unit: TempUnit): string {
  return displayTemp(c, unit) + '°';
}

export function formatRange(data: WeatherData, unit: TempUnit): string {
  return `${displayTemp(data.highC, unit)}° / ${displayTemp(data.lowC, unit)}°`;
}

/** "just now", "12 minutes ago", "2 hours ago": lower case, for use inside a sentence. */
export function updatedWords(fetchedAt: number, now: number): string {
  const m = Math.max(0, Math.round((now - fetchedAt) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(h / 24);
  return d + (d === 1 ? ' day ago' : ' days ago');
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function parseCache(raw: string | null): WeatherCache | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<WeatherCache> | null;
    if (!o || typeof o.place !== 'string' || !o.place.trim()) return null;
    if (!isFiniteNum(o.lat) || !isFiniteNum(o.lon) || !isFiniteNum(o.fetchedAt)) return null;
    const d = o.data as Partial<WeatherData> | undefined;
    if (!d || !isFiniteNum(d.tempC) || !isFiniteNum(d.highC) || !isFiniteNum(d.lowC) || !isFiniteNum(d.code)) return null;
    const data: WeatherData = { tempC: d.tempC, code: d.code, highC: d.highC, lowC: d.lowC };
    if (isFiniteNum(d.feelsC)) data.feelsC = d.feelsC;
    return { place: o.place, lat: o.lat, lon: o.lon, fetchedAt: o.fetchedAt, data };
  } catch {
    return null;
  }
}

export function readWeatherCache(): WeatherCache | null {
  try {
    return parseCache(typeof localStorage === 'undefined' ? null : localStorage.getItem(WEATHER_CACHE_KEY));
  } catch {
    return null;
  }
}

export function writeWeatherCache(cache: WeatherCache): void {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* storage full or disabled: the reading stays in memory for this mount */
  }
}

export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function isCacheFresh(cache: WeatherCache | null, place: string, now: number): boolean {
  if (!cache) return false;
  if (cache.place.trim().toLowerCase() !== place.trim().toLowerCase()) return false;
  if (now - cache.fetchedAt >= WEATHER_FRESH_MS) return false;
  return dayKey(cache.fetchedAt) === dayKey(now);
}

/* ---------- preview sample (browser, mock, verify screenshots; zero network) ---------- */

interface Sample {
  code: number;
  tempC: number;
  highC: number;
  lowC: number;
}

const KNOWN_SAMPLES: Record<string, Sample> = {
  'new york': { code: 2, tempC: 5, highC: 7.2, lowC: 2.2 },
  brooklyn: { code: 2, tempC: 5, highC: 7.2, lowC: 2.2 },
  'los angeles': { code: 0, tempC: 19, highC: 22, lowC: 12 },
  'san francisco': { code: 45, tempC: 11, highC: 14, lowC: 9 },
  chicago: { code: 3, tempC: 0, highC: 2, lowC: -4 },
  austin: { code: 1, tempC: 16, highC: 21, lowC: 10 },
  london: { code: 61, tempC: 7, highC: 9, lowC: 4 },
  paris: { code: 3, tempC: 6, highC: 8, lowC: 3 },
  mumbai: { code: 1, tempC: 27, highC: 31, lowC: 21 },
  delhi: { code: 45, tempC: 14, highC: 21, lowC: 8 },
  tokyo: { code: 0, tempC: 9, highC: 12, lowC: 4 },
  sydney: { code: 80, tempC: 23, highC: 26, lowC: 19 },
};

const SAMPLE_CODES = [0, 1, 2, 3, 45, 61, 80, 71, 95];

function hashPlace(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function sampleWeather(place: string): WeatherData {
  const key = place.trim().toLowerCase();
  const known = KNOWN_SAMPLES[key];
  if (known) return { ...known };
  const h = hashPlace(key);
  const code = SAMPLE_CODES[h % SAMPLE_CODES.length];
  const base = 4 + (h % 19);
  const swing = 2 + ((h >>> 8) % 4);
  return { code, tempC: base, highC: base + swing, lowC: base - swing };
}

export function sampleReading(place: string, now = Date.now()): WeatherCache {
  const clean = place.trim() || 'New York';
  return { place: clean, lat: 0, lon: 0, fetchedAt: now, data: sampleWeather(clean) };
}

/* ---------- Open-Meteo fetch (native app only; caller gates on isNative) ---------- */

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Weather request failed: ' + res.status);
  return res.json();
}

/**
 * Geocode `place`, then read the current conditions and today's high/low in one forecast call.
 * Aborts after 8 s (or when `outer` aborts). Throws on any failure; never returns partial data.
 */
export async function fetchWeather(place: string, outer?: AbortSignal): Promise<WeatherReading> {
  const ac = new AbortController();
  const abort = () => ac.abort();
  outer?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, FETCH_TIMEOUT_MS);
  try {
    const geoUrl = `${GEO_URL}?name=${encodeURIComponent(place)}&count=1&language=en&format=json`;
    const geo = (await getJson(geoUrl, ac.signal)) as { results?: Array<{ latitude?: unknown; longitude?: unknown }> };
    const hit = geo.results?.[0];
    const lat = hit?.latitude;
    const lon = hit?.longitude;
    if (!isFiniteNum(lat) || !isFiniteNum(lon)) throw new Error('Place not found');

    const forecastUrl =
      `${FORECAST_URL}?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,apparent_temperature,weather_code' +
      '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1';
    const fc = (await getJson(forecastUrl, ac.signal)) as {
      current?: { temperature_2m?: unknown; apparent_temperature?: unknown; weather_code?: unknown };
      daily?: { temperature_2m_max?: unknown; temperature_2m_min?: unknown };
    };
    const current = fc.current;
    const tempC = current?.temperature_2m;
    if (!isFiniteNum(tempC)) throw new Error('No reading');
    const rawCode = current?.weather_code;
    const rawFeels = current?.apparent_temperature;
    const highs = fc.daily?.temperature_2m_max;
    const lows = fc.daily?.temperature_2m_min;
    const rawHigh = Array.isArray(highs) ? highs[0] : undefined;
    const rawLow = Array.isArray(lows) ? lows[0] : undefined;
    const data: WeatherData = {
      tempC,
      code: isFiniteNum(rawCode) ? rawCode : 0,
      highC: isFiniteNum(rawHigh) ? rawHigh : tempC,
      lowC: isFiniteNum(rawLow) ? rawLow : tempC,
    };
    if (isFiniteNum(rawFeels)) data.feelsC = rawFeels;
    return { lat, lon, data };
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', abort);
  }
}
