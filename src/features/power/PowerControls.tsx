import { Power, PowerOff } from 'lucide-react';
import { useState } from 'react';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { Button, Sheet, toast } from '@/ui';
import { LinkRow, Group } from '@/features/settings/controls';
import { usePower } from './usePower';
import s from './power.module.css';

interface DialogProps {
  state: ReturnType<typeof usePower>['state'];
  onClose: () => void;
  onConfirm: () => void;
  onEnable: () => void;
}

/** Confirm sheet for Shut off. Default focus is Cancel; system-settings setup is surfaced here when needed. */
export function PowerDialog({ state, onClose, onConfirm, onEnable }: DialogProps) {
  const needsSetup = !!state && !state.canShutOff;
  if (needsSetup) {
    const requestable = state?.writeRequestable !== false;
    return (
      <Sheet open onClose={onClose} placement="center" width={560} className={s.dialog} aria-label="Turn on power control">
        <div className={s.dialogBody}>
          <div>
            <h2 className={s.dialogTitle}>Turn on power control</h2>
            <p className={s.dialogText}>
              HY300 OS needs permission to change system settings to put the projector in standby. It uses that only to turn the lamp off and nothing else.
            </p>
            {!requestable && (
              <p className={s.dialogHint}>This projector doesn't show the system-settings permission screen. Run the installer's provisioning script on your Mac once to enable it.</p>
            )}
          </div>
          <div className={s.dialogActions}>
            <Button focusId="power-cancel" autoFocus variant="glass" onSelect={onClose}>
              Cancel
            </Button>
            {requestable && (
              <Button focusId="power-enable" variant="primary" icon={Power} onSelect={onEnable}>
                Turn on power control
              </Button>
            )}
          </div>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} placement="center" width={560} className={s.dialog} aria-label="Shut off the projector">
      <div className={s.dialogBody}>
        <div>
          <h2 className={s.dialogTitle}>Shut off the projector?</h2>
          <p className={s.dialogText}>
            The lamp goes dark and the projector goes to standby. Wi-Fi stays on, so you can power it back on from the remote or your iPhone.
          </p>
        </div>
        <div className={s.dialogActions}>
          <Button focusId="power-cancel" autoFocus variant="glass" onSelect={onClose}>
            Cancel
          </Button>
          <Button focusId="power-confirm" variant="danger" icon={PowerOff} onSelect={onConfirm}>
            Shut off
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function usePowerActions() {
  const { state, shutOff, wake, requestWrite } = usePower();
  const navigate = useOs((st) => st.navigate);
  const closeOverlay = useOs((st) => st.closeOverlay);
  const [dialog, setDialog] = useState(false);
  const awake = state?.awake ?? true;
  const available = !!state && state.method !== 'none';
  const canShutOff = !!state?.canShutOff;

  const openShutOff = () => {
    if (!available) {
      toast('Update HY300 OS to control power here.');
      return;
    }
    if (!awake) {
      toast('The projector is already asleep.');
      return;
    }
    setDialog(true);
  };

  const confirmShutOff = async () => {
    setDialog(false);
    closeOverlay();
    navigate('home', {}, { reset: true });
    // Let Home paint behind the lamplight before the display turns off.
    await new Promise((resolve) => window.setTimeout(resolve, 90));
    const r = await shutOff();
    if (!r.ok) {
      if (r.reason === 'no-write') toast("Power control isn't set up yet. Open Shut off to turn it on.");
      else toast(r.error ?? "The projector didn't go to standby.");
    } else {
      toast('Going to standby…');
    }
  };

  const enableSetup = async () => {
    const r = await requestWrite();
    if (!r.ok) {
      toast(r.error ?? "Couldn't open the settings screen.");
      return;
    }
    setDialog(false);
    toast('Allow system settings access for HY300 OS in the Android screen, then come back.');
  };

  const powerOn = async () => {
    if (!available) {
      toast('Update HY300 OS to control power here.');
      return;
    }
    if (awake) {
      toast('The projector is already on.');
      return;
    }
    const r = await wake();
    if (!r.ok) toast(r.error ?? "The projector didn't wake.");
  };

  return { state, dialog, awake, available, canShutOff, openShutOff, closeDialog: () => setDialog(false), confirmShutOff, enableSetup, powerOn };
}

/** Settings → System → Power group (two rows + confirm sheet). */
export function PowerGroup() {
  const a = usePowerActions();
  return (
    <>
      <Group title="Power">
        <LinkRow
          focusId="set-sys-shutoff"
          icon={PowerOff}
          label="Shut off"
          description={
            !a.available
              ? 'Not available on this build.'
              : !a.awake
                ? 'The projector is asleep. Power on to wake it.'
                : 'Lamp off, projector in standby. Wi-Fi stays on for the remote.'
          }
          value={!a.available ? 'Not available' : !a.canShutOff ? 'Needs setup' : a.awake ? undefined : 'Asleep'}
          onSelect={a.openShutOff}
        />
        <LinkRow
          focusId="set-sys-poweron"
          icon={Power}
          label="Power on"
          description={!a.available ? 'Not available on this build.' : a.awake ? 'Already on. The projector is awake.' : 'Wake the projector from standby.'}
          value={!a.available ? 'Not available' : a.awake ? 'Already on' : 'Wake'}
          onSelect={() => void a.powerOn()}
        />
      </Group>
      {a.dialog && <PowerDialog state={a.state} onClose={a.closeDialog} onConfirm={() => void a.confirmShutOff()} onEnable={() => void a.enableSetup()} />}
    </>
  );
}

/** Quick settings power keys: one compact pair of buttons on the Signal plane. */
export function QuickPowerRows() {
  const a = usePowerActions();
  return (
    <>
      <FocusZone id="qs-power" className={s.quickPower} aria-label="Power">
        <Button focusId="qs-shutoff" variant="glass" icon={PowerOff} className={s.quickBtn} onSelect={a.openShutOff}>
          Shut off
        </Button>
        <Button focusId="qs-poweron" variant="glass" icon={Power} className={s.quickBtn} onSelect={() => void a.powerOn()}>
          Power on
        </Button>
      </FocusZone>
      {a.dialog && <PowerDialog state={a.state} onClose={a.closeDialog} onConfirm={() => void a.confirmShutOff()} onEnable={() => void a.enableSetup()} />}
    </>
  );
}
