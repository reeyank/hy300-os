import { Cast, Crop, FolderOpen, MonitorSmartphone, Scan, Target, Volume2, type LucideIcon } from 'lucide-react';
import { ListRow } from '@/ui';
import { FocusZone } from '@/os/focus';
import type { SystemFeatureId } from '@/os/device';
import { useOs } from '@/os/store';
import { Group, LinkRow, SectionHead } from '../controls';
import { openFeature, useFeatureTarget } from '../hooks';
import { goToSection } from '../nav';
import s from '../Settings.module.css';

const BIG: { id: SystemFeatureId; title: string; body: string; icon: LucideIcon }[] = [
  { id: 'projector-settings', title: 'Focus & keystone', body: 'Straighten the picture, flip it for a ceiling mount, or rotate it.', icon: Crop },
  { id: 'input-source', title: 'HDMI and USB', body: 'Switch to a console, laptop, or USB drive.', icon: MonitorSmartphone },
  { id: 'screencast', title: 'ScreenCast', body: 'Let an iPhone, Mac, or Android phone mirror to the wall.', icon: Cast },
];

function FeatureRow({ id, title, body, icon }: (typeof BIG)[number]) {
  const target = useFeatureTarget(id);
  return (
    <ListRow
      focusId={'set-proj-' + id}
      icon={icon}
      label={title}
      description={body}
      meta={target === undefined ? undefined : target ? 'Opens ' + target : 'Opens Android settings'}
      className={s.projRow}
      onSelect={() => void openFeature(id)}
    />
  );
}

export function ProjectorSection() {
  const navigate = useOs((st) => st.navigate);
  return (
    <>
      <SectionHead title="Projector">
        The projector's own controls. Each one opens the built-in app, so nothing you rely on goes away.
      </SectionHead>

      <FocusZone id="set-proj-built-ins" className={s.groupBody}>
        {BIG.map((f) => (
          <FeatureRow key={f.id} {...f} />
        ))}
      </FocusZone>

      <Group>
        <LinkRow
          focusId="set-proj-calibrate"
          icon={Target}
          label="Calibrate picture"
          description="Focus, sharpness, and alignment on one screen"
          onSelect={() => navigate('calibrate')}
        />
      </Group>

      <Group title="Getting a sharp, square picture">
        <div className={s.tips}>
          <div className={s.tip}>
            <span className={s.tipTitle}>Focus</span>
            <span className={s.tipBody}>Turn the wheel on the side of the projector until this sentence looks crisp.</span>
          </div>
          <div className={s.tip}>
            <span className={s.tipTitle}>Tilted picture</span>
            <span className={s.tipBody}>Up-down tilt is corrected automatically. For a sideways angle, use four-corner correction in Focus & keystone.</span>
          </div>
          <div className={s.tip}>
            <span className={s.tipTitle}>Edges cut off</span>
            <span className={s.tipBody}>Shrink the picture with Fit to wall below. It only resizes HY300 OS, not your movies.</span>
          </div>
        </div>
      </Group>

      <Group title="More">
        <LinkRow focusId="set-proj-fit" icon={Scan} label="Fit to wall" description="Shrink HY300 OS so no edge is cut off" onSelect={() => goToSection('display', 'set-overscan')} />
        <LinkRow focusId="set-proj-sound" icon={Volume2} label="Sound" description="Volume, test tone and audio output" onSelect={() => navigate('sound')} />
        <LinkRow focusId="set-proj-files" icon={FolderOpen} label="Files" description="Play videos and photos from a USB drive" onSelect={() => void openFeature('files')} />
      </Group>
    </>
  );
}
