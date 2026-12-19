import type { JSX, SVGProps } from 'react';
import type { GuideId } from './guides';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      {children}
    </svg>
  );
}

export function IPhoneIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="6.5" y="2" width="11" height="20" rx="2.8" />
      <rect x="10" y="4.3" width="4" height="1.5" rx="0.75" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function MacIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4" y="4.5" width="16" height="11.5" rx="1.6" />
      <path d="M2 19.5h20" />
      <path d="M10.6 4.5h2.8v0.9a.5.5 0 0 1-.5.5h-1.8a.5.5 0 0 1-.5-.5z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function AndroidIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="6.5" y="2" width="11" height="20" rx="2.2" />
      <circle cx="12" cy="4.9" r="0.95" fill="currentColor" stroke="none" />
      <path d="M10.4 19.1h3.2" />
    </Svg>
  );
}

export function WindowsIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="2.5" y="3.5" width="19" height="13" rx="1.6" />
      <path d="M8.5 20.5h7M12 16.5v4" />
      <g fill="currentColor" stroke="none">
        <rect x="8.7" y="6.4" width="3" height="3" rx="0.35" />
        <rect x="12.3" y="6.4" width="3" height="3" rx="0.35" />
        <rect x="8.7" y="10" width="3" height="3" rx="0.35" />
        <rect x="12.3" y="10" width="3" height="3" rx="0.35" />
      </g>
    </Svg>
  );
}

/** Apple's "screen mirroring" glyph: two offset rounded rectangles. */
export function ScreenMirrorIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="2.5" y="4" width="14" height="10" rx="2" />
      <path d="M7.5 18h10a2 2 0 0 0 2-2V9" />
    </Svg>
  );
}

/** Windows logo (four panes). */
export function WinKeyIcon(p: IconProps) {
  return (
    <Svg {...p} strokeWidth={0}>
      <g fill="currentColor">
        <rect x="3" y="3" width="8.4" height="8.4" rx="0.8" />
        <rect x="12.6" y="3" width="8.4" height="8.4" rx="0.8" />
        <rect x="3" y="12.6" width="8.4" height="8.4" rx="0.8" />
        <rect x="12.6" y="12.6" width="8.4" height="8.4" rx="0.8" />
      </g>
    </Svg>
  );
}

/** macOS Control Center glyph (two toggles). */
export function ControlCenterIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3" y="5" width="18" height="6" rx="3" />
      <rect x="3" y="13" width="18" height="6" rx="3" />
      <circle cx="17.5" cy="8" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="6.5" cy="16" r="1.6" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export const SENDER_ICON: Record<GuideId, (p: IconProps) => JSX.Element> = {
  iphone: IPhoneIcon,
  mac: MacIcon,
  android: AndroidIcon,
  windows: WindowsIcon,
};
