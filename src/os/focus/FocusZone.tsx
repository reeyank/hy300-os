import { type CSSProperties, type ReactNode, type Ref, createElement } from 'react';

export interface FocusZoneProps {
  /** unique per screen, e.g. 'home-favorites' */
  id: string;
  /** re-entering the zone focuses the last focused item (default true) */
  restore?: boolean;
  /** directions focus may not leave the zone in, e.g. ['left','right'] for a carousel that should not wrap out */
  trap?: Array<'up' | 'down' | 'left' | 'right'>;
  /** make this element the scroll container: focus keeps the item visible along this axis */
  scroll?: 'x' | 'y' | 'both';
  /** px of breathing room kept around the focused item while scrolling (default 48) */
  scrollPad?: number;
  as?: 'div' | 'section' | 'nav' | 'ul' | 'header' | 'footer';
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
  'aria-label'?: string;
}

export function FocusZone({ id, restore = true, trap, scroll, scrollPad, as = 'div', className, style, children, ref, ...aria }: FocusZoneProps) {
  return createElement(
    as,
    {
      ref,
      className,
      style,
      'data-focus-zone': id,
      'data-zone-restore': restore ? '' : undefined,
      'data-zone-trap': trap?.join(' '),
      'data-scroll': scroll,
      'data-scroll-pad': scrollPad,
      ...aria,
    },
    children,
  );
}
