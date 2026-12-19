import {
  CURATED_PLACES,
  DESTINATIONS,
  DESTINATION_LOCAL_EXTRAS,
  buildDefaultAssumptions,
} from '../data/sampleData';
import { auth } from '../lib/firebase';
import {
  AIChatRequest,
  AIChatResponse,
  AIGeneratedPlanResult,
  AIGenerationRequest,
  AIModifyDayRequest,
  AIOptimisationRequest,
  AIPlannerProvider,
  BudgetAssumptions,
  DestinationId,
  ItineraryItem,
  Place,
  TravelInterest,
  TripConfig,
} from '../types/trip';
import {
  addDaysToDateISO,
  calculateBudgetSummary,
  formatINR,
  getTripDays,
} from '../utils/budget';

const BEST_TIME_ORDER: Record<Place['bestTime'], number> = {
  Morning: 0,
  Afternoon: 1,
  Evening: 2,
};

function getTimeSlotForBestTime(
  bestTime: Place['bestTime'],
  slotIndexWithinPeriod: number
): string {
  if (bestTime === 'Morning') {
    return slotIndexWithinPeriod === 0 ? '09:00 AM' : '10:45 AM';
  }
  if (bestTime === 'Afternoon') {
    return slotIndexWithinPeriod === 0 ? '01:30 PM' : '03:15 PM';
  }
  return slotIndexWithinPeriod === 0 ? '05:30 PM' : '07:15 PM';
}

function getDestinationPool(destinationId: DestinationId): Place[] {
  const main = CURATED_PLACES.filter((p) => p.destinationId === destinationId);
  const extras = DESTINATION_LOCAL_EXTRAS[destinationId] || [];
  return [...main, ...extras];
}

function buildRecommendationReason(
  place: Place,
  interests: TravelInterest[],
  focusInterest?: TravelInterest,
  isBudgetPick?: boolean
): string {
  const parts: string[] = [];
  if (focusInterest && place.interests?.includes(focusInterest)) {
    parts.push(`Prioritized for ${focusInterest} focus`);
  } else {
    const matched = (place.interests || []).filter((i) => interests.includes(i));
    if (matched.length > 0) {
      parts.push(`Matches ${matched.join(' & ')} interest`);
    } else if (interests.length === 0) {
      parts.push(`Balanced ${place.category.toLowerCase()} highlight`);
    } else {
      parts.push(`Popular ${place.category.toLowerCase()} stop`);
    }
  }

  if (place.zone) {
    parts.push(`${place.bestTime} slot grouped in ${place.zone}`);
  } else {
    parts.push(`${place.bestTime} timing`);
  }

  if (isBudgetPick || place.estimatedCostPerPerson === 0) {
    parts.push(place.estimatedCostPerPerson === 0 ? 'Free entry' : 'Low-cost student pick');
  } else if (place.studentDiscountNote) {
    parts.push(place.studentDiscountNote);
  }

  return parts.join(' · ');
}

function computeBudgetMetricsForPlan(
  trip: TripConfig,
  items: ItineraryItem[],
  assumptions: BudgetAssumptions,
  overrideDays?: number,
  customTotalBudgetCap?: number
) {
  const effectiveDays = Math.max(
    1,
    overrideDays ?? getTripDays(trip.departureDate, trip.returnDate)
  );
  const effectiveTrip: TripConfig = {
    ...trip,
    dailyGroupBudget:
      customTotalBudgetCap !== undefined
        ? Math.round(customTotalBudgetCap / effectiveDays)
        : trip.dailyGroupBudget,
  };

  // Construct synthetic returnDate if overrideDays differs so calculateBudgetSummary uses exact day count
  if (overrideDays && trip.departureDate) {
    effectiveTrip.returnDate = addDaysToDateISO(trip.departureDate, overrideDays - 1);
  }

  const summary = calculateBudgetSummary(effectiveTrip, items, assumptions);
  const activitiesTotalCost = items.reduce(
    (sum, item) => sum + Math.max(0, item.costPerPerson) * Math.max(1, trip.travellers),
    0
  );

  const targetTotalBudget =
    customTotalBudgetCap !== undefined ? customTotalBudgetCap : summary.totalTripBudget;
  const remainingBudget = targetTotalBudget - summary.totalEstimatedExpenses;

  return {
    tripDays: summary.tripDays,
    targetTotalBudget,
    activitiesTotalCost,
    totalEstimatedTripCost: summary.totalEstimatedExpenses,
    perPersonCost: summary.perPersonTotal,
    remainingBudget,
    isOverBudget: remainingBudget < 0,
  };
}

function sortAndSequenceDayItems(items: ItineraryItem[]): ItineraryItem[] {
  const byDay = new Map<number, ItineraryItem[]>();
  items.forEach((item) => {
    const list = byDay.get(item.day) || [];
    list.push(item);
    byDay.set(item.day, list);
  });

  const periodWeight = (slot: string): number => {
    const upper = slot.toUpperCase();
    if (upper.includes('AM')) return 0;
    const hour = parseInt(slot.split(':')[0] || '12', 10);
    if (upper.includes('PM') && (hour === 12 || hour < 5)) return 1;
    return 2;
  };

  const result: ItineraryItem[] = [];
  Array.from(byDay.keys())
    .sort((a, b) => a - b)
    .forEach((day) => {
      const sorted = (byDay.get(day) || []).sort(
        (a, b) => periodWeight(a.timeSlot) - periodWeight(b.timeSlot) || a.sequence - b.sequence
      );
      sorted.forEach((item, idx) => {
        result.push({ ...item, sequence: idx + 1 });
      });
    });

  return result;
}

function generateReturnDate(departureDate: string, days: number): string {
  if (!departureDate) return '';
  return addDaysToDateISO(departureDate, Math.max(0, days - 1));
}

/**
 * Deterministic rule-based planner implementation for frontend demo usage.
 * Designed behind AIPlannerProvider so a backend Gemini API client can replace
 * or augment these methods without altering UI components.
 */
export class RuleBasedDemoPlannerService implements AIPlannerProvider {
  public readonly mode = 'demo-rule-based' as const;
  public readonly engineLabel = 'Rule-Based Demo Assistant';

  async generateItinerary(req: AIGenerationRequest): Promise<AIGeneratedPlanResult> {
    // Brief realistic async latency so loading states render cleanly
    await new Promise((resolve) => setTimeout(resolve, 360));

    const destinationId = req.overrideDestinationId ?? req.trip.destinationId;
    const destInfo = DESTINATIONS[destinationId];
    const tripDays = Math.max(
      1,
      req.overrideDays ?? getTripDays(req.trip.departureDate, req.trip.returnDate)
    );
    const travellers = Math.max(1, req.trip.travellers);
    const effectiveAssumptions =
      req.overrideDestinationId || req.overrideDays
        ? buildDefaultAssumptions(destinationId, travellers, tripDays)
        : req.assumptions;

    const targetTotalBudget =
      req.customTotalBudgetCap ?? req.trip.dailyGroupBudget * tripDays;

    // Estimate non-activity fixed spend so we know how much room remains for activities
    const baseSummary = calculateBudgetSummary(
      {
        ...req.trip,
        destinationId,
        returnDate: generateReturnDate(req.trip.departureDate, tripDays),
      },
      [],
      effectiveAssumptions
    );
    const activityBudgetAllowance = Math.max(
      0,
      targetTotalBudget - baseSummary.totalEstimatedExpenses
    );

    const pool = getDestinationPool(destinationId);
    const seed = req.variantSeed ?? 0;

    // Score each place by interest alignment, budget fit, and variant rotation
    const scored = pool.map((place, index) => {
      let score = 0;
      const placeInterests = place.interests || [];

      if (req.focusInterest && placeInterests.includes(req.focusInterest)) {
        score += 35;
      }

      const interestOverlap = placeInterests.filter((i) =>
        req.trip.interests.includes(i)
      ).length;
      score += interestOverlap * 18;

      if (req.trip.interests.length === 0) {
        // Balanced score when interests are empty
        score += 10;
      }

      const groupCost = place.estimatedCostPerPerson * travellers;
      if (place.estimatedCostPerPerson === 0) {
        score += 12;
      } else if (groupCost <= activityBudgetAllowance * 0.45) {
        score += 6;
      } else if (groupCost > activityBudgetAllowance) {
        score -= 22;
      }

      // Deterministic rotation for Regenerate variations
      const rotationBoost = ((index + seed * 3) % pool.length) * 1.1;
      score += rotationBoost;

      return { place, score };
    });

    scored.sort((a, b) => b.score - a.score);

    const maxStopsPerDay = req.maxStopsPerDay ?? 3;
    const maxHoursPerDay = 7.5;
    const usedIds = new Set<string>();
    const usedNames = new Set<string>();

    const dayBuckets: { items: Place[]; hours: number; zoneCounts: Map<string, number> }[] =
      Array.from({ length: tripDays }, () => ({
        items: [],
        hours: 0,
        zoneCounts: new Map(),
      }));

    let accumulatedActivityCost = 0;

    // Pass 1: Allocate top-scoring places across days respecting duration, zone affinity, and budget
    for (const { place } of scored) {
      if (usedIds.has(place.id) || usedNames.has(place.name.toLowerCase())) continue;

      const placeGroupCost = place.estimatedCostPerPerson * travellers;

      if (
        place.estimatedCostPerPerson > 0 &&
        accumulatedActivityCost + placeGroupCost > activityBudgetAllowance
      ) {
        continue;
      }

      // Find best day: prefers days with fewer stops, matching zone, and sufficient hours
      let bestDayIdx = -1;
      let bestDayScore = -999;

      for (let d = 0; d < tripDays; d++) {
        const bucket = dayBuckets[d];
        if (bucket.items.length >= maxStopsPerDay) continue;
        if (bucket.hours + place.durationHours > maxHoursPerDay) continue;

        let dayScore = (maxStopsPerDay - bucket.items.length) * 10;
        if (place.zone && (bucket.zoneCounts.get(place.zone) || 0) > 0) {
          dayScore += 8; // Group nearby zones together
        }
        // Avoid two identical bestTime periods when avoidable
        const samePeriodCount = bucket.items.filter((p) => p.bestTime === place.bestTime).length;
        dayScore -= samePeriodCount * 4;

        if (dayScore > bestDayScore) {
          bestDayScore = dayScore;
          bestDayIdx = d;
        }
      }

      if (bestDayIdx >= 0) {
        const bucket = dayBuckets[bestDayIdx];
        bucket.items.push(place);
        bucket.hours += place.durationHours;
        if (place.zone) {
          bucket.zoneCounts.set(place.zone, (bucket.zoneCounts.get(place.zone) || 0) + 1);
        }
        usedIds.add(place.id);
        usedNames.add(place.name.toLowerCase());
        accumulatedActivityCost += placeGroupCost;
      }
    }

    // Pass 2: If any day ended up completely empty because of strict cost filter, fill with free places
    for (let d = 0; d < tripDays; d++) {
      if (dayBuckets[d].items.length === 0) {
        const freeCandidate = scored.find(
          ({ place }) =>
            !usedIds.has(place.id) &&
            !usedNames.has(place.name.toLowerCase()) &&
            place.estimatedCostPerPerson === 0
        );
        if (freeCandidate) {
          dayBuckets[d].items.push(freeCandidate.place);
          usedIds.add(freeCandidate.place.id);
          usedNames.add(freeCandidate.place.name.toLowerCase());
        }
      }
    }

    // Convert day buckets into sequenced ItineraryItems
    const generatedItems: ItineraryItem[] = [];
    dayBuckets.forEach((bucket, dayIdx) => {
      const sortedDayPlaces = [...bucket.items].sort(
        (a, b) => BEST_TIME_ORDER[a.bestTime] - BEST_TIME_ORDER[b.bestTime]
      );
      const periodCounts: Record<Place['bestTime'], number> = {
        Morning: 0,
        Afternoon: 0,
        Evening: 0,
      };

      sortedDayPlaces.forEach((place, seqIdx) => {
        const periodCount = periodCounts[place.bestTime];
        periodCounts[place.bestTime] += 1;
        const reason = buildRecommendationReason(
          place,
          req.trip.interests,
          req.focusInterest,
          place.estimatedCostPerPerson === 0
        );

        generatedItems.push({
          id: `ai-gen-${place.id}-d${dayIdx + 1}-${Date.now()}-${seqIdx}`,
          placeId: place.id,
          name: place.name,
          destinationId: place.destinationId,
          category: place.category,
          day: dayIdx + 1,
          sequence: seqIdx + 1,
          timeSlot: getTimeSlotForBestTime(place.bestTime, periodCount),
          durationHours: place.durationHours,
          costPerPerson: place.estimatedCostPerPerson,
          notes: place.studentDiscountNote || place.shortDescription,
          recommendationReason: reason,
        });
      });
    });

    const metrics = computeBudgetMetricsForPlan(
      req.trip,
      generatedItems,
      effectiveAssumptions,
      tripDays,
      targetTotalBudget
    );

    const warnings: string[] = [];
    if (metrics.isOverBudget) {
      warnings.push(
        `Estimated trip cost (${formatINR(metrics.totalEstimatedTripCost)}) exceeds target budget (${formatINR(targetTotalBudget)}) by ${formatINR(Math.abs(metrics.remainingBudget))}. Fixed stay, transit & food account for ${formatINR(baseSummary.totalEstimatedExpenses)}.`
      );
    }
    if (req.trip.interests.length === 0) {
      warnings.push(
        'No specific interests selected — generated a balanced mix of heritage, food, nature, and culture stops.'
      );
    }

    const tripOverride =
      req.overrideDestinationId || req.overrideDays || req.customTotalBudgetCap !== undefined
        ? {
            destinationId,
            title: `${destInfo.name} AI Student Plan`,
            dailyGroupBudget: Math.round(targetTotalBudget / tripDays),
            returnDate: generateReturnDate(req.trip.departureDate, tripDays),
          }
        : undefined;

    return {
      planId: `plan-${Date.now()}`,
      destinationId,
      tripDays,
      travellers,
      targetTotalBudget,
      items: generatedItems,
      activitiesTotalCost: metrics.activitiesTotalCost,
      totalEstimatedTripCost: metrics.totalEstimatedTripCost,
      perPersonCost: metrics.perPersonCost,
      remainingBudget: metrics.remainingBudget,
      isOverBudget: metrics.isOverBudget,
      summaryText: `Generated ${generatedItems.length} stops across ${tripDays} ${tripDays === 1 ? 'day' : 'days'} in ${destInfo.name} (${formatINR(metrics.activitiesTotalCost)} activities · ${formatINR(metrics.perPersonCost)}/person total).`,
      warnings,
      tripOverride,
      engineSource: 'demo-rule-based',
      operation: 'generate',
    };
  }

  async optimiseForBudget(req: AIOptimisationRequest): Promise<AIGeneratedPlanResult> {
    await new Promise((resolve) => setTimeout(resolve, 280));

    const tripDays = Math.max(1, getTripDays(req.trip.departureDate, req.trip.returnDate));
    const travellers = Math.max(1, req.trip.travellers);
    const targetTotalBudget =
      req.targetTotalBudgetCap ?? req.trip.dailyGroupBudget * tripDays;

    const pool = getDestinationPool(req.trip.destinationId);
    const usedIds = new Set(req.currentItinerary.map((i) => i.placeId).filter(Boolean) as string[]);
    const usedNames = new Set(req.currentItinerary.map((i) => i.name.toLowerCase()));

    let workingItems = [...req.currentItinerary];
    const replacements: string[] = [];

    // Sort paid items descending by cost so we replace the costliest stops first
    const paidItemsDesc = [...workingItems]
      .filter((i) => i.costPerPerson > 0)
      .sort((a, b) => b.costPerPerson - a.costPerPerson);

    const freeOrCheapPool = pool
      .filter((p) => !usedIds.has(p.id) && !usedNames.has(p.name.toLowerCase()))
      .sort((a, b) => a.estimatedCostPerPerson - b.estimatedCostPerPerson);

    for (const paidItem of paidItemsDesc) {
      const currentMetrics = computeBudgetMetricsForPlan(
        req.trip,
        workingItems,
        req.assumptions,
        tripDays,
        targetTotalBudget
      );

      // Stop swapping once under budget and at least 1 swap made, unless aggressive mode requested
      if (!req.aggressive && !currentMetrics.isOverBudget && replacements.length >= 1) {
        break;
      }
      if (req.aggressive && paidItem.costPerPerson < 100 && !currentMetrics.isOverBudget) {
        break;
      }

      const cheaperAltIndex = freeOrCheapPool.findIndex(
        (candidate) => candidate.estimatedCostPerPerson < paidItem.costPerPerson
      );

      if (cheaperAltIndex >= 0) {
        const [alt] = freeOrCheapPool.splice(cheaperAltIndex, 1);
        usedIds.add(alt.id);
        usedNames.add(alt.name.toLowerCase());

        const savingsGroup = (paidItem.costPerPerson - alt.estimatedCostPerPerson) * travellers;
        replacements.push(
          `${paidItem.name} → ${alt.name} (saved ${formatINR(savingsGroup)})`
        );

        workingItems = workingItems.map((item) =>
          item.id === paidItem.id
            ? {
                ...item,
                id: `opt-${alt.id}-${Date.now()}`,
                placeId: alt.id,
                name: alt.name,
                category: alt.category,
                durationHours: alt.durationHours,
                costPerPerson: alt.estimatedCostPerPerson,
                notes: alt.studentDiscountNote || alt.shortDescription,
                recommendationReason: `Budget swap saving ${formatINR(savingsGroup)} for group · ${alt.zone || req.trip.destinationId}`,
              }
            : item
        );
      } else if (currentMetrics.isOverBudget) {
        // If no cheaper replacement exists in pool and still over budget, trim optional paid item if day still has >= 1 stop
        const dayStopsCount = workingItems.filter((i) => i.day === paidItem.day).length;
        if (dayStopsCount > 1) {
          workingItems = workingItems.filter((i) => i.id !== paidItem.id);
          replacements.push(
            `Removed optional paid stop ${paidItem.name} (saved ${formatINR(paidItem.costPerPerson * travellers)})`
          );
        }
      }
    }

    const sequenced = sortAndSequenceDayItems(workingItems);
    const metrics = computeBudgetMetricsForPlan(
      req.trip,
      sequenced,
      req.assumptions,
      tripDays,
      targetTotalBudget
    );

    const warnings: string[] = [];
    if (metrics.isOverBudget) {
      warnings.push(
        `Activities are already minimized, yet total trip cost (${formatINR(metrics.totalEstimatedTripCost)}) remains ${formatINR(Math.abs(metrics.remainingBudget))} above budget due to stay, food, and transit assumptions. Adjust those in Budget Summary to close the gap.`
      );
    }

    const summaryText =
      req.currentItinerary.length === 0
        ? 'Your itinerary currently has 0 stops. Click Generate AI Itinerary to build a budget-fitted schedule.'
        : replacements.length > 0
          ? `Optimised itinerary with ${replacements.length} cost-saving ${replacements.length === 1 ? 'change' : 'changes'}: ${replacements.join('; ')}.`
          : 'All scheduled activities are already at minimum curated cost for this destination.';

    return {
      planId: `opt-plan-${Date.now()}`,
      destinationId: req.trip.destinationId,
      tripDays,
      travellers,
      targetTotalBudget,
      items: sequenced,
      activitiesTotalCost: metrics.activitiesTotalCost,
      totalEstimatedTripCost: metrics.totalEstimatedTripCost,
      perPersonCost: metrics.perPersonCost,
      remainingBudget: metrics.remainingBudget,
      isOverBudget: metrics.isOverBudget,
      summaryText,
      warnings,
      engineSource: 'demo-rule-based',
      operation: 'optimize',
    };
  }

  async modifyDay(req: AIModifyDayRequest): Promise<AIGeneratedPlanResult> {
    await new Promise((resolve) => setTimeout(resolve, 260));

    const tripDays = Math.max(1, getTripDays(req.trip.departureDate, req.trip.returnDate));
    const safeDay = Math.min(Math.max(1, req.targetDay), tripDays);
    const travellers = Math.max(1, req.trip.travellers);
    const targetTotalBudget = req.trip.dailyGroupBudget * tripDays;

    const otherDaysItems = req.currentItinerary.filter((i) => i.day !== safeDay);
    const dayItems = req.currentItinerary
      .filter((i) => i.day === safeDay)
      .sort((a, b) => a.sequence - b.sequence);

    const lowerInstr = (req.instruction || '').toLowerCase();
    const effectiveMode: 'lighten' | 'replan' =
      req.mode === 'lighten' ||
      /(less hectic|less crowded|lighten|fewer|relax|too packed)/i.test(lowerInstr)
        ? 'lighten'
        : 'replan';

    let updatedDayItems: ItineraryItem[] = [];
    let summaryText = '';

    if (effectiveMode === 'lighten') {
      if (dayItems.length <= 2) {
        updatedDayItems = dayItems;
        summaryText = `Day ${safeDay} already has a relaxed pace (${dayItems.length} ${dayItems.length === 1 ? 'stop' : 'stops'}).`;
      } else {
        // Keep the top 2 stops prioritizing lower cost / shorter duration / morning+evening balance
        updatedDayItems = dayItems.slice(0, 2).map((item, idx) => ({
          ...item,
          sequence: idx + 1,
          recommendationReason: item.recommendationReason || `Kept for relaxed Day ${safeDay} pace`,
        }));
        summaryText = `Lightened Day ${safeDay} from ${dayItems.length} stops down to 2 relaxed stops.`;
      }
    } else {
      // Replan target day using unscheduled places from the same destination
      const otherUsedIds = new Set(
        otherDaysItems.map((i) => i.placeId).filter(Boolean) as string[]
      );
      const otherUsedNames = new Set(otherDaysItems.map((i) => i.name.toLowerCase()));
      const currentDayNames = new Set(dayItems.map((i) => i.name.toLowerCase()));

      const pool = getDestinationPool(req.trip.destinationId);
      const freshCandidates = pool.filter(
        (p) => !otherUsedIds.has(p.id) && !otherUsedNames.has(p.name.toLowerCase())
      );

      // Prefer places not currently on that day if available
      const preferredFresh = freshCandidates.filter(
        (p) => !currentDayNames.has(p.name.toLowerCase())
      );
      const sourcePool = preferredFresh.length >= 2 ? preferredFresh : freshCandidates;

      const preferBudget = /(budget|cheap|student|free|affordable|save)/i.test(lowerInstr);
      const preferFood = /(food|eat|market|cafe|street|dining)/i.test(lowerInstr);
      const preferHeritage = /(heritage|historic|fort|palace|museum|temple)/i.test(lowerInstr);
      const preferNature = /(nature|lake|view|waterfall|garden|sunset)/i.test(lowerInstr);
      const preferAdventure = /(adventure|rafting|trek|kayak|bungee|water)/i.test(lowerInstr);

      const ranked = [...sourcePool].sort((a, b) => {
        const scorePlace = (p: Place): number => {
          let s = (p.interests || []).filter((i) => req.trip.interests.includes(i)).length * 10;
          if (preferBudget) s += p.estimatedCostPerPerson === 0 ? 30 : Math.max(0, 20 - Math.round(p.estimatedCostPerPerson / 50));
          if (preferFood && (p.category === 'Food & Markets' || p.interests?.includes('food'))) s += 25;
          if (preferHeritage && (p.category === 'Heritage' || p.interests?.includes('heritage'))) s += 25;
          if (preferNature && (p.category === 'Nature & Views' || p.interests?.includes('nature'))) s += 25;
          if (preferAdventure && (p.category === 'Adventure' || p.interests?.includes('adventure'))) s += 25;
          return s;
        };
        return scorePlace(b) - scorePlace(a) || a.estimatedCostPerPerson - b.estimatedCostPerPerson;
      });

      const chosen = ranked.slice(0, 2).sort(
        (a, b) => BEST_TIME_ORDER[a.bestTime] - BEST_TIME_ORDER[b.bestTime]
      );

      updatedDayItems = chosen.map((place, idx) => ({
        id: `mod-d${safeDay}-${place.id}-${Date.now()}`,
        placeId: place.id,
        name: place.name,
        destinationId: place.destinationId,
        category: place.category,
        day: safeDay,
        sequence: idx + 1,
        timeSlot: getTimeSlotForBestTime(place.bestTime, 0),
        durationHours: place.durationHours,
        costPerPerson: place.estimatedCostPerPerson,
        notes: place.studentDiscountNote || place.shortDescription,
        recommendationReason: buildRecommendationReason(place, req.trip.interests),
      }));

      summaryText = `Re-planned Day ${safeDay} with ${updatedDayItems.length} curated stops in ${DESTINATIONS[req.trip.destinationId].name}.`;
    }

    const merged = sortAndSequenceDayItems([...otherDaysItems, ...updatedDayItems]);
    const metrics = computeBudgetMetricsForPlan(
      req.trip,
      merged,
      req.assumptions,
      tripDays,
      targetTotalBudget
    );

    return {
      planId: `mod-day-${safeDay}-${Date.now()}`,
      destinationId: req.trip.destinationId,
      tripDays,
      travellers,
      targetTotalBudget,
      items: merged,
      activitiesTotalCost: metrics.activitiesTotalCost,
      totalEstimatedTripCost: metrics.totalEstimatedTripCost,
      perPersonCost: metrics.perPersonCost,
      remainingBudget: metrics.remainingBudget,
      isOverBudget: metrics.isOverBudget,
      summaryText,
      warnings: metrics.isOverBudget
        ? [`Total estimated cost exceeds budget by ${formatINR(Math.abs(metrics.remainingBudget))}.`]
        : [],
      engineSource: 'demo-rule-based',
      operation: 'modify-day',
    };
  }

  async processChatCommand(req: AIChatRequest): Promise<AIChatResponse> {
    const trimmed = req.message.trim();
    if (!trimmed) {
      throw new Error('Please type a request or pick one of the quick prompts.');
    }

    const lower = trimmed.toLowerCase();

    // 1. Detect destination mention
    const destinationMatch = (Object.keys(DESTINATIONS) as DestinationId[]).find((id) =>
      lower.includes(id) || lower.includes(DESTINATIONS[id].name.toLowerCase())
    );
    const activeDestId = destinationMatch ?? req.trip.destinationId;
    const activeDestName = DESTINATIONS[activeDestId].name;

    // 2. Detect explicit day count e.g. "3-day", "4 days"
    const daysRegex = /(\d+)\s*[-\s]?\s*days?/i;
    const dayCountMatch = lower.match(daysRegex);
    const parsedDays = dayCountMatch
      ? Math.min(14, Math.max(1, parseInt(dayCountMatch[1], 10)))
      : undefined;

    // 3. Detect explicit budget cap e.g. "under Rs. 15000", "under 15k", "below ₹12,000"
    const budgetRegex = /(?:under|below|within|max|budget)\s*(?:rs\.?|inr|₹)?\s*([\d,]+)\s*(k)?/i;
    const budgetMatch = lower.match(budgetRegex);
    let parsedBudgetCap: number | undefined;
    if (budgetMatch) {
      const numeric = parseInt(budgetMatch[1].replace(/,/g, ''), 10);
      if (!Number.isNaN(numeric) && numeric > 0) {
        parsedBudgetCap = budgetMatch[2] ? numeric * 1000 : numeric;
      }
    }

    // 4. Detect specific day number for crowd reduction / editing e.g. "day 2 less crowded"
    const specificDayMatch = lower.match(/day\s*(\d+)/i);
    const targetSpecificDay = specificDayMatch ? parseInt(specificDayMatch[1], 10) : undefined;

    if (
      targetSpecificDay &&
      (lower.includes('less crowded') ||
        lower.includes('lighter') ||
        lower.includes('fewer') ||
        lower.includes('relax') ||
        lower.includes('too packed') ||
        lower.includes('replan') ||
        lower.includes('re-plan') ||
        lower.includes('change') ||
        lower.includes('refresh') ||
        lower.includes('swap'))
    ) {
      const tripDays = Math.max(1, getTripDays(req.trip.departureDate, req.trip.returnDate));
      if (targetSpecificDay < 1 || targetSpecificDay > tripDays) {
        return {
          reply: `Your current trip has ${tripDays} ${tripDays === 1 ? 'day' : 'days'}. Ask about Day 1 to Day ${tripDays} to modify the schedule.`,
          engineSource: 'demo-rule-based',
        };
      }
      const mode =
        lower.includes('replan') ||
        lower.includes('re-plan') ||
        lower.includes('change') ||
        lower.includes('refresh') ||
        lower.includes('swap')
          ? 'replan'
          : 'lighten';
      const plan = await this.modifyDay({
        trip: req.trip,
        currentItinerary: req.currentItinerary,
        assumptions: req.assumptions,
        targetDay: targetSpecificDay,
        mode,
      });
      return {
        reply: `${plan.summaryText} Review the updated schedule below and click "Apply Full Itinerary" to update your timeline and budget.`,
        planPreview: plan,
        engineSource: 'demo-rule-based',
      };
    }

    // 5. Budget-friendly food places query
    if (
      (lower.includes('food') || lower.includes('eat') || lower.includes('cafe') || lower.includes('dining')) &&
      (lower.includes('suggest') ||
        lower.includes('budget') ||
        lower.includes('cheap') ||
        lower.includes('places') ||
        lower.includes('spot') ||
        lower.includes('recommend') ||
        lower.includes('best') ||
        lower.includes('street'))
    ) {
      const pool = getDestinationPool(activeDestId);
      const foodPlaces = pool
        .filter((p) => p.category === 'Food & Markets' || p.interests?.includes('food'))
        .sort((a, b) => a.estimatedCostPerPerson - b.estimatedCostPerPerson);

      return {
        reply: `Here are the top student-budget food and market spots curated for ${activeDestName}. Click "Add to Day" on any card to include it without duplicates.`,
        suggestedPlaces: foodPlaces.slice(0, 3),
        engineSource: 'demo-rule-based',
      };
    }

    // 6. Replace expensive activities with free/cheaper alternatives
    if (
      lower.includes('replace expensive') ||
      lower.includes('free alternative') ||
      lower.includes('optimise budget') ||
      lower.includes('optimize budget') ||
      lower.includes('cheaper') ||
      lower.includes('save money')
    ) {
      const plan = await this.optimiseForBudget({
        trip: req.trip,
        currentItinerary: req.currentItinerary,
        assumptions: req.assumptions,
        targetTotalBudgetCap: parsedBudgetCap,
        aggressive: true,
      });
      return {
        reply: `${plan.summaryText} New total trip estimate: ${formatINR(plan.totalEstimatedTripCost)} (${formatINR(plan.perPersonCost)}/person).`,
        planPreview: plan,
        engineSource: 'demo-rule-based',
      };
    }

    // 7. Interest-focused plan ("Include more heritage places", "More adventure", etc.)
    const interestKeywords: { keyword: string; interest: TravelInterest }[] = [
      { keyword: 'heritage', interest: 'heritage' },
      { keyword: 'fort', interest: 'heritage' },
      { keyword: 'adventure', interest: 'adventure' },
      { keyword: 'rafting', interest: 'adventure' },
      { keyword: 'food', interest: 'food' },
      { keyword: 'nature', interest: 'nature' },
      { keyword: 'waterfall', interest: 'nature' },
      { keyword: 'shopping', interest: 'shopping' },
      { keyword: 'market', interest: 'shopping' },
      { keyword: 'culture', interest: 'culture' },
    ];
    const matchedInterest = interestKeywords.find((k) => lower.includes(k.keyword))?.interest;

    // 8. Full plan generation (for "Plan a 3-day Jaipur trip under Rs. 15000", "Include more heritage", etc.)
    const plan = await this.generateItinerary({
      trip: req.trip,
      assumptions: req.assumptions,
      overrideDestinationId: destinationMatch,
      overrideDays: parsedDays,
      customTotalBudgetCap: parsedBudgetCap,
      focusInterest: matchedInterest,
    });

    const focusNote = matchedInterest
      ? ` prioritizing ${matchedInterest} attractions`
      : '';
    const budgetNote = parsedBudgetCap
      ? ` against a ${formatINR(parsedBudgetCap)} budget cap`
      : '';

    return {
      reply: `Built a ${plan.tripDays}-day ${activeDestName} itinerary${focusNote}${budgetNote}. ${plan.summaryText}`,
      planPreview: plan,
      engineSource: 'demo-rule-based',
    };
  }
}

class NonFallbackAuthOrValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonFallbackAuthOrValidationError';
  }
}

const CLIENT_AI_TIMEOUT_MS = 32_000;

export class GeminiBackendPlannerService implements AIPlannerProvider {
  public readonly mode = 'gemini-backend' as const;
  public readonly engineLabel =
    'Gemini AI Travel Suite (All Modes · Fallback Ready)';
  private readonly fallbackPlanner: RuleBasedDemoPlannerService;

  constructor(fallbackPlanner = new RuleBasedDemoPlannerService()) {
    this.fallbackPlanner = fallbackPlanner;
  }

  private async postAiJson<TReq, TRes>(
    endpoint: string,
    body: TReq,
    unauthenticatedMessage: string
  ): Promise<TRes> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new NonFallbackAuthOrValidationError(unauthenticatedMessage);
    }

    const idToken = await currentUser.getIdToken();
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), CLIENT_AI_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      const errMsg =
        payload &&
        typeof payload === 'object' &&
        'error' in payload &&
        typeof (payload as { error?: unknown }).error === 'string'
          ? (payload as { error: string }).error
          : `Server responded with status ${response.status}`;

      // Never fall back on auth/authorization (401/403) or payload validation (400/413/415) failures
      if (response.status === 401 || response.status === 403) {
        throw new NonFallbackAuthOrValidationError(
          errMsg || 'Authentication failed. Please sign in again.'
        );
      }

      if (response.status === 400 || response.status === 413 || response.status === 415) {
        throw new NonFallbackAuthOrValidationError(errMsg);
      }

      if (!response.ok || !payload || typeof payload !== 'object') {
        throw new Error(errMsg);
      }

      return payload as TRes;
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  private async postAiEndpoint<TReq>(
    endpoint: string,
    body: TReq,
    unauthenticatedMessage: string
  ): Promise<AIGeneratedPlanResult> {
    const result = await this.postAiJson<TReq, AIGeneratedPlanResult>(
      endpoint,
      body,
      unauthenticatedMessage
    );
    return {
      ...result,
      engineSource: 'gemini-backend',
    };
  }

  async generateItinerary(req: AIGenerationRequest): Promise<AIGeneratedPlanResult> {
    try {
      const result = await this.postAiEndpoint(
        '/api/ai/generate',
        req,
        'Authentication required. Please sign in to generate an AI itinerary.'
      );
      return {
        ...result,
        operation: result.operation ?? 'generate',
      };
    } catch (err) {
      if (err instanceof NonFallbackAuthOrValidationError) {
        throw new Error(err.message);
      }

      const fallbackReason =
        err instanceof Error && err.name === 'AbortError'
          ? 'Gemini backend request timed out.'
          : err instanceof Error && err.message
            ? err.message
            : 'Gemini backend is temporarily unavailable.';

      console.warn(
        `[aiPlannerService] Falling back to RuleBasedDemoPlannerService (generate): ${fallbackReason}`
      );

      const fallbackPlan = await this.fallbackPlanner.generateItinerary(req);
      return {
        ...fallbackPlan,
        engineSource: 'demo-rule-based',
        operation: 'generate',
        fallbackReason,
      };
    }
  }

  async optimiseForBudget(req: AIOptimisationRequest): Promise<AIGeneratedPlanResult> {
    try {
      const result = await this.postAiEndpoint(
        '/api/ai/optimize',
        req,
        'Authentication required. Please sign in to optimise your itinerary with AI.'
      );
      return {
        ...result,
        operation: result.operation ?? 'optimize',
      };
    } catch (err) {
      if (err instanceof NonFallbackAuthOrValidationError) {
        throw new Error(err.message);
      }

      const fallbackReason =
        err instanceof Error && err.name === 'AbortError'
          ? 'Gemini backend request timed out.'
          : err instanceof Error && err.message
            ? err.message
            : 'Gemini backend is temporarily unavailable.';

      console.warn(
        `[aiPlannerService] Falling back to RuleBasedDemoPlannerService (optimize): ${fallbackReason}`
      );

      const fallbackPlan = await this.fallbackPlanner.optimiseForBudget(req);
      return {
        ...fallbackPlan,
        engineSource: 'demo-rule-based',
        operation: 'optimize',
        fallbackReason,
      };
    }
  }

  async modifyDay(req: AIModifyDayRequest): Promise<AIGeneratedPlanResult> {
    try {
      const result = await this.postAiEndpoint(
        '/api/ai/modify-day',
        req,
        'Authentication required. Please sign in to modify a day with AI.'
      );
      return {
        ...result,
        operation: result.operation ?? 'modify-day',
      };
    } catch (err) {
      if (err instanceof NonFallbackAuthOrValidationError) {
        throw new Error(err.message);
      }

      const fallbackReason =
        err instanceof Error && err.name === 'AbortError'
          ? 'Gemini backend request timed out.'
          : err instanceof Error && err.message
            ? err.message
            : 'Gemini backend is temporarily unavailable.';

      console.warn(
        `[aiPlannerService] Falling back to RuleBasedDemoPlannerService (modify-day): ${fallbackReason}`
      );

      const fallbackPlan = await this.fallbackPlanner.modifyDay(req);
      return {
        ...fallbackPlan,
        engineSource: 'demo-rule-based',
        operation: 'modify-day',
        fallbackReason,
      };
    }
  }

  async processChatCommand(req: AIChatRequest): Promise<AIChatResponse> {
    try {
      const rawResponse = await this.postAiJson<AIChatRequest, AIChatResponse>(
        '/api/ai/chat',
        req,
        'Authentication required. Please sign in to use AI Travel Chat.'
      );

      const allCatalogPlaces = (Object.keys(DESTINATIONS) as DestinationId[]).flatMap(
        (id) => getDestinationPool(id)
      );
      const placeById = new Map(allCatalogPlaces.map((p) => [p.id, p]));

      const resolvedPlaces: Place[] = [];
      if (Array.isArray(rawResponse.suggestedPlaceIds)) {
        for (const id of rawResponse.suggestedPlaceIds) {
          const matched = placeById.get(id);
          if (matched && !resolvedPlaces.some((p) => p.id === matched.id)) {
            resolvedPlaces.push(matched);
          }
        }
      }

      return {
        ...rawResponse,
        ...(resolvedPlaces.length > 0
          ? { suggestedPlaces: resolvedPlaces }
          : {}),
        engineSource: 'gemini-backend',
      };
    } catch (err) {
      if (err instanceof NonFallbackAuthOrValidationError) {
        throw new Error(err.message);
      }

      const fallbackReason =
        err instanceof Error && err.name === 'AbortError'
          ? 'Gemini chat request timed out.'
          : err instanceof Error && err.message
            ? err.message
            : 'Gemini backend is temporarily unavailable.';

      console.warn(
        `[aiPlannerService] Falling back to RuleBasedDemoPlannerService (chat): ${fallbackReason}`
      );

      const fallbackResponse = await this.fallbackPlanner.processChatCommand(req);
      return {
        ...fallbackResponse,
        engineSource: 'demo-rule-based',
        fallbackReason,
      };
    }
  }
}

export const aiPlannerService: AIPlannerProvider = new GeminiBackendPlannerService();
