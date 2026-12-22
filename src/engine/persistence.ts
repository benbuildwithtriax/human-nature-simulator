import { WORLD_VERSION } from './generator';
import type { World } from './types';

const KEY = 'human-nature-simulator.world';

export function saveWorld(w: World): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
    return true;
  } catch {
    // Storage full or unavailable: trim routine history and try once more.
    try {
      const slim = { ...w, events: w.events.filter((e) => e.importance > 1).slice(-800), history: w.history.slice(-400) };
      localStorage.setItem(KEY, JSON.stringify(slim));
      return true;
    } catch {
      return false;
    }
  }
}

export function loadWorld(): World | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const w = JSON.parse(raw) as World;
    if (w.version !== WORLD_VERSION || !w.people || !w.roster?.length) return null;
    return w;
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
