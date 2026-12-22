/** GOD MODE: every way the observer can reach into the world. Each act is written into history. */
import { aliveBusinesses, clamp, cr, emit, makeSim, mood, type Sim } from './core';
import { PHASE_LABEL } from './data';
import { addOpportunity, arrive, epidemic, festival, fire, removePerson, scandal, setPhase } from './events';
import type { PersonSpec } from './generator';
import { becomeCouple } from './interactions';
import { holdElection, openCampaign } from './politics';
import { bump, ensureRel } from './relationships';
import type { EconomicPhase, MoodKey, Person, World } from './types';

function act<T>(w: World, f: (S: Sim) => T): T {
  const S = makeSim(w);
  const out = f(S);
  w.rngState = S.rng.s;
  w.interventions++;
  return out;
}

export function grantMoney(w: World, id: string, amount: number) {
  act(w, (S) => {
    const p = w.people[id];
    if (!p?.alive) return;
    const delta = amount < 0 ? -Math.min(p.wealth, -amount) : amount;
    p.wealth += delta;
    w.economy.supply += delta;
    mood(p, 'happiness', clamp(delta / (S.need * 4), -18, 18));
    mood(p, 'stress', clamp(-delta / (S.need * 5), -15, 15));
    emit(S, {
      category: 'divine',
      kind: delta >= 0 ? 'gift' : 'confiscation',
      title: delta >= 0 ? 'Manna' : 'A purse vanishes',
      text: delta >= 0 ? `${cr(delta)} appeared in ${p.name}’s strongbox overnight. No one can say how.` : `${cr(-delta)} vanished from ${p.name}’s savings without a trace.`,
      actors: [p.id],
      importance: 3,
      effects: `Wealth ${delta >= 0 ? '+' : '−'}${cr(Math.abs(delta))}. The money supply ${delta >= 0 ? 'grows' : 'shrinks'}; prices will follow.`,
    });
  });
}

export function stimulus(w: World, each: number) {
  act(w, (S) => {
    for (const p of S.alive) {
      p.wealth += each;
      mood(p, 'happiness', 4);
    }
    w.economy.supply += each * S.alive.length;
    emit(S, { category: 'divine', kind: 'gift', title: 'Coins from a clear sky', text: `Every resident of ${w.name} woke to find ${cr(each)} on the doorstep.`, importance: 3, effects: `Money supply +${cr(each * S.alive.length)}. Expect inflation.` });
  });
}

export function banish(w: World, id: string) {
  act(w, (S) => {
    const p = w.people[id];
    if (p?.alive) removePerson(S, p, 'removed', `${p.name} was simply gone one morning — house empty, door ajar. No explanation was ever found.`, true);
  });
}

export function summon(w: World, spec: PersonSpec): Person {
  return act(w, (S) => arrive(S, spec, true));
}

export function decreePhase(w: World, phase: EconomicPhase) {
  act(w, (S) => setPhase(S, phase, phase === 'stable' ? 0 : phase === 'collapse' ? 8 : 20, true));
}

export type Trigger = 'festival' | 'scandal' | 'election' | 'epidemic' | 'fire' | 'goldrush' | 'grant' | 'jobfair' | 'post';

export function trigger(w: World, what: Trigger, targetId?: string) {
  act(w, (S) => {
    switch (what) {
      case 'festival':
        return festival(S, 'a feast no one remembers planning', true);
      case 'scandal': {
        const p = (targetId && w.people[targetId]) || [...S.alive].sort((a, b) => b.record.secrets * 20 + b.influence - (a.record.secrets * 20 + a.influence))[0];
        if (p?.alive) scandal(S, p, true);
        return;
      }
      case 'election':
        emit(S, { category: 'divine', kind: 'election', title: 'The bells ring for a vote', text: `Without warning, ${w.name} is called to the polls.`, importance: 2 });
        openCampaign(S, true);
        return holdElection(S, true);
      case 'epidemic':
        return epidemic(S, true);
      case 'fire':
        return fire(S, true);
      case 'goldrush':
        for (let i = 0; i < 3; i++) addOpportunity(S, 'contract', true, S.need * S.rng.range(45, 80));
        return;
      case 'grant':
        return void addOpportunity(S, 'grant', true);
      case 'post':
        return void addOpportunity(S, 'post', true);
      case 'jobfair': {
        const firms = aliveBusinesses(w);
        for (const b of firms) b.openings++;
        emit(S, { category: 'divine', kind: 'opportunity', title: 'A hiring fair', text: `Every enterprise in ${w.name} has, as if on a shared whim, posted a vacancy.`, importance: 2, effects: `${firms.length} new openings.` });
      }
    }
  });
}

export function bind(w: World, aId: string, bId: string, mode: 'befriend' | 'estrange' | 'enamour') {
  act(w, (S) => {
    const a = w.people[aId];
    const b = w.people[bId];
    if (!a?.alive || !b?.alive || a === b) return;
    const r = ensureRel(S, a, b);
    if (mode === 'befriend') {
      r.affinity = Math.max(r.affinity, 55);
      bump(S, a, b, { tA: 25, tB: 25, kind: 'coop' });
      emit(S, { category: 'divine', kind: 'bind', title: 'An inexplicable warmth', text: `${a.name} and ${b.name} woke with the settled conviction that they had always been friends.`, actors: [a.id, b.id], importance: 2, effects: 'Affinity raised to +55; trust +25.' });
    } else if (mode === 'estrange') {
      r.affinity = Math.min(r.affinity, -50);
      bump(S, a, b, { tA: -30, tB: -30, kind: 'conflict' });
      emit(S, { category: 'divine', kind: 'bind', title: 'Discord sown', text: `A sudden, sourceless bitterness has come between ${a.name} and ${b.name}.`, actors: [a.id, b.id], importance: 2, effects: 'Affinity dropped to −50; trust −30.' });
    } else {
      r.affinity = Math.max(r.affinity, 45);
      r.romance = Math.max(r.romance, 70);
      if (!a.partnerId && !b.partnerId) becomeCouple(S, a, b);
      emit(S, { category: 'divine', kind: 'bind', title: 'Struck by an arrow', text: `${a.name} and ${b.name} have fallen for one another, rather suddenly.`, actors: [a.id, b.id], importance: 2 });
    }
  });
}

export interface CustomEvent {
  title: string;
  text: string;
  /** Person ids, or 'all'. */
  targets: string[] | 'all';
  mood: Partial<Record<MoodKey, number>>;
  wealth: number;
  reputation: number;
  /** Shift in trust between everyone affected. */
  trust: number;
}

export function customEvent(w: World, ev: CustomEvent) {
  act(w, (S) => {
    const targets = ev.targets === 'all' ? S.alive : ev.targets.map((id) => w.people[id]).filter((p) => p?.alive);
    const ids = new Set(targets.map((p) => p.id));
    for (const p of targets) {
      for (const k in ev.mood) mood(p, k as MoodKey, ev.mood[k as MoodKey] ?? 0);
      const delta = ev.wealth < 0 ? -Math.min(p.wealth, -ev.wealth) : ev.wealth;
      p.wealth += delta;
      w.economy.supply += delta;
      p.reputation = clamp(p.reputation + ev.reputation);
    }
    if (ev.trust)
      for (const k in w.rels) {
        const r = w.rels[k];
        if (ids.has(r.a) && ids.has(r.b)) {
          r.trustAB = clamp(r.trustAB + ev.trust);
          r.trustBA = clamp(r.trustBA + ev.trust);
          r.affinity = clamp(r.affinity + ev.trust * 0.5, -100, 100);
        }
      }
    const parts: string[] = [];
    for (const k in ev.mood) if (ev.mood[k as MoodKey]) parts.push(`${k} ${ev.mood[k as MoodKey]! > 0 ? '+' : ''}${ev.mood[k as MoodKey]}`);
    if (ev.wealth) parts.push(`wealth ${ev.wealth > 0 ? '+' : '−'}${cr(Math.abs(ev.wealth))}`);
    if (ev.reputation) parts.push(`reputation ${ev.reputation > 0 ? '+' : ''}${ev.reputation}`);
    if (ev.trust) parts.push(`mutual trust ${ev.trust > 0 ? '+' : ''}${ev.trust}`);
    emit(S, {
      category: 'divine',
      kind: 'custom',
      title: ev.title || 'An act of God',
      text: ev.text || 'Something happened that no one could explain.',
      actors: ev.targets === 'all' ? [] : targets.map((p) => p.id),
      importance: 3,
      effects: `${ev.targets === 'all' ? 'Everyone' : `${targets.length} ${targets.length === 1 ? 'person' : 'people'}`}: ${parts.join(', ') || 'no measurable effect'}.`,
    });
  });
}

export const phaseLabel = (p: string) => PHASE_LABEL[p] ?? p;
