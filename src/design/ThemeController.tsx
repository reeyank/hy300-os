import { useEffect } from 'react';
import { useOs } from '@/os/store';
import { THEMES, themeVars } from './themes';

/** Writes the active theme's CSS variables onto <html>. Renders nothing. */
export function ThemeController() {
  const themeId = useOs((st) => st.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    const theme = THEMES[themeId] ?? THEMES.aurora;
    for (const [k, v] of Object.entries(themeVars(theme))) root.style.setProperty(k, v);
    root.dataset.theme = theme.id;
  }, [themeId]);
  return null;
}
