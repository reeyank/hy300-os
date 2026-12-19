import { Button, Sheet } from '@/ui';
import { dash, formatBytes, uptimeWords } from './format';
import { useSystemInfo } from './useSystem';
import s from './system.module.css';

/** Center sheet (600 px) with the full §3.6 system facts. Opened by Settings → System → About → All details. */
export function AboutDetailsSheet({ onClose }: { onClose: () => void }) {
  const info = useSystemInfo();
  const model = info ? [info.manufacturer, info.model].filter(Boolean).join(' ') || dash : dash;
  const android = info ? info.androidRelease + (info.sdkInt > 0 ? ` (SDK ${info.sdkInt})` : '') : dash;
  const screen = info
    ? `${info.displayWidth} × ${info.displayHeight}${info.densityDpi > 0 ? `, ${info.densityDpi} dpi` : ''}${info.refreshRate ? `, ${Math.round(info.refreshRate)} Hz` : ''}`
    : dash;
  const memory = info
    ? formatBytes(info.totalRamBytes) + (info.availRamBytes != null ? `, ${formatBytes(info.availRamBytes)} free` : '')
    : dash;
  const storage = info ? `${formatBytes(info.storageTotalBytes)} total, ${formatBytes(info.storageFreeBytes)} free` : dash;
  const hy300 = info ? info.hy300Version + (info.hy300VersionCode > 0 ? ` (${info.hy300VersionCode})` : '') : dash;

  const facts: { label: string; value: string; wide?: boolean; wrap?: boolean }[] = [
    { label: 'Model', value: model },
    { label: 'Hardware', value: info?.hardware || dash },
    { label: 'Android', value: android },
    { label: 'Security patch', value: info?.securityPatch || dash },
    { label: 'Build', value: info?.buildId || dash },
    { label: 'Kernel', value: info?.kernelVersion || dash },
    { label: 'ABI', value: info?.abi || dash },
    { label: 'Uptime', value: uptimeWords(info?.uptimeMs) },
    { label: 'HY300 OS', value: hy300 },
    { label: 'Bridge version', value: info ? String(info.bridgeVersion) : dash },
    { label: 'Screen', value: screen },
    { label: 'Memory', value: memory },
    { label: 'Storage', value: storage },
    ...(info?.wifiSsid ? [{ label: 'Wi‑Fi', value: info.wifiSsid }] : []),
    ...(info?.ip ? [{ label: 'IP address', value: info.ip }] : []),
    ...(info?.bluetoothName ? [{ label: 'Bluetooth name', value: info.bluetoothName }] : []),
    { label: 'Fingerprint', value: info?.fingerprint || dash, wide: true, wrap: true },
  ];

  return (
    <Sheet open onClose={onClose} placement="center" width={600} aria-label="About this projector">
      <div className={`${s.sheetBody} ${s.detailsBody}`}>
        <div>
          <h2 className={s.sheetTitle}>About this projector</h2>
          {!info && <p className={s.sheetSub}>Checking this projector...</p>}
        </div>
        <div className={`${s.factGrid} ${s.detailsGrid}`}>
          {facts.map((f) => (
            <div key={f.label} className={f.wide ? `${s.fact} ${s.factWide}` : s.fact}>
              <span className={s.factLabel}>{f.label}</span>
              <span className={f.wrap ? `${s.factValue} ${s.factWrap}` : s.factValue}>{f.value}</span>
            </div>
          ))}
        </div>
        <div className={s.sheetButtons}>
          <Button focusId="about-details-done" variant="primary" autoFocus onSelect={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
