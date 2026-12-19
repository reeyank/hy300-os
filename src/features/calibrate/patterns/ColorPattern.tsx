import s from '../calibrate.module.css';

const PRIMARIES: Array<[string, string]> = [
  ['Red', '#ff0000'],
  ['Green', '#00ff00'],
  ['Blue', '#0000ff'],
  ['Cyan', '#00ffff'],
  ['Magenta', '#ff00ff'],
  ['Yellow', '#ffff00'],
  ['White', '#ffffff'],
];

const WARMS: Array<[string, string]> = [
  ['Light skin', '#f1c27d'],
  ['Medium skin', '#c68642'],
  ['Deep skin', '#8d5524'],
  ['Warm white', '#ffd6a5'],
  ['Neutral gray', '#808080'],
];

/** Color bars: flat R G B C M Y W bars plus skin, warm and neutral-gray reference patches. */
export function ColorPattern() {
  return (
    <div className={s.colour}>
      <div className={s.rowHead}>Primaries and secondaries</div>
      <div className={s.primaryRows}>
        {PRIMARIES.map(([name, hex]) => (
          <div key={name} className={s.swatchCol}>
            <div className={s.primaryBar} style={{ backgroundColor: hex }} />
            <div className={s.primaryLabel}>{name}</div>
          </div>
        ))}
      </div>

      <div className={s.rowGap} />

      <div className={s.rowHead}>Skin and warm tones</div>
      <div className={s.warmRows}>
        {WARMS.map(([name, hex]) => (
          <div key={name} className={s.swatchCol}>
            <div className={s.warmSwatch} style={{ backgroundColor: hex }} />
            <div className={s.primaryLabel}>{name}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
