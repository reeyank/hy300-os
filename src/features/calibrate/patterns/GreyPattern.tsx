import s from '../calibrate.module.css';

const STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const NEAR = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20];

const grey = (pct: number) => {
  const v = Math.round((pct / 100) * 255);
  return `rgb(${v},${v},${v})`;
};

/** Greyscale steps: a full 10% staircase and a near-black 2% ramp to judge crushed blacks. */
export function GreyPattern() {
  return (
    <div className={s.colour}>
      <div className={s.rowHead}>Steps of 10%</div>
      <div className={s.rows}>
        {STEPS.map((pct) => (
          <div key={pct} className={s.swatchCol}>
            <div className={s.swatchMajor} style={{ backgroundColor: grey(pct) }} />
            <div className={s.pct}>{pct}%</div>
          </div>
        ))}
      </div>

      <div className={s.rowGap} />

      <div className={s.rowHead}>Near black, steps of 2%</div>
      <div className={s.rows}>
        {NEAR.map((pct) => (
          <div key={pct} className={s.swatchCol}>
            <div className={s.swatchMinor} style={{ backgroundColor: grey(pct) }} />
            <div className={s.pct}>{pct}%</div>
          </div>
        ))}
      </div>
    </div>
  );
}
