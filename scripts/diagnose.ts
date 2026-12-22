/**
 * Balance diagnostics. Two questions the soak test does not answer:
 *   1. Does the economy stay alive in the long run (firms fail as well as start, some people lack work)?
 *   2. Does every personality trait visibly drive behaviour and outcomes?
 * Usage: tsx scripts/diagnose.ts [days=1500] [seeds...]
 */
import { alivePeople, aliveBusinesses } from '../src/engine/core';
import { createWorld } from '../src/engine/generator';
import { ruleMind, type Mind } from '../src/engine/mind';
import { stepDay } from '../src/engine/simulation';
import type { Person } from '../src/engine/types';

const DAYS = Number(process.argv[2] ?? 1500);
const seeds = process.argv.slice(3).length ? process.argv.slice(3) : ['alpha', 'beta', 'gamma', 'delta'];

const corr = (xs: number[], ys: number[]) => {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) {
    a += (xs[i] - mx) * (ys[i] - my);
    b += (xs[i] - mx) ** 2;
    c += (ys[i] - my) ** 2;
  }
  return a / Math.sqrt(b * c || 1);
};

interface Row { p: Person; acts: Record<string, number>; days: number; skill0: number; wealth0: number; friends: number; ties: number }
const rows: Row[] = [];
const TRAIT_DAYS = Math.min(DAYS, 300);

for (const seed of seeds) {
  const w = createWorld(seed);
  const acts = new Map<string, Record<string, number>>();
  const start = new Map(alivePeople(w).map((p) => [p.id, { skill: p.skill, wealth: p.wealth }]));
  // The Mind interface lets us observe every decision without touching the engine.
  const spy: Mind = {
    decide(S, p) {
      const c = ruleMind.decide(S, p);
      if (w.day <= TRAIT_DAYS) {
        const a = acts.get(p.id) ?? {};
        a[c.type] = (a[c.type] ?? 0) + 1;
        acts.set(p.id, a);
      }
      return c;
    },
  };
  const era = Math.ceil(DAYS / 5);
  const line: string[] = [];
  let lastEv = 0;
  for (let d = 1; d <= DAYS; d++) {
    stepDay(w, spy);
    if (d === TRAIT_DAYS) {
      for (const p of alivePeople(w)) {
        const s = start.get(p.id);
        if (!s) continue;
        let friends = 0, ties = 0;
        for (const k in w.rels) {
          const r = w.rels[k];
          if (r.a !== p.id && r.b !== p.id) continue;
          ties++;
          if (r.affinity >= 30) friends++;
        }
        rows.push({ p: JSON.parse(JSON.stringify(p)), acts: acts.get(p.id) ?? {}, days: TRAIT_DAYS, skill0: s.skill, wealth0: s.wealth, friends, ties });
      }
    }
    if (d % era === 0) {
      const ev = w.events.filter((e) => e.id > lastEv);
      lastEv = w.nextId;
      const n = (k: string) => ev.filter((e) => e.kind === k).length;
      const slice = w.history.slice(-era);
      const avg = (f: (s: (typeof slice)[0]) => number) => slice.reduce((a, s) => a + f(s), 0) / slice.length;
      const firms = aliveBusinesses(w);
      const pop = alivePeople(w);
      line.push(
        `  d${String(d).padStart(4)}  pop ${pop.length}  firms ${String(firms.length).padStart(2)}  staff/firm ${(firms.reduce((a, b) => a + b.employeeIds.length, 0) / Math.max(1, firms.length)).toFixed(1)}  unemp avg ${avg((s) => s.unemployment).toFixed(1)}% (max ${Math.max(...slice.map((s) => s.unemployment)).toFixed(0)}%)  econ ${avg((s) => s.economy).toFixed(0)}  happy ${avg((s) => s.happiness).toFixed(0)}  stab ${avg((s) => s.stability).toFixed(0)}  | opened ${n('founding') + n('partnership')} closed ${n('bankruptcy')} layoffs ${n('layoff')} hired ${n('hired')}  | median wealth ${avg((s) => s.medianWealth).toFixed(0)} gini ${avg((s) => s.gini).toFixed(2)} hardship ${pop.filter((p) => p.hardship > 0).length}`,
      );
    }
  }
  console.log(`\n── ${seed} · ${w.name}`);
  console.log(line.join('\n'));
}

console.log(`\n── Traits → behaviour and outcomes (first ${TRAIT_DAYS} days, ${rows.length} people pooled across ${seeds.length} societies)`);
const act = (r: Row, ...ks: string[]) => ks.reduce((a, k) => a + (r.acts[k] ?? 0), 0) / r.days;
const tests: [string, string, (r: Row) => number, (r: Row) => number][] = [
  ['extraversion', 'social acts chosen (socialise/host/gossip)', (r) => r.p.traits.extraversion, (r) => act(r, 'socialise', 'host', 'gossip')],
  ['extraversion', 'days spent alone (rest)', (r) => r.p.traits.extraversion, (r) => act(r, 'rest')],
  ['extraversion', 'friends (affinity ≥ 30)', (r) => r.p.traits.extraversion, (r) => r.friends],
  ['extraversion', 'people known', (r) => r.p.traits.extraversion, (r) => r.ties],
  ['extraversion', 'influence', (r) => r.p.traits.extraversion, (r) => r.p.influence],
  ['conscientiousness', 'diligent acts chosen (workHard/study/seekJob)', (r) => r.p.traits.conscientiousness, (r) => act(r, 'workHard', 'study', 'seekJob')],
  ['conscientiousness', 'skill gained', (r) => r.p.traits.conscientiousness, (r) => r.p.skill - r.skill0],
  ['conscientiousness', 'wealth gained', (r) => r.p.traits.conscientiousness, (r) => r.p.wealth - r.wealth0],
  ['conscientiousness', 'promises broken', (r) => r.p.traits.conscientiousness, (r) => r.p.record.promisesBroken],
  ['conscientiousness', 'days in hardship', (r) => r.p.traits.conscientiousness, (r) => r.p.record.hardshipDays],
  ['empathy', 'people helped', (r) => r.p.traits.empathy, (r) => r.p.record.helped],
  ['honesty', 'betrayals + broken promises + secrets', (r) => r.p.traits.honesty, (r) => r.p.record.betrayals + r.p.record.promisesBroken + r.p.record.secrets],
  ['riskTolerance', 'speculations + ventures (invest/found)', (r) => r.p.traits.riskTolerance, (r) => act(r, 'invest', 'foundBusiness', 'proposePartnership')],
  ['assertiveness', 'quarrels started', (r) => r.p.traits.assertiveness, (r) => r.p.record.conflicts],
  ['neuroticism', 'stress', (r) => r.p.traits.neuroticism, (r) => r.p.mood.stress],
  ['impulsiveness', 'speculation (invest)', (r) => r.p.traits.impulsiveness, (r) => act(r, 'invest')],
  ['openness', 'study', (r) => r.p.traits.openness, (r) => act(r, 'study')],
  ['ambition', 'wealth gained', (r) => r.p.traits.ambition, (r) => r.p.wealth - r.wealth0],
];
for (const [t, what, fx, fy] of tests) {
  const r = corr(rows.map(fx), rows.map(fy));
  console.log(`  ${t.padEnd(18)} ~ ${what.padEnd(48)} r = ${r >= 0 ? '+' : ''}${r.toFixed(2)}`);
}

// Rare events correlate weakly however strong the cause, so compare the two ends directly.
{
  const lo = rows.filter((r) => r.p.traits.conscientiousness < 40);
  const hi = rows.filter((r) => r.p.traits.conscientiousness >= 60);
  const avg = (a: typeof rows, f: (r: (typeof rows)[number]) => number) => (a.reduce((s, r) => s + f(r), 0) / Math.max(1, a.length)).toFixed(2);
  console.log(`\n── Conscientiousness, careless (<40, n=${lo.length}) vs diligent (≥60, n=${hi.length}), per person`);
  console.log(`  promises broken   ${avg(lo, (r) => r.p.record.promisesBroken)} vs ${avg(hi, (r) => r.p.record.promisesBroken)}`);
  console.log(`  days in hardship  ${avg(lo, (r) => r.p.record.hardshipDays)} vs ${avg(hi, (r) => r.p.record.hardshipDays)}`);
}
