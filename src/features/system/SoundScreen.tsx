import { Bluetooth, Play, Volume2, VolumeX } from 'lucide-react';
import { native } from '@/os/bridge';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { ListRow, Plane, Slider, Toggle, toast } from '@/ui';
import { outputDescriptor, outputWords } from './format';
import { useAudioState } from './useSystem';
import s from './system.module.css';

/** Sound: media volume, mute, test tone and read-only output facts. Output switching stays with Android. */
export default function SoundScreen() {
  const sim = useOs((st) => st.route.params.sim);
  const navigate = useOs((st) => st.navigate);
  const { state, setState } = useAudioState(sim);

  const loading = !state;
  const unavailable = !!state && state.error === 'unavailable';
  const volume01 = state && state.volume.max > 0 ? state.volume.level / state.volume.max : 0;

  const onChangeVolume = (v: number) => {
    setState((prev) => {
      if (!prev || prev.error === 'unavailable') return prev;
      const max = prev.volume.max || 15;
      return { ...prev, volume: { ...prev.volume, level: Math.round(v * max) } };
    });
    void native.audio.setVolume(v);
  };

  const onToggleMute = (next: boolean) => {
    setState((prev) => (prev && prev.error !== 'unavailable' ? { ...prev, volume: { ...prev.volume, muted: next } } : prev));
    void native.audio.setMuted(next);
  };

  const onTestTone = async () => {
    const ok = await native.audio.testSound();
    if (!ok) toast("Couldn't play a test tone.");
  };

  return (
    <div className={s.screen}>
      <Plane as="section" className={s.plane} aria-label="Sound">
        <h1 className={s.planeTitle}>Sound</h1>

        {loading && <p className={s.planeSub}>Checking sound...</p>}

        {unavailable && (
          <>
            <p className={s.planeSub}>Sound details aren't available on this build.</p>
            <FocusZone id="sound-controls" className={s.controls} aria-label="Sound controls">
              <ListRow
                focusId="sound-bt"
                autoFocus
                icon={Bluetooth}
                label="Bluetooth speakers"
                description="Pair in Bluetooth"
                onSelect={() => navigate('bluetooth')}
              />
            </FocusZone>
            <p className={s.planeNote}>Update HY300 OS to control volume and sound here. Remote volume keys still work.</p>
          </>
        )}

        {state && !unavailable && (
          <FocusZone id="sound-controls" className={s.controls} aria-label="Sound controls">
            <Slider
              focusId="sound-volume"
              autoFocus
              icon={Volume2}
              label="Volume"
              value={volume01}
              step={1 / 15}
              format={(v) => Math.round(v * 100) + '%'}
              onChange={onChangeVolume}
            />
            {state.volumeFixed && (
              <p className={s.planeNote}>This projector reports fixed volume. The remote's volume keys still work.</p>
            )}
            <Toggle focusId="sound-mute" icon={VolumeX} label="Mute" checked={state.volume.muted} onChange={onToggleMute} />
            <ListRow
              focusId="sound-test"
              icon={Play}
              label="Play a test tone"
              description="Checks where sound comes out"
              onSelect={() => void onTestTone()}
            />
            <ListRow
              focusId="sound-bt"
              icon={Bluetooth}
              label="Bluetooth speakers"
              description="Pair in Bluetooth"
              onSelect={() => navigate('bluetooth')}
            />
          </FocusZone>
        )}
      </Plane>

      <section className={s.right} aria-label="Outputs">
        <h2 className={s.rightTitle}>Outputs</h2>
        <p className={s.rightHint}>Android chooses where sound plays. Connect a Bluetooth speaker and it takes over.</p>

        {!state ? (
          <p className={s.quiet}>Checking sound...</p>
        ) : unavailable ? (
          <p className={s.quiet}>Sound details aren't available on this build.</p>
        ) : state.outputs.length === 0 ? (
          <p className={s.quiet}>This projector doesn't report its outputs.</p>
        ) : (
          <div className={s.outputs}>
            {state.outputs.map((o) => (
              <div key={o.id} className={s.output} data-output-type={o.type} data-active={o.active ? 'true' : 'false'}>
                <div className={s.outputHead}>
                  <span className={s.outputName}>{o.name || outputWords(o.type)}</span>
                  {o.active && <span className={s.outputActive}>In use</span>}
                </div>
                <p className={s.outputDesc}>{outputDescriptor(o.type)}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
