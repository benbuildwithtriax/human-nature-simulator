import { useEffect, useState } from 'react';
import { BASE_NEED, ownsBusiness } from '../engine/core';
import { TRAIT_LABEL } from '../engine/data';
import { REL_LABEL, strength, trustOf } from '../engine/relationships';
import { MOOD_KEYS, TRAIT_KEYS, type Person, type Relationship, type Trace, type World } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { Sparkline } from './charts';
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

function Profile({ w, p }: { w: World; p: Person }) {
  const need = BASE_NEED * w.economy.priceIndex;
  const firm = ownsBusiness(w, p);
  const rec = p.record;
  return (
    <>
      <p className="font-display text-[17px] leading-snug text-fg/90">{p.bio}</p>

      <H>Current state</H>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3">
        {MOOD_KEYS.map((k) => (
          <MeterRow key={k} label={MOOD_LABEL[k]} value={p.mood[k]} color={k === 'stress' || k === 'loneliness' ? 'var(--color-s-orange)' : 'var(--color-s-aqua)'} />
        ))}
      </div>

      <H aside="0–100 · tick marks the average">Personality</H>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3">
        {TRAIT_KEYS.map((k) => (
          <MeterRow key={k} label={TRAIT_LABEL[k]} value={p.traits[k]} mid />
        ))}
        <MeterRow label="Professional skill" value={p.skill} color="var(--color-dim)" />
      </div>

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
      {p.hardship > 0 && <p className="mt-2 text-xs text-[#f0a3a3]">Unable to cover the cost of living for {p.hardship} {p.hardship === 1 ? 'day' : 'days'}.</p>}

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

function Relations({ w, p }: { w: World; p: Person }) {
  const [showAll, setShowAll] = useState(false);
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
      <ul className="space-y-1">
        {list.map(({ r, o }) => (
          <li key={o.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded border border-transparent px-2 py-2 hover:border-line hover:bg-raise">
            <Sigil person={o} size={32} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <Who person={o} className="truncate text-[13px] font-medium" />
                <Chip color={KIND_COLOR[r.kind]}>
                  {r.bond === 'married' ? 'Married' : r.bond === 'dating' ? 'Courting' : r.mentorId ? (r.mentorId === p.id ? 'Mentor to' : 'Mentored by') : REL_LABEL[r.kind]}
                </Chip>
              </div>
              <div className="mt-1.5">
                <AffinityBar value={r.affinity} />
              </div>
              <div className="num mt-1 flex gap-3 text-[10.5px] text-mute">
                <span title={`How much ${p.first} trusts ${o.first}`}>trusts {Math.round(trustOf(r, p.id))}</span>
                <span title={`How much ${o.first} trusts ${p.first}`}>is trusted {Math.round(trustOf(r, o.id))}</span>
                <span>{r.interactions} meetings</span>
                {r.betrayals > 0 && <span className="text-[#f0a3a3]">{r.betrayals} betrayal{r.betrayals > 1 ? 's' : ''}</span>}
              </div>
            </div>
            <div className="text-right">
              <div className="num text-base leading-none">{strength(r)}</div>
              <div className="label mt-0.5 !text-[9px]">strength</div>
            </div>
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
      <aside className="slide-in fixed inset-y-0 right-0 z-40 flex w-full max-w-[560px] flex-col border-l border-edge bg-panel shadow-2xl" role="dialog" aria-label={`Dossier: ${p.name}`}>
        <header className="border-b border-line px-6 pt-5 pb-0">
          <div className="flex items-start gap-4">
            <Sigil person={p} size={68} ring={!!p.office} />
            <div className="min-w-0 flex-1">
              <div className="label mb-0.5 !text-gold-soft">
                Subject {p.id.slice(1).padStart(3, '0')} · {p.temperament}
              </div>
              <h2 className="font-display text-[32px] leading-none font-semibold tracking-tight">{p.name}</h2>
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
