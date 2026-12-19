import { focusById } from '@/os/focus';
import { useSettingsUi, type SectionId } from './store';

export const navId = (id: SectionId) => 'settings-nav-' + id;

/** Jump to a section from inside settings (e.g. Projector → Display fit) and land on `focusId`. */
export function goToSection(id: SectionId, focusId?: string) {
  useSettingsUi.getState().setSection(id);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!focusId || !focusById(focusId)) focusById(navId(id));
    }),
  );
}
