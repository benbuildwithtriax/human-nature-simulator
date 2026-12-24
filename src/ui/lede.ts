import { alivePeople } from '../engine/core';
import { PHASE_LABEL } from '../engine/data';
import type { World } from '../engine/types';

const CLIMATE: Record<string, string> = {
  stable: 'Trade is steady',
  recovery: 'Trade is recovering',
  boom: 'Trade is booming',
  inflation: 'Prices are climbing faster than wages',
  recession: 'Trade has slumped',
  jobcrisis: 'Every employer in town is under strain',
  collapse: 'The economy has collapsed',
};

/**
 * The state of the town in three or four sentences. Each clause is a reading of a figure the
 * simulation keeps — the climate, the head-count out of work, the change in mood over a month,
 * the Steward's approval — and says nothing the figures do not.
 */
export function lede(w: World): string[] {
  const out: string[] = [];
  const h = w.history;
  const now = h[h.length - 1];
  const people = alivePeople(w);
  if (!now || w.day === 0) {
    return [`${people.length} people have been entered in the first census of ${w.name}${w.minors.length ? `, and ${w.minors.length} children with them` : ''}. Some are kin; most are strangers to one another. Nothing has happened yet.`];
  }
  const idle = people.filter((p) => !p.job).length;
  const hard = people.filter((p) => p.hardship > 0).length;
  out.push(`${CLIMATE[w.economy.phase] ?? PHASE_LABEL[w.economy.phase]}${idle === 0 ? ', and everyone who wants work has it' : `, with ${idle} of ${people.length} out of work`}${hard ? ` and ${hard} unable to cover the cost of living` : ''}.`);

  const then = h[Math.max(0, h.length - 31)];
  const span = now.day - then.day;
  if (span >= 10) {
    const dh = now.happiness - then.happiness;
    const ds = now.stability - then.stability;
    const mood = dh > 3 ? `Spirits have lifted over the past ${span} days` : dh < -3 ? `Spirits have sunk over the past ${span} days` : `The mood is much as it was ${span} days ago`;
    const order = ds < -5 ? ', and the town is less settled than it was' : ds > 5 ? ', and the town is more settled than it was' : '';
    out.push(`${mood}${order}.`);
  }

  const leader = w.politics.leaderId ? w.people[w.politics.leaderId] : null;
  const until = w.politics.nextElectionDay - w.day;
  if (leader) {
    const ap = Math.round(w.politics.approval);
    const standing = ap >= 60 ? 'comfortably' : ap >= 42 ? 'for now' : 'on thin ice';
    out.push(`${leader.name} holds the Steward’s chair ${standing}, at ${ap}% approval${w.politics.campaignOpen ? `; ${w.politics.candidates.length} are standing against the record, and the vote is ${until <= 1 ? 'tomorrow' : `in ${until} days`}` : until > 0 ? `; the next vote is ${until} days off` : ''}.`);
  } else out.push('The Steward’s chair stands empty.');

  const open = w.stories.filter((s) => s.open);
  if (open.length) out.push(`${open.length} ${open.length === 1 ? 'story is' : 'stories are'} unfolding.`);
  return out;
}
