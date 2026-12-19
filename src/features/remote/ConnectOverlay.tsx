import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { encode } from 'uqr';
import { onNativeEvent, type RemoteInfo } from '@/os/bridge';
import { FocusScope } from '@/os/focus';
import { useOs } from '@/os/store';
import { Button } from '@/ui';
import { fetchRemoteInfo, parseRemoteLinks } from './remoteInfo';
import { useRemoteUi } from './store';
import s from './remote.module.css';

type InfoState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'missing' }
  | { kind: 'off' }
  | { kind: 'empty' }
  | { kind: 'ready'; info: RemoteInfo };

/** Offline QR: uqr modules drawn as one SVG path, black modules on lamp with a 4-module quiet zone. Modules are
 *  sized to whole pixels inside the lamp square so the code stays crisp on the projector. */
function Qr({ value, square = 400 }: { value: string; square?: number }) {
  const { d, n, px } = useMemo(() => {
    const qr = encode(value, { ecc: 'H', boostEcc: true, border: 4 });
    let path = '';
    qr.data.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (!row[x]) {
          x++;
          continue;
        }
        const start = x;
        while (x < row.length && row[x]) x++;
        path += 'M' + start + ' ' + y + 'h' + (x - start) + 'v1h' + (start - x) + 'z';
      }
    });
    const module = Math.max(1, Math.floor(square / qr.size));
    return { d: path, n: qr.size, px: module * qr.size };
  }, [value, square]);
  return (
    <svg width={px} height={px} viewBox={'0 0 ' + n + ' ' + n} shapeRendering="crispEdges" aria-hidden focusable="false">
      <rect width={n} height={n} fill="var(--lamp)" />
      <path d={d} fill="var(--wall)" />
    </svg>
  );
}

function stateCopy(info: InfoState): { title: string; hint?: string } {
  switch (info.kind) {
    case 'loading':
      return { title: "Finding this projector's address…" };
    case 'error':
      return { title: "Couldn't check HY300 Remote.", hint: 'Close this and open it again.' };
    case 'missing':
      return { title: "HY300 Remote isn't running on this build.", hint: 'Update HY300 OS to turn the remote on.' };
    case 'off':
      return { title: "HY300 Remote isn't running on this build.", hint: 'It starts with the launcher. Restart HY300 OS to turn it back on.' };
    case 'empty':
      return {
        title: "HY300 Remote isn't running on this build.",
        hint: 'No address yet. Connect the projector to Wi-Fi, or sign in to Tailscale, then try again.',
      };
    case 'ready':
      return {
        title: "HY300 Remote isn't running on this build.",
        hint: 'No address yet. Connect the projector to Wi-Fi, or sign in to Tailscale, then try again.',
      };
    default:
      return { title: '' };
  }
}

/**
 * Full-stage "Connect with your phone" wall: a large lamp-square QR of the primary HY300 Remote link on true black,
 * plain instructions, and connection facts. Any BACK / Escape / click closes it and restores focus; D-pad stays trapped.
 */
export function ConnectOverlay() {
  const deviceName = useOs((st) => st.profile.deviceName);
  const [info, setInfo] = useState<InfoState>({ kind: 'loading' });
  const close = useCallback(() => useRemoteUi.getState().openConnect(false), []);

  const load = useCallback(() => {
    let alive = true;
    fetchRemoteInfo().then(
      (res) => {
        if (!alive) return;
        if (res === null) setInfo({ kind: 'missing' });
        else if (!res.running) setInfo({ kind: 'off' });
        else setInfo({ kind: 'ready', info: res });
      },
      () => {
        if (alive) setInfo({ kind: 'error' });
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let cancel = load();
    const refresh = () => {
      cancel();
      cancel = load();
    };
    const offResume = onNativeEvent('resume', refresh);
    const offNetwork = onNativeEvent('network-changed', refresh);
    return () => {
      cancel();
      offResume();
      offNetwork();
    };
  }, [load]);

  const links = useMemo(() => (info.kind === 'ready' ? parseRemoteLinks(info.info) : []), [info]);
  const ready = info.kind === 'ready';
  const primary = links[0];
  const secondary = links[1];
  const isTailscale = primary?.kind === 'tailscale';
  const copy = stateCopy(info);

  const closeButton = (
    <Button
      focusId="remote-connect-close"
      autoFocus
      variant="glass"
      icon={X}
      className={s.connectClose}
      nav={{ up: 'none', down: 'none', left: 'none', right: 'none' }}
      onSelect={close}
    >
      Close
    </Button>
  );

  return (
    <FocusScope className={s.connectScope}>
      <div
        className={s.connect}
        data-remote-overlay="connect"
        data-connect-state={ready ? (primary ? primary.kind : 'empty') : info.kind}
        role="dialog"
        aria-modal="true"
        aria-label="Connect with your phone"
        onClick={close}
      >
        {ready && primary ? (
          <div className={s.connectGrid}>
            <div className={s.connectQrSquare} role="img" aria-label="QR code that opens HY300 Remote">
              <Qr value={primary.url} />
            </div>
            <div className={s.connectWords}>
              <span className={s.connectDevice}>{deviceName}</span>
              <p className={s.connectLead}>Point your iPhone camera at the code.</p>
              <p className={s.connectSub}>Opens HY300 Remote — apps, light, and photos on the wall.</p>
              <span className={s.connectTag} data-kind={primary.kind}>
                {isTailscale ? 'Works anywhere over Tailscale' : 'On the same Wi-Fi as this projector'}
              </span>
              {secondary ? (
                <span className={s.connectUrl}>{secondary.url}</span>
              ) : !isTailscale ? (
                <span className={s.connectNote}>Add Tailscale to this projector to use the remote from anywhere.</span>
              ) : null}
              {closeButton}
            </div>
          </div>
        ) : (
          <div className={s.connectState}>
            <span className={s.connectDevice}>{deviceName}</span>
            <p className={s.connectLead}>{copy.title}</p>
            {copy.hint && <p className={s.connectSub}>{copy.hint}</p>}
            {closeButton}
          </div>
        )}
        <p className={s.connectHint}>Settings → Remote has the same code and Shortcuts tips.</p>
      </div>
    </FocusScope>
  );
}
