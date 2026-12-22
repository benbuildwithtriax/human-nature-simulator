import { Fragment, type ReactNode } from 'react';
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

export function EventRow({ w, ev, showDay = true, dense }: { w: World; ev: SimEvent; showDay?: boolean; dense?: boolean }) {
  const color = CATEGORY_COLOR[ev.category];
  return (
    <article className={`rise relative border-b border-line last:border-b-0 ${dense ? 'py-2.5 pr-1 pl-4' : 'py-3 pr-2 pl-5'}`}>
      <span className="absolute top-0 bottom-0 left-0 w-0.5" style={{ background: color, opacity: ev.importance === 3 ? 1 : ev.importance === 2 ? 0.55 : 0.2 }} />
      <div className="mb-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0">
        <h4 className={`${ev.importance === 3 ? 'font-display text-[17px] leading-tight font-semibold text-fg' : 'text-[13px] font-medium text-fg'}`}>{ev.title}</h4>
        <span className="label !text-[9.5px]" title={`${ev.category} event`}>
          {ev.category}
          {showDay && ` · day ${ev.day}`}
          {ev.importance === 3 && ' · major'}
        </span>
      </div>
      <p className={`leading-snug text-dim ${dense ? 'text-[12.5px]' : 'text-[13px]'}`}>{linkNames(w, ev.text, ev.actors)}</p>
      {ev.effects && !dense && <p className="mt-1 text-xs leading-snug text-mute">↳ {ev.effects}</p>}
    </article>
  );
}
