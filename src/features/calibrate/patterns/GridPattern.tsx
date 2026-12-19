import s from '../calibrate.module.css';

const FX = 160;
const FY = 28;
const FW = 960;
const FH = 540;
const SX = FX + FW * 0.05;
const SY = FY + FH * 0.05;
const SW = FW * 0.9;
const SH = FH * 0.9;
const CX = FX + FW / 2;
const CY = FY + FH / 2;
const CORNERS: Array<[number, number]> = [
  [SX, SY],
  [SX + SW, SY],
  [SX, SY + SH],
  [SX + SW, SY + SH],
];

/** Alignment grid: a 16:9 frame, its 5% overscan safe box, center cross, thirds, corner circles and a squareness target. */
export function GridPattern() {
  return (
    <div className={s.pattern}>
      <svg className={s.fullSvg} viewBox="0 0 1280 596" width={1280} height={596} aria-hidden>
        <g>
          <line x1={FX + FW / 3} y1={FY} x2={FX + FW / 3} y2={FY + FH} className={s.stLamp3} strokeWidth={1} />
          <line x1={FX + (FW * 2) / 3} y1={FY} x2={FX + (FW * 2) / 3} y2={FY + FH} className={s.stLamp3} strokeWidth={1} />
          <line x1={FX} y1={FY + FH / 3} x2={FX + FW} y2={FY + FH / 3} className={s.stLamp3} strokeWidth={1} />
          <line x1={FX} y1={FY + (FH * 2) / 3} x2={FX + FW} y2={FY + (FH * 2) / 3} className={s.stLamp3} strokeWidth={1} />

          <line x1={FX} y1={CY} x2={FX + FW} y2={CY} className={s.stLamp2} strokeWidth={1.25} />
          <line x1={CX} y1={FY} x2={CX} y2={FY + FH} className={s.stLamp2} strokeWidth={1.25} />

          <rect x={FX} y={FY} width={FW} height={FH} className={s.stLamp} strokeWidth={2} />
          <rect x={SX} y={SY} width={SW} height={SH} className={s.stLamp2} strokeWidth={1.5} />

          {CORNERS.map(([x, y]) => (
            <circle key={x + '-' + y} cx={x} cy={y} r={26} className={s.stLamp} strokeWidth={1.75} />
          ))}

          <rect x={CX - 100} y={CY - 100} width={200} height={200} className={s.stLamp} strokeWidth={2} />
          <circle cx={CX} cy={CY} r={100} className={s.stLamp2} strokeWidth={1.5} />
        </g>
      </svg>

      <div className={s.gridTop}>
        <span className={s.gridChip}>May be cut off on the wall</span>
      </div>
      <div className={s.gridSafe}>
        <span className={s.gridChipSafe}>Safe area</span>
      </div>
      <div className={s.gridBottom}>
        <span className={s.gridChip}>Picture edge</span>
      </div>
      <p className={s.gridNoteLeft}>The safe box sits 5% inside each edge. Keep it fully on the wall.</p>
      <p className={s.gridNoteRight}>The circle should touch all four sides when the picture is square.</p>
    </div>
  );
}
