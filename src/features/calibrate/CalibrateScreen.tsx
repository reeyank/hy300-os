import clsx from 'clsx';
import { useState, type ComponentType, type KeyboardEvent } from 'react';
import { FocusZone, Focusable, focusById, focusedId } from '@/os/focus';
import { useOs } from '@/os/store';
import { ColorPattern } from './patterns/ColorPattern';
import { FocusPattern } from './patterns/FocusPattern';
import { GreyPattern } from './patterns/GreyPattern';
import { GridPattern } from './patterns/GridPattern';
import s from './calibrate.module.css';

interface Pattern {
  id: string;
  name: string;
  instruction: string;
  Body: ComponentType;
}

const PATTERNS: Pattern[] = [
  {
    id: 'focus',
    name: 'Focus & sharpness',
    instruction: 'Turn the focus wheel until the small line pairs stop shimmering.',
    Body: FocusPattern,
  },
  {
    id: 'grid',
    name: 'Alignment grid',
    instruction: 'Make the outer frame sit square on the wall. Everything outside the safe box may be cut off.',
    Body: GridPattern,
  },
  {
    id: 'grey',
    name: 'Greyscale steps',
    instruction: 'Each near-black patch should look a little lighter than the one before it.',
    Body: GreyPattern,
  },
  {
    id: 'color',
    name: 'Color bars',
    instruction: 'Every bar should be flat and clean. The gray patch is a neutral reference for the skin tones.',
    Body: ColorPattern,
  },
];

function initialIndex(param?: string): number {
  const i = PATTERNS.findIndex((p) => p.id === param);
  return i >= 0 ? i : 0;
}

/**
 * Calibration patterns (route `calibrate`), art direction v2 "Throw": true black wall, flat test fields,
 * lamp-white geometry and a quiet bottom bar with lamp-plate focus. LEFT/RIGHT move between pattern names and
 * switch the pattern live; UP/DOWN cycle patterns; BACK leaves to the previous route. No animation, no canvas,
 * single static draws only.
 */
export default function CalibrateScreen() {
  const param = useOs((st) => st.route.params.pattern);
  const back = useOs((st) => st.back);
  const [index, setIndex] = useState(() => initialIndex(param));
  const current = PATTERNS[index];
  const Body = current.Body;

  const onBarKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const from = PATTERNS.findIndex((p) => 'calibrate-tab-' + p.id === focusedId());
    const next = ((from >= 0 ? from : index) + step + PATTERNS.length) % PATTERNS.length;
    setIndex(next);
    focusById('calibrate-tab-' + PATTERNS[next].id);
  };

  return (
    <div className={s.screen}>
      <div className={s.patternArea}>
        <Body />
      </div>

      <footer className={s.bar} onKeyDown={onBarKeyDown}>
        <div className={s.barHead}>
          <h1 className={s.name}>{current.name}</h1>
          <p className={s.instruction} aria-live="polite">
            {current.instruction}
          </p>
        </div>

        <FocusZone id="calibrate-tabs" as="nav" className={s.tabs} aria-label="Test patterns">
          {PATTERNS.map((p, i) => (
            <Focusable
              key={p.id}
              focusId={'calibrate-tab-' + p.id}
              focusStyle="none"
              className={clsx(s.tab, i === index && s.tabOn)}
              autoFocus={i === index}
              aria-pressed={i === index}
              onFocus={() => setIndex(i)}
              onSelect={() => setIndex(i)}
            >
              {p.name}
            </Focusable>
          ))}
          <Focusable focusId="calibrate-done" focusStyle="none" className={clsx(s.tab, s.done)} onSelect={() => back()}>
            Done
          </Focusable>
        </FocusZone>
      </footer>
    </div>
  );
}
