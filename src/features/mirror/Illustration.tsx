import clsx from 'clsx';
import type { ComponentType, ReactNode } from 'react';
import { Airplay, Bluetooth, Cast, Check, Moon, Play, Plane, Sun, Wifi } from 'lucide-react';
import type { Guide, Scene } from './guides';
import { ControlCenterIcon, ScreenMirrorIcon, WinKeyIcon } from './icons';
import s from './mirror.module.css';

interface Props {
  guide: Guide;
  scene: Scene;
  device: string;
  wifi: string;
  /** only the sender device (hub hero) */
  senderOnly?: boolean;
}

/**
 * Pure CSS/SVG illustration of the current step: the sender device on the left, a signal flowing right,
 * and the projector wall on the right. No images, ~60 DOM nodes.
 */
export function Illustration({ guide, scene, device, wifi, senderOnly }: Props) {
  const live = scene === 'live';
  const CastIcon = guide.platform === 'ios' || guide.platform === 'macos' ? Airplay : Cast;
  return (
    <div className={clsx(s.illo, guide.sender === 'laptop' && s.illoLaptop)} data-platform={guide.platform}>
      <div key={scene} className={s.illoSender}>
        {guide.sender === 'phone' ? (
          <div className={clsx(s.phone, guide.platform === 'android' && s.phoneAndroid)}>
            <div className={s.phoneNotch} />
            <div className={s.phoneScreen}>
              <PhoneScene guide={guide} scene={scene} device={device} wifi={wifi} />
            </div>
          </div>
        ) : (
          <div className={s.laptop}>
            <div className={s.laptopScreen}>
              <LaptopScene guide={guide} scene={scene} device={device} wifi={wifi} />
            </div>
            <div className={s.laptopBase} />
          </div>
        )}
      </div>

      {!senderOnly && (
      <>
      <div className={clsx(s.flow, live && s.flowLive)} aria-hidden>
        <span />
        <span />
        <span />
      </div>

      <div className={clsx(s.wall, live && s.wallLive)}>
        <div className={s.wallScreen}>
          {live ? (
            <Content big />
          ) : (
            <div className={s.wallIdle}>
              <div className={s.wallBeacon}>
                <CastIcon size={20} strokeWidth={2} />
              </div>
            </div>
          )}
        </div>
        <div className={s.wallBeam} />
        <div className={s.projector}>
          <span />
        </div>
      </div>
      </>
      )}
    </div>
  );
}

/** The "mirrored" picture: a tiny poster-like composition shared by sender and wall. */
function Content({ big }: { big?: boolean }) {
  return (
    <div className={clsx(s.content, big && s.contentBig)}>
      <div className={s.contentSun} />
      <div className={s.contentHill} />
      <div className={s.contentPlay}>
        <Play size={big ? 18 : 12} strokeWidth={2.4} fill="currentColor" />
      </div>
    </div>
  );
}

function WifiList({ wifi, compact }: { wifi: string; compact?: boolean }) {
  return (
    <div className={clsx(s.mList, compact && s.mListCompact)}>
      {!compact && (
        <div className={s.mHead}>
          <span>Wi‑Fi</span>
          <span className={s.mSwitch} />
        </div>
      )}
      <div className={clsx(s.mRow, s.mRowHi)}>
        <Wifi size={15} strokeWidth={2.2} />
        <span className={s.mRowText}>{wifi}</span>
        <Check size={15} strokeWidth={2.6} className={s.mCheck} />
      </div>
      <div className={s.mRow}>
        <span className={s.mBar} style={{ width: '62%' }} />
      </div>
      <div className={s.mRow}>
        <span className={s.mBar} style={{ width: '44%' }} />
      </div>
    </div>
  );
}

type GlyphType = ComponentType<{ size?: number; strokeWidth?: number }>;

function Picker({ title, device, icon: Icon }: { title: string; device: string; icon: GlyphType }) {
  return (
    <div className={s.mList}>
      <div className={s.mTitle}>{title}</div>
      <div className={clsx(s.mRow, s.mRowHi, s.mRowTall)}>
        <Icon size={15} strokeWidth={2.2} />
        <span className={s.mRowText}>{device}</span>
      </div>
      <div className={s.mRow}>
        <span className={s.mSpinner} />
        <span className={s.mBar} style={{ width: '48%' }} />
      </div>
    </div>
  );
}

function Tap() {
  return <span className={s.tap} aria-hidden />;
}

function PhoneScene({ guide, scene, device, wifi }: Props) {
  const ios = guide.platform === 'ios';
  switch (scene) {
    case 'wifi':
      return <WifiList wifi={wifi} />;
    case 'control-center':
      return (
        <div className={s.cc}>
          <div className={clsx(s.ccTile, s.ccQuad)}>
            <i className={s.ccDotOn}><Plane size={11} strokeWidth={2.4} /></i>
            <i className={s.ccDotOn}><Wifi size={11} strokeWidth={2.4} /></i>
            <i className={s.ccDotOn}><Bluetooth size={11} strokeWidth={2.4} /></i>
            <i className={s.ccDot} />
          </div>
          <div className={clsx(s.ccTile, s.ccMusic)} />
          <div className={clsx(s.ccTile, s.ccRound)}>
            <Moon size={13} strokeWidth={2.2} />
          </div>
          <div className={clsx(s.ccTile, s.ccRound)} />
          <div className={clsx(s.ccTile, s.ccWide, s.ccHi)}>
            <ScreenMirrorIcon size={16} strokeWidth={2.2} />
            <Tap />
          </div>
          <div className={clsx(s.ccTile, s.ccSlider)}>
            <Sun size={12} strokeWidth={2.4} />
          </div>
          <div className={clsx(s.ccTile, s.ccSlider)} />
        </div>
      );
    case 'quick-settings':
      return (
        <div className={s.qs}>
          <div className={s.qsBright} />
          <div className={clsx(s.qsTile, s.qsOn)}>
            <Wifi size={13} strokeWidth={2.4} />
          </div>
          <div className={clsx(s.qsTile, s.qsOn)}>
            <Bluetooth size={13} strokeWidth={2.4} />
          </div>
          <div className={s.qsTile} />
          <div className={s.qsTile} />
          <div className={clsx(s.qsTile, s.qsWide, s.qsHi)}>
            <Cast size={14} strokeWidth={2.2} />
            <span>Smart View</span>
            <Tap />
          </div>
          <div className={s.qsTile} />
          <div className={s.qsTile} />
        </div>
      );
    case 'picker':
      return <Picker title={ios ? 'Screen Mirroring' : 'Smart View'} device={device} icon={ios ? ScreenMirrorIcon : Cast} />;
    case 'live':
    default:
      return (
        <div className={s.phoneLive}>
          <Content />
          {ios && <div className={s.codeRow}>{[0, 1, 2, 3].map((i) => <span key={i} />)}</div>}
        </div>
      );
  }
}

function LaptopScene({ guide, scene, device, wifi }: Props) {
  const mac = guide.platform === 'macos';
  const bar = mac ? (
    <div className={s.menubar}>
      <span className={s.menuApple} />
      <span className={s.mBar} style={{ width: 22 }} />
      <span className={s.mBar} style={{ width: 16 }} />
      <span className={s.menuGrow} />
      <span className={clsx(s.menuIcon, scene === 'wifi' && s.menuIconHi)}>
        <Wifi size={11} strokeWidth={2.6} />
      </span>
      <span className={clsx(s.menuIcon, (scene === 'control-center' || scene === 'picker') && s.menuIconHi)}>
        <ControlCenterIcon size={11} strokeWidth={2.4} />
      </span>
    </div>
  ) : (
    <div className={s.taskbar}>
      <span className={s.taskStart}>
        <WinKeyIcon size={11} />
      </span>
      <span className={s.mBar} style={{ width: 14 }} />
      <span className={s.mBar} style={{ width: 14 }} />
      <span className={s.menuGrow} />
      <span className={clsx(s.menuIcon, (scene === 'wifi' || scene === 'picker') && s.menuIconHi)}>
        <Wifi size={11} strokeWidth={2.6} />
      </span>
    </div>
  );

  let body: ReactNode = null;
  if (scene === 'wifi') body = <div className={clsx(s.pop, mac ? s.popTop : s.popBottom)}><WifiList wifi={wifi} compact /></div>;
  else if (scene === 'control-center')
    body = (
      <div className={clsx(s.pop, s.popTop)}>
        <div className={s.macCc}>
          <div className={clsx(s.ccTile, s.macCcBlock)} />
          <div className={clsx(s.ccTile, s.macCcBlock)} />
          <div className={clsx(s.ccTile, s.ccHi, s.macCcMirror)}>
            <ScreenMirrorIcon size={14} strokeWidth={2.2} />
            <span>Mirroring</span>
            <Tap />
          </div>
        </div>
      </div>
    );
  else if (scene === 'picker')
    body = (
      <div className={clsx(s.pop, mac ? s.popTop : s.popSide)}>
        <Picker title={mac ? 'Screen Mirroring' : 'Cast'} device={device} icon={mac ? (ScreenMirrorIcon) : Cast} />
      </div>
    );
  else if (scene === 'keys')
    body = (
      <div className={s.keys}>
        <span className={s.key}>
          <WinKeyIcon size={20} />
        </span>
        <span className={s.keyPlus}>+</span>
        <span className={s.key}>K</span>
      </div>
    );
  else if (scene === 'live') body = <Content />;

  return (
    <div className={clsx(s.desk, scene === 'live' && s.deskLive)}>
      {scene !== 'live' && mac && bar}
      <div className={s.deskBody}>{body}</div>
      {scene !== 'live' && !mac && bar}
    </div>
  );
}
