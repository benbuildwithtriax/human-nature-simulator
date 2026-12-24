import { useState } from 'react';
import { STORY_LABEL, storyQuestion } from '../engine/stories';
import type { Story, StoryKind, World } from '../engine/types';
import { useWorld } from '../store/useSim';
import { Chip, Empty, PageHeader, Sigil, Who } from '../ui/primitives';

export const STORY_COLOR: Record<StoryKind, string> = {
  feud: 'var(--color-s-red)',
  romance: 'var(--color-s-magenta)',
  household: 'var(--color-s-orange)',
  affair: 'var(--color-s-magenta)',
  fall: 'var(--color-s-orange)',
  rise: 'var(--color-s-green)',
  grief: 'var(--color-s-violet)',
  contest: 'var(--color-s-blue)',
  venture: 'var(--color-s-amber)',
  newcomer: 'var(--color-s-aqua)',
  mystery: 'var(--color-s-violet)',
  succession: 'var(--color-gold)',
};

/** How much is happening in a thread lately, as five pips. */
export function Heat({ value }: { value: number }) {
  const n = Math.max(1, Math.min(5, Math.ceil(value / 20)));
  return (
    <span className="inline-flex items-center gap-[3px]" title={`Activity lately: ${Math.round(value)} of 100`} aria-label={`Activity ${n} of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="h-[7px] w-[3px] rounded-[1px]" style={{ background: i < n ? 'var(--color-gold)' : 'var(--color-line)' }} />
      ))}
    </span>
  );
}

export function Cast({ w, s, size = 30 }: { w: World; s: Story; size?: number }) {
  const cast = s.cast.map((id) => w.people[id]).filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {cast.slice(0, 5).map((p) => (
        <span key={p.id} className="inline-flex items-center gap-1.5 text-[13px]">
          <Sigil person={p} size={size} />
          <Who person={p} />
        </span>
      ))}
      {cast.length > 5 && <span className="text-xs text-mute">and {cast.length - 5} more</span>}
    </div>
  );
}

/** One thread, told from its beats. Every line is an event from the record. */
export function StoryCard({ w, s, lead }: { w: World; s: Story; lead?: boolean }) {
  const [all, setAll] = useState(false);
  const beats = all ? s.beats : s.beats.slice(-3);
  const q = storyQuestion(w, s);
  return (
    <article className="rule-top pt-3 pb-5" data-testid="story">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="kicker inline-flex items-center gap-1.5" style={{ color: STORY_COLOR[s.kind] }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: STORY_COLOR[s.kind] }} />
          {STORY_LABEL[s.kind]}
        </span>
        <span className="num text-[10.5px] text-mute">
          {s.open ? `day ${s.openedDay} – now · ${w.day - s.openedDay} days` : `days ${s.openedDay}–${s.lastDay}`}
        </span>
        {s.open && <Heat value={s.heat} />}
      </div>
      <h2 className={`font-display leading-[1.05] font-semibold tracking-tight ${lead ? 'text-[34px]' : 'text-[24px]'}`}>{s.title}</h2>
      {q && <p className={`mt-1.5 font-display italic ${lead ? 'text-[21px]' : 'text-[17px]'} leading-snug ${s.open ? 'text-gold' : 'text-dim'}`}>{q}</p>}
      <div className="mt-3">
        <Cast w={w} s={s} />
      </div>
      <ol className="mt-3 space-y-1.5 border-l border-line pl-3.5">
        {beats.map((b, i) => (
          <li key={b.event + ':' + i} className="grid grid-cols-[3.4rem_minmax(0,1fr)] gap-2 text-[13px] leading-snug">
            <span className="num pt-px text-[10.5px] text-mute">day {b.day}</span>
            <span className="text-dim">{b.text}</span>
          </li>
        ))}
      </ol>
      {s.beats.length > 3 && (
        <button type="button" className="label mt-2 ml-3.5 hover:!text-gold" onClick={() => setAll((x) => !x)}>
          {all ? 'Latest only ▴' : `From the beginning — ${s.beats.length} entries ▾`}
        </button>
      )}
    </article>
  );
}

export function Stories() {
  const w = useWorld();
  const [kind, setKind] = useState<StoryKind | ''>('');
  const [limit, setLimit] = useState(14);
  const open = w.stories.filter((s) => s.open && (!kind || s.kind === kind)).sort((a, b) => b.heat - a.heat || b.lastDay - a.lastDay);
  const closed = w.stories.filter((s) => !s.open && (!kind || s.kind === kind)).sort((a, b) => b.lastDay - a.lastDay);
  const kinds = [...new Set(w.stories.map((s) => s.kind))];
  const [lead, ...rest] = open;
  return (
    <div>
      <PageHeader title="Stories">
        The threads {w.name} is living through. Nobody wrote them: each is opened, advanced and closed by events in the record, and the question under each title is read from where things stand today.
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-1.5">
        <Chip active={!kind} onClick={() => setKind('')}>
          All threads <span className="num text-mute">{w.stories.length}</span>
        </Chip>
        {kinds.map((k) => (
          <Chip key={k} color={STORY_COLOR[k]} active={kind === k} onClick={() => setKind(kind === k ? '' : k)}>
            {STORY_LABEL[k]} <span className="num text-mute">{w.stories.filter((s) => s.kind === k).length}</span>
          </Chip>
        ))}
      </div>

      {!w.stories.length ? (
        <Empty>Nothing has begun yet. Let a few days pass: a courtship, a quarrel or a new venture will open the first thread.</Empty>
      ) : (
        <div className="grid grid-cols-1 gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="label !text-fg">Unfolding now</h3>
              <span className="num text-[11px] text-mute">{open.length} open · most active first</span>
            </div>
            {!open.length && <Empty>No thread of this kind is open at the moment.</Empty>}
            {lead && <StoryCard key={lead.id} w={w} s={lead} lead />}
            <div className="grid gap-x-8 md:grid-cols-2">
              {rest.slice(0, limit).map((s) => (
                <StoryCard key={s.id} w={w} s={s} />
              ))}
            </div>
            {rest.length > limit && (
              <button type="button" className="label hover:!text-gold" onClick={() => setLimit((l) => l + 12)}>
                Show {rest.length - limit} quieter threads ▾
              </button>
            )}
          </div>

          <aside>
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="label !text-fg">How it ended</h3>
              <span className="num text-[11px] text-mute">{closed.length} concluded</span>
            </div>
            {!closed.length && <Empty>Nothing has run its course yet.</Empty>}
            <ul>
              {closed.slice(0, 40).map((s) => (
                <li key={s.id} className="rule-top py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="kicker" style={{ color: STORY_COLOR[s.kind] }}>
                      {STORY_LABEL[s.kind]}
                    </span>
                    <span className="num text-[10.5px] text-mute">
                      days {s.openedDay}–{s.lastDay}
                    </span>
                  </div>
                  <div className="font-display text-[19px] leading-tight font-semibold">{s.title}</div>
                  {s.outcome && <p className="mt-0.5 text-[13px] leading-snug text-dim">{s.outcome}</p>}
                  <div className="mt-1 text-xs text-mute">
                    {s.cast
                      .slice(0, 3)
                      .map((id) => w.people[id])
                      .filter(Boolean)
                      .map((p, i) => (
                        <span key={p.id}>
                          {i > 0 && ' · '}
                          <Who person={p} />
                        </span>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}
