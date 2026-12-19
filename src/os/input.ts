import { handleBack } from './back';
import { moveFocus, type Direction } from './focus/engine';
import { onNativeEvent } from './bridge';
import { useOs } from './store';

const ARROWS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

function isTextInput(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

/**
 * Global key handling (installed once by the shell).
 * Components that consume a key themselves (sliders, carousels, text inputs) call e.preventDefault() in their own
 * onKeyDown — the global layer skips defaultPrevented events.
 *
 * Remote → key mapping on the HY300 Pro WebView: D-pad = Arrow*, OK = Enter, BACK = native 'back' event,
 * MENU = 'ContextMenu' (keyCode 82), HOME = handled by Android (re-delivers 'home' event when already home).
 */
export function installInput() {
  const root = document.documentElement;
  const markInput = () => useOs.getState().setRuntime({ lastInputAt: Date.now() });

  window.addEventListener('keydown', (e) => {
    markInput();
    if (root.dataset.pointer !== 'hidden') root.dataset.pointer = 'hidden';
    if (e.defaultPrevented) return;
    const dir = ARROWS[e.key];
    if (dir) {
      if (isTextInput(e.target) && (dir === 'left' || dir === 'right')) return;
      e.preventDefault();
      moveFocus(dir);
      return;
    }
    if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || (e.key === 'Backspace' && !isTextInput(e.target))) {
      e.preventDefault();
      handleBack();
      return;
    }
    if (e.key === 'ContextMenu' || (e.key === 'q' && !isTextInput(e.target))) {
      e.preventDefault();
      const s = useOs.getState();
      if (s.overlay === 'quick-settings') s.closeOverlay();
      else s.openOverlay('quick-settings');
      return;
    }
    if (e.key === '/' && !isTextInput(e.target)) {
      e.preventDefault();
      useOs.getState().navigate('search');
    }
  });

  window.addEventListener('mousemove', () => {
    markInput();
    if (root.dataset.pointer === 'hidden') root.dataset.pointer = 'visible';
  }, { passive: true });
  window.addEventListener('pointerdown', markInput, { passive: true });
  window.addEventListener('wheel', markInput, { passive: true });

  onNativeEvent('back', () => {
    markInput();
    handleBack();
  });
  onNativeEvent('home', () => {
    markInput();
    useOs.getState().navigate('home', {}, { reset: true });
  });
}
