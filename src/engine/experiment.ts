/**
 * Comparative experiments.
 *
 * An experiment takes one starting society and runs it forward several times, each time with a
 * different set of interventions. Every arm works on its own deep copy, so nothing one arm does can
 * reach another or the society the observer is watching. Because the random stream is part of a
 * society's state, the arms are identical day for day until the first intervention differs — any
 * difference afterwards is a consequence of that intervention (and of the chain of chance it set
 * off; see `replicate` for averaging that chance out).
 */
import { alivePeople, aliveBusinesses } from './core';
import { createWorld } from './generator';
import { customEvent, decreePhase, grantMoney, remove, stimulus, summon, trigger, type RemovalMode } from './god';
import { gini, snapshot } from './metrics';
import { cloneWorld } from './persistence';
import { avgTrust } from './relationships';
import { hashSeed } from './rng';
import { stepDay } from './simulation';
import type { EconomicPhase, Snapshot, World } from './types';

export type InterventionKind = 'none' | 'phase' | 'stimulus' | 'philanthropist' | 'tycoon' | 'removeInfluential' | 'removeRichest' | 'removeSteward' | 'fever' | 'fire' | 'festival' | 'scandal' | 'election' | 'windfallPoorest' | 'distrust';

export interface Intervention {
  kind: InterventionKind;
  /** Days after the start of the experiment. */
  day: number;
  phase?: EconomicPhase;
  removal?: RemovalMode;
  amount?: number;
}

export const INTERVENTION_INFO: Record<InterventionKind, { label: string; note: string }> = {
  none: { label: 'Nothing (control)', note: 'Let the society run untouched.' },
  phase: { label: 'Economic conditions', note: 'Decree a boom, recession, collapse or other climate.' },
  stimulus: { label: 'Coins from the sky', note: 'Give every household the same sum.' },
  philanthropist: { label: 'A wealthy philanthropist', note: 'A rich, generous, honest newcomer arrives.' },
  tycoon: { label: 'A ruthless tycoon', note: 'A rich, ambitious, unscrupulous newcomer arrives.' },
  removeInfluential: { label: 'Remove the most influential', note: 'The most influential person is taken out of the world.' },
  removeRichest: { label: 'Remove the wealthiest', note: 'The richest person is taken out of the world.' },
  removeSteward: { label: 'Remove the Steward', note: 'The sitting Steward is taken out of the world.' },
  fever: { label: 'Fever', note: 'An epidemic sweeps the town.' },
  fire: { label: 'Fire', note: 'A business is gutted.' },
  festival: { label: 'Celebration', note: 'The whole town gathers.' },
  scandal: { label: 'Scandal', note: 'Whoever has most to hide is exposed.' },
  election: { label: 'Snap election', note: 'A vote is called at once.' },
  windfallPoorest: { label: 'Fortune for the poorest', note: 'The poorest tenth are each given a large sum.' },
  distrust: { label: 'A wave of distrust', note: 'Everyone’s trust in everyone falls sharply.' },
};

export interface Arm {
  name: string;
  interventions: Intervention[];
}

export interface ArmSummary {
  population: number;
  happiness: number;
  stress: number;
  avgWealth: number;
  medianWealth: number;
  gini: number;
  trust: number;
  stability: number;
  economy: number;
  unemployment: number;
  businesses: number;
  /** Share of the enterprises trading at the start that are still trading at the end. */
  businessSurvival: number;
  reputation: number;
  topInfluence: number;
  topInfluenceName: string;
  friendships: number;
  rivalries: number;
  marriages: number;
  betrayals: number;
  deaths: number;
  stewards: number;
  grieving: number;
}

export interface ArmResult {
  name: string;
  interventions: Intervention[];
  /** One snapshot per day, starting with the shared starting point. */
  series: Snapshot[];
  summary: ArmSummary;
  /** What the interventions did, and the major developments that followed. */
  log: { day: number; title: string; text: string; divine: boolean }[];
  /** A fingerprint of the final state: equal fingerprints mean identical outcomes. */
  fingerprint: string;
}

export interface ExperimentSpec {
  /** A seed for a fresh society — or omit and pass `base` to branch from an existing one. */
  seed?: string;
  days: number;
  arms: Arm[];
}

export interface ExperimentResult {
  id: string;
  label: string;
  startDay: number;
  days: number;
  seed: string;
  fromExisting: boolean;
  arms: ArmResult[];
}

/** Apply one intervention to a society. Targets are chosen from the state of that society alone. */
export function applyIntervention(w: World, iv: Intervention) {
  const people = alivePeople(w);
  const by = <T>(arr: T[], f: (x: T) => number) => [...arr].sort((a, b) => f(b) - f(a))[0];
  switch (iv.kind) {
    case 'none':
      return;
    case 'phase':
      return decreePhase(w, iv.phase ?? 'recession');
    case 'stimulus':
      return stimulus(w, iv.amount ?? 200);
    case 'philanthropist':
      return void summon(w, { name: 'Benedict Almoner', age: 52, occupation: 'Banker', temperament: 'The Caretaker', wealth: iv.amount ?? 9000, traits: { empathy: 92, honesty: 88, agreeableness: 80, ambition: 40, extraversion: 68 } });
    case 'tycoon':
      return void summon(w, { name: 'Lucian Graves', age: 47, occupation: 'Merchant', temperament: 'The Schemer', wealth: iv.amount ?? 9000, traits: { empathy: 12, honesty: 14, ambition: 95, assertiveness: 85, intelligence: 80 } });
    case 'removeInfluential': {
      const p = by(people, (x) => x.influence);
      return p && remove(w, p.id, iv.removal ?? 'death');
    }
    case 'removeRichest': {
      const p = by(people, (x) => x.wealth);
      return p && remove(w, p.id, iv.removal ?? 'death');
    }
    case 'removeSteward':
      return w.politics.leaderId ? remove(w, w.politics.leaderId, iv.removal ?? 'death') : undefined;
    case 'fever':
      return trigger(w, 'epidemic');
    case 'fire':
      return trigger(w, 'fire');
    case 'festival':
      return trigger(w, 'festival');
    case 'scandal':
      return trigger(w, 'scandal');
    case 'election':
      return trigger(w, 'election');
    case 'windfallPoorest': {
      const poor = [...people].sort((a, b) => a.wealth - b.wealth).slice(0, Math.max(1, Math.round(people.length / 10)));
      for (const p of poor) grantMoney(w, p.id, iv.amount ?? 2000);
      return;
    }
    case 'distrust':
      return customEvent(w, { title: 'A wave of distrust', text: 'Overnight, and for no reason anyone could name, people began to doubt one another.', targets: 'all', mood: {}, wealth: 0, reputation: 0, trust: -25 });
  }
}

export function summarise(w: World, startFirms: string[], startEvent: number): ArmSummary {
  const s = snapshot(w);
  const people = alivePeople(w);
  const top = [...people].sort((a, b) => b.influence - a.influence)[0];
  const alive = new Set(aliveBusinesses(w).map((b) => b.id));
  let trust = 0;
  let n = 0;
  for (const k in w.rels) {
    const r = w.rels[k];
    if (w.people[r.a].alive && w.people[r.b].alive) {
      trust += avgTrust(r);
      n++;
    }
  }
  const since = w.events.filter((e) => e.id >= startEvent);
  return {
    population: people.length,
    happiness: s.happiness,
    stress: s.stress,
    avgWealth: s.avgWealth,
    medianWealth: s.medianWealth,
    gini: gini(people.map((p) => p.wealth)),
    trust: n ? trust / n : 0,
    stability: s.stability,
    economy: s.economy,
    unemployment: s.unemployment,
    businesses: s.businesses,
    businessSurvival: startFirms.length ? startFirms.filter((id) => alive.has(id)).length / startFirms.length : 1,
    reputation: people.reduce((a, p) => a + p.reputation, 0) / Math.max(1, people.length),
    topInfluence: top?.influence ?? 0,
    topInfluenceName: top?.name ?? '—',
    friendships: s.friendships,
    rivalries: s.rivalries,
    marriages: since.filter((e) => e.kind === 'marriage').length,
    betrayals: since.filter((e) => e.kind === 'betrayal').length,
    deaths: since.filter((e) => e.kind === 'death' || e.kind === 'disappearance').length,
    stewards: w.politics.terms.length,
    grieving: people.filter((p) => p.griefs.some((g) => !g.relief && g.stage < 2)).length,
  };
}

/** A short digest of a society's state, for checking that two runs ended identically. */
export function fingerprint(w: World): string {
  let h = 2166136261;
  const mix = (n: number) => {
    h ^= Math.round(n * 100) | 0;
    h = Math.imul(h, 16777619);
  };
  mix(w.day);
  mix(w.rngState);
  mix(w.economy.treasury);
  mix(w.economy.bank);
  for (const id of w.roster) {
    const p = w.people[id];
    mix(p.wealth);
    mix(p.mood.happiness);
    mix(p.reputation);
    mix(p.memories.length);
  }
  let rels = 0;
  for (const k in w.rels) rels += w.rels[k].affinity;
  mix(rels);
  mix(w.events.length);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** An arm part-way through its run. */
export interface ArmRun {
  arm: Arm;
  w: World;
  done: number;
  startDay: number;
  startEvent: number;
  startFirms: string[];
  series: Snapshot[];
}

/** Begin an arm on its own deep copy of the starting society. */
export function startArm(base: World, arm: Arm): ArmRun {
  const w = cloneWorld(base);
  return { arm, w, done: 0, startDay: w.day, startEvent: w.nextId, startFirms: aliveBusinesses(w).map((b) => b.id), series: [snapshot(w)] };
}

/** Live an arm forward by up to `days` days. */
export function advanceArm(run: ArmRun, days: number) {
  for (let i = 0; i < days; i++) {
    // An intervention on day n takes effect before that day is lived.
    for (const iv of run.arm.interventions) if (iv.day === run.done) applyIntervention(run.w, iv);
    stepDay(run.w);
    run.series.push(run.w.history[run.w.history.length - 1]);
    run.done++;
  }
}

export function finishArm(run: ArmRun): ArmResult {
  const { w } = run;
  const log = w.events
    .filter((e) => e.id >= run.startEvent && (e.category === 'divine' || e.importance === 3))
    .map((e) => ({ day: e.day - run.startDay, title: e.title, text: e.text, divine: e.category === 'divine' }))
    .slice(0, 80);
  return { name: run.arm.name, interventions: run.arm.interventions, series: run.series, summary: summarise(w, run.startFirms, run.startEvent), log, fingerprint: fingerprint(w) };
}

/** Run one arm to completion on its own copy of the starting society. */
export function runArm(base: World, arm: Arm, days: number): ArmResult {
  const run = startArm(base, arm);
  advanceArm(run, days);
  return finishArm(run);
}

/** The first day on which two arms' recorded histories differ; null if they never do. */
export function divergedOn(a: ArmResult, b: ArmResult): number | null {
  const n = Math.min(a.series.length, b.series.length);
  for (let i = 0; i < n; i++) {
    const x = a.series[i];
    const y = b.series[i];
    if (x.happiness !== y.happiness || x.avgWealth !== y.avgWealth || x.trust !== y.trust || x.population !== y.population) return i;
  }
  return null;
}

/** Run every arm of an experiment, synchronously. `base` branches from an existing society. */
export function runExperiment(spec: ExperimentSpec, base?: World): ExperimentResult {
  const start = base ?? createWorld(spec.seed ?? 'experiment');
  return {
    id: `x${Date.now().toString(36)}`,
    label: spec.arms.map((a) => a.name).join(' vs '),
    startDay: start.day,
    days: spec.days,
    seed: start.seed,
    fromExisting: !!base,
    arms: spec.arms.map((arm) => runArm(start, arm, spec.days)),
  };
}

/**
 * Chance plays a part in any single run. To see what an intervention does on average, repeat the
 * comparison across several different starting societies and average each measure.
 */
export function replicate(seeds: string[], arms: Arm[], days: number): { name: string; mean: ArmSummary }[] {
  const acc = arms.map((a) => ({ name: a.name, rows: [] as ArmSummary[] }));
  for (const seed of seeds) {
    const base = createWorld(seed);
    arms.forEach((arm, i) => acc[i].rows.push(runArm(base, arm, days).summary));
  }
  return acc.map(({ name, rows }) => {
    const mean = { ...rows[0] };
    for (const k of Object.keys(mean) as (keyof ArmSummary)[]) {
      if (typeof mean[k] === 'number') (mean[k] as number) = rows.reduce((s, r) => s + (r[k] as number), 0) / rows.length;
    }
    mean.topInfluenceName = '—';
    return { name, mean };
  });
}

export const METRICS: { key: keyof ArmSummary & keyof Snapshot | keyof ArmSummary; label: string; unit?: string; digits?: number; better?: 'high' | 'low'; pick?: (s: Snapshot) => number }[] = [
  { key: 'happiness', label: 'Happiness', better: 'high', pick: (s) => s.happiness },
  { key: 'stability', label: 'Social stability', better: 'high', pick: (s) => s.stability },
  { key: 'trust', label: 'Mutual trust', better: 'high', pick: (s) => s.trust },
  { key: 'economy', label: 'Economic health', better: 'high', pick: (s) => s.economy },
  { key: 'avgWealth', label: 'Average wealth', unit: ' cr', better: 'high', pick: (s) => s.avgWealth },
  { key: 'medianWealth', label: 'Median wealth', unit: ' cr', better: 'high', pick: (s) => s.medianWealth },
  { key: 'gini', label: 'Inequality (Gini)', digits: 2, better: 'low', pick: (s) => s.gini },
  { key: 'unemployment', label: 'Unemployment', unit: '%', better: 'low', pick: (s) => s.unemployment },
  { key: 'businesses', label: 'Enterprises trading', pick: (s) => s.businesses },
  { key: 'businessSurvival', label: 'Original firms surviving', unit: '%', better: 'high' },
  { key: 'reputation', label: 'Average reputation', better: 'high' },
  { key: 'topInfluence', label: 'Highest influence' },
  { key: 'friendships', label: 'Friendships', better: 'high', pick: (s) => s.friendships },
  { key: 'rivalries', label: 'Rivalries', better: 'low', pick: (s) => s.rivalries },
  { key: 'marriages', label: 'Marriages during the run' },
  { key: 'betrayals', label: 'Betrayals during the run', better: 'low' },
  { key: 'stress', label: 'Stress', better: 'low', pick: (s) => s.stress },
  { key: 'population', label: 'Population', pick: (s) => s.population },
];

/** Flatten an experiment to CSV: one row per arm per day. */
export function toCSV(x: ExperimentResult): string {
  const cols = ['happiness', 'stress', 'avgWealth', 'medianWealth', 'gini', 'unemployment', 'stability', 'economy', 'trust', 'friendships', 'rivalries', 'businesses', 'population', 'priceIndex', 'treasury'] as const;
  const rows = [['arm', 'day', ...cols].join(',')];
  for (const a of x.arms) a.series.forEach((s, i) => rows.push([JSON.stringify(a.name), i, ...cols.map((c) => Number(s[c]).toFixed(c === 'gini' ? 4 : 2))].join(',')));
  return rows.join('\n');
}

// ---------------------------------------------------------------------------
// Replication: the same comparison, many times over
// ---------------------------------------------------------------------------

/** One arm's outcomes across every replicate, and how it compares with the first arm. */
export interface ReplicatedArm {
  name: string;
  interventions: Intervention[];
  /** One summary per replicate, in replicate order. */
  rows: ArmSummary[];
}

export interface Replication {
  id: string;
  label: string;
  startDay: number;
  days: number;
  seed: string;
  fromExisting: boolean;
  /** How many times the whole comparison was run. */
  n: number;
  /** What distinguishes each replicate: a seed for a fresh society, or a fresh throw of the dice. */
  replicas: string[];
  arms: ReplicatedArm[];
}

/**
 * The starting society for replicate `i`.
 *
 * From a seed: a different society each time, so the result does not depend on who happened to be
 * born into one town. From an existing society: the same town, people and history every time, with
 * only the dice re-thrown from the moment of branching — "the same town, different luck".
 */
export function replicaBase(base: World | null, seed: string, i: number): World {
  if (!base) return createWorld(`${seed}/${i + 1}`);
  const w = cloneWorld(base);
  w.rngState = hashSeed(`${base.seed}/${base.day}/${base.rngState}/replica-${i + 1}`);
  return w;
}

export const replicaLabel = (fromExisting: boolean, seed: string, i: number) => (fromExisting ? `throw ${i + 1}` : `${seed}/${i + 1}`);

export interface Spread {
  mean: number;
  sd: number;
  min: number;
  max: number;
}

export function spread(values: number[]): Spread {
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / Math.max(1, n);
  const sd = n > 1 ? Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0;
  return { mean, sd, min: Math.min(...values), max: Math.max(...values) };
}

/**
 * How one arm differs from the control, replicate by replicate. Each replicate's arms share a
 * starting society, so the comparison is paired: what matters is the difference within a replicate,
 * and how often it points the same way.
 */
export interface Contrast extends Spread {
  /** Replicates in which this arm ended higher / lower than the control on this measure. */
  higher: number;
  lower: number;
  n: number;
  /**
   * 'consistent' — the same direction in at least nine replicates in ten (and at least five run);
   * 'leaning' — in at least three in four; 'mixed' — otherwise. A description of what was seen in
   * these runs, not a claim about every possible society.
   */
  verdict: 'consistent' | 'leaning' | 'mixed' | 'none';
}

export function contrast(arm: number[], control: number[], tolerance = 1e-9): Contrast {
  const diffs = arm.map((v, i) => v - control[i]);
  const higher = diffs.filter((d) => d > tolerance).length;
  const lower = diffs.filter((d) => d < -tolerance).length;
  const n = diffs.length;
  const top = Math.max(higher, lower) / Math.max(1, n);
  const verdict = higher + lower === 0 ? 'none' : n >= 5 && top >= 0.9 ? 'consistent' : n >= 4 && top >= 0.75 ? 'leaning' : 'mixed';
  return { ...spread(diffs), higher, lower, n, verdict };
}

/** Replication results as CSV: one row per replicate per arm. */
export function replicationCSV(x: Replication): string {
  const keys = METRICS.map((m) => m.key);
  const lines = [['replicate', 'society', ...keys].join(',')];
  x.arms.forEach((a) => a.rows.forEach((r, i) => lines.push([x.replicas[i], `"${a.name.replace(/"/g, '""')}"`, ...keys.map((k) => r[k])].join(','))));
  return lines.join('\n');
}
