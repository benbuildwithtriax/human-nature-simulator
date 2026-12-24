/**
 * What an intervention changed.
 *
 * Two readings are offered, and they are different things.
 *
 * The *immediate* reading compares the society just before and just after the observer's act: who
 * was touched, and how.
 *
 * The *counterfactual* reading answers "what would have happened otherwise?". A copy of the society
 * taken the moment before the act is run forward, untouched, to the present day and set beside the
 * real one. The two shared everything — people, relationships, even the dice — up to that moment, so
 * what differs now follows from the intervention: directly, or through the chain of chance it set
 * off. It is one alternate history, not an average over many.
 */
import { alivePeople } from './core';
import { griefLoad } from './loss';
import { snapshot } from './metrics';
import { stepDay } from './simulation';
import type { Person, SimEvent, Snapshot, World } from './types';

interface Face {
  alive: boolean;
  wealth: number;
  happiness: number;
  stress: number;
  reputation: number;
  job: string | null;
  partner: string | null;
  married: boolean;
  office: string | null;
  grief: number;
  friends: number;
  enemies: number;
}

export interface Census {
  day: number;
  snap: Snapshot;
  faces: Record<string, Face>;
}

export function census(w: World): Census {
  const faces: Record<string, Face> = {};
  const friends = new Map<string, number>();
  const enemies = new Map<string, number>();
  for (const k in w.rels) {
    const r = w.rels[k];
    if (!w.people[r.a]?.alive || !w.people[r.b]?.alive) continue;
    const m = r.affinity >= 30 ? friends : r.affinity <= -22 ? enemies : null;
    if (m) {
      m.set(r.a, (m.get(r.a) ?? 0) + 1);
      m.set(r.b, (m.get(r.b) ?? 0) + 1);
    }
  }
  for (const id of w.roster) {
    const p = w.people[id];
    faces[id] = { alive: p.alive, wealth: Math.round(p.wealth), happiness: p.mood.happiness, stress: p.mood.stress, reputation: p.reputation, job: p.job?.title ?? null, partner: p.partnerId, married: p.married, office: p.office, grief: Math.round(griefLoad(p) * 100), friends: friends.get(id) ?? 0, enemies: enemies.get(id) ?? 0 };
  }
  return { day: w.day, snap: snapshot(w), faces };
}

export interface PersonChange {
  id: string;
  name: string;
  /** Plain statements of what differs, most significant first. */
  notes: string[];
  /** For ranking. */
  weight: number;
  /** Net direction for this person: better, worse, or mixed. */
  tone: 'pos' | 'neg' | 'neu';
}

export interface MetricChange {
  key: keyof Snapshot;
  label: string;
  from: number;
  to: number;
  /** Whether a rise in this measure is good news. */
  good: boolean;
}

export interface Difference {
  people: PersonChange[];
  metrics: MetricChange[];
}

const METRICS: [keyof Snapshot, string, boolean, number][] = [
  ['population', 'Population', true, 1],
  ['happiness', 'Happiness', true, 1.5],
  ['stress', 'Stress', false, 1.5],
  ['avgWealth', 'Average wealth', true, 40],
  ['gini', 'Inequality', false, 0.015],
  ['unemployment', 'Unemployment %', false, 2.4],
  ['stability', 'Stability', true, 2],
  ['economy', 'Economic health', true, 2],
  ['trust', 'Mutual trust', true, 1],
  ['businesses', 'Enterprises', true, 1],
  ['friendships', 'Friendships', true, 4],
  ['rivalries', 'Rivalries', false, 3],
];

const signed = (n: number, unit = '') => `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n)).toLocaleString('en-GB')}${unit}`;

/**
 * Set two readings of the same people side by side. `a` is the baseline ("before", or "without"),
 * `b` the other ("after", or "with"); `names` resolves ids for either.
 */
export function difference(a: Census, b: Census, names: (id: string) => string, wordsFor: { was: string; is: string } = { was: 'was', is: 'is now' }): Difference {
  const people: PersonChange[] = [];
  for (const id in b.faces) {
    const y = b.faces[id];
    const x = a.faces[id];
    const notes: [number, string, number][] = [];
    if (!x) {
      notes.push([60, 'is here at all', 1]);
    } else {
      if (x.alive && !y.alive) notes.push([100, 'is gone', -1]);
      else if (!x.alive && y.alive) notes.push([100, 'is still here', 1]);
      if (y.alive && x.alive) {
        if (x.partner !== y.partner) notes.push([70, y.partner ? `${y.married ? 'married to' : 'courting'} ${names(y.partner)}${x.partner ? ` rather than ${names(x.partner)}` : ''}` : `no longer with ${names(x.partner!)}`, y.partner ? 1 : -1]);
        else if (!x.married && y.married && y.partner) notes.push([50, `married to ${names(y.partner)}`, 1]);
        if (x.office !== y.office) notes.push([65, y.office ? `holds the office of ${y.office}` : `no longer ${x.office}`, y.office ? 1 : -1]);
        if (x.job !== y.job) notes.push([45, y.job ? (x.job ? `${y.job} (${wordsFor.was} ${x.job})` : `in work: ${y.job}`) : `out of work (${wordsFor.was} ${x.job})`, y.job && !x.job ? 1 : !y.job ? -1 : 0]);
        const dw = y.wealth - x.wealth;
        if (Math.abs(dw) > Math.max(120, x.wealth * 0.25)) notes.push([Math.min(60, 20 + Math.abs(dw) / 60), `${signed(dw, ' cr')}`, Math.sign(dw)]);
        const dh = y.happiness - x.happiness;
        if (Math.abs(dh) >= 9) notes.push([Math.abs(dh) * 1.6, `happiness ${signed(dh)}`, Math.sign(dh)]);
        const ds = y.stress - x.stress;
        if (Math.abs(ds) >= 11) notes.push([Math.abs(ds) * 1.2, `stress ${signed(ds)}`, -Math.sign(ds)]);
        const dr = y.reputation - x.reputation;
        if (Math.abs(dr) >= 5) notes.push([Math.abs(dr) * 2.5, `reputation ${signed(dr)}`, Math.sign(dr)]);
        if (y.grief - x.grief >= 20) notes.push([y.grief * 0.7, `in mourning (grief ${y.grief})`, -1]);
        if (y.friends - x.friends >= 3 || x.friends - y.friends >= 3) notes.push([18, `${signed(y.friends - x.friends)} friends`, Math.sign(y.friends - x.friends)]);
        if (y.enemies - x.enemies >= 2) notes.push([24, `${signed(y.enemies - x.enemies)} enemies`, -1]);
      }
    }
    if (!notes.length) continue;
    notes.sort((p, q) => q[0] - p[0]);
    const net = notes.reduce((s, n) => s + n[2] * n[0], 0);
    people.push({ id, name: names(id), notes: notes.slice(0, 4).map((n) => n[1]), weight: notes.reduce((s, n) => s + n[0], 0), tone: net > 12 ? 'pos' : net < -12 ? 'neg' : 'neu' });
  }
  for (const id in a.faces) if (!b.faces[id]) people.push({ id, name: names(id), notes: ['was never here'], weight: 60, tone: 'neu' });
  people.sort((p, q) => q.weight - p.weight);
  const metrics: MetricChange[] = [];
  for (const [key, label, good, min] of METRICS) {
    const from = a.snap[key] as number;
    const to = b.snap[key] as number;
    if (Math.abs(to - from) >= min) metrics.push({ key, label, from, to, good });
  }
  return { people, metrics };
}

/** A copy of a society fit to be run forward as a shadow: its past is trimmed, its present is whole. */
export function shadowOf(w: World): string {
  // Kept: everything the engine reads when deciding what happens next. Dropped: the long record,
  // which it only writes to. (Events are consulted up to 240 days back when tracing causes.)
  const since = w.day - 250;
  return JSON.stringify(w, (key, value) => {
    if (key === 'history') return (value as unknown[]).slice(-2);
    if (key === 'events') return (value as SimEvent[]).filter((e) => e.day > since);
    if (key === 'chronicle') return (value as unknown[]).slice(-60);
    if (key === 'timeline') return [];
    return value;
  });
}

export interface Counterfactual {
  /** Days between the intervention and now. */
  days: number;
  diff: Difference;
  /** Major developments that happened only in the real society, and only in the untouched one. */
  onlyHere: SimEvent[];
  onlyThere: SimEvent[];
}

const signature = (e: SimEvent) => `${e.kind}|${[...e.actors].sort().join()}`;

/**
 * Run the untouched copy forward to the present day and compare. `onProgress` is called now and
 * then so a caller can keep an interface alive; the work itself is synchronous.
 */
export function counterfactual(live: World, shadowJson: string, fromDay: number): Counterfactual {
  const shadow = JSON.parse(shadowJson) as World;
  while (shadow.day < live.day) stepDay(shadow);
  const names = (id: string) => live.people[id]?.name ?? shadow.people[id]?.name ?? 'someone';
  const diff = difference(census(shadow), census(live), names, { was: 'otherwise', is: 'is' });
  const major = (w: World) => w.events.filter((e) => e.day > fromDay && e.importance === 3 && e.category !== 'divine' && !e.kind.startsWith('phase') && e.kind !== 'celebration');
  const here = major(live);
  const there = major(shadow);
  const hs = new Set(here.map(signature));
  const ts = new Set(there.map(signature));
  return { days: live.day - fromDay, diff, onlyHere: here.filter((e) => !ts.has(signature(e))).slice(-12), onlyThere: there.filter((e) => !hs.has(signature(e))).slice(-12) };
}

/** People a set of changes touches, for showing faces beside a summary. */
export const touched = (w: World, d: Difference, n = 6): Person[] => d.people.slice(0, n).map((c) => w.people[c.id]).filter(Boolean);

export const populationOf = (w: World) => alivePeople(w).length;
