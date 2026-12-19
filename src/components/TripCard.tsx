import { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Compass,
  Edit3,
  Eye,
  Printer,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import { DESTINATIONS } from '../data/sampleData';
import { BudgetSummaryMetrics, SavedTripRecord } from '../types/trip';
import { formatDateShort, formatINR, getTripDays } from '../utils/budget';

interface TripCardProps {
  record: SavedTripRecord;
  summary?: BudgetSummaryMetrics;
  isActive: boolean;
  isCompleted: boolean;
  onViewTrip: (tripId: string) => void;
  onEditTrip: (tripId: string) => void;
  onRequestDelete: (tripId: string) => void;
  onShareTrip?: (record: SavedTripRecord) => void;
  onPrintTrip?: (record: SavedTripRecord) => void;
}

export function TripCard({
  record,
  summary,
  isActive,
  isCompleted,
  onViewTrip,
  onEditTrip,
  onRequestDelete,
  onShareTrip,
  onPrintTrip,
}: TripCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const { config, itinerary, isDemo } = record;
  const dest = DESTINATIONS[config.destinationId];
  const days = Math.max(1, getTripDays(config.departureDate, config.returnDate));
  const isOverBudget = Boolean(summary?.isOverBudget);

  return (
    <article
      className={`group rounded-2xl overflow-hidden flex flex-col justify-between bg-surface border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)] ${
        isActive
          ? 'border-line-accent shadow-[var(--shadow-card)]'
          : 'border-line hover:border-line-emphasis'
      }`}
    >
      <div>
        {/* Destination Hero Cover */}
        <div className="aspect-[16/9] bg-surface-subtle relative overflow-hidden">
          {!imageFailed ? (
            <img
              src={dest.heroImage}
              alt={`${dest.name}, ${dest.state}`}
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-hero text-[#E7F2F0] gap-1.5">
              <Compass className="w-7 h-7 text-[#5EEAD4]" />
              <span className="text-xs font-medium text-[#BDD1CE]">
                {dest.name}, {dest.state}
              </span>
            </div>
          )}

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#112523]/90 via-[#183331]/35 to-transparent"
          />

          <div className="absolute bottom-3.5 left-4 right-4 text-white">
            <p className="text-xs font-medium text-[#5EEAD4] truncate">
              {dest.name}, {dest.state}
            </p>
            <h3 className="font-display text-base font-bold leading-snug text-white line-clamp-1">
              {config.title}
            </h3>
          </div>
        </div>

        {/* Trip Body & Metrics */}
        <div className="p-5 space-y-3.5">
          {/* Unboxed Status Metadata */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
            <span
              className={`font-semibold ${
                isCompleted
                  ? 'text-ink-secondary'
                  : 'text-accent-ink'
              }`}
            >
              {isCompleted ? 'Completed' : 'Upcoming'}
            </span>
            {isActive && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-ink">
                  Active trip
                </span>
              </>
            )}
            {isDemo && (
              <>
                <span aria-hidden="true">·</span>
                <span>Starter sample</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {itinerary.length} {itinerary.length === 1 ? 'stop' : 'stops'}
            </span>
          </div>

          {/* Dates, Duration & Travellers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-ink-secondary">
            <div className="flex items-center gap-2 min-w-0">
              <Calendar className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              <span className="truncate tabular-nums">
                {formatDateShort(config.departureDate)} – {formatDateShort(config.returnDate)} ({days}
                {days === 1 ? ' day' : ' days'})
              </span>
            </div>
            <div className="flex items-center gap-2 sm:justify-end">
              <Users className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              <span className="tabular-nums whitespace-nowrap">
                {config.travellers} {config.travellers === 1 ? 'traveller' : 'travellers'}
              </span>
            </div>
          </div>

          {/* Budget Summary */}
          <div className="pt-3.5 border-t border-divider flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-ink-muted">
                Estimated Total
              </p>
              <p className="font-display text-lg font-bold text-ink tabular-nums mt-0.5">
                {summary ? formatINR(summary.totalEstimatedExpenses) : '—'}
              </p>
            </div>

            <div className="text-right space-y-0.5">
              <p className="text-xs font-mono font-medium text-accent-ink tabular-nums">
                {summary ? `${formatINR(summary.perPersonTotal)}/person` : ''}
              </p>
              {summary && (
                <p
                  className={`inline-flex items-center justify-end gap-1 text-[11px] font-medium tabular-nums ${
                    isOverBudget
                      ? 'text-status-warning'
                      : 'text-status-success'
                  }`}
                >
                  {isOverBudget ? (
                    <AlertCircle className="w-3 h-3 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                  )}
                  <span>
                    {isOverBudget
                      ? `Over cap by ${formatINR(Math.abs(summary.remainingBudget))}`
                      : `Within ${formatINR(summary.totalTripBudget)} cap`}
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="px-5 py-3.5 bg-surface-subtle/80 border-t border-divider flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onViewTrip(config.id)}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>View Trip</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {onShareTrip && (
            <button
              type="button"
              onClick={() => onShareTrip(record)}
              aria-label={`Share ${config.title}`}
              title="Share read-only trip summary"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface hover:bg-surface-hover text-accent-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Share2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onPrintTrip && (
            <button
              type="button"
              onClick={() => onPrintTrip(record)}
              aria-label={`Export PDF for ${config.title}`}
              title="Export trip report as PDF"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface hover:bg-surface-hover text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onEditTrip(config.id)}
            aria-label={`Edit ${config.title}`}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-line-strong bg-surface hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(config.id)}
            aria-label={`Delete ${config.title}`}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-line-strong bg-surface hover:bg-status-danger-bg hover:border-[var(--status-danger-border)] hover:text-status-danger text-xs font-semibold text-ink-secondary transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="sr-only sm:not-sr-only">Delete</span>
          </button>
        </div>
      </div>
    </article>
  );
}
