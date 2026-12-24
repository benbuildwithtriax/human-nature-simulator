import { useEffect, useState } from 'react';
import { BASE_NEED, ownsBusiness } from '../engine/core';
import { TRAIT_LABEL } from '../engine/data';
import { familyOf, kinWord, minorAge } from '../engine/kin';
import { MEMORY_LABEL } from '../engine/memory';
import { STORY_LABEL, storiesOf, storyQuestion } from '../engine/stories';
import { REL_LABEL, strength, trustOf } from '../engine/relationships';
import { MOOD_KEYS, TRAIT_KEYS, type Person, type Relationship, type Trace, type World } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { Sparkline } from './charts';
import { causeIndex } from './Feed';
import { Inspectable, MindTab, TraceCard, actionLabel } from './Mind';
import { CATEGORY_COLOR, Chip, Empty, KIND_COLOR, Meter, MeterRow, Sigil, Who, crowns, fmt } from './primitives';

const MOOD_LABEL: Record<string, string> = { happiness: 'Happiness', stress: 'Stress', confidence: 'Confidence', loneliness: 'Loneliness', satisfaction: 'Satisfaction', motivation: 'Motivation' };

function H({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mt-6 mb-3 flex items-baseline justify-between border-b border-line pb-1.5">
      <h3 className="label !text-gold-soft">{children}</h3>
      {aside && <span className="num text-[11px] text-mute">{aside}</span>}
    </div>
  );
}

export function relsFor(w: World, id: string): { r: Relationship; o: Person }[] {
  const out: { r: Relationship; o: Person }[] = [];
  for (const k in w.rels) {
    const r = w.rels[k];
    if (r.a === id) out.push({ r, o: w.people[r.b] });
    else if (r.b === id) out.push({ r, o: w.people[r.a] });
  }
  return out;
}

/** Affinity as a diverging bar around a neutral midpoint. */
function AffinityBar({ value }: { value: number }) {
  const w = Math.min(50, Math.abs(value) / 2);
  return (
    <div className="relative h-[3px] w-full rounded-full bg-line" title={`Affinity ${Math.round(value)}`}>
      <div className="absolute top-0 h-full rounded-full" style={{ width: `${w}%`, left: value >= 0 ? '50%' : `${50 - w}%`, background: value >= 0 ? 'var(--color-s-aqua)' : 'var(--color-s-red)' }} />
      <div className="absolute -top-0.5 left-1/2 h-[7px] w-px bg-edge" />
    </div>
  );
}

const SHORT: Record<string, string> = { conscientiousness: 'Diligence', emotionalIntelligence: 'Emotional int.', riskTolerance: 'Risk', impulsiveness: 'Impulse', agreeableness: 'Agreeable', assertiveness: 'Assertive', extraversion: 'Extraversion', intelligence: 'Intellect' };

/** Character as a shape: each spoke is one trait, the ring is the average person. */
function Character({ p }: { p: Person }) {
  const n = TRAIT_KEYS.length;
  const R = 78;
  const at = (i: number, v: number) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return [150 + Math.cos(a) * R * (v / 100), 112 + Math.sin(a) * R * (v / 100)] as const;
  };
  const shape = TRAIT_KEYS.map((k, i) => at(i, p.traits[k]).map((x) => x.toFixed(1)).join(',')).join(' ');
  return (
    <svg viewBox="0 0 300 224" className="mx-auto block w-full max-w-[400px]" role="img" aria-label={`Personality of ${p.name}: ${TRAIT_KEYS.map((k) => `${TRAIT_LABEL[k]} ${Math.round(p.traits[k])}`).join(', ')}`}>
      {[25, 50, 75, 100].map((v) => (
        <polygon key={v} points={TRAIT_KEYS.map((_, i) => at(i, v).join(',')).join(' ')} fill="none" stroke={v === 50 ? 'var(--color-edge)' : 'var(--color-line)'} strokeWidth={v === 50 ? 1 : 0.6} strokeDasharray={v === 50 ? '3 3' : undefined} />
      ))}
      {TRAIT_KEYS.map((k, i) => {
        const [x, y] = at(i, 100);
        const [lx, ly] = at(i, 121);
        return (
          <g key={k}>
            <line x1="150" y1="112" x2={x} y2={y} stroke="var(--color-line)" strokeWidth="0.6" />
            <text x={lx} y={ly} fontSize="8.5" textAnchor={Math.abs(lx - 150) < 12 ? 'middle' : lx > 150 ? 'start' : 'end'} dominantBaseline="middle" fill={p.traits[k] >= 68 || p.traits[k] <= 32 ? 'var(--color-fg)' : 'var(--color-mute)'} fontFamily="var(--font-sans)">
              <title>{`${TRAIT_LABEL[k]}: ${Math.round(p.traits[k])}`}</title>
              {SHORT[k] ?? TRAIT_LABEL[k]}
            </text>
          </g>
        );
      })}
      <polygon points={shape} fill="var(--color-gold)" fillOpacity="0.16" stroke="var(--color-gold)" strokeWidth="1.4" strokeLinejoin="round" />
      {TRAIT_KEYS.map((k, i) => {
        const [x, y] = at(i, p.traits[k]);
        return <circle key={k} cx={x} cy={y} r="2" fill="var(--color-gold)" />;
      })}
    </svg>
  );
}

/** Blood relations, and any children in this person's care. */
function Family({ w, p }: { w: World; p: Person }) {
  const kin = familyOf(w, p);
  const children = w.minors.filter((m) => m.parents.includes(p.id) || m.guardian === p.id);
  if (!kin.length && !children.length) return null;
  return (
    <>
      <H aside={kin.length ? `${kin.length} of the same blood` : undefined}>Family</H>
      <ul className="space-y-1.5 text-[13px]" data-testid="family">
        {kin.map(({ o, word }) => {
          const r = w.rels[p.id < o.id ? `${p.id}|${o.id}` : `${o.id}|${p.id}`];
          const state = !o.alive ? (o.departedWhy === 'died' ? `died day ${o.departedDay}` : `gone since day ${o.departedDay}`) : !r ? '' : r.affinity < -15 ? 'estranged' : r.affinity < 18 ? 'distant' : r.affinity > 55 ? 'close' : 'on good terms';
          return (
            <li key={o.id} className="flex items-baseline justify-between gap-3">
              <span>
                <span className="label mr-2">{word}</span>
                <Who person={o} />
              </span>
              <span className="text-xs text-mute">{state}</span>
            </li>
          );
        })}
        {children.map((m) => (
          <li key={m.id} className="flex items-baseline justify-between gap-3">
            <span>
              <span className="label mr-2">{m.parents.includes(p.id) ? (m.gender === 'f' ? 'daughter' : m.gender === 'm' ? 'son' : 'child') : 'ward'}</span>
              {m.first} {m.last}
            </span>
            <span className="num text-xs text-mute">
              aged {minorAge(m, w.day)}
              {m.guardian !== p.id && (m.guardian ? ` · in the care of ${w.people[m.guardian]?.first}` : ' · a ward of the town')}
              {m.trust > 0 && ` · ${crowns(m.trust)} in trust`}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The threads this person is part of, with the question each one turns on. */
function Threads({ w, p }: { w: World; p: Person }) {
  const all = storiesOf(w, p.id);
  if (!all.length) return null;
  const open = all.filter((s) => s.open);
  return (
    <>
      <H aside={`${open.length} open · ${all.length - open.length} concluded`}>In the middle of</H>
      <ul className="space-y-2.5" data-testid="threads">
        {all.slice(0, 5).map((s) => (
          <li key={s.id} className="text-[13px]">
            <div className="flex items-baseline justify-between gap-3">
              <span className={`font-display text-[17px] leading-tight font-semibold ${s.open ? '' : 'text-dim'}`}>{s.title}</span>
              <span className="label shrink-0 !text-[9.5px]">
                {STORY_LABEL[s.kind]} · {s.open ? `since day ${s.openedDay}` : `ended day ${s.lastDay}`}
              </span>
            </div>
            <p className={`leading-snug ${s.open ? 'font-display text-[15.5px] text-gold italic' : 'text-[12.5px] text-mute'}`}>{storyQuestion(w, s)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

/** How they are doing at their work, and what is weighing on it. */
function AtWork({ w, p }: { w: World; p: Person }) {
  if (!p.alive || (!p.job && !ownsBusiness(w, p))) return null;
  const cause = p.burden?.cause !== undefined ? causeIndex(w).byId.get(p.burden.cause) : undefined;
  const word = p.form >= 70 ? 'at their best' : p.form >= 55 ? 'steady' : p.form >= 46 ? 'distracted' : 'struggling';
  return (
    <>
      <H aside="how well they are working, 0–100">At work</H>
      <MeterRow label={`Form — ${word}`} value={p.form} color={p.form < 46 ? 'var(--color-s-orange)' : 'var(--color-s-aqua)'} />
      {p.burden && (
        <p className="mt-2 text-[12.5px] leading-snug text-dim">
          Weighing on it since day {p.burden.day}: {p.burden.text}.
          {cause && (
            <span className="text-mute">
              {' '}
              It goes back to day {cause.day} — {cause.title.toLowerCase()}.
            </span>
          )}
        </p>
      )}
      {p.warnedDay !== undefined && p.job && w.day - p.warnedDay < 40 && <p className="mt-1 text-xs text-warn">Warned about their work on day {p.warnedDay}.</p>}
    </>
  );
}

function Profile({ w, p }: { w: World; p: Person }) {
  const [figures, setFigures] = useState(false);
  const need = BASE_NEED * w.economy.priceIndex;
  const firm = ownsBusiness(w, p);
  const rec = p.record;
  return (
    <>
      <p className="dropcap font-display text-[18.5px] leading-[1.35] text-fg/90">{p.bio}</p>

      <H>Current state</H>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3">
        {MOOD_KEYS.map((k) => (
          <MeterRow key={k} label={MOOD_LABEL[k]} value={p.mood[k]} color={k === 'stress' || k === 'loneliness' ? 'var(--color-s-orange)' : 'var(--color-s-aqua)'} />
        ))}
      </div>

      <Threads w={w} p={p} />
      <Family w={w} p={p} />

      <H
        aside={
          <button type="button" className="hover:text-gold" onClick={() => setFigures((x) => !x)} aria-expanded={figures}>
            {figures ? 'Hide the figures ▴' : 'Show the figures ▾'}
          </button>
        }
      >
        Character
      </H>
      <Character p={p} />
      <p className="text-center text-[11px] text-mute">The dashed ring is the average person. Traits far from it are named in white.</p>
      {figures && (
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
          {TRAIT_KEYS.map((k) => (
            <MeterRow key={k} label={TRAIT_LABEL[k]} value={p.traits[k]} mid />
          ))}
          <MeterRow label="Professional skill" value={p.skill} color="var(--color-dim)" />
        </div>
      )}

      <AtWork w={w} p={p} />

      <H>Ambitions</H>
      <div className="space-y-3">
        {([p.goals.long, p.goals.short] as const).map((g) => (
          <div key={g.horizon}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="text-[13px]">
                <span className="label mr-2">{g.horizon === 'long' ? 'Long-term' : 'Short-term'}</span>
                {g.label}
              </span>
              <span className="num text-xs text-dim">{Math.round(g.progress)}%</span>
            </div>
            <Meter value={g.progress} />
            <div className="mt-0.5 text-[11px] text-mute">Held since day {g.setDay}</div>
          </div>
        ))}
      </div>

      <H>Financial position</H>
      <div className="flex items-end justify-between gap-4">
        <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
          <div>
            <dt className="label">Wealth</dt>
            <dd className="num text-lg">{crowns(p.wealth)}</dd>
          </div>
          <div>
            <dt className="label">Income / day</dt>
            <dd className="num text-lg">{crowns(p.income)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="label">Employment</dt>
            <dd>{p.job ? p.job.title : p.alive ? 'Unemployed — living on the dole' : '—'}</dd>
          </div>
          {firm && (
            <div className="col-span-2">
              <dt className="label">Enterprise</dt>
              <dd className="text-dim">
                {firm.name} · {firm.employeeIds.length} staff · {crowns(firm.cash)} in the till
              </dd>
            </div>
          )}
          <div>
            <dt className="label">Savings cover</dt>
            <dd className="num">{fmt(p.wealth / need)} days</dd>
          </div>
          <div>
            <dt className="label">Home</dt>
            <dd>{w.locations.find((l) => l.id === p.home)?.name}</dd>
          </div>
        </dl>
        <div className="text-right">
          <Sparkline values={p.wealthHistory} width={130} height={44} />
          <div className="label mt-1">Wealth over time</div>
        </div>
      </div>
      {p.hardship > 0 && <p className="mt-2 text-xs text-warn">Unable to cover the cost of living for {p.hardship} {p.hardship === 1 ? 'day' : 'days'}.</p>}

      <H>The record</H>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5 text-[13px]">
        {[
          ['People helped', rec.helped],
          ['Promises kept', rec.promisesKept],
          ['Promises broken', rec.promisesBroken],
          ['Betrayals', rec.betrayals],
          ['Quarrels started', rec.conflicts],
          ['Days in hardship', rec.hardshipDays],
        ].map(([l, v]) => (
          <div key={l}>
            <dt className="label">{l}</dt>
            <dd className="num text-base">{v}</dd>
          </div>
        ))}
      </dl>
      {rec.secrets > 0 && <p className="mt-3 text-xs text-mute italic">You alone know: {p.first} is concealing {rec.secrets === 1 ? 'something' : 'several things'} that would cause a scandal if it came out.</p>}
    </>
  );
}

/** Everything on record between two people: what they are to each other, and how it came to be so. */
function Bond({ w, p, o, r }: { w: World; p: Person; o: Person; r: Relationship }) {
  const kin = kinWord(p, o);
  const mine = p.memories.filter((m) => m.about === o.id).sort((a, b) => b.strength - a.strength).slice(0, 3);
  const theirs = o.memories.filter((m) => m.about === p.id).sort((a, b) => b.strength - a.strength).slice(0, 3);
  const log = r.log ?? [];
  const why = r.strainWhy && r.strainWhy.cause !== undefined ? causeIndex(w).byId.get(r.strainWhy.cause) : undefined;
  return (
    <div className="mt-2.5 mb-1 space-y-3 border-l border-gold-soft/50 pl-3.5 text-[12.5px]" data-testid="bond">
      <div className="grid grid-cols-2 gap-x-5 gap-y-2">
        <MeterRow label={`${p.first} trusts ${o.first}`} value={trustOf(r, p.id)} color="var(--color-s-aqua)" />
        <MeterRow label={`${o.first} trusts ${p.first}`} value={trustOf(r, o.id)} color="var(--color-s-aqua)" />
        {r.romance > 4 && <MeterRow label="Romance" value={r.romance} color="var(--color-s-magenta)" />}
        {(r.strain ?? 0) > 3 && <MeterRow label="Strain at home" value={r.strain ?? 0} color="var(--color-s-orange)" />}
      </div>
      <p className="leading-snug text-dim">
        {kin ? `${o.first} is ${p.first}’s ${kin}. ` : ''}
        {r.interactions} meetings on record
        {r.cooperations ? `, ${r.cooperations} of them working together` : ''}
        {r.conflicts ? `, ${r.conflicts} in conflict` : ''}
        {r.betrayals ? `, and ${r.betrayals} ${r.betrayals === 1 ? 'betrayal' : 'betrayals'}` : ''}.
      </p>
      {r.strainWhy && (r.strain ?? 0) > 8 && (
        <p className="leading-snug text-dim">
          <span className="text-warn">Under strain:</span> {r.strainWhy.text}.{why && <span className="text-mute"> It goes back to day {why.day} — {why.title.toLowerCase()}.</span>}
        </p>
      )}
      {r.affair && !r.affair.known && (
        <p className="leading-snug text-mute italic">
          You alone know: {w.people[r.affair.by]?.first} has been seeing someone else since day {r.affair.since}.
        </p>
      )}
      {log.length > 0 && (
        <div>
          <div className="label mb-1">Their history</div>
          <ol className="space-y-1">
            {log.map((x, i) => (
              <li key={i} className="grid grid-cols-[3rem_0.5rem_minmax(0,1fr)] items-baseline gap-2 leading-snug">
                <span className="num text-[10.5px] text-mute">day {x.day}</span>
                <span className="h-1.5 w-1.5 self-center rounded-full" style={{ background: x.tone === 'pos' ? 'var(--color-s-aqua)' : x.tone === 'neg' ? 'var(--color-s-red)' : 'var(--color-edge)' }} />
                <span className="text-dim">{x.text}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {(mine.length > 0 || theirs.length > 0) && (
        <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
          {(
            [
              [p, o, mine],
              [o, p, theirs],
            ] as const
          ).map(([a, b, list]) => (
            <div key={a.id}>
              <div className="label mb-1">
                What {a.first} remembers of {b.first}
              </div>
              {!list.length && <div className="text-mute italic">Nothing that has stayed.</div>}
              <ul className="space-y-1">
                {list.map((m) => (
                  <li key={m.id} className="leading-snug text-dim">
                    <span style={{ color: m.valence >= 0 ? 'var(--color-s-aqua)' : 'var(--color-s-red)' }}>{MEMORY_LABEL[m.kind]}</span>
                    <span className="num text-[10.5px] text-mute"> · day {m.day}</span>
                    {m.forgiven && <span className="text-mute"> · forgiven</span>}
                    <div>{m.text}</div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {!log.length && !mine.length && !theirs.length && <p className="text-mute italic">Nothing of note has passed between them yet.</p>}
    </div>
  );
}

function Relations({ w, p }: { w: World; p: Person }) {
  const [showAll, setShowAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const all = relsFor(w, p.id)
    .filter((x) => x.o.alive || !p.alive)
    .sort((a, b) => strength(b.r) - strength(a.r));
  const notable = all.filter((x) => x.r.kind !== 'acquaintance');
  const list = showAll ? all : notable;
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs text-mute">
          {notable.length} significant {notable.length === 1 ? 'tie' : 'ties'} · {all.length - notable.length} acquaintances
        </p>
        <button type="button" className="label hover:!text-fg" onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Hide acquaintances' : 'Show everyone'}
        </button>
      </div>
      {!list.length && <Empty>{p.first} has formed no significant ties yet.</Empty>}
      <ul>
        {list.map(({ r, o }) => (
          <li key={o.id} className="border-b border-line py-2.5 last:border-0">
           <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
            <Sigil person={o} size={32} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <Who person={o} className="truncate text-[13px] font-medium" />
                <Chip color={KIND_COLOR[r.kind]}>
                  {r.bond === 'married' ? 'Married' : r.bond === 'dating' ? 'Courting' : r.mentorId ? (r.mentorId === p.id ? 'Mentor to' : 'Mentored by') : REL_LABEL[r.kind]}
                </Chip>
                {r.kin && <span className="text-[11px] text-gold-soft">{kinWord(p, o)}</span>}
              </div>
              <div className="mt-1.5">
                <AffinityBar value={r.affinity} />
              </div>
              <div className="num mt-1 flex gap-3 text-[10.5px] text-mute">
                <span title={`How much ${p.first} trusts ${o.first}`}>trusts {Math.round(trustOf(r, p.id))}</span>
                <span title={`How much ${o.first} trusts ${p.first}`}>is trusted {Math.round(trustOf(r, o.id))}</span>
                <span>{r.interactions} meetings</span>
                {r.betrayals > 0 && <span className="text-warn">{r.betrayals} betrayal{r.betrayals > 1 ? 's' : ''}</span>}
              </div>
            </div>
            <div className="text-right">
              <div className="num text-base leading-none">{strength(r)}</div>
              <div className="label mt-0.5 !text-[9px]">strength</div>
              <button type="button" className="label mt-1.5 !text-[9px] hover:!text-gold" aria-expanded={openId === o.id} onClick={() => setOpenId(openId === o.id ? null : o.id)}>
                {openId === o.id ? 'Close ▴' : 'History ▾'}
              </button>
            </div>
           </div>
            {openId === o.id && <Bond w={w} p={p} o={o} r={r} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function RecentDay({ w, p, t }: { w: World; p: Person; t: Trace }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="grid w-full grid-cols-[3.2rem_minmax(0,1fr)_auto] items-baseline gap-2 rounded px-1 py-1 text-left text-[13px] hover:bg-raise">
        <span className="num text-[11px] text-mute">day {t.day}</span>
        <span className="min-w-0 truncate">{actionLabel(w, t.action, t.targetId)}</span>
        <span className="label">{open ? 'Hide ▴' : 'Why? ▾'}</span>
      </button>
      {open && (
        <div className="mt-1.5 mb-2">
          <TraceCard w={w} p={p} t={t} />
        </div>
      )}
    </li>
  );
}

function Chronicle({ w, p }: { w: World; p: Person }) {
  return (
    <>
      {p.alive && p.recent.length > 0 && (
        <>
          <H aside="every choice, however ordinary">The last few days</H>
          <p className="mb-2 text-[12px] leading-snug text-mute">Open any day to see what {p.first} weighed, what tipped it, and what came of it.</p>
          <ul className="space-y-1.5">
            {[...p.recent].reverse().map((t) => (
              <RecentDay key={t.day} w={w} p={p} t={t} />
            ))}
          </ul>
        </>
      )}

      <H aside={`${p.decisions.length} recorded`}>Significant decisions</H>
      {!p.decisions.length && <Empty>No decisions of consequence yet.</Empty>}
      <ul className="space-y-2.5">
        {[...p.decisions]
          .reverse()
          .slice(0, 14)
          .map((d, i) => (
            <li key={i} className="grid grid-cols-[3.2rem_minmax(0,1fr)] gap-2 text-[13px]">
              <span className="num pt-0.5 text-[11px] text-mute">day {d.day}</span>
              <Inspectable w={w} p={p} t={d.trace}>
                <div className="leading-snug">{d.text}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {d.drivers.map((x) => (
                    <span key={x} className="rounded-sm bg-raise px-1.5 py-px text-[10.5px] text-dim">
                      {x}
                    </span>
                  ))}
                </div>
              </Inspectable>
            </li>
          ))}
      </ul>

      <H>Recent interactions</H>
      {!p.interactions.length && <Empty>Nothing yet.</Empty>}
      <ul className="space-y-1.5">
        {[...p.interactions]
          .reverse()
          .slice(0, 16)
          .map((x, i) => (
            <li key={i} className="grid grid-cols-[3.2rem_0.5rem_minmax(0,1fr)] items-baseline gap-2 text-[13px]">
              <span className="num text-[11px] text-mute">day {x.day}</span>
              <span className="h-1.5 w-1.5 self-center rounded-full" style={{ background: x.tone === 'pos' ? 'var(--color-s-aqua)' : x.tone === 'neg' ? 'var(--color-s-red)' : 'var(--color-edge)' }} title={x.tone === 'pos' ? 'Positive' : x.tone === 'neg' ? 'Negative' : 'Neutral'} />
              <span className="leading-snug text-dim">
                {x.text} <Who person={w.people[x.withId]} full={false} className="text-[11px] text-mute" />
              </span>
            </li>
          ))}
      </ul>

      <H aside={`${p.timeline.length} entries`}>Life timeline</H>
      <ol className="relative ml-1.5 border-l border-line">
        {[...p.timeline].reverse().map((t, i) => (
          <li key={i} className="relative py-1.5 pl-5">
            <span className="absolute top-[0.8rem] -left-[4px] h-[7px] w-[7px] rounded-full border border-panel" style={{ background: t.importance === 3 ? CATEGORY_COLOR[t.category] : 'var(--color-edge)' }} />
            <div className="num text-[10.5px] text-mute">
              day {t.day} · {t.category}
            </div>
            <div className={`leading-snug ${t.importance === 3 ? 'text-[13.5px] text-fg' : 'text-[13px] text-dim'}`}>{t.text}</div>
          </li>
        ))}
      </ol>
    </>
  );
}

export function Dossier() {
  const id = useSim((s) => s.selectedId);
  const select = useSim((s) => s.select);
  const setView = useSim((s) => s.setView);
  const w = useWorld();
  const [tab, setTab] = useState<'profile' | 'mind' | 'relations' | 'chronicle'>('profile');
  const p = id ? w.people[id] : null;
  useEffect(() => {
    if (id && !w.people[id]) select(null);
  }, [id, w, select]);
  if (!p) return null;
  const partner = p.partnerId ? w.people[p.partnerId] : null;
  const tabs = [
    ['profile', 'Profile'],
    ['mind', 'Mind'],
    ['relations', 'Relationships'],
    ['chronicle', 'Life'],
  ] as const;
  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/45" onClick={() => select(null)} aria-hidden />
      <aside className="slide-in fixed inset-y-0 right-0 z-40 flex w-full max-w-[600px] flex-col border-l border-edge bg-panel shadow-2xl" role="dialog" aria-label={`Dossier: ${p.name}`}>
        <header className="border-b border-line px-6 pt-5 pb-0">
          <div className="flex items-start gap-4">
            <Sigil person={p} size={68} ring={!!p.office} />
            <div className="min-w-0 flex-1">
              <div className="label mb-0.5 !text-gold-soft">
                Subject {p.id.slice(1).padStart(3, '0')} · {p.temperament}
              </div>
              <h2 className="font-display text-[40px] leading-[0.95] font-semibold tracking-tight">{p.name}</h2>
              <div className="mt-1.5 text-[13px] text-dim">
                {p.age} · {p.occupation}
                {p.alive ? <span className="text-mute italic"> — {p.activity.charAt(0).toLowerCase() + p.activity.slice(1)}</span> : ''}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {!p.alive && <Chip color="var(--color-bad)">{p.departedWhy === 'died' ? `Died day ${p.departedDay}` : p.departedWhy === 'left' ? `Left day ${p.departedDay}` : p.departedWhy === 'vanished' ? `Missing since day ${p.departedDay}` : `Removed day ${p.departedDay}`}</Chip>}
                {p.office && <Chip color="var(--color-gold)">Steward of {w.name}</Chip>}
                {ownsBusiness(w, p) && <Chip color="var(--color-s-blue)">Proprietor</Chip>}
                {p.alive && !p.job && <Chip color="var(--color-s-orange)">Unemployed</Chip>}
                {partner && (
                  <Chip color="var(--color-s-magenta)">
                    {p.married ? 'Married to' : 'Courting'} <Who person={partner} full={false} />
                  </Chip>
                )}
                {p.alive && !partner && p.widowedDay !== undefined && <Chip color="var(--color-s-violet)">Widowed day {p.widowedDay}</Chip>}
                {p.alive && p.griefs.some((g) => !g.relief && g.stage < 2 && g.intensity >= 25) && <Chip color="var(--color-s-violet)">In mourning</Chip>}
                {p.hardship > 0 && <Chip color="var(--color-bad)">In hardship</Chip>}
              </div>
            </div>
            <button type="button" onClick={() => select(null)} className="label -mt-1 -mr-2 p-2 hover:!text-fg" aria-label="Close dossier">
              Close ✕
            </button>
          </div>
          <dl className="mt-4 grid grid-cols-4 gap-3 border-t border-line py-3">
            {[
              ['Wealth', crowns(p.wealth)],
              ['Reputation', Math.round(p.reputation)],
              ['Influence', Math.round(p.influence)],
              ['Happiness', Math.round(p.mood.happiness)],
            ].map(([l, v]) => (
              <div key={l}>
                <dt className="label">{l}</dt>
                <dd className="num text-[15px]">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between">
            <div className="flex gap-4 sm:gap-5" role="tablist">
              {tabs.map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 pb-2 text-[13px] transition-colors ${tab === k ? 'border-gold text-fg' : 'border-transparent text-mute hover:text-dim'}`}>
                  {l}
                </button>
              ))}
            </div>
            {p.alive && (
              <button
                type="button"
                className="label pb-2 hover:!text-gold"
                onClick={() => {
                  useSim.setState({ subjectId: p.id, selectedId: null });
                  setView('god');
                }}
              >
                Intervene →
              </button>
            )}
          </div>
        </header>
        <div className="flex-1 overflow-y-auto px-6 pt-4 pb-10" key={p.id + tab}>
          {tab === 'profile' && <Profile w={w} p={p} />}
          {tab === 'mind' && <MindTab w={w} p={p} />}
          {tab === 'relations' && <Relations w={w} p={p} />}
          {tab === 'chronicle' && <Chronicle w={w} p={p} />}
        </div>
      </aside>
    </>
  );
}
