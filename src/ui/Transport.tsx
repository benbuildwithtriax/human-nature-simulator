import { SPEEDS, useSim } from '../store/useSim';
import { Btn } from './primitives';

/** Play / pause, single-step and speed. Shared by the top bar and God Mode. */
export function Transport({ jumps = [1, 7, 30], compact }: { jumps?: number[]; compact?: boolean }) {
  const running = useSim((s) => s.running);
  const speed = useSim((s) => s.speed);
  const setRunning = useSim((s) => s.setRunning);
  const setSpeed = useSim((s) => s.setSpeed);
  const step = useSim((s) => s.step);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Btn tone="gold" onClick={() => setRunning(!running)} title={running ? 'Pause the simulation (Space)' : 'Run the simulation (Space)'} className="min-w-[5.5rem]">
        {running ? (
          <>
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
              <rect x="1" y="0" width="3" height="10" fill="currentColor" />
              <rect x="6" y="0" width="3" height="10" fill="currentColor" />
            </svg>
            Pause
          </>
        ) : (
          <>
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
              <path d="M1 0l9 5-9 5z" fill="currentColor" />
            </svg>
            Run
          </>
        )}
      </Btn>
      <div className="flex overflow-hidden rounded-[3px] border border-line">
        {jumps.map((n, i) => (
          <button
            key={n}
            type="button"
            onClick={() => step(n)}
            title={`Advance ${n} ${n === 1 ? 'day' : 'days'}`}
            className={`num bg-raise px-2.5 py-1.5 text-xs transition-colors hover:bg-[#2a2a28] hover:text-gold ${i ? 'border-l border-line' : ''}`}
          >
            +{n}
            {!compact && <span className="ml-0.5 text-mute">d</span>}
          </button>
        ))}
      </div>
      <div className="flex overflow-hidden rounded-[3px] border border-line" role="group" aria-label="Simulation speed">
        {SPEEDS.map((s, i) => (
          <button
            key={s.label}
            type="button"
            onClick={() => setSpeed(i)}
            aria-pressed={speed === i}
            title={`${s.label} speed`}
            className={`num px-2 py-1.5 text-xs transition-colors ${i ? 'border-l border-line' : ''} ${speed === i ? 'bg-gold-deep text-gold' : 'bg-raise text-dim hover:text-fg'}`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
