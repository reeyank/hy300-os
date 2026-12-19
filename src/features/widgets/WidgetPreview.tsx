import { Clock, Plane } from '@/ui';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { formatDate, useNow } from '@/os/time';
import { WIDGETS, WIDGET_ORDER, WidgetHost } from './registry';
import s from './widgets.module.css';

/**
 * A stand-in for the home plane, for checking widgets in place (Settings previews and verify screenshots):
 * `w` is the widget in the plane slot (default: the first enabled one home would show), the rest sit on black
 * to the right. `focus` = 1 puts the lamp plate on the slot widget.
 */
export function WidgetPreview({ w, focus }: { w?: string; focus?: string }) {
  const now = useNow();
  const deviceName = useOs((st) => st.profile.deviceName);
  const enabled = useOs((st) => st.widgets.enabled);
  const slot = w && WIDGETS[w] ? w : (enabled.find((id) => WIDGETS[id] && !WIDGETS[id].hiddenOnHome) ?? 'mirror-status');
  const rest = WIDGET_ORDER.filter((id) => id !== slot);

  return (
    <div className={s.preview}>
      <Plane as="section" className={s.previewPlane}>
        <div className={s.previewHead}>{deviceName}</div>
        <Clock size="display" className={s.previewClock} />
        <div className={s.previewDate}>{formatDate(now)}</div>
        <FocusZone id="preview-widgets" className={s.previewSlot}>
          <WidgetHost id={slot} focusId={'widget-' + slot} autoFocus={focus === '1'} />
        </FocusZone>
      </Plane>
      <div className={s.previewRest}>
        <div className={s.previewNote}>The other widgets, on black</div>
        <FocusZone id="preview-rest" className={s.previewSlot}>
          {rest.map((id) => (
            <WidgetHost key={id} id={id} focusId={'preview-' + id} />
          ))}
        </FocusZone>
      </div>
    </div>
  );
}
