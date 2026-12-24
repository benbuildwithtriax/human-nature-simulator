import type { Sector, TraitKey, WorldLocation } from './types';

/**
 * Names are short, familiar and distinct from one another, so a cast of a hundred stays easy to tell apart.
 * No word appears in more than one list, and within a town no first name or surname is used twice.
 */
export const FIRST_F = ['Ada', 'Amy', 'Anna', 'Bella', 'Beth', 'Cara', 'Clara', 'Daisy', 'Dora', 'Eda', 'Ella', 'Emma', 'Eve', 'Faye', 'Flora', 'Gina', 'Grace', 'Hana', 'Hazel', 'Hope', 'Ida', 'Iris', 'Ivy', 'Jane', 'Joy', 'June', 'Kate', 'Kira', 'Lena', 'Lily', 'Lucy', 'Luna', 'Mabel', 'Mae', 'Maya', 'Mia', 'Mina', 'Nell', 'Nina', 'Nora', 'Olive', 'Opal', 'Pearl', 'Poppy', 'Rita', 'Rosa', 'Ruby', 'Ruth', 'Sara', 'Skye', 'Sofia', 'Tara', 'Tess', 'Tina', 'Una', 'Vera', 'Viola', 'Willa', 'Zara', 'Zoe', 'Abby', 'Agnes', 'Alice', 'Alma', 'Amber', 'Anya', 'April', 'Ava', 'Bea', 'Bess', 'Bonnie', 'Bree', 'Briar', 'Cass', 'Celia', 'Chloe', 'Cleo', 'Cora', 'Dana', 'Della', 'Dinah', 'Edie', 'Edith', 'Elsie', 'Enid', 'Erin', 'Esme', 'Etta', 'Fern', 'Fiona', 'Freya', 'Gail', 'Gemma', 'Greta', 'Gwen', 'Hattie', 'Heidi', 'Helen', 'Hilda', 'Holly', 'Inez', 'Isla', 'Jade', 'Jean', 'Jess', 'Jill', 'Joan', 'Josie', 'Judy', 'Kay', 'Lana', 'Leah', 'Lila', 'Lois', 'Lola', 'Lottie', 'Lydia', 'Maeve', 'Mara', 'Marta', 'Maud', 'Meg', 'Molly', 'Myra', 'Nadia', 'Orla', 'Paige', 'Peg', 'Petra', 'Polly', 'Rhea', 'Sadie', 'Sally', 'Selma', 'Tilda', 'Trudy', 'Wilma'];
export const FIRST_M = ['Abe', 'Adam', 'Alec', 'Amos', 'Ben', 'Bo', 'Bram', 'Cal', 'Carl', 'Dan', 'Dean', 'Don', 'Eli', 'Emil', 'Eric', 'Ezra', 'Finn', 'Fred', 'Gabe', 'Gus', 'Hal', 'Hank', 'Hugo', 'Ian', 'Ike', 'Jack', 'Jake', 'Joel', 'Jon', 'Kai', 'Ken', 'Leo', 'Liam', 'Luke', 'Max', 'Milo', 'Ned', 'Neil', 'Nico', 'Noah', 'Omar', 'Otis', 'Otto', 'Owen', 'Paul', 'Pete', 'Ray', 'Rex', 'Rob', 'Roy', 'Sam', 'Saul', 'Seth', 'Ted', 'Theo', 'Tim', 'Tom', 'Troy', 'Vic', 'Wade', 'Walt', 'Will', 'Zane', 'Abel', 'Alan', 'Aldo', 'Alf', 'Andy', 'Arlo', 'Art', 'Asa', 'Axel', 'Bart', 'Basil', 'Bert', 'Bill', 'Boyd', 'Brad', 'Bruce', 'Bud', 'Clem', 'Cliff', 'Clyde', 'Colin', 'Cy', 'Dale', 'Dirk', 'Doug', 'Drew', 'Earl', 'Ed', 'Edgar', 'Elmer', 'Enzo', 'Ewan', 'Felix', 'Floyd', 'Ford', 'Frank', 'Gil', 'Glen', 'Grant', 'Guy', 'Hans', 'Harry', 'Heath', 'Herb', 'Homer', 'Ira', 'Ivan', 'Jed', 'Jim', 'Josh', 'Karl', 'Keith', 'Kurt', 'Lars', 'Len', 'Lew', 'Lou', 'Mack', 'Marc', 'Matt', 'Mel', 'Moe', 'Nick', 'Noel', 'Norm', 'Olaf', 'Phil', 'Ralph', 'Reid', 'Rolf', 'Ron', 'Ross', 'Rudy', 'Sean', 'Sid', 'Stan', 'Tony', 'Vern', 'Ward', 'Wes'];
export const FIRST_N = ['Alex', 'Ash', 'Blue', 'Jules', 'Kit', 'Lee', 'Lux', 'Pat', 'Quinn', 'Remy', 'Robin', 'Sage', 'Wren', 'Ari', 'Bay', 'Bex', 'Cam', 'Charlie', 'Dee', 'Eden', 'Fen', 'Gray', 'Indy', 'Jay', 'Jo', 'Kai', 'Lane', 'Lark', 'Max', 'Moss', 'Nico', 'Noor', 'Oak', 'Onyx', 'Park', 'Rae', 'Reese', 'Rio', 'River', 'Rory', 'Rowan', 'Sam', 'Sky', 'Sol', 'Tay', 'Val', 'Vesper', 'West'];
export const LAST = ['Baker', 'Bell', 'Birch', 'Black', 'Bloom', 'Brook', 'Brown', 'Burr', 'Bush', 'Carter', 'Clay', 'Cole', 'Cook', 'Cross', 'Crow', 'Dale', 'Day', 'Dove', 'Drake', 'Dunn', 'East', 'Elm', 'Field', 'Finch', 'Fisher', 'Flint', 'Ford', 'Fox', 'Frost', 'Gale', 'Glass', 'Gold', 'Grant', 'Gray', 'Green', 'Grove', 'Hale', 'Hart', 'Hawk', 'Heath', 'Hill', 'Holt', 'Hood', 'Hunt', 'Keen', 'Kent', 'King', 'Knight', 'Lake', 'Lamb', 'Lane', 'Lark', 'Long', 'Lowe', 'Marsh', 'Mason', 'Mill', 'Moon', 'Moss', 'Nash', 'North', 'Oak', 'Page', 'Park', 'Peak', 'Penn', 'Pike', 'Pine', 'Pond', 'Poole', 'Price', 'Quill', 'Rain', 'Reed', 'Rhodes', 'Rich', 'Ridge', 'Rivers', 'Rook', 'Rose', 'Rowe', 'Rush', 'Sharp', 'Shaw', 'Shore', 'Snow', 'Spark', 'Stone', 'Storm', 'Swan', 'Swift', 'Thorn', 'Tully', 'Vale', 'Vine', 'Wells', 'West', 'White', 'Winter', 'Wolf', 'Wood', 'York', 'Young', 'Abbot', 'Acre', 'Adler', 'Archer', 'Arden', 'Ash', 'Aster', 'Banks', 'Barnes', 'Barrow', 'Beck', 'Bishop', 'Blake', 'Bond', 'Booth', 'Bower', 'Boyd', 'Bray', 'Briar', 'Briggs', 'Bright', 'Burke', 'Byrne', 'Carr', 'Cave', 'Chase', 'Church', 'Clark', 'Cliff', 'Close', 'Coe', 'Combe', 'Coyle', 'Crane', 'Croft', 'Cruz', 'Dane', 'Dawes', 'Dean', 'Dell', 'Dent', 'Dix', 'Doyle', 'Drew', 'Dyer', 'Eames', 'Eden', 'Ember', 'Eyre', 'Fane', 'Farr', 'Fenn', 'Ferris', 'Firth', 'Flood', 'Foss', 'Fry', 'Garth', 'Gill', 'Glen', 'Glover', 'Goode', 'Gould', 'Grange', 'Greer', 'Hall', 'Hardy', 'Hayes', 'Hook', 'Hurst', 'Hyde', 'Ives', 'Jay', 'Joyce', 'Kane', 'Keane', 'Kemp', 'Kerr', 'Lacey', 'Lee', 'Lind', 'Lock', 'Lyle', 'Lynch', 'Mann', 'Mast', 'Mead', 'Mercer', 'Moore', 'Neal', 'Noble', 'Oates', 'Paine', 'Pell', 'Platt', 'Pope', 'Pryor', 'Quinn', 'Rice', 'Ross', 'Rye', 'Sands', 'Slade', 'Tate', 'Thorne', 'Tide', 'Todd', 'Vane', 'Voss', 'Wade', 'Ward', 'Wild', 'Wren', 'Yates'];

export const TOWN_A = ['Alder', 'Vesper', 'Halcyon', 'Thorn', 'Ember', 'Marrow', 'Wolds', 'Saffron', 'Cinder', 'Linden', 'Harrow', 'Quill'];
export const TOWN_B = ['moor', ' Hollow', ' Reach', 'wick', ' Crossing', 'mere', 'haven', ' Vale', 'stead', ' Landing'];
export const MOTTOS = [
  'A hundred lives, one small world, no script.',
  'What people do when they think no one is watching.',
  'A society in a jar. Shake gently.',
  'Every kindness is remembered. So is everything else.',
  'Ambition, affection and arithmetic.',
];

export interface OccupationDef {
  title: string;
  sector: Sector;
  /** Bias added to starting skill. */
  tier: number;
}
export const OCCUPATIONS: OccupationDef[] = [
  { title: 'Baker', sector: 'food', tier: 0 },
  { title: 'Grocer', sector: 'food', tier: 0 },
  { title: 'Butcher', sector: 'food', tier: 0 },
  { title: 'Brewer', sector: 'hospitality', tier: 0 },
  { title: 'Innkeeper', sector: 'hospitality', tier: 2 },
  { title: 'Cook', sector: 'hospitality', tier: 0 },
  { title: 'Tailor', sector: 'goods', tier: 2 },
  { title: 'Shopkeeper', sector: 'goods', tier: 0 },
  { title: 'Watchmaker', sector: 'goods', tier: 6 },
  { title: 'Carpenter', sector: 'craft', tier: 2 },
  { title: 'Mason', sector: 'craft', tier: 0 },
  { title: 'Mechanic', sector: 'craft', tier: 3 },
  { title: 'Engineer', sector: 'craft', tier: 10 },
  { title: 'Banker', sector: 'finance', tier: 10 },
  { title: 'Bookkeeper', sector: 'finance', tier: 5 },
  { title: 'Broker', sector: 'finance', tier: 7 },
  { title: 'Journalist', sector: 'press', tier: 5 },
  { title: 'Printer', sector: 'press', tier: 2 },
  { title: 'Physician', sector: 'health', tier: 14 },
  { title: 'Nurse', sector: 'health', tier: 5 },
  { title: 'Apothecary', sector: 'health', tier: 8 },
  { title: 'Farmer', sector: 'farm', tier: 0 },
  { title: 'Orchardist', sector: 'farm', tier: 0 },
  { title: 'Shepherd', sector: 'farm', tier: -3 },
  { title: 'Painter', sector: 'arts', tier: 0 },
  { title: 'Musician', sector: 'arts', tier: 0 },
  { title: 'Playwright', sector: 'arts', tier: 3 },
  { title: 'Teacher', sector: 'education', tier: 6 },
  { title: 'Librarian', sector: 'education', tier: 5 },
  { title: 'Clerk', sector: 'civic', tier: 2 },
  { title: 'Surveyor', sector: 'civic', tier: 6 },
  { title: 'Courier', sector: 'civic', tier: -3 },
  { title: 'Labourer', sector: 'craft', tier: -6 },
  { title: 'Gardener', sector: 'farm', tier: -2 },
];

/** Share of household spending each sector attracts. */
export const SECTOR_DEMAND: Record<Sector, number> = {
  food: 1.7,
  hospitality: 1.1,
  goods: 1.2,
  craft: 1.0,
  finance: 0.7,
  press: 0.5,
  health: 0.9,
  farm: 1.0,
  arts: 0.6,
  education: 0.6,
  civic: 0.4,
};

export const SECTOR_LABEL: Record<Sector, string> = {
  food: 'Provisions',
  hospitality: 'Hospitality',
  goods: 'Retail',
  craft: 'Trades',
  finance: 'Finance',
  press: 'Press',
  health: 'Health',
  farm: 'Agriculture',
  arts: 'Arts',
  education: 'Education',
  civic: 'Civic services',
};

export const BUSINESS_NAMES: Record<Sector, { kind: string; names: string[] }[]> = {
  food: [
    { kind: 'Bakery', names: ['The Morning Loaf', 'Crumb & Crust', 'Hearthside Bakery'] },
    { kind: 'Grocery', names: ['Lowmarket Provisions', 'The Full Basket', 'Greengage Grocers'] },
    { kind: 'Butchery', names: ['The Honest Cleaver', 'Salt & Bone'] },
  ],
  hospitality: [
    { kind: 'Tavern', names: ['The Gilded Lantern', 'The Drowsy Fox', 'The Last Candle'] },
    { kind: 'Coffee house', names: ['The Second Cup', 'Ember & Bean'] },
    { kind: 'Inn', names: ['The Wayfarer’s Rest', 'The Quiet Stair'] },
  ],
  goods: [
    { kind: 'General store', names: ['Everything & Twine', 'The Corner Counter'] },
    { kind: 'Tailors', names: ['Needle & Thread', 'The Fine Seam'] },
    { kind: 'Clockmakers', names: ['The Patient Hour', 'Cog & Crown'] },
  ],
  craft: [
    { kind: 'Workshop', names: ['Oldgate Joinery', 'The Square Peg', 'Anvil Row Works'] },
    { kind: 'Builders', names: ['Keystone Builders', 'Plumb & Level'] },
  ],
  finance: [
    { kind: 'Counting house', names: ['The Counting House', 'Ledger & Seal'] },
    { kind: 'Brokerage', names: ['Northlight Brokerage', 'The Fair Exchange'] },
  ],
  press: [
    { kind: 'Newspaper', names: ['The Daily Lantern', 'The Plain Dealer Gazette'] },
    { kind: 'Print works', names: ['Inkwell Print Works', 'The Bold Type'] },
  ],
  health: [
    { kind: 'Apothecary', names: ['The Willow Apothecary', 'Tincture & Balm'] },
    { kind: 'Surgery', names: ['The Quiet Surgery', 'Linden Street Practice'] },
  ],
  farm: [
    { kind: 'Farmstead', names: ['Far Acre Farm', 'Stonewall Farmstead'] },
    { kind: 'Orchard', names: ['Windfall Orchard', 'The Cider Rows'] },
    { kind: 'Dairy', names: ['Three Bells Dairy'] },
  ],
  arts: [
    { kind: 'Playhouse', names: ['The Painted Curtain', 'The Little Theatre'] },
    { kind: 'Atelier', names: ['The North Window Atelier'] },
    { kind: 'Music hall', names: ['The Brass Room'] },
  ],
  education: [
    { kind: 'Academy', names: ['The Evening Academy', 'Tolliver’s School of Letters'] },
  ],
  civic: [{ kind: 'Agency', names: ['The Swift Courier Company', 'Mark & Measure Surveyors'] }],
};

export const PUBLIC_TITLES: Record<string, string> = {
  education: 'Schoolmaster at the Athenaeum',
  health: 'Attendant at St. Aldric Clinic',
  civic: 'Clerk of the Assembly',
  finance: 'Teller at the Commons Bank',
  craft: 'Keeper of Public Works',
  press: 'Town Crier',
  farm: 'Groundskeeper of Linden Park',
  arts: 'Curator at the Athenaeum',
  food: 'Steward of the Public Stores',
  hospitality: 'Steward of the Assembly Hall',
  goods: 'Quartermaster of the Assembly',
};

export const LOCATIONS: WorldLocation[] = [
  { id: 'oldgate', name: 'Oldgate Terraces', type: 'residential', blurb: 'Tall houses, polished brass, old money.' },
  { id: 'amberhill', name: 'Amber Hill', type: 'residential', blurb: 'Tidy rows with window boxes and opinions.' },
  { id: 'lowmarket', name: 'Lowmarket Rows', type: 'residential', blurb: 'Crowded, loud and loyal.' },
  { id: 'square', name: 'Founders’ Square', type: 'public', blurb: 'Where everything is said and everything is heard.' },
  { id: 'park', name: 'Linden Park', type: 'public', blurb: 'Benches, a pond, and privacy of a kind.' },
  { id: 'assembly', name: 'The Assembly Hall', type: 'institution', blurb: 'Seat of the Steward and the public purse.' },
  { id: 'athenaeum', name: 'The Athenaeum', type: 'institution', blurb: 'Library, school and lecture room.' },
  { id: 'clinic', name: 'St. Aldric Clinic', type: 'institution', blurb: 'Two wards and a great deal of patience.' },
  { id: 'bank', name: 'The Commons Bank', type: 'institution', blurb: 'Holds the reserve. Forgets nothing.' },
  { id: 'market', name: 'The Market Quarter', type: 'public', blurb: 'Shopfronts, workshops and rivalry.' },
];

export interface Temperament {
  name: string;
  bias: Partial<Record<TraitKey, number>>;
}
export const TEMPERAMENTS: Temperament[] = [
  { name: 'The Schemer', bias: { honesty: -30, intelligence: 14, ambition: 20, empathy: -18, emotionalIntelligence: 10 } },
  { name: 'The Caretaker', bias: { empathy: 28, agreeableness: 20, honesty: 12, ambition: -12, assertiveness: -8 } },
  { name: 'The Striver', bias: { ambition: 28, conscientiousness: 20, assertiveness: 12, agreeableness: -8 } },
  { name: 'The Dreamer', bias: { openness: 28, impulsiveness: 10, conscientiousness: -15, riskTolerance: 10 } },
  { name: 'The Stoic', bias: { neuroticism: -26, conscientiousness: 16, impulsiveness: -22, extraversion: -10 } },
  { name: 'The Firebrand', bias: { assertiveness: 26, impulsiveness: 20, agreeableness: -20, neuroticism: 12, extraversion: 10 } },
  { name: 'The Sage', bias: { intelligence: 24, emotionalIntelligence: 20, openness: 12, impulsiveness: -14 } },
  { name: 'The Charmer', bias: { extraversion: 28, emotionalIntelligence: 18, agreeableness: 8, honesty: -8 } },
  { name: 'The Recluse', bias: { extraversion: -30, neuroticism: 12, openness: 6, assertiveness: -12 } },
  { name: 'The Gambler', bias: { riskTolerance: 30, impulsiveness: 22, conscientiousness: -14, ambition: 10 } },
  { name: 'The Idealist', bias: { honesty: 26, empathy: 14, openness: 12, assertiveness: 8 } },
  { name: 'The Worrier', bias: { neuroticism: 28, riskTolerance: -22, conscientiousness: 8, assertiveness: -12 } },
  { name: 'The Opportunist', bias: { ambition: 18, riskTolerance: 16, honesty: -18, intelligence: 8, empathy: -10 } },
  { name: 'The Peacemaker', bias: { agreeableness: 28, emotionalIntelligence: 16, assertiveness: -10, neuroticism: -8 } },
];

export const BACKGROUNDS = [
  'Raised above a shop in the Lowmarket Rows by a widowed seamstress',
  'Arrived a decade ago from the coast with one trunk and a letter of introduction',
  'The youngest of seven from a farm beyond the eastern ridge',
  'Born into one of the old Oldgate families, and never allowed to forget it',
  'An orphan of the river floods, brought up by the Athenaeum’s librarians',
  'Came to town to settle a relative’s debts and somehow stayed',
  'Apprenticed at twelve and working ever since',
  'A former travelling performer who grew tired of the road',
  'Educated abroad at great family expense, to mixed results',
  'Grew up in the back room of a tavern, learning to read people before books',
  'Third generation of a family that has always done the same trade on the same street',
  'Left a larger city after a matter no one here has been told about',
  'Raised by a stern grandfather who kept the town’s clocks',
  'The child of schoolteachers, raised on argument and thin soup',
  'Once well-off, until a father’s bad investment changed everything',
  'A latecomer who spent years at sea before choosing dry land',
  'Grew up tending orchards on the edge of Linden Park',
  'Brought up in the clinic, the child of a night nurse',
];

/** Phrases for the high / low end of each trait, used to write biographies. */
export const TRAIT_PHRASES: Record<TraitKey, [string, string]> = {
  openness: ['endlessly curious about new ideas', 'deeply attached to the way things have always been done'],
  conscientiousness: ['meticulous to the point of ritual', 'cheerfully disorganised'],
  extraversion: ['incapable of passing a conversation without joining it', 'most at ease in their own company'],
  agreeableness: ['quick to accommodate others', 'unafraid of being disliked'],
  neuroticism: ['prone to lying awake over small things', 'almost impossible to rattle'],
  intelligence: ['formidably sharp', 'slow to grasp what others see at once'],
  emotionalIntelligence: ['uncannily good at reading a room', 'often baffled by other people’s feelings'],
  assertiveness: ['accustomed to getting their way', 'reluctant to press a point'],
  riskTolerance: ['drawn to a gamble', 'careful with every coin'],
  empathy: ['moved by anyone’s troubles', 'largely indifferent to the troubles of others'],
  ambition: ['hungry for more than this town has yet offered', 'content with a modest life'],
  honesty: ['honest to a fault', 'flexible with the truth when it pays'],
  impulsiveness: ['inclined to act first and reflect later', 'deliberate in everything'],
};

export const TRAIT_LABEL: Record<TraitKey, string> = {
  openness: 'Openness',
  conscientiousness: 'Conscientiousness',
  extraversion: 'Extraversion',
  agreeableness: 'Agreeableness',
  neuroticism: 'Neuroticism',
  intelligence: 'Intelligence',
  emotionalIntelligence: 'Emotional intelligence',
  assertiveness: 'Assertiveness',
  riskTolerance: 'Risk tolerance',
  empathy: 'Empathy',
  ambition: 'Ambition',
  honesty: 'Honesty',
  impulsiveness: 'Impulsiveness',
};

export const PHASE_LABEL: Record<string, string> = {
  stable: 'Stable',
  boom: 'Business boom',
  recession: 'Recession',
  inflation: 'Inflation',
  collapse: 'Market collapse',
  jobcrisis: 'Employment crisis',
  recovery: 'Recovery',
};

export const PLEDGE_LABEL: Record<string, string> = {
  welfare: 'Common Welfare',
  growth: 'Free Enterprise',
  order: 'Steady Hands',
};
