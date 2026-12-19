import { Bluetooth, ChevronRight, Settings2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { native, onNativeEvent, type BtDevice } from '@/os/bridge';
import { FocusZone, focusById } from '@/os/focus';
import { useOs } from '@/os/store';
import { Button, ListRow, Plane, Sheet, toast } from '@/ui';
import { kindWord } from './format';
import { useBluetoothState } from './useSystem';
import s from './system.module.css';

function deviceName(d: BtDevice): string {
  return d.name || 'Unknown device';
}

function deviceAddress(d: BtDevice): string {
  return d.address && !/^(02|00)(:00){5}$/i.test(d.address) ? d.address : '';
}

/** Bluetooth: adapter state, paired + nearby devices, pairing, and the single OS-limited settings row. */
export default function BluetoothScreen() {
  const sim = useOs((st) => st.route.params.sim);
  const { state, scanFinished, refresh, simActive } = useBluetoothState(sim);
  const [pairingAddress, setPairingAddress] = useState<string | null>(null);
  const pairingRef = useRef<string | null>(null);
  const [sheetDevice, setSheetDevice] = useState<BtDevice | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [revealAllow, setRevealAllow] = useState(false);
  const prevEnabled = useRef<boolean | null | undefined>(undefined);
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => () => native.bluetooth.stopScan(), []);

  useEffect(
    () =>
      onNativeEvent('bluetooth-bond', (p) => {
        const e = p as { address?: string } | undefined;
        if (e?.address && pairingRef.current === e.address) {
          pairingRef.current = null;
          setPairingAddress(null);
        }
      }),
    [],
  );

  useEffect(() => {
    if (!pairingAddress) return;
    if (state?.bonded.some((d) => d.address === pairingAddress && d.bond === 'bonded')) {
      pairingRef.current = null;
      setPairingAddress(null);
    }
  }, [state, pairingAddress]);

  const unavailable = !!state && state.error === 'unavailable';
  const supported = !!state && state.supported && !unavailable;
  const connectMissing = !!state && supported && (state.error === 'permission' || state.enabled === null || !state.permissions.connect);
  const isOff = supported && state?.enabled === false;
  const isOn = supported && state?.enabled === true && !connectMissing;
  const perms = state?.permissions;

  const bondedRows = state && isOn ? state.bonded.filter((d) => d.bond === 'bonded') : [];
  const pendingBonds = state && isOn ? state.bonded.filter((d) => d.bond === 'bonding') : [];
  const discoveredRows =
    state && isOn
      ? [
          ...state.discovered.filter((d) => d.bond !== 'bonded'),
          ...pendingBonds.filter((d) => !state.discovered.some((x) => x.address === d.address)),
        ]
      : [];

  const simPairing = simActive && sim === 'pairing';
  const pairing = pairingAddress ?? (simPairing ? (state?.discovered[0]?.address ?? null) : null);

  const scanMissing = isOn && !perms?.scan;
  const showEnable = isOff;
  const showScan = isOn && !!perms?.scan;
  const showAllow = supported && (connectMissing || scanMissing || revealAllow);
  const showSettings = supported;

  const planePrimary = showEnable
    ? 'bt-enable'
    : showScan
      ? 'bt-scan'
      : showAllow
        ? 'bt-allow'
        : showSettings
          ? 'bt-settings'
          : null;
  const firstRowId = bondedRows.length > 0 ? 'bt-dev-0' : discoveredRows.length > 0 ? 'bt-new-0' : null;

  let autoId = '';
  if (!state || !supported) autoId = '';
  else if (connectMissing) autoId = 'bt-allow';
  else if (isOff) autoId = 'bt-enable';
  else if (isOn) {
    if (bondedRows.length > 0) autoId = 'bt-dev-0';
    else if (discoveredRows.length > 0) autoId = 'bt-new-0';
    else if (showScan) autoId = 'bt-scan';
    else if (showAllow) autoId = 'bt-allow';
    else autoId = 'bt-settings';
  }

  useEffect(() => {
    const addr = pendingFocus.current;
    if (!addr || !state) return;
    const idx = state.bonded.findIndex((d) => d.address === addr && d.bond === 'bonded');
    if (idx < 0) return;
    pendingFocus.current = null;
    requestAnimationFrame(() => {
      const focused = document.activeElement as HTMLElement | null;
      const lost = !focused || !focused.hasAttribute('data-focusable') || focused.getAttribute('data-focus-id') === 'bt-new-0';
      if (lost) focusById('bt-dev-' + idx);
    });
  }, [state]);

  useEffect(() => {
    const cur = state?.enabled;
    const prev = prevEnabled.current;
    prevEnabled.current = cur;
    if (prev === false && cur === true) {
      requestAnimationFrame(() => {
        const id = state?.permissions.scan ? 'bt-scan' : 'bt-allow';
        const focused = document.activeElement as HTMLElement | null;
        if (!focused || !focused.hasAttribute('data-focusable')) focusById(id);
      });
    }
  }, [state?.enabled, state?.permissions.scan]);

  const scanNow = async () => {
    if (!state) return;
    if (state.scanning) {
      native.bluetooth.stopScan();
      return;
    }
    setNote(null);
    setRevealAllow(false);
    const r = await native.bluetooth.scan();
    if (r.ok) return;
    if (r.reason === 'permission') {
      toast('Allow Bluetooth access first.');
      setRevealAllow(true);
      requestAnimationFrame(() => focusById('bt-allow'));
    } else if (r.reason === 'error') {
      setNote("Couldn't start scanning. Put the device in pairing mode and try again.");
    } else if (r.reason === 'off') {
      await refresh();
    } else if (r.reason === 'unavailable') {
      setNote("Bluetooth isn't available on this projector.");
    }
  };

  const enableNow = async () => {
    const r = await native.bluetooth.requestEnable();
    if (!r.ok) {
      toast("Android didn't open the Bluetooth prompt. Use Bluetooth settings below.");
      requestAnimationFrame(() => focusById('bt-settings'));
    }
  };

  const pairNow = async (dev: BtDevice) => {
    pairingRef.current = dev.address;
    pendingFocus.current = dev.address;
    setPairingAddress(dev.address);
    setNote(null);
    const r = await native.bluetooth.pair(dev.address);
    if (r.ok) return;
    pendingFocus.current = null;
    pairingRef.current = null;
    setPairingAddress(null);
    if (r.reason === 'permission') toast('Allow Bluetooth access first.');
    else if (r.reason === 'bonded') toast('That device is already paired.');
    else if (r.reason === 'not-found') toast('That device is no longer nearby. Scan again.');
    else toast("Couldn't start pairing. Try again.");
  };

  const openSettingsRow = async () => {
    const ok = await native.bluetooth.openSettings();
    if (!ok) toast("Bluetooth settings aren't available on this projector.");
  };

  let hero = 'Bluetooth';
  let sub = '';
  if (!state) {
    sub = 'Checking Bluetooth...';
  } else if (!supported) {
    hero = 'Not available';
    sub = "This projector doesn't report Bluetooth.";
  } else if (connectMissing) {
    sub = 'Permission needed';
  } else if (isOff) {
    hero = 'Off';
    sub = 'Turn it on to pair a speaker, keyboard or controller.';
  } else {
    hero = 'On';
    const count = bondedRows.length;
    sub = count > 0 ? `${count} device${count === 1 ? '' : 's'} paired` : 'No devices paired yet';
  }

  let status = '';
  if (state && supported && !connectMissing && !isOff) {
    if (state.scanning) status = 'Looking for devices...';
    else if (pairing) status = 'Finish pairing in the Android dialog.';
    else if (note) status = note;
    else if (isOn && scanFinished && discoveredRows.length === 0) status = 'No new devices found. Put your speaker in pairing mode and try again.';
  }

  return (
    <div className={s.screen}>
      <Plane as="section" className={s.plane} aria-label="Bluetooth">
        <h1 className={s.planeTitle}>Bluetooth</h1>
        {hero !== 'Bluetooth' && <p className={s.planeHero}>{hero}</p>}
        {sub && <p className={s.planeSub}>{sub}</p>}

        {state && supported && (
          <FocusZone id="bt-actions" className={s.actions} aria-label="Bluetooth controls">
            {showEnable && (
              <ListRow
                focusId="bt-enable"
                autoFocus={autoId === 'bt-enable'}
                icon={Bluetooth}
                label="Turn on Bluetooth"
                description="Android asks to confirm"
                nav={planePrimary === 'bt-enable' ? { right: firstRowId ?? 'none' } : undefined}
                onSelect={() => void enableNow()}
              />
            )}
            {showScan && (
              <ListRow
                focusId="bt-scan"
                autoFocus={autoId === 'bt-scan'}
                icon={Bluetooth}
                label={state.scanning ? 'Scanning...' : 'Find devices'}
                description={state.scanning ? 'Devices appear on the right' : 'Looks for nearby speakers and remotes'}
                nav={planePrimary === 'bt-scan' ? { right: firstRowId ?? 'none' } : undefined}
                onSelect={() => void scanNow()}
              />
            )}
            {showAllow && (
              <ListRow
                focusId="bt-allow"
                autoFocus={autoId === 'bt-allow'}
                icon={Settings2}
                label="Allow Bluetooth access"
                description="Nearby devices"
                nav={planePrimary === 'bt-allow' ? { right: firstRowId ?? 'none' } : undefined}
                onSelect={() => void native.permissions.request('bluetooth')}
              />
            )}
            {showSettings && (
              <ListRow
                focusId="bt-settings"
                autoFocus={autoId === 'bt-settings'}
                icon={ChevronRight}
                label="Bluetooth settings"
                meta="Turn off, unpair"
                nav={planePrimary === 'bt-settings' ? { right: firstRowId ?? 'none' } : undefined}
                onSelect={() => void openSettingsRow()}
              />
            )}
          </FocusZone>
        )}
        {state && supported && (
          <p className={`${s.planeNote} ${s.planeNoteAfterActions}`}>
            Android only lets apps turn Bluetooth off or unpair in system settings. Back brings you right back here.
          </p>
        )}
      </Plane>

      <section className={s.right} aria-label="Bluetooth devices">
        {!state ? (
          <p className={s.quiet}>Checking Bluetooth...</p>
        ) : !supported ? (
          <p className={s.quiet}>Bluetooth isn't available on this projector.</p>
        ) : connectMissing ? (
          <p className={s.quiet}>Bluetooth access is off. Allow nearby devices to see paired devices and scan.</p>
        ) : isOff ? (
          <p className={s.quiet}>Bluetooth is off. Turn it on to see paired devices.</p>
        ) : (
          <>
            <div>
              <h2 className={s.rightTitle}>Devices</h2>
              <p className={s.rightHint}>Paired devices come first.</p>
            </div>

            {(bondedRows.length > 0 || discoveredRows.length > 0) && (
              <FocusZone id="bt-list" scroll="y" scrollPad={56} className={s.list} aria-label="Devices">
                {bondedRows.map((d, i) => (
                  <ListRow
                    key={'b-' + d.address}
                    focusId={'bt-dev-' + i}
                    autoFocus={autoId === 'bt-dev-' + i}
                    icon={Bluetooth}
                    label={deviceName(d)}
                    meta={kindWord(d.kind) + (d.connected === true ? ', Connected' : '')}
                    nav={i === 0 ? { left: planePrimary ?? undefined } : undefined}
                    onSelect={() => setSheetDevice(d)}
                  />
                ))}
                {discoveredRows.map((d, j) => (
                  <ListRow
                    key={'n-' + d.address}
                    focusId={'bt-new-' + j}
                    autoFocus={autoId === 'bt-new-' + j}
                    icon={Bluetooth}
                    label={deviceName(d)}
                    meta={pairing === d.address || d.bond === 'bonding' ? 'Pairing...' : kindWord(d.kind) + ', nearby'}
                    nav={bondedRows.length === 0 && j === 0 ? { left: planePrimary ?? undefined } : undefined}
                    onSelect={() => void pairNow(d)}
                  />
                ))}
              </FocusZone>
            )}

            {bondedRows.length === 0 && discoveredRows.length === 0 && !state.scanning && !scanFinished && !note && !pairing && (
              <p className={s.quiet}>No devices paired yet. Choose Find devices, then pick your speaker.</p>
            )}
          </>
        )}
        <p className={s.status} aria-live="polite">
          {status}
        </p>
      </section>

      {sheetDevice && (
        <Sheet open onClose={() => setSheetDevice(null)} placement="center" width={480} aria-label={deviceName(sheetDevice)}>
          <div className={s.sheetBody}>
            <h2 className={s.sheetTitle}>{deviceName(sheetDevice)}</h2>
            <div className={s.factGrid}>
              <div className={s.fact}>
                <span className={s.factLabel}>Kind</span>
                <span className={s.factValue}>{kindWord(sheetDevice.kind)}</span>
              </div>
              <div className={s.fact}>
                <span className={s.factLabel}>Type</span>
                <span className={s.factValue}>{sheetDevice.type === 'classic' ? 'Classic' : 'Bluetooth LE'}</span>
              </div>
              <div className={s.fact}>
                <span className={s.factLabel}>State</span>
                <span className={s.factValue}>Paired</span>
              </div>
              {deviceAddress(sheetDevice) && (
                <div className={`${s.fact} ${s.factWide}`}>
                  <span className={s.factLabel}>Address</span>
                  <span className={s.factValue}>{deviceAddress(sheetDevice)}</span>
                </div>
              )}
            </div>
            <div className={s.sheetActions}>
              <ListRow
                focusId="bt-sheet-settings"
                quiet
                icon={ChevronRight}
                label="Bluetooth settings"
                meta="Unpair, turn off"
                onSelect={() => {
                  setSheetDevice(null);
                  void openSettingsRow();
                }}
              />
            </div>
            <div className={s.sheetButtons}>
              <Button focusId="bt-sheet-done" variant="primary" autoFocus onSelect={() => setSheetDevice(null)}>
                Done
              </Button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
