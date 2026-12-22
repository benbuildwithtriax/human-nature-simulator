import { BASE_NEED, aliveBusinesses, alivePeople, dateLabel } from '../engine/core';
import { PHASE_LABEL, PLEDGE_LABEL, SECTOR_LABEL } from '../engine/data';
import type { Snapshot } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { EventRow } from '../ui/Feed';
import { Sparkline } from '../ui/charts';
import { Btn, Delta, Empty, Meter, Panel, Sigil, Who, crowns, fmt } from '../ui/primitives';
import { TownMap } from './TownMap';

export function StatTile({ label, value, history, pick, invert, suffix = '', note }: { label: string; value: string; history: Snapshot[]; pick: (s: Snapshot) => number; invert?: boolean; suffix?: string; note?: string }) {
  const recent = history.slice(-60).map(pick);
  const now = recent[recent.length - 1] ?? 0;
  const then = history.length > 7 ? pick(history[history.length - 8]) : (recent[0] ?? now);
  return (
    <div className="rounded-md border border-line bg-panel px-4 py-3.5">
      <div className="label mb-2">{label}</div>
      <div className="flex items-baseline justify-between gap-2">
        <div className="num text-[26px] leading-none font-medium">{value}</div>
        <Delta value={now - then} invert={invert} suffix={suffix} />
      </div>
      <div className="mt-2.5">
        <Sparkline values={recent} width={200} height={24} color="var(--color-gold-soft)" fluid />
      </div>
      <div className="mt-1 text-[10.5px] text-mute">{note ?? 'change over 7 days · 60-day trend'}</div>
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
  const dispatches = w.events.filter((x) => x.importance >= 2).slice(-12).reverse();
  const publicStaff = people.filter((p) => p.job?.employer === 'public');
  const idle = people.filter((p) => !p.job);
  const untilVote = w.politics.nextElectionDay - w.day;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="label mb-1 !text-gold-soft">Section I · The Society</div>
          <h1 className="font-display text-5xl leading-none font-medium tracking-tight">{w.name}</h1>
          <p className="mt-2 font-display text-xl text-dim italic">{w.motto}</p>
        </div>
        <div className="text-right text-[13px] text-dim">
          <div className="num text-fg">
            Day {w.day} · {dateLabel(w.day)}
          </div>
          <div>
            {people.length} residents · {firms.length} enterprises · {Object.keys(w.rels).length} known ties
          </div>
        </div>
      </div>

      {w.day === 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-gold-soft/50 bg-gold-deep/40 px-4 py-3">
          <p className="text-[13px] text-fg/90">
            Forty people have just been recorded in the first census. Nothing has happened yet. Press <span className="font-medium text-gold">Run</span> and watch what they make of one another.
          </p>
          <Btn tone="gold" onClick={() => useSim.getState().setRunning(true)}>
            Begin the experiment
          </Btn>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Population" value={String(people.length)} history={h} pick={(s) => s.population} />
        <StatTile label="Average happiness" value={last ? last.happiness.toFixed(0) : '—'} history={h} pick={(s) => s.happiness} />
        <StatTile label="Average wealth" value={last ? fmt(last.avgWealth) : '—'} history={h} pick={(s) => s.avgWealth} suffix=" cr" />
        <StatTile label="Social stability" value={last ? last.stability.toFixed(0) : '—'} history={h} pick={(s) => s.stability} />
        <StatTile label="Economic health" value={last ? last.economy.toFixed(0) : '—'} history={h} pick={(s) => s.economy} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-5">
          <Panel title={`${w.name} today`} aside={<span>Where everyone is, and what they are doing</span>}>
            <TownMap w={w} />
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

          <div className="grid gap-5 md:grid-cols-2">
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

        <div className="space-y-5">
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
            {e.austerity && <p className="mt-3 text-xs text-[#f0a3a3]">Austerity in force: the treasury cannot meet its obligations in full.</p>}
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
