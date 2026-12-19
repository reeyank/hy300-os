import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { Focusable, FocusZone } from '@/os/focus';
import s from './ui.module.css';

export interface DockItem {
  id: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}

export interface DockProps {
  items: DockItem[];
  activeId?: string;
  className?: string;
}

/** Quiet word navigation at the bottom right. Labels always show; the current route is lit, focus gets the lamp plate. */
export function Dock({ items, activeId, className }: DockProps) {
  return (
    <FocusZone id="dock" as="nav" className={clsx(s.dock, className)} aria-label="Main">
      {items.map((it) => {
        const active = it.id === activeId;
        return (
          <Focusable key={it.id} focusId={'dock-' + it.id} focusStyle="none" className={clsx(s.dockItem, active && s.dockActive)} onSelect={it.onSelect}>
            {it.label}
          </Focusable>
        );
      })}
    </FocusZone>
  );
}
