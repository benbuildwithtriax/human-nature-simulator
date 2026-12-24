import type { ReactNode } from 'react';
import { SPEEDS, VIEWS, useSim, type ViewKey } from '../store/useSim';

const CONTENTS = [
  ['how', 'How it works'],
  ['day', 'One simulated day'],
  ['sections', 'The eight sections'],
  ['minds', 'Minds, memory and loss'],
  ['lives', 'Families, consequences and stories'],
  ['controls', 'Controls'],
  ['run', 'Running a simulation'],
  ['god', 'God Mode in detail'],
  ['lab', 'The Laboratory'],
  ['know', 'Worth knowing'],
] as const;

const SECTION_NOTES: Record<string, string> = {
  society: 'The front page: a short reading of the town drawn from its own figures, the vital signs, the whole history on one line, a map of where everyone is, the stories unfolding, the people to watch, the latest dispatches, the Steward, the children, and the economy.',
  stories: 'The threads the town is living through — feuds, courtships, households under strain, falls and rises, ventures, contests, griefs — each told from the events that make it up, with the question it currently turns on.',
  individuals: 'A directory of every character. Search by name, trade or temperament, and sort.',
  relationships: 'The social network. Choose which kinds of tie are shown, then click a person or a connection to inspect it.',
  observatory: 'Statistics: eight indicators, charts over time, the distribution of wealth, leaderboards and a live activity feed.',
  archive: 'The full history. Search it, and filter by person, category and importance. Its Chronicle tab keeps only the turning points.',
  god: 'All your controls and interventions.',
  lab: 'Comparative experiments: copies of one society run side by side, each with a different intervention.',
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
            A self-running town of a hundred simulated people that lives entirely in your browser. Press Run, days tick by, and you watch, investigate and interfere.
          </p>
        </header>

        <Chapter id="how" title="How it works">
          <Terms
            items={[
              ['No server', 'Everything runs in your browser. There are no accounts and no AI services; behaviour comes from a rule-based engine.'],
              ['Seeds', 'Each world grows from a seed word. The same seed always produces the same hundred people and, if you never interfere, the same history.'],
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

        <Chapter id="sections" title="The eight sections">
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
            Clicking any person, anywhere, opens their <B>dossier</B> — a side panel with four tabs:
          </p>
          <Terms
            items={[
              ['Profile', 'Current state, the threads they are in the middle of, family, character drawn as a shape, form at work, ambitions, finances and their record.'],
              ['Mind', 'Private motivations, memories, losses and standing — see below.'],
              ['Relationships', 'Every tie, with affinity and the trust each side holds in the other. Open “History” on any of them for the pair’s own record: milestones in order, strain at home and where it came from, and what each remembers of the other.'],
              ['Life', 'The last few days choice by choice, significant decisions with the reasons behind them, recent interactions and a life timeline.'],
            ]}
          />
        </Chapter>

        <Chapter id="minds" title="Minds, memory and loss">
          <p>
            Open anyone’s dossier and choose <B>Mind</B>. What you see there is what the simulation itself uses to decide what that person does next.
          </p>
          <Terms
            items={[
              [
                'Memories',
                'People remember what was done to them and for them: a betrayal, a loan, a rejection, a kindness in a bad week. Slight memories fade within a season; defining ones barely fade at all. A memory acted on, or added to, grows stronger. Someone swindled once is slower to trust anyone, and trust in the person who did it does not simply grow back.',
              ],
              [
                'Private motivations',
                'Everyone has seven hidden drives — for recognition, security, control, belonging; envy; fear of failure; moral boundaries. You are told none of them. Each is revealed only once that person’s own choices have been visibly moved by it several times. Until then it appears in their reasoning as “something unspoken”.',
              ],
              [
                'Why did they do that?',
                'Under Life, any decision can be opened. The inspector shows what drew them to the choice, what held them back, which memories weighed, how they stood with the other person, what else they considered and how likely each was, and what actually changed that day. These are the numbers the choice was made from — not an explanation written afterwards.',
              ],
              [
                'Loss',
                'When someone dies or vanishes, each person who knew them responds according to the bond they actually had. A devoted spouse grieves for most of a year; a marriage gone cold, much less; a hostile one may bring relief. Grief lowers mood, changes what people do with their days, eases faster among friends, and ends in adaptation rather than forgetting.',
              ],
              ['Word of mouth', 'A wrong or a kindness is known first only to those involved. It reaches friends the next day, their friends the day after, and fades within three steps. Reputations shift as the story travels.'],
              ['Circles', 'Groups of three or more who count one another among their closest friends. Nobody is assigned to one. A circle’s leader can deliver its votes, which is why candidates court them.'],
            ]}
          />
        </Chapter>

        <Chapter id="lives" title="Families, consequences and stories">
          <Terms
            items={[
              [
                'Kin',
                'Some of the founders are parents and grown children, or brothers and sisters; a few are estranged. Kin look out for one another more readily than friends do, do not court one another, and grieve one another harder.',
              ],
              [
                'Children',
                'Couples who are settled and not under strain may have children. A child is not yet a character: it is a cost and a joy to its household. At eighteen it joins the town as a person in its own right, with a temperament drawn from both parents, their name, and whatever was left to it.',
              ],
              [
                'Inheritance',
                'An estate passes to a spouse, then to children in equal parts, then to brothers and sisters, a parent, or the closest companion. A child’s share is held in trust at the Commons Bank. A business passes to family where there is family; two heirs with equal claims may fall out over it. Orphans are taken in by kin, or become wards of the town.',
              ],
              [
                'Trouble travels',
                'A lost living puts strain on a marriage; some partners quarrel, others stand by each other, and which depends on who they are. Grief, strain at home and want all lower a person’s form at work; poor form brings a warning, then dismissal — which is its own trouble at home. Marriages settle to a level that suits the couple, and some end.',
              ],
              [
                'Affairs and jealousy',
                'A cooling marriage, a strained one, or simply a person of loose principles may lead to an affair. It is a secret until it is discovered; then it is a betrayal like any other, and often the end. Those passed over when someone they loved chooses another remember that too.',
              ],
              [
                'Because, and led to',
                'When one event follows from another, the simulation writes the link down at that moment. The archive and the dispatches show it: “Because a business has closed, day 141 · Led to a warning at work”. Open the line to walk the chain. No link is inferred afterwards.',
              ],
              [
                'Stories',
                'A thread opens when the record gives it reason to — a first quarrel, a courtship, a new firm, a death — gathers the events that belong to it, and closes when the matter is settled. The question under each title is read from the present state of the people in it. Nothing is scripted and no ending is preferred.',
              ],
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
                  <Key>1</Key>–<Key>8</Key>
                </span>,
                'Jump to a section.',
              ],
              [<Key key="k">?</Key>, 'Open this guide.'],
              [<Key key="k">Esc</Key>, 'Close the dossier.'],
              ['Sun / moon', 'Switch between the night theme and the paper theme. Your choice is remembered.'],
              ['Speaker', 'A quiet two-note tone when something major happens. Off unless you turn it on; made in the browser, with no audio files.'],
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
                <B>Read the story back.</B> <Go to="stories">Stories</Go> tells each thread from its beginning. The <Go to="archive">Event Archive</Go>, filtered to one person or to major events, shows what each event followed from and what it led to.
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
                  Major events (community celebration, snap election, public scandal), opportunities (rich contracts, hiring fair, scholarship, public post) and crises (fever, fire). The destructive ones take two presses: the
                  first arms, the second fires.
                </>,
              ],
              [
                'An individual',
                <>
                  Choose a subject, then give or take money, bind them to another person (<B>Befriend</B>, <B>Enamour</B>, <B>Estrange</B>), or remove them. The “Intervene” link in a dossier brings you here with that
                  person already chosen.
                </>,
              ],
              [
                'Four ways to be gone',
                <>
                  <B>Death</B>: known and final; the estate passes to a spouse, children or other kin, a business to its heirs, young children to a guardian, and those who loved them mourn. <B>Disappearance</B>: nobody knows; their money is held in trust, people search and
                  speculate, and hope fades slowly. <B>Erasure, records kept</B>: gone by your hand, with their money; everyone remembers and feels the absence, but nobody searches. <B>Complete erasure</B>: every trace is
                  removed — relationships, memories, events, mentions in other people’s histories — so nobody reacts, because nobody remembers.
                </>,
              ],
              ['A new character', 'Set a name, age, occupation, temperament and starting wealth — or introduce a wholly random stranger.'],
              ['Custom event', 'Write a headline and a description, choose who is affected, and set the effect per person on happiness, stress, wealth, reputation and trust.'],
              [
                'What it changed',
                <>
                  After each act, a panel at the top sets the town the moment after against the moment before: who was touched, and which measures moved. Run on a while and ask <B>What would have happened otherwise?</B> — the
                  copy of the town taken the instant before you acted is run forward, untouched and with the same dice, and set beside the real one. You see who stands differently, what happened only because you acted, and
                  what would have happened and did not. It is one alternate history, not an average: for that, use the Laboratory. The last five acts are kept for the session.
                </>,
              ],
              ['Your interventions', 'A running log of what you have done.'],
              ['A new society', 'Type a seed, ask for a suggestion, or reuse the same seed to replay this world from day 0. Resetting erases the current society and cannot be undone.'],
            ]}
          />
        </Chapter>

        <Chapter id="lab" title="The Laboratory">
          <p>
            God Mode’s own account of what an act changed is a single alternate history of the town you are watching. The <Go to="lab">Laboratory</Go> is for designed comparisons: it copies a society two to four times, applies a different
            intervention to each copy, runs them all forward, and sets the results side by side.
          </p>
          <Terms
            items={[
              ['Starting point', 'Either your town exactly as it stands today — with all its history, grudges and debts — or a newly generated one from a seed you choose.'],
              ['Societies', 'Give each a name and a list of interventions with the day they happen. Leave one with none: that is your control.'],
              ['Results', 'A table of outcomes with the difference from the first society, a chart of any measure over time, what happened in each, and the day on which each first departed from the control.'],
              ['Reproducible', 'The same design always gives the same result, to the last coin. Each society’s fingerprint is shown so you can check.'],
              ['Independent', 'Every copy is separate. Nothing an experiment does can reach another copy, or your town.'],
              ['A caution', 'One run mixes the effect of your intervention with the chain of chance it sets off. Before believing a difference, repeat the design.'],
              [
                'Repeat',
                'Run the whole comparison 5, 10 or 20 times. From a seed, each repeat is a different society; from your town, each is the same town on the same day with the dice thrown afresh. You get each society’s mean and spread, the average difference from the first society, and in how many runs it pointed the same way.',
              ],
              [
                'Consistent, leaning, mixed',
                'Consistent: the same direction in at least nine runs in ten (and at least five runs). Leaning: at least three in four. Mixed: chance decided as often as the intervention. These describe the runs you made — not a proof about every possible society.',
              ],
              ['How long', 'A repeated design lives many simulated days — 10 repeats of three societies for 180 days is 5,400. The button shows the time left, and you can cancel.'],
              ['Export', 'Save the results as JSON, and the day-by-day series — or every repeated run — as CSV.'],
            ]}
          />
        </Chapter>

        <Chapter id="know" title="Worth knowing">
          <Terms
            items={[
              ['Older saves', 'A society saved before memories and motives existed is upgraded when it loads. Its people start with no memories, and with the private drives they would always have had.'],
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
