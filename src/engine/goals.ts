import { BASE_NEED, STARTUP_COST, clamp, emit, mood, ownsBusiness, tr, type Sim } from './core';
import { friendsOf } from './relationships';
import type { RNG } from './rng';
import type { Goal, GoalType, Person, World } from './types';

const LONG_LABEL: Partial<Record<GoalType, string>> = {
  wealth: 'Accumulate a fortune',
  business: 'Establish a business of their own',
  politics: 'Gain political influence',
  companionship: 'Find lasting companionship',
  respect: 'Become widely respected',
  knowledge: 'Master their craft',
  independence: 'Achieve financial independence',
  community: 'Become the heart of the community',
};

function mk(type: GoalType, label: string, horizon: 'short' | 'long', day: number, base: number, target: number, ref?: string): Goal {
  return { type, label, horizon, setDay: day, progress: 0, base, target, ref };
}

export function chooseLongGoal(w: World, rng: RNG, p: Person, exclude?: GoalType): Goal {
  const owns = !!ownsBusiness(w, p);
  const opts: [GoalType, number][] = [
    ['wealth', tr(p, 'ambition') * 1.0 + (1 - tr(p, 'empathy')) * 0.4],
    ['business', owns ? 0 : tr(p, 'ambition') * 0.7 + tr(p, 'riskTolerance') * 0.7],
    ['politics', p.office ? 0 : tr(p, 'ambition') * 0.6 + tr(p, 'assertiveness') * 0.6 + tr(p, 'extraversion') * 0.35],
    ['companionship', p.married ? 0 : 0.35 + tr(p, 'agreeableness') * 0.5 + tr(p, 'extraversion') * 0.3],
    ['respect', tr(p, 'conscientiousness') * 0.4 + tr(p, 'honesty') * 0.45 + tr(p, 'ambition') * 0.3],
    ['knowledge', p.skill > 84 ? 0 : tr(p, 'openness') * 0.7 + tr(p, 'intelligence') * 0.6],
    ['independence', (1 - tr(p, 'riskTolerance')) * 0.5 + tr(p, 'conscientiousness') * 0.5 + tr(p, 'neuroticism') * 0.3],
    ['community', tr(p, 'empathy') * 0.7 + tr(p, 'extraversion') * 0.5 + tr(p, 'agreeableness') * 0.4],
  ];
  const usable = opts.filter(([t]) => t !== exclude);
  // Sharpen so that personality clearly dominates the choice.
  const type = rng.weighted(
    usable.map((o) => o[0]),
    usable.map((o) => Math.pow(o[1], 3)),
  );
  const need = BASE_NEED * w.economy.priceIndex;
  let base = 0;
  let target = 100;
  if (type === 'wealth') {
    base = p.wealth;
    target = Math.max(6000, p.wealth * 2.5);
  } else if (type === 'respect') {
    base = Math.min(p.reputation, 70);
    target = 82;
  } else if (type === 'knowledge') {
    base = Math.min(p.skill, 80);
    target = 90;
  } else if (type === 'independence') {
    base = Math.min(p.wealth, need * 100);
    target = Math.max(need * 160, p.wealth * 1.6);
  } else if (type === 'community') {
    target = 8;
  }
  return mk(type, LONG_LABEL[type]!, 'long', w.day, base, target);
}

export function chooseShortGoal(S: Sim, p: Person): Goal {
  const { w, rng } = S;
  const day = w.day;
  const owns = !!ownsBusiness(w, p);
  if (!p.job) return mk('findWork', 'Find steady work', 'short', day, 0, 1);
  const opts: [Goal, number][] = [];
  opts.push([mk('save', `Put aside ${Math.round(S.need * 20)} crowns`, 'short', day, p.wealth, p.wealth + S.need * 20), 0.4 + tr(p, 'conscientiousness') * 0.6]);
  const friends = friendsOf(S, p);
  opts.push([mk('makeFriend', 'Make a new friend', 'short', day, friends, friends + 1), 0.2 + p.mood.loneliness / 100 + tr(p, 'extraversion') * 0.3]);
  if (!owns && p.job.employer !== 'public') opts.push([mk('promotion', 'Earn a promotion', 'short', day, p.job.grade, p.job.grade + 1), 0.2 + tr(p, 'ambition') * 0.9]);
  if (p.mood.stress > 60) opts.push([mk('calm', 'Find some peace of mind', 'short', day, p.mood.stress, 36), 0.4 + p.mood.stress / 100]);
  if (!p.partnerId && p.age >= 20) opts.push([mk('courtship', 'Find someone to court', 'short', day, 0, 1), 0.15 + p.mood.loneliness / 130 + tr(p, 'extraversion') * 0.2]);
  if (p.skill < 85) opts.push([mk('learn', 'Sharpen their skills', 'short', day, p.skill, Math.min(96, p.skill + 4)), 0.2 + tr(p, 'openness') * 0.5 + tr(p, 'intelligence') * 0.3]);
  let worst: { id: string; aff: number } | null = null;
  for (const r of S.byPerson.get(p.id) ?? []) {
    if (r.affinity < -30 && (!worst || r.affinity < worst.aff)) worst = { id: r.a === p.id ? r.b : r.a, aff: r.affinity };
  }
  if (worst) {
    const o = w.people[worst.id];
    const peaceable = tr(p, 'agreeableness') + tr(p, 'empathy') > 1.05;
    opts.push([
      mk('settleScore', peaceable ? `Make peace with ${o.name}` : `Settle the score with ${o.name}`, 'short', day, worst.aff, -8, worst.id),
      0.5 + tr(p, 'neuroticism') * 0.4,
    ]);
  }
  return rng.weighted(
    opts.map((o) => o[0]),
    opts.map((o) => o[1]),
  );
}

export function goalProgress(S: Sim, p: Person, g: Goal): number {
  const { w } = S;
  const span = (v: number) => clamp(((v - g.base) / Math.max(0.001, g.target - g.base)) * 100);
  switch (g.type) {
    case 'wealth':
    case 'independence':
    case 'save':
      return span(p.wealth);
    case 'business':
      return ownsBusiness(w, p) ? 100 : clamp((p.wealth / (STARTUP_COST * w.economy.priceIndex)) * 80, 0, 80);
    case 'politics':
      return p.office ? 100 : clamp((p.influence / 85) * 90, 0, 90);
    case 'companionship': {
      if (p.married) return 100;
      if (p.partnerId) return 65;
      let best = 0;
      for (const r of S.byPerson.get(p.id) ?? []) best = Math.max(best, r.romance);
      return clamp(best * 0.5, 0, 50);
    }
    case 'respect':
      return span(p.reputation);
    case 'knowledge':
    case 'learn':
      return span(p.skill);
    case 'community':
    case 'makeFriend':
      return span(friendsOf(S, p));
    case 'findWork':
      return p.job ? 100 : 0;
    case 'promotion':
      return !p.job ? 0 : ownsBusiness(w, p) ? 100 : span(p.job.grade);
    case 'calm':
      return p.mood.stress <= g.target ? 100 : clamp(((g.base - p.mood.stress) / Math.max(1, g.base - g.target)) * 100);
    case 'courtship':
      return p.partnerId ? 100 : 0;
    case 'settleScore': {
      const o = g.ref ? w.people[g.ref] : null;
      if (!o || !o.alive) return 100;
      const r = w.rels[p.id < o.id ? `${p.id}|${o.id}` : `${o.id}|${p.id}`];
      if (!r) return 100;
      // Peace achieved — or the rival has been thoroughly bested.
      if (o.reputation < 25 && tr(p, 'agreeableness') < 0.5) return 100;
      return span(r.affinity);
    }
  }
  return 0;
}

/** Step 2 of the day: measure every ambition; celebrate, replace or abandon as needed. */
export function evaluateGoals(S: Sim) {
  const { w, rng } = S;
  for (const p of S.alive) {
    const s = p.goals.short;
    s.progress = goalProgress(S, p, s);
    if (s.progress >= 100) {
      mood(p, 'satisfaction', 9);
      mood(p, 'confidence', 5);
      mood(p, 'happiness', 4);
      p.timeline.push({ day: w.day, text: `Achieved a personal aim: ${s.label.toLowerCase()}.`, category: 'personal', importance: 1 });
      p.goals.short = chooseShortGoal(S, p);
    } else if (w.day - s.setDay > 50 || (s.type !== 'findWork' && !p.job)) {
      if (w.day - s.setDay > 50) mood(p, 'satisfaction', -4);
      p.goals.short = chooseShortGoal(S, p);
    }

    const l = p.goals.long;
    l.progress = goalProgress(S, p, l);
    if (l.progress >= 100) {
      mood(p, 'satisfaction', 22);
      mood(p, 'happiness', 14);
      mood(p, 'confidence', 12);
      p.reputation = clamp(p.reputation + 3);
      emit(S, {
        category: 'personal',
        kind: 'ambition',
        title: 'A life’s ambition fulfilled',
        text: `${p.name} has done what they set out to do: ${l.label.toLowerCase()}.`,
        actors: [p.id],
        importance: 3,
        effects: 'Satisfaction +22, happiness +14, reputation +3.',
      });
      p.goals.long = chooseLongGoal(w, rng, p, l.type);
    }
  }
}

/** How strongly a person's current ambitions pull them toward a kind of action. */
const BOOST: Partial<Record<GoalType, Record<string, number>>> = {
  wealth: { invest: 0.25, workHard: 0.25, pursue: 0.3, manipulate: 0.12, compete: 0.2 },
  business: { foundBusiness: 0.7, proposePartnership: 0.55, workHard: 0.15 },
  politics: { campaign: 0.5, host: 0.3, socialise: 0.15, pursue: 0.15, gossip: 0.1 },
  companionship: { court: 0.5, propose: 0.4 },
  courtship: { court: 0.45 },
  respect: { help: 0.3, mentor: 0.3, give: 0.2, workHard: 0.1 },
  knowledge: { study: 0.6 },
  learn: { study: 0.5 },
  independence: { workHard: 0.3, invest: -0.15, host: -0.1 },
  save: { workHard: 0.3, invest: -0.1, host: -0.15 },
  community: { socialise: 0.35, host: 0.3, help: 0.2, confide: 0.2 },
  makeFriend: { socialise: 0.4, confide: 0.15 },
  findWork: { seekJob: 0.6 },
  promotion: { workHard: 0.5 },
  calm: { rest: 0.4, confide: 0.3 },
};

export const boostsFor = (type: GoalType): Record<string, number> | undefined => BOOST[type];

export function goalBoost(p: Person, action: string): number {
  return (BOOST[p.goals.long.type]?.[action] ?? 0) + (BOOST[p.goals.short.type]?.[action] ?? 0) * 0.8;
}
