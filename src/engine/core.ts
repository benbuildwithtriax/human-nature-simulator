import { RNG } from './rng';
import type { Business, EventCategory, MoodKey, Person, Relationship, SimEvent, Trace, TraitKey, World } from './types';

export const BASE_NEED = 16;
/** How many adults a new society is founded with. Everything that is "per town" is sized from this. */
export const FOUNDERS = 100;
/** Size relative to the forty-person towns the rates were first tuned on. */
export const TOWN_SCALE = FOUNDERS / 40;
/** A count tuned for forty people, restated for a town of this size. */
export const scaled = (n: number) => Math.max(1, Math.round(n * TOWN_SCALE));
export const YEAR = 120;
export const SEASON = 30;
export const STARTUP_COST = 2200;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

export const clamp = (v: number, lo = 0, hi = 100) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Trait as 0–1. */
export const tr = (p: Person, k: TraitKey) => p.traits[k] / 100;

/** Per-step working context. Rebuilt each simulated day; never persisted. */
export interface Sim {
  w: World;
  rng: RNG;
  alive: Person[];
  byPerson: Map<string, Relationship[]>;
  /** Today's nominal cost of living. */
  need: number;
  /** Opportunity id → people pursuing it today. */
  contenders: Map<number, Person[]>;
  /** Enterprises trading at the start of the day (for reading the market; resolvers re-check). */
  firms: Business[];
  /** Today's reasoning, by person — attached to any decision they record while acting on it. */
  traces: Map<string, Trace>;
  /** Titles of today's events, by person involved — becomes the 'what followed' of a trace. */
  notes: Map<string, string[]>;
}

export function alivePeople(w: World): Person[] {
  const out: Person[] = [];
  for (const id of w.roster) {
    const p = w.people[id];
    if (p.alive) out.push(p);
  }
  return out;
}

export function makeSim(w: World): Sim {
  const alive = alivePeople(w);
  const byPerson = new Map<string, Relationship[]>();
  for (const p of alive) byPerson.set(p.id, []);
  for (const key in w.rels) {
    const r = w.rels[key];
    const la = byPerson.get(r.a);
    const lb = byPerson.get(r.b);
    if (la && lb) {
      la.push(r);
      lb.push(r);
    }
  }
  return { w, rng: new RNG(w.rngState), alive, byPerson, need: BASE_NEED * w.economy.priceIndex, contenders: new Map(), firms: aliveBusinesses(w), traces: new Map(), notes: new Map() };
}

export function dateLabel(day: number): string {
  const year = Math.floor(day / YEAR) + 1;
  const season = SEASONS[Math.floor((day % YEAR) / SEASON)];
  return `${season}, Year ${year}`;
}

export function cr(n: number): string {
  return `${Math.round(n).toLocaleString('en-GB')} cr`;
}

export function mood(p: Person, k: MoodKey, d: number) {
  p.mood[k] = clamp(p.mood[k] + d);
}

const MAX_EVENTS = 2000;

/** Events between two people that belong in the history of that pair. */
const PAIR_KINDS: Record<string, 'pos' | 'neg' | 'neu'> = {
  friendship: 'pos', family: 'pos', courtship: 'pos', marriage: 'pos', reconciliation: 'pos', loan: 'pos', repaid: 'pos', gift: 'pos', partnership: 'pos', mentorship: 'pos', deal: 'pos', hired: 'pos', help: 'pos', stoodby: 'pos', kinship: 'pos',
  rivalry: 'neg', hostility: 'neg', distrust: 'neg', separation: 'neg', breakup: 'neg', betrayal: 'neg', default: 'neg', dissolution: 'neg', heartbreak: 'neg', rumour: 'neg', scheme: 'neg', poaching: 'neg', layoff: 'neg', dismissal: 'neg', quarrel: 'neg', affair: 'neg', jealousy: 'neg', inheritance: 'neg', dispute: 'neg',
  drift: 'neu', bind: 'neu', succession: 'neu',
};
export const PAIR_LOG_CAP = 14;

/** The most recent event of one of the given kinds that involved this person, within a window. */
export function recentEvent(w: World, personId: string, kinds: string[], within: number): SimEvent | undefined {
  for (let i = w.events.length - 1; i >= 0; i--) {
    const e = w.events[i];
    if (w.day - e.day > within) return undefined;
    if (kinds.includes(e.kind) && e.actors.includes(personId)) return e;
  }
  return undefined;
}

/** The most recent event of a kind, whoever it involved. */
export function recentKind(w: World, kinds: string[], within: number): SimEvent | undefined {
  for (let i = w.events.length - 1; i >= 0; i--) {
    const e = w.events[i];
    if (w.day - e.day > within) return undefined;
    if (kinds.includes(e.kind)) return e;
  }
  return undefined;
}

export function emit(
  S: Sim,
  e: { category: EventCategory; kind: string; title: string; text: string; actors?: string[]; importance: 1 | 2 | 3; effects?: string; cause?: number },
): SimEvent {
  const w = S.w;
  const ev: SimEvent = {
    id: w.nextId++,
    day: w.day,
    category: e.category,
    kind: e.kind,
    title: e.title,
    text: e.text,
    actors: e.actors ?? [],
    importance: e.importance,
    effects: e.effects,
  };
  if (e.cause !== undefined) ev.cause = e.cause;
  w.events.push(ev);
  // What passes between two people is kept in the history of that pair.
  const tone = PAIR_KINDS[ev.kind];
  if (tone && ev.actors.length >= 2 && ev.category !== 'political') {
    const [a, b] = ev.actors;
    const r = w.rels[a < b ? `${a}|${b}` : `${b}|${a}`];
    if (r) {
      const log = (r.log ??= []);
      log.push({ day: w.day, text: ev.text, tone: ev.kind === 'dispute' && ev.title === 'A frank exchange' ? 'pos' : tone });
      if (log.length > PAIR_LOG_CAP) log.splice(1, 1); // the first meeting of minds is always kept
    }
  }
  if (w.events.length > MAX_EVENTS) {
    // Drop the oldest routine entries first; major history is kept.
    const cut = w.events.length - MAX_EVENTS + 200;
    let dropped = 0;
    w.events = w.events.filter((x, i) => {
      if (dropped < cut && x.importance === 1 && i < w.events.length - 300) {
        dropped++;
        return false;
      }
      return true;
    });
    if (w.events.length > MAX_EVENTS) w.events.splice(0, w.events.length - MAX_EVENTS);
  }
  for (const id of ev.actors) {
    const list = S.notes.get(id);
    if (list) list.push(ev.title);
    else S.notes.set(id, [ev.title]);
  }
  if (ev.importance >= 2) {
    for (const id of ev.actors) {
      const p = w.people[id];
      if (!p) continue;
      p.timeline.push({ day: w.day, text: ev.text, category: ev.category, importance: ev.importance });
      if (p.timeline.length > 140) {
        const i = p.timeline.findIndex((t) => t.importance < 3);
        p.timeline.splice(i >= 0 ? i : 0, 1);
      }
    }
  }
  return ev;
}

/** How many of a person's most recent significant decisions keep their full reasoning. */
export const TRACED_DECISIONS = 10;

export function recordDecision(S: Sim, p: Person, text: string, drivers: string[]) {
  // A decision recorded while carrying out today's choice keeps the reasoning behind that choice.
  const trace = S.traces.get(p.id);
  p.decisions.push(trace ? { day: S.w.day, text, drivers, trace } : { day: S.w.day, text, drivers });
  if (p.decisions.length > 60) p.decisions.shift();
  const old = p.decisions.length - 1 - TRACED_DECISIONS;
  if (old >= 0 && p.decisions[old].trace) delete p.decisions[old].trace;
}

export function logInteraction(S: Sim, a: Person, b: Person, textA: string, textB: string, tone: 'pos' | 'neg' | 'neu') {
  a.interactions.push({ day: S.w.day, withId: b.id, text: textA, tone });
  b.interactions.push({ day: S.w.day, withId: a.id, text: textB, tone });
  if (a.interactions.length > 40) a.interactions.shift();
  if (b.interactions.length > 40) b.interactions.shift();
}

export function businessOf(w: World, p: Person): Business | null {
  if (!p.job || p.job.employer === 'public') return null;
  const b = w.businesses[p.job.employer];
  return b && b.alive ? b : null;
}

export function ownsBusiness(w: World, p: Person): Business | null {
  const b = businessOf(w, p);
  return b && b.ownerIds.includes(p.id) ? b : null;
}

export function aliveBusinesses(w: World): Business[] {
  return Object.values(w.businesses).filter((b) => b.alive);
}

export function workplaceLocation(w: World, p: Person): string {
  if (!p.job) return p.home;
  if (p.job.employer === 'public') {
    if (p.sector === 'education' || p.sector === 'arts') return 'athenaeum';
    if (p.sector === 'health') return 'clinic';
    if (p.sector === 'finance') return 'bank';
    if (p.sector === 'farm') return 'park';
    return 'assembly';
  }
  return p.job.employer;
}

export function totalMoney(w: World): number {
  let t = w.economy.treasury + w.economy.bank;
  for (const id of w.roster) if (w.people[id].alive) t += w.people[id].wealth;
  for (const id in w.businesses) if (w.businesses[id].alive) t += w.businesses[id].cash;
  return t;
}

export const firstName = (p: Person) => p.first;

/** Skill follows a learning curve: the more you know, the harder the next step. */
export function learn(p: Person, amount: number) {
  // How far a person can go depends on their application and their wits.
  const ceiling = 52 + p.traits.conscientiousness * 0.32 + p.traits.intelligence * 0.2;
  p.skill = clamp(p.skill + amount * 1.6 * Math.max(0, 1 - p.skill / ceiling), 0, 99);
}

/** Remove a person from whatever post they hold (not for proprietors — see closeBusiness). */
export function leaveJob(w: World, p: Person) {
  if (p.job && p.job.employer !== 'public') {
    const b = w.businesses[p.job.employer];
    if (b) b.employeeIds = b.employeeIds.filter((x) => x !== p.id);
  }
  p.job = null;
}

/** 0–1 measure of how naturally two temperaments fit together. */
export function compat(a: Person, b: Person): number {
  const d = (k: TraitKey) => 1 - Math.abs(a.traits[k] - b.traits[k]) / 100;
  const raw = 0.3 * d('openness') + 0.25 * d('honesty') + 0.2 * d('extraversion') + 0.15 * d('conscientiousness') + 0.1 * ((a.traits.agreeableness + b.traits.agreeableness) / 200);
  return clamp((raw - 0.5) / 0.4, 0, 1);
}
