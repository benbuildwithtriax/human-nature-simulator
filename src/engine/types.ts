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
}

export interface TimelineEntry {
  day: number;
  text: string;
  category: EventCategory;
  importance: 1 | 2 | 3;
}

export interface Decision {
  day: number;
  text: string;
  /** Traits / circumstances that drove the choice. */
  drivers: string[];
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
  | 'family';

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
}
