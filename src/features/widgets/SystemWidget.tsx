import { useOs } from '@/os/store';
import { TextWidget } from './TextWidget';
import type { WidgetProps } from './types';
import { formatBytes, useSystemStatus } from './useSystemStatus';

/**
 * Free storage, the fact that decides what fits on an 8 GB projector. Switches to memory when the 1 GB of RAM is
 * what's tight (that is when everything feels slow). OK opens System settings.
 */
export function SystemWidget(props: WidgetProps) {
  const status = useSystemStatus();
  const navigate = useOs((st) => st.navigate);
  const mem = status?.memory;
  const disk = status?.storage;
  const memTight = !!mem && mem.totalBytes > 0 && (mem.lowMemory || mem.availBytes / mem.totalBytes < 0.12);
  const diskTight = !!disk && disk.totalBytes > 0 && disk.freeBytes / disk.totalBytes < 0.1;

  const label = memTight ? 'Memory is low' : diskTight ? 'Storage is low' : 'Storage';
  const value = !status ? 'Checking' : memTight ? formatBytes(mem.availBytes) + ' free' : disk ? formatBytes(disk.freeBytes) + ' free' : 'Unknown';

  return <TextWidget {...props} label={label} value={value} onSelect={() => navigate('settings', { section: 'system' })} aria-label={`${label}: ${value}. OK opens System settings`} />;
}
