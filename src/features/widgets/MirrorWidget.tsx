import { useOs } from '@/os/store';
import { launchFeature } from '@/os/device';
import { TextWidget } from './TextWidget';
import type { WidgetProps } from './types';
import { useSystemStatus } from './useSystemStatus';

/** The one thing to do on the phone: which name to pick. OK opens the stock ScreenCast (Wi‑Fi settings when offline). */
export function MirrorWidget(props: WidgetProps) {
  const deviceName = useOs((st) => st.profile.deviceName);
  const navigate = useOs((st) => st.navigate);
  const status = useSystemStatus();
  const online = status ? status.network.connected : true;

  const open = async () => {
    if (!online) {
      navigate('wifi');
      return;
    }
    if (!(await launchFeature('screencast'))) navigate('mirror');
  };

  return online ? (
    <TextWidget
      {...props}
      label="Mirror your iPhone"
      value={'Choose ' + deviceName}
      onSelect={() => void open()}
      aria-label={`Mirror your iPhone: in Screen Mirroring, choose ${deviceName}. OK opens ScreenCast`}
    />
  ) : (
    <TextWidget
      {...props}
      label="Wi‑Fi is off"
      value="Connect to mirror"
      onSelect={() => void open()}
      aria-label="Wi‑Fi is off. OK opens Wi‑Fi"
    />
  );
}
