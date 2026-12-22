/** Headless soak test: run societies for a long time and check the engine's invariants. */
import { alivePeople, aliveBusinesses, totalMoney } from '../src/engine/core';
import { createWorld } from '../src/engine/generator';
import { banish, customEvent, decreePhase, grantMoney, summon, trigger } from '../src/engine/god';
import { stepDay } from '../src/engine/simulation';
import type { World } from '../src/engine/types';

const DAYS = Number(process.argv[2] ?? 400);
const seeds = process.argv.slice(3).length ? process.argv.slice(3) : ['alpha', 'beta', 'gamma'];
let failures = 0;
const fail = (msg: string) => {
  failures++;
  console.error('  ✗ ' + msg);
};

function check(w: World) {
  const drift = Math.abs(totalMoney(w) - w.economy.supply);
  if (drift > 0.5) fail(`day ${w.day}: money not conserved (drift ${drift.toFixed(2)})`);
  if (w.economy.treasury < -0.01 || w.economy.bank < -0.01) fail(`day ${w.day}: negative treasury/bank ${w.economy.treasury} ${w.economy.bank}`);
  for (const p of alivePeople(w)) {
    if (!Number.isFinite(p.wealth) || p.wealth < -0.01) fail(`day ${w.day}: ${p.name} wealth ${p.wealth}`);
    for (const k in p.mood) {
      const v = (p.mood as Record<string, number>)[k];
      if (!Number.isFinite(v) || v < 0 || v > 100) fail(`day ${w.day}: ${p.name} ${k}=${v}`);
    }
    if (!Number.isFinite(p.reputation) || !Number.isFinite(p.skill) || !Number.isFinite(p.influence)) fail(`day ${w.day}: ${p.name} NaN stat`);
    if (p.job && p.job.employer !== 'public') {
      const b = w.businesses[p.job.employer];
      if (!b?.alive) fail(`day ${w.day}: ${p.name} works at a dead business`);
      else if (!b.ownerIds.includes(p.id) && !b.employeeIds.includes(p.id)) fail(`day ${w.day}: ${p.name} not on the books of ${b.name}`);
    }
    if (p.partnerId && w.people[p.partnerId].partnerId !== p.id) fail(`day ${w.day}: ${p.name} partner mismatch`);
  }
  for (const b of aliveBusinesses(w)) {
    if (!Number.isFinite(b.cash) || b.cash < -0.01) fail(`day ${w.day}: ${b.name} cash ${b.cash}`);
    if (!b.ownerIds.length) fail(`day ${w.day}: ${b.name} has no owner`);
    for (const id of [...b.ownerIds, ...b.employeeIds]) if (!w.people[id].alive) fail(`day ${w.day}: ${b.name} lists a departed person`);
  }
  for (const k in w.rels) {
    const r = w.rels[k];
    if (![r.affinity, r.trustAB, r.trustBA, r.romance].every(Number.isFinite)) fail(`day ${w.day}: rel ${k} NaN`);
  }
}

for (const seed of seeds) {
  const t0 = Date.now();
  const w = createWorld(seed);
  console.log(`\n── ${seed} · ${w.name} ─────────────────────────`);
  check(w);
  for (let d = 0; d < DAYS; d++) {
    stepDay(w);
    check(w);
    if (failures > 12) break;
  }
  const ms = Date.now() - t0;
  const h = w.history[w.history.length - 1];
  const kinds = new Map<string, number>();
  for (const e of w.events) kinds.set(e.kind.split(':')[0], (kinds.get(e.kind.split(':')[0]) ?? 0) + 1);
  const relKinds = new Map<string, number>();
  for (const k in w.rels) relKinds.set(w.rels[k].kind, (relKinds.get(w.rels[k].kind) ?? 0) + 1);
  console.log(`  ${DAYS} days in ${ms}ms (${(ms / DAYS).toFixed(2)} ms/day) · save size ${(JSON.stringify(w).length / 1024).toFixed(0)} KB`);
  console.log(`  pop ${h.population} · happy ${h.happiness.toFixed(0)} · stress ${h.stress.toFixed(0)} · avg wealth ${h.avgWealth.toFixed(0)} · median ${h.medianWealth.toFixed(0)} · gini ${h.gini.toFixed(2)}`);
  console.log(`  unemployment ${h.unemployment.toFixed(0)}% · stability ${h.stability.toFixed(0)} · economy ${h.economy.toFixed(0)} · prices ${h.priceIndex.toFixed(0)} · firms ${h.businesses} · treasury ${h.treasury.toFixed(0)} · bank ${w.economy.bank.toFixed(0)}`);
  console.log(`  rels: ${[...relKinds].map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`  events (${w.events.length}): ${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  const series = (f: (s: (typeof w.history)[0]) => number) => w.history.filter((_, i) => i % Math.ceil(DAYS / 10) === 0).map((s) => f(s).toFixed(0)).join(' ');
  console.log(`  unemployment over time: ${series((s) => s.unemployment)}`);
  console.log(`  firms over time:        ${series((s) => s.businesses)}`);
  console.log(`  happiness over time:    ${series((s) => s.happiness)}`);
  console.log(`  stability over time:    ${series((s) => s.stability)}`);
  console.log(`  treasury over time:     ${series((s) => s.treasury)}`);
}

// Determinism: same seed ⇒ identical world.
{
  const a = createWorld('determinism');
  const b = createWorld('determinism');
  for (let i = 0; i < 120; i++) {
    stepDay(a);
    stepDay(b);
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) fail('same seed produced different worlds');
  else console.log('\n  ✓ deterministic: same seed ⇒ identical world after 120 days');
  const c = createWorld('determinism-2');
  for (let i = 0; i < 120; i++) stepDay(c);
  if (JSON.stringify(a.history) === JSON.stringify(c.history)) fail('different seeds produced identical histories');
  else console.log('  ✓ different seeds diverge');
}

// Persistence round-trip mid-run must not change the future.
{
  const a = createWorld('roundtrip');
  for (let i = 0; i < 60; i++) stepDay(a);
  const b = JSON.parse(JSON.stringify(a)) as World;
  for (let i = 0; i < 60; i++) {
    stepDay(a);
    stepDay(b);
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) fail('save/load round-trip changed the simulation');
  else console.log('  ✓ save/load round-trip preserves the timeline');
}

// God Mode: every intervention must work and keep the books straight.
{
  const w = createWorld('godmode');
  for (let i = 0; i < 20; i++) stepDay(w);
  const ids = alivePeople(w).map((p) => p.id);
  const before = w.events.length;
  grantMoney(w, ids[0], 5000);
  grantMoney(w, ids[1], -999999);
  if (w.people[ids[1]].wealth !== 0) fail('take money did not floor at zero');
  banish(w, ids[2]);
  if (w.people[ids[2]].alive) fail('banish failed');
  const n = summon(w, { name: 'Test Subject', age: 30, occupation: 'Baker', temperament: 'The Schemer' });
  if (!n.alive || n.name !== 'Test Subject') fail('summon failed');
  for (const ph of ['recession', 'inflation', 'boom', 'collapse', 'jobcrisis', 'stable'] as const) {
    decreePhase(w, ph);
    if (w.economy.phase !== ph) fail(`decreePhase ${ph} failed`);
    stepDay(w);
    check(w);
  }
  for (const t of ['festival', 'scandal', 'election', 'epidemic', 'fire', 'goldrush', 'grant', 'jobfair', 'post'] as const) {
    trigger(w, t);
    stepDay(w);
    check(w);
  }
  customEvent(w, { title: 'Comet', text: 'A comet.', targets: 'all', mood: { happiness: 10, stress: -5 }, wealth: 50, reputation: 1, trust: 5 });
  customEvent(w, { title: 'Curse', text: 'A curse.', targets: [ids[3]], mood: { happiness: -30 }, wealth: -100000, reputation: -20, trust: 0 });
  // Banish the leader and a business owner, then keep going.
  if (w.politics.leaderId) banish(w, w.politics.leaderId);
  const owner = aliveBusinesses(w)[0]?.ownerIds[0];
  if (owner) banish(w, owner);
  for (let i = 0; i < 60; i++) {
    stepDay(w);
    check(w);
  }
  const divine = w.events.filter((e) => e.category === 'divine').length;
  if (divine < 15) fail(`expected interventions in history, found ${divine}`);
  if (!w.politics.leaderId || !w.people[w.politics.leaderId].alive) fail('no leader after banishing the Steward');
  console.log(`  ✓ god mode: ${divine} interventions recorded, ${w.events.length - before} events since, books balanced`);
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nAll invariants hold.');
process.exit(failures ? 1 : 0);
