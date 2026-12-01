import { useEffect, useRef, useState } from 'react';

export interface Pt {
  x: number;
  y: number;
}

/** Minimal responsive SVG line chart with optional vertical event markers. */
export function LineChart({
  points,
  markers = [],
  height = 180,
  format = (v: number) => String(Math.round(v)),
  color = 'var(--accent)'
}: {
  points: Pt[];
  markers?: { x: number; label: string }[];
  height?: number;
  format?: (v: number) => string;
  color?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.max(200, e[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  if (points.length === 0) return <div ref={ref} className="empty small">No data yet</div>;
  const padL = 40;
  const padR = 10;
  const padT = 12;
  const padB = 24;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  if (x0 === x1) {
    x0 -= 86400000;
    x1 += 86400000;
  }
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.12 || Math.max(1, y1 * 0.05);
  y0 -= pad;
  y1 += pad;
  const sx = (x: number) => padL + ((x - x0) / (x1 - x0)) * (w - padL - padR);
  const sy = (y: number) => padT + (1 - (y - y0) / (y1 - y0)) * (height - padT - padB);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const ticks = [y0 + pad, (y0 + y1) / 2, y1 - pad];
  const dateLabel = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const hp = hover !== null ? points[hover] : null;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg
        className="chart"
        width={w}
        height={height}
        onPointerMove={(e) => {
          const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const x = e.clientX - rect.left;
          let best = 0;
          points.forEach((p, i) => {
            if (Math.abs(sx(p.x) - x) < Math.abs(sx(points[best].x) - x)) best = i;
          });
          setHover(best);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={w - padR} y1={sy(t)} y2={sy(t)} stroke="var(--border)" strokeDasharray="3 4" />
            <text x={padL - 6} y={sy(t) + 4} textAnchor="end">
              {format(t)}
            </text>
          </g>
        ))}
        {markers
          .filter((m) => m.x >= x0 && m.x <= x1)
          .map((m, i) => (
            <g key={'m' + i}>
              <line x1={sx(m.x)} x2={sx(m.x)} y1={padT} y2={height - padB} stroke="var(--info)" strokeWidth="1.5" strokeDasharray="2 3" />
            </g>
          ))}
        <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={hover === i ? 5 : 3} fill={color} />
        ))}
        <text x={padL} y={height - 6}>
          {dateLabel(x0)}
        </text>
        <text x={w - padR} y={height - 6} textAnchor="end">
          {dateLabel(x1)}
        </text>
      </svg>
      {hp && (
        <div className="pill" style={{ position: 'absolute', top: 0, right: 0 }}>
          {dateLabel(hp.x)}: {format(hp.y)}
        </div>
      )}
      {markers.length > 0 && (
        <div className="tiny faint" style={{ marginTop: 4 }}>
          <span style={{ color: 'var(--info)' }}>┆</span> program change
        </div>
      )}
    </div>
  );
}
