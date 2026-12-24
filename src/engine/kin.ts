/**
 * Kinship and generations.
 *
 * Some of the founding residents are related by blood — parents and grown children, brothers and
 * sisters — and those ties matter: kin are leaned on in hard times, mourned differently, and inherit.
 * Households also raise children. A child is not an agent: it is a dependant with a cost, a claim on
 * its parents' estate and, at eighteen, a new resident whose temperament owes something to both
 * parents. That is how a family outlives its founders.
 *
 * Founding kinship is drawn from a random stream derived from the seed (like private drives), so it
 * does not disturb the society's main stream.
 */
import { YEAR, clamp, cr, emit, mood, tr, type Sim, scaled } from './core';
import { FIRST_F, FIRST_M, FIRST_N } from './data';
import { assignHome, createPerson, hire, writeBio } from './generator';
import { chooseLongGoal, chooseShortGoal } from './goals';
import { createInner } from './inner';
import { remember } from './memory';
import { ensureRel, relKey } from './relationships';
import { RNG, hashSeed } from './rng';
import { TRAIT_KEYS, type KinTieKind, type Minor, type Person, type Relationship, type World } from './types';

export const ADULT_AT = 18;
/** What one child adds to a household's cost of living. */
export const CHILD_COST = 0.18;

export const kinTie = (p: Person, otherId: string): KinTieKind | undefined => p.kin.find((k) => k.id === otherId)?.tie;

const WORDS: Record<KinTieKind, Record<'f' | 'm' | 'n', string>> = {
  parent: { f: 'mother', m: 'father', n: 'parent' },
  child: { f: 'daughter', m: 'son', n: 'child' },
  sibling: { f: 'sister', m: 'brother', n: 'sibling' },
};

/** What `other` is to `p`, in a word: "mother", "son", "sister". */
export function kinWord(p: Person, other: Person): string | undefined {
  const tie = kinTie(p, other.id);
  return tie ? WORDS[tie][other.gender] : undefined;
}

export const minorAge = (m: Minor, day: number) => m.ageAtStart + Math.floor((day - m.bornDay) / YEAR);

/** Children in a person's care. */
export function wards(w: World, id: string): Minor[] {
  return w.minors.length ? w.minors.filter((m) => m.guardian === id || (m.parents.includes(id) && w.people[id]?.alive && m.guardian !== null && w.people[m.guardian]?.partnerId === id)) : [];
}

/** Share of the cost of children each adult bears today: a couple splits it, a lone guardian carries it. */
export function childLoad(w: World): Map<string, number> {
  const load = new Map<string, number>();
  for (const m of w.minors) {
    if (!m.guardian) continue;
    const g = w.people[m.guardian];
    if (!g?.alive) continue;
    const partner = g.partnerId && g.married ? w.people[g.partnerId] : null;
    if (partner?.alive) {
      load.set(g.id, (load.get(g.id) ?? 0) + 0.5);
      load.set(partner.id, (load.get(partner.id) ?? 0) + 0.5);
    } else load.set(g.id, (load.get(g.id) ?? 0) + 1);
  }
  return load;
}

/** Record a blood tie on both people and on their relationship. `tie` is what `b` is to `a`. */
export function linkKin(w: World, a: Person, b: Person, tie: KinTieKind) {
  const back: KinTieKind = tie === 'parent' ? 'child' : tie === 'child' ? 'parent' : 'sibling';
  if (!kinTie(a, b.id)) a.kin.push({ id: b.id, tie });
  if (!kinTie(b, a.id)) b.kin.push({ id: a.id, tie: back });
  const r = w.rels[relKey(a.id, b.id)];
  if (r) {
    r.kin = tie === 'sibling' ? 'sibling' : 'parent';
    if (tie !== 'sibling') r.elder = tie === 'parent' ? b.id : a.id;
  }
}

function rename(p: Person, last: string) {
  p.last = last;
  p.name = `${p.first} ${last}`;
}

function freshFirst(w: World, rng: RNG, gender: 'f' | 'm' | 'n'): string {
  const used = new Set<string>([...w.roster.map((id) => w.people[id].first), ...w.minors.map((m) => m.first)]);
  const pool = gender === 'f' ? FIRST_F : gender === 'm' ? FIRST_M : FIRST_N;
  const free = pool.filter((n) => !used.has(n));
  return rng.pick(free.length ? free : pool);
}

/**
 * Founding families. Called once while a society is being generated, after its people exist and
 * before any couples are formed.
 */
export function assignKin(w: World, S: Sim) {
  const rng = new RNG(hashSeed(`${w.seed}/kin`));
  const people = w.roster.map((id) => w.people[id]);
  const seed = (a: Person, b: Person, tie: KinTieKind) => {
    const r: Relationship = ensureRel(S, a, b);
    const estranged = rng.chance(0.18);
    r.affinity = estranged ? -rng.int(18, 48) : rng.int(36, 76);
    r.trustAB = clamp((estranged ? 28 : 72) + rng.gauss() * 7);
    r.trustBA = clamp((estranged ? 28 : 72) + rng.gauss() * 7);
    r.interactions = rng.int(40, 70);
    r.peak = Math.max(40, r.affinity);
    r.base = Math.max(r.base, 22);
    r.metDay = -Math.min(a.age, b.age) * YEAR;
    if (estranged) {
      r.conflicts = rng.int(2, 5);
      r.lastConflictDay = -rng.int(40, 600);
    }
    linkKin(w, a, b, tie);
    const elder = tie === 'parent' ? b : tie === 'child' ? a : a.age >= b.age ? a : b;
    const younger = elder === a ? b : a;
    r.log = [
      {
        day: 0,
        text: tie === 'sibling' ? `${elder.name} and ${younger.name} are ${elder.gender === 'f' && younger.gender === 'f' ? 'sisters' : elder.gender === 'm' && younger.gender === 'm' ? 'brothers' : 'brother and sister'}${estranged ? ', and have not been on easy terms for years' : ''}.` : `${elder.name} is ${younger.name}’s ${WORDS.parent[elder.gender]}${estranged ? '; the two have long been at odds' : ''}.`,
        tone: estranged ? 'neg' : 'pos',
      },
    ];
    return estranged;
  };

  const taken = new Set<string>();
  // Parents and grown children.
  const elders = rng.shuffle(people.filter((p) => p.age >= 42));
  let families = 0;
  for (const parent of elders) {
    if (families >= scaled(5)) break;
    const kids = rng.shuffle(people.filter((c) => !taken.has(c.id) && c.id !== parent.id && parent.age - c.age >= 20 && parent.age - c.age <= 38)).slice(0, rng.chance(0.4) ? 2 : 1);
    if (!kids.length || taken.has(parent.id)) continue;
    taken.add(parent.id);
    for (const c of kids) {
      taken.add(c.id);
      rename(c, parent.last);
      const estranged = seed(c, parent, 'parent');
      if (!estranged && c.age < 27) c.home = parent.home;
      c.location = c.home;
    }
    if (kids.length === 2) seed(kids[0], kids[1], 'sibling');
    families++;
  }
  // Brothers and sisters.
  let pairs = 0;
  for (const a of rng.shuffle(people.filter((p) => !taken.has(p.id)))) {
    if (pairs >= scaled(4)) break;
    if (taken.has(a.id)) continue;
    const b = rng.shuffle(people.filter((x) => !taken.has(x.id) && x.id !== a.id && Math.abs(x.age - a.age) <= 9))[0];
    if (!b) continue;
    taken.add(a.id);
    taken.add(b.id);
    rename(b, a.last);
    seed(a, b, 'sibling');
    pairs++;
  }
  for (const p of people) if (p.kin.length) p.bio = writeBio(p);
}

/** Children already in the founding households. Called once, after couples exist. */
export function foundingChildren(w: World) {
  const rng = new RNG(hashSeed(`${w.seed}/children`));
  const done = new Set<string>();
  for (const id of w.roster) {
    const p = w.people[id];
    if (!p.married || !p.partnerId || done.has(p.id) || p.age > 50) continue;
    const q = w.people[p.partnerId];
    done.add(p.id);
    done.add(q.id);
    const n = rng.weighted([0, 1, 2], [0.25, 0.45, 0.3]);
    const oldest = Math.min(16, Math.min(p.age, q.age) - 19);
    for (let i = 0; i < n && oldest >= 2; i++) {
      const gender = rng.weighted(['f', 'm', 'n'] as const, [48, 48, 4]);
      const age = rng.int(2, oldest);
      w.minors.push({ id: w.nextId++, first: freshFirst(w, rng, gender), last: p.last, gender, bornDay: -rng.int(0, YEAR - 1), ageAtStart: age, parents: [p.id, q.id], guardian: p.id, trust: 0 });
    }
  }
}

const childWord = (m: Minor) => WORDS.child[m.gender];

/** Births. A settled, solvent marriage sometimes becomes a family. */
function births(S: Sim) {
  const { w, rng } = S;
  // A town can only feed so many.
  if (S.alive.length + w.minors.length >= scaled(58)) return;
  for (const p of S.alive) {
    if (!p.married || !p.partnerId || p.id > p.partnerId) continue;
    const q = w.people[p.partnerId];
    if (!q?.alive || p.age > 44 || q.age > 44 || p.hardship > 0 || q.hardship > 0) continue;
    const r = w.rels[relKey(p.id, q.id)];
    if (!r || r.affinity < 40 || (r.strain ?? 0) > 25 || w.day - r.bondDay < 40) continue;
    const have = w.minors.filter((m) => m.parents.includes(p.id) && m.parents.includes(q.id)).length;
    if (have >= 3 || !rng.chance(0.0032 / (1 + have))) continue;
    const gender = rng.weighted(['f', 'm', 'n'] as const, [48, 48, 4]);
    const born = p.gender !== q.gender && p.gender !== 'n' && q.gender !== 'n';
    const m: Minor = { id: w.nextId++, first: freshFirst(w, rng, gender), last: p.last, gender, bornDay: w.day, ageAtStart: born ? 0 : rng.int(1, 6), parents: [p.id, q.id], guardian: p.id, trust: 0 };
    w.minors.push(m);
    r.affinity = clamp(r.affinity + 8, -100, 100);
    for (const x of [p, q]) {
      const o = x === p ? q : p;
      mood(x, 'happiness', 12);
      mood(x, 'satisfaction', 8);
      mood(x, 'loneliness', -10);
      remember(S, x, 'shared', o, born ? `Our ${childWord(m)} ${m.first} was born.` : `We took ${m.first} into our home as our own.`, 82);
    }
    emit(S, {
      category: 'social',
      kind: 'birth',
      title: born ? 'A birth' : 'A child taken in',
      text: born ? `A ${childWord(m)}, ${m.first}, has been born to ${p.name} and ${q.name}.` : `${p.name} and ${q.name} have taken a ${minorAge(m, w.day)}-year-old, ${m.first}, into their home as their own.`,
      actors: [p.id, q.id],
      importance: 2,
      effects: `Happiness +12 for both; the household’s cost of living rises by ${Math.round(CHILD_COST * 100)}%.`,
    });
  }
}

/** Who takes a child in when the one who had the care of them is gone. */
function rehome(S: Sim, m: Minor, cause?: number) {
  const { w } = S;
  const alive = (id: string | null | undefined) => (id && w.people[id]?.alive ? w.people[id] : null);
  const parent = m.parents.map(alive).find((x) => x) ?? null;
  if (parent) {
    m.guardian = parent.id;
    return;
  }
  // Both parents gone: blood first, then whoever was closest to them.
  let best: Person | null = null;
  let score = 0;
  let why = '';
  for (const pid of m.parents) {
    const gone = w.people[pid];
    if (!gone) continue;
    for (const k of gone.kin) {
      const o = alive(k.id);
      if (!o || o.age < 20) continue;
      const r = w.rels[relKey(o.id, gone.id)];
      const s = 60 + (r?.affinity ?? 0) + (k.tie === 'parent' ? 10 : 0);
      if (s > score) {
        score = s;
        best = o;
        why = `${m.first}’s ${k.tie === 'parent' ? `grand${WORDS.parent[o.gender]}` : k.tie === 'sibling' ? (o.gender === 'f' ? 'aunt' : o.gender === 'm' ? 'uncle' : 'relation') : WORDS.sibling[o.gender]}`;
      }
    }
    for (const key in w.rels) {
      const r = w.rels[key];
      if ((r.a !== pid && r.b !== pid) || r.affinity < 62) continue;
      const o = alive(r.a === pid ? r.b : r.a);
      if (!o || o.age < 22 || o.hardship > 0) continue;
      const s = r.affinity * (0.5 + tr(o, 'empathy') * 0.5);
      if (s > score) {
        score = s;
        best = o;
        why = `a close friend of ${gone.first}’s`;
      }
    }
  }
  m.guardian = best?.id ?? null;
  const parents = m.parents.map((id) => w.people[id]?.name).filter(Boolean).join(' and ');
  if (best) {
    mood(best, 'stress', 6);
    best.reputation = clamp(best.reputation + 2);
    best.record.helped++;
    best.timeline.push({ day: w.day, text: `Took in ${m.first} ${m.last}, the orphaned ${childWord(m)} of ${parents}.`, category: 'personal', importance: 3 });
    emit(S, { category: 'social', kind: 'ward', title: 'An orphan taken in', text: `${m.first} ${m.last}, aged ${minorAge(m, w.day)}, has lost both parents. ${best.name}, ${why}, has taken the child in.`, actors: [best.id], importance: 3, effects: `${best.first}’s household grows; reputation +2.`, cause });
  } else {
    emit(S, { category: 'social', kind: 'ward', title: 'A ward of the town', text: `${m.first} ${m.last}, aged ${minorAge(m, w.day)}, has lost both parents and has no one. The Assembly has made the child a ward of ${w.name}.`, importance: 3, cause });
  }
}

/** A guardian has left the world: see to the children. */
export function orphaned(S: Sim, gone: Person, cause?: number) {
  for (const m of S.w.minors) {
    if (m.guardian === gone.id || (m.guardian === null && m.parents.includes(gone.id))) rehome(S, m, cause);
  }
}

/** A child reaches eighteen and takes their place in the town. */
function comeOfAge(S: Sim, m: Minor) {
  const { w, rng } = S;
  const parents = m.parents.map((id) => w.people[id]).filter(Boolean);
  const guardian = m.guardian ? w.people[m.guardian] : null;
  const p = createPerson(w, rng, { name: `${m.first} ${m.last}`, age: ADULT_AT, gender: m.gender, wealth: 0 });
  // Temperament owes something to both parents, and something to nobody.
  if (parents.length) {
    for (const k of TRAIT_KEYS) {
      const mid = parents.reduce((s, x) => s + x.traits[k], 0) / parents.length;
      p.traits[k] = Math.round(clamp(p.traits[k] * 0.55 + mid * 0.45, 3, 97));
    }
    p.inner = createInner(w.seed, p.id, p.traits);
  }
  p.skill = Math.round(clamp(18 + p.traits.intelligence * 0.2 + rng.gauss() * 4, 8, 60));
  p.background = parents.some((x) => x.alive) ? `Born and raised in ${w.name}` : `Orphaned young, and raised in ${w.name}`;
  p.arrivedDay = w.day;
  // A start in life: what was held in trust, and what the household can spare.
  const trust = Math.min(m.trust, w.economy.bank);
  w.economy.bank -= trust;
  p.wealth += trust;
  if (guardian?.alive) {
    const gift = Math.round(Math.min(guardian.wealth * 0.06, S.need * 12));
    guardian.wealth -= gift;
    p.wealth += gift;
  }
  p.wealthHistory = [Math.round(p.wealth)];
  S.alive.push(p);
  S.byPerson.set(p.id, []);
  assignHome(w, p);
  if (guardian?.alive) p.home = p.location = guardian.home;
  for (const par of parents) {
    const r = ensureRel(S, p, par);
    if (par.alive) {
      r.affinity = rng.int(42, 78);
      r.trustAB = clamp(74 + rng.gauss() * 6);
      r.trustBA = clamp(70 + rng.gauss() * 6);
      r.interactions = 50;
      r.peak = r.affinity;
      r.base = Math.max(r.base, 24);
    }
    r.metDay = m.bornDay;
    linkKin(w, p, par, 'parent');
    // Brothers and sisters already grown.
    for (const k of par.kin) {
      if (k.tie !== 'child' || k.id === p.id) continue;
      const sib = w.people[k.id];
      if (!sib || kinTie(p, sib.id)) continue;
      const rs = ensureRel(S, p, sib);
      if (sib.alive) {
        rs.affinity = rng.int(25, 65);
        rs.trustAB = rs.trustBA = clamp(64 + rng.gauss() * 6);
        rs.interactions = 40;
        rs.base = Math.max(rs.base, 20);
      }
      linkKin(w, p, sib, 'sibling');
    }
  }
  if (guardian?.alive && !parents.includes(guardian)) {
    const r = ensureRel(S, p, guardian);
    r.affinity = rng.int(45, 75);
    r.trustAB = clamp(76 + rng.gauss() * 5);
    r.trustBA = clamp(66 + rng.gauss() * 5);
    r.interactions = 45;
    remember(S, p, 'help', guardian, `${guardian.name} took me in when I had no one.`, 88);
  }
  p.bio = writeBio(p);
  p.goals.long = chooseLongGoal(w, rng, p);
  p.goals.short = chooseShortGoal(S, p);
  p.bio += ` Above all, ${p.first} wants to ${p.goals.long.label.charAt(0).toLowerCase()}${p.goals.long.label.slice(1)}.`;
  // The family firm makes room.
  let placed = '';
  for (const par of parents) {
    if (!par.alive || !par.job || par.job.employer === 'public') continue;
    const b = w.businesses[par.job.employer];
    if (b?.alive && b.ownerIds.includes(par.id) && b.strain < 3) {
      hire(w, b, p);
      placed = ` ${p.first} starts work at ${b.name}, the family firm.`;
      break;
    }
  }
  const living = parents.filter((x) => x.alive);
  const of = parents.length ? ` — ${childWord(m)} of ${parents.map((x) => (x.alive ? x.name : `the late ${x.name}`)).join(' and ')} —` : '';
  for (const par of living) {
    mood(par, 'satisfaction', 6);
    remember(S, par, 'achievement', p, `${p.first} came of age.`, 55);
  }
  emit(S, {
    category: 'social',
    kind: 'comingofage',
    title: 'A coming of age',
    text: `${p.name}${of} has turned ${ADULT_AT} and takes ${p.gender === 'f' ? 'her' : p.gender === 'm' ? 'his' : 'their'} place among the people of ${w.name}.${placed}${trust > S.need * 5 ? ` ${cr(trust)} held in trust has been paid over.` : ''}`,
    actors: [p.id, ...living.map((x) => x.id)],
    importance: 3,
    effects: `A new resident, raised in the town. Population ${S.alive.length}.`,
  });
}

/** Daily: births, and children reaching adulthood. */
export function runGenerations(S: Sim) {
  const { w } = S;
  births(S);
  if (!w.minors.length) return;
  const grown = w.minors.filter((m) => minorAge(m, w.day) >= ADULT_AT);
  if (!grown.length) return;
  w.minors = w.minors.filter((m) => !grown.includes(m));
  for (const m of grown) comeOfAge(S, m);
}

export interface Estate {
  /** Adults who inherit, with their share (0–1). */
  heirs: { p: Person; share: number; as: string }[];
  /** Children whose share is held in trust. */
  minors: Minor[];
  minorShare: number;
}

/**
 * Who inherits. A spouse first; then children, grown and small alike, in equal parts; then brothers
 * and sisters; then a parent; then the closest companion, if there was one; otherwise the town.
 * Must be read while the departed's relationships are intact.
 */
export function estateOf(S: Sim, gone: Person): Estate {
  const { w } = S;
  const live = (id: string) => (w.people[id]?.alive ? w.people[id] : null);
  const spouse = gone.partnerId && gone.married ? live(gone.partnerId) : null;
  if (spouse) return { heirs: [{ p: spouse, share: 1, as: spouse.gender === 'f' ? 'wife' : spouse.gender === 'm' ? 'husband' : 'spouse' }], minors: [], minorShare: 0 };
  const children = gone.kin.filter((k) => k.tie === 'child').map((k) => live(k.id)).filter((x): x is Person => !!x);
  const small = w.minors.filter((m) => m.parents.includes(gone.id));
  const n = children.length + small.length;
  if (n) return { heirs: children.map((p) => ({ p, share: 1 / n, as: WORDS.child[p.gender] })), minors: small, minorShare: small.length / n };
  const sibs = gone.kin.filter((k) => k.tie === 'sibling').map((k) => live(k.id)).filter((x): x is Person => !!x);
  if (sibs.length) return { heirs: sibs.map((p) => ({ p, share: 1 / sibs.length, as: WORDS.sibling[p.gender] })), minors: [], minorShare: 0 };
  const parent = gone.kin.filter((k) => k.tie === 'parent').map((k) => live(k.id)).find((x) => x);
  if (parent) return { heirs: [{ p: parent, share: 1, as: WORDS.parent[parent.gender] }], minors: [], minorShare: 0 };
  let heir: Person | null = gone.partnerId ? live(gone.partnerId) : null;
  let best = 60;
  if (!heir)
    for (const r of S.byPerson.get(gone.id) ?? []) {
      const o = w.people[r.a === gone.id ? r.b : r.a];
      if (o.alive && r.affinity >= best && (r.kind === 'family' || r.affinity >= 75)) {
        best = r.affinity;
        heir = o;
      }
    }
  return { heirs: heir ? [{ p: heir, share: 1, as: 'closest companion' }] : [], minors: [], minorShare: 0 };
}

/** Everyone of the same blood as `p`, living or not, with what they are to `p`. */
export function familyOf(w: World, p: Person): { o: Person; word: string }[] {
  return p.kin.map((k) => ({ o: w.people[k.id], word: w.people[k.id] ? WORDS[k.tie][w.people[k.id].gender] : '' })).filter((x) => x.o);
}
