import { useEffect, useMemo, useState } from 'react';
import { isNative } from '@/os/bridge';
import { useOs } from '@/os/store';
import { useNow } from '@/os/time';
import { TextWidget } from './TextWidget';
import type { WidgetProps } from './types';
import {
  displayTemp,
  fetchWeather,
  formatRange,
  formatTemp,
  isCacheFresh,
  readWeatherCache,
  sampleReading,
  updatedWords,
  weatherWords,
  writeWeatherCache,
  type TempUnit,
  type WeatherCache,
} from './weather';
import s from './widgets.module.css';

const DEFAULT_PLACE = 'New York';

/** settings.weatherPlace arrives in Wave 4 from Settings; read it tolerantly so either build works. */
function useWeatherPlace(): string {
  const raw = useOs((st) => (st.settings as unknown as { weatherPlace?: unknown }).weatherPlace);
  const clean = typeof raw === 'string' ? raw.trim() : '';
  return clean || DEFAULT_PLACE;
}

function useTempUnit(): TempUnit {
  const raw = useOs((st) => st.settings.tempUnit);
  return raw === 'c' ? 'c' : 'f';
}

/**
 * The weather on the home plane: place and sky as the label, the reading and today's high/low as the value.
 * Native app: Open-Meteo, cached in localStorage for 20 minutes (and refreshed on place/day change), last reading
 * with plain Offline/Updated meta when requests fail. Browser preview: a deterministic sample, zero network.
 */
export function WeatherWidget(props: WidgetProps) {
  const place = useWeatherPlace();
  const unit = useTempUnit();
  const active = useOs((st) => st.pageActive);
  const nativeApp = isNative;
  const now = useNow(60_000);
  const nowMs = now.getTime();

  const [cache, setCache] = useState<WeatherCache | null>(() => (nativeApp ? readWeatherCache() : null));
  const [failedPlace, setFailedPlace] = useState<string | null>(null);

  const sample = useMemo(() => (nativeApp ? null : sampleReading(place)), [nativeApp, place]);
  const fresh = isCacheFresh(cache, place, nowMs);
  const needFetch = nativeApp && active && !fresh;
  const failed = failedPlace !== null && failedPlace.trim().toLowerCase() === place.trim().toLowerCase();

  useEffect(() => {
    if (!needFetch) return;
    const ac = new AbortController();
    let cancelled = false;
    setFailedPlace(null);
    fetchWeather(place, ac.signal)
      .then((res) => {
        if (cancelled) return;
        const next: WeatherCache = { place, lat: res.lat, lon: res.lon, fetchedAt: Date.now(), data: res.data };
        writeWeatherCache(next);
        setCache(next);
        setFailedPlace(null);
      })
      .catch(() => {
        if (cancelled) return;
        setFailedPlace(place);
      });
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [needFetch, place]);

  const view = nativeApp ? cache : sample;

  if (!view) {
    return (
      <TextWidget
        {...props}
        label={<span className={s.weatherLabel}>{place}</span>}
        value={failed ? 'Weather unavailable' : 'Updating'}
        aria-label={failed ? `Weather unavailable for ${place}` : `Loading the weather for ${place}`}
      />
    );
  }

  const shownPlace = view.place.trim() || place;
  const words = weatherWords(view.data.code);
  const wordsLower = words.toLowerCase();
  const temp = formatTemp(view.data.tempC, unit);
  const range = formatRange(view.data, unit);
  const meta = nativeApp
    ? failed
      ? `Offline, updated ${updatedWords(view.fetchedAt, nowMs)}`
      : fresh
        ? null
        : `Updated ${updatedWords(view.fetchedAt, nowMs)}`
    : null;
  const aria =
    `${shownPlace}, ${wordsLower}, ${displayTemp(view.data.tempC, unit)} degrees. ` +
    `High ${displayTemp(view.data.highC, unit)}, low ${displayTemp(view.data.lowC, unit)}.` +
    (meta ? ' ' + meta + '.' : '');

  return (
    <TextWidget
      {...props}
      label={<span className={s.weatherLabel}>{`${shownPlace}, ${wordsLower}`}</span>}
      value={
        <span className={s.weatherValue}>
          <span>{temp}</span>
          <span className={s.weatherRange}>{range}</span>
        </span>
      }
      meta={meta}
      aria-label={aria}
    />
  );
}
