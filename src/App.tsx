import { useEffect, useState } from 'react';
import { dateLabel } from './engine/core';
import { PHASE_LABEL } from './engine/data';
import { SPEEDS, VIEWS, useSim, useWorld } from './store/useSim';
import { Dossier } from './ui/Dossier';
import { linkNames } from './ui/Feed';
import { Transport } from './ui/Transport';
import { chime } from './ui/sound';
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
import { Stories } from './views/Stories';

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
      else if (/^[1-8]$/.test(e.key)) s.setView(VIEWS[Number(e.key) - 1].key);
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
  const open = w.stories.filter((x) => x.open).length;
  return (
    <nav className="z-20 flex shrink-0 items-stretch border-line bg-panel max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:border-t lg:border-b lg:px-8" aria-label="Sections">
      <ul className="flex min-w-0 flex-1 lg:flex-none lg:gap-1">
        {VIEWS.map((v) => {
          const on = view === v.key;
          return (
            <li key={v.key} className="min-w-0 flex-1 lg:flex-none">
              <button
                type="button"
                onClick={() => setView(v.key)}
                aria-current={on ? 'page' : undefined}
                title={`${v.title} — ${v.blurb}`}
                className={`group relative flex w-full items-baseline justify-center gap-2 px-0.5 py-2 transition-colors max-lg:flex-col max-lg:items-center max-lg:gap-0 lg:px-3 lg:py-2.5 ${on ? 'text-fg' : 'text-mute hover:text-fg'}`}
              >
                <span className={`absolute inset-x-0 h-0.5 bg-gold transition-opacity max-lg:top-0 lg:inset-x-3 lg:-bottom-px ${on ? 'opacity-100' : 'opacity-0'}`} />
                <span className={`num text-[9.5px] lg:text-[10px] ${on ? 'text-gold' : 'text-mute'}`}>{v.numeral}</span>
                <span className="hidden font-display text-[19px] leading-none font-medium tracking-tight lg:block">{v.title}</span>
                <span className="block text-[10px] font-medium tracking-wide lg:hidden">{v.short}</span>
                {v.key === 'stories' && open > 0 && <span className="num hidden text-[10px] text-gold-soft lg:inline">{open}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="ml-auto hidden items-center gap-4 text-[11px] text-mute xl:flex">
        <span title="The seed this society grew from. The same seed always grows the same society.">
          <span className="label mr-1.5">Seed</span>
          <span className="num text-dim">{w.seed}</span>
        </span>
        <span>
          <span className="label mr-1.5">Record</span>
          <span className="num text-dim">{savedAt ? `saved ${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'in memory'}</span>
        </span>
      </div>
    </nav>
  );
}

function IconBtn({ label, title, on, onClick, children }: { label: string; title: string; on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={on} title={title} className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[3px] border text-xs transition-colors ${on ? 'border-gold-soft bg-gold-deep text-gold' : 'border-line bg-raise text-dim hover:border-edge hover:text-gold'}`}>
      {children}
    </button>
  );
}

function TopBar() {
  const w = useWorld();
  const running = useSim((s) => s.running);
  const theme = useSim((s) => s.theme);
  const sound = useSim((s) => s.sound);
  const view = useSim((s) => s.view);
  const h = w.history[w.history.length - 1];
  return (
    <header className="z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-panel px-4 py-2.5 lg:px-8 lg:pt-3.5 lg:pb-2">
      <div className="flex min-w-0 items-center gap-5">
        <button type="button" onClick={() => useSim.getState().setView('society')} className="hidden text-left lg:block" title="The Human Nature Simulator">
          <span className="block font-display text-[22px] leading-none font-semibold tracking-tight">
            The Human Nature <span className="text-gold italic">Simulator</span>
          </span>
          <span className="label mt-1 block !text-[9px]">An artificial society · {w.name}</span>
        </button>
        <div className="flex items-baseline gap-2.5 lg:border-l lg:border-line lg:pl-5">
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
          <div className="hidden items-center gap-5 border-l border-line pl-5 2xl:flex">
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
        <IconBtn label={theme === 'paper' ? 'Switch to the night theme' : 'Switch to the paper theme'} title={theme === 'paper' ? 'Night theme' : 'Paper theme'} onClick={() => useSim.getState().setTheme(theme === 'paper' ? 'night' : 'paper')}>
          {theme === 'paper' ? (
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
              <path d="M13.5 9.6A6 6 0 0 1 6.4 2.5a6 6 0 1 0 7.1 7.1z" fill="currentColor" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
              <circle cx="8" cy="8" r="3.2" fill="currentColor" />
              <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3" />
              </g>
            </svg>
          )}
        </IconBtn>
        <span className="hidden sm:block">
          <IconBtn
            label={sound ? 'Turn sound off' : 'Turn sound on'}
            title={sound ? 'Sound on: a quiet tone when something major happens' : 'Sound off'}
            on={sound}
            onClick={() => {
              const next = !sound;
              useSim.getState().setSound(next);
              if (next) chime('social');
            }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
              <path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" />
              {sound ? <path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.3 3.7a6 6 0 0 1 0 8.6" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" /> : <path d="M10.5 6l4 4M14.5 6l-4 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />}
            </svg>
          </IconBtn>
        </span>
        <IconBtn label="Open the guide" title="How the simulator works (?)" on={view === 'guide'} onClick={() => useSim.getState().setView('guide')}>
          <span className="num">?</span>
        </IconBtn>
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
    if (useSim.getState().sound) chime(latest.category, /death|bankruptcy|betrayal|separation|collapse|disappearance/.test(latest.kind));
    const id = setTimeout(() => setSeen(latest.id + 1), 9000);
    return () => clearTimeout(id);
  }, [latest?.id]);
  if (!latest || view === 'archive') return null;
  return (
    <div key={latest.id} className="rise flex items-start gap-3 border-b border-line bg-gold-deep/50 px-4 py-2 lg:px-8">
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
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <Nav />
        <Bulletin key={seed} />
        <main className="flex-1 overflow-y-auto px-4 pt-7 pb-24 lg:px-8 lg:pb-12" key={view}>
          <div className="rise mx-auto max-w-[1440px]">
            {view === 'society' && <Society />}
            {view === 'stories' && <Stories />}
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
