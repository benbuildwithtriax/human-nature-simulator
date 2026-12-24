/**
 * Decision-making. A `Mind` looks at one person's situation and chooses what they do today.
 *
 * The default `ruleMind` is a utility model. Every available action is scored as a sum of named
 * terms — traits, mood, money, the standing of a relationship, what is remembered about the other
 * person, private drives, ambitions, grief — and one option is then drawn: nearly greedily for
 * deliberate people, more erratically for impulsive ones. Randomness chooses among options the
 * person's nature has already ranked; it never replaces the ranking.
 *
 * Because each score is kept as its list of terms, the reasoning behind a choice can be shown
 * exactly as it was computed (the Decision Inspector). Nothing is explained after the fact.
 *
 * To plug in a different reasoning system (e.g. an LLM), implement `Mind` and pass it to `stepDay`.
 */
import { STARTUP_COST, clamp, compat, ownsBusiness, tr, type Sim } from './core';
import { TRAIT_LABEL } from './data';
import { boostsFor } from './goals';
import { DRIVE_FACTOR, MOTIVE, dr } from './inner';
import { kinTie, kinWord } from './kin';
import { activeGrief, griefLoad } from './loss';
import { burden, recall, wariness } from './memory';
import { other, trustOf } from './relationships';
import { DRIVE_KEYS, type DriveKey, type Factor, type FactorKind, type Memory, type MoodKey, type Opportunity, type Person, type Relationship, type Trace, type TraitKey } from './types';

export type ActionType =
  | 'socialise'
  | 'confide'
  | 'help'
  | 'give'
  | 'askLoan'
  | 'court'
  | 'propose'
  | 'workHard'
  | 'seekJob'
  | 'study'
  | 'foundBusiness'
  | 'proposePartnership'
  | 'invest'
  | 'pursue'
  | 'undermine'
  | 'manipulate'
  | 'confront'
  | 'reconcile'
  | 'mentor'
  | 'campaign'
  | 'gossip'
  | 'rest'
  | 'host'
  | 'compete'
  | 'mourn'
  | 'search'
  | 'affair';

export const ACTION_LABEL: Record<ActionType, string> = {
  socialise: 'Spend time with',
  confide: 'Confide in',
  help: 'Help',
  give: 'Give money to',
  askLoan: 'Ask a loan of',
  court: 'Court',
  propose: 'Propose to',
  workHard: 'Work hard',
  seekJob: 'Look for work',
  study: 'Study',
  foundBusiness: 'Found a business',
  proposePartnership: 'Propose a venture to',
  invest: 'Speculate',
  pursue: 'Pursue an opportunity',
  undermine: 'Undermine',
  manipulate: 'Swindle',
  confront: 'Confront',
  reconcile: 'Make peace with',
  mentor: 'Mentor',
  campaign: 'Campaign',
  gossip: 'Gossip with',
  rest: 'Keep to themselves',
  host: 'Host a dinner',
  compete: 'Compete against',
  mourn: 'Mourn',
  search: 'Search for the missing',
  affair: 'Meet in secret with',
};

/** A factor as scored. */
export type Term = Factor;

export interface Choice {
  type: ActionType;
  target?: Person;
  /** A third party (gossip subject). */
  about?: Person;
  opp?: Opportunity;
  /** How the action is carried out, where there is more than one way (campaigning). */
  style?: string;
  score: number;
  drivers: string[];
  terms: Term[];
  /** Memories that entered this option's score. */
  mems: { m: Memory; v: number }[];
  trace?: Trace;
}

export interface Mind {
  decide(S: Sim, p: Person): Choice;
}

/** Acts of the moment vs. acts of patience — impulsiveness tilts between them. */
const IMPULSIVE: ActionType[] = ['invest', 'confront', 'court', 'host', 'propose', 'foundBusiness', 'gossip', 'undermine', 'affair'];
const PATIENT: ActionType[] = ['workHard', 'study', 'mentor', 'reconcile', 'seekJob'];

/** [weight of gratitude, weight of grudge] toward the target, by action. */
const REMEMBERED: Partial<Record<ActionType, [number, number]>> = {
  help: [0.6, -0.4],
  give: [0.65, -0.5],
  socialise: [0.15, -0.35],
  confide: [0.1, -0.5],
  undermine: [-0.3, 0.28],
  confront: [-0.2, 0.25],
  manipulate: [-0.45, 0.2],
  reconcile: [0.2, -0.25],
  proposePartnership: [0.2, -0.5],
  court: [0.1, -0.4],
  mentor: [0.15, -0.4],
  askLoan: [0.1, -0.3],
  compete: [-0.15, 0.2],
};

/** How grief bends a day, by the way this person is carrying it. Scaled by the weight of grief. */
const GRIEVING: Record<string, Partial<Record<ActionType, number>>> = {
  all: { court: -1.2, affair: -1, propose: -1, host: -0.8, foundBusiness: -0.6, campaign: -1, invest: -0.3, gossip: -0.35, compete: -0.35, manipulate: -0.3, proposePartnership: -0.5 },
  withdraw: { rest: 0.55, socialise: -0.35, workHard: -0.25, gossip: -0.3 },
  seek: { confide: 0.5, socialise: 0.25, rest: -0.1 },
  work: { workHard: 0.3, study: 0.1, rest: 0.1 },
  anger: { confront: 0.35, undermine: 0.2, rest: 0.15, socialise: -0.2 },
  numb: { socialise: -0.3, confide: -0.3, help: -0.3, gossip: -0.3, rest: 0.3, workHard: -0.1 },
};

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Score every option open to a person today. Exposed for inspection and tests. */
export function survey(S: Sim, p: Person): Choice[] {
  const { w, rng } = S;
  const T = (k: TraitKey) => tr(p, k);
  const M = (k: MoodKey) => p.mood[k] / 100;
  const out: Choice[] = [];

  // --- term constructors ---------------------------------------------------
  const f = (label: string, kind: FactorKind, v: number): Term => ({ label, kind, v });
  /** A trait pulling in proportion to how much of it the person has. */
  const t = (k: TraitKey, weight: number, label?: string): Term => f(label ?? lower(TRAIT_LABEL[k]), 'trait', weight * T(k));
  /** The absence of a trait, under its own name ("reserve" for low extraversion). */
  const tn = (k: TraitKey, weight: number, label: string): Term => f(label, 'trait', weight * (1 - T(k)));
  const m = (k: MoodKey, weight: number, label?: string): Term => f(label ?? k, 'state', weight * M(k));

  const grief = activeGrief(p);
  const load = griefLoad(p);
  const gone = grief ? w.people[grief.about] : null;
  const wary = wariness(p);
  const stung = burden(p, ['rejection']);
  const shamed = burden(p, ['humiliation']);
  // Ventures that failed — not people who left.
  const burned = burden(p, ['loss'], true);
  const betrayed = wary > 0 ? burden(p, ['betrayal', 'brokenPromise']).top : undefined;

  const add = (type: ActionType, base: number, terms: Term[], extra: Partial<Choice> = {}, stranger = false) => {
    const ts: Term[] = [f('baseline inclination', 'situation', base), ...terms];
    const mems: { m: Memory; v: number }[] = [];
    // Ambitions.
    for (const [g, scale] of [
      [p.goals.long, 1],
      [p.goals.short, 0.8],
    ] as const) {
      const b = (boostsFor(g.type)?.[type] ?? 0) * scale;
      if (b) ts.push(f(`ambition: ${lower(g.label)}`, 'goal', b));
    }
    // Temperament of the moment.
    if (IMPULSIVE.includes(type)) ts.push(f(T('impulsiveness') >= 0.5 ? 'impulsiveness' : 'self-restraint', 'trait', (T('impulsiveness') - 0.5) * 0.3));
    else if (PATIENT.includes(type)) ts.push(f(T('impulsiveness') < 0.5 ? 'patience' : 'restlessness', 'trait', (0.5 - T('impulsiveness')) * 0.22));
    // Private drives.
    for (const k of DRIVE_KEYS) {
      const wgt = MOTIVE[k][type];
      if (!wgt) continue;
      const v = wgt * dr(p, k);
      if (Math.abs(v) >= 0.02) ts.push({ label: DRIVE_FACTOR[k][p.inner.drives[k] >= 50 ? 0 : 1], kind: 'motive', v, d: k });
    }
    // What is remembered about the person this would involve.
    const target = extra.target;
    const rw = target && REMEMBERED[type];
    if (target && rw) {
      const rc = recall(p, target.id);
      if (rc.gratitude && rc.best) {
        const v = rw[0] * rc.gratitude;
        ts.push(f(`gratitude toward ${target.first}`, 'memory', v));
        mems.push({ m: rc.best, v });
      }
      if (rc.grudge && rc.worst) {
        const v = rw[1] * rc.grudge;
        ts.push(f(`a grievance against ${target.first}`, 'memory', v));
        mems.push({ m: rc.worst, v });
      }
    }
    // What past experience has taught in general.
    if (wary && betrayed) {
      const k = type === 'confide' ? 0.3 : type === 'proposePartnership' ? 0.3 : type === 'give' ? 0.15 : type === 'socialise' && stranger ? 0.3 : 0;
      if (k) {
        ts.push(f('wariness after being wronged', 'memory', -k * wary));
        mems.push({ m: betrayed, v: -k * wary });
      }
    }
    if (stung.top && (type === 'court' || (type === 'socialise' && stranger)) && target?.id !== p.partnerId) {
      const v = -(type === 'court' ? 0.45 : 0.2) * stung.level;
      ts.push(f('the sting of past rejection', 'memory', v));
      mems.push({ m: stung.top, v });
    }
    if (shamed.top && (type === 'campaign' || type === 'host' || type === 'confront')) {
      const v = -(type === 'campaign' ? 0.4 : type === 'host' ? 0.3 : 0.2) * shamed.level;
      ts.push(f('the memory of a public humiliation', 'memory', v));
      mems.push({ m: shamed.top, v });
    }
    if (burned.top && (type === 'foundBusiness' || type === 'invest' || type === 'proposePartnership')) {
      const v = -(type === 'invest' ? 0.3 : 0.4) * burned.level * (0.6 + Math.max(0, dr(p, 'fearOfFailure')) * 0.6);
      ts.push(f('having been burned before', 'memory', v));
      mems.push({ m: burned.top, v });
    }
    // Grief.
    if (load > 0.05 && grief && gone) {
      const g = (GRIEVING.all[type] ?? 0) + (GRIEVING[grief.style][type] ?? 0);
      // Leaning on friends means friends, not strangers.
      if (g && !(grief.style === 'seek' && type === 'socialise' && stranger)) ts.push(f(grief.hope > 25 ? `worry over ${gone.first}` : `grief for ${gone.first}`, 'grief', g * load));
      // Nobody new is courted while the loss is raw; the reluctance thins over forty days.
      const since = w.day - grief.day;
      if (!p.partnerId && since < 40 && (type === 'court' || type === 'propose' || type === 'affair')) ts.push(f('too soon after the loss', 'grief', -1.6 * load * (1 - since / 40)));
    }
    let s = 0;
    for (const x of ts) s += x.v;
    if (s > 0) out.push({ type, score: s, drivers: [], terms: ts, mems, ...extra });
  };

  const need = S.need;
  const days = p.wealth / need; // days of living their savings would cover
  const rels = (S.byPerson.get(p.id) ?? []).map((r) => ({ r, o: w.people[other(r, p.id)] }));
  const owned = ownsBusiness(w, p);
  const phase = w.economy.phase;
  const cost = STARTUP_COST * w.economy.priceIndex;
  const best = <X>(arr: X[], fn: (x: X) => number): X | undefined => {
    let b: X | undefined;
    let bs = -Infinity;
    for (const x of arr) {
      const s = fn(x);
      if (s > bs) {
        bs = s;
        b = x;
      }
    }
    return b;
  };
  /** Being seen with those who matter appeals to the ambitious and the recognition-hungry. */
  const nearPower = (o: Person): Term[] => (o.office || o.influence > 72 ? [{ label: `${o.first}’s standing`, kind: 'situation', v: 0.06 + T('ambition') * 0.1 + Math.max(0, dr(p, 'recognition')) * 0.14 }] : []);
  const fond = (o: Person, aff: number, scale: number): Term => f(aff >= 0 ? `fondness for ${o.first}` : `coolness toward ${o.first}`, 'bond', aff / scale);
  /** Blood counts for something even where there is little warmth — unless there is real bad blood. */
  const blood = (o: Person, aff: number, v: number): Term[] => (kinTie(p, o.id) && aff > -30 ? [f(`${o.first} is their ${kinWord(p, o)}`, 'bond', v)] : []);

  // --- Company ---------------------------------------------------------
  const friendly = rels.filter((x) => x.r.affinity > -10);
  if (friendly.length) {
    const picks = new Set<{ r: Relationship; o: Person }>();
    for (let i = 0; i < 3; i++)
      picks.add(
        rng.weighted(
          friendly,
          // Friendships need tending: those not seen lately come to mind first.
          friendly.map((x) => (x.r.affinity + 25 + (x.o.home === p.home ? 10 : 0)) * (1 + Math.min(w.day - x.r.lastDay, 12) / 5)),
        ),
      );
    for (const x of picks) add('socialise', 0.02, [t('extraversion', 1.0), m('loneliness', 0.6), fond(x.o, x.r.affinity, 250), ...nearPower(x.o)], { target: x.o });
  }
  if (rels.length < S.alive.length - 1) {
    const known = new Set(rels.map((x) => x.o.id));
    const strangers = S.alive.filter((o) => o.id !== p.id && !known.has(o.id));
    if (strangers.length) {
      const o = rng.weighted(
        strangers,
        strangers.map((x) => 1 + (x.home === p.home ? 2 : 0) + (x.sector === p.sector ? 1.5 : 0)),
      );
      add('socialise', -0.3, [t('extraversion', 1.2), t('openness', 0.4, 'openness to new people'), m('loneliness', 0.45), ...nearPower(o)], { target: o }, true);
    }
  }
  const confidant = best(
    rels.filter((x) => x.r.affinity > 38 && trustOf(x.r, p.id) > 55),
    (x) => x.r.affinity + trustOf(x.r, p.id),
  );
  if (confidant) add('confide', 0.08, [t('emotionalIntelligence', 0.4), m('stress', 0.6), m('loneliness', 0.3), f(`trust in ${confidant.o.first}`, 'bond', 0)], { target: confidant.o });

  // --- Care ------------------------------------------------------------
  const needy = rels.filter((x) => x.r.affinity > -15 && (x.o.mood.stress > 66 || x.o.hardship > 1 || griefLoad(x.o) > 0.3)).map((x) => x.o);
  if (T('empathy') > 0.66) {
    const suffering = S.alive.filter((o) => o.id !== p.id && o.hardship > 2);
    if (suffering.length) needy.push(rng.pick(suffering));
  }
  for (const k of p.kin) {
    const o = w.people[k.id];
    if (o?.alive && (o.hardship > 0 || o.mood.stress > 72) && !needy.includes(o)) needy.push(o);
  }
  const sufferer = best(needy, (o) => o.mood.stress + o.hardship * 20 + griefLoad(o) * 60 + (kinTie(p, o.id) ? 18 : 0));
  if (sufferer) {
    const mourning = griefLoad(sufferer);
    const level = Math.max(sufferer.mood.stress / 100, sufferer.hardship > 1 ? 1 : 0, mourning > 0.3 ? 0.6 + mourning * 0.4 : 0);
    const r = rels.find((x) => x.o === sufferer)?.r;
    const aff = r?.affinity ?? 0;
    add(
      'help',
      -0.15,
      [
        f(mourning > 0.3 && sufferer.hardship <= 1 ? `empathy for ${sufferer.first}’s loss` : `empathy for ${sufferer.first}’s trouble`, 'trait', 1.25 * T('empathy') * level),
        t('agreeableness', 0.25),
        fond(sufferer, aff, 250),
        ...blood(sufferer, aff, 0.22),
        f('ambition without sympathy', 'trait', -0.35 * T('ambition') * (1 - T('empathy'))),
      ],
      { target: sufferer },
    );
    if (sufferer.hardship > 1 && sufferer.wealth < need * 4 && days > 30)
      add('give', -0.32, [t('empathy', 1.15), fond(sufferer, aff, 200), ...blood(sufferer, aff, 0.3), t('agreeableness', 0.2), f('self-interest', 'trait', -0.3 * (1 - T('honesty')) * T('ambition')), f('means to spare', 'money', 0)], { target: sufferer });
  }
  if ((p.hardship > 0 || days < 3) && w.promises.filter((x) => x.from === p.id).length < 2) {
    const lender = best(
      rels.filter((x) => x.o.wealth > need * 40 && x.r.affinity > 5),
      (x) => trustOf(x.r, x.o.id) + x.o.wealth / 100,
    );
    if (lender) add('askLoan', 0, [f('financial hardship', 'money', 0.55 + (p.hardship > 2 ? 0.3 : 0)), ...blood(lender.o, lender.r.affinity, 0.12), f('little pride to swallow', 'trait', 0.25 * (1 - T('assertiveness') * 0.5))], { target: lender.o });
  } else if (days < 14 && !w.promises.some((x) => x.from === p.id)) {
    // The improvident borrow before they must, to keep living as they like.
    const lender = best(
      rels.filter((x) => x.o.wealth > need * 40 && x.r.affinity > 12),
      (x) => trustOf(x.r, x.o.id) + x.o.wealth / 100,
    );
    if (lender) add('askLoan', -0.15, [tn('conscientiousness', 0.75, 'living beyond their means'), t('impulsiveness', 0.3), f('thin savings', 'money', 0)], { target: lender.o });
  }

  // --- Love ------------------------------------------------------------
  if (!p.partnerId && p.age >= 20) {
    const prospects = rels.filter((x) => !x.o.partnerId && !x.r.kin && x.r.affinity > 12 && p.attracted.includes(x.o.gender) && x.o.attracted.includes(p.gender) && Math.abs(x.o.age - p.age) <= 16 && x.o.age >= 20);
    const beloved = best(prospects, (x) => x.r.romance * 1.5 + x.r.affinity + compat(p, x.o) * 40);
    if (beloved) add('court', 0.12, [m('loneliness', 0.55), t('extraversion', 0.22), f(`attraction to ${beloved.o.first}`, 'bond', beloved.r.romance / 160), m('confidence', 0.15)], { target: beloved.o });
  } else if (p.partnerId) {
    const x = rels.find((y) => y.o.id === p.partnerId);
    if (x && !p.married && x.r.romance > 78 && w.day - x.r.bondDay > 18) add('propose', 0.7, [f(`devotion to ${x.o.first}`, 'bond', 0), t('impulsiveness', 0.2)], { target: x.o });
    if (x) add('court', 0.3, [t('agreeableness', 0.3), t('emotionalIntelligence', 0.25), p.married ? f('the settled habits of marriage', 'situation', -0.1) : f(`devotion to ${x.o.first}`, 'bond', 0.15), ...((x.r.strain ?? 0) > 12 ? [f('trouble at home', 'bond', -(x.r.strain ?? 0) / 110)] : [])], { target: x.o });
    // A bond gone cold leaves room for someone else — for those whose scruples allow it.
    if (x && (x.r.affinity < 46 || (x.r.strain ?? 0) > 22 || T('honesty') < 0.34) && w.day - x.r.bondDay > 25) {
      const lover = best(
        rels.filter((y) => y.o.id !== x.o.id && !y.r.kin && y.r.affinity > 22 && (y.r.romance >= 12 || y.r.affinity >= 48) && p.attracted.includes(y.o.gender) && y.o.attracted.includes(p.gender) && Math.abs(y.o.age - p.age) <= 16 && y.o.age >= 20),
        (y) => y.r.romance * 1.5 + y.r.affinity + compat(p, y.o) * 40,
      );
      if (lover)
        add(
          'affair',
          -0.22,
          [
            f(p.married ? 'a marriage gone cold' : 'a courtship gone cold', 'bond', clamp((58 - x.r.affinity) / 110, 0, 0.55)),
            tn('honesty', 0.55, 'flexible scruples'),
            m('loneliness', 0.35),
            f(`attraction to ${lover.o.first}`, 'bond', lover.r.romance / 90 + lover.r.affinity / 300),
            t('conscientiousness', -0.25, 'a sense of duty'),
            f('a reputation to lose', 'situation', -Math.max(0, p.reputation - 50) / 170),
            ...(w.minors.some((c) => c.parents.includes(p.id)) ? [f('the children', 'situation', -0.15)] : []),
          ],
          { target: lover.o },
        );
    }
  }

  // --- Work & learning -------------------------------------------------
  if (p.job) add('workHard', 0.15, [t('conscientiousness', 0.6), t('ambition', 0.45), m('motivation', 0.15), m('stress', -0.3, 'strain')]);
  else add('seekJob', 0, [f('need for work', 'money', 0.75 + (p.hardship ? 0.3 : 0)), t('conscientiousness', 0.4), m('motivation', 0.3)]);
  if (p.skill < 96) add('study', 0.04 + (p.job ? 0 : 0.1), [t('openness', 0.45, 'curiosity'), t('intelligence', 0.35)]);

  // --- Enterprise ------------------------------------------------------
  if (!owned && !p.office) {
    const climate = phase === 'boom' ? 0.15 : phase === 'recession' || phase === 'collapse' ? -0.25 : 0;
    const climateTerm: Term[] = climate ? [f(climate > 0 ? 'a booming market' : 'a failing market', 'situation', climate)] : [];
    // The shrewd notice a crowded market; the rest find out the hard way.
    const firms = S.firms;
    const thriving = firms.length ? firms.filter((b) => b.profit > need * b.ownerIds.length).length / firms.length : 1;
    const crowded = (Math.max(0, firms.length / S.alive.length - 0.22) * 6 + (1 - thriving) * 0.7) * (0.3 + T('intelligence'));
    if (p.wealth > cost * 1.15)
      add('foundBusiness', -0.36, [t('riskTolerance', 0.55, 'appetite for risk'), t('ambition', 0.55), t('neuroticism', -0.35, 'anxiety'), ...(p.job ? [] : [f('no job to lose', 'money', 0.25)]), ...climateTerm, f('reading of a crowded market', 'situation', -crowded), f('capital in hand', 'money', 0)]);
    else if (p.wealth > cost * 0.6) {
      const partner = best(
        rels.filter((x) => trustOf(x.r, p.id) > 58 && x.r.affinity > 25 && x.o.wealth > cost * 0.6 && !ownsBusiness(w, x.o) && !x.o.office),
        (x) => trustOf(x.r, p.id) + x.r.affinity,
      );
      if (partner) add('proposePartnership', -0.4, [t('riskTolerance', 0.45, 'appetite for risk'), t('ambition', 0.5), f(`trust in ${partner.o.first}`, 'bond', trustOf(partner.r, p.id) / 250), ...climateTerm], { target: partner.o });
    }
  }
  if (days > 18) add('invest', -0.22, [t('riskTolerance', 0.7, 'appetite for risk'), t('impulsiveness', 0.4), f('prudence', 'trait', -0.3 * T('conscientiousness') * (1 - T('riskTolerance'))), ...(phase === 'boom' ? [f('a booming market', 'situation', 0.1)] : []), f('savings to stake', 'money', 0)]);
  for (const opp of w.opportunities.length > 3 ? rng.sample(w.opportunities, 3) : w.opportunities) {
    if (opp.kind === 'contract') add('pursue', 0.12, [t('ambition', 0.45), t('intelligence', 0.25), t('openness', 0.15), f('the size of the prize', 'money', Math.min(opp.value / (need * 40), 0.4)), ...(p.hardship ? [f('financial hardship', 'money', 0.3)] : [])], { opp });
    else if (opp.kind === 'grant' && p.skill < 86) add('pursue', 0.08, [t('openness', 0.5, 'curiosity'), t('intelligence', 0.3)], { opp });
    else if (opp.kind === 'post' && !owned && !p.office && (!p.job || p.job.grade < 2)) add('pursue', 0.25, [t('ambition', 0.4), ...(p.job ? [] : [f('need for work', 'money', 0.5)])], { opp });
  }
  if (owned) {
    const rivals = S.firms.filter((b) => b.alive && b.sector === owned.sector && b.id !== owned.id);
    if (rivals.length) {
      const rb = rng.pick(rivals);
      const ro = w.people[rb.ownerIds[0]];
      if (ro && ro.alive)
        add('compete', owned.boostUntil > w.day - 15 ? -0.6 : -0.3, [t('ambition', 0.5), t('assertiveness', 0.35), t('riskTolerance', 0.25, 'appetite for risk'), t('agreeableness', -0.35), ...(owned.profit < 0 ? [f('a business losing money', 'money', 0.2)] : [])], { target: ro });
    }
  }

  // --- Darker arts -----------------------------------------------------
  const foes = rels.filter((x) => x.r.affinity < -18);
  const cands = w.politics.campaignOpen ? w.politics.candidates : [];
  const iAmCandidate = cands.some((c) => c.id === p.id);
  let foe = best(foes, (x) => -x.r.affinity)?.o;
  let foeAff = foe ? rels.find((x) => x.o === foe)!.r.affinity : 0;
  // A serious wrong makes someone a person to have it out with, even before any hatred has set in.
  if (!foe && p.memories.length) {
    let worst = 0.5;
    const seen = new Set<string>();
    for (const mem of p.memories) {
      if (!mem.about || seen.has(mem.about)) continue;
      seen.add(mem.about);
      const x = rels.find((y) => y.o.id === mem.about);
      const grudge = x ? recall(p, mem.about).grudge : 0;
      if (x && grudge > worst) {
        worst = grudge;
        foe = x.o;
        foeAff = Math.min(x.r.affinity, -30 - grudge * 20);
      }
    }
  }
  let electoral = false;
  if (iAmCandidate && rng.chance(0.5)) {
    const opp = cands.filter((c) => c.id !== p.id).map((c) => w.people[c.id]);
    if (opp.length) {
      foe = rng.pick(opp);
      foeAff = Math.min(-30, rels.find((x) => x.o === foe)?.r.affinity ?? -30);
      electoral = true;
    }
  }
  /** Those with a name to protect think twice before doing something shabby. */
  const exposure = f('a reputation to lose', 'situation', -Math.max(0, p.reputation - 50) / 170);
  if (foe) {
    const hate = f(electoral ? `rivalry with ${foe.first} for office` : `animosity toward ${foe.first}`, 'bond', -foeAff / 160);
    // Envy bites hardest when the other has more.
    const richer: Term[] = foe.wealth > p.wealth * 1.4 ? [{ label: `resentment of ${foe.first}’s fortune`, kind: 'motive', v: Math.max(0, dr(p, 'envy')) * 0.15, d: 'envy' }] : [];
    // A whisper campaign needs time to work; nobody spreads a fresh story every day.
    const lately = p.decisions.length && p.decisions[p.decisions.length - 1].day > w.day - 6 && p.decisions.some((d) => d.day > w.day - 6 && d.text.startsWith('Spread a damaging story'));
    if (!lately) add('undermine', -0.36, [f('flexible scruples', 'trait', 0.95 * (1 - T('honesty')) * (0.4 + T('ambition'))), hate, t('agreeableness', -0.55), t('empathy', -0.3), t('neuroticism', 0.2, 'brooding'), exposure, ...richer], { target: foe });
    if (foeAff < -28 && w.day - (rels.find((x) => x.o === foe)?.r.lastConflictDay ?? -99) > 7)
      add('confront', -0.55, [t('assertiveness', 0.95), t('impulsiveness', 0.45, 'a short fuse'), f(`animosity toward ${foe.first}`, 'bond', -foeAff / 170), t('agreeableness', -0.5), t('neuroticism', 0.25, 'brooding')], { target: foe });
  }
  if (T('honesty') < 0.45) {
    const mark = best(
      rels.filter((x) => trustOf(x.r, x.o.id) > 55 && x.o.wealth > need * 25),
      (x) => trustOf(x.r, x.o.id) + x.o.wealth / 60 - x.r.affinity * 0.3,
    );
    if (mark)
      add(
        'manipulate',
        -0.36,
        [
          f('flexible scruples', 'trait', 0.9 * (1 - T('honesty')) * (0.5 + 0.5 * T('intelligence'))),
          t('ambition', 0.35),
          ...(p.hardship ? [f('financial hardship', 'money', 0.35)] : []),
          t('empathy', -0.75),
          f(mark.r.affinity >= 0 ? `fondness for ${mark.o.first}` : `dislike of ${mark.o.first}`, 'bond', -mark.r.affinity / 300),
          f(`${mark.o.first}’s trust, and ${mark.o.first}’s money`, 'situation', Math.min(mark.o.wealth / (need * 400), 0.18)),
          exposure,
        ],
        { target: mark.o },
      );
  }
  const estranged = best(
    rels.filter((x) => x.r.affinity < -15 && (x.r.peak > 25 || x.r.conflicts > 0) && w.day - x.r.lastConflictDay > 6),
    (x) => x.r.peak - x.r.betrayals * 20,
  );
  if (estranged)
    add(
      'reconcile',
      -0.2,
      [
        t('agreeableness', 0.55),
        t('emotionalIntelligence', 0.45),
        t('empathy', 0.4),
        f('time passed since the quarrel', 'situation', Math.min((w.day - estranged.r.lastConflictDay) / 80, 0.3)),
        t('assertiveness', -0.25, 'pride'),
        ...(p.goals.short.type === 'settleScore' && T('agreeableness') + T('empathy') > 1.05 ? [f('a wish to settle things kindly', 'goal', 0.35)] : []),
      ],
      { target: estranged.o },
    );
  if (p.goals.short.type === 'settleScore' && foe && T('agreeableness') + T('empathy') <= 1.05) add('confront', 0.05, [t('assertiveness', 0.4), f('a score to settle', 'goal', 0)], { target: foe });

  // --- Standing --------------------------------------------------------
  if (p.age > 36 && p.skill > 58) {
    const mentee = best(
      rels.filter((x) => x.o.age < p.age - 10 && x.o.skill < p.skill - 12 && x.r.affinity > 8),
      (x) => (x.r.mentorId === p.id ? 100 : 0) + x.r.affinity,
    );
    if (mentee) add('mentor', -0.1, [t('agreeableness', 0.45), t('empathy', 0.4), t('openness', 0.25), ...(mentee.r.mentorId === p.id ? [f(`an existing bond with ${mentee.o.first}`, 'bond', 0.25)] : [])], { target: mentee.o });
  }
  if (iAmCandidate) {
    // Three ways to win votes; character decides which appeals.
    add('campaign', 0.9, [t('ambition', 0.4, 'political ambition'), t('extraversion', 0.1, 'ease with a crowd')], { style: 'canvass' });
    if (days > 60) add('campaign', 0.5, [t('ambition', 0.3, 'political ambition'), f('money to spend on goodwill', 'money', Math.min(days / 300, 0.45)), tn('conscientiousness', 0.15, 'a free hand with money')], { style: 'patronage' });
    const backer = best(
      w.circles.filter((c) => c.leaderId !== p.id && !cands.some((x) => x.id === c.leaderId) && !c.backs && w.people[c.leaderId]?.alive),
      (c) => c.members.length * 10 + (rels.find((x) => x.o.id === c.leaderId)?.r.affinity ?? -20),
    );
    if (backer) {
      const lead = w.people[backer.leaderId];
      const aff = rels.find((x) => x.o === lead)?.r.affinity ?? 0;
      add('campaign', 0.45, [t('ambition', 0.3, 'political ambition'), t('emotionalIntelligence', 0.35), f(`${backer.members.length} votes in ${lead.first}’s circle`, 'situation', Math.min(backer.members.length / 14, 0.4)), f(aff >= 0 ? `standing with ${lead.first}` : `bad blood with ${lead.first}`, 'bond', aff / 200)], { style: 'coalition', target: lead });
    }
  }
  if (rels.length >= 2) {
    const listeners = rels.filter((x) => x.r.affinity > 15);
    if (listeners.length) {
      const l = rng.pick(listeners);
      const subject = best(
        rels.filter((x) => x !== l),
        (x) => Math.abs(x.r.affinity) + rng.range(0, 25),
      );
      if (subject)
        add('gossip', 0.02, [t('extraversion', 0.35, 'a taste for talk'), tn('conscientiousness', 0.3, 'idleness'), f(`strong feelings about ${subject.o.first}`, 'bond', Math.abs(subject.r.affinity) / 220), tn('honesty', 0.15, 'loose tongue')], { target: l.o, about: subject.o });
    }
  }
  add('rest', 0.05, [m('stress', 0.85, M('stress') > 0.6 ? 'exhaustion' : 'stress'), tn('extraversion', 0.45, 'need for solitude'), ...(M('stress') > 0.8 ? [f('close to breaking', 'state', 0.3)] : [])]);
  if (days > 45 && rels.filter((x) => x.r.affinity >= 30).length >= 3) add('host', -0.18, [t('extraversion', 0.55, 'sociable nature'), t('agreeableness', 0.25), t('ambition', 0.25), f('means to entertain', 'money', 0)]);

  // --- Loss ------------------------------------------------------------
  if (grief && gone && load > 0.12) {
    // The first weeks are the rawest; after that the visits thin out.
    const raw = Math.max(0, 1 - (w.day - grief.day) / 24);
    const fresh: Term[] = raw > 0 ? [f('the loss is still raw', 'grief', raw * 0.55 * load)] : [];
    if (grief.hope <= 25) add('mourn', -0.2, [f(`grief for ${gone.first}`, 'grief', load * 1.05), t('emotionalIntelligence', 0.2), ...fresh]);
    else add('search', -0.15, [f(`hope that ${gone.first} can be found`, 'grief', (grief.hope / 100) * 1.25), t('conscientiousness', 0.2, 'persistence'), f(`worry over ${gone.first}`, 'grief', load * 0.45), ...fresh]);
  }
  return out;
}

const REST: Choice = { type: 'rest', score: 0, drivers: ['nothing better to do'], terms: [{ label: 'nothing better to do', kind: 'situation', v: 0 }], mems: [] };

export const ruleMind: Mind = {
  decide(S, p) {
    const out = survey(S, p);
    if (!out.length) return { ...REST };
    const T = (k: TraitKey) => tr(p, k);
    // Deliberate people take the best option; impulsive people follow whims.
    const temp = clamp(0.1 + 0.3 * T('impulsiveness') - 0.08 * T('conscientiousness'), 0.06, 0.4);
    let max = -Infinity;
    for (const c of out) if (c.score > max) max = c.score;
    const weights = out.map((c) => Math.exp((c.score - max) / temp));
    const choice = S.rng.weighted(out, weights);
    let total = 0;
    for (const x of weights) total += x;
    const whim = T('impulsiveness') > 0.68 && choice.score < max - 0.15;

    // Drivers: the terms that pulled hardest toward what was chosen.
    const pulls = choice.terms.filter((x) => x.v > 0.04 && x.label !== 'baseline inclination').sort((a, b) => b.v - a.v);
    choice.drivers = pulls.slice(0, 3).map((x) => (x.d && !p.inner.revealed[x.d] ? 'something unspoken' : x.label));
    if (!choice.drivers.length) choice.drivers = [choice.terms.find((x) => x.v === 0 && x.label !== 'baseline inclination')?.label ?? 'habit'];
    if (whim) choice.drivers.push('impulse');

    const target = choice.target;
    const r = target ? S.w.rels[p.id < target.id ? `${p.id}|${target.id}` : `${target.id}|${p.id}`] : undefined;
    const round = (n: number) => Math.round(n * 1000) / 1000;
    const seen = new Set<string>([`${choice.type}|${choice.target?.id ?? ''}|${choice.style ?? ''}`]);
    const alts: Trace['alts'] = [];
    for (const i of out.map((_, k) => k).sort((a, b) => out[b].score - out[a].score)) {
      const c = out[i];
      const key = `${c.type}|${c.target?.id ?? ''}|${c.style ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      alts.push({ action: c.style ? `${c.type}:${c.style}` : c.type, targetId: c.target?.id, score: round(c.score), p: round(weights[i] / total) });
      if (alts.length >= 3) break;
    }
    choice.trace = {
      day: S.w.day,
      action: choice.style ? `${choice.type}:${choice.style}` : choice.type,
      targetId: target?.id,
      aboutId: choice.about?.id,
      score: round(choice.score),
      p: round(weights[out.indexOf(choice)] / total),
      factors: [...choice.terms]
        .filter((x) => Math.abs(x.v) >= 0.015 || (x.v === 0 && x.label !== 'baseline inclination'))
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
        .slice(0, 8)
        .map((x) => ({ label: x.label, kind: x.kind, v: round(x.v), ...(x.d ? { d: x.d } : {}) })),
      alts,
      memories: choice.mems
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
        .slice(0, 3)
        .map((x) => ({ day: x.m.day, text: x.m.text, v: round(x.v) })),
      bond: r ? { affinity: Math.round(r.affinity), trusts: Math.round(trustOf(r, p.id)), trusted: Math.round(trustOf(r, target!.id)) } : undefined,
    };
    if (whim) choice.trace.factors.push({ label: 'acted on impulse rather than judgement', kind: 'trait', v: 0 });
    return choice;
  },
};
