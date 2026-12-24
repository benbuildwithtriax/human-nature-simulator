import { clamp, lerp, tr, type Sim } from './core';
import { powerOf } from './politics';
import { dr } from './inner';
import { childLoad } from './kin';
import { activeGrief, griefLoad } from './loss';
import { resentment } from './memory';
import { avgTrust } from './relationships';

/** Step 1 of the day: each person's inner weather drifts toward what their life now warrants. */
export function updatePsychology(S: Sim) {
  const { w, rng } = S;
  const need = S.need;
  const sorted = [...S.alive].sort((a, b) => a.wealth - b.wealth);
  const rank = new Map(sorted.map((p, i) => [p.id, sorted.length > 1 ? i / (sorted.length - 1) : 0.5]));
  const phaseStress = { stable: 0, boom: -3, recession: 6, inflation: 4, collapse: 10, jobcrisis: 7, recovery: 0 }[w.economy.phase];

  const young = childLoad(w);
  for (const p of S.alive) {
    const rels = S.byPerson.get(p.id) ?? [];
    const kids = Math.min(2, young.get(p.id) ?? 0);
    let friends = 0;
    let enemies = 0;
    let kin = 0;
    for (const r of rels) {
      if (r.affinity >= 30) friends++;
      if (r.affinity <= -22) enemies++;
      if (r.kind === 'family' || (r.kind === 'kin' && r.affinity >= 25)) kin++;
    }
    const security = Math.pow(clamp(p.wealth / (need * 110), 0, 1), 0.6);
    const partner = p.partnerId ? 1 : 0;
    const m = p.mood;
    const neuro = tr(p, 'neuroticism');

    // What is being carried: unresolved grief, and old wrongs not let go.
    const grief = griefLoad(p) * 100;
    const g = grief ? activeGrief(p) : undefined;
    const waiting = g && g.hope > 25 ? 1 : 0;
    const bitter = resentment(p);
    const belong = dr(p, 'belonging');

    const tLonely = 78 - Math.min(friends, 6) * 7 - partner * 24 - Math.min(kin, 3) * 5 - kids * 5 + (tr(p, 'extraversion') - 0.5) * 34 + belong * 6 + grief * (g && /wife|husband|spouse|sweetheart|dearest/.test(g.role) ? 0.3 : 0.12);
    const tStress =
      20 + neuro * 42 + (p.hardship > 0 ? 28 : 0) + (p.job ? 0 : 13) + (1 - security) * 20 + enemies * 5 + phaseStress - tr(p, 'conscientiousness') * 5 - partner * 4 - Math.min(kin, 3) * 4 + kids * 2.5 + (p.office ? 6 : 0) + grief * (waiting ? 0.3 : 0.18) + bitter * 9;
    // Envy: the ambitious measure themselves against their neighbours.
    const envy = (tr(p, 'ambition') * 9 + Math.max(0, dr(p, 'envy')) * 8) * (1 - (rank.get(p.id) ?? 0.5));
    const tHappy =
      28 + security * 13 + Math.min(friends, 6) * 1.8 + partner * 7 - (m.stress - 40) * 0.42 - (m.loneliness - 40) * 0.22 + (p.reputation - 50) * 0.12 + tr(p, 'agreeableness') * 4 - neuro * 9 - envy + (p.job ? 3 : -6) - enemies * 2.5 - (p.hardship > 0 ? 8 : 0) + (m.satisfaction - 50) * 0.12 - grief * 0.3 - bitter * 5 + kids * 2.5;
    const tConf = 38 + tr(p, 'assertiveness') * 20 + (p.reputation - 50) * 0.3 + security * 10 - neuro * 14 + (p.job ? 4 : -6) + Math.min(p.record.wins - p.record.losses, 6) * 1.2;
    const tSat = 30 + (p.goals.long.progress * 0.6 + p.goals.short.progress * 0.4) * 0.28 + security * 10 + (p.job ? 8 : 0) + m.happiness * 0.18;
    const tMot = 38 + tr(p, 'ambition') * 30 + tr(p, 'conscientiousness') * 14 + m.confidence * 0.1 - (m.stress > 75 ? 15 : 0) - (p.record.daysUnemployed > 20 ? 8 : 0) - grief * (g?.style === 'work' ? 0.05 : 0.2);

    const jitter = () => rng.gauss() * (0.6 + neuro * 1.6);
    m.loneliness = clamp(lerp(m.loneliness, tLonely, 0.07) + jitter());
    m.stress = clamp(lerp(m.stress, tStress, 0.08) + jitter());
    // Deep grief puts a ceiling on happiness, whatever else is going well.
    m.happiness = clamp(lerp(m.happiness, Math.min(tHappy, 100 - grief * 0.6), grief > 40 ? 0.14 : 0.08) + jitter());
    m.confidence = clamp(lerp(m.confidence, tConf, 0.06) + jitter() * 0.6);
    m.satisfaction = clamp(lerp(m.satisfaction, tSat, 0.06) + jitter() * 0.5);
    m.motivation = clamp(lerp(m.motivation, tMot, 0.06) + jitter() * 0.5);
  }
}

/** Step 8 of the day: reputation settles toward the record of one's deeds; influence follows. */
export function updateReputations(S: Sim) {
  const { w } = S;
  const sorted = [...S.alive].sort((a, b) => a.wealth - b.wealth);
  const rank = new Map(sorted.map((p, i) => [p.id, sorted.length > 1 ? i / (sorted.length - 1) : 0.5]));
  for (const p of S.alive) {
    const rec = p.record;
    const deserved = clamp(50 + rec.helped * 1.1 + rec.promisesKept * 1.5 - rec.betrayals * 6 - rec.promisesBroken * 5 + (p.skill - 50) * 0.12 + (p.office ? 4 : 0) - rec.conflicts * 0.4, 5, 95);
    p.reputation = clamp(lerp(p.reputation, deserved, 0.008));

    const rels = S.byPerson.get(p.id) ?? [];
    let reach = 0;
    for (const r of rels) if (r.affinity > 15 && avgTrust(r) > 40) reach++;
    // Influence follows from standing, money, connections, presence, office, enterprise and a circle's backing.
    p.influence = clamp(lerp(p.influence, powerOf(w, p, rank.get(p.id) ?? 0.5, reach).total, 0.15));
  }
}
