# Evolution report

What changed in the simulator under the "Master Evolution" directive, what was verified, and what was not done. Everything here is on the local branch `evolution`. Nothing has been pushed, merged or deployed.

## 1. Audit of the system as it stood

Read from source before any change (commit `738e697`).

| | Finding |
|---|---|
| **Worked well** | Pure-TypeScript engine with no UI dependencies. One JSON world, mutated in place. Seeded RNG whose state lives in the world, so runs are reproducible. Closed economy checked by an invariant test. The `Mind` interface cleanly separates "what do I choose" from "what happens". Custom SVG charts, consistent visual identity. |
| **Incomplete** | No memory: people reacted to current affinity and trust only. No private motivation beyond the 13 visible traits. Decision "drivers" were hand-written labels attached to actions, not the terms of the score. No way to compare two runs. No first-run guidance. |
| **Architecturally weak** | A save from any other version was discarded (`version !== WORLD_VERSION → null`). No migration path. |
| **Behaviourally unrealistic** | Removal applied one-off mood changes that regressed toward normal within days, because moods move 8% a day toward a target that knew nothing of the loss. `detachPerson` cleared the marriage silently. Only the first four people with affinity ≥ 30 were attached to the removal event, so a spouse could receive no record of it at all. This is the Lena Lark / Rob Wells case. |
| **Unrealistic, also** | `ripple` cooled every friend of a wronged person toward the wrongdoer instantly, on the same day, with no route for the news to travel. Being helped removed 12 points of stress each time with no floor, so someone jobless and broke who was helped daily ended up calmer than their employed self. Trust lost to a betrayal drifted back to neutral with time alone. |
| **Inconsistent-state risks** | Removing a person left their id in other people's goals and (later) in traces. Austerity switched on and off daily around a single threshold, emitting an event each time. |
| **Performance risks** | Per-person timelines grew without limit. Everything else that accumulates was already capped. |
| **Left unchanged** | Economy, generator, goals, relationship classification, events, charts, routing, the six existing views, the store's shape, the visual design. |
| **Refactored, and why** | `mind.ts`: every option is now scored as a list of named terms, so the explanation of a decision *is* the calculation. Base formulas were kept. `simulation.ts`: the daily step is an exported list of named phases, so it can be profiled. `persistence.ts`: load goes through `migrate`. |

## 2. Weaknesses found during the work

These were found by the new behavioural tests failing, not by reading:

- Grief resolved in about two weeks; a bereaved spouse was campaigning for office on day 15.
- The first circle detector collapsed a friendly town into one circle of 31.
- Rumour-spreading ran away in one seed (424 in 400 days) once private drives fed it.
- Complete erasure left the person's id in other people's decision alternatives, in "what gave this motive away" notes, in goal labels and in a seasonal marker.
- A married person's courting score carried a negative term labelled "devotion to [spouse]". The number was intended (settled couples court less); the label was wrong.

All are fixed.

## 3. What was implemented

| Directive part | Status | Where |
|---|---|---|
| 3 · Behavioural tests | Done | `scripts/behaviour.ts`, 58 checks |
| 4 · Persistent memory | Done | `engine/memory.ts`, hooks across `interactions.ts`, `economy.ts`, `events.ts`, `politics.ts` |
| 5 · Hidden motivations | Done | `engine/inner.ts`; revealed only by evidence from choices actually made |
| 6 · Explainable decisions | Done | `Trace` in `types.ts`, built in `mind.ts`, outcome measured in `simulation.ts`; Decision Inspector in `ui/Mind.tsx` |
| 7 · Absence and loss | Done | `engine/loss.ts`, `removePerson`/`obliterate` in `events.ts`, four modes in God Mode |
| 8 · Consequence propagation | Partly | `engine/news.ts`: word of mouth for wrongs and kindnesses between people. Economic and political events still act directly. |
| 9 · Politics and power | Partly | Circles, endorsements, three campaign styles, graft with exposure, power breakdown. No faction splits, no betrayal of alliances as a distinct mechanic. |
| 10 · Timelines and Chronicle | Done | `engine/chronicle.ts`, Chronicle tab in the Archive; life timeline gains loss and adaptation entries |
| 11 · Comparative experiments | Done | `engine/experiment.ts`, `views/Laboratory.tsx` |
| 12 · Performance | Profiled; growth bounded; hot path not optimised | `scripts/profile.ts`; see section 9 |
| 13 · Onboarding | Minimal | First-visit welcome, tooltips on the headline figures, Guide updated |
| 14 · Browser tests | Done | `scripts/e2e.mjs`, 40 checks |

## 4. Files

**New engine:** `memory.ts`, `inner.ts`, `loss.ts`, `news.ts`, `chronicle.ts`, `experiment.ts`
**New UI:** `ui/Mind.tsx`, `ui/Welcome.tsx`, `views/Laboratory.tsx`
**New scripts:** `behaviour.ts`, `profile.ts`, `e2e.mjs`
**Rewritten:** `engine/mind.ts`, `engine/simulation.ts`, `engine/persistence.ts`
**Extended:** `types.ts`, `core.ts`, `interactions.ts`, `events.ts`, `economy.ts`, `relationships.ts`, `psychology.ts`, `politics.ts`, `generator.ts`, `goals.ts`, `god.ts`, `store/useSim.ts`, `App.tsx`, `ui/Dossier.tsx`, `views/GodMode.tsx`, `views/Archive.tsx`, `views/Society.tsx`, `views/Guide.tsx`, `scripts/soak.ts`, `package.json`

## 5. New systems

**Memory.** Up to 32 per person. Each has a kind, the person it concerns, the day, text, valence, the intensity felt at the time, and a strength that decays. Intensity sets the decay rate, so a betrayal outlasts a pleasant afternoon by years. The same thing happening again reinforces the existing memory. Acting on a memory reinforces it. Reconciliation marks grievances forgiven: still remembered, no longer held against anyone. Memories enter decision scores (gratitude, grievance, general wariness, having been burned), lender and partner acceptance, first-meeting trust, and how fast trust can be rebuilt.

**Private drives.** Seven per person: recognition, security, control, belonging, envy, fear of failure, moral boundaries. Generated from a random stream derived from the seed and the person's id, so they do not disturb the main stream and are identical for a migrated save. They add terms to decision scores. A drive is shown to the observer only once enough evidence has built up from choices that person actually made and that the drive materially moved. Until then its term appears as "something unspoken".

**Decision traces.** For the option chosen: its score, its probability, the eight largest terms, up to three alternatives with their probabilities, the memories that entered, standing with the target, and the measured change in wealth, mood, reputation and the relationship over that day. The last four days are kept in full for everyone; the last ten significant decisions keep theirs.

**Loss.** At removal, every relationship is assessed while still intact. Attachment comes from affinity, shared history, trust, the romantic bond and remembered kindness; release from hostility and grudges. Whichever is larger decides between grief and relief. Grief has an intensity, a style drawn from personality, hope (after a disappearance), and a running measure of support. It weighs on mood daily, changes option scores, eases faster with resilience and company, flares on hard days and anniversaries, and passes through two stages to adaptation.

**Three removals, plus a fourth.**

| | Known? | Money | Survivors | Records |
|---|---|---|---|---|
| Death | Yes | To spouse or closest companion, else the treasury | Mourn | Kept |
| Disappearance | No | Held in trust at the bank | Hope, search, speculate; hope decays | Kept |
| Erasure, records kept | Gone, unexplained | Leaves the economy | Feel the absence; little hope, no search | Kept |
| Complete erasure | Never existed | Leaves the economy | No reaction | Every trace removed |

**Word of mouth.** A story starts with those involved, moves one step along friendships per day, for at most three steps and fourteen days, weakening each step. Listeners adjust their view of the subject according to how much they trust the teller.

**Circles and power.** A circle is three or more people joined by mutual closest-friend ties. Leaders can be courted by candidates and deliver a bloc. Influence is the sum of seven named sources. A long-serving Steward with weak scruples may divert public money; a scandal can expose it.

**Experiments.** Two to four deep copies of one starting society, each with scheduled interventions, run forward and compared. Start from the live town or a fresh seed. Fourteen interventions. Results: outcome table with differences from the first arm, a chart of any measure, a log per arm, the day each arm first departed from the control, a fingerprint per arm, JSON and CSV export.

## 6. Existing systems extended

- **Help** relieves stress in proportion to how much there is, with a floor, instead of a flat 12.
- **Trust** rebuilds more slowly while a wrong is remembered and does not drift back after a betrayal.
- **Stress** weighs financial insecurity more heavily (13 → 20).
- **Happiness** has a ceiling under deep grief.
- **Austerity** has hysteresis.
- **Timelines** are capped at about 140 entries; major entries are always kept.
- **Confrontation** can be aimed at someone who wronged you before any hatred has set in.

## 7. Tests added

| Command | What it does |
|---|---|
| `npm run behaviour` | 58 statistical checks across 8 seeded societies. `-- quick` uses 4. About 4 minutes in full. |
| `npm run e2e` | 40 browser checks against the production build. Needs Chrome or Edge. |
| `npm run profile` | Time per daily phase and size of every accumulating store at days 100, 300, 1000, 2000. |
| `npm run soak` | Existing invariants, plus: memory cap, valid memory and grief references, drive bounds, no drive revealed without evidence, trace and timeline caps, no bond to the departed, bounded news, well-formed non-overlapping circles, all four removal modes. |

The behavioural tests use two methods. Tendencies are measured across many people with a tolerance. Causal claims copy a society, change one thing through the engine's own code path, run both, and compare. No test asserts a named person's fate.

## 8. Results

Final run: type-check clean, build succeeds, soak "All invariants hold", behaviour **58 of 58**, browser **40 of 40**.

The nine demonstration experiments, from the full behavioural run:

| # | Question | Result |
|---|---|---|
| 1 | Does betrayal change later behaviour? | Trust −50 at once and still −54 after 46 days. Friendly approaches by the victim: 0, against 14 in the identical world without the betrayal. Hostile acts: 22 against 5. |
| 2 | Does help lead to reciprocity? | When the giver later fell on hard times, the score for helping them was 1.13 against 0.92. Days spent helping: 39 against 20. |
| 3 | Death of a spouse | Grief 93 of 100. Happiness 34 points below the same person in the world where the partner lived, ten days on. No courting for 30 days. Adaptation after 83–165 days in seven of eight towns. |
| 4 | Unexplained disappearance | Hope 79 of 100 at the outset. Survivors spent 1–7 of the first 30 days searching. All eight towns formed a theory within days. Stress 11 points above the untouched world. |
| 5 | Hostile relationship | 8 of 8 survivors felt relief. Happiness 16 points *above* the untouched world. A cooled marriage: grief 43 against 93. |
| 6 | Does support aid adaptation? | With six close friends: 195 days to adapt. Isolated: 353. |
| 7 | Does an event reach non-participants? | The victim's friends' trust in the betrayer was unchanged on the day and 8.7 points lower within a week. |
| 8 | Are identical runs reproducible? | Identical fingerprints across two runs of three arms. Save and restore continue identically. |
| 9 | Do different interventions diverge? | Arms identical through day 20, then three different fingerprints. Collapse leaves average wealth 8% lower across five towns. |

### Unexpected results

- **Death lowers stress relative to the untouched world** (−6 points at ten days) while lowering happiness by 34. Days at the graveside and friends' company both relieve stress, and grief adds less to stress than to sadness. Sad and withdrawn rather than agitated may be defensible, but it was not designed. Disappearance raises stress by 11, as intended.
- **One devoted spouse in eight had not adapted after 400 days.** High neuroticism, low support. Left as it is.
- **Inheritance can fulfil a life's ambition.** A widower was reported to have "achieved financial independence" a week after his wife died, because her estate passed to him. True to the rules; tactless as a headline.
- **A collapse did not reduce the number of firms** over 40 days, only wealth and employment.
- **Some towns feud far more than others.** One seed produced about five times the rumours of the other two. It follows from that town's people.
- **The suspicion mechanic was never triggered by the staged tests**, because none of the staged victims had an enemy. It is implemented and runs in the soak test without error, but its behaviour is not verified.

## 9. Performance

Measured on seed `alpha`, same machine, before and after.

| | Before | After |
|---|---|---|
| Time per day, to day 2000 | 3.6 ms | 5.2–5.9 ms |
| Save size at day 2000 | 2.71 MB | 3.24 MB |
| Serialise at day 2000 | 18 ms | 28–36 ms |

Profile: decisions take 78% of the day. Within that, the cost is spread across option scoring, term construction and trace assembly, with no single line dominating. I did not optimise it. At the fastest interface speed the simulator needs 26 days a second and can do about 180, and a three-arm, 365-day experiment takes about six seconds with a progress bar. The cost is the direct price of scoring options as named terms.

Growth: memories, traces, decisions, events, history, news and chronicle are all capped and verified flat between day 1000 and day 2000. Timelines were unbounded and are now capped. Relationships grow slowly with population.

## 10. Known limitations

- Consequence propagation covers interpersonal wrongs and kindnesses only.
- Politics has no faction splits or alliance betrayals.
- Averaging an experiment over several seeds (`replicate`) exists in the engine and is used by the tests, but is not in the interface. One run mixes the intervention with chance; the Laboratory says so.
- Experiment results live in memory for the session. Designs are saved in the browser; results are kept by exporting them.
- Onboarding is one welcome screen and a few tooltips, not a guided tour.
- A chronicle is not reconstructed for a migrated save; it begins from the day of migration.
- Browser tests cover 1500, 820 and 390 pixel widths in Chrome only.
- The JavaScript bundle is 523 KB (166 KB gzipped) and is not code-split.

## 11. Migration

`WORLD_VERSION` is 5. A version-4 save is upgraded in place on load: people gain empty memories, griefs and recent traces, and the private drives a fresh society with that seed would have given them; the world gains empty news, circles and chronicle; removals recorded as `removed` become `erased`. Versions below 4 are refused, as before. Verified by a behavioural check and a browser check that strip a live save back to version 4 and reload it.

## 12. Testing instructions

```
npm install
npx tsc --noEmit
npm run build
npm run soak
npm run behaviour          # or: npm run behaviour -- quick
npm run e2e                # after a build; set CHROME_PATH if Chrome is not found
npm run profile
```

By hand: run to about day 60, open a married person's partner in God Mode, choose Death, confirm; open the survivor's dossier and look at the chips, the Mind tab and the Life tab; run 30 more days and look again. Then open the Laboratory, choose "Losing the central figure", and run it.

## 13. Suggested next steps

1. Bring multi-seed averaging into the Laboratory, with a spread shown beside each mean.
2. Carry economic and political news by word of mouth, so a closure or a scandal reaches people at different times.
3. Faction dynamics: circles that split, and endorsements that are withdrawn.
4. Look at why death lowers stress, and decide whether it should.
5. Cut the cost of decision scoring by building labels only for the option chosen.
6. Code-split the Laboratory and Guide.
