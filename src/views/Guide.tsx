import type { ReactNode } from 'react';
import { SPEEDS, VIEWS, useSim, type ViewKey } from '../store/useSim';

const CONTENTS = [
  ['how', 'How it works'],
  ['day', 'One simulated day'],
  ['sections', 'The six sections'],
  ['controls', 'Controls'],
  ['run', 'Running a simulation'],
  ['god', 'God Mode in detail'],
  ['know', 'Worth knowing'],
] as const;

const SECTION_NOTES: Record<string, string> = {
  society: 'The overview: headline numbers, a town map showing where everyone is and what they are doing, enterprises, public institutions, who is out of work, the Steward and the economic climate.',
  individuals: 'A directory of every character. Search by name, trade or temperament, and sort.',
  relationships: 'The social network. Choose which kinds of tie are shown, then click a person or a connection to inspect it.',
  observatory: 'Statistics: eight indicators, charts over time, the distribution of wealth, leaderboards and a live activity feed.',
  archive: 'The full history. Search it, and filter by person, category and importance.',
  god: 'All your controls and interventions.',
};

function Chapter({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={`guide-${id}`} className="scroll-mt-4 border-t border-line pt-7">
      <h2 className="mb-3 font-display text-[28px] leading-tight font-medium tracking-tight">{title}</h2>
      <div className="space-y-3 text-[14px] leading-relaxed text-dim">{children}</div>
    </section>
  );
}

/** A definition-style list: a short term in the foreground ink, then its explanation. */
function Terms({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid gap-x-5 gap-y-2.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
      {items.map(([term, text], i) => (
        <div key={i} className="contents">
          <dt className="font-medium text-fg">{term}</dt>
          <dd className="max-sm:-mt-1.5 max-sm:mb-1">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2.5">
      {items.map((text, i) => (
        <li key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2">
          <span className="num pt-0.5 text-xs text-gold">{String(i + 1).padStart(2, '0')}</span>
          <span>{text}</span>
        </li>
      ))}
    </ol>
  );
}

const Key = ({ children }: { children: ReactNode }) => <kbd className="num rounded-[3px] border border-edge bg-raise px-1.5 py-0.5 text-[11px] text-fg">{children}</kbd>;
const B = ({ children }: { children: ReactNode }) => <span className="font-medium text-fg">{children}</span>;

export function Guide() {
  const setView = useSim((s) => s.setView);
  const Go = ({ to, children }: { to: ViewKey; children: ReactNode }) => (
    <button type="button" onClick={() => setView(to)} className="font-medium text-gold underline decoration-gold-deep underline-offset-4 hover:decoration-gold">
      {children}
    </button>
  );
  const jump = (id: string) => document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="mx-auto grid max-w-[1080px] gap-x-12 xl:grid-cols-[minmax(0,1fr)_13rem]">
      <article className="min-w-0 space-y-8">
        <header>
          <div className="label mb-1 !text-gold-soft">Guide</div>
          <h1 className="font-display text-4xl leading-none font-medium tracking-tight">How the simulator works</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-dim">
            A self-running town of forty simulated people that lives entirely in your browser. Press Run, days tick by, and you watch, investigate and interfere.
          </p>
        </header>

        <Chapter id="how" title="How it works">
          <Terms
            items={[
              ['No server', 'Everything runs in your browser. There are no accounts and no AI services; behaviour comes from a rule-based engine.'],
              ['Seeds', 'Each world grows from a seed word. The same seed always produces the same forty people and, if you never interfere, the same history.'],
              ['Saving', 'The society saves automatically in the browser you are using. Refreshing continues where you left off; a different device or browser starts its own world.'],
              [
                'Money',
                'The currency is crowns (cr). Money is never created or destroyed inside the town; it only moves between people, firms, the treasury and the bank. Only you, through God Mode, and migration change the total.',
              ],
            ]}
          />
        </Chapter>

        <Chapter id="day" title="One simulated day">
          <Steps
            items={[
              <>
                <B>Everyone chooses.</B> Each person weighs about two dozen possible actions — work hard, socialise, study, look for a job, start a business, help someone, gossip, confront, scheme, rest — and picks one. The choice is
                driven by their thirteen personality traits, mood, money, goals and relationships, with a little chance.
              </>,
              <>
                <B>Actions play out</B> between people, changing affinity, trust, reputation and mood.
              </>,
              <>
                <B>The economy runs.</B> Households spend; firms take revenue, pay rent, tax and wages, hire or lay off, and sometimes close. The treasury pays public salaries and welfare.
              </>,
              <>
                <B>Debts fall due</B> and are repaid or broken.
              </>,
              <>
                <B>Events fire:</B> economic cycles, opportunities, festivals, scandals, fevers, fires, windfalls, losses, arrivals and departures.
              </>,
              <>
                <B>Politics moves on.</B> The Steward governs in 60-day terms, with campaigns and elections that set tax and welfare.
              </>,
              <>
                <B>The record is kept.</B> Moods, reputations and relationships are updated, and the day is written into the charts and the archive.
              </>,
            ]}
          />
        </Chapter>

        <Chapter id="sections" title="The six sections">
          <Terms
            items={VIEWS.map((v) => [
              <span key={v.key} className="flex items-baseline gap-2">
                <span className="num w-5 text-right text-[11px] text-mute">{v.numeral}</span>
                <Go to={v.key}>{v.title}</Go>
              </span>,
              SECTION_NOTES[v.key],
            ])}
          />
          <p className="pt-2">
            Clicking any person, anywhere, opens their <B>dossier</B> — a side panel with three tabs:
          </p>
          <Terms
            items={[
              ['Profile', 'Current state, personality, ambitions, finances and their record.'],
              ['Relationships', 'Every tie, with affinity and the trust each side holds in the other.'],
              ['Chronicle', 'Significant decisions with the reasons behind them, recent interactions and a life timeline.'],
            ]}
          />
        </Chapter>

        <Chapter id="controls" title="Controls">
          <p>
            The top bar holds <B>Run / Pause</B>, jump buttons (<span className="num text-fg">+1</span>, <span className="num text-fg">+7</span>, <span className="num text-fg">+30</span> days) and speed (
            <span className="num text-fg">{SPEEDS.map((s) => s.label).join(' · ')}</span>). At 1× a day takes a second and a half; at 40× about twenty-six days pass each second.
          </p>
          <Terms
            items={[
              [<Key key="k">Space</Key>, 'Run or pause.'],
              [
                <span key="k" className="flex gap-1.5">
                  <Key>.</Key>
                  <Key>→</Key>
                </span>,
                'Advance one day.',
              ],
              [
                <span key="k" className="flex items-center gap-1.5">
                  <Key>1</Key>–<Key>6</Key>
                </span>,
                'Jump to a section.',
              ],
              [<Key key="k">?</Key>, 'Open this guide.'],
              [<Key key="k">Esc</Key>, 'Close the dossier.'],
            ]}
          />
        </Chapter>

        <Chapter id="run" title="Running a simulation, start to finish">
          <Steps
            items={[
              <>
                <B>Open the town.</B> A society is generated on your first visit, at day 0. Look at <Go to="society">The Society</Go> to see the town and its starting numbers.
              </>,
              <>
                <B>Meet the cast.</B> Go to <Go to="individuals">Individuals</Go> and open a few dossiers. Pick two or three people to follow — say an ambitious one, a dishonest one and a lonely one.
              </>,
              <>
                <B>Step slowly first.</B> Press <span className="num text-fg">+1</span> a few times and read the Dispatches on The Society to see what a single day produces.
              </>,
              <>
                <B>Let it run.</B> Press Run at 3× or 10×. Major events appear as a bulletin under the top bar. Pause whenever something interesting happens and click the names involved.
              </>,
              <>
                <B>Watch structures form.</B> After thirty to sixty days, open <Go to="relationships">Relationships</Go> to see friendships, rivalries, couples and mentorships, and the <Go to="observatory">Observatory</Go> for
                trends. The first election comes around day 60.
              </>,
              <>
                <B>Interfere.</B> Open <Go to="god">God Mode</Go>, change something, then run on and watch the consequences. Every intervention is recorded in the history.
              </>,
              <>
                <B>Go long.</B> Use <span className="num text-fg">+100</span> in God Mode, or 40× speed, to reach day 300 and beyond. Over that span firms open and close, unemployment rises and falls, fortunes diverge and
                Stewards change.
              </>,
              <>
                <B>Read the story back.</B> Use the <Go to="archive">Event Archive</Go>, filtered to high importance or to one person, and that person’s Chronicle tab, to reconstruct what happened and why.
              </>,
              <>
                <B>Finish or begin again.</B> There is no end state; you stop when you have seen enough. To start over, use “A new society” in God Mode.
              </>,
            ]}
          />
        </Chapter>

        <Chapter id="god" title="God Mode in detail">
          <Terms
            items={[
              ['Time', 'The same transport controls, plus a +100 day jump.'],
              [
                'Economic conditions',
                <>
                  Decree a phase: <B>Stable</B> (ordinary times), <B>Boom</B> (spending up 40%), <B>Inflation</B> (prices climb, wages lag), <B>Recession</B> (spending collapses, hiring stops), <B>Jobs crisis</B> (every
                  firm under strain), <B>Collapse</B> (savings and firm cash wiped) or <B>Recovery</B> (the bank eases credit). “Coins from the sky” gives 200 crowns to every household.
                </>,
              ],
              [
                'Events and crises',
                <>
                  Major events (community celebration, snap election, public scandal), opportunities (rich contracts, hiring fair, scholarship, public post) and crises (fever, fire).
                </>,
              ],
              [
                'An individual',
                <>
                  Choose a subject, then give or take money, bind them to another person (<B>Befriend</B>, <B>Enamour</B>, <B>Estrange</B>), or remove them from the society. The “Intervene” link in a dossier brings you
                  here with that person already chosen.
                </>,
              ],
              ['A new character', 'Set a name, age, occupation, temperament and starting wealth — or introduce a wholly random stranger.'],
              ['Custom event', 'Write a headline and a description, choose who is affected, and set the effect per person on happiness, stress, wealth, reputation and trust.'],
              ['Your interventions', 'A running log of what you have done.'],
              ['A new society', 'Type a seed, ask for a suggestion, or reuse the same seed to replay this world from day 0. Resetting erases the current society and cannot be undone.'],
            ]}
          />
        </Chapter>

        <Chapter id="know" title="Worth knowing">
          <Terms
            items={[
              ['Experiments', 'Because seeds are reproducible, you can run a world untouched to day 300, note the outcome, reset with the same seed, intervene once, and compare.'],
              [
                'Character tells',
                'Traits show in outcomes, not only in choices. The outgoing end up with more friends and influence; the conscientious gain more skill and wealth, and break fewer promises.',
              ],
              ['Sharing', 'Sending someone the link gives them a fresh society of their own, not yours. To show them the same world, give them your seed word.'],
              ['Browser data', 'Clearing this site’s data in your browser erases your saved society.'],
            ]}
          />
        </Chapter>
      </article>

      <aside className="hidden xl:block">
        <nav className="sticky top-0 border-l border-line pl-5" aria-label="Guide contents">
          <div className="label mb-3">Contents</div>
          <ul className="space-y-2 text-[13px]">
            {CONTENTS.map(([id, title]) => (
              <li key={id}>
                <button type="button" onClick={() => jump(id)} className="text-left text-dim transition-colors hover:text-gold">
                  {title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
    </div>
  );
}
