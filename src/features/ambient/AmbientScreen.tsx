import clsx from 'clsx';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useOs } from '@/os/store';
import { formatDate, formatTime, useNow } from '@/os/time';
import { WidgetPreview } from '@/features/widgets/WidgetPreview';
import { BeamSky } from './BeamSky';
import { ARTWORKS, ART_H, ART_W, paintArtwork } from './art';
import { AMBIENT_STYLES, type AmbientStyleId } from './styles';
import { useKeepScreenOn, useWake } from './useWake';
import s from './ambient.module.css';

const IDS = AMBIENT_STYLES.map((x) => x.id) as AmbientStyleId[];

/**
 * Ambient: the lamp-off state. Style from settings.ambientStyle, or ?style= for previews (Settings, the Today widget).
 * Burn-in safe: every lit block drifts a few px per minute along a slow path that never repeats within an hour
 * (one compositor transition per minute; under reduced motion it steps without travelling). Any key returns to the
 * previous route. ?preview=widgets shows the home widgets on a Signal plane instead (Settings and verify shots).
 */
export default function AmbientScreen() {
  useWake();
  useKeepScreenOn();
  const params = useOs((st) => st.route.params);
  const setting = useOs((st) => st.settings.ambientStyle);
  const param = params.style as AmbientStyleId | undefined;
  const style: AmbientStyleId = param && IDS.includes(param) ? param : IDS.includes(setting) ? setting : 'clock';

  if (params.preview === 'widgets') return <WidgetPreview w={params.w} focus={params.focus} />;
  return (
    <div className={s.root} data-style={style}>
      {style === 'aurora' && <BeamScene />}
      {style === 'clock' && <ClockScene />}
      {style === 'gallery' && <FilmScene />}
      <WakeHint />
    </div>
  );
}

/* ---------- shared pieces ---------- */

/**
 * Slow burn-in drift: a Lissajous path (47 and 31 minute periods) sampled once a minute. Peak speed is about
 * 2π·ax/47 px per minute, so ax 48 moves ≈6 px a minute; the CSS transition spreads each step over the minute.
 */
function useDrift(ax: number, ay: number, phase = 0): CSSProperties {
  const now = useNow();
  const m = now.getTime() / 60_000;
  const x = Math.round(ax * Math.sin((m / 47) * 2 * Math.PI + phase));
  const y = Math.round(ay * Math.sin((m / 31) * 2 * Math.PI + phase * 1.7 + 1));
  return { transform: `translate3d(${x}px, ${y}px, 0)` };
}

function useClockText() {
  const now = useNow();
  const h24 = useOs((st) => st.settings.clock24h);
  return { ...formatTime(now, h24), date: formatDate(now) };
}

function WakeHint() {
  const [show, setShow] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 5000);
    return () => clearTimeout(t);
  }, []);
  return <div className={clsx(s.hint, !show && s.hintGone)}>Press any button to go back</div>;
}

/* ---------- clock (default) ---------- */

function ClockScene() {
  const { time, meridiem, date } = useClockText();
  const drift = useDrift(56, 36);
  return (
    <div className={clsx(s.drift, s.clockWrap)} style={drift}>
      <div className={clsx(s.bigClock, 'tabular')}>
        {time}
        {meridiem && <span className={s.bigMeridiem}>{meridiem}</span>}
      </div>
      <div className={s.clockDate}>{date}</div>
    </div>
  );
}

/* ---------- projector light ---------- */

function BeamScene() {
  const { time, meridiem, date } = useClockText();
  const deviceName = useOs((st) => st.profile.deviceName);
  const drift = useDrift(40, 24, 2);
  return (
    <>
      <BeamSky />
      <div className={clsx(s.drift, s.beamText)} style={drift}>
        <div className={clsx(s.time, 'tabular')}>
          {time}
          {meridiem && <span className={s.meridiem}>{meridiem}</span>}
        </div>
        <div className={s.date}>{date}</div>
        <div className={s.cast}>To mirror, choose {deviceName}</div>
      </div>
    </>
  );
}

/* ---------- film stills ---------- */

const SLIDE_MS = 40_000;

function Still({ index, seed, n, first, theme }: { index: number; seed: number; n: number; first: boolean; theme: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (ref.current) paintArtwork(ref.current, index, seed);
  }, [index, seed, theme]);
  return <canvas ref={ref} width={ART_W} height={ART_H} className={clsx(s.still, !first && s.stillIn, n % 2 ? s.kbB : s.kbA)} aria-hidden />;
}

function FilmScene() {
  const { time, meridiem } = useClockText();
  const active = useOs((st) => st.pageActive);
  const theme = useOs((st) => st.settings.theme);
  const [seed] = useState(() => {
    const d = new Date();
    return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
  });
  const still = Number(useOs((st) => st.route.params.still));
  const start = Number.isInteger(still) && still >= 0 ? still % ARTWORKS.length : seed % ARTWORKS.length;
  const [slides, setSlides] = useState<number[]>([0]);
  const n = slides[slides.length - 1];
  const index = (start + n) % ARTWORKS.length;
  const drift = useDrift(24, 6, 4);

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setSlides((sl) => [sl[sl.length - 1], sl[sl.length - 1] + 1]), SLIDE_MS);
    return () => clearInterval(t);
  }, [active]);
  useEffect(() => {
    if (slides.length < 2) return;
    const t = setTimeout(() => setSlides((sl) => sl.slice(-1)), 3200);
    return () => clearTimeout(t);
  }, [slides]);

  return (
    <>
      <div className={s.frame} aria-hidden>
        {slides.map((k) => (
          <Still key={k} n={k} first={k === 0} index={(start + k) % ARTWORKS.length} seed={seed} theme={theme} />
        ))}
      </div>
      <div className={clsx(s.drift, s.caption)} style={drift}>
        <span key={n} className={s.captionTitle}>
          {ARTWORKS[index].title}
        </span>
        <span className="tabular">
          {time}
          {meridiem && ' ' + meridiem}
        </span>
      </div>
    </>
  );
}
