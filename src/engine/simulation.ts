/** Orchestrates one simulated day. The only entry point the UI needs for advancing time. */
import { makeSim, workplaceLocation, type Sim } from './core';
import { runEconomy } from './economy';
import { generateEvents, refreshOpportunities } from './events';
import { evaluateGoals } from './goals';
import { resolve, resolveOpportunities, settlePromises } from './interactions';
import { recordDay } from './metrics';
import { ruleMind, type Mind } from './mind';
import { runPolitics } from './politics';
import { updatePsychology, updateReputations } from './psychology';
import { evaluateRelationships } from './relationships';
import type { World } from './types';

function runDecisions(S: Sim, mind: Mind) {
  const { w, rng } = S;
  for (const p of S.alive) {
    p.location = workplaceLocation(w, p);
    p.activity = '';
  }
  for (const p of rng.shuffle([...S.alive])) {
    if (!p.alive) continue;
    resolve(S, p, mind.decide(S, p));
  }
  resolveOpportunities(S);
  for (const p of S.alive) {
    if (p.activity) continue;
    p.activity = p.job ? 'At work' : 'At home';
    p.location = workplaceLocation(w, p);
  }
}

export function stepDay(w: World, mind: Mind = ruleMind) {
  w.day++;
  const S = makeSim(w);
  updatePsychology(S); //        1  psychological conditions
  evaluateGoals(S); //           2  personal ambitions
  refreshOpportunities(S); //    3  available opportunities
  evaluateRelationships(S); //   4  existing relationships
  runDecisions(S, mind); //      5–6, 9  interactions, decisions, relationship strengths
  settlePromises(S);
  runEconomy(S); //              7  financial circumstances
  updateReputations(S); //       8  reputations
  runPolitics(S);
  generateEvents(S); //          10 meaningful events
  recordDay(S); //               11 the record
  w.rngState = S.rng.s;
}

export function stepDays(w: World, n: number, mind: Mind = ruleMind) {
  for (let i = 0; i < n; i++) stepDay(w, mind);
}
