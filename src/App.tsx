import { Suspense, useEffect, useRef } from 'react';
import { House, LayoutGrid, Search, Cast, Settings } from 'lucide-react';
import { Stage } from '@/os/Stage';
import { SCREENS, DOCK_ROUTES, preloadScreens } from '@/os/routes';
import { useOs } from '@/os/store';
import { restoreRouteFocus } from '@/os/focus/engine';
import { ThemeController } from '@/design/ThemeController';
import { Dock, Toaster, type DockItem } from '@/ui';
import QuickSettings from '@/features/settings/QuickSettings';
import IdleWatcher from '@/features/ambient/IdleWatcher';
import FirstRun from '@/features/onboarding/FirstRun';
import { RemoteOverlays } from '@/features/remote';
import s from '@/os/shell.module.css';

function ScreenHost() {
  const route = useOs((st) => st.route);
  const Screen = SCREENS[route.id];
  const key = route.id + JSON.stringify(route.params);
  const ref = useRef<HTMLDivElement>(null);

  // Lazy screens mount a few frames later: retry until the screen has a focusable (max ~1 s).
  useEffect(() => {
    let raf = 0;
    let tries = 0;
    const attempt = () => {
      if (ref.current && restoreRouteFocus(route.id, ref.current)) return;
      if (++tries < 60) raf = requestAnimationFrame(attempt);
    };
    raf = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(raf);
  }, [key, route.id]);

  return (
    <div key={key} ref={ref} className={s.screen}>
      <Suspense fallback={null}>
        <Screen />
      </Suspense>
    </div>
  );
}

function ShellDock() {
  const routeId = useOs((st) => st.route.id);
  const navigate = useOs((st) => st.navigate);
  if (!DOCK_ROUTES.includes(routeId)) return null;
  const items: DockItem[] = [
    { id: 'home', label: 'Home', icon: House, onSelect: () => navigate('home', {}, { reset: true }) },
    { id: 'apps', label: 'Apps', icon: LayoutGrid, onSelect: () => navigate('apps') },
    { id: 'search', label: 'Search', icon: Search, onSelect: () => navigate('search') },
    { id: 'mirror', label: 'Mirror', icon: Cast, onSelect: () => navigate('mirror') },
    { id: 'settings', label: 'Settings', icon: Settings, onSelect: () => navigate('settings') },
  ];
  return (
    <div className={s.dockWrap}>
      <Dock items={items} activeId={routeId} />
    </div>
  );
}

export default function App() {
  useEffect(preloadScreens, []);
  return (
    <Stage>
      <ThemeController />
      <ScreenHost />
      <ShellDock />
      <QuickSettings />
      <Toaster />
      <IdleWatcher />
      <FirstRun />
      <RemoteOverlays />
    </Stage>
  );
}
