import type {
  AIChatHistoryEntry,
  AIChatProposedAction,
  AIChatRequest,
  AIChatResponse,
  AIGeneratedPlanResult,
  AIGenerationRequest,
  AIModifyDayRequest,
  AIOptimisationRequest,
  BudgetAssumptions,
  DestinationId,
  ItineraryItem,
  PlaceCategory,
  TravelInterest,
  TripConfig,
} from '../src/types/trip.ts';
import {
  SERVER_DESTINATIONS,
  VALID_CATEGORIES,
  VALID_DESTINATIONS,
  VALID_INTERESTS,
  addDaysToDateISO,
  buildDefaultAssumptions,
  computeDeterministicBudgetMetrics,
  formatINR,
  getPlacesForDestination,
  getTripDays,
} from './travelCatalog.ts';

export class RequestValidationError extends Error {
  public readonly status = 400;
  public readonly code = 'VALIDATION_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'RequestValidationError';
  }
}

export class MalformedAIOutputError extends Error {
  public readonly status = 502;
  public readonly code = 'MALFORMED_AI_OUTPUT';

  constructor(message: string) {
    super(message);
    this.name = 'MalformedAIOutputError';
  }
}

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_FIRESTORE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asDestinationId(value: unknown, fieldName: string): DestinationId {
  if (
    typeof value === 'string' &&
    VALID_DESTINATIONS.includes(value as DestinationId)
  ) {
    return value as DestinationId;
  }
  throw new RequestValidationError(
    `${fieldName} must be one of: ${VALID_DESTINATIONS.join(', ')}.`
  );
}

function asFiniteNumber(
  value: unknown,
  fieldName: string,
  min: number,
  max: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RequestValidationError(`${fieldName} must be a valid number.`);
  }
  if (value < min || value > max) {
    throw new RequestValidationError(
      `${fieldName} must be between ${min} and ${max}.`
    );
  }
  return value;
}

function asDateStr(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !VALID_DATE_RE.test(value)) {
    throw new RequestValidationError(`${fieldName} must be in YYYY-MM-DD format.`);
  }
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    throw new RequestValidationError(`${fieldName} is not a valid calendar date.`);
  }
  return value;
}

function validateTripConfig(raw: unknown): TripConfig {
  if (!isPlainObject(raw)) {
    throw new RequestValidationError('trip must be an object.');
  }

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 128)
      : 'trip-active';

  const title =
    typeof raw.title === 'string' && raw.title.trim().length >= 1
      ? raw.title.trim().slice(0, 120)
      : 'Group Trip';

  const destinationId = asDestinationId(raw.destinationId, 'trip.destinationId');
  const departureDate = asDateStr(raw.departureDate, 'trip.departureDate');
  const returnDate = asDateStr(raw.returnDate, 'trip.returnDate');

  if (returnDate < departureDate) {
    throw new RequestValidationError(
      'trip.returnDate must be on or after trip.departureDate.'
    );
  }

  const tripDays = getTripDays(departureDate, returnDate);
  if (tripDays < 1 || tripDays > 14) {
    throw new RequestValidationError('Trip duration must be between 1 and 14 days.');
  }

  const travellers = Math.round(
    asFiniteNumber(raw.travellers, 'trip.travellers', 1, 20)
  );
  const dailyGroupBudget = Math.round(
    asFiniteNumber(raw.dailyGroupBudget, 'trip.dailyGroupBudget', 500, 1_000_000)
  );

  if (!Array.isArray(raw.interests) || raw.interests.length > 6) {
    throw new RequestValidationError(
      'trip.interests must be an array of at most 6 interests.'
    );
  }

  const interests: TravelInterest[] = [];
  for (const entry of raw.interests) {
    if (
      typeof entry !== 'string' ||
      !VALID_INTERESTS.includes(entry as TravelInterest)
    ) {
      throw new RequestValidationError(
        `Invalid interest in trip.interests. Allowed: ${VALID_INTERESTS.join(', ')}.`
      );
    }
    if (!interests.includes(entry as TravelInterest)) {
      interests.push(entry as TravelInterest);
    }
  }

  const createdAt =
    typeof raw.createdAt === 'string' && raw.createdAt.trim()
      ? raw.createdAt.trim().slice(0, 32)
      : departureDate;

  return {
    id,
    title,
    destinationId,
    departureDate,
    returnDate,
    travellers,
    dailyGroupBudget,
    interests,
    createdAt,
  };
}

function validateAssumptions(raw: unknown): BudgetAssumptions {
  if (!isPlainObject(raw)) {
    throw new RequestValidationError('assumptions must be an object.');
  }

  return {
    transportTotal: Math.round(
      asFiniteNumber(raw.transportTotal, 'assumptions.transportTotal', 0, 10_000_000)
    ),
    accommodationPerNightPerPerson: Math.round(
      asFiniteNumber(
        raw.accommodationPerNightPerPerson,
        'assumptions.accommodationPerNightPerPerson',
        0,
        1_000_000
      )
    ),
    foodPerDayPerPerson: Math.round(
      asFiniteNumber(
        raw.foodPerDayPerPerson,
        'assumptions.foodPerDayPerPerson',
        0,
        1_000_000
      )
    ),
    miscTotal: Math.round(
      asFiniteNumber(raw.miscTotal, 'assumptions.miscTotal', 0, 10_000_000)
    ),
  };
}

export function validateGenerationRequest(body: unknown): AIGenerationRequest {
  if (!isPlainObject(body)) {
    throw new RequestValidationError('Request payload must be a JSON object.');
  }

  const trip = validateTripConfig(body.trip);
  const assumptions = validateAssumptions(body.assumptions);

  const result: AIGenerationRequest = {
    trip,
    assumptions,
  };

  if (body.variantSeed !== undefined) {
    result.variantSeed = Math.round(
      asFiniteNumber(body.variantSeed, 'variantSeed', 0, 10_000)
    );
  }

  if (body.customTotalBudgetCap !== undefined) {
    result.customTotalBudgetCap = Math.round(
      asFiniteNumber(
        body.customTotalBudgetCap,
        'customTotalBudgetCap',
        500,
        14_000_000
      )
    );
  }

  if (body.overrideDays !== undefined) {
    result.overrideDays = Math.round(
      asFiniteNumber(body.overrideDays, 'overrideDays', 1, 14)
    );
  }

  if (body.overrideDestinationId !== undefined) {
    result.overrideDestinationId = asDestinationId(
      body.overrideDestinationId,
      'overrideDestinationId'
    );
  }

  if (body.focusInterest !== undefined) {
    if (
      typeof body.focusInterest !== 'string' ||
      !VALID_INTERESTS.includes(body.focusInterest as TravelInterest)
    ) {
      throw new RequestValidationError(
        `focusInterest must be one of: ${VALID_INTERESTS.join(', ')}.`
      );
    }
    result.focusInterest = body.focusInterest as TravelInterest;
  }

  if (body.maxStopsPerDay !== undefined) {
    result.maxStopsPerDay = Math.round(
      asFiniteNumber(body.maxStopsPerDay, 'maxStopsPerDay', 1, 6)
    );
  }

  return result;
}

function normalizeCategory(rawCategory: unknown): PlaceCategory {
  if (
    typeof rawCategory === 'string' &&
    VALID_CATEGORIES.includes(rawCategory as PlaceCategory)
  ) {
    return rawCategory as PlaceCategory;
  }
  if (typeof rawCategory === 'string') {
    const lower = rawCategory.trim().toLowerCase();
    if (lower.includes('heritage') || lower.includes('fort') || lower.includes('history')) {
      return 'Heritage';
    }
    if (lower.includes('advent') || lower.includes('trek') || lower.includes('sport')) {
      return 'Adventure';
    }
    if (lower.includes('food') || lower.includes('market') || lower.includes('shop') || lower.includes('cafe')) {
      return 'Food & Markets';
    }
    if (lower.includes('nature') || lower.includes('view') || lower.includes('lake') || lower.includes('beach')) {
      return 'Nature & Views';
    }
  }
  return 'Culture';
}

function sanitizeTimeSlot(raw: unknown): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (cleaned.length >= 1) {
      return cleaned;
    }
  }
  return '10:00 AM';
}

function periodWeight(slot: string): number {
  const upper = slot.toUpperCase();
  if (upper.includes('AM')) return 0;
  const hour = parseInt(slot.split(':')[0] || '12', 10);
  if (upper.includes('PM') && (hour === 12 || hour < 5)) return 1;
  return 2;
}

function normalizeDurationHours(raw: unknown, fallback = 2): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const rounded = Math.round(raw * 2) / 2;
    return Math.min(16, Math.max(0.5, rounded));
  }
  return Math.min(16, Math.max(0.5, fallback));
}

function normalizeCostPerPerson(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.min(1_000_000, Math.max(0, Math.round(raw)));
  }
  return Math.min(1_000_000, Math.max(0, Math.round(fallback)));
}

export interface RawGeminiPlanPayload {
  items?: unknown;
  summaryHighlights?: unknown;
  planningWarnings?: unknown;
}

/**
 * Validates raw Gemini JSON output, coerces every field to strict firestore.rules
 * invariants, deduplicates stops, and recalculates all INR budgets deterministically.
 */
export function sanitizeAndComputeGeneratedPlan(
  rawPayload: unknown,
  req: AIGenerationRequest,
  modelUsed: string
): AIGeneratedPlanResult {
  if (!isPlainObject(rawPayload) || !Array.isArray(rawPayload.items)) {
    throw new MalformedAIOutputError(
      'AI response did not include a valid items array.'
    );
  }

  const destinationId = req.overrideDestinationId ?? req.trip.destinationId;
  const destInfo = SERVER_DESTINATIONS[destinationId];
  const tripDays = Math.max(
    1,
    Math.min(
      14,
      req.overrideDays ?? getTripDays(req.trip.departureDate, req.trip.returnDate)
    )
  );
  const travellers = Math.max(1, Math.min(20, req.trip.travellers));
  const effectiveAssumptions =
    req.overrideDestinationId || req.overrideDays
      ? buildDefaultAssumptions(destinationId, travellers, tripDays)
      : req.assumptions;

  const targetTotalBudget =
    req.customTotalBudgetCap !== undefined
      ? Math.max(500 * tripDays, Math.round(req.customTotalBudgetCap))
      : Math.round(req.trip.dailyGroupBudget * tripDays);

  const catalogPool = getPlacesForDestination(destinationId);
  const catalogById = new Map(catalogPool.map((p) => [p.id, p]));
  const catalogByName = new Map(
    catalogPool.map((p) => [p.name.trim().toLowerCase(), p])
  );

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const unsortItems: ItineraryItem[] = [];
  const timestamp = Date.now();

  for (const rawEntry of rawPayload.items.slice(0, 60)) {
    if (!isPlainObject(rawEntry)) continue;

    const rawPlaceId =
      typeof rawEntry.placeId === 'string' ? rawEntry.placeId.trim() : '';
    const rawName =
      typeof rawEntry.name === 'string'
        ? rawEntry.name.trim().replace(/\s+/g, ' ').slice(0, 140)
        : '';

    const matchedPlace =
      (rawPlaceId && catalogById.get(rawPlaceId)) ||
      (rawName && catalogByName.get(rawName.toLowerCase())) ||
      undefined;

    const finalName = (rawName || matchedPlace?.name || '').trim().slice(0, 140);
    if (!finalName) continue;

    const normName = finalName.toLowerCase();
    const safePlaceId =
      matchedPlace?.id ||
      (VALID_FIRESTORE_ID_RE.test(rawPlaceId) && catalogById.has(rawPlaceId)
        ? rawPlaceId
        : undefined);

    if (safePlaceId && seenIds.has(safePlaceId)) continue;
    if (seenNames.has(normName)) continue;

    const rawDay =
      typeof rawEntry.day === 'number' && Number.isFinite(rawEntry.day)
        ? Math.round(rawEntry.day)
        : 1;
    const day = Math.min(tripDays, Math.max(1, rawDay));

    const category = matchedPlace
      ? matchedPlace.category
      : normalizeCategory(rawEntry.category);

    const timeSlot = sanitizeTimeSlot(rawEntry.timeSlot);
    const durationHours = normalizeDurationHours(
      rawEntry.durationHours,
      matchedPlace?.durationHours ?? 2
    );
    const costPerPerson = normalizeCostPerPerson(
      rawEntry.costPerPerson,
      matchedPlace?.estimatedCostPerPerson ?? 0
    );

    const rawNotes =
      typeof rawEntry.notes === 'string' ? rawEntry.notes.trim() : '';
    const notes = (
      rawNotes ||
      matchedPlace?.studentDiscountNote ||
      matchedPlace?.shortDescription ||
      `Curated ${category.toLowerCase()} stop in ${destInfo.name}.`
    ).slice(0, 500);

    const rawReason =
      typeof rawEntry.recommendationReason === 'string'
        ? rawEntry.recommendationReason.trim()
        : '';
    const recommendationReason = rawReason
      ? rawReason.slice(0, 400)
      : `Selected by Gemini for ${destInfo.name} (${category})`;

    if (safePlaceId) seenIds.add(safePlaceId);
    seenNames.add(normName);

    unsortItems.push({
      id: `gem-${destinationId}-d${day}-${timestamp}-${unsortItems.length}`,
      ...(safePlaceId ? { placeId: safePlaceId } : {}),
      name: finalName,
      destinationId,
      category,
      day,
      sequence: unsortItems.length + 1,
      timeSlot,
      durationHours,
      costPerPerson,
      notes,
      recommendationReason,
    });
  }

  if (unsortItems.length === 0) {
    throw new MalformedAIOutputError(
      'AI response produced no valid itinerary items after validation.'
    );
  }

  // Group by day, sort chronologically, and assign sequential 1..N per day (<= 100)
  const byDay = new Map<number, ItineraryItem[]>();
  for (const item of unsortItems) {
    const list = byDay.get(item.day) || [];
    list.push(item);
    byDay.set(item.day, list);
  }

  const normalizedItems: ItineraryItem[] = [];
  for (const day of Array.from(byDay.keys()).sort((a, b) => a - b)) {
    const sorted = (byDay.get(day) || []).sort(
      (a, b) => periodWeight(a.timeSlot) - periodWeight(b.timeSlot) || a.sequence - b.sequence
    );
    sorted.slice(0, 10).forEach((item, idx) => {
      normalizedItems.push({
        ...item,
        sequence: idx + 1,
      });
    });
  }

  // Recalculate all INR budget figures deterministically (never trust LLM math)
  const metrics = computeDeterministicBudgetMetrics(
    req.trip,
    normalizedItems,
    effectiveAssumptions,
    tripDays,
    targetTotalBudget
  );

  const warnings: string[] = [];
  if (metrics.isOverBudget) {
    warnings.push(
      `Estimated trip cost (${formatINR(metrics.totalEstimatedTripCost)}) exceeds target budget (${formatINR(targetTotalBudget)}) by ${formatINR(Math.abs(metrics.remainingBudget))}. Fixed stay, transit & food account for ${formatINR(metrics.fixedNonActivityExpenses)}.`
    );
  }
  if (req.trip.interests.length === 0) {
    warnings.push(
      'No specific interests selected — generated a balanced mix of heritage, food, nature, and culture stops.'
    );
  }

  if (Array.isArray(rawPayload.planningWarnings)) {
    for (const w of rawPayload.planningWarnings.slice(0, 2)) {
      if (typeof w === 'string' && w.trim() && !warnings.includes(w.trim())) {
        warnings.push(w.trim().slice(0, 220));
      }
    }
  }

  const aiHighlight =
    typeof rawPayload.summaryHighlights === 'string' &&
    rawPayload.summaryHighlights.trim()
      ? ` ${rawPayload.summaryHighlights.trim().slice(0, 160)}`
      : '';

  const summaryText = `Gemini planned ${normalizedItems.length} ${
    normalizedItems.length === 1 ? 'stop' : 'stops'
  } across ${tripDays} ${tripDays === 1 ? 'day' : 'days'} in ${destInfo.name} (${formatINR(
    metrics.activitiesTotalCost
  )} activities · ${formatINR(metrics.perPersonCost)}/person total).${aiHighlight}`;

  const tripOverride =
    req.overrideDestinationId ||
    req.overrideDays ||
    req.customTotalBudgetCap !== undefined
      ? {
          destinationId,
          title: `${destInfo.name} AI Student Plan`,
          dailyGroupBudget: Math.min(
            1_000_000,
            Math.max(500, Math.round(targetTotalBudget / tripDays))
          ),
          returnDate: addDaysToDateISO(req.trip.departureDate, tripDays),
        }
      : undefined;

  return {
    planId: `gem-plan-${timestamp}`,
    destinationId,
    tripDays,
    travellers,
    targetTotalBudget,
    items: normalizedItems,
    activitiesTotalCost: metrics.activitiesTotalCost,
    totalEstimatedTripCost: metrics.totalEstimatedTripCost,
    perPersonCost: metrics.perPersonCost,
    remainingBudget: metrics.remainingBudget,
    isOverBudget: metrics.isOverBudget,
    summaryText,
    warnings,
    ...(tripOverride ? { tripOverride } : {}),
    engineSource: 'gemini-backend',
    modelUsed,
    operation: 'generate',
  };
}

function validateItineraryItemInput(raw: unknown, index: number): ItineraryItem {
  if (!isPlainObject(raw)) {
    throw new RequestValidationError(
      `currentItinerary[${index}] must be an object.`
    );
  }

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 128)
      : `item-${index}`;
  const placeId =
    typeof raw.placeId === 'string' && raw.placeId.trim()
      ? raw.placeId.trim().slice(0, 128)
      : undefined;

  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new RequestValidationError(
      `currentItinerary[${index}].name must be a non-empty string.`
    );
  }
  const name = raw.name.trim().slice(0, 140);
  const destinationId = asDestinationId(
    raw.destinationId,
    `currentItinerary[${index}].destinationId`
  );

  if (
    typeof raw.category !== 'string' ||
    !VALID_CATEGORIES.includes(raw.category as PlaceCategory)
  ) {
    throw new RequestValidationError(
      `currentItinerary[${index}].category must be one of: ${VALID_CATEGORIES.join(', ')}.`
    );
  }

  const day = Math.round(
    asFiniteNumber(raw.day, `currentItinerary[${index}].day`, 1, 14)
  );
  const sequence =
    raw.sequence !== undefined
      ? Math.round(
          asFiniteNumber(raw.sequence, `currentItinerary[${index}].sequence`, 1, 100)
        )
      : index + 1;

  const timeSlot = sanitizeTimeSlot(raw.timeSlot);
  const durationHours = asFiniteNumber(
    raw.durationHours,
    `currentItinerary[${index}].durationHours`,
    0.5,
    16
  );
  const costPerPerson = Math.round(
    asFiniteNumber(
      raw.costPerPerson,
      `currentItinerary[${index}].costPerPerson`,
      0,
      1_000_000
    )
  );

  const notes =
    typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 500) : '';
  const recommendationReason =
    typeof raw.recommendationReason === 'string' && raw.recommendationReason.trim()
      ? raw.recommendationReason.trim().slice(0, 400)
      : undefined;

  return {
    id,
    ...(placeId ? { placeId } : {}),
    name,
    destinationId,
    category: raw.category as PlaceCategory,
    day,
    sequence,
    timeSlot,
    durationHours,
    costPerPerson,
    notes,
    ...(recommendationReason ? { recommendationReason } : {}),
  };
}

export function validateOptimisationRequest(body: unknown): AIOptimisationRequest {
  if (!isPlainObject(body)) {
    throw new RequestValidationError('Request payload must be a JSON object.');
  }

  const trip = validateTripConfig(body.trip);
  const assumptions = validateAssumptions(body.assumptions);

  if (!Array.isArray(body.currentItinerary)) {
    throw new RequestValidationError('currentItinerary must be an array.');
  }
  if (body.currentItinerary.length > 60) {
    throw new RequestValidationError(
      'currentItinerary cannot exceed 60 items.'
    );
  }

  const currentItinerary = body.currentItinerary.map((item, idx) =>
    validateItineraryItemInput(item, idx)
  );

  const result: AIOptimisationRequest = {
    trip,
    currentItinerary,
    assumptions,
  };

  if (body.targetTotalBudgetCap !== undefined) {
    result.targetTotalBudgetCap = Math.round(
      asFiniteNumber(
        body.targetTotalBudgetCap,
        'targetTotalBudgetCap',
        500,
        14_000_000
      )
    );
  }

  if (body.aggressive !== undefined) {
    if (typeof body.aggressive !== 'boolean') {
      throw new RequestValidationError('aggressive must be a boolean.');
    }
    result.aggressive = body.aggressive;
  }

  return result;
}

export function buildEmptyItineraryOptimisationResult(
  req: AIOptimisationRequest,
  modelUsed: string
): AIGeneratedPlanResult {
  const tripDays = Math.max(
    1,
    Math.min(14, getTripDays(req.trip.departureDate, req.trip.returnDate))
  );
  const travellers = Math.max(1, Math.min(20, req.trip.travellers));
  const targetTotalBudget =
    req.targetTotalBudgetCap !== undefined
      ? Math.round(req.targetTotalBudgetCap)
      : Math.round(req.trip.dailyGroupBudget * tripDays);

  const metrics = computeDeterministicBudgetMetrics(
    req.trip,
    [],
    req.assumptions,
    tripDays,
    targetTotalBudget
  );

  const warnings: string[] = [];
  if (metrics.isOverBudget) {
    warnings.push(
      `Your target budget (${formatINR(targetTotalBudget)}) is unrealistic under current fixed stay, food, and transport assumptions (${formatINR(metrics.fixedNonActivityExpenses)} fixed alone — ${formatINR(Math.abs(metrics.remainingBudget))} over budget even with ₹0 activities). Adjust stay or food rates in Budget Summary.`
    );
  }

  return {
    planId: `opt-plan-${Date.now()}`,
    destinationId: req.trip.destinationId,
    tripDays,
    travellers,
    targetTotalBudget,
    items: [],
    activitiesTotalCost: 0,
    totalEstimatedTripCost: metrics.totalEstimatedTripCost,
    perPersonCost: metrics.perPersonCost,
    remainingBudget: metrics.remainingBudget,
    isOverBudget: metrics.isOverBudget,
    summaryText:
      'Your itinerary currently has 0 stops. Click Generate AI Itinerary to build a budget-fitted schedule.',
    warnings,
    engineSource: 'gemini-backend',
    modelUsed,
    operation: 'optimize',
  };
}

/**
 * Validates Gemini budget-optimization JSON output against curated places & original
 * itinerary items (preventing invented places or fake price cuts), enforces
 * firestore.rules constraints, and recalculates all INR budgets deterministically.
 */
export function sanitizeAndComputeOptimisedPlan(
  rawPayload: unknown,
  req: AIOptimisationRequest,
  modelUsed: string
): AIGeneratedPlanResult {
  if (req.currentItinerary.length === 0) {
    return buildEmptyItineraryOptimisationResult(req, modelUsed);
  }

  if (!isPlainObject(rawPayload) || !Array.isArray(rawPayload.items)) {
    throw new MalformedAIOutputError(
      'AI optimization response did not include a valid items array.'
    );
  }

  const destinationId = req.trip.destinationId;
  const destInfo = SERVER_DESTINATIONS[destinationId];
  const tripDays = Math.max(
    1,
    Math.min(14, getTripDays(req.trip.departureDate, req.trip.returnDate))
  );
  const travellers = Math.max(1, Math.min(20, req.trip.travellers));
  const targetTotalBudget =
    req.targetTotalBudgetCap !== undefined
      ? Math.round(req.targetTotalBudgetCap)
      : Math.round(req.trip.dailyGroupBudget * tripDays);

  const catalogPool = getPlacesForDestination(destinationId);
  const catalogById = new Map(catalogPool.map((p) => [p.id, p]));
  const catalogByName = new Map(
    catalogPool.map((p) => [p.name.trim().toLowerCase(), p])
  );

  const origByPlaceId = new Map<string, ItineraryItem>();
  const origByName = new Map<string, ItineraryItem>();
  for (const item of req.currentItinerary) {
    if (item.placeId) origByPlaceId.set(item.placeId, item);
    origByName.set(item.name.trim().toLowerCase(), item);
  }

  const seenPlaceIds = new Set<string>();
  const seenNames = new Set<string>();
  const unsortedItems: ItineraryItem[] = [];
  const timestamp = Date.now();

  for (const rawEntry of rawPayload.items.slice(0, 60)) {
    if (!isPlainObject(rawEntry)) continue;

    const rawPlaceId =
      typeof rawEntry.placeId === 'string' ? rawEntry.placeId.trim() : '';
    const rawName =
      typeof rawEntry.name === 'string'
        ? rawEntry.name.trim().replace(/\s+/g, ' ').slice(0, 140)
        : '';

    const matchedCatalog =
      (rawPlaceId && catalogById.get(rawPlaceId)) ||
      (rawName && catalogByName.get(rawName.toLowerCase())) ||
      undefined;

    const matchedOrig =
      (rawPlaceId && origByPlaceId.get(rawPlaceId)) ||
      (rawName && origByName.get(rawName.toLowerCase())) ||
      undefined;

    // Grounding check: refuse invented places/prices not in curated catalog or original itinerary
    if (!matchedCatalog && !matchedOrig) {
      continue;
    }

    const finalName = (matchedCatalog?.name || matchedOrig?.name || rawName)
      .trim()
      .slice(0, 140);
    if (!finalName) continue;

    const normName = finalName.toLowerCase();
    const safePlaceId =
      matchedCatalog?.id ||
      (matchedOrig?.placeId && VALID_FIRESTORE_ID_RE.test(matchedOrig.placeId)
        ? matchedOrig.placeId
        : undefined);

    if (safePlaceId && seenPlaceIds.has(safePlaceId)) continue;
    if (seenNames.has(normName)) continue;

    const rawDay =
      typeof rawEntry.day === 'number' && Number.isFinite(rawEntry.day)
        ? Math.round(rawEntry.day)
        : matchedOrig?.day ?? 1;
    const day = Math.min(tripDays, Math.max(1, rawDay));

    const category = matchedCatalog
      ? matchedCatalog.category
      : matchedOrig
        ? matchedOrig.category
        : normalizeCategory(rawEntry.category);

    const timeSlot = sanitizeTimeSlot(rawEntry.timeSlot || matchedOrig?.timeSlot);

    // Authoritative cost & duration: never let Gemini slash real prices of known items
    const durationHours = normalizeDurationHours(
      matchedCatalog?.durationHours ?? matchedOrig?.durationHours ?? rawEntry.durationHours
    );
    const costPerPerson = normalizeCostPerPerson(
      matchedCatalog
        ? matchedCatalog.estimatedCostPerPerson
        : matchedOrig
          ? matchedOrig.costPerPerson
          : rawEntry.costPerPerson
    );

    const rawNotes =
      typeof rawEntry.notes === 'string' ? rawEntry.notes.trim() : '';
    const notes = (
      rawNotes ||
      matchedOrig?.notes ||
      matchedCatalog?.studentDiscountNote ||
      matchedCatalog?.shortDescription ||
      `Curated ${category.toLowerCase()} stop in ${destInfo.name}.`
    ).slice(0, 500);

    const rawReason =
      typeof rawEntry.recommendationReason === 'string'
        ? rawEntry.recommendationReason.trim()
        : '';
    const recommendationReason = rawReason
      ? rawReason.slice(0, 400)
      : matchedOrig?.recommendationReason?.slice(0, 400) ||
        `Kept/selected for budget fit in ${destInfo.name}`;

    if (safePlaceId) seenPlaceIds.add(safePlaceId);
    seenNames.add(normName);

    unsortedItems.push({
      id: `opt-${destinationId}-d${day}-${timestamp}-${unsortedItems.length}`,
      ...(safePlaceId ? { placeId: safePlaceId } : {}),
      name: finalName,
      destinationId,
      category,
      day,
      sequence: unsortedItems.length + 1,
      timeSlot,
      durationHours,
      costPerPerson,
      notes,
      recommendationReason,
    });
  }

  if (unsortedItems.length === 0) {
    throw new MalformedAIOutputError(
      'AI optimization response contained no valid grounded itinerary items.'
    );
  }

  const byDay = new Map<number, ItineraryItem[]>();
  for (const item of unsortedItems) {
    const list = byDay.get(item.day) || [];
    list.push(item);
    byDay.set(item.day, list);
  }

  const normalizedItems: ItineraryItem[] = [];
  for (const day of Array.from(byDay.keys()).sort((a, b) => a - b)) {
    const sorted = (byDay.get(day) || []).sort(
      (a, b) =>
        periodWeight(a.timeSlot) - periodWeight(b.timeSlot) ||
        a.sequence - b.sequence
    );
    sorted.slice(0, 10).forEach((item, idx) => {
      normalizedItems.push({
        ...item,
        sequence: idx + 1,
      });
    });
  }

  const beforeMetrics = computeDeterministicBudgetMetrics(
    req.trip,
    req.currentItinerary,
    req.assumptions,
    tripDays,
    targetTotalBudget
  );
  const afterMetrics = computeDeterministicBudgetMetrics(
    req.trip,
    normalizedItems,
    req.assumptions,
    tripDays,
    targetTotalBudget
  );

  const activitySavings =
    beforeMetrics.activitiesTotalCost - afterMetrics.activitiesTotalCost;

  const warnings: string[] = [];
  if (afterMetrics.fixedNonActivityExpenses > targetTotalBudget) {
    warnings.push(
      `Requested budget (${formatINR(targetTotalBudget)}) is unrealistic with current stay, food, and transport assumptions (${formatINR(afterMetrics.fixedNonActivityExpenses)} fixed alone). Total trip estimate (${formatINR(afterMetrics.totalEstimatedTripCost)}) remains ${formatINR(Math.abs(afterMetrics.remainingBudget))} over budget — lower hostel/food/transport estimates in Budget Summary to close the gap.`
    );
  } else if (afterMetrics.isOverBudget) {
    warnings.push(
      `Total estimated cost (${formatINR(afterMetrics.totalEstimatedTripCost)}) still exceeds target budget (${formatINR(targetTotalBudget)}) by ${formatINR(Math.abs(afterMetrics.remainingBudget))}. Fixed stay, food & transit account for ${formatINR(afterMetrics.fixedNonActivityExpenses)}.`
    );
  }

  if (
    typeof rawPayload.assumptionAdvice === 'string' &&
    rawPayload.assumptionAdvice.trim()
  ) {
    warnings.push(
      `Budget Tip: ${rawPayload.assumptionAdvice.trim().slice(0, 220)}`
    );
  }

  const changeNotes: string[] = [];
  if (Array.isArray(rawPayload.costSavingChanges)) {
    for (const c of rawPayload.costSavingChanges.slice(0, 4)) {
      if (typeof c === 'string' && c.trim()) {
        changeNotes.push(c.trim().slice(0, 120));
      }
    }
  }

  const aiHighlight =
    typeof rawPayload.summaryHighlights === 'string' &&
    rawPayload.summaryHighlights.trim()
      ? ` ${rawPayload.summaryHighlights.trim().slice(0, 160)}`
      : '';

  const savingsSegment =
    activitySavings > 0
      ? `Saved ${formatINR(activitySavings)} on group activities (${formatINR(
          afterMetrics.activitiesTotalCost
        )} activities · ${formatINR(afterMetrics.perPersonCost)}/person total).`
      : `Current itinerary activities total ${formatINR(
          afterMetrics.activitiesTotalCost
        )} (${formatINR(afterMetrics.perPersonCost)}/person total).`;

  const changesSegment =
    changeNotes.length > 0 ? ` Key changes: ${changeNotes.join('; ')}.` : '';

  return {
    planId: `gem-opt-${timestamp}`,
    destinationId,
    tripDays,
    travellers,
    targetTotalBudget,
    items: normalizedItems,
    activitiesTotalCost: afterMetrics.activitiesTotalCost,
    totalEstimatedTripCost: afterMetrics.totalEstimatedTripCost,
    perPersonCost: afterMetrics.perPersonCost,
    remainingBudget: afterMetrics.remainingBudget,
    isOverBudget: afterMetrics.isOverBudget,
    summaryText: `${savingsSegment}${changesSegment}${aiHighlight}`.trim(),
    warnings,
    engineSource: 'gemini-backend',
    modelUsed,
    operation: 'optimize',
  };
}

export interface ValidatedModifyDayRequest extends AIModifyDayRequest {
  instruction: string;
}

const DEFAULT_MODIFY_INSTRUCTIONS: Record<'lighten' | 'replan', string> = {
  lighten:
    'Make this day less hectic and keep the most balanced, student-budget-friendly stops.',
  replan:
    'Re-plan this day with fresh curated stops aligned to group interests, pacing, and budget.',
};

function sanitizeControlChars(text: string): string {
  return text.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function validateModifyDayRequest(
  body: unknown
): ValidatedModifyDayRequest {
  if (!isPlainObject(body)) {
    throw new RequestValidationError('Request payload must be a JSON object.');
  }

  const trip = validateTripConfig(body.trip);
  const assumptions = validateAssumptions(body.assumptions);

  if (!Array.isArray(body.currentItinerary)) {
    throw new RequestValidationError('currentItinerary must be an array.');
  }
  if (body.currentItinerary.length > 60) {
    throw new RequestValidationError(
      'currentItinerary cannot exceed 60 items.'
    );
  }

  const currentItinerary = body.currentItinerary.map((item, idx) =>
    validateItineraryItemInput(item, idx)
  );

  const tripDays = Math.max(
    1,
    Math.min(14, getTripDays(trip.departureDate, trip.returnDate))
  );

  if (
    typeof body.targetDay !== 'number' ||
    !Number.isFinite(body.targetDay) ||
    !Number.isInteger(body.targetDay) ||
    body.targetDay < 1 ||
    body.targetDay > tripDays
  ) {
    throw new RequestValidationError(
      `targetDay must be a whole number between 1 and ${tripDays}.`
    );
  }
  const targetDay = body.targetDay;

  let mode: 'lighten' | 'replan' | undefined;
  if (body.mode !== undefined) {
    if (body.mode !== 'lighten' && body.mode !== 'replan') {
      throw new RequestValidationError("mode must be 'lighten' or 'replan'.");
    }
    mode = body.mode;
  }

  let validatedInstruction: string | undefined;
  if (body.instruction !== undefined) {
    if (typeof body.instruction !== 'string') {
      throw new RequestValidationError('instruction must be a string.');
    }
    const cleaned = sanitizeControlChars(body.instruction);
    if (!cleaned) {
      throw new RequestValidationError(
        'instruction cannot be empty when provided.'
      );
    }
    if (cleaned.length > 400) {
      throw new RequestValidationError(
        'instruction cannot exceed 400 characters.'
      );
    }
    validatedInstruction = cleaned;
  }

  if (!mode && !validatedInstruction) {
    throw new RequestValidationError(
      "Provide mode ('lighten' | 'replan') or a non-empty modification instruction."
    );
  }

  const inferredMode: 'lighten' | 'replan' =
    mode ??
    (validatedInstruction &&
    /(less hectic|less crowded|lighten|fewer|relax|too packed)/i.test(
      validatedInstruction
    )
      ? 'lighten'
      : 'replan');

  return {
    trip,
    currentItinerary,
    assumptions,
    targetDay,
    mode: inferredMode,
    instruction:
      validatedInstruction ?? DEFAULT_MODIFY_INSTRUCTIONS[inferredMode],
  };
}

/**
 * Validates Gemini day-modification JSON output strictly for `req.targetDay`,
 * preserving all other days' ItineraryItems untouched, grounding all stops in
 * the curated catalog or original target-day items, preventing cross-day
 * duplicates, enforcing firestore.rules bounds, and computing INR budgets
 * deterministically.
 */
export function sanitizeAndComputeModifiedDayPlan(
  rawPayload: unknown,
  req: ValidatedModifyDayRequest,
  modelUsed: string
): AIGeneratedPlanResult {
  if (!isPlainObject(rawPayload)) {
    throw new MalformedAIOutputError(
      'AI day modification response was not a valid JSON object.'
    );
  }

  const destinationId = req.trip.destinationId;
  const destInfo = SERVER_DESTINATIONS[destinationId];
  const tripDays = Math.max(
    1,
    Math.min(14, getTripDays(req.trip.departureDate, req.trip.returnDate))
  );
  const travellers = Math.max(1, Math.min(20, req.trip.travellers));
  const targetTotalBudget = Math.round(req.trip.dailyGroupBudget * tripDays);
  const targetDay = req.targetDay;
  const timestamp = Date.now();

  // Separate untouched days vs original target day items (byte-for-byte preservation on other days)
  const otherDaysItems = req.currentItinerary.filter(
    (item) => item.day !== targetDay
  );
  const originalTargetDayItems = req.currentItinerary.filter(
    (item) => item.day === targetDay
  );

  // Explicit impossible modification case reported cleanly without fabricating changes
  if (rawPayload.possible === false) {
    const impossibilityReason =
      typeof rawPayload.impossibilityReason === 'string' &&
      rawPayload.impossibilityReason.trim()
        ? rawPayload.impossibilityReason.trim().slice(0, 320)
        : `Could not modify Day ${targetDay} for that request without breaking trip constraints or duplicating other days.`;

    const mergedUnchanged = [...req.currentItinerary].sort(
      (a, b) => a.day - b.day || a.sequence - b.sequence
    );
    const metrics = computeDeterministicBudgetMetrics(
      req.trip,
      mergedUnchanged,
      req.assumptions,
      tripDays,
      targetTotalBudget
    );
    const warnings = [impossibilityReason];
    if (metrics.isOverBudget) {
      warnings.push(
        `Estimated trip cost (${formatINR(
          metrics.totalEstimatedTripCost
        )}) exceeds target budget (${formatINR(
          targetTotalBudget
        )}) by ${formatINR(Math.abs(metrics.remainingBudget))}.`
      );
    }

    return {
      planId: `gem-mod-d${targetDay}-${timestamp}`,
      destinationId,
      tripDays,
      travellers,
      targetTotalBudget,
      items: mergedUnchanged,
      activitiesTotalCost: metrics.activitiesTotalCost,
      totalEstimatedTripCost: metrics.totalEstimatedTripCost,
      perPersonCost: metrics.perPersonCost,
      remainingBudget: metrics.remainingBudget,
      isOverBudget: metrics.isOverBudget,
      summaryText: `Kept Day ${targetDay} unchanged: ${impossibilityReason}`,
      warnings,
      engineSource: 'gemini-backend',
      modelUsed,
      operation: 'modify-day',
    };
  }

  if (!Array.isArray(rawPayload.items)) {
    throw new MalformedAIOutputError(
      'AI day modification response did not include a valid items array.'
    );
  }

  const catalogPool = getPlacesForDestination(destinationId);
  const catalogById = new Map(catalogPool.map((p) => [p.id, p]));
  const catalogByName = new Map(
    catalogPool.map((p) => [p.name.trim().toLowerCase(), p])
  );

  const origTargetByPlaceId = new Map<string, ItineraryItem>();
  const origTargetByName = new Map<string, ItineraryItem>();
  for (const item of originalTargetDayItems) {
    if (item.placeId) origTargetByPlaceId.set(item.placeId, item);
    origTargetByName.set(item.name.trim().toLowerCase(), item);
  }

  // Block cross-day duplicates strictly
  const otherDaysPlaceIds = new Set<string>();
  const otherDaysNames = new Set<string>();
  for (const item of otherDaysItems) {
    if (item.placeId) otherDaysPlaceIds.add(item.placeId);
    otherDaysNames.add(item.name.trim().toLowerCase());
  }

  const seenDayPlaceIds = new Set<string>();
  const seenDayNames = new Set<string>();
  const unsortedDayItems: ItineraryItem[] = [];
  const maxStopsForModifiedDay = req.mode === 'lighten' ? 3 : 4;

  for (const rawEntry of rawPayload.items.slice(0, 12)) {
    if (!isPlainObject(rawEntry)) continue;

    // Ignore entries clearly intended for non-target days if Gemini included any
    if (
      typeof rawEntry.day === 'number' &&
      Number.isFinite(rawEntry.day) &&
      Math.round(rawEntry.day) !== targetDay
    ) {
      continue;
    }

    const rawPlaceId =
      typeof rawEntry.placeId === 'string' ? rawEntry.placeId.trim() : '';
    const rawName =
      typeof rawEntry.name === 'string'
        ? rawEntry.name.trim().replace(/\s+/g, ' ').slice(0, 140)
        : '';

    const matchedCatalog =
      (rawPlaceId && catalogById.get(rawPlaceId)) ||
      (rawName && catalogByName.get(rawName.toLowerCase())) ||
      undefined;

    const matchedOrigTarget =
      (rawPlaceId && origTargetByPlaceId.get(rawPlaceId)) ||
      (rawName && origTargetByName.get(rawName.toLowerCase())) ||
      undefined;

    // Grounding check: must match destination curated catalog or an existing stop on targetDay
    if (!matchedCatalog && !matchedOrigTarget) {
      continue;
    }

    const finalName = (
      matchedCatalog?.name ||
      matchedOrigTarget?.name ||
      rawName
    )
      .trim()
      .slice(0, 140);
    if (!finalName) continue;

    const normName = finalName.toLowerCase();
    const safePlaceId =
      matchedCatalog?.id ||
      (matchedOrigTarget?.placeId &&
      VALID_FIRESTORE_ID_RE.test(matchedOrigTarget.placeId)
        ? matchedOrigTarget.placeId
        : undefined);

    // Prevent cross-day or intra-day duplicate activities
    if (safePlaceId && otherDaysPlaceIds.has(safePlaceId)) continue;
    if (otherDaysNames.has(normName)) continue;
    if (safePlaceId && seenDayPlaceIds.has(safePlaceId)) continue;
    if (seenDayNames.has(normName)) continue;

    const category = matchedCatalog
      ? matchedCatalog.category
      : matchedOrigTarget
        ? matchedOrigTarget.category
        : normalizeCategory(rawEntry.category);

    const timeSlot = sanitizeTimeSlot(
      rawEntry.timeSlot || matchedOrigTarget?.timeSlot
    );

    // Deterministic authoritative duration & costPerPerson
    const durationHours = normalizeDurationHours(
      matchedCatalog?.durationHours ??
        matchedOrigTarget?.durationHours ??
        rawEntry.durationHours
    );
    const costPerPerson = normalizeCostPerPerson(
      matchedCatalog
        ? matchedCatalog.estimatedCostPerPerson
        : matchedOrigTarget
          ? matchedOrigTarget.costPerPerson
          : rawEntry.costPerPerson
    );

    const rawNotes =
      typeof rawEntry.notes === 'string' ? rawEntry.notes.trim() : '';
    const notes = (
      rawNotes ||
      matchedOrigTarget?.notes ||
      matchedCatalog?.studentDiscountNote ||
      matchedCatalog?.shortDescription ||
      `Curated ${category.toLowerCase()} stop in ${destInfo.name}.`
    ).slice(0, 500);

    const rawReason =
      typeof rawEntry.recommendationReason === 'string'
        ? rawEntry.recommendationReason.trim()
        : '';
    const recommendationReason = rawReason
      ? rawReason.slice(0, 400)
      : matchedOrigTarget?.recommendationReason?.slice(0, 400) ||
        `Updated for Day ${targetDay} in ${destInfo.name}`;

    if (safePlaceId) seenDayPlaceIds.add(safePlaceId);
    seenDayNames.add(normName);

    unsortedDayItems.push({
      id: `mod-d${targetDay}-${timestamp}-${unsortedDayItems.length}`,
      ...(safePlaceId ? { placeId: safePlaceId } : {}),
      name: finalName,
      destinationId,
      category,
      day: targetDay,
      sequence: unsortedDayItems.length + 1,
      timeSlot,
      durationHours,
      costPerPerson,
      notes,
      recommendationReason,
    });

    if (unsortedDayItems.length >= maxStopsForModifiedDay) {
      break;
    }
  }

  if (unsortedDayItems.length === 0) {
    throw new MalformedAIOutputError(
      `AI day modification response contained no valid grounded stops for Day ${targetDay}.`
    );
  }

  // Sequence only Day targetDay cleanly; other days remain untouched
  const normalizedTargetDayItems = [...unsortedDayItems]
    .sort(
      (a, b) =>
        periodWeight(a.timeSlot) - periodWeight(b.timeSlot) ||
        a.sequence - b.sequence
    )
    .map((item, idx) => ({
      ...item,
      sequence: idx + 1,
    }));

  // Merge byte-for-byte preserved otherDaysItems with updated targetDay items sorted by day
  const mergedItems: ItineraryItem[] = [];
  for (let d = 1; d <= tripDays; d++) {
    if (d === targetDay) {
      mergedItems.push(...normalizedTargetDayItems);
    } else {
      mergedItems.push(
        ...otherDaysItems
          .filter((item) => item.day === d)
          .sort((a, b) => a.sequence - b.sequence)
      );
    }
  }
  // Include any out-of-band otherDaysItems cleanly just in case
  for (const item of otherDaysItems) {
    if (item.day < 1 || item.day > tripDays) {
      mergedItems.push(item);
    }
  }

  const beforeMetrics = computeDeterministicBudgetMetrics(
    req.trip,
    req.currentItinerary,
    req.assumptions,
    tripDays,
    targetTotalBudget
  );
  const afterMetrics = computeDeterministicBudgetMetrics(
    req.trip,
    mergedItems,
    req.assumptions,
    tripDays,
    targetTotalBudget
  );

  const costDelta =
    afterMetrics.activitiesTotalCost - beforeMetrics.activitiesTotalCost;

  const warnings: string[] = [];
  if (afterMetrics.isOverBudget) {
    warnings.push(
      `Total estimated trip cost (${formatINR(
        afterMetrics.totalEstimatedTripCost
      )}) exceeds target budget (${formatINR(targetTotalBudget)}) by ${formatINR(
        Math.abs(afterMetrics.remainingBudget)
      )}.`
    );
  }
  if (
    typeof rawPayload.impossibilityReason === 'string' &&
    rawPayload.impossibilityReason.trim()
  ) {
    warnings.push(rawPayload.impossibilityReason.trim().slice(0, 260));
  }

  const changesApplied: string[] = [];
  if (Array.isArray(rawPayload.changesApplied)) {
    for (const c of rawPayload.changesApplied.slice(0, 4)) {
      if (typeof c === 'string' && c.trim()) {
        changesApplied.push(c.trim().slice(0, 120));
      }
    }
  }

  const aiHighlight =
    typeof rawPayload.summaryHighlights === 'string' &&
    rawPayload.summaryHighlights.trim()
      ? ` ${rawPayload.summaryHighlights.trim().slice(0, 180)}`
      : '';

  const deltaLabel =
    costDelta < 0
      ? `Saved ${formatINR(Math.abs(costDelta))} on group activities`
      : costDelta > 0
        ? `+${formatINR(costDelta)} activities delta`
        : 'Same activities spend';

  const changesLabel =
    changesApplied.length > 0 ? ` Changes: ${changesApplied.join('; ')}.` : '';

  return {
    planId: `gem-mod-d${targetDay}-${timestamp}`,
    destinationId,
    tripDays,
    travellers,
    targetTotalBudget,
    items: mergedItems,
    activitiesTotalCost: afterMetrics.activitiesTotalCost,
    totalEstimatedTripCost: afterMetrics.totalEstimatedTripCost,
    perPersonCost: afterMetrics.perPersonCost,
    remainingBudget: afterMetrics.remainingBudget,
    isOverBudget: afterMetrics.isOverBudget,
    summaryText: `Updated Day ${targetDay} (${normalizedTargetDayItems.length} ${
      normalizedTargetDayItems.length === 1 ? 'stop' : 'stops'
    } · ${deltaLabel} · ${formatINR(
      afterMetrics.perPersonCost
    )}/person total).${changesLabel}${aiHighlight}`.trim(),
    warnings,
    engineSource: 'gemini-backend',
    modelUsed,
    operation: 'modify-day',
  };
}

export interface ValidatedChatRequest extends AIChatRequest {
  history: AIChatHistoryEntry[];
}

export function validateChatRequest(body: unknown): ValidatedChatRequest {
  if (!isPlainObject(body)) {
    throw new RequestValidationError('Request payload must be a JSON object.');
  }

  if (typeof body.message !== 'string') {
    throw new RequestValidationError('message must be a string.');
  }
  const message = sanitizeControlChars(body.message);
  if (!message) {
    throw new RequestValidationError('message cannot be empty.');
  }
  if (message.length > 600) {
    throw new RequestValidationError('message cannot exceed 600 characters.');
  }

  const trip = validateTripConfig(body.trip);
  const assumptions = validateAssumptions(body.assumptions);

  if (!Array.isArray(body.currentItinerary)) {
    throw new RequestValidationError('currentItinerary must be an array.');
  }
  if (body.currentItinerary.length > 60) {
    throw new RequestValidationError(
      'currentItinerary cannot exceed 60 items.'
    );
  }
  const currentItinerary = body.currentItinerary.map((item, idx) =>
    validateItineraryItemInput(item, idx)
  );

  const history: AIChatHistoryEntry[] = [];
  if (body.history !== undefined) {
    if (!Array.isArray(body.history)) {
      throw new RequestValidationError('history must be an array.');
    }
    if (body.history.length > 12) {
      throw new RequestValidationError(
        'history cannot exceed 12 conversation turns.'
      );
    }

    for (let i = 0; i < body.history.length; i++) {
      const entry = body.history[i];
      if (!isPlainObject(entry)) {
        throw new RequestValidationError(
          `history[${i}] must be an object with role and content.`
        );
      }
      if (entry.role !== 'user' && entry.role !== 'assistant') {
        throw new RequestValidationError(
          `history[${i}].role must be 'user' or 'assistant'.`
        );
      }
      if (typeof entry.content !== 'string') {
        throw new RequestValidationError(
          `history[${i}].content must be a string.`
        );
      }
      const cleanedContent = sanitizeControlChars(entry.content);
      if (!cleanedContent) {
        throw new RequestValidationError(
          `history[${i}].content cannot be empty.`
        );
      }
      if (cleanedContent.length > 800) {
        throw new RequestValidationError(
          `history[${i}].content cannot exceed 800 characters.`
        );
      }
      history.push({
        role: entry.role,
        content: cleanedContent,
      });
    }
  }

  return {
    message,
    trip,
    currentItinerary,
    assumptions,
    history,
  };
}

/**
 * Validates Gemini AI Chat output against curated catalog places and verified
 * trip state. Never mutates or writes Firestore; instead, returns grounded
 * suggestedPlaceIds and/or a structured proposedAction requiring explicit
 * user confirmation via Stage 2A/2B/2C services.
 */
export function sanitizeAndComputeChatResponse(
  rawPayload: unknown,
  req: ValidatedChatRequest,
  modelUsed: string
): AIChatResponse {
  if (!isPlainObject(rawPayload) || typeof rawPayload.reply !== 'string') {
    throw new MalformedAIOutputError(
      'AI chat response did not include a valid reply string.'
    );
  }

  const reply = sanitizeControlChars(rawPayload.reply).slice(0, 1800);
  if (!reply) {
    throw new MalformedAIOutputError('AI chat returned an empty reply.');
  }

  const tripDays = Math.max(
    1,
    Math.min(14, getTripDays(req.trip.departureDate, req.trip.returnDate))
  );

  // Determine active curated destination pool (allows mentioning another valid destination ONLY if valid)
  let catalogSearchOrder = getPlacesForDestination(req.trip.destinationId);
  for (const destId of VALID_DESTINATIONS) {
    if (destId !== req.trip.destinationId) {
      catalogSearchOrder = catalogSearchOrder.concat(
        getPlacesForDestination(destId)
      );
    }
  }
  const catalogById = new Map(catalogSearchOrder.map((p) => [p.id, p]));

  const suggestedPlaceIds: string[] = [];
  if (Array.isArray(rawPayload.suggestedPlaceIds)) {
    for (const rawId of rawPayload.suggestedPlaceIds.slice(0, 8)) {
      if (typeof rawId !== 'string') continue;
      const trimmedId = rawId.trim();
      if (!trimmedId || !catalogById.has(trimmedId)) continue;
      if (!suggestedPlaceIds.includes(trimmedId)) {
        suggestedPlaceIds.push(trimmedId);
      }
      if (suggestedPlaceIds.length >= 4) break;
    }
  }

  let proposedAction: AIChatProposedAction | undefined;
  const rawAction = isPlainObject(rawPayload.proposedAction)
    ? rawPayload.proposedAction
    : undefined;

  if (rawAction && typeof rawAction.actionType === 'string') {
    const actionType = rawAction.actionType.trim();
    const actionLabel =
      typeof rawAction.label === 'string' && rawAction.label.trim()
        ? sanitizeControlChars(rawAction.label).slice(0, 64)
        : '';
    const actionSummary =
      typeof rawAction.summary === 'string' && rawAction.summary.trim()
        ? sanitizeControlChars(rawAction.summary).slice(0, 260)
        : '';

    if (actionType === 'modify-day') {
      const rawDay =
        typeof rawAction.affectedDay === 'number' &&
        Number.isFinite(rawAction.affectedDay)
          ? Math.round(rawAction.affectedDay)
          : undefined;
      if (rawDay !== undefined && rawDay >= 1 && rawDay <= tripDays) {
        const mode: 'lighten' | 'replan' =
          rawAction.mode === 'lighten' || rawAction.mode === 'replan'
            ? rawAction.mode
            : 'replan';
        const rawInstr =
          typeof rawAction.instruction === 'string' &&
          rawAction.instruction.trim()
            ? sanitizeControlChars(rawAction.instruction).slice(0, 400)
            : req.message.slice(0, 400);

        proposedAction = {
          type: 'modify-day',
          label: actionLabel || `Confirm & Preview Day ${rawDay} Update`,
          summary:
            actionSummary ||
            `Modify Day ${rawDay} using verified Gemini day-modification rules.`,
          affectedDay: rawDay,
          request: {
            trip: req.trip,
            currentItinerary: req.currentItinerary,
            assumptions: req.assumptions,
            targetDay: rawDay,
            mode,
            instruction: rawInstr,
          },
        };
      }
    } else if (actionType === 'optimize') {
      const rawCap =
        typeof rawAction.targetTotalBudgetCap === 'number' &&
        Number.isFinite(rawAction.targetTotalBudgetCap) &&
        rawAction.targetTotalBudgetCap >= 500 &&
        rawAction.targetTotalBudgetCap <= 14_000_000
          ? Math.round(rawAction.targetTotalBudgetCap)
          : undefined;
      const aggressive =
        typeof rawAction.aggressive === 'boolean' ? rawAction.aggressive : true;

      proposedAction = {
        type: 'optimize',
        label: actionLabel || 'Confirm & Preview Budget Optimization',
        summary:
          actionSummary ||
          'Run Stage 2B Gemini budget optimization on your current itinerary.',
        request: {
          trip: req.trip,
          currentItinerary: req.currentItinerary,
          assumptions: req.assumptions,
          ...(rawCap !== undefined ? { targetTotalBudgetCap: rawCap } : {}),
          aggressive,
        },
      };
    } else if (actionType === 'generate') {
      const overrideDestinationId =
        typeof rawAction.overrideDestinationId === 'string' &&
        VALID_DESTINATIONS.includes(rawAction.overrideDestinationId as DestinationId)
          ? (rawAction.overrideDestinationId as DestinationId)
          : undefined;
      const overrideDays =
        typeof rawAction.overrideDays === 'number' &&
        Number.isFinite(rawAction.overrideDays) &&
        rawAction.overrideDays >= 1 &&
        rawAction.overrideDays <= 14
          ? Math.round(rawAction.overrideDays)
          : undefined;
      const customTotalBudgetCap =
        typeof rawAction.customTotalBudgetCap === 'number' &&
        Number.isFinite(rawAction.customTotalBudgetCap) &&
        rawAction.customTotalBudgetCap >= 500 &&
        rawAction.customTotalBudgetCap <= 14_000_000
          ? Math.round(rawAction.customTotalBudgetCap)
          : undefined;
      const focusInterest =
        typeof rawAction.focusInterest === 'string' &&
        VALID_INTERESTS.includes(rawAction.focusInterest as TravelInterest)
          ? (rawAction.focusInterest as TravelInterest)
          : undefined;

      const genAssumptions =
        overrideDestinationId || overrideDays
          ? buildDefaultAssumptions(
              overrideDestinationId ?? req.trip.destinationId,
              req.trip.travellers,
              overrideDays ?? tripDays
            )
          : req.assumptions;

      proposedAction = {
        type: 'generate',
        label: actionLabel || 'Confirm & Preview New AI Itinerary',
        summary:
          actionSummary ||
          'Generate a fresh budget-aware itinerary preview for confirmation.',
        request: {
          trip: req.trip,
          assumptions: genAssumptions,
          ...(overrideDestinationId ? { overrideDestinationId } : {}),
          ...(overrideDays !== undefined ? { overrideDays } : {}),
          ...(customTotalBudgetCap !== undefined
            ? { customTotalBudgetCap }
            : {}),
          ...(focusInterest ? { focusInterest } : {}),
        },
      };
    }
  }

  return {
    reply,
    ...(suggestedPlaceIds.length > 0 ? { suggestedPlaceIds } : {}),
    ...(proposedAction ? { proposedAction } : {}),
    engineSource: 'gemini-backend',
    modelUsed,
  };
}
