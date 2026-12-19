import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookmarkCheck,
  Check,
  Clock,
  Compass,
  ExternalLink,
  Globe2,
  ImageOff,
  Loader2,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type { AddAttractionPayload, AddPlaceResult, ThemeMode } from '../App';
import { DESTINATIONS } from '../data/sampleData';
import { getReadableFirestoreErrorMessage } from '../lib/firestoreError';
import { searchDestinationExplorer } from '../services/destinationExplorerService';
import type {
  DestinationId,
  ExplorerAttraction,
  ExplorerDestinationResult,
  ItineraryItem,
  PageId,
  Place,
  PlaceCategory,
  SavedTripRecord,
  TripConfig,
} from '../types/trip';
import { formatINR, getTripDays } from '../utils/budget';
import { PlaceArtwork } from './PlaceArtwork';

interface ExplorePlacesPageProps {
  trip: TripConfig | null;
  savedTrips: SavedTripRecord[];
  itinerary: ItineraryItem[];
  places: Place[];
  placesSource: 'firestore' | 'local-fallback';
  theme: ThemeMode;
  onAddPlaceToTrip: (place: Place, day: number) => Promise<AddPlaceResult>;
  onAddAttractionToTrip: (tripId: string, payload: AddAttractionPayload) => Promise<AddPlaceResult>;
  onCreateNewTrip: () => void;
  onViewTrip: (tripId: string) => void;
  onNavigate: (page: PageId) => void;
}

const WORLDWIDE_SUGGESTIONS = [
  'Varanasi',
  'Jaipur',
  'Delhi',
  'Manali',
  'Goa',
  'Rishikesh',
  'Paris',
  'Tokyo',
  'London',
  'Bali',
  'Dubai',
];

const CURATED_HUB_ORDER: DestinationId[] = ['jaipur', 'rishikesh', 'goa', 'manali', 'udaipur'];

const CATEGORIES: ('All' | PlaceCategory)[] = [
  'All',
  'Heritage',
  'Adventure',
  'Food & Markets',
  'Nature & Views',
  'Culture',
];

function AttractionPhoto({
  imageUrl,
  alt,
  attraction,
  aspectClass = 'aspect-[16/10]',
}: {
  imageUrl: string | null;
  alt: string;
  attraction: ExplorerAttraction;
  aspectClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (attraction.svgMotif && (!imageUrl || failed)) {
    return (
      <div className={`${aspectClass} w-full overflow-hidden rounded-t-2xl bg-surface-subtle`}>
        <PlaceArtwork
          imageUrl=""
          svgMotif={attraction.svgMotif}
          alt={alt}
          destinationName={attraction.locationLabel}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  if (!imageUrl || failed) {
    return (
      <div
        className={`${aspectClass} w-full overflow-hidden rounded-t-2xl bg-accent-tint/70 dark:bg-accent-tint flex flex-col items-center justify-center gap-2 text-accent-ink border-b border-line px-4 text-center`}
      >
        <div className="w-11 h-11 rounded-2xl bg-surface/80 dark:bg-surface/40 border border-line flex items-center justify-center">
          <ImageOff className="w-5 h-5 text-accent-ink" aria-hidden="true" />
        </div>
        <span className="text-xs font-medium text-ink-secondary line-clamp-1">
          {attraction.category} · Photo unavailable
        </span>
      </div>
    );
  }

  return (
    <div className={`${aspectClass} w-full overflow-hidden rounded-t-2xl bg-surface-subtle relative`}>
      <img
        src={imageUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
    </div>
  );
}

function DestinationHeroImage({
  imageUrl,
  alt,
}: {
  imageUrl: string | null;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (!imageUrl || failed) {
    return (
      <div className="w-full h-56 sm:h-64 rounded-2xl bg-accent-tint border border-line flex flex-col items-center justify-center gap-2 text-accent-ink">
        <Globe2 className="w-8 h-8 opacity-80" aria-hidden="true" />
        <span className="text-xs font-medium text-ink-secondary">{alt}</span>
      </div>
    );
  }

  return (
    <div className="w-full h-56 sm:h-64 rounded-2xl overflow-hidden bg-surface-subtle border border-line">
      <img
        src={imageUrl}
        alt={alt}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

function placeToAttraction(place: Place): ExplorerAttraction {
  const dest = DESTINATIONS[place.destinationId];
  return {
    id: place.id,
    name: place.name,
    locationLabel: `${dest.name}, ${dest.state}`,
    category: place.category,
    shortDescription: place.shortDescription,
    imageUrl: place.imageUrl,
    sourceUrl: null,
    attribution: 'Curated Student Catalog',
    estimatedCostPerPerson: place.estimatedCostPerPerson,
    durationHours: place.durationHours,
    bestTime: place.bestTime,
    sourceType: 'curated',
    svgMotif: place.svgMotif,
    studentDiscountNote: place.studentDiscountNote,
    curatedDestinationId: place.destinationId,
  };
}

export function ExplorePlacesPage({
  trip,
  savedTrips,
  itinerary,
  places,
  placesSource,
  onAddAttractionToTrip,
  onCreateNewTrip,
  onViewTrip,
}: ExplorePlacesPageProps) {
  const [activeTab, setActiveTab] = useState<'worldwide' | 'curated'>('worldwide');

  // Worldwide search state
  const [worldQuery, setWorldQuery] = useState(
    trip ? DESTINATIONS[trip.destinationId].name : 'Varanasi'
  );
  const [isSearching, setIsSearching] = useState(false);
  const [worldResult, setWorldResult] = useState<ExplorerDestinationResult | null>(null);
  const [worldCategory, setWorldCategory] = useState<'All' | PlaceCategory>('All');
  const [hasSearchedOnce, setHasSearchedOnce] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Curated catalog state (preserves all 5 hubs & ~40 places)
  const [selectedHub, setSelectedHub] = useState<DestinationId>(
    trip?.destinationId ?? 'jaipur'
  );
  const [curatedSearch, setCuratedSearch] = useState('');
  const [curatedCategory, setCuratedCategory] = useState<'All' | PlaceCategory>('All');

  // Add-to-Trip Modal state
  const [modalAttraction, setModalAttraction] = useState<ExplorerAttraction | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string>(
    trip?.id ?? savedTrips[0]?.config.id ?? ''
  );
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [customDuration, setCustomDuration] = useState<string>('2');
  const [customCost, setCustomCost] = useState<string>('0');
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Feedback banner state
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
    tripId?: string;
  } | null>(null);

  useEffect(() => {
    if (trip?.destinationId) {
      setSelectedHub(trip.destinationId);
    }
  }, [trip?.destinationId]);

  useEffect(() => {
    if (savedTrips.length === 0) {
      setSelectedTripId('');
      return;
    }
    setSelectedTripId((curr) => {
      if (curr && savedTrips.some((r) => r.config.id === curr)) return curr;
      return trip?.id ?? savedTrips[0].config.id;
    });
  }, [savedTrips, trip?.id]);

  // Run initial worldwide discovery load once for the active destination or Varanasi
  useEffect(() => {
    if (hasSearchedOnce) return;
    const seedQuery = trip ? DESTINATIONS[trip.destinationId].name : 'Varanasi';
    setHasSearchedOnce(true);
    void runWorldwideSearch(seedQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close modal with Escape key
  useEffect(() => {
    if (!modalAttraction) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) {
        setModalAttraction(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalAttraction, isSaving]);

  const runWorldwideSearch = async (queryText: string, forceRefresh = false) => {
    const cleaned = queryText.trim();
    if (cleaned.length < 2) {
      setWorldResult({
        available: false,
        source: 'unavailable',
        query: cleaned,
        cached: false,
        destination: null,
        attractions: [],
        warning: 'Enter at least 2 characters to search a city, region, or country.',
      });
      return;
    }

    setWorldQuery(cleaned);
    setWorldCategory('All');
    setIsSearching(true);
    const result = await searchDestinationExplorer(cleaned, { forceRefresh });
    setWorldResult(result);
    setIsSearching(false);
  };

  const handleWorldFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runWorldwideSearch(worldQuery);
  };

  // Filtered worldwide attractions
  const filteredWorldAttractions = useMemo(() => {
    if (!worldResult?.attractions) return [];
    if (worldCategory === 'All') return worldResult.attractions;
    return worldResult.attractions.filter((a) => a.category === worldCategory);
  }, [worldResult, worldCategory]);

  // Filtered curated places (preserves full 5-hub / ~40-place library)
  const curatedHubPlaces = useMemo(
    () => places.filter((p) => p.destinationId === selectedHub),
    [places, selectedHub]
  );

  const filteredCuratedAttractions = useMemo(() => {
    const q = curatedSearch.trim().toLowerCase();
    return curatedHubPlaces
      .filter((p) => {
        if (curatedCategory !== 'All' && p.category !== curatedCategory) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.zone && p.zone.toLowerCase().includes(q))
        );
      })
      .map(placeToAttraction);
  }, [curatedHubPlaces, curatedCategory, curatedSearch]);

  // Active trip lookup map for quick "Already on Day X" display on cards
  const activeTripDayByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of itinerary) {
      if (item.placeId) map.set(`id:${item.placeId.toLowerCase()}`, item.day);
      map.set(`name:${item.name.trim().toLowerCase()}`, item.day);
    }
    return map;
  }, [itinerary]);

  const getExistingDayInActiveTrip = (attraction: ExplorerAttraction): number | undefined => {
    return (
      activeTripDayByKey.get(`id:${attraction.id.toLowerCase()}`) ??
      activeTripDayByKey.get(`name:${attraction.name.trim().toLowerCase()}`)
    );
  };

  // Target trip inside the Add-to-Trip modal
  const modalTargetRecord = useMemo(
    () => savedTrips.find((r) => r.config.id === selectedTripId) ?? null,
    [savedTrips, selectedTripId]
  );

  const modalTripDays = useMemo(() => {
    if (!modalTargetRecord) return 1;
    return Math.max(
      1,
      Math.min(14, getTripDays(modalTargetRecord.config.departureDate, modalTargetRecord.config.returnDate))
    );
  }, [modalTargetRecord]);

  const modalDuplicateDay = useMemo(() => {
    if (!modalAttraction || !modalTargetRecord) return undefined;
    const normName = modalAttraction.name.trim().toLowerCase();
    const safeId = modalAttraction.id.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
    const match = modalTargetRecord.itinerary.find(
      (i) =>
        (i.placeId && i.placeId.toLowerCase() === safeId) ||
        i.name.trim().toLowerCase() === normName
    );
    return match?.day;
  }, [modalAttraction, modalTargetRecord]);

  const openAddModal = (attraction: ExplorerAttraction) => {
    setModalError(null);
    setModalAttraction(attraction);
    setSelectedTripId(trip?.id ?? savedTrips[0]?.config.id ?? '');
    setSelectedDay(1);
    setCustomDuration(
      attraction.durationHours !== null ? String(attraction.durationHours) : '2'
    );
    setCustomCost(
      attraction.estimatedCostPerPerson !== null ? String(attraction.estimatedCostPerPerson) : '0'
    );
  };

  const handleConfirmAddToTrip = async (e: FormEvent) => {
    e.preventDefault();
    if (!modalAttraction || !modalTargetRecord) return;

    const parsedDuration = Number(customDuration);
    if (!Number.isFinite(parsedDuration) || parsedDuration < 0.5 || parsedDuration > 16) {
      setModalError('Enter a visit duration between 0.5 and 16 hours.');
      return;
    }

    const parsedCost = Number(customCost);
    if (!Number.isFinite(parsedCost) || parsedCost < 0 || parsedCost > 200000) {
      setModalError('Enter a valid INR cost per person (0 or more).');
      return;
    }

    setIsSaving(true);
    setModalError(null);

    try {
      const result = await onAddAttractionToTrip(modalTargetRecord.config.id, {
        placeId: modalAttraction.id,
        name: modalAttraction.name,
        category: modalAttraction.category,
        day: Math.min(selectedDay, modalTripDays),
        durationHours: parsedDuration,
        costPerPerson: Math.round(parsedCost),
        bestTime: modalAttraction.bestTime,
        notes: modalAttraction.studentDiscountNote || modalAttraction.shortDescription,
        locationLabel: modalAttraction.locationLabel,
        sourceLabel:
          modalAttraction.sourceType === 'wikipedia'
            ? 'Source: Wikipedia / Wikimedia Commons'
            : 'Curated Travel Catalog',
      });

      if (!result.added) {
        if (result.existingDay) {
          setModalError(
            `"${modalAttraction.name}" is already on Day ${result.existingDay} of ${modalTargetRecord.config.title}.`
          );
          setFeedbackBanner({
            type: 'info',
            message: `${modalAttraction.name} is already scheduled on Day ${result.existingDay} of ${modalTargetRecord.config.title}.`,
            tripId: modalTargetRecord.config.id,
          });
        } else {
          setModalError('Could not add this place right now. Please try again.');
        }
        setIsSaving(false);
        return;
      }

      const addedName = modalAttraction.name;
      const targetTitle = modalTargetRecord.config.title;
      const targetId = modalTargetRecord.config.id;
      const targetDay = Math.min(selectedDay, modalTripDays);
      setModalAttraction(null);
      setFeedbackBanner({
        type: 'success',
        message: `Added ${addedName} to Day ${targetDay} of "${targetTitle}".`,
        tripId: targetId,
      });
    } catch (err) {
      setModalError(getReadableFirestoreErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const renderAttractionCard = (attraction: ExplorerAttraction) => {
    const existingDay = getExistingDayInActiveTrip(attraction);

    return (
      <article
        key={`${attraction.sourceType}-${attraction.id}`}
        className="group bg-surface border border-line rounded-2xl overflow-hidden flex flex-col shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:border-line-strong transition-all duration-200"
      >
        <AttractionPhoto
          imageUrl={attraction.imageUrl}
          alt={attraction.name}
          attraction={attraction}
        />

        <div className="p-5 flex flex-col flex-1 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-accent-ink">{attraction.category}</span>
              <span className="text-ink-muted">{attraction.bestTime}</span>
            </div>

            <h3 className="font-display text-base font-bold text-ink leading-snug line-clamp-2">
              {attraction.name}
            </h3>

            <p className="inline-flex items-center gap-1.5 text-xs text-ink-secondary line-clamp-1">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="truncate">{attraction.locationLabel}</span>
            </p>
          </div>

          <p className="text-xs sm:text-[13px] text-ink-secondary leading-relaxed line-clamp-3 flex-1">
            {attraction.shortDescription}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2.5 border-t border-divider text-xs tabular-nums text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              <span>
                {attraction.durationHours !== null
                  ? `${attraction.durationHours} hrs est.`
                  : 'Flexible duration'}
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              <span className="font-semibold text-ink">
                {attraction.estimatedCostPerPerson !== null
                  ? attraction.estimatedCostPerPerson === 0
                    ? 'Free entry'
                    : `${formatINR(attraction.estimatedCostPerPerson)} / person`
                  : 'Entry info varies'}
              </span>
            </span>
          </div>

          {attraction.studentDiscountNote && (
            <p className="text-[11px] font-medium text-accent-ink leading-snug">
              Tip: {attraction.studentDiscountNote}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1 mt-auto">
            {attraction.sourceUrl ? (
              <a
                href={attraction.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-accent-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded"
              >
                <span>Source</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            ) : (
              <span className="text-[11px] text-ink-muted">{attraction.attribution}</span>
            )}

            <button
              type="button"
              onClick={() => openAddModal(attraction)}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                existingDay
                  ? 'border border-line-accent bg-accent-tint text-accent-ink hover:bg-surface-hover'
                  : 'bg-accent hover:bg-accent-hover text-on-accent'
              }`}
            >
              {existingDay ? (
                <>
                  <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Day {existingDay} · Add</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add to Trip</span>
                </>
              )}
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-8 pb-10">
      {/* Page Header */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-accent-ink uppercase tracking-wider">
              Destination Explorer
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight">
              Discover Places Worldwide
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Search any city, region, or country for real photo-backed landmarks, or browse our curated student-budget hubs across India. Add any attraction straight into your trip itinerary.
            </p>
          </div>

          {trip && (
            <button
              type="button"
              onClick={() => onViewTrip(trip.id)}
              className="min-h-[44px] self-start md:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <span>Active trip: {trip.title}</span>
              <ArrowRight className="w-3.5 h-3.5 text-accent-ink" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Clean Tab Bar */}
        <div
          role="tablist"
          aria-label="Destination explorer mode"
          className="flex items-center gap-6 border-b border-line"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'worldwide'}
            onClick={() => setActiveTab('worldwide')}
            className={`relative pb-3 inline-flex items-center gap-2 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-t ${
              activeTab === 'worldwide'
                ? 'text-accent-ink'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Globe2 className="w-4 h-4" aria-hidden="true" />
            <span>Worldwide Explorer</span>
            {activeTab === 'worldwide' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-0.5 bg-accent rounded-full"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'curated'}
            onClick={() => setActiveTab('curated')}
            className={`relative pb-3 inline-flex items-center gap-2 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-t ${
              activeTab === 'curated'
                ? 'text-accent-ink'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Curated India Hubs ({places.length})</span>
            {activeTab === 'curated' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-0.5 bg-accent rounded-full"
              />
            )}
          </button>
        </div>
      </section>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          role={feedbackBanner.type === 'error' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs sm:text-sm ${
            feedbackBanner.type === 'success'
              ? 'bg-accent-tint border-line-accent text-ink'
              : feedbackBanner.type === 'error'
              ? 'bg-status-danger-bg border-[var(--status-danger-border)] text-status-danger'
              : 'bg-surface border-line-strong text-ink'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedbackBanner.type === 'success' ? (
              <Check className="w-4 h-4 text-accent-ink shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>

          <div className="flex items-center gap-3">
            {feedbackBanner.tripId && (
              <button
                type="button"
                onClick={() => onViewTrip(feedbackBanner.tripId!)}
                className="font-semibold text-accent-ink hover:underline whitespace-nowrap"
              >
                Open Itinerary
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              aria-label="Dismiss notification"
              className="p-1 text-ink-muted hover:text-ink rounded"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: WORLDWIDE PHOTO-BASED EXPLORER */}
      {activeTab === 'worldwide' && (
        <div className="space-y-8">
          {/* Search Bar Card */}
          <div className="bg-surface border border-line rounded-2xl p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]">
            <form onSubmit={handleWorldFormSubmit} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={worldQuery}
                  onChange={(e) => setWorldQuery(e.target.value)}
                  placeholder="Search a city or country (e.g., Varanasi, Paris, Tokyo, Bali, Dubai)..."
                  aria-label="Search worldwide destinations"
                  maxLength={80}
                  className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-input-bg border border-input-border text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                />
                {worldQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setWorldQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-ink-muted hover:text-ink rounded-lg"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isSearching || worldQuery.trim().length < 2}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-55 text-on-accent text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {isSearching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Searching...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" aria-hidden="true" />
                    <span>Explore</span>
                  </>
                )}
              </button>
            </form>

            {/* Quick destination buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-muted mr-1">Popular:</span>
              {WORLDWIDE_SUGGESTIONS.map((city) => {
                const isSelected =
                  worldResult?.query.toLowerCase() === city.toLowerCase();
                return (
                  <button
                    key={city}
                    type="button"
                    onClick={() => void runWorldwideSearch(city)}
                    disabled={isSearching}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      isSelected
                        ? 'bg-accent-tint border-line-accent text-accent-ink font-semibold'
                        : 'bg-surface-subtle border-line text-ink-secondary hover:text-ink hover:border-line-strong'
                    }`}
                  >
                    {city}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Loading Skeleton */}
          {isSearching && (
            <div className="space-y-6" aria-label="Loading destination results">
              <div className="bg-surface border border-line rounded-2xl p-6 grid md:grid-cols-12 gap-6 animate-pulse">
                <div className="md:col-span-5 h-56 rounded-2xl bg-surface-subtle" />
                <div className="md:col-span-7 space-y-3 py-2">
                  <div className="h-3 w-32 bg-surface-subtle rounded" />
                  <div className="h-8 w-2/3 bg-surface-subtle rounded" />
                  <div className="h-4 w-full bg-surface-subtle rounded" />
                  <div className="h-4 w-5/6 bg-surface-subtle rounded" />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="bg-surface border border-line rounded-2xl overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[16/10] bg-surface-subtle" />
                    <div className="p-5 space-y-3">
                      <div className="h-3 w-24 bg-surface-subtle rounded" />
                      <div className="h-5 w-3/4 bg-surface-subtle rounded" />
                      <div className="h-3 w-full bg-surface-subtle rounded" />
                      <div className="h-9 w-28 bg-surface-subtle rounded-xl ml-auto" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Error / Fallback Warning */}
          {!isSearching && worldResult?.warning && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-4 rounded-2xl bg-status-warning-bg border border-[var(--status-warning-border)] text-xs sm:text-sm text-ink"
            >
              <AlertCircle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p>{worldResult.warning}</p>
                {worldResult.source === 'curated-fallback' && (
                  <p className="text-xs text-ink-secondary">
                    Showing matching entries from your built-in curated catalog.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Destination Hero Overview */}
          {!isSearching && worldResult?.destination && (
            <section className="bg-surface border border-line rounded-2xl p-5 sm:p-6 shadow-[var(--shadow-card)]">
              <div className="grid md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-5">
                  <DestinationHeroImage
                    imageUrl={worldResult.destination.imageUrl}
                    alt={worldResult.destination.name}
                  />
                </div>

                <div className="md:col-span-7 space-y-3">
                  <p className="text-xs font-semibold text-accent-ink">
                    {worldResult.destination.locationLabel}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight">
                    {worldResult.destination.name}
                  </h2>
                  <p className="text-sm text-ink-secondary leading-relaxed">
                    {worldResult.destination.summary}
                  </p>
                  <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-ink-muted">
                    <span>
                      <span className="font-semibold text-ink tabular-nums">
                        {worldResult.attractions.length}
                      </span>{' '}
                      notable {worldResult.attractions.length === 1 ? 'place' : 'places'} found
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Attribution: {worldResult.destination.attribution}</span>
                    {worldResult.destination.sourceUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <a
                          href={worldResult.destination.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-accent-ink hover:underline"
                        >
                          <span>Read on Wikipedia</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Famous Attractions Grid */}
          {!isSearching && worldResult && worldResult.attractions.length > 0 && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-ink">
                  Famous Attractions &amp; Landmarks
                </h2>

                <div className="flex flex-wrap items-center gap-1.5">
                  {CATEGORIES.map((cat) => {
                    const isActive = worldCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setWorldCategory(cat)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                          isActive
                            ? 'bg-accent text-on-accent font-semibold'
                            : 'bg-surface border border-line text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredWorldAttractions.length > 0 ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredWorldAttractions.map((attraction) =>
                    renderAttractionCard(attraction)
                  )}
                </div>
              ) : (
                <div className="bg-surface border border-line rounded-2xl p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-ink">
                    No attractions match &ldquo;{worldCategory}&rdquo; for this destination.
                  </p>
                  <button
                    type="button"
                    onClick={() => setWorldCategory('All')}
                    className="text-xs font-semibold text-accent-ink hover:underline"
                  >
                    Show all {worldResult.attractions.length} attractions
                  </button>
                </div>
              )}

              <p className="text-[11px] text-ink-muted leading-relaxed">
                External destination photos and summaries come from free public Wikipedia &amp; Wikimedia Commons sources. Entry fees and visit durations are never estimated automatically — review or adjust them before adding a stop to your itinerary.
              </p>
            </section>
          )}

          {/* Empty state when nothing returned */}
          {!isSearching &&
            worldResult &&
            !worldResult.destination &&
            worldResult.attractions.length === 0 && (
              <div className="bg-surface border border-line rounded-2xl p-10 text-center space-y-3">
                <Compass className="w-8 h-8 text-accent-ink mx-auto" aria-hidden="true" />
                <h3 className="font-display text-lg font-bold text-ink">
                  No destination matches found
                </h3>
                <p className="text-sm text-ink-secondary max-w-md mx-auto">
                  Try searching a well-known city or country like Paris, Tokyo, Varanasi, Jaipur, or Bali, or switch to the Curated India Hubs tab.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void runWorldwideSearch('Paris')}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold"
                  >
                    Try Paris
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('curated')}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-ink text-xs font-semibold"
                  >
                    Browse Curated Hubs
                  </button>
                </div>
              </div>
            )}
        </div>
      )}

      {/* TAB 2: PRESERVED CURATED 5-HUB / ~40-PLACE CATALOG */}
      {activeTab === 'curated' && (
        <div className="space-y-6">
          <div className="bg-surface border border-line rounded-2xl p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  {DESTINATIONS[selectedHub].name}, {DESTINATIONS[selectedHub].state}
                </h2>
                <p className="text-xs sm:text-sm text-ink-secondary mt-0.5">
                  {DESTINATIONS[selectedHub].tagline}
                </p>
              </div>
              <span className="text-xs text-ink-muted whitespace-nowrap">
                {placesSource === 'firestore' ? 'Synced catalog' : 'Built-in catalog'} · Best season:{' '}
                <strong className="text-ink">{DESTINATIONS[selectedHub].bestSeason}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {CURATED_HUB_ORDER.map((hubId) => {
                const isSelected = selectedHub === hubId;
                return (
                  <button
                    key={hubId}
                    type="button"
                    onClick={() => {
                      setSelectedHub(hubId);
                      setCuratedCategory('All');
                    }}
                    className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      isSelected
                        ? 'bg-accent text-on-accent border-transparent'
                        : 'bg-surface-subtle border-line text-ink-secondary hover:text-ink hover:border-line-strong'
                    }`}
                  >
                    {DESTINATIONS[hubId].name}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={curatedSearch}
                  onChange={(e) => setCuratedSearch(e.target.value)}
                  placeholder={`Filter curated spots in ${DESTINATIONS[selectedHub].name}...`}
                  aria-label="Filter curated places"
                  className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-input-bg border border-input-border text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORIES.map((cat) => {
                  const isActive = curatedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCuratedCategory(cat)}
                      className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                        isActive
                          ? 'bg-accent-tint border-line-accent text-accent-ink font-semibold'
                          : 'bg-surface border-line text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {filteredCuratedAttractions.length > 0 ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCuratedAttractions.map((attraction) =>
                renderAttractionCard(attraction)
              )}
            </div>
          ) : (
            <div className="bg-surface border border-line rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-ink">
                No curated spots match your current filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCuratedSearch('');
                  setCuratedCategory('All');
                }}
                className="text-xs font-semibold text-accent-ink hover:underline"
              >
                Reset filters
              </button>
            </div>
          )}
        </div>
      )}

      {/* ADD TO TRIP MODAL */}
      {modalAttraction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-to-trip-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) {
              setModalAttraction(null);
            }
          }}
        >
          <div className="w-full max-w-lg bg-surface border border-line rounded-2xl shadow-[var(--shadow-popover)] overflow-hidden">
            <div className="px-6 py-4 border-b border-divider flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-accent-ink">Add to Itinerary</p>
                <h2
                  id="add-to-trip-modal-title"
                  className="font-display text-lg font-bold text-ink mt-0.5 leading-snug"
                >
                  {modalAttraction.name}
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  {modalAttraction.locationLabel} · {modalAttraction.category}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSaving && setModalAttraction(null)}
                aria-label="Close modal"
                className="p-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {savedTrips.length === 0 ? (
              <div className="p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-accent-tint text-accent-ink flex items-center justify-center mx-auto border border-line-accent">
                  <Compass className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-ink">
                    Create a trip first
                  </h3>
                  <p className="text-sm text-ink-secondary leading-relaxed">
                    You don&apos;t have any saved trips yet. Create a trip in Trip Setup so you can add {modalAttraction.name} to your itinerary.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setModalAttraction(null);
                      onCreateNewTrip();
                    }}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Create Trip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalAttraction(null)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-ink text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleConfirmAddToTrip(e)} className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="explore-select-trip"
                    className="block text-xs font-semibold text-ink"
                  >
                    Choose trip
                  </label>
                  <select
                    id="explore-select-trip"
                    value={selectedTripId}
                    onChange={(e) => {
                      setSelectedTripId(e.target.value);
                      setSelectedDay(1);
                      setModalError(null);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-input-bg border border-input-border text-sm text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    {savedTrips.map((rec) => {
                      const days = Math.max(
                        1,
                        getTripDays(rec.config.departureDate, rec.config.returnDate)
                      );
                      return (
                        <option key={rec.config.id} value={rec.config.id}>
                          {rec.config.title} ({DESTINATIONS[rec.config.destinationId].name} · {days}{' '}
                          {days === 1 ? 'day' : 'days'})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {modalDuplicateDay && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 p-3 rounded-xl bg-status-warning-bg border border-[var(--status-warning-border)] text-xs text-ink"
                  >
                    <AlertCircle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Already added to <strong>Day {modalDuplicateDay}</strong> of this trip. Duplicates are prevented automatically.
                    </span>
                  </div>
                )}

                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="explore-select-day"
                      className="block text-xs font-semibold text-ink"
                    >
                      Itinerary day
                    </label>
                    <select
                      id="explore-select-day"
                      value={Math.min(selectedDay, modalTripDays)}
                      onChange={(e) => setSelectedDay(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-input-bg border border-input-border text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-focus"
                    >
                      {Array.from({ length: modalTripDays }, (_, i) => i + 1).map((day) => (
                        <option key={day} value={day}>
                          Day {day}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="explore-duration"
                      className="block text-xs font-semibold text-ink"
                    >
                      Duration (hrs)
                    </label>
                    <input
                      id="explore-duration"
                      type="number"
                      min={0.5}
                      max={16}
                      step={0.5}
                      value={customDuration}
                      onChange={(e) => setCustomDuration(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-input-bg border border-input-border text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-focus"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="explore-cost"
                      className="block text-xs font-semibold text-ink"
                    >
                      Entry cost (₹)
                    </label>
                    <input
                      id="explore-cost"
                      type="number"
                      min={0}
                      max={200000}
                      step={10}
                      value={customCost}
                      onChange={(e) => setCustomCost(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-input-bg border border-input-border text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-focus"
                    />
                  </div>
                </div>

                {modalAttraction.estimatedCostPerPerson === null && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    Official ticket pricing isn&apos;t supplied by the public encyclopedia source — adjust the INR entry cost and duration above to fit your plan (keep ₹0 for free or TBD).
                  </p>
                )}

                {modalError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-xl bg-status-danger-bg border border-[var(--status-danger-border)] text-xs text-status-danger"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-divider">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setModalAttraction(null)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-ink text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || Boolean(modalDuplicateDay)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-55 text-on-accent text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>Confirm &amp; Add to Day {Math.min(selectedDay, modalTripDays)}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
