import { useState } from 'react';
import { METRICS, contrast, replicationCSV, spread, type ArmSummary, type Replication } from '../engine/experiment';
import { useWidth } from '../ui/charts';
import { Btn, Chip, Panel } from '../ui/primitives';

/** Arm identity: the first four categorical slots, in fixed order. Checked for colour-blind separation on both themes. */
export const ARM_COLOR = ['var(--color-s-blue)', 'var(--color-s-orange)', 'var(--color-s-aqua)', 'var(--color-s-amber)'];

type Metric = (typeof METRICS)[number];
const scaleOf = (m: Metric) => (m.key === 'businessSurvival' ? 100 : 1);
const num = (m: Metric, v: number, signed = false) => {
  const digits = m.digits ?? (Math.abs(v) >= 100 ? 0 : 1);
  // Sign the figure as it will be read: a difference that rounds to nothing is shown as nothing.
  const r = Number(v.toFixed(digits));
  const s = Math.abs(r).toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${signed ? (r > 0 ? '+' : r < 0 ? '−' : '±') : r < 0 ? '−' : ''}${s}`;
};
const values = (rows: ArmSummary[], m: Metric) => rows.map((r) => (r[m.key] as number) * scaleOf(m));

const VERDICT = {
  consistent: 'Consistent',
  leaning: 'Leaning',
  mixed: 'Mixed',
  none: 'No difference',
} as const;

/** Every replicate as a dot, one lane per society, on one shared axis; the tick is the mean. */
function Strip({ x, m }: { x: Replication; m: Metric }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ arm: number; i: number } | null>(null);
  const W = Math.max(280, width);
  const LANE = 34;
  const L = 8;
  const R = 14;
  const H = x.arms.length * LANE + 26;
  const all = x.arms.flatMap((a) => values(a.rows, m));
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.06;
  lo -= pad;
  hi += pad;
  const px = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => lo + t * (hi - lo));
  const h = hover ? { v: values(x.arms[hover.arm].rows, m)[hover.i], name: x.arms[hover.arm].name, rep: x.replicas[hover.i] } : null;
  return (
    <div ref={ref} className="relative">
      <svg width={W} height={H} className="block" role="img" aria-label={`${m.label} at the end of each of ${x.n} runs, for ${x.arms.map((a) => a.name).join(', ')}`}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={px(t)} y1={4} x2={px(t)} y2={H - 20} stroke="var(--color-line)" strokeWidth="1" />
            <text x={px(t)} y={H - 6} fontSize="10" textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'} fill="var(--color-mute)" fontFamily="var(--font-mono)">
              {num(m, t)}
              {i === ticks.length - 1 ? (m.unit ?? '') : ''}
            </text>
          </g>
        ))}
        {x.arms.map((a, k) => {
          const vs = values(a.rows, m);
          const y = k * LANE + LANE / 2 + 2;
          const mean = spread(vs).mean;
          return (
            <g key={k}>
              <line x1={L} y1={y} x2={W - R} y2={y} stroke="var(--color-line)" strokeWidth="1" />
              <line x1={px(mean)} y1={y - 11} x2={px(mean)} y2={y + 11} stroke="var(--color-fg)" strokeWidth="2" />
              {vs.map((v, i) => {
                const on = hover?.i === i;
                return (
                  <g key={i} onPointerEnter={() => setHover({ arm: k, i })} onPointerLeave={() => setHover(null)}>
                    <circle cx={px(v)} cy={y} r="10" fill="transparent" />
                    <circle cx={px(v)} cy={y} r={on ? 6 : 4.5} fill={ARM_COLOR[k]} stroke="var(--color-ink)" strokeWidth="2" opacity={hover && !on ? 0.45 : 1} />
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      {h && hover && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded border border-edge bg-raise px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg" style={{ left: Math.min(W - 70, Math.max(70, px(h.v))), top: hover.arm * LANE + 6 }}>
          <div className="num text-fg">
            {num(m, h.v)}
            {m.unit ?? ''}
          </div>
          <div className="text-mute">
            {h.name} · {h.rep}
          </div>
        </div>
      )}
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-dim">
        {x.arms.map((a, k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: ARM_COLOR[k] }} />
            {a.name} <span className="text-mute">(lane {k + 1})</span>
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5 text-mute">
          <span className="h-3 w-0.5 bg-fg" /> mean · hover a dot to follow one run across the lanes
        </li>
      </ul>
    </div>
  );
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A replicated comparison: what each society averaged, and how reliably the others differed from the first. */
export function Replicated({ x }: { x: Replication }) {
  const [metric, setMetric] = useState<string>('happiness');
  const m = METRICS.find((c) => c.key === metric) ?? METRICS[0];
  const control = x.arms[0];
  const stamp = `${x.seed}-day${x.startDay}-${x.days}d-x${x.n}`;
  return (
    <div className="space-y-6" data-testid="lab-replicated">
      <Panel
        title={`After ${x.days} days · ${x.n} runs of each`}
        aside={
          <span>
            {x.fromExisting ? `the same town from day ${x.startDay}, the dice re-thrown ${x.n} times` : `${x.n} different societies, seeds ${x.replicas[0]} … ${x.replicas[x.n - 1]}`}
          </span>
        }
        pad={false}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[38rem] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left align-bottom">
                <th className="label px-1 py-2 font-normal">Measure</th>
                {x.arms.map((a, i) => (
                  <th key={i} className="px-3 py-2 text-right font-medium" colSpan={i === 0 ? 1 : 2}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: ARM_COLOR[i] }} />
                      {a.name}
                    </span>
                    <span className="label block !text-[9px]">{i === 0 ? 'mean ± s.d.' : `mean ± s.d. · against “${control.name}”`}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((mm) => {
                const base = values(control.rows, mm);
                return (
                  <tr key={mm.key} className={`cursor-pointer border-b border-line/60 last:border-0 hover:bg-raise/60 ${mm.key === m.key ? 'bg-raise/60' : ''}`} onClick={() => setMetric(mm.key)}>
                    <td className="px-1 py-1.5 text-dim whitespace-nowrap">{mm.label}</td>
                    {x.arms.map((a, i) => {
                      const vs = values(a.rows, mm);
                      const s = spread(vs);
                      if (i === 0)
                        return (
                          <td key={i} className="num px-3 py-1.5 text-right whitespace-nowrap">
                            {num(mm, s.mean)}
                            {mm.unit ?? ''} <span className="text-[11px] text-mute">± {num(mm, s.sd)}</span>
                          </td>
                        );
                      const c = contrast(vs, base, mm.digits === 2 ? 0.005 : 0.05);
                      const up = c.higher >= c.lower;
                      const good = mm.better && c.verdict !== 'none' ? (mm.better === 'high') === up : null;
                      const firm = c.verdict === 'consistent' || c.verdict === 'leaning';
                      return [
                        <td key={`${i}v`} className="num py-1.5 pr-1 pl-3 text-right whitespace-nowrap">
                          {num(mm, s.mean)}
                          {mm.unit ?? ''} <span className="text-[11px] text-mute">± {num(mm, s.sd)}</span>
                        </td>,
                        <td key={`${i}d`} className="py-1.5 pr-3 pl-1 text-left text-[11px] whitespace-nowrap" title={`Difference from “${control.name}” within each run: mean ${num(mm, c.mean, true)}, from ${num(mm, c.min, true)} to ${num(mm, c.max, true)}. Higher in ${c.higher} of ${c.n} runs, lower in ${c.lower}.`}>
                          <span className="num text-fg">{c.verdict === 'none' ? '=' : num(mm, c.mean, true)}</span>{' '}
                          {c.verdict !== 'none' && (
                            <span className={firm ? 'text-dim' : 'text-mute'}>
                              {firm && good !== null && <span style={{ color: good ? 'var(--color-good)' : 'var(--color-bad)' }}>{good ? '▲' : '▼'} </span>}
                              {VERDICT[c.verdict].toLowerCase()} · {up ? 'higher' : 'lower'} in {up ? c.higher : c.lower}/{c.n}
                            </span>
                          )}
                        </td>,
                      ];
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line py-2.5 text-[12px] leading-snug text-mute">
          Each run compares the societies from one shared starting point, so the difference is taken within a run and then averaged. <span className="text-dim">Consistent</span>: the same direction in at least nine runs in ten.{' '}
          <span className="text-dim">Leaning</span>: in at least three in four. <span className="text-dim">Mixed</span>: chance decided as often as the intervention did. These describe what happened in these {x.n} runs
          {x.n < 10 ? ' — a small number; more runs give a firmer answer' : ''}; they are not a proof about every possible society. ▲ ▼ mark a consistent or leaning difference as better or worse. Click a row to see its runs below.
        </p>
      </Panel>

      <Panel title={`${m.label} — every run`} aside={<span>one dot per run · end of day {x.days}</span>}>
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Measure to show">
          {METRICS.slice(0, 9).map((c) => (
            <Chip key={c.key} active={c.key === m.key} onClick={() => setMetric(c.key)}>
              {c.label}
            </Chip>
          ))}
        </div>
        <Strip x={x} m={m} />
      </Panel>

      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => download(`replication-${stamp}.json`, JSON.stringify(x, null, 1), 'application/json')}>Export results (JSON)</Btn>
        <Btn onClick={() => download(`replication-${stamp}.csv`, replicationCSV(x), 'text/csv')}>Export every run (CSV)</Btn>
      </div>
    </div>
  );
}
