import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Printer,
  RotateCcw,
  Share2,
} from 'lucide-react';
import type { ThemeMode } from '../App';
import { DESTINATIONS } from '../data/sampleData';
import { BUDGET_CHART_PALETTE, THEME_TOKENS } from '../styles/themeTokens';
import {
  BudgetAssumptions,
  ItineraryItem,
  PageId,
  TripConfig,
} from '../types/trip';
import { calculateBudgetSummary, formatINR } from '../utils/budget';
import { shareTripSummary } from '../utils/tripSharing';
import { ExpenseSplitterPanel } from './ExpenseSplitterPanel';

interface BudgetSummaryPageProps {
  trip: TripConfig;
  itinerary: ItineraryItem[];
  assumptions: BudgetAssumptions;
  onUpdateAssumptions: (next: BudgetAssumptions) => void;
  onResetAssumptions: () => void;
  onNavigate: (page: PageId) => void;
  theme?: ThemeMode;
  userId?: string;
  userName?: string;
  onPrintTrip?: () => Promise<void> | void;
}

function getCategoryChartColor(
  key: string,
  fallbackColor: string,
  theme: ThemeMode
): string {
  const palette = BUDGET_CHART_PALETTE[theme] as Record<string, string>;
  return palette[key] ?? fallbackColor;
}

export function BudgetSummaryPage({
  trip,
  itinerary,
  assumptions,
  onUpdateAssumptions,
  onResetAssumptions,
  onNavigate,
  theme = 'dark',
  userId = 'local-session',
  userName,
  onPrintTrip,
}: BudgetSummaryPageProps) {
  const [hoveredCategoryKey, setHoveredCategoryKey] = useState<string | null>(null);
  const [pinnedCategoryKey, setPinnedCategoryKey] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [pinnedDay, setPinnedDay] = useState<number | null>(null);
  const [copiedSplit, setCopiedSplit] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const summary = useMemo(
    () => calculateBudgetSummary(trip, itinerary, assumptions),
    [trip, itinerary, assumptions]
  );

  const dest = DESTINATIONS[trip.destinationId];

  // Donut Chart Geometry (SVG stroke-dasharray rings)
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const totalNonZero = summary.totalEstimatedExpenses > 0 ? summary.totalEstimatedExpenses : 1;

  const donutSegments = useMemo(() => {
    let cumulativeFraction = 0;
    return summary.categories.map((cat) => {
      const fraction = cat.amount / totalNonZero;
      const strokeLength = fraction * circumference;
      const strokeOffset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;
      return {
        ...cat,
        displayColor: getCategoryChartColor(cat.key, cat.color, theme),
        strokeLength,
        strokeOffset,
      };
    });
  }, [summary.categories, totalNonZero, circumference, theme]);

  const activeCategoryKey = hoveredCategoryKey ?? pinnedCategoryKey;
  const activeHoveredCategory = summary.categories.find(
    (c) => c.key === activeCategoryKey
  );
  const activeDay = hoveredDay ?? pinnedDay;

  const maxDailyValue = useMemo(() => {
    const highestBar = Math.max(
      ...summary.dailyExpenses.map((d) => d.totalDayCost),
      trip.dailyGroupBudget,
      1000
    );
    return Math.ceil(highestBar / 500) * 500;
  }, [summary.dailyExpenses, trip.dailyGroupBudget]);

  const handleCopySplit = async () => {
    const lines = [
      `${trip.title} (${dest.name}) — Student Group Split`,
      `Dates: ${trip.departureDate} to ${trip.returnDate} (${summary.tripDays} days)`,
      `Travellers: ${trip.travellers}`,
      `Total Budget: ${formatINR(summary.totalTripBudget)}`,
      `Estimated Spend: ${formatINR(summary.totalEstimatedExpenses)}`,
      `Per-Person Total: ${formatINR(summary.perPersonTotal)} (${formatINR(summary.perPersonPerDay)}/day)`,
      '',
      'Category Breakdown (Per Person):',
      ...summary.categories.map(
        (c) => `- ${c.label}: ${formatINR(c.perPerson)} (Group: ${formatINR(c.amount)})`
      ),
    ];

    const text = lines.join('\n');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedSplit(true);
        window.setTimeout(() => setCopiedSplit(false), 2000);
        return;
      }
    } catch {
      // Fall back to execCommand below
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) {
        setCopiedSplit(true);
        window.setTimeout(() => setCopiedSplit(false), 2000);
      }
    } catch {
      setCopiedSplit(false);
    }
  };

  const handleShareTrip = async () => {
    const result = await shareTripSummary(trip, itinerary, summary);
    if (result.method === 'cancelled') return;
    setShareFeedback({
      type: result.ok ? 'success' : 'error',
      message: result.message,
    });
  };

  const handleExportPdf = async () => {
    if (onPrintTrip) {
      await onPrintTrip();
      return;
    }
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-line pb-6">
        <div>
          <p className="text-xs font-medium text-accent-ink">
            Live INR Financial Overview · {dest.name} · {summary.tripDays}{' '}
            {summary.tripDays === 1 ? 'Day' : 'Days'}
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Budget Summary
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Activities sync directly from your {itinerary.length}-stop itinerary. Adjust transport, stay, food, or log actual group expenses below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopySplit}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {copiedSplit ? (
              <>
                <Check className="w-3.5 h-3.5 text-accent-ink" />
                <span>Copied Split Summary</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-ink-secondary" />
                <span>Copy Group Split</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleShareTrip()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Share2 className="w-3.5 h-3.5 text-accent-ink" />
            <span>Share Trip</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Printer className="w-3.5 h-3.5 text-accent-ink" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('itinerary')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <span>Edit Itinerary</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {shareFeedback && (
        <div
          role={shareFeedback.type === 'error' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs sm:text-sm ${
            shareFeedback.type === 'error'
              ? 'bg-status-danger-bg border-[var(--status-danger-border)] text-status-danger'
              : 'bg-accent-tint border-line-accent/60 text-ink'
          }`}
        >
          <span>{shareFeedback.message}</span>
          <button
            type="button"
            onClick={() => setShareFeedback(null)}
            className="text-xs font-medium text-ink-secondary hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top 4 KPI Cards */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-surface border border-line rounded-2xl p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-ink-secondary">
            Total Trip Budget
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
            {formatINR(summary.totalTripBudget)}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
            {formatINR(trip.dailyGroupBudget)} / day × {summary.tripDays}{' '}
            {summary.tripDays === 1 ? 'day' : 'days'}
          </p>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-ink-secondary">
            Estimated Expenses
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
            {formatINR(summary.totalEstimatedExpenses)}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
            {summary.utilizationPercent}% of planned budget used
          </p>
        </div>

        <div
          className={`border rounded-2xl p-5 shadow-[var(--shadow-card)] ${
            summary.isOverBudget
              ? 'bg-status-danger-bg border-[var(--status-danger-border)]'
              : 'bg-accent-tint border-line-accent/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink-secondary">
              Remaining Budget
            </p>
            {summary.isOverBudget ? (
              <AlertTriangle className="w-4 h-4 text-status-danger shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-accent-ink shrink-0" />
            )}
          </div>
          <p
            className={`mt-2 font-display text-2xl font-bold tabular-nums ${
              summary.isOverBudget
                ? 'text-status-danger'
                : 'text-ink'
            }`}
          >
            {formatINR(summary.remainingBudget)}
          </p>
          <p
            className={`mt-1.5 text-xs font-medium ${
              summary.isOverBudget
                ? 'text-status-danger'
                : 'text-accent-ink'
            }`}
          >
            {summary.isOverBudget
              ? `Over budget by ${formatINR(Math.abs(summary.remainingBudget))}`
              : 'Within target group budget'}
          </p>
        </div>

        <div className="bg-hero border border-line-accent/40 text-[#E7F2F0] rounded-2xl p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[#BDD1CE]">
            Per-Person Cost
          </p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[#E7F2F0]">
            {formatINR(summary.perPersonTotal)}
          </p>
          <p className="mt-1.5 text-xs text-[#5EEAD4] tabular-nums">
            {formatINR(summary.perPersonPerDay)} / student / day ({trip.travellers} total)
          </p>
        </div>
      </section>

      {/* Over-Budget Action Callout */}
      {summary.isOverBudget && (
        <section
          role="status"
          aria-label="Budget warning"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-status-warning-bg border border-[var(--status-warning-border)]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-status-warning shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-ink">
                Estimated spend exceeds your group cap by {formatINR(Math.abs(summary.remainingBudget))}
              </p>
              <p className="text-xs text-ink-secondary mt-0.5">
                Lower hostel or food rates below, or open Itinerary to run Gemini AI Budget Optimization.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('itinerary')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <span>Optimise in Itinerary</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Budget Progress Indicator */}
      <section className="bg-surface border border-line rounded-2xl p-6 space-y-3 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Overall Budget Utilization
            </h2>
            <p className="text-xs text-ink-muted">
              {summary.isOverBudget
                ? 'Estimated expenses exceed your configured cap. Lower hostel/food rates or swap paid stops in Itinerary.'
                : 'Healthy buffer remaining for spontaneous group meals and local transit.'}
            </p>
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-ink">
            {formatINR(summary.totalEstimatedExpenses)} / {formatINR(summary.totalTripBudget)} (
            {summary.utilizationPercent}%)
          </span>
        </div>

        <div
          className="h-3.5 w-full rounded-full bg-surface-subtle overflow-hidden"
          role="progressbar"
          aria-valuenow={Math.min(100, summary.utilizationPercent)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Budget utilization percentage"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              summary.isOverBudget
                ? 'bg-red-600 dark:bg-red-500'
                : summary.utilizationPercent > 85
                  ? 'bg-amber-500'
                  : 'bg-accent'
            }`}
            style={{ width: `${Math.min(100, Math.max(2, summary.utilizationPercent))}%` }}
          />
        </div>
      </section>

      {/* Charts Row: Category Donut + Daily Expense Bar Chart */}
      <section className="grid lg:grid-cols-12 gap-8 items-stretch">
        {/* Category Breakdown Donut & Ledger */}
        <div className="lg:col-span-6 bg-surface border border-line rounded-2xl p-6 flex flex-col justify-between space-y-6 shadow-[var(--shadow-card)]">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Expense Category Breakdown
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Hover or click a segment or row to inspect share and per-student cost.
            </p>
          </div>

          <div className="grid sm:grid-cols-12 gap-6 items-center">
            {/* Donut SVG */}
            <div className="sm:col-span-5 flex items-center justify-center">
              <div className="relative w-44 h-44">
                <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="transparent"
                    stroke={THEME_TOKENS[theme].chartTrack}
                    strokeWidth="20"
                  />
                  {donutSegments.map((seg) => {
                    const isHighlighted = activeCategoryKey === seg.key;
                    return (
                      <circle
                        key={seg.key}
                        cx="80"
                        cy="80"
                        r={radius}
                        fill="transparent"
                        stroke={seg.displayColor}
                        strokeWidth={isHighlighted ? 24 : 20}
                        strokeDasharray={`${seg.strokeLength} ${circumference}`}
                        strokeDashoffset={seg.strokeOffset}
                        onMouseEnter={() => setHoveredCategoryKey(seg.key)}
                        onMouseLeave={() => setHoveredCategoryKey(null)}
                        onClick={() =>
                          setPinnedCategoryKey((curr) => (curr === seg.key ? null : seg.key))
                        }
                        className="cursor-pointer transition-all duration-150"
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                  <span className="text-[11px] font-medium text-ink-muted truncate max-w-full">
                    {activeHoveredCategory ? activeHoveredCategory.label : 'Total Spend'}
                  </span>
                  <span className="font-display text-base font-bold text-ink tabular-nums mt-0.5">
                    {formatINR(
                      activeHoveredCategory
                        ? activeHoveredCategory.amount
                        : summary.totalEstimatedExpenses
                    )}
                  </span>
                  {activeHoveredCategory && (
                    <span className="text-[11px] font-mono text-accent-ink tabular-nums">
                      {activeHoveredCategory.percentage}%
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Category Rows */}
            <div className="sm:col-span-7 space-y-2.5">
              {summary.categories.map((cat) => {
                const isHighlighted = activeCategoryKey === cat.key;
                const swatchColor = getCategoryChartColor(cat.key, cat.color, theme);
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onMouseEnter={() => setHoveredCategoryKey(cat.key)}
                    onMouseLeave={() => setHoveredCategoryKey(null)}
                    onClick={() =>
                      setPinnedCategoryKey((curr) => (curr === cat.key ? null : cat.key))
                    }
                    aria-pressed={pinnedCategoryKey === cat.key}
                    className={`w-full text-left p-2.5 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      isHighlighted
                        ? 'bg-surface-subtle'
                        : 'hover:bg-surface-subtle/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: swatchColor }}
                        />
                        <span className="font-semibold text-ink truncate">
                          {cat.label}
                        </span>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <span className="font-mono font-semibold text-ink">
                          {formatINR(cat.amount)}
                        </span>
                        <span className="ml-1.5 text-xs text-ink-muted">
                          ({cat.percentage}%)
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-ink-muted">
                      <span className="truncate">{cat.detail}</span>
                      <span className="font-mono tabular-nums shrink-0 ml-2">
                        {formatINR(cat.perPerson)}/person
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Day-by-Day Expense Bar Chart */}
        <div className="lg:col-span-6 bg-surface border border-line rounded-2xl p-6 flex flex-col justify-between space-y-6 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Daily Expense vs. Budget Cap
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Activities (amber) stacked atop daily stay, food, and transit allocation (teal).
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-accent" />
                Base &amp; Stay
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                Activities
              </span>
            </div>
          </div>

          {/* Responsive Bar Chart */}
          <div className="relative pt-4">
            {/* Budget Cap Reference Line */}
            <div
              className="relative h-56 flex items-end gap-3 sm:gap-5 px-2 pt-4 pb-1 border-b border-line"
              role="img"
              aria-label="Day-by-day group expenses bar chart"
            >
              {/* Dashed Daily Cap Line */}
              <div
                aria-hidden="true"
                className="absolute left-0 right-0 border-t border-dashed border-ink/50 pointer-events-none z-10 flex justify-end"
                style={{
                  bottom: `${Math.min(96, Math.round((trip.dailyGroupBudget / maxDailyValue) * 100))}%`,
                }}
              >
                <span className="-mt-5 text-[10px] font-mono font-semibold text-accent-ink bg-surface px-1.5 rounded tabular-nums">
                  Cap {formatINR(trip.dailyGroupBudget)}
                </span>
              </div>

              {summary.dailyExpenses.map((dayPoint) => {
                const totalHeightPct = Math.min(
                  100,
                  Math.round((dayPoint.totalDayCost / maxDailyValue) * 100)
                );
                const activitiesSharePct =
                  dayPoint.totalDayCost > 0
                    ? Math.round((dayPoint.activitiesCost / dayPoint.totalDayCost) * 100)
                    : 0;
                const isHighlighted = activeDay === dayPoint.day;

                return (
                  <button
                    key={dayPoint.day}
                    type="button"
                    onMouseEnter={() => setHoveredDay(dayPoint.day)}
                    onMouseLeave={() => setHoveredDay(null)}
                    onClick={() =>
                      setPinnedDay((curr) => (curr === dayPoint.day ? null : dayPoint.day))
                    }
                    aria-label={`Day ${dayPoint.day} (${dayPoint.dateLabel}): ${formatINR(dayPoint.totalDayCost)}`}
                    aria-pressed={pinnedDay === dayPoint.day}
                    className="flex-1 h-full flex flex-col items-center justify-end group cursor-pointer focus-visible:outline-none"
                  >
                    <span className="text-[11px] font-mono tabular-nums text-ink-secondary mb-1.5">
                      {formatINR(dayPoint.totalDayCost)}
                    </span>
                    <div
                      className={`w-full max-w-[46px] rounded-t-lg overflow-hidden flex flex-col justify-end transition-opacity ${
                        isHighlighted
                          ? 'opacity-100 ring-2 ring-focus/60'
                          : 'opacity-95'
                      }`}
                      style={{ height: `${Math.max(6, totalHeightPct)}%` }}
                    >
                      <div
                        className="w-full bg-amber-500"
                        style={{ height: `${activitiesSharePct}%` }}
                      />
                      <div
                        className={`w-full flex-1 ${
                          dayPoint.isOverBudget
                            ? 'bg-red-600 dark:bg-red-500'
                            : 'bg-accent'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* X-axis Labels */}
            <div className="flex gap-3 sm:gap-5 px-2 pt-2">
              {summary.dailyExpenses.map((dayPoint) => (
                <div key={dayPoint.day} className="flex-1 text-center">
                  <p className="text-xs font-semibold text-ink">
                    Day {dayPoint.day}
                  </p>
                  <p className="text-[11px] text-ink-muted truncate">
                    {dayPoint.dateLabel}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Selected / Hovered Day Readout */}
          <div className="p-3.5 rounded-xl bg-surface-subtle border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
            {activeDay ? (
              (() => {
                const dp = summary.dailyExpenses.find((d) => d.day === activeDay);
                if (!dp) return null;
                return (
                  <>
                    <span className="font-semibold text-ink">
                      Day {dp.day} ({dp.dateLabel})
                    </span>
                    <span className="font-mono tabular-nums text-ink-secondary">
                      Base &amp; Stay: {formatINR(dp.stayAndFoodCost)} · Activities:{' '}
                      {formatINR(dp.activitiesCost)} · Total: {formatINR(dp.totalDayCost)}
                    </span>
                  </>
                );
              })()
            ) : (
              <>
                <span className="text-ink-secondary">
                  Hover or tap any day bar to inspect activities vs. stay breakdown.
                </span>
                <span className="font-mono tabular-nums font-medium text-accent-ink">
                  Daily target: {formatINR(trip.dailyGroupBudget)}
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Interactive Expense Assumptions & Per-Person Split */}
      <section className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Editable Assumptions */}
        <div className="lg:col-span-7 bg-surface border border-line rounded-2xl p-6 space-y-5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-divider">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Group Cost Assumptions
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Tune transport, hostel, food, or buffer estimates to test what-if scenarios.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetAssumptions}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-line-strong bg-surface-elevated text-xs font-medium text-ink hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <RotateCcw className="w-3.5 h-3.5 text-ink-secondary" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label
                  htmlFor="assump-transport"
                  className="font-medium text-ink"
                >
                  Total Group Transport (INR)
                </label>
                <span className="font-mono tabular-nums text-ink-muted">
                  {formatINR(Math.round(assumptions.transportTotal / Math.max(1, trip.travellers)))}/person
                </span>
              </div>
              <input
                id="assump-transport"
                type="number"
                min={0}
                step={200}
                value={assumptions.transportTotal}
                onChange={(e) =>
                  onUpdateAssumptions({
                    ...assumptions,
                    transportTotal: Math.max(0, parseInt(e.target.value, 10) || 0),
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-focus"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label
                  htmlFor="assump-stay"
                  className="font-medium text-ink"
                >
                  Hostel / Night / Person (INR)
                </label>
                <span className="font-mono tabular-nums text-ink-muted">
                  {summary.nights} {summary.nights === 1 ? 'night' : 'nights'}
                </span>
              </div>
              <input
                id="assump-stay"
                type="number"
                min={0}
                step={50}
                value={assumptions.accommodationPerNightPerPerson}
                onChange={(e) =>
                  onUpdateAssumptions({
                    ...assumptions,
                    accommodationPerNightPerPerson: Math.max(
                      0,
                      parseInt(e.target.value, 10) || 0
                    ),
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-focus"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label
                  htmlFor="assump-food"
                  className="font-medium text-ink"
                >
                  Food / Day / Person (INR)
                </label>
                <span className="font-mono tabular-nums text-ink-muted">
                  {summary.tripDays} days
                </span>
              </div>
              <input
                id="assump-food"
                type="number"
                min={0}
                step={50}
                value={assumptions.foodPerDayPerPerson}
                onChange={(e) =>
                  onUpdateAssumptions({
                    ...assumptions,
                    foodPerDayPerPerson: Math.max(0, parseInt(e.target.value, 10) || 0),
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-focus"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label
                  htmlFor="assump-misc"
                  className="font-medium text-ink"
                >
                  Miscellaneous Group Reserve (INR)
                </label>
                <span className="font-mono tabular-nums text-ink-muted">
                  Buffer &amp; local tips
                </span>
              </div>
              <input
                id="assump-misc"
                type="number"
                min={0}
                step={100}
                value={assumptions.miscTotal}
                onChange={(e) =>
                  onUpdateAssumptions({
                    ...assumptions,
                    miscTotal: Math.max(0, parseInt(e.target.value, 10) || 0),
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-focus"
              />
            </div>
          </div>
        </div>

        {/* Per-Person Split Ledger Table */}
        <div className="lg:col-span-5 bg-surface border border-line rounded-2xl p-6 space-y-4 shadow-[var(--shadow-card)]">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Per-Student Split Table
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Equal split across {trip.travellers}{' '}
              {trip.travellers === 1 ? 'traveller' : 'travellers'}.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th className="py-2 text-left font-medium">Category</th>
                  <th className="py-2 text-right font-medium">Group</th>
                  <th className="py-2 text-right font-medium">Per Person</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-divider">
                {summary.categories.map((cat) => (
                  <tr
                    key={cat.key}
                    className="hover:bg-surface-subtle/60 transition-colors"
                  >
                    <td className="py-2.5 text-ink font-medium">
                      {cat.label}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-ink-secondary">
                      {formatINR(cat.amount)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-ink">
                      {formatINR(cat.perPerson)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line-strong font-bold text-ink">
                  <td className="pt-3">Total Estimated</td>
                  <td className="pt-3 text-right font-mono tabular-nums">
                    {formatINR(summary.totalEstimatedExpenses)}
                  </td>
                  <td className="pt-3 text-right font-mono tabular-nums text-accent-ink">
                    {formatINR(summary.perPersonTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>

      {/* Browser-local Expense Splitter */}
      <ExpenseSplitterPanel
        userId={userId}
        userName={userName}
        trip={trip}
      />
    </div>
  );
}

