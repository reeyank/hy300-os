import clsx from 'clsx';
import { Play, Timer } from 'lucide-react';
import { Focusable, FocusZone } from '@/os/focus';
import { AMBIENT_STYLES } from '@/features/ambient/styles';
import { useOs, type Settings } from '@/os/store';
import { formatTime, useNow } from '@/os/time';
import { ChoiceRow, Group, LinkRow, SectionHead } from '../controls';
import s from '../Settings.module.css';

type Style = Settings['ambientStyle'];

const STYLES = AMBIENT_STYLES.map((x) => ({ id: x.id as Style, name: x.name, blurb: x.description }));

export function AmbientSection() {
  const settings = useOs((st) => st.settings);
  const set = useOs((st) => st.setSetting);
  const navigate = useOs((st) => st.navigate);
  const now = useNow();
  const t = formatTime(now, settings.clock24h);

  return (
    <>
      <SectionHead title="Ambient">
        A quiet screen appears when the remote sits still. Any button brings you back. It never starts during a movie or a cast.
      </SectionHead>

      <Group title="Timing">
        <ChoiceRow<number>
          focusId="set-ambient-after"
          icon={Timer}
          label="Start after"
          description={settings.screensaverMinutes === 0 ? 'Ambient mode is off' : 'Minutes without a button press'}
          options={[
            { value: 0, label: 'Never' },
            { value: 5, label: '5' },
            { value: 10, label: '10' },
            { value: 15, label: '15' },
            { value: 30, label: '30' },
            { value: 60, label: '60' },
          ]}
          value={settings.screensaverMinutes}
          onChange={(v) => set('screensaverMinutes', v)}
        />
      </Group>

      <Group title="Style">
        <FocusZone id="set-ambient-styles" className={s.styleRow}>
          {STYLES.map((st) => {
            const on = settings.ambientStyle === st.id;
            return (
              <div key={st.id} className={s.themeCard}>
                <Focusable
                  focusId={'set-ambient-' + st.id}
                  focusStyle="ring"
                  className={clsx(s.styleArt, s['style-' + st.id])}
                  onSelect={() => set('ambientStyle', st.id)}
                  aria-pressed={on}
                  aria-label={st.name}
                >
                  {st.id === 'aurora' && <span className={s.styleBeam} />}
                  {st.id === 'gallery' && (
                    <span className={s.styleFilm}>
                      <span className={s.styleFilmSky} />
                    </span>
                  )}
                  {st.id !== 'gallery' && (
                    <span className={st.id === 'clock' ? s.styleClock : s.styleBeamTime}>
                      {t.time}
                      {t.meridiem && <small>{t.meridiem}</small>}
                    </span>
                  )}
                </Focusable>
                <span className={s.themeCardText}>
                  <span className={s.themeCardName}>{st.name}</span>
                  {on && <span className={s.inUse}>In use</span>}
                </span>
                <span className={s.styleBlurb}>{st.blurb}</span>
              </div>
            );
          })}
        </FocusZone>
      </Group>

      <Group>
        <LinkRow focusId="set-ambient-preview" icon={Play} label="Preview ambient now" description="Press any button to come back" onSelect={() => navigate('ambient')} />
      </Group>
    </>
  );
}
