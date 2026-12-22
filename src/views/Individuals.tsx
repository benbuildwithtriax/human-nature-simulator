import { useMemo, useState } from 'react';
import { ownsBusiness } from '../engine/core';
import type { Person, World } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { Chip, Empty, Meter, PageHeader, Sigil, crowns } from '../ui/primitives';

const SORTS: Record<string, { label: string; f: (p: Person) => number | string; asc?: boolean }> = {
  name: { label: 'Name', f: (p) => p.last + p.first, asc: true },
  wealth: { label: 'Wealth', f: (p) => p.wealth },
  happiness: { label: 'Happiness', f: (p) => p.mood.happiness },
  stress: { label: 'Stress', f: (p) => p.mood.stress },
  influence: { label: 'Influence', f: (p) => p.influence },
  reputation: { label: 'Reputation', f: (p) => p.reputation },
  age: { label: 'Age', f: (p) => p.age },
};

const FILTERS: Record<string, { label: string; f: (p: Person, w: World) => boolean }> = {
  all: { label: 'Everyone living', f: (p) => p.alive },
  employed: { label: 'Employed', f: (p, w) => p.alive && !!p.job && !ownsBusiness(w, p) },
  owners: { label: 'Proprietors', f: (p, w) => p.alive && !!ownsBusiness(w, p) },
  idle: { label: 'Unemployed', f: (p) => p.alive && !p.job },
  struggling: { label: 'Struggling', f: (p) => p.alive && (p.hardship > 0 || p.mood.stress > 70 || p.mood.happiness < 35) },
  departed: { label: 'Departed', f: (p) => !p.alive },
};

function Card({ p, w }: { p: Person; w: World }) {
  const select = useSim((s) => s.select);
  const firm = ownsBusiness(w, p);
  return (
    <button
      type="button"
      onClick={() => select(p.id)}
      className={`group flex flex-col rounded-md border border-line bg-panel p-4 text-left transition-colors hover:border-gold-soft/70 hover:bg-raise ${p.alive ? '' : 'opacity-60'}`}
    >
      <div className="flex items-start gap-3">
        <Sigil person={p} size={46} ring={!!p.office} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[21px] leading-tight font-semibold tracking-tight group-hover:text-gold">{p.name}</div>
          <div className="truncate text-xs text-dim">
            {p.age} · {p.occupation} · <span className="text-mute">{p.temperament.replace('The ', '')}</span>
          </div>
        </div>
      </div>
      <div className="mt-3 h-[2.4em] text-xs leading-[1.2em] text-mute italic">
        {p.alive ? p.activity : p.departedWhy === 'died' ? `Died on day ${p.departedDay}` : `Gone since day ${p.departedDay}`}
        {p.alive && p.job ? <span className="not-italic"> · {firm ? firm.name : p.job.employer === 'public' ? 'Civic service' : w.businesses[p.job.employer]?.name}</span> : null}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-3">
        {(
          [
            ['Happy', p.mood.happiness, 'var(--color-s-aqua)'],
            ['Stress', p.mood.stress, 'var(--color-s-orange)'],
            ['Repute', p.reputation, 'var(--color-gold)'],
          ] as const
        ).map(([l, v, c]) => (
          <div key={l}>
            <div className="mb-1 flex justify-between text-[10px] text-mute">
              <span>{l}</span>
              <span className="num text-dim">{Math.round(v)}</span>
            </div>
            <Meter value={v} color={c} height={2} />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5">
        <span className="num text-[13px]">{crowns(p.wealth)}</span>
        <span className="flex gap-1">
          {p.office && <Chip color="var(--color-gold)">Steward</Chip>}
          {firm && <Chip color="var(--color-s-blue)">Proprietor</Chip>}
          {p.alive && !p.job && <Chip color="var(--color-s-orange)">No work</Chip>}
          {p.married && <Chip color="var(--color-s-magenta)">Married</Chip>}
        </span>
      </div>
      <div className="mt-2 truncate text-[11px] text-mute">
        Wants to {p.goals.long.label.charAt(0).toLowerCase() + p.goals.long.label.slice(1)} · {Math.round(p.goals.long.progress)}%
      </div>
    </button>
  );
}

export function Individuals() {
  const w = useWorld();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('name');
  const [filter, setFilter] = useState('all');
  const everyone = w.roster.map((id) => w.people[id]);
  const list = useMemo(() => {
    const s = SORTS[sort];
    const needle = q.trim().toLowerCase();
    return everyone
      .filter((p) => FILTERS[filter].f(p, w))
      .filter((p) => !needle || `${p.name} ${p.occupation} ${p.temperament}`.toLowerCase().includes(needle))
      .sort((a, b) => {
        const x = s.f(a);
        const y = s.f(b);
        const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number);
        return s.asc ? c : -c;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, w.day, w.nextId, q, sort, filter, everyone.length]);

  return (
    <div>
      <PageHeader numeral="II" title="Individuals">
        Every person who has lived in {w.name}. Open a card for the full dossier: biography, character, finances, ambitions and life history.
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="field max-w-xs" placeholder="Search name, trade or temperament…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search individuals" />
        <label className="flex items-center gap-2 text-xs text-mute">
          <span className="label">Sort</span>
          <select className="field !w-auto" value={sort} onChange={(e) => setSort(e.target.value)}>
            {Object.entries(SORTS).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(FILTERS).map(([k, f]) => {
            const n = everyone.filter((p) => f.f(p, w)).length;
            return (
              <Chip key={k} active={filter === k} onClick={() => setFilter(k)}>
                {f.label} <span className="num text-mute">{n}</span>
              </Chip>
            );
          })}
        </div>
      </div>
      {!list.length ? (
        <Empty>No one matches.</Empty>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3">
          {list.map((p) => (
            <Card key={p.id} p={p} w={w} />
          ))}
        </div>
      )}
    </div>
  );
}
