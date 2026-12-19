import type { NativeEventType } from './types';

type Handler = (payload: unknown) => void;
const handlers = new Map<NativeEventType, Set<Handler>>();

export function emitNativeEvent(type: NativeEventType, payload?: unknown) {
  handlers.get(type)?.forEach((h) => {
    try {
      h(payload);
    } catch (e) {
      console.error('[bridge] handler failed', type, e);
    }
  });
}

/** Subscribe to native events. Returns an unsubscribe function. */
export function onNativeEvent(type: NativeEventType, handler: Handler): () => void {
  let set = handlers.get(type);
  if (!set) handlers.set(type, (set = new Set()));
  set.add(handler);
  return () => set!.delete(handler);
}

declare global {
  interface Window {
    __hy300NativeEvent?: (type: NativeEventType, json?: string) => void;
  }
}

/** Entry point Android calls: webView.evaluateJavascript("window.__hy300NativeEvent('back')", null) */
window.__hy300NativeEvent = (type, json) => {
  let payload: unknown = undefined;
  if (json) {
    try {
      payload = JSON.parse(json);
    } catch {
      payload = json;
    }
  }
  emitNativeEvent(type, payload);
};
