import { useEffect, useState } from 'react';
import { native, onNativeEvent } from '@/os/bridge';
import { useBackHandler } from '@/os/back';
import { installRemoteHandler } from './commands';
import { startStateReporting, stopStateReporting } from './state';
import { useRemoteUi } from './store';
import { ConnectOverlay } from './ConnectOverlay';
import s from './remote.module.css';

function Announcement({ text }: { text: string }) {
  const size = text.length <= 22 ? 'xl' : text.length <= 64 ? 'lg' : text.length <= 160 ? 'md' : 'sm';
  return (
    <div
      className={`${s.overlay} ${s.announce}`}
      data-size={size}
      data-remote-overlay="announce"
      role="alertdialog"
      aria-label="Message on the wall"
      onClick={() => useRemoteUi.getState().dismiss()}
    >
      <p className={s.announceText}>{text}</p>
      <p className={s.announceHint}>Press Back to close</p>
    </div>
  );
}

function Photo({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return (
    <div
      className={`${s.overlay} ${s.photo}`}
      data-remote-overlay="photo"
      role="dialog"
      aria-label="Photo on the wall"
      onClick={() => useRemoteUi.getState().dismiss()}
    >
      {failed ? (
        <p className={s.photoError}>Couldn&apos;t load that photo.</p>
      ) : (
        <img className={s.photoImg} src={url} alt="" draggable={false} onError={() => setFailed(true)} />
      )}
    </div>
  );
}

/**
 * Mounted once by App inside the Stage. Registers the remote command handler, reports launcher state to the
 * shell's remote server, and renders the announcement / photo overlays when the phone pushes something.
 */
export function RemoteOverlays() {
  const overlay = useRemoteUi((st) => st.overlay);
  const connectOpen = useRemoteUi((st) => st.connectOpen);

  useEffect(() => {
    installRemoteHandler();
    startStateReporting();
    native.remoteReady();
    const offResume = onNativeEvent('resume', () => {
      native.remoteReady();
    });
    return () => {
      offResume();
      stopStateReporting();
    };
  }, []);

  // While an overlay is up, any key or BACK dismisses it and never reaches the D-pad focus model underneath.
  // The connect wall traps D-pad focus on its own Close button and closes on BACK.
  useBackHandler(() => {
    const st = useRemoteUi.getState();
    if (st.overlay) {
      st.dismiss();
      return true;
    }
    if (st.connectOpen) {
      st.openConnect(false);
      return true;
    }
    return false;
  });

  const openKey = overlay?.key ?? null;
  useEffect(() => {
    if (openKey == null) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      useRemoteUi.getState().dismiss();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (prev && prev !== document.body && document.contains(prev)) {
        try {
          prev.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      }
    };
  }, [openKey]);

  // Announcements clear themselves after 20 seconds (or the command's own duration).
  useEffect(() => {
    if (!overlay || overlay.kind !== 'announce') return;
    const timer = window.setTimeout(() => {
      const cur = useRemoteUi.getState().overlay;
      if (cur && cur.key === overlay.key) useRemoteUi.getState().dismiss();
    }, overlay.seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [overlay]);

  if (connectOpen) return <ConnectOverlay />;
  if (!overlay) return null;
  if (overlay.kind === 'announce') return <Announcement text={overlay.text} />;
  return <Photo url={overlay.url} />;
}
