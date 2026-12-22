import { BASE_NEED, alivePeople, aliveBusinesses, clamp, type Sim } from './core';
import { avgTrust, strength } from './relationships';
import type { Person, Relationship, Snapshot, World } from './types';

export function gini(values: number[]): number {
  const v = values.filter((x) => x >= 0).sort((a, b) => a - b);
  const n = v.length;
  const sum = v.reduce((s, x) => s + x, 0);
  if (!n || !sum) return 0;
  let acc = 0;
  v.forEach((x, i) => (acc += (2 * (i + 1) - n - 1) * x));
  return acc / (n * sum);
}

export function liveRels(w: World): Relationship[] {
  const out: Relationship[] = [];
  for (const k in w.rels) {
    const r = w.rels[k];
    if (w.people[r.a].alive && w.people[r.b].alive) out.push(r);
  }
  return out;
}

export function snapshot(w: World): Snapshot {
  const people = alivePeople(w);
  const n = Math.max(1, people.length);
  const need = BASE_NEED * w.economy.priceIndex;
  const avg = (f: (p: Person) => number) => people.reduce((s, p) => s + f(p), 0) / n;
  const wealth = people.map((p) => p.wealth).sort((a, b) => a - b);
  const rels = liveRels(w);
  let trust = 0;
  let friendships = 0;
  let rivalries = 0;
  let hostile = 0;
  for (const r of rels) {
    trust += avgTrust(r);
    if (r.affinity >= 30) friendships++;
    if (r.affinity <= -22) rivalries++;
    if (r.affinity <= -55) hostile++;
  }
  trust = rels.length ? trust / rels.length : 50;
  const happiness = avg((p) => p.mood.happiness);
  const stress = avg((p) => p.mood.stress);
  const g = gini(wealth);
  const idle = people.filter((p) => !p.job).length / n;
  const hardship = people.filter((p) => p.hardship > 0).length / n;
  const firms = aliveBusinesses(w);
  const solvent = firms.length ? firms.filter((b) => b.strain < 3).length / firms.length : 0;

  const stability = clamp(
    52 + (trust - 45) * 0.6 - (rivalries / n) * 22 - (hostile / n) * 30 - (stress - 40) * 0.5 - (g - 0.35) * 40 + (w.politics.approval - 50) * 0.2 + (happiness - 50) * 0.45 - (w.economy.austerity ? 8 : 0) - hardship * 30,
  );
  const phasePenalty = { stable: 0, boom: -6, recession: 12, inflation: 8, collapse: 22, jobcrisis: 12, recovery: 3 }[w.economy.phase];
  const economy = clamp(100 * (0.4 * (1 - idle) + 0.25 * solvent + 0.2 * (1 - hardship) + 0.15 * clamp(w.economy.lastSpending / (need * n * 1.35), 0, 1)) - phasePenalty - (w.economy.austerity ? 8 : 0));

  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    day: w.day,
    population: people.length,
    happiness: r1(happiness),
    stress: r1(stress),
    avgWealth: Math.round(avg((p) => p.wealth)),
    medianWealth: Math.round(wealth.length ? wealth[Math.floor(wealth.length / 2)] : 0),
    gini: Math.round(g * 1000) / 1000,
    unemployment: r1(idle * 100),
    stability: r1(stability),
    economy: r1(economy),
    priceIndex: r1(w.economy.priceIndex * 100),
    trust: r1(trust),
    friendships,
    rivalries,
    businesses: firms.length,
    treasury: Math.round(w.economy.treasury),
  };
}

/** Step 11 of the day. */
export function recordDay(S: Sim) {
  const { w } = S;
  w.history.push(snapshot(w));
  if (w.history.length > 1500) w.history.splice(0, w.history.length - 1500);
  if (w.day % 2 === 0)
    for (const p of S.alive) {
      p.wealthHistory.push(Math.round(p.wealth));
      p.happinessHistory.push(Math.round(p.mood.happiness));
      if (p.wealthHistory.length > 160) p.wealthHistory.shift();
      if (p.happinessHistory.length > 160) p.happinessHistory.shift();
    }
}

// --- Leaderboards (read-only; used by the Observatory) ----------------------

export interface Standing {
  person: Person;
  value: number;
}

export function standings(w: World) {
  const people = alivePeople(w);
  const rels = liveRels(w);
  const trustIn = new Map<string, { sum: number; n: number }>();
  const liking = new Map<string, { sum: number; n: number }>();
  const add = (m: Map<string, { sum: number; n: number }>, id: string, v: number) => {
    const x = m.get(id) ?? { sum: 0, n: 0 };
    x.sum += v;
    x.n++;
    m.set(id, x);
  };
  for (const r of rels) {
    add(trustIn, r.b, r.trustAB);
    add(trustIn, r.a, r.trustBA);
    add(liking, r.a, r.affinity);
    add(liking, r.b, r.affinity);
  }
  const top = (f: (p: Person) => number | null, n = 5, asc = false): Standing[] =>
    people
      .map((p) => ({ person: p, value: f(p) }))
      .filter((x): x is Standing => x.value !== null)
      .sort((a, b) => (asc ? a.value - b.value : b.value - a.value))
      .slice(0, n);
  const mean = (m: Map<string, { sum: number; n: number }>, id: string, min: number) => {
    const x = m.get(id);
    return x && x.n >= min ? x.sum / x.n : null;
  };
  const pairs = rels.map((r) => ({ rel: r, a: w.people[r.a], b: w.people[r.b], strength: strength(r) }));
  return {
    influential: top((p) => p.influence),
    wealthiest: top((p) => p.wealth),
    trusted: top((p) => mean(trustIn, p.id, 3)),
    disliked: top((p) => mean(liking, p.id, 3), 5, true),
    alliances: pairs
      .filter((x) => x.rel.affinity >= 30)
      .sort((x, y) => y.strength - x.strength)
      .slice(0, 6),
    rivalries: pairs
      .filter((x) => x.rel.affinity <= -22)
      .sort((x, y) => x.rel.affinity - y.rel.affinity)
      .slice(0, 6),
  };
}
