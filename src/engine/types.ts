/** Core data model. Everything here is plain JSON so the world can be persisted as-is. */

export const TRAIT_KEYS = [
  'openness',
  'conscientiousness',
  'extraversion',
  'agreeableness',
  'neuroticism',
  'intelligence',
  'emotionalIntelligence',
  'assertiveness',
  'riskTolerance',
  'empathy',
  'ambition',
  'honesty',
  'impulsiveness',
] as const;
export type TraitKey = (typeof TRAIT_KEYS)[number];
/** Every trait is an integer 0–100. 50 is the population average. */
export type Traits = Record<TraitKey, number>;

export const MOOD_KEYS = ['happiness', 'stress', 'confidence', 'loneliness', 'satisfaction', 'motivation'] as const;
export type MoodKey = (typeof MOOD_KEYS)[number];
/** Psychological state, each 0–100. */
export type Mood = Record<MoodKey, number>;

export type Sector = 'food' | 'hospitality' | 'goods' | 'craft' | 'finance' | 'press' | 'health' | 'farm' | 'arts' | 'education' | 'civic';

export type GoalType =
  // long-term
  | 'wealth'
  | 'business'
  | 'politics'
  | 'companionship'
  | 'respect'
  | 'knowledge'
  | 'independence'
  | 'community'
  // short-term
  | 'findWork'
  | 'save'
  | 'makeFriend'
  | 'promotion'
  | 'calm'
  | 'courtship'
  | 'settleScore'
  | 'learn';

export interface Goal {
  type: GoalType;
  label: string;
  horizon: 'short' | 'long';
  setDay: number;
  /** 0–100 */
  progress: number;
  /** Baseline / target numbers captured when the goal was set. */
  base: number;
  target: number;
  /** Person this goal concerns, if any. */
  ref?: string;
}

export interface Job {
  /** Business id, or 'public' for the civic payroll. */
  employer: string;
  title: string;
  /** Daily wage in base crowns (scaled by the wage index at payday). 0 for proprietors. */
  wage: number;
  grade: number;
  since: number;
}

export type EventCategory = 'economic' | 'social' | 'political' | 'personal' | 'divine';

export interface SimEvent {
  id: number;
  day: number;
  category: EventCategory;
  kind: string;
  title: string;
  text: string;
  actors: string[];
  /** 1 routine · 2 notable · 3 major */
  importance: 1 | 2 | 3;
  /** Short statement of measurable consequences. */
  effects?: string;
  /** The earlier event this one followed from, where the engine knows it. */
  cause?: number;
}

export interface TimelineEntry {
  day: number;
  text: string;
  category: EventCategory;
  importance: 1 | 2 | 3;
}

export type FactorKind = 'trait' | 'state' | 'money' | 'bond' | 'memory' | 'motive' | 'goal' | 'grief' | 'situation';

/** One term of a decision score, exactly as it entered the calculation. */
export interface Factor {
  label: string;
  kind: FactorKind;
  /** Signed contribution to the score. */
  v: number;
  /** The private drive behind this term, if any. Hidden from the observer until that drive is evident. */
  d?: DriveKey;
}

/**
 * The record of one choice, captured from the decision calculation itself: what was chosen, what it
 * was weighed against, which terms moved the score, and what actually followed.
 */
export interface Trace {
  day: number;
  action: string;
  targetId?: string;
  aboutId?: string;
  score: number;
  /** Probability this option had of being drawn. */
  p: number;
  factors: Factor[];
  alts: { action: string; targetId?: string; score: number; p: number }[];
  /** Memories that entered the score. */
  memories: { day: number; text: string; v: number }[];
  /** Standing with the target when the choice was made. */
  bond?: { affinity: number; trusts: number; trusted: number };
  /** Measured change over the day the choice was carried out. */
  outcome?: { wealth: number; happiness: number; stress: number; reputation: number; affinity?: number; trusts?: number; trusted?: number; notes: string[] };
}

export interface Decision {
  day: number;
  text: string;
  /** Traits / circumstances that drove the choice. */
  drivers: string[];
  trace?: Trace;
}

export type MemoryKind =
  | 'betrayal'
  | 'brokenPromise'
  | 'help'
  | 'gift'
  | 'kept'
  | 'rejection'
  | 'romance'
  | 'marriage'
  | 'conflict'
  | 'humiliation'
  | 'achievement'
  | 'loss'
  | 'shared'
  | 'bereavement'
  | 'relief'
  | 'jealousy'
  | 'stoodBy';

export interface Memory {
  id: number;
  day: number;
  kind: MemoryKind;
  /** The person this memory concerns, if any. */
  about: string | null;
  text: string;
  /** −1 (bitter) … +1 (cherished). */
  valence: number;
  /** How strongly it was felt when it happened, 0–100. Sets how slowly it fades. */
  intensity: number;
  /** How readily it comes to mind now, 0–100. Decays; reinforced by repetition and recall. */
  strength: number;
  reinforced: number;
  lastRecall: number;
  /** A wrong that has been let go: remembered, but no longer held against anyone. */
  forgiven: boolean;
}

export const DRIVE_KEYS = ['recognition', 'security', 'control', 'belonging', 'envy', 'fearOfFailure', 'principle'] as const;
export type DriveKey = (typeof DRIVE_KEYS)[number];

/** Private motivations. Not shown to the observer until behaviour has given them away. */
export interface Inner {
  /** Each 0–100; 50 is unremarkable. */
  drives: Record<DriveKey, number>;
  /** Accumulated behavioural evidence for each drive. */
  evidence: Record<DriveKey, number>;
  /** Day on which a drive became evident, with the act that gave it away. */
  revealed: Partial<Record<DriveKey, { day: number; by: string }>>;
}

export type LossCause = 'death' | 'disappearance' | 'absence' | 'departure';
export type GriefStyle = 'withdraw' | 'seek' | 'work' | 'anger' | 'numb';

export interface Grief {
  about: string;
  cause: LossCause;
  day: number;
  /** What the lost person was to them, in words ("wife", "close friend", "mentor"). */
  role: string;
  /** How much the survivor had invested in the bond, 0–100. */
  attachment: number;
  /** The loss came as a release rather than a wound. */
  relief: boolean;
  intensity: number;
  peak: number;
  style: GriefStyle;
  /** For a disappearance: how much they still expect a return, 0–100. */
  hope: number;
  /** Running measure of comfort received, 0–1. */
  support: number;
  comforted: number;
  searched: number;
  /** 0 acute · 1 easing · 2 adapted */
  stage: 0 | 1 | 2;
  adaptedDay?: number;
}

export interface InteractionLog {
  day: number;
  withId: string;
  text: string;
  tone: 'pos' | 'neg' | 'neu';
}

export interface PersonRecord {
  helped: number;
  betrayals: number;
  promisesKept: number;
  promisesBroken: number;
  conflicts: number;
  /** Undiscovered misdeeds. Fuel for scandal. */
  secrets: number;
  hardshipDays: number;
  daysUnemployed: number;
  wins: number;
  losses: number;
}

export interface Person {
  id: string;
  name: string;
  first: string;
  last: string;
  gender: 'f' | 'm' | 'n';
  attracted: ('f' | 'm' | 'n')[];
  age: number;
  occupation: string;
  sector: Sector;
  temperament: string;
  background: string;
  bio: string;
  traits: Traits;
  mood: Mood;
  /** Professional competence 0–100. Grows through work, study, mentorship. */
  skill: number;
  wealth: number;
  /** Smoothed daily net income. */
  income: number;
  job: Job | null;
  /** Elected office, if any. */
  office: string | null;
  influence: number;
  reputation: number;
  goals: { short: Goal; long: Goal };
  home: string;
  location: string;
  activity: string;
  partnerId: string | null;
  married: boolean;
  alive: boolean;
  arrivedDay: number;
  departedDay?: number;
  /** 'died' · 'vanished' · 'erased' · 'left' */
  departedWhy?: string;
  /** Consecutive days unable to cover the cost of living. */
  hardship: number;
  earnedToday: number;
  timeline: TimelineEntry[];
  decisions: Decision[];
  interactions: InteractionLog[];
  record: PersonRecord;
  wealthHistory: number[];
  happinessHistory: number[];
  hue: number;
  sigil: number;
  memories: Memory[];
  inner: Inner;
  griefs: Grief[];
  /** The last few days' choices, with their full reasoning. */
  recent: Trace[];
  widowedDay?: number;
  /** Blood relations among the people of the town. */
  kin: KinTie[];
  /** How well they are doing their work, 0–100. Follows from strain, grief and application. */
  form: number;
  /** What is currently weighing on their work, in words, with the event that began it. */
  burden?: { text: string; cause?: number; day: number };
  /** Day they were last warned about their work. */
  warnedDay?: number;
}

export type KinTieKind = 'parent' | 'child' | 'sibling';
export interface KinTie {
  id: string;
  /** What the other person is to this one. */
  tie: KinTieKind;
}

/** A child not yet of age. Not an agent: a dependant of a household, who will one day join the town. */
export interface Minor {
  id: number;
  first: string;
  last: string;
  gender: 'f' | 'm' | 'n';
  bornDay: number;
  /** Age in years when the record begins (founding children) — 0 for those born in the town. */
  ageAtStart: number;
  parents: string[];
  /** Who has the care of them now; null for a ward of the town. */
  guardian: string | null;
  /** An inheritance held at the Commons Bank until they come of age. */
  trust: number;
}

export type StoryKind = 'feud' | 'romance' | 'household' | 'fall' | 'rise' | 'grief' | 'contest' | 'venture' | 'newcomer' | 'mystery' | 'succession' | 'affair';

/** A thread the town is living through: opened, advanced and closed only by events that occurred. */
export interface Story {
  id: number;
  kind: StoryKind;
  title: string;
  /** The people it is about. The first is the protagonist. */
  cast: string[];
  openedDay: number;
  lastDay: number;
  beats: { day: number; text: string; event: number }[];
  /** How much is happening in it lately, 0–100. */
  heat: number;
  open: boolean;
  /** How it ended, once it has. */
  outcome?: string;
  /** Measured at the opening, for stories judged by change (a rise, a fall). */
  base?: number;
  /** For a business story. */
  ref?: string;
}

export type RelKind =
  | 'acquaintance'
  | 'friendship'
  | 'romantic'
  | 'partnership'
  | 'rivalry'
  | 'mentorship'
  | 'distrust'
  | 'hostility'
  | 'family'
  | 'kin';

export interface Relationship {
  a: string;
  b: string;
  /** −100 (loathing) … +100 (devotion). */
  affinity: number;
  /** a's trust in b, 0–100. */
  trustAB: number;
  /** b's trust in a, 0–100. */
  trustBA: number;
  /** Romantic interest 0–100. */
  romance: number;
  bond: 'none' | 'dating' | 'married';
  bondDay: number;
  mentorId: string | null;
  businessId: string | null;
  kind: RelKind;
  kindDay: number;
  metDay: number;
  lastDay: number;
  lastConflictDay: number;
  interactions: number;
  cooperations: number;
  conflicts: number;
  betrayals: number;
  /** Where affinity settles without contact — set by how well the two temperaments fit. */
  base: number;
  /** Highest affinity ever reached — former friends reconcile more easily. */
  peak: number;
  /** The bond the two had when one of them was lost. */
  formerBond?: 'dating' | 'married';
  /** Related by blood: 'sibling', or 'parent' with `elder` naming the parent. */
  kin?: 'sibling' | 'parent';
  elder?: string;
  /** Pressure on a couple from outside the relationship itself, 0–100, and what is causing it. */
  strain?: number;
  strainWhy?: { text: string; cause?: number; who: string };
  lastQuarrelDay?: number;
  /** A liaison behind a partner's back: who is straying, since when, and whether it is known. */
  affair?: { by: string; since: number; known: boolean };
  /** Milestones in the history of these two, oldest first. */
  log?: { day: number; text: string; tone: 'pos' | 'neg' | 'neu' }[];
}

export interface Business {
  id: string;
  name: string;
  sector: Sector;
  kind: string;
  ownerIds: string[];
  employeeIds: string[];
  cash: number;
  quality: number;
  revenue: number;
  profit: number;
  openings: number;
  strain: number;
  /** Temporary appeal multiplier from price wars etc. */
  boost: number;
  boostUntil: number;
  foundedDay: number;
  closedDay?: number;
  alive: boolean;
  slot: number;
}

export interface Promise_ {
  id: number;
  from: string;
  to: string;
  kind: 'loan';
  amount: number;
  madeDay: number;
  dueDay: number;
  extended: boolean;
}

export interface Opportunity {
  id: number;
  kind: 'contract' | 'grant' | 'post';
  title: string;
  value: number;
  createdDay: number;
  expiresDay: number;
  divine?: boolean;
}

export type EconomicPhase = 'stable' | 'boom' | 'recession' | 'inflation' | 'collapse' | 'jobcrisis' | 'recovery';

export interface Economy {
  phase: EconomicPhase;
  phaseSince: number;
  phaseDaysLeft: number;
  priceIndex: number;
  wageIndex: number;
  /** Public purse: taxes in, wages & welfare out. */
  treasury: number;
  /** Commons Bank reserve: absorbs losses, funds windfalls & contracts. */
  bank: number;
  /** Total crowns in existence. Only divine acts and migration change it. */
  supply: number;
  baseSupply: number;
  lastSpending: number;
  austerity: boolean;
}

export type Pledge = 'welfare' | 'growth' | 'order';

export interface Candidate {
  id: string;
  pledge: Pledge;
  endorsements: string[];
}

/** A group of people bound by mutual friendship and trust. Recomputed from the network. */
export interface Circle {
  /** The leading member's id — stable while they lead. */
  id: string;
  leaderId: string;
  members: string[];
  /** Candidate this circle has declared for in the current campaign. */
  backs?: string;
}

/** Word of something one person did to another, passing from friend to friend. */
export interface News {
  id: number;
  day: number;
  /** Whose conduct the story is about. */
  about: string;
  /** Who it was done to. */
  other: string;
  /** −1 a wrong · +1 a kindness */
  valence: number;
  /** Size of the shift in feeling at first hand. */
  weight: number;
  text: string;
  knowers: string[];
  /** Those who heard most recently and may pass it on. */
  wave: string[];
  hop: number;
  announced?: boolean;
}

export type ChronicleKind = 'politics' | 'economy' | 'enterprise' | 'betrayal' | 'alliance' | 'conflict' | 'bond' | 'figure' | 'wealth' | 'loss' | 'divine';

export interface ChronicleEntry {
  id: number;
  day: number;
  kind: ChronicleKind;
  title: string;
  text: string;
  actors: string[];
}

export interface Politics {
  leaderId: string | null;
  leaderSince: number;
  nextElectionDay: number;
  campaignOpen: boolean;
  candidates: Candidate[];
  taxRate: number;
  welfareRate: number;
  pledge: Pledge;
  approval: number;
  terms: { leaderId: string; from: number; to?: number; pledge: Pledge }[];
  /** Public money quietly diverted by the sitting Steward this term. */
  graft: number;
}

export interface Snapshot {
  day: number;
  population: number;
  happiness: number;
  stress: number;
  avgWealth: number;
  medianWealth: number;
  gini: number;
  unemployment: number;
  stability: number;
  economy: number;
  priceIndex: number;
  trust: number;
  friendships: number;
  rivalries: number;
  businesses: number;
  treasury: number;
}

export interface WorldLocation {
  id: string;
  name: string;
  type: 'residential' | 'public' | 'institution';
  blurb: string;
}

export interface World {
  version: number;
  seed: string;
  rngState: number;
  name: string;
  motto: string;
  day: number;
  nextId: number;
  people: Record<string, Person>;
  /** Insertion order of everyone who has ever lived here. */
  roster: string[];
  rels: Record<string, Relationship>;
  businesses: Record<string, Business>;
  locations: WorldLocation[];
  economy: Economy;
  politics: Politics;
  promises: Promise_[];
  opportunities: Opportunity[];
  events: SimEvent[];
  history: Snapshot[];
  lastFestivalDay: number;
  interventions: number;
  news: News[];
  circles: Circle[];
  chronicle: ChronicleEntry[];
  minors: Minor[];
  stories: Story[];
  /** Bookkeeping for the chronicler: who held each distinction at the last reckoning. */
  marks: { richest?: string; influential?: string; gini?: number; firms?: number; day: number };
}
