import s from '../calibrate.module.css';

const SIZES = [32, 24, 19, 15];
const CELLS = ['Horizontal lines', 'Vertical lines', 'Diagonal lines', '2 px checks', '1 px checks', '1 px dots'];
const CELL_LEFT = 200;
const CELL_STEP = 144;
const CELL_W = 120;
const CELL_TOP = 416;
const CELL_H = 84;

/** Focus & sharpness: readable sentences at four sizes, rings with a crosshair, fine detail cells and corner checks. */
export function FocusPattern() {
  return (
    <div className={s.pattern}>
      <div className={s.focusText}>
        {SIZES.map((size) => (
          <div key={size} className={s.sentenceRow} style={{ fontSize: size, lineHeight: 1.16 }}>
            <span className={s.sentence}>This sentence should be crisp</span>
            <span className={s.sizeTag}>{size} px</span>
          </div>
        ))}
      </div>

      <svg className={s.fullSvg} viewBox="0 0 1280 596" width={1280} height={596} aria-hidden>
        <defs>
          <pattern id="cal-fh" width="4" height="2" patternUnits="userSpaceOnUse">
            <rect width="4" height="1" className={s.fLamp} />
          </pattern>
          <pattern id="cal-fv" width="2" height="4" patternUnits="userSpaceOnUse">
            <rect width="1" height="4" className={s.fLamp} />
          </pattern>
          <pattern id="cal-fd" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="1.5" height="5" className={s.fLamp} />
          </pattern>
          <pattern id="cal-fc2" width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="2" height="2" className={s.fLamp} />
            <rect x="2" y="2" width="2" height="2" className={s.fLamp} />
          </pattern>
          <pattern id="cal-fc1" width="2" height="2" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
            <rect width="1" height="1" className={s.fLamp} />
            <rect x="1" y="1" width="1" height="1" className={s.fLamp} />
          </pattern>
          <pattern id="cal-fdot" width="4" height="4" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
            <rect width="1" height="1" className={s.fLamp} />
          </pattern>
        </defs>

        <g>
          <line x1="768" y1="206" x2="1112" y2="206" className={s.stLamp3} strokeWidth={1} />
          <line x1="940" y1="34" x2="940" y2="378" className={s.stLamp3} strokeWidth={1} />
          <line x1="865" y1="131" x2="1015" y2="281" className={s.stLamp3} strokeWidth={1} />
          <line x1="1015" y1="131" x2="865" y2="281" className={s.stLamp3} strokeWidth={1} />
          <circle cx="940" cy="206" r="150" className={s.stLamp} strokeWidth={2} />
          <circle cx="940" cy="206" r="126" className={s.stLamp3} strokeWidth={1} />
          <circle cx="940" cy="206" r="104" className={s.stLamp} strokeWidth={1.25} />
          <circle cx="940" cy="206" r="82" className={s.stLamp3} strokeWidth={1} />
          <circle cx="940" cy="206" r="60" className={s.stLamp} strokeWidth={1.25} />
          <circle cx="940" cy="206" r="38" className={s.stLamp3} strokeWidth={1} />
          <circle cx="940" cy="206" r="18" className={s.stLamp} strokeWidth={1.5} />
          <circle cx="940" cy="206" r="2.4" className={s.fLamp} />
        </g>

        <g shapeRendering="crispEdges">
          {CELLS.map((label, i) => {
            const x = CELL_LEFT + i * CELL_STEP;
            const fill =
              i === 0 ? 'url(#cal-fh)' : i === 1 ? 'url(#cal-fv)' : i === 2 ? 'url(#cal-fd)' : i === 3 ? 'url(#cal-fc2)' : i === 4 ? 'url(#cal-fc1)' : 'url(#cal-fdot)';
            return (
              <g key={label}>
                <rect x={x} y={CELL_TOP} width={CELL_W} height={CELL_H} fill={fill} />
                <text x={x + CELL_W / 2} y={CELL_TOP + CELL_H + 24} textAnchor="middle" className={s.svgLabel}>
                  {label}
                </text>
              </g>
            );
          })}
        </g>

        <g shapeRendering="crispEdges">
          {[
            [22, 22],
            [1170, 22],
            [22, 510],
            [1170, 510],
          ].map(([x, y]) => (
            <g key={x + '-' + y}>
              <rect x={x} y={y} width={40} height={64} fill="url(#cal-fc1)" />
              <rect x={x + 48} y={y} width={40} height={64} fill="url(#cal-fv)" />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
