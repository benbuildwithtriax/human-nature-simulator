/**
 * Behavioural tests.
 *
 * The soak test proves the books balance. These prove something harder: that the rules produce the
 * behavioural tendencies they are meant to. Each test either
 *
 *   – measures a tendency across many people and several seeded societies, with a tolerance; or
 *   – takes one society, copies it, changes exactly one thing in the copy (through the engine's own
 *     code paths), runs both forward, and compares.
 *
 * Nothing here asserts a particular person's fate. Run: npm run behaviour [-- quick]
 */
import { alivePeople, makeSim, totalMoney, tr, leaveJob, type Sim } from '../src/engine/core';
import { contrast, fingerprint, replicaBase, replicate, runArm, runExperiment, spread } from '../src/engine/experiment';
import { WORLD_VERSION, createWorld } from '../src/engine/generator';
import { census, counterfactual, difference, shadowOf } from '../src/engine/impact';
import { kinTie } from '../src/engine/kin';
import { storyQuestion } from '../src/engine/stories';
import { decreePhase, remove, type RemovalMode } from '../src/engine/god';
import { REVEAL_AT } from '../src/engine/inner';
import { marry, resolve } from '../src/engine/interactions';
import { activeGrief } from '../src/engine/loss';
import { recall, wariness } from '../src/engine/memory';
import { ruleMind, survey, type ActionType, type Choice, type Mind } from '../src/engine/mind';
import { cloneWorld, migrate, parseWorld, serialise } from '../src/engine/persistence';
import { ensureRel, trustOf } from '../src/engine/relationships';
import { stepDay } from '../src/engine/simulation';
import type { Person, World } from '../src/engine/types';

const QUICK = process.argv.includes('quick');
const ALL_SEEDS = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'];
const SEEDS = QUICK ? ALL_SEEDS.slice(0, 4) : ALL_SEEDS;

let passed = 0;
let failed = 0;
const notes: string[] = [];
function test(name: string, ok: boolean, detail: string) {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}\n      ${detail}`);
  if (!ok) notes.push(name);
}
const section = (t: string) => console.log(`\n── ${t}`);
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const corr = (x: number[], y: number[]) => {
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy || 1);
};
const f = (n: number, d = 1) => n.toFixed(d);

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

type Log = { day: number; who: string; type: ActionType; target?: string }[];
/** A mind that behaves exactly like the default one, and writes down what each person chose. */
const spy = (log: Log): Mind => ({
  decide(S, p) {
    const c = ruleMind.decide(S, p);
    log.push({ day: S.w.day, who: p.id, type: c.type, target: c.target?.id });
    return c;
  },
});
function run(w: World, days: number, log?: Log) {
  const mind = log ? spy(log) : ruleMind;
  for (let i = 0; i < days; i++) stepDay(w, mind);
}
const bare = (type: ActionType, target?: Person): Choice => ({ type, target, score: 1, drivers: ['staged'], terms: [], mems: [] });
const rel = (w: World, a: Person, b: Person) => w.rels[a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`];

/**
 * Carry out one action through the engine's own resolver, re-rolling chance until the outcome named
 * by `want` occurs. The code path is the real one; only the dice are chosen.
 */
function stage(w: World, actor: string, type: ActionType, target: string, want: (w: World, before: number) => boolean): World | null {
  for (let k = 0; k < 400; k++) {
    const c = cloneWorld(w);
    c.rngState = (c.rngState + k * 7919) >>> 0;
    const before = c.nextId;
    const S = makeSim(c);
    resolve(S, c.people[actor], bare(type, c.people[target]));
    c.rngState = S.rng.s;
    if (want(c, before)) return c;
  }
  return null;
}
const happened = (kind: string, title?: string) => (w: World, before: number) => w.events.some((e) => e.id >= before && e.kind === kind && (!title || e.title === title));

/** Give two people a settled, warm friendship. */
function befriend(w: World, a: Person, b: Person, affinity = 62, trust = 74) {
  const r = ensureRel(makeSim(w), a, b);
  r.affinity = affinity;
  r.trustAB = r.trustBA = trust;
  r.interactions = Math.max(r.interactions, 30);
  r.base = Math.max(r.base, 20);
  r.kind = 'friendship';
  return r;
}

/** Two unattached adults who could marry each other. */
function eligiblePair(w: World): [Person, Person] | null {
  const ps = alivePeople(w).filter((p) => !p.partnerId && !p.office && p.age >= 22 && p.age <= 60);
  for (const a of ps) for (const b of ps) if (a.id < b.id && a.attracted.includes(b.gender) && b.attracted.includes(a.gender) && Math.abs(a.age - b.age) <= 14) return [a, b];
  return null;
}

/** Marry two people through the engine, with the bond set to a chosen warmth. */
function wed(w: World, a: Person, b: Person, affinity: number, trust: number, romance: number) {
  const S = makeSim(w);
  const r = ensureRel(S, a, b);
  r.affinity = affinity;
  r.trustAB = r.trustBA = trust;
  r.romance = romance;
  r.interactions = 60;
  r.base = affinity > 0 ? 30 : -20;
  marry(S, a, b);
  r.romance = romance;
  r.affinity = affinity;
  w.rngState = S.rng.s;
}

// ===========================================================================
section('1 · Personality shapes decisions (pooled across societies, first 150 days)');
{
  const rows: { p: Person; acts: Record<string, number>; n: number }[] = [];
  // Always all eight societies: some of these actions are taken on well under 1% of days, and four
  // societies are too few to measure them.
  for (const seed of ALL_SEEDS) {
    const w = createWorld(seed);
    const log: Log = [];
    const start = new Map(alivePeople(w).map((p) => [p.id, p]));
    run(w, 150, log);
    const by = new Map<string, Record<string, number>>();
    for (const e of log) {
      const a = by.get(e.who) ?? {};
      a[e.type] = (a[e.type] ?? 0) + 1;
      by.set(e.who, a);
    }
    for (const [id, acts] of by) if (start.has(id) && w.people[id].alive) rows.push({ p: w.people[id], acts, n: Object.values(acts).reduce((s, x) => s + x, 0) });
  }
  const share = (r: (typeof rows)[number], types: string[]) => types.reduce((s, t) => s + (r.acts[t] ?? 0), 0) / r.n;
  const split = (key: (p: Person) => number, types: string[]) => {
    const sorted = [...rows].sort((a, b) => key(a.p) - key(b.p));
    const k = Math.floor(sorted.length / 3);
    return [mean(sorted.slice(0, k).map((r) => share(r, types))), mean(sorted.slice(-k).map((r) => share(r, types)))];
  };
  const cases: [string, (p: Person) => number, string[], number][] = [
    ['the outgoing seek company more than the reserved', (p) => p.traits.extraversion, ['socialise', 'host', 'gossip', 'confide'], 1.5],
    ['the conscientious work and study more than the careless', (p) => p.traits.conscientiousness, ['workHard', 'study', 'seekJob'], 1.15],
    ['the empathic help more than the unempathic', (p) => p.traits.empathy, ['help', 'give'], 2],
    ['the dishonest scheme more than the honest', (p) => -p.traits.honesty, ['undermine', 'manipulate'], 2],
    ['risk-takers speculate and found more than the cautious', (p) => p.traits.riskTolerance, ['invest', 'foundBusiness', 'proposePartnership'], 2],
    ['the assertive confront more than the meek', (p) => p.traits.assertiveness, ['confront'], 2],
  ];
  for (const [name, key, types, ratio] of cases) {
    const [lo, hi] = split(key, types);
    test(name, hi > lo * ratio && hi - lo > 0.002, `bottom third ${f(lo * 100)}% of days · top third ${f(hi * 100)}% · needed ×${ratio}`);
  }
  // Financial ambition: those whose life goal is wealth or a business, against everyone else.
  const fin = rows.filter((r) => ['wealth', 'business'].includes(r.p.goals.long.type));
  const rest = rows.filter((r) => !['wealth', 'business'].includes(r.p.goals.long.type));
  const econ = ['invest', 'pursue', 'foundBusiness', 'proposePartnership', 'compete', 'workHard'];
  const a = mean(fin.map((r) => share(r, econ)));
  const b = mean(rest.map((r) => share(r, econ)));
  test('those with financial ambitions make more economic moves', a > b * 1.15, `financial ambition (n=${fin.length}) ${f(a * 100)}% of days · others (n=${rest.length}) ${f(b * 100)}%`);
  // Private drives matter beyond visible traits: compare people matched on the visible trait.
  const mid = rows.filter((r) => Math.abs(r.p.traits.extraversion - 50) < 12);
  const loB = mid.filter((r) => r.p.inner.drives.belonging < 40);
  const hiB = mid.filter((r) => r.p.inner.drives.belonging > 60);
  const sa = mean(loB.map((r) => share(r, ['socialise', 'host', 'confide'])));
  const sb = mean(hiB.map((r) => share(r, ['socialise', 'host', 'confide'])));
  test('with visible extraversion held alike, a hidden need to belong still changes behaviour', sb > sa * 1.1, `similar extraversion; weak need to belong (n=${loB.length}) ${f(sa * 100)}% social days · strong (n=${hiB.length}) ${f(sb * 100)}%`);

  section('2 · People differ from one another');
  const types = [...new Set(rows.flatMap((r) => Object.keys(r.acts)))];
  const vec = (r: (typeof rows)[number]) => types.map((t) => (r.acts[t] ?? 0) / r.n);
  let dist = 0;
  let pairs = 0;
  for (let i = 0; i < rows.length; i += 3)
    for (let j = i + 1; j < rows.length; j += 7) {
      const x = vec(rows[i]);
      const y = vec(rows[j]);
      dist += x.reduce((s, v, k) => s + Math.abs(v - y[k]), 0) / 2;
      pairs++;
    }
  const favourite = new Set(rows.map((r) => Object.entries(r.acts).sort((x, y) => y[1] - x[1])[0][0]));
  test('no two people spend their days alike', dist / pairs > 0.3, `on average ${f((dist / pairs) * 100, 0)}% of one person’s days would have to change to match another’s (needed > 30%)`);
  test('people have different characteristic occupations', favourite.size >= 5, `${favourite.size} different "most frequent action" across ${rows.length} people: ${[...favourite].join(', ')}`);
}

// ===========================================================================
section('3 · Trust is built by cooperation and worn down by conflict (after 200 days)');
{
  const coop: number[] = [];
  const conf: number[] = [];
  const trust: number[] = [];
  const aff: number[] = [];
  const wronged: number[] = [];
  const unwronged: number[] = [];
  const reach: number[] = [];
  const infl: number[] = [];
  for (const seed of SEEDS.slice(0, 4)) {
    const w = createWorld(seed);
    run(w, 200);
    for (const k in w.rels) {
      const r = w.rels[k];
      if (!w.people[r.a].alive || !w.people[r.b].alive || r.interactions < 6) continue;
      coop.push(r.cooperations);
      conf.push(r.conflicts);
      trust.push((r.trustAB + r.trustBA) / 2);
      aff.push(r.affinity);
      // Each side separately: does the one who remembers being wronged trust less?
      void wronged;
      void unwronged;
    }
    for (const p of alivePeople(w)) {
      let n = 0;
      for (const k in w.rels) {
        const r = w.rels[k];
        if ((r.a === p.id || r.b === p.id) && r.affinity > 15) n++;
      }
      reach.push(n);
      infl.push(p.influence);
    }
  }
  const bin = (lo: number, hi: number) => mean(trust.filter((_, i) => coop[i] >= lo && coop[i] <= hi));
  test('the more two people have cooperated, the more they trust each other', corr(coop, trust) > 0.25 && bin(9, 999) > bin(0, 2) + 8, `cooperations ~ trust r = ${f(corr(coop, trust), 2)} over ${coop.length} relationships; mean trust ${f(bin(0, 2))} with 0–2 cooperations · ${f(bin(3, 8))} with 3–8 · ${f(bin(9, 999))} with 9 or more`);
  test('conflict wears a relationship down', corr(conf, aff) < -0.25, `conflicts ~ affinity r = ${f(corr(conf, aff), 2)} (needed < −0.25)`);
  test('influence follows from connections', corr(reach, infl) > 0.4, `friendly ties ~ influence r = ${f(corr(reach, infl), 2)} over ${reach.length} people (needed > 0.4)`);
}

// ===========================================================================
section('4 · Betrayal: what it does to the betrayed, and how far it travels');
{
  const d = { lasting: [] as number[], urgeT: [] as number[], urgeC: [] as number[], warmT: [] as number[], warmC: [] as number[], trust: [] as number[], friendlyT: 0, friendlyC: 0, hostileT: 0, hostileC: 0, wary: [] as number[], grudge: [] as number[], immediate: 0, later: [] as number[], knowers: [] as number[], staged: 0, trustStranger: [] as number[] };
  for (const seed of SEEDS) {
    const base = createWorld(seed);
    run(base, 20);
    const ps = alivePeople(base).filter((p) => !p.office);
    // The victim is the most outgoing resident, so that "seeks their company" is a question with an answer;
    // the betrayer is an unrelated acquaintance. Neither is chosen for how they will react.
    const B = [...ps].sort((x, y) => y.traits.extraversion - x.traits.extraversion)[0];
    const A = ps.find((p) => p !== B && p.id !== B.partnerId && !kinTie(B, p.id) && p.age >= 20)!;
    befriend(base, A, B, 70, 76);
    // B has friends of their own, who do not yet have a view of A.
    const friends = ps.filter((p) => p !== A && p !== B).slice(0, 4);
    for (const fr of friends) befriend(base, B, fr, 58, 70);
    B.wealth = Math.max(B.wealth, 1500);
    const treated = stage(base, A.id, 'manipulate', B.id, happened('betrayal', 'Betrayal'));
    if (!treated) continue;
    d.staged++;
    const control = cloneWorld(base);
    const tB = treated.people[B.id];
    d.trust.push(trustOf(rel(treated, A, B), B.id) - trustOf(rel(base, A, B), B.id));
    d.grudge.push(recall(tB, A.id).grudge);
    d.wary.push(wariness(tB));
    // The same stranger, met for the first time in both worlds.
    const stranger = alivePeople(base).find((p) => !rel(base, B, p) && p.id !== B.id);
    if (stranger) {
      const t1 = trustOf(ensureRel(makeSim(cloneWorld(treated)), cloneWorld(treated).people[B.id], treated.people[stranger.id]), B.id);
      const c1 = trustOf(ensureRel(makeSim(cloneWorld(control)), control.people[B.id], control.people[stranger.id]), B.id);
      d.trustStranger.push(t1 - c1);
    }
    // Third parties: nothing yet on the day itself…
    const third = (w: World) => mean(friends.map((fr) => (rel(w, fr, A) ? trustOf(rel(w, fr, A), fr.id) : 45)));
    d.immediate += Math.abs(third(treated) - third(base)) < 0.01 ? 1 : 0;
    const lt: Log = [];
    const lc: Log = [];
    run(treated, 6, lt);
    run(control, 6, lc);
    // …but within a week, B's friends think less of A.
    d.later.push(third(treated) - third(control));
    d.knowers.push(Math.max(0, ...treated.events.filter((e) => e.kind === 'notoriety').map(() => 1), treated.news.filter((n) => n.about === A.id).reduce((s, n) => Math.max(s, n.knowers.length - 1), 0)));
    run(treated, 40, lt);
    run(control, 40, lc);
    if (!treated.people[A.id].alive || !treated.people[B.id].alive || !control.people[A.id].alive || !control.people[B.id].alive) continue;
    d.lasting.push(trustOf(rel(treated, A, B), B.id) - trustOf(rel(control, A, B), B.id));
    // What the victim is inclined to do about the betrayer, weeks later, read from the decision scores themselves.
    for (const [w, urge, warm] of [[treated, d.urgeT, d.warmT], [control, d.urgeC, d.warmC]] as const) {
      const opts = survey(makeSim(cloneWorld(w)), cloneWorld(w).people[B.id]).filter((o) => o.target?.id === A.id);
      urge.push(Math.max(0, ...opts.filter((o) => o.type === 'confront' || o.type === 'undermine').map((o) => o.score)));
      warm.push(Math.max(0, ...opts.filter((o) => ['socialise', 'confide', 'help', 'give'].includes(o.type)).map((o) => o.score)));
    }

    const count = (log: Log, types: string[]) => log.filter((e) => e.who === B.id && e.target === A.id && types.includes(e.type)).length;
    d.friendlyT += count(lt, ['socialise', 'confide', 'help', 'give', 'host']);
    d.friendlyC += count(lc, ['socialise', 'confide', 'help', 'give', 'host']);
    d.hostileT += count(lt, ['confront', 'undermine']);
    d.hostileC += count(lc, ['confront', 'undermine']);
  }
  test('a discovered swindle destroys the victim’s trust in the swindler', mean(d.trust) < -30, `trust changed by ${f(mean(d.trust))} on average across ${d.staged} staged betrayals (needed < −30)`);
  test('trust does not simply grow back', mean(d.lasting) < -25, `46 days later the victim’s trust in the betrayer is still ${f(mean(d.lasting))} points below the world without the betrayal (needed < −25)`);
  test('the victim remembers it, and holds it against them', mean(d.grudge) > 0.6, `grievance held: ${f(mean(d.grudge), 2)} on a 0–1 scale (needed > 0.6)`);
  test('the victim stops seeking the betrayer’s company', d.friendlyT < d.friendlyC * 0.5, `friendly approaches by the victim over 46 days: ${d.friendlyT} after betrayal · ${d.friendlyC} in the identical world without it`);
  test('…and is more inclined to turn on them', mean(d.urgeT) > mean(d.urgeC) + 0.05 && d.hostileT > d.hostileC, `46 days on — score for confronting or undermining them: ${f(mean(d.urgeT), 2)} after · ${f(mean(d.urgeC), 2)} without; hostile acts actually taken in 46 days: ${d.hostileT} vs ${d.hostileC}`);
  test('being betrayed makes a person warier of everyone', mean(d.wary) > 0.3 && mean(d.trustStranger) < -2, `wariness ${f(mean(d.wary), 2)} (0–1); first-meeting trust in the same stranger ${f(mean(d.trustStranger))} points lower`);
  test('word does not reach third parties instantly', d.immediate === d.staged, `${d.immediate} of ${d.staged} worlds: the victim’s friends’ trust in the betrayer unchanged on the day itself`);
  test('…but within a week the victim’s friends trust the betrayer less', mean(d.later) < -2, `their trust in the betrayer ${f(mean(d.later))} points lower than in the world without the betrayal; story reached ${f(mean(d.knowers))} others on average`);
}

// ===========================================================================
section('5 · Reciprocity: a kindness is repaid');
{
  const d = { helpT: [] as number[], helpC: [] as number[], actsT: 0, actsC: 0, grat: [] as number[], n: 0 };
  for (const seed of SEEDS) {
    const base = createWorld(seed);
    run(base, 20);
    const ps = alivePeople(base).filter((p) => !p.office);
    const A = ps[5];
    const B = ps[14];
    const r = befriend(base, A, B, 26, 55);
    r.kind = 'acquaintance';
    A.wealth = 4000;
    B.wealth = 20;
    B.hardship = 4;
    const treated = stage(base, A.id, 'give', B.id, happened('gift'));
    if (!treated) continue;
    d.n++;
    const control = cloneWorld(base);
    d.grat.push(recall(treated.people[B.id], A.id).gratitude);
    // Weeks later the tables turn: B is comfortable again, and A is the one in trouble.
    for (const w of [treated, control]) {
      run(w, 25);
      const a = w.people[A.id];
      const b = w.people[B.id];
      if (!a.alive || !b.alive) continue;
      b.wealth = 3000;
      b.hardship = 0;
      a.wealth = 10;
      a.hardship = 4;
      a.mood.stress = 88;
      leaveJob(w, a);
      const S = makeSim(w);
      const opts = survey(S, b).filter((o) => (o.type === 'help' || o.type === 'give') && o.target?.id === A.id);
      const top = Math.max(0, ...opts.map((o) => o.score));
      (w === treated ? d.helpT : d.helpC).push(top);
      const log: Log = [];
      for (let i = 0; i < 12; i++) {
        const aa = w.people[A.id];
        if (aa.alive) {
          aa.wealth = Math.min(aa.wealth, 10);
          aa.hardship = Math.max(aa.hardship, 4);
        }
        run(w, 1, log);
      }
      const n = log.filter((e) => e.who === B.id && e.target === A.id && (e.type === 'help' || e.type === 'give')).length;
      if (w === treated) d.actsT += n;
      else d.actsC += n;
    }
  }
  test('someone who was given money in need remembers who gave it', mean(d.grat) > 0.4, `gratitude ${f(mean(d.grat), 2)} on a 0–1 scale, across ${d.n} staged gifts (needed > 0.4)`);
  test('when the giver later falls on hard times, the urge to help them is stronger', mean(d.helpT) > mean(d.helpC) + 0.15, `score for helping them: ${f(mean(d.helpT), 2)} after having been helped · ${f(mean(d.helpC), 2)} in the identical world with no prior gift`);
  test('…and they do help more often', d.actsT > d.actsC, `days spent helping or giving over 12 days: ${d.actsT} · ${d.actsC} without the prior gift`);
}

// ===========================================================================
section('6 · Adversity and economic pressure change mood and behaviour');
{
  const d = { appBoom: [] as number[], appBust: [] as number[], stress5: [] as number[], back: 0, total: 0, stress: [] as number[], happy: [] as number[], seekT: 0, seekC: 0, foundBoom: 0, foundBust: 0, investBoom: 0, investBust: 0 };
  for (const seed of SEEDS) {
    const base = createWorld(seed);
    run(base, 20);
    const victims = alivePeople(base)
      .filter((p) => p.job && p.job.wage > 0 && !p.office)
      .slice(0, 6)
      .map((p) => p.id);
    const treated = cloneWorld(base);
    const control = cloneWorld(base);
    for (const id of victims) {
      const p = treated.people[id];
      leaveJob(treated, p);
      const lost = p.wealth - 30;
      if (lost > 0) {
        p.wealth = 30;
        treated.economy.bank += lost;
      }
    }
    const lt: Log = [];
    const lc: Log = [];
    run(treated, 8, lt);
    run(control, 8, lc);
    const still = victims.filter((id) => !treated.people[id].job);
    if (still.length) d.stress5.push(mean(still.map((id) => treated.people[id].mood.stress - control.people[id].mood.stress)));
    run(treated, 6, lt);
    run(control, 6, lc);
    d.back += victims.filter((id) => treated.people[id].job).length;
    d.total += victims.length;
    const out = victims.filter((id) => !treated.people[id].job);
    if (out.length) d.stress.push(mean(out.map((id) => treated.people[id].mood.stress - control.people[id].mood.stress)));
    d.happy.push(mean(victims.map((id) => treated.people[id].mood.happiness - control.people[id].mood.happiness)));
    const cnt = (log: Log) => log.filter((e) => victims.includes(e.who) && ['seekJob', 'askLoan', 'pursue'].includes(e.type)).length;
    d.seekT += cnt(lt);
    d.seekC += cnt(lc);
    // The same society under a boom and under a collapse.
    const boom = cloneWorld(base);
    const bust = cloneWorld(base);
    decreePhase(boom, 'boom');
    decreePhase(bust, 'recession');
    const lb: Log = [];
    const lr: Log = [];
    run(boom, 3, lb);
    run(bust, 3, lr);
    // Appetite for risk on the same day, in the same town, under the two climates.
    for (const [w, into] of [[boom, d.appBoom], [bust, d.appBust]] as const) {
      const S = makeSim(cloneWorld(w));
      into.push(mean(S.alive.map((p) => Math.max(0, ...survey(S, p).filter((o) => ['invest', 'foundBusiness', 'proposePartnership'].includes(o.type)).map((o) => o.score)))));
    }
    run(boom, 17, lb);
    run(bust, 17, lr);
    d.foundBoom += lb.filter((e) => e.type === 'foundBusiness' || e.type === 'proposePartnership').length;
    d.foundBust += lr.filter((e) => e.type === 'foundBusiness' || e.type === 'proposePartnership').length;
    d.investBoom += lb.filter((e) => e.type === 'invest').length;
    d.investBust += lr.filter((e) => e.type === 'invest').length;
  }
  test('while out of work and without savings, people are more stressed', mean(d.stress5) > 3, `eight days in, those still jobless: stress ${f(mean(d.stress5))} points above the same people in the untouched world (needed > 3)`);
  test('…those still out of work two weeks on remain so, and the group is less happy', mean(d.stress) > 3 && mean(d.happy) < -2, `after two weeks ${d.back} of ${d.total} are back in work; those who are not: stress ${f(mean(d.stress))} points above their untouched selves; all six per town: happiness ${f(mean(d.happy))}`);
  test('…and redirects their days toward finding money', d.seekT > d.seekC * 3, `days spent job-hunting, borrowing or chasing contracts: ${d.seekT} · ${d.seekC} in the untouched world`);
  test('appetite for ventures and speculation is higher in a boom than in a recession', mean(d.appBoom) > mean(d.appBust) * 1.15 && d.investBoom + d.foundBoom > d.investBust + d.foundBust, `mean score for the best venture or investment open to each person: ${f(mean(d.appBoom), 2)} in a boom · ${f(mean(d.appBust), 2)} in a recession; investments and ventures actually made in 20 days: ${d.investBoom + d.foundBoom} vs ${d.investBust + d.foundBust}`);
}

// ===========================================================================
section('7 · Loss: death, disappearance, erasure — and what the bond was');
{
  type Out = { grief: number; relief: boolean; hope: number; dHappy10: number; dStress10: number; timeline: number; courtDays: number; mournDays: number; searchDays: number; withdrawn: number; at120: number; stage: number; events: string[]; peak: number; comforted: number; adaptedDay: number };
  const scenario = (seed: string, bond: 'devoted' | 'hostile' | 'cooled', mode: RemovalMode | 'none', support: 'many' | 'none' | 'asis' = 'asis'): Out | null => {
    const w = createWorld(seed);
    run(w, 10);
    const pair = eligiblePair(w);
    if (!pair) return null;
    const [a, b] = pair;
    if (bond === 'devoted') wed(w, a, b, 86, 88, 92);
    else if (bond === 'hostile') wed(w, a, b, -48, 14, 6);
    else wed(w, a, b, 6, 40, 20);
    if (bond === 'hostile') {
      // A marriage gone bad has a history: the engine keeps it together only if the record says so.
      const r = rel(w, a, b);
      r.conflicts = 6;
      r.lastConflictDay = w.day - 30;
    }
    const others = alivePeople(w).filter((p) => p !== a && p !== b);
    if (support === 'many') for (const o of others.slice(0, 6)) befriend(w, a, o, 64, 76);
    if (support === 'none')
      for (const k in w.rels) {
        const r = w.rels[k];
        if ((r.a === a.id || r.b === a.id) && r.a !== b.id && r.b !== b.id) {
          r.affinity = Math.min(r.affinity, 4);
          r.base = Math.min(r.base, 0);
          // Isolated means no family in town either.
          if (r.kin) {
            const o = w.people[r.a === a.id ? r.b : r.a];
            o.kin = o.kin.filter((x) => x.id !== a.id);
            a.kin = a.kin.filter((x) => x.id !== o.id);
            delete r.kin;
            delete r.elder;
          }
        }
      }
    const control = cloneWorld(w);
    const before = w.nextId;
    if (mode !== 'none') remove(w, b.id, mode);
    const s = w.people[a.id];
    const g0 = s.griefs[s.griefs.length - 1];
    const grief = g0 && !g0.relief ? g0.intensity : 0;
    const hope0 = g0?.hope ?? 0;
    const peak0 = g0?.peak ?? 0;
    const log: Log = [];
    const tl0 = s.timeline.length;
    run(w, 10, log);
    run(control, 10);
    const cs = control.people[a.id];
    const dHappy10 = s.mood.happiness - cs.mood.happiness;
    const dStress10 = s.mood.stress - cs.mood.stress;
    run(w, 20, log);
    const mine = log.filter((e) => e.who === a.id);
    const out: Out = {
      grief,
      relief: !!g0?.relief,
      hope: hope0,
      dHappy10,
      dStress10,
      timeline: s.timeline.length - tl0 + (mode !== 'none' ? 1 : 0),
      courtDays: mine.filter((e) => e.type === 'court' || e.type === 'propose').length,
      mournDays: mine.filter((e) => e.type === 'mourn').length,
      searchDays: mine.filter((e) => e.type === 'search').length,
      withdrawn: mine.filter((e) => e.type === 'rest' || e.type === 'mourn').length / Math.max(1, mine.length),
      at120: 0,
      stage: 0,
      events: w.events.filter((e) => e.id >= before).map((e) => e.kind),
      peak: peak0,
      comforted: 0,
      adaptedDay: 0,
    };
    run(w, 90);
    const g = w.people[a.id]?.griefs.find((x) => x.about === b.id);
    out.at120 = g && !g.relief ? g.intensity : 0;
    out.stage = g?.stage ?? 0;
    out.comforted = g?.comforted ?? 0;
    if (g && g.stage < 2) run(w, 280);
    const g2 = w.people[a.id]?.griefs.find((x) => x.about === b.id);
    out.adaptedDay = g2?.adaptedDay ? g2.adaptedDay - g2.day : 999;
    return out;
  };
  const all = (bond: 'devoted' | 'hostile' | 'cooled', mode: RemovalMode | 'none', support: 'many' | 'none' | 'asis' = 'asis') => SEEDS.map((s) => scenario(s, bond, mode, support)).filter((x): x is Out => !!x);

  const death = all('devoted', 'death');
  test('a devoted spouse grieves hard when their partner dies', mean(death.map((x) => x.grief)) > 60 && death.every((x) => x.grief > 40), `grief at the moment of loss: ${f(mean(death.map((x) => x.grief)))} of 100 on average (lowest ${f(Math.min(...death.map((x) => x.grief)))}) across ${death.length} societies`);
  test('…it shows in their mood ten days later', mean(death.map((x) => x.dHappy10)) < -10, `happiness ${f(mean(death.map((x) => x.dHappy10)))} points below the same person in the world where the partner lived (needed < −10)`);
  test('…it is written into their history', death.every((x) => x.timeline >= 1), `timeline entries added to the survivor: ${death.map((x) => x.timeline).join(', ')}`);
  test('…and it changes what they do', mean(death.map((x) => x.mournDays)) >= 1 && death.reduce((s, x) => s + x.courtDays, 0) === 0, `over the next 30 days: ${f(mean(death.map((x) => x.mournDays)))} days at the graveside on average; days spent courting anyone: ${death.reduce((s, x) => s + x.courtDays, 0)}`);
  test('grief eases with time rather than vanishing or lasting for ever', mean(death.map((x) => x.at120 / Math.max(1, x.peak))) < 0.6 && death.every((x) => x.adaptedDay > 45) && death.filter((x) => x.adaptedDay < 999).length >= death.length / 2, `120 days on, grief stands at ${f(mean(death.map((x) => x.at120 / Math.max(1, x.peak))) * 100, 0)}% of its peak; days until adapted: ${death.map((x) => (x.adaptedDay === 999 ? '400+' : x.adaptedDay)).join(', ')}`);

  const hostile = all('hostile', 'death');
  test('a hostile marriage produces relief, not grief', hostile.filter((x) => x.relief).length >= hostile.length * 0.75 && mean(hostile.map((x) => x.grief)) < 10, `${hostile.filter((x) => x.relief).length} of ${hostile.length} survivors felt relief; mean grief ${f(mean(hostile.map((x) => x.grief)))} (devoted: ${f(mean(death.map((x) => x.grief)))})`);
  test('…and no lasting drop in happiness', mean(hostile.map((x) => x.dHappy10)) > mean(death.map((x) => x.dHappy10)) + 8, `happiness vs. untouched world after 10 days: ${f(mean(hostile.map((x) => x.dHappy10)))} (devoted spouse: ${f(mean(death.map((x) => x.dHappy10)))})`);
  const cooled = all('cooled', 'death');
  test('a marriage that has cooled grieves less than a devoted one', mean(cooled.map((x) => x.grief)) < mean(death.map((x) => x.grief)) * 0.6, `mean grief: cooled ${f(mean(cooled.map((x) => x.grief)))} · devoted ${f(mean(death.map((x) => x.grief)))} — the label "spouse" alone does not set the response`);

  const gone = all('devoted', 'disappearance');
  test('a disappearance leaves hope — and the survivor goes looking', gone.every((x) => x.hope > 40) && gone.filter((x) => x.searchDays > 0).length >= gone.length * 0.6 && gone.reduce((s2, x) => s2 + x.mournDays, 0) <= gone.reduce((s2, x) => s2 + x.searchDays, 0), `hope at the outset ${f(mean(gone.map((x) => x.hope)))} of 100; days spent searching in the first month: ${gone.map((x) => x.searchDays).join(', ')}`);
  test('…the town forms a theory within days', gone.filter((x) => x.events.includes('suspicion') || x.events.includes('speculation')).length >= gone.length * 0.75, `${gone.filter((x) => x.events.includes('suspicion')).length} societies fixed on a suspect, ${gone.filter((x) => x.events.includes('speculation')).length} settled on a theory, of ${gone.length}`);
  test('…and not knowing is more stressful than knowing', mean(gone.map((x) => x.dStress10)) > mean(death.map((x) => x.dStress10)), `stress vs. untouched world after 10 days: disappearance +${f(mean(gone.map((x) => x.dStress10)))} · death +${f(mean(death.map((x) => x.dStress10)))}`);
  const erased = all('devoted', 'erase');
  test('erasure with records kept is felt, but nobody searches', mean(erased.map((x) => x.grief)) > 35 && erased.reduce((s, x) => s + x.searchDays, 0) <= gone.reduce((s, x) => s + x.searchDays, 0) / 2, `mean grief ${f(mean(erased.map((x) => x.grief)))}; search days ${erased.reduce((s, x) => s + x.searchDays, 0)} (after a disappearance: ${gone.reduce((s, x) => s + x.searchDays, 0)})`);
  test('the three removals are not equivalent', new Set([mean(death.map((x) => x.grief)) > mean(gone.map((x) => x.grief)), mean(gone.map((x) => x.hope)) > 0, mean(death.map((x) => x.hope)) === 0]).size === 1, `grief death ${f(mean(death.map((x) => x.grief)))} / disappearance ${f(mean(gone.map((x) => x.grief)))} / erasure ${f(mean(erased.map((x) => x.grief)))}; hope ${f(mean(death.map((x) => x.hope)))} / ${f(mean(gone.map((x) => x.hope)))} / ${f(mean(erased.map((x) => x.hope)))}`);

  const many = all('devoted', 'death', 'many');
  const none = all('devoted', 'death', 'none');
  const median = (a: number[]) => { const o = [...a].sort((x, y) => x - y); return o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2; };
  const quicker = many.filter((x, i) => none[i] && x.adaptedDay < none[i].adaptedDay).length;
  // Medians, and a count society by society: one mourner who never adapts in either world should not decide the matter.
  test('social support speeds adaptation', many.length === none.length && median(many.map((x) => x.adaptedDay)) < median(none.map((x) => x.adaptedDay)) * 0.85 && quicker >= many.length * 0.6 && mean(many.map((x) => x.at120)) <= mean(none.map((x) => x.at120)), `days to adapt (median): with six close friends ${f(median(many.map((x) => x.adaptedDay)), 0)} · isolated ${f(median(none.map((x) => x.adaptedDay)), 0)}; quicker with friends in ${quicker} of ${many.length} societies; grief 120 days on ${f(mean(many.map((x) => x.at120)))} vs ${f(mean(none.map((x) => x.at120)))}; comforted ${f(mean(many.map((x) => x.comforted)))} vs ${f(mean(none.map((x) => x.comforted)))} times`);

  // Complete erasure leaves nothing to react to.
  let clean = 0;
  let books = 0;
  let n = 0;
  for (const seed of SEEDS.slice(0, 4)) {
    const w = createWorld(seed);
    run(w, 40);
    const pair = eligiblePair(w);
    if (!pair) continue;
    wed(w, pair[0], pair[1], 86, 88, 92);
    run(w, 5);
    const name = pair[1].name;
    const id = pair[1].id;
    remove(w, id, 'obliterate');
    n++;
    const text = serialise(w);
    const s = w.people[pair[0].id];
    if (!text.includes(name) && !text.includes(`"${id}"`) && !s.griefs.length && !s.partnerId) clean++;
    if (Math.abs(totalMoney(w) - w.economy.supply) < 0.5) books++;
    run(w, 30);
  }
  test('complete erasure removes every trace, and nobody reacts', clean === n && books === n, `${clean} of ${n} societies: name and id absent from the entire saved state, widowed partner has no grief and no memory; books balanced in ${books}`);

  // The gradient of attachment across kinds of bond.
  const grad = { friend: [] as number[], acquaintance: [] as number[] };
  for (const seed of SEEDS) {
    const w = createWorld(seed);
    run(w, 10);
    const ps = alivePeople(w).filter((p) => !p.office);
    const [x, fr, acq] = [ps[2], ps[9], ps[17]];
    befriend(w, x, fr, 66, 76);
    const r = befriend(w, x, acq, 8, 46);
    r.interactions = 4;
    r.kind = 'acquaintance';
    remove(w, x.id, 'death');
    grad.friend.push(activeGrief(w.people[fr.id])?.intensity ?? 0);
    grad.acquaintance.push(activeGrief(w.people[acq.id])?.intensity ?? 0);
  }
  test('grief follows the strength of the bond: spouse > close friend > acquaintance', mean(death.map((x) => x.grief)) > mean(grad.friend) && mean(grad.friend) > mean(grad.acquaintance) + 15, `mean grief: devoted spouse ${f(mean(death.map((x) => x.grief)))} · close friend ${f(mean(grad.friend))} · acquaintance ${f(mean(grad.acquaintance))}`);
}

// ===========================================================================
section('8 · Memory fades, hidden motives surface, influence is contestable');
{
  let big0 = 0;
  let bigLater = 0;
  let smallGone = 0;
  let smallN = 0;
  const revealedStrong: number[] = [];
  const revealedMild: number[] = [];
  let earlyReveals = 0;
  let badEvidence = 0;
  let leaders = 0;
  let stewards = 0;
  let topChanged = 0;
  for (const seed of SEEDS.slice(0, 4)) {
    const w = createWorld(seed);
    earlyReveals += alivePeople(w).reduce((s, p) => s + Object.keys(p.inner.revealed).length, 0);
    const top0 = [...alivePeople(w)].sort((a, b) => b.influence - a.influence)[0].id;
    run(w, 30);
    const marks: { p: string; id: number; strength: number; intensity: number }[] = [];
    for (const p of alivePeople(w)) for (const m of p.memories) marks.push({ p: p.id, id: m.id, strength: m.strength, intensity: m.intensity });
    run(w, 270);
    for (const mk of marks) {
      const now = w.people[mk.p].memories.find((m) => m.id === mk.id);
      if (mk.intensity >= 78) {
        big0++;
        if (now && now.strength > 0 && now.strength <= mk.strength + 30) bigLater++;
      } else if (mk.intensity < 40) {
        smallN++;
        if (!now || now.strength < mk.strength * 0.5) smallGone++;
      }
    }
    for (const p of alivePeople(w)) {
      for (const k of Object.keys(p.inner.drives) as (keyof typeof p.inner.drives)[]) {
        const strong = Math.abs(p.inner.drives[k] - 50) >= 25;
        const mild = Math.abs(p.inner.drives[k] - 50) < 8;
        const rev = p.inner.revealed[k] ? 1 : 0;
        if (strong) revealedStrong.push(rev);
        if (mild) revealedMild.push(rev);
        if (rev && p.inner.evidence[k] < REVEAL_AT) badEvidence++;
      }
    }
    leaders += w.circles.length;
    stewards += w.politics.terms.length;
    if ([...alivePeople(w)].sort((a, b) => b.influence - a.influence)[0].id !== top0) topChanged++;
  }
  test('defining memories last; slight ones fade', big0 > 0 && bigLater / big0 > 0.8 && smallGone / Math.max(1, smallN) > 0.6, `after 270 days: ${bigLater} of ${big0} defining memories still held · ${smallGone} of ${smallN} slight ones gone or halved`);
  test('no motive is visible before behaviour has shown it', earlyReveals === 0 && badEvidence === 0, `revealed at day 0: ${earlyReveals}; revealed without sufficient evidence: ${badEvidence}`);
  test('strong hidden drives come to light; faint ones mostly do not', mean(revealedStrong) > mean(revealedMild) * 3 && mean(revealedStrong) > 0.25, `after 300 days: ${f(mean(revealedStrong) * 100, 0)}% of strong drives evident (n=${revealedStrong.length}) · ${f(mean(revealedMild) * 100, 0)}% of faint ones (n=${revealedMild.length})`);
  test('power is contested: office and influence change hands', stewards / 4 >= 2 && topChanged >= 2, `over 300 days: ${f(stewards / 4)} Steward terms per society; the most influential person changed in ${topChanged} of 4; ${f(leaders / 4)} social circles per society`);
}

// ===========================================================================
section('9 · Experiments: reproducible, independent, and sensitive to intervention');
{
  const spec = { seed: 'lab', days: 100, arms: [{ name: 'Control', interventions: [] }, { name: 'Crisis', interventions: [{ kind: 'phase' as const, day: 20, phase: 'collapse' as const }] }, { name: 'Philanthropist', interventions: [{ kind: 'philanthropist' as const, day: 20 }] }] };
  const x1 = runExperiment(spec);
  const x2 = runExperiment(spec);
  test('identical seed, conditions and interventions give identical outcomes', x1.arms.every((a, i) => a.fingerprint === x2.arms[i].fingerprint), `fingerprints, run 1: ${x1.arms.map((a) => a.fingerprint).join(' ')} · run 2: ${x2.arms.map((a) => a.fingerprint).join(' ')}`);
  const same = (i: number, j: number, upTo: number) => x1.arms[i].series.slice(0, upTo + 1).every((s, k) => s.happiness === x1.arms[j].series[k].happiness && s.avgWealth === x1.arms[j].series[k].avgWealth);
  test('arms are identical day for day until the intervention', same(0, 1, 20) && same(0, 2, 20), 'happiness and wealth series match exactly for days 0–20 in all three arms');
  test('different interventions produce different societies', new Set(x1.arms.map((a) => a.fingerprint)).size === 3, `after 100 days — happiness: ${x1.arms.map((a) => `${a.name} ${f(a.summary.happiness)}`).join(' · ')}; inequality: ${x1.arms.map((a) => `${a.name} ${f(a.summary.gini, 2)}`).join(' · ')}`);
  const base = createWorld('branch');
  run(base, 60);
  const fp = fingerprint(base);
  const day = base.day;
  runArm(base, spec.arms[1], 50);
  runArm(base, spec.arms[2], 50);
  test('an experiment cannot touch the society it branched from', fingerprint(base) === fp && base.day === day, `source society fingerprint ${fp} before and ${fingerprint(base)} after two 50-day branches`);
  const rep = replicate(SEEDS.slice(0, QUICK ? 3 : 5), [spec.arms[0], spec.arms[1]], 60);
  test('an economic collapse leaves a society poorer on average', rep[1].mean.avgWealth < rep[0].mean.avgWealth * 0.97, `averaged over ${QUICK ? 3 : 5} societies, 40 days after the collapse — average wealth: control ${f(rep[0].mean.avgWealth, 0)} · collapse ${f(rep[1].mean.avgWealth, 0)}; firms trading ${f(rep[0].mean.businesses)} · ${f(rep[1].mean.businesses)}; unemployment ${f(rep[0].mean.unemployment)}% · ${f(rep[1].mean.unemployment)}%`);
}

// ===========================================================================
section('10 · Persistence');
{
  const w = createWorld('persist');
  run(w, 80);
  const pair = eligiblePair(w);
  if (pair) {
    wed(w, pair[0], pair[1], 86, 88, 92);
    remove(w, pair[1].id, 'death');
  }
  run(w, 5);
  const copy = parseWorld(serialise(w))!;
  run(w, 60);
  run(copy, 60);
  test('a saved and restored society continues exactly as the original would have', fingerprint(w) === fingerprint(copy), `fingerprint after 60 further days: original ${fingerprint(w)} · restored ${fingerprint(copy)}`);
  const s = pair ? copy.people[pair[0].id] : null;
  test('memories, grief and private drives survive a save', !!s && s.memories.some((m) => m.kind === 'bereavement') && s.griefs.length > 0 && Object.keys(s.inner.drives).length === 7, s ? `${s.memories.length} memories (incl. the bereavement), ${s.griefs.length} grief record, 7 drives restored` : 'no eligible pair');
  // An older save: the same society with every field added in this version taken away.
  const old = JSON.parse(serialise(createWorld('legacy'))) as World & Record<string, unknown>;
  for (let i = 0; i < 50; i++) stepDay(old);
  const drives = JSON.stringify(old.people[old.roster[0]].inner.drives);
  for (const id of old.roster) for (const k of ['memories', 'inner', 'griefs', 'recent', 'kin', 'form', 'burden', 'warnedDay']) delete (old.people[id] as unknown as Record<string, unknown>)[k];
  for (const k of ['news', 'circles', 'chronicle', 'marks', 'minors', 'stories']) delete old[k];
  for (const k in old.rels) for (const f of ['kin', 'elder', 'strain', 'strainWhy', 'lastQuarrelDay', 'affair', 'log']) delete (old.rels[k] as unknown as Record<string, unknown>)[f];
  for (const e of old.events) delete e.cause;
  delete (old.politics as unknown as Record<string, unknown>).graft;
  old.version = 4;
  const ok = migrate(old);
  let ran = true;
  try {
    for (let i = 0; i < 60; i++) stepDay(old);
  } catch (e) {
    ran = false;
    console.log(e);
  }
  test('a version-4 save is upgraded in place and runs on', ok && ran && old.version === WORLD_VERSION && Math.abs(totalMoney(old) - old.economy.supply) < 0.5, `migrated: ${ok}; ran 60 more days: ${ran}; books balanced; history kept (${old.events.length} events)`);
  test('migration gives the same private drives a fresh society would have had', JSON.stringify(old.people[old.roster[0]].inner.drives.recognition) === JSON.stringify(JSON.parse(drives).recognition), 'drives are derived from seed and person, not from the moment of migration');
  test('an unreadable or foreign save is refused rather than loaded', parseWorld('{"version":2,"people":{},"roster":["x"]}') === null && parseWorld('not json') === null, 'version 2 and malformed input both rejected');
}

// ===========================================================================
section('11 · Trouble travels: from a lost living to the home, and from grief to the workplace');
{
  const d = { strain: [] as number[], aff: [] as number[], quarrelT: 0, quarrelC: 0, stood: 0, form: [] as number[], warnT: 0, warnC: 0, n: 0, linked: 0, links: 0, backwards: 0 };
  for (const seed of SEEDS) {
    const base = createWorld(seed);
    run(base, 20);
    const pair = eligiblePair(base);
    if (!pair) continue;
    wed(base, pair[0], pair[1], 58, 70, 70);
    const treated = cloneWorld(base);
    // One of them loses their living and their savings; nothing else differs.
    const A = treated.people[pair[0].id];
    leaveJob(treated, A);
    A.wealth = 0;
    d.n++;
    for (let i = 0; i < 70; i++) {
      // Hold the hardship in place for the test: the question is what sustained want does to a marriage.
      if (treated.people[A.id].alive) {
        treated.economy.supply -= treated.people[A.id].wealth;
        treated.people[A.id].wealth = 0;
        if (treated.people[A.id].job) leaveJob(treated, treated.people[A.id]);
      }
      stepDay(treated);
      stepDay(base);
    }
    const rt = rel(treated, pair[0], pair[1]);
    const rc = rel(base, pair[0], pair[1]);
    d.strain.push((rt.strain ?? 0) - (rc.strain ?? 0));
    d.aff.push(rt.affinity - rc.affinity);
    const q = (w: World) => w.events.filter((e) => e.kind === 'quarrel' && e.actors.includes(pair[0].id) && e.actors.includes(pair[1].id)).length;
    d.quarrelT += q(treated);
    d.quarrelC += q(base);
    d.stood += treated.events.filter((e) => e.kind === 'stoodby' && e.actors.includes(pair[0].id)).length;
  }
  test('a lost living puts measurable strain on a marriage', mean(d.strain) > 12 && d.quarrelT > d.quarrelC, `across ${d.n} couples, 70 days after one partner lost work and savings: strain ${f(mean(d.strain))} points above the identical world where they did not; quarrels at home ${d.quarrelT} against ${d.quarrelC}; the other partner was recorded standing by them ${d.stood} times; affinity between them ${f(mean(d.aff))} relative to the untouched world — want can divide a couple or draw them together, and which depends on who they are`);

  // Grief at work: the surviving spouse's form, against their own untouched self.
  for (const seed of SEEDS) {
    const base = createWorld(seed);
    run(base, 20);
    const ps = alivePeople(base).filter((p) => !p.partnerId && !p.office && p.job && p.job.wage > 0 && p.age >= 22 && p.age <= 60);
    let pair: [Person, Person] | null = null;
    for (const a of ps) for (const b of alivePeople(base)) if (!pair && !b.partnerId && !b.office && a.id !== b.id && !kinTie(a, b.id) && a.attracted.includes(b.gender) && b.attracted.includes(a.gender) && Math.abs(a.age - b.age) <= 14 && b.age >= 22) pair = [a, b];
    if (!pair) continue;
    wed(base, pair[0], pair[1], 86, 88, 92);
    const treated = cloneWorld(base);
    remove(treated, pair[1].id, 'death');
    run(treated, 25);
    run(base, 25);
    if (!treated.people[pair[0].id].alive || !base.people[pair[0].id].alive) continue;
    d.form.push(treated.people[pair[0].id].form - base.people[pair[0].id].form);
    d.warnT += treated.events.filter((e) => (e.kind === 'warning' || e.kind === 'dismissal') && e.actors[0] === pair![0].id).length;
    d.warnC += base.events.filter((e) => (e.kind === 'warning' || e.kind === 'dismissal') && e.actors[0] === pair![0].id).length;
  }
  test('grief is carried to work', mean(d.form) < -8, `25 days after losing a spouse, working form is ${f(mean(d.form))} points below the same person in the world where the spouse lived (${d.form.length} employees); warnings or dismissals: ${d.warnT} against ${d.warnC}`);

  // Causes are recorded, and always point backwards in time.
  for (const seed of SEEDS.slice(0, 3)) {
    const w = createWorld(seed);
    run(w, 300);
    const byId = new Map(w.events.map((e) => [e.id, e]));
    for (const e of w.events) {
      if (e.cause === undefined) continue;
      d.links++;
      const c = byId.get(e.cause);
      if (!c) continue;
      d.linked++;
      if (c.day > e.day || c.id >= e.id) d.backwards++;
    }
  }
  test('events record what they followed from, and a cause never comes after its effect', d.links > 20 && d.backwards === 0, `${d.links} events over three societies and 300 days name a cause (${d.linked} still on record); ${d.backwards} point forwards in time`);
}

// ===========================================================================
section('12 · Kin, inheritance and the next generation');
{
  const d = { kin: [] as number[], plain: [] as number[], pairs: 0, estates: 0, fair: 0, balanced: 0, families: 0 };
  for (const seed of SEEDS) {
    const base = createWorld(seed);
    d.families += alivePeople(base).filter((p) => p.kin.length).length;
    run(base, 10);
    // The same death, with and without the blood tie on record.
    const r = Object.values(base.rels).find((x) => x.kin && x.affinity > 30 && base.people[x.a].alive && base.people[x.b].alive && !base.people[x.a].office && !base.people[x.b].office);
    if (r) {
      d.pairs++;
      const withKin = cloneWorld(base);
      const without = cloneWorld(base);
      const wr = without.rels[`${r.a}|${r.b}`];
      delete wr.kin;
      delete wr.elder;
      without.people[r.a].kin = without.people[r.a].kin.filter((k) => k.id !== r.b);
      without.people[r.b].kin = without.people[r.b].kin.filter((k) => k.id !== r.a);
      wr.kind = 'friendship';
      remove(withKin, r.b, 'death');
      remove(without, r.b, 'death');
      d.kin.push(withKin.people[r.a].griefs.find((g) => g.about === r.b)?.intensity ?? 0);
      d.plain.push(without.people[r.a].griefs.find((g) => g.about === r.b)?.intensity ?? 0);
    }
    // An unmarried parent of grown children dies: the estate is divided among them, to the crown.
    const parent = alivePeople(base).find((p) => !p.married && !p.office && p.kin.filter((k) => k.tie === 'child' && base.people[k.id].alive).length >= 1 && !base.minors.some((m) => m.parents.includes(p.id)));
    if (parent) {
      const w = cloneWorld(base);
      const P = w.people[parent.id];
      P.wealth += 0; // as found
      const kids = P.kin.filter((k) => k.tie === 'child' && w.people[k.id].alive).map((k) => w.people[k.id]);
      const before = kids.map((k) => k.wealth);
      const estate = P.wealth;
      remove(w, P.id, 'death');
      d.estates++;
      if (kids.every((k, i) => Math.abs(k.wealth - before[i] - estate / kids.length) < 0.5)) d.fair++;
      if (Math.abs(totalMoney(w) - w.economy.supply) < 0.5) d.balanced++;
    }
  }
  test('founding societies contain families', d.families / SEEDS.length >= 8, `${f(d.families / SEEDS.length)} residents per society have blood relations on record`);
  test('the death of kin is felt more than the death of an equally close friend', mean(d.kin) > mean(d.plain) + 6, `the same death in the same society — grief with the blood tie ${f(mean(d.kin))} · with the tie struck from the record ${f(mean(d.plain))} (${d.pairs} pairs)`);
  test('an estate passes to the children in equal parts, and no money is lost', d.estates > 0 && d.fair === d.estates && d.balanced === d.estates, `${d.estates} estates divided; equal to the crown in ${d.fair}; books balanced in ${d.balanced}`);

  // The long run: children are born, grow up, and take their place.
  let born = 0;
  let grown = 0;
  let tied = 0;
  let ok = true;
  for (const seed of SEEDS.slice(0, QUICK ? 1 : 2)) {
    const w = createWorld(seed);
    run(w, 1900);
    born += w.events.filter((e) => e.kind === 'birth').length;
    for (const e of w.events.filter((x) => x.kind === 'comingofage')) {
      grown++;
      const p = w.people[e.actors[0]];
      if (p && p.kin.some((k) => k.tie === 'parent')) tied++;
    }
    if (Math.abs(totalMoney(w) - w.economy.supply) > 0.5) ok = false;
  }
  test('generations turn over: children are born, come of age and carry their parents’ name', grown >= 1 && tied === grown && ok, `over 1,900 days: ${born} births on record, ${grown} children came of age, ${tied} of them with their parents on record; books balanced: ${ok}`);
}

// ===========================================================================
section('13 · An affair, discovered');
{
  const d = { staged: 0, trust: [] as number[], memory: 0, sepT: 0, sepC: 0, heard: [] as number[] };
  for (const seed of SEEDS) {
    const base = createWorld(seed);
    run(base, 20);
    const pair = eligiblePair(base);
    if (!pair) continue;
    wed(base, pair[0], pair[1], 44, 66, 55);
    const [A, B] = pair;
    const C = alivePeople(base).find((p) => p.id !== A.id && p.id !== B.id && !p.partnerId && !p.office && !kinTie(A, p.id) && A.attracted.includes(p.gender) && p.attracted.includes(A.gender) && p.age >= 20);
    if (!C) continue;
    const rc = befriend(base, A, C, 55, 70);
    rc.romance = 40;
    // Until it is found out: the same code path the engine uses, with the dice chosen.
    let treated: World | null = cloneWorld(base);
    for (let k = 0; k < 12 && treated && !treated.events.some((e) => e.title === 'An affair comes to light'); k++) treated = stage(treated, A.id, 'affair', C.id, (w, before) => w.nextId >= before) ;
    if (!treated || !treated.events.some((e) => e.title === 'An affair comes to light')) continue;
    d.staged++;
    const control = cloneWorld(base);
    d.trust.push(trustOf(rel(treated, A, B), B.id) - trustOf(rel(base, A, B), B.id));
    if (treated.people[B.id].memories.some((m) => m.kind === 'betrayal' && m.about === A.id)) d.memory++;
    run(treated, 60);
    run(control, 60);
    d.sepT += treated.events.some((e) => e.kind === 'separation' && e.actors.includes(A.id) && e.actors.includes(B.id)) ? 1 : 0;
    d.sepC += control.events.some((e) => e.kind === 'separation' && e.actors.includes(A.id) && e.actors.includes(B.id)) ? 1 : 0;
    d.heard.push(treated.news.filter((n) => n.about === A.id).reduce((s, n) => Math.max(s, n.knowers.length - 1), 0));
  }
  test('a discovered affair destroys the wronged partner’s trust, and is remembered as a betrayal', d.staged > 0 && mean(d.trust) < -35 && d.memory === d.staged, `${d.staged} affairs brought to light: the partner’s trust fell by ${f(-mean(d.trust))}; remembered as a betrayal in ${d.memory}`);
  test('…and such marriages end more often than they otherwise would', d.sepT > d.sepC, `separated within 60 days: ${d.sepT} of ${d.staged} after the discovery · ${d.sepC} of ${d.staged} in the identical world without it`);
}

// ===========================================================================
section('14 · Story threads are readings of the record, not inventions');
{
  let stories = 0;
  let grounded = 0;
  let closedWell = 0;
  let closed = 0;
  let asked = 0;
  let open = 0;
  const kinds = new Set<string>();
  let logs = 0;
  let ordered = 0;
  for (const seed of SEEDS.slice(0, 4)) {
    const w = createWorld(seed);
    run(w, 320);
    const ids = new Set(w.events.map((e) => e.id));
    for (const s of w.stories) {
      stories++;
      kinds.add(s.kind);
      // Every beat is an event that was entered in the record (or has since aged out of it), on or after the day the thread opened.
      if (s.beats.length && s.beats.every((b) => b.event < w.nextId && b.day <= w.day && s.cast.every((id) => !!w.people[id])) && s.beats.some((b) => ids.has(b.event) || b.day < w.day - 100)) grounded++;
      if (s.open) {
        open++;
        if (storyQuestion(w, s).length > 8) asked++;
      } else {
        closed++;
        if (s.outcome && s.outcome.length > 8) closedWell++;
      }
    }
    for (const k in w.rels) {
      const r = w.rels[k];
      if (!r.log || r.log.length < 2) continue;
      logs++;
      if (r.log.every((x, i) => i === 0 || x.day >= r.log![i - 1].day)) ordered++;
    }
  }
  test('every thread is made of events that occurred', stories > 40 && grounded === stories, `${stories} threads across four societies; ${grounded} consist only of recorded events involving people on record; ${kinds.size} kinds of thread arose (${[...kinds].join(', ')})`);
  test('every open thread has an open question, and every closed one an ending', asked === open && closedWell === closed && kinds.size >= 6, `${open} open, each with a question drawn from the present state; ${closed} closed, each with an outcome`);
  test('each pair keeps its own history, in order', logs > 30 && ordered === logs, `${logs} pairs have two or more milestones on record; ${ordered} of them in date order`);
}

// ===========================================================================
section('15 · What an intervention changed');
{
  let same = 0;
  let n = 0;
  let found = 0;
  let touched = 0;
  for (const seed of SEEDS.slice(0, QUICK ? 2 : 4)) {
    const w = createWorld(seed);
    run(w, 60);
    // No intervention: the untouched copy, run forward, must be the society itself.
    const shadow = shadowOf(w);
    run(w, 45);
    const none = counterfactual(w, shadow, 60);
    n++;
    if (!none.diff.people.length && !none.diff.metrics.length && !none.onlyHere.length && !none.onlyThere.length) same++;
    // An intervention: the person removed must be reported, and others with them.
    const before = shadowOf(w);
    const at = census(w);
    const day = w.day;
    const target = [...alivePeople(w)].sort((a, b) => b.influence - a.influence)[0];
    remove(w, target.id, 'death');
    const now = difference(at, census(w), (id) => w.people[id]?.name ?? id);
    run(w, 40);
    const cf = counterfactual(w, before, day);
    if (now.people.some((c) => c.id === target.id && c.notes.includes('is gone')) && cf.diff.people.some((c) => c.id === target.id)) found++;
    touched += cf.diff.people.length;
  }
  test('with no intervention, the alternate history is the real one', same === n, `${same} of ${n} societies: after 45 days the untouched copy differs from the original in nothing — no person, no measure, no event`);
  test('with an intervention, those it touched are found', found === n && touched / n > 3, `the person removed is reported in ${found} of ${n}; 40 days on, ${f(touched / n)} people per society stand differently from where they would have`);
}

section('16 · Replication: the same comparison, many times over');
{
  const plan = [
    { name: 'Left alone', interventions: [] },
    { name: 'Collapse', interventions: [{ kind: 'phase' as const, day: 5, phase: 'collapse' as const }] },
  ];
  const DAYS = 30; // long enough for a collapse to bite, short enough that the town has not yet recovered
  const N = 6;
  const live = (base: World | null, seed: string) =>
    Array.from({ length: N }, (_, i) => {
      const start = replicaBase(base, seed, i);
      return plan.map((a) => runArm(start, a, DAYS));
    });
  // From a seed: different societies.
  const fresh = live(null, 'replica');
  const again = live(null, 'replica');
  test('a replicated design reproduces exactly', fresh.every((r, i) => r.every((a, k) => a.fingerprint === again[i][k].fingerprint)), `${N} replicates × ${plan.length} societies: every fingerprint identical on a second run`);
  test('replicates from a seed are different societies', new Set(fresh.map((r) => r[0].fingerprint)).size === N, `${new Set(fresh.map((r) => r[0].fingerprint)).size} distinct control societies of ${N}`);
  // From a town: the same people, different luck.
  const town = createWorld('replica-town');
  run(town, 80);
  const fp = fingerprint(town);
  const roster = town.roster.join();
  const starts = Array.from({ length: N }, (_, i) => replicaBase(town, 'ignored', i));
  test('replicates of a town begin as the same town', starts.every((s) => s.day === town.day && s.roster.join() === roster && totalMoney(s) === totalMoney(town)), `day ${town.day}, ${town.roster.length} on the roll, ${Math.round(totalMoney(town))} cr in each`);
  const thrown = live(town, 'ignored');
  test('…and then live different lives', new Set(thrown.map((r) => r[0].fingerprint)).size === N, `${new Set(thrown.map((r) => r[0].fingerprint)).size} distinct histories from one starting town`);
  test('…leaving the town itself untouched', fingerprint(town) === fp, `fingerprint ${fp} before and after`);
  // The summary must describe the rows, and nothing more.
  const eco = contrast(
    fresh.map((r) => r[1].summary.economy),
    fresh.map((r) => r[0].summary.economy),
  );
  test('a collapse lowers economic health in every replicate', eco.lower === N && eco.verdict === 'consistent', `lower in ${eco.lower} of ${eco.n}; mean difference ${f(eco.mean)} (from ${f(eco.min)} to ${f(eco.max)})`);
  const same = contrast([1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]);
  const coin = contrast([2, 0, 2, 0, 2, 0], [1, 1, 1, 1, 1, 1]);
  const few = contrast([2, 2, 2], [1, 1, 1]);
  test('no verdict is claimed without the evidence for it', same.verdict === 'none' && coin.verdict === 'mixed' && few.verdict === 'mixed', `identical rows: ${same.verdict}; three up, three down: ${coin.verdict}; three of three: ${few.verdict} (too few to call)`);
  const sp = spread([2, 4, 4, 4, 5, 5, 7, 9]);
  test('mean and spread are computed from the rows', Math.abs(sp.mean - 5) < 1e-9 && Math.abs(sp.sd - Math.sqrt(32 / 7)) < 1e-9 && sp.min === 2 && sp.max === 9, `mean ${f(sp.mean)}, s.d. ${f(sp.sd)}`);
}

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed) {
  console.log('Failed: ' + notes.join(' | '));
  process.exit(1);
}
void tr;
void (0 as unknown as Sim);
