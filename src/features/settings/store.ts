import { create } from 'zustand';

/** Seam-local UI state for settings (not persisted: it only survives route round-trips in one session). */
export type SectionId = 'personalize' | 'display' | 'home' | 'ambient' | 'projector' | 'network' | 'remote' | 'system';

export const SECTION_IDS: SectionId[] = ['personalize', 'display', 'home', 'ambient', 'projector', 'network', 'remote', 'system'];

export const isSection = (v: unknown): v is SectionId => SECTION_IDS.includes(v as SectionId);

interface SettingsUi {
  section: SectionId;
  /** last focused content item per section, so RIGHT from the rail lands where you left off */
  lastFocus: Partial<Record<SectionId, string>>;
  setSection: (s: SectionId) => void;
  rememberFocus: (s: SectionId, focusId: string) => void;
}

export const useSettingsUi = create<SettingsUi>((set) => ({
  section: 'personalize',
  lastFocus: {},
  setSection: (section) => set({ section }),
  rememberFocus: (section, focusId) => set((st) => ({ lastFocus: { ...st.lastFocus, [section]: focusId } })),
}));
