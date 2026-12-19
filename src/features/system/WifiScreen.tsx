import { RefreshCw, Settings2, Wifi } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { native } from '@/os/bridge';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { ListRow, Plane, toast } from '@/ui';
import { dash, securityWord, signalWord } from './format';
import { useWifiState } from './useSystem';
import s from './system.module.css';

type ScanNote = 'throttled' | 'error' | null;

/** Wi‑Fi: current link facts + nearby scan on the wall; controls join/toggle through the official system panel. */
export default function WifiScreen() {
  const sim = useOs((st) => st.route.params.sim);
  const { state, generation, refresh, simActive } = useWifiState(sim);
  const [note, setNote] = useState<ScanNote>(null);
  const lastAuto = useRef(0);

  const scanErr = note === 'error' || (!note && simActive && sim === 'error');
  const throttled = note === 'throttled' || (!note && simActive && sim === 'throttled');

  const scanNow = useCallback(async () => {
    setNote(null);
    const r = await native.wifi.scan();
    if (r.ok) return;
    if (r.reason === 'throttled') setNote('throttled');
    else if (r.reason === 'permission' || r.reason === 'off') await refresh();
    else setNote('error');
  }, [refresh]);

  useEffect(() => {
    if (!state || simActive) return;
    if (!state.permissions.canScan || !state.enabled) return;
    const stale = state.results.length === 0 || Date.now() - (state.lastScanAt ?? 0) > 60_000;
    if (!stale) return;
    if (Date.now() - lastAuto.current < 3000) return;
    lastAuto.current = Date.now();
    void scanNow();
  }, [generation, simActive, state?.enabled, state?.permissions.canScan, scanNow]);

  const openPanel = async () => {
    const r = await native.wifi.openPanel();
    if (!r.ok) toast("Wi‑Fi controls aren't available on this projector.");
  };

  const allowWifi = async () => {
    const ok = await native.permissions.request('wifi');
    if (!ok) toast("Android didn't show the permission prompt. Use Wi‑Fi controls instead.");
  };

  const unavailable = !!state && state.error === 'unavailable';
  const enabled = !!state && !unavailable && state.enabled;
  const permMissing = !!state && !unavailable && (state.error === 'permission' || !state.permissions.nearbyWifi || !state.permissions.canScan);
  const rows = enabled ? state.results : [];
  const scanning = !!state?.scanning;

  const autoId = !state || unavailable
    ? 'wifi-panel'
    : rows.length > 0
      ? 'wifi-net-0'
      : permMissing
        ? 'wifi-allow'
        : 'wifi-panel';

  let hero = 'Wi‑Fi';
  let sub = '';
  if (!state) {
    sub = 'Checking Wi‑Fi...';
  } else if (unavailable) {
    sub = '';
  } else if (state.type === 'ethernet' && state.connected) {
    hero = 'Ethernet';
    sub = 'Connected on Ethernet';
  } else if (!state.enabled) {
    hero = 'Wi‑Fi is off';
    sub = 'Off';
  } else if (state.connected) {
    hero = state.ssid || 'Connected';
    sub = scanErr ? "Couldn't refresh networks." : 'Connected';
  } else {
    hero = 'Not connected';
    sub = scanErr ? "Couldn't refresh networks." : 'Not connected';
  }

  const showFacts = !!state && !unavailable && state.enabled && state.connected;
  const showActions = !!state && !unavailable;
  const showScan = enabled && !!state?.permissions.canScan;
  const showAllow = permMissing;

  let status = '';
  if (state && !unavailable && state.enabled) {
    if (scanning) status = 'Looking for networks...';
    else if (throttled) status = 'Networks refresh every couple of minutes.';
  }

  return (
    <div className={s.screen}>
      <Plane as="section" className={s.plane} aria-label="Wi‑Fi">
        <h1 className={s.planeTitle}>Wi‑Fi</h1>
        {hero !== 'Wi‑Fi' && <p className={s.planeHero}>{hero}</p>}
        {sub && <p className={s.planeSub}>{sub}</p>}

        {showFacts && state && (
          <dl className={s.planeFacts}>
            <div>
              <dt>IP address</dt>
              <dd className="tabular">{state.ip || dash}</dd>
            </div>
            <div>
              <dt>Signal</dt>
              <dd>{signalWord(state.signal)}</dd>
            </div>
            <div>
              <dt>Security</dt>
              <dd>{state.security ? securityWord(state.security) : dash}</dd>
            </div>
            <div>
              <dt>Speed</dt>
              <dd className="tabular">{state.linkSpeedMbps && state.linkSpeedMbps > 0 ? state.linkSpeedMbps + ' Mbps' : dash}</dd>
            </div>
          </dl>
        )}

        {showActions && (
          <FocusZone id="wifi-actions" className={s.actions} aria-label="Wi‑Fi controls">
            <ListRow
              focusId="wifi-panel"
              autoFocus={autoId === 'wifi-panel'}
              icon={Wifi}
              label="Wi‑Fi controls"
              meta="Turn on, join, forget"
              nav={{ right: rows.length ? 'wifi-net-0' : 'none' }}
              onSelect={() => void openPanel()}
            />
            {showScan && (
              <ListRow
                focusId="wifi-scan"
                icon={RefreshCw}
                label="Scan again"
                description="Refresh nearby networks"
                disabled={scanning}
                onSelect={() => void scanNow()}
              />
            )}
            {showAllow && (
              <ListRow
                focusId="wifi-allow"
                autoFocus={autoId === 'wifi-allow'}
                icon={Settings2}
                label="Allow Wi‑Fi access"
                description="Nearby devices and location"
                onSelect={() => void allowWifi()}
              />
            )}
          </FocusZone>
        )}
      </Plane>

      <section className={s.right} aria-label="Networks nearby">
        {!state ? (
          <p className={s.quiet}>Checking for networks...</p>
        ) : unavailable ? (
          <p className={s.quiet}>Update HY300 OS to see Wi‑Fi details here.</p>
        ) : !state.enabled ? (
          <p className={s.quiet}>Wi‑Fi is off. Turn it on in the Wi‑Fi controls panel. You'll come right back here.</p>
        ) : (
          <>
            <div>
              <h2 className={s.rightTitle}>Networks nearby</h2>
              <p className={s.rightHint}>Choose one to open the Wi‑Fi panel.</p>
            </div>

            {permMissing && rows.length === 0 && (
              <p className={s.quiet}>HY300 OS can't see network names yet. Allow Wi‑Fi access to list them, or use Wi‑Fi controls to join one.</p>
            )}

            {rows.length > 0 && (
              <FocusZone id="wifi-list" scroll="y" scrollPad={56} className={s.list} aria-label="Nearby networks">
                {rows.map((n, i) => (
                  <ListRow
                    key={n.ssid + ':' + i}
                    focusId={'wifi-net-' + i}
                    autoFocus={autoId === 'wifi-net-' + i}
                    icon={Wifi}
                    label={n.ssid}
                    meta={n.connected ? `Connected, ${signalWord(n.level)}` : `${securityWord(n.security)}, ${signalWord(n.level)}`}
                    nav={i === 0 ? { left: 'wifi-panel' } : undefined}
                    onSelect={() => void openPanel()}
                  />
                ))}
              </FocusZone>
            )}

            {rows.length === 0 && !permMissing && !scanning && !scanErr && !throttled && (
              <p className={s.quiet}>No networks found. Move closer to the router, or use Wi‑Fi controls to join a hidden network.</p>
            )}
            {rows.length === 0 && scanErr && (
              <p className={s.quiet}>Use Wi‑Fi controls to turn Wi‑Fi on, join or forget a network.</p>
            )}
          </>
        )}
        <p className={s.status} aria-live="polite">
          {status}
        </p>
      </section>
    </div>
  );
}
