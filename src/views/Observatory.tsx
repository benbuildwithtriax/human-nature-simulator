import { useMemo, useState } from 'react';
import { alivePeople } from '../engine/core';
import { standings } from '../engine/metrics';
import { REL_LABEL } from '../engine/relationships';
import type { Person, Snapshot, World } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { EventRow } from '../ui/Feed';
import { LineChart, useWidth } from '../ui/charts';
import { Chip, Empty, KIND_COLOR, PageHeader, Panel, Sigil, Who, crowns, fmt } from '../ui/primitives';
import { StatTile } from './Society';

const RANGES = [
  { label: '30 days', n: 30 },
  { label: '120 days', n: 120 },
  { label: '1 year', n: 365 },
  { label: 'All', n: Infinity },
];

function Board({ title, rows, unit, format = (v: number) => String(Math.round(v)) }: { title: string; rows: { person: Person; value: number }[]; unit?: string; format?: (v: number) => string }) {
  return (
    <Panel title={title}>
      {!rows.length && <Empty>Not enough data yet.</Empty>}
      <ol className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.person.id} className="grid grid-cols-[1rem_auto_minmax(0,1fr)_auto] items-center gap-2.5">
            <span className="num text-[11px] text-mute">{i + 1}</span>
            <Sigil person={r.person} size={26} />
            <Who person={r.person} className="truncate text-[13px]" />
            <span className="num text-[13px]">
              {format(r.value)}
              {unit && <span className="ml-1 text-[10.5px] text-mute">{unit}</span>}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function PairBoard({ title, w, rows, hostile }: { title: string; w: World; rows: ReturnType<typeof standings>['alliances']; hostile?: boolean }) {
  return (
    <Panel title={title}>
      {!rows.length && <Empty>{hostile ? 'No serious rivalries. For now.' : 'No strong alliances yet.'}</Empty>}
      <ol className="space-y-2.5">
        {rows.map((x, i) => (
          <li key={x.a.id + x.b.id} className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-baseline gap-2.5">
            <span className="num text-[11px] text-mute">{i + 1}</span>
            <div className="min-w-0 text-[13px] leading-snug">
              <Who person={x.a} /> <span className="text-mute">{hostile ? 'against' : '&'}</span> <Who person={x.b} />
              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-mute">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: KIND_COLOR[x.rel.kind] }} />
                {x.rel.bond === 'married' ? 'Married' : REL_LABEL[x.rel.kind]} · affinity {Math.round(x.rel.affinity)}
                {x.rel.betrayals > 0 && ` · ${x.rel.betrayals} betrayal${x.rel.betrayals > 1 ? 's' : ''}`}
              </div>
            </div>
            <span className="num text-[13px]">{x.strength}</span>
          </li>
        ))}
      </ol>
      <span className="sr-only">{w.name}</span>
    </Panel>
  );
}

/** Every resident's wealth as one bar, poorest to richest. */
function WealthDistribution({ w }: { w: World }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const select = useSim((s) => s.select);
  const [hover, setHover] = useState<Person | null>(null);
  const people = [...alivePeople(w)].sort((a, b) => a.wealth - b.wealth);
  const max = Math.max(1, ...people.map((p) => p.wealth));
  const h = 150;
  const n = people.length;
  const slot = n ? (width - 44) / n : 0;
  const bw = Math.max(2, slot - 2);
  const median = n ? people[Math.floor(n / 2)].wealth : 0;
  const shown = hover ?? people[n - 1];
  if (!width) return <div ref={ref} style={{ height: h + 40 }} />;
  return (
    <div ref={ref}>
      <div className="mb-2 flex items-baseline justify-between text-xs text-dim">
        <span>
          {shown && (
            <>
              <span className="text-fg">{shown.name}</span> <span className="num">{crowns(shown.wealth)}</span>
              {!hover && <span className="text-mute"> — wealthiest</span>}
            </>
          )}
        </span>
        <span className="num text-mute">median {crowns(median)}</span>
      </div>
      <svg width={width || '100%'} height={h + 18} className="block" role="img" aria-label="Wealth of every resident, poorest to richest" onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1="40" x2={width} y1={h - f * (h - 8)} y2={h - f * (h - 8)} stroke="var(--color-line)" />
            <text x="34" y={h - f * (h - 8)} textAnchor="end" dominantBaseline="central" fontSize="10" className="num" fill="var(--color-mute)">
              {fmt(max * f)}
            </text>
          </g>
        ))}
        {people.map((p, i) => {
          const bh = Math.max(1.5, (p.wealth / max) * (h - 8));
          return (
            <g key={p.id} onPointerEnter={() => setHover(p)} onClick={() => select(p.id)} className="cursor-pointer">
              <rect x={44 + i * slot} y={0} width={slot} height={h} fill="transparent" />
              <path d={`M${44 + i * slot + 1},${h} v${-Math.max(0, bh - 2)} q0,-2 2,-2 h${Math.max(0, bw - 4)} q2,0 2,2 v${Math.max(0, bh - 2)} z`} fill={hover === p ? 'var(--color-gold)' : 'var(--color-s-amber)'} opacity={hover && hover !== p ? 0.45 : 0.9} />
            </g>
          );
        })}
        <text x="44" y={h + 13} fontSize="10" className="num" fill="var(--color-mute)">
          poorest
        </text>
        <text x={width} y={h + 13} fontSize="10" textAnchor="end" className="num" fill="var(--color-mute)">
          richest
        </text>
      </svg>
    </div>
  );
}

export function Observatory() {
  const w = useWorld();
  const [range, setRange] = useState(1);
  const h = w.history;
  const rows = useMemo(() => (RANGES[range].n === Infinity ? h : h.slice(-RANGES[range].n)), [h, w.day, range]);
  const last = h[h.length - 1];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const st = useMemo(() => standings(w), [w, w.day, w.nextId]);
  const feed = w.events.slice(-40).reverse();
  const S = <K extends keyof Snapshot & string>(key: K, label: string, color: string) => ({ key, label, color });

  return (
    <div>
      <PageHeader
        numeral="IV"
        title="Observatory"
        aside={
          <div className="flex gap-1.5" role="group" aria-label="Time range for charts">
            {RANGES.map((r, i) => (
              <Chip key={r.label} active={range === i} onClick={() => setRange(i)}>
                {r.label}
              </Chip>
            ))}
          </div>
        }
      >
        Instruments trained on {w.name}: the vital signs of the society, who holds power and trust within it, and how each has moved over time.
      </PageHeader>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Population" value={last ? String(last.population) : String(alivePeople(w).length)} history={h} pick={(s) => s.population} />
        <StatTile label="Happiness" value={last ? last.happiness.toFixed(0) : '—'} history={h} pick={(s) => s.happiness} />
        <StatTile label="Avg. wealth" value={last ? fmt(last.avgWealth) : '—'} history={h} pick={(s) => s.avgWealth} />
        <StatTile label="Stability" value={last ? last.stability.toFixed(0) : '—'} history={h} pick={(s) => s.stability} />
        <StatTile label="Econ. health" value={last ? last.economy.toFixed(0) : '—'} history={h} pick={(s) => s.economy} />
        <StatTile label="Unemployed" value={last ? `${last.unemployment.toFixed(0)}%` : '—'} history={h} pick={(s) => s.unemployment} invert />
        <StatTile label="Mutual trust" value={last ? last.trust.toFixed(0) : '—'} history={h} pick={(s) => s.trust} />
        <StatTile label="Inequality" value={last ? last.gini.toFixed(2) : '—'} history={h} pick={(s) => s.gini * 100} invert note="Gini coefficient ×100 · 7-day change" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Mood of the society" aside={<span>0–100</span>}>
              <LineChart rows={rows} series={[S('happiness', 'Happiness', 'var(--color-s-aqua)'), S('stress', 'Stress', 'var(--color-s-orange)')]} />
            </Panel>
            <Panel title="Stability and economic health" aside={<span>0–100</span>}>
              <LineChart rows={rows} series={[S('stability', 'Social stability', 'var(--color-s-blue)'), S('economy', 'Economic health', 'var(--color-s-amber)')]} />
            </Panel>
            <Panel title="Wealth per person" aside={<span>crowns</span>}>
              <LineChart rows={rows} series={[S('avgWealth', 'Average', 'var(--color-s-amber)'), S('medianWealth', 'Median', 'var(--color-s-blue)')]} />
            </Panel>
            <Panel title="Unemployment" aside={<span>% of residents</span>}>
              <LineChart rows={rows} series={[S('unemployment', 'Unemployment', 'var(--color-s-orange)')]} unit="%" />
            </Panel>
            <Panel title="Friendships and rivalries" aside={<span>number of ties</span>}>
              <LineChart rows={rows} series={[S('friendships', 'Friendly ties', 'var(--color-s-aqua)'), S('rivalries', 'Hostile ties', 'var(--color-s-red)')]} />
            </Panel>
            <Panel title="Price level" aside={<span>day 0 = 100</span>}>
              <LineChart rows={rows} series={[S('priceIndex', 'Price level', 'var(--color-s-amber)')]} />
            </Panel>
          </div>

          <Panel title="Distribution of wealth" aside={<span>one bar per resident · crowns</span>}>
            <WealthDistribution w={w} />
          </Panel>

          <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
            <Board title="Most influential" rows={st.influential} unit="influence" />
            <Board title="Wealthiest" rows={st.wealthiest} format={fmt} unit="cr" />
            <Board title="Most trusted" rows={st.trusted} unit="avg. trust" />
            <Board title="Most disliked" rows={st.disliked} unit="avg. affinity" />
            <PairBoard title="Strongest alliances" w={w} rows={st.alliances} />
            <PairBoard title="Most significant rivalries" w={w} rows={st.rivalries} hostile />
          </div>
        </div>

        <Panel title="Live activity" aside={<span className="num">day {w.day}</span>} pad={false} className="self-start xl:sticky xl:top-0">
          <div className="max-h-[calc(100vh-190px)] overflow-y-auto">{!feed.length ? <Empty>Nothing has happened yet.</Empty> : feed.map((ev) => <EventRow key={ev.id} w={w} ev={ev} dense />)}</div>
        </Panel>
      </div>
    </div>
  );
}
