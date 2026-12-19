import type {
  BudgetAssumptions,
  DestinationId,
  DestinationInfo,
  ItineraryItem,
  PlaceCategory,
  TravelInterest,
  TripConfig,
} from '../src/types/trip.ts';

export const VALID_DESTINATIONS: readonly DestinationId[] = [
  'jaipur',
  'rishikesh',
  'goa',
  'manali',
  'udaipur',
];

export const VALID_CATEGORIES: readonly PlaceCategory[] = [
  'Heritage',
  'Adventure',
  'Food & Markets',
  'Nature & Views',
  'Culture',
];

export const VALID_INTERESTS: readonly TravelInterest[] = [
  'adventure',
  'heritage',
  'food',
  'nature',
  'shopping',
  'culture',
];

export interface ServerCatalogPlace {
  id: string;
  name: string;
  destinationId: DestinationId;
  category: PlaceCategory;
  estimatedCostPerPerson: number;
  durationHours: number;
  bestTime: 'Morning' | 'Afternoon' | 'Evening';
  shortDescription: string;
  studentDiscountNote?: string;
  zone?: string;
  interests: TravelInterest[];
}

export const SERVER_DESTINATIONS: Record<
  DestinationId,
  Omit<DestinationInfo, 'heroImage'>
> = {
  jaipur: {
    id: 'jaipur',
    name: 'Jaipur',
    state: 'Rajasthan',
    tagline: 'Sandstone hill forts, stepwells, and bustling pink-walled bazaars',
    bestSeason: 'Oct – Mar',
    avgDailyBudgetPerPerson: 1350,
    suggestedTransportPerPerson: 950,
    suggestedStayPerNightPerPerson: 480,
    suggestedFoodPerDayPerPerson: 420,
    suggestedMiscPerDayPerPerson: 160,
    studentTip:
      'Carry your valid college ID — Rajasthan monument combo tickets drop up to 50% for students.',
  },
  rishikesh: {
    id: 'rishikesh',
    name: 'Rishikesh',
    state: 'Uttarakhand',
    tagline: 'Ganga white-water rafting, suspension bridges, and riverside hostels',
    bestSeason: 'Sep – May',
    avgDailyBudgetPerPerson: 1200,
    suggestedTransportPerPerson: 1100,
    suggestedStayPerNightPerPerson: 420,
    suggestedFoodPerDayPerPerson: 360,
    suggestedMiscPerDayPerPerson: 150,
    studentTip:
      'Renting two-wheelers in Tapovan in groups of 2 cuts local commute costs in half.',
  },
  goa: {
    id: 'goa',
    name: 'Goa',
    state: 'Goa',
    tagline: 'Palm-fringed South Goa coves, Portuguese forts, and coastal cafes',
    bestSeason: 'Nov – Feb',
    avgDailyBudgetPerPerson: 1750,
    suggestedTransportPerPerson: 1600,
    suggestedStayPerNightPerPerson: 650,
    suggestedFoodPerDayPerPerson: 520,
    suggestedMiscPerDayPerPerson: 220,
    studentTip:
      'Base your group in Palolem or Anjuna hostels and use local Kadamba buses between hubs.',
  },
  manali: {
    id: 'manali',
    name: 'Manali',
    state: 'Himachal Pradesh',
    tagline: 'Alpine pine trails, snow valleys, and Old Manali backpacker stays',
    bestSeason: 'Oct – Jun',
    avgDailyBudgetPerPerson: 1550,
    suggestedTransportPerPerson: 1450,
    suggestedStayPerNightPerPerson: 520,
    suggestedFoodPerDayPerPerson: 450,
    suggestedMiscPerDayPerPerson: 200,
    studentTip:
      'Overnight HRTC Volvo buses from Delhi/Chandigarh save a full night of hotel spend.',
  },
  udaipur: {
    id: 'udaipur',
    name: 'Udaipur',
    state: 'Rajasthan',
    tagline: 'Moonlit lakeside ghats, Aravalli viewpoints, and rooftop thalis',
    bestSeason: 'Oct – Mar',
    avgDailyBudgetPerPerson: 1400,
    suggestedTransportPerPerson: 1050,
    suggestedStayPerNightPerPerson: 500,
    suggestedFoodPerDayPerPerson: 430,
    suggestedMiscPerDayPerPerson: 170,
    studentTip:
      'Most old-city ghats around Gangaur Ghat are walkable — skip cabs inside the walled lanes.',
  },
};

export const SERVER_CURATED_PLACES: ServerCatalogPlace[] = [
  // Jaipur
  {
    id: 'jai-amber',
    name: 'Amber Fort & Maota Lake',
    destinationId: 'jaipur',
    category: 'Heritage',
    estimatedCostPerPerson: 100,
    durationHours: 2.5,
    bestTime: 'Morning',
    shortDescription:
      'Hilltop Rajput fortress with Sheesh Mahal mirror halls and panoramic ramparts.',
    studentDiscountNote: '₹50 with valid student ID (composite ticket available)',
    zone: 'Amber Hills',
    interests: ['heritage', 'culture'],
  },
  {
    id: 'jai-panna',
    name: 'Panna Meena Ka Kund',
    destinationId: 'jaipur',
    category: 'Heritage',
    estimatedCostPerPerson: 0,
    durationHours: 1,
    bestTime: 'Morning',
    shortDescription:
      '16th-century symmetrical geometric stepwell tucked behind Amber village.',
    zone: 'Amber Hills',
    interests: ['heritage', 'culture', 'nature'],
  },
  {
    id: 'jai-nahargarh',
    name: 'Nahargarh Fort Sunset Ridge',
    destinationId: 'jaipur',
    category: 'Nature & Views',
    estimatedCostPerPerson: 50,
    durationHours: 2,
    bestTime: 'Evening',
    shortDescription:
      'Aravalli cliffside viewpoint overlooking the entire illuminated Pink City.',
    studentDiscountNote: '₹25 student entry before 5:30 PM',
    zone: 'Amber Hills',
    interests: ['nature', 'heritage', 'adventure'],
  },
  {
    id: 'jai-bapu',
    name: 'Bapu Bazaar & Masala Chowk',
    destinationId: 'jaipur',
    category: 'Food & Markets',
    estimatedCostPerPerson: 320,
    durationHours: 2,
    bestTime: 'Evening',
    shortDescription:
      'Open-air Rajasthani street food court and block-print textile market.',
    zone: 'Walled City',
    interests: ['food', 'shopping', 'culture'],
  },
  {
    id: 'jai-hawa',
    name: 'Hawa Mahal & Johari Heritage Walk',
    destinationId: 'jaipur',
    category: 'Heritage',
    estimatedCostPerPerson: 50,
    durationHours: 1.5,
    bestTime: 'Morning',
    shortDescription:
      'Iconic five-storey honeycomb sandstone facade and walled-city lanes.',
    studentDiscountNote: 'Free exterior viewpoint + ₹20 student gallery entry',
    zone: 'Walled City',
    interests: ['heritage', 'shopping', 'culture'],
  },
  {
    id: 'jai-jantar',
    name: 'Jantar Mantar Astronomical Courtyard',
    destinationId: 'jaipur',
    category: 'Culture',
    estimatedCostPerPerson: 50,
    durationHours: 1.5,
    bestTime: 'Afternoon',
    shortDescription:
      'UNESCO 18th-century observatory housing the world’s largest stone sundial.',
    studentDiscountNote: '₹15–₹25 with student ID at ticket counter',
    zone: 'Walled City',
    interests: ['culture', 'heritage'],
  },
  {
    id: 'extra-jai-albert',
    name: 'Albert Hall Museum Evening Facade',
    destinationId: 'jaipur',
    category: 'Heritage',
    estimatedCostPerPerson: 40,
    durationHours: 1.5,
    bestTime: 'Evening',
    shortDescription:
      'Indo-Saracenic landmark illuminated at night in Ram Niwas Garden.',
    studentDiscountNote: '₹20 student ticket · Free garden walk',
    zone: 'Walled City',
    interests: ['heritage', 'culture'],
  },
  {
    id: 'extra-jai-lassi',
    name: 'MI Road Lassiwala & Kachori Stop',
    destinationId: 'jaipur',
    category: 'Food & Markets',
    estimatedCostPerPerson: 90,
    durationHours: 1,
    bestTime: 'Morning',
    shortDescription:
      'Classic Jaipur clay-cup lassi and pyaaz kachori breakfast spot.',
    zone: 'Walled City',
    interests: ['food', 'shopping'],
  },

  // Rishikesh
  {
    id: 'ris-jhula',
    name: 'Lakshman Jhula & Tapovan Walk',
    destinationId: 'rishikesh',
    category: 'Culture',
    estimatedCostPerPerson: 0,
    durationHours: 2,
    bestTime: 'Morning',
    shortDescription:
      'Iconic riverside heritage trail across emerald Ganga waters and temple ghats.',
    zone: 'Tapovan & Ganga',
    interests: ['culture', 'heritage', 'nature'],
  },
  {
    id: 'ris-rafting',
    name: 'Shivpuri 16km Ganga Rafting',
    destinationId: 'rishikesh',
    category: 'Adventure',
    estimatedCostPerPerson: 650,
    durationHours: 3,
    bestTime: 'Morning',
    shortDescription:
      'Grade III rapids run with cliff jumping and group safety guide included.',
    studentDiscountNote: 'Group rate of ₹650/person for 4+ students',
    zone: 'Shivpuri Upper Valley',
    interests: ['adventure', 'nature'],
  },
  {
    id: 'ris-neer',
    name: 'Neer Garh Waterfall Trek',
    destinationId: 'rishikesh',
    category: 'Nature & Views',
    estimatedCostPerPerson: 50,
    durationHours: 2.5,
    bestTime: 'Afternoon',
    shortDescription:
      'Short forest trail climbing past turquoise plunge pools above Tapovan.',
    zone: 'Tapovan & Ganga',
    interests: ['nature', 'adventure'],
  },
  {
    id: 'ris-triveni',
    name: 'Triveni Ghat Evening Aarti & Chotiwala',
    destinationId: 'rishikesh',
    category: 'Food & Markets',
    estimatedCostPerPerson: 240,
    durationHours: 2,
    bestTime: 'Evening',
    shortDescription:
      'Dusk riverside lamp ceremony followed by affordable North Indian thalis.',
    zone: 'Rishikesh Old Town',
    interests: ['food', 'culture', 'shopping'],
  },
  {
    id: 'ris-beatles',
    name: 'Chaurasi Kutia (Beatles Ashram) Walk',
    destinationId: 'rishikesh',
    category: 'Culture',
    estimatedCostPerPerson: 150,
    durationHours: 2,
    bestTime: 'Morning',
    shortDescription:
      'Forested meditation domes and mural gallery tucked beside Rajaji reserve.',
    studentDiscountNote: 'Indian student entry at ₹75–₹150',
    zone: 'Swarg Ashram',
    interests: ['culture', 'heritage', 'nature'],
  },
  {
    id: 'ris-ramjhula',
    name: 'Ram Jhula & Parmarth Ghat Sunset',
    destinationId: 'rishikesh',
    category: 'Nature & Views',
    estimatedCostPerPerson: 0,
    durationHours: 1.5,
    bestTime: 'Evening',
    shortDescription:
      'Quiet sandy Ganga bank opposite Swarg Ashram ideal for group sunset.',
    zone: 'Swarg Ashram',
    interests: ['nature', 'culture'],
  },
  {
    id: 'extra-ris-ganga-walk',
    name: 'Marine Drive Riverside Sand Beach',
    destinationId: 'rishikesh',
    category: 'Nature & Views',
    estimatedCostPerPerson: 0,
    durationHours: 1.5,
    bestTime: 'Evening',
    shortDescription:
      'Quiet white-sand Ganga bend upstream from Tapovan for sunset views.',
    zone: 'Shivpuri Upper Valley',
    interests: ['nature', 'adventure'],
  },
  {
    id: 'extra-ris-cafe',
    name: 'Tapovan Riverside Hostel Cafe Trail',
    destinationId: 'rishikesh',
    category: 'Food & Markets',
    estimatedCostPerPerson: 220,
    durationHours: 1.5,
    bestTime: 'Afternoon',
    shortDescription:
      'Budget wood-fired cafes overlooking the Ganga valley.',
    zone: 'Tapovan & Ganga',
    interests: ['food', 'culture'],
  },

  // Goa
  {
    id: 'goa-palolem',
    name: 'Palolem Crescent Cove & Kayaking',
    destinationId: 'goa',
    category: 'Nature & Views',
    estimatedCostPerPerson: 300,
    durationHours: 3,
    bestTime: 'Evening',
    shortDescription:
      'Calm crescent bay ideal for group sea-kayaking and sunset beach walks.',
    zone: 'South Goa Coves',
    interests: ['nature', 'adventure'],
  },
  {
    id: 'goa-chapora',
    name: 'Chapora Fort & Vagator Cliffs',
    destinationId: 'goa',
    category: 'Heritage',
    estimatedCostPerPerson: 0,
    durationHours: 1.5,
    bestTime: 'Evening',
    shortDescription:
      'Laterite coastal fort ruins with sweeping Arabian Sea sunset vistas.',
    zone: 'North Goa Coast',
    interests: ['heritage', 'nature'],
  },
  {
    id: 'goa-fontainhas',
    name: 'Fontainhas Latin Quarter Walk',
    destinationId: 'goa',
    category: 'Culture',
    estimatedCostPerPerson: 180,
    durationHours: 2,
    bestTime: 'Morning',
    shortDescription:
      'Pastel Portuguese-era lanes in Panjim with heritage bakeries and galleries.',
    zone: 'Panjim & Old Goa',
    interests: ['culture', 'heritage', 'food'],
  },
  {
    id: 'goa-anjuna',
    name: 'Anjuna Flea Market & Coastal Shack',
    destinationId: 'goa',
    category: 'Food & Markets',
    estimatedCostPerPerson: 450,
    durationHours: 2.5,
    bestTime: 'Afternoon',
    shortDescription:
      'Budget souvenirs, Goan fish curry plates, and seaside acoustic jams.',
    zone: 'North Goa Coast',
    interests: ['shopping', 'food', 'culture'],
  },
  {
    id: 'goa-aguada',
    name: 'Fort Aguada Lighthouse & Promenade',
    destinationId: 'goa',
    category: 'Heritage',
    estimatedCostPerPerson: 25,
    durationHours: 1.5,
    bestTime: 'Afternoon',
    shortDescription:
      '17th-century coastal bastion overlooking Mandovi bay and Sinquerim.',
    zone: 'North Goa Coast',
    interests: ['heritage', 'nature'],
  },
  {
    id: 'goa-cola',
    name: 'Cabo de Rama & Cola Bay Viewpoint',
    destinationId: 'goa',
    category: 'Nature & Views',
    estimatedCostPerPerson: 0,
    durationHours: 2,
    bestTime: 'Morning',
    shortDescription:
      'Quiet South Goa headland overlooking turquoise lagoons and palm coves.',
    zone: 'South Goa Coves',
    interests: ['nature', 'adventure', 'heritage'],
  },
  {
    id: 'extra-goa-oldgoa',
    name: 'Old Goa Basilica & Se Cathedral Walk',
    destinationId: 'goa',
    category: 'Heritage',
    estimatedCostPerPerson: 0,
    durationHours: 2,
    bestTime: 'Morning',
    shortDescription: 'UNESCO 16th-century churches and shaded palm courtyards.',
    zone: 'Panjim & Old Goa',
    interests: ['heritage', 'culture'],
  },
  {
    id: 'extra-goa-dona',
    name: 'Dona Paula Jetty & Miramar Sunset',
    destinationId: 'goa',
    category: 'Nature & Views',
    estimatedCostPerPerson: 50,
    durationHours: 1.5,
    bestTime: 'Evening',
    shortDescription:
      'Scenic Mandovi-Zuari estuary viewpoint accessible by local bus.',
    zone: 'Panjim & Old Goa',
    interests: ['nature', 'food'],
  },

  // Manali
  {
    id: 'man-solang',
    name: 'Solang Valley & Alpine Stream Trail',
    destinationId: 'manali',
    category: 'Adventure',
    estimatedCostPerPerson: 500,
    durationHours: 3.5,
    bestTime: 'Morning',
    shortDescription:
      'Snow-ringed meadow with budget ziplining, snow views, and riverside picnics.',
    zone: 'Solang North',
    interests: ['adventure', 'nature'],
  },
  {
    id: 'man-jogini',
    name: 'Jogini Falls Forest Hike',
    destinationId: 'manali',
    category: 'Nature & Views',
    estimatedCostPerPerson: 0,
    durationHours: 3,
    bestTime: 'Morning',
    shortDescription:
      'Scenic 3km village-and-pine trail starting from Vashisht hot springs.',
    zone: 'Vashisht Valley',
    interests: ['nature', 'adventure'],
  },
  {
    id: 'man-hadimba',
    name: 'Hadimba Devi Cedar Temple',
    destinationId: 'manali',
    category: 'Heritage',
    estimatedCostPerPerson: 50,
    durationHours: 1.5,
    bestTime: 'Afternoon',
    shortDescription:
      '1553 pagoda-style wooden shrine set inside quiet Dhungri deodar forest.',
    zone: 'Old Manali & Town',
    interests: ['heritage', 'culture'],
  },
  {
    id: 'man-oldmanali',
    name: 'Old Manali Cafe Lane & Mall Road',
    destinationId: 'manali',
    category: 'Food & Markets',
    estimatedCostPerPerson: 380,
    durationHours: 2.5,
    bestTime: 'Evening',
    shortDescription:
      'Backpacker wood-fired cafes, momo stalls, and woollen bazaar shopping.',
    zone: 'Old Manali & Town',
    interests: ['food', 'shopping', 'culture'],
  },
  {
    id: 'man-vashisht',
    name: 'Vashisht Hot Springs & Village Walk',
    destinationId: 'manali',
    category: 'Culture',
    estimatedCostPerPerson: 0,
    durationHours: 1.5,
    bestTime: 'Morning',
    shortDescription:
      'Natural geothermal stone baths and traditional slate-roof Kullu lanes.',
    zone: 'Vashisht Valley',
    interests: ['culture', 'heritage', 'nature'],
  },
  {
    id: 'man-vanvihar',
    name: 'Van Vihar Pine Park & Beas Bank',
    destinationId: 'manali',
    category: 'Nature & Views',
    estimatedCostPerPerson: 20,
    durationHours: 1.5,
    bestTime: 'Afternoon',
    shortDescription:
      'Shaded deodar grove steps from Mall Road beside the Beas river.',
    zone: 'Old Manali & Town',
    interests: ['nature'],
  },
  {
    id: 'extra-man-monastery',
    name: 'Himalayan Nyingmapa Buddhist Monastery',
    destinationId: 'manali',
    category: 'Culture',
    estimatedCostPerPerson: 0,
    durationHours: 1,
    bestTime: 'Afternoon',
    shortDescription:
      'Peaceful pagoda courtyard and prayer wheels right off Mall Road.',
    zone: 'Old Manali & Town',
    interests: ['culture', 'heritage'],
  },
  {
    id: 'extra-man-sissu',
    name: 'Atal Tunnel & Sissu Waterfall View',
    destinationId: 'manali',
    category: 'Nature & Views',
    estimatedCostPerPerson: 250,
    durationHours: 3.5,
    bestTime: 'Morning',
    shortDescription:
      'Shared HRTC bus trip through Atal Tunnel to Lahaul’s twin falls.',
    zone: 'Solang North',
    interests: ['nature', 'adventure'],
  },

  // Udaipur
  {
    id: 'uda-pichola',
    name: 'Lake Pichola & Ambrai Ghat Sunset',
    destinationId: 'udaipur',
    category: 'Nature & Views',
    estimatedCostPerPerson: 150,
    durationHours: 2,
    bestTime: 'Evening',
    shortDescription:
      'Golden-hour waterfront promenade facing illuminated City Palace domes.',
    zone: 'Old City & Pichola',
    interests: ['nature', 'culture'],
  },
  {
    id: 'uda-citypalace',
    name: 'City Palace Courtyard & Museum',
    destinationId: 'udaipur',
    category: 'Heritage',
    estimatedCostPerPerson: 250,
    durationHours: 2.5,
    bestTime: 'Morning',
    shortDescription:
      'Towering Mewar marble balconies, Peacock Courtyard, and royal armoury.',
    studentDiscountNote: 'Student courtyard pass available at gate',
    zone: 'Old City & Pichola',
    interests: ['heritage', 'culture'],
  },
  {
    id: 'uda-karni',
    name: 'Bahubali Hills & Badi Lake',
    destinationId: 'udaipur',
    category: 'Adventure',
    estimatedCostPerPerson: 80,
    durationHours: 2.5,
    bestTime: 'Morning',
    shortDescription:
      'Short 20-minute ridge climb overlooking calm Aravalli freshwater lakes.',
    zone: 'Fateh Sagar & Aravalli',
    interests: ['adventure', 'nature'],
  },
  {
    id: 'uda-hathipole',
    name: 'Hathipole Bazaar & Dal Baati Thali',
    destinationId: 'udaipur',
    category: 'Food & Markets',
    estimatedCostPerPerson: 280,
    durationHours: 2,
    bestTime: 'Afternoon',
    shortDescription:
      'Traditional Rajasthani thali eateries and local miniature art workshops.',
    zone: 'Old City & Pichola',
    interests: ['food', 'shopping', 'culture'],
  },
  {
    id: 'uda-saheliyon',
    name: 'Saheliyon Ki Bari Fountain Garden',
    destinationId: 'udaipur',
    category: 'Heritage',
    estimatedCostPerPerson: 20,
    durationHours: 1.5,
    bestTime: 'Morning',
    shortDescription:
      'Historic lotus-pool courtyard fed by gravity channels from Fateh Sagar.',
    zone: 'Fateh Sagar & Aravalli',
    interests: ['heritage', 'nature'],
  },
  {
    id: 'uda-fatehsagar',
    name: 'Fateh Sagar Lake Cycling Promenade',
    destinationId: 'udaipur',
    category: 'Adventure',
    estimatedCostPerPerson: 100,
    durationHours: 1.5,
    bestTime: 'Evening',
    shortDescription:
      'Breezy lakeside cycling track with affordable street-side kulhad coffee.',
    zone: 'Fateh Sagar & Aravalli',
    interests: ['adventure', 'food', 'nature'],
  },
  {
    id: 'extra-uda-jagdish',
    name: 'Jagdish Temple & Old City Lane Walk',
    destinationId: 'udaipur',
    category: 'Heritage',
    estimatedCostPerPerson: 0,
    durationHours: 1.5,
    bestTime: 'Morning',
    shortDescription:
      '1651 carved Indo-Aryan temple steps leading down to Gangaur Ghat.',
    zone: 'Old City & Pichola',
    interests: ['heritage', 'culture', 'shopping'],
  },
  {
    id: 'extra-uda-doodh',
    name: 'Doodh Talai Musical Park & Sunset Ridge',
    destinationId: 'udaipur',
    category: 'Nature & Views',
    estimatedCostPerPerson: 30,
    durationHours: 1.5,
    bestTime: 'Evening',
    shortDescription:
      'Walkable Aravalli hillock overlooking Lake Pichola and Jag Mandir.',
    zone: 'Old City & Pichola',
    interests: ['nature'],
  },
];

export function getPlacesForDestination(
  destinationId: DestinationId
): ServerCatalogPlace[] {
  return SERVER_CURATED_PLACES.filter((p) => p.destinationId === destinationId);
}

export function formatINR(amount: number): string {
  const rounded = Math.round(amount);
  const absFormatted = Math.abs(rounded).toLocaleString('en-IN');
  return rounded < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`;
}

export function formatLocalDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDateISO(baseDateISO: string, daysToAdd: number): string {
  if (!baseDateISO) return '';
  const start = new Date(`${baseDateISO}T00:00:00`);
  if (Number.isNaN(start.getTime())) return baseDateISO;
  start.setDate(start.getDate() + daysToAdd);
  return formatLocalDateISO(start);
}

export function getTripDays(departureDate: string, returnDate: string): number {
  if (!departureDate || !returnDate) return 0;
  const start = new Date(`${departureDate}T00:00:00`);
  const end = new Date(`${returnDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diffMs = end.getTime() - start.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
  return diffDays > 0 ? diffDays : 0;
}

export function buildDefaultAssumptions(
  destinationId: DestinationId,
  travellers: number,
  days: number
): BudgetAssumptions {
  const dest = SERVER_DESTINATIONS[destinationId];
  return {
    transportTotal: dest.suggestedTransportPerPerson * travellers,
    accommodationPerNightPerPerson: dest.suggestedStayPerNightPerPerson,
    foodPerDayPerPerson: dest.suggestedFoodPerDayPerPerson,
    miscTotal: dest.suggestedMiscPerDayPerPerson * days * travellers,
  };
}

export interface DeterministicBudgetMetrics {
  tripDays: number;
  nights: number;
  targetTotalBudget: number;
  fixedNonActivityExpenses: number;
  activitiesTotalCost: number;
  totalEstimatedTripCost: number;
  perPersonCost: number;
  remainingBudget: number;
  isOverBudget: boolean;
}

/**
 * Authoritative server-side INR budget math matching src/utils/budget.ts exactly.
 */
export function computeDeterministicBudgetMetrics(
  trip: Pick<TripConfig, 'departureDate' | 'returnDate' | 'travellers' | 'dailyGroupBudget'>,
  items: Pick<ItineraryItem, 'costPerPerson'>[],
  assumptions: BudgetAssumptions,
  overrideDays?: number,
  customTotalBudgetCap?: number
): DeterministicBudgetMetrics {
  const tripDays = Math.max(
    1,
    overrideDays ?? getTripDays(trip.departureDate, trip.returnDate)
  );
  const nights = Math.max(0, tripDays - 1);
  const travellers = Math.max(1, Math.round(trip.travellers));

  const targetTotalBudget =
    customTotalBudgetCap !== undefined
      ? Math.round(customTotalBudgetCap)
      : Math.round(trip.dailyGroupBudget * tripDays);

  const transportTotal = Math.round(Math.max(0, assumptions.transportTotal));
  const accommodationTotal = Math.round(
    Math.max(0, assumptions.accommodationPerNightPerPerson * nights * travellers)
  );
  const foodTotal = Math.round(
    Math.max(0, assumptions.foodPerDayPerPerson * tripDays * travellers)
  );
  const miscTotal = Math.round(Math.max(0, assumptions.miscTotal));

  const fixedNonActivityExpenses =
    transportTotal + accommodationTotal + foodTotal + miscTotal;

  const activitiesTotalCost = Math.round(
    items.reduce(
      (sum, item) => sum + Math.max(0, Math.round(item.costPerPerson)) * travellers,
      0
    )
  );

  const totalEstimatedTripCost = fixedNonActivityExpenses + activitiesTotalCost;
  const remainingBudget = targetTotalBudget - totalEstimatedTripCost;
  const perPersonCost = Math.round(totalEstimatedTripCost / travellers);

  return {
    tripDays,
    nights,
    targetTotalBudget,
    fixedNonActivityExpenses,
    activitiesTotalCost,
    totalEstimatedTripCost,
    perPersonCost,
    remainingBudget,
    isOverBudget: remainingBudget < 0,
  };
}
