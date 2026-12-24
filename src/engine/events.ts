/** The event engine: economic cycles, scandals, festivals, crises, fortune and the passage of people. */
import { SEASON, SEASONS, YEAR, aliveBusinesses, clamp, cr, emit, leaveJob, mood, ownsBusiness, recentEvent, tr, type Sim, TOWN_SCALE, scaled } from './core';
import { ownerGone } from './economy';
import { assignHome, createPerson, hire, type PersonSpec } from './generator';
import { chooseLongGoal, chooseShortGoal } from './goals';
import { estateOf, minorAge, orphaned } from './kin';
import { GRIEF_STYLE_TEXT, bereave } from './loss';
import { remember } from './memory';
import { bump, detachPerson } from './relationships';
import { DRIVE_KEYS, type EconomicPhase, type EventCategory, type LossCause, type Opportunity, type Person, type Trace } from './types';

const cat = (divine: boolean, c: EventCategory): EventCategory => (divine ? 'divine' : c);

// ---------------------------------------------------------------------------
// Economic climate
// ---------------------------------------------------------------------------

const PHASE_TEXT: Record<EconomicPhase, { title: string; text: string; effects: string }> = {
  stable: { title: 'Calm returns', text: 'Trade has settled back into its ordinary rhythm.', effects: 'Spending and prices return to normal.' },
  boom: { title: 'Business boom', text: 'Tills are ringing across the Market Quarter. Everyone seems to be buying.', effects: 'Household spending +40%; the Bank releases credit; firms hire.' },
  recession: { title: 'Recession', text: 'Purses are snapping shut. Shopkeepers stand in their doorways watching an empty street.', effects: 'Discretionary spending −60%; a fifth of trade lost; hiring freezes.' },
  inflation: { title: 'Inflation', text: 'The price of bread has risen twice this week. Wages have not.', effects: 'Prices climb toward +32%; wages lag behind.' },
  collapse: { title: 'Market collapse', text: 'Panic at the Commons Bank. Speculations unwind in an afternoon and savings go with them.', effects: 'Firms lose 28% of cash; large fortunes lose 12%; spending −70%.' },
  jobcrisis: { title: 'Employment crisis', text: 'Order books have dried up. Proprietors are counting wages against takings.', effects: 'Every firm under strain; layoffs likely; trade −14%.' },
  recovery: { title: 'Recovery', text: 'The worst appears to be over. Cautiously, people are spending again.', effects: 'The Bank eases credit; firms may hire again.' },
};

export function setPhase(S: Sim, phase: EconomicPhase, days: number, divine = false) {
  const { w } = S;
  const e = w.economy;
  if (e.phase === phase && !divine) return;
  e.phase = phase;
  e.phaseSince = w.day;
  e.phaseDaysLeft = days;
  if (phase === 'collapse') {
    for (const b of aliveBusinesses(w)) {
      const hit = b.cash * 0.28;
      b.cash -= hit;
      e.bank += hit;
      b.strain += 2;
    }
    for (const p of S.alive) {
      const hit = Math.max(0, p.wealth - S.need * 60) * 0.12;
      p.wealth -= hit;
      e.bank += hit;
      if (hit > S.need * 8) {
        mood(p, 'happiness', -8);
        mood(p, 'stress', 12);
      }
    }
  } else if (phase === 'jobcrisis') {
    for (const b of aliveBusinesses(w)) b.strain += S.rng.chance(0.45) ? 7 : 3;
  } else if (phase === 'boom') {
    for (const p of S.alive) mood(p, 'confidence', 4);
  } else if (phase === 'recession') {
    for (const p of S.alive) mood(p, 'happiness', -3);
  }
  const t = PHASE_TEXT[phase];
  emit(S, { category: cat(divine, 'economic'), kind: `phase:${phase}`, title: t.title, text: (divine ? 'By decree from above: ' : '') + t.text, importance: phase === 'stable' || phase === 'recovery' ? 2 : 3, effects: t.effects });
}

function economicCycle(S: Sim) {
  const { w, rng } = S;
  const e = w.economy;
  if (e.phase !== 'stable') {
    if (--e.phaseDaysLeft > 0) return;
    const long = w.day - e.phaseSince > 20;
    switch (e.phase) {
      case 'boom':
        return rng.chance(long ? 0.3 : 0.12) ? setPhase(S, 'collapse', rng.int(6, 10)) : rng.chance(0.35) ? setPhase(S, 'inflation', rng.int(14, 24)) : setPhase(S, 'stable', 0);
      case 'inflation':
        return rng.chance(0.4) ? setPhase(S, 'recession', rng.int(16, 28)) : setPhase(S, 'stable', 0);
      case 'collapse':
        return setPhase(S, 'recession', rng.int(16, 26));
      case 'recession':
      case 'jobcrisis':
        return setPhase(S, 'recovery', rng.int(8, 12));
      default:
        return setPhase(S, 'stable', 0);
    }
  }
  if (w.day - e.phaseSince < 12 || !rng.chance(0.04)) return;
  const firms = aliveBusinesses(w);
  const profit = firms.reduce((s, b) => s + b.profit, 0) / Math.max(1, firms.length);
  const idle = S.alive.filter((p) => !p.job).length / Math.max(1, S.alive.length);
  const conf = S.alive.reduce((s, p) => s + p.mood.confidence, 0) / Math.max(1, S.alive.length);
  const phase = rng.weighted<EconomicPhase>(
    ['boom', 'recession', 'inflation', 'jobcrisis', 'collapse'],
    [1 + (profit > S.need ? 1 : 0) + (conf - 50) / 40, 1 + (profit < 0 ? 0.8 : 0), 0.6 + Math.max(0, e.supply / e.baseSupply - 1) * 8, 0.3 + idle * 4, 0.2],
  );
  const dur: Record<string, [number, number]> = { boom: [14, 26], recession: [16, 30], inflation: [14, 24], jobcrisis: [10, 18], collapse: [6, 10] };
  setPhase(S, phase, rng.int(dur[phase][0], dur[phase][1]));
}

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------

const CONTRACTS = ['The contract to re-roof the Assembly Hall', 'The supply contract for the season’s fair', 'The commission to survey the eastern road', 'The contract to restock the public stores', 'The commission for a new town clock', 'The contract to drain the Lowmarket cellars', 'A standing order from a visiting merchant house', 'The commission to print the new almanac'];
const GRANTS = ['The Athenaeum scholarship', 'A travelling fellowship', 'The Founders’ bursary'];
const POSTS = ['Keeper of the Public Ledger', 'Inspector of Weights and Measures', 'Warden of Linden Park', 'Master of the Assembly Archive', 'Harbourmaster of the River Stair'];

export function addOpportunity(S: Sim, kindIn: Opportunity['kind'], divine = false, value?: number): Opportunity {
  let kind = kindIn;
  const { w, rng } = S;
  const held = new Set(S.alive.map((p) => p.job?.title.replace(/^(Senior|Head|Chief|Master) /, '')));
  const free = POSTS.filter((t) => !held.has(t) && !w.opportunities.some((o) => o.title === t));
  if (kind === 'post' && !free.length) kind = 'grant';
  const title = rng.pick(kind === 'contract' ? CONTRACTS : kind === 'grant' ? GRANTS : free);
  const opp: Opportunity = { id: w.nextId++, kind, title, value: Math.round(value ?? (kind === 'contract' ? S.need * rng.range(12, 40) : 0)), createdDay: w.day, expiresDay: w.day + rng.int(5, 9), divine };
  w.opportunities.push(opp);
  emit(S, {
    category: cat(divine, 'economic'),
    kind: 'opportunity',
    title: 'An opportunity appears',
    text: kind === 'contract' ? `${title} is open to bids — worth ${cr(opp.value)}.` : kind === 'grant' ? `${title} is open to applicants.` : `The Assembly seeks a ${title}.`,
    importance: divine ? 2 : 1,
  });
  return opp;
}

/** Step 3 of the day. */
export function refreshOpportunities(S: Sim) {
  const { w, rng } = S;
  w.opportunities = w.opportunities.filter((o) => o.expiresDay > w.day);
  if (w.opportunities.length < scaled(2) && rng.chance(Math.min(0.9, 0.2 * TOWN_SCALE))) {
    const kind = rng.weighted(['contract', 'grant', 'post'] as const, [6, 2.2, w.economy.austerity ? 0 : 1.6]);
    addOpportunity(S, kind);
  }
}

// ---------------------------------------------------------------------------
// Social set pieces
// ---------------------------------------------------------------------------

const FESTIVALS = ['the Seedtime Fair', 'Lantern Night', 'the Harvest Supper', 'the Midwinter Vigil'];

export function festival(S: Sim, name?: string, divine = false) {
  const { w, rng } = S;
  const title = name ?? FESTIVALS[Math.floor((w.day % YEAR) / SEASON)];
  for (const p of S.alive) {
    mood(p, 'loneliness', -10);
    mood(p, 'happiness', 4);
    mood(p, 'stress', -5);
    p.location = 'square';
    p.activity = `Celebrating ${title}`;
  }
  let met = 0;
  for (let i = 0; i < Math.min(12, S.alive.length); i++) {
    // The outgoing work the crowd; the reserved keep to the edges.
    const mingle = S.alive.map((p) => 0.15 + tr(p, 'extraversion'));
    const a = rng.weighted(S.alive, mingle);
    const b = rng.weighted(S.alive, mingle);
    if (!a || !b || a === b) continue;
    const fresh = !w.rels[a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`];
    bump(S, a, b, { aff: rng.range(2, 6), tA: 1, tB: 1, kind: 'coop' });
    if (fresh) met++;
  }
  const venues = aliveBusinesses(w).filter((b) => b.sector === 'hospitality' || b.sector === 'food' || b.sector === 'arts');
  const spend = Math.min(w.economy.treasury * 0.03, S.need * 12);
  if (venues.length) {
    w.economy.treasury -= spend;
    for (const v of venues) v.cash += spend / venues.length;
  }
  w.lastFestivalDay = w.day;
  emit(S, {
    category: cat(divine, 'social'),
    kind: 'celebration',
    title: 'Community celebration',
    text: `All of ${w.name} gathered in Founders’ Square for ${title}.${met ? ` ${met} new ${met === 1 ? 'acquaintance was' : 'acquaintances were'} made.` : ''}`,
    importance: 2,
    effects: 'Happiness +4, loneliness −10, stress −5 for everyone.',
  });
}

export function scandal(S: Sim, p: Person, divine = false) {
  const hit = clamp(8 + p.record.secrets * 3, 8, 30);
  p.reputation = clamp(p.reputation - hit);
  p.record.secrets = 0;
  remember(S, p, 'humiliation', null, 'Exposed in a public scandal; the whole town knew.', 80);
  mood(p, 'stress', 18);
  mood(p, 'happiness', -12);
  mood(p, 'confidence', -12);
  for (const r of S.byPerson.get(p.id) ?? []) {
    r.affinity = clamp(r.affinity - (r.affinity > 60 ? 2 : 5), -100, 100);
    if (r.a === p.id) r.trustBA = clamp(r.trustBA - 8);
    else r.trustAB = clamp(r.trustAB - 8);
  }
  if (p.office) S.w.politics.approval = clamp(S.w.politics.approval - 22);
  const graft = p.office ? S.w.politics.graft : 0;
  if (graft > 0) {
    S.w.politics.graft = 0;
    S.w.politics.approval = clamp(S.w.politics.approval - 15);
    emit(S, { category: 'political', kind: 'graft', title: 'Public money missing', text: `The scandal has a second act: ${cr(graft)} is missing from the public purse, and the trail leads to Steward ${p.name}.`, actors: [p.id], importance: 3, effects: 'Approval −15; a challenge is now likely.' });
  }
  emit(S, {
    category: cat(divine, 'social'),
    kind: 'scandal',
    title: 'Public scandal',
    text: `${p.office ? 'Steward ' : ''}${p.name}’s private dealings have become public knowledge. The town talks of little else.`,
    actors: [p.id],
    importance: 3,
    effects: `Reputation −${Math.round(hit)}; everyone’s trust in ${p.first} −8${p.office ? '; approval −22' : ''}.`,
  });
}

// ---------------------------------------------------------------------------
// Crises
// ---------------------------------------------------------------------------

export function epidemic(S: Sim, divine = false) {
  const { w, rng } = S;
  const healers = aliveBusinesses(w).filter((b) => b.sector === 'health');
  let ill = 0;
  for (const p of S.alive) {
    mood(p, 'stress', 10);
    mood(p, 'happiness', -5);
    if (!rng.chance(0.3)) continue;
    ill++;
    const fee = Math.min(p.wealth, S.need * 4);
    p.wealth -= fee;
    if (healers.length) rng.pick(healers).cash += fee;
    else w.economy.treasury += fee;
    mood(p, 'stress', 10);
    p.activity = 'Confined to bed with fever';
    p.location = p.home;
  }
  for (const p of S.alive) if (p.sector === 'health') p.reputation = clamp(p.reputation + 3);
  emit(S, { category: cat(divine, 'social'), kind: 'epidemic', title: 'Fever in the town', text: `A fever has swept through ${w.name}. ${ill} people are confined to bed, and the clinic is overwhelmed.`, importance: 3, effects: `Stress +10 for all; the ${ill} ill pay for treatment; healers gain standing.` });
}

export function fire(S: Sim, divine = false) {
  const { w, rng } = S;
  const firms = aliveBusinesses(w);
  if (!firms.length) return;
  const b = rng.pick(firms);
  const loss = b.cash * 0.6;
  b.cash -= loss;
  w.economy.bank += loss;
  b.quality = clamp(b.quality - 20);
  b.strain += 3;
  const owner = w.people[b.ownerIds[0]];
  mood(owner, 'stress', 20);
  mood(owner, 'happiness', -12);
  remember(S, owner, 'loss', null, `Fire gutted ${b.name}.`, 62);
  const helpers = S.alive.filter((p) => p.id !== owner.id && tr(p, 'empathy') > 0.62).slice(0, 5);
  for (const h of helpers) {
    bump(S, h, owner, { aff: 6, tB: 6, kind: 'coop' });
    remember(S, owner, 'help', h, `${h.name} turned out to help after the fire at ${b.name}.`, 52);
    h.reputation = clamp(h.reputation + 1.5);
    h.record.helped++;
  }
  emit(S, {
    category: cat(divine, 'economic'),
    kind: 'fire',
    title: 'Fire in the Market Quarter',
    text: `Fire gutted ${b.name} in the night. ${owner.name} lost ${cr(loss)} in stock and fittings${helpers.length ? `; ${helpers.map((h) => h.first).join(', ')} turned out to help clear the wreckage` : ''}.`,
    actors: [owner.id, ...helpers.map((h) => h.id)],
    importance: 3,
    effects: `${b.name}: cash −60%, quality −20.`,
  });
}

// ---------------------------------------------------------------------------
// People coming and going
// ---------------------------------------------------------------------------

export function arrive(S: Sim, spec: PersonSpec = {}, divine = false): Person {
  const { w, rng } = S;
  const p = createPerson(w, rng, spec);
  assignHome(w, p);
  w.economy.supply += p.wealth;
  S.alive.push(p);
  S.byPerson.set(p.id, []);
  p.goals.long = chooseLongGoal(w, rng, p);
  p.goals.short = chooseShortGoal(S, p);
  p.bio += ` Above all, ${p.first} wants to ${p.goals.long.label.charAt(0).toLowerCase()}${p.goals.long.label.slice(1)}.`;
  emit(S, {
    category: cat(divine, 'social'),
    kind: 'arrival',
    title: 'A newcomer',
    text: `${p.name}, a ${p.age}-year-old ${p.occupation.toLowerCase()}, has ${divine ? 'appeared in' : 'arrived in'} ${w.name} with ${cr(p.wealth)} and no acquaintances.`,
    actors: [p.id],
    importance: 2,
  });
  return p;
}

export type Removal = 'left' | 'died' | 'vanished' | 'erased';

const CAUSE: Record<Removal, LossCause> = { left: 'departure', died: 'death', vanished: 'disappearance', erased: 'absence' };

/**
 * Take someone out of the living world. The four ways are not equivalent:
 *
 *  died      known to all; the estate passes to a spouse or closest companion; survivors mourn.
 *  vanished  nobody knows why; the estate is held in trust at the Bank; survivors worry, search,
 *            speculate, and only slowly give up hope.
 *  erased    the observer's hand: the person is gone and their money with them, but every record
 *            and every memory of them remains, and those who loved them feel the absence.
 *  left      an ordinary departure; they take their savings with them.
 *
 * In every case relationships and history are kept — it is the survivors' memory of the bond that
 * makes a reaction possible. (For removal of the records themselves see `obliterate`.)
 */
export function removePerson(S: Sim, p: Person, mode: Removal, text: string, divine = false, cause?: number) {
  const { w } = S;
  if (!p.alive) return;
  // Everything that depends on the bonds as they stood must be read before any cleanup.
  const will = mode === 'died' ? estateOf(S, p) : null;
  const loss = bereave(S, p, CAUSE[mode]);
  // What drove them to it, if the record shows it.
  const why = cause ?? (mode === 'left' ? recentEvent(w, p.id, ['dismissal', 'layoff', 'bankruptcy', 'separation', 'breakup', 'affair', 'death', 'scandal', 'betrayal', 'dissolution'], 150)?.id : undefined);

  p.alive = false;
  p.departedDay = w.day;
  p.departedWhy = mode;
  p.recent = [];
  for (const d of p.decisions.slice(0, -3)) delete d.trace;
  // The departure is entered first, so that everything that follows from it can point back to it.
  const ev = emit(S, {
    category: cat(divine, 'social'),
    kind: mode === 'died' ? 'death' : mode === 'vanished' ? 'disappearance' : mode === 'erased' ? 'erasure' : 'departure',
    title: mode === 'died' ? 'A death' : mode === 'vanished' ? 'A disappearance' : mode === 'left' ? 'A departure' : 'Removed from the world',
    text,
    actors: [p.id, ...loss.grieving.slice(0, 4).map((x) => x.p.id)],
    importance: 3,
    cause: why,
  });
  ownerGone(S, p, ev.id);
  leaveJob(w, p);
  detachPerson(w, p.id);
  let estate = '';
  const worth = p.wealth > S.need * 10;
  if (mode === 'died' && will) {
    const total = p.wealth;
    if (will.heirs.length || will.minors.length) {
      for (const h of will.heirs) {
        const sum = total * h.share;
        h.p.wealth += sum;
        if (sum > S.need * 10) h.p.timeline.push({ day: w.day, text: `Inherited ${cr(sum)} from ${p.name}.`, category: 'personal', importance: 2 });
      }
      if (will.minors.length) {
        const held = total * will.minorShare;
        w.economy.bank += held;
        for (const m of will.minors) m.trust += held / will.minors.length;
      }
      const names = will.heirs.map((h) => `${h.p.first} (${h.as})`);
      const small = will.minors.map((m) => `${m.first}, aged ${minorAge(m, w.day)}`);
      estate = !worth
        ? ''
        : will.heirs.length === 1 && !small.length
          ? ` ${will.heirs[0].p.first} inherits ${cr(total)}.`
          : ` The estate of ${cr(total)} is divided: ${[...names, ...small.map((x) => `${x} (held in trust)`)].join(', ')}.`;
    } else {
      w.economy.treasury += total;
      estate = worth ? ` With no heir, ${cr(total)} passes to the public purse.` : '';
    }
  } else if (mode === 'vanished') {
    w.economy.bank += p.wealth;
    estate = p.wealth > S.need * 10 ? ` ${cr(p.wealth)} is held in trust at the Commons Bank.` : '';
  } else w.economy.supply -= p.wealth;
  p.partnerId = null;
  w.promises = w.promises.filter((x) => x.from !== p.id && x.to !== p.id);
  w.politics.candidates = w.politics.candidates.filter((c) => c.id !== p.id);
  S.alive = S.alive.filter((x) => x.id !== p.id);
  S.byPerson.delete(p.id);
  for (const [id, list] of S.byPerson)
    S.byPerson.set(
      id,
      list.filter((r) => r.a !== p.id && r.b !== p.id),
    );
  orphaned(S, p, ev.id);

  const hard = loss.grieving.filter((x) => x.g.intensity >= 30);
  const names = hard.slice(0, 3).map((x) => `${x.p.first} (${x.g.role})`);
  const effects =
    (loss.grieving.length ? `${loss.grieving.length} ${loss.grieving.length === 1 ? 'person feels' : 'people feel'} the loss${names.length ? ` — hardest hit: ${names.join(', ')}` : ''}.` : 'Few seem to notice.') +
    (loss.relieved.length ? ` ${loss.relieved.length} ${loss.relieved.length === 1 ? 'feels' : 'feel'} something closer to relief.` : '') +
    estate;
  ev.effects = effects;
  // Those hit hardest are news in their own right.
  for (const { p: o, g } of loss.grieving.slice(0, 2)) {
    if (g.intensity < 45) continue;
    emit(S, {
      category: 'personal',
      kind: 'grief',
      title: mode === 'died' ? 'In mourning' : 'Left behind',
      text:
        mode === 'died'
          ? `${o.name} has lost ${o.gender === 'f' ? 'her' : o.gender === 'm' ? 'his' : 'their'} ${g.role}, ${p.name}, and ${GRIEF_STYLE_TEXT[g.style]}.`
          : `${o.name} cannot account for the absence of ${o.gender === 'f' ? 'her' : o.gender === 'm' ? 'his' : 'their'} ${g.role}, ${p.name}.`,
      actors: [o.id],
      importance: 2,
      effects: `Grief ${Math.round(g.intensity)} of 100; this will shape what ${o.first} does for weeks.`,
      cause: ev.id,
    });
  }
}

/**
 * Complete erasure: the person is removed and so is every trace that they existed — relationships,
 * memories, events, entries in other people's histories. Nobody reacts, because for everyone left
 * there is nothing to react to. The society's aggregate history (the charts) is left as it was.
 * Returns the number of records amended.
 */
export function obliterate(S: Sim, p: Person): number {
  const { w } = S;
  let amended = 0;
  if (p.alive) {
    ownerGone(S, p);
    leaveJob(w, p);
    w.economy.supply -= p.wealth;
    S.alive = S.alive.filter((x) => x.id !== p.id);
  }
  for (const b of Object.values(w.businesses)) {
    b.ownerIds = b.ownerIds.filter((x) => x !== p.id);
    b.employeeIds = b.employeeIds.filter((x) => x !== p.id);
  }
  for (const key in w.rels) {
    const r = w.rels[key];
    if (r.a !== p.id && r.b !== p.id) continue;
    const o = w.people[r.a === p.id ? r.b : r.a];
    if (o && o.partnerId === p.id) {
      o.partnerId = null;
      o.married = false;
    }
    delete w.rels[key];
    amended++;
  }
  const named = (t: string) => t.includes(p.name);
  const regoal: [Person, 'short' | 'long'][] = [];
  // First names are unique within a town, so a reasoning trace that mentions one mentions this person.
  const word = new RegExp(`(^|[^A-Za-z])${p.first}([^A-Za-z]|$)`);
  const touches = (t: Trace) => t.targetId === p.id || t.aboutId === p.id || t.factors.some((x) => word.test(x.label)) || t.memories.some((x) => word.test(x.text)) || (t.outcome ? word.test(JSON.stringify(t.outcome)) : false);
  for (const id of w.roster) {
    if (id === p.id) continue;
    const o = w.people[id];
    for (const t of [...o.recent, ...o.decisions.map((d) => d.trace).filter((t): t is Trace => !!t)]) t.alts = t.alts.filter((x) => x.targetId !== p.id);
    for (const d of o.decisions) if (d.trace && touches(d.trace)) delete d.trace;
    const n0 = o.memories.length + o.griefs.length + o.timeline.length + o.decisions.length + o.interactions.length;
    o.memories = o.memories.filter((m) => m.about !== p.id && !word.test(m.text));
    o.griefs = o.griefs.filter((g) => g.about !== p.id);
    o.timeline = o.timeline.filter((t) => !named(t.text));
    o.decisions = o.decisions.filter((d) => !named(d.text) && d.trace?.targetId !== p.id && d.trace?.aboutId !== p.id);
    o.interactions = o.interactions.filter((x) => x.withId !== p.id);
    o.recent = o.recent.filter((t) => !touches(t));
    amended += n0 - (o.memories.length + o.griefs.length + o.timeline.length + o.decisions.length + o.interactions.length);
    for (const h of ['short', 'long'] as const) if (o.goals[h].ref === p.id || word.test(o.goals[h].label)) regoal.push([o, h]);
    // What gave a private motive away may have been something done to the erased; the motive stays known, its occasion does not.
    for (const k of DRIVE_KEYS) {
      const r = o.inner.revealed[k];
      if (r && word.test(r.by)) r.by = 'conduct no longer on record';
    }
  }
  const e0 = w.events.length + w.chronicle.length;
  w.events = w.events.filter((e) => !e.actors.includes(p.id) && !named(e.text));
  w.chronicle = w.chronicle.filter((e) => !e.actors.includes(p.id) && !named(e.text));
  amended += e0 - (w.events.length + w.chronicle.length);
  for (const k in w.marks) if ((w.marks as unknown as Record<string, unknown>)[k] === p.id) delete (w.marks as unknown as Record<string, unknown>)[k];
  w.promises = w.promises.filter((x) => x.from !== p.id && x.to !== p.id);
  // Blood ties, children and the threads of story are amended too.
  for (const id of w.roster) {
    const o = w.people[id];
    if (o.kin.some((k) => k.id === p.id)) o.kin = o.kin.filter((k) => k.id !== p.id);
    if (o.burden && word.test(o.burden.text)) delete o.burden;
  }
  for (const key in w.rels) {
    const r = w.rels[key];
    if (r.log) r.log = r.log.filter((x) => !named(x.text) && !word.test(x.text));
    if (r.strainWhy && (r.strainWhy.who === p.id || word.test(r.strainWhy.text))) delete r.strainWhy;
    if (r.elder === p.id) delete r.elder;
  }
  for (const m of w.minors) {
    m.parents = m.parents.filter((x) => x !== p.id);
    if (m.guardian === p.id) m.guardian = m.parents.find((x) => w.people[x]?.alive && x !== p.id) ?? null;
  }
  w.stories = w.stories.filter((s) => !s.cast.includes(p.id) && !named(s.title));
  for (const s of w.stories) s.beats = s.beats.filter((b) => !named(b.text));
  const live = new Set(w.events.filter((e) => !e.actors.includes(p.id) && !named(e.text)).map((e) => e.id));
  for (const e of w.events) if (e.cause !== undefined && !live.has(e.cause)) delete e.cause;
  w.news = w.news.filter((n) => n.about !== p.id && n.other !== p.id);
  for (const n of w.news) {
    n.knowers = n.knowers.filter((x) => x !== p.id);
    n.wave = n.wave.filter((x) => x !== p.id);
  }
  w.circles = w.circles.filter((c) => c.leaderId !== p.id);
  for (const c of w.circles) {
    c.members = c.members.filter((x) => x !== p.id);
    if (c.backs === p.id) delete c.backs;
  }
  const pol = w.politics;
  pol.candidates = pol.candidates.filter((c) => c.id !== p.id);
  for (const c of pol.candidates) c.endorsements = c.endorsements.filter((x) => x !== p.id);
  pol.terms = pol.terms.filter((t) => t.leaderId !== p.id);
  if (pol.leaderId === p.id) pol.leaderId = null;
  w.roster = w.roster.filter((x) => x !== p.id);
  delete w.people[p.id];
  S.byPerson.delete(p.id);
  for (const [id, list] of S.byPerson)
    S.byPerson.set(
      id,
      list.filter((r) => r.a !== p.id && r.b !== p.id),
    );
  // An ambition that concerned them has lost its object; those who held one find another.
  for (const [o, h] of regoal) o.goals[h] = h === 'short' ? chooseShortGoal(S, o) : chooseLongGoal(w, S.rng, o);
  return amended;
}

// ---------------------------------------------------------------------------
// Fortune, good and ill
// ---------------------------------------------------------------------------

function personalFortunes(S: Sim) {
  const { w, rng } = S;
  const e = w.economy;
  for (const p of [...S.alive]) {
    if (!p.alive) continue;
    const roll = rng.next();
    if (roll < 0.002) {
      const gain = Math.round(Math.min(S.need * rng.range(15, 50), e.bank * 0.1));
      if (gain < S.need * 5) continue;
      e.bank -= gain;
      p.wealth += gain;
      mood(p, 'happiness', 9);
      emit(S, { category: 'personal', kind: 'windfall', title: 'Unexpected fortune', text: `${p.name} ${rng.pick(['has inherited', 'was left', 'has come into'])} ${cr(gain)} ${rng.pick(['from a distant relative', 'from a long-forgotten investment', 'under the will of an old employer'])}.`, actors: [p.id], importance: 2, effects: `Wealth +${cr(gain)}.` });
    } else if (roll < 0.002 + 0.0025 * (1.7 - 1.4 * tr(p, 'conscientiousness'))) {
      // Mishaps find the careless more often, and cost them more: the roof unmended, the door unlocked.
      const cost = Math.round(Math.min(p.wealth * 0.3, S.need * rng.range(8, 30)) * (1.3 - 0.6 * tr(p, 'conscientiousness')));
      if (cost < S.need * 3) continue;
      const kind = rng.pick(['roof', 'illness', 'theft'] as const);
      p.wealth -= cost;
      const sector = kind === 'roof' ? 'craft' : kind === 'illness' ? 'health' : null;
      const firms = sector ? aliveBusinesses(w).filter((b) => b.sector === sector) : [];
      if (firms.length) rng.pick(firms).cash += cost;
      else e.bank += cost;
      mood(p, 'stress', 10 + tr(p, 'neuroticism') * 8);
      mood(p, 'happiness', -6);
      const what = kind === 'roof' ? `paid ${cr(cost)} for urgent repairs after a storm` : kind === 'illness' ? `spent ${cr(cost)} on treatment for a sudden illness` : `was robbed of ${cr(cost)} on the eastern road`;
      emit(S, { category: 'personal', kind: 'loss', title: 'Financial loss', text: `${p.name} ${what}.`, actors: [p.id], importance: 2, effects: `Wealth −${cr(cost)}; stress up.` });
    } else if (roll < 0.009 && !p.job) {
      // A proprietor who thinks well of them makes room.
      const offers = (S.byPerson.get(p.id) ?? [])
        .filter((r) => r.affinity > 25)
        .map((r) => ownsBusiness(w, w.people[r.a === p.id ? r.b : r.a]))
        .filter((b) => b && b.cash > S.need * 40 && b.strain < 2);
      const b = offers[0];
      if (b) {
        const owner = w.people[b.ownerIds[0]];
        hire(w, b, p);
        bump(S, p, owner, { aff: 8, tA: 8, kind: 'coop' });
        remember(S, p, 'help', owner, `${owner.name} made room at ${b.name} out of friendship, when there was no work to be had.`, 58);
        mood(p, 'happiness', 10);
        emit(S, { category: 'personal', kind: 'opportunity', title: 'An unexpected opportunity', text: `${owner.name} has found a place for ${p.name} at ${b.name}, out of friendship.`, actors: [p.id, owner.id], importance: 2, effects: `${p.first} is employed again.` });
      }
    } else if (p.mood.stress > 88 && rng.chance(0.07)) {
      mood(p, 'stress', -22);
      mood(p, 'motivation', -15);
      p.activity = 'In a state of collapse';
      p.location = p.home;
      let extra = '';
      if (p.job && !ownsBusiness(w, p) && tr(p, 'conscientiousness') < 0.5 && !p.office) {
        leaveJob(w, p);
        extra = ' and has walked out of their job';
      }
      emit(S, { category: 'personal', kind: 'burnout', title: 'Breaking point', text: `${p.name} has broken under the strain${extra}.`, actors: [p.id], importance: 2, effects: 'Motivation −15; a forced rest.' });
    } else if (p.mood.happiness < 26 && p.mood.satisfaction < 35 && tr(p, 'openness') > 0.55 && w.day - p.goals.long.setDay > 40 && rng.chance(0.04)) {
      const old = p.goals.long;
      p.goals.long = chooseLongGoal(w, rng, p, old.type);
      mood(p, 'motivation', 14);
      emit(S, { category: 'personal', kind: 'epiphany', title: 'A change of heart', text: `${p.name} has given up trying to ${old.label.toLowerCase()}, and resolved instead to ${p.goals.long.label.toLowerCase()}.`, actors: [p.id], importance: 2, effects: 'A new long-term ambition; motivation +14.' });
    }
  }
}

function population(S: Sim) {
  const { w, rng } = S;
  if (w.day % YEAR === 0) for (const p of S.alive) p.age++;
  for (const p of [...S.alive]) {
    if (p.age > 58 && rng.chance(Math.max((p.age - 68) * 0.0005, (p.age - 58) ** 2 * 0.000011))) {
      removePerson(S, p, 'died', `${p.name} has died peacefully at the age of ${p.age}, after ${w.day - p.arrivedDay} recorded days in ${w.name}.`);
    } else if (!p.office && !p.married && !w.minors.some((m) => m.guardian === p.id) && ((p.mood.happiness < 22 && p.hardship > 5) || (p.mood.happiness < 18 && p.mood.loneliness > 72)) && rng.chance(0.035)) {
      removePerson(S, p, 'left', `${p.name} has left ${w.name} for good — ${p.hardship > 5 ? 'driven out by poverty' : 'worn down by loneliness'}.`);
    }
  }
  const n = S.alive.length;
  // A larger town draws more newcomers, and loses its attraction as it fills.
  if (n < scaled(48) && rng.chance((n < scaled(34) ? 0.03 : 0.007) * TOWN_SCALE)) arrive(S);
}

/** Step 10 of the day. */
export function generateEvents(S: Sim) {
  const { w, rng } = S;
  economicCycle(S);

  if (w.day % SEASON === 0) {
    festival(S);
    emit(S, { category: 'social', kind: 'season', title: `${SEASONS[Math.floor((w.day % YEAR) / SEASON)]} begins`, text: `The season turns in ${w.name}.`, importance: 1 });
  } else if (w.day - w.lastFestivalDay > 18 && rng.chance(0.05)) {
    const joy = S.alive.reduce((s, p) => s + p.mood.happiness, 0) / Math.max(1, S.alive.length);
    if (joy > 62) festival(S, rng.pick(['an impromptu street supper', 'a dance in the square', 'a riverside picnic']));
  }

  for (const p of S.alive) {
    if (p.record.secrets > 0 && rng.chance(p.record.secrets * 0.004 * (0.5 + p.influence / 100))) scandal(S, p);
  }
  if (rng.chance(0.0015)) epidemic(S);
  if (rng.chance(0.0015)) fire(S);
  personalFortunes(S);
  population(S);
}
