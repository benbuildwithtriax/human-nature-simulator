import { clamp, emit, mood, ownsBusiness, tr, type Sim } from './core';
import { PLEDGE_LABEL } from './data';
import { bump, ensureRel } from './relationships';
import type { Person, Pledge } from './types';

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
  return ((r?.affinity ?? 0) / 100) * 1.3 + ((cand.reputation - 50) / 50) * 0.8 + (cand.influence / 100) * 0.5 + align * 0.6 + endorsements * 0.12 + S.rng.range(-0.25, 0.25);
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
    bump(S, loser, win, { aff: -4 - tr(loser, 'neuroticism') * 6 + tr(loser, 'agreeableness') * 4 });
  }
  applyPolicy(S, ranked[0].c.pledge, win);
  pol.candidates = [];
  pol.campaignOpen = false;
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

  const until = pol.nextElectionDay - w.day;
  if (until === CAMPAIGN && !pol.campaignOpen) openCampaign(S);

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
