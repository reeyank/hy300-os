import { native } from '@/os/bridge';
import { launchFeature } from '@/os/device';
import { useOs } from '@/os/store';
import { toast } from '@/ui';
import type { GuideId } from './guides';
import { FALLBACK_RECEIVER, type Receiver } from './useMirrorStatus';

/** Open the projector's own ScreenCast (AirPlay/Miracast/DLNA). Falls back to guidance when the firmware has none. */
export async function startScreenCast(onMissing?: (r: Receiver) => void): Promise<boolean> {
  const ok = await launchFeature('screencast');
  if (!ok) {
    toast('ScreenCast isn’t installed. Install a receiver app to mirror.');
    onMissing?.({ phase: 'missing' });
  }
  return ok;
}

/** Play Store page for a free receiver, then the store itself, then a hint. */
export async function getReceiver(): Promise<void> {
  if (await native.openUrl('market://details?id=' + FALLBACK_RECEIVER.pkg)) return;
  if (await launchFeature('play-store')) return;
  toast('Play Store isn’t available. Install ' + FALLBACK_RECEIVER.label + ' from a USB drive instead.');
}

export async function openWifi(): Promise<void> {
  useOs.getState().navigate('wifi');
}

/** Guide the hub should focus when you come back from it (so BACK lands on the card you opened). */
let returnTo: GuideId | null = null;
export function setReturnTo(id: GuideId | null) {
  returnTo = id;
}
export function takeReturnTo(): GuideId | null {
  const id = returnTo;
  returnTo = null;
  return id;
}
