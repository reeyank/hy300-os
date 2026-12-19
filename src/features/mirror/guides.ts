/** Sender guides for the mirroring hub. Copy is short and warm; {device} and {wifi} are filled in at render time. */
export type GuideId = 'iphone' | 'mac' | 'android' | 'windows';
export type SenderKind = 'phone' | 'laptop';

/** What the illustration shows on the sender device for a step. */
export type Scene = 'wifi' | 'control-center' | 'quick-settings' | 'picker' | 'keys' | 'live';

export interface GuideStep {
  title: string;
  detail: string;
  scene: Scene;
}

export interface Guide {
  id: GuideId;
  /** tab / card label */
  label: string;
  /** what the platform calls it */
  protocol: string;
  /** one-line how-to on the hub list */
  hint: string;
  /** sentence under the guide title */
  lede: string;
  /** "Mirror your <em>…</em>" */
  noun: string;
  sender: SenderKind;
  /** platform flavour for the illustration chrome */
  platform: 'ios' | 'macos' | 'android' | 'windows';
  steps: GuideStep[];
  tip: string;
  /** official help page encoded in the QR (opened on the phone, never fetched by the projector) */
  help?: { url: string; label: string };
}

export const GUIDE_ORDER: GuideId[] = ['iphone', 'mac', 'android', 'windows'];

export const GUIDES: Record<GuideId, Guide> = {
  iphone: {
    id: 'iphone',
    label: 'iPhone & iPad',
    protocol: 'AirPlay',
    hint: 'Control Center, then Screen Mirroring',
    lede: 'Uses AirPlay, which is built into every iPhone and iPad.',
    noun: 'iPhone',
    sender: 'phone',
    platform: 'ios',
    steps: [
      { title: 'Join the same Wi‑Fi', detail: 'Connect your iPhone or iPad to {wifi}.', scene: 'wifi' },
      { title: 'Open Control Center', detail: 'Swipe down from the top‑right corner of the screen.', scene: 'control-center' },
      { title: 'Tap Screen Mirroring', detail: 'Choose {device}. It may show as HY300PRO and a number.', scene: 'picker' },
      { title: 'Enter the code if asked', detail: 'Type the code from the projector. You’re live.', scene: 'live' },
    ],
    tip: 'Watching a video? Tap AirPlay inside the app instead for a sharper picture while your phone stays free.',
    help: { url: 'https://support.apple.com/en-us/102661', label: 'Apple’s AirPlay guide' },
  },
  mac: {
    id: 'mac',
    label: 'Mac',
    protocol: 'AirPlay',
    hint: 'Control Center in the menu bar',
    lede: 'Uses AirPlay. Mirror your whole screen or use the projector as a second display.',
    noun: 'Mac',
    sender: 'laptop',
    platform: 'macos',
    steps: [
      { title: 'Join the same Wi‑Fi', detail: 'Connect your Mac to {wifi}.', scene: 'wifi' },
      { title: 'Open Control Center', detail: 'Click the Control Center icon in the menu bar.', scene: 'control-center' },
      { title: 'Click Screen Mirroring', detail: 'Choose {device}. It may show as HY300PRO and a number.', scene: 'picker' },
      { title: 'Mirror or extend', detail: 'Mirror your display, or use the projector as a second screen.', scene: 'live' },
    ],
    tip: 'Playing a video in Safari or the TV app? Click the AirPlay button in the player to send just the video.',
    help: { url: 'https://support.apple.com/guide/mac-help/mchld7e543a0/mac', label: 'Apple’s Mac AirPlay guide' },
  },
  android: {
    id: 'android',
    label: 'Android',
    protocol: 'Smart View or Cast',
    hint: 'Quick Settings, then Smart View or Cast',
    lede: 'Most Android phones mirror with Miracast. Samsung calls it Smart View.',
    noun: 'Android phone',
    sender: 'phone',
    platform: 'android',
    steps: [
      { title: 'Join the same Wi‑Fi', detail: 'Connect your phone or tablet to {wifi}.', scene: 'wifi' },
      { title: 'Open Quick Settings', detail: 'Swipe down twice from the top of the screen.', scene: 'quick-settings' },
      { title: 'Tap Smart View or Cast', detail: 'Also called Screen Cast or Wireless projection. Pick {device}.', scene: 'picker' },
      { title: 'Tap Start now', detail: 'Allow the prompt and your screen jumps to the wall.', scene: 'live' },
    ],
    tip: 'Pixel phones skip Miracast. Scan the code on the ScreenCast screen to get its sender app.',
  },
  windows: {
    id: 'windows',
    label: 'Windows PC',
    protocol: 'Miracast',
    hint: 'Press Win + K',
    lede: 'Windows mirrors with Miracast, which is built into Windows 10 and 11.',
    noun: 'PC',
    sender: 'laptop',
    platform: 'windows',
    steps: [
      { title: 'Join the same Wi‑Fi', detail: 'Connect your PC to {wifi}.', scene: 'wifi' },
      { title: 'Press Win + K', detail: 'Opens the Cast panel. On Windows 10 it’s called Connect.', scene: 'keys' },
      { title: 'Pick the projector', detail: 'Choose {device}. It can take a few seconds to appear.', scene: 'picker' },
      { title: 'Choose a mode', detail: 'Press Win + P to switch between Duplicate and Extend.', scene: 'live' },
    ],
    tip: 'Needs a Miracast‑ready PC. Most laptops from the last few years are.',
    help: {
      url: 'https://support.microsoft.com/en-us/windows/hardware/display-graphics/screen-mirroring-and-projecting-to-your-pc-or-wireless-display',
      label: 'Microsoft’s projecting guide',
    },
  },
};

export function isGuideId(v: string | undefined): v is GuideId {
  return !!v && (GUIDE_ORDER as string[]).includes(v);
}

export function fill(text: string, vars: { device: string; wifi: string }): string {
  return text.replace('{device}', vars.device).replace('{wifi}', vars.wifi);
}
