import { House } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { THEMES, THEME_ORDER } from '@/design/themes';
import { useBackHandler } from '@/os/back';
import { Focusable, FocusZone, focusFirst } from '@/os/focus';
import { useOs } from '@/os/store';
import { Button } from '@/ui';
import { ThemePreview } from '@/features/settings/ThemePreview';
import { useIsDefaultHome } from '@/features/settings/sections/SystemSection';
import s from './Onboarding.module.css';

/** Three counted steps, then "That's it." */
const STEPS = 4;
const COUNTED = 3;

export default function OnboardingScreen() {
  const param = useOs((st) => st.route.params.step);
  const [step, setStep] = useState(() => Math.min(STEPS - 1, Math.max(0, Number(param) || 0)));
  const name = useOs((st) => st.profile.name);
  const setProfile = useOs((st) => st.setProfile);
  const navigate = useOs((st) => st.navigate);

  useBackHandler(() => {
    if (step === 0) return false;
    setStep(step - 1);
    return true;
  }, step > 0);

  const finish = () => {
    setProfile({ onboarded: true });
    navigate('home', {}, { reset: true });
  };
  const next = () => setStep((x) => Math.min(STEPS - 1, x + 1));

  // Each step swaps its buttons: land the remote on the new step's primary action.
  const stepRef = useRef<HTMLDivElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    const raf = requestAnimationFrame(() => stepRef.current && focusFirst(stepRef.current));
    return () => cancelAnimationFrame(raf);
  }, [step]);

  return (
    <div className={s.screen}>
      <p className={s.count}>{step < COUNTED ? `${step + 1} of ${COUNTED}` : ''}</p>

      <div key={step} ref={stepRef} className={s.step}>
        {step === 0 && <Welcome name={name} onNext={next} onSkip={finish} />}
        {step === 1 && <PickLight onNext={next} />}
        {step === 2 && <SetHome onNext={next} />}
        {step === 3 && <Done onFinish={finish} />}
      </div>

      {step === 0 && (
        <div className={s.frame} aria-hidden>
          <i className={s.tl} />
          <i className={s.tr} />
          <i className={s.bl} />
          <i className={s.br} />
        </div>
      )}
    </div>
  );
}

function Welcome({ name, onNext, onSkip }: { name: string; onNext: () => void; onSkip: () => void }) {
  return (
    <>
      <h1 className={s.line}>Hi, {name}.</h1>
      <p className={s.body}>This is your projector's new home screen. If the four corner marks look soft or cut off, turn the focus wheel on the side first.</p>
      <FocusZone id="ob-welcome-actions" className={s.actions}>
        <Button focusId="ob-start" variant="primary" size="lg" autoFocus onSelect={onNext}>
          Continue
        </Button>
        <Button focusId="ob-skip" variant="ghost" size="lg" onSelect={onSkip}>
          Skip setup
        </Button>
      </FocusZone>
    </>
  );
}

function PickLight({ onNext }: { onNext: () => void }) {
  const theme = useOs((st) => st.settings.theme);
  const setTheme = useOs((st) => st.setTheme);
  const current = THEME_ORDER.includes(theme) ? theme : THEME_ORDER[0];
  return (
    <>
      <h1 className={s.line}>Pick the light for this room.</h1>
      <p className={s.body}>Move across to try each one on the wall. Quick settings can change it later.</p>
      <FocusZone id="ob-themes" className={s.themes}>
        {THEME_ORDER.map((id) => {
          const th = THEMES[id];
          return (
            <div key={id} className={s.theme}>
              <Focusable
                focusId={'ob-theme-' + id}
                autoFocus={id === current}
                focusStyle="ring"
                className={s.themeFrame}
                onFocus={() => setTheme(id)}
                onSelect={onNext}
                aria-label={th.name}
                aria-pressed={id === theme}
              >
                <ThemePreview themeId={id} width={296} />
              </Focusable>
              <span className={s.themeName}>{th.name}</span>
              <span className={s.themeTag}>{th.tagline}</span>
            </div>
          );
        })}
      </FocusZone>
      <div className={s.actions}>
        <Button focusId="ob-theme-next" variant="primary" size="lg" onSelect={onNext}>
          Use {THEMES[current].name}
        </Button>
      </div>
    </>
  );
}

function SetHome({ onNext }: { onNext: () => void }) {
  const { isHome, request } = useIsDefaultHome();
  return (
    <>
      <h1 className={s.line}>{isHome ? 'HY300 OS is the home screen.' : 'Make HY300 OS the home screen.'}</h1>
      <p className={s.body}>
        {isHome
          ? 'The Home button on the remote brings you here. ScreenCast, keystone and HDMI keep working.'
          : 'Then the Home button on the remote brings you here. ScreenCast, keystone and HDMI keep working, and the original launcher stays installed.'}
      </p>
      <FocusZone id="ob-home-actions" className={s.actions}>
        {isHome ? (
          <Button key="next" focusId="ob-home-next" variant="primary" size="lg" autoFocus onSelect={onNext}>
            Continue
          </Button>
        ) : (
          <>
            <Button focusId="ob-home-set" variant="primary" size="lg" icon={House} autoFocus onSelect={() => void request('ob-home-next')}>
              Set as home
            </Button>
            <Button focusId="ob-home-later" variant="ghost" size="lg" onSelect={onNext}>
              Not now
            </Button>
          </>
        )}
      </FocusZone>
    </>
  );
}

function Done({ onFinish }: { onFinish: () => void }) {
  return (
    <>
      <h1 className={s.line}>That's it.</h1>
      <p className={s.body}>Menu on the remote opens brightness, volume, input and theme from anywhere. Home always comes back here.</p>
      <div className={s.actions}>
        <Button focusId="ob-finish" variant="primary" size="lg" autoFocus onSelect={onFinish}>
          Go to Home
        </Button>
      </div>
    </>
  );
}
