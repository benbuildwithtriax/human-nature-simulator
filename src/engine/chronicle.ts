/**
 * The Society Chronicle: what a historian would keep.
 *
 * The event feed records everything; the chronicle records only developments that changed the shape
 * of the society — a change of Steward, a crisis, the fall of an old firm, a betrayal that cost
 * someone their standing, a death that left many in mourning, a shift in who holds wealth or
 * influence. Entries are derived from events that occurred and from measured changes in the
 * society's own statistics; nothing is invented, and routine repetition is filtered out.
 */
import { SEASON, type Sim } from './core';
import { gini } from './metrics';
import type { ChronicleEntry, ChronicleKind, SimEvent } from './types';

const CAP = 400;

/** Event kinds that are always history. */
const ALWAYS: Record<string, ChronicleKind> = {
  election: 'politics',
  death: 'loss',
  disappearance: 'loss',
  erasure: 'divine',
  epidemic: 'conflict',
  fire: 'enterprise',
  scandal: 'conflict',
  partnership: 'alliance',
  'phase:boom': 'economy',
  'phase:recession': 'economy',
  'phase:collapse': 'economy',
  'phase:inflation': 'economy',
  'phase:jobcrisis': 'economy',
  austerity: 'economy',
  family: 'bond',
  graft: 'politics',
  comingofage: 'bond',
  succession: 'enterprise',
  inheritance: 'conflict',
  separation: 'bond',
};

/** Kinds that are history only when something about them is out of the ordinary. */
function significant(S: Sim, e: SimEvent): ChronicleKind | null {
  const { w } = S;
  if (ALWAYS[e.kind]) return ALWAYS[e.kind];
  if (e.category === 'divine' && e.importance === 3) return 'divine';
  switch (e.kind) {
    case 'dispute':
      // Political depositions and failed challenges, not street quarrels.
      return e.category === 'political' ? 'politics' : null;
    case 'betrayal':
      return e.importance === 3 ? 'betrayal' : null;
    case 'bankruptcy': {
      // The fall of an established house or a real employer — not every failed stall.
      const m = /^(.+?) has closed/.exec(e.text);
      const b = m && Object.values(w.businesses).find((x) => x.name === m[1]);
      return b && (w.day - b.foundedDay > 150 || e.actors.length >= 4) ? 'enterprise' : null;
    }
    case 'founding':
      return w.day === 0 ? 'figure' : null;
    case 'marriage':
      // A match involving someone the town watches.
      return e.actors.some((id) => w.people[id]?.office || (w.people[id]?.influence ?? 0) > 70) ? 'bond' : null;
    case 'hostility':
      return e.actors.some((id) => (w.people[id]?.influence ?? 0) > 62) ? 'conflict' : null;
    case 'reconciliation':
      return e.importance === 3 && e.actors.some((id) => (w.people[id]?.influence ?? 0) > 62) ? 'bond' : null;
    case 'endorsement':
    case 'alliance':
      return 'alliance';
    case 'notoriety':
      return e.importance >= 2 ? 'betrayal' : null;
    case 'grief':
      return e.title === 'A loss absorbed' ? 'loss' : null;
    default:
      return null;
  }
}

function add(S: Sim, kind: ChronicleKind, title: string, text: string, actors: string[] = []) {
  const { w } = S;
  // The same thing happening again within a season and a half is not new history.
  const who = actors.join();
  for (let i = w.chronicle.length - 1; i >= 0 && w.day - w.chronicle[i].day < 45; i--) if (w.chronicle[i].title === title && w.chronicle[i].actors.join() === who && w.chronicle[i].day !== w.day) return;
  const entry: ChronicleEntry = { id: w.nextId++, day: w.day, kind, title, text, actors };
  w.chronicle.push(entry);
  if (w.chronicle.length > CAP) w.chronicle.splice(0, w.chronicle.length - CAP);
}

/** End of day: decide what, if anything, today added to the history of the society. */
export function chronicle(S: Sim) {
  const { w } = S;
  for (let i = w.events.length - 1; i >= 0; i--) {
    const e = w.events[i];
    if (e.day !== w.day) break;
    const kind = significant(S, e);
    if (kind) add(S, kind, e.title, e.text, e.actors.slice(0, 4));
  }
  // The newest events were visited newest-first; restore order within the day.
  let n = 0;
  while (n < w.chronicle.length && w.chronicle[w.chronicle.length - 1 - n].day === w.day) n++;
  if (n > 1) w.chronicle.push(...w.chronicle.splice(w.chronicle.length - n, n).reverse());

  // Once a season, take stock: who leads in wealth and influence, and how fortunes are spread.
  if (w.day % SEASON !== 0) return;
  const people = S.alive;
  if (people.length < 3) return;
  const mk = w.marks;
  const richest = [...people].sort((a, b) => b.wealth - a.wealth)[0];
  const top = [...people].sort((a, b) => b.influence - a.influence)[0];
  const g = gini(people.map((p) => p.wealth));
  if (mk.richest && mk.richest !== richest.id) {
    const prev = w.people[mk.richest];
    add(S, 'wealth', 'A new first fortune', `${richest.name} is now the wealthiest person in ${w.name}${prev ? `, overtaking ${prev.name}${prev.alive ? '' : ', who is gone'}` : ''}.`, [richest.id]);
  }
  if (mk.influential && mk.influential !== top.id) {
    const prev = w.people[mk.influential];
    add(S, 'figure', 'Influence changes hands', `${top.name} has become the most influential figure in ${w.name}${prev ? `, a place long held by ${prev.name}` : ''}.`, [top.id]);
  }
  if (mk.gini !== undefined && Math.abs(g - mk.gini) >= 0.06) {
    const wider = g > mk.gini;
    add(S, 'wealth', wider ? 'The gap widens' : 'The gap narrows', `Over the past season the spread of wealth in ${w.name} has ${wider ? 'grown markedly more unequal' : 'evened out'}: inequality moved from ${mk.gini.toFixed(2)} to ${g.toFixed(2)}.`);
  }
  const firms = S.firms.filter((b) => b.alive).length;
  if (mk.firms !== undefined && Math.abs(firms - mk.firms) >= 4) {
    add(S, 'economy', firms > mk.firms ? 'A season of openings' : 'A season of closures', `${w.name} began the season with ${mk.firms} enterprises and ends it with ${firms}.`);
  }
  w.marks = { richest: richest.id, influential: top.id, gini: g, firms, day: w.day };
}

export const CHRONICLE_LABEL: Record<ChronicleKind, string> = {
  politics: 'Politics',
  economy: 'Economy',
  enterprise: 'Enterprise',
  betrayal: 'Betrayal',
  alliance: 'Alliance',
  conflict: 'Conflict',
  bond: 'Bonds',
  figure: 'Figures',
  wealth: 'Wealth',
  loss: 'Loss',
  divine: 'Intervention',
};
