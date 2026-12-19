import clsx from 'clsx';
import { Cast, Focus, MonitorSmartphone, QrCode, Settings, Sun, Volume2, Wifi, WifiOff, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { THEMES, THEME_ORDER, themeArt } from '@/design/themes';
import { native } from '@/os/bridge';
import type { SystemFeatureId } from '@/os/device';
import { Focusable, FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { Clock, ListRow, Sheet, Slider } from '@/ui';
import { useRemoteUi } from '@/features/remote';
import { QuickPowerRows } from '@/features/power/PowerControls';
import { openFeature } from './hooks';
import s from './QuickSettings.module.css';

/** Global quick-settings side panel (remote MENU / 'q'). Mounted once by the shell; stays tiny (initial chunk). */
export default function QuickSettings() {
  const open = useOs((st) => st.overlay === 'quick-settings');
  const close = useOs((st) => st.closeOverlay);
  return (
    <Sheet open={open} onClose={close} placement="right" width={420} className={s.sheet} aria-label="Quick settings">
      {open && <Panel />}
    </Sheet>
  );
}

function Panel() {
  const theme = useOs((st) => st.settings.theme);
  const setTheme = useOs((st) => st.setTheme);
  const navigate = useOs((st) => st.navigate);
  const close = useOs((st) => st.closeOverlay);
  const [brightness, setBrightness] = useState<number | null>(null);
  const [volume, setVolume] = useState<number | null>(null);
  const [net, setNet] = useState<{ online: boolean; name: string } | null>(null);

  useEffect(() => {
    let alive = true;
    native.getStatus().then((st) => {
      if (!alive || !st) return;
      setBrightness(st.brightness ?? 1);
      setVolume(st.volume.max ? st.volume.level / st.volume.max : 0.5);
      setNet({ online: st.network.connected, name: st.network.connected ? (st.network.ssid ?? 'Connected') : 'Offline' });
    });
    return () => {
      alive = false;
    };
  }, []);

  const go = (id: SystemFeatureId) => {
    close();
    void openFeature(id);
  };

  const rows: { id: SystemFeatureId; label: string; meta: string; icon: LucideIcon }[] = [
    { id: 'input-source', label: 'Input', meta: 'HDMI, USB', icon: MonitorSmartphone },
    { id: 'projector-settings', label: 'Focus & keystone', meta: '', icon: Focus },
    { id: 'wifi', label: 'Wi‑Fi', meta: net?.name ?? '', icon: net && !net.online ? WifiOff : Wifi },
    { id: 'screencast', label: 'ScreenCast', meta: 'AirPlay on', icon: Cast },
  ];

  return (
    <div className={s.panel}>
      <header className={s.head}>
        <h2 className={s.title}>Quick settings</h2>
        <Clock size="sm" className={s.clock} />
      </header>

      <div className={s.sliders}>
        <Slider
          focusId="qs-brightness"
          autoFocus
          icon={Sun}
          label="Brightness"
          value={brightness ?? 1}
          onChange={(v) => {
            setBrightness(v);
            void native.setBrightness(v);
          }}
        />
        <Slider
          focusId="qs-volume"
          icon={Volume2}
          label="Volume"
          value={volume ?? 0.5}
          step={1 / 15}
          onChange={(v) => {
            setVolume(v);
            void native.setVolume(v);
          }}
        />
      </div>

      <FocusZone id="qs-shortcuts" className={s.list}>
        {rows.map((r) => (
          <ListRow
            key={r.id}
            focusId={'qs-' + r.id}
            icon={r.icon}
            label={r.label}
            meta={r.meta || undefined}
            onSelect={() => {
              if (r.id === 'wifi') {
                close();
                navigate('wifi');
                return;
              }
              go(r.id);
            }}
          />
        ))}
        <ListRow
          focusId="qs-remote"
          icon={QrCode}
          label="HY300 Remote"
          meta="Show QR"
          onSelect={() => {
            close();
            useRemoteUi.getState().openConnect(true);
          }}
        />
      </FocusZone>

      <QuickPowerRows />

      <div className={s.themeBlock}>
        <div className={s.themeHead}>
          <span>Theme</span>
          <span className={s.themeName}>{THEMES[theme].name}</span>
        </div>
        <FocusZone id="qs-themes" className={s.swatches}>
          {THEME_ORDER.map((id) => {
            const th = THEMES[id];
            const on = id === theme;
            return (
              <Focusable
                key={id}
                focusId={'qs-theme-' + id}
                focusStyle="ring"
                className={clsx(s.swatch, on && s.swatchOn)}
                onSelect={() => setTheme(id)}
                aria-label={th.name}
                aria-pressed={on}
              >
                <span className={s.swatchPlane} style={{ background: themeArt(th) }} />
                <span className={s.swatchLine} style={{ background: th.lamp }} />
              </Focusable>
            );
          })}
        </FocusZone>
      </div>

      <ListRow
        focusId="qs-all"
        icon={Settings}
        label="All settings"
        quiet
        className={s.allRow}
        onSelect={() => {
          close();
          navigate('settings');
        }}
      />
    </div>
  );
}
