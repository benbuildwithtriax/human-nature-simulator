/** Orchestrates one simulated day. The only entry point the UI needs for advancing time. */
import { chronicle } from './chronicle';
import { emit, makeSim, workplaceLocation, type Sim } from './core';
import { runEconomy } from './economy';
import { generateEvents, refreshOpportunities } from './events';
import { evaluateGoals } from './goals';
import { DRIVE_TEXT, witness } from './inner';
import { runGenerations } from './kin';
import { runPressure } from './pressure';
import { storytell } from './stories';
import { resolve, resolveOpportunities, settlePromises } from './interactions';
import { updateGrief } from './loss';
import { fadeMemories, reinforce } from './memory';
import { recordDay } from './metrics';
import { ACTION_LABEL, ruleMind, type ActionType, type Choice, type Mind } from './mind';
import { circulate } from './news';
import { runPolitics } from './politics';
import { updatePsychology, updateReputations } from './psychology';
import { evaluateRelationships, trustOf } from './relationships';
import type { Person, Trace, World } from './types';

/** How many days of everyday reasoning each person keeps. */
export const RECENT_TRACES = 4;

/** A choice in plain words: "confront Ben Cole", "found a business". */
export function describeChoice(w: World, t: Pick<Trace, 'action' | 'targetId'>): string {
  const [type, style] = t.action.split(':');
  const label = ACTION_LABEL[type as ActionType] ?? type;
  const who = t.targetId ? w.people[t.targetId]?.name : '';
  if (type === 'campaign') return style === 'patronage' ? 'buy goodwill for the campaign' : style === 'coalition' ? `seek ${who}’s backing for the campaign` : 'campaign in the square';
  const verb = label.charAt(0).toLowerCase() + label.slice(1);
  return who && /( to| with| in| of| against)$/.test(verb) ? `${verb} ${who}` : who ? `${verb} ${who}` : verb;
}

interface Pending {
  p: Person;
  c: Choice;
  before: { wealth: number; happiness: number; stress: number; reputation: number; affinity?: number; trusts?: number; trusted?: number };
  noteStart: number;
}

function relOf(w: World, a: string, b: string) {
  return w.rels[a < b ? `${a}|${b}` : `${b}|${a}`];
}

/** Measure what the day's action actually did, and note which private drives it gave away. */
function conclude(S: Sim, x: Pending) {
  const { w } = S;
  const { p, c, before } = x;
  const trace = c.trace;
  if (!trace) return;
  const r = c.target ? relOf(w, p.id, c.target.id) : undefined;
  const notes = (S.notes.get(p.id) ?? []).slice(x.noteStart);
  const d = (a: number, b: number) => Math.round((a - b) * 10) / 10;
  trace.outcome = {
    wealth: Math.round(p.wealth - before.wealth),
    happiness: d(p.mood.happiness, before.happiness),
    stress: d(p.mood.stress, before.stress),
    reputation: d(p.reputation, before.reputation),
    ...(r && before.affinity !== undefined ? { affinity: d(r.affinity, before.affinity), trusts: d(trustOf(r, p.id), before.trusts!), trusted: d(trustOf(r, c.target!.id), before.trusted!) } : r ? { affinity: d(r.affinity, 0) } : {}),
    notes: [...new Set(notes)].slice(0, 4),
  };
  // Acting on a memory keeps it alive.
  for (const m of c.mems) if (Math.abs(m.v) >= 0.08) reinforce(m.m, w.day);
  // A drive that visibly moved a choice leaves evidence; enough of it and the drive is plain to see.
  const significant = p.decisions[p.decisions.length - 1]?.trace === trace;
  for (const f of c.terms) {
    if (!f.d || f.v < 0.1) continue;
    const what = describeChoice(w, trace);
    if (witness(p, f.d, f.v * 2 + (significant ? 1 : 0), w.day, `chose to ${what}`)) {
      const text = `After ${p.first} chose to ${what}, it has become plain that ${p.first} ${DRIVE_TEXT[f.d][p.inner.drives[f.d] >= 50 ? 'high' : 'low']}.`;
      emit(S, { category: 'personal', kind: 'insight', title: 'A motive comes to light', text, actors: [p.id], importance: 2, effects: 'Now visible in their profile.' });
    }
  }
  p.recent.push(trace);
  if (p.recent.length > RECENT_TRACES) p.recent.shift();
}

export function runDecisions(S: Sim, mind: Mind) {
  const { w, rng } = S;
  for (const p of S.alive) {
    p.location = workplaceLocation(w, p);
    p.activity = '';
  }
  const deferred: Pending[] = [];
  for (const p of rng.shuffle([...S.alive])) {
    if (!p.alive) continue;
    const c = mind.decide(S, p);
    const r = c.target ? relOf(w, p.id, c.target.id) : undefined;
    const x: Pending = {
      p,
      c,
      before: { wealth: p.wealth, happiness: p.mood.happiness, stress: p.mood.stress, reputation: p.reputation, ...(r ? { affinity: r.affinity, trusts: trustOf(r, p.id), trusted: trustOf(r, c.target!.id) } : {}) },
      noteStart: S.notes.get(p.id)?.length ?? 0,
    };
    if (c.trace) S.traces.set(p.id, c.trace);
    resolve(S, p, c);
    // Contested opportunities are settled once everyone has acted.
    if (c.type === 'pursue') deferred.push(x);
    else conclude(S, x);
  }
  resolveOpportunities(S);
  for (const x of deferred) conclude(S, x);
  S.traces.clear();
  for (const p of S.alive) {
    if (p.activity) continue;
    p.activity = p.job ? 'At work' : 'At home';
    p.location = workplaceLocation(w, p);
  }
}

/** The phases of a day, in order. Exposed so each can be timed (scripts/profile.ts). */
export const TIMELINE_CAP = 140;

/**
 * A long life fills a timeline without limit. Once a month, anyone over the cap keeps every major
 * entry and the most recent of the rest; the oldest minor entries go.
 */
function trimTimelines(S: Sim) {
  if (S.w.day % 30) return;
  for (const p of S.alive) {
    if (p.timeline.length <= TIMELINE_CAP) continue;
    let spare = p.timeline.length - (TIMELINE_CAP - 30);
    for (const level of [1, 2] as const) {
      if (spare <= 0) break;
      p.timeline = p.timeline.filter((t, i) => !(spare > 0 && t.importance === level && i < p.timeline.length - 40 && spare--));
    }
  }
}

/** How long after someone has gone a passing acquaintance with them stays on the books. */
export const ACQUAINTANCE_LAPSE = 360;
/** How long two living people can go without meeting before a nodding acquaintance is forgotten. */
export const NODDING_LAPSE = 150;

/**
 * Nobody in a town of a hundred keeps up with everyone. Once a month, ties that never amounted to
 * anything lapse: between the living, a nodding acquaintance that has gone a season and more
 * without a meeting; with the departed, anything slight once they are three years gone.
 *
 * What is kept for good: kinship, courtships and marriages, mentorships, business partners, anyone
 * betrayed or with a line of history between them, and any tie with real warmth or ill will in it.
 * Memories and griefs are held by people, not by these records, and are untouched. Two who meet
 * again after a tie has lapsed simply begin as strangers do.
 */
function lapseOldAcquaintances(S: Sim) {
  const { w } = S;
  if (w.day % 30 !== 7) return;
  for (const k in w.rels) {
    const r = w.rels[k];
    if (r.kin || r.bond !== 'none' || r.betrayals || r.mentorId || r.businessId || r.log?.length || r.affair) continue;
    const a = w.people[r.a];
    const b = w.people[r.b];
    const gone = !a.alive ? a : !b.alive ? b : null;
    if (gone) {
      if (gone.departedDay === undefined || w.day - gone.departedDay < ACQUAINTANCE_LAPSE) continue;
      if (Math.abs(r.affinity) >= 25 || r.romance >= 20) continue;
    } else {
      if (r.kind !== 'acquaintance' || w.day - r.lastDay < NODDING_LAPSE) continue;
      if (Math.abs(r.affinity) >= 12 || r.romance >= 8 || r.interactions > 10 || r.conflicts > 1) continue;
      // Those who work under the same roof go on knowing each other.
      if (a.job && b.job && a.job.employer === b.job.employer) continue;
    }
    delete w.rels[k];
  }
}

export const PHASES: [string, (S: Sim, mind: Mind) => void][] = [
  ['grief', (S) => updateGrief(S)], //                 what is being carried
  ['psychology', (S) => updatePsychology(S)], //       1  psychological conditions
  ['goals', (S) => evaluateGoals(S)], //               2  personal ambitions
  ['opportunities', (S) => refreshOpportunities(S)], // 3 available opportunities
  ['relationships', (S) => evaluateRelationships(S)], // 4 existing relationships
  ['decisions', (S, mind) => runDecisions(S, mind)], // 5–6, 9  interactions, decisions, relationship strengths
  ['promises', (S) => settlePromises(S)],
  ['economy', (S) => runEconomy(S)], //                7  financial circumstances
  ['pressure', (S) => runPressure(S)], //              trouble carried home, and to work
  ['reputation', (S) => updateReputations(S)], //      8  reputations
  ['politics', (S) => runPolitics(S)],
  ['events', (S) => generateEvents(S)], //             10 meaningful events
  ['generations', (S) => runGenerations(S)], //        births, and children coming of age
  ['news', (S) => circulate(S)], //                    word travels one step
  ['memory', (S) => fadeMemories(S)],
  ['chronicle', (S) => chronicle(S)], //               what history will keep
  ['stories', (S) => storytell(S)], //                 the threads the town is living through
  ['record', (S) => (recordDay(S), trimTimelines(S), lapseOldAcquaintances(S))], // 11 the record
];

export function stepDay(w: World, mind: Mind = ruleMind) {
  w.day++;
  const S = makeSim(w);
  for (const [, run] of PHASES) run(S, mind);
  w.rngState = S.rng.s;
}

export function stepDays(w: World, n: number, mind: Mind = ruleMind) {
  for (let i = 0; i < n; i++) stepDay(w, mind);
}
