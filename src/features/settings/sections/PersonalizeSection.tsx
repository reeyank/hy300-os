import { Cast, UserRound } from 'lucide-react';
import { useState } from 'react';
import { THEMES, THEME_ORDER } from '@/design/themes';
import { Focusable, FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { toast } from '@/ui';
import { Group, LinkRow, SectionHead } from '../controls';
import { ThemePreview } from '../ThemePreview';
import { TextEditSheet } from '../TextEditSheet';
import s from '../Settings.module.css';

export function PersonalizeSection() {
  const theme = useOs((st) => st.settings.theme);
  const setTheme = useOs((st) => st.setTheme);
  const profile = useOs((st) => st.profile);
  const setProfile = useOs((st) => st.setProfile);
  const [edit, setEdit] = useState<'name' | 'device' | null>(null);

  return (
    <>
      <SectionHead title="Personalize">The light this projector throws, and the names it uses.</SectionHead>

      <Group title="Theme">
        <FocusZone id="set-themes" className={s.themeRow} aria-label="Themes">
          {THEME_ORDER.map((id) => {
            const th = THEMES[id];
            const on = id === theme;
            return (
              <div key={id} className={s.themeCard}>
                <Focusable
                  focusId={'set-theme-' + id}
                  focusStyle="ring"
                  className={s.themeFrame}
                  onSelect={() => {
                    if (on) return;
                    setTheme(id);
                    toast(th.name + ' is on');
                  }}
                  aria-label={th.name}
                  aria-pressed={on}
                >
                  <ThemePreview themeId={id} width={236} />
                </Focusable>
                <span className={s.themeCardText}>
                  <span className={s.themeCardName}>{th.name}</span>
                  {on && <span className={s.inUse}>In use</span>}
                </span>
              </div>
            );
          })}
        </FocusZone>
      </Group>

      <Group title="Names">
        <LinkRow
          focusId="set-name"
          icon={UserRound}
          label="Your name"
          description="Home uses it once, in the greeting"
          value={profile.name}
          onSelect={() => setEdit('name')}
        />
        <LinkRow
          focusId="set-device-name"
          icon={Cast}
          label="Projector name"
          description="Shown on Home and in Mirror. The AirPlay name is set inside ScreenCast."
          value={profile.deviceName}
          onSelect={() => setEdit('device')}
        />
      </Group>

      <TextEditSheet
        open={edit === 'name'}
        title="What should we call you?"
        subtitle="Home uses it once, in the greeting."
        initial={profile.name}
        maxLength={20}
        onClose={() => setEdit(null)}
        onSave={(v) => {
          const prevDefault = `${profile.name}'s Projector`;
          setProfile({ name: v, initial: v.charAt(0).toUpperCase(), ...(profile.deviceName === prevDefault ? { deviceName: `${v}'s Projector` } : {}) });
          toast(`Hi, ${v}`);
        }}
      />
      <TextEditSheet
        open={edit === 'device'}
        title="Name this projector"
        subtitle="Pick one or type your own."
        initial={profile.deviceName}
        maxLength={28}
        suggestions={[`${profile.name}'s Projector`, `${profile.name}'s Cinema`, 'Living Room', 'Bedroom', 'Movie Night']}
        onClose={() => setEdit(null)}
        onSave={(v) => {
          setProfile({ deviceName: v });
          toast('Renamed to ' + v);
        }}
      />
    </>
  );
}
