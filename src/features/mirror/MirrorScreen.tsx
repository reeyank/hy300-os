import { useOs } from '@/os/store';
import { isGuideId } from './guides';
import { Hub } from './Hub';
import { GuideView } from './GuideView';
import { useMirrorStatus } from './useMirrorStatus';

/**
 * Mirroring hub (route `mirror`). `?guide=iphone|mac|android|windows` opens a step-by-step sender guide.
 * Browser preview only: `?sim=missing|offline|checking` forces a receiver/network state for screenshots.
 */
export default function MirrorScreen() {
  const params = useOs((s) => s.route.params);
  const status = useMirrorStatus(params.sim);
  const guide = isGuideId(params.guide) ? params.guide : null;
  return guide ? <GuideView id={guide} status={status} sim={params.sim} /> : <Hub status={status} sim={params.sim} />;
}
