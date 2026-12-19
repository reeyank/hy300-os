import { useRef, useState } from 'react';
import clsx from 'clsx';
import { ProjectorPlane } from './ProjectorPlane';
import { AppList } from './AppList';
import s from './Home.module.css';

/** The lamp warms up once per app start, not on every return to home. */
let warmed = false;

/**
 * Home, art direction v2 ("Throw"): the projector's Signal plane on the left (time, status, controls) and the
 * favorites list on the black wall to the right. LEFT and RIGHT cross between them and land where you last were on that side.
 */
export default function HomeScreen() {
  const [warm] = useState(() => {
    const first = !warmed;
    warmed = true;
    return first;
  });
  const lastList = useRef<string | undefined>(undefined);
  const lastControl = useRef('ctl-screencast');
  const [leftTo, setLeftTo] = useState('ctl-screencast');
  const [rightTo, setRightTo] = useState<string | undefined>(undefined);

  return (
    <div className={clsx(s.home, warm && s.warm)}>
      <ProjectorPlane
        rightTo={rightTo}
        onFocusIn={(id) => {
          if (id.startsWith('ctl-')) lastControl.current = id;
          setRightTo(lastList.current);
        }}
      />
      <AppList
        leftTo={leftTo}
        onFocusIn={(id) => {
          lastList.current = id;
          setLeftTo(lastControl.current);
        }}
      />
    </div>
  );
}
