export interface FeaturedDestination {
  id: string;
  city: string;
  country: string;
  code: string;
  vibe: string;
  fromPrice: number;
  season: string;
  gradient: readonly [string, string, string];
  conciergePrompt: string;
}

export const FEATURED_DESTINATIONS: FeaturedDestination[] = [
  {
    id: 'paris',
    city: 'Paris',
    country: 'France',
    code: 'CDG',
    vibe: 'Art & Cafes',
    fromPrice: 340,
    season: 'Spring · Autumn',
    gradient: ['#1D2B4A', '#3B4D7A', '#C97B63'],
    conciergePrompt: 'Plan a 3-day walking itinerary in Paris with hidden cafes, galleries, and river views.',
  },
  {
    id: 'tokyo',
    city: 'Tokyo',
    country: 'Japan',
    code: 'HND',
    vibe: 'Neon & Culinary',
    fromPrice: 680,
    season: 'Mar – May',
    gradient: ['#1B1938', '#442C68', '#C85A6B'],
    conciergePrompt: 'Give me a 4-day Tokyo food & neighborhood guide covering Shibuya, Yanaka, and Tsukiji.',
  },
  {
    id: 'lisbon',
    city: 'Lisbon',
    country: 'Portugal',
    code: 'LIS',
    vibe: 'Coastal Sun',
    fromPrice: 310,
    season: 'Apr – Oct',
    gradient: ['#0C4A5E', '#1F7A8C', '#E08E5A'],
    conciergePrompt: 'Best 3-day Lisbon itinerary with miradouros, tram routes, and a day trip to Sintra.',
  },
  {
    id: 'rome',
    city: 'Rome',
    country: 'Italy',
    code: 'FCO',
    vibe: 'Timeless History',
    fromPrice: 365,
    season: 'May – Sep',
    gradient: ['#3B231E', '#7C3E2D', '#D98C4A'],
    conciergePrompt: 'Create a 3-day Rome itinerary balancing ancient ruins with authentic Trastevere dining.',
  },
  {
    id: 'reykjavik',
    city: 'Reykjavik',
    country: 'Iceland',
    code: 'KEF',
    vibe: 'Northern Wilds',
    fromPrice: 295,
    season: 'Jun – Aug · Winter',
    gradient: ['#092635', '#1B4242', '#4F8A8B'],
    conciergePrompt: 'Plan a 4-day Iceland Golden Circle and South Coast road trip starting from Reykjavik.',
  },
];

export const AIRPORT_LABELS: Record<string, string> = {
  JFK: 'New York',
  LAX: 'Los Angeles',
  SFO: 'San Francisco',
  ORD: 'Chicago',
  MIA: 'Miami',
  BOS: 'Boston',
  ATL: 'Atlanta',
  CDG: 'Paris',
  HND: 'Tokyo',
  NRT: 'Tokyo Narita',
  LIS: 'Lisbon',
  FCO: 'Rome',
  LHR: 'London',
  KEF: 'Reykjavik',
  BCN: 'Barcelona',
  AMS: 'Amsterdam',
  CUN: 'Cancun',
  HNL: 'Honolulu',
};

export const CONCIERGE_STARTERS = [
  {
    label: '3 days in Paris',
    destination: 'Paris',
    prompt: 'Build a 3-day Paris itinerary with cozy morning cafes, walkable museums, and dinner spots.',
  },
  {
    label: 'Tokyo food tour',
    destination: 'Tokyo',
    prompt: 'What are the must-try neighborhoods and food experiences for a 4-day trip to Tokyo?',
  },
  {
    label: 'Lisbon weekend',
    destination: 'Lisbon',
    prompt: 'Plan a relaxed long weekend in Lisbon with scenic viewpoints and a Sintra day trip.',
  },
  {
    label: 'Budget flight tips',
    destination: 'Europe',
    prompt: 'How can I find the best nonstop flight deals from JFK to Europe this fall?',
  },
];
