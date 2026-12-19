import { AppWindow, CircleCheck, HardDrive, House, Info, Settings2, Sparkles, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SoftwareUpdate } from '@/features/update';
import { PowerGroup } from '@/features/power/PowerControls';
import { AboutDetailsSheet } from '@/features/system/AboutDetailsSheet';
import { dash, formatBytes, uptimeWords } from '@/features/system/format';
import { useStorageState, useSystemInfo } from '@/features/system/useSystem';
import { native, onNativeEvent } from '@/os/bridge';
import { launchFeature } from '@/os/device';
import { focusById } from '@/os/focus';
import { useOs } from '@/os/store';
import { Button, Sheet, toast } from '@/ui';
import { Fact, Group, LinkRow, Meter, SectionHead } from '../controls';
import { useDeviceInfo, useSystemStatus } from '../hooks';
import { StagePortal } from '../StagePortal';
import s from '../Settings.module.css';

export function useIsDefaultHome() {
  const [isHome, setIsHome] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => native.isDefaultHome().then((v) => alive && setIsHome(v));
    check();
    const off = onNativeEvent('resume', () => void check());
    return () => {
      alive = false;
      off();
    };
  }, []);
  /** Ask Android for the home role, then move focus to `thenFocus` once the swap lands (buttons get replaced). */
  const request = async (thenFocus?: string) => {
    await native.setHome();
    // The Android role dialog returns via onResume; the browser mock flips immediately.
    setTimeout(
      () =>
        native.isDefaultHome().then((v) => {
          setIsHome(v);
          if (v && thenFocus) requestAnimationFrame(() => focusById(thenFocus));
        }),
      400,
    );
  };
  return { isHome, request };
}

export function SystemSection() {
  const info = useDeviceInfo();
  const sys = useSystemInfo();
  const status = useSystemStatus();
  const { state: storageState } = useStorageState();
  const navigate = useOs((st) => st.navigate);
  const params = useOs((st) => st.route.params);
  const { isHome, request } = useIsDefaultHome();
  const [advancedOpen, setAdvancedOpen] = useState(params.advanced === '1');
  const [detailsOpen, setDetailsOpen] = useState(params.details === '1');

  const liveStorage = storageState && !storageState.error ? storageState.internal : status?.storage;
  const storageFree = liveStorage?.freeBytes;
  const storageTotal = liveStorage?.totalBytes;
  const storageValue = storageFree != null && storageTotal != null ? `${formatBytes(storageFree)} free of ${formatBytes(storageTotal)}` : dash;
  const freeRatio = storageFree != null && storageTotal ? storageFree / storageTotal : 1;
  const mem = status?.memory;

  const model = sys ? [sys.manufacturer, sys.model].filter(Boolean).join(' ') || dash : info ? `${info.manufacturer} ${info.model}` : dash;
  const hardware = sys?.hardware || dash;
  const android = sys?.androidRelease || info?.release || dash;
  const hy300 = sys?.hy300Version || info?.appVersion || dash;
  const screen = sys ? `${sys.displayWidth} × ${sys.displayHeight}` : info ? `${info.displayWidth} × ${info.displayHeight}` : dash;
  const build = sys?.buildId || dash;
  const uptime = uptimeWords(sys?.uptimeMs);

  const runAdvanced = (fn: () => void) => {
    setAdvancedOpen(false);
    fn();
  };
  const openAndroidPanel = (panel: 'main' | 'home' | 'apps', fail: string) => {
    void native.openSettings(panel).then((ok) => {
      if (!ok) toast(fail);
    });
  };

  return (
    <>
      <SectionHead title="System">Your home screen, this projector's details and storage.</SectionHead>

      <div className={s.homePanel}>
        {isHome ? <CircleCheck size={28} strokeWidth={1.8} className={s.statusIconOk} aria-hidden /> : <House size={28} strokeWidth={1.8} className={s.statusIconAccent} aria-hidden />}
        <div className={s.homePanelText}>
          <div className={s.statusTitle}>{isHome ? 'HY300 OS is your home screen' : 'Make HY300 OS your home screen'}</div>
          <div className={s.statusSub}>
            {isHome
              ? 'The Home button brings you here. The original launcher is still installed.'
              : 'Then the Home button opens HY300 OS. ScreenCast, keystone and inputs keep working.'}
          </div>
        </div>
        {!isHome && (
          <Button focusId="set-sys-home" variant="primary" icon={House} onSelect={() => void request('set-sys-about-details')}>
            Set as home
          </Button>
        )}
      </div>

      <Group title="About this projector">
        <div className={s.aboutGrid}>
          <Fact label="Model" value={model} />
          <Fact label="Hardware" value={hardware} />
          <Fact label="Android" value={android} />
          <Fact label="HY300 OS" value={hy300} />
          <Fact label="Screen" value={screen} />
          <Fact label="Build" value={build} />
          <Fact label="Uptime" value={uptime} />
          <Fact
            label="Storage"
            value={liveStorage ? `${formatBytes(storageFree)} free` : dash}
            sub={liveStorage && <Meter value={1 - freeRatio} tone={freeRatio < 0.1 ? 'warn' : 'accent'} />}
          />
          <Fact
            label="Memory"
            value={mem ? `${formatBytes(mem.availBytes)} free of ${formatBytes(mem.totalBytes)}` : sys ? formatBytes(sys.totalRamBytes) : info ? formatBytes(info.totalRamBytes) : dash}
            sub={mem && <Meter value={1 - mem.availBytes / mem.totalBytes} tone={mem.lowMemory ? 'warn' : 'accent'} />}
          />
        </div>
        <div className={s.aboutRows}>
          <LinkRow
            focusId="set-sys-storage"
            icon={HardDrive}
            label="Storage"
            value={storageValue}
            onSelect={() => navigate('storage')}
          />
          <LinkRow
            focusId="set-sys-about-details"
            icon={Info}
            label="All details"
            description="Build, kernel, addresses and Bluetooth name"
            onSelect={() => setDetailsOpen(true)}
          />
        </div>
      </Group>

      <PowerGroup />

      <Group title="Software update">
        <SoftwareUpdate version={info?.appVersion} />
      </Group>

      <Group title="Apps and setup">
        <LinkRow
          focusId="set-sys-apps"
          icon={AppWindow}
          label="Installed apps"
          description="See every app and remove one"
          onSelect={() => navigate('apps')}
        />
        <LinkRow
          focusId="set-sys-welcome"
          icon={Sparkles}
          label="Run setup again"
          description="Theme and home screen, in four steps"
          onSelect={() => {
            toast('Starting setup');
            navigate('onboarding');
          }}
        />
        <LinkRow
          focusId="set-sys-advanced"
          icon={Settings2}
          label="Advanced"
          description="Original launcher and Android system settings"
          quiet
          onSelect={() => setAdvancedOpen(true)}
        />
      </Group>

      {advancedOpen && (
        <StagePortal>
          <Sheet open onClose={() => setAdvancedOpen(false)} placement="center" width={520} aria-label="Advanced">
          <div className={s.sheetStack}>
            <div>
              <h2 className={s.dialogTitle}>Advanced</h2>
              <p className={s.sheetNote}>Troubleshooting only. These leave HY300 OS.</p>
            </div>
            <div className={s.sheetRows}>
              <LinkRow
                focusId="adv-stock"
                autoFocus
                icon={Undo2}
                label="Open the original launcher"
                description="Press Home to come back to HY300 OS"
                kind="external"
                onSelect={() =>
                  runAdvanced(() => {
                    void launchFeature('stock-launcher').then((ok) => {
                      if (!ok) toast("The original launcher isn't available on this projector.");
                    });
                  })
                }
              />
              <LinkRow
                focusId="adv-android"
                icon={Settings2}
                label="Android settings"
                description="Date, language, accounts"
                kind="external"
                onSelect={() => runAdvanced(() => openAndroidPanel('main', "Android settings aren't available on this projector."))}
              />
              <LinkRow
                focusId="adv-home"
                icon={House}
                label="Android home settings"
                description="Home app choices"
                kind="external"
                onSelect={() => runAdvanced(() => openAndroidPanel('home', "Android home settings aren't available on this projector."))}
              />
              <LinkRow
                focusId="adv-apps"
                icon={AppWindow}
                label="Android app list"
                description="System app controls"
                kind="external"
                onSelect={() => runAdvanced(() => openAndroidPanel('apps', "Android app list isn't available on this projector."))}
              />
            </div>
          </div>
          </Sheet>
        </StagePortal>
      )}

      {detailsOpen && (
        <StagePortal>
          <AboutDetailsSheet onClose={() => setDetailsOpen(false)} />
        </StagePortal>
      )}
    </>
  );
}
