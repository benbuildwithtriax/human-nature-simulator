import { Fragment, useState, type ReactNode } from 'react';
import type { SimEvent, World } from '../engine/types';
import { CATEGORY_COLOR, Who } from './primitives';

/** Turn the names mentioned in an event's text into links to those people's dossiers. */
export function linkNames(w: World, text: string, actorIds: string[]): ReactNode {
  const actors = actorIds.map((id) => w.people[id]).filter(Boolean);
  if (!actors.length) return text;
  const names = [...new Set(actors.map((a) => a.name))].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return text.split(re).map((part, i) => {
    const p = actors.find((a) => a.name === part);
    return p ? <Who key={i} person={p} /> : <Fragment key={i}>{part}</Fragment>;
  });
}

/**
 * The record indexed by cause, rebuilt only when the record changes. Every link shown is one the
 * engine wrote down at the moment the later event happened; none is inferred here.
 */
let indexed: { w: World; at: number; byId: Map<number, SimEvent>; effects: Map<number, SimEvent[]> } | null = null;
export function causeIndex(w: World) {
  if (indexed && indexed.w === w && indexed.at === w.nextId) return indexed;
  const byId = new Map<number, SimEvent>();
  const effects = new Map<number, SimEvent[]>();
  for (const e of w.events) {
    byId.set(e.id, e);
    if (e.cause !== undefined) {
      const list = effects.get(e.cause);
      if (list) list.push(e);
      else effects.set(e.cause, [e]);
    }
  }
  indexed = { w, at: w.nextId, byId, effects };
  return indexed;
}

/** The chain of recorded causes behind an event, nearest first. */
export function causesOf(w: World, ev: SimEvent, max = 5): SimEvent[] {
  const { byId } = causeIndex(w);
  const out: SimEvent[] = [];
  let cur: SimEvent | undefined = ev;
  while (cur?.cause !== undefined && out.length < max) {
    cur = byId.get(cur.cause);
    if (!cur) break;
    out.push(cur);
  }
  return out;
}

function Link({ w, ev, lead }: { w: World; ev: SimEvent; lead: string }) {
  return (
    <li className="grid grid-cols-[4.6rem_minmax(0,1fr)] gap-2 text-xs leading-snug">
      <span className="num text-[10.5px] text-mute">
        {lead} · d{ev.day}
      </span>
      <span className="text-dim">
        <span className="text-fg">{ev.title}.</span> {linkNames(w, ev.text, ev.actors)}
      </span>
    </li>
  );
}

/** What an event followed from, and what followed from it. */
export function Chain({ w, ev }: { w: World; ev: SimEvent }) {
  const [open, setOpen] = useState(false);
  const causes = causesOf(w, ev);
  const effects = causeIndex(w).effects.get(ev.id) ?? [];
  if (!causes.length && !effects.length) return null;
  return (
    <div className="mt-1.5" data-testid="chain">
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="text-left text-xs leading-snug text-mute transition-colors hover:text-gold">
        {causes.length > 0 && (
          <span>
            <span className="text-gold-soft">Because</span> {causes[0].title.toLowerCase()}, day {causes[0].day}
            {causes.length > 1 && ` — and ${causes.length - 1} before that`}
          </span>
        )}
        {causes.length > 0 && effects.length > 0 && ' · '}
        {effects.length > 0 && (
          <span>
            <span className="text-gold-soft">Led to</span> {effects.length === 1 ? effects[0].title.toLowerCase() : `${effects.length} further developments`}
          </span>
        )}
        <span className="ml-1.5">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <ol className="mt-1.5 space-y-1.5 border-l border-gold-soft/50 pl-3">
          {[...causes].reverse().map((c) => (
            <Link key={c.id} w={w} ev={c} lead="before" />
          ))}
          <li className="grid grid-cols-[4.6rem_minmax(0,1fr)] gap-2 text-xs">
            <span className="num text-[10.5px] text-gold">this · d{ev.day}</span>
            <span className="font-medium text-fg">{ev.title}</span>
          </li>
          {effects.slice(0, 8).map((c) => (
            <Link key={c.id} w={w} ev={c} lead="after" />
          ))}
        </ol>
      )}
    </div>
  );
}

export function EventRow({ w, ev, showDay = true, dense }: { w: World; ev: SimEvent; showDay?: boolean; dense?: boolean }) {
  const color = CATEGORY_COLOR[ev.category];
  return (
    <article className={`rise relative border-b border-line last:border-b-0 ${dense ? 'py-2.5 pr-1 pl-4' : 'py-3 pr-2 pl-5'}`}>
      <span className="absolute top-0 bottom-0 left-0 w-0.5" style={{ background: color, opacity: ev.importance === 3 ? 1 : ev.importance === 2 ? 0.55 : 0.2 }} />
      <div className="mb-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0">
        <h4 className={`${ev.importance === 3 ? 'font-display text-[18px] leading-tight font-semibold text-fg' : 'text-[13px] font-medium text-fg'}`}>{ev.title}</h4>
        <span className="label !text-[9.5px]" title={`${ev.category} event`}>
          {ev.category}
          {showDay && ` · day ${ev.day}`}
          {ev.importance === 3 && ' · major'}
        </span>
      </div>
      <p className={`leading-snug text-dim ${dense ? 'text-[12.5px]' : 'text-[13px]'}`}>{linkNames(w, ev.text, ev.actors)}</p>
      {ev.effects && !dense && <p className="mt-1 text-xs leading-snug text-mute">↳ {ev.effects}</p>}
      <Chain w={w} ev={ev} />
    </article>
  );
}
