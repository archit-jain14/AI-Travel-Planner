import {
  BudgetAssumptions,
  BudgetSummaryMetrics,
  CategoryBreakdownItem,
  DailyExpensePoint,
  ItineraryItem,
  TripConfig,
} from '../types/trip';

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

export function offsetLocalDateISO(offsetDays: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return formatLocalDateISO(d);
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

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function getDayDateLabel(departureDate: string, dayNumber: number): string {
  if (!departureDate) return `Day ${dayNumber}`;
  const start = new Date(`${departureDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return `Day ${dayNumber}`;
  start.setDate(start.getDate() + (dayNumber - 1));
  return start.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function calculateBudgetSummary(
  trip: TripConfig,
  itinerary: ItineraryItem[],
  assumptions: BudgetAssumptions
): BudgetSummaryMetrics {
  const tripDays = Math.max(1, getTripDays(trip.departureDate, trip.returnDate));
  const nights = Math.max(0, tripDays - 1);
  const travellers = Math.max(1, trip.travellers);

  const totalTripBudget = Math.round(trip.dailyGroupBudget * tripDays);

  const transportTotal = Math.round(Math.max(0, assumptions.transportTotal));
  const accommodationTotal = Math.round(
    Math.max(0, assumptions.accommodationPerNightPerPerson * nights * travellers)
  );
  const foodTotal = Math.round(
    Math.max(0, assumptions.foodPerDayPerPerson * tripDays * travellers)
  );
  const activitiesTotal = Math.round(
    itinerary.reduce(
      (sum, item) => sum + Math.max(0, item.costPerPerson) * travellers,
      0
    )
  );
  const miscTotal = Math.round(Math.max(0, assumptions.miscTotal));

  const totalEstimatedExpenses =
    transportTotal + accommodationTotal + foodTotal + activitiesTotal + miscTotal;

  const remainingBudget = totalTripBudget - totalEstimatedExpenses;
  const utilizationPercent =
    totalTripBudget > 0 ? Math.round((totalEstimatedExpenses / totalTripBudget) * 100) : 0;

  const safeDiv = totalEstimatedExpenses > 0 ? totalEstimatedExpenses : 1;

  const categories: CategoryBreakdownItem[] = [
    {
      key: 'transport',
      label: 'Transport',
      amount: transportTotal,
      perPerson: Math.round(transportTotal / travellers),
      percentage: totalEstimatedExpenses > 0 ? Math.round((transportTotal / safeDiv) * 100) : 0,
      color: '#102A43',
      detail: 'Intercity bus/rail + local shared autos',
    },
    {
      key: 'accommodation',
      label: 'Accommodation',
      amount: accommodationTotal,
      perPerson: Math.round(accommodationTotal / travellers),
      percentage: totalEstimatedExpenses > 0 ? Math.round((accommodationTotal / safeDiv) * 100) : 0,
      color: '#167D83',
      detail: `${nights} ${nights === 1 ? 'night' : 'nights'} · Hostel dorms / homestay`,
    },
    {
      key: 'food',
      label: 'Food & Dining',
      amount: foodTotal,
      perPerson: Math.round(foodTotal / travellers),
      percentage: totalEstimatedExpenses > 0 ? Math.round((foodTotal / safeDiv) * 100) : 0,
      color: '#F4A261',
      detail: `${formatINR(assumptions.foodPerDayPerPerson)}/person/day`,
    },
    {
      key: 'activities',
      label: 'Activities & Entry',
      amount: activitiesTotal,
      perPerson: Math.round(activitiesTotal / travellers),
      percentage: totalEstimatedExpenses > 0 ? Math.round((activitiesTotal / safeDiv) * 100) : 0,
      color: '#2A9D8F',
      detail: `${itinerary.length} scheduled ${itinerary.length === 1 ? 'stop' : 'stops'}`,
    },
    {
      key: 'misc',
      label: 'Miscellaneous',
      amount: miscTotal,
      perPerson: Math.round(miscTotal / travellers),
      percentage: totalEstimatedExpenses > 0 ? Math.round((miscTotal / safeDiv) * 100) : 0,
      color: '#64748B',
      detail: 'Buffer, water, locker & emergency reserve',
    },
  ];

  // Distribute fixed trip costs (transport + accommodation + food + misc) across days
  // using integer division + remainder so the sum of all daily bars equals totalEstimatedExpenses exactly.
  const fixedGroupTotal = transportTotal + accommodationTotal + foodTotal + miscTotal;
  const basePerDay = Math.floor(fixedGroupTotal / tripDays);
  const remainderRupees = fixedGroupTotal - basePerDay * tripDays;

  const dailyExpenses: DailyExpensePoint[] = Array.from({ length: tripDays }, (_, idx) => {
    const dayNum = idx + 1;
    const activitiesCost = Math.round(
      itinerary
        .filter((item) => item.day === dayNum)
        .reduce((sum, item) => sum + Math.max(0, item.costPerPerson) * travellers, 0)
    );

    const stayAndFoodCost = basePerDay + (idx < remainderRupees ? 1 : 0);
    const totalDayCost = activitiesCost + stayAndFoodCost;

    return {
      day: dayNum,
      dateLabel: getDayDateLabel(trip.departureDate, dayNum),
      activitiesCost,
      stayAndFoodCost,
      totalDayCost,
      budgetCap: trip.dailyGroupBudget,
      isOverBudget: totalDayCost > trip.dailyGroupBudget,
    };
  });

  return {
    tripDays,
    nights,
    totalTripBudget,
    totalEstimatedExpenses,
    remainingBudget,
    utilizationPercent,
    perPersonTotal: Math.round(totalEstimatedExpenses / travellers),
    perPersonPerDay: Math.round(totalEstimatedExpenses / travellers / tripDays),
    isOverBudget: remainingBudget < 0,
    categories,
    dailyExpenses,
  };
}
