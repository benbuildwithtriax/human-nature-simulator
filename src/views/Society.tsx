import { BASE_NEED, aliveBusinesses, alivePeople, dateLabel } from '../engine/core';
import { PHASE_LABEL, PLEDGE_LABEL, SECTOR_LABEL } from '../engine/data';
import { minorAge } from '../engine/kin';
import { STORY_LABEL, storyQuestion, watchlist } from '../engine/stories';
import type { Snapshot, World } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { EventRow } from '../ui/Feed';
import { Sparkline, useWidth } from '../ui/charts';
import { lede } from '../ui/lede';
import { Btn, Delta, Empty, Meter, Panel, Sigil, Who, crowns, fmt } from '../ui/primitives';
import { Cast, Heat, STORY_COLOR } from './Stories';
import { TownMap } from './TownMap';

/** One vital sign: a figure set in type, its change over a week, and its recent course. No box. */
export function StatTile({ label, value, history, pick, invert, suffix = '', note }: { label: string; value: string; history: Snapshot[]; pick: (s: Snapshot) => number; invert?: boolean; suffix?: string; note?: string }) {
  const recent = history.slice(-60).map(pick);
  const now = recent[recent.length - 1] ?? 0;
  const then = history.length > 7 ? pick(history[history.length - 8]) : (recent[0] ?? now);
  return (
    <div className="border-l border-line py-1 pr-3 pl-4" title={note ?? 'Change over 7 days · 60-day trend'}>
      <div className="label mb-1.5">{label}</div>
      <div className="flex items-end justify-between gap-2">
        <div className="figure text-[40px]">{value}</div>
        <div className="pb-0.5 text-right">
          <Delta value={now - then} invert={invert} suffix={suffix} />
        </div>
      </div>
      <div className="mt-2">
        <Sparkline values={recent} width={200} height={22} color="var(--color-gold-soft)" fluid />
      </div>
    </div>
  );
}

const CHRON_TONE: Record<string, string> = {
  politics: 'var(--color-s-blue)',
  economy: 'var(--color-s-amber)',
  enterprise: 'var(--color-s-amber)',
  betrayal: 'var(--color-s-red)',
  alliance: 'var(--color-s-aqua)',
  conflict: 'var(--color-s-orange)',
  bond: 'var(--color-s-magenta)',
  figure: 'var(--color-gold)',
  wealth: 'var(--color-s-amber)',
  loss: 'var(--color-s-violet)',
  divine: 'var(--color-s-magenta)',
};

/** The whole history at a glance: the town's happiness as a line, its turning points as marks. */
function TimeRibbon({ w }: { w: World }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const setView = useSim((s) => s.setView);
  const h = w.history;
  if (h.length < 12) return null;
  const H = 54;
  const W = Math.max(200, width);
  const d0 = h[0].day;
  const d1 = Math.max(h[h.length - 1].day, d0 + 1);
  const x = (day: number) => ((day - d0) / (d1 - d0)) * W;
  // Scaled to the range the town has actually moved through, so that its course can be read.
  const lo = Math.min(...h.map((s) => s.happiness)) - 2;
  const hi = Math.max(...h.map((s) => s.happiness)) + 2;
  const y = (v: number) => 5 + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - 24);
  const step = Math.max(1, Math.floor(h.length / 300));
  const pts = h.filter((_, i) => i % step === 0 || i === h.length - 1);
  const line = pts.map((s, i) => `${i ? 'L' : 'M'}${x(s.day).toFixed(1)},${y(s.happiness).toFixed(1)}`).join('');
  const marks = w.chronicle.filter((c) => c.day >= d0);
  return (
    <div ref={ref} className="mb-7">
      <div className="mb-1 flex items-baseline justify-between">
        <span className="label">
          The record so far · average happiness ({Math.round(lo + 2)}–{Math.round(hi - 2)}), with the turning points marked
        </span>
        <button type="button" className="label hover:!text-gold" onClick={() => setView('archive')}>
          {marks.length} in the chronicle →
        </button>
      </div>
      <svg width={W} height={H} className="block" role="img" aria-label={`Average happiness from day ${d0} to day ${d1}, with ${marks.length} turning points marked`}>
        <line x1="0" y1={H - 12} x2={W} y2={H - 12} stroke="var(--color-line)" />
        <path d={`${line}L${W},${H - 12}L0,${H - 12}Z`} fill="var(--color-gold)" opacity="0.07" />
        <path d={line} fill="none" stroke="var(--color-gold-soft)" strokeWidth="1.3" />
        {marks.map((c) => (
          <g key={c.id}>
            <title>{`Day ${c.day} — ${c.title}`}</title>
            <rect x={x(c.day) - 4} y={0} width="8" height={H} fill="transparent" />
            <line x1={x(c.day)} y1={H - 16} x2={x(c.day)} y2={H - 6} stroke={CHRON_TONE[c.kind] ?? 'var(--color-edge)'} strokeWidth="1.6" />
          </g>
        ))}
        <text x="0" y={H} fontSize="9" fill="var(--color-mute)" fontFamily="var(--font-mono)">
          day {d0}
        </text>
        <text x={W} y={H} fontSize="9" textAnchor="end" fill="var(--color-mute)" fontFamily="var(--font-mono)">
          day {d1}
        </text>
      </svg>
    </div>
  );
}

export function Society() {
  const w = useWorld();
  const setView = useSim((s) => s.setView);
  const people = alivePeople(w);
  const firms = aliveBusinesses(w).sort((a, b) => b.revenue - a.revenue);
  const h = w.history;
  const last = h[h.length - 1];
  const leader = w.politics.leaderId ? w.people[w.politics.leaderId] : null;
  const e = w.economy;
  const need = BASE_NEED * e.priceIndex;
  const dispatches = w.events.filter((x) => x.importance >= 2).slice(-10).reverse();
  const publicStaff = people.filter((p) => p.job?.employer === 'public');
  const idle = people.filter((p) => !p.job);
  const untilVote = w.politics.nextElectionDay - w.day;
  const open = w.stories.filter((s) => s.open).sort((a, b) => b.heat - a.heat || b.lastDay - a.lastDay);
  // One face per thread: the other party is named in the question beside them.
  const seen = new Set<number>();
  const watch = watchlist(w, 12)
    .filter((x) => !seen.has(x.story.id) && !!seen.add(x.story.id))
    .slice(0, 5);
  const text = lede(w);
  const minors = [...w.minors].sort((a, b) => minorAge(b, w.day) - minorAge(a, w.day));

  return (
    <div>
      <header className="mb-6 grid gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-end">
        <div>
          <div className="kicker mb-2">
            Day {w.day} · {dateLabel(w.day)}
          </div>
          <h1 className="font-display text-[64px] leading-[0.86] font-medium tracking-tight sm:text-[84px]">{w.name}</h1>
          <p className="mt-3 font-display text-[22px] leading-tight text-dim italic">{w.motto}</p>
        </div>
        <div>
          <p className="dropcap font-display text-[20px] leading-[1.32] text-fg/90" data-testid="lede">
            {text.join(' ')}
          </p>
          <div className="num mt-2.5 text-[11px] text-mute">
            {people.length} residents{w.minors.length ? ` · ${w.minors.length} children` : ''} · {firms.length} enterprises · {Object.keys(w.rels).length} known ties
          </div>
        </div>
      </header>

      {w.day === 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-y border-gold-soft/60 bg-gold-deep/40 px-4 py-3">
          <p className="text-[13.5px] text-fg/90">
            Nothing has happened yet. Press <span className="font-medium text-gold">Run</span> and watch what they make of one another.
          </p>
          <Btn tone="gold" onClick={() => useSim.getState().setRunning(true)}>
            Begin the experiment
          </Btn>
        </div>
      )}

      <div className="rule-double mb-6 overflow-hidden pt-4">
       <div className="-ml-[17px] grid grid-cols-2 gap-y-4 md:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Population" value={String(people.length)} history={h} pick={(s) => s.population} />
        <StatTile label="Average happiness" value={last ? last.happiness.toFixed(0) : '—'} history={h} pick={(s) => s.happiness} />
        <StatTile label="Average wealth" value={last ? fmt(last.avgWealth) : '—'} history={h} pick={(s) => s.avgWealth} suffix=" cr" />
        <StatTile label="Social stability" value={last ? last.stability.toFixed(0) : '—'} history={h} pick={(s) => s.stability} />
        <StatTile label="Economic health" value={last ? last.economy.toFixed(0) : '—'} history={h} pick={(s) => s.economy} />
       </div>
      </div>

      <TimeRibbon w={w} />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-8">
          <Panel title={`${w.name} today`} aside={<span>Where everyone is, and what they are doing</span>}>
            <TownMap w={w} />
          </Panel>

          <Panel
            title="Stories unfolding"
            aside={
              <button type="button" className="label hover:!text-gold" onClick={() => setView('stories')}>
                All {w.stories.length} threads →
              </button>
            }
          >
            {!open.length ? (
              <Empty>No thread has opened yet. A courtship, a quarrel or a new venture will start one.</Empty>
            ) : (
              <div className="grid gap-x-8 gap-y-5 md:grid-cols-2" data-testid="front-stories">
                {open.slice(0, 4).map((s) => (
                  <article key={s.id}>
                    <div className="mb-1 flex items-center gap-3">
                      <span className="kicker" style={{ color: STORY_COLOR[s.kind] }}>
                        {STORY_LABEL[s.kind]}
                      </span>
                      <Heat value={s.heat} />
                      <span className="num text-[10.5px] text-mute">{w.day - s.openedDay} days</span>
                    </div>
                    <h4 className="font-display text-[23px] leading-[1.08] font-semibold tracking-tight">{s.title}</h4>
                    <p className="mt-1 font-display text-[17px] leading-snug text-gold italic">{storyQuestion(w, s)}</p>
                    <p className="mt-1.5 text-[13px] leading-snug text-dim">
                      <span className="num mr-1.5 text-[10.5px] text-mute">day {s.beats[s.beats.length - 1]?.day}</span>
                      {s.beats[s.beats.length - 1]?.text}
                    </p>
                    <div className="mt-2">
                      <Cast w={w} s={s} size={24} />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Enterprises" aside={<span className="num">{firms.length} trading</span>} pad={false}>
            {!firms.length && <Empty>Every business in town has closed.</Empty>}
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="label border-b border-line text-left">
                    <th className="px-4 py-2 font-normal">Enterprise</th>
                    <th className="px-2 py-2 font-normal">Proprietor</th>
                    <th className="px-2 py-2 text-right font-normal">Staff</th>
                    <th className="px-2 py-2 text-right font-normal">Takings / day</th>
                    <th className="px-2 py-2 text-right font-normal">Cash</th>
                    <th className="px-4 py-2 font-normal">Condition</th>
                  </tr>
                </thead>
                <tbody>
                  {firms.map((b) => {
                    const state = b.strain >= 6 ? ['Failing', 'var(--color-bad)'] : b.strain >= 2 ? ['Strained', 'var(--color-s-orange)'] : b.openings ? ['Hiring', 'var(--color-good)'] : ['Steady', 'var(--color-mute)'];
                    return (
                      <tr key={b.id} className="border-b border-line last:border-0 hover:bg-raise/60">
                        <td className="px-4 py-2">
                          <div className="font-medium">{b.name}</div>
                          <div className="text-[11px] text-mute">
                            {b.kind} · {SECTOR_LABEL[b.sector]} · {b.foundedDay > 0 ? `founded day ${b.foundedDay}` : 'long established'}
                          </div>
                        </td>
                        <td className="px-2 py-2">
                          {b.ownerIds.map((id, i) => (
                            <span key={id}>
                              {i > 0 && ' & '}
                              <Who person={w.people[id]} />
                            </span>
                          ))}
                        </td>
                        <td className="num px-2 py-2 text-right">{b.employeeIds.length}</td>
                        <td className="num px-2 py-2 text-right">{fmt(b.revenue)}</td>
                        <td className="num px-2 py-2 text-right">{fmt(b.cash)}</td>
                        <td className="px-4 py-2">
                          <span className="inline-flex items-center gap-1.5 text-xs text-dim">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: state[1] }} />
                            {state[0]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="grid gap-x-8 gap-y-8 md:grid-cols-2">
            <Panel title="Public institutions" aside={<span className="num">{publicStaff.length} on the civic payroll</span>}>
              <ul className="space-y-1.5 text-[13px]">
                {publicStaff.map((p) => (
                  <li key={p.id} className="flex items-baseline justify-between gap-3">
                    <Who person={p} />
                    <span className="truncate text-right text-xs text-mute">{p.job!.title}</span>
                  </li>
                ))}
                {!publicStaff.length && <Empty>No one is employed by the Assembly.</Empty>}
              </ul>
            </Panel>
            <Panel title="Without work" aside={<span className="num">{idle.length}</span>}>
              <ul className="space-y-1.5 text-[13px]">
                {idle.map((p) => (
                  <li key={p.id} className="flex items-baseline justify-between gap-3">
                    <Who person={p} />
                    <span className="num text-xs text-mute">
                      {p.record.daysUnemployed} days · {crowns(p.wealth)}
                    </span>
                  </li>
                ))}
                {!idle.length && <Empty>Everyone who wants work has it.</Empty>}
              </ul>
            </Panel>
          </div>
        </div>

        <div className="min-w-0 space-y-8">
          <Panel title="People to watch" aside={<span title="Those at the centre of the most active threads. Ranked by how much is happening around them, not by importance.">by what is happening around them</span>}>
            {!watch.length ? (
              <Empty>Nobody stands out yet.</Empty>
            ) : (
              <ul className="space-y-3" data-testid="watchlist">
                {watch.map(({ person: p, story }) => (
                  <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
                    <Sigil person={p} size={40} ring={!!p.office} />
                    <div className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <Who person={p} className="font-display text-[19px] leading-tight font-semibold" />
                        <span className="truncate text-[11px] text-mute">
                          {p.age} · {p.occupation}
                        </span>
                      </div>
                      <div className="text-[12.5px] leading-snug text-dim">
                        <span style={{ color: STORY_COLOR[story.kind] }}>{STORY_LABEL[story.kind]}.</span> {storyQuestion(w, story) || story.title}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Dispatches"
            aside={
              <button type="button" className="label hover:!text-gold" onClick={() => setView('archive')}>
                Full archive →
              </button>
            }
            pad={false}
          >
            {!dispatches.length ? <Empty>The town is quiet. Advance time.</Empty> : dispatches.map((ev) => <EventRow key={ev.id} w={w} ev={ev} dense />)}
          </Panel>

          <Panel title="The Steward" aside={<span className="num">{untilVote > 0 ? `election in ${untilVote} days` : 'election today'}</span>}>
            {leader ? (
              <>
                <div className="flex items-center gap-3">
                  <Sigil person={leader} size={48} ring />
                  <div className="min-w-0">
                    <Who person={leader} className="font-display text-xl leading-tight font-semibold" />
                    <div className="text-xs text-dim">
                      {PLEDGE_LABEL[w.politics.pledge]} · in office {w.day - w.politics.leaderSince} days
                    </div>
                  </div>
                </div>
                <div className="mt-3.5">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-dim">Public approval</span>
                    <span className="num">{Math.round(w.politics.approval)}%</span>
                  </div>
                  <Meter value={w.politics.approval} />
                </div>
                {w.politics.campaignOpen && (
                  <div className="mt-3.5 border-t border-line pt-3">
                    <div className="label mb-1.5">Standing for election</div>
                    <ul className="space-y-1 text-[13px]">
                      {w.politics.candidates.map((c) => (
                        <li key={c.id} className="flex justify-between gap-2">
                          <Who person={w.people[c.id]} />
                          <span className="text-xs text-mute">{PLEDGE_LABEL[c.pledge]}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <Empty>The Steward’s chair stands empty.</Empty>
            )}
          </Panel>

          <Panel title="Circles" aside={<span title="Groups of three or more who count one another among their closest friends. Nobody is assigned to one.">{w.circles.length} formed</span>}>
            {!w.circles.length ? (
              <Empty>No close circles have formed yet.</Empty>
            ) : (
              <ul className="space-y-2.5">
                {w.circles.slice(0, 6).map((c) => (
                  <li key={c.id} className="text-[13px]">
                    <div className="flex items-baseline justify-between gap-2">
                      <span>
                        <Who person={w.people[c.leaderId]} className="font-medium" /> <span className="text-xs text-mute">leads {c.members.length}</span>
                      </span>
                      {c.backs && w.people[c.backs] && (
                        <span className="text-xs text-dim">
                          backing <Who person={w.people[c.backs]} full={false} />
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-mute">
                      {c.members
                        .filter((id) => id !== c.leaderId)
                        .map((id) => w.people[id]?.first)
                        .join(', ')}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="The next generation" aside={<span title="Children are not yet agents. They are a cost and a joy to their household, inherit in trust if orphaned, and join the town in their own right at eighteen.">{minors.length} not yet of age</span>}>
            {!minors.length ? (
              <Empty>There are no children in {w.name} at present.</Empty>
            ) : (
              <ul className="space-y-1.5 text-[13px]">
                {minors.slice(0, 9).map((m) => {
                  const g = m.guardian ? w.people[m.guardian] : null;
                  const own = g && m.parents.includes(g.id);
                  return (
                    <li key={m.id} className="flex items-baseline justify-between gap-3">
                      <span>
                        {m.first} {m.last} <span className="num text-xs text-mute">{minorAge(m, w.day)}</span>
                      </span>
                      <span className="truncate text-right text-xs text-mute">
                        {g ? (
                          <>
                            {own ? 'child of' : 'in the care of'} <Who person={g} full={false} />
                          </>
                        ) : (
                          'a ward of the town'
                        )}
                        {m.trust > 0 && ` · ${crowns(m.trust)} in trust`}
                      </span>
                    </li>
                  );
                })}
                {minors.length > 9 && <li className="text-xs text-mute">and {minors.length - 9} younger</li>}
              </ul>
            )}
          </Panel>

          <Panel title="Economic climate" aside={<span>{PHASE_LABEL[e.phase]}</span>}>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3 text-[13px]">
              {[
                ['Cost of living', `${need.toFixed(1)} cr / day`],
                ['Price level', `${(e.priceIndex * 100).toFixed(0)}`],
                ['Tax rate', `${Math.round(w.politics.taxRate * 100)}%`],
                ['Welfare', `${Math.round(w.politics.welfareRate * 100)}% of need`],
                ['Treasury', crowns(e.treasury)],
                ['Bank reserve', crowns(e.bank)],
                ['Money in existence', crowns(e.supply)],
                ['Unemployment', last ? `${last.unemployment.toFixed(0)}%` : '—'],
              ].map(([l, v]) => (
                <div key={l}>
                  <dt className="label">{l}</dt>
                  <dd className="num">{v}</dd>
                </div>
              ))}
            </dl>
            {e.austerity && <p className="mt-3 text-xs text-warn">Austerity in force: the treasury cannot meet its obligations in full.</p>}
            <div className="mt-4 border-t border-line pt-3">
              <div className="label mb-1.5">Open opportunities</div>
              {!w.opportunities.length && <div className="text-xs text-mute italic">None at present.</div>}
              <ul className="space-y-1 text-[13px]">
                {w.opportunities.map((o) => (
                  <li key={o.id} className="flex justify-between gap-3">
                    <span className="truncate text-dim">{o.title}</span>
                    <span className="num shrink-0 text-xs text-mute">{o.kind === 'contract' ? crowns(o.value) : o.kind} · {o.expiresDay - w.day}d left</span>
                  </li>
                ))}
              </ul>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
