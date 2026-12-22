/**
 * Social consequence propagation.
 *
 * When one person wrongs or helps another, the story does not reach the whole town at once. It
 * starts with the person it happened to and travels one step a day, friend to friend, for at most
 * three steps. Each listener weighs it by how far they trust the teller and how much they already
 * like the subject, so the effect weakens with every retelling. Lost trust then feeds the existing
 * rules for loans, partnerships, hiring and votes — which is how a private wrong becomes a public
 * and financial cost.
 */
import { clamp, emit, tr, type Sim } from './core';
import { ensureRel, trustOf } from './relationships';
import type { News, Person } from './types';

const MAX_HOPS = 3;
const MAX_AGE = 14;
const TELLS_PER_DAY = 2;

/** Start a story on its way. `weight` is the size of the first-hand shift in feeling. */
export function spread(S: Sim, about: Person, otherParty: Person, valence: 1 | -1, weight: number, text: string, witnesses: Person[] = []) {
  const { w } = S;
  // One story per pair and direction at a time; a repeat offence refreshes it.
  const live = w.news.find((n) => n.about === about.id && n.other === otherParty.id && n.valence === valence && w.day - n.day < MAX_AGE);
  if (live) {
    live.weight = Math.max(live.weight, weight);
    if (!live.wave.includes(otherParty.id)) live.wave.push(otherParty.id);
    return;
  }
  const first = [otherParty.id, ...witnesses.filter((x) => x.id !== about.id && x.id !== otherParty.id).map((x) => x.id)];
  w.news.push({ id: w.nextId++, day: w.day, about: about.id, other: otherParty.id, valence, weight, text, knowers: [...first], wave: first, hop: 0 });
}

/** Daily: each story moves one step outward, then old ones are retired. */
export function circulate(S: Sim) {
  const { w, rng } = S;
  if (!w.news.length) return;
  const keep: News[] = [];
  for (const n of w.news) {
    const about = w.people[n.about];
    const age = w.day - n.day;
    if (!about?.alive || age > MAX_AGE || n.hop >= MAX_HOPS || !n.wave.length) {
      announce(S, n, about);
      continue;
    }
    if (age === 0) {
      keep.push(n);
      continue;
    }
    const next: string[] = [];
    const fade = Math.pow(0.6, n.hop);
    for (const tellerId of n.wave) {
      const teller = w.people[tellerId];
      if (!teller?.alive) continue;
      // Who would they tell? Those they are close to.
      const circle = (S.byPerson.get(teller.id) ?? []).filter((r) => r.affinity >= 30).sort((x, y) => y.affinity - x.affinity);
      let told = 0;
      for (const r of circle) {
        if (told >= TELLS_PER_DAY) break;
        const listenerId = r.a === teller.id ? r.b : r.a;
        if (listenerId === n.about || n.knowers.includes(listenerId)) continue;
        const listener = w.people[listenerId];
        if (!listener.alive) continue;
        // The talkative pass things on; the discreet often do not. Bad news travels faster.
        if (!rng.chance(0.3 + tr(teller, 'extraversion') * 0.35 + (n.valence < 0 ? 0.12 : 0))) continue;
        told++;
        n.knowers.push(listenerId);
        next.push(listenerId);
        const credibility = trustOf(r, listenerId) / 100;
        const lr = ensureRel(S, listener, about);
        // People defend those they are fond of: a story against a friend is half-believed.
        const loyal = n.valence < 0 && lr.affinity > 40 ? 0.45 : 1;
        const shift = n.valence * n.weight * 0.3 * fade * credibility * loyal;
        lr.affinity = clamp(lr.affinity + shift, -100, 100);
        const dt = n.valence * n.weight * 0.36 * fade * credibility * loyal;
        if (lr.a === listenerId) lr.trustAB = clamp(lr.trustAB + dt);
        else lr.trustBA = clamp(lr.trustBA + dt);
        about.reputation = clamp(about.reputation + n.valence * 0.35 * fade);
      }
    }
    n.wave = next;
    n.hop++;
    keep.push(n);
  }
  w.news = keep.slice(-40);
}

/** When a story has run its course, record how far it got — if it got anywhere. */
function announce(S: Sim, n: News, about: Person | undefined) {
  if (n.announced || !about) return;
  n.announced = true;
  const reach = n.knowers.length - 1;
  if (reach < 6 || n.weight < 24) return;
  const o = S.w.people[n.other];
  emit(S, {
    category: 'social',
    kind: n.valence < 0 ? 'notoriety' : 'goodname',
    title: n.valence < 0 ? 'Word has got around' : 'A good name spreads',
    text: `${n.text} By now ${reach} others have heard it, friend from friend.`,
    actors: [about.id, o?.id].filter(Boolean) as string[],
    importance: n.valence < 0 && n.weight >= 30 ? 2 : 1,
    effects: n.valence < 0 ? `${about.first} is trusted less by people who were never involved.` : `${about.first} is thought better of by people who were never involved.`,
  });
}

/** How many people currently know a damaging story about someone. */
export function notoriety(S: Sim, p: Person): number {
  let n = 0;
  for (const x of S.w.news) if (x.about === p.id && x.valence < 0) n += x.knowers.length - 1;
  return n;
}
