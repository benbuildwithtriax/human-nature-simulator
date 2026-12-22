/**
 * Where the time goes, and what grows. Run before optimising anything: npm run profile [-- days seed]
 * Reports time per phase of the daily step, the cost of saving, and the size of every store that
 * accumulates — at several points in a long run, so unbounded growth shows up as a trend.
 */
import { makeSim } from '../src/engine/core';
import { createWorld } from '../src/engine/generator';
import { ruleMind } from '../src/engine/mind';
import { cloneWorld, serialise } from '../src/engine/persistence';
import { PHASES } from '../src/engine/simulation';

const DAYS = Number(process.argv[2] ?? 2000);
const seed = process.argv[3] ?? 'alpha';
const w = createWorld(seed);
const total = new Map<string, number>(PHASES.map(([n]) => [n, 0]));
const marks = [100, 300, 1000, 2000, 5000].filter((d) => d <= DAYS);
if (!marks.includes(DAYS)) marks.push(DAYS);
let window = 0;
let last = 0;
console.log(`Profile · seed ${seed} · ${DAYS} days\n`);
console.log('  day   ms/day  save KB  save ms  clone ms  people  rels  events  history  memories/p  traces/p  decisions/p  timeline/p  news  chronicle');
for (let d = 1; d <= DAYS; d++) {
  w.day++;
  const S = makeSim(w);
  for (const [name, run] of PHASES) {
    const t = performance.now();
    run(S, ruleMind);
    const dt = performance.now() - t;
    total.set(name, total.get(name)! + dt);
    window += dt;
  }
  w.rngState = S.rng.s;
  if (marks.includes(d)) {
    const t0 = performance.now();
    const text = serialise(w);
    const t1 = performance.now();
    cloneWorld(w);
    const t2 = performance.now();
    const ps = w.roster.map((id) => w.people[id]);
    const per = (f: (p: (typeof ps)[number]) => number) => (ps.reduce((s, p) => s + f(p), 0) / ps.length).toFixed(1);
    console.log(
      [
        String(d).padStart(5),
        (window / (d - last)).toFixed(2).padStart(8),
        String(Math.round(text.length / 1024)).padStart(8),
        (t1 - t0).toFixed(0).padStart(8),
        (t2 - t1).toFixed(0).padStart(9),
        String(ps.length).padStart(7),
        String(Object.keys(w.rels).length).padStart(5),
        String(w.events.length).padStart(7),
        String(w.history.length).padStart(8),
        per((p) => p.memories.length).padStart(11),
        per((p) => p.recent.length + p.decisions.filter((x) => x.trace).length).padStart(9),
        per((p) => p.decisions.length).padStart(12),
        per((p) => p.timeline.length).padStart(11),
        String(w.news.length).padStart(5),
        String(w.chronicle.length).padStart(10),
      ].join(' '),
    );
    window = 0;
    last = d;
  }
}
const sum = [...total.values()].reduce((a, b) => a + b, 0);
console.log(`\nTime by phase over ${DAYS} days (${(sum / DAYS).toFixed(2)} ms/day in total)`);
for (const [name, ms] of [...total].sort((a, b) => b[1] - a[1])) console.log(`  ${name.padEnd(14)} ${(ms / DAYS).toFixed(3).padStart(7)} ms/day  ${((ms / sum) * 100).toFixed(1).padStart(5)}%  ${'█'.repeat(Math.round((ms / sum) * 40))}`);
