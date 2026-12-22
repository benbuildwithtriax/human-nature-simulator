/**
 * Decision-making. A `Mind` looks at one person's situation and chooses what they do today.
 *
 * The default `ruleMind` is a utility model: every available action is scored from the person's
 * traits, mood, ambitions and relationships, then one is drawn — nearly greedily for deliberate
 * people, much more erratically for impulsive ones. To plug in a different reasoning system
 * (e.g. an LLM), implement `Mind` and pass it to `stepDay`.
 */
import { STARTUP_COST, aliveBusinesses, clamp, compat, ownsBusiness, tr, type Sim } from './core';
import { goalBoost } from './goals';
import { other, trustOf } from './relationships';
import type { MoodKey, Opportunity, Person, Relationship, TraitKey } from './types';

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
  | 'compete';

export interface Choice {
  type: ActionType;
  target?: Person;
  /** A third party (gossip subject). */
  about?: Person;
  opp?: Opportunity;
  score: number;
  drivers: string[];
}

export interface Mind {
  decide(S: Sim, p: Person): Choice;
}

/** Acts of the moment vs. acts of patience — impulsiveness tilts between them. */
const IMPULSIVE: ActionType[] = ['invest', 'confront', 'court', 'host', 'propose', 'foundBusiness', 'gossip', 'undermine'];
const PATIENT: ActionType[] = ['workHard', 'study', 'mentor', 'reconcile', 'seekJob'];

export const ruleMind: Mind = {
  decide(S, p) {
    const { w, rng } = S;
    const T = (k: TraitKey) => tr(p, k);
    const M = (k: MoodKey) => p.mood[k] / 100;
    const out: Choice[] = [];
    const add = (type: ActionType, score: number, drivers: string[], extra: Partial<Choice> = {}) => {
      let s = score + goalBoost(p, type);
      if (IMPULSIVE.includes(type)) s += (T('impulsiveness') - 0.5) * 0.3;
      else if (PATIENT.includes(type)) s += (0.5 - T('impulsiveness')) * 0.22;
      if (s > 0) out.push({ type, score: s, drivers, ...extra });
    };

    const need = S.need;
    const days = p.wealth / need; // days of living their savings would cover
    const rels = (S.byPerson.get(p.id) ?? []).map((r) => ({ r, o: w.people[other(r, p.id)] }));
    const owned = ownsBusiness(w, p);
    const phase = w.economy.phase;
    const cost = STARTUP_COST * w.economy.priceIndex;
    const best = <X>(arr: X[], f: (x: X) => number): X | undefined => {
      let b: X | undefined;
      let bs = -Infinity;
      for (const x of arr) {
        const s = f(x);
        if (s > bs) {
          bs = s;
          b = x;
        }
      }
      return b;
    };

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
      for (const x of picks) add('socialise', 0.02 + 1.0 * T('extraversion') + 0.6 * M('loneliness') + x.r.affinity / 250, [M('loneliness') > 0.6 ? 'loneliness' : 'sociable nature'], { target: x.o });
    }
    if (rels.length < S.alive.length - 1) {
      const known = new Set(rels.map((x) => x.o.id));
      const strangers = S.alive.filter((o) => o.id !== p.id && !known.has(o.id));
      if (strangers.length) {
        const o = rng.weighted(
          strangers,
          strangers.map((x) => 1 + (x.home === p.home ? 2 : 0) + (x.sector === p.sector ? 1.5 : 0)),
        );
        add('socialise', -0.3 + 1.2 * T('extraversion') + 0.4 * T('openness') + 0.45 * M('loneliness'), ['openness to new people'], { target: o });
      }
    }
    const confidant = best(
      rels.filter((x) => x.r.affinity > 38 && trustOf(x.r, p.id) > 55),
      (x) => x.r.affinity + trustOf(x.r, p.id),
    );
    if (confidant) add('confide', 0.08 + 0.4 * T('emotionalIntelligence') + 0.6 * M('stress') + 0.3 * M('loneliness'), ['stress', 'trust in a friend'], { target: confidant.o });

    // --- Care ------------------------------------------------------------
    const needy = rels.filter((x) => x.r.affinity > -15 && (x.o.mood.stress > 66 || x.o.hardship > 1)).map((x) => x.o);
    if (T('empathy') > 0.66) {
      const suffering = S.alive.filter((o) => o.id !== p.id && o.hardship > 2);
      if (suffering.length) needy.push(rng.pick(suffering));
    }
    const sufferer = best(needy, (o) => o.mood.stress + o.hardship * 20);
    if (sufferer) {
      const level = Math.max(sufferer.mood.stress / 100, sufferer.hardship > 1 ? 1 : 0);
      const r = rels.find((x) => x.o === sufferer)?.r;
      add('help', -0.15 + 1.25 * T('empathy') * level + 0.25 * T('agreeableness') + (r?.affinity ?? 0) / 250 - 0.35 * T('ambition') * (1 - T('empathy')), ['empathy'], { target: sufferer });
      if (sufferer.hardship > 1 && sufferer.wealth < need * 4 && days > 30)
        add('give', -0.32 + 1.15 * T('empathy') + (r?.affinity ?? 0) / 200 + 0.2 * T('agreeableness') - 0.3 * (1 - T('honesty')) * T('ambition'), ['empathy', 'means to spare'], { target: sufferer });
    }
    if ((p.hardship > 0 || days < 3) && w.promises.filter((x) => x.from === p.id).length < 2) {
      const lender = best(
        rels.filter((x) => x.o.wealth > need * 40 && x.r.affinity > 5),
        (x) => trustOf(x.r, x.o.id) + x.o.wealth / 100,
      );
      if (lender) add('askLoan', 0.55 + 0.25 * (1 - T('assertiveness') * 0.5) + (p.hardship > 2 ? 0.3 : 0), ['financial hardship'], { target: lender.o });
    } else if (days < 14 && !w.promises.some((x) => x.from === p.id)) {
      // The improvident borrow before they must, to keep living as they like.
      const lender = best(
        rels.filter((x) => x.o.wealth > need * 40 && x.r.affinity > 12),
        (x) => trustOf(x.r, x.o.id) + x.o.wealth / 100,
      );
      if (lender) add('askLoan', -0.15 + 0.75 * (1 - T('conscientiousness')) + 0.3 * T('impulsiveness'), ['living beyond their means'], { target: lender.o });
    }

    // --- Love ------------------------------------------------------------
    if (!p.partnerId && p.age >= 20) {
      const prospects = rels.filter((x) => !x.o.partnerId && x.r.affinity > 12 && p.attracted.includes(x.o.gender) && x.o.attracted.includes(p.gender) && Math.abs(x.o.age - p.age) <= 16 && x.o.age >= 20);
      const beloved = best(prospects, (x) => x.r.romance * 1.5 + x.r.affinity + compat(p, x.o) * 40);
      if (beloved) add('court', 0.12 + 0.55 * M('loneliness') + 0.22 * T('extraversion') + beloved.r.romance / 160 + 0.15 * M('confidence'), ['loneliness', 'attraction'], { target: beloved.o });
    } else if (p.partnerId) {
      const x = rels.find((y) => y.o.id === p.partnerId);
      if (x && !p.married && x.r.romance > 78 && w.day - x.r.bondDay > 18) add('propose', 0.7 + 0.2 * T('impulsiveness'), ['devotion'], { target: x.o });
      if (x) add('court', 0.3 + 0.3 * T('agreeableness') + 0.25 * T('emotionalIntelligence') + (p.married ? -0.1 : 0.15), ['devotion'], { target: x.o });
    }

    // --- Work & learning -------------------------------------------------
    if (p.job) add('workHard', 0.15 + 0.6 * T('conscientiousness') + 0.45 * T('ambition') + 0.15 * M('motivation') - 0.3 * M('stress'), ['conscientiousness', 'ambition']);
    else add('seekJob', 0.75 + 0.4 * T('conscientiousness') + 0.3 * M('motivation') + (p.hardship ? 0.3 : 0), ['need for work']);
    if (p.skill < 96) add('study', 0.04 + 0.45 * T('openness') + 0.35 * T('intelligence') + (p.job ? 0 : 0.1), ['curiosity']);

    // --- Enterprise ------------------------------------------------------
    if (!owned && !p.office) {
      const climate = phase === 'boom' ? 0.15 : phase === 'recession' || phase === 'collapse' ? -0.25 : 0;
      // The shrewd notice a crowded market; the rest find out the hard way.
      const firms = aliveBusinesses(w);
      const thriving = firms.length ? firms.filter((b) => b.profit > need * b.ownerIds.length).length / firms.length : 1;
      const crowded = (Math.max(0, firms.length / S.alive.length - 0.22) * 6 + (1 - thriving) * 0.7) * (0.3 + T('intelligence'));
      if (p.wealth > cost * 1.15) add('foundBusiness', -0.36 + 0.55 * T('riskTolerance') + 0.55 * T('ambition') - 0.35 * T('neuroticism') + (p.job ? 0 : 0.25) + climate - crowded, ['ambition', 'appetite for risk']);
      else if (p.wealth > cost * 0.6) {
        const partner = best(
          rels.filter((x) => trustOf(x.r, p.id) > 58 && x.r.affinity > 25 && x.o.wealth > cost * 0.6 && !ownsBusiness(w, x.o) && !x.o.office),
          (x) => trustOf(x.r, p.id) + x.r.affinity,
        );
        if (partner) add('proposePartnership', -0.4 + 0.45 * T('riskTolerance') + 0.5 * T('ambition') + trustOf(partner.r, p.id) / 250 + climate, ['ambition', 'trust in a partner'], { target: partner.o });
      }
    }
    if (days > 18) add('invest', -0.22 + 0.7 * T('riskTolerance') + 0.4 * T('impulsiveness') - 0.3 * T('conscientiousness') * (1 - T('riskTolerance')) + (phase === 'boom' ? 0.1 : 0), ['appetite for risk']);
    for (const opp of w.opportunities.length > 3 ? rng.sample(w.opportunities, 3) : w.opportunities) {
      if (opp.kind === 'contract') add('pursue', 0.12 + 0.45 * T('ambition') + 0.25 * T('intelligence') + 0.15 * T('openness') + Math.min(opp.value / (need * 40), 0.4) + (p.hardship ? 0.3 : 0), ['ambition', 'an eye for opportunity'], { opp });
      else if (opp.kind === 'grant' && p.skill < 86) add('pursue', 0.08 + 0.5 * T('openness') + 0.3 * T('intelligence'), ['curiosity'], { opp });
      else if (opp.kind === 'post' && !owned && !p.office && (!p.job || p.job.grade < 2)) add('pursue', 0.25 + 0.4 * T('ambition') + (p.job ? 0 : 0.5), ['ambition'], { opp });
    }
    if (owned) {
      const rivals = aliveBusinesses(w).filter((b) => b.sector === owned.sector && b.id !== owned.id);
      if (rivals.length) {
        const rb = rng.pick(rivals);
        const ro = w.people[rb.ownerIds[0]];
        if (ro && ro.alive) add('compete', (owned.boostUntil > w.day - 15 ? -0.6 : -0.3) + 0.5 * T('ambition') + 0.35 * T('assertiveness') + 0.25 * T('riskTolerance') - 0.35 * T('agreeableness') + (owned.profit < 0 ? 0.2 : 0), ['competitive drive'], { target: ro });
      }
    }

    // --- Darker arts -----------------------------------------------------
    const foes = rels.filter((x) => x.r.affinity < -18);
    const cands = w.politics.campaignOpen ? w.politics.candidates : [];
    const iAmCandidate = cands.some((c) => c.id === p.id);
    let foe = best(foes, (x) => -x.r.affinity)?.o;
    let foeAff = foe ? rels.find((x) => x.o === foe)!.r.affinity : 0;
    if (iAmCandidate && rng.chance(0.5)) {
      const opp = cands.filter((c) => c.id !== p.id).map((c) => w.people[c.id]);
      if (opp.length) {
        foe = rng.pick(opp);
        foeAff = Math.min(-30, rels.find((x) => x.o === foe)?.r.affinity ?? -30);
      }
    }
    if (foe) {
      add('undermine', -0.36 + 0.95 * (1 - T('honesty')) * (0.4 + T('ambition')) + -foeAff / 160 - 0.55 * T('agreeableness') - 0.3 * T('empathy') + 0.2 * T('neuroticism'), ['resentment', 'flexible scruples'], { target: foe });
      if (foeAff < -28 && w.day - (rels.find((x) => x.o === foe)?.r.lastConflictDay ?? -99) > 7) add('confront', -0.55 + 0.95 * T('assertiveness') + 0.45 * T('impulsiveness') + -foeAff / 170 - 0.5 * T('agreeableness') + 0.25 * T('neuroticism'), ['assertiveness', 'a short fuse'], { target: foe });
    }
    if (T('honesty') < 0.45) {
      const mark = best(
        rels.filter((x) => trustOf(x.r, x.o.id) > 55 && x.o.wealth > need * 25),
        (x) => trustOf(x.r, x.o.id) + x.o.wealth / 60 - x.r.affinity * 0.3,
      );
      if (mark)
        add('manipulate', -0.36 + 0.9 * (1 - T('honesty')) * (0.5 + 0.5 * T('intelligence')) + 0.35 * T('ambition') + (p.hardship ? 0.35 : 0) - 0.75 * T('empathy') - mark.r.affinity / 300, ['self-interest', 'someone else’s trust'], { target: mark.o });
    }
    const estranged = best(
      rels.filter((x) => x.r.affinity < -15 && (x.r.peak > 25 || x.r.conflicts > 0) && w.day - x.r.lastConflictDay > 6),
      (x) => x.r.peak - x.r.betrayals * 20,
    );
    if (estranged)
      add('reconcile', -0.2 + 0.55 * T('agreeableness') + 0.45 * T('emotionalIntelligence') + 0.4 * T('empathy') + Math.min((w.day - estranged.r.lastConflictDay) / 80, 0.3) - 0.25 * T('assertiveness') + (p.goals.short.type === 'settleScore' && T('agreeableness') + T('empathy') > 1.05 ? 0.35 : 0), ['a wish for peace'], { target: estranged.o });
    if (p.goals.short.type === 'settleScore' && foe && T('agreeableness') + T('empathy') <= 1.05) add('confront', 0.05 + 0.4 * T('assertiveness'), ['a score to settle'], { target: foe });

    // --- Standing --------------------------------------------------------
    if (p.age > 36 && p.skill > 58) {
      const mentee = best(
        rels.filter((x) => x.o.age < p.age - 10 && x.o.skill < p.skill - 12 && x.r.affinity > 8),
        (x) => (x.r.mentorId === p.id ? 100 : 0) + x.r.affinity,
      );
      if (mentee) add('mentor', -0.1 + 0.45 * T('agreeableness') + 0.4 * T('empathy') + 0.25 * T('openness') + (mentee.r.mentorId === p.id ? 0.25 : 0), ['generosity with knowledge'], { target: mentee.o });
    }
    if (iAmCandidate) add('campaign', 0.9 + 0.4 * T('ambition'), ['political ambition']);
    if (rels.length >= 2) {
      const listeners = rels.filter((x) => x.r.affinity > 15);
      if (listeners.length) {
        const l = rng.pick(listeners);
        const subject = best(
          rels.filter((x) => x !== l),
          (x) => Math.abs(x.r.affinity) + rng.range(0, 25),
        );
        if (subject) add('gossip', 0.02 + 0.35 * T('extraversion') + 0.3 * (1 - T('conscientiousness')) + Math.abs(subject.r.affinity) / 220 + 0.15 * (1 - T('honesty')), ['a taste for talk'], { target: l.o, about: subject.o });
      }
    }
    add('rest', 0.05 + 0.85 * M('stress') + 0.45 * (1 - T('extraversion')) + (M('stress') > 0.8 ? 0.3 : 0), [M('stress') > 0.6 ? 'exhaustion' : 'need for solitude']);
    if (days > 45 && rels.filter((x) => x.r.affinity >= 30).length >= 3) add('host', -0.18 + 0.55 * T('extraversion') + 0.25 * T('agreeableness') + 0.25 * T('ambition'), ['sociable nature', 'means to entertain']);

    // --- Choose ----------------------------------------------------------
    if (!out.length) return { type: 'rest', score: 0, drivers: ['nothing better to do'] };
    // Deliberate people take the best option; impulsive people follow whims.
    const temp = clamp(0.1 + 0.3 * T('impulsiveness') - 0.08 * T('conscientiousness'), 0.06, 0.4);
    let max = -Infinity;
    for (const c of out) if (c.score > max) max = c.score;
    const choice = rng.weighted(
      out,
      out.map((c) => Math.exp((c.score - max) / temp)),
    );
    if (T('impulsiveness') > 0.68 && choice.score < max - 0.15) choice.drivers = [...choice.drivers, 'impulse'];
    return choice;
  },
};
