import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/design/global.css';
import App from './App';
import { installInput } from '@/os/input';
import { installPerf } from '@/os/perf';
import { installHashSync } from '@/os/router';
import { installFocusMemory } from '@/os/focus/engine';
import { useOs } from '@/os/store';

installHashSync();
installFocusMemory(() => useOs.getState().route.id);
installInput();
void installPerf();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
