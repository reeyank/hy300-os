import { useOs } from '@/os/store';
import { formatDate, formatTime, useNow } from '@/os/time';
import { TextWidget } from './TextWidget';
import type { WidgetProps } from './types';

/** The date and time in words. Home hides it (the plane already shows both). OK starts the ambient clock. */
export function ClockWidget(props: WidgetProps) {
  const now = useNow();
  const h24 = useOs((st) => st.settings.clock24h);
  const navigate = useOs((st) => st.navigate);
  const { time, meridiem } = formatTime(now, h24);
  const date = formatDate(now);
  const full = time + (meridiem ? ' ' + meridiem : '');

  return (
    <TextWidget
      {...props}
      label={props.size === 'sm' ? date.split(',')[0] : date}
      value={full}
      onSelect={() => navigate('ambient', { style: 'clock' })}
      aria-label={`${date}, ${full}. Start the ambient clock`}
    />
  );
}
