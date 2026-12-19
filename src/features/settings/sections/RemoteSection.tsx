import clsx from 'clsx';
import { Globe, QrCode, RefreshCw, Smartphone } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { encode } from 'uqr';
import { native, onNativeEvent, type RemoteInfo } from '@/os/bridge';
import { useOs } from '@/os/store';
import { ListRow } from '@/ui';
import { useRemoteUi } from '@/features/remote';
import { Group, LinkRow, SectionHead } from '../controls';
import s from '../Settings.module.css';

const TAILSCALE_DOWNLOAD = 'https://pkgs.tailscale.com/stable/#android';

type LinkKind = 'tailscale' | 'wifi';

interface RemoteLink {
  url: string;
  host: string;
  kind: LinkKind;
}

const hostOf = (url: string) => {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(url);
  return m ? m[1] : '';
};

const isTailnetIp = (ip: string) => {
  const m = /^100\.(\d+)\./.exec(ip);
  if (!m) return false;
  const second = Number(m[1]);
  return second >= 64 && second <= 127;
};

/** Tailnet links first, then same-Wi-Fi links. Tolerant of missing addresses on an older shell or a mock. */
function parseLinks(info: RemoteInfo | null | undefined): RemoteLink[] {
  if (!info) return [];
  const kinds = new Map((info.addresses ?? []).map((a) => [a.ip, a.kind]));
  const seen = new Set<string>();
  const out: RemoteLink[] = [];
  for (const url of info.urls ?? []) {
    if (typeof url !== 'string' || seen.has(url)) continue;
    seen.add(url);
    const host = hostOf(url);
    const kind: LinkKind = kinds.get(host) === 'tailscale' || isTailnetIp(host) ? 'tailscale' : 'wifi';
    out.push({ url, host, kind });
  }
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'tailscale' ? -1 : 1));
}

/** Offline QR: uqr modules drawn as one SVG path, black modules on the lamp square. */
function Qr({ value, size = 212 }: { value: string; size?: number }) {
  const { d, n } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 3 });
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
    return { d: path, n: qr.size };
  }, [value]);
  return (
    <svg width={size} height={size} viewBox={'0 0 ' + n + ' ' + n} shapeRendering="crispEdges" aria-hidden focusable="false">
      <rect width={n} height={n} fill="var(--lamp)" />
      <path d={d} fill="var(--wall)" />
    </svg>
  );
}

export function RemoteSection() {
  const active = useOs((st) => st.pageActive);
  const [info, setInfo] = useState<RemoteInfo | null | undefined>(undefined);
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    const check = () =>
      native.getRemoteInfo().then((x) => {
        if (alive) setInfo(x);
      });
    void check();
    const offResume = onNativeEvent('resume', check);
    const offNetwork = onNativeEvent('network-changed', check);
    const timer = active ? window.setInterval(check, 12_000) : undefined;
    return () => {
      alive = false;
      offResume();
      offNetwork();
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [active, nonce]);

  const links = useMemo(() => parseLinks(info), [info]);
  const primary = links[0];
  const running = info ? info.running : null;
  const title = info === undefined ? 'Checking the remote' : info === null ? "Remote info isn't available on this build" : info.running ? 'Remote is running' : 'Remote is off';
  const hasTailscale = links.some((l) => l.kind === 'tailscale');

  return (
    <>
      <SectionHead title="Remote">
        Control the projector from your iPhone or laptop. On the same Wi-Fi at home, or over Tailscale from anywhere.
      </SectionHead>

      <div className={s.remoteWrap}>
        <ListRow
          focusId="set-remote-qr"
          autoFocus
          icon={QrCode}
          label="Show big QR to scan"
          description="Point your iPhone camera at the code on the wall."
          className={s.row}
          onSelect={() => useRemoteUi.getState().openConnect(true)}
        />
        <div className={s.remoteStatus}>
          <Smartphone size={24} strokeWidth={1.9} className={running ? s.statusIconOk : running === false ? s.statusIconOff : s.statusIconAccent} aria-hidden />
          <span className={s.remoteStatusTitle}>{title}</span>
          {info && <span className={s.remoteStatusMeta}>Port {info.port}</span>}
        </div>

        {info === undefined && <p className={s.remoteNotice}>Looking for the remote server on this projector.</p>}

        {info === null && (
          <p className={s.remoteNotice}>
            Update HY300 OS to see your remote link here. You can also read it in logcat under Hy300OS.
          </p>
        )}

        {info && !info.running && (
          <p className={s.remoteNotice}>Start HY300 OS again to turn the remote server back on. It starts with the launcher.</p>
        )}

        {info?.running && !primary && (
          <p className={s.remoteNotice}>No address yet. Connect the projector to Wi-Fi, or sign in to Tailscale on it, then refresh below.</p>
        )}

        {info?.running && primary && (
          <>
            <div className={s.remoteCard}>
              <div className={s.qrSquare} role="img" aria-label="QR code that opens HY300 Remote">
                <Qr value={primary.url} />
              </div>
              <div className={s.remoteText}>
                <p className={s.remoteLead}>
                  Scan with your iPhone Camera to open HY300 Remote. Add it to your Home Screen for a full-screen app.
                </p>
                <div className={s.remoteLinks}>
                  {links.map((l) => (
                    <div key={l.url} className={s.remoteLink}>
                      <span className={s.remoteLinkHead}>
                        <span className={clsx(s.remoteTag, l.kind === 'tailscale' && s.remoteTagPrimary)}>
                          {l.kind === 'tailscale' ? 'Tailscale' : 'Same Wi-Fi'}
                        </span>
                        <span className={s.remoteLinkNote}>{l.kind === 'tailscale' ? 'Works anywhere' : 'On the same Wi-Fi'}</span>
                      </span>
                      <span className={clsx(s.remoteUrl, l.kind !== 'tailscale' && s.remoteUrlQuiet)}>{l.url}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className={s.remoteNote}>
              {hasTailscale
                ? 'Away from home, use the Tailscale link. Both the projector and your iPhone need Tailscale signed in to the same account.'
                : 'Away from home, install Tailscale on the projector and your iPhone and sign in to the same account. The Tailscale link appears here once it connects.'}
            </p>
          </>
        )}
      </div>

      <Group title="Away from home">
        <LinkRow
          focusId="set-remote-tailscale"
          icon={Globe}
          label="Tailscale setup"
          description="Install Tailscale on the projector, then sign in to the same account as your iPhone"
          kind="external"
          onSelect={() => void native.openUrl(TAILSCALE_DOWNLOAD)}
        />
        <LinkRow
          focusId="set-remote-refresh"
          icon={RefreshCw}
          label="Refresh remote links"
          description="Check again after joining Wi-Fi or Tailscale"
          kind="none"
          onSelect={refresh}
        />
      </Group>
    </>
  );
}
