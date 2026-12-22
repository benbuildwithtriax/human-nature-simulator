import { useState } from 'react';
import { DRIVE_LABEL, describeDrive, driveDegree } from '../engine/inner';
import { GRIEF_STYLE_TEXT } from '../engine/loss';
import { MEMORY_LABEL } from '../engine/memory';
import { ACTION_LABEL, type ActionType } from '../engine/mind';
import { circleOf, powerFor } from '../engine/politics';
import { DRIVE_KEYS, type Factor, type Grief, type Person, type Trace, type World } from '../engine/types';
import { Chip, Empty, Meter, Who } from './primitives';

const POS = 'var(--color-s-aqua)';
const NEG = 'var(--color-s-red)';

function H({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mt-6 mb-3 flex items-baseline justify-between gap-3 border-b border-line pb-1.5 first:mt-0">
      <h3 className="label !text-gold-soft">{children}</h3>
      {aside && <span className="num text-right text-[11px] text-mute">{aside}</span>}
    </div>
  );
}

const KIND_WORD: Record<Factor['kind'], string> = {
  trait: 'character',
  state: 'state of mind',
  money: 'money',
  bond: 'relationship',
  memory: 'memory',
  motive: 'private motive',
  goal: 'ambition',
  grief: 'grief',
  situation: 'circumstance',
};

export function actionLabel(w: World, action: string, targetId?: string): React.ReactNode {
  const [type, style] = action.split(':');
  const base = ACTION_LABEL[type as ActionType] ?? type;
  const target = targetId ? w.people[targetId] : undefined;
  const styled = type === 'campaign' && style ? `Campaign — ${style === 'patronage' ? 'buying goodwill' : style === 'coalition' ? 'courting a circle' : 'canvassing'}` : base;
  if (!target) return styled;
  return (
    <>
      {styled}
      {type === 'campaign' ? ' · ' : ' '}
      <Who person={target} full={false} />
    </>
  );
}

function FactorBars({ p, factors, max }: { p: Person; factors: Factor[]; max: number }) {
  return (
    <ul className="space-y-1.5">
      {factors.map((f, i) => {
        // A private motive stays unnamed until behaviour has made it evident.
        const hidden = f.d && !p.inner.revealed[f.d];
        return (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_5.5rem_2.6rem] items-center gap-2 text-[12.5px]">
            <span className="min-w-0 truncate" title={hidden ? 'Something moved this choice that their behaviour has not yet made plain.' : `${f.label} (${KIND_WORD[f.kind]})`}>
              <span className={hidden ? 'text-mute italic' : ''}>{hidden ? 'something unspoken' : f.label}</span>
              <span className="ml-1.5 text-[10px] text-mute">{KIND_WORD[f.kind]}</span>
            </span>
            <span className="h-[5px] overflow-hidden rounded-full bg-line">
              <span className="block h-full rounded-full" style={{ width: `${Math.max(4, (Math.abs(f.v) / max) * 100)}%`, background: f.v >= 0 ? POS : NEG }} />
            </span>
            <span className="num text-right text-[11px] text-dim">
              {f.v >= 0 ? '+' : '−'}
              {Math.abs(f.v).toFixed(2)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const signed = (n: number, digits = 0) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}`;

/** The Decision Inspector: one choice, laid out exactly as it was scored. */
export function TraceCard({ w, p, t }: { w: World; p: Person; t: Trace }) {
  const pos = t.factors.filter((f) => f.v > 0).sort((a, b) => b.v - a.v);
  const neg = t.factors.filter((f) => f.v < 0).sort((a, b) => a.v - b.v);
  const max = Math.max(0.01, ...t.factors.map((f) => Math.abs(f.v)));
  const target = t.targetId ? w.people[t.targetId] : undefined;
  const o = t.outcome;
  const changes: [string, number, number][] = o
    ? ([
        ['wealth', o.wealth, 0],
        ['happiness', o.happiness, 1],
        ['stress', o.stress, 1],
        ['reputation', o.reputation, 1],
        ...(o.affinity !== undefined ? ([['affinity between them', o.affinity, 1]] as [string, number, number][]) : []),
        ...(o.trusts !== undefined && target ? ([[`trust in ${target.first}`, o.trusts, 1]] as [string, number, number][]) : []),
        ...(o.trusted !== undefined && target ? ([[`${target.first}’s trust in them`, o.trusted, 1]] as [string, number, number][]) : []),
      ] as [string, number, number][]).filter(([, v]) => Math.abs(v) >= 0.05)
    : [];
  return (
    <div className="rounded border border-line bg-ink/40 px-3.5 py-3" data-testid="decision-inspector">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="text-[13.5px] font-medium">{actionLabel(w, t.action, t.targetId)}</div>
        <div className="num text-[11px] text-mute" title="How strongly the option scored, and how likely it was to be the one chosen that day.">
          score {t.score.toFixed(2)} · {Math.round(t.p * 100)}% likely
        </div>
      </div>

      {pos.length > 0 && (
        <>
          <div className="label mt-3 mb-1.5">Drawn toward it by</div>
          <FactorBars p={p} factors={pos} max={max} />
        </>
      )}
      {neg.length > 0 && (
        <>
          <div className="label mt-3 mb-1.5">Held back by</div>
          <FactorBars p={p} factors={neg} max={max} />
        </>
      )}

      {t.memories.length > 0 && (
        <>
          <div className="label mt-3 mb-1.5">Memories that weighed</div>
          <ul className="space-y-1 text-[12.5px]">
            {t.memories.map((m, i) => (
              <li key={i} className="grid grid-cols-[3rem_minmax(0,1fr)_2.6rem] gap-2">
                <span className="num text-[11px] text-mute">day {m.day}</span>
                <span className="leading-snug text-dim">{m.text}</span>
                <span className="num text-right text-[11px] text-dim">{signed(m.v, 2)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {t.bond && target && (
        <div className="mt-3 text-[12px] text-dim">
          <span className="label mr-2">Standing with {target.first} that day</span>
          <span className="num">
            affinity {Math.round(t.bond.affinity)} · trusted them {Math.round(t.bond.trusts)} · was trusted {Math.round(t.bond.trusted)}
          </span>
        </div>
      )}

      {t.alts.length > 0 && (
        <>
          <div className="label mt-3 mb-1.5">Also considered</div>
          <ul className="space-y-1 text-[12.5px]">
            {t.alts.map((a, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 text-dim">
                <span className="min-w-0 truncate">{actionLabel(w, a.action, a.targetId)}</span>
                <span className="num shrink-0 text-[11px] text-mute">
                  score {a.score.toFixed(2)} · {Math.round(a.p * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {o && (
        <>
          <div className="label mt-3 mb-1.5">What followed that day</div>
          {changes.length === 0 && o.notes.length === 0 ? (
            <p className="text-[12.5px] text-mute">Nothing measurable changed.</p>
          ) : (
            <>
              {changes.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-dim">
                  {changes.map(([l, v, digits]) => (
                    <span key={l}>
                      {l} <span className="num text-fg">{signed(v, digits)}</span>
                    </span>
                  ))}
                </div>
              )}
              {o.notes.length > 0 && <p className="mt-1 text-[12.5px] text-dim">Recorded: {o.notes.join(' · ')}.</p>}
            </>
          )}
        </>
      )}
      <p className="mt-3 border-t border-line pt-2 text-[10.5px] leading-snug text-mute">Every figure above is taken from the calculation that made the choice, and from measuring the day that followed. Nothing is reconstructed afterwards.</p>
    </div>
  );
}

/** A decision that can be opened to show how it was reached. */
export function Inspectable({ w, p, t, children }: { w: World; p: Person; t?: Trace; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!t) return <>{children}</>;
  return (
    <div>
      {children}
      <button type="button" className="label mt-1.5 hover:!text-gold" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        {open ? 'Hide the reasoning ▴' : 'Why? Inspect the decision ▾'}
      </button>
      {open && (
        <div className="mt-2">
          <TraceCard w={w} p={p} t={t} />
        </div>
      )}
    </div>
  );
}

const CAUSE_TEXT: Record<Grief['cause'], string> = { death: 'died', disappearance: 'disappeared', absence: 'was taken from the world', departure: 'left town' };

function GriefRow({ w, p, g }: { w: World; p: Person; g: Grief }) {
  const gone = w.people[g.about];
  if (!gone) return null;
  const since = w.day - g.day;
  if (g.relief)
    return (
      <li className="text-[13px] leading-snug text-dim">
        <span className="num mr-2 text-[11px] text-mute">day {g.day}</span>
        When <Who person={gone} /> ({g.role}) {CAUSE_TEXT[g.cause]}, {p.first} felt something closer to relief than sorrow.
      </li>
    );
  const stage = g.stage === 2 ? `Came to terms with it on day ${g.adaptedDay ?? '—'}` : g.stage === 1 ? 'Finding their feet again' : g.hope > 25 ? 'Still hoping for a return' : 'In the thick of it';
  return (
    <li>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
        <span>
          <Who person={gone} /> <span className="text-dim">— {g.role}, {CAUSE_TEXT[g.cause]} day {g.day}</span>
        </span>
        <Chip color={g.stage === 2 ? 'var(--color-mute)' : 'var(--color-s-violet)'}>{stage}</Chip>
      </div>
      <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <Meter value={g.intensity} color="var(--color-s-violet)" />
        <span className="num text-[11px] text-dim" title="Weight of the loss now, against its worst">
          {Math.round(g.intensity)} <span className="text-mute">of {Math.round(g.peak)} at worst</span>
        </span>
      </div>
      <p className="mt-1 text-[12px] leading-snug text-mute">
        {since} {since === 1 ? 'day' : 'days'} on. {g.stage < 2 ? `${p.first} ${GRIEF_STYLE_TEXT[g.style]}. ` : ''}
        {g.hope > 25 ? `Hope of a return: ${Math.round(g.hope)} of 100. ` : g.cause === 'disappearance' && g.stage < 2 ? 'Has stopped expecting a return. ' : ''}
        {g.searched > 0 ? `Spent ${g.searched} ${g.searched === 1 ? 'day' : 'days'} searching. ` : ''}
        {g.comforted > 0 ? `Friends have kept them company ${g.comforted} ${g.comforted === 1 ? 'time' : 'times'} since.` : g.stage < 2 ? 'Nobody has yet come to sit with them.' : ''}
      </p>
    </li>
  );
}

const POWER_ROWS: [keyof ReturnType<typeof powerFor>, string][] = [
  ['reputation', 'Reputation'],
  ['wealth', 'Wealth, relative to others'],
  ['connections', 'People on good terms'],
  ['charisma', 'Force of personality'],
  ['office', 'Public office'],
  ['enterprise', 'Enterprise and staff'],
  ['circle', 'Standing in a circle'],
];

export function MindTab({ w, p }: { w: World; p: Person }) {
  const [allMem, setAllMem] = useState(false);
  const revealed = DRIVE_KEYS.filter((k) => p.inner.revealed[k]);
  const hidden = DRIVE_KEYS.length - revealed.length;
  const mems = [...p.memories].sort((a, b) => b.strength - a.strength);
  const shown = allMem ? mems : mems.slice(0, 8);
  const griefs = [...p.griefs].sort((a, b) => b.day - a.day);
  const power = powerFor(w, p);
  const circle = p.alive ? circleOf(w, p.id) : undefined;
  const maxPower = Math.max(1, ...POWER_ROWS.map(([k]) => power[k]));
  return (
    <>
      <H aside={`${revealed.length} of ${DRIVE_KEYS.length} evident`}>Private motivations</H>
      <p className="mb-3 text-[12px] leading-snug text-mute">What drives {p.first} beneath the surface. Nothing here is shown until {p.first}’s own conduct has given it away.</p>
      {!revealed.length && <Empty>{p.first} has not yet done anything that betrays a private motive. Watch what they choose.</Empty>}
      <ul className="space-y-3.5">
        {revealed.map((k) => {
          const v = p.inner.drives[k];
          const r = p.inner.revealed[k]!;
          return (
            <li key={k} data-testid="drive">
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="text-[13px] font-medium">{DRIVE_LABEL[k]}</span>
                <span className="text-[11px] text-dim">
                  {driveDegree(v)} · {v >= 50 ? 'high' : 'low'} <span className="num text-mute">{Math.round(v)}</span>
                </span>
              </div>
              <Meter value={v} mid />
              <p className="mt-1 text-[12px] leading-snug text-dim">
                {p.first} {describeDrive(p, k)}.
              </p>
              <p className="text-[11px] leading-snug text-mute">
                Evident since day {r.day}: {r.by}
              </p>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && revealed.length > 0 && (
        <p className="mt-3 text-[12px] text-mute italic">
          {hidden} other {hidden === 1 ? 'motive has' : 'motives have'} given no sign — unremarkable, or not yet acted upon.
        </p>
      )}

      {griefs.length > 0 && (
        <>
          <H aside={`${griefs.filter((g) => !g.relief && g.stage < 2).length} unresolved`}>Losses</H>
          <ul className="space-y-4">
            {griefs.map((g) => (
              <GriefRow key={g.about} w={w} p={p} g={g} />
            ))}
          </ul>
        </>
      )}

      <H aside={`${mems.length} held · strongest first`}>What {p.first} remembers</H>
      <p className="mb-3 text-[12px] leading-snug text-mute">Memories fade unless they are reinforced; the deepest never quite go. They change whom {p.first} trusts, helps and avoids.</p>
      {!mems.length && <Empty>Nothing has yet left a mark.</Empty>}
      <ul className="space-y-2.5">
        {shown.map((m) => {
          const about = m.about ? w.people[m.about] : undefined;
          return (
            <li key={m.id} className="grid grid-cols-[3rem_minmax(0,1fr)_4.5rem] items-start gap-2 text-[13px]" data-testid="memory">
              <span className="num pt-0.5 text-[11px] text-mute">day {m.day}</span>
              <div className="min-w-0">
                <div className="leading-snug">{m.text}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-mute">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.forgiven ? 'var(--color-edge)' : m.valence >= 0 ? POS : NEG }} />
                    {MEMORY_LABEL[m.kind]}
                  </span>
                  {about && <Who person={about} full={false} className="text-[10.5px]" />}
                  {m.reinforced > 0 && <span title="Times this memory has been brought back or added to">reinforced ×{m.reinforced}</span>}
                  {m.forgiven && <span className="italic">forgiven</span>}
                </div>
              </div>
              <div className="pt-1.5" title={`How readily it comes to mind: ${Math.round(m.strength)} of 100 (felt at ${Math.round(m.intensity)} when it happened)`}>
                <Meter value={m.strength} color={m.forgiven ? 'var(--color-edge)' : m.valence >= 0 ? POS : NEG} />
                <div className="num mt-0.5 text-right text-[10px] text-mute">{Math.round(m.strength)}</div>
              </div>
            </li>
          );
        })}
      </ul>
      {mems.length > 8 && (
        <button type="button" className="label mt-3 hover:!text-fg" onClick={() => setAllMem((x) => !x)}>
          {allMem ? 'Show the strongest only' : `Show all ${mems.length}`}
        </button>
      )}

      {p.alive && (
        <>
          <H aside={`adds up to ${Math.round(power.total)} · now ${Math.round(p.influence)}`}>Where their influence comes from</H>
          <ul className="space-y-1.5">
            {POWER_ROWS.filter(([k]) => power[k] > 0.05).map(([k, l]) => (
              <li key={k} className="grid grid-cols-[minmax(0,1fr)_6.5rem_2.2rem] items-center gap-2 text-[12.5px]">
                <span className="truncate text-dim">{l}</span>
                <span className="h-[5px] overflow-hidden rounded-full bg-line">
                  <span className="block h-full rounded-full bg-gold" style={{ width: `${(power[k] / maxPower) * 100}%` }} />
                </span>
                <span className="num text-right text-[11px] text-dim">{power[k].toFixed(1)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] leading-snug text-mute">
            {circle ? (
              circle.leaderId === p.id ? (
                <>
                  Leads a circle of {circle.members.length}:{' '}
                  {circle.members
                    .filter((id) => id !== p.id)
                    .map((id, i) => (
                      <span key={id}>
                        {i > 0 && ', '}
                        <Who person={w.people[id]} full={false} />
                      </span>
                    ))}
                  .
                </>
              ) : (
                <>
                  Belongs to the circle around <Who person={w.people[circle.leaderId]} />.
                </>
              )
            ) : (
              'Belongs to no circle of close friends.'
            )}{' '}
            Influence drifts toward the total above; it is never fixed.
          </p>
        </>
      )}
    </>
  );
}
