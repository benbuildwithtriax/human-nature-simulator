import { WORLD_VERSION } from './generator';
import { createInner } from './inner';
import type { World } from './types';

const KEY = 'human-nature-simulator.world';

/**
 * Bring a saved society up to the current format, in place. Returns false if it cannot be.
 *
 * v4 → v5 added memory, private drives, grief, decision traces, word-of-mouth, circles and the
 * chronicle. An older society keeps everything it had and simply starts accumulating the new kinds
 * of state from the day it is loaded: nobody gains memories of things that were never recorded.
 * Drives are derived from the seed and the person's id, so they are the same values a society
 * created fresh from that seed would have been given.
 *
 * v5 → v6 added kinship and children, causal links between events, the history kept for each pair,
 * pressure on households and on work, and story threads. These also begin from the day of loading.
 */
export function migrate(w: World): boolean {
  if (!w || !w.people || !w.roster?.length) return false;
  if (w.version === WORLD_VERSION) return true;
  if (w.version !== 4 && w.version !== 5) return false;
  for (const id of w.roster) {
    const p = w.people[id];
    p.memories ??= [];
    p.inner ??= createInner(w.seed, p.id, p.traits);
    p.griefs ??= [];
    p.recent ??= [];
    // The old single removal is closest to what is now called erasure with records kept.
    if (p.departedWhy === 'removed') p.departedWhy = 'erased';
    // v5 → v6: kinship, working form. Nobody is given relations they never had: a society founded
    // before kinship was recorded simply has none on record, and families begin with its next births.
    p.kin ??= [];
    p.form ??= Math.round(58 + (p.traits.conscientiousness - 50) * 0.3);
  }
  w.news ??= [];
  w.circles ??= [];
  w.chronicle ??= [];
  w.marks ??= { day: w.day };
  w.politics.graft ??= 0;
  w.minors ??= [];
  w.stories ??= [];
  w.version = WORLD_VERSION;
  return true;
}

/** Serialise a society for storage, export or branching. */
export const serialise = (w: World): string => JSON.stringify(w);

/** An independent deep copy: nothing done to the copy can touch the original. */
export const cloneWorld = (w: World): World => JSON.parse(JSON.stringify(w)) as World;

export function saveWorld(w: World): boolean {
  try {
    localStorage.setItem(KEY, serialise(w));
    return true;
  } catch {
    // Storage full or unavailable: trim routine history and try once more.
    try {
      const slim = { ...w, events: w.events.filter((e) => e.importance > 1).slice(-800), history: w.history.slice(-400), people: Object.fromEntries(Object.entries(w.people).map(([id, p]) => [id, { ...p, recent: [], decisions: p.decisions.map(({ trace: _t, ...d }) => d) }])) };
      localStorage.setItem(KEY, JSON.stringify(slim));
      return true;
    } catch {
      return false;
    }
  }
}

/** Parse and upgrade a saved society; null if it is unreadable or from an unsupported version. */
export function parseWorld(raw: string): World | null {
  try {
    const w = JSON.parse(raw) as World;
    return migrate(w) ? w : null;
  } catch {
    return null;
  }
}

export function loadWorld(): World | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseWorld(raw) : null;
  } catch {
    return null;
  }
}

export function clearWorld() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
