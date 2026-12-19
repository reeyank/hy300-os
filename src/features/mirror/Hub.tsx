import { Cast, ShoppingBag, Wifi } from 'lucide-react';
import { useState } from 'react';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { ListRow, Plane } from '@/ui';
import { getReceiver, setReturnTo, startScreenCast, takeReturnTo } from './actions';
import { GUIDE_ORDER, GUIDES, type GuideId } from './guides';
import { FALLBACK_RECEIVER, type MirrorStatus, type Network, type Receiver } from './useMirrorStatus';
import s from './mirror.module.css';

type HubState = 'ready' | 'checking' | 'missing' | 'offline';

function hubState(receiver: Receiver, network: Network): HubState {
  if (network.phase === 'offline') return 'offline';
  if (receiver.phase === 'missing') return 'missing';
  if (receiver.phase === 'checking' || network.phase === 'checking') return 'checking';
  return 'ready';
}

export function listProtocols(list: string[]): string {
  if (list.length < 2) return list.join('');
  return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
}

export function Hub({ status, sim }: { status: MirrorStatus; sim?: string }) {
  const { receiver, network, setReceiver } = status;
  const device = useOs((st) => st.profile.deviceName);
  const navigate = useOs((st) => st.navigate);
  const [returnTo] = useState(takeReturnTo);
  const state = hubState(receiver, network);
  const missing = receiver.phase === 'missing';

  const openGuide = (id: GuideId) => {
    setReturnTo(id);
    navigate('mirror', sim ? { guide: id, sim } : { guide: id });
  };
  const launch = () => void startScreenCast(setReceiver);

  const getApp = { label: 'Get ' + FALLBACK_RECEIVER.label, meta: 'Play Store', icon: ShoppingBag, run: getReceiver };
  const openSc = { label: 'Open ScreenCast', meta: undefined, icon: Cast, run: launch };
  const wifiRow = {
    label: 'Wi‑Fi connection',
    meta: network.phase === 'online' ? (network.type === 'ethernet' ? 'Ethernet' : (network.ssid ?? 'Online')) : undefined,
    icon: Wifi,
    run: () => navigate('wifi'),
  };
  const actions =
    state === 'offline'
      ? [{ label: 'Open Wi‑Fi', meta: undefined, icon: Wifi, run: () => navigate('wifi') }, missing ? getApp : openSc]
      : missing
        ? [getApp, wifiRow]
        : [openSc, wifiRow];

  return (
    <div className={s.split}>
      <Plane as="section" className={s.plane} aria-label="Mirror">
        <p className={s.planeLabel}>Mirror</p>

        {state === 'offline' ? (
          <>
            <h1 className={s.hero}>Not on Wi‑Fi</h1>
            <p className={s.fact}>Your phone finds the projector only when both are on the same Wi‑Fi. Connect the projector first.</p>
          </>
        ) : missing ? (
          <>
            <h1 className={s.hero}>No receiver found</h1>
            <p className={s.fact}>
              The projector’s ScreenCast app isn’t installed. {FALLBACK_RECEIVER.label}, on the Play Store, adds AirPlay, Google Cast and Miracast.
            </p>
          </>
        ) : (
          <>
            <p className={s.lead}>On your phone or laptop, choose</p>
            <h1 className={s.hero}>{device}</h1>
            <p className={s.fact}>
              {receiver.phase === 'found'
                ? receiver.label + ' found. It handles ' + listProtocols(receiver.protocols) + '. Open it, then pick the name above.'
                : 'Looking for the projector’s ScreenCast app…'}
            </p>
            <p className={s.note}>Your phone may list it as HY300PRO and a number instead. That’s this projector too.</p>
          </>
        )}

        <FocusZone id="mirror-actions" className={s.planeActions}>
          {actions.map((a, i) => (
            <ListRow
              key={'mirror-action-' + i}
              icon={a.icon}
              label={a.label}
              meta={a.meta}
              focusId={i === 0 ? 'mirror-primary' : 'mirror-secondary'}
              autoFocus={i === 0 && !returnTo}
              nav={{ right: 'mirror-sender-' + (returnTo ?? 'iphone') }}
              onSelect={a.run}
            />
          ))}
        </FocusZone>

        <NetworkFacts network={network} />
      </Plane>

      <section className={s.right} aria-label="Help for each device">
        <h2 className={s.rightTitle}>Help for each device</h2>
        <FocusZone id="mirror-senders" className={s.senderList}>
          {GUIDE_ORDER.map((id) => (
            <ListRow
              key={id}
              size="lg"
              label={GUIDES[id].label}
              meta={GUIDES[id].protocol}
              focusId={'mirror-sender-' + id}
              autoFocus={returnTo === id}
              nav={{ left: 'mirror-primary' }}
              onSelect={() => openGuide(id)}
            />
          ))}
        </FocusZone>
      </section>
    </div>
  );
}

/** Plain facts about the projector's network, at the foot of the Signal plane. */
export function NetworkFacts({ network }: { network: Network }) {
  let wifi: string;
  if (network.phase === 'checking') wifi = 'Checking…';
  else if (network.phase === 'offline') wifi = 'Not connected';
  else wifi = network.type === 'ethernet' ? 'Ethernet' : (network.ssid ?? 'Connected');
  return (
    <dl className={s.facts}>
      <div>
        <dt>{network.phase === 'online' && network.type === 'ethernet' ? 'Network' : 'Wi‑Fi'}</dt>
        <dd className={network.phase === 'offline' ? s.factWarn : undefined}>{wifi}</dd>
      </div>
      {network.phase === 'online' && network.ip && (
        <div>
          <dt>IP address</dt>
          <dd className="tabular">{network.ip}</dd>
        </div>
      )}
    </dl>
  );
}
