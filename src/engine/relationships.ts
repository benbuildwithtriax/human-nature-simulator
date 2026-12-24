import { clamp, compat, emit, recentEvent, tr, type Sim } from './core';
import { recall, remember, wariness } from './memory';
import type { Person, RelKind, Relationship, World } from './types';

export const relKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function getRel(w: World, a: string, b: string): Relationship | undefined {
  return w.rels[relKey(a, b)];
}

/** How much `from` initially trusts a stranger `to`: disposition + the stranger's public record. */
function initialTrust(from: Person, to: Person): number {
  return clamp(
    // Those who have been badly let down extend less credit to the next stranger.
    34 + tr(from, 'agreeableness') * 18 - tr(from, 'neuroticism') * 10 + (to.reputation - 50) * 0.35 - to.record.promisesBroken * 4 - to.record.betrayals * 5 - wariness(from) * 12,
    5,
    80,
  );
}

export function ensureRel(S: Sim, a: Person, b: Person): Relationship {
  const key = relKey(a.id, b.id);
  let r = S.w.rels[key];
  if (r) return r;
  const [x, y] = a.id < b.id ? [a, b] : [b, a];
  r = {
    a: x.id,
    b: y.id,
    affinity: 0,
    trustAB: initialTrust(x, y),
    trustBA: initialTrust(y, x),
    romance: 0,
    bond: 'none',
    bondDay: 0,
    mentorId: null,
    businessId: null,
    kind: 'acquaintance',
    kindDay: S.w.day,
    metDay: S.w.day,
    lastDay: S.w.day,
    lastConflictDay: -999,
    interactions: 0,
    cooperations: 0,
    conflicts: 0,
    betrayals: 0,
    base: Math.round((compat(x, y) - 0.55) * 60),
    peak: 0,
  };
  S.w.rels[key] = r;
  S.byPerson.get(x.id)?.push(r);
  S.byPerson.get(y.id)?.push(r);
  return r;
}

export const other = (r: Relationship, id: string) => (r.a === id ? r.b : r.a);
/** `from`'s trust in the other party. */
export const trustOf = (r: Relationship, from: string) => (r.a === from ? r.trustAB : r.trustBA);
export const avgTrust = (r: Relationship) => (r.trustAB + r.trustBA) / 2;

export function addTrust(r: Relationship, from: string, d: number) {
  if (r.a === from) r.trustAB = clamp(r.trustAB + d);
  else r.trustBA = clamp(r.trustBA + d);
}

export interface Bump {
  aff?: number;
  /** Change in the actor's trust of the target. */
  tA?: number;
  /** Change in the target's trust of the actor. */
  tB?: number;
  kind?: 'coop' | 'conflict' | 'betrayal';
}

/** Apply the consequences of an interaction between actor `a` and target `b`. */
export function bump(S: Sim, a: Person, b: Person, o: Bump): Relationship {
  const r = ensureRel(S, a, b);
  if (o.aff) {
    let d = o.aff;
    if (d > 0) {
      // Warmth lands better between agreeable people, and saturates near devotion.
      d *= 0.65 + (tr(a, 'agreeableness') + tr(b, 'agreeableness')) * 0.35;
      if (r.affinity > 60) d *= 0.6;
    } else if (r.affinity < -60) d *= 0.6;
    r.affinity = clamp(r.affinity + d, -100, 100);
  }
  // Trust is slower to rebuild than to build: a wrong still remembered holds it down.
  if (o.tA) addTrust(r, a.id, o.tA > 0 && r.conflicts ? o.tA * (1 - recall(a, b.id).grudge * 0.75) : o.tA);
  if (o.tB) addTrust(r, b.id, o.tB > 0 && r.conflicts ? o.tB * (1 - recall(b, a.id).grudge * 0.75) : o.tB);
  r.interactions++;
  r.lastDay = S.w.day;
  if (o.kind === 'coop') r.cooperations++;
  if (o.kind === 'conflict' || o.kind === 'betrayal') {
    r.conflicts++;
    r.lastConflictDay = S.w.day;
  }
  if (o.kind === 'betrayal') r.betrayals++;
  if (r.affinity > r.peak) r.peak = r.affinity;
  return r;
}

export function classify(r: Relationship): RelKind {
  if (r.bond !== 'none') return 'romantic';
  if (r.affinity <= -55) return 'hostility';
  if (r.affinity <= -22) return 'rivalry';
  if (Math.min(r.trustAB, r.trustBA) < 22 && r.affinity < 15) return 'distrust';
  if (r.kin) return 'kin';
  if (r.affinity >= 80 && avgTrust(r) >= 76 && r.interactions >= 45) return 'family';
  if (r.mentorId) return 'mentorship';
  if (r.businessId) return 'partnership';
  if (r.romance >= 50) return 'romantic';
  if (r.affinity >= 30) return 'friendship';
  return 'acquaintance';
}

const prev0 = (r: Relationship) => r.kind;

/**
 * Where a couple's feeling for one another settles once the first glow has passed: well-matched,
 * easy-going people stay close; ill-matched ones cool. 20–90.
 */
export function maritalSetPoint(a: Person, b: Person, r: Relationship): number {
  return clamp(26 + compat(a, b) * 34 + (tr(a, 'agreeableness') + tr(b, 'agreeableness') - 1) * 22 + (tr(a, 'emotionalIntelligence') + tr(b, 'emotionalIntelligence') - 1) * 10 + r.romance * 0.16 - (tr(a, 'neuroticism') + tr(b, 'neuroticism') - 1) * 10, 20, 90);
}

export const NEGATIVE_KINDS: RelKind[] = ['rivalry', 'distrust', 'hostility'];

/** Overall intensity of a relationship, 0–100. */
export function strength(r: Relationship): number {
  const neg = NEGATIVE_KINDS.includes(r.kind);
  const t = neg ? 100 - avgTrust(r) : avgTrust(r);
  const base = Math.abs(r.affinity) * 0.6 + t * 0.4;
  return Math.round(clamp(r.kind === 'romantic' ? Math.max(base, r.romance) : base));
}

export const REL_LABEL: Record<RelKind, string> = {
  acquaintance: 'Acquaintance',
  friendship: 'Friendship',
  romantic: 'Romantic',
  partnership: 'Partnership',
  rivalry: 'Rivalry',
  mentorship: 'Mentorship',
  distrust: 'Distrust',
  hostility: 'Hostility',
  family: 'Family-like bond',
  kin: 'Kin',
};

export function friendsOf(S: Sim, p: Person): number {
  let n = 0;
  for (const r of S.byPerson.get(p.id) ?? []) if (r.affinity >= 30) n++;
  return n;
}

export function enemiesOf(S: Sim, p: Person): number {
  let n = 0;
  for (const r of S.byPerson.get(p.id) ?? []) if (r.affinity <= -22) n++;
  return n;
}

/** Step 4 of the day: let relationships drift, and announce when their nature changes. */
export function evaluateRelationships(S: Sim) {
  const { w } = S;
  for (const key in w.rels) {
    const r = w.rels[key];
    const a = w.people[r.a];
    const b = w.people[r.b];
    if (!a.alive || !b.alive) continue;
    const idle = w.day - r.lastDay;
    if (r.bond === 'none') {
      // Without upkeep, feeling settles toward what the two temperaments naturally support.
      // Friendships need tending; grudges fade — slowly for the anxious and the proud.
      const gap = r.base - r.affinity;
      if (gap < 0) r.affinity += gap * (r.kind === 'family' ? 0.004 : idle > 3 ? 0.014 : 0.007);
      else {
        const hold = (tr(a, 'neuroticism') + tr(b, 'neuroticism') + tr(a, 'assertiveness') + tr(b, 'assertiveness')) / 4;
        r.affinity += gap * 0.012 * (1.25 - hold) * (idle > 5 ? 1 : 0.3);
      }
      if (idle > 8 && r.romance > 0) r.romance = Math.max(0, r.romance - 0.35);
    }
    // Trust regresses very slowly toward neutral when nothing happens.
    if (idle > 10) {
      // …but time alone does not mend a betrayal that is still remembered.
      if (!(r.betrayals && r.trustAB < 45 && recall(a, b.id).grudge > 0.2)) r.trustAB += (45 - r.trustAB) * 0.012;
      if (!(r.betrayals && r.trustBA < 45 && recall(b, a.id).grudge > 0.2)) r.trustBA += (45 - r.trustBA) * 0.012;
    }

    // Couples: the glow settles into whatever the two of them can sustain, and strain ends things.
    if (r.bond !== 'none') {
      const set = maritalSetPoint(a, b, r);
      if (r.affinity > set) r.affinity += (set - r.affinity) * 0.022;
      if (r.bond === 'married' && r.romance > 40 && idle > 2) r.romance = Math.max(40, r.romance - 0.12);
      // A couple with children to think of will put up with more before parting.
      const children = r.bond === 'married' && w.minors.some((m) => m.parents.includes(a.id) && m.parents.includes(b.id));
      const limit = r.bond === 'married' ? (children ? -14 : -5) : 12;
      if (r.affinity < limit || (r.bond === 'dating' && r.romance < 28)) {
        const wasMarried = r.bond === 'married';
        // Why it ended, where the record shows it.
        const blow = recentEvent(w, a.id, ['affair'], 60) ?? (((r.strain ?? 0) > 20 || (r.lastQuarrelDay ?? -999) > w.day - 40) ? recentEvent(w, a.id, ['quarrel'], 60) : undefined);
        const reason = blow?.kind === 'affair' && blow.actors.includes(b.id) ? ' The affair that came to light ended it.' : blow && r.strainWhy ? ` The strain had been building since ${r.strainWhy.text}.` : '';
        r.strain = 0;
        delete r.strainWhy;
        r.bond = 'none';
        r.romance = Math.min(r.romance, 15);
        a.partnerId = null;
        b.partnerId = null;
        a.married = false;
        b.married = false;
        for (const p of [a, b]) {
          const ex = p === a ? b : a;
          remember(S, p, 'loss', ex, wasMarried ? `The marriage to ${ex.name} ended.` : `The courtship with ${ex.name} ended.`, wasMarried ? 72 : 44);
          p.mood.happiness = clamp(p.mood.happiness - (wasMarried ? 16 : 9));
          p.mood.loneliness = clamp(p.mood.loneliness + 22);
        }
        emit(S, {
          category: 'social',
          kind: wasMarried ? 'separation' : 'breakup',
          title: wasMarried ? 'A marriage ends' : 'A courtship ends',
          text: (wasMarried ? `${a.name} and ${b.name} have separated after ${Math.max(1, w.day - r.bondDay)} days of marriage.` : `${a.name} and ${b.name} are no longer courting.`) + reason,
          actors: [a.id, b.id],
          importance: wasMarried ? 3 : 2,
          effects: 'Happiness down, loneliness up for both.',
          cause: blow?.id,
        });
      }
    }

    let k = classify(r);
    // Hysteresis: a friendship is not un-made by one cool week, nor a feud by one civil word.
    if (r.kind === 'friendship' && k === 'acquaintance' && r.affinity >= 20) k = 'friendship';
    if (r.kind === 'rivalry' && k === 'acquaintance' && r.affinity <= -14) k = 'rivalry';
    if (r.kind === 'family' && k === 'friendship' && r.affinity >= 68) k = 'family';
    // Blood is not announced as news; only its souring or mending is.
    if (k === 'kin' || (prev0(r) === 'kin' && k !== 'rivalry' && k !== 'hostility' && k !== 'distrust')) {
      r.kind = k;
      continue;
    }
    if (k !== r.kind) {
      const prev = r.kind;
      const settled = w.day - r.kindDay >= 4;
      r.kind = k;
      if (!settled) continue;
      r.kindDay = w.day;
      const pair = `${a.name} and ${b.name}`;
      const actors = [a.id, b.id];
      if (k === 'friendship' && (prev === 'acquaintance' || prev === 'distrust')) {
        // Ordinary friendships are routine news; one that grows out of past conflict is notable.
        const mended = r.conflicts > 0;
        emit(S, { category: 'social', kind: 'friendship', title: mended ? 'An unlikely friendship' : 'A friendship forms', text: mended ? `${pair}, who have quarrelled before, have become friends.` : `${pair} have become friends.`, actors, importance: mended ? 2 : 1 });
      } else if (k === 'family') {
        emit(S, {
          category: 'social',
          kind: 'family',
          title: 'Closer than kin',
          text: `${pair} now share a bond most would call family.`,
          actors,
          importance: 3,
          effects: 'Each steadies the other: lower loneliness and stress.',
        });
      } else if (k === 'rivalry' && prev !== 'hostility') {
        emit(S, { category: 'social', kind: 'rivalry', title: 'A rivalry takes shape', text: `${pair} now regard each other as rivals.`, actors, importance: 2 });
      } else if (k === 'hostility') {
        emit(S, {
          category: 'social',
          kind: 'hostility',
          title: 'Open hostility',
          text: `The bad blood between ${pair} has hardened into open hostility.`,
          actors,
          importance: 3,
          effects: 'Both carry extra stress; neighbours take sides.',
        });
      } else if (k === 'distrust' && prev === 'friendship') {
        emit(S, { category: 'social', kind: 'distrust', title: 'Trust withdrawn', text: `${pair}, once friends, no longer trust one another.`, actors, importance: 2 });
      } else if (prev === 'friendship' && k === 'acquaintance' && r.peak > 45) {
        emit(S, { category: 'social', kind: 'drift', title: 'Drifting apart', text: `${pair} have drifted apart.`, actors, importance: 1 });
      }
    }
  }
}

/**
 * Sever the practical ties a person had when they leave the world. The relationship records
 * themselves are kept: they are what the survivors' memories and grief are built on.
 */
export function detachPerson(w: World, id: string) {
  for (const key in w.rels) {
    const r = w.rels[key];
    if (r.a !== id && r.b !== id) continue;
    if (r.bond !== 'none') {
      const o = w.people[other(r, id)];
      o.partnerId = null;
      o.married = false;
      r.bond = 'none';
    }
    r.businessId = null;
  }
}
