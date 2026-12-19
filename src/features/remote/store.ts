import { create } from 'zustand';

export type RemoteOverlay =
  | { key: number; kind: 'announce'; text: string; seconds: number }
  | { key: number; kind: 'photo'; url: string };

interface RemoteUiState {
  overlay: RemoteOverlay | null;
  /** full-stage "Connect with your phone" QR overlay, opened from Home / Quick settings / Settings → Remote */
  connectOpen: boolean;
  showAnnounce: (text: string, seconds?: number) => void;
  showPhoto: (url: string) => void;
  openConnect: (open?: boolean) => void;
  dismiss: () => void;
}

let nextKey = 1;

/**
 * Launcher-side state for things pushed from HY300 Remote (the phone page): a full-wall announcement or a photo.
 * One overlay at a time; the newest command replaces the previous one. openConnect(true) shows the big QR wall.
 */
export const useRemoteUi = create<RemoteUiState>((set) => ({
  overlay: null,
  connectOpen: false,
  showAnnounce: (text, seconds = 20) =>
    set({ overlay: { key: nextKey++, kind: 'announce', text, seconds: Math.max(4, Math.min(120, seconds)) }, connectOpen: false }),
  showPhoto: (url) => set({ overlay: { key: nextKey++, kind: 'photo', url }, connectOpen: false }),
  openConnect: (open = true) => set((st) => ({ connectOpen: open, overlay: open ? null : st.overlay })),
  dismiss: () => set({ overlay: null, connectOpen: false }),
}));
