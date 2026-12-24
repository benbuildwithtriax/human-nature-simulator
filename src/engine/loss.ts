/**
 * Absence and loss.
 *
 * When someone dies, vanishes or is taken out of the world, everyone who knew them is assessed on
 * the bond they actually had — not on its label. A devoted spouse grieves hard; an estranged one may
 * feel little, or relief. Grief is a state that lasts: it weighs on mood every day (psychology.ts),
 * changes what the person chooses to do (mind.ts), eases faster with support and resilience, flares
 * on hard days, and ends in adaptation rather than forgetting.
 */
import { clamp, emit, lerp, mood, ownsBusiness, tr, type Sim } from './core';
import { dr } from './inner';
import { kinWord } from './kin';
import { recall, reinforce, remember } from './memory';
import { other, trustOf } from './relationships';
import type { Grief, GriefStyle, LossCause, Person, Relationship } from './types';

const CAUSE_WEIGHT: Record<LossCause, number> = { death: 1, disappearance: 0.9, absence: 0.8, departure: 0.55 };

export const GRIEF_STYLE_TEXT: Record<GriefStyle, string> = {
  withdraw: 'has withdrawn from company',
  seek: 'is leaning on friends',
  work: 'has buried themselves in work',
  anger: 'is angry at the world',
  numb: 'has gone quiet and numb',
};

/** What the lost person was to the survivor, in a word or two. */
export function roleOf(r: Relationship, survivor: Person, gone: Person): string {
  if (r.bond === 'married') return r.affinity < 0 ? 'estranged spouse' : gone.gender === 'f' ? 'wife' : gone.gender === 'm' ? 'husband' : 'spouse';
  if (r.bond === 'dating') return 'sweetheart';
  const kin = kinWord(survivor, gone);
  if (kin) return r.affinity <= -22 ? `estranged ${kin}` : kin;
  if (r.affinity <= -55) return 'enemy';
  if (r.affinity <= -22) return 'rival';
  if (r.kind === 'family') return 'dearest friend';
  if (r.mentorId === gone.id) return 'mentor';
  if (r.mentorId === survivor.id) return 'protégé';
  if (r.businessId) return 'business partner';
  if (survivor.job && survivor.job.employer !== 'public' && gone.job?.employer === survivor.job.employer && gone.job.wage === 0) return 'employer';
  if (r.affinity >= 55) return 'close friend';
  if (r.affinity >= 30) return 'friend';
  return 'acquaintance';
}

/** How a person meets grief follows from who they are, not from a script. */
function styleFor(S: Sim, p: Person, cause: LossCause): GriefStyle {
  const j = () => S.rng.range(0, 0.22);
  const scores: [GriefStyle, number][] = [
    ['withdraw', (1 - tr(p, 'extraversion')) * 0.9 + tr(p, 'neuroticism') * 0.3 + j()],
    ['seek', tr(p, 'extraversion') * 0.6 + Math.max(0, dr(p, 'belonging')) * 0.4 + tr(p, 'emotionalIntelligence') * 0.25 + j()],
    ['work', tr(p, 'conscientiousness') * 0.85 + (p.job ? 0.15 : -0.3) + j()],
    ['anger', tr(p, 'assertiveness') * 0.45 + tr(p, 'neuroticism') * 0.35 + (1 - tr(p, 'agreeableness')) * 0.3 + (cause === 'disappearance' ? 0.12 : 0) + j()],
    ['numb', (1 - tr(p, 'emotionalIntelligence')) * 0.6 + (1 - tr(p, 'empathy')) * 0.4 + j()],
  ];
  return scores.sort((a, b) => b[1] - a[1])[0][0];
}

export interface Bereavement {
  grieving: { p: Person; g: Grief }[];
  relieved: Person[];
}

/**
 * Assess everyone the departed leaves behind. Must run while the departed's relationships are still
 * intact — i.e. before any cleanup.
 */
export function bereave(S: Sim, gone: Person, cause: LossCause): Bereavement {
  const { w } = S;
  const out: Bereavement = { grieving: [], relieved: [] };
  for (const r of S.byPerson.get(gone.id) ?? []) {
    const o = w.people[other(r, gone.id)];
    if (!o?.alive) continue;
    const role = roleOf(r, o, gone);
    const aff = r.affinity;
    const mem = recall(o, gone.id);
    const bondW = r.bond === 'married' ? 30 * (0.3 + (0.7 * r.romance) / 100) : r.bond === 'dating' ? 16 * (0.3 + (0.7 * r.romance) / 100) : 0;
    const depends = role === 'employer' || role === 'business partner' || role === 'mentor';
    let attachment =
      Math.max(0, aff) * 0.42 + Math.min(r.interactions, 50) * 0.22 * (aff > -10 ? 1 : 0) + (aff > 0 ? trustOf(r, o.id) * 0.12 : 0) + bondW * (aff > 0 ? 1 : 0.25) + (r.kind === 'family' ? 14 : 0) + (r.kin ? (aff > -22 ? 24 : 9) : 0) + (depends ? 7 : 0) + mem.gratitude * 14;
    // A recent quarrel, or an old wrong still held, blunts the loss.
    if (w.day - r.lastConflictDay < 15) attachment *= 0.8;
    attachment *= 1 - mem.grudge * 0.5;
    attachment = clamp(attachment);
    const release = Math.max(0, -aff) * 0.6 + mem.grudge * 25 + (r.bond === 'married' && aff < 0 ? 15 : 0);

    if (r.bond !== 'none') {
      r.formerBond = r.bond;
      if (r.bond === 'married') o.widowedDay = w.day;
    }

    if (release > attachment && release >= 14) {
      const g: Grief = { about: gone.id, cause, day: w.day, role, attachment: Math.round(attachment), relief: true, intensity: Math.round(release), peak: Math.round(release), style: 'numb', hope: 0, support: 0, comforted: 0, searched: 0, stage: 0 };
      addGrief(o, g);
      mood(o, 'stress', -release * 0.25);
      mood(o, 'happiness', release * 0.1);
      remember(S, o, 'relief', gone, cause === 'death' ? `${gone.name}, ${mine(role)}, died — and it felt like a weight lifting.` : `${gone.name}, ${mine(role)}, was suddenly gone — and it felt like a weight lifting.`, release);
      o.timeline.push({ day: w.day, text: `${gone.name} — ${o.first}’s ${role} — is gone. ${o.first} shows more relief than sorrow.`, category: 'personal', importance: 2 });
      out.relieved.push(o);
      continue;
    }
    if (attachment < 16) continue;

    const intensity = clamp(attachment * (0.72 + tr(o, 'neuroticism') * 0.45 + Math.max(0, dr(o, 'belonging')) * 0.15 + (o.mood.stress > 70 ? 0.08 : 0)) * CAUSE_WEIGHT[cause]);
    const g: Grief = {
      about: gone.id,
      cause,
      day: w.day,
      role,
      attachment: Math.round(attachment),
      relief: false,
      intensity,
      peak: intensity,
      style: styleFor(S, o, cause),
      hope: cause === 'disappearance' ? 68 + (1 - tr(o, 'neuroticism')) * 22 : cause === 'absence' ? 35 : 0,
      support: 0,
      comforted: 0,
      searched: 0,
      stage: 0,
    };
    addGrief(o, g);
    mood(o, 'happiness', -intensity * 0.3);
    mood(o, 'stress', intensity * (cause === 'disappearance' ? 0.3 : 0.2));
    mood(o, 'loneliness', intensity * (bondW ? 0.4 : 0.15));
    const text =
      cause === 'death'
        ? `Lost ${gone.name}, ${mine(role)}, who died on day ${w.day}.`
        : cause === 'departure'
          ? `${gone.name}, ${mine(role)}, left town for good.`
          : `${gone.name}, ${mine(role)}, was gone one morning without a word of explanation.`;
    remember(S, o, 'bereavement', gone, text, intensity + 10);
    o.timeline.push({
      day: w.day,
      text:
        cause === 'death'
          ? `${o.first}’s ${role}, ${gone.name}, has died. ${o.first} ${GRIEF_STYLE_TEXT[g.style]}.`
          : cause === 'departure'
            ? `${o.first}’s ${role}, ${gone.name}, has left town.`
            : `${o.first}’s ${role}, ${gone.name}, has disappeared. ${o.first} ${cause === 'disappearance' ? 'does not know what to think' : GRIEF_STYLE_TEXT[g.style]}.`,
      category: 'personal',
      importance: intensity >= 40 ? 3 : 2,
    });
    out.grieving.push({ p: o, g });
  }
  out.grieving.sort((x, y) => y.g.intensity - x.g.intensity);
  return out;
}

/** "their wife", "a close friend", "an acquaintance": a spouse or sweetheart is one's own; the rest are one of several. */
const mine = (role: string) => (/wife|husband|spouse|sweetheart|mentor|protégé|employer|dearest|mother|father|parent|estranged/.test(role) ? `their ${role}` : `${/^[aeiou]/.test(role) ? 'an' : 'a'} ${role}`);

function addGrief(p: Person, g: Grief) {
  p.griefs.push(g);
  if (p.griefs.length > 8) {
    const i = p.griefs.findIndex((x) => x.stage === 2);
    p.griefs.splice(i >= 0 ? i : 0, 1);
  }
}

/** The loss weighing most on someone right now, if any. */
export function activeGrief(p: Person): Grief | undefined {
  let top: Grief | undefined;
  for (const g of p.griefs) if (!g.relief && g.stage < 2 && (!top || g.intensity > top.intensity)) top = g;
  return top;
}

/** Combined weight of unresolved grief, 0–1. */
export function griefLoad(p: Person): number {
  if (!p.griefs.length) return 0;
  let s = 0;
  for (const g of p.griefs) if (!g.relief && g.stage < 2) s += g.intensity;
  return Math.min(1, s / 100);
}

/** Someone has shown up for a person in mourning. Returns true if it landed. */
export function comfort(S: Sim, helper: Person, griever: Person, quality: number): boolean {
  const g = activeGrief(griever);
  if (!g || g.style === 'numb') return false;
  const first = g.comforted === 0;
  g.comforted++;
  g.support = Math.min(1, g.support + 0.1 + quality * 0.1);
  // Company helps most by being there over time (support); a single visit lifts only a little.
  g.intensity = Math.max(0, g.intensity - (0.25 + quality * 0.5));
  if (first || S.rng.chance(0.15)) remember(S, griever, 'help', helper, `${helper.name} stayed close after ${S.w.people[g.about].first} was gone.`, 38 + g.intensity * 0.3);
  return true;
}

/** Daily: grief eases, flares and — eventually — resolves. */
export function updateGrief(S: Sim) {
  const { w, rng } = S;
  for (const p of S.alive) {
    if (!p.griefs.length) continue;
    let friends = 0;
    for (const r of S.byPerson.get(p.id) ?? []) if (r.affinity >= 30) friends++;
    for (const g of p.griefs) {
      if (g.stage === 2) continue;
      const gone = w.people[g.about];
      if (!gone) {
        g.stage = 2;
        continue;
      }
      if (g.relief) {
        g.intensity *= 0.9;
        if (g.intensity < 3) g.stage = 2;
        continue;
      }
      // Support: people around you, a new partner, and those who have actually shown up.
      const standing = (Math.min(friends, 5) / 5) * 0.45 + (p.partnerId && p.partnerId !== g.about ? 0.3 : 0);
      g.support = lerp(g.support, Math.max(standing, g.support * 0.97), 0.08);
      const resilience = (1 - tr(p, 'neuroticism')) * 0.45 + tr(p, 'emotionalIntelligence') * 0.3 + tr(p, 'conscientiousness') * 0.15 + 0.1;
      // The deeper the attachment, the slower it eases. A year here is 120 days: a devoted spouse
      // takes the better part of one to find their feet; a friend, a season.
      let rate = (0.004 + resilience * 0.009 + g.support * 0.016) * (1.15 - g.attachment / 160);
      if (g.style === 'numb') rate *= 0.75;
      if (g.style === 'seek') rate *= 1.1;

      // Not knowing is its own torment: hope holds the wound open.
      if (g.hope > 0) {
        const before = g.hope;
        g.hope *= 0.972 - tr(p, 'neuroticism') * 0.012;
        if (g.hope > 25) rate *= 0.45;
        if (before > 25 && g.hope <= 25) {
          g.hope = 0;
          p.timeline.push({ day: w.day, text: `${p.first} has stopped expecting ${gone.name} to come back.`, category: 'personal', importance: 2 });
          if (g.peak >= 45) emit(S, { category: 'personal', kind: 'grief', title: 'Hope given up', text: `After ${w.day - g.day} days without word, ${p.name} has stopped expecting ${gone.name} to come back.`, actors: [p.id], importance: 2, effects: 'Uncertainty gives way to mourning.' });
        }
      }
      g.intensity *= 1 - rate;

      // Hard days: something brings it all back.
      if (rng.chance(0.015 + g.intensity / 2200)) {
        g.intensity = Math.min(g.peak, g.intensity + 3 + tr(p, 'neuroticism') * 5);
        const m = p.memories.find((x) => x.kind === 'bereavement' && x.about === g.about);
        if (m) reinforce(m, w.day);
      }
      const since = w.day - g.day;
      if (since > 0 && since % 120 === 0) {
        g.intensity = Math.min(g.peak, g.intensity + 6);
        p.timeline.push({ day: w.day, text: `A year to the day since ${gone.name} was lost. ${p.first} marked it quietly.`, category: 'personal', importance: 1 });
      }

      if (g.stage === 0 && g.intensity < g.peak * 0.5) {
        g.stage = 1;
        p.timeline.push({ day: w.day, text: `${since} days on, ${p.first} is beginning to find their feet after losing ${gone.name}.`, category: 'personal', importance: 2 });
      } else if (g.stage === 1 && g.intensity < Math.max(5, g.peak * 0.14)) {
        g.stage = 2;
        g.adaptedDay = w.day;
        const how = g.support > 0.45 ? 'with friends close by' : g.style === 'work' ? 'by keeping busy' : 'largely alone';
        p.timeline.push({ day: w.day, text: `${p.first} has come to terms with the loss of ${gone.name} — ${how}. Not forgotten; carried.`, category: 'personal', importance: 2 });
        if (g.peak >= 45)
          emit(S, {
            category: 'personal',
            kind: 'grief',
            title: 'A loss absorbed',
            text: `${since} days after losing ${gone.name}, ${p.name} has come to terms with it — ${how}.`,
            actors: [p.id],
            importance: 2,
            effects: `Grief peaked at ${Math.round(g.peak)}; comforted ${g.comforted} ${g.comforted === 1 ? 'time' : 'times'}.`,
          });
      }
    }
  }

  // A disappearance does not stay quiet: within days the town has a theory.
  for (const id of w.roster) {
    const gone = w.people[id];
    if (gone.alive || gone.departedWhy !== 'vanished' || gone.departedDay !== w.day - 4) continue;
    const worried = S.alive.filter((p) => p.griefs.some((g) => g.about === gone.id && !g.relief && g.stage < 2));
    if (!worried.length) continue;
    let suspect: Person | null = null;
    let worst = -30;
    for (const key in w.rels) {
      const r = w.rels[key];
      if (r.a !== gone.id && r.b !== gone.id) continue;
      const o = w.people[other(r, gone.id)];
      if (o.alive && r.affinity < worst) {
        worst = r.affinity;
        suspect = o;
      }
    }
    if (suspect) {
      const sus = suspect;
      for (const m of worried) {
        if (m.id === sus.id) continue;
        const r = w.rels[m.id < sus.id ? `${m.id}|${sus.id}` : `${sus.id}|${m.id}`];
        if (!r) continue;
        r.affinity = clamp(r.affinity - 6, -100, 100);
        if (r.a === m.id) r.trustAB = clamp(r.trustAB - 8);
        else r.trustBA = clamp(r.trustBA - 8);
      }
      sus.reputation = clamp(sus.reputation - 2);
      mood(sus, 'stress', 8);
      remember(S, sus, 'humiliation', null, `Whispered about as the one behind ${gone.name}’s disappearance.`, 48);
      emit(S, {
        category: 'social',
        kind: 'suspicion',
        title: 'Suspicion finds a target',
        text: `Four days since ${gone.name} was last seen. People remember that ${sus.name} had no love for ${gone.first} — and are saying so.`,
        actors: [sus.id, ...worried.slice(0, 3).map((p) => p.id)],
        importance: 2,
        effects: `${worried.length} of ${gone.first}’s people trust ${sus.first} less; ${sus.first}’s reputation −2.`,
      });
    } else {
      const chose = rng.chance(0.5);
      for (const m of worried) {
        const g = m.griefs.find((x) => x.about === gone.id && !x.relief)!;
        g.hope = Math.max(0, g.hope - (chose ? 8 : 20));
        if (chose) g.intensity = Math.min(100, g.intensity + 3);
      }
      emit(S, {
        category: 'social',
        kind: 'speculation',
        title: 'Theories about a disappearance',
        text: chose ? `With no sign of ${gone.name}, the talk is that ${gone.first} simply chose to go — which those left behind find hard to hear.` : `With no sign of ${gone.name}, most now assume some misfortune on the road.`,
        actors: worried.slice(0, 4).map((p) => p.id),
        importance: 1,
      });
    }
  }
}

/** A day spent at the graveside, or wherever the two of them used to go. */
export function mourn(S: Sim, p: Person, g: Grief) {
  const gone = S.w.people[g.about];
  p.location = 'park';
  p.activity = g.cause === 'death' ? `At ${gone.first}’s grave` : `Walking where ${gone.first} used to walk`;
  g.intensity = Math.max(0, g.intensity - (0.5 + tr(p, 'emotionalIntelligence') * 0.8));
  mood(p, 'stress', -4);
  mood(p, 'loneliness', 2);
  const m = p.memories.find((x) => x.kind === 'bereavement' && x.about === g.about);
  if (m) reinforce(m, S.w.day);
}

/** A day spent looking for someone who has vanished. */
export function search(S: Sim, p: Person, g: Grief) {
  const gone = S.w.people[g.about];
  p.location = S.rng.pick(['square', 'market', 'park']);
  p.activity = `Searching for ${gone.first}`;
  g.searched++;
  mood(p, 'stress', 3);
  // Each fruitless day wears hope down a little further.
  g.hope = Math.max(0, g.hope - 2.5);
  if (g.searched === 1)
    emit(S, {
      category: 'personal',
      kind: 'search',
      title: 'Searching',
      text: `${p.name} spent the day asking after ${gone.name} — at the market, along the river, at every door.`,
      actors: [p.id],
      importance: 2,
      effects: 'No trace found.',
    });
}

/** Does this survivor's household or business lose its other half? Used for inheritance. */
export function closestHeir(S: Sim, gone: Person): Person | null {
  const { w } = S;
  if (gone.partnerId && w.people[gone.partnerId]?.alive) return w.people[gone.partnerId];
  let heir: Person | null = null;
  let best = 60;
  for (const r of S.byPerson.get(gone.id) ?? []) {
    const o = w.people[other(r, gone.id)];
    if (o.alive && r.affinity >= best && (r.kind === 'family' || r.affinity >= 75)) {
      best = r.affinity;
      heir = o;
    }
  }
  return heir;
}

export const isProprietor = (S: Sim, p: Person) => !!ownsBusiness(S.w, p);
