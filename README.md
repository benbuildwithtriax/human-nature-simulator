# The Human Nature Simulator

An artificial society of a hundred simulated individuals — some of them kin. Each has a personality, ambitions, money worries, memories and opinions about the others. They marry, quarrel, have children, lose work, grieve and die, and their children grow up to take their place. You watch what they make of one another — and, through **God Mode**, interfere.

It is free and will stay free: no accounts, no paid services, nothing to unlock.

Everything runs locally in the browser. No backend, no API keys, no AI services: behaviour comes from a programmed simulation engine (personality-weighted decisions, relationship dynamics, a closed economy and probabilistic events).

## Run it

```bash
npm install
npm run dev      # open the printed localhost URL
npm run build    # production build in dist/ (what Vercel deploys)
npm run soak     # headless engine test: 400 simulated days × 3 seeds + invariants
npm run behaviour  # statistical tests of behaviour across 8 seeded societies (-- quick for 4)
npm run e2e        # browser tests against the production build (needs Chrome or Edge)
npm run profile    # time per daily phase, and growth of everything that accumulates
```

Keyboard: `Space` run/pause · `→` one day · `1`–`8` switch section · `?` guide · `Esc` close dossier. The sun/moon button switches between the night and paper themes; the speaker turns on a quiet tone for major events (off by default).

## The eight sections

| | Section | What it shows |
|---|---|---|
| I | **The Society** | The front page: a reading of the town drawn from its figures, vital signs, the whole history on one line, the town map, stories unfolding, people to watch, dispatches, the Steward, the children |
| II | **Stories** | The threads the town is living through — feuds, courtships, households under strain, rises and falls — each told from the events that make it up |
| III | **Individuals** | Directory of every character; open one for the full dossier |
| IV | **Relationships** | Interactive force-directed social network |
| V | **Observatory** | Indicators over time, leaderboards, wealth distribution, live activity |
| VI | **Event Archive** | Searchable history; every event shows what it followed from and what it led to |
| VII | **God Mode** | Time, economic decrees, crises, opportunities, per-person interventions, custom events — and an account of what each act changed |
| VIII | **Laboratory** | Copies of one society run side by side with different interventions, and compared — once, or repeated 5–20 times to see whether a difference holds or was luck |

A dossier's **Mind** tab shows what a person remembers, what they are grieving and which private motives their behaviour has revealed; any decision under **Life** can be opened to see how it was scored. The **Profile** tab shows their family, the threads they are part of and how they are doing at work; under **Relationships**, any tie opens to the pair's own history. See [docs/EVOLUTION.md](docs/EVOLUTION.md) and [docs/TRANSFORMATION.md](docs/TRANSFORMATION.md) for the full account of these systems and how they were verified.

## How the simulation works

One call to `stepDay(world)` advances the society by a day:

1. **Psychology** — mood drifts toward what each person's circumstances warrant
2. **Ambitions** — short- and long-term goals are measured, completed or abandoned
3. **Opportunities** — contracts, scholarships and public posts appear and expire
4. **Relationships** — affinity settles toward temperamental fit; ties change category
5. **Decisions** — each person scores ~24 possible actions from their traits, mood, goals and relationships, and picks one (deliberate people near-greedily, impulsive people erratically)
6. **Interactions** — the chosen action is resolved, with consequences for money, trust, reputation and mood
7. **Economy** — households spend, firms pay wages/tax/dividends, the treasury pays salaries and welfare
   - then **Pressure** — want strains a marriage; grief and strain lower form at work; poor form brings a warning, then dismissal
8. **Reputation & influence** — reputation settles toward the record of one's deeds
9. **Politics** — approval, campaigns, alliances, elections, leadership challenges, policy
10. **Events** — economic cycles, scandals, festivals, crises, windfalls, arrivals and departures
    - then **Generations** — births, guardianship, coming of age
11. **Record** — a metrics snapshot, personal histories, the chronicle, and the story threads

Principles the engine enforces (and `npm run soak` checks):

- **Money is conserved.** Crowns only enter or leave through God Mode or migration; everything else is a transfer.
- **Seeded and reproducible.** The same seed yields the same hundred people and, absent interventions, the same history. The RNG state is part of the save.
- **Actions have consequences.** Broken promises lower everyone's trust in the defaulter; betrayals ripple to the victim's friends; undiscovered misdeeds accumulate as scandal risk.
- **Causes are recorded, not inferred.** When one event follows from another the engine writes the link down at that moment, and a cause never comes after its effect.
- **Stories are readings, not scripts.** A thread is opened, advanced and closed only by events that occurred.

## Architecture

```
src/
  engine/            Pure TypeScript. No React, no DOM. JSON-serialisable world.
    types.ts           data model
    rng.ts             seeded PRNG
    data.ts            names, occupations, temperaments, places
    generator.ts       character + world generation
    goals.ts           ambitions
    mind.ts            decision-making (the `Mind` interface + rule-based default)
    interactions.ts    resolving actions into consequences
    relationships.ts   affinity, trust, categories
    psychology.ts      mood, reputation, influence
    economy.ts         closed-loop economy, firms, partnerships, succession
    pressure.ts        household strain and form at work
    kin.ts             kinship, children, coming of age, estates
    stories.ts         story threads read from the record
    impact.ts          what an intervention changed; the counterfactual replay
    memory.ts / inner.ts / loss.ts / news.ts / chronicle.ts / experiment.ts
    politics.ts        elections, policy, disputes
    events.ts          event engine
    god.ts             every God Mode intervention
    metrics.ts         snapshots and leaderboards
    simulation.ts      the day loop (orchestration)
    persistence.ts     serialising, migration
  store/useSim.ts    Zustand store: clock, navigation, autosave
  store/storage.ts   the save, kept in IndexedDB (a 100-person town outgrows localStorage)
  ui/                Shared components (charts, dossier, feed, primitives)
  views/             The eight sections
scripts/soak.ts      Headless invariant + balance test
```

### Plugging in AI-driven characters later

Decision-making sits behind one interface:

```ts
interface Mind { decide(S: Sim, person: Person): Choice }
stepDay(world, myMind)
```

`ruleMind` is the built-in utility model. An LLM-backed mind only has to return a `Choice` (an action type plus optional target); resolution, consequences and bookkeeping stay in the engine.
