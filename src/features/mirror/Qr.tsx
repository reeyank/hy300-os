import { useMemo } from 'react';
import { encode } from 'uqr';

/** Offline QR code: encoded locally with uqr and drawn as one SVG path (one DOM node, crisp at any scale). */
export function Qr({ value, size = 112, className }: { value: string; size?: number; className?: string }) {
  const { d, n } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 1 });
    let path = '';
    qr.data.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (!row[x]) {
          x++;
          continue;
        }
        const start = x;
        while (x < row.length && row[x]) x++;
        path += 'M' + start + ' ' + y + 'h' + (x - start) + 'v1h' + (start - x) + 'z';
      }
    });
    return { d: path, n: qr.size };
  }, [value]);
  return (
    <svg className={className} width={size} height={size} viewBox={'0 0 ' + n + ' ' + n} shapeRendering="crispEdges" role="img" aria-label="QR code">
      <rect width={n} height={n} style={{ fill: 'var(--lamp, #f0e9dd)' }} />
      <path d={d} style={{ fill: 'var(--wall, #000)' }} />
    </svg>
  );
}
