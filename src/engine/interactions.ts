/** Resolves a chosen action into consequences: money, mood, trust, reputation, history. */
import { STARTUP_COST, aliveBusinesses, businessOf, clamp, compat, cr, emit, learn, leaveJob, logInteraction, mood, ownsBusiness, recordDecision, tr, workplaceLocation, type Sim } from './core';
import { createBusiness, hire, hirePublic, wageFor } from './generator';
import { dr } from './inner';
import { kinTie } from './kin';
import { comfort, activeGrief, mourn, search } from './loss';
import { forgive, recall, remember, wariness } from './memory';
import type { Choice } from './mind';
import { spread } from './news';
import { bump, ensureRel, relKey, trustOf } from './relationships';
import type { Person } from './types';

/** Lower-case only the leading article, keeping proper nouns intact. */
const lc = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

const social = (S: Sim): string => {
  const spots = ['square', 'park', ...aliveBusinesses(S.w).filter((b) => b.sector === 'hospitality').map((b) => b.id)];
  return S.rng.pick(spots);
};
const at = (p: Person, loc: string, activity: string) => {
  p.location = loc;
  p.activity = activity;
};

/** Word gets around — one friend at a time, over the following days (see news.ts). */
function ripple(S: Sim, wrongdoer: Person, victim: Person, aff: number, _trust: number, story: string) {
  spread(S, wrongdoer, victim, -1, Math.abs(aff) * 4, story);
}

export function becomeCouple(S: Sim, a: Person, b: Person) {
  const r = ensureRel(S, a, b);
  r.bond = 'dating';
  r.bondDay = S.w.day;
  a.partnerId = b.id;
  b.partnerId = a.id;
  for (const p of [a, b]) {
    mood(p, 'happiness', 10);
    remember(S, p, 'romance', p === a ? b : a, `Began courting ${(p === a ? b : a).name}.`, 55);
    mood(p, 'loneliness', -25);
    mood(p, 'confidence', 6);
  }
  const began = emit(S, { category: 'social', kind: 'courtship', title: 'A courtship begins', text: `${a.name} and ${b.name} are now courting.`, actors: [a.id, b.id], importance: 2, effects: 'Happiness +10, loneliness −25 for both.' });
  // Someone else may have had hopes.
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    for (const rc of [...(S.byPerson.get(x.id) ?? [])]) {
      if (rc.romance < 24 || rc.bond !== 'none') continue;
      const c = S.w.people[rc.a === x.id ? rc.b : rc.a];
      if (!c.alive || c.id === y.id || c.partnerId || !c.attracted.includes(x.gender)) continue;
      const sting = 34 + rc.romance * 0.45;
      rc.romance = clamp(rc.romance * 0.5);
      remember(S, c, 'jealousy', y, `${x.name} chose ${y.name}.`, sting);
      bump(S, c, y, { aff: -(7 + Math.max(0, dr(c, 'envy')) * 10 + tr(c, 'neuroticism') * 8 - tr(c, 'agreeableness') * 5) });
      mood(c, 'happiness', -8);
      mood(c, 'loneliness', 8);
      mood(c, 'confidence', -5);
      emit(S, { category: 'personal', kind: 'jealousy', title: 'Passed over', text: `${c.name} had hopes of ${x.name}, who is now courting ${y.name}.`, actors: [c.id, y.id, x.id], importance: 2, effects: `${c.first}: happiness −8; no warmth toward ${y.first}.`, cause: began.id });
    }
  }
}

/** A liaison is found out. */
function exposeAffair(S: Sim, a: Person, b: Person, how: string) {
  const w = S.w;
  const r = ensureRel(S, a, b);
  if (!r.affair || r.affair.known) return;
  r.affair.known = true;
  a.record.secrets = Math.max(0, a.record.secrets - 1);
  a.record.betrayals++;
  a.reputation = clamp(a.reputation - 6);
  b.reputation = clamp(b.reputation - 3);
  const wronged: Person[] = [];
  for (const [cheat, lover] of [
    [a, b],
    [b, a],
  ] as const) {
    const partner = cheat.partnerId ? w.people[cheat.partnerId] : null;
    if (!partner?.alive || partner.id === lover.id) continue;
    wronged.push(partner);
    const pr = bump(S, cheat, partner, { aff: -46, tB: -55, kind: 'betrayal' });
    pr.romance = clamp(pr.romance - 40);
    bump(S, partner, lover, { aff: -30, tA: -25, kind: 'conflict' });
    remember(S, partner, 'betrayal', cheat, `${cheat.name} was carrying on with ${lover.name} behind my back.`, 95);
    remember(S, partner, 'conflict', lover, `${lover.name} was carrying on with ${cheat.name}.`, 62);
    mood(partner, 'happiness', -16);
    mood(partner, 'stress', 16);
    mood(partner, 'confidence', -8);
    spread(S, cheat, partner, -1, 36, `${cheat.name} has been seeing ${lover.name} behind ${partner.name}’s back.`);
  }
  mood(a, 'stress', 12);
  if (!wronged.length) return;
  const first = wronged[0];
  const cheat = first.partnerId === a.id ? a : b;
  const lover = cheat === a ? b : a;
  emit(S, {
    category: 'social',
    kind: 'affair',
    title: 'An affair comes to light',
    text: `${first.name} has discovered that ${cheat.name} has been seeing ${lover.name} in secret${how}.`,
    actors: [cheat.id, first.id, lover.id, ...wronged.slice(1).map((x) => x.id)],
    importance: 3,
    effects: `${first.first}’s trust in ${cheat.first} −55; the town will hear of it.`,
  });
  (r.log ??= []).push({ day: w.day, text: `Their affair was discovered by ${first.name}.`, tone: 'neg' });
}

export function marry(S: Sim, a: Person, b: Person) {
  const r = ensureRel(S, a, b);
  r.bond = 'married';
  r.bondDay = S.w.day;
  r.romance = Math.max(r.romance, 90);
  a.partnerId = b.id;
  b.partnerId = a.id;
  a.married = b.married = true;
  remember(S, a, 'marriage', b, `Married ${b.name}.`, 90);
  remember(S, b, 'marriage', a, `Married ${a.name}.`, 90);
  const move = a.wealth >= b.wealth ? b : a;
  move.home = (move === a ? b : a).home;
  let guests = 0;
  for (const p of [a, b]) {
    mood(p, 'happiness', 18);
    mood(p, 'loneliness', -40);
    mood(p, 'satisfaction', 12);
    for (const fr of S.byPerson.get(p.id) ?? []) {
      if (fr.affinity < 30) continue;
      const g = S.w.people[fr.a === p.id ? fr.b : fr.a];
      if (g === a || g === b) continue;
      mood(g, 'happiness', 3);
      mood(g, 'loneliness', -4);
      guests++;
    }
  }
  emit(S, {
    category: 'social',
    kind: 'marriage',
    title: 'A wedding',
    text: `${a.name} and ${b.name} were married in Founders’ Square${guests ? `, with ${guests} friends in attendance` : ' in a quiet ceremony'}.`,
    actors: [a.id, b.id],
    importance: 3,
    effects: 'Happiness +18 for the couple; their friends’ spirits lifted.',
  });
}

type Resolver = (S: Sim, p: Person, c: Choice) => void;

const R: Record<string, Resolver> = {
  socialise(S, a, c) {
    const b = c.target!;
    const first = !S.w.rels[a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`];
    const chem = compat(a, b);
    // The reserved are harder to draw out.
    const good = S.rng.chance(0.52 + chem * 0.3 + tr(a, 'emotionalIntelligence') * 0.15 + (tr(b, 'extraversion') - 0.5) * 0.2 - (b.mood.stress > 75 ? 0.15 : 0));
    const loc = social(S);
    at(a, loc, `Passing time with ${b.first}`);
    if (b.activity === '') at(b, loc, `Passing time with ${a.first}`);
    if (good) {
      // The outgoing leave a warmer impression.
      // …and warmth only takes where the other is open to company.
      const open = 0.45 + tr(b, 'extraversion') * 0.7 + (b.mood.loneliness / 100) * 0.4;
      const r = bump(S, a, b, { aff: (S.rng.range(1.5, 4) + chem * 2 + tr(a, 'extraversion') * 2.5) * open, tA: 1.2, tB: 1.2, kind: 'coop' });
      for (const p of [a, b]) {
        mood(p, 'loneliness', -6);
        mood(p, 'happiness', 0.5);
      }
      // Passing the time with a friend is a comfort; small talk with a near-stranger is not.
      if (r.affinity >= 25) {
        if (activeGrief(b)) comfort(S, a, b, 0.3);
        if (activeGrief(a)) comfort(S, b, a, 0.3);
      }
      // Sometimes company becomes something more.
      if (!a.partnerId && !b.partnerId && !r.kin && a.attracted.includes(b.gender) && b.attracted.includes(a.gender) && chem > 0.55 && Math.abs(a.age - b.age) <= 16 && S.rng.chance(0.25)) r.romance = clamp(r.romance + S.rng.range(4, 9));
      logInteraction(S, a, b, first ? `Met ${b.name} for the first time; they got on well.` : `Spent a pleasant while with ${b.first}.`, first ? `Met ${a.name} for the first time; they got on well.` : `Spent a pleasant while with ${a.first}.`, 'pos');
    } else {
      bump(S, a, b, { aff: -S.rng.range(0.5, 2.5) });
      mood(a, 'loneliness', -2);
      logInteraction(S, a, b, first ? `Met ${b.name}; the conversation was stilted.` : `An awkward exchange with ${b.first}.`, first ? `Met ${a.name}; the conversation was stilted.` : `An awkward exchange with ${a.first}.`, 'neu');
    }
  },

  confide(S, a, c) {
    const b = c.target!;
    at(a, S.rng.pick(['park', b.home]), `Confiding in ${b.first}`);
    const leaks = tr(b, 'honesty') < 0.35 && S.rng.chance(0.3 * (1 - tr(b, 'honesty')));
    if (leaks) {
      bump(S, a, b, { aff: -24, tA: -30, kind: 'betrayal' });
      b.reputation = clamp(b.reputation - 3);
      b.record.betrayals++;
      mood(a, 'stress', 10);
      remember(S, a, 'betrayal', b, `${b.name} repeated what was told in confidence.`, 70);
      mood(a, 'happiness', -6);
      ripple(S, b, a, -5, -6, `${b.name} repeated what ${a.name} told in confidence.`);
      logInteraction(S, a, b, `Confided in ${b.first} — who repeated every word.`, `Passed on what ${a.first} said in confidence.`, 'neg');
      emit(S, { category: 'social', kind: 'betrayal', title: 'A confidence betrayed', text: `${a.name} confided a private trouble to ${b.name}, who spread it around town.`, actors: [a.id, b.id], importance: 2, effects: `${a.first}’s trust in ${b.first} −30; ${b.first}’s reputation −3.` });
      return;
    }
    const quality = (tr(b, 'empathy') + tr(b, 'emotionalIntelligence')) / 2;
    bump(S, a, b, { aff: 3 + quality * 5, tA: 3 + quality * 4, tB: 3, kind: 'coop' });
    mood(a, 'stress', -(5 + quality * 9));
    mood(a, 'loneliness', -8);
    mood(b, 'loneliness', -4);
    const consoled = comfort(S, b, a, quality);
    if (!consoled && a.mood.stress > 72) remember(S, a, 'help', b, `${b.name} listened when it was all too much.`, 30 + quality * 20);
    logInteraction(S, a, b, `Confided in ${b.first} and felt lighter for it.`, `Listened as ${a.first} unburdened themselves.`, 'pos');
  },

  help(S, a, c) {
    const b = c.target!;
    at(a, b.location || b.home, `Helping ${b.first}`);
    bump(S, a, b, { aff: 6, tB: 6, tA: 1, kind: 'coop' });
    // A helping hand takes the edge off; it does not make the trouble itself go away.
    mood(b, 'stress', -clamp((b.mood.stress - 30) * 0.3, 2, 12));
    mood(b, 'happiness', 3);
    mood(a, 'satisfaction', 2 + tr(a, 'empathy') * 4);
    a.reputation = clamp(a.reputation + 1.1);
    a.record.helped++;
    const consoled = comfort(S, a, b, (tr(a, 'empathy') + tr(a, 'emotionalIntelligence')) / 2);
    if (!consoled && (b.hardship > 1 || b.mood.stress > 80)) remember(S, b, 'help', a, `${a.name} stepped in when things were at their worst.`, 46 + (b.hardship > 1 ? 14 : 0));
    logInteraction(S, a, b, `Helped ${b.first} through a hard stretch.`, `${a.first} stepped in to help when it mattered.`, 'pos');
    if ((b.hardship > 1 || b.mood.stress > 86) && S.rng.chance(0.4)) {
      recordDecision(S, a, `Set aside the day to help ${b.name}.`, c.drivers);
      emit(S, { category: 'social', kind: 'help', title: 'A helping hand', text: `${a.name} spent the day helping ${b.name}, who has been struggling.`, actors: [a.id, b.id], importance: 1, effects: `${b.first}’s stress −12; ${a.first}’s reputation +1.` });
    }
  },

  give(S, a, c) {
    const b = c.target!;
    const amt = Math.round(Math.min(a.wealth * 0.06, S.need * 9));
    if (amt < 5) return R.help(S, a, c);
    a.wealth -= amt;
    b.wealth += amt;
    at(a, b.home, `Bringing help to ${b.first}`);
    bump(S, a, b, { aff: 10, tB: 10, kind: 'coop' });
    mood(b, 'stress', -clamp((b.mood.stress - 30) * 0.25, 2, 10));
    mood(b, 'happiness', 6);
    mood(a, 'satisfaction', 5);
    a.reputation = clamp(a.reputation + 2.4);
    a.record.helped++;
    recordDecision(S, a, `Gave ${cr(amt)} to ${b.name}, expecting nothing back.`, c.drivers);
    remember(S, b, 'gift', a, `${a.name} gave ${cr(amt)}, unasked, when the cost of living could not be met.`, 68);
    spread(S, a, b, 1, 24, `${a.name} gave ${b.name} money when ${b.first} could not make ends meet.`);
    logInteraction(S, a, b, `Gave ${b.first} ${cr(amt)} to see them through.`, `${a.first} quietly handed over ${cr(amt)}.`, 'pos');
    emit(S, { category: 'social', kind: 'gift', title: 'Resources shared', text: `${a.name} gave ${cr(amt)} to ${b.name}, who could not cover the cost of living.`, actors: [a.id, b.id], importance: 2, effects: `${cr(amt)} transferred; ${a.first}’s reputation +2.` });
  },

  askLoan(S, a, c) {
    const b = c.target!;
    const r = ensureRel(S, a, b);
    at(a, b.location || b.home, `Asking ${b.first} for a loan`);
    // The lender's own history with the borrower counts, as does what lending has cost them before.
    const past = recall(b, a.id);
    const p = (kinTie(b, a.id) && r.affinity > -20 ? 0.14 : 0) + 0.12 + (trustOf(r, b.id) / 100) * 0.5 + tr(b, 'empathy') * 0.3 + tr(b, 'agreeableness') * 0.15 - a.record.promisesBroken * 0.14 + past.gratitude * 0.3 - past.grudge * 0.4 - wariness(b) * 0.2;
    const amt = Math.round(Math.min(S.need * S.rng.range(9, 16), b.wealth * 0.18));
    if (amt > 20 && S.rng.chance(p)) {
      b.wealth -= amt;
      a.wealth += amt;
      const due = S.w.day + S.rng.int(14, 24);
      S.w.promises.push({ id: S.w.nextId++, from: a.id, to: b.id, kind: 'loan', amount: amt, madeDay: S.w.day, dueDay: due, extended: false });
      bump(S, a, b, { aff: 4, tA: 5, kind: 'coop' });
      mood(a, 'stress', -8);
      remember(S, a, 'help', b, `${b.name} lent ${cr(amt)} on trust in a hard moment.`, 46);
      recordDecision(S, b, `Lent ${cr(amt)} to ${a.name} on a promise of repayment.`, ['trust', tr(b, 'empathy') > 0.6 ? 'empathy' : 'goodwill']);
      recordDecision(S, a, `Borrowed ${cr(amt)} from ${b.name}, promising to repay within ${due - S.w.day} days.`, c.drivers);
      logInteraction(S, a, b, `Borrowed ${cr(amt)} from ${b.first}.`, `Lent ${a.first} ${cr(amt)}.`, 'pos');
      emit(S, { category: 'personal', kind: 'loan', title: 'A loan between neighbours', text: `${b.name} lent ${cr(amt)} to ${a.name}, to be repaid by day ${due}.`, actors: [a.id, b.id], importance: 2, effects: `${cr(amt)} lent on trust.` });
    } else {
      bump(S, a, b, { aff: -4 });
      mood(a, 'confidence', -4);
      mood(a, 'stress', 4);
      logInteraction(S, a, b, `Asked ${b.first} for a loan and was turned down.`, `Declined to lend ${a.first} money.`, 'neg');
      remember(S, a, 'rejection', b, `${b.name} refused a loan when it was needed.`, a.hardship > 0 ? 42 : 22);
    }
  },

  court(S, a, c) {
    const b = c.target!;
    const r = ensureRel(S, a, b);
    at(a, S.rng.pick(['park', 'square']), `Courting ${b.first}`);
    const attraction = 0.22 + compat(a, b) * 0.42 + (r.affinity / 100) * 0.4 + (a.reputation - 50) / 220 + (a.mood.confidence / 100) * 0.1 - Math.abs(a.age - b.age) / 45 + (tr(a, 'emotionalIntelligence') - 0.5) * 0.2 - recall(b, a.id).grudge * 0.4;
    if (b.partnerId === a.id) {
      // An established couple keeping the flame.
      bump(S, a, b, { aff: 3, tA: 1.5, tB: 1.5, kind: 'coop' });
      r.romance = clamp(r.romance + S.rng.range(3, 8));
      for (const x of [a, b]) {
        mood(x, 'happiness', 2);
        mood(x, 'loneliness', -6);
        mood(x, 'stress', -3);
      }
      logInteraction(S, a, b, `Spent the evening with ${b.first}.`, `Spent the evening with ${a.first}.`, 'pos');
      return;
    }
    if (b.partnerId || !S.rng.chance(clamp(attraction, 0.03, 0.9))) {
      const invested = r.romance > 38;
      bump(S, a, b, { aff: invested ? -6 : -2 });
      r.romance = clamp(r.romance - (invested ? 22 : 5));
      mood(a, 'confidence', invested ? -8 : -3);
      remember(S, a, 'rejection', b, invested ? `${b.name} turned aside long-held hopes.` : `${b.name} declined an overture.`, invested ? 62 : 22);
      logInteraction(S, a, b, `Made an overture to ${b.first}; it was gently declined.`, `Turned aside ${a.first}’s attentions.`, 'neg');
      if (invested) {
        mood(a, 'happiness', -11);
        mood(a, 'loneliness', 10);
        emit(S, { category: 'personal', kind: 'heartbreak', title: 'Romantic disappointment', text: `${a.name}’s long-nursed hopes for ${b.name} have come to nothing.`, actors: [a.id, b.id], importance: 2, effects: `${a.first}: happiness −11, confidence −8.` });
      }
      return;
    }
    bump(S, a, b, { aff: 4, tA: 1.5, tB: 1.5, kind: 'coop' });
    r.romance = clamp(r.romance + S.rng.range(8, 15));
    mood(a, 'happiness', 3);
    mood(b, 'happiness', 2);
    logInteraction(S, a, b, `Spent an evening walking with ${b.first}.`, `Spent an evening walking with ${a.first}.`, 'pos');
    if (r.romance >= 60 && r.bond === 'none' && !a.partnerId && !b.partnerId) {
      recordDecision(S, a, `Asked ${b.name} to walk out together — and was accepted.`, c.drivers);
      becomeCouple(S, a, b);
    }
  },

  propose(S, a, c) {
    const b = c.target!;
    const r = ensureRel(S, a, b);
    at(a, 'park', `Proposing to ${b.first}`);
    recordDecision(S, a, `Proposed marriage to ${b.name}.`, c.drivers);
    if (S.rng.chance((r.romance / 100) * 0.7 + (trustOf(r, b.id) / 100) * 0.3 - 0.05)) {
      marry(S, a, b);
    } else {
      r.romance = clamp(r.romance - 18);
      bump(S, a, b, { aff: -6 });
      mood(a, 'happiness', -12);
      mood(a, 'confidence', -8);
      remember(S, a, 'rejection', b, `${b.name} asked for more time when proposed to.`, 66);
      emit(S, { category: 'personal', kind: 'heartbreak', title: 'A proposal declined', text: `${b.name} asked for more time when ${a.name} proposed marriage.`, actors: [a.id, b.id], importance: 2, effects: `${a.first}: happiness −12.` });
    }
  },

  workHard(S, a, c) {
    const w = S.w;
    at(a, workplaceLocation(w, a), 'Working late');
    learn(a, 0.1 + tr(a, 'conscientiousness') * 0.22 + tr(a, 'intelligence') * 0.08);
    mood(a, 'stress', 2.5);
    mood(a, 'motivation', 1);
    const b = businessOf(w, a);
    const job = a.job!;
    // Those on good form are noticed; those off it are passed over.
    let chance = (0.002 + tr(a, 'conscientiousness') * 0.03 + a.skill / 8000) * (0.5 + a.form / 110);
    // Shared work breeds camaraderie — or friction, between ill-matched temperaments.
    if (b && S.rng.chance(0.3)) {
      const mates = [...b.ownerIds, ...b.employeeIds].filter((id) => id !== a.id).map((id) => w.people[id]);
      if (mates.length) {
        const m = S.rng.pick(mates);
        const fit = compat(a, m) + (tr(a, 'agreeableness') + tr(m, 'agreeableness')) / 2 - 0.5;
        if (S.rng.chance(clamp(fit, 0.15, 0.9))) bump(S, a, m, { aff: 2.5, tA: 1, tB: 1, kind: 'coop' });
        else {
          bump(S, a, m, { aff: -S.rng.range(3, 7), tA: -1.5, tB: -1.5, kind: 'conflict' });
          logInteraction(S, a, m, `Clashed with ${m.first} at work.`, `Clashed with ${a.first} at work.`, 'neg');
        }
      }
    }
    if (b) {
      const owner = w.people[b.ownerIds[0]];
      const r = owner ? w.rels[a.id < owner.id ? `${a.id}|${owner.id}` : `${owner.id}|${a.id}`] : undefined;
      chance += (r?.affinity ?? 0) / 2500;
      if (b.profit <= 0 || b.strain > 2) chance = 0;
      b.quality = clamp(b.quality + (b.ownerIds.includes(a.id) ? 0.5 : 0.15));
      if (b.ownerIds.includes(a.id)) return;
    } else if (w.economy.austerity) chance = 0;
    if (job.grade < 5 && w.day - job.since > 12 && S.rng.chance(chance)) {
      job.grade++;
      job.wage = wageFor(a.skill, job.grade);
      job.since = w.day;
      const titles = ['', '', 'Senior ', 'Head ', 'Chief ', 'Master '];
      const base = job.title.replace(/^(Senior|Head|Chief|Master) /, '');
      job.title = titles[job.grade] + base;
      mood(a, 'confidence', 8);
      mood(a, 'satisfaction', 8);
      mood(a, 'happiness', 5);
      a.record.wins++;
      remember(S, a, 'achievement', null, `Promoted to ${job.title}.`, 50);
      emit(S, { category: 'personal', kind: 'promotion', title: 'Career advancement', text: `${a.name} has been promoted to ${job.title}.`, actors: [a.id], importance: 2, effects: `Daily wage rises to ${cr(job.wage)}; confidence +8.` });
    }
  },

  seekJob(S, a, c) {
    const w = S.w;
    at(a, 'market', 'Looking for work');
    const openings = aliveBusinesses(w).filter((b) => b.openings > 0);
    const publicPosts = S.alive.filter((p) => p.job?.employer === 'public').length;
    const publicOpen = publicPosts < Math.ceil(S.alive.length / 6) && !w.economy.austerity && w.economy.treasury > S.need * 120;
    if (openings.length) {
      const b = openings.sort((x, y) => (y.sector === a.sector ? 1 : 0) - (x.sector === a.sector ? 1 : 0))[0];
      const owner = w.people[b.ownerIds[0]];
      const r = w.rels[a.id < owner.id ? `${a.id}|${owner.id}` : `${owner.id}|${a.id}`];
      const p = 0.03 + (a.skill / 100) * 0.3 + tr(a, 'conscientiousness') * 0.12 + (a.reputation - 50) / 160 + (r?.affinity ?? 0) / 300 + (b.sector === a.sector ? 0.15 : 0);
      if (S.rng.chance(p)) {
        hire(w, b, a);
        b.openings--;
        bump(S, a, owner, { aff: 5, tA: 4, tB: 3, kind: 'coop' });
        mood(a, 'happiness', 9);
        mood(a, 'stress', -12);
        mood(a, 'confidence', 6);
        remember(S, a, 'help', owner, `${owner.name} gave ${a.first} a place at ${b.name}.`, 36);
        recordDecision(S, a, `Took a position at ${b.name}.`, c.drivers);
        emit(S, { category: 'personal', kind: 'hired', title: 'A position filled', text: `${a.name} has been taken on at ${b.name} by ${owner.name}.`, actors: [a.id, owner.id], importance: 2, effects: `${a.first} earns ${cr(a.job!.wage)} a day.` });
        return;
      }
    } else if (publicOpen && S.rng.chance(0.2 + a.skill / 250 + (a.reputation - 50) / 200)) {
      hirePublic(w, a);
      mood(a, 'happiness', 8);
      mood(a, 'stress', -10);
      emit(S, { category: 'personal', kind: 'hired', title: 'A public appointment', text: `${a.name} has been appointed ${a.job!.title}.`, actors: [a.id], importance: 2, effects: `Paid ${cr(a.job!.wage)} a day from the treasury.` });
      return;
    }
    mood(a, 'confidence', -2.5);
    mood(a, 'motivation', -1.5);
  },

  study(S, a) {
    at(a, 'athenaeum', 'Reading at the Athenaeum');
    learn(a, 0.12 + tr(a, 'intelligence') * 0.3 + tr(a, 'openness') * 0.1 + tr(a, 'conscientiousness') * 0.15);
    mood(a, 'satisfaction', 1.5);
    mood(a, 'stress', -1);
  },

  foundBusiness(S, a, c) {
    const w = S.w;
    const cost = Math.round(STARTUP_COST * w.economy.priceIndex);
    if (a.wealth < cost) return R.workHard(S, a, c);
    // The shrewd look for an unserved market; others follow their trade.
    let sector = a.sector === 'civic' || a.sector === 'education' ? 'goods' : a.sector;
    if (tr(a, 'intelligence') > 0.62) {
      const counts = new Map<string, number>();
      for (const b of aliveBusinesses(w)) counts.set(b.sector, (counts.get(b.sector) ?? 0) + 1);
      if ((counts.get(sector) ?? 0) >= 2) {
        const gaps = (['food', 'hospitality', 'goods', 'craft', 'health', 'arts', 'farm', 'finance', 'press'] as const).filter((s) => !counts.get(s));
        if (gaps.length) sector = S.rng.pick(gaps);
      }
    }
    leaveJob(w, a);
    a.wealth -= cost;
    const b = createBusiness(w, S.rng, sector, [a], cost);
    at(a, b.id, `Opening ${b.name}`);
    mood(a, 'confidence', 10);
    mood(a, 'motivation', 12);
    mood(a, 'stress', 8);
    a.record.wins++;
    remember(S, a, 'achievement', null, `Opened ${b.name}.`, 68);
    recordDecision(S, a, `Staked ${cr(cost)} on opening ${b.name}.`, c.drivers);
    emit(S, { category: 'economic', kind: 'founding', title: 'A new enterprise', text: `${a.name} has opened ${b.name}, a ${b.kind.toLowerCase()} in the Market Quarter.`, actors: [a.id], importance: 3, effects: `${cr(cost)} invested; a new employer in town.` });
  },

  proposePartnership(S, a, c) {
    const w = S.w;
    const b = c.target!;
    const r = ensureRel(S, a, b);
    const share = Math.round(STARTUP_COST * w.economy.priceIndex * 0.6);
    at(a, social(S), `Pitching a venture to ${b.first}`);
    const past = recall(b, a.id);
    const p = (trustOf(r, b.id) / 100) * 0.6 + tr(b, 'riskTolerance') * 0.3 + tr(b, 'ambition') * 0.2 - 0.25 - a.record.promisesBroken * 0.12 - a.record.betrayals * 0.1 + past.gratitude * 0.2 - past.grudge * 0.5 - wariness(b) * 0.25;
    if (a.wealth < share || b.wealth < share || ownsBusiness(w, b) || !S.rng.chance(p)) {
      bump(S, a, b, { aff: -2 });
      logInteraction(S, a, b, `Proposed going into business with ${b.first}; they declined.`, `Declined ${a.first}’s business proposal.`, 'neu');
      return;
    }
    leaveJob(w, a);
    leaveJob(w, b);
    a.wealth -= share;
    b.wealth -= share;
    const sector = a.sector === 'civic' || a.sector === 'education' ? (b.sector === 'civic' || b.sector === 'education' ? 'goods' : b.sector) : a.sector;
    const biz = createBusiness(w, S.rng, sector, [a, b], share * 2);
    r.businessId = biz.id;
    bump(S, a, b, { aff: 8, tA: 5, tB: 5, kind: 'coop' });
    for (const x of [a, b]) {
      mood(x, 'motivation', 10);
      mood(x, 'confidence', 7);
    }
    remember(S, a, 'shared', b, `Founded ${biz.name} together with ${b.name}.`, 52);
    remember(S, b, 'shared', a, `Founded ${biz.name} together with ${a.name}.`, 52);
    recordDecision(S, a, `Went into business with ${b.name}, each staking ${cr(share)}.`, c.drivers);
    recordDecision(S, b, `Accepted ${a.name}’s proposal to found ${biz.name} together.`, ['trust in a partner', 'ambition']);
    emit(S, { category: 'economic', kind: 'partnership', title: 'A partnership is struck', text: `${a.name} and ${b.name} have pooled their savings to open ${biz.name}.`, actors: [a.id, b.id], importance: 3, effects: `${cr(share * 2)} invested jointly.` });
  },

  invest(S, a, c) {
    const e = S.w.economy;
    at(a, 'bank', 'Speculating at the Commons Bank');
    const stake = Math.round(a.wealth * (0.04 + tr(a, 'riskTolerance') * 0.1 + tr(a, 'impulsiveness') * 0.08));
    if (stake < 10) return;
    const adj = e.phase === 'boom' ? 0.1 : e.phase === 'recession' ? -0.1 : e.phase === 'collapse' ? -0.22 : 0;
    const win = S.rng.chance(0.42 + tr(a, 'intelligence') * 0.13 - tr(a, 'impulsiveness') * 0.07 + adj);
    const big = stake > S.need * 30;
    if (win) {
      const gain = Math.round(Math.min(stake * S.rng.range(0.35, 1.1), e.bank * 0.05));
      e.bank -= gain;
      a.wealth += gain;
      mood(a, 'happiness', 4);
      mood(a, 'confidence', 5);
      a.record.wins++;
      if (big) {
        recordDecision(S, a, `Put ${cr(stake)} into a speculation that paid ${cr(gain)}.`, c.drivers);
        emit(S, { category: 'personal', kind: 'windfall', title: 'Financial success', text: `${a.name}’s speculation at the Commons Bank returned ${cr(gain)}.`, actors: [a.id], importance: 2, effects: `Wealth +${cr(gain)}.` });
      }
    } else {
      const loss = Math.round(stake * S.rng.range(0.5, 1));
      a.wealth -= loss;
      e.bank += loss;
      mood(a, 'happiness', -5);
      mood(a, 'stress', 6 + tr(a, 'neuroticism') * 6);
      a.record.losses++;
      if (big) {
        remember(S, a, 'loss', null, `Lost ${cr(loss)} on a speculation.`, 46);
        recordDecision(S, a, `Put ${cr(stake)} into a speculation and lost ${cr(loss)}.`, c.drivers);
        emit(S, { category: 'personal', kind: 'loss', title: 'Financial loss', text: `${a.name} lost ${cr(loss)} on an ill-judged speculation.`, actors: [a.id], importance: 2, effects: `Wealth −${cr(loss)}; stress up.` });
      }
    }
  },

  pursue(S, a, c) {
    const opp = c.opp!;
    at(a, opp.kind === 'grant' ? 'athenaeum' : 'assembly', `Pursuing: ${opp.title}`);
    const list = S.contenders.get(opp.id) ?? [];
    list.push(a);
    S.contenders.set(opp.id, list);
  },

  undermine(S, a, c) {
    const b = c.target!;
    at(a, social(S), 'Trading whispers');
    const hit = 1.5 + (a.influence / 100) * 4;
    b.reputation = clamp(b.reputation - hit);
    recordDecision(S, a, `Spread a damaging story about ${b.name}.`, c.drivers);
    if (S.rng.chance(0.24 + tr(b, 'emotionalIntelligence') * 0.3 - tr(a, 'intelligence') * 0.2)) {
      bump(S, a, b, { aff: -18, tB: -22, kind: 'conflict' });
      a.reputation = clamp(a.reputation - 3.5);
      mood(b, 'stress', 8);
      remember(S, b, 'conflict', a, `${a.name} was caught spreading rumours.`, 58);
      ripple(S, a, b, -5, -6, `${a.name} was caught spreading rumours about ${b.name}.`);
      logInteraction(S, a, b, `Was caught spreading rumours about ${b.first}.`, `Discovered ${a.first} had been spreading rumours.`, 'neg');
      emit(S, { category: 'social', kind: 'rumour', title: 'A whisper traced to its source', text: `${b.name} discovered that ${a.name} has been spreading rumours about them.`, actors: [a.id, b.id], importance: 2, effects: `${a.first}’s reputation −3.5; ${b.first}’s −${hit.toFixed(1)}.` });
    } else {
      if (S.rng.chance(0.5)) a.record.secrets++;
      mood(b, 'stress', 3);
      emit(S, { category: 'social', kind: 'rumour', title: 'A rumour circulates', text: `An unflattering story about ${b.name} is doing the rounds. No one admits to starting it.`, actors: [b.id], importance: 1, effects: `${b.first}’s reputation −${hit.toFixed(1)}.` });
    }
  },

  manipulate(S, a, c) {
    const b = c.target!;
    const r = ensureRel(S, a, b);
    at(a, b.location || social(S), `Working on ${b.first}`);
    const amt = Math.round(Math.min(b.wealth * 0.12, S.need * 22));
    recordDecision(S, a, `Talked ${b.name} into a “sure thing” worth ${cr(amt)} — to ${a.first} alone.`, c.drivers);
    const works = S.rng.chance(0.3 + tr(a, 'intelligence') * 0.25 + tr(a, 'emotionalIntelligence') * 0.15 + (trustOf(r, b.id) / 100) * 0.3 - tr(b, 'intelligence') * 0.32);
    if (!works) {
      bump(S, a, b, { aff: -15, tB: -26, kind: 'conflict' });
      a.reputation = clamp(a.reputation - 2);
      logInteraction(S, a, b, `Tried to draw ${b.first} into a scheme; they saw through it.`, `Saw through ${a.first}’s scheme.`, 'neg');
      remember(S, b, 'conflict', a, `${a.name} tried to sell a crooked scheme.`, 50);
      emit(S, { category: 'social', kind: 'scheme', title: 'A scheme falls flat', text: `${b.name} saw through a scheme ${a.name} tried to sell them.`, actors: [a.id, b.id], importance: 2, effects: `${b.first}’s trust in ${a.first} −26.` });
      return;
    }
    b.wealth -= amt;
    a.wealth += amt;
    if (S.rng.chance(0.28 + tr(b, 'emotionalIntelligence') * 0.3)) {
      bump(S, a, b, { aff: -40, tB: -50, kind: 'betrayal' });
      a.reputation = clamp(a.reputation - 8);
      a.record.betrayals++;
      mood(b, 'happiness', -12);
      mood(b, 'stress', 14);
      remember(S, b, 'betrayal', a, `Swindled out of ${cr(amt)} by ${a.name}, whom ${b.first} had trusted.`, 90);
      ripple(S, a, b, -10, -12, `${a.name} swindled ${b.name} out of ${cr(amt)}.`);
      logInteraction(S, a, b, `Swindled ${b.first} out of ${cr(amt)} and was found out.`, `Was swindled out of ${cr(amt)} by ${a.first}.`, 'neg');
      emit(S, { category: 'social', kind: 'betrayal', title: 'Betrayal', text: `${a.name} swindled ${b.name} out of ${cr(amt)} — and ${b.first} has found out.`, actors: [a.id, b.id], importance: 3, effects: `${cr(amt)} taken; ${a.first}’s reputation −8; ${b.first}’s friends turn cold.` });
    } else {
      a.record.secrets += 2;
      bump(S, a, b, { aff: 1 });
      logInteraction(S, a, b, `Quietly profited ${cr(amt)} at ${b.first}’s expense.`, `Put ${cr(amt)} into a venture on ${a.first}’s advice.`, 'neu');
    }
  },

  confront(S, a, c) {
    const b = c.target!;
    at(a, 'square', `Confronting ${b.first}`);
    b.location = 'square';
    a.record.conflicts++;
    recordDecision(S, a, `Confronted ${b.name} in public.`, c.drivers);
    const cool = (tr(a, 'emotionalIntelligence') + tr(b, 'emotionalIntelligence') + tr(b, 'agreeableness')) / 3;
    if (S.rng.chance(cool * 0.45)) {
      bump(S, a, b, { aff: 11, tA: 4, tB: 4 });
      mood(a, 'stress', -4);
      forgive(a, b.id);
      forgive(b, a.id);
      logInteraction(S, a, b, `Had it out with ${b.first}; the air is clearer.`, `Had it out with ${a.first}; the air is clearer.`, 'neu');
      emit(S, { category: 'social', kind: 'dispute', title: 'A frank exchange', text: `${a.name} and ${b.name} had it out in Founders’ Square — and parted on better terms than they met.`, actors: [a.id, b.id], importance: 2, effects: 'Affinity +11.' });
      return;
    }
    bump(S, a, b, { aff: -S.rng.range(8, 15), tA: -4, tB: -6, kind: 'conflict' });
    const aWins = tr(a, 'assertiveness') + S.rng.range(-0.25, 0.25) > tr(b, 'assertiveness');
    const [win, lose] = aWins ? [a, b] : [b, a];
    mood(win, 'confidence', 5);
    mood(lose, 'confidence', -6);
    remember(S, win, 'conflict', lose, `A bitter public quarrel with ${lose.name}.`, 38);
    remember(S, lose, 'humiliation', win, `Bested by ${win.name} in a public quarrel.`, 46);
    for (const p of [a, b]) mood(p, 'stress', 8);
    (tr(a, 'agreeableness') < tr(b, 'agreeableness') ? a : b).reputation -= 1.2;
    logInteraction(S, a, b, `A bitter public quarrel with ${b.first}.`, `A bitter public quarrel with ${a.first}.`, 'neg');
    emit(S, { category: 'social', kind: 'dispute', title: 'Public disagreement', text: `${a.name} and ${b.name} quarrelled openly in Founders’ Square. ${win.first} had the better of it.`, actors: [a.id, b.id], importance: 2, effects: 'Both more stressed; relations worsen.' });
  },

  reconcile(S, a, c) {
    const b = c.target!;
    const r = ensureRel(S, a, b);
    at(a, b.location || 'park', `Seeking peace with ${b.first}`);
    recordDecision(S, a, `Went to ${b.name} to make peace.`, c.drivers);
    const p = 0.2 + tr(b, 'agreeableness') * 0.35 + tr(a, 'emotionalIntelligence') * 0.2 + tr(b, 'empathy') * 0.15 + Math.min((S.w.day - r.lastConflictDay) / 60, 0.25) - r.betrayals * 0.15 - tr(b, 'neuroticism') * 0.1 - recall(b, a.id).grudge * 0.25;
    if (S.rng.chance(p)) {
      r.affinity = clamp(r.affinity + 30, -100, 100);
      forgive(a, b.id);
      forgive(b, a.id);
      remember(S, a, 'shared', b, `Made peace with ${b.name}.`, 40);
      remember(S, b, 'shared', a, `Made peace with ${a.name}.`, 40);
      bump(S, a, b, { tA: 10, tB: 12, kind: 'coop' });
      for (const x of [a, b]) {
        mood(x, 'stress', -8);
        mood(x, 'happiness', 4);
      }
      a.reputation = clamp(a.reputation + 1);
      logInteraction(S, a, b, `Made peace with ${b.first}.`, `Accepted ${a.first}’s olive branch.`, 'pos');
      emit(S, { category: 'social', kind: 'reconciliation', title: 'Reconciliation', text: `${a.name} and ${b.name} have put their quarrel behind them.`, actors: [a.id, b.id], importance: r.conflicts > 2 || r.betrayals ? 3 : 2, effects: 'Affinity +30, trust restored in part, stress −8.' });
    } else {
      bump(S, a, b, { aff: -3 });
      mood(a, 'confidence', -4);
      logInteraction(S, a, b, `Offered ${b.first} an olive branch; it was refused.`, `Refused ${a.first}’s attempt to make peace.`, 'neg');
      remember(S, a, 'rejection', b, `${b.name} refused an offer of peace.`, 32);
    }
  },

  mentor(S, a, c) {
    const b = c.target!;
    const r = ensureRel(S, a, b);
    at(a, workplaceLocation(S.w, a), `Teaching ${b.first}`);
    const fresh = r.mentorId !== a.id;
    r.mentorId = a.id;
    learn(b, 0.3 + a.skill / 250 + tr(b, 'conscientiousness') * 0.15);
    bump(S, a, b, { aff: 4, tA: 2, tB: 3.5, kind: 'coop' });
    mood(a, 'satisfaction', 4);
    mood(b, 'confidence', 2.5);
    mood(b, 'motivation', 2);
    a.reputation = clamp(a.reputation + 0.5);
    logInteraction(S, a, b, `Spent the day teaching ${b.first}.`, `Learned from ${a.first}.`, 'pos');
    if (fresh) {
      remember(S, b, 'help', a, `${a.name} took ${b.first} under their wing.`, 50);
      recordDecision(S, a, `Took ${b.name} under their wing.`, c.drivers);
      emit(S, { category: 'social', kind: 'mentorship', title: 'A mentor found', text: `${a.name} has taken the younger ${b.name} under their wing.`, actors: [a.id, b.id], importance: 2, effects: `${b.first}’s skills will grow faster.` });
    }
  },

  campaign(S, a, c) {
    const w = S.w;
    const charm = (tr(a, 'extraversion') + tr(a, 'emotionalIntelligence')) / 2;
    if (c.style === 'patronage') {
      // Goodwill, bought by the round.
      const spend = Math.round(Math.min(a.wealth * 0.05, S.need * 12));
      if (spend >= S.need * 2) {
        const venue = aliveBusinesses(w).filter((b) => b.sector === 'hospitality' || b.sector === 'food');
        a.wealth -= spend;
        if (venue.length) S.rng.pick(venue).cash += spend;
        else w.economy.bank += spend;
        at(a, 'square', 'Standing drinks for the campaign');
        const treated = S.rng.sample(S.alive.filter((x) => x.id !== a.id), 6);
        for (const v of treated) bump(S, a, v, { aff: 2.5 + charm * 2.5 - tr(v, 'honesty') * 1.5, tB: 0.5 });
        if (!a.decisions.some((d) => d.day > w.day - 12 && d.text.startsWith('Opened their purse'))) recordDecision(S, a, `Opened their purse to win votes, spending ${cr(spend)} on the town’s goodwill.`, c.drivers);
        return;
      }
    } else if (c.style === 'coalition' && c.target) {
      // Courting someone whose friends vote as they do.
      const lead = c.target;
      const circle = w.circles.find((x) => x.leaderId === lead.id);
      const cand = w.politics.candidates.find((x) => x.id === a.id);
      const r = ensureRel(S, a, lead);
      at(a, lead.location || 'square', `Seeking ${lead.first}’s backing`);
      const past = recall(lead, a.id);
      const yes = S.rng.chance(clamp(0.12 + r.affinity / 150 + trustOf(r, lead.id) / 260 + charm * 0.25 + (a.reputation - 50) / 200 + past.gratitude * 0.25 - past.grudge * 0.4, 0.02, 0.9));
      if (yes && circle && cand) {
        circle.backs = a.id;
        if (!cand.endorsements.includes(lead.id)) cand.endorsements.push(lead.id);
        bump(S, a, lead, { aff: 6, tA: 4, tB: 3, kind: 'coop' });
        remember(S, a, 'help', lead, `${lead.name} brought a whole circle behind the campaign.`, 50);
        recordDecision(S, a, `Won ${lead.name}’s backing, and with it a circle of ${circle.members.length}.`, c.drivers);
        emit(S, { category: 'political', kind: 'endorsement', title: 'A circle declares', text: `${lead.name} has brought their circle of ${circle.members.length} behind ${a.name}’s campaign.`, actors: [a.id, lead.id], importance: 2, effects: `${circle.members.length} voters now lean toward ${a.first}.` });
      } else {
        bump(S, a, lead, { aff: -1.5 });
        logInteraction(S, a, lead, `Asked for ${lead.first}’s backing and was put off.`, `Declined to back ${a.first}’s campaign.`, 'neu');
      }
      return;
    }
    at(a, 'square', 'Campaigning in the square');
    for (const v of S.rng.sample(S.alive.filter((x) => x.id !== a.id), 3)) {
      bump(S, a, v, { aff: S.rng.chance(0.35 + charm * 0.5) ? 2 + charm * 4 : -1.5, tB: charm * 2 });
    }
    const fee = Math.min(a.wealth, S.need * 0.5);
    a.wealth -= fee;
    S.w.economy.bank += fee;
  },

  gossip(S, a, c) {
    const b = c.target!;
    const subject = c.about!;
    at(a, social(S), `Gossiping with ${b.first}`);
    const mine = ensureRel(S, a, subject);
    const ab = bump(S, a, b, { aff: 1.2, kind: 'coop' });
    const weight = trustOf(ab, b.id) / 100;
    const exaggeration = tr(a, 'honesty') < 0.4 && mine.affinity < 0 ? 1.6 : 1;
    const theirs = ensureRel(S, b, subject);
    theirs.affinity = clamp(theirs.affinity + mine.affinity * 0.1 * weight * exaggeration, -100, 100);
    subject.reputation = clamp(subject.reputation + (mine.affinity / 100) * 0.6 * weight);
  },

  affair(S, a, c) {
    const w = S.w;
    const b = c.target!;
    const partner = a.partnerId ? w.people[a.partnerId] : null;
    if (!partner?.alive || partner.id === b.id) return R.court(S, a, c);
    const r = ensureRel(S, a, b);
    at(a, S.rng.pick(['park', 'market']), 'Away on an errand');
    if (!r.affair) {
      // The other must be willing.
      const willing = 0.22 + compat(a, b) * 0.3 + r.affinity / 220 + r.romance / 180 - tr(b, 'honesty') * 0.34 - (b.partnerId ? 0.14 : 0) - Math.max(0, dr(b, 'principle')) * 0.18;
      if (!S.rng.chance(clamp(willing, 0.03, 0.85))) {
        bump(S, a, b, { aff: -5, tB: -6 });
        r.romance = clamp(r.romance - 8);
        mood(a, 'confidence', -5);
        remember(S, a, 'rejection', b, `${b.name} would have nothing to do with it.`, 36);
        logInteraction(S, a, b, `Made an advance to ${b.first}, who turned it down flat.`, `Turned down an advance from ${a.first}, who is spoken for.`, 'neg');
        // An honest friend of the partner's does not keep it to themselves.
        const bp = w.rels[relKey(b.id, partner.id)];
        if (tr(b, 'honesty') > 0.62 && bp && bp.affinity > 28) {
          bump(S, a, partner, { aff: -22, tB: -28, kind: 'betrayal' });
          remember(S, partner, 'betrayal', a, `${a.name} made an advance to ${b.name}; ${b.first} told me.`, 72);
          bump(S, b, partner, { aff: 5, tB: 8 });
          mood(partner, 'happiness', -9);
          mood(partner, 'stress', 9);
          a.reputation = clamp(a.reputation - 3);
          emit(S, { category: 'social', kind: 'affair', title: 'An advance reported', text: `${a.name} made an advance to ${b.name} — who went straight to ${partner.name} with it.`, actors: [a.id, partner.id, b.id], importance: 2, effects: `${partner.first}’s trust in ${a.first} −28.` });
        }
        return;
      }
      r.affair = { by: a.id, since: w.day, known: false };
      a.record.secrets++;
      recordDecision(S, a, `Began meeting ${b.name} in secret, behind ${partner.name}’s back.`, c.drivers);
      (r.log ??= []).push({ day: w.day, text: `${a.name} and ${b.name} began meeting in secret.`, tone: 'neu' });
    }
    bump(S, a, b, { aff: 4, tA: 1.5, tB: 1.5, kind: 'coop' });
    r.romance = clamp(r.romance + S.rng.range(6, 12));
    mood(a, 'loneliness', -8);
    mood(a, 'stress', 2 + tr(a, 'neuroticism') * 3);
    mood(b, 'loneliness', -6);
    logInteraction(S, a, b, `Met ${b.first} in secret.`, `Met ${a.first} in secret.`, 'pos');
    // Sooner or later someone notices.
    if (!r.affair.known && S.rng.chance(0.07 + tr(partner, 'emotionalIntelligence') * 0.1 + Math.min(w.day - r.affair.since, 60) / 900)) exposeAffair(S, a, b, S.rng.pick(['', ' — a neighbour saw them together', ' — a note was left where it could be found']));
  },

  mourn(S, a) {
    const g = activeGrief(a);
    if (!g) return R.rest(S, a, { type: 'rest', score: 0, drivers: [], terms: [], mems: [] });
    mourn(S, a, g);
  },

  search(S, a) {
    const g = activeGrief(a);
    if (!g) return R.rest(S, a, { type: 'rest', score: 0, drivers: [], terms: [], mems: [] });
    search(S, a, g);
  },

  rest(S, a) {
    at(a, S.rng.chance(0.3) ? 'park' : a.home, a.mood.stress > 60 ? 'Recovering at home' : 'Keeping to themselves');
    mood(a, 'stress', -(6 + (1 - tr(a, 'neuroticism')) * 6));
    if (tr(a, 'extraversion') > 0.6) mood(a, 'loneliness', 2);
  },

  host(S, a, c) {
    const w = S.w;
    const friends = (S.byPerson.get(a.id) ?? []).filter((r) => r.affinity >= 25).map((r) => w.people[r.a === a.id ? r.b : r.a]);
    const guests = S.rng.sample(friends, Math.min(friends.length, S.rng.int(3, 5)));
    const cost = Math.round(S.need * (2 + guests.length));
    const venue = aliveBusinesses(w).filter((b) => b.sector === 'hospitality' || b.sector === 'food');
    if (a.wealth < cost || guests.length < 2) return R.rest(S, a, c);
    a.wealth -= cost;
    if (venue.length) S.rng.pick(venue).cash += cost;
    else w.economy.treasury += cost;
    at(a, a.home, 'Hosting a dinner');
    for (const g of guests) {
      g.location = a.home;
      bump(S, a, g, { aff: 4.5, tB: 2, kind: 'coop' });
      mood(g, 'loneliness', -8);
      mood(g, 'happiness', 1);
    }
    for (let i = 0; i < guests.length; i++) for (let j = i + 1; j < guests.length; j++) bump(S, guests[i], guests[j], { aff: 1.5 });
    mood(a, 'loneliness', -12);
    mood(a, 'happiness', 3);
    a.reputation = clamp(a.reputation + 0.8);
    recordDecision(S, a, `Hosted a dinner for ${guests.length} friends at a cost of ${cr(cost)}.`, c.drivers);
    emit(S, { category: 'social', kind: 'gathering', title: 'A dinner party', text: `${a.name} hosted a dinner for ${guests.map((g) => g.first).join(', ')}.`, actors: [a.id, ...guests.map((g) => g.id)], importance: 1, effects: 'Bonds strengthened around the table.' });
  },

  compete(S, a, c) {
    const w = S.w;
    const rivalOwner = c.target!;
    const mine = ownsBusiness(w, a);
    const theirs = ownsBusiness(w, rivalOwner);
    if (!mine || !theirs) return R.workHard(S, a, c);
    at(a, mine.id, `Competing with ${theirs.name}`);
    // The unscrupulous poach staff; the rest fight on price.
    if (tr(a, 'honesty') < 0.42 && theirs.employeeIds.length && mine.cash > S.need * 30 && S.rng.chance(0.5)) {
      const staff = theirs.employeeIds.map((id) => w.people[id]).sort((x, y) => y.skill - x.skill)[0];
      const loyal = w.rels[staff.id < rivalOwner.id ? `${staff.id}|${rivalOwner.id}` : `${rivalOwner.id}|${staff.id}`];
      if (S.rng.chance(0.55 - (loyal?.affinity ?? 0) / 200 + tr(staff, 'ambition') * 0.2)) {
        const grade = Math.min(5, staff.job!.grade + 1);
        leaveJob(w, staff);
        hire(w, mine, staff);
        staff.job!.grade = grade;
        staff.job!.wage = wageFor(staff.skill, grade);
        bump(S, a, rivalOwner, { aff: -16, tB: -14, kind: 'conflict' });
        bump(S, staff, rivalOwner, { aff: -8, tB: -10 });
        remember(S, rivalOwner, 'betrayal', a, `${a.name} lured ${staff.name} away from ${theirs.name}.`, 55);
        remember(S, rivalOwner, 'conflict', staff, `${staff.name} left for a rival.`, 40);
        recordDecision(S, a, `Lured ${staff.name} away from ${theirs.name}.`, c.drivers);
        emit(S, { category: 'economic', kind: 'poaching', title: 'Staff poached', text: `${a.name} of ${mine.name} has lured ${staff.name} away from ${theirs.name}. ${rivalOwner.first} is furious.`, actors: [a.id, staff.id, rivalOwner.id], importance: 2, effects: `${theirs.name} loses its most skilled hand.` });
        return;
      }
    }
    const spend = Math.round(Math.min(mine.cash * 0.08, S.need * 6));
    if (spend < S.need) return;
    mine.cash -= spend;
    w.economy.bank += spend;
    const already = mine.boostUntil > w.day;
    mine.boost = 1.3;
    mine.boostUntil = w.day + 10;
    bump(S, a, rivalOwner, { aff: -5 - tr(rivalOwner, 'neuroticism') * 4, kind: 'conflict' });
    if (!already) {
      recordDecision(S, a, `Cut prices at ${mine.name} to take custom from ${theirs.name}.`, c.drivers);
      emit(S, { category: 'economic', kind: 'pricewar', title: 'A price war', text: `${mine.name} has slashed its prices, squeezing ${theirs.name}.`, actors: [a.id, rivalOwner.id], importance: 2, effects: `${mine.name} draws 30% more custom for ten days.` });
    }
  },
};

export function resolve(S: Sim, p: Person, c: Choice) {
  if (c.target && !c.target.alive) return R.rest(S, p, c);
  R[c.type](S, p, c);
}

/** After everyone has acted: settle who wins each contested opportunity. */
export function resolveOpportunities(S: Sim) {
  const { w, rng } = S;
  const e = w.economy;
  for (const [oppId, list] of S.contenders) {
    const opp = w.opportunities.find((o) => o.id === oppId);
    if (!opp) continue;
    const merit = (p: Person) => p.skill * 0.5 + p.reputation * 0.2 + p.traits.assertiveness * 0.2 + p.traits.intelligence * 0.15 + rng.range(0, 30);
    const ranked = list.map((p) => ({ p, m: merit(p) })).sort((x, y) => y.m - x.m);
    const win = ranked[0].p;
    const second = ranked[1]?.p;

    if (opp.kind === 'grant') {
      learn(win, 7);
      mood(win, 'satisfaction', 8);
      mood(win, 'confidence', 6);
      emit(S, { category: 'personal', kind: 'opportunity', title: 'An opportunity seized', text: `${win.name} won ${lc(opp.title)}.`, actors: [win.id], importance: 2, effects: 'Skill +7.' });
    } else if (opp.kind === 'post') {
      leaveJob(w, win);
      hirePublic(w, win);
      win.job!.grade = 3;
      win.job!.wage = wageFor(win.skill, 3);
      win.job!.title = opp.title;
      mood(win, 'confidence', 8);
      mood(win, 'happiness', 6);
      emit(S, { category: 'personal', kind: 'opportunity', title: 'An appointment', text: `${win.name} has been appointed ${opp.title}${second ? `, ahead of ${second.name}` : ''}.`, actors: second ? [win.id, second.id] : [win.id], importance: 2, effects: `A public salary of ${cr(win.job!.wage)} a day.` });
    } else {
      const purse = Math.min(opp.value, e.bank * 0.5);
      e.bank -= purse;
      const r = second ? ensureRel(S, win, second) : null;
      const cooperate = second && r && r.affinity > 18 && (tr(win, 'agreeableness') + tr(second, 'agreeableness')) / 2 > 0.42;
      if (cooperate && second && r) {
        // Negotiation: the assertive and the emotionally astute carve out more.
        const lev = (p: Person) => tr(p, 'assertiveness') * 0.6 + tr(p, 'emotionalIntelligence') * 0.4;
        const share = clamp(0.5 + (lev(win) - lev(second)) * 0.5, 0.3, 0.7);
        const owed = Math.round(purse * (1 - share));
        // The winner collects the purse — and then must honour the split.
        const cheats = tr(win, 'honesty') < 0.4 && rng.chance((1 - tr(win, 'honesty')) * 0.55 - trustOf(r, win.id) / 400 - tr(win, 'conscientiousness') * 0.2);
        if (cheats) {
          win.wealth += purse;
          win.record.promisesBroken++;
          win.record.betrayals++;
          win.reputation = clamp(win.reputation - 7);
          remember(S, second, 'betrayal', win, `${win.name} kept the whole of a contract we had agreed to share.`, 85);
          bump(S, win, second, { aff: -38, tB: -45, kind: 'betrayal' });
          mood(second, 'happiness', -9);
          mood(second, 'stress', 10);
          ripple(S, win, second, -9, -11, `${win.name} cheated ${second.name} out of a shared contract.`);
          recordDecision(S, win, `Kept the whole ${cr(purse)} from the contract shared with ${second.name}.`, ['self-interest', 'flexible scruples']);
          emit(S, { category: 'social', kind: 'betrayal', title: 'A partner cheated', text: `${win.name} and ${second.name} agreed to share ${lc(opp.title)} — then ${win.first} kept the entire ${cr(purse)}.`, actors: [win.id, second.id], importance: 3, effects: `${second.first} is owed ${cr(owed)}; ${win.first}’s reputation −7.` });
        } else {
          win.wealth += purse - owed;
          second.wealth += owed;
          win.record.promisesKept++;
          bump(S, win, second, { aff: 9, tA: 6, tB: 8, kind: 'coop' });
          remember(S, win, 'shared', second, `Won and shared a contract with ${second.name}.`, 45);
          remember(S, second, 'kept', win, `${win.name} honoured our split of a contract to the last crown.`, 50);
          for (const p of [win, second]) mood(p, 'satisfaction', 5);
          emit(S, { category: 'economic', kind: 'deal', title: 'A deal well made', text: `${win.name} and ${second.name} negotiated a joint bid for ${lc(opp.title)}, splitting ${cr(purse)} ${Math.round(share * 100)}/${Math.round((1 - share) * 100)}.`, actors: [win.id, second.id], importance: 2, effects: 'Trust between them grows.' });
        }
      } else {
        win.wealth += purse;
        win.record.wins++;
        remember(S, win, 'achievement', null, `Secured ${lc(opp.title)}.`, 48);
        mood(win, 'confidence', 6);
        mood(win, 'happiness', 4);
        emit(S, { category: 'economic', kind: 'contract', title: 'A contract won', text: `${win.name} secured ${lc(opp.title)}, worth ${cr(purse)}${second ? `, beating ${second.name} to it` : ''}.`, actors: second ? [win.id, second.id] : [win.id], importance: 2, effects: `Wealth +${cr(purse)}.` });
      }
      // The outbid remember it — the ambitious and the anxious most of all.
      for (const { p } of ranked.slice(cooperate ? 2 : 1)) {
        bump(S, p, win, { aff: -3 - (tr(p, 'ambition') + tr(p, 'neuroticism')) * 4, kind: 'conflict' });
        mood(p, 'confidence', -3);
        p.record.losses++;
      }
    }
    w.opportunities = w.opportunities.filter((o) => o.id !== oppId);
  }
}

/** Debts fall due. Whether they are honoured is a matter of character — and it is remembered. */
export function settlePromises(S: Sim) {
  const { w, rng } = S;
  const keep: typeof w.promises = [];
  for (const pr of w.promises) {
    const from = w.people[pr.from];
    const to = w.people[pr.to];
    if (!from.alive || !to.alive) continue;
    if (pr.dueDay > w.day) {
      keep.push(pr);
      continue;
    }
    const r = ensureRel(S, from, to);
    // The dutiful will go short themselves to settle a debt; the careless want a comfortable margin first.
    const duty = tr(from, 'conscientiousness');
    const canPay = from.wealth >= pr.amount + S.need * 5 * (1 - duty);
    const will = 0.08 + tr(from, 'honesty') * 0.42 + duty * 0.55 + r.affinity / 220 - tr(from, 'impulsiveness') * 0.1;
    if (canPay && rng.chance(will)) {
      from.wealth -= pr.amount;
      to.wealth += pr.amount;
      from.record.promisesKept++;
      from.reputation = clamp(from.reputation + 1.2);
      remember(S, to, 'kept', from, `${from.name} repaid ${cr(pr.amount)} as promised.`, 44);
      bump(S, from, to, { aff: 4, tB: 10, kind: 'coop' });
      logInteraction(S, from, to, `Repaid ${to.first} the ${cr(pr.amount)} owed.`, `${from.first} repaid ${cr(pr.amount)} as promised.`, 'pos');
      emit(S, { category: 'personal', kind: 'repaid', title: 'A promise kept', text: `${from.name} repaid ${cr(pr.amount)} to ${to.name}, as promised.`, actors: [from.id, to.id], importance: 1, effects: `${to.first}’s trust in ${from.first} +10.` });
    } else if (!pr.extended && (tr(from, 'honesty') > 0.5 || duty > 0.55)) {
      pr.extended = true;
      pr.dueDay = w.day + 12;
      // The dutiful pay down what they can in the meantime.
      const part = Math.floor(Math.min(pr.amount * 0.6, Math.max(0, from.wealth - S.need * 3)) * duty);
      if (part > 0) {
        from.wealth -= part;
        to.wealth += part;
        pr.amount -= part;
      }
      bump(S, from, to, { tB: -4 });
      logInteraction(S, from, to, `Asked ${to.first} for more time to repay.`, `${from.first} asked for more time to repay.`, 'neu');
      keep.push(pr);
    } else {
      from.record.promisesBroken++;
      from.reputation = clamp(from.reputation - 5);
      bump(S, from, to, { aff: -22, tB: -28, kind: 'betrayal' });
      remember(S, to, 'brokenPromise', from, `${from.name} never repaid the ${cr(pr.amount)} lent on trust.`, 74);
      ripple(S, from, to, -6, -9, `${from.name} failed to repay ${to.name}.`);
      // A known defaulter is trusted a little less by everyone.
      for (const o of S.byPerson.get(from.id) ?? []) {
        if (o.a === from.id) o.trustBA = clamp(o.trustBA - 2.5);
        else o.trustAB = clamp(o.trustAB - 2.5);
      }
      mood(to, 'stress', 6);
      recordDecision(S, from, canPay ? `Chose not to repay ${cr(pr.amount)} owed to ${to.name}.` : `Defaulted on ${cr(pr.amount)} owed to ${to.name}.`, canPay ? ['self-interest', 'flexible scruples'] : ['financial hardship']);
      logInteraction(S, from, to, `Failed to repay ${to.first}.`, `${from.first} never repaid the ${cr(pr.amount)}.`, 'neg');
      emit(S, { category: 'social', kind: 'default', title: 'A promise broken', text: `${from.name} has failed to repay the ${cr(pr.amount)} borrowed from ${to.name}${from.record.promisesBroken > 1 ? ` — the ${['', '', 'second', 'third', 'fourth', 'fifth'][from.record.promisesBroken] ?? 'latest'} such default` : ''}.`, actors: [from.id, to.id], importance: from.record.promisesBroken > 1 ? 3 : 2, effects: `${to.first}’s trust in ${from.first} −28; everyone trusts ${from.first} a little less.` });
    }
  }
  w.promises = keep;
}
