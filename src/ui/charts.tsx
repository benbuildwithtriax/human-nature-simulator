import { useEffect, useMemo, useRef, useState } from 'react';

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.floor(e[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export interface Series<T> {
  key: keyof T & string;
  label: string;
  color: string;
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (max - min < 1e-9) return [min];
  const raw = (max - min) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/**
 * Time-series line chart: one shared y-axis, crosshair + tooltip on hover,
 * a legend whenever there is more than one series, and a table view of the same data.
 */
export function LineChart<T extends { day: number }>({
  rows,
  series,
  height = 190,
  domain,
  format = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-GB') : v.toFixed(Math.abs(v) < 10 ? 1 : 0)),
  unit = '',
}: {
  rows: T[];
  series: Series<T>[];
  height?: number;
  /** Fixed y-domain; otherwise fitted to the data. */
  domain?: [number, number];
  format?: (v: number) => string;
  unit?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const val = (r: T, k: string) => r[k as keyof T] as unknown as number;

  const M = { l: 40, r: 12, t: 8, b: 22 };
  const iw = Math.max(10, width - M.l - M.r);
  const ih = height - M.t - M.b;

  const { lo, hi } = useMemo(() => {
    if (domain) return { lo: domain[0], hi: domain[1] };
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of rows)
      for (const s of series) {
        const v = val(r, s.key);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    if (!Number.isFinite(lo)) return { lo: 0, hi: 1 };
    const pad = Math.max((hi - lo) * 0.12, Math.abs(hi) * 0.02, 0.5);
    return { lo: lo - pad < 0 && lo >= 0 ? 0 : lo - pad, hi: hi + pad };
  }, [rows, series, domain]);

  const n = rows.length;
  const x = (i: number) => M.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => M.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const stride = Math.max(1, Math.ceil(n / Math.max(60, iw / 2)));
  const path = (k: string) => {
    let d = '';
    for (let i = 0; i < n; i += stride) d += `${d ? 'L' : 'M'}${x(i).toFixed(1)},${y(val(rows[i], k)).toFixed(1)}`;
    if (n && (n - 1) % stride !== 0) d += `L${x(n - 1).toFixed(1)},${y(val(rows[n - 1], k)).toFixed(1)}`;
    return d;
  };

  const yt = niceTicks(lo, hi, 4);
  const xt = n > 1 ? [0, Math.floor((n - 1) / 2), n - 1] : n === 1 ? [0] : [];
  const at = hover !== null && hover < n ? hover : n - 1;
  const cur = rows[at];

  return (
    <div ref={ref} className="relative">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5 text-xs text-dim">
              <span className="h-0.5 w-3 rounded" style={{ background: s.color }} />
              {series.length > 1 && s.label}
              {cur && (
                <span className="num text-fg">
                  {format(val(cur, s.key))}
                  {unit}
                </span>
              )}
            </div>
          ))}
          {cur && <span className="num text-[11px] text-mute">{hover !== null ? `day ${cur.day}` : 'latest'}</span>}
        </div>
        <button type="button" onClick={() => setTable((t) => !t)} className="label transition-colors hover:!text-fg" aria-pressed={table}>
          {table ? 'Chart' : 'Table'}
        </button>
      </div>

      {table ? (
        <div className="overflow-y-auto rounded border border-line" style={{ height }}>
          <table className="num w-full text-xs">
            <thead className="sticky top-0 bg-raise text-dim">
              <tr>
                <th className="px-2 py-1 text-left font-normal">Day</th>
                {series.map((s) => (
                  <th key={s.key} className="px-2 py-1 text-right font-normal">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...rows]
                .reverse()
                .slice(0, 400)
                .map((r) => (
                  <tr key={r.day} className="border-t border-line">
                    <td className="px-2 py-0.5 text-mute">{r.day}</td>
                    {series.map((s) => (
                      <td key={s.key} className="px-2 py-0.5 text-right">
                        {format(val(r, s.key))}
                        {unit}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <svg
          width={width || '100%'}
          height={height}
          className="block touch-none"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const f = (e.clientX - r.left - M.l) / iw;
            setHover(n > 1 ? Math.max(0, Math.min(n - 1, Math.round(f * (n - 1)))) : 0);
          }}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={`${series.map((s) => s.label).join(' and ')} over time`}
        >
          {yt.map((t) => (
            <g key={t}>
              <line x1={M.l} x2={M.l + iw} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth="1" />
              <text x={M.l - 8} y={y(t)} textAnchor="end" dominantBaseline="central" className="num" fontSize="10" fill="var(--color-mute)">
                {format(t)}
              </text>
            </g>
          ))}
          {xt.map((i, j) => (
            <text key={i} x={x(i)} y={height - 5} textAnchor={j === 0 ? 'start' : j === xt.length - 1 ? 'end' : 'middle'} className="num" fontSize="10" fill="var(--color-mute)">
              day {rows[i].day}
            </text>
          ))}
          {n > 1 && series.map((s) => <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
          {cur && (
            <g>
              {hover !== null && <line x1={x(at)} x2={x(at)} y1={M.t} y2={M.t + ih} stroke="var(--color-edge)" strokeWidth="1" />}
              {series.map((s) => (
                <circle key={s.key} cx={x(at)} cy={y(val(cur, s.key))} r="4" fill={s.color} stroke="var(--color-panel)" strokeWidth="2" />
              ))}
            </g>
          )}
          {n < 2 && (
            <text x={M.l + iw / 2} y={M.t + ih / 2} textAnchor="middle" fontSize="12" fill="var(--color-mute)" fontStyle="italic">
              Advance time to begin the record
            </text>
          )}
        </svg>
      )}
    </div>
  );
}

export function Sparkline({ values, color = 'var(--color-gold)', width = 96, height = 28, fluid }: { values: number[]; color?: string; width?: number; height?: number; fluid?: boolean }) {
  const box = fluid ? { width: '100%', height, viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none' as const } : { width, height };
  if (values.length < 2) return <svg {...box} aria-hidden />;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (width - 6) + 3).toFixed(1)},${(height - 4 - ((v - lo) / span) * (height - 8)).toFixed(1)}`);
  const last = pts[pts.length - 1].split(',');
  return (
    <svg {...box} aria-hidden className="block shrink-0">
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" opacity="0.85" vectorEffect="non-scaling-stroke" />
      {!fluid && <circle cx={last[0]} cy={last[1]} r="2.5" fill={color} />}
    </svg>
  );
}
