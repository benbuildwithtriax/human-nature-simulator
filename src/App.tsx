import { useEffect, useState } from 'react';
import { dateLabel } from './engine/core';
import { PHASE_LABEL } from './engine/data';
import { SPEEDS, VIEWS, useSim, useWorld } from './store/useSim';
import { Dossier } from './ui/Dossier';
import { linkNames } from './ui/Feed';
import { Transport } from './ui/Transport';
import { Welcome } from './ui/Welcome';
import { CATEGORY_COLOR } from './ui/primitives';
import { Archive } from './views/Archive';
import { GodMode } from './views/GodMode';
import { Guide } from './views/Guide';
import { Individuals } from './views/Individuals';
import { Laboratory } from './views/Laboratory';
import { Observatory } from './views/Observatory';
import { Relationships } from './views/Relationships';
import { Society } from './views/Society';

const PHASE_TONE: Record<string, string> = {
  stable: 'var(--color-mute)',
  recovery: 'var(--color-s-aqua)',
  boom: 'var(--color-good)',
  inflation: 'var(--color-s-amber)',
  recession: 'var(--color-s-orange)',
  jobcrisis: 'var(--color-s-orange)',
  collapse: 'var(--color-bad)',
};

function useClock() {
  const running = useSim((s) => s.running);
  const speed = useSim((s) => s.speed);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => useSim.getState().step(1), SPEEDS[speed].ms);
    return () => clearInterval(id);
  }, [running, speed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, button')) return;
      const s = useSim.getState();
      if (e.code === 'Space') {
        e.preventDefault();
        s.setRunning(!s.running);
      } else if (e.key === '.' || e.key === 'ArrowRight') s.step(1);
      else if (e.key === 'Escape') s.select(null);
      else if (/^[1-7]$/.test(e.key)) s.setView(VIEWS[Number(e.key) - 1].key);
      else if (e.key === '?') s.setView('guide');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function Nav() {
  const view = useSim((s) => s.view);
  const setView = useSim((s) => s.setView);
  const savedAt = useSim((s) => s.savedAt);
  const w = useWorld();
  return (
    <nav className="z-20 flex shrink-0 border-line bg-panel max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:border-t lg:w-60 lg:flex-col lg:border-r">
      <div className="hidden border-b border-line px-5 py-5 lg:block">
        <div className="label mb-2 !text-gold-soft">An artificial society</div>
        <div className="font-display text-[26px] leading-[1.05] font-semibold tracking-tight">
          The Human Nature <span className="text-gold italic">Simulator</span>
        </div>
      </div>
      <ul className="flex flex-1 lg:flex-col lg:py-3">
        {VIEWS.map((v) => {
          const on = view === v.key;
          return (
            <li key={v.key} className="min-w-0 flex-1 lg:flex-none">
              <button
                type="button"
                onClick={() => setView(v.key)}
                aria-current={on ? 'page' : undefined}
                className={`group relative flex w-full items-center gap-3 px-1 py-2.5 text-left transition-colors max-lg:flex-col max-lg:gap-0.5 lg:px-5 ${on ? 'bg-raise text-fg' : 'text-dim hover:bg-raise/50 hover:text-fg'}`}
              >
                <span className={`absolute bg-gold transition-opacity max-lg:inset-x-0 max-lg:top-0 max-lg:h-0.5 lg:inset-y-0 lg:left-0 lg:w-0.5 ${on ? 'opacity-100' : 'opacity-0'}`} />
                <span className={`num w-6 text-center text-[10px] lg:text-right lg:text-[11px] ${on ? 'text-gold' : 'text-mute'}`}>{v.numeral}</span>
                <span className="min-w-0">
                  <span className="hidden truncate text-[13px] font-medium tracking-wide lg:block">{v.title}</span>
                  <span className="block text-[10px] font-medium tracking-wide lg:hidden">{v.short}</span>
                  <span className="hidden truncate text-[11px] text-mute lg:block">{v.blurb}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => setView('guide')}
        aria-current={view === 'guide' ? 'page' : undefined}
        className={`relative hidden w-full items-center gap-3 border-t border-line px-5 py-3 text-left transition-colors lg:flex ${view === 'guide' ? 'bg-raise text-fg' : 'text-dim hover:bg-raise/50 hover:text-fg'}`}
      >
        <span className={`absolute inset-y-0 left-0 w-0.5 bg-gold transition-opacity ${view === 'guide' ? 'opacity-100' : 'opacity-0'}`} />
        <span className={`num w-6 text-right text-[11px] ${view === 'guide' ? 'text-gold' : 'text-mute'}`}>?</span>
        <span>
          <span className="block text-[13px] font-medium tracking-wide">Guide</span>
          <span className="block text-[11px] text-mute">How it all works</span>
        </span>
      </button>
      <div className="hidden space-y-1 border-t border-line px-5 py-4 text-[11px] text-mute lg:block">
        <div className="flex justify-between gap-2">
          <span className="label">Seed</span>
          <span className="num truncate text-dim" title={w.seed}>
            {w.seed}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="label">Record</span>
          <span className="num text-dim">{savedAt ? `saved ${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'in memory'}</span>
        </div>
        <div className="pt-2 leading-snug">Space run / pause · → one day · 1–7 sections · ? guide</div>
      </div>
    </nav>
  );
}

function TopBar() {
  const w = useWorld();
  const running = useSim((s) => s.running);
  const h = w.history[w.history.length - 1];
  return (
    <header className="z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line bg-panel/95 px-4 py-2.5 backdrop-blur lg:px-8">
      <div className="flex items-center gap-5">
        <div className="flex items-baseline gap-2.5">
          <span className={`h-1.5 w-1.5 self-center rounded-full ${running ? 'pulse-dot bg-gold' : 'bg-edge'}`} title={running ? 'Running' : 'Paused'} />
          <span className="label">Day</span>
          <span className="num text-2xl leading-none font-medium">{w.day}</span>
          <span className="hidden font-display text-lg text-dim italic sm:inline">{dateLabel(w.day)}</span>
        </div>
        <div className="hidden items-center gap-2 border-l border-line pl-5 md:flex" title="Economic climate">
          <span className="h-2 w-2 rounded-[2px]" style={{ background: PHASE_TONE[w.economy.phase] }} />
          <span className="text-[13px]">{PHASE_LABEL[w.economy.phase]}</span>
        </div>
        {h && (
          <div className="hidden items-center gap-5 border-l border-line pl-5 xl:flex">
            {(
              [
                ['Pop.', h.population, 'People living in the town today.'],
                ['Happiness', Math.round(h.happiness), 'Average happiness, 0–100. Follows from security, company, standing and what each person is carrying.'],
                ['Stability', Math.round(h.stability), 'Social stability, 0–100. Falls with hostility, hardship, unemployment and distrust.'],
                ['Economy', Math.round(h.economy), 'Economic health, 0–100. Employment, trading firms, and how many can cover the cost of living.'],
              ] as const
            ).map(([l, v, tip]) => (
              <div key={l} className="flex cursor-help items-baseline gap-1.5" title={tip}>
                <span className="label">{l}</span>
                <span className="num text-[13px]">{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Transport compact />
        <button
          type="button"
          onClick={() => useSim.getState().setView('guide')}
          aria-label="Open the guide"
          title="How the simulator works (?)"
          className="num flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[3px] border border-line bg-raise text-xs text-dim transition-colors hover:border-edge hover:text-gold lg:hidden"
        >
          ?
        </button>
      </div>
    </header>
  );
}

/** The latest major event, shown briefly beneath the top bar wherever you are. */
function Bulletin() {
  const w = useWorld();
  const view = useSim((s) => s.view);
  const [seen, setSeen] = useState(() => w.nextId);
  let latest = null;
  for (let i = w.events.length - 1; i >= 0 && i > w.events.length - 40; i--) {
    if (w.events[i].importance === 3 && w.events[i].id >= seen) {
      latest = w.events[i];
      break;
    }
  }
  useEffect(() => {
    if (!latest) return;
    const id = setTimeout(() => setSeen(latest.id + 1), 9000);
    return () => clearTimeout(id);
  }, [latest?.id]);
  if (!latest || view === 'archive') return null;
  return (
    <div key={latest.id} className="rise flex items-start gap-3 border-b border-line bg-raise px-4 py-2 lg:px-8">
      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLOR[latest.category] }} />
      <p className="min-w-0 flex-1 text-[13px] leading-snug">
        <span className="font-display text-base font-semibold">{latest.title}.</span> <span className="text-dim">{linkNames(w, latest.text, latest.actors)}</span>
      </p>
      <button type="button" onClick={() => setSeen(latest.id + 1)} className="label shrink-0 pt-1 hover:!text-fg" aria-label="Dismiss bulletin">
        Dismiss
      </button>
    </div>
  );
}

export default function App() {
  useClock();
  const view = useSim((s) => s.view);
  const seed = useSim((s) => s.world.seed);
  return (
    <div className="flex h-full overflow-hidden">
      <Nav />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <Bulletin key={seed} />
        <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24 lg:px-8 lg:pb-10" key={view}>
          <div className="rise mx-auto max-w-[1500px]">
            {view === 'society' && <Society />}
            {view === 'individuals' && <Individuals />}
            {view === 'relationships' && <Relationships />}
            {view === 'observatory' && <Observatory />}
            {view === 'archive' && <Archive />}
            {view === 'god' && <GodMode />}
            {view === 'lab' && <Laboratory />}
            {view === 'guide' && <Guide />}
          </div>
        </main>
      </div>
      <Dossier />
      <Welcome />
    </div>
  );
}
