import { useState } from 'react';
import { alivePeople } from '../engine/core';
import { OCCUPATIONS, PHASE_LABEL, TEMPERAMENTS } from '../engine/data';
import { REMOVAL_INFO, bind, customEvent, decreePhase, grantMoney, remove, stimulus, summon, trigger, type RemovalMode, type Trigger } from '../engine/god';
import { randomSeedWord } from '../engine/rng';
import type { EconomicPhase, MoodKey } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { EventRow } from '../ui/Feed';
import { Transport } from '../ui/Transport';
import { Aftermath } from './Aftermath';
import { Btn, Chip, Empty, PageHeader, Panel, Sigil, crowns } from '../ui/primitives';

const PHASES: { key: EconomicPhase; note: string }[] = [
  { key: 'stable', note: 'Ordinary times' },
  { key: 'boom', note: 'Spending +40%, credit flows' },
  { key: 'inflation', note: 'Prices climb, wages lag' },
  { key: 'recession', note: 'Spending collapses, hiring stops' },
  { key: 'jobcrisis', note: 'Every firm under strain' },
  { key: 'collapse', note: 'Savings and firm cash wiped' },
  { key: 'recovery', note: 'The Bank eases credit' },
];

const ACTS: { key: Trigger; group: string; label: string; note: string; danger?: boolean }[] = [
  { key: 'festival', group: 'Major events', label: 'Community celebration', note: 'Everyone gathers; spirits lift, strangers meet.' },
  { key: 'election', group: 'Major events', label: 'Snap election', note: 'Nominations and a vote, today.' },
  { key: 'scandal', group: 'Major events', label: 'Public scandal', note: 'Expose the chosen subject — or whoever has most to hide.', danger: true },
  { key: 'goldrush', group: 'Opportunities', label: 'Rich contracts', note: 'Three lucrative contracts open for bidding.' },
  { key: 'jobfair', group: 'Opportunities', label: 'Hiring fair', note: 'Every enterprise posts a vacancy.' },
  { key: 'grant', group: 'Opportunities', label: 'Scholarship', note: 'A place to study, open to applicants.' },
  { key: 'post', group: 'Opportunities', label: 'Public post', note: 'A well-paid civic office falls vacant.' },
  { key: 'epidemic', group: 'Crises', label: 'Fever', note: 'A third fall ill; everyone suffers.', danger: true },
  { key: 'fire', group: 'Crises', label: 'Fire', note: 'A business is gutted overnight.', danger: true },
];

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label mb-1 flex justify-between">
        {label}
        {hint && <span className="tracking-normal normal-case">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function Slider({ label, value, set, min, max, step = 1, unit = '' }: { label: string; value: number; set: (v: number) => void; min: number; max: number; step?: number; unit?: string }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="text-dim">{label}</span>
        <span className={`num ${value === 0 ? 'text-mute' : 'text-fg'}`}>
          {value > 0 ? '+' : ''}
          {value}
          {unit}
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} aria-label={label} />
    </div>
  );
}

export function GodMode() {
  const w = useWorld();
  const intervene = useSim((s) => s.intervene);
  const reset = useSim((s) => s.reset);
  const openDossier = useSim((s) => s.select);
  const subjectId = useSim((s) => s.subjectId);
  const people = [...alivePeople(w)].sort((a, b) => a.name.localeCompare(b.name));
  const subject = subjectId && w.people[subjectId]?.alive ? w.people[subjectId] : null;
  const setSubject = (id: string) => useSim.setState({ subjectId: id || null });

  const [amount, setAmount] = useState(500);
  const [otherId, setOtherId] = useState('');
  const [removal, setRemoval] = useState<RemovalMode | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [seed, setSeed] = useState('');
  const [nc, setNc] = useState({ name: '', age: 30, occupation: '', temperament: '', wealth: 600 });
  const blank = { title: '', text: '', everyone: true, ids: [] as string[], happiness: 0, stress: 0, wealth: 0, reputation: 0, trust: 0 };
  const [ce, setCe] = useState(blank);
  const [flash, setFlash] = useState('');
  // Crises take two presses: the first arms, the second fires.
  const [armed, setArmed] = useState<Trigger | null>(null);
  const done = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash((f) => (f === msg ? '' : f)), 2600);
  };
  const other = otherId && otherId !== subject?.id ? w.people[otherId] : null;
  const divine = w.events.filter((e) => e.category === 'divine').slice(-8).reverse();
  const ceTargets = ce.everyone ? people.length : ce.ids.filter((id) => w.people[id]?.alive).length;
  const ceEmpty = !ce.happiness && !ce.stress && !ce.wealth && !ce.reputation && !ce.trust;

  return (
    <div>
      <PageHeader numeral="VI" title="God Mode">
        You are not a resident of {w.name}. You are the weather, the luck and the unexplained. Everything you do here is entered in the Event Archive.
      </PageHeader>

      <div aria-live="polite" className={`pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded border border-gold-soft bg-gold-deep px-4 py-2 text-[13px] text-gold shadow-xl transition-opacity duration-300 ${flash ? 'opacity-100' : 'opacity-0'}`}>
        {flash || ' '}
      </div>

      <Aftermath />

      <div className="grid gap-5 xl:grid-cols-2">
        {/* ---------------------------------------------------------------- */}
        <Panel boxed title="Time" aside={<span className="num">day {w.day}</span>}>
          <Transport jumps={[1, 7, 30, 100]} />
          <p className="mt-3 text-xs text-mute">Run continuously, or jump ahead. A hundred days takes a few seconds to compute; the society is saved automatically in this browser.</p>
        </Panel>

        <Panel boxed title="Economic conditions" aside={<span>now: {PHASE_LABEL[w.economy.phase]}</span>}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PHASES.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  intervene((x) => decreePhase(x, p.key));
                  done(`Decreed: ${PHASE_LABEL[p.key]}`);
                }}
                aria-pressed={w.economy.phase === p.key}
                className={`rounded-[3px] border px-2.5 py-2 text-left transition-colors ${w.economy.phase === p.key ? 'border-gold-soft bg-gold-deep' : 'border-line bg-raise hover:border-edge'}`}
              >
                <div className={`text-[13px] font-medium ${w.economy.phase === p.key ? 'text-gold' : ''}`}>{PHASE_LABEL[p.key]}</div>
                <div className="mt-0.5 text-[10.5px] leading-tight text-mute">{p.note}</div>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                intervene((x) => stimulus(x, 200));
                done('200 crowns to every household');
              }}
              className="rounded-[3px] border border-line bg-raise px-2.5 py-2 text-left transition-colors hover:border-edge"
            >
              <div className="text-[13px] font-medium">Coins from the sky</div>
              <div className="mt-0.5 text-[10.5px] leading-tight text-mute">200 cr to everyone. Prices will notice.</div>
            </button>
          </div>
        </Panel>

        {/* ---------------------------------------------------------------- */}
        <Panel boxed title="Events, opportunities and crises" className="xl:col-span-2">
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-3">
            {['Major events', 'Opportunities', 'Crises'].map((g) => (
              <div key={g}>
                <div className="label mb-2 !text-gold-soft">{g}</div>
                <div className="space-y-2">
                  {ACTS.filter((a) => a.group === g).map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      onClick={() => {
                        if (a.danger && armed !== a.key) {
                          setArmed(a.key);
                          setTimeout(() => setArmed((k) => (k === a.key ? null : k)), 5000);
                          return;
                        }
                        setArmed(null);
                        intervene((x) => trigger(x, a.key, a.key === 'scandal' ? (subject?.id ?? undefined) : undefined), `${a.label}${a.key === 'scandal' && subject ? `: ${subject.name}` : ''}`);
                        done(`${a.label}${a.key === 'scandal' && subject ? `: ${subject.name}` : ''}`);
                      }}
                      data-armed={armed === a.key || undefined}
                      className={`flex w-full items-baseline justify-between gap-3 rounded-[3px] border px-3 py-2 text-left transition-colors ${a.danger ? 'border-danger-line bg-danger hover:brightness-110' : 'border-line bg-raise hover:border-edge'}`}
                    >
                      <span className={`text-[13px] font-medium ${a.danger ? 'text-warn' : ''}`}>{armed === a.key ? `Press again to confirm` : a.label}</span>
                      <span className="text-right text-[11px] leading-tight text-mute">{armed === a.key ? `${a.label}: this cannot be undone.` : a.note}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        {/* ---------------------------------------------------------------- */}
        <Panel boxed title="An individual">
          <Field label="Subject">
            <select className="field" value={subject?.id ?? ''} onChange={(e) => setSubject(e.target.value)}>
              <option value="">Choose someone…</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.occupation}, {crowns(p.wealth)}
                </option>
              ))}
            </select>
          </Field>
          {!subject ? (
            <Empty>Choose a resident to give, take, bind or remove.</Empty>
          ) : (
            <>
              <div className="mt-4 flex items-center gap-3">
                <Sigil person={subject} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-xl leading-tight font-semibold">{subject.name}</div>
                  <div className="num text-xs text-dim">
                    {crowns(subject.wealth)} · happiness {Math.round(subject.mood.happiness)} · reputation {Math.round(subject.reputation)}
                  </div>
                </div>
                <Btn small tone="ghost" onClick={() => openDossier(subject.id)}>
                  Dossier
                </Btn>
              </div>

              <div className="mt-4 border-t border-line pt-4">
                <div className="label mb-2">Money</div>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="number" min={1} step={50} className="field num !w-28" value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))} aria-label="Amount in crowns" />
                  {[100, 500, 2000].map((v) => (
                    <Btn key={v} small tone="ghost" active={amount === v} onClick={() => setAmount(v)}>
                      {v}
                    </Btn>
                  ))}
                  <span className="flex-1" />
                  <Btn
                    tone="gold"
                    disabled={!amount}
                    onClick={() => {
                      intervene((x) => grantMoney(x, subject.id, amount));
                      done(`Gave ${crowns(amount)} to ${subject.first}`);
                    }}
                  >
                    Give
                  </Btn>
                  <Btn
                    tone="danger"
                    disabled={!amount || subject.wealth < 1}
                    onClick={() => {
                      intervene((x) => grantMoney(x, subject.id, -amount));
                      done(`Took ${crowns(Math.min(amount, subject.wealth))} from ${subject.first}`);
                    }}
                  >
                    Take
                  </Btn>
                </div>
              </div>

              <div className="mt-4 border-t border-line pt-4">
                <div className="label mb-2">Bind to another</div>
                <div className="flex flex-wrap items-center gap-2">
                  <select className="field !w-auto min-w-[10rem] flex-1" value={otherId} onChange={(e) => setOtherId(e.target.value)} aria-label="Second person">
                    <option value="">Choose a second person…</option>
                    {people
                      .filter((p) => p.id !== subject.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                  {(
                    [
                      ['befriend', 'Befriend'],
                      ['enamour', 'Enamour'],
                      ['estrange', 'Estrange'],
                    ] as const
                  ).map(([mode, label]) => (
                    <Btn
                      key={mode}
                      small
                      tone={mode === 'estrange' ? 'danger' : 'default'}
                      disabled={!other}
                      onClick={() => {
                        intervene((x) => bind(x, subject.id, other!.id, mode));
                        done(`${label}: ${subject.first} & ${other!.first}`);
                      }}
                    >
                      {label}
                    </Btn>
                  ))}
                </div>
              </div>

              <div className="mt-4 border-t border-line pt-4" data-testid="removal">
                <div className="label mb-2">Remove {subject.first} from the world</div>
                <p className="mb-2.5 text-xs leading-snug text-mute">There are four ways for someone to be gone, and the people left behind respond to each differently.</p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {(Object.keys(REMOVAL_INFO) as RemovalMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      data-removal={m}
                      aria-pressed={removal === m}
                      onClick={() => setRemoval(removal === m ? null : m)}
                      className={`rounded-[3px] border px-3 py-2 text-left transition-colors ${removal === m ? 'border-bad/70 bg-bad/10' : 'border-line bg-raise hover:border-edge'}`}
                    >
                      <span className="block text-[13px] font-medium">{REMOVAL_INFO[m].label}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-mute">{REMOVAL_INFO[m].note}</span>
                    </button>
                  ))}
                </div>
                {removal && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-dim">
                      {REMOVAL_INFO[removal].label}: this cannot be undone.
                    </span>
                    <span className="flex gap-2">
                      <Btn small tone="ghost" onClick={() => setRemoval(null)}>
                        Cancel
                      </Btn>
                      <Btn
                        small
                        tone="danger"
                        onClick={() => {
                          const name = subject.name;
                          const mode = removal;
                          intervene((x) => remove(x, subject.id, mode));
                          setRemoval(null);
                          setSubject('');
                          done(mode === 'death' ? `${name} has died` : mode === 'disappearance' ? `${name} has vanished` : mode === 'obliterate' ? 'The record has been amended' : `${name} is gone`);
                        }}
                      >
                        Confirm — {REMOVAL_INFO[removal].label.toLowerCase()}
                      </Btn>
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
        </Panel>

        {/* ---------------------------------------------------------------- */}
        <Panel boxed title="Introduce a new character">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name" hint="blank = generated">
              <input className="field" value={nc.name} maxLength={40} placeholder="e.g. Ada Lovell" onChange={(e) => setNc({ ...nc, name: e.target.value })} />
            </Field>
            <Field label="Age">
              <input type="number" min={18} max={85} className="field num" value={nc.age} onChange={(e) => setNc({ ...nc, age: Number(e.target.value) })} />
            </Field>
            <Field label="Occupation">
              <select className="field" value={nc.occupation} onChange={(e) => setNc({ ...nc, occupation: e.target.value })}>
                <option value="">Any</option>
                {[...OCCUPATIONS]
                  .sort((a, b) => a.title.localeCompare(b.title))
                  .map((o) => (
                    <option key={o.title}>{o.title}</option>
                  ))}
              </select>
            </Field>
            <Field label="Temperament">
              <select className="field" value={nc.temperament} onChange={(e) => setNc({ ...nc, temperament: e.target.value })}>
                <option value="">Any</option>
                {TEMPERAMENTS.map((t) => (
                  <option key={t.name}>{t.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Starting wealth" hint="crowns">
              <input type="number" min={0} step={100} className="field num" value={nc.wealth} onChange={(e) => setNc({ ...nc, wealth: Math.max(0, Number(e.target.value)) })} />
            </Field>
            <div className="flex items-end gap-2">
              <Btn
                tone="gold"
                className="flex-1"
                onClick={() => {
                  let name = '';
                  intervene((x) => {
                    const p = summon(x, { name: nc.name || undefined, age: Math.max(18, Math.min(85, nc.age || 30)), occupation: nc.occupation || undefined, temperament: nc.temperament || undefined, wealth: nc.wealth });
                    name = p.name;
                    useSim.setState({ subjectId: p.id });
                  });
                  setNc({ ...nc, name: '' });
                  done(`${name} has arrived`);
                }}
              >
                Introduce
              </Btn>
              <Btn
                title="Introduce a wholly random stranger"
                onClick={() => {
                  let name = '';
                  intervene((x) => {
                    name = summon(x, {}).name;
                  });
                  done(`${name} has arrived`);
                }}
              >
                Random
              </Btn>
            </div>
          </div>
          <p className="mt-3 text-xs text-mute">Newcomers arrive knowing no one, with a personality drawn around the temperament you choose. What they become is up to them.</p>
        </Panel>

        {/* ---------------------------------------------------------------- */}
        <Panel boxed title="Custom event creator" className="xl:col-span-2">
          <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
            <div className="space-y-3">
              <Field label="Headline">
                <input className="field" value={ce.title} maxLength={80} placeholder="A comet crosses the sky" onChange={(e) => setCe({ ...ce, title: e.target.value })} />
              </Field>
              <Field label="What happened">
                <textarea className="field min-h-[4.5rem] resize-y" value={ce.text} maxLength={400} placeholder="For three nights a comet hung over the town. Some took it as a blessing." onChange={(e) => setCe({ ...ce, text: e.target.value })} />
              </Field>
              <div>
                <div className="label mb-1.5">Who is affected</div>
                <div className="flex gap-1.5">
                  <Chip active={ce.everyone} onClick={() => setCe({ ...ce, everyone: true })}>
                    Everyone
                  </Chip>
                  <Chip active={!ce.everyone} onClick={() => setCe({ ...ce, everyone: false, ids: ce.ids.length ? ce.ids : subject ? [subject.id] : [] })}>
                    Chosen individuals <span className="num text-mute">{ce.everyone ? '' : ceTargets}</span>
                  </Chip>
                </div>
                {!ce.everyone && (
                  <div className="mt-2 flex max-h-32 flex-wrap gap-1 overflow-y-auto rounded border border-line bg-ink p-2">
                    {people.map((p) => {
                      const on = ce.ids.includes(p.id);
                      return (
                        <Chip key={p.id} active={on} onClick={() => setCe({ ...ce, ids: on ? ce.ids.filter((x) => x !== p.id) : [...ce.ids, p.id] })}>
                          {p.name}
                        </Chip>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-3.5">
              <div className="label">Measurable consequences, per person</div>
              <Slider label="Happiness" value={ce.happiness} set={(v) => setCe({ ...ce, happiness: v })} min={-40} max={40} />
              <Slider label="Stress" value={ce.stress} set={(v) => setCe({ ...ce, stress: v })} min={-40} max={40} />
              <Slider label="Wealth" value={ce.wealth} set={(v) => setCe({ ...ce, wealth: v })} min={-2000} max={2000} step={50} unit=" cr" />
              <Slider label="Reputation" value={ce.reputation} set={(v) => setCe({ ...ce, reputation: v })} min={-30} max={30} />
              <Slider label="Trust among those affected" value={ce.trust} set={(v) => setCe({ ...ce, trust: v })} min={-30} max={30} />
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-mute">{ceEmpty ? 'Set at least one consequence — events must matter.' : `Will affect ${ceTargets} ${ceTargets === 1 ? 'person' : 'people'}.`}</span>
                <Btn
                  tone="gold"
                  disabled={ceEmpty || !ceTargets}
                  onClick={() => {
                    intervene((x) =>
                      customEvent(x, {
                        title: ce.title.trim(),
                        text: ce.text.trim(),
                        targets: ce.everyone ? 'all' : ce.ids,
                        mood: { happiness: ce.happiness, stress: ce.stress } as Partial<Record<MoodKey, number>>,
                        wealth: ce.wealth,
                        reputation: ce.reputation,
                        trust: ce.trust,
                      }),
                    );
                    done(`It is done: ${ce.title.trim() || 'an act of God'}`);
                    setCe(blank);
                  }}
                >
                  Let it be so
                </Btn>
              </div>
            </div>
          </div>
        </Panel>

        {/* ---------------------------------------------------------------- */}
        <Panel boxed title="Your interventions" aside={<span className="num">{w.interventions} in all</span>} pad={false}>
          {!divine.length ? <Empty>You have not interfered. Yet.</Empty> : divine.map((ev) => <EventRow key={ev.id} w={w} ev={ev} dense />)}
        </Panel>

        <Panel boxed title="A new society">
          <p className="text-[13px] text-dim">
            This world grew from the seed <span className="num rounded-sm bg-raise px-1.5 py-0.5 text-fg">{w.seed}</span>. The same seed always produces the same hundred people and — if you never interfere — the same history.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[12rem] flex-1">
              <Field label="Seed for the next world" hint="blank = random">
                <input className="field num" value={seed} maxLength={48} placeholder={w.seed} onChange={(e) => setSeed(e.target.value)} />
              </Field>
            </div>
            <Btn small tone="ghost" onClick={() => setSeed(randomSeedWord())}>
              Suggest
            </Btn>
            <Btn small tone="ghost" onClick={() => setSeed(w.seed)} title="Replay this world from day 0">
              Same seed
            </Btn>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
            <span className="text-xs text-mute">Erases {w.name} and all {w.day} days of its history. This cannot be undone.</span>
            {confirmReset ? (
              <span className="flex gap-2">
                <Btn small tone="ghost" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Btn>
                <Btn
                  small
                  tone="danger"
                  onClick={() => {
                    reset(seed);
                    setSeed('');
                    setConfirmReset(false);
                    done('A fresh society has been founded');
                  }}
                >
                  Erase and begin again
                </Btn>
              </span>
            ) : (
              <Btn small tone="danger" onClick={() => setConfirmReset(true)}>
                Reset society…
              </Btn>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
