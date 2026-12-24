/**
 * Story threads.
 *
 * The event feed says what happened today; a thread says what is *going on*: a feud, a courtship, a
 * household under strain, someone's fall or rise, a contest for office, a disappearance nobody can
 * explain. A thread is opened by an event that occurred, gathers the later events that belong to it,
 * and is closed by another event or by a measured change in the people concerned. Nothing is
 * scripted and nothing is invented: a thread is only a way of reading the record.
 *
 * Each open thread also has a question — what is unresolved in it right now — computed from the
 * present state of the people in it.
 */
import { type Sim } from './core';
import { relKey } from './relationships';
import type { Person, SimEvent, Story, StoryKind, World } from './types';

const BEATS = 16;
const MAX_OPEN = 26;
const MAX_CLOSED = 44;

export const STORY_LABEL: Record<StoryKind, string> = {
  feud: 'Feud',
  romance: 'Courtship',
  household: 'A household',
  fall: 'Hard times',
  rise: 'A rise',
  grief: 'Loss',
  contest: 'The contest',
  venture: 'A venture',
  newcomer: 'A newcomer',
  mystery: 'A mystery',
  succession: 'Inheritance',
  affair: 'An affair',
};

/** Threads about two people, where an event must involve both to belong. */
const PAIRED: StoryKind[] = ['feud', 'romance', 'household', 'succession'];

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function find(w: World, kind: StoryKind, cast: string[]): Story | undefined {
  for (let i = w.stories.length - 1; i >= 0; i--) {
    const s = w.stories[i];
    if (s.open && s.kind === kind && (PAIRED.includes(kind) ? same(s.cast.slice(0, 2), cast.slice(0, 2)) : s.cast[0] === cast[0])) return s;
  }
  return undefined;
}

function beat(s: Story, e: SimEvent) {
  if (s.beats.some((b) => b.event === e.id)) return;
  s.beats.push({ day: e.day, text: e.text, event: e.id });
  // The opening is always kept; the middle thins out.
  if (s.beats.length > BEATS) s.beats.splice(1, 1);
  s.lastDay = e.day;
  s.heat = Math.min(100, s.heat + 8 + e.importance * 8);
}

function open(S: Sim, kind: StoryKind, title: string, cast: string[], e: SimEvent, extra: Partial<Story> = {}): Story {
  const { w } = S;
  const prior = find(w, kind, cast);
  if (prior) {
    beat(prior, e);
    return prior;
  }
  const s: Story = { id: w.nextId++, kind, title, cast, openedDay: w.day, lastDay: w.day, beats: [], heat: 30 + e.importance * 10, open: true, ...extra };
  beat(s, e);
  w.stories.push(s);
  return s;
}

function close(S: Sim, s: Story, outcome: string) {
  if (!s.open) return;
  s.open = false;
  s.outcome = outcome;
  s.lastDay = S.w.day;
}

const names = (w: World, ids: string[]) => ids.map((id) => w.people[id]?.name ?? 'someone').join(' and ');
const nm = (w: World, id: string) => w.people[id]?.name ?? 'someone';

/** Route one of today's events to the threads it opens, advances or ends. */
function route(S: Sim, e: SimEvent) {
  const { w } = S;
  const [a, b, c] = e.actors;
  const pair = a && b ? [a, b] : null;
  const r = pair ? w.rels[relKey(a, b)] : undefined;

  switch (e.kind) {
    case 'betrayal':
      if (pair && e.importance === 3) open(S, 'feud', `${nm(w, b)} and ${nm(w, a)}: a trust broken`, pair, e);
      break;
    case 'hostility':
      if (pair) open(S, 'feud', `The bad blood between ${names(w, pair)}`, pair, e);
      break;
    case 'default':
      if (pair && e.importance === 3) open(S, 'feud', `${nm(w, b)} and ${nm(w, a)}: a debt unpaid`, pair, e);
      break;
    case 'rivalry':
      if (pair && r && (r.conflicts >= 3 || r.kin || r.peak > 45)) open(S, 'feud', r.peak > 45 ? `${names(w, pair)}: friends no longer` : `The rivalry of ${names(w, pair)}`, pair, e);
      break;
    case 'jealousy':
      if (pair) open(S, 'feud', `${nm(w, a)}’s grudge against ${nm(w, b)}`, pair, e);
      break;
    case 'inheritance':
      if (pair) open(S, 'succession', `The quarrel over an inheritance: ${names(w, pair)}`, pair, e);
      break;
    case 'reconciliation': {
      if (!pair) break;
      for (const k of ['feud', 'succession'] as const) {
        const s = find(w, k, pair);
        if (s) {
          beat(s, e);
          close(S, s, `Ended in reconciliation on day ${w.day}, ${w.day - s.openedDay} days after it began.`);
        }
      }
      break;
    }
    case 'courtship':
      if (pair) open(S, 'romance', `${names(w, pair)}`, pair, e);
      break;
    case 'marriage': {
      const s = pair && find(w, 'romance', pair);
      if (s) {
        beat(s, e);
        close(S, s, `Married on day ${w.day}, ${w.day - s.openedDay} days after they began courting.`);
      }
      break;
    }
    case 'breakup':
    case 'separation': {
      if (!pair) break;
      const rom = find(w, 'romance', pair);
      if (rom) {
        beat(rom, e);
        close(S, rom, `The courtship ended on day ${w.day}.`);
      }
      const home = find(w, 'household', pair);
      if (home) {
        beat(home, e);
        close(S, home, `The marriage did not survive it. They separated on day ${w.day}.`);
      }
      for (const s of w.stories)
        if (s.open && s.kind === 'affair' && s.cast.includes(a) && s.cast.includes(b)) {
          beat(s, e);
          close(S, s, `The marriage ended on day ${w.day}.`);
        }
      break;
    }
    case 'quarrel':
      if (pair) open(S, 'household', `Trouble at home: ${names(w, pair)}`, pair, e);
      break;
    case 'weathered': {
      const s = pair && find(w, 'household', pair);
      if (s) {
        beat(s, e);
        close(S, s, `They came through it together, ${w.day - s.openedDay} days after the trouble began.`);
      }
      break;
    }
    case 'affair':
      if (e.title === 'An affair comes to light' && a && b && c) open(S, 'affair', `${nm(w, a)}, ${nm(w, b)} and ${nm(w, c)}`, [b, a, c], e);
      break;
    case 'bankruptcy': {
      // The proprietors are named first among those involved.
      const firm = Object.values(w.businesses).find((x) => x.closedDay === w.day && e.text.startsWith(x.name));
      for (const s of w.stories)
        if (s.open && s.kind === 'venture' && firm && s.ref === firm.id) {
          beat(s, e);
          close(S, s, `${firm.name} closed on day ${w.day}, ${w.day - Math.max(0, firm.foundedDay)} days after it opened.`);
        }
      if (a && w.people[a] && w.people[a].record.losses > 0 && !w.people[a].job && firm && w.day - firm.foundedDay > 0) open(S, 'fall', `${nm(w, a)} after ${firm.name}`, [a], e);
      break;
    }
    case 'dismissal':
      if (a) open(S, 'fall', `${nm(w, a)}, out of work`, [a], e);
      break;
    case 'founding':
    case 'partnership': {
      if (!a || w.day === 0) break;
      const p = w.people[a];
      const firm = p?.job && p.job.employer !== 'public' ? w.businesses[p.job.employer] : undefined;
      if (firm) open(S, 'venture', e.kind === 'partnership' && b ? `${names(w, [a, b])} in business: ${firm.name}` : `${p.name} opens ${firm.name}`, e.kind === 'partnership' && b ? [a, b] : [a], e, { ref: firm.id });
      break;
    }
    case 'dissolution': {
      for (const s of w.stories)
        if (s.open && s.kind === 'venture' && pair && s.cast.includes(a) && s.cast.includes(b)) {
          beat(s, e);
          close(S, s, `The partnership was dissolved on day ${w.day}.`);
        }
      break;
    }
    case 'campaign':
      open(S, 'contest', `The contest for Steward`, [...e.actors], e);
      break;
    case 'election': {
      const s = w.stories.find((x) => x.open && x.kind === 'contest');
      const winner = w.politics.leaderId ? w.people[w.politics.leaderId] : null;
      if (s) {
        beat(s, e);
        close(S, s, winner ? `${winner.name} took the chair on day ${w.day}.` : `Decided on day ${w.day}.`);
      }
      break;
    }
    case 'death':
    case 'disappearance':
    case 'erasure': {
      const gone = a ? w.people[a] : null;
      if (!gone) break;
      for (const id of e.actors.slice(1, 3)) {
        const o = w.people[id];
        const g = o?.griefs.find((x) => x.about === gone.id && !x.relief);
        if (o && g && g.intensity >= 45) open(S, 'grief', `${o.name} without ${gone.first}`, [o.id, gone.id], e);
      }
      if (e.kind === 'disappearance') open(S, 'mystery', `The disappearance of ${gone.name}`, [gone.id, ...e.actors.slice(1, 4)], e);
      break;
    }
    case 'arrival':
      if (a) open(S, 'newcomer', `A newcomer: ${nm(w, a)}`, [a], e);
      break;
    case 'comingofage':
      if (a) open(S, 'newcomer', `${nm(w, a)} comes of age`, [a], e);
      break;
  }

  // Whatever else it did, an event involving the people of an open thread is part of that thread.
  if (e.importance < 2 && e.kind !== 'friendship') return;
  for (const s of w.stories) {
    if (!s.open) continue;
    if (s.kind === 'contest') {
      if ((e.category === 'political' || e.kind === 'scandal' || e.kind === 'graft') && e.actors.some((id) => s.cast.includes(id))) beat(s, e);
    } else if (s.kind === 'mystery') {
      if ((e.kind === 'suspicion' || e.kind === 'speculation' || e.kind === 'search' || e.kind === 'grief') && e.actors.some((id) => s.cast.includes(id))) beat(s, e);
    } else if (s.kind === 'affair') {
      if (e.actors.filter((id) => s.cast.includes(id)).length >= 2) beat(s, e);
    } else if (PAIRED.includes(s.kind) || (s.kind === 'venture' && s.cast.length > 1)) {
      if (e.actors.includes(s.cast[0]) && e.actors.includes(s.cast[1])) beat(s, e);
      else if (s.kind === 'household' && (e.kind === 'layoff' || e.kind === 'dismissal' || e.kind === 'hired' || e.kind === 'bankruptcy') && (e.actors[0] === s.cast[0] || e.actors[0] === s.cast[1])) beat(s, e);
    } else if (e.actors[0] === s.cast[0] || (e.actors.includes(s.cast[0]) && e.kind !== 'gathering' && e.kind !== 'celebration' && e.actors.length <= 3)) {
      if (s.kind !== 'grief' || e.kind === 'grief' || e.kind === 'search' || e.kind === 'warning' || e.kind === 'dismissal' || e.kind === 'courtship' || e.kind === 'burnout' || e.kind === 'help') beat(s, e);
    }
  }
}

/** Threads that end, or begin, because of where people now stand rather than because of one event. */
function settle(S: Sim) {
  const { w } = S;
  const need = S.need;
  for (const s of w.stories) {
    if (!s.open) continue;
    s.heat *= 0.968;
    const p = w.people[s.cast[0]];
    const q = s.cast[1] ? w.people[s.cast[1]] : undefined;
    const age = w.day - s.openedDay;
    const quiet = w.day - s.lastDay;
    const goneWord = (x: Person) => (x.departedWhy === 'died' ? 'died' : x.departedWhy === 'vanished' ? 'disappeared' : 'left');
    if (!p) {
      close(S, s, 'The record of it is gone.');
      continue;
    }
    switch (s.kind) {
      case 'feud':
      case 'succession': {
        if (!p.alive || !q?.alive) {
          const x = !p.alive ? p : q!;
          close(S, s, `Never settled: ${x.name} ${goneWord(x)} on day ${x.departedDay}.`);
          break;
        }
        const r = w.rels[relKey(p.id, q.id)];
        if (r && r.affinity > -6 && quiet > 40) close(S, s, `It cooled of its own accord; after ${age} days the two are civil again.`);
        break;
      }
      case 'romance':
      case 'household': {
        if (!p.alive || !q?.alive) {
          const x = !p.alive ? p : q!;
          close(S, s, `Cut short: ${x.name} ${goneWord(x)} on day ${x.departedDay}.`);
          break;
        }
        const r = w.rels[relKey(p.id, q.id)];
        if (!r || r.bond === 'none') close(S, s, s.kind === 'romance' ? `The courtship ended.` : `They are no longer together.`);
        else if (s.kind === 'household' && (r.strain ?? 0) < 6 && quiet > 45) close(S, s, `The trouble passed; ${age} days on they are still together.`);
        break;
      }
      case 'affair': {
        const r = q ? w.rels[relKey(p.id, q.id)] : undefined;
        if (!p.alive || !q?.alive) close(S, s, 'Overtaken by events.');
        else if (r && r.bond !== 'none' && quiet > 90) close(S, s, `Against expectation the couple stayed together.`);
        break;
      }
      case 'fall':
        if (!p.alive) close(S, s, p.departedWhy === 'left' ? `${p.first} gave up and left town on day ${p.departedDay}.` : `${p.first} ${goneWord(p)} on day ${p.departedDay}.`);
        else if (p.job && p.hardship === 0 && p.wealth > need * 14 && age > 15) close(S, s, `Back on their feet after ${age} days${p.job.wage === 0 ? ', with a business of their own' : `, as ${p.job.title}`}.`);
        break;
      case 'rise':
        if (!p.alive) close(S, s, `Cut short on day ${p.departedDay}.`);
        else if (age >= 120) close(S, s, p.wealth >= (s.base ?? 0) ? `From ${Math.round(s.base ?? 0).toLocaleString('en-GB')} cr to ${Math.round(p.wealth).toLocaleString('en-GB')} cr in ${age} days.` : `It did not last: ${p.first} is back to ${Math.round(p.wealth).toLocaleString('en-GB')} cr.`);
        break;
      case 'grief': {
        const g = p.griefs.find((x) => x.about === s.cast[1]);
        if (!p.alive) close(S, s, `${p.first} ${goneWord(p)} on day ${p.departedDay}, still in mourning.`);
        else if (!g || g.stage === 2) close(S, s, g?.adaptedDay ? `${p.first} came to terms with it after ${g.adaptedDay - g.day} days — ${g.support > 0.45 ? 'with friends close by' : 'largely alone'}.` : `${p.first} has come to terms with it.`);
        break;
      }
      case 'venture': {
        const firm = s.ref ? w.businesses[s.ref] : undefined;
        if (!firm || !firm.alive) close(S, s, firm ? `${firm.name} is closed.` : 'The business is gone.');
        else if (!s.cast.some((id) => firm.ownerIds.includes(id))) close(S, s, `${firm.name} trades on under ${names(w, firm.ownerIds.slice(0, 2))}.`);
        else if (age > 150 && firm.strain < 2) close(S, s, `Established: ${firm.name} is still trading after ${age} days, with ${firm.employeeIds.length} on the payroll.`);
        break;
      }
      case 'newcomer': {
        if (!p.alive) {
          close(S, s, `${p.first} ${goneWord(p)} after ${age} days.`);
          break;
        }
        let friends = 0;
        for (const r of S.byPerson.get(p.id) ?? []) if (r.affinity >= 30) friends++;
        if (age > 25 && p.job && friends >= 2) close(S, s, `Settled within ${age} days: ${p.job.wage === 0 ? 'a business of their own' : 'work'} and ${friends} friends.`);
        else if (age > 150) close(S, s, `After ${age} days ${p.first} is still on the edge of things${friends ? '' : ', without a friend in town'}.`);
        break;
      }
      case 'mystery': {
        const waiting = S.alive.some((x) => x.griefs.some((g) => g.about === p.id && !g.relief && g.hope > 25));
        if (!waiting && age > 6) close(S, s, `No explanation was ever found. After ${age} days nobody expects ${p.first} back.`);
        break;
      }
      case 'contest':
        if (!w.politics.campaignOpen && age > 0) close(S, s, w.politics.leaderId ? `${nm(w, w.politics.leaderId)} holds the chair.` : 'Decided.');
        break;
    }
    if (s.open && quiet > 160) close(S, s, 'It faded without a clear ending.');
  }

  // Hard times that set in without a single dramatic event.
  for (const p of S.alive) {
    if (p.hardship === 5 && !find(w, 'fall', [p.id])) {
      for (let i = w.events.length - 1; i >= 0 && w.day - w.events[i].day < 90; i--) {
        const e = w.events[i];
        if (e.actors[0] === p.id && ['layoff', 'dismissal', 'bankruptcy', 'loss', 'burnout', 'dissolution', 'default'].includes(e.kind)) {
          open(S, 'fall', `Hard times for ${p.name}`, [p.id], e).lastDay = w.day;
          break;
        }
      }
    }
  }
  // Once a season: whose fortunes have turned sharply upward?
  if (w.day % 30 === 0 && S.alive.length > 4) {
    const sorted = S.alive.map((x) => x.wealth).sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)];
    for (const p of S.alive) {
      const h = p.wealthHistory;
      if (h.length < 46) continue;
      const then = h[h.length - 46];
      if (p.wealth > Math.max(then * 2.2, median * 1.6, need * 60) && !find(w, 'rise', [p.id])) {
        for (let i = w.events.length - 1; i >= 0 && w.day - w.events[i].day < 90; i--) {
          const e = w.events[i];
          if (e.actors[0] === p.id && e.importance >= 2 && ['contract', 'windfall', 'promotion', 'founding', 'election', 'opportunity', 'deal', 'partnership', 'succession', 'death'].includes(e.kind)) {
            open(S, 'rise', `The rise of ${p.name}`, [p.id], e, { base: then }).lastDay = w.day;
            break;
          }
        }
      }
    }
  }

  // Keep the shelf a manageable size: the coldest open threads lapse, the oldest endings are dropped.
  const live = w.stories.filter((s) => s.open);
  if (live.length > MAX_OPEN) for (const s of live.sort((x, y) => x.heat - y.heat).slice(0, live.length - MAX_OPEN)) close(S, s, 'It faded without a clear ending.');
  const done = w.stories.filter((s) => !s.open);
  if (done.length > MAX_CLOSED) {
    const drop = new Set(done.sort((x, y) => x.lastDay - y.lastDay).slice(0, done.length - MAX_CLOSED));
    w.stories = w.stories.filter((s) => !drop.has(s));
  }
}

/** End of day. */
export function storytell(S: Sim) {
  const { w } = S;
  let first = w.events.length;
  while (first > 0 && w.events[first - 1].day === w.day) first--;
  for (let i = first; i < w.events.length; i++) route(S, w.events[i]);
  settle(S);
}

/** What is unresolved in a thread right now, from the present state of the people in it. */
export function storyQuestion(w: World, s: Story): string {
  if (!s.open) return s.outcome ?? '';
  const p = w.people[s.cast[0]];
  const q = s.cast[1] ? w.people[s.cast[1]] : undefined;
  if (!p) return '';
  const r = q ? w.rels[relKey(p.id, q.id)] : undefined;
  switch (s.kind) {
    case 'feud':
      if (!r || !q) return '';
      if (r.betrayals && r.affinity < -40) return `Will ${p.first} and ${q.first} ever speak again?`;
      if (r.affinity <= -55) return `It is open hostility now. How far will it go?`;
      return r.affinity > -20 ? `It seems to be cooling. Will one of them make the first move?` : `Will ${p.first} and ${q.first} make peace — or make it worse?`;
    case 'succession':
      return q ? `Will ${p.first} and ${q.first} let it divide the family for good?` : '';
    case 'romance':
      if (!r || !q) return '';
      return r.romance > 78 && r.affinity > 50 ? `A proposal looks close. Will ${q.first} — or ${p.first} — ask?` : r.romance < 45 ? `The first glow is fading. Will it last?` : `Will ${p.first} and ${q.first} marry?`;
    case 'household':
      if (!r || !q) return '';
      return (r.strain ?? 0) > 40 || r.affinity < 15 ? `The marriage is close to breaking. Can it take any more?` : `Can ${p.first} and ${q.first} come through this together?`;
    case 'affair':
      return q ? `Will ${p.first} forgive ${q.first} — or end it?` : '';
    case 'fall':
      return p.hardship > 0 ? `${p.first} cannot cover the cost of living. Will anyone step in?` : !p.job ? `Will ${p.first} find work before the savings run out?` : `${p.first} has work again. Is the worst over?`;
    case 'rise':
      return `How far will ${p.first} go — and who will resent it?`;
    case 'grief': {
      const g = p.griefs.find((x) => x.about === s.cast[1]);
      if (!g) return '';
      return g.hope > 25 ? `${p.first} still expects ${q?.first ?? 'them'} to come back. For how long?` : g.stage === 0 ? `How will ${p.first} carry it?` : `${p.first} is beginning to find their feet.`;
    }
    case 'contest':
      return w.politics.campaignOpen ? `The vote is ${w.politics.nextElectionDay - w.day <= 1 ? 'tomorrow' : `in ${w.politics.nextElectionDay - w.day} days`}. Who will take the chair?` : '';
    case 'venture': {
      const firm = s.ref ? w.businesses[s.ref] : undefined;
      if (!firm) return '';
      return firm.strain > 3 ? `${firm.name} is in trouble. Will it survive?` : firm.profit > 0 ? `${firm.name} is paying its way. Will it last?` : `${firm.name} has yet to turn a profit. Will it?`;
    }
    case 'newcomer':
      return `Will ${p.first} find a place here?`;
    case 'mystery':
      return `Will anyone learn what became of ${p.first}?`;
  }
}

/** The people most worth watching just now, with the thread that makes them so. */
export function watchlist(w: World, n = 5): { person: Person; story: Story; heat: number }[] {
  const by = new Map<string, { story: Story; heat: number }>();
  for (const s of w.stories) {
    if (!s.open) continue;
    for (const id of s.kind === 'contest' ? s.cast : s.cast.slice(0, 2)) {
      const p = w.people[id];
      if (!p?.alive) continue;
      const cur = by.get(id);
      const heat = (cur?.heat ?? 0) + s.heat;
      by.set(id, { story: !cur || s.heat > cur.story.heat ? s : cur.story, heat });
    }
  }
  return [...by.entries()]
    .map(([id, x]) => ({ person: w.people[id], ...x }))
    .sort((a, b) => b.heat - a.heat)
    .slice(0, n);
}

/** Threads a person is part of, open ones first. */
export function storiesOf(w: World, id: string): Story[] {
  return w.stories.filter((s) => s.cast.includes(id)).sort((a, b) => Number(b.open) - Number(a.open) || b.lastDay - a.lastDay);
}
