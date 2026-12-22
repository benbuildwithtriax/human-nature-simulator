import { useMemo, useState } from 'react';
import { dateLabel } from '../engine/core';
import type { EventCategory, SimEvent } from '../engine/types';
import { useWorld } from '../store/useSim';
import { EventRow } from '../ui/Feed';
import { Btn, CATEGORY_COLOR, Chip, Empty, PageHeader, Panel } from '../ui/primitives';

const CATS: EventCategory[] = ['economic', 'social', 'political', 'personal', 'divine'];
const CAT_LABEL: Record<EventCategory, string> = { economic: 'Economic', social: 'Social', political: 'Political', personal: 'Personal', divine: 'Interventions' };
const LEVELS = [
  { label: 'Everything', min: 1 },
  { label: 'Notable', min: 2 },
  { label: 'Major only', min: 3 },
];

export function Archive() {
  const w = useWorld();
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

      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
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
      </div>

      {!days.length ? (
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
