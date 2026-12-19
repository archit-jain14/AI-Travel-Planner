export type PageId = 'dashboard' | 'setup' | 'explore' | 'itinerary' | 'budget';

export type DestinationId = 'jaipur' | 'rishikesh' | 'goa' | 'manali' | 'udaipur';

export type PlaceCategory =
  | 'Heritage'
  | 'Adventure'
  | 'Food & Markets'
  | 'Nature & Views'
  | 'Culture';

export type TravelInterest =
  | 'adventure'
  | 'heritage'
  | 'food'
  | 'nature'
  | 'shopping'
  | 'culture';

export type SvgMotif =
  | 'fort'
  | 'bridge'
  | 'beach'
  | 'mountain'
  | 'lake'
  | 'bazaar'
  | 'stepwell'
  | 'waterfall'
  | 'cafe';

export interface DestinationInfo {
  id: DestinationId;
  name: string;
  state: string;
  tagline: string;
  heroImage: string;
  bestSeason: string;
  avgDailyBudgetPerPerson: number;
  suggestedTransportPerPerson: number;
  suggestedStayPerNightPerPerson: number;
  suggestedFoodPerDayPerPerson: number;
  suggestedMiscPerDayPerPerson: number;
  studentTip: string;
}

export interface Place {
  id: string;
  name: string;
  destinationId: DestinationId;
  category: PlaceCategory;
  estimatedCostPerPerson: number;
  durationHours: number;
  bestTime: 'Morning' | 'Afternoon' | 'Evening';
  shortDescription: string;
  imageUrl: string;
  svgMotif: SvgMotif;
  studentDiscountNote?: string;
  zone?: string;
  interests?: TravelInterest[];
}

export interface ItineraryItem {
  id: string;
  placeId?: string;
  name: string;
  destinationId: DestinationId;
  category: PlaceCategory;
  day: number;
  sequence: number;
  timeSlot: string;
  durationHours: number;
  costPerPerson: number;
  notes: string;
  recommendationReason?: string;
}

export interface TripConfig {
  id: string;
  title: string;
  destinationId: DestinationId;
  departureDate: string;
  returnDate: string;
  travellers: number;
  dailyGroupBudget: number;
  interests: TravelInterest[];
  createdAt: string;
}

export interface BudgetAssumptions {
  transportTotal: number;
  accommodationPerNightPerPerson: number;
  foodPerDayPerPerson: number;
  miscTotal: number;
}

export interface CategoryBreakdownItem {
  key: 'transport' | 'accommodation' | 'food' | 'activities' | 'misc';
  label: string;
  amount: number;
  perPerson: number;
  percentage: number;
  color: string;
  detail: string;
}

export interface DailyExpensePoint {
  day: number;
  dateLabel: string;
  activitiesCost: number;
  stayAndFoodCost: number;
  totalDayCost: number;
  budgetCap: number;
  isOverBudget: boolean;
}

export interface BudgetSummaryMetrics {
  tripDays: number;
  nights: number;
  totalTripBudget: number;
  totalEstimatedExpenses: number;
  remainingBudget: number;
  utilizationPercent: number;
  perPersonTotal: number;
  perPersonPerDay: number;
  isOverBudget: boolean;
  categories: CategoryBreakdownItem[];
  dailyExpenses: DailyExpensePoint[];
}

export interface AISuggestion {
  id: string;
  title: string;
  rationale: string;
  impactLabel: string;
  actionType: 'add_place' | 'swap_budget' | 'fill_day';
  targetDay: number;
  place?: Place;
  replaceItemId?: string;
  estimatedSavings?: number;
}

export interface AIGeneratedPlanResult {
  planId: string;
  destinationId: DestinationId;
  tripDays: number;
  travellers: number;
  targetTotalBudget: number;
  items: ItineraryItem[];
  activitiesTotalCost: number;
  totalEstimatedTripCost: number;
  perPersonCost: number;
  remainingBudget: number;
  isOverBudget: boolean;
  summaryText: string;
  warnings: string[];
  tripOverride?: Partial<Pick<TripConfig, 'destinationId' | 'dailyGroupBudget' | 'returnDate' | 'title'>>;
  engineSource?: 'gemini-backend' | 'demo-rule-based';
  modelUsed?: string;
  fallbackReason?: string;
  operation?: 'generate' | 'optimize' | 'modify-day' | 'chat';
}

export interface AIChatHistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

export type AIChatProposedAction =
  | {
      type: 'generate';
      label: string;
      summary: string;
      affectedDays?: number[];
      request: AIGenerationRequest;
    }
  | {
      type: 'optimize';
      label: string;
      summary: string;
      affectedDays?: number[];
      request: AIOptimisationRequest;
    }
  | {
      type: 'modify-day';
      label: string;
      summary: string;
      affectedDay: number;
      request: AIModifyDayRequest;
    };

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  planPreview?: AIGeneratedPlanResult;
  suggestedPlaces?: Place[];
  proposedAction?: AIChatProposedAction;
  engineSource?: 'gemini-backend' | 'demo-rule-based';
  modelUsed?: string;
  fallbackReason?: string;
  errorMessage?: string;
}

export interface AIGenerationRequest {
  trip: TripConfig;
  assumptions: BudgetAssumptions;
  variantSeed?: number;
  customTotalBudgetCap?: number;
  overrideDays?: number;
  overrideDestinationId?: DestinationId;
  focusInterest?: TravelInterest;
  maxStopsPerDay?: number;
}

export interface AIOptimisationRequest {
  trip: TripConfig;
  currentItinerary: ItineraryItem[];
  assumptions: BudgetAssumptions;
  targetTotalBudgetCap?: number;
  aggressive?: boolean;
}

export interface AIModifyDayRequest {
  trip: TripConfig;
  currentItinerary: ItineraryItem[];
  assumptions: BudgetAssumptions;
  targetDay: number;
  mode: 'lighten' | 'replan';
  instruction?: string;
}

export interface AIChatRequest {
  message: string;
  trip: TripConfig;
  currentItinerary: ItineraryItem[];
  assumptions: BudgetAssumptions;
  history?: AIChatHistoryEntry[];
}

export interface AIChatResponse {
  reply: string;
  planPreview?: AIGeneratedPlanResult;
  suggestedPlaces?: Place[];
  suggestedPlaceIds?: string[];
  proposedAction?: AIChatProposedAction;
  engineSource?: 'gemini-backend' | 'demo-rule-based';
  modelUsed?: string;
  fallbackReason?: string;
}

export interface AIPlannerProvider {
  readonly mode: 'demo-rule-based' | 'gemini-backend';
  readonly engineLabel: string;
  generateItinerary(req: AIGenerationRequest): Promise<AIGeneratedPlanResult>;
  optimiseForBudget(req: AIOptimisationRequest): Promise<AIGeneratedPlanResult>;
  modifyDay(req: AIModifyDayRequest): Promise<AIGeneratedPlanResult>;
  processChatCommand(req: AIChatRequest): Promise<AIChatResponse>;
}

export interface SavedTripRecord {
  config: TripConfig;
  itinerary: ItineraryItem[];
  assumptions: BudgetAssumptions;
  isDemo?: boolean;
}

export type TripActivityType =
  | 'trip_created'
  | 'trip_updated'
  | 'trip_deleted'
  | 'itinerary_updated'
  | 'place_added'
  | 'budget_modified';

export interface TripActivityEvent {
  id: string;
  type: TripActivityType;
  title: string;
  detail: string;
  tripTitle: string;
  timestampLabel: string;
  isDemo?: boolean;
}

export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface DestinationLocationRecord extends GeoCoordinates {
  destinationId: DestinationId;
  name: string;
  defaultZoom: number;
}

export interface PlaceLocationRecord extends GeoCoordinates {
  placeId: string;
  name: string;
  destinationId: DestinationId;
}

export interface ExplorerAttraction {
  id: string;
  name: string;
  locationLabel: string;
  category: PlaceCategory;
  shortDescription: string;
  imageUrl: string | null;
  sourceUrl: string | null;
  attribution: string;
  estimatedCostPerPerson: number | null;
  durationHours: number | null;
  bestTime: 'Morning' | 'Afternoon' | 'Evening';
  sourceType: 'wikipedia' | 'curated';
  svgMotif?: SvgMotif;
  studentDiscountNote?: string;
  curatedDestinationId?: DestinationId;
}

export interface ExplorerDestinationOverview {
  name: string;
  locationLabel: string;
  summary: string;
  imageUrl: string | null;
  sourceUrl: string | null;
  attribution: string;
}

export interface ExplorerDestinationResult {
  available: boolean;
  source: 'wikipedia' | 'cache' | 'curated-fallback' | 'unavailable';
  query: string;
  cached: boolean;
  destination: ExplorerDestinationOverview | null;
  attractions: ExplorerAttraction[];
  warning?: string;
}

export type WeatherConditionCategory =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'thunderstorm';

export interface WeatherConditionInfo {
  code: number;
  label: string;
  category: WeatherConditionCategory;
  isRainRisk: boolean;
  warningLabel?: string;
}

export interface CurrentWeatherSnapshot {
  time: string;
  temperatureC: number;
  feelsLikeC: number | null;
  humidityPercent: number | null;
  windSpeedKmh: number | null;
  precipitationMm: number | null;
  weatherCode: number;
  condition: WeatherConditionInfo;
  isDay: boolean | null;
}

export interface DailyWeatherForecast {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  weatherCode: number;
  condition: WeatherConditionInfo;
  rainProbabilityPercent: number | null;
  precipitationMm: number | null;
}

export interface DestinationWeatherResult {
  available: boolean;
  source: 'open-meteo' | 'cache' | 'unavailable';
  destinationId: DestinationId;
  destinationName: string;
  timezone: string | null;
  timezoneAbbreviation: string | null;
  fetchedAt: string;
  current: CurrentWeatherSnapshot | null;
  daily: DailyWeatherForecast[];
  warning?: string;
}

export interface TripDayWeatherMatch {
  day: number;
  date: string;
  inForecastWindow: boolean;
  forecast: DailyWeatherForecast | null;
  rainAdvisory: string | null;
}

export type ExpenseSplitCategory =
  | 'transport'
  | 'accommodation'
  | 'food'
  | 'activities'
  | 'shopping'
  | 'misc';

export interface TripExpenseInput {
  title: string;
  amountInr: number;
  date: string;
  category: ExpenseSplitCategory;
  paidBy: string;
  participants: string[];
  notes?: string;
}

export interface TripExpenseRecord extends TripExpenseInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface TripExpenseState {
  travellers: string[];
  expenses: TripExpenseRecord[];
  corruptedRecovered?: boolean;
}

export interface ExpenseShareAllocation {
  participant: string;
  sharePaise: number;
  shareInr: number;
}

export interface TravellerBalanceSummary {
  name: string;
  totalPaidPaise: number;
  totalPaidInr: number;
  totalSharePaise: number;
  totalShareInr: number;
  netBalancePaise: number;
  netBalanceInr: number;
}

export interface ExpenseSettlementTransfer {
  from: string;
  to: string;
  amountPaise: number;
  amountInr: number;
}

export interface ExpenseCategoryTotal {
  category: ExpenseSplitCategory;
  label: string;
  amountPaise: number;
  amountInr: number;
  count: number;
  percentage: number;
}

export interface ExpenseSplitSummary {
  totalExpensesPaise: number;
  totalExpensesInr: number;
  expenseCount: number;
  categoryTotals: ExpenseCategoryTotal[];
  travellerBalances: TravellerBalanceSummary[];
  settlements: ExpenseSettlementTransfer[];
  exactBalanceZero: boolean;
}

export interface TripShareResult {
  ok: boolean;
  method: 'web-share' | 'clipboard' | 'cancelled' | 'failed';
  message: string;
  summaryText?: string;
}
