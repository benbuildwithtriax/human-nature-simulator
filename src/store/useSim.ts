import { create } from 'zustand';
import { createWorld } from '../engine/generator';
import { randomSeedWord } from '../engine/rng';
import { stepDay } from '../engine/simulation';
import type { ExperimentResult, Replication } from '../engine/experiment';
import { census, counterfactual, difference, shadowOf, type Counterfactual, type Difference } from '../engine/impact';
import type { World } from '../engine/types';
import { eraseSaved, readSaved, writeSaved } from './storage';

export type ViewKey = 'society' | 'stories' | 'individuals' | 'relationships' | 'observatory' | 'archive' | 'god' | 'lab' | 'guide';
export const VIEWS: { key: ViewKey; numeral: string; title: string; short: string; blurb: string }[] = [
  { key: 'society', numeral: 'I', title: 'The Society', short: 'Town', blurb: 'The town today' },
  { key: 'stories', numeral: 'II', title: 'Stories', short: 'Stories', blurb: 'What is unfolding' },
  { key: 'individuals', numeral: 'III', title: 'Individuals', short: 'People', blurb: 'Character directory' },
  { key: 'relationships', numeral: 'IV', title: 'Relationships', short: 'Bonds', blurb: 'Social network' },
  { key: 'observatory', numeral: 'V', title: 'Observatory', short: 'Observe', blurb: 'Statistics and intelligence' },
  { key: 'archive', numeral: 'VI', title: 'Event Archive', short: 'Archive', blurb: 'Historical developments' },
  { key: 'god', numeral: 'VII', title: 'God Mode', short: 'God', blurb: 'Controls and interventions' },
  { key: 'lab', numeral: 'VIII', title: 'Laboratory', short: 'Lab', blurb: 'Comparative experiments' },
];

export type Theme = 'night' | 'paper';
const THEME_KEY = 'human-nature-simulator.theme';
const SOUND_KEY = 'human-nature-simulator.sound';
const stored = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode: the choice lasts for the session */
  }
};
const applyTheme = (t: Theme) => {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = t;
};

/**
 * One act of the observer, and what it did. `diff` is the society the moment after against the
 * moment before. `shadow` is the untouched society, kept so that it can be run forward later and
 * set beside the real one.
 */
export interface Act {
  id: number;
  day: number;
  label: string;
  diff: Difference;
  shadow: string;
  /** The alternate history, once asked for, and the day it was computed up to. */
  otherwise?: Counterfactual;
}

/** Milliseconds per simulated day at each speed. */
export const SPEEDS = [
  { label: '1×', ms: 1500 },
  { label: '3×', ms: 500 },
  { label: '10×', ms: 150 },
  { label: '40×', ms: 38 },
];

const viewFromHash = (): ViewKey => {
  const h = location.hash.replace(/^#\/?/, '');
  return h === 'guide' || VIEWS.some((v) => v.key === h) ? (h as ViewKey) : 'society';
};

interface SimStore {
  /** Mutated in place by the engine; `tick` changes whenever it does. */
  world: World;
  tick: number;
  running: boolean;
  speed: number;
  view: ViewKey;
  selectedId: string | null;
  /** The individual currently under God Mode's hand. */
  subjectId: string | null;
  savedAt: number;
  /** Experiments run this session, newest first. Kept apart from the society itself. */
  experiments: ExperimentResult[];
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** Quiet tones on major events. Off unless asked for. */
  sound: boolean;
  setSound: (on: boolean) => void;
  /** The observer's recent acts this session, newest first, with what each changed. */
  acts: Act[];
  /** Run the untouched copy of the society forward to today and compare it with the real one. */
  askOtherwise: (id: number) => void;
  addExperiment: (x: ExperimentResult) => void;
  /** The latest replicated comparisons, newest first. */
  replications: Replication[];
  addReplication: (x: Replication) => void;
  step: (days?: number) => void;
  setRunning: (on: boolean) => void;
  setSpeed: (i: number) => void;
  setView: (v: ViewKey) => void;
  select: (id: string | null) => void;
  /** Run a God Mode intervention against the world, then refresh and save. */
  intervene: (f: (w: World) => void, label?: string) => void;
  reset: (seed?: string) => void;
  save: () => void;
}

let lastSave = 0;
let actId = 0;
const initialTheme: Theme = stored(THEME_KEY) === 'paper' ? 'paper' : 'night';
applyTheme(initialTheme);

export const useSim = create<SimStore>((set, get) => ({
  // A fresh society; `boot` replaces it with the saved one, if there is one, before anything is shown.
  world: createWorld(randomSeedWord()),
  tick: 0,
  running: false,
  speed: 1,
  view: viewFromHash(),
  selectedId: null,
  subjectId: null,
  savedAt: 0,
  experiments: [],
  theme: initialTheme,
  setTheme(t) {
    applyTheme(t);
    keep(THEME_KEY, t);
    set({ theme: t });
  },
  sound: stored(SOUND_KEY) === 'on',
  setSound(on) {
    keep(SOUND_KEY, on ? 'on' : 'off');
    set({ sound: on });
  },
  acts: [],
  askOtherwise(id) {
    const { acts, world } = get();
    const act = acts.find((a) => a.id === id);
    if (!act) return;
    const otherwise = counterfactual(world, act.shadow, act.day);
    set({ acts: acts.map((a) => (a.id === id ? { ...a, otherwise } : a)) });
  },
  addExperiment(x) {
    set((s) => ({ experiments: [x, ...s.experiments].slice(0, 6) }));
  },
  replications: [],
  addReplication(x) {
    set((s) => ({ replications: [x, ...s.replications].slice(0, 4) }));
  },

  step(days = 1) {
    const { world } = get();
    for (let i = 0; i < days; i++) stepDay(world);
    set((s) => ({ tick: s.tick + 1 }));
    // Autosave: at most every few seconds while running, always after a manual jump.
    if (days > 1 || !get().running || Date.now() - lastSave > 4000) get().save();
  },
  setRunning(on) {
    set({ running: on });
    if (!on) get().save();
  },
  setSpeed(i) {
    set({ speed: i });
  },
  setView(v) {
    if (location.hash !== `#/${v}`) history.replaceState(null, '', `#/${v}`);
    set({ view: v });
  },
  select(id) {
    set({ selectedId: id });
  },
  intervene(f, label) {
    const w = get().world;
    const before = census(w);
    const shadow = shadowOf(w);
    const mark = w.nextId;
    f(w);
    const diff = difference(before, census(w), (id) => w.people[id]?.name ?? 'someone');
    // Named by the caller, or by the entry the act itself left in the record.
    const entry = w.events.find((e) => e.id >= mark && e.category === 'divine');
    const act: Act = { id: ++actId, day: w.day, label: label ?? entry?.title ?? 'An intervention', diff, shadow };
    set((s) => ({ tick: s.tick + 1, acts: [act, ...s.acts].slice(0, 5) }));
    get().save();
  },
  reset(seed) {
    void eraseSaved();
    const world = createWorld(seed?.trim() || randomSeedWord());
    set((s) => ({ world, tick: s.tick + 1, running: false, selectedId: null, subjectId: null, acts: [] }));
    get().save();
  },
  save() {
    lastSave = Date.now();
    const at = lastSave;
    writeSaved(get().world, (ok) => ok && set({ savedAt: at }));
  },
}));

/** Load the saved society, if any. Called once, before the interface is drawn. */
export async function boot() {
  const saved = await readSaved();
  if (saved) useSim.setState((s) => ({ world: saved, tick: s.tick + 1 }));
}

/** Subscribe a component to the world: re-renders every simulated day. */
export function useWorld(): World {
  useSim((s) => s.tick);
  return useSim((s) => s.world);
}

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => useSim.setState({ view: viewFromHash() }));
  window.addEventListener('beforeunload', () => useSim.getState().save());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) useSim.getState().save();
  });
}
