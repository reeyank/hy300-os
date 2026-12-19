import { native, type RemoteInfo } from '@/os/bridge';

export type RemoteLinkKind = 'tailscale' | 'wifi';

export interface RemoteLink {
  url: string;
  host: string;
  kind: RemoteLinkKind;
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
export function parseRemoteLinks(info: RemoteInfo | null | undefined): RemoteLink[] {
  if (!info) return [];
  const kinds = new Map((info.addresses ?? []).map((a) => [a.ip, a.kind]));
  const seen = new Set<string>();
  const out: RemoteLink[] = [];
  for (const url of info.urls ?? []) {
    if (typeof url !== 'string' || seen.has(url)) continue;
    seen.add(url);
    const host = hostOf(url);
    const kind: RemoteLinkKind = kinds.get(host) === 'tailscale' || isTailnetIp(host) ? 'tailscale' : 'wifi';
    out.push({ url, host, kind });
  }
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'tailscale' ? -1 : 1));
}

/** Preview-only override modes so the browser mock can show every connection state in screenshots and tests. */
export const REMOTE_MOCK_MODES = ['tailscale', 'wifi', 'off', 'empty', 'missing', 'loading', 'error'] as const;
export type RemoteMockMode = (typeof REMOTE_MOCK_MODES)[number];

const isMode = (v: unknown): v is RemoteMockMode => typeof v === 'string' && (REMOTE_MOCK_MODES as readonly string[]).includes(v);

/**
 * Seeded via `localStorage['hy300-os:remote:mock']`, `window.__hy300RemoteMock`, or the screenshot script's
 * `--state '{"remoteMock":"wifi"}'` (which writes the persisted OS state). Absent on a real projector.
 */
function seededMode(): RemoteMockMode | null {
  const direct = (window as unknown as { __hy300RemoteMock?: unknown }).__hy300RemoteMock;
  if (isMode(direct)) return direct;
  try {
    const key = localStorage.getItem('hy300-os:remote:mock');
    if (isMode(key)) return key;
    const persisted = localStorage.getItem('hy300-os:v1');
    if (persisted) {
      const state = (JSON.parse(persisted) as { state?: { remoteMock?: unknown } }).state;
      if (isMode(state?.remoteMock)) return state.remoteMock;
    }
  } catch {
    /* ignore malformed storage */
  }
  return null;
}

function mockInfo(mode: RemoteMockMode): RemoteInfo | null {
  const token = 'preview-token-0000000000000000';
  const tailscale = `http://100.64.0.12:8787/?t=${token}`;
  const wifi = `http://192.168.1.48:8787/?t=${token}`;
  switch (mode) {
    case 'tailscale':
      return {
        port: 8787,
        token,
        urls: [tailscale, wifi],
        running: true,
        addresses: [
          { ip: '100.64.0.12', kind: 'tailscale', iface: 'tun0' },
          { ip: '192.168.1.48', kind: 'wifi', iface: 'wlan0' },
        ],
      };
    case 'wifi':
      return {
        port: 8787,
        token,
        urls: [wifi],
        running: true,
        addresses: [{ ip: '192.168.1.48', kind: 'wifi', iface: 'wlan0' }],
      };
    case 'off':
      return { port: 8787, token, urls: [], running: false, addresses: [] };
    case 'empty':
      return { port: 8787, token, urls: [], running: true, addresses: [] };
    case 'missing':
    default:
      return null;
  }
}

/** Snapshot before the OS store rehydrates and rewrites its persisted blob (which drops the --state extra keys). */
const initialMockMode = seededMode();

/** native.getRemoteInfo() with a preview-only override for screenshots and tests. */
export function fetchRemoteInfo(): Promise<RemoteInfo | null> {
  const mode = seededMode() ?? initialMockMode;
  if (!mode) return native.getRemoteInfo();
  if (mode === 'loading') return new Promise<RemoteInfo | null>(() => {});
  if (mode === 'error') return Promise.reject(new Error('remote info failed'));
  return Promise.resolve(mockInfo(mode));
}
