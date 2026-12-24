/**
 * Consequence propagation beyond the personal.
 *
 * Trouble does not stay where it starts. Someone who loses their living brings the worry home, and a
 * marriage either bends under it or is strengthened by it, depending on who the two people are.
 * Someone carrying grief, a broken marriage or sleepless strain works badly, is warned, and may be
 * dismissed — which is a new trouble of its own. Each link records the event that set it off, so a
 * chain can be read back from its end to its beginning.
 */
import { clamp, emit, leaveJob, lerp, mood, ownsBusiness, recentEvent, tr, type Sim } from './core';
import { activeGrief, griefLoad } from './loss';
import { remember, resentment } from './memory';
import { bump, maritalSetPoint, relKey } from './relationships';
import type { Person, Relationship } from './types';

interface Trouble {
  weight: number;
  text: string;
  cause?: number;
}

const LIVELIHOOD = ['layoff', 'dismissal', 'bankruptcy', 'dissolution', 'burnout', 'fire'];

/** What, if anything, this person is bringing home. */
function troubleOf(S: Sim, p: Person): Trouble | null {
  const { w } = S;
  if (p.hardship > 2) {
    const e = recentEvent(w, p.id, [...LIVELIHOOD, 'loss', 'default'], 90);
    return { weight: 1, text: e && LIVELIHOOD.includes(e.kind) ? `${p.first} lost ${e.kind === 'bankruptcy' || e.kind === 'fire' ? 'the business' : 'their living'} and the money ran out` : `${p.first} could no longer cover the cost of living`, cause: e?.id };
  }
  if (!p.job && p.record.daysUnemployed > 8) {
    const e = recentEvent(w, p.id, LIVELIHOOD, 120);
    return { weight: 0.6, text: `${p.first} was left without work`, cause: e?.id };
  }
  const shame = recentEvent(w, p.id, ['scandal', 'graft'], 30);
  if (shame && shame.actors[0] === p.id) return { weight: 0.7, text: `the scandal around ${p.first} broke`, cause: shame.id };
  const g = activeGrief(p);
  if (g && g.intensity > 45 && g.about !== p.partnerId && (g.style === 'withdraw' || g.style === 'numb' || g.style === 'anger')) {
    const gone = w.people[g.about];
    return { weight: 0.35, text: `${p.first} lost ${gone?.name ?? 'someone close'}`, cause: recentEvent(w, p.id, ['death', 'disappearance', 'erasure', 'departure'], 200)?.id };
  }
  if (p.mood.stress > 82) return { weight: 0.35, text: `${p.first} began to buckle under the strain` };
  return null;
}

function household(S: Sim) {
  const { w, rng } = S;
  for (const key in w.rels) {
    const r: Relationship = w.rels[key];
    if (r.bond === 'none') continue;
    const a = w.people[r.a];
    const b = w.people[r.b];
    if (!a.alive || !b.alive) continue;
    const ta = troubleOf(S, a);
    const tb = troubleOf(S, b);
    const children = r.bond === 'married' ? w.minors.filter((m) => m.parents.includes(a.id) && m.parents.includes(b.id)).length : 0;
    const money = (t: Trouble | null) => (t && t.weight >= 0.6 ? 1 + children * 0.15 : 1);
    // Some couples need no outside trouble: they are simply ill-matched, and it tells in time.
    const set = maritalSetPoint(a, b, r);
    const friction = w.day - r.bondDay > 30 ? clamp((46 - set) / 50, 0, 0.5) : 0;
    const drift: Trouble | null = friction > 0.08 && !ta && !tb ? { weight: friction, text: `${a.first} and ${b.first} found they had less and less to say to each other` } : null;
    const pressure = Math.min(1.6, (ta?.weight ?? 0) * money(ta) + (tb?.weight ?? 0) * money(tb) + friction);
    const before = r.strain ?? 0;
    const strain = lerp(before, pressure * 62, pressure * 62 > before ? 0.06 : 0.045);
    r.strain = strain < 0.5 ? 0 : strain;
    const main = ta && (!tb || ta.weight >= tb.weight) ? ta : (tb ?? drift);
    const who = main === tb && tb ? b : a;
    if (main && (!r.strainWhy || r.strainWhy.who !== who.id || (main.cause !== undefined && r.strainWhy.cause === undefined))) r.strainWhy = { text: main.text, cause: main.cause, who: who.id };

    if (!pressure) {
      // Out the other side: a couple that has come through a hard season is closer for it.
      if (r.strainWhy && before > 0 && r.strain < 10) {
        const peak = r.strainWhy;
        delete r.strainWhy;
        if (r.affinity > 25 && before >= 8 && (r.lastQuarrelDay ?? -999) > w.day - 150) {
          r.affinity = clamp(r.affinity + 6, -100, 100);
          emit(S, { category: 'social', kind: 'weathered', title: 'A hard season weathered', text: `${a.name} and ${b.name} have come through the worst of it together, months after ${peak.text}.`, actors: [a.id, b.id], importance: 2, effects: 'The strain on the household has lifted; affinity +6.', cause: peak.cause });
        }
      }
      continue;
    }
    if (!main) continue;
    const other = who === a ? b : a;
    // How much the untroubled partner can absorb: sympathy, sense, and devotion.
    const buffer = clamp((tr(other, 'empathy') + tr(other, 'emotionalIntelligence') + tr(other, 'agreeableness')) / 3 + (r.romance / 100) * 0.15 - (tr(other, 'neuroticism') - 0.5) * 0.3, 0.1, 1);
    r.affinity = clamp(r.affinity - (r.strain / 100) * 0.5 * (1.15 - buffer), -100, 100);

    if (r.strain > 18 && w.day - (r.lastQuarrelDay ?? -999) >= 9 && rng.chance((0.025 + r.strain / 700) * (1.3 - buffer))) {
      r.lastQuarrelDay = w.day;
      const hit = rng.range(6, 12) * (1.3 - buffer) * (1 + r.strain / 90);
      bump(S, a, b, { aff: -hit, tA: -2, tB: -2, kind: 'conflict' });
      r.romance = clamp(r.romance - rng.range(3, 7));
      for (const x of [a, b]) {
        mood(x, 'stress', 7);
        mood(x, 'happiness', -4);
        remember(S, x, 'conflict', x === a ? b : a, `Quarrelled at home — it started when ${main.text}.`, 34);
      }
      emit(S, {
        category: 'social',
        kind: 'quarrel',
        title: 'Trouble at home',
        text: `${a.name} and ${b.name} quarrelled bitterly. It has been this way since ${main.text}.`,
        actors: [a.id, b.id],
        importance: 2,
        effects: `Affinity −${Math.round(hit)}; both more stressed.`,
        cause: main.cause,
      });
    } else if (main.weight >= 0.6 && buffer > 0.55 && r.affinity > 20 && rng.chance(0.022 * buffer)) {
      // Or the other thing happens: someone is stood by.
      const known = who.memories.find((m) => m.kind === 'stoodBy' && m.about === other.id);
      remember(S, who, 'stoodBy', other, `${other.name} stood by me when ${main.text.replace(new RegExp(`^${who.first}\\b`), 'I')}.`, 64);
      bump(S, other, who, { aff: 5, tB: 6, kind: 'coop' });
      mood(who, 'stress', -8);
      mood(who, 'loneliness', -6);
      r.strain = Math.max(0, r.strain - 6);
      if (!known)
        emit(S, { category: 'social', kind: 'stoodby', title: 'Standing by', text: `${other.name} has stood by ${who.name} since ${main.text} — and ${who.first} knows it.`, actors: [other.id, who.id], importance: 2, effects: `${who.first}’s stress −8; trust in ${other.first} +6.`, cause: main.cause });
    }
  }
}

/** What is dragging on someone's work, in words, with the event it traces back to. */
function drag(S: Sim, p: Person): { text: string; cause?: number } {
  const { w } = S;
  const g = activeGrief(p);
  if (g && griefLoad(p) > 0.3) {
    const gone = w.people[g.about];
    return { text: `${p.first} has not been the same since losing ${gone?.name ?? 'someone close'}`, cause: recentEvent(w, p.id, ['death', 'disappearance', 'erasure', 'departure'], 240)?.id };
  }
  const split = recentEvent(w, p.id, ['separation', 'affair', 'breakup'], 80);
  if (split) return { text: split.kind === 'affair' ? `${p.first} has been in turmoil since the affair came to light` : `${p.first} has been adrift since the ${split.kind === 'separation' ? 'marriage' : 'courtship'} ended`, cause: split.id };
  const row = recentEvent(w, p.id, ['quarrel'], 30);
  if (row) return { text: `there has been trouble at home`, cause: row.id };
  const wrong = recentEvent(w, p.id, ['betrayal', 'scandal', 'default'], 50);
  if (wrong && resentment(p) > 0.3) return { text: `${p.first} has been brooding on a wrong done to them`, cause: wrong.id };
  if (p.hardship > 0) return { text: `${p.first} is worn down by money worries` };
  return { text: `${p.first} is exhausted` };
}

function work(S: Sim) {
  const { w, rng } = S;
  for (const p of [...S.alive]) {
    const load = griefLoad(p);
    const target = clamp(62 + (tr(p, 'conscientiousness') - 0.5) * 34 + (p.mood.motivation - 50) * 0.25 - Math.max(0, p.mood.stress - 52) * 1.0 - load * 40 - resentment(p) * 8 - (p.hardship > 0 ? 6 : 0) + (p.skill - 50) * 0.1);
    p.form = lerp(p.form, target, 0.07);
    if (p.form >= 50) {
      if (p.burden && p.form > 58) delete p.burden;
      continue;
    }
    if (!p.job || p.job.wage === 0 || p.office) continue;
    if (!p.burden || w.day - p.burden.day > 30) p.burden = { ...drag(S, p), day: w.day };
    if (p.form >= 46) continue;
    const firm = p.job.employer === 'public' ? null : w.businesses[p.job.employer];
    const owner = firm ? w.people[firm.ownerIds[0]] : null;
    const where = firm ? firm.name : 'the civic service';
    if (p.warnedDay === undefined || w.day - p.warnedDay > 45) {
      if (!rng.chance(0.12)) continue;
      p.warnedDay = w.day;
      mood(p, 'stress', 6);
      mood(p, 'confidence', -5);
      emit(S, { category: 'personal', kind: 'warning', title: 'A warning at work', text: `${p.name} has been warned about their work at ${where}: ${p.burden.text}.`, actors: owner ? [p.id, owner.id] : [p.id], importance: 2, effects: `${p.first} must recover their form or lose the position.`, cause: p.burden.cause });
      continue;
    }
    if (w.day - p.warnedDay < 12 || p.form >= 43) continue;
    const r = owner ? w.rels[relKey(p.id, owner.id)] : undefined;
    const patience = owner ? tr(owner, 'empathy') * 0.7 + Math.max(0, r?.affinity ?? 0) / 160 : 0.75;
    if (!rng.chance(0.07 * (1.2 - patience))) continue;
    const warning = recentEvent(w, p.id, ['warning'], 60);
    const title = p.job.title;
    leaveJob(w, p);
    p.warnedDay = undefined;
    p.reputation = clamp(p.reputation - 2.5);
    p.record.losses++;
    mood(p, 'confidence', -10);
    mood(p, 'stress', 12);
    mood(p, 'happiness', -8);
    remember(S, p, 'loss', owner, owner ? `Dismissed from ${where} by ${owner.name}.` : `Dismissed from the post of ${title}.`, 58);
    if (owner) bump(S, p, owner, { aff: -9 + tr(owner, 'empathy') * 4, tA: -6, kind: 'conflict' });
    emit(S, {
      category: 'economic',
      kind: 'dismissal',
      title: 'Dismissed',
      text: owner ? `${owner.name} has dismissed ${p.name} from ${where}. ${p.burden.text.charAt(0).toUpperCase() + p.burden.text.slice(1)}, and the work suffered.` : `${p.name} has been dismissed as ${title}. ${p.burden.text.charAt(0).toUpperCase() + p.burden.text.slice(1)}, and the work suffered.`,
      actors: owner ? [p.id, owner.id] : [p.id],
      importance: 2,
      effects: `${p.first} is out of work; reputation −2.5, confidence −10.`,
      cause: p.burden.cause ?? warning?.id,
    });
  }
  // A proprietor off their game lets the shop slide.
  for (const p of S.alive) {
    const b = ownsBusiness(w, p);
    if (b && b.ownerIds[0] === p.id && p.form < 40) b.quality = clamp(b.quality - (40 - p.form) * 0.006);
  }
}

/** Daily: trouble carried home, and trouble carried to work. */
export function runPressure(S: Sim) {
  household(S);
  work(S);
}
