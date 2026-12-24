/**
 * Structured personal memory.
 *
 * A memory is formed only by an experience that mattered. It fades at a rate set by how strongly it
 * was felt, is reinforced when the same thing happens again or when it is acted upon, and is read
 * back by the decision engine (see mind.ts) — so what a person has lived through changes what they
 * do next. Everything here is plain data on the Person, and therefore saved with the world.
 */
import { clamp, tr, type Sim } from './core';
import type { Memory, MemoryKind, Person } from './types';

export const MEMORY_CAP = 32;

const VALENCE: Record<MemoryKind, number> = {
  betrayal: -1,
  brokenPromise: -0.8,
  help: 0.7,
  gift: 0.9,
  kept: 0.5,
  rejection: -0.6,
  romance: 0.8,
  marriage: 1,
  conflict: -0.5,
  humiliation: -0.8,
  achievement: 0.8,
  loss: -0.7,
  shared: 0.5,
  bereavement: -1,
  relief: 0.3,
  jealousy: -0.7,
  stoodBy: 0.9,
};

export const MEMORY_LABEL: Record<MemoryKind, string> = {
  betrayal: 'Betrayal',
  brokenPromise: 'Broken promise',
  help: 'Help received',
  gift: 'Generosity received',
  kept: 'A promise kept',
  rejection: 'Rejection',
  romance: 'Romance',
  marriage: 'Marriage',
  conflict: 'Conflict',
  humiliation: 'Humiliation',
  achievement: 'Achievement',
  loss: 'Loss',
  shared: 'Shared experience',
  bereavement: 'Bereavement',
  relief: 'Release',
  jealousy: 'Jealousy',
  stoodBy: 'Stood by',
};

/** Wrongs done by someone: the kinds that leave a grudge. */
const GRIEVANCE: MemoryKind[] = ['betrayal', 'brokenPromise', 'conflict', 'humiliation', 'rejection', 'loss', 'jealousy'];
/** Kindnesses done by someone: the kinds that leave a debt of gratitude. */
const KINDNESS: MemoryKind[] = ['help', 'gift', 'kept', 'shared', 'romance', 'marriage', 'stoodBy'];

/**
 * Record an experience. Below a threshold of feeling nothing is kept. A repeat of the same kind of
 * experience with the same person reinforces the existing memory instead of adding another.
 */
export function remember(S: Sim, p: Person, kind: MemoryKind, about: Person | null, text: string, intensity: number): Memory | null {
  if (!p.alive || intensity < 18) return null;
  const day = S.w.day;
  // The anxious feel wounds more keenly; the same event is not the same memory for everyone.
  const felt = clamp(intensity * (VALENCE[kind] < 0 ? 0.8 + tr(p, 'neuroticism') * 0.4 : 0.85 + tr(p, 'agreeableness') * 0.3));
  const prior = p.memories.find((m) => m.kind === kind && m.about === (about?.id ?? null));
  if (prior) {
    prior.reinforced++;
    prior.strength = clamp(prior.strength + felt * 0.6);
    prior.intensity = clamp(Math.max(prior.intensity, felt) + 4);
    prior.text = text;
    prior.day = day;
    prior.lastRecall = day;
    if (VALENCE[kind] < 0) prior.forgiven = false;
    return prior;
  }
  const m: Memory = { id: S.w.nextId++, day, kind, about: about?.id ?? null, text, valence: VALENCE[kind], intensity: felt, strength: felt, reinforced: 0, lastRecall: day, forgiven: false };
  p.memories.push(m);
  if (p.memories.length > MEMORY_CAP) {
    // Make room by letting go of whatever is faintest.
    let weakest = 0;
    for (let i = 1; i < p.memories.length - 1; i++) if (p.memories[i].strength < p.memories[weakest].strength) weakest = i;
    p.memories.splice(weakest, 1);
  }
  return m;
}

/** Daily fading. Strong feelings leave lasting marks; small ones are gone within a season. */
export function fadeMemories(S: Sim) {
  for (const p of S.alive) {
    if (!p.memories.length) continue;
    const brooding = tr(p, 'neuroticism');
    const forgiving = tr(p, 'agreeableness');
    let drop = false;
    for (const m of p.memories) {
      // Half-life runs from about a month (a slight) to well over a year (a defining event).
      let rate = 0.024 * (1 - m.intensity / 112);
      if (m.valence < 0) rate *= 1.3 - brooding * 0.7;
      if (m.forgiven) rate *= 1.6;
      m.strength *= 1 - rate;
      // Defining experiences never vanish entirely.
      if (m.intensity >= 78 && m.strength < 14) m.strength = 14;
      // The easy-going let old slights go of their own accord.
      if (!m.forgiven && m.valence < 0 && m.about && m.kind !== 'bereavement' && m.strength < 12 + forgiving * 14) m.forgiven = true;
      if (m.strength < 5) drop = true;
    }
    if (drop) p.memories = p.memories.filter((m) => m.strength >= 5);
  }
}

export interface Recall {
  /** 0–1: how much is still held against them. */
  grudge: number;
  /** 0–1: how much is owed to them in gratitude. */
  gratitude: number;
  worst?: Memory;
  best?: Memory;
}

const NONE: Recall = { grudge: 0, gratitude: 0 };

/** What `p` carries about one particular person. */
export function recall(p: Person, aboutId: string): Recall {
  if (!p.memories.length) return NONE;
  let grudge = 0;
  let gratitude = 0;
  let worst: Memory | undefined;
  let best: Memory | undefined;
  for (const m of p.memories) {
    if (m.about !== aboutId) continue;
    if (GRIEVANCE.includes(m.kind)) {
      if (m.forgiven) continue;
      const w = (m.strength / 100) * -m.valence;
      grudge += w;
      if (!worst || m.strength * -m.valence > worst.strength * -worst.valence) worst = m;
    } else if (KINDNESS.includes(m.kind)) {
      const w = (m.strength / 100) * m.valence;
      gratitude += w;
      if (!best || m.strength * m.valence > best.strength * best.valence) best = m;
    }
  }
  if (!grudge && !gratitude) return NONE;
  return { grudge: Math.min(1, grudge), gratitude: Math.min(1, gratitude), worst, best };
}

/** Sum of what still stings from one kind of experience, whoever caused it. 0–1. */
export function burden(p: Person, kinds: MemoryKind[], impersonal = false): { level: number; top?: Memory } {
  let level = 0;
  let top: Memory | undefined;
  for (const m of p.memories) {
    if (!kinds.includes(m.kind) || m.forgiven || (impersonal && m.about)) continue;
    level += m.strength / 100;
    if (!top || m.strength > top.strength) top = m;
  }
  return { level: Math.min(1, level * 0.7), top };
}

/** Guardedness toward people in general, learned from having been wronged. 0–1. */
export function wariness(p: Person): number {
  return burden(p, ['betrayal', 'brokenPromise']).level;
}

/** Total unresolved resentment a person is carrying. 0–1. */
export function resentment(p: Person): number {
  let s = 0;
  for (const m of p.memories) if (m.about && !m.forgiven && GRIEVANCE.includes(m.kind)) s += m.strength / 100;
  return Math.min(1, s / 2.5);
}

/** Acting on a memory keeps it alive. */
export function reinforce(m: Memory, day: number) {
  if (m.lastRecall === day) return;
  m.lastRecall = day;
  m.strength = clamp(m.strength + 2.5);
}

/** Let go of what is held against one person (after a reconciliation). */
export function forgive(p: Person, aboutId: string) {
  for (const m of p.memories) if (m.about === aboutId && m.valence < 0 && m.kind !== 'bereavement') m.forgiven = true;
}

/** Remove every memory of someone (complete erasure only). */
export function forget(p: Person, aboutId: string) {
  if (p.memories.some((m) => m.about === aboutId)) p.memories = p.memories.filter((m) => m.about !== aboutId);
}
