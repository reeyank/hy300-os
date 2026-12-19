import { Bluetooth, Cast, Focus, HdmiPort, QrCode, Wifi, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Clock, ListRow, Plane, toast } from '@/ui';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { formatDate, useNow } from '@/os/time';
import { native, onNativeEvent, type SystemStatus } from '@/os/bridge';
import { launchFeature, type SystemFeatureId } from '@/os/device';
import { WIDGETS, WidgetHost } from '@/features/widgets/registry';
import { useRemoteUi } from '@/features/remote';
import { freeSpace } from './copy';
import s from './Home.module.css';

function useStatus() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const active = useOs((st) => st.pageActive);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = () => native.getStatus().then((x) => alive && setStatus(x));
    void load();
    const t = setInterval(load, 30_000);
    const offs = [onNativeEvent('resume', () => void load()), onNativeEvent('network-changed', () => void load())];
    return () => {
      alive = false;
      clearInterval(t);
      offs.forEach((off) => off());
    };
  }, [active]);
  return status;
}

interface Control {
  key: string;
  feature: SystemFeatureId;
  label: string;
  icon: LucideIcon;
  meta?: string;
  fallback?: string;
  route?: 'wifi' | 'bluetooth';
}

/** The projector's own controls, each with its live state in words. Each opens the stock feature that owns it. */
function controls(st: SystemStatus | null): Control[] {
  const online = st ? st.network.connected : true;
  const bt = st?.bluetooth;
  return [
    {
      key: 'screencast',
      feature: 'screencast',
      label: 'ScreenCast',
      icon: Cast,
      meta: online ? 'AirPlay on' : 'Needs Wi-Fi',
      fallback: "ScreenCast didn't open. Open Mirror for other ways to cast.",
    },
    {
      key: 'input',
      feature: 'input-source',
      label: 'Input',
      icon: HdmiPort,
      meta: 'HDMI, USB',
      fallback: "The input switcher didn't open. Press Source on the projector's remote.",
    },
    {
      key: 'keystone',
      feature: 'projector-settings',
      label: 'Focus & keystone',
      icon: Focus,
      fallback: "Projector settings didn't open. Open Settings, then Projector.",
    },
    {
      key: 'wifi',
      feature: 'wifi',
      label: 'Wi-Fi',
      icon: Wifi,
      meta: st ? (online ? (st.network.ssid ?? 'Online') : 'Offline') : undefined,
      route: 'wifi',
    },
    {
      key: 'bt',
      feature: 'bluetooth',
      label: 'Bluetooth',
      icon: Bluetooth,
      meta: bt ? (!bt.enabled ? 'Off' : bt.connectedDevices ? `${bt.connectedDevices} connected` : 'On') : undefined,
      route: 'bluetooth',
    },
  ];
}

/** The clock widget would repeat the plane's own clock. */
const SKIP_WIDGETS = new Set(['clock']);

/**
 * The left Signal plane: the projector's voice. Device name and free space, the time, the date, one text widget,
 * then the six projector controls pinned to the bottom (the last opens the big Remote QR).
 */
export function ProjectorPlane({ rightTo, onFocusIn }: { rightTo?: string; onFocusIn: (focusId: string) => void }) {
  const now = useNow();
  const deviceName = useOs((st) => st.profile.deviceName);
  const enabled = useOs((st) => st.widgets.enabled);
  const status = useStatus();
  const navigate = useOs((st) => st.navigate);
  const widgetId = enabled.find((w) => !SKIP_WIDGETS.has(w) && WIDGETS[w]);

  return (
    <Plane as="section" className={s.plane} aria-label="Projector">
      <div className={s.planeWords} onFocus={(e) => onFocusIn((e.target as HTMLElement).getAttribute('data-focus-id') ?? '')}>
        <div className={s.head}>
          <span className={s.deviceName}>{deviceName}</span>
          {status && <span className="tabular">{freeSpace(status.storage.freeBytes)}</span>}
        </div>
        <Clock size="display" className={s.clock} />
        <div className={s.date}>{formatDate(now)}</div>
        {widgetId && (
          <FocusZone id="home-widget" className={s.widget}>
            <WidgetHost id={widgetId} focusId={'widget-' + widgetId} nav={{ right: rightTo }} />
          </FocusZone>
        )}
        <FocusZone id="home-controls" className={s.controls} aria-label="Projector controls">
          {controls(status).map((c) => (
            <ListRow
              key={c.key}
              focusId={'ctl-' + c.key}
              size="md"
              icon={c.icon}
              label={c.label}
              meta={c.meta}
              className={s.control}
              nav={{ right: rightTo, left: 'none' }}
              onSelect={async () => {
                if (c.route) {
                  navigate(c.route);
                  return;
                }
                if (!(await launchFeature(c.feature))) toast(c.fallback ?? `${c.label} isn't available on this projector.`);
              }}
            />
          ))}
          <ListRow
            focusId="ctl-remote"
            size="md"
            icon={QrCode}
            label="Remote"
            meta="Scan to connect"
            className={s.control}
            nav={{ right: rightTo, left: 'none' }}
            onSelect={() => useRemoteUi.getState().openConnect(true)}
          />
        </FocusZone>
      </div>
    </Plane>
  );
}
