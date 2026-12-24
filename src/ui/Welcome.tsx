import { useEffect, useState } from 'react';
import { useSim } from '../store/useSim';
import { Btn } from './primitives';

const KEY = 'human-nature-simulator.welcomed';

const STEPS: [string, string][] = [
  ['Press Space, and watch.', 'A hundred people — some of them kin — begin living: working, befriending, courting, cheating, forgiving, raising children. Nothing is scripted. Speed it up from the top bar.'],
  ['Open anyone.', 'Click a name anywhere. The Mind tab shows what they remember, what they are grieving, and the private motives their behaviour has given away so far.'],
  ['Ask why.', 'Under “Life”, open any decision to see what was weighed, what tipped it, and what came of it — taken from the calculation itself.'],
  ['Follow a story.', 'Stories gathers what is unfolding — a feud, a marriage under strain, a rise, a fall — and every event says what it followed from.'],
  ['Then interfere.', 'God Mode changes one thing in this town, and shows you what would have happened otherwise. The Laboratory runs copies side by side.'],
];

/** First-visit orientation: five sentences, then out of the way. */
export function Welcome() {
  const [open, setOpen] = useState(() => {
    try {
      return !localStorage.getItem(KEY);
    } catch {
      return false;
    }
  });
  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Welcome" data-testid="welcome">
      <div className="rise max-h-full w-full max-w-lg overflow-y-auto rounded-md border border-edge bg-panel p-6 shadow-2xl sm:p-7">
        <div className="label mb-2 !text-gold-soft">An artificial society</div>
        <h2 className="font-display text-3xl leading-tight font-semibold tracking-tight">
          You are the only one <span className="text-gold italic">watching.</span>
        </h2>
        <ol className="mt-5 space-y-3.5">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="grid grid-cols-[1.6rem_minmax(0,1fr)] gap-2">
              <span className="num pt-0.5 text-[11px] text-gold">{['I', 'II', 'III', 'IV', 'V'][i]}</span>
              <div>
                <div className="text-[14px] font-medium">{title}</div>
                <p className="text-[13px] leading-snug text-dim">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <button
            type="button"
            className="label hover:!text-fg"
            onClick={() => {
              close();
              useSim.getState().setView('guide');
            }}
          >
            Read the full guide
          </button>
          <Btn tone="gold" onClick={close}>
            Begin observing
          </Btn>
        </div>
      </div>
    </div>
  );
}
