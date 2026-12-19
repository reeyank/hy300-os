import { native } from '@/os/bridge';
import { os, type RouteId } from '@/os/store';
import { handleBack } from '@/os/back';
import { catalogFor, launchApp } from '@/os/apps';
import { THEMES, type ThemeId } from '@/design/themes';
import { toast } from '@/ui';
import { publishState } from './state';
import { useRemoteUi } from './store';

declare global {
  interface Window {
    /** Entry point the shell evaluates for POST /api/command. */
    __hy300Remote?: (command: unknown) => void;
  }
}

const ROUTES = ['home', 'apps', 'search', 'mirror', 'ambient', 'settings', 'wifi', 'bluetooth', 'sound', 'storage'];
const THEME_IDS: ThemeId[] = ['aurora', 'ember', 'mono'];
const PHOTO_URL = /^(https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?)?\/api\/wall\/[a-z0-9][a-z0-9-]{2,39}(\.(jpg|jpeg|png|webp))?(\?t=[A-Za-z0-9_-]+)?$/;

const str = (v: unknown, max = 2048): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function dismissOverlay() {
  const st = useRemoteUi.getState();
  if (st.overlay || st.connectOpen) st.dismiss();
}

/**
 * Executes one command from HY300 Remote. The server validates and normalizes commands before they reach the
 * WebView; this layer re-checks the shape and performs the action against the existing launcher APIs.
 */
export async function handleRemoteCommand(input: unknown): Promise<boolean> {
  if (!input || typeof input !== 'object') return false;
  const cmd = input as Record<string, unknown>;
  const type = cmd.type;
  if (typeof type !== 'string') return false;
  const ui = useRemoteUi.getState();

  switch (type) {
    case 'launchApp': {
      const pkg = str(cmd.pkg, 160);
      if (!pkg) return false;
      dismissOverlay();
      const apps = await native.listApps();
      const cat = catalogFor(pkg);
      const direct = apps.find((a) => a.pkg === pkg);
      const alt = !direct && cat ? apps.find((a) => cat.pkgs.includes(a.pkg)) : undefined;
      const target = direct?.pkg ?? alt?.pkg;
      if (!target) {
        toast(cat ? `${cat.label} isn't installed on the projector.` : "That app isn't installed on the projector.");
        void publishState(true);
        return false;
      }
      const ok = await launchApp(target);
      if (!ok) toast("Couldn't open that app on the projector.");
      void publishState(true);
      return ok;
    }
    case 'openUrl': {
      const url = str(cmd.url, 2048);
      if (!url || !/^https?:\/\//i.test(url)) return false;
      dismissOverlay();
      const ok = await native.openUrl(url);
      if (!ok) toast("Couldn't open that link on the projector.");
      return ok;
    }
    case 'setTheme': {
      const id = str(cmd.id, 16) as ThemeId | null;
      if (!id || !THEME_IDS.includes(id) || !THEMES[id]) return false;
      os().setTheme(id);
      void publishState(true);
      return true;
    }
    case 'navigate': {
      const route = str(cmd.route, 16);
      if (!route || !ROUTES.includes(route)) return false;
      dismissOverlay();
      const params: Record<string, string> = {};
      if (cmd.params && typeof cmd.params === 'object') {
        for (const [k, v] of Object.entries(cmd.params as Record<string, unknown>)) {
          if (typeof v === 'string' && Object.keys(params).length < 6) params[k] = v;
        }
      }
      os().navigate(route as RouteId, params, { reset: route === 'home' });
      void publishState(true);
      return true;
    }
    case 'openAmbient': {
      dismissOverlay();
      os().navigate('ambient');
      void publishState(true);
      return true;
    }
    case 'home': {
      dismissOverlay();
      os().closeOverlay();
      os().navigate('home', {}, { reset: true });
      void publishState(true);
      return true;
    }
    case 'back': {
      if (ui.overlay || ui.connectOpen) {
        ui.dismiss();
        return true;
      }
      return handleBack();
    }
    case 'announce': {
      const text = str(cmd.text, 1000)?.trim();
      if (!text) return false;
      const seconds = num(cmd.seconds);
      ui.showAnnounce(text, seconds ?? 20);
      void publishState(true);
      return true;
    }
    case 'showPhoto': {
      const raw = str(cmd.url, 2048);
      if (!raw || !PHOTO_URL.test(raw)) return false;
      let url = raw;
      if (raw.startsWith('/api/wall/')) {
        const info = await native.getRemoteInfo();
        if (info && info.token && info.port) {
          const abs = `http://127.0.0.1:${info.port}${raw.split('?')[0]}?t=${info.token}`;
          if (PHOTO_URL.test(abs)) url = abs;
        }
      }
      ui.showPhoto(url);
      void publishState(true);
      return true;
    }
    case 'dismiss': {
      ui.dismiss();
      void publishState(true);
      return true;
    }
    case 'setBrightness': {
      const v = num(cmd.v);
      if (v == null) return false;
      const ok = await native.setBrightness(Math.max(0, Math.min(1, v)));
      void publishState(true);
      return ok;
    }
    case 'setVolume': {
      const v = num(cmd.v);
      if (v == null) return false;
      const ok = await native.setVolume(Math.max(0, Math.min(1, v)));
      void publishState(true);
      return ok;
    }
    case 'powerOff': {
      const r = await native.power.shutOff();
      if (!r.ok) {
        toast(r.reason === 'no-write' ? "Power control isn't set up on the projector yet." : (r.error ?? "The projector didn't go to standby."));
      }
      void publishState(true);
      return r.ok;
    }
    case 'powerOn': {
      const r = await native.power.wake();
      if (!r.ok) toast(r.error ?? "The projector didn't wake.");
      void publishState(true);
      return r.ok;
    }
    case 'getState': {
      await publishState(true);
      return true;
    }
    default:
      return false;
  }
}

let installed = false;

/** Register window.__hy300Remote and the `hy300:remote-command` CustomEvent fallback. Idempotent. */
export function installRemoteHandler() {
  if (installed) return;
  installed = true;
  window.__hy300Remote = (command: unknown) => {
    void handleRemoteCommand(command);
  };
  window.addEventListener('hy300:remote-command', (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && typeof detail === 'object') void handleRemoteCommand(detail);
  });
}
