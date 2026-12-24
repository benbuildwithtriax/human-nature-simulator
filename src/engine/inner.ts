/**
 * Private motivations.
 *
 * Beneath the thirteen visible traits each person carries seven drives the observer is not shown.
 * They are partly shaped by temperament and partly a person's own, so two people who look alike on
 * paper can want quite different things. Each drive adds real terms to decision scores (the table
 * below is read by mind.ts), and a drive only becomes visible once the person's own behaviour has
 * repeatedly been moved by it.
 */
import { clamp } from './core';
import { RNG, hashSeed } from './rng';
import { DRIVE_KEYS, type DriveKey, type Inner, type Person, type Traits } from './types';

export const DRIVE_LABEL: Record<DriveKey, string> = {
  recognition: 'Desire for recognition',
  security: 'Need for security',
  control: 'Desire for control',
  belonging: 'Need to belong',
  envy: 'Envy',
  fearOfFailure: 'Fear of failure',
  principle: 'Moral boundaries',
};

/** How each drive reads when it is strong, and when it is notably weak. */
export const DRIVE_TEXT: Record<DriveKey, { high: string; low: string }> = {
  recognition: { high: 'needs to be seen and admired', low: 'is indifferent to applause' },
  security: { high: 'cannot rest without a safety net', low: 'is careless of their own safety net' },
  control: { high: 'wants to be the one who decides', low: 'is content to let others lead' },
  belonging: { high: 'dreads being left outside the circle', low: 'needs few people' },
  envy: { high: 'measures themselves against others, and resents the gap', low: 'begrudges no one their luck' },
  fearOfFailure: { high: 'would rather not try than be seen to fail', low: 'is untroubled by the prospect of failing' },
  principle: { high: 'has lines they will not cross', low: 'treats rules as other people’s business' },
};

/** Short factor label used in decision traces. */
export const DRIVE_FACTOR: Record<DriveKey, [string, string]> = {
  recognition: ['hunger for recognition', 'indifference to applause'],
  security: ['need for security', 'disregard for security'],
  control: ['desire for control', 'no wish to be in charge'],
  belonging: ['need to belong', 'self-sufficiency'],
  envy: ['envy', 'freedom from envy'],
  fearOfFailure: ['fear of failure', 'no fear of failing'],
  principle: ['moral boundaries', 'few scruples'],
};

/** How temperament leans each drive; the rest is the person's own. */
const LEAN: Record<DriveKey, Partial<Record<keyof Traits, number>>> = {
  recognition: { ambition: 0.3, extraversion: 0.25, agreeableness: -0.1 },
  security: { neuroticism: 0.35, riskTolerance: -0.35, conscientiousness: 0.15 },
  control: { assertiveness: 0.35, ambition: 0.25, agreeableness: -0.2 },
  belonging: { extraversion: 0.25, agreeableness: 0.25, neuroticism: 0.15 },
  envy: { ambition: 0.25, neuroticism: 0.25, empathy: -0.25 },
  fearOfFailure: { neuroticism: 0.4, assertiveness: -0.2, riskTolerance: -0.2 },
  principle: { honesty: 0.45, conscientiousness: 0.2, empathy: 0.15 },
};

/**
 * Drives are drawn from a generator derived from the world seed and the person's id, not from the
 * world's main random stream — so adding them to a society that already exists (an older save)
 * gives exactly the values a fresh society would have had, and disturbs nothing else.
 */
export function createInner(seed: string, id: string, traits: Traits): Inner {
  const rng = new RNG(hashSeed(`${seed}/inner/${id}`));
  const drives = {} as Record<DriveKey, number>;
  const evidence = {} as Record<DriveKey, number>;
  for (const k of DRIVE_KEYS) {
    let lean = 0;
    for (const t in LEAN[k]) lean += (traits[t as keyof Traits] - 50) * (LEAN[k][t as keyof Traits] ?? 0);
    drives[k] = Math.round(clamp(50 + lean + rng.gauss() * 17, 3, 97));
    evidence[k] = 0;
  }
  return { drives, evidence, revealed: {} };
}

/** Drive as −1 … +1 around the unremarkable middle. */
export const dr = (p: Person, k: DriveKey) => (p.inner.drives[k] - 50) / 50;

/**
 * What each drive pushes toward and away from. A value is the change in an action's score for a
 * person at the top of the scale; someone at the bottom is pushed the other way by the same amount.
 */
export const MOTIVE: Record<DriveKey, Partial<Record<string, number>>> = {
  recognition: { campaign: 0.3, host: 0.28, compete: 0.18, mentor: 0.14, give: 0.14, pursue: 0.14, rest: -0.12 },
  security: { workHard: 0.18, seekJob: 0.22, invest: -0.34, foundBusiness: -0.32, proposePartnership: -0.18, give: -0.14, host: -0.1 },
  control: { foundBusiness: 0.24, campaign: 0.26, undermine: 0.1, manipulate: 0.12, confront: 0.12, compete: 0.14, confide: -0.14 },
  belonging: { affair: 0.08, socialise: 0.26, host: 0.18, confide: 0.2, court: 0.14, reconcile: 0.2, rest: -0.2, confront: -0.16 },
  envy: { undermine: 0.18, compete: 0.22, gossip: 0.16, help: -0.1, give: -0.14 },
  fearOfFailure: { foundBusiness: -0.3, proposePartnership: -0.2, propose: -0.2, court: -0.14, pursue: -0.2, campaign: -0.24, invest: -0.14, study: 0.1, workHard: 0.1 },
  principle: { manipulate: -0.4, undermine: -0.26, gossip: -0.1, help: 0.1, affair: -0.45 },
};

/** Evidence needed before a drive is considered evident to an observer. */
export const REVEAL_AT = 3;

/**
 * Note that a drive materially moved a choice the person actually made. Returns true on the day
 * the accumulated evidence first becomes enough to reveal it.
 */
export function witness(p: Person, k: DriveKey, weight: number, day: number, by: string): boolean {
  const inn = p.inner;
  if (inn.revealed[k]) return false;
  inn.evidence[k] += weight;
  if (inn.evidence[k] < REVEAL_AT) return false;
  inn.revealed[k] = { day, by };
  return true;
}

/** A sentence describing a drive, for the profile. */
export function describeDrive(p: Person, k: DriveKey): string {
  const v = p.inner.drives[k];
  return v >= 50 ? DRIVE_TEXT[k].high : DRIVE_TEXT[k].low;
}

/** How pronounced a drive is, in words. */
export function driveDegree(v: number): string {
  const d = Math.abs(v - 50);
  return d >= 32 ? 'Overwhelming' : d >= 20 ? 'Strong' : d >= 10 ? 'Present' : 'Faint';
}
