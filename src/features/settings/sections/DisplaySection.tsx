import { Clock3, Gauge, Scan, Sun, Thermometer, Wind } from 'lucide-react';
import { useEffect, useState } from 'react';
import { native, onNativeEvent } from '@/os/bridge';
import { useOs, type PerfPref, type ReduceMotionPref } from '@/os/store';
import { formatTime, useNow } from '@/os/time';
import { useSystemInfo } from '@/features/system/useSystem';
import { Slider, Toggle } from '@/ui';
import { ChoiceRow, Group, SectionHead } from '../controls';
import { StagePortal } from '../StagePortal';
import s from '../Settings.module.css';

const OVERSCAN_MAX = 0.08;

const PERF_COPY: Record<PerfPref, string> = {
  auto: 'Picks what this projector runs best',
  low: 'Fastest. Ambient scenes run lighter',
  high: 'Fuller ambient scenes. Needs more power',
};

export function DisplaySection() {
  const settings = useOs((st) => st.settings);
  const set = useOs((st) => st.setSetting);
  const tier = useOs((st) => st.perfTier);
  const reduced = useOs((st) => st.reducedMotion);
  const [fitFocused, setFitFocused] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const sys = useSystemInfo();
  const now = useNow();
  const sampleNow = formatTime(now, settings.clock24h);

  useEffect(() => {
    let alive = true;
    const load = () =>
      native.getStatus().then((st) => {
        if (alive && st) setBrightness(st.brightness ?? 1);
      });
    void load();
    const offs = [onNativeEvent('resume', () => void load())];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, []);

  const pictureFacts = sys
    ? `Screen: ${sys.displayWidth} × ${sys.displayHeight}${sys.densityDpi > 0 ? `, ${sys.densityDpi} dpi` : ''}${sys.refreshRate ? `, ${Math.round(sys.refreshRate)} Hz` : ''}`
    : '';

  return (
    <>
      <SectionHead title="Display">
        Fit the picture to your wall and tune how lively things feel.
      </SectionHead>

      <Group title="Brightness">
        <Slider
          focusId="set-brightness"
          icon={Sun}
          label="Brightness"
          value={brightness}
          onChange={(v) => {
            setBrightness(v);
            void native.setBrightness(v);
          }}
        />
      </Group>

      <Group title="Picture fit" hint={fitFocused ? 'Use ◀ ▶ until all four corner marks are visible' : 'Edges cut off? Shrink the picture'}>
        <div onFocus={() => setFitFocused(true)} onBlur={() => setFitFocused(false)}>
          <Slider
            focusId="set-overscan"
            icon={Scan}
            label="Fit to wall"
            value={settings.overscan / OVERSCAN_MAX}
            step={0.125}
            format={(v) => (v < 0.01 ? 'Full' : '−' + Math.round(v * OVERSCAN_MAX * 100) + '%')}
            onChange={(v) => set('overscan', Math.round(v * OVERSCAN_MAX * 1000) / 1000)}
          />
        </div>
        {pictureFacts && <p className={s.pictureFacts}>{pictureFacts}</p>}
      </Group>

      <Group title="Motion & performance" hint={`Running in ${tier === 'low' ? 'Light' : 'Rich'} mode${reduced ? ', motion reduced' : ''}`}>
        <ChoiceRow<ReduceMotionPref>
          focusId="set-motion"
          icon={Wind}
          label="Reduce motion"
          description="No transitions, and a still ambient screen"
          options={[
            { value: 'system', label: 'Auto' },
            { value: 'on', label: 'On' },
            { value: 'off', label: 'Off' },
          ]}
          value={settings.reduceMotion}
          onChange={(v) => set('reduceMotion', v)}
        />
        <ChoiceRow<PerfPref>
          focusId="set-perf"
          icon={Gauge}
          label="Performance"
          description={PERF_COPY[settings.perf]}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'low', label: 'Light' },
            { value: 'high', label: 'Rich' },
          ]}
          value={settings.perf}
          onChange={(v) => set('perf', v)}
        />
      </Group>

      <Group title="Clock & units">
        <Toggle
          focusId="set-clock24"
          icon={Clock3}
          label="24-hour clock"
          description={`Right now: ${sampleNow.time}${sampleNow.meridiem ? ' ' + sampleNow.meridiem : ''}`}
          checked={settings.clock24h}
          onChange={(v) => set('clock24h', v)}
        />
        <ChoiceRow<'f' | 'c'>
          focusId="set-temp"
          icon={Thermometer}
          label="Temperature"
          description="For weather on Home and Ambient"
          options={[
            { value: 'f', label: '°F' },
            { value: 'c', label: '°C' },
          ]}
          value={settings.tempUnit}
          onChange={(v) => set('tempUnit', v)}
        />
      </Group>

      {fitFocused && (
        <StagePortal>
          <div className={s.fitGuides} aria-hidden>
            <i className={s.fitTL} />
            <i className={s.fitTR} />
            <i className={s.fitBL} />
            <i className={s.fitBR} />
          </div>
        </StagePortal>
      )}
    </>
  );
}
