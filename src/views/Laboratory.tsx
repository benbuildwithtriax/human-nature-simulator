import { useEffect, useMemo, useRef, useState } from 'react';
import { PHASE_LABEL } from '../engine/data';
import {
  INTERVENTION_INFO,
  METRICS,
  advanceArm,
  divergedOn,
  finishArm,
  replicaBase,
  replicaLabel,
  startArm,
  toCSV,
  type Arm,
  type ArmRun,
  type ArmSummary,
  type ExperimentResult,
  type Intervention,
  type InterventionKind,
  type Replication,
} from '../engine/experiment';
import { createWorld } from '../engine/generator';
import { REMOVAL_INFO, type RemovalMode } from '../engine/god';
import { randomSeedWord } from '../engine/rng';
import type { EconomicPhase } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { LineChart } from '../ui/charts';
import { Btn, Chip, Empty, PageHeader, Panel } from '../ui/primitives';
import { ARM_COLOR, Replicated } from './Replicated';

const DURATIONS = [30, 90, 180, 365];
const REPLICATES = [1, 5, 10, 20];
const clock = (ms: number) => (ms < 90_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);
const PHASES: EconomicPhase[] = ['boom', 'recession', 'inflation', 'jobcrisis', 'collapse', 'recovery', 'stable'];
const REMOVALS: RemovalMode[] = ['death', 'disappearance', 'erase'];
const CONFIG_KEY = 'human-nature-simulator.lab';

interface Config {
  name: string;
  from: 'current' | 'fresh';
  seed: string;
  days: number;
  arms: Arm[];
  reps?: number;
}

const PRESETS: { label: string; days: number; arms: Arm[] }[] = [
  {
    label: 'Boom or bust',
    days: 180,
    arms: [
      { name: 'Left alone', interventions: [] },
      { name: 'Boom', interventions: [{ kind: 'phase', day: 10, phase: 'boom' }] },
      { name: 'Collapse', interventions: [{ kind: 'phase', day: 10, phase: 'collapse' }] },
    ],
  },
  {
    label: 'Two rich strangers',
    days: 180,
    arms: [
      { name: 'Left alone', interventions: [] },
      { name: 'A philanthropist arrives', interventions: [{ kind: 'philanthropist', day: 5 }] },
      { name: 'A tycoon arrives', interventions: [{ kind: 'tycoon', day: 5 }] },
    ],
  },
  {
    label: 'Losing the central figure',
    days: 120,
    arms: [
      { name: 'Left alone', interventions: [] },
      { name: 'They die', interventions: [{ kind: 'removeInfluential', day: 5, removal: 'death' }] },
      { name: 'They vanish', interventions: [{ kind: 'removeInfluential', day: 5, removal: 'disappearance' }] },
    ],
  },
  {
    label: 'Help from above',
    days: 180,
    arms: [
      { name: 'Left alone', interventions: [] },
      { name: 'Coins for everyone', interventions: [{ kind: 'stimulus', day: 5, amount: 300 }] },
      { name: 'A fortune for the poorest', interventions: [{ kind: 'windfallPoorest', day: 5, amount: 3000 }] },
    ],
  },
];

const describe = (iv: Intervention) =>
  `Day ${iv.day}: ${INTERVENTION_INFO[iv.kind].label}${iv.kind === 'phase' ? ` — ${PHASE_LABEL[iv.phase ?? 'recession']}` : ''}${iv.kind.startsWith('remove') ? ` — ${REMOVAL_INFO[iv.removal ?? 'death'].label.toLowerCase()}` : ''}${iv.amount ? ` (${iv.amount} cr)` : ''}`;

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const show = (key: keyof ArmSummary, v: number, digits?: number) => {
  const x = key === 'businessSurvival' ? v * 100 : v;
  return Math.abs(x) >= 1000 ? Math.round(x).toLocaleString('en-GB') : x.toFixed(digits ?? (Number.isInteger(x) ? 0 : 1));
};

function ArmEditor({ arm, i, maxDay, set, remove }: { arm: Arm; i: number; maxDay: number; set: (a: Arm) => void; remove?: () => void }) {
  const setIv = (k: number, iv: Intervention) => set({ ...arm, interventions: arm.interventions.map((x, j) => (j === k ? iv : x)) });
  return (
    <div className="rounded border border-line bg-ink/30 p-3" data-testid="arm">
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: ARM_COLOR[i] }} />
        <input className="field !py-1 text-[13px]" value={arm.name} onChange={(e) => set({ ...arm, name: e.target.value })} aria-label={`Name of society ${i + 1}`} />
        {remove && (
          <button type="button" className="label shrink-0 hover:!text-fg" onClick={remove} aria-label={`Remove society ${i + 1}`}>
            Remove
          </button>
        )}
      </div>
      {!arm.interventions.length && <p className="mt-2 text-[12px] text-mute">No intervention — this society is left to run untouched.</p>}
      <ul className="mt-2 space-y-2">
        {arm.interventions.map((iv, k) => (
          <li key={k} className="flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="text-mute">Day</span>
            <input type="number" min={0} max={maxDay - 1} className="field num !w-16 !py-1" value={iv.day} onChange={(e) => setIv(k, { ...iv, day: Math.max(0, Math.min(maxDay - 1, Number(e.target.value) || 0)) })} aria-label="Day of intervention" />
            <select className="field !w-auto !py-1" value={iv.kind} onChange={(e) => setIv(k, { kind: e.target.value as InterventionKind, day: iv.day })} aria-label="Intervention">
              {(Object.keys(INTERVENTION_INFO) as InterventionKind[])
                .filter((x) => x !== 'none')
                .map((x) => (
                  <option key={x} value={x}>
                    {INTERVENTION_INFO[x].label}
                  </option>
                ))}
            </select>
            {iv.kind === 'phase' && (
              <select className="field !w-auto !py-1" value={iv.phase ?? 'recession'} onChange={(e) => setIv(k, { ...iv, phase: e.target.value as EconomicPhase })} aria-label="Economic conditions">
                {PHASES.map((p) => (
                  <option key={p} value={p}>
                    {PHASE_LABEL[p]}
                  </option>
                ))}
              </select>
            )}
            {iv.kind.startsWith('remove') && (
              <select className="field !w-auto !py-1" value={iv.removal ?? 'death'} onChange={(e) => setIv(k, { ...iv, removal: e.target.value as RemovalMode })} aria-label="Manner of removal">
                {REMOVALS.map((m) => (
                  <option key={m} value={m}>
                    {REMOVAL_INFO[m].label}
                  </option>
                ))}
              </select>
            )}
            {(iv.kind === 'stimulus' || iv.kind === 'windfallPoorest' || iv.kind === 'philanthropist' || iv.kind === 'tycoon') && (
              <>
                <input
                  type="number"
                  min={10}
                  step={50}
                  className="field num !w-24 !py-1"
                  value={iv.amount ?? (iv.kind === 'stimulus' ? 200 : iv.kind === 'windfallPoorest' ? 2000 : 9000)}
                  onChange={(e) => setIv(k, { ...iv, amount: Math.max(10, Number(e.target.value) || 10) })}
                  aria-label="Amount in crowns"
                />
                <span className="text-mute">cr</span>
              </>
            )}
            <button type="button" className="label hover:!text-fg" onClick={() => set({ ...arm, interventions: arm.interventions.filter((_, j) => j !== k) })} aria-label="Remove this intervention">
              ✕
            </button>
            <span className="basis-full text-[11px] text-mute">{INTERVENTION_INFO[iv.kind].note}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="label mt-2 hover:!text-gold" onClick={() => set({ ...arm, interventions: [...arm.interventions, { kind: 'phase', day: 10, phase: 'recession' }] })}>
        + Add an intervention
      </button>
    </div>
  );
}

function Results({ x }: { x: ExperimentResult }) {
  const [metric, setMetric] = useState('happiness');
  const charted = METRICS.filter((m) => m.pick);
  const m = charted.find((c) => c.key === metric) ?? charted[0];
  const rows = useMemo(() => {
    const n = Math.max(...x.arms.map((a) => a.series.length));
    const out: ({ day: number } & Record<string, number>)[] = [];
    for (let i = 0; i < n; i++) {
      const row: { day: number } & Record<string, number> = { day: i };
      x.arms.forEach((a, k) => {
        if (a.series[i]) row[`a${k}`] = m.pick!(a.series[i]);
      });
      out.push(row);
    }
    return out;
  }, [x, m]);
  const control = x.arms[0];
  const stamp = `${x.seed}-day${x.startDay}-${x.days}d`;
  return (
    <div className="space-y-5" data-testid="lab-results">
      <Panel
        title={`After ${x.days} days`}
        aside={
          <span>
            seed <span className="num text-dim">{x.seed}</span> · {x.fromExisting ? `branched at day ${x.startDay}` : 'fresh society'}
          </span>
        }
        pad={false}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="label px-4 py-2 font-normal">Measure</th>
                {x.arms.map((a, i) => (
                  <th key={i} className="px-3 py-2 text-right font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-[2px]" style={{ background: ARM_COLOR[i] }} />
                      {a.name}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((mm) => (
                <tr key={mm.key} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-1.5 text-dim">{mm.label}</td>
                  {x.arms.map((a, i) => {
                    const v = a.summary[mm.key] as number;
                    const base = control.summary[mm.key] as number;
                    const diff = (mm.key === 'businessSurvival' ? 100 : 1) * (v - base);
                    const better = mm.better && Math.abs(diff) > 1e-9 ? (mm.better === 'high' ? diff > 0 : diff < 0) : null;
                    return (
                      <td key={i} className="num px-3 py-1.5 text-right">
                        {show(mm.key, v, mm.digits)}
                        {mm.unit ?? ''}
                        {i > 0 && (
                          <span className="ml-1.5 inline-block min-w-[3.2rem] text-left text-[11px] text-mute" title={`Compared with “${control.name}”${better === null ? '' : better ? ' — better' : ' — worse'}`}>
                            {Math.abs(diff) < (mm.digits === 2 ? 0.005 : 0.05) ? '=' : `${diff > 0 ? '▲' : '▼'} ${show('population', Math.abs(diff), mm.digits ?? (Math.abs(diff) >= 100 ? 0 : 1))}`}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="border-t border-line">
                <td className="px-4 py-1.5 text-dim">Most influential at the end</td>
                {x.arms.map((a, i) => (
                  <td key={i} className="px-3 py-1.5 text-right text-dim">
                    {a.summary.topInfluenceName}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-1.5 text-dim" title="A digest of each society’s final state. Run the same experiment again and these will match exactly.">
                  Fingerprint
                </td>
                {x.arms.map((a, i) => (
                  <td key={i} className="num px-3 py-1.5 text-right text-[11px] text-mute">
                    {a.fingerprint}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-4 py-2.5 text-[12px] leading-snug text-mute">
          ▲ ▼ compare each society with “{control.name}”.{' '}
          {x.arms.slice(1).map((a, i) => {
            const d = divergedOn(control, a);
            return (
              <span key={i}>
                “{a.name}” {d === null ? 'never departed from it' : `was identical to it until day ${d}`}.{' '}
              </span>
            );
          })}
          A single run mixes the effect of the intervention with the chain of chance it sets off — repeat with other seeds before drawing a general conclusion.
        </p>
      </Panel>

      <Panel title="Over time" aside={<span>day 0 = the shared starting point</span>}>
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Measure to chart">
          {charted.map((c) => (
            <Chip key={c.key} active={c.key === m.key} onClick={() => setMetric(c.key)}>
              {c.label}
            </Chip>
          ))}
        </div>
        <LineChart rows={rows} series={x.arms.map((a, i) => ({ key: `a${i}`, label: a.name, color: ARM_COLOR[i] }))} height={240} unit={m.unit === '%' ? '%' : ''} format={m.digits === 2 ? (v) => v.toFixed(2) : undefined} />
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
        {x.arms.map((a, i) => (
          <Panel
            key={i}
            title={
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px]" style={{ background: ARM_COLOR[i] }} />
                {a.name}
              </span>
            }
            aside={<span>what happened</span>}
          >
            <p className="mb-2 text-[12px] text-dim">{a.interventions.length ? a.interventions.map(describe).join(' · ') : 'No intervention.'}</p>
            {!a.log.length && <Empty>Nothing of great note.</Empty>}
            <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-[12.5px]">
              {a.log.map((e, k) => (
                <li key={k} className="grid grid-cols-[2.6rem_minmax(0,1fr)] gap-2">
                  <span className="num text-[11px] text-mute">d {e.day}</span>
                  <span className="leading-snug">
                    <span className={e.divine ? 'text-gold' : 'text-fg'}>{e.title}.</span> <span className="text-mute">{e.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => download(`experiment-${stamp}.json`, JSON.stringify(x, null, 1), 'application/json')}>Export results (JSON)</Btn>
        <Btn onClick={() => download(`experiment-${stamp}.csv`, toCSV(x), 'text/csv')}>Export daily series (CSV)</Btn>
      </div>
    </div>
  );
}

const loadConfigs = (): Config[] => {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY) ?? '[]') as Config[];
  } catch {
    return [];
  }
};

export function Laboratory() {
  const w = useWorld();
  const experiments = useSim((s) => s.experiments);
  const replications = useSim((s) => s.replications);
  const [reps, setReps] = useState(1);
  const [left, setLeft] = useState<number | null>(null);
  const [from, setFrom] = useState<'current' | 'fresh'>('current');
  const [seed, setSeed] = useState(() => randomSeedWord());
  const [days, setDays] = useState(180);
  const [arms, setArms] = useState<Arm[]>(() => structuredClone(PRESETS[0].arms));
  const [progress, setProgress] = useState<number | null>(null);
  const [shown, setShown] = useState<{ kind: 'x' | 'r'; i: number }>({ kind: 'x', i: 0 });
  const [configs, setConfigs] = useState<Config[]>(loadConfigs);
  const cancel = useRef(false);
  useEffect(
    () => () => {
      cancel.current = true;
    },
    [],
  );

  /** The same comparison run `reps` times over, each from its own starting point; only the end-of-run figures are kept. */
  const runReplicated = () => {
    const fromExisting = from === 'current';
    const word = seed.trim() || 'experiment';
    const plan = arms.map((a) => ({ name: a.name.trim() || 'Unnamed', interventions: a.interventions.filter((iv) => iv.day < days) }));
    const rows: ArmSummary[][] = plan.map(() => []);
    const total = reps * plan.length * days;
    const began = performance.now();
    let rep = 0;
    let k = 0;
    let runs: ArmRun[] = [];
    let lived = 0;
    setProgress(0);
    setLeft(null);
    const tick = () => {
      if (cancel.current) {
        setLeft(null);
        return setProgress(null);
      }
      const t0 = performance.now();
      while (rep < reps && performance.now() - t0 < 28) {
        if (!runs.length) {
          // One starting point per replicate, shared by every society in it, so they differ only by the intervention.
          const base = replicaBase(fromExisting ? w : null, word, rep);
          runs = plan.map((a) => startArm(base, a));
          k = 0;
        }
        const step = Math.min(4, days - runs[k].done);
        advanceArm(runs[k], step);
        lived += step;
        if (runs[k].done >= days) k++;
        if (k >= runs.length) {
          runs.forEach((r, i) => rows[i].push(finishArm(r).summary));
          runs = [];
          rep++;
        }
      }
      if (rep < reps) {
        setProgress(lived / total);
        if (lived > 40) setLeft(((performance.now() - began) / lived) * (total - lived));
        setTimeout(tick, 0);
        return;
      }
      const result: Replication = {
        id: `r${Date.now().toString(36)}`,
        label: plan.map((a) => a.name).join(' · '),
        startDay: fromExisting ? w.day : 0,
        days,
        seed: fromExisting ? w.seed : word,
        fromExisting,
        n: reps,
        replicas: Array.from({ length: reps }, (_, i) => replicaLabel(fromExisting, word, i)),
        arms: plan.map((a, i) => ({ name: a.name, interventions: a.interventions, rows: rows[i] })),
      };
      useSim.getState().addReplication(result);
      setShown({ kind: 'r', i: 0 });
      setLeft(null);
      setProgress(null);
    };
    setTimeout(tick, 0);
  };

  const run = () => {
    if (progress !== null) return;
    useSim.getState().setRunning(false);
    cancel.current = false;
    if (reps > 1) return runReplicated();
    // Each society is its own deep copy: nothing done here reaches the town being watched.
    const base = from === 'current' ? w : createWorld(seed.trim() || 'experiment');
    const plan = arms.map((a) => ({ name: a.name.trim() || 'Unnamed', interventions: a.interventions.filter((iv) => iv.day < days) }));
    const runs: ArmRun[] = plan.map((a) => startArm(base, a));
    const startDay = base.day;
    const total = days * runs.length;
    let k = 0;
    setProgress(0);
    const tick = () => {
      if (cancel.current) return setProgress(null);
      const t0 = performance.now();
      while (k < runs.length && performance.now() - t0 < 28) {
        advanceArm(runs[k], Math.min(4, days - runs[k].done));
        if (runs[k].done >= days) k++;
      }
      const done = runs.reduce((s, r) => s + r.done, 0);
      if (k < runs.length) {
        setProgress(done / total);
        setTimeout(tick, 0);
        return;
      }
      const result: ExperimentResult = { id: `x${Date.now().toString(36)}`, label: plan.map((a) => a.name).join(' · '), startDay, days, seed: base.seed, fromExisting: from === 'current', arms: runs.map(finishArm) };
      useSim.getState().addExperiment(result);
      setShown({ kind: 'x', i: 0 });
      setProgress(null);
    };
    setTimeout(tick, 0);
  };

  const saveConfig = () => {
    const c: Config = { name: arms.map((a) => a.name).join(' · '), from, seed, days, arms, reps };
    const next = [c, ...configs.filter((x) => x.name !== c.name)].slice(0, 8);
    setConfigs(next);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: the design simply is not kept */
    }
  };
  const apply = (c: { days: number; arms: Arm[]; from?: 'current' | 'fresh'; seed?: string; reps?: number }) => {
    if (c.reps) setReps(c.reps);
    setArms(structuredClone(c.arms));
    setDays(c.days);
    if (c.from) setFrom(c.from);
    if (c.seed) setSeed(c.seed);
  };
  const x = shown.kind === 'x' ? experiments[shown.i] : undefined;
  const rx = shown.kind === 'r' ? replications[shown.i] : undefined;
  const load = reps * arms.length * days;
  const busy = progress !== null;

  return (
    <div>
      <PageHeader numeral="VII" title="Laboratory">
        Run the same society forward several times, changing one thing each time, and compare what follows — once, or many times over to see whether the difference holds. Each run is a separate copy; the town you are watching is never touched.
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel boxed title="Design">
            <div className="label mb-1.5">Starting point</div>
            <div className="grid gap-1.5">
              {(
                [
                  ['current', `${w.name} as it stands — day ${w.day}`, 'Every society begins as an exact copy of today, with all its history, grudges and debts.'],
                  ['fresh', 'A newly generated society', 'Every society begins from the same seed on day 0.'],
                ] as const
              ).map(([k, l, note]) => (
                <button key={k} type="button" aria-pressed={from === k} onClick={() => setFrom(k)} className={`rounded-[3px] border px-3 py-2 text-left transition-colors ${from === k ? 'border-gold-soft bg-raise' : 'border-line hover:border-edge'}`}>
                  <span className="block text-[13px] font-medium">{l}</span>
                  <span className="block text-[11px] leading-snug text-mute">{note}</span>
                </button>
              ))}
            </div>
            {from === 'fresh' && (
              <div className="mt-2 flex items-center gap-2">
                <span className="label">Seed</span>
                <input className="field num !py-1" value={seed} onChange={(e) => setSeed(e.target.value)} aria-label="Seed for the fresh society" />
                <Btn small onClick={() => setSeed(randomSeedWord())}>
                  Another
                </Btn>
              </div>
            )}

            <div className="label mt-4 mb-1.5">Duration</div>
            <div className="flex flex-wrap gap-1.5">
              {DURATIONS.map((d) => (
                <Chip key={d} active={days === d} onClick={() => setDays(d)}>
                  {d} days
                </Chip>
              ))}
            </div>

            <div className="label mt-4 mb-1.5">Repeat</div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="How many times to run the comparison" data-testid="lab-reps">
              {REPLICATES.map((n) => (
                <Chip key={n} active={reps === n} onClick={() => setReps(n)}>
                  {n === 1 ? 'Once' : `${n} times`}
                </Chip>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-mute">
              {reps === 1
                ? 'One run shows what happened, day by day. It cannot show how much was luck.'
                : from === 'current'
                  ? `The same town from today, lived ${reps} times with the dice thrown afresh each time — the same people and history, different luck. ${load.toLocaleString('en-GB')} simulated days.`
                  : `${reps} different societies, seeded ${(seed.trim() || 'experiment')}/1 to /${reps}, each compared with itself. ${load.toLocaleString('en-GB')} simulated days.`}
            </p>

            <div className="label mt-4 mb-1.5">Societies to compare</div>
            <div className="space-y-2">
              {arms.map((a, i) => (
                <ArmEditor key={i} arm={a} i={i} maxDay={days} set={(n) => setArms(arms.map((y, j) => (j === i ? n : y)))} remove={arms.length > 2 ? () => setArms(arms.filter((_, j) => j !== i)) : undefined} />
              ))}
            </div>
            {arms.length < 4 && (
              <button type="button" className="label mt-2 hover:!text-gold" onClick={() => setArms([...arms, { name: `Society ${arms.length + 1}`, interventions: [] }])}>
                + Add a society
              </button>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <Btn tone="gold" onClick={run} disabled={busy}>
                {busy ? `Running… ${Math.round((progress ?? 0) * 100)}%${left !== null ? ` · about ${clock(left)} left` : ''}` : 'Run the experiment'}
              </Btn>
              {busy ? (
                <Btn tone="ghost" onClick={() => (cancel.current = true)}>
                  Cancel
                </Btn>
              ) : (
                <Btn tone="ghost" onClick={saveConfig} title="Keep this design in the browser for later">
                  Save this design
                </Btn>
              )}
            </div>
            {busy && (
              <div className="mt-3 h-[3px] overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round((progress ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-gold transition-[width]" style={{ width: `${(progress ?? 0) * 100}%` }} />
              </div>
            )}
          </Panel>

          <Panel title="Ready-made questions">
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <Chip key={p.label} onClick={() => apply(p)}>
                  {p.label}
                </Chip>
              ))}
            </div>
            {configs.length > 0 && (
              <>
                <div className="label mt-4 mb-1.5">Saved designs</div>
                <ul className="space-y-1 text-[13px]">
                  {configs.map((c) => (
                    <li key={c.name} className="flex items-baseline justify-between gap-3">
                      <button type="button" className="min-w-0 truncate text-left text-dim hover:text-fg" onClick={() => apply(c)}>
                        {c.name}
                      </button>
                      <span className="num shrink-0 text-[11px] text-mute">{c.days} d</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
        </div>

        <div className="min-w-0">
          {experiments.length + replications.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Experiments run this session">
              {replications.map((e, i) => (
                <Chip key={e.id} active={shown.kind === 'r' && i === shown.i} onClick={() => setShown({ kind: 'r', i })} title={e.label}>
                  {e.n} runs · {e.days} d{i ? ` · earlier ${i}` : ''}
                </Chip>
              ))}
              {experiments.map((e, i) => (
                <Chip key={e.id} active={shown.kind === 'x' && i === shown.i} onClick={() => setShown({ kind: 'x', i })} title={e.label}>
                  Single run · {e.days} d{i ? ` · earlier ${i}` : ''}
                </Chip>
              ))}
            </div>
          )}
          {rx ? (
            <Replicated key={rx.id} x={rx} />
          ) : x ? (
            <Results key={x.id} x={x} />
          ) : (
            <Panel>
              <Empty>
                No experiment has been run yet. Choose a starting point, decide what differs between the societies, and run it. Identical designs always give identical results; differences between societies begin on the day of the first intervention. Repeat a design several times to see whether a difference holds or was luck.
              </Empty>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
