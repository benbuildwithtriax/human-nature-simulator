import { useState } from 'react';
import type { Difference } from '../engine/impact';
import { useSim, useWorld } from '../store/useSim';
import { linkNames } from '../ui/Feed';
import { Btn, Chip, Panel, Sigil, Who } from '../ui/primitives';

const TONE = { pos: 'var(--color-good)', neg: 'var(--color-bad)', neu: 'var(--color-mute)' };

function Changes({ d, empty }: { d: Difference; empty: string }) {
  const w = useWorld();
  const [all, setAll] = useState(false);
  const people = all ? d.people : d.people.slice(0, 6);
  if (!d.people.length && !d.metrics.length) return <p className="text-[13px] text-mute italic">{empty}</p>;
  return (
    <div className="grid gap-x-8 gap-y-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        <div className="label mb-2">People · {d.people.length}</div>
        {!d.people.length && <p className="text-[13px] text-mute italic">Nobody stands differently.</p>}
        <ul className="space-y-2">
          {people.map((c) => {
            const p = w.people[c.id];
            return (
              <li key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5 text-[13px]">
                {p ? <Sigil person={p} size={26} /> : <span className="h-[26px] w-[26px]" />}
                <div className="min-w-0 leading-snug">
                  <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: TONE[c.tone] }} />
                  {p ? <Who person={p} className="font-medium" /> : <span className="font-medium">{c.name}</span>} <span className="text-dim">{c.notes.join(' · ')}</span>
                </div>
              </li>
            );
          })}
        </ul>
        {d.people.length > 6 && (
          <button type="button" className="label mt-2 hover:!text-gold" onClick={() => setAll((x) => !x)}>
            {all ? 'Fewer ▴' : `All ${d.people.length} ▾`}
          </button>
        )}
      </div>
      <div>
        <div className="label mb-2">The town</div>
        {!d.metrics.length && <p className="text-[13px] text-mute italic">No measure moved by enough to mention.</p>}
        <ul className="space-y-1 text-[13px]">
          {d.metrics.map((m) => {
            const up = m.to > m.from;
            const fine = up === m.good;
            const f = (v: number) => (m.key === 'gini' ? v.toFixed(2) : Math.round(v).toLocaleString('en-GB'));
            return (
              <li key={m.key} className="flex items-baseline justify-between gap-3">
                <span className="text-dim">{m.label}</span>
                <span className="num">
                  <span className="text-mute">{f(m.from)} → </span>
                  <span style={{ color: fine ? 'var(--color-good)' : 'var(--color-bad)' }}>{f(m.to)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/**
 * What the observer's recent acts did. Two readings, kept apart: the society the moment after against
 * the moment before, and — on request — the society today against the one that would exist had the
 * act never happened.
 */
export function Aftermath() {
  const w = useWorld();
  const acts = useSim((s) => s.acts);
  const askOtherwise = useSim((s) => s.askOtherwise);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  if (!acts.length) return null;
  const act = acts.find((a) => a.id === pick) ?? acts[0];
  const since = w.day - act.day;
  const o = act.otherwise;
  const stale = o && o.days !== since;
  return (
    <Panel boxed title="What it changed" aside={<span>kept for this session · the last {acts.length === 1 ? 'act' : `${acts.length} acts`}</span>} className="mb-8 border-gold-soft/60">
      <div data-testid="aftermath">
        <div className="mb-4 flex flex-wrap gap-1.5">
          {acts.map((a) => (
            <Chip key={a.id} active={a.id === act.id} onClick={() => setPick(a.id)}>
              {a.label} <span className="num text-mute">day {a.day}</span>
            </Chip>
          ))}
        </div>

        <h4 className="mb-2 font-display text-[21px] leading-tight font-semibold">
          {act.label} <span className="text-dim italic">— at once</span>
        </h4>
        <Changes d={act.diff} empty="Nothing about anyone changed in the moment. Whatever this does, it will do through what people make of it." />

        <div className="mt-5 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-display text-[21px] leading-tight font-semibold">
              And otherwise? <span className="text-dim italic">{since === 0 ? '— no time has passed yet' : `— ${since} ${since === 1 ? 'day' : 'days'} on`}</span>
            </h4>
            <Btn
              tone="gold"
              small
              disabled={since === 0 || busy || since > 720}
              title={since > 720 ? 'Too long ago to replay here; use the Laboratory for long comparisons.' : 'Run the untouched copy of the town forward to today and set it beside this one'}
              onClick={() => {
                setBusy(true);
                // Let the button repaint before the replay, which is synchronous.
                setTimeout(() => {
                  askOtherwise(act.id);
                  setBusy(false);
                }, 30);
              }}
            >
              {busy ? 'Replaying…' : o ? (stale ? 'Replay to today' : 'Replayed') : 'What would have happened otherwise?'}
            </Btn>
          </div>
          {!o ? (
            <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-mute">
              A copy of {w.name} was taken the instant before you acted. Run forward untouched, with the same dice, it shows the town as it would be today. The comparison is one alternate history — not an average, and not a prediction.
            </p>
          ) : (
            <div className="mt-3" data-testid="otherwise">
              <p className="mb-3 max-w-3xl text-[13px] leading-relaxed text-dim">
                {o.days} days after the act, this is how the town differs from the one where you did nothing{stale ? ` (as of day ${act.day + o.days}; replay to bring it up to today)` : ''}. Everything listed follows from the intervention, directly or through the chain of chance it set off. It is one alternate history, not a certainty.
              </p>
              <Changes d={o.diff} empty="The two towns are indistinguishable: the act has left no trace." />
              {(o.onlyHere.length > 0 || o.onlyThere.length > 0) && (
                <div className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
                  {(
                    [
                      ['Happened only because you acted', o.onlyHere],
                      ['Would have happened, and did not', o.onlyThere],
                    ] as const
                  ).map(([title, list]) => (
                    <div key={title}>
                      <div className="label mb-1.5">
                        {title} · {list.length}
                      </div>
                      {!list.length && <p className="text-[13px] text-mute italic">Nothing major.</p>}
                      <ul className="space-y-1.5 text-[13px]">
                        {list.map((e) => (
                          <li key={e.id} className="leading-snug">
                            <span className="num mr-1.5 text-[10.5px] text-mute">day {e.day}</span>
                            <span className="font-medium">{e.title}.</span> <span className="text-dim">{linkNames(w, e.text, e.actors)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
