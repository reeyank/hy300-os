import { useEffect } from 'react';
import { useOs } from '@/os/store';

/**
 * First-run gate, mounted once by the shell. On boot, if the user hasn't finished setup and nothing deep-linked
 * elsewhere, open onboarding on top of home (BACK from its first step lands on home).
 */
export default function FirstRun() {
  useEffect(() => {
    const st = useOs.getState();
    if (!st.profile.onboarded && st.route.id === 'home') st.navigate('onboarding');
  }, []);
  return null;
}
