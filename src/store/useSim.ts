import { create } from 'zustand';
import { createWorld } from '../engine/generator';
import { clearWorld, loadWorld, saveWorld } from '../engine/persistence';
import { randomSeedWord } from '../engine/rng';
import { stepDay } from '../engine/simulation';
import type { ExperimentResult } from '../engine/experiment';
import type { World } from '../engine/types';

export type ViewKey = 'society' | 'individuals' | 'relationships' | 'observatory' | 'archive' | 'god' | 'lab' | 'guide';
export const VIEWS: { key: ViewKey; numeral: string; title: string; short: string; blurb: string }[] = [
  { key: 'society', numeral: 'I', title: 'The Society', short: 'Society', blurb: 'Overview of the population' },
  { key: 'individuals', numeral: 'II', title: 'Individuals', short: 'People', blurb: 'Character directory' },
  { key: 'relationships', numeral: 'III', title: 'Relationships', short: 'Network', blurb: 'Social network' },
  { key: 'observatory', numeral: 'IV', title: 'Observatory', short: 'Observe', blurb: 'Statistics and intelligence' },
  { key: 'archive', numeral: 'V', title: 'Event Archive', short: 'Archive', blurb: 'Historical developments' },
  { key: 'god', numeral: 'VI', title: 'God Mode', short: 'God', blurb: 'Controls and interventions' },
  { key: 'lab', numeral: 'VII', title: 'Laboratory', short: 'Lab', blurb: 'Comparative experiments' },
];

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
  addExperiment: (x: ExperimentResult) => void;
  step: (days?: number) => void;
  setRunning: (on: boolean) => void;
  setSpeed: (i: number) => void;
  setView: (v: ViewKey) => void;
  select: (id: string | null) => void;
  /** Run a God Mode intervention against the world, then refresh and save. */
  intervene: (f: (w: World) => void) => void;
  reset: (seed?: string) => void;
  save: () => void;
}

let lastSave = 0;

export const useSim = create<SimStore>((set, get) => ({
  world: loadWorld() ?? createWorld(randomSeedWord()),
  tick: 0,
  running: false,
  speed: 1,
  view: viewFromHash(),
  selectedId: null,
  subjectId: null,
  savedAt: 0,
  experiments: [],
  addExperiment(x) {
    set((s) => ({ experiments: [x, ...s.experiments].slice(0, 6) }));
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
  intervene(f) {
    f(get().world);
    set((s) => ({ tick: s.tick + 1 }));
    get().save();
  },
  reset(seed) {
    clearWorld();
    const world = createWorld(seed?.trim() || randomSeedWord());
    set((s) => ({ world, tick: s.tick + 1, running: false, selectedId: null, subjectId: null }));
    get().save();
  },
  save() {
    lastSave = Date.now();
    if (saveWorld(get().world)) set({ savedAt: lastSave });
  },
}));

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
