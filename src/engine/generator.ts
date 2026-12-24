import { BASE_NEED, clamp, makeSim, totalMoney, tr, FOUNDERS, TOWN_SCALE, scaled } from './core';
import { BACKGROUNDS, BUSINESS_NAMES, FIRST_F, FIRST_M, FIRST_N, LAST, LOCATIONS, MOTTOS, OCCUPATIONS, PUBLIC_TITLES, TEMPERAMENTS, TOWN_A, TOWN_B, TRAIT_PHRASES, type OccupationDef } from './data';
import { chooseLongGoal, chooseShortGoal } from './goals';
import { ensureRel } from './relationships';
import { createInner } from './inner';
import { assignKin, foundingChildren, kinTie } from './kin';
import { RNG, hashSeed } from './rng';
import { TRAIT_KEYS, type Business, type Person, type Sector, type TraitKey, type Traits, type World } from './types';

export const WORLD_VERSION = 6;

export function wageFor(skill: number, grade: number): number {
  return BASE_NEED * (0.92 + skill * 0.009) * (1 + 0.12 * (grade - 1));
}

export interface PersonSpec {
  name?: string;
  age?: number;
  occupation?: string;
  temperament?: string;
  wealth?: number;
  gender?: 'f' | 'm' | 'n';
  /** Fix particular traits (0–100); the rest are drawn as usual. */
  traits?: Partial<Traits>;
}

export function writeBio(p: Person): string {
  const ranked = [...TRAIT_KEYS].sort((a, b) => Math.abs(p.traits[b] - 50) - Math.abs(p.traits[a] - 50));
  const ph = (k: TraitKey) => TRAIT_PHRASES[k][p.traits[k] >= 50 ? 0 : 1];
  const article = /^[AEIOU]/.test(p.occupation) ? 'an' : 'a';
  return `${p.background}. ${p.first} is ${ph(ranked[0])} and ${ph(ranked[1])} — and, those who know them would add, ${ph(ranked[2])}. At ${p.age}, ${p.first} is ${article} ${p.occupation.toLowerCase()} by trade.`;
}

export function createPerson(w: World, rng: RNG, spec: PersonSpec = {}): Person {
  const taken = new Set(w.roster.map((id) => w.people[id].name));
  const gender = spec.gender ?? rng.weighted(['f', 'm', 'n'] as const, [47, 47, 6]);
  let first = '';
  let last = '';
  let name = spec.name?.trim() ?? '';
  if (name) {
    const parts = name.split(/\s+/);
    first = parts[0];
    last = parts.slice(1).join(' ') || rng.pick(LAST);
    name = `${first} ${last}`;
  } else {
    // Everyone gets a first name and a surname that nobody else in the town has ever carried.
    const everyone = w.roster.map((id) => w.people[id]);
    const firsts = new Set(everyone.map((p) => p.first));
    const lasts = new Set(everyone.map((p) => p.last));
    const pool = gender === 'f' ? FIRST_F : gender === 'm' ? FIRST_M : FIRST_N;
    const freeFirst = pool.filter((n) => !firsts.has(n));
    const freeLast = LAST.filter((n) => !lasts.has(n));
    // A very old town can run out of fresh names; only then may one be reused.
    let tries = 0;
    do {
      first = rng.pick(freeFirst.length ? freeFirst : pool);
      last = rng.pick(freeLast.length ? freeLast : LAST);
      name = `${first} ${last}`;
    } while (taken.has(name) && ++tries < 200);
  }

  const temperament = TEMPERAMENTS.find((t) => t.name === spec.temperament) ?? rng.pick(TEMPERAMENTS);
  const traits = {} as Traits;
  for (const k of TRAIT_KEYS) {
    traits[k] = Math.round(clamp(50 + rng.gauss() * 15 + (temperament.bias[k] ?? 0), 3, 97));
  }
  if (spec.traits) for (const k of TRAIT_KEYS) if (spec.traits[k] !== undefined) traits[k] = Math.round(clamp(spec.traits[k]!, 3, 97));
  const age = spec.age ?? Math.round(clamp(19 + Math.abs(rng.gauss()) * 16 + rng.range(0, 12), 19, 74));
  const occ: OccupationDef = OCCUPATIONS.find((o) => o.title === spec.occupation) ?? rng.pick(OCCUPATIONS);
  const skill = Math.round(clamp(22 + Math.min(age, 55) * 0.42 + traits.intelligence * 0.25 + traits.conscientiousness * 0.14 + occ.tier + rng.gauss() * 7, 8, 95));
  const wealth = spec.wealth ?? Math.round(clamp(Math.exp(rng.gauss() * 0.65) * 620 + age * 7 + occ.tier * 22, 70, 5200));

  const attracted: ('f' | 'm' | 'n')[] = rng.chance(0.86) ? (gender === 'f' ? ['m'] : gender === 'm' ? ['f'] : ['f', 'm', 'n']) : rng.chance(0.5) ? [gender] : ['f', 'm', 'n'];

  const id = `p${w.nextId++}`;
  const p: Person = {
    id,
    name,
    first,
    last,
    gender,
    attracted,
    age,
    occupation: occ.title,
    sector: occ.sector,
    temperament: temperament.name,
    background: rng.pick(BACKGROUNDS),
    bio: '',
    traits,
    mood: {
      happiness: Math.round(clamp(55 + rng.gauss() * 8 - (traits.neuroticism - 50) * 0.2)),
      stress: Math.round(clamp(35 + rng.gauss() * 8 + (traits.neuroticism - 50) * 0.3)),
      confidence: Math.round(clamp(50 + rng.gauss() * 8 + (traits.assertiveness - 50) * 0.25)),
      loneliness: Math.round(clamp(40 + rng.gauss() * 10)),
      satisfaction: Math.round(clamp(50 + rng.gauss() * 8)),
      motivation: Math.round(clamp(52 + rng.gauss() * 8 + (traits.ambition - 50) * 0.25)),
    },
    skill,
    wealth,
    income: 0,
    job: null,
    office: null,
    influence: 30,
    reputation: Math.round(clamp(50 + rng.gauss() * 6 + (traits.honesty - 50) * 0.08)),
    goals: { short: null as never, long: null as never },
    home: 'amberhill',
    location: 'amberhill',
    activity: 'Settling in',
    partnerId: null,
    married: false,
    alive: true,
    arrivedDay: w.day,
    hardship: 0,
    earnedToday: 0,
    timeline: [],
    decisions: [],
    interactions: [],
    record: { helped: 0, betrayals: 0, promisesKept: 0, promisesBroken: 0, conflicts: 0, secrets: 0, hardshipDays: 0, daysUnemployed: 0, wins: 0, losses: 0 },
    wealthHistory: [wealth],
    happinessHistory: [],
    hue: rng.int(0, 359),
    sigil: rng.int(0, 1e6),
    memories: [],
    inner: createInner(w.seed, id, traits),
    griefs: [],
    recent: [],
    kin: [],
    form: Math.round(clamp(58 + (traits.conscientiousness - 50) * 0.3 + rng.gauss() * 5, 20, 95)),
  };
  p.bio = writeBio(p);
  w.people[id] = p;
  w.roster.push(id);
  return p;
}

export function assignHome(w: World, p: Person) {
  const need = BASE_NEED * w.economy.priceIndex;
  p.home = p.wealth > need * 110 ? 'oldgate' : p.wealth > need * 32 ? 'amberhill' : 'lowmarket';
  p.location = p.home;
}

export function createBusiness(w: World, rng: RNG, sector: Sector, owners: Person[], cash: number): Business {
  const taken = new Set(Object.values(w.businesses).map((b) => b.name));
  const options = BUSINESS_NAMES[sector] ?? BUSINESS_NAMES.goods;
  const flat = options.flatMap((o) => o.names.map((n) => ({ kind: o.kind, name: n }))).filter((o) => !taken.has(o.name));
  let pick: { kind: string; name: string };
  if (flat.length) pick = rng.pick(flat);
  else {
    const kind = rng.pick(options).kind;
    let name = owners.length > 1 ? `${owners[0].last} & ${owners[1].last} ${kind}` : `${owners[0].last}’s ${kind}`;
    let n = 2;
    while (taken.has(name)) name = `${owners[0].last}’s ${kind} No. ${n++}`;
    pick = { kind, name };
  }
  const usedSlots = new Set(Object.values(w.businesses).filter((b) => b.alive).map((b) => b.slot));
  let slot = 0;
  while (usedSlots.has(slot)) slot++;
  const b: Business = {
    id: `b${w.nextId++}`,
    name: pick.name,
    sector,
    kind: pick.kind,
    ownerIds: owners.map((o) => o.id),
    employeeIds: [],
    cash,
    quality: clamp(40 + owners[0].skill * 0.3 + rng.gauss() * 6),
    revenue: 0,
    profit: 0,
    openings: 0,
    strain: 0,
    boost: 1,
    boostUntil: 0,
    foundedDay: w.day,
    alive: true,
    slot,
  };
  w.businesses[b.id] = b;
  for (const o of owners) {
    // Leave any previous post.
    if (o.job && o.job.employer !== 'public') {
      const old = w.businesses[o.job.employer];
      if (old) old.employeeIds = old.employeeIds.filter((x) => x !== o.id);
    }
    o.job = { employer: b.id, title: `Proprietor, ${b.name}`, wage: 0, grade: 1, since: w.day };
  }
  return b;
}

export function hire(w: World, b: Business, p: Person) {
  b.employeeIds.push(p.id);
  p.job = { employer: b.id, title: `${p.sector === b.sector ? p.occupation : 'Assistant'} at ${b.name}`, wage: wageFor(p.skill, 1), grade: 1, since: w.day };
  p.record.daysUnemployed = 0;
}

export function hirePublic(w: World, p: Person) {
  p.job = { employer: 'public', title: PUBLIC_TITLES[p.sector] ?? 'Clerk of the Assembly', wage: wageFor(p.skill, 1), grade: 1, since: w.day };
  p.record.daysUnemployed = 0;
}

export function createWorld(seed: string): World {
  const rng = new RNG(hashSeed(seed));
  const w: World = {
    version: WORLD_VERSION,
    seed,
    rngState: 0,
    name: rng.pick(TOWN_A) + rng.pick(TOWN_B),
    motto: rng.pick(MOTTOS),
    day: 0,
    nextId: 1,
    people: {},
    roster: [],
    rels: {},
    businesses: {},
    locations: LOCATIONS,
    economy: {
      phase: 'stable',
      phaseSince: 0,
      phaseDaysLeft: 0,
      priceIndex: 1,
      wageIndex: 1,
      treasury: 9000 * TOWN_SCALE,
      bank: 14000 * TOWN_SCALE,
      supply: 0,
      baseSupply: 0,
      lastSpending: 0,
      austerity: false,
    },
    politics: {
      leaderId: null,
      leaderSince: 0,
      nextElectionDay: 30,
      campaignOpen: false,
      candidates: [],
      taxRate: 0.15,
      welfareRate: 0.6,
      pledge: 'order',
      approval: 55,
      terms: [],
      graft: 0,
    },
    promises: [],
    opportunities: [],
    events: [],
    history: [],
    lastFestivalDay: 0,
    interventions: 0,
    news: [],
    circles: [],
    chronicle: [],
    marks: { day: 0 },
    minors: [],
    stories: [],
  };

  // --- The founders ------------------------------------------------------
  const occs = rng.shuffle([...OCCUPATIONS]);
  for (let i = 0; i < FOUNDERS; i++) {
    createPerson(w, rng, { occupation: (i < occs.length ? occs[i] : rng.pick(OCCUPATIONS)).title });
  }
  const people = w.roster.map((id) => w.people[id]);

  // --- Enterprises -------------------------------------------------------
  const trades: Sector[] = ['food', 'hospitality', 'goods', 'craft', 'finance', 'press', 'health', 'farm', 'food'];
  const sectors: Sector[] = Array.from({ length: scaled(trades.length) }, (_, i) => trades[i % trades.length]);
  const drive = (p: Person) => p.traits.ambition + p.traits.conscientiousness * 0.6 + p.traits.riskTolerance * 0.4 + p.age * 0.4;
  for (const sector of sectors) {
    const free = people.filter((p) => !p.job);
    const pool = free.filter((p) => p.sector === sector);
    const owner = (pool.length ? pool : free).sort((a, b) => drive(b) - drive(a))[0];
    owner.wealth += rng.int(700, 1600);
    owner.skill = clamp(owner.skill + 8);
    const b = createBusiness(w, rng, sector, [owner], rng.int(2200, 3600));
    b.foundedDay = -rng.int(200, 3000);
  }
  const businesses = Object.values(w.businesses);
  // Staff them: same-sector people first, then whoever needs work.
  for (const b of businesses) {
    for (const p of people.filter((x) => !x.job && x.sector === b.sector).slice(0, 2)) hire(w, b, p);
  }
  const civicSectors: Sector[] = ['education', 'civic', 'health', 'arts'];
  let publicPosts = 0;
  for (const p of rng.shuffle(people.filter((x) => !x.job && civicSectors.includes(x.sector)))) {
    if (publicPosts >= scaled(7)) break;
    hirePublic(w, p);
    publicPosts++;
  }
  const leaveIdle = scaled(4);
  const rest = rng.shuffle(people.filter((x) => !x.job));
  for (let i = 0; i < rest.length - leaveIdle; i++) {
    const b = businesses.slice().sort((x, y) => x.employeeIds.length - y.employeeIds.length)[0];
    hire(w, b, rest[i]);
  }
  for (const p of people) {
    if (!p.job) p.wealth = Math.min(p.wealth, rng.int(120, 420));
    assignHome(w, p);
  }

  // --- A society already in motion ---------------------------------------
  const S = makeSim(w);
  S.rng = rng;
  const seedRel = (a: Person, b: Person, aff: number, trust: number, n: number) => {
    const r = ensureRel(S, a, b);
    r.affinity = aff;
    r.trustAB = clamp(trust + rng.gauss() * 5);
    r.trustBA = clamp(trust + rng.gauss() * 5);
    r.interactions = n;
    r.peak = Math.max(0, aff);
    r.base = Math.round(r.base * 0.5 + aff * 0.25);
    r.metDay = -rng.int(100, 2000);
    return r;
  };
  for (const b of businesses) {
    const staff = [...b.ownerIds, ...b.employeeIds].map((id) => w.people[id]);
    for (let i = 0; i < staff.length; i++)
      for (let j = i + 1; j < staff.length; j++) seedRel(staff[i], staff[j], rng.int(-6, 34), rng.int(42, 62), rng.int(4, 14));
  }
  // Founding families, before anyone is paired off.
  assignKin(w, S);
  const unpaired = () => rng.shuffle(people.filter((p) => !p.partnerId));
  const compatible = (a: Person, b: Person) => !kinTie(a, b.id) && a.attracted.includes(b.gender) && b.attracted.includes(a.gender) && Math.abs(a.age - b.age) <= 12;
  let couples = 0;
  for (const a of unpaired()) {
    if (couples >= scaled(5) || a.partnerId) continue;
    const b = unpaired().find((x) => x.id !== a.id && compatible(a, x));
    if (!b) continue;
    const married = couples < scaled(3);
    const r = seedRel(a, b, rng.int(55, 85), rng.int(66, 84), rng.int(30, 60));
    r.romance = rng.int(72, 95);
    r.bond = married ? 'married' : 'dating';
    r.bondDay = -rng.int(20, 900);
    a.partnerId = b.id;
    b.partnerId = a.id;
    a.married = b.married = married;
    if (married) b.home = a.home;
    couples++;
  }
  const pair = () => {
    const [a, b] = rng.sample(people, 2);
    return w.rels[a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`] ? null : ([a, b] as const);
  };
  for (let i = 0; i < scaled(14); i++) {
    const pr = pair();
    if (pr) seedRel(pr[0], pr[1], rng.int(38, 68), rng.int(60, 80), rng.int(12, 40));
  }
  for (let i = 0; i < scaled(5); i++) {
    const pr = pair();
    if (pr) {
      const r = seedRel(pr[0], pr[1], -rng.int(28, 52), rng.int(18, 36), rng.int(6, 20));
      r.conflicts = rng.int(1, 4);
      r.lastConflictDay = -rng.int(5, 60);
    }
  }
  for (let i = 0; i < scaled(16); i++) {
    const pr = pair();
    if (pr) seedRel(pr[0], pr[1], rng.int(4, 26), rng.int(40, 58), rng.int(2, 8));
  }
  const elders = people.filter((p) => p.age > 42 && p.skill > 62);
  for (const m of rng.sample(elders, Math.min(elders.length, scaled(3)))) {
    const y = people.filter((p) => p.age < m.age - 12 && p.sector === m.sector && p.id !== m.id)[0] ?? people.filter((p) => p.age < m.age - 14 && p.id !== m.id)[0];
    if (!y) continue;
    const r = seedRel(m, y, rng.int(30, 52), rng.int(60, 76), rng.int(10, 30));
    r.mentorId = m.id;
  }
  for (const key in w.rels) {
    const r = w.rels[key];
    r.kind = r.bond !== 'none' ? 'romantic' : r.affinity <= -22 ? 'rivalry' : r.kin ? 'kin' : r.mentorId ? 'mentorship' : r.affinity >= 30 ? 'friendship' : 'acquaintance';
  }
  foundingChildren(w);

  // --- Founding Steward --------------------------------------------------
  const standing = (p: Person) => p.reputation + tr(p, 'assertiveness') * 30 + tr(p, 'extraversion') * 20 + Math.min(p.age, 60) * 0.5;
  const steward = [...people].sort((a, b) => standing(b) - standing(a))[0];
  steward.office = 'Steward';
  steward.reputation = clamp(steward.reputation + 6);
  w.politics.leaderId = steward.id;
  w.politics.pledge = steward.traits.empathy > 60 ? 'welfare' : steward.traits.ambition > 62 ? 'growth' : 'order';
  w.politics.terms.push({ leaderId: steward.id, from: 0, pledge: w.politics.pledge });

  for (const p of people) {
    p.goals.long = chooseLongGoal(w, rng, p);
    p.goals.short = chooseShortGoal(S, p);
    p.bio += ` Above all, ${p.first} wants to ${p.goals.long.label.charAt(0).toLowerCase()}${p.goals.long.label.slice(1)}.`;
    const family = p.kin.map((k) => `${k.tie === 'parent' ? 'child' : k.tie === 'child' ? 'parent' : 'sibling'} of ${w.people[k.id].name}`).join(', ');
    p.timeline.push({ day: 0, text: `Recorded in the first census of ${w.name}, aged ${p.age}${family ? ` — ${family}` : ''}.`, category: 'personal', importance: 2 });
  }
  steward.timeline.push({ day: 0, text: `Serving as founding Steward of ${w.name}.`, category: 'political', importance: 3 });

  w.economy.supply = totalMoney(w);
  w.economy.baseSupply = w.economy.supply;
  w.events.push({
    id: w.nextId++,
    day: 0,
    category: 'social',
    kind: 'founding',
    title: `The census of ${w.name}`,
    text: `${people.length} souls${w.minors.length ? `, ${w.minors.length} children` : ''}, ${businesses.length} enterprises and one Steward — ${steward.name}. The record begins.`,
    actors: [steward.id],
    importance: 3,
  });
  w.rngState = rng.s;
  return w;
}
