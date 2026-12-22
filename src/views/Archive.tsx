import { useMemo, useState } from 'react';
import { dateLabel } from '../engine/core';
import { CHRONICLE_LABEL } from '../engine/chronicle';
import type { ChronicleKind, EventCategory, SimEvent } from '../engine/types';
import { useWorld } from '../store/useSim';
import { EventRow, linkNames } from '../ui/Feed';
import { Btn, CATEGORY_COLOR, Chip, Empty, PageHeader, Panel } from '../ui/primitives';

const CATS: EventCategory[] = ['economic', 'social', 'political', 'personal', 'divine'];
const CAT_LABEL: Record<EventCategory, string> = { economic: 'Economic', social: 'Social', political: 'Political', personal: 'Personal', divine: 'Interventions' };
const LEVELS = [
  { label: 'Everything', min: 1 },
  { label: 'Notable', min: 2 },
  { label: 'Major only', min: 3 },
];

const CHRONICLE_COLOR: Record<ChronicleKind, string> = {
  politics: 'var(--color-gold)',
  economy: 'var(--color-s-amber)',
  enterprise: 'var(--color-s-blue)',
  betrayal: 'var(--color-s-red)',
  alliance: 'var(--color-s-aqua)',
  conflict: 'var(--color-s-orange)',
  bond: 'var(--color-s-magenta)',
  figure: 'var(--color-gold)',
  wealth: 'var(--color-s-amber)',
  loss: 'var(--color-s-violet)',
  divine: 'var(--color-gold)',
};

/** The short history: only what changed the course of the town, drawn from the full record. */
function SocietyChronicle() {
  const w = useWorld();
  const [kind, setKind] = useState<ChronicleKind | ''>('');
  const kinds = [...new Set(w.chronicle.map((c) => c.kind))];
  const list = [...w.chronicle].reverse().filter((c) => !kind || c.kind === kind);
  const seasons: { label: string; entries: typeof list }[] = [];
  for (const c of list) {
    const label = dateLabel(c.day).replace(/^\d+\s+/, '');
    const last = seasons[seasons.length - 1];
    if (last && last.label === label) last.entries.push(c);
    else seasons.push({ label, entries: [c] });
  }
  return (
    <div data-testid="chronicle">
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <Chip active={!kind} onClick={() => setKind('')}>
          Everything <span className="num text-mute">{w.chronicle.length}</span>
        </Chip>
        {kinds.map((k) => (
          <Chip key={k} color={CHRONICLE_COLOR[k]} active={kind === k} onClick={() => setKind(kind === k ? '' : k)}>
            {CHRONICLE_LABEL[k]}
          </Chip>
        ))}
      </div>
      {!list.length ? (
        <Panel>
          <Empty>Nothing has yet happened that history will remember. Let the days run.</Empty>
        </Panel>
      ) : (
        <div className="max-w-3xl space-y-6">
          {seasons.map((s, i) => (
            <section key={s.label + i}>
              <h2 className="mb-2 border-b border-line pb-1 font-display text-xl text-dim italic">{s.label}</h2>
              <ol className="relative ml-1.5 border-l border-line">
                {s.entries.map((c) => (
                  <li key={c.id} className="relative py-2 pl-5">
                    <span className="absolute top-[1.05rem] -left-[4px] h-[7px] w-[7px] rounded-full border border-ink" style={{ background: CHRONICLE_COLOR[c.kind] }} />
                    <div className="num text-[10.5px] text-mute">
                      day {c.day} · {CHRONICLE_LABEL[c.kind]}
                    </div>
                    <div className="font-display text-[17px] leading-snug font-semibold">{c.title}</div>
                    <p className="text-[13px] leading-snug text-dim">{linkNames(w, c.text, c.actors)}</p>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export function Archive() {
  const w = useWorld();
  const [mode, setMode] = useState<'record' | 'chronicle'>('record');
  const [cats, setCats] = useState<Set<EventCategory>>(() => new Set(CATS));
  const [level, setLevel] = useState(1);
  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const [limit, setLimit] = useState(150);

  const counts = useMemo(() => {
    const c = { economic: 0, social: 0, political: 0, personal: 0, divine: 0 } as Record<EventCategory, number>;
    for (const e of w.events) c[e.category]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, w.events.length, w.nextId]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out: SimEvent[] = [];
    for (let i = w.events.length - 1; i >= 0; i--) {
      const e = w.events[i];
      if (e.importance < LEVELS[level].min || !cats.has(e.category)) continue;
      if (who && !e.actors.includes(who)) continue;
      if (needle && !`${e.title} ${e.text} ${e.effects ?? ''}`.toLowerCase().includes(needle)) continue;
      out.push(e);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, w.nextId, w.events.length, cats, level, q, who]);

  const days: { day: number; events: SimEvent[] }[] = [];
  for (const e of filtered.slice(0, limit)) {
    const last = days[days.length - 1];
    if (last && last.day === e.day) last.events.push(e);
    else days.push({ day: e.day, events: [e] });
  }
  const people = w.roster.map((id) => w.people[id]).sort((a, b) => a.name.localeCompare(b.name));
  const toggle = (c: EventCategory) =>
    setCats((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  return (
    <div>
      <PageHeader numeral="V" title="Event Archive">
        The permanent record of {w.name}: every notable development since the first census, including your own interventions.
      </PageHeader>

      <div className="mb-5 flex gap-5 border-b border-line" role="tablist">
        {(
          [
            ['record', 'Full record'],
            ['chronicle', 'Chronicle'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`-mb-px border-b-2 pb-2 text-[13px] transition-colors ${mode === k ? 'border-gold text-fg' : 'border-transparent text-mute hover:text-dim'}`}>
            {l}
            {k === 'chronicle' && <span className="num ml-1.5 text-[11px] text-mute">{w.chronicle.length}</span>}
          </button>
        ))}
      </div>
      {mode === 'chronicle' && (
        <>
          <p className="mb-4 max-w-2xl text-[13px] text-mute">The turning points only — changes of leadership, collapses and recoveries, great betrayals, the rise and fall of notable people. Every entry is drawn from the full record; nothing is added.</p>
          <SocietyChronicle />
        </>
      )}

      {mode === 'record' && <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <input className="field max-w-xs" placeholder="Search the record…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search events" />
        <select className="field !w-auto max-w-[14rem]" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by person">
          <option value="">Anyone involved</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.alive ? '' : ' †'}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categories">
          {CATS.map((c) => (
            <Chip key={c} color={CATEGORY_COLOR[c]} active={cats.has(c)} onClick={() => toggle(c)}>
              {CAT_LABEL[c]} <span className="num text-mute">{counts[c]}</span>
            </Chip>
          ))}
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Importance">
          {LEVELS.map((l, i) => (
            <Chip key={l.label} active={level === i} onClick={() => setLevel(i)}>
              {l.label}
            </Chip>
          ))}
        </div>
        <span className="num text-xs text-mute">{filtered.length} entries</span>
      </div>}

      {mode !== 'record' ? null : !days.length ? (
        <Panel>
          <Empty>{w.events.length ? 'Nothing in the record matches.' : 'The record is empty.'}</Empty>
        </Panel>
      ) : (
        <div className="max-w-4xl space-y-4">
          {days.map((d) => (
            <div key={d.day} className="grid gap-x-5 md:grid-cols-[7.5rem_minmax(0,1fr)]">
              <div className="pt-3 md:text-right">
                <div className="num text-lg leading-none">Day {d.day}</div>
                <div className="font-display text-sm text-mute italic">{dateLabel(d.day)}</div>
              </div>
              <Panel pad={false}>
                {d.events.map((ev) => (
                  <EventRow key={ev.id} w={w} ev={ev} showDay={false} />
                ))}
              </Panel>
            </div>
          ))}
          {filtered.length > limit && (
            <div className="md:pl-[8.75rem]">
              <Btn onClick={() => setLimit((l) => l + 200)}>Show older entries ({filtered.length - limit} more)</Btn>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
