import { Bluetooth, Cast, Volume2, Wifi, WifiOff } from 'lucide-react';
import { useOs } from '@/os/store';
import { Fact, Group, LinkRow, SectionHead } from '../controls';
import { useSystemStatus } from '../hooks';
import { goToSection } from '../nav';
import s from '../Settings.module.css';

const SIGNAL = ['No signal', 'Weak', 'Fair', 'Good', 'Strong'];

export function NetworkSection() {
  const status = useSystemStatus();
  const navigate = useOs((st) => st.navigate);
  const deviceName = useOs((st) => st.profile.deviceName);
  const net = status?.network;
  const bt = status?.bluetooth;
  const online = !!net?.connected;
  const netName = !net ? 'Checking…' : !online ? 'Not connected' : net.type === 'ethernet' ? 'Ethernet' : (net.ssid ?? 'Connected');

  return (
    <>
      <SectionHead title="Network">Wi‑Fi for streaming and casting, Bluetooth for speakers and controllers.</SectionHead>

      <div className={s.statusPanel}>
        <div className={s.statusMain}>
          {online ? <Wifi size={28} strokeWidth={1.8} className={s.statusIconOk} aria-hidden /> : <WifiOff size={28} strokeWidth={1.8} className={s.statusIconOff} aria-hidden />}
          <div>
            <div className={s.statusTitle}>{netName}</div>
            <div className={s.statusSub}>
              {online ? `Phones on this network can cast to ${deviceName}.` : 'Connect to Wi‑Fi to stream and cast.'}
            </div>
          </div>
        </div>
        <div className={s.facts}>
          <Fact label="Signal" value={online && net?.signal != null ? SIGNAL[net.signal] : '–'} />
          <Fact label="IP address" value={net?.ip ?? '–'} />
          <Fact label="Bluetooth" value={!bt ? 'Unavailable' : !bt.enabled ? 'Off' : bt.connectedDevices ? `${bt.connectedDevices} connected` : 'On'} />
        </div>
      </div>

      <Group>
        <LinkRow focusId="set-net-wifi" icon={Wifi} label="Wi‑Fi networks" description="Join or forget a network" value={netName} onSelect={() => navigate('wifi')} />
        <LinkRow
          focusId="set-net-bt"
          icon={Bluetooth}
          label="Bluetooth devices"
          description="Pair speakers, headphones, keyboards and game controllers"
          value={bt ? (bt.enabled ? 'On' : 'Off') : 'Unknown'}
          onSelect={() => navigate('bluetooth')}
        />
        <LinkRow focusId="set-net-sound" icon={Volume2} label="Sound" description="Volume, test tone and audio output" onSelect={() => navigate('sound')} />
        <LinkRow focusId="set-net-name" icon={Cast} label="Projector name" value={deviceName} onSelect={() => goToSection('personalize', 'set-device-name')} />
      </Group>
    </>
  );
}
