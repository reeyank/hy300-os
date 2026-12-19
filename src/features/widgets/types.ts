import type { ComponentType } from 'react';

export type WidgetSize = 'sm' | 'md' | 'lg';

export interface WidgetProps {
  /** focusId to put on the widget's root Focusable (widgets are focus targets on Home) */
  focusId: string;
  size: WidgetSize;
  /** optional: mark the widget's primary target as the screen's autoFocus */
  autoFocus?: boolean;
  /** optional: explicit D-pad neighbours for the widget's root target */
  nav?: Partial<Record<'up' | 'down' | 'left' | 'right', string>>;
}

export interface WidgetDef {
  id: string;
  name: string;
  description: string;
  /** text size of the value: sm 24 px, md 26 px, lg 28 px; width follows the slot */
  size: WidgetSize;
  component: ComponentType<WidgetProps>;
  /** must work fully offline; widgets needing network show a graceful offline state */
  needsNetwork?: boolean;
  /** repeats something the home plane already shows (the clock), so home slots skip it */
  hiddenOnHome?: boolean;
}
