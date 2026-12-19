import { useEffect } from 'react';
import { create } from 'zustand';
import s from './ui.module.css';

interface Toast {
  id: number;
  message: string;
}
const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }));
let seq = 0;

/** Show a transient message (bottom-center). */
export function toast(message: string, ms = 2600) {
  const id = ++seq;
  useToasts.setState((st) => ({ items: [...st.items.slice(-2), { id, message }] }));
  setTimeout(() => useToasts.setState((st) => ({ items: st.items.filter((t) => t.id !== id) })), ms);
}

/** Mounted once by the shell. Also surfaces browser-mock native actions as toasts. */
export function Toaster() {
  const items = useToasts((st) => st.items);
  useEffect(() => {
    const onMock = (e: Event) => toast((e as CustomEvent<{ message: string }>).detail.message + ' (preview)');
    window.addEventListener('hy300:mock-action', onMock);
    return () => window.removeEventListener('hy300:mock-action', onMock);
  }, []);
  return (
    <div className={s.toaster} aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={s.toast}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
