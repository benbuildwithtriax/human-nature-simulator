import { clamp, cr, emit, mood, ownsBusiness, recordDecision, tr, type Sim } from './core';
import { PLEDGE_LABEL } from './data';
import { dr } from './inner';
import { remember } from './memory';
import { avgTrust, bump, ensureRel } from './relationships';
import type { Circle, Person, Pledge, World } from './types';

export const TERM = 60;
const CAMPAIGN = 10;

const POLICY: Record<Pledge, { tax: number; welfare: number; line: string }> = {
  welfare: { tax: 0.21, welfare: 0.85, line: 'higher taxes to fund a generous dole' },
  growth: { tax: 0.1, welfare: 0.45, line: 'lower taxes and public contracts for local business' },
  order: { tax: 0.15, welfare: 0.6, line: 'steady taxes and a balanced purse' },
};

const pledgeFor = (p: Person): Pledge => (tr(p, 'empathy') > 0.6 && tr(p, 'empathy') >= tr(p, 'ambition') - 0.1 ? 'welfare' : tr(p, 'ambition') > 0.6 || tr(p, 'riskTolerance') > 0.62 ? 'growth' : 'order');

export function applyPolicy(S: Sim, pledge: Pledge, by: Person | null, announce = true) {
  const pol = S.w.politics;
  const changed = pol.pledge !== pledge || Math.abs(pol.taxRate - POLICY[pledge].tax) > 0.001;
  pol.pledge = pledge;
  pol.taxRate = POLICY[pledge].tax;
  pol.welfareRate = POLICY[pledge].welfare;
  if (changed && announce)
    emit(S, {
      category: 'political',
      kind: 'policy',
      title: `Policy change: ${PLEDGE_LABEL[pledge]}`,
      text: `${by ? `Steward ${by.name} has` : 'The Assembly has'} set a new course — ${POLICY[pledge].line}.`,
      actors: by ? [by.id] : [],
      importance: 2,
      effects: `Tax rate ${Math.round(pol.taxRate * 100)}%; welfare at ${Math.round(pol.welfareRate * 100)}% of the cost of living.`,
    });
}

function support(S: Sim, voter: Person, cand: Person, pledge: Pledge, endorsements: number): number {
  const r = S.w.rels[voter.id < cand.id ? `${voter.id}|${cand.id}` : `${cand.id}|${voter.id}`];
  const days = voter.wealth / S.need;
  const align = pledge === 'welfare' ? (days < 25 || !voter.job ? 1 : tr(voter, 'empathy') - 0.5) : pledge === 'growth' ? (ownsBusiness(S.w, voter) || days > 90 ? 1 : tr(voter, 'ambition') - 0.5) : tr(voter, 'conscientiousness') + tr(voter, 'neuroticism') - 0.9;
  // People tend to vote with their circle — the more so the closer they are to whoever leads it.
  let loyalty = 0;
  const circle = S.w.circles.find((c) => c.backs === cand.id && c.members.includes(voter.id));
  if (circle) {
    const lr = S.w.rels[voter.id < circle.leaderId ? `${voter.id}|${circle.leaderId}` : `${circle.leaderId}|${voter.id}`];
    loyalty = voter.id === circle.leaderId ? 0.6 : 0.45 * clamp((lr?.affinity ?? 20) / 60, 0.3, 1);
  }
  return ((r?.affinity ?? 0) / 100) * 1.3 + ((cand.reputation - 50) / 50) * 0.8 + (cand.influence / 100) * 0.5 + align * 0.6 + endorsements * 0.12 + loyalty + S.rng.range(-0.25, 0.25);
}

export function installLeader(S: Sim, p: Person, pledge: Pledge, how: string) {
  const { w } = S;
  const pol = w.politics;
  const prev = pol.leaderId ? w.people[pol.leaderId] : null;
  if (prev && prev.id !== p.id) {
    prev.office = null;
    mood(prev, 'confidence', -10);
    mood(prev, 'happiness', -8);
  }
  const last = pol.terms[pol.terms.length - 1];
  if (last && !last.to) last.to = w.day;
  pol.leaderId = p.id;
  pol.leaderSince = w.day;
  pol.graft = 0;
  pol.terms.push({ leaderId: p.id, from: w.day, pledge });
  p.office = 'Steward';
  mood(p, 'confidence', 14);
  mood(p, 'happiness', 10);
  mood(p, 'satisfaction', 10);
  p.record.wins++;
  void how;
}

export function holdElection(S: Sim, snap = false) {
  const { w, rng } = S;
  const pol = w.politics;
  let cands = pol.candidates.filter((c) => w.people[c.id]?.alive);
  if (cands.length < 2) {
    openCampaign(S, true);
    cands = pol.candidates;
  }
  if (!cands.length) return;
  const tally = new Map<string, number>(cands.map((c) => [c.id, 0]));
  for (const v of S.alive) {
    const pick = cands.map((c) => ({ c, s: v.id === c.id ? 9 : support(S, v, w.people[c.id], c.pledge, c.endorsements.length) })).sort((a, b) => b.s - a.s)[0];
    tally.set(pick.c.id, tally.get(pick.c.id)! + 1);
  }
  const ranked = cands.map((c) => ({ c, votes: tally.get(c.id)! })).sort((a, b) => b.votes - a.votes || rng.range(-1, 1));
  const win = w.people[ranked[0].c.id];
  const incumbent = pol.leaderId === win.id;
  const result = ranked.map((x) => `${w.people[x.c.id].name} ${x.votes}`).join(' · ');
  installLeader(S, win, ranked[0].c.pledge, 'election');
  remember(S, win, 'achievement', null, `${incumbent ? 'Returned' : 'Elected'} Steward of ${w.name}.`, 80);
  emit(S, {
    category: 'political',
    kind: 'election',
    title: snap ? 'Snap election' : 'Election day',
    text: `${win.name} has ${incumbent ? 'been returned as' : 'been elected'} Steward of ${w.name} on a platform of ${PLEDGE_LABEL[ranked[0].c.pledge]}. The count: ${result}.`,
    actors: ranked.map((x) => x.c.id),
    importance: 3,
    effects: `${win.first} gains office, a stipend and influence.`,
  });
  // Defeat stings, and the defeated remember who beat them.
  for (const x of ranked.slice(1)) {
    const loser = w.people[x.c.id];
    mood(loser, 'confidence', -7);
    mood(loser, 'happiness', -5);
    loser.record.losses++;
    remember(S, loser, 'humiliation', win, `Lost the election for Steward to ${win.name}, in front of everyone.`, 38);
    bump(S, loser, win, { aff: -4 - tr(loser, 'neuroticism') * 6 + tr(loser, 'agreeableness') * 4 });
  }
  applyPolicy(S, ranked[0].c.pledge, win);
  pol.candidates = [];
  pol.campaignOpen = false;
  for (const c of w.circles) delete c.backs;
  pol.nextElectionDay = w.day + TERM;
  pol.approval = 58;
}

export function openCampaign(S: Sim, quiet = false) {
  const { w, rng } = S;
  const pol = w.politics;
  const appetite = (p: Person) => tr(p, 'ambition') * 0.8 + tr(p, 'assertiveness') * 0.5 + tr(p, 'extraversion') * 0.3 + p.influence / 100 + (p.goals.long.type === 'politics' ? 0.8 : 0) + (p.office ? 0.6 : 0) + rng.range(0, 0.4);
  const field = [...S.alive]
    .filter((p) => p.age >= 25)
    .sort((a, b) => appetite(b) - appetite(a))
    .slice(0, rng.int(3, 4));
  pol.candidates = field.map((p) => ({ id: p.id, pledge: pledgeFor(p), endorsements: [] }));
  pol.campaignOpen = true;
  if (!quiet)
    emit(S, {
      category: 'political',
      kind: 'campaign',
      title: 'The campaign opens',
      text: `Nominations are in for Steward: ${field.map((p, i) => `${p.name} (${PLEDGE_LABEL[pol.candidates[i].pledge]})`).join(', ')}. The vote is in ${pol.nextElectionDay - w.day} days.`,
      actors: field.map((p) => p.id),
      importance: 2,
    });
}

/** Daily political life: approval, campaigns, alliances, disputes, elections. */
export function runPolitics(S: Sim) {
  const { w, rng } = S;
  const pol = w.politics;
  const leader = pol.leaderId ? w.people[pol.leaderId] : null;

  if (!leader || !leader.alive) {
    if (leader) leader.office = null;
    pol.leaderId = null;
    if (S.alive.length >= 3) {
      emit(S, { category: 'political', kind: 'vacancy', title: 'The Steward’s chair stands empty', text: `With no Steward in office, ${w.name} goes to the polls at once.`, importance: 2 });
      openCampaign(S, true);
      holdElection(S, true);
    }
    return;
  }

  // Approval tracks how people feel about the Steward and about their own lot.
  let feeling = 0;
  let mis = 0;
  for (const p of S.alive) {
    const r = w.rels[p.id < leader.id ? `${p.id}|${leader.id}` : `${leader.id}|${p.id}`];
    feeling += r?.affinity ?? 0;
    mis += p.mood.happiness;
  }
  const n = Math.max(1, S.alive.length);
  const target = clamp(22 + leader.reputation * 0.35 + (feeling / n) * 0.5 + (mis / n - 50) * 0.9 - (w.economy.austerity ? 12 : 0));
  pol.approval += (target - pol.approval) * 0.08;

  if (w.day % 5 === 0 || !w.circles.length) updateCircles(S);

  // Power works on those who hold it. The longer in the chair, the more it is theirs to keep —
  // and, for those without firm scruples, the more the public purse looks like their own.
  const tenure = w.day - pol.leaderSince;
  if (tenure > 15) {
    leader.inner.drives.control = Math.min(97, leader.inner.drives.control + 0.06);
    const temptation = 0.012 * Math.pow(1 - tr(leader, 'honesty'), 2) * (1 + Math.max(0, dr(leader, 'control'))) * (1 - leader.inner.drives.principle / 100) * 2;
    if (w.economy.treasury > S.need * 200 && rng.chance(temptation)) {
      const take = Math.round(Math.min(w.economy.treasury * 0.04, S.need * 40));
      w.economy.treasury -= take;
      leader.wealth += take;
      leader.record.secrets += 3;
      pol.graft += take;
      recordDecision(S, leader, `Quietly diverted ${cr(take)} from the public purse.`, ['long tenure', 'few scruples', 'the habit of power']);
    }
  }

  const until = pol.nextElectionDay - w.day;
  if (until === CAMPAIGN && !pol.campaignOpen) openCampaign(S);

  // Four days out, circles that have not been courted make up their own minds.
  if (pol.campaignOpen && until === 4) {
    for (const c of w.circles) {
      if (c.backs || pol.candidates.some((x) => x.id === c.leaderId)) continue;
      const lead = w.people[c.leaderId];
      if (!lead?.alive) continue;
      const ranked = pol.candidates.map((x) => ({ x, s: support(S, lead, w.people[x.id], x.pledge, x.endorsements.length) })).sort((a, b) => b.s - a.s);
      if (!ranked.length || ranked[0].s < 0.35) continue;
      c.backs = ranked[0].x.id;
      if (!ranked[0].x.endorsements.includes(lead.id)) ranked[0].x.endorsements.push(lead.id);
      if (c.members.length >= 5) emit(S, { category: 'political', kind: 'endorsement', title: 'A circle declares', text: `${lead.name} and a circle of ${c.members.length} have come out for ${w.people[c.backs].name}.`, actors: [lead.id, c.backs], importance: 1 });
    }
  }

  // Alliances: a trailing candidate may stand down for a friend.
  if (pol.campaignOpen && until > 1 && until < CAMPAIGN - 2 && pol.candidates.length > 2 && rng.chance(0.14)) {
    const weakest = [...pol.candidates].sort((a, b) => w.people[a.id].influence - w.people[b.id].influence)[0];
    const from = w.people[weakest.id];
    const ally = pol.candidates
      .filter((c) => c.id !== weakest.id)
      .map((c) => ({ c, r: ensureRel(S, from, w.people[c.id]) }))
      .sort((a, b) => b.r.affinity - a.r.affinity)[0];
    if (ally && ally.r.affinity > 12) {
      const to = w.people[ally.c.id];
      pol.candidates = pol.candidates.filter((c) => c.id !== weakest.id);
      ally.c.endorsements.push(from.id);
      bump(S, from, to, { aff: 8, tA: 4, tB: 8, kind: 'coop' });
      emit(S, { category: 'political', kind: 'alliance', title: 'A political alliance', text: `${from.name} has withdrawn from the race and thrown their support behind ${to.name}.`, actors: [from.id, to.id], importance: 2, effects: `${to.first} inherits ${from.first}’s supporters.` });
    }
  }

  if (w.day >= pol.nextElectionDay) {
    holdElection(S);
    return;
  }

  // Leadership dispute: an unpopular Steward invites a challenge.
  if (!pol.campaignOpen && w.day - pol.leaderSince > 12 && until > 12 && pol.approval < 38 && rng.chance(0.07)) {
    const challenger = [...S.alive]
      .filter((p) => p.id !== leader.id && p.age >= 25 && p.reputation > leader.reputation)
      .sort((a, b) => b.influence + tr(b, 'ambition') * 30 - (a.influence + tr(a, 'ambition') * 30))[0];
    if (!challenger) return;
    const council = [...S.alive].sort((a, b) => b.influence - a.influence).slice(0, 9);
    let forChallenger = 0;
    for (const v of council) {
      if (v.id === challenger.id) forChallenger++;
      else if (v.id !== leader.id && support(S, v, challenger, pledgeFor(challenger), 0) > support(S, v, leader, pol.pledge, 0)) forChallenger++;
    }
    bump(S, challenger, leader, { aff: -14, tB: -10, kind: 'conflict' });
    if (forChallenger >= 5) {
      const pledge = pledgeFor(challenger);
      installLeader(S, challenger, pledge, 'dispute');
      leader.reputation = clamp(leader.reputation - 5);
      remember(S, leader, 'humiliation', challenger, `Deposed as Steward by ${challenger.name} before the council.`, 76);
      remember(S, challenger, 'achievement', null, `Deposed ${leader.name} and took the Steward’s chair.`, 78);
      emit(S, {
        category: 'political',
        kind: 'dispute',
        title: 'The Steward is deposed',
        text: `With approval at ${Math.round(pol.approval)}%, ${challenger.name} challenged ${leader.name} before the council and won ${forChallenger} votes to ${9 - forChallenger}. ${challenger.first} is the new Steward.`,
        actors: [challenger.id, leader.id],
        importance: 3,
        effects: `${leader.first} loses office; a new platform takes effect.`,
      });
      applyPolicy(S, pledge, challenger);
      pol.approval = 55;
    } else {
      pol.approval += 4;
      mood(challenger, 'confidence', -6);
      remember(S, challenger, 'humiliation', leader, `Challenged Steward ${leader.name} before the council, and lost.`, 46);
      emit(S, { category: 'political', kind: 'dispute', title: 'Leadership dispute', text: `${challenger.name} challenged Steward ${leader.name} before the council, and lost ${forChallenger} votes to ${9 - forChallenger}. The two are now openly at odds.`, actors: [challenger.id, leader.id], importance: 2, effects: 'Relations between them sour.' });
    }
    return;
  }

  // The Steward reacts to the state of the purse, according to temperament.
  if (!pol.campaignOpen && w.day % 15 === 0 && w.day - pol.leaderSince > 10) {
    if (w.economy.austerity && pol.pledge === 'growth') applyPolicy(S, 'order', leader);
    else if (w.economy.phase === 'recession' && pol.pledge === 'order' && tr(leader, 'empathy') > 0.58) applyPolicy(S, 'welfare', leader);
    else if (w.economy.phase === 'boom' && pol.pledge === 'welfare' && tr(leader, 'ambition') > 0.6) applyPolicy(S, 'growth', leader);
  }
}

// ---------------------------------------------------------------------------
// Social circles and the sources of power
// ---------------------------------------------------------------------------

/**
 * Find the circles the society has sorted itself into. Nobody is assigned to one: a circle is a
 * group of three or more joined by ties in which each person counts the other among their closest
 * few friends, and trusts them. Reading only mutual closest-friend ties keeps circles small and
 * distinct even in a town where most people are on good terms with most others.
 */
export function updateCircles(S: Sim) {
  const { w } = S;
  const closest = (k: number) => {
    const top = new Map<string, Set<string>>();
    for (const p of S.alive) {
      const mine = (S.byPerson.get(p.id) ?? [])
        .filter((r) => r.affinity >= 42 && avgTrust(r) >= 50)
        .sort((x, y) => y.affinity - x.affinity || (x.a + x.b < y.a + y.b ? -1 : 1))
        .slice(0, k)
        .map((r) => (r.a === p.id ? r.b : r.a));
      top.set(p.id, new Set(mine));
    }
    return top;
  };
  const groupsOf = (ids: string[], top: Map<string, Set<string>>) => {
    const inSet = new Set(ids);
    const seen = new Set<string>();
    const out: string[][] = [];
    for (const id of ids) {
      if (seen.has(id)) continue;
      const group: string[] = [];
      const stack = [id];
      seen.add(id);
      while (stack.length) {
        const x = stack.pop()!;
        group.push(x);
        for (const o of top.get(x) ?? []) if (inSet.has(o) && !seen.has(o) && top.get(o)?.has(x)) (seen.add(o), stack.push(o));
      }
      out.push(group);
    }
    return out;
  };
  const top3 = closest(3);
  const top2 = closest(2);
  const groups: string[][] = [];
  // A sprawling group is really several: split it on its tightest ties.
  for (const g of groupsOf(S.alive.map((p) => p.id), top3)) groups.push(...(g.length > 8 ? groupsOf(g, top2) : [g]));
  const prev = new Map(w.circles.map((c) => [c.leaderId, c]));
  const next: Circle[] = [];
  for (const ids of groups) {
    if (ids.length < 3) continue;
    const members = ids.map((id) => w.people[id]);
    const leader = [...members].sort((x, y) => y.influence - x.influence || (x.id < y.id ? -1 : 1))[0];
    const was = prev.get(leader.id);
    next.push({ id: leader.id, leaderId: leader.id, members: ids, ...(was?.backs ? { backs: was.backs } : {}) });
  }
  next.sort((x, y) => y.members.length - x.members.length);
  w.circles = next;
}

export function circleOf(w: World, id: string): Circle | undefined {
  return w.circles.find((c) => c.members.includes(id));
}

/** Where a person's influence comes from. The total is the target their influence moves toward. */
export interface Power {
  reputation: number;
  wealth: number;
  connections: number;
  charisma: number;
  office: number;
  enterprise: number;
  circle: number;
  total: number;
}

export function powerOf(w: World, p: Person, wealthRank: number, reach: number): Power {
  const firm = ownsBusiness(w, p);
  const c = circleOf(w, p.id);
  const parts = {
    reputation: p.reputation * 0.38,
    wealth: wealthRank * 22,
    connections: Math.min(reach, 14) * 1.5,
    charisma: tr(p, 'extraversion') * 11 + tr(p, 'assertiveness') * 6,
    office: p.office ? 16 : 0,
    enterprise: firm ? 5 + firm.employeeIds.length * 0.8 : 0,
    circle: c ? (c.leaderId === p.id ? Math.min(c.members.length - 1, 10) * 1.1 : 1.5) : 0,
  };
  return { ...parts, total: clamp(parts.reputation + parts.wealth + parts.connections + parts.charisma + parts.office + parts.enterprise + parts.circle - 11) };
}

/** Power breakdown computed on demand (for the interface). */
export function powerFor(w: World, p: Person): Power {
  let poorer = 0;
  let n = 0;
  for (const id of w.roster) {
    const o = w.people[id];
    if (!o.alive || o.id === p.id) continue;
    n++;
    if (o.wealth < p.wealth) poorer++;
  }
  let reach = 0;
  for (const key in w.rels) {
    const r = w.rels[key];
    if ((r.a === p.id || r.b === p.id) && r.affinity > 15 && avgTrust(r) > 40 && w.people[r.a].alive && w.people[r.b].alive) reach++;
  }
  return powerOf(w, p, n ? poorer / n : 0.5, reach);
}
