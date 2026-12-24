# The Transformation

What changed in the second large pass over the simulator, why, and how it was checked. The first pass (memory, private drives, traced decisions, grief, word of mouth, circles, experiments) is described in [EVOLUTION.md](EVOLUTION.md); nothing in it was removed.

Everything remains free and local: no accounts, no paid services, no network calls, no new dependencies.

## 1. What the audit found

| Area | Finding |
|---|---|
| **Sound and kept** | The engine/interface separation, the seeded RNG held in the world, the closed economy, traced decisions, memory, grief, the laboratory, the save migration. |
| **Shallow** | People had no families. Nobody was born and nobody grew up, so a town could only age. An estate went to one person. A firm whose owner died simply closed or passed to a stranger. |
| **Missing** | Consequences did not travel. Losing a job changed a person's mood and nothing else: not their marriage, not their work, not their standing. Events did not record what caused them, so the interface could not honestly say *why*. |
| **Broken in practice** | Marriages were indestructible: affinity between partners saturated near 100 and stayed there, so separations, affairs and jealousy never occurred in thousands of simulated days. |
| **Interface** | Competent, but a dashboard: a sidebar and a grid of identical bordered cards, with nothing that said what was *happening*. One theme. God Mode acted and showed nothing of what the act did. A single click unleashed a fever. |

## 2. Simulation

Save version is now **6**. Versions 4 and 5 are upgraded in place; no kin are invented for an old town.

**Kinship and generations** (`kin.ts`). Founding towns contain parent–child families and sibling pairs, some estranged. Kin help one another more readily, do not court one another, and grieve one another harder. Settled couples may have children; a child is a dependant of its household — a cost, and a comfort — until at eighteen it becomes a person with a temperament blended from its parents, their name, kin ties, and anything held for it in trust. Orphans go to kin, or become wards of the town. Guardians do not leave town.

**Estates and succession.** An estate passes to a spouse, then children in equal parts (a minor's share is held at the Bank), then siblings, a parent, the closest companion. A business passes to family where there is family; equal claimants may fall out over it.

**Trouble travels** (`pressure.ts`). Each couple carries a *strain* that follows what its two members are carrying — want, lost work, grief, debt — and an underlying friction that depends on how well matched they are. Strain produces quarrels, or one partner standing by the other; which depends on their characters. Each working person has a *form* that falls with grief, strain at home, stress and hardship; poor form brings a warning, and if it does not recover, dismissal — softened by an employer who is fond of them or kind. A proprietor in poor form lets the business slip.

**Marriages can fail.** Affinity between partners now settles toward a level set by their compatibility and history instead of saturating. Cooling or strained marriages, and people of loose principle, may lead to **affairs**: secret until discovered, then a betrayal like any other. Those passed over when someone they loved chooses another remember it as **jealousy**.

**Causes** (`SimEvent.cause`). When an event follows from another, the engine records the link at that moment: the bankruptcy behind a lay-off, the lay-off behind a quarrel, the death behind a succession. Nothing is inferred afterwards, and a cause never comes after its effect.

**Pair histories** (`Relationship.log`). Each pair keeps its own milestones, in order, capped.

**Story threads** (`stories.ts`). Twelve kinds — feud, courtship, household, affair, fall, rise, grief, contest, venture, newcomer, mystery, succession. A thread is opened, advanced and closed only by events on record; its open question is read from the present state of the people in it. No outcome is preferred or scripted.

**What an intervention changed** (`impact.ts`). A census before and after each act gives the immediate difference. A copy of the town taken the instant before the act can be run forward untouched, with the same dice, and compared with the real one: who stands differently, what happened only because of the act, what would have happened and did not. It is presented as one alternate history, not an average or a prediction.

**Housekeeping.** Ties to people three years gone lapse if they never amounted to anything; everything that mattered is kept.

## 3. Interface

**Direction: a living almanac.** The town is presented as something to be read. Sections open under a rule with a small-caps heading instead of sitting in a box; figures are set in the display face; the page has a masthead and section tabs in place of a sidebar. Two themes — **Night** (as before) and **Paper** — share one set of tokens; every colour, including the data series, the map and the generated sigils, is re-set for the light ground.

- **The Society** is a front page: a short reading of the town composed from its own figures, five vital signs, the whole history on one line with the turning points marked, the map (with rings on those in today's news), the stories unfolding with their open questions, the people to watch, dispatches, the Steward, the children.
- **Stories** (new section) tells each thread from its beats, with cast, duration, how active it is, and — for closed threads — how it ended.
- **Events** everywhere show *Because…* and *Led to…*, and open to the whole chain.
- **Dossier**: the threads a person is in, their family, character drawn as a shape against the average person, form at work and what is weighing on it; under Relationships, any tie opens to the pair's history, strain and its source, and what each remembers of the other.
- **God Mode**: *What it changed* after every act, with the replay of the untouched town on request. Crises take two presses.
- **Sound**: off by default; two soft synthesised notes on a major event. No audio files.
- Guide, welcome and README rewritten to match. Eight sections; keys `1`–`8`.

## 4. Tests

`npm run behaviour` — **72 checks** (58 before), across eight seeded societies. New:

| Scenario | Result |
|---|---|
| Economic hardship → the home | 70 days after one partner loses work and savings, strain is ~44 points above the identical world where they did not; quarrels 8 against 0. Affinity may fall or *rise* — some partners stand by each other — so no direction is asserted. |
| Grief → the workplace | 25 days after losing a spouse, form at work is well below the same person in the world where the spouse lived. |
| Kin | The same death in the same town produces more grief with the blood tie on record than with it struck out. |
| Inheritance | Estates divide among children to the crown; no money is created or lost. |
| Generational continuity | Over 1,900 days children are born, come of age and carry their parents on record; books balance. |
| Affair discovered | The wronged partner's trust falls by ~55, it is remembered as a betrayal, and such marriages end more often than in the identical world without it. |
| Causes | Every recorded cause points backwards in time. |
| Stories | Every thread consists only of recorded events about people on record; every open thread has a question, every closed one an ending. |
| Counterfactual | With no intervention, the untouched copy run forward is identical to the town — no person, measure or event differs. With one, the person affected is found. |
| Migration | A version-4 save upgrades and runs on. |

Two existing checks were made more robust, not looser: the betrayal test now stages its victim as the town's most outgoing resident (the old fixed roster positions sometimes picked a recluse, leaving nothing to measure), and "social support speeds adaptation" compares medians and counts societies, so one mourner who never adapts no longer decides it. The personality checks always use all eight societies.

`npm run soak` — invariants extended: kin symmetry, no kin as partners, form and strain bounds, minors' guardians and trusts, pair-log caps, affair validity, causes pointing backwards, story caps and casts. All hold; determinism, save round-trip and God Mode checks pass.

`npm run e2e` — **55 browser checks** (40 before): the front page, Stories, cause chains, family and bond history in the dossier, the aftermath panel and its replay, two-press crises, theme persistence, version-6 saves and migration, all eight sections on phone and tablet without sideways scrolling.

**Long runs.** Three societies for 3,000 days: population stayed between 44 and 51, the books balanced throughout, and each town saw seven or eight children come of age.

## 5. Performance

About 10 ms per simulated day at day 2,000 (it was ~6 before; the new phases account for it), so a hundred days still computes in about a second. The save is ~1 MB at day 100 and ~4.2 MB at day 2,000. Past roughly day 3,000 it can exceed the browser's storage limit; the existing fallback then stores a trimmed record (major events, no decision traces).

## 6. Known limitations

- The counterfactual is a single alternate history. Small acts diverge widely through chance; for a fair comparison use the Laboratory, which is designed for it.
- The replay is synchronous and is refused beyond 720 days.
- Children are not agents until eighteen; there is no schooling or childhood history.
- Story threads are assembled by rule from event kinds; an unusual chain of events may be filed under a neighbouring thread.
- Very long towns rely on the trimmed-save fallback described above.
- A replicated Laboratory design keeps only each run's end-of-run figures, not its day-by-day series or events; run it once to read a single history closely.

## 7. Afterwards: a hundred people, and replication

**A hundred founders.** Each society now begins with 100 people (it was 40). The size lives in one place — `FOUNDERS` in `src/engine/core.ts` — and everything tuned for the smaller town is restated through `scaled()`: enterprises, public posts, founding couples, families and sibling pairs, seeded friendships and rivalries, treasury and bank reserves, the arrival ceiling, the cap on births, the rate of opportunities. The name pools were enlarged so first names and surnames stay unique. A town starts with about 23 enterprises, 10 people without work, half its people with kin, and settles a little above 100 residents.

**What it cost, and what was done about it.**

- *Time.* A simulated day takes about 20 ms early on and 30–40 ms after a thousand days (it was ~10 ms), most of it in people weighing whom to approach. A hundred days is a few seconds, not one. The interface copy says so.
- *Acquaintances.* A hundred people can know thousands of pairs. Once a month, nodding acquaintances that have lain idle for 150 days with nothing to remember them by — no kinship, bond, betrayal, shared employer, mentoring or history — lapse. Nothing that carries a story is ever dropped.
- *The save.* A 100-person town's save passes localStorage's limit within a few hundred days, so the save moved to IndexedDB (`src/store/storage.ts`): no size ceiling in practice, still entirely in the browser, still free. An existing localStorage save is read once and carried over; if IndexedDB is unavailable the old path is used.
- *The map.* The Market Quarter grows a row whenever the town has more enterprises than it was drawn for, and a crowd in one place closes up rather than spilling out of it.

**Replication in the Laboratory.** A new *Repeat* control runs the whole comparison 5, 10 or 20 times.

- From a seed, replicate *i* is the society seeded `seed/i` — different people each time. From the town being watched, every replicate is the same town on the same day with only the dice re-thrown (`replicaBase`), so the question is "would this have happened anyway?".
- Within a replicate every society starts from the same copy, so differences are paired: the table shows each society's mean ± s.d., the mean within-run difference from the first society, and in how many runs it pointed the same way.
- The wording is deliberately modest. *Consistent* needs the same direction in at least nine runs in ten and at least five runs; *leaning* three in four; otherwise *mixed*. No p-values are shown: the runs describe themselves, and the panel says they are not a proof about every possible society.
- Every run is drawn as a dot on a shared axis, one lane per society; hovering a dot picks out the same run in the other lanes. Results export as JSON, and as CSV with one row per run per society.
- The comparison colours were re-ordered to blue, orange, aqua, amber after checking them for colour-blind separation on both themes; the previous fourth colour could not be told from the third under deuteranopia.

Checks added: behaviour section 16 (a replicated design reproduces exactly; seed replicates are different societies; town replicates start identical, diverge, and leave the town untouched; a collapse lowers economic health in every replicate; no verdict is claimed from too few or evenly split runs) and six browser checks on the replicated view.

