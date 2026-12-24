/** Headless soak test: run societies for a long time and check the engine's invariants. */
import { alivePeople, aliveBusinesses, totalMoney } from '../src/engine/core';
import { createWorld } from '../src/engine/generator';
import { banish, customEvent, decreePhase, grantMoney, remove, summon, trigger } from '../src/engine/god';
import { stepDay } from '../src/engine/simulation';
import { REVEAL_AT } from '../src/engine/inner';
import { MEMORY_CAP } from '../src/engine/memory';
import { RECENT_TRACES, TIMELINE_CAP } from '../src/engine/simulation';
import { PAIR_LOG_CAP, TRACED_DECISIONS } from '../src/engine/core';
import { DRIVE_KEYS, type World } from '../src/engine/types';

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
    if (p.partnerId && !w.people[p.partnerId].alive) fail(`day ${w.day}: ${p.name} is still partnered to someone who is gone`);
    if (p.memories.length > MEMORY_CAP) fail(`day ${w.day}: ${p.name} holds ${p.memories.length} memories (cap ${MEMORY_CAP})`);
    for (const m of p.memories) {
      if (!Number.isFinite(m.strength) || m.strength < 0 || m.strength > 100) fail(`day ${w.day}: ${p.name} memory strength ${m.strength}`);
      if (m.about && !w.people[m.about]) fail(`day ${w.day}: ${p.name} remembers someone who never existed (${m.about})`);
    }
    for (const g of p.griefs) {
      if (!w.people[g.about]) fail(`day ${w.day}: ${p.name} grieves someone not on record`);
      else if (w.people[g.about].alive) fail(`day ${w.day}: ${p.name} grieves ${w.people[g.about].name}, who is alive`);
      if (!Number.isFinite(g.intensity) || g.intensity < 0 || g.intensity > 100.01) fail(`day ${w.day}: ${p.name} grief ${g.intensity}`);
    }
    for (const k of DRIVE_KEYS) {
      const v = p.inner.drives[k];
      if (!Number.isFinite(v) || v < 0 || v > 100) fail(`day ${w.day}: ${p.name} drive ${k}=${v}`);
      if (p.inner.revealed[k] && p.inner.evidence[k] < REVEAL_AT) fail(`day ${w.day}: ${p.name}'s ${k} revealed without evidence`);
    }
    if (p.recent.length > RECENT_TRACES) fail(`day ${w.day}: ${p.name} keeps ${p.recent.length} recent traces`);
    if (p.decisions.filter((d) => d.trace).length > TRACED_DECISIONS) fail(`day ${w.day}: ${p.name} keeps too many traced decisions`);
    if (p.timeline.length > TIMELINE_CAP + 60) fail(`day ${w.day}: ${p.name}'s timeline has grown to ${p.timeline.length}`);
  }
  for (const b of aliveBusinesses(w)) {
    if (!Number.isFinite(b.cash) || b.cash < -0.01) fail(`day ${w.day}: ${b.name} cash ${b.cash}`);
    if (!b.ownerIds.length) fail(`day ${w.day}: ${b.name} has no owner`);
    for (const id of [...b.ownerIds, ...b.employeeIds]) if (!w.people[id].alive) fail(`day ${w.day}: ${b.name} lists a departed person`);
  }
  for (const k in w.rels) {
    const r = w.rels[k];
    if (![r.affinity, r.trustAB, r.trustBA, r.romance].every(Number.isFinite)) fail(`day ${w.day}: rel ${k} NaN`);
    if (r.bond !== 'none' && (!w.people[r.a].alive || !w.people[r.b].alive)) fail(`day ${w.day}: rel ${k} still bonded though one of them is gone`);
  }
  // Kinship, children, strain, the history kept for a pair.
  for (const id of w.roster) {
    const p = w.people[id];
    for (const k of p.kin) {
      const o = w.people[k.id];
      if (!o) fail(`day ${w.day}: ${p.name} is kin to someone not on record`);
      else {
        const back = o.kin.find((x) => x.id === p.id)?.tie;
        const want = k.tie === 'parent' ? 'child' : k.tie === 'child' ? 'parent' : 'sibling';
        if (back !== want) fail(`day ${w.day}: kinship of ${p.name} and ${o.name} is one-sided (${k.tie}/${back})`);
        if (p.alive && p.partnerId === o.id) fail(`day ${w.day}: ${p.name} is partnered to their own kin`);
      }
    }
    if (p.alive && (!Number.isFinite(p.form) || p.form < 0 || p.form > 100)) fail(`day ${w.day}: ${p.name} form ${p.form}`);
  }
  for (const m of w.minors) {
    if (m.guardian && !w.people[m.guardian]?.alive) fail(`day ${w.day}: the child ${m.first} is in the care of someone who is gone`);
    if (!Number.isFinite(m.trust) || m.trust < 0) fail(`day ${w.day}: the child ${m.first} has a trust of ${m.trust}`);
    for (const id of m.parents) if (!w.people[id]) fail(`day ${w.day}: the child ${m.first} has a parent not on record`);
  }
  for (const k in w.rels) {
    const r = w.rels[k];
    if (r.strain !== undefined && (!Number.isFinite(r.strain) || r.strain < 0 || r.strain > 100)) fail(`day ${w.day}: rel ${k} strain ${r.strain}`);
    if (r.log && r.log.length > PAIR_LOG_CAP + 2) fail(`day ${w.day}: rel ${k} keeps ${r.log.length} milestones`);
    if (r.affair && !w.people[r.affair.by]) fail(`day ${w.day}: rel ${k} records an affair by nobody`);
  }
  // Causes point backwards, to events that exist or have aged out of the record — never forwards.
  for (const e of w.events) if (e.cause !== undefined && e.cause >= e.id) fail(`day ${w.day}: event ${e.id} (${e.kind}) is caused by a later event`);
  if (w.stories.length > 90) fail(`day ${w.day}: ${w.stories.length} story threads kept`);
  for (const st of w.stories) {
    if (!st.cast.length || !st.beats.length) fail(`day ${w.day}: story "${st.title}" has no cast or no beats`);
    if (st.beats.length > 16) fail(`day ${w.day}: story "${st.title}" has ${st.beats.length} beats`);
    for (const id of st.cast) if (!w.people[id]) fail(`day ${w.day}: story "${st.title}" names someone not on record`);
    if (!st.open && !st.outcome) fail(`day ${w.day}: story "${st.title}" closed without an outcome`);
  }
  if (w.news.length > 60) fail(`day ${w.day}: ${w.news.length} stories in circulation`);
  for (const n of w.news) if (n.hop > 3 || w.day - n.day > 15) fail(`day ${w.day}: a story has outlived its bounds (hop ${n.hop}, age ${w.day - n.day})`);
  if (w.chronicle.length > 400) fail(`day ${w.day}: chronicle has ${w.chronicle.length} entries`);
  const inCircle = new Set<string>();
  for (const c of w.circles) {
    if (c.members.length < 3 || !c.members.includes(c.leaderId)) fail(`day ${w.day}: malformed circle ${c.id}`);
    for (const id of c.members) {
      if (inCircle.has(id)) fail(`day ${w.day}: ${id} is in two circles`);
      inCircle.add(id);
    }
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
  const st = new Map<string, number>();
  for (const x of w.stories) st.set(x.kind, (st.get(x.kind) ?? 0) + 1);
  console.log(`  kin ties ${w.roster.reduce((n, id) => n + w.people[id].kin.length, 0) / 2} · children ${w.minors.length} · stories ${w.stories.filter((x) => x.open).length} open / ${w.stories.length}: ${[...st].map(([k, v]) => `${k} ${v}`).join(', ')} · caused events ${w.events.filter((e) => e.cause !== undefined).length}`);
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
  // Every kind of removal, against people with ties, with the books checked after each.
  const tied = () => alivePeople(w).filter((p) => !p.office).sort((x, y) => y.timeline.length - x.timeline.length);
  for (const mode of ['death', 'disappearance', 'erase', 'obliterate'] as const) {
    const p = tied()[0];
    const partner = p.partnerId;
    remove(w, p.id, mode);
    check(w);
    if (mode === 'obliterate' ? !!w.people[p.id] : w.people[p.id].alive) fail(`removal by ${mode} did not take`);
    if (partner && w.people[partner].partnerId) fail(`${mode}: the partner left behind is still attached`);
    for (let i = 0; i < 6; i++) {
      stepDay(w);
      check(w);
    }
  }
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
