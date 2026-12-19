import clsx from 'clsx';
import { Cast, Check, ChevronLeft, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { useBackHandler } from '@/os/back';
import { Focusable, FocusZone, focusById } from '@/os/focus';
import { useOs } from '@/os/store';
import { ListRow, Plane, uiStyles } from '@/ui';
import { getReceiver, setReturnTo, startScreenCast } from './actions';
import { fill, GUIDE_ORDER, GUIDES, type GuideId } from './guides';
import { NetworkFacts } from './Hub';
import { Illustration } from './Illustration';
import { Qr } from './Qr';
import { FALLBACK_RECEIVER, wifiName, type MirrorStatus } from './useMirrorStatus';
import s from './mirror.module.css';

export function GuideView({ id, status, sim }: { id: GuideId; status: MirrorStatus; sim?: string }) {
  const guide = GUIDES[id];
  const { receiver, network, setReceiver } = status;
  const device = useOs((st) => st.profile.deviceName);
  const navigate = useOs((st) => st.navigate);
  const [active, setActive] = useState(0);
  const vars = { device, wifi: wifiName(network) };
  const withSim = (p: Record<string, string>) => (sim ? { ...p, sim } : p);

  const goHub = () => {
    setReturnTo(id);
    navigate('mirror', withSim({}), { replace: true });
  };
  useBackHandler(() => {
    goHub();
    return true;
  });
  const switchTo = (next: GuideId) => {
    if (next !== id) navigate('mirror', withSim({ guide: next }), { replace: true });
  };

  const missing = receiver.phase === 'missing';
  const step = guide.steps[active];
  const last = guide.steps.length - 1;
  const fact =
    receiver.phase === 'found'
      ? receiver.label + ' found on this projector.'
      : missing
        ? 'No receiver found. Get ' + FALLBACK_RECEIVER.label + ' from the Play Store first.'
        : 'Looking for ScreenCast…';

  return (
    <div className={s.split}>
      <Plane as="section" className={s.plane} aria-label={'Mirror your ' + guide.noun}>
        <FocusZone id="mirror-guide-nav" className={s.planeTop}>
          <ListRow icon={ChevronLeft} label="Mirror" focusId="mirror-guide-back" className={s.backRow} onSelect={goHub} aria-label="Back to Mirror" />
        </FocusZone>
        <h1 className={s.heroGuide}>Show your {guide.noun} on the wall</h1>
        <p className={s.fact}>{guide.lede}</p>
        <p className={s.factStrong}>{fact}</p>
        <FocusZone id="mirror-guide-actions" className={s.planeActions}>
          {missing ? (
            <ListRow icon={ShoppingBag} label={'Get ' + FALLBACK_RECEIVER.label} meta="Play Store" focusId="mirror-guide-open" onSelect={getReceiver} />
          ) : (
            <ListRow icon={Cast} label="Open ScreenCast" focusId="mirror-guide-open" nav={{ right: 'mirror-step-' + active }} onSelect={() => void startScreenCast(setReceiver)} />
          )}
        </FocusZone>
        {guide.help ? (
          <div className={s.planeQr}>
            <div className={s.qrSquare}>
              <Qr value={guide.help.url} size={92} />
            </div>
            <p>
              Scan with your phone for <strong>{guide.help.label}</strong>.
            </p>
          </div>
        ) : (
          <NetworkFacts network={network} />
        )}
      </Plane>

      <section className={s.right}>
        <FocusZone id="mirror-guide-tabs" className={s.tabs} aria-label="Devices">
          {GUIDE_ORDER.map((g) => (
            <Focusable
              key={g}
              focusId={'mirror-tab-' + g}
              focusStyle="none"
              className={clsx(uiStyles.plate, s.tab, g === id && s.tabOn)}
              onSelect={() => switchTo(g)}
              aria-pressed={g === id}
            >
              {GUIDES[g].label}
            </Focusable>
          ))}
        </FocusZone>

        <div className={s.guideBody}>
          <FocusZone id="mirror-steps" className={s.steps} aria-label="Steps">
            {guide.steps.map((st, i) => (
              <Focusable
                key={i}
                as="div"
                focusId={'mirror-step-' + i}
                autoFocus={i === 0}
                focusStyle="none"
                className={clsx(uiStyles.plate, s.step, i === active && s.stepOn, i < active && s.stepDone)}
                nav={{ left: 'mirror-guide-open' }}
                onFocus={() => setActive(i)}
                onSelect={() => focusById(i < last ? 'mirror-step-' + (i + 1) : 'mirror-guide-open')}
              >
                <span className={s.stepNum}>{i < active ? <Check size={24} strokeWidth={2.4} aria-label="Done" /> : i + 1}</span>
                <span className={s.stepText}>
                  <span className={s.stepTitle}>{st.title}</span>
                  <span className={s.stepDetail}>{fill(st.detail, vars)}</span>
                </span>
              </Focusable>
            ))}
          </FocusZone>
          <div className={s.illoBox} aria-hidden>
            <Illustration guide={guide} scene={step.scene} device={device} wifi={vars.wifi} senderOnly />
          </div>
        </div>

        <p className={s.tip}>{guide.tip}</p>
      </section>
    </div>
  );
}
