import { DESTINATIONS } from '../data/sampleData';
import {
  BudgetAssumptions,
  DestinationWeatherResult,
  ItineraryItem,
  TripConfig,
} from '../types/trip';
import {
  calculateBudgetSummary,
  formatDateShort,
  formatINR,
  getDayDateLabel,
  getTripDays,
} from '../utils/budget';
import {
  computeExpenseSplitSummary,
  formatExactINR,
  loadTripExpenseState,
} from '../utils/expenseSplitter';
import { matchWeatherToTripDates } from '../services/weatherService';

interface PrintableTripReportProps {
  trip: TripConfig;
  itinerary: ItineraryItem[];
  assumptions: BudgetAssumptions;
  userId: string;
  userName?: string;
  weather?: DestinationWeatherResult | null;
}

export function PrintableTripReport({
  trip,
  itinerary,
  assumptions,
  userId,
  userName,
  weather,
}: PrintableTripReportProps) {
  const dest = DESTINATIONS[trip.destinationId];
  const budgetSummary = calculateBudgetSummary(trip, itinerary, assumptions);
  const tripDays = Math.max(1, getTripDays(trip.departureDate, trip.returnDate));

  const expenseState = loadTripExpenseState(
    userId,
    trip.id,
    trip.travellers,
    userName
  );
  const expenseSummary = computeExpenseSplitSummary(
    expenseState.travellers,
    expenseState.expenses
  );

  // Strict check: only show weather if current, valid, and available
  const hasValidWeather = Boolean(
    weather &&
      weather.available &&
      weather.current &&
      typeof weather.current.temperatureC === 'number' &&
      Number.isFinite(weather.current.temperatureC)
  );

  const weatherMatch = hasValidWeather
    ? matchWeatherToTripDates(weather ?? null, trip)
    : null;

  const dayGroups = Array.from({ length: tripDays }, (_, idx) => {
    const dayNum = idx + 1;
    const stops = itinerary
      .filter((item) => item.day === dayNum)
      .sort((a, b) => a.sequence - b.sequence);
    return {
      dayNum,
      dateLabel: getDayDateLabel(trip.departureDate, dayNum),
      stops,
      forecastMatch: weatherMatch?.tripMatches.find((m) => m.day === dayNum) ?? null,
    };
  });

  return (
    <article
      id="printable-trip-report"
      aria-label={`Printable travel report for ${trip.title}`}
      className="hidden print:block bg-white text-slate-900 p-0 max-w-none font-sans"
    >
      {/* Print Cover / Header */}
      <header className="border-b-2 border-slate-900 pb-5 mb-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-800">
              AI Travel Planner · Trip Report
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
              {trip.title}
            </h1>
            <p className="mt-1 text-sm text-slate-700">
              {dest.name}, {dest.state} — {dest.tagline}
            </p>
          </div>
          <div className="text-right text-xs text-slate-600">
            <p className="font-semibold text-slate-900">Group Summary</p>
            <p className="mt-0.5 tabular-nums">
              {formatDateShort(trip.departureDate)} – {formatDateShort(trip.returnDate)}
            </p>
            <p className="tabular-nums">
              {tripDays} {tripDays === 1 ? 'day' : 'days'} ({budgetSummary.nights}{' '}
              {budgetSummary.nights === 1 ? 'night' : 'nights'}) · {trip.travellers}{' '}
              {trip.travellers === 1 ? 'traveller' : 'travellers'}
            </p>
          </div>
        </div>
      </header>

      {/* Validated Weather Block (only when current, valid & available) */}
      {hasValidWeather && weather?.current && (
        <section className="mb-6 p-4 rounded-xl border border-slate-300 bg-slate-50 break-inside-avoid">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-wide text-slate-900">
                Destination Weather ({dest.name})
              </h2>
              <p className="text-xs text-slate-700 mt-0.5">
                Current: <strong>{weather.current.temperatureC}°C</strong> (
                {weather.current.condition.label})
                {weather.current.feelsLikeC !== null
                  ? ` · Feels like ${weather.current.feelsLikeC}°C`
                  : ''}
                {weather.current.humidityPercent !== null
                  ? ` · Humidity ${weather.current.humidityPercent}%`
                  : ''}
                {weather.current.windSpeedKmh !== null
                  ? ` · Wind ${weather.current.windSpeedKmh} km/h`
                  : ''}
              </p>
            </div>
            <p className="text-[11px] text-slate-600">
              Source: Open-Meteo.com · {weatherMatch && weatherMatch.matchedCount > 0
                ? `${weatherMatch.matchedCount} trip ${
                    weatherMatch.matchedCount === 1 ? 'day' : 'days'
                  } inside forecast window`
                : 'Trip dates outside 14-day forecast window'}
            </p>
          </div>
        </section>
      )}

      {/* Day-wise Itinerary */}
      <section className="mb-7 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900 border-b border-slate-300 pb-1.5">
          Day-Wise Itinerary ({itinerary.length}{' '}
          {itinerary.length === 1 ? 'stop' : 'stops'})
        </h2>

        {itinerary.length === 0 ? (
          <p className="text-xs text-slate-600">
            No scheduled stops have been added to this itinerary yet.
          </p>
        ) : (
          <div className="space-y-4">
            {dayGroups.map((day) => (
              <div
                key={day.dayNum}
                className="border border-slate-300 rounded-xl p-4 break-inside-avoid"
              >
                <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Day {day.dayNum} · {day.dateLabel}
                  </h3>
                  {day.forecastMatch?.inForecastWindow && day.forecastMatch.forecast && (
                    <span className="text-xs text-slate-700 tabular-nums">
                      Forecast: {day.forecastMatch.forecast.condition.label} (
                      {day.forecastMatch.forecast.tempMinC}°–
                      {day.forecastMatch.forecast.tempMaxC}°C)
                    </span>
                  )}
                </div>

                {day.stops.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Open day — no activities scheduled.
                  </p>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-600 border-b border-slate-200">
                        <th className="py-1.5 pr-3 font-semibold w-24">Time</th>
                        <th className="py-1.5 pr-3 font-semibold">Activity &amp; Location</th>
                        <th className="py-1.5 pr-3 font-semibold w-28">Category</th>
                        <th className="py-1.5 pr-3 font-semibold w-16 text-right">Duration</th>
                        <th className="py-1.5 font-semibold w-24 text-right">Entry / Person</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {day.stops.map((stop) => (
                        <tr key={stop.id}>
                          <td className="py-2 pr-3 font-mono text-slate-700 align-top">
                            {stop.timeSlot || 'Flexible'}
                          </td>
                          <td className="py-2 pr-3 align-top">
                            <p className="font-semibold text-slate-900">
                              {stop.name}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {dest.name}, {dest.state}
                              {stop.notes ? ` · ${stop.notes}` : ''}
                            </p>
                          </td>
                          <td className="py-2 pr-3 text-slate-700 align-top">
                            {stop.category}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-700 align-top">
                            {stop.durationHours}h
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums text-slate-900 align-top">
                            {stop.costPerPerson === 0 ? 'Free' : formatINR(stop.costPerPerson)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Budget Summary in INR */}
      <section className="mb-7 border border-slate-300 rounded-xl p-4 break-inside-avoid">
        <h2 className="font-display text-base font-bold text-slate-900 mb-3">
          Planned Budget Summary (INR)
        </h2>

        <div className="grid grid-cols-4 gap-3 mb-4 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-600">Target Trip Budget</p>
            <p className="mt-1 font-mono font-bold text-sm text-slate-900 tabular-nums">
              {formatINR(budgetSummary.totalTripBudget)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-600">Estimated Total</p>
            <p className="mt-1 font-mono font-bold text-sm text-slate-900 tabular-nums">
              {formatINR(budgetSummary.totalEstimatedExpenses)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-600">Per-Person Total</p>
            <p className="mt-1 font-mono font-bold text-sm text-slate-900 tabular-nums">
              {formatINR(budgetSummary.perPersonTotal)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-600">
              {budgetSummary.isOverBudget ? 'Over Cap' : 'Remaining'}
            </p>
            <p className="mt-1 font-mono font-bold text-sm text-slate-900 tabular-nums">
              {formatINR(Math.abs(budgetSummary.remainingBudget))}
            </p>
          </div>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-300 text-slate-600">
              <th className="py-1.5 text-left font-semibold">Category</th>
              <th className="py-1.5 text-left font-semibold">Notes</th>
              <th className="py-1.5 text-right font-semibold">Group Total</th>
              <th className="py-1.5 text-right font-semibold">Per Person</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {budgetSummary.categories.map((cat) => (
              <tr key={cat.key}>
                <td className="py-1.5 font-semibold text-slate-900">{cat.label}</td>
                <td className="py-1.5 text-slate-600">{cat.detail}</td>
                <td className="py-1.5 text-right font-mono tabular-nums text-slate-800">
                  {formatINR(cat.amount)}
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatINR(cat.perPerson)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Logged Expense Splitter Summary (only when logged expenses exist) */}
      {expenseSummary.expenseCount > 0 && (
        <section className="mb-6 border border-slate-300 rounded-xl p-4 break-inside-avoid">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Logged Group Expenses &amp; Balances
            </h2>
            <span className="text-xs font-mono font-semibold text-slate-800 tabular-nums">
              Total Logged: {formatExactINR(expenseSummary.totalExpensesInr)} (
              {expenseSummary.expenseCount}{' '}
              {expenseSummary.expenseCount === 1 ? 'item' : 'items'})
            </span>
          </div>

          <table className="w-full text-xs mb-3">
            <thead>
              <tr className="border-b border-slate-300 text-slate-600">
                <th className="py-1.5 text-left font-semibold">Traveller</th>
                <th className="py-1.5 text-right font-semibold">Paid</th>
                <th className="py-1.5 text-right font-semibold">Fair Share</th>
                <th className="py-1.5 text-right font-semibold">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {expenseSummary.travellerBalances.map((row) => (
                <tr key={row.name}>
                  <td className="py-1.5 font-semibold text-slate-900">{row.name}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums text-slate-700">
                    {formatExactINR(row.totalPaidInr)}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums text-slate-700">
                    {formatExactINR(row.totalShareInr)}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {row.netBalancePaise > 0
                      ? `Gets ${formatExactINR(row.netBalanceInr)}`
                      : row.netBalancePaise < 0
                        ? `Owes ${formatExactINR(Math.abs(row.netBalanceInr))}`
                        : 'Settled'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {expenseSummary.settlements.length > 0 && (
            <div className="pt-2 border-t border-slate-200 text-xs">
              <p className="font-semibold text-slate-900 mb-1">
                Suggested Settlements:
              </p>
              <p className="text-slate-700">
                {expenseSummary.settlements
                  .map(
                    (s) =>
                      `${s.from} pays ${s.to} ${formatExactINR(s.amountInr)}`
                  )
                  .join(' · ')}
              </p>
            </div>
          )}
        </section>
      )}

      <footer className="pt-3 border-t border-slate-300 text-[11px] text-slate-600 flex items-center justify-between">
        <span>Generated via AI Travel Planner · Read-only printable report</span>
        <span>Save as PDF via browser print dialog</span>
      </footer>
    </article>
  );
}
