import type { AudioOutputType, BtDeviceKind, WifiSecurity } from '@/os/bridge';

export const dash = '–';

export function formatBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return dash;
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + ' GB';
  if (n >= 1e6) return Math.round(n / 1048576) + ' MB';
  if (n >= 1e3) return Math.round(n / 1024) + ' KB';
  return Math.round(n) + ' B';
}

export function signalWord(level: number | null | undefined): string {
  if (level == null || !Number.isFinite(level)) return dash;
  const i = Math.max(0, Math.min(4, Math.round(level)));
  return ['No signal', 'Weak', 'Fair', 'Good', 'Strong'][i];
}

export function securityWord(security: WifiSecurity | null | undefined): string {
  switch (security) {
    case 'open':
      return 'Open';
    case 'wep':
      return 'WEP';
    case 'wpa':
      return 'WPA';
    case 'wpa2':
      return 'WPA2';
    case 'wpa3':
      return 'WPA3';
    case 'wpa2/wpa3':
      return 'WPA2/WPA3';
    default:
      return 'Unknown';
  }
}

export function outputWords(type: AudioOutputType): string {
  switch (type) {
    case 'builtin_speaker':
      return 'Built-in speaker';
    case 'hdmi':
      return 'HDMI audio';
    case 'bluetooth':
      return 'Bluetooth audio';
    case 'usb':
      return 'USB audio';
    case 'line':
      return 'Line out';
    case 'ble_speaker':
      return 'Bluetooth speaker';
    default:
      return 'Audio output';
  }
}

export function outputDescriptor(type: AudioOutputType): string {
  switch (type) {
    case 'builtin_speaker':
      return 'Built-in speaker on this projector.';
    case 'hdmi':
      return 'HDMI or ARC audio from the HDMI port.';
    case 'bluetooth':
      return 'Bluetooth audio';
    case 'usb':
      return 'USB audio';
    case 'line':
      return 'Line out';
    case 'ble_speaker':
      return 'Bluetooth speaker';
    default:
      return 'Audio output';
  }
}

export function kindWord(kind: BtDeviceKind): string {
  switch (kind) {
    case 'speaker':
      return 'Speaker';
    case 'headphones':
      return 'Headphones';
    case 'phone':
      return 'Phone';
    case 'computer':
      return 'Computer';
    case 'tv':
      return 'TV';
    case 'controller':
      return 'Controller';
    case 'remote':
      return 'Remote';
    case 'keyboard':
      return 'Keyboard';
    case 'mouse':
      return 'Mouse';
    case 'car':
      return 'Car';
    case 'wearable':
      return 'Wearable';
    default:
      return 'Device';
  }
}

export function uptimeWords(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return dash;
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min`;
  return `${totalSec} s`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dateWords(at: number | null | undefined): string {
  if (at == null || !Number.isFinite(at) || at <= 0) return dash;
  const d = new Date(at);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
