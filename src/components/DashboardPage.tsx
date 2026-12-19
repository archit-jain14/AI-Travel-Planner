import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  Edit3,
  Eye,
  Loader2,
  MapPin,
  PieChart,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Route,
  Share2,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { CURATED_PLACES, DESTINATIONS, HERO_BANNER_IMAGE } from '../data/sampleData';
import { getReadableFirestoreErrorMessage } from '../lib/firestoreError';
import {
  PageId,
  SavedTripRecord,
  TripActivityEvent,
} from '../types/trip';
import {
  calculateBudgetSummary,
  formatDateShort,
  formatINR,
  getTripDays,
  offsetLocalDateISO,
} from '../utils/budget';
import { shareTripSummary } from '../utils/tripSharing';
import { TripCard } from './TripCard';
import { TripWeatherPanel } from './TripWeatherPanel';

interface DashboardPageProps {
  savedTrips: SavedTripRecord[];
  activeTripId: string | null;
  activities: TripActivityEvent[];
  userName?: string;
  isLoadingTrips?: boolean;
  syncError?: string | null;
  placesCount?: number;
  onRetrySync?: () => void;
  onCreateNewTrip: () => void;
  onViewTrip: (tripId: string) => void;
  onEditTrip: (tripId: string) => void;
  onDeleteTrip: (tripId: string) => Promise<boolean> | boolean;
  onRestoreDemoTrips: () => Promise<void> | void;
  onClearActivities: () => void;
  onNavigate: (page: PageId) => void;
  onPrintTrip?: (record: SavedTripRecord) => Promise<void> | void;
}

type TripFilterMode = 'all' | 'upcoming' | 'completed';

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage({
  savedTrips,
  activeTripId,
  activities,
  userName,
  isLoadingTrips = false,
  syncError = null,
  placesCount = CURATED_PLACES.length,
  onRetrySync,
  onCreateNewTrip,
  onViewTrip,
  onEditTrip,
  onDeleteTrip,
  onRestoreDemoTrips,
  onClearActivities,
  onNavigate,
  onPrintTrip,
}: DashboardPageProps) {
  const [heroFailed, setHeroFailed] = useState(false);
  const [spotlightImgFailed, setSpotlightImgFailed] = useState(false);
  const [tripFilter, setTripFilter] = useState<TripFilterMode>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRestoringDemo, setIsRestoringDemo] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (confirmDeleteId) {
      deleteDialogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [confirmDeleteId]);

  const todayISO = offsetLocalDateISO(0);
  const greeting = getTimeGreeting();

  const stats = useMemo(() => {
    let upcomingCount = 0;
    let completedCount = 0;
    let totalExpenditure = 0;
    let totalTravellers = 0;

    const tripSummaries = new Map<string, ReturnType<typeof calculateBudgetSummary>>();

    savedTrips.forEach((record) => {
      const summary = calculateBudgetSummary(
        record.config,
        record.itinerary,
        record.assumptions
      );
      tripSummaries.set(record.config.id, summary);

      if (record.config.returnDate && record.config.returnDate < todayISO) {
        completedCount += 1;
      } else {
        upcomingCount += 1;
      }

      totalExpenditure += summary.totalEstimatedExpenses;
      totalTravellers += Math.max(1, record.config.travellers);
    });

    const avgPerTraveller =
      totalTravellers > 0 ? Math.round(totalExpenditure / totalTravellers) : 0;

    return {
      totalTrips: savedTrips.length,
      upcomingCount,
      completedCount,
      totalExpenditure,
      avgPerTraveller,
      tripSummaries,
    };
  }, [savedTrips, todayISO]);

  const activeTripRecord =
    savedTrips.find((t) => t.config.id === activeTripId) ?? savedTrips[0] ?? null;

  // Prefer nearest upcoming trip for the Upcoming Trip Overview spotlight, falling back to active trip
  const spotlightTripRecord = useMemo(() => {
    const upcomingTrips = savedTrips
      .filter((r) => !(r.config.returnDate && r.config.returnDate < todayISO))
      .sort((a, b) => a.config.departureDate.localeCompare(b.config.departureDate));
    if (upcomingTrips.length > 0) {
      if (
        activeTripRecord &&
        upcomingTrips.some((u) => u.config.id === activeTripRecord.config.id)
      ) {
        return activeTripRecord;
      }
      return upcomingTrips[0];
    }
    return activeTripRecord;
  }, [savedTrips, activeTripRecord, todayISO]);

  useEffect(() => {
    setSpotlightImgFailed(false);
  }, [spotlightTripRecord?.config.destinationId]);

  const filteredTrips = useMemo(() => {
    if (tripFilter === 'upcoming') {
      return savedTrips.filter(
        (r) => !(r.config.returnDate && r.config.returnDate < todayISO)
      );
    }
    if (tripFilter === 'completed') {
      return savedTrips.filter(
        (r) => Boolean(r.config.returnDate && r.config.returnDate < todayISO)
      );
    }
    return savedTrips;
  }, [savedTrips, tripFilter, todayISO]);

  const hasDemoTrips = savedTrips.some((t) => t.isDemo);
  const tripPendingDelete = savedTrips.find((t) => t.config.id === confirmDeleteId) ?? null;

  const handleConfirmDelete = async () => {
    if (!tripPendingDelete) return;
    const deletedTitle = tripPendingDelete.config.title;
    setIsDeleting(true);
    try {
      const ok = await onDeleteTrip(tripPendingDelete.config.id);
      setConfirmDeleteId(null);
      if (ok) {
        setFeedback({
          type: 'success',
          message: `Deleted "${deletedTitle}" from your Firestore account.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: 'Could not delete the selected trip because it no longer exists.',
        });
      }
    } catch (err) {
      setConfirmDeleteId(null);
      setFeedback({
        type: 'error',
        message: getReadableFirestoreErrorMessage(err),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreDemo = async () => {
    setIsRestoringDemo(true);
    setFeedback(null);
    try {
      await onRestoreDemoTrips();
      setFeedback({
        type: 'success',
        message: 'Sample starter trips saved to your Cloud Firestore account.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: getReadableFirestoreErrorMessage(err),
      });
    } finally {
      setIsRestoringDemo(false);
    }
  };

  const handleShareRecord = async (record: SavedTripRecord) => {
    const summary = stats.tripSummaries.get(record.config.id);
    const result = await shareTripSummary(
      record.config,
      record.itinerary,
      summary
    );
    if (result.method === 'cancelled') {
      return;
    }
    setFeedback({
      type: result.ok ? 'success' : 'error',
      message: result.message,
    });
  };

  const handlePrintRecord = async (record: SavedTripRecord) => {
    if (onPrintTrip) {
      await onPrintTrip(record);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const spotlightDest = spotlightTripRecord
    ? DESTINATIONS[spotlightTripRecord.config.destinationId]
    : null;
  const spotlightSummary = spotlightTripRecord
    ? stats.tripSummaries.get(spotlightTripRecord.config.id)
    : undefined;
  const spotlightDays = spotlightTripRecord
    ? Math.max(
        1,
        getTripDays(
          spotlightTripRecord.config.departureDate,
          spotlightTripRecord.config.returnDate
        )
      )
    : 0;
  const spotlightCompleted = Boolean(
    spotlightTripRecord?.config.returnDate && spotlightTripRecord.config.returnDate < todayISO
  );

  return (
    <div className="space-y-8 pb-12">
      {/* 1. Welcome Hero Section */}
      <section
        aria-label="Dashboard Welcome"
        className="relative overflow-hidden rounded-2xl bg-hero border border-line shadow-[var(--shadow-card)]"
      >
        <div className="grid lg:grid-cols-12 items-stretch min-h-[248px]">
          <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-between relative z-10">
            <div>
              <p className="text-xs font-medium tracking-wide text-[#5EEAD4]">
                Group Travel Workspace · Cloud Synced
              </p>
              <h1
                className="mt-2 font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-[#E7F2F0] leading-tight tracking-tight max-w-xl"
                style={{ textWrap: 'balance' }}
              >
                {greeting}
                {userName ? `, ${userName}` : ''}, plan your next trip with clarity.
              </h1>
              <p className="mt-3 text-sm sm:text-base text-[#BDD1CE] leading-relaxed max-w-xl">
                {isLoadingTrips && savedTrips.length === 0
                  ? 'Syncing your saved trips, day-wise stops, and INR budget breakdown from Cloud Firestore...'
                  : savedTrips.length === 0
                    ? 'Create your first group itinerary with destination dates, student budgets in INR, and day-by-day plans.'
                    : `Managing ${stats.totalTrips} saved ${
                        stats.totalTrips === 1 ? 'trip' : 'trips'
                      } (${stats.upcomingCount} upcoming, ${stats.completedCount} completed) in your Firestore account.`}
              </p>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onCreateNewTrip}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Plus className="w-4 h-4" />
                <span>Create New Trip</span>
              </button>

              {activeTripRecord ? (
                <button
                  type="button"
                  onClick={() => onViewTrip(activeTripRecord.config.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 text-[#E7F2F0] hover:bg-white/10 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <span className="truncate max-w-[200px] sm:max-w-xs">
                    Open {activeTripRecord.config.title}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 text-[#E7F2F0] hover:bg-white/10 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <span>Explore Places</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[190px] lg:min-h-full bg-hero-deep">
            {!heroFailed ? (
              <img
                src={HERO_BANNER_IMAGE}
                alt="Scenic mountain highway in India at golden hour"
                referrerPolicy="no-referrer"
                onError={() => setHeroFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-hero text-[#E7F2F0]">
                <Compass className="w-8 h-8 text-[#5EEAD4]" />
              </div>
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#112523]/90 via-[#112523]/30 to-transparent lg:bg-gradient-to-r lg:from-[#183331] lg:via-[#183331]/40 lg:to-transparent dark:from-[#142321]/90 dark:via-[#142321]/40 dark:lg:from-[#1A2E2B] dark:lg:via-[#1A2E2B]/40"
            />
            <div className="absolute bottom-4 left-4 right-4 text-xs text-[#E7F2F0]">
              {hasDemoTrips
                ? 'Includes starter sample trips · Synced to your account'
                : 'Private Firestore workspace · Live INR budget calculations'}
            </div>
          </div>
        </div>
      </section>

      {/* Action Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'error'
              ? 'bg-status-danger-bg border-[var(--status-danger-border)] text-status-danger'
              : 'bg-accent-tint border-line-accent/60 text-ink'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-status-danger shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-accent-ink shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-ink-secondary hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Key Trip & Budget Metrics Strip */}
      <section aria-labelledby="stats-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="stats-heading"
            className="font-display text-lg font-bold text-ink"
          >
            Workspace Overview
          </h2>
          <span className="text-xs text-ink-muted">
            Calculated live from your Firestore trips
          </span>
        </div>

        {isLoadingTrips && savedTrips.length === 0 ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Loading trip metrics">
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="bg-surface border border-line rounded-2xl p-5 space-y-3"
              >
                <div className="h-3 w-24 rounded bg-surface-subtle" />
                <div className="h-7 w-20 rounded bg-surface-subtle" />
                <div className="h-3 w-28 rounded bg-surface-subtle/70" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface border border-line rounded-2xl p-5 shadow-[var(--shadow-card)]">
              <p className="text-xs font-medium text-ink-secondary">
                Total Trips
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
                {stats.totalTrips}
              </p>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                {stats.upcomingCount} upcoming · {stats.completedCount} completed
              </p>
            </div>

            <div className="bg-surface border border-line rounded-2xl p-5 shadow-[var(--shadow-card)]">
              <p className="text-xs font-medium text-ink-secondary">
                Upcoming Trips
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-accent-ink tabular-nums">
                {stats.upcomingCount}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Scheduled ahead
              </p>
            </div>

            <div className="bg-surface border border-line rounded-2xl p-5 shadow-[var(--shadow-card)]">
              <p className="text-xs font-medium text-ink-secondary">
                Total Est. Expenditure
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
                {formatINR(stats.totalExpenditure)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Across all saved plans
              </p>
            </div>

            <div className="bg-hero border border-line-accent/40 text-[#E7F2F0] rounded-2xl p-5 shadow-[var(--shadow-card)]">
              <p className="text-xs font-medium text-[#BDD1CE]">
                Avg. Spend / Traveller
              </p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums">
                {formatINR(stats.avgPerTraveller)}
              </p>
              <p className="mt-1 text-xs text-[#5EEAD4]">
                Per-person estimate
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 3. Upcoming Trip Overview Spotlight */}
      {spotlightTripRecord && spotlightDest && spotlightSummary && (
        <section aria-labelledby="upcoming-overview-heading" className="space-y-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="upcoming-overview-heading"
              className="font-display text-lg font-bold text-ink"
            >
              {spotlightCompleted ? 'Selected Trip Overview' : 'Upcoming Trip Overview'}
            </h2>
            <span className="text-xs text-ink-muted">
              {spotlightDest.name}, {spotlightDest.state} · {spotlightDest.bestSeason}
            </span>
          </div>

          <div className="bg-surface border border-line rounded-2xl overflow-hidden grid md:grid-cols-12 items-stretch shadow-[var(--shadow-card)]">
            <div className="md:col-span-4 relative min-h-[190px] bg-surface-subtle">
              {!spotlightImgFailed ? (
                <img
                  src={spotlightDest.heroImage}
                  alt={`${spotlightDest.name}, ${spotlightDest.state}`}
                  referrerPolicy="no-referrer"
                  onError={() => setSpotlightImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-hero text-[#E7F2F0]">
                  <Compass className="w-7 h-7 text-[#5EEAD4]" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#112523]/85 via-[#112523]/20 to-transparent"
              />
              <div className="absolute bottom-3.5 left-4 right-4 text-[#E7F2F0]">
                <p className="text-xs font-medium text-[#5EEAD4]">
                  {spotlightCompleted ? 'Completed' : 'Next Up'}
                </p>
                <p className="font-display text-lg font-bold leading-snug truncate">
                  {spotlightDest.name}
                </p>
              </div>
            </div>

            <div className="md:col-span-8 p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-xl font-bold text-ink">
                      {spotlightTripRecord.config.title}
                    </h3>
                    <p className="text-xs text-ink-secondary mt-1">
                      {spotlightDest.tagline}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onViewTrip(spotlightTripRecord.config.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Itinerary</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditTrip(spotlightTripRecord.config.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-ink-secondary" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareRecord(spotlightTripRecord)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Share2 className="w-3.5 h-3.5 text-accent-ink" />
                      <span>Share Trip</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePrintRecord(spotlightTripRecord)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Printer className="w-3.5 h-3.5 text-accent-ink" />
                      <span>Export PDF</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 text-xs">
                  <div>
                    <p className="text-ink-muted">Travel Dates</p>
                    <p className="font-semibold text-ink mt-0.5 tabular-nums">
                      {formatDateShort(spotlightTripRecord.config.departureDate)} –{' '}
                      {formatDateShort(spotlightTripRecord.config.returnDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">Duration</p>
                    <p className="font-semibold text-ink mt-0.5 tabular-nums">
                      {spotlightDays} {spotlightDays === 1 ? 'day' : 'days'} ({spotlightSummary.nights}{' '}
                      {spotlightSummary.nights === 1 ? 'night' : 'nights'})
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">Travellers</p>
                    <p className="font-semibold text-ink mt-0.5 tabular-nums">
                      {spotlightTripRecord.config.travellers}{' '}
                      {spotlightTripRecord.config.travellers === 1 ? 'person' : 'people'}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">Planned Stops</p>
                    <p className="font-semibold text-ink mt-0.5 tabular-nums">
                      {spotlightTripRecord.itinerary.length}{' '}
                      {spotlightTripRecord.itinerary.length === 1 ? 'activity' : 'activities'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Budget Utilization Progress */}
              <div className="pt-3.5 border-t border-divider space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-ink-secondary tabular-nums">
                    Estimated Budget:{' '}
                    <strong className="text-ink">
                      {formatINR(spotlightSummary.totalEstimatedExpenses)}
                    </strong>{' '}
                    of {formatINR(spotlightSummary.totalTripBudget)} target cap (
                    {formatINR(spotlightSummary.perPersonTotal)}/person)
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                      spotlightSummary.isOverBudget
                        ? 'text-status-warning'
                        : 'text-status-success'
                    }`}
                  >
                    {spotlightSummary.isOverBudget ? (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {spotlightSummary.isOverBudget
                        ? `Over by ${formatINR(Math.abs(spotlightSummary.remainingBudget))}`
                        : `${formatINR(spotlightSummary.remainingBudget)} remaining`}
                    </span>
                  </span>
                </div>

                <div
                  className="h-2 rounded-full bg-surface-subtle overflow-hidden"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      spotlightSummary.isOverBudget
                        ? 'bg-amber-500'
                        : 'bg-accent'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(4, spotlightSummary.utilizationPercent))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <TripWeatherPanel trip={spotlightTripRecord.config} compact />
        </section>
      )}

      {/* 4. Main Two-Column Section: My Trips (8 cols) + Recent Activity (4 cols) */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <section aria-labelledby="mytrips-heading" className="lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="mytrips-heading"
                className="font-display text-xl font-bold text-ink"
              >
                Recent Trips
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {hasDemoTrips
                  ? 'Starter sample trips are labeled cleanly. Create or edit your trips anytime.'
                  : 'Your saved group itineraries and live INR estimates.'}
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {savedTrips.length > 0 && (
                <div
                  role="group"
                  aria-label="Filter trips by status"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-subtle border border-line"
                >
                  {(
                    [
                      { id: 'all', label: `All (${stats.totalTrips})` },
                      { id: 'upcoming', label: `Upcoming (${stats.upcomingCount})` },
                      { id: 'completed', label: `Completed (${stats.completedCount})` },
                    ] as { id: TripFilterMode; label: string }[]
                  ).map((tab) => {
                    const active = tripFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTripFilter(tab.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                          active
                            ? 'bg-surface-elevated text-ink shadow-[var(--shadow-card)] font-semibold'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={onCreateNewTrip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Trip</span>
              </button>
            </div>
          </div>

          {/* Delete Confirmation Card */}
          {tripPendingDelete && (
            <div
              ref={deleteDialogRef}
              role="alertdialog"
              aria-labelledby="confirm-delete-title"
              className="p-5 rounded-2xl bg-status-danger-bg border border-[var(--status-danger-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <h3
                  id="confirm-delete-title"
                  className="text-sm font-bold text-status-danger"
                >
                  Delete &ldquo;{tripPendingDelete.config.title}&rdquo;?
                </h3>
                <p className="text-xs text-status-danger/90 mt-0.5">
                  This permanently removes the trip, its scheduled stops, and its budget from Cloud Firestore.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-3.5 py-2 rounded-lg bg-surface border border-line-strong text-xs font-semibold text-ink hover:bg-surface-subtle"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleConfirmDelete()}
                  className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Loading / Error / Empty / Populated States */}
          {isLoadingTrips && savedTrips.length === 0 ? (
            <div className="grid sm:grid-cols-2 gap-5" aria-label="Loading saved trips">
              {[0, 1].map((slot) => (
                <div
                  key={slot}
                  className="bg-surface border border-line rounded-2xl overflow-hidden"
                >
                  <div className="aspect-[16/9] bg-surface-subtle flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-accent-ink" />
                  </div>
                  <div className="p-5 space-y-3">
                    <div className="h-3.5 w-32 rounded bg-surface-subtle" />
                    <div className="h-5 w-48 rounded bg-surface-subtle" />
                    <div className="h-3 w-full rounded bg-surface-subtle/70" />
                  </div>
                </div>
              ))}
            </div>
          ) : syncError && savedTrips.length === 0 ? (
            <div className="bg-surface border border-[var(--status-danger-border)] rounded-2xl p-8 text-center space-y-3">
              <AlertCircle className="w-7 h-7 text-status-danger mx-auto" />
              <p className="font-display text-base font-bold text-ink">
                Unable to load your saved trips
              </p>
              <p className="text-xs text-ink-secondary max-w-md mx-auto">
                {syncError}
              </p>
              {onRetrySync && (
                <button
                  type="button"
                  onClick={onRetrySync}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Sync</span>
                </button>
              )}
            </div>
          ) : savedTrips.length === 0 ? (
            <div className="bg-surface border border-line rounded-2xl p-10 text-center space-y-4 shadow-[var(--shadow-card)]">
              <div className="w-11 h-11 rounded-xl bg-accent-tint text-accent-ink flex items-center justify-center mx-auto">
                <Compass className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <p className="font-display text-lg font-bold text-ink">
                  No saved trips yet
                </p>
                <p className="text-sm text-ink-secondary max-w-md mx-auto leading-relaxed">
                  Create a new trip to track destinations, group budgets, and AI-assisted itineraries in Cloud Firestore, or start with two sample routes.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onCreateNewTrip}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Trip</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRestoreDemo()}
                  disabled={isRestoringDemo}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-ink text-xs font-semibold disabled:opacity-60 transition-colors"
                >
                  {isRestoringDemo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>Load Sample Starter Trips</span>
                </button>
              </div>
            </div>
          ) : filteredTrips.length === 0 ? (
            <div className="bg-surface border border-line rounded-2xl p-8 text-center space-y-3">
              <p className="font-display text-base font-bold text-ink">
                No {tripFilter} trips found
              </p>
              <p className="text-xs text-ink-muted">
                Switch back to All trips or create a new itinerary.
              </p>
              <button
                type="button"
                onClick={() => setTripFilter('all')}
                className="px-3.5 py-2 rounded-xl border border-line-strong text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                Show All Trips
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-5">
              {filteredTrips.map((record, idx) => {
                const isCompleted = Boolean(
                  record.config.returnDate && record.config.returnDate < todayISO
                );
                const cardKey =
                  record.config.id ||
                  `${record.config.title}-${record.config.departureDate}-${idx}`;
                return (
                  <TripCard
                    key={cardKey}
                    record={record}
                    summary={stats.tripSummaries.get(record.config.id)}
                    isActive={activeTripRecord?.config.id === record.config.id}
                    isCompleted={isCompleted}
                    onViewTrip={onViewTrip}
                    onEditTrip={onEditTrip}
                    onRequestDelete={(id) => setConfirmDeleteId(id)}
                    onShareTrip={(rec) => void handleShareRecord(rec)}
                    onPrintTrip={(rec) => void handlePrintRecord(rec)}
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Trip Activity */}
        <aside aria-labelledby="activity-heading" className="lg:col-span-4 space-y-5">
          <div className="bg-surface border border-line rounded-2xl p-6 space-y-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-divider">
              <div>
                <h2
                  id="activity-heading"
                  className="font-display text-lg font-bold text-ink"
                >
                  Recent Activity
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Session edits, added places & budget updates
                </p>
              </div>
              {activities.length > 0 && (
                <button
                  type="button"
                  onClick={onClearActivities}
                  className="text-xs font-medium text-ink-muted hover:text-accent-ink"
                >
                  Clear
                </button>
              )}
            </div>

            {activities.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-ink">
                  No activity in this session
                </p>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                  Edits appear here when you create trips, add places, or adjust budgets.
                </p>
              </div>
            ) : (
              <ol className="space-y-4 max-h-[460px] overflow-y-auto pr-1">
                {activities.map((act) => (
                  <li
                    key={act.id}
                    className="pb-3.5 last:pb-0 border-b last:border-b-0 border-divider space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-accent-ink">
                        {act.title}
                      </span>
                      <span className="text-[11px] text-ink-muted tabular-nums whitespace-nowrap">
                        {act.timestampLabel}
                      </span>
                    </div>
                    <p className="text-xs text-ink font-medium truncate">
                      {act.tripTitle}
                    </p>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      {act.detail}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>

      {/* 5. Quick Actions */}
      <section aria-labelledby="quick-access-heading" className="space-y-3.5">
        <div>
          <h2
            id="quick-access-heading"
            className="font-display text-lg font-bold text-ink"
          >
            Quick Actions
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Jump directly to trip setup, curated destinations, itineraries, or budgets
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={onCreateNewTrip}
            className="text-left bg-surface border border-line hover:border-line-accent hover:bg-surface-subtle/50 rounded-2xl p-5 transition-colors group shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-accent-tint text-accent-ink flex items-center justify-center">
                <SlidersHorizontal className="w-4 h-4" />
              </span>
              <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-accent-ink transition-colors" />
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-ink">
              Create Trip
            </h3>
            <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
              Set destination, dates, group size, daily INR cap & interests.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="text-left bg-surface border border-line hover:border-line-accent hover:bg-surface-subtle/50 rounded-2xl p-5 transition-colors group shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-accent-tint text-accent-ink flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </span>
              <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-accent-ink transition-colors" />
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-ink">
              Explore Destinations
            </h3>
            <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
              Browse {placesCount} curated spots across Jaipur, Goa, Manali, Udaipur & Rishikesh.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('itinerary')}
            className="text-left bg-surface border border-line hover:border-line-accent hover:bg-surface-subtle/50 rounded-2xl p-5 transition-colors group shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-accent-tint text-accent-ink flex items-center justify-center">
                <Route className="w-4 h-4" />
              </span>
              <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-accent-ink transition-colors" />
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-ink">
              View Itineraries
            </h3>
            <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
              {activeTripRecord
                ? `${activeTripRecord.itinerary.length} stops in ${activeTripRecord.config.title} + Gemini AI.`
                : 'Day-wise schedule editor and Gemini travel assistant.'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('budget')}
            className="text-left bg-surface border border-line hover:border-line-accent hover:bg-surface-subtle/50 rounded-2xl p-5 transition-colors group shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-warm-surface text-warm flex items-center justify-center">
                <PieChart className="w-4 h-4" />
              </span>
              <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-accent-ink transition-colors" />
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-ink">
              Budget Summary
            </h3>
            <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
              Category breakdown, daily bars & per-student INR cost split.
            </p>
          </button>
        </div>
      </section>
    </div>
  );
}
