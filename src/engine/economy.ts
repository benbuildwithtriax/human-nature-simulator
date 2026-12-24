/**
 * A closed miniature economy. Crowns are never created or destroyed here: households spend at
 * businesses, businesses pay wages, taxes and dividends, the treasury pays public salaries and
 * welfare, and the Commons Bank absorbs losses and funds contracts and windfalls.
 */
import { BASE_NEED, aliveBusinesses, clamp, cr, emit, learn, leaveJob, lerp, mood, recentEvent, recentKind, recordDecision, tr, type Sim } from './core';
import { SECTOR_DEMAND } from './data';
import { wageFor } from './generator';
import { CHILD_COST, childLoad, kinTie } from './kin';
import { remember } from './memory';
import { spread } from './news';
import { bump, ensureRel, trustOf } from './relationships';
import type { Business, EconomicPhase, Person } from './types';

const PROPENSITY: Record<EconomicPhase, number> = { stable: 1, boom: 1.4, recession: 0.4, inflation: 1.1, collapse: 0.3, jobcrisis: 0.7, recovery: 1.05 };
/** Share of household spending that never reaches local tills (hoarding, flight to safety). */
const LEAK: Record<EconomicPhase, number> = { stable: 0, boom: 0, recession: 0.2, inflation: 0.05, collapse: 0.3, jobcrisis: 0.14, recovery: 0 };
const PRICE_PRESSURE: Record<EconomicPhase, number> = { stable: 1, boom: 1.06, recession: 0.96, inflation: 1.32, collapse: 0.92, jobcrisis: 0.98, recovery: 1 };

/** Share of the cost of living a firm must earn each proprietor to be worth keeping open. */
const LIVING = 0.9;

export function closeBusiness(S: Sim, b: Business, why: string) {
  const { w } = S;
  if (!b.alive) return;
  b.alive = false;
  b.closedDay = w.day;
  const staff = b.employeeIds.map((id) => w.people[id]);
  for (const p of staff) {
    p.job = null;
    remember(S, p, 'loss', null, `Lost a position when ${b.name} closed.`, 40);
    mood(p, 'stress', 14);
    mood(p, 'happiness', -8);
  }
  b.employeeIds = [];
  const owners = b.ownerIds.map((id) => w.people[id]).filter((o) => o.alive);
  for (const o of owners) {
    o.wealth += b.cash / owners.length;
    o.job = null;
    remember(S, o, 'loss', null, `${b.name} failed, and the savings staked on it went with it.`, 78);
    o.reputation = clamp(o.reputation - 4);
    mood(o, 'happiness', -14);
    mood(o, 'confidence', -14);
    mood(o, 'stress', 16);
    o.record.losses++;
  }
  if (!owners.length) w.economy.treasury += b.cash;
  b.cash = 0;
  for (const key in w.rels) if (w.rels[key].businessId === b.id) w.rels[key].businessId = null;
  const blow = (owners[0] && recentEvent(w, owners[0].id, ['fire', 'pricewar', 'poaching', 'betrayal', 'warning'], 60)) ?? recentKind(w, DOWNTURNS, 50);
  emit(S, {
    category: 'economic',
    cause: blow?.id,
    kind: 'bankruptcy',
    title: 'Doors closed',
    text: `${b.name} has closed ${why}.${staff.length ? ` ${staff.length} ${staff.length === 1 ? 'person is' : 'people are'} out of work.` : ''}`,
    actors: [...owners.map((o) => o.id), ...staff.map((p) => p.id)],
    importance: 3,
    effects: `${staff.length} jobs lost; proprietors’ reputation −4.`,
  });
}

const DOWNTURNS = ['phase:recession', 'phase:collapse', 'phase:jobcrisis', 'phase:inflation'];

/** Called when a proprietor leaves the world. */
export function ownerGone(S: Sim, p: Person, cause?: number) {
  const { w } = S;
  for (const b of aliveBusinesses(w)) {
    if (!b.ownerIds.includes(p.id)) continue;
    b.ownerIds = b.ownerIds.filter((x) => x !== p.id);
    if (b.ownerIds.length) continue;
    // Family first: a spouse or grown child who can be spared; otherwise the most able hand in the shop.
    const staff = b.employeeIds.map((id) => w.people[id]);
    const family = [...(p.married && p.partnerId ? [w.people[p.partnerId]] : []), ...p.kin.filter((k) => k.tie === 'child' || k.tie === 'sibling').map((k) => w.people[k.id])].filter((x) => x?.alive && !x.office && !(x.job && x.job.wage === 0 && x.job.employer !== b.id));
    const claim = (x: Person) => x.skill + (staff.includes(x) ? 25 : 0) + (kinTie(p, x.id) === 'child' ? 12 : 0) + (w.rels[x.id < p.id ? `${x.id}|${p.id}` : `${p.id}|${x.id}`]?.affinity ?? 0) * 0.3;
    const kinHeir = family.sort((x, y) => claim(y) - claim(x))[0];
    const heir = kinHeir ?? staff.sort((x, y) => y.skill - x.skill)[0];
    if (heir) {
      if (heir.job && heir.job.employer !== b.id) leaveJob(w, heir);
      b.employeeIds = b.employeeIds.filter((x) => x !== heir.id);
      b.ownerIds = [heir.id];
      heir.job = { employer: b.id, title: `Proprietor, ${b.name}`, wage: 0, grade: 1, since: w.day };
      heir.record.daysUnemployed = 0;
      const as = kinHeir ? (p.partnerId === heir.id ? `${p.first}’s ${heir.gender === 'f' ? 'widow' : heir.gender === 'm' ? 'widower' : 'surviving spouse'}` : `${p.first}’s ${kinTie(p, heir.id) === 'child' ? (heir.gender === 'f' ? 'daughter' : heir.gender === 'm' ? 'son' : 'child') : heir.gender === 'f' ? 'sister' : heir.gender === 'm' ? 'brother' : 'sibling'}`) : '';
      emit(S, { category: 'economic', kind: 'succession', title: 'A business changes hands', text: `With ${p.name} gone, ${heir.name}${as ? `, ${as},` : ''} has taken over ${b.name}.`, actors: [heir.id, p.id], importance: 2, cause });
      // A brother or sister who thought the place should have been theirs.
      for (const k of p.kin) {
        const rival = w.people[k.id];
        if (k.tie !== 'child' || !rival?.alive || rival.id === heir.id || kinTie(p, heir.id) !== 'child') continue;
        const sore = tr(rival, 'ambition') * 0.5 + (rival.inner.drives.envy - 50) / 100 + (1 - tr(rival, 'agreeableness')) * 0.35 + (staff.includes(rival) ? 0.25 : 0) + (rival.skill > heir.skill ? 0.2 : 0);
        if (sore < 0.62) continue;
        bump(S, rival, heir, { aff: -26, tA: -14, tB: -8, kind: 'conflict' });
        remember(S, rival, 'humiliation', heir, `Passed over for ${b.name} when ${p.first} died; it went to ${heir.first}.`, 66);
        remember(S, heir, 'conflict', rival, `${rival.first} contested my right to ${b.name}.`, 44);
        mood(rival, 'stress', 10);
        emit(S, { category: 'social', kind: 'inheritance', title: 'A succession disputed', text: `${rival.name} believes ${b.name} should have come to ${rival.gender === 'f' ? 'her' : rival.gender === 'm' ? 'him' : 'them'}, not to ${heir.name}. The two are no longer speaking.`, actors: [rival.id, heir.id], importance: 3, effects: 'Affinity −26 between them; a grievance that will not fade quickly.', cause });
      }
    } else closeBusiness(S, b, `now that ${p.name} is gone`);
  }
}

function layOff(S: Sim, b: Business) {
  const { w } = S;
  const owner = w.people[b.ownerIds[0]];
  const staff = b.employeeIds.map((id) => w.people[id]);
  const value = (p: Person) => p.skill + p.traits.conscientiousness * 0.35 + (w.rels[p.id < owner.id ? `${p.id}|${owner.id}` : `${owner.id}|${p.id}`]?.affinity ?? 0) * 0.5;
  const out = staff.sort((x, y) => value(x) - value(y))[0];
  if (!out) return;
  leaveJob(w, out);
  bump(S, out, owner, { aff: -8 + tr(owner, 'empathy') * 4, tA: -6 });
  remember(S, out, 'loss', owner, `Let go from ${b.name} by ${owner.name}.`, 50);
  mood(out, 'stress', 16);
  mood(out, 'happiness', -9);
  mood(out, 'confidence', -8);
  if (tr(owner, 'empathy') > 0.6) mood(owner, 'stress', 6);
  emit(S, { category: 'economic', kind: 'layoff', title: 'Let go', text: `${owner.name} has let ${out.name} go from ${b.name}; the takings no longer cover the wages.`, actors: [out.id, owner.id], importance: 2, effects: `${out.first} is unemployed; stress +16.`, cause: (recentEvent(w, owner.id, ['fire', 'pricewar', 'poaching'], 40) ?? recentKind(w, DOWNTURNS, 50))?.id });
}

/** Partners: trust, temptation and the occasional hand in the till. */
function partnerDynamics(S: Sim, b: Business) {
  const { w, rng } = S;
  if (b.ownerIds.length < 2) return;
  const [x, y] = b.ownerIds.map((id) => w.people[id]);
  const r = ensureRel(S, x, y);
  for (const [thief, victim] of [
    [x, y],
    [y, x],
  ] as const) {
    const temptation = 0.006 * Math.pow(1 - tr(thief, 'honesty'), 2) * (0.5 + tr(thief, 'ambition')) * (thief.hardship ? 2 : 1) * (1.4 - trustOf(r, thief.id) / 100);
    if (b.cash < S.need * 20 || tr(thief, 'honesty') > 0.5 || !rng.chance(temptation)) continue;
    const take = Math.round(b.cash * 0.35);
    b.cash -= take;
    thief.wealth += take;
    recordDecision(S, thief, `Took ${cr(take)} from the accounts of ${b.name} without telling ${victim.name}.`, ['self-interest', 'flexible scruples']);
    if (rng.chance(0.45 + tr(victim, 'intelligence') * 0.4)) {
      bump(S, thief, victim, { aff: -55, tB: -50, kind: 'betrayal' });
      thief.reputation = clamp(thief.reputation - 10);
      thief.record.betrayals++;
      remember(S, victim, 'betrayal', thief, `${thief.name}, a business partner, took ${cr(take)} from our accounts.`, 92);
      spread(S, thief, victim, -1, 40, `${thief.name} was caught with a hand in the till at ${b.name}.`);
      mood(victim, 'happiness', -12);
      mood(victim, 'stress', 15);
      b.ownerIds = [victim.id];
      thief.job = null;
      r.businessId = null;
      emit(S, {
        category: 'social',
        kind: 'betrayal',
        title: 'Embezzlement',
        text: `${victim.name} discovered that partner ${thief.name} had taken ${cr(take)} from the accounts of ${b.name}. The partnership is over.`,
        actors: [thief.id, victim.id],
        importance: 3,
        effects: `${thief.first} is expelled; reputation −10. ${b.name} loses a third of its cash.`,
      });
      return;
    }
    thief.record.secrets += 3;
  }
  if (r.affinity < -12 && b.ownerIds.length === 2) {
    const [stay, go] = tr(x, 'assertiveness') * 50 + x.wealth / 100 >= tr(y, 'assertiveness') * 50 + y.wealth / 100 ? [x, y] : [y, x];
    const buyout = Math.round(Math.min(b.cash * 0.4, stay.wealth * 0.5 + b.cash * 0.2));
    const fromCash = Math.min(b.cash, buyout);
    b.cash -= fromCash;
    go.wealth += fromCash;
    b.ownerIds = [stay.id];
    go.job = null;
    r.businessId = null;
    emit(S, { category: 'economic', kind: 'dissolution', title: 'A partnership dissolves', text: `${stay.name} and ${go.name} could no longer work together. ${stay.first} keeps ${b.name}; ${go.first} leaves with ${cr(fromCash)}.`, actors: [stay.id, go.id], importance: 3, effects: `${go.first} is out of work.` });
  }
}

/** Step 7 of the day. */
export function runEconomy(S: Sim) {
  const { w, rng } = S;
  const e = w.economy;
  const pol = w.politics;
  const need = S.need;
  for (const p of S.alive) p.earnedToday = 0;

  // 1 — Households spend. Children are fed first.
  let pool = 0;
  const young = childLoad(w);
  for (const p of S.alive) {
    const base = S.need;
    const need = base * (1 + CHILD_COST * (young.get(p.id) ?? 0));
    // The prudent keep a deep reserve before they spend on wants; the careless live close to the edge.
    const cushion = need * (4 + 30 * tr(p, 'conscientiousness'));
    const discretionary = Math.max(0, p.wealth - cushion) * 0.006 * (0.5 + tr(p, 'impulsiveness')) * (1.15 - 0.4 * tr(p, 'conscientiousness')) * PROPENSITY[e.phase];
    const want = need + discretionary;
    const pay = Math.min(p.wealth, want);
    p.wealth -= pay;
    pool += pay;
    if (pay < need * 0.98) {
      p.hardship++;
      p.record.hardshipDays++;
    } else p.hardship = 0;
  }
  const leak = pool * LEAK[e.phase];
  e.bank += leak;
  pool -= leak;
  e.lastSpending = lerp(e.lastSpending || pool, pool, 0.2);

  // 2 — Public money: procurement in good times, stimulus in a boom.
  const firms = aliveBusinesses(w);
  const reserveTarget = need * S.alive.length * 13;
  let publicSpend = 0;
  if (e.treasury > reserveTarget) publicSpend += (e.treasury - reserveTarget) * (pol.pledge === 'growth' ? 0.06 : 0.035);
  e.treasury -= publicSpend;
  if (e.phase === 'boom' || e.phase === 'recovery') {
    const inject = Math.min(e.bank * 0.012, need * 9);
    e.bank -= inject;
    publicSpend += inject;
  }
  if (!firms.length) {
    e.treasury += pool + publicSpend;
  } else {
    // More hands serve more customers: a staffed firm out-trades a one-person shop.
    const appeal = firms.map((b) => (20 + b.quality) * SECTOR_DEMAND[b.sector] * rng.range(0.85, 1.15) * (b.boostUntil > w.day ? b.boost : 1) * Math.pow(1 + b.employeeIds.length, 0.6));
    // Firms in the same trade split that trade's custom.
    const perSector = new Map<string, number>();
    firms.forEach((b) => perSector.set(b.sector, (perSector.get(b.sector) ?? 0) + 1));
    let total = 0;
    firms.forEach((b, i) => {
      appeal[i] /= Math.pow(perSector.get(b.sector)!, 0.85);
      total += appeal[i];
    });

    // 3 — Each firm: takings, tax, wages, dividends, survival.
    firms.forEach((b, i) => {
      const revenue = ((pool + publicSpend) * appeal[i]) / total;
      b.cash += revenue;
      const owners = b.ownerIds.map((id) => w.people[id]);
      const owner = owners[0];
      // Tax on takings, plus ground rent — the fixed cost that makes a crowded market unforgiving.
      const levy = Math.min(b.cash, revenue * pol.taxRate * 0.55 + need * 1.3);
      b.cash -= levy;
      e.treasury += levy;
      let wages = 0;
      let unpaid = 0;
      for (const id of b.employeeIds) {
        const p = w.people[id];
        const gross = p.job!.wage * e.wageIndex;
        if (b.cash >= gross) {
          const tax = gross * pol.taxRate;
          b.cash -= gross;
          e.treasury += tax;
          p.wealth += gross - tax;
          p.earnedToday += gross - tax;
          wages += gross;
        } else {
          unpaid++;
          mood(p, 'stress', 5);
          bump(S, p, owner, { aff: -2, tA: -3 });
        }
      }
      const profit = revenue - levy - wages;
      b.revenue = lerp(b.revenue || revenue, revenue, 0.12);
      b.profit = lerp(b.profit, profit, 0.12);

      const bill = b.employeeIds.reduce((s, id) => s + w.people[id].job!.wage * e.wageIndex, 0) + need * 1.3;
      const reserve = bill * 14 + need * 12;
      if (b.cash > reserve) {
        const payout = (b.cash - reserve) * 0.14;
        b.cash -= payout;
        const tax = payout * pol.taxRate;
        e.treasury += tax;
        for (const o of owners) {
          o.wealth += (payout - tax) / owners.length;
          o.earnedToday += (payout - tax) / owners.length;
        }
      } else if (owner.hardship > 0 && b.cash > need) {
        // A proprietor in need draws a living from the till.
        const draw = Math.min(b.cash, need);
        b.cash -= draw;
        owner.wealth += draw;
        owner.earnedToday += draw;
      }

      // Strain builds when wages go unpaid or the cushion runs thin — and, more slowly,
      // when an established firm no longer earns its proprietors a living.
      // A proprietor with staff to think of accepts a thinner living before cutting — the soft-hearted most of all.
      const floor = b.employeeIds.length ? LIVING * (1.05 - tr(owner, 'empathy') * 0.7) : LIVING;
      const thin = w.day - b.foundedDay > 45 && b.profit < need * owners.length * floor;
      if (unpaid || b.cash < bill * 3 || (b.profit < 0 && b.cash < need * 25)) b.strain += unpaid ? 2 : 1;
      else if (thin) b.strain += 0.25;
      else b.strain = Math.max(0, b.strain - 1);
      if (e.phase === 'jobcrisis' && b.profit < need) b.strain += 0.6;
      if (b.strain >= 6 && b.employeeIds.length) {
        layOff(S, b);
        b.strain -= 3;
        b.openings = 0;
      } else if ((b.strain >= 12 && !b.employeeIds.length && (thin || b.cash < need * 6)) || b.cash < need * 0.5) {
        closeBusiness(S, b, b.cash > need * 6 ? 'because it no longer paid a living' : 'after weeks of losses');
        return;
      }

      // Growing firms post openings.
      const capacity = Math.floor(b.revenue / (need * 3.4));
      if (!b.openings && b.strain === 0 && b.employeeIds.length < Math.min(capacity, 7) && b.profit > need * owners.length * 1.75 && b.cash > reserve * 0.6 && e.phase !== 'recession' && e.phase !== 'collapse') b.openings = 1;

      const staffSkill = b.employeeIds.length ? b.employeeIds.reduce((s, id) => s + w.people[id].skill, 0) / b.employeeIds.length : owner.skill;
      const targetQ = 20 + owner.form * 0.04 + owner.traits.conscientiousness * 0.25 + owner.traits.intelligence * 0.15 + owner.skill * 0.15 + staffSkill * 0.3;
      b.quality = clamp(b.quality + (targetQ - b.quality) * 0.02);
      partnerDynamics(S, b);
    });
  }

  // 4 — The public purse: salaries, the Steward's stipend, welfare.
  const wasAustere = e.austerity;
  // Once belts are tightened they stay tightened until the purse has properly recovered.
  e.austerity = e.treasury < need * S.alive.length * (wasAustere ? 3 : 1.5);
  for (const p of S.alive) {
    if (p.job?.employer === 'public') {
      const gross = p.job.wage * e.wageIndex * (e.austerity ? 0.7 : 1);
      const paid = Math.min(e.treasury, gross);
      const tax = paid * pol.taxRate;
      e.treasury -= paid - tax;
      p.wealth += paid - tax;
      p.earnedToday += paid - tax;
    } else if (!p.job) {
      p.record.daysUnemployed++;
      const dole = Math.min(e.treasury, need * pol.welfareRate * (e.austerity ? 0.5 : 1));
      e.treasury -= dole;
      p.wealth += dole;
      p.earnedToday += dole;
    }
    if (p.office) {
      const stipend = Math.min(e.treasury, need * 1.1);
      e.treasury -= stipend;
      p.wealth += stipend;
      p.earnedToday += stipend;
    }
  }
  if (e.austerity && !wasAustere)
    emit(S, { category: 'economic', kind: 'austerity', title: 'The treasury runs dry', text: `The public purse of ${w.name} is nearly empty. Public salaries and welfare have been cut.`, importance: 3, effects: 'Welfare halved; public wages −30% until the treasury recovers.' });

  // 5 — The Commons Bank recycles its reserve.
  const bankTarget = e.baseSupply * 0.13;
  if (e.bank > bankTarget) {
    const flow = (e.bank - bankTarget) * 0.02;
    e.bank -= flow;
    e.treasury += flow;
  } else if (e.bank < bankTarget * 0.4 && e.treasury > reserveTarget * 0.5) {
    const flow = e.treasury * 0.008;
    e.treasury -= flow;
    e.bank += flow;
  }

  // 6 — Prices follow money and mood; wages follow prices, late.
  const target = Math.pow(e.supply / e.baseSupply, 0.75) * PRICE_PRESSURE[e.phase];
  e.priceIndex += (target - e.priceIndex) * 0.03;
  e.wageIndex += (e.priceIndex - e.wageIndex) * 0.014;

  // 7 — A day's work teaches something, most of all to the diligent; pay follows skill, in time.
  for (const p of S.alive) {
    if (p.job) {
      learn(p, 0.004 + tr(p, 'conscientiousness') * 0.06);
      if (p.job.wage > 0) {
        const firm = p.job.employer === 'public' ? null : w.businesses[p.job.employer];
        if (firm ? firm.strain < 2 : !e.austerity) p.job.wage += (wageFor(p.skill, p.job.grade) - p.job.wage) * 0.03;
      }
    } else if (p.record.daysUnemployed > 30) p.skill = Math.max(8, p.skill - 0.015);
    p.income = lerp(p.income || p.earnedToday, p.earnedToday, 0.15);
  }
}

export const baseNeed = BASE_NEED;
