import clsx from 'clsx';
import { Cpu, House, MonitorCog, MoonStar, Palette, Projector, Smartphone, Wifi, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType, type FocusEvent, type KeyboardEvent } from 'react';
import { FocusZone, focusById, focusFirst } from '@/os/focus';
import { ListRow } from '@/ui';
import { useBackHandler } from '@/os/back';
import { useOs } from '@/os/store';
import { isSection, useSettingsUi, type SectionId } from './store';
import { navId } from './nav';
import { PersonalizeSection } from './sections/PersonalizeSection';
import { DisplaySection } from './sections/DisplaySection';
import { HomeSection } from './sections/HomeSection';
import { AmbientSection } from './sections/AmbientSection';
import { ProjectorSection } from './sections/ProjectorSection';
import { NetworkSection } from './sections/NetworkSection';
import { RemoteSection } from './sections/RemoteSection';
import { SystemSection } from './sections/SystemSection';
import s from './Settings.module.css';

interface SectionMeta {
  id: SectionId;
  label: string;
  icon: LucideIcon;
  Body: ComponentType;
}

const SECTIONS: SectionMeta[] = [
  { id: 'personalize', label: 'Personalize', icon: Palette, Body: PersonalizeSection },
  { id: 'display', label: 'Display', icon: MonitorCog, Body: DisplaySection },
  { id: 'home', label: 'Home', icon: House, Body: HomeSection },
  { id: 'ambient', label: 'Ambient', icon: MoonStar, Body: AmbientSection },
  { id: 'projector', label: 'Projector', icon: Projector, Body: ProjectorSection },
  { id: 'network', label: 'Network', icon: Wifi, Body: NetworkSection },
  { id: 'remote', label: 'Remote', icon: Smartphone, Body: RemoteSection },
  { id: 'system', label: 'System', icon: Cpu, Body: SystemSection },
];

export default function SettingsScreen() {
  const param = useOs((st) => st.route.params.section);
  // Deep links (#/settings?section=display, search results) pick the section before first paint.
  useState(() => {
    if (isSection(param)) useSettingsUi.setState({ section: param });
    return 0;
  });
  const section = useSettingsUi((st) => st.section);
  const setSection = useSettingsUi((st) => st.setSection);
  const rememberFocus = useSettingsUi((st) => st.rememberFocus);
  const paneRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isSection(param)) return;
    const p = useOs.getState().route.params;
    // Deep links that open a sheet on mount (Advanced / About details) let the sheet take focus.
    if (p.advanced === '1' || p.details === '1') return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() =>
      (r2 = requestAnimationFrame(() => {
        // Returning from a sub-route restores the content row; only focus the rail on a fresh deep link.
        const active = document.activeElement as HTMLElement | null;
        if (active && active.hasAttribute('data-focusable') && active.getAttribute('data-focus-id') !== navId(param)) return;
        focusById(navId(param));
      })),
    );
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [param]);

  const inPane = () => !!paneRef.current?.contains(document.activeElement);

  const enterPane = () => {
    const last = useSettingsUi.getState().lastFocus[useSettingsUi.getState().section];
    if (last && focusById(last)) return;
    if (paneRef.current) focusFirst(paneRef.current);
  };

  // BACK inside a section returns to the section list; BACK on the list leaves settings.
  useBackHandler(() => {
    // Sheets opened inside a section (Advanced, About details) own BACK while they are mounted.
    if (document.querySelector('[data-focus-scope]')) return false;
    if (!inPane()) return false;
    focusById(navId(useSettingsUi.getState().section));
    return true;
  });

  const onRailKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowRight' && (e.target as HTMLElement).closest('[data-rail-item]')) {
      e.preventDefault();
      enterPane();
    }
  };

  const onPaneFocus = (e: FocusEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    const id = el.getAttribute('data-focus-id');
    if (id && paneRef.current?.contains(el)) rememberFocus(section, id);
  };

  const active = SECTIONS.find((x) => x.id === section) ?? SECTIONS[0];
  const Body = active.Body;

  return (
    <div className={s.screen}>
      <div className={s.railWrap} onKeyDown={onRailKey}>
        <h1 className={s.railTitle}>Settings</h1>
        <FocusZone id="settings-rail" as="nav" className={s.rail} aria-label="Settings sections">
          {SECTIONS.map((sec) => {
            const on = sec.id === section;
            return (
              <div key={sec.id} data-rail-item="" className={s.railSlot}>
                <ListRow
                  focusId={navId(sec.id)}
                  autoFocus={on}
                  icon={sec.icon}
                  label={sec.label}
                  className={clsx(s.railItem, on && s.railOn)}
                  onFocus={() => setSection(sec.id)}
                  onSelect={() => {
                    setSection(sec.id);
                    requestAnimationFrame(enterPane);
                  }}
                />
              </div>
            );
          })}
        </FocusZone>
      </div>

      <div className={s.paneWrap} onFocus={onPaneFocus}>
        <FocusZone key={section} id={'settings-pane-' + section} scroll="y" scrollPad={72} className={s.pane} ref={paneRef} aria-label={active.label}>
          <div className={s.paneInner}>
            <Body />
          </div>
        </FocusZone>
      </div>
    </div>
  );
}
