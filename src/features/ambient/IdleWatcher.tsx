import { useEffect } from 'react';
import { useOs, type RouteId } from '@/os/store';

/** Routes that never hand over to the screensaver. */
const NEVER: RouteId[] = ['ambient', 'onboarding'];

/**
 * Opens 'ambient' after settings.screensaverMinutes without input (0 = never). Mounted once by the shell.
 * One timer, re-armed to the exact deadline: no polling per keypress. Returning to the launcher (resume) or
 * changing route counts as activity, so coming back from Netflix never drops straight into the screensaver.
 * The previous route stays on the stack, so any key in ambient returns exactly where you were.
 */
export default function IdleWatcher() {
  const minutes = useOs((s) => s.settings.screensaverMinutes);
  const active = useOs((s) => s.pageActive);
  const routeId = useOs((s) => s.route.id);
  const onboarded = useOs((s) => s.profile.onboarded);

  useEffect(() => {
    if (!(minutes > 0) || !active || !onboarded || NEVER.includes(routeId)) return;
    const ms = minutes * 60_000;
    const armedAt = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const s = useOs.getState();
      const left = Math.max(s.lastInputAt, armedAt) + ms - Date.now();
      if (left > 0) {
        timer = setTimeout(check, left + 50);
        return;
      }
      if (s.pageActive && !NEVER.includes(s.route.id)) s.navigate('ambient');
    };
    timer = setTimeout(check, ms);
    return () => clearTimeout(timer);
  }, [minutes, active, onboarded, routeId]);

  return null;
}
