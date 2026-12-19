import { useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import { AlertCircle, Check, Compass, Copy, Loader2, Plus, RefreshCw } from 'lucide-react';
import firestoreRulesRaw from '../firestore.rules?raw';
import { AuthGate } from './components/AuthGate';
import { BudgetSummaryPage } from './components/BudgetSummaryPage';
import { DashboardPage } from './components/DashboardPage';
import { ExplorePlacesPage } from './components/ExplorePlacesPage';
import { ItineraryPage } from './components/ItineraryPage';
import { DesktopSidebar, Navbar } from './components/Navbar';
import { PrintableTripReport } from './components/PrintableTripReport';
import { TripSetupPage } from './components/TripSetupPage';
import {
  CURATED_PLACES,
  DESTINATIONS,
  INITIAL_DEMO_TRIP,
  buildDefaultAssumptions,
  buildStarterItinerary,
} from './data/sampleData';
import { auth } from './lib/firebase';
import { getReadableFirestoreErrorMessage } from './lib/firestoreError';
import {
  createItineraryItemInFirestore,
  createTripWithStarterItems,
  deleteItineraryItemAndResequence,
  deleteTripAndItems,
  fetchCuratedPlaces,
  reorderItineraryItemsInFirestore,
  replaceTripItineraryInFirestore,
  subscribeUserTripsAndItems,
  updateItineraryItemInFirestore,
  updateTripAndOptionalItinerary,
  updateTripAssumptionsInFirestore,
  updateTripInterestsInFirestore,
} from './services/firestoreService';
import { fetchDestinationWeather } from './services/weatherService';
import {
  AIGeneratedPlanResult,
  BudgetAssumptions,
  DestinationWeatherResult,
  ItineraryItem,
  PageId,
  Place,
  SavedTripRecord,
  TravelInterest,
  TripActivityEvent,
  TripActivityType,
  TripConfig,
} from './types/trip';
import { formatINR, getTripDays, offsetLocalDateISO } from './utils/budget';

export type ThemeMode = 'dark' | 'light';

export interface AddPlaceResult {
  added: boolean;
  existingDay?: number;
}

export interface AddAttractionPayload {
  placeId: string;
  name: string;
  category: ItineraryItem['category'];
  day: number;
  durationHours: number;
  costPerPerson: number;
  bestTime: 'Morning' | 'Afternoon' | 'Evening';
  notes: string;
  locationLabel?: string;
  sourceLabel?: string;
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('ai-travel-planner-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function formatActivityTime(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeUniqueStarterItems(
  destinationId: TripConfig['destinationId'],
  days: number,
  tripId: string
): ItineraryItem[] {
  return buildStarterItinerary(destinationId, days).map((item, idx) => ({
    ...item,
    id: `${tripId}-init-${idx}-${Math.random().toString(36).slice(2, 5)}`,
  }));
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [savedTrips, setSavedTrips] = useState<SavedTripRecord[]>([]);
  const [isLoadingTrips, setIsLoadingTrips] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRetryKey, setSyncRetryKey] = useState(0);
  const [copiedRules, setCopiedRules] = useState(false);

  const [curatedPlaces, setCuratedPlaces] = useState<Place[]>(CURATED_PLACES);
  const [placesSource, setPlacesSource] = useState<'firestore' | 'local-fallback'>(
    'local-fallback'
  );

  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [activities, setActivities] = useState<TripActivityEvent[]>([]);
  const [printTarget, setPrintTarget] = useState<{
    record: SavedTripRecord;
    weather: DestinationWeatherResult | null;
  } | null>(null);

  const assumptionsTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('ai-travel-planner-theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Persistent Firebase Authentication listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setSavedTrips([]);
        setActiveTripId(null);
        setEditingTripId(null);
        setActivities([]);
        setSyncError(null);
        setIsLoadingTrips(false);
      }
    });
    return unsubscribe;
  }, []);

  // Load curated places & subscribe to authenticated user's trips/itinerary_items
  useEffect(() => {
    if (!authReady || !user) return;

    const uid = user.uid;
    let isMounted = true;
    let unsubFirestore: (() => void) | undefined;
    setIsLoadingTrips(true);
    setSyncError(null);

    void (async () => {
      try {
        await user.getIdToken();
      } catch {
        // Proceed with existing token if refresh check fails
      }
      if (!isMounted) return;

      void fetchCuratedPlaces(uid).then((result) => {
        if (!isMounted) return;
        setCuratedPlaces(result.places);
        setPlacesSource(result.source);
      });

      unsubFirestore = subscribeUserTripsAndItems(
        uid,
        (records) => {
          if (!isMounted) return;
          setSavedTrips(records);
          setActiveTripId((curr) =>
            curr && records.some((r) => r.config.id === curr)
              ? curr
              : (records[0]?.config.id ?? null)
          );
          setIsLoadingTrips(false);
          setSyncError(null);
        },
        (err) => {
          if (!isMounted) return;
          setSyncError(getReadableFirestoreErrorMessage(err));
          setIsLoadingTrips(false);
        }
      );
    })();

    return () => {
      isMounted = false;
      if (unsubFirestore) unsubFirestore();
      if (assumptionsTimerRef.current !== null) {
        window.clearTimeout(assumptionsTimerRef.current);
        assumptionsTimerRef.current = null;
      }
    };
  }, [authReady, user, syncRetryKey]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSignOut = async () => {
    if (assumptionsTimerRef.current !== null) {
      window.clearTimeout(assumptionsTimerRef.current);
      assumptionsTimerRef.current = null;
    }
    await signOut(auth);
  };

  const activeRecord = useMemo(
    () => savedTrips.find((r) => r.config.id === activeTripId) ?? savedTrips[0] ?? null,
    [savedTrips, activeTripId]
  );

  const editingRecord = useMemo(
    () => (editingTripId ? savedTrips.find((r) => r.config.id === editingTripId) ?? null : null),
    [savedTrips, editingTripId]
  );

  const handlePrintTrip = async (targetRecord?: SavedTripRecord) => {
    const record = targetRecord ?? activeRecord;
    if (!record) return;

    let resolvedWeather: DestinationWeatherResult | null = null;
    try {
      const candidate = await Promise.race<DestinationWeatherResult | null>([
        fetchDestinationWeather(record.config.destinationId),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
      ]);
      if (candidate?.available && candidate.current) {
        resolvedWeather = candidate;
      }
    } catch {
      resolvedWeather = null;
    }

    setPrintTarget({ record, weather: resolvedWeather });
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (typeof window.print === 'function') {
          window.print();
        }
      });
    });
  };

  const createDraftTrip: TripConfig = useMemo(
    () => ({
      ...INITIAL_DEMO_TRIP,
      id: 'new-trip-draft',
      title: 'Jaipur Student Group Trip',
      createdAt: offsetLocalDateISO(0),
    }),
    []
  );

  const appendActivity = (
    type: TripActivityType,
    title: string,
    detail: string,
    tripTitle: string
  ) => {
    const nextEvent: TripActivityEvent = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      title,
      detail,
      tripTitle,
      timestampLabel: formatActivityTime(),
    };
    setActivities((prev) => [nextEvent, ...prev].slice(0, 25));
  };

  const handleNavigate = (page: PageId) => {
    if (page !== 'setup') {
      setEditingTripId(null);
    }
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateNewTrip = () => {
    setEditingTripId(null);
    setActivePage('setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewTrip = (tripId: string) => {
    setActiveTripId(tripId);
    setEditingTripId(null);
    setActivePage('itinerary');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditTrip = (tripId: string) => {
    setActiveTripId(tripId);
    setEditingTripId(tripId);
    setActivePage('setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteTrip = async (tripId: string): Promise<boolean> => {
    if (!user?.uid) return false;
    const target = savedTrips.find((r) => r.config.id === tripId);
    if (!target) return false;

    const knownIds = target.itinerary.map((i) => i.id);
    await deleteTripAndItems(user.uid, tripId, knownIds);

    const remaining = savedTrips.filter((r) => r.config.id !== tripId);
    setSavedTrips(remaining);
    if (activeTripId === tripId) {
      setActiveTripId(remaining[0]?.config.id ?? null);
    }
    if (editingTripId === tripId) {
      setEditingTripId(null);
    }

    appendActivity(
      'trip_deleted',
      'Trip deleted',
      `Removed ${DESTINATIONS[target.config.destinationId].name} trip (${target.itinerary.length} stops).`,
      target.config.title
    );
    return true;
  };

  const handleSaveTripFromSetup = async (savedConfig: TripConfig, isEdit: boolean) => {
    if (!user?.uid) {
      throw new Error('You must be signed in to save trips.');
    }

    const days = Math.max(1, getTripDays(savedConfig.departureDate, savedConfig.returnDate));
    const destName = DESTINATIONS[savedConfig.destinationId].name;

    if (isEdit) {
      const existingRecord = savedTrips.find((r) => r.config.id === savedConfig.id);
      if (!existingRecord) {
        throw new Error('The trip you are editing could not be found.');
      }

      const destinationChanged = existingRecord.config.destinationId !== savedConfig.destinationId;
      const nextItinerary = destinationChanged
        ? makeUniqueStarterItems(savedConfig.destinationId, days, savedConfig.id)
        : normalizeSequences(existingRecord.itinerary.filter((item) => item.day <= days));

      const nextAssumptions = destinationChanged
        ? buildDefaultAssumptions(savedConfig.destinationId, savedConfig.travellers, days)
        : existingRecord.assumptions;

      const itemsChanged =
        destinationChanged || nextItinerary.length !== existingRecord.itinerary.length;

      await updateTripAndOptionalItinerary(user.uid, savedConfig, nextAssumptions, {
        previousItemIds: existingRecord.itinerary.map((i) => i.id),
        nextItems: nextItinerary,
        replaceItinerary: itemsChanged,
      });

      setSavedTrips((prev) =>
        prev.map((record) =>
          record.config.id === savedConfig.id
            ? {
                config: savedConfig,
                itinerary: nextItinerary,
                assumptions: nextAssumptions,
                isDemo: false,
              }
            : record
        )
      );
      setActiveTripId(savedConfig.id);
      appendActivity(
        'trip_updated',
        'Trip updated',
        `${days}-day ${destName} plan · ${savedConfig.travellers} travellers · ${formatINR(savedConfig.dailyGroupBudget)}/day.`,
        savedConfig.title
      );
      return;
    }

    const uniqueTripId = makeUniqueId('trip');
    const finalConfig: TripConfig = {
      ...savedConfig,
      id: uniqueTripId,
    };
    const starterItems = makeUniqueStarterItems(finalConfig.destinationId, days, uniqueTripId);
    const defaultAssumptions = buildDefaultAssumptions(
      finalConfig.destinationId,
      finalConfig.travellers,
      days
    );

    await createTripWithStarterItems(user.uid, finalConfig, starterItems, defaultAssumptions);

    const newRecord: SavedTripRecord = {
      config: finalConfig,
      itinerary: starterItems,
      assumptions: defaultAssumptions,
      isDemo: false,
    };

    setSavedTrips((prev) => [newRecord, ...prev]);
    setActiveTripId(uniqueTripId);
    appendActivity(
      'trip_created',
      'Trip created',
      `${days}-day ${destName} trip for ${finalConfig.travellers} travellers (${formatINR(finalConfig.dailyGroupBudget)}/day).`,
      finalConfig.title
    );
  };

  const updateActiveRecord = (updater: (record: SavedTripRecord) => SavedTripRecord) => {
    if (!activeRecord) return;
    const targetId = activeRecord.config.id;
    setSavedTrips((prev) => prev.map((r) => (r.config.id === targetId ? updater(r) : r)));
  };

  const handleUpdateTripInterests = (interests: TravelInterest[]) => {
    if (!activeRecord) return;
    const tripId = activeRecord.config.id;
    updateActiveRecord((record) => ({
      ...record,
      config: { ...record.config, interests },
    }));
    void updateTripInterestsInFirestore(tripId, interests).catch((err) => {
      setSyncError(getReadableFirestoreErrorMessage(err));
    });
  };

  const findExistingMatch = (
    items: ItineraryItem[],
    placeId?: string,
    name?: string
  ): ItineraryItem | undefined => {
    const normalizedName = name?.trim().toLowerCase();
    return items.find(
      (i) =>
        (placeId && i.placeId === placeId) ||
        (normalizedName && i.name.trim().toLowerCase() === normalizedName)
    );
  };

  const handleAddPlaceToTrip = async (place: Place, day: number): Promise<AddPlaceResult> => {
    if (!activeRecord || !user?.uid) return { added: false };
    return handleAddAttractionToTrip(activeRecord.config.id, {
      placeId: place.id,
      name: place.name,
      category: place.category,
      day,
      durationHours: place.durationHours,
      costPerPerson: place.estimatedCostPerPerson,
      bestTime: place.bestTime,
      notes: place.studentDiscountNote || place.shortDescription,
      sourceLabel: 'Curated catalog',
    });
  };

  const handleAddAttractionToTrip = async (
    tripId: string,
    payload: AddAttractionPayload
  ): Promise<AddPlaceResult> => {
    if (!user?.uid) return { added: false };
    const targetRecord = savedTrips.find((r) => r.config.id === tripId);
    if (!targetRecord) return { added: false };

    const safePlaceId = payload.placeId
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);

    const existing = findExistingMatch(
      targetRecord.itinerary,
      safePlaceId || undefined,
      payload.name
    );
    if (existing) {
      return { added: false, existingDay: existing.day };
    }

    const slotMap = {
      Morning: '09:30 AM',
      Afternoon: '02:00 PM',
      Evening: '05:30 PM',
    } as const;

    const maxTripDays = Math.max(
      1,
      Math.min(14, getTripDays(targetRecord.config.departureDate, targetRecord.config.returnDate))
    );
    const clampedDay = Math.max(1, Math.min(maxTripDays, Math.round(payload.day)));
    const clampedDuration = Math.max(0.5, Math.min(16, Number(payload.durationHours) || 2));
    const clampedCost = Math.max(0, Math.round(Number(payload.costPerPerson) || 0));
    const cleanedName = payload.name.trim().slice(0, 140);
    const rawNotes = [
      payload.locationLabel ? `Location: ${payload.locationLabel}.` : '',
      payload.notes.trim(),
      payload.sourceLabel ? `(${payload.sourceLabel})` : '',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 500);

    const sameDayCount = targetRecord.itinerary.filter((item) => item.day === clampedDay).length;
    const nextItem: ItineraryItem = {
      id: makeUniqueId(`item-${safePlaceId || 'stop'}`.slice(0, 32)),
      placeId: safePlaceId || undefined,
      name: cleanedName,
      // Keep target trip's destinationId so existing Firestore rules validate cleanly without weakening security
      destinationId: targetRecord.config.destinationId,
      category: payload.category,
      day: clampedDay,
      sequence: sameDayCount + 1,
      timeSlot: slotMap[payload.bestTime] ?? '10:00 AM',
      durationHours: clampedDuration,
      costPerPerson: clampedCost,
      notes: rawNotes || `Added from Destination Explorer.`,
    };

    await createItineraryItemInFirestore(user.uid, targetRecord.config.id, nextItem);

    setSavedTrips((prev) =>
      prev.map((record) => {
        if (record.config.id !== targetRecord.config.id) return record;
        if (findExistingMatch(record.itinerary, safePlaceId || undefined, cleanedName)) {
          return record;
        }
        return {
          ...record,
          itinerary: normalizeSequences([...record.itinerary, nextItem]),
        };
      })
    );
    setActiveTripId(targetRecord.config.id);

    appendActivity(
      'place_added',
      'Place added',
      `Added ${cleanedName} to Day ${clampedDay} (${clampedCost === 0 ? 'Free / TBD' : `${formatINR(clampedCost)}/person`}).`,
      targetRecord.config.title
    );

    return { added: true };
  };

  const handleAddCustomOrCurated = async (
    item: Omit<ItineraryItem, 'id' | 'sequence'>
  ): Promise<AddPlaceResult> => {
    if (!activeRecord || !user?.uid) return { added: false };
    const existing = findExistingMatch(activeRecord.itinerary, item.placeId, item.name);
    if (existing) {
      return { added: false, existingDay: existing.day };
    }

    const sameDayCount = activeRecord.itinerary.filter((i) => i.day === item.day).length;
    const nextItem: ItineraryItem = {
      ...item,
      id: makeUniqueId('item'),
      sequence: sameDayCount + 1,
    };

    await createItineraryItemInFirestore(user.uid, activeRecord.config.id, nextItem);

    updateActiveRecord((record) => {
      if (findExistingMatch(record.itinerary, item.placeId, item.name)) return record;
      return {
        ...record,
        itinerary: normalizeSequences([...record.itinerary, nextItem]),
      };
    });

    appendActivity(
      'place_added',
      'Place added',
      `Added ${item.name} to Day ${item.day}.`,
      activeRecord.config.title
    );

    return { added: true };
  };

  const handleApplyGeneratedPlan = async (plan: AIGeneratedPlanResult) => {
    if (!activeRecord || !user?.uid) return;

    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const deduped = plan.items.filter((item) => {
      const normName = item.name.trim().toLowerCase();
      if (item.placeId && seenIds.has(item.placeId)) return false;
      if (seenNames.has(normName)) return false;
      if (item.placeId) seenIds.add(item.placeId);
      seenNames.add(normName);
      return true;
    });

    const normalizedItems = normalizeSequences(deduped).map((item, idx) => ({
      ...item,
      id: makeUniqueId(`ai-${idx}`),
    }));

    let nextConfig = activeRecord.config;
    let nextAssumptions = activeRecord.assumptions;

    if (plan.tripOverride) {
      const nextDest = plan.tripOverride.destinationId ?? activeRecord.config.destinationId;
      const nextReturn = plan.tripOverride.returnDate ?? activeRecord.config.returnDate;
      const nextDays = Math.max(1, getTripDays(activeRecord.config.departureDate, nextReturn));

      nextConfig = {
        ...activeRecord.config,
        ...plan.tripOverride,
      };

      if (
        (plan.tripOverride.destinationId &&
          plan.tripOverride.destinationId !== activeRecord.config.destinationId) ||
        plan.tripOverride.returnDate
      ) {
        nextAssumptions = buildDefaultAssumptions(
          nextDest,
          activeRecord.config.travellers,
          nextDays
        );
      }
    }

    const previousItemIds = activeRecord.itinerary.map((i) => i.id);
    await replaceTripItineraryInFirestore(
      user.uid,
      nextConfig,
      nextAssumptions,
      previousItemIds,
      normalizedItems,
      Boolean(plan.tripOverride)
    );

    updateActiveRecord(() => ({
      config: nextConfig,
      assumptions: nextAssumptions,
      itinerary: normalizedItems,
      isDemo: false,
    }));

    appendActivity(
      'itinerary_updated',
      'AI itinerary applied',
      `Applied ${normalizedItems.length} scheduled stops across ${plan.tripDays} days (${formatINR(plan.totalEstimatedTripCost)} est.).`,
      nextConfig.title
    );
  };

  const handleUpdateItem = async (id: string, updates: Partial<ItineraryItem>) => {
    if (!activeRecord) return;
    const target = activeRecord.itinerary.find((i) => i.id === id);
    if (!target) return;

    const dayChanged = updates.day !== undefined && updates.day !== target.day;
    const nextDay = updates.day ?? target.day;
    const nextSeq = dayChanged
      ? activeRecord.itinerary.filter((i) => i.day === nextDay).length + 1
      : (updates.sequence ?? target.sequence);

    await updateItineraryItemInFirestore(id, {
      ...updates,
      sequence: nextSeq,
    });

    updateActiveRecord((record) => ({
      ...record,
      itinerary: normalizeSequences(
        record.itinerary.map((item) =>
          item.id === id
            ? {
                ...item,
                ...updates,
                sequence: dayChanged ? Number.MAX_SAFE_INTEGER : (updates.sequence ?? item.sequence),
              }
            : item
        )
      ),
    }));

    appendActivity(
      'itinerary_updated',
      'Itinerary updated',
      `Updated details for ${updates.name ?? target.name} (Day ${updates.day ?? target.day}).`,
      activeRecord.config.title
    );
  };

  const handleRemoveItem = async (id: string) => {
    if (!activeRecord) return;
    const target = activeRecord.itinerary.find((i) => i.id === id);
    if (!target) return;

    const remainingNormalized = normalizeSequences(
      activeRecord.itinerary.filter((item) => item.id !== id)
    );
    const sameDayResequenced = remainingNormalized.filter((i) => i.day === target.day);

    await deleteItineraryItemAndResequence(id, sameDayResequenced);

    updateActiveRecord((record) => ({
      ...record,
      itinerary: remainingNormalized,
    }));

    appendActivity(
      'itinerary_updated',
      'Stop removed',
      `Removed ${target.name} from Day ${target.day}.`,
      activeRecord.config.title
    );
  };

  const handleRestoreItem = async (item: ItineraryItem) => {
    if (!activeRecord || !user?.uid) return;
    if (findExistingMatch(activeRecord.itinerary, item.placeId, item.name)) return;

    const sameDayCount = activeRecord.itinerary.filter((i) => i.day === item.day).length;
    const restoredItem: ItineraryItem = {
      ...item,
      id: makeUniqueId('restored'),
      sequence: sameDayCount + 1,
    };

    await createItineraryItemInFirestore(user.uid, activeRecord.config.id, restoredItem);

    updateActiveRecord((record) => {
      if (findExistingMatch(record.itinerary, item.placeId, item.name)) return record;
      return {
        ...record,
        itinerary: normalizeSequences([...record.itinerary, restoredItem]),
      };
    });

    appendActivity(
      'place_added',
      'Stop restored',
      `Restored ${item.name} back to Day ${item.day}.`,
      activeRecord.config.title
    );
  };

  const handleReorderItem = (id: string, direction: 'up' | 'down') => {
    if (!activeRecord) return;
    const target = activeRecord.itinerary.find((i) => i.id === id);
    if (!target) return;

    const dayItems = activeRecord.itinerary
      .filter((i) => i.day === target.day)
      .sort((a, b) => a.sequence - b.sequence);
    const otherItems = activeRecord.itinerary.filter((i) => i.day !== target.day);

    const index = dayItems.findIndex((i) => i.id === id);
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (index < 0 || swapIndex < 0 || swapIndex >= dayItems.length) return;

    const reordered = [...dayItems];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(swapIndex, 0, moved);

    const resequenced = reordered.map((item, idx) => ({
      ...item,
      sequence: idx + 1,
    }));

    updateActiveRecord(() => ({
      ...activeRecord,
      itinerary: [...otherItems, ...resequenced],
    }));

    void reorderItineraryItemsInFirestore(resequenced).catch((err) => {
      setSyncError(getReadableFirestoreErrorMessage(err));
    });
  };

  const handleUpdateAssumptions = (nextAssumptions: BudgetAssumptions) => {
    if (!activeRecord) return;
    const targetTripId = activeRecord.config.id;
    const tripTitle = activeRecord.config.title;

    updateActiveRecord((record) => ({
      ...record,
      assumptions: nextAssumptions,
    }));

    // Debounce Firestore write while keeping UI charts instant
    if (assumptionsTimerRef.current !== null) {
      window.clearTimeout(assumptionsTimerRef.current);
    }
    assumptionsTimerRef.current = window.setTimeout(() => {
      assumptionsTimerRef.current = null;
      void updateTripAssumptionsInFirestore(targetTripId, nextAssumptions).catch((err) => {
        setSyncError(getReadableFirestoreErrorMessage(err));
      });
    }, 800);

    const detail = `Updated stay (${formatINR(nextAssumptions.accommodationPerNightPerPerson)}/night) & transport (${formatINR(nextAssumptions.transportTotal)}).`;
    setActivities((prev) => {
      const updatedEvent: TripActivityEvent = {
        id:
          prev[0]?.type === 'budget_modified' && prev[0]?.tripTitle === tripTitle
            ? prev[0].id
            : `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'budget_modified',
        title: 'Budget modified',
        detail,
        tripTitle,
        timestampLabel: formatActivityTime(),
      };
      if (prev[0]?.type === 'budget_modified' && prev[0]?.tripTitle === tripTitle) {
        return [updatedEvent, ...prev.slice(1)];
      }
      return [updatedEvent, ...prev].slice(0, 25);
    });
  };

  const handleResetAssumptions = () => {
    if (!activeRecord) return;
    if (assumptionsTimerRef.current !== null) {
      window.clearTimeout(assumptionsTimerRef.current);
      assumptionsTimerRef.current = null;
    }

    const days = Math.max(
      1,
      getTripDays(activeRecord.config.departureDate, activeRecord.config.returnDate)
    );
    const defaults = buildDefaultAssumptions(
      activeRecord.config.destinationId,
      activeRecord.config.travellers,
      days
    );
    const targetTripId = activeRecord.config.id;

    updateActiveRecord((record) => ({
      ...record,
      assumptions: defaults,
    }));

    void updateTripAssumptionsInFirestore(targetTripId, defaults).catch((err) => {
      setSyncError(getReadableFirestoreErrorMessage(err));
    });

    appendActivity(
      'budget_modified',
      'Budget reset',
      `Restored student benchmark rates for ${DESTINATIONS[activeRecord.config.destinationId].name}.`,
      activeRecord.config.title
    );
  };

  const handleLoadPreset = async (presetDest: 'jaipur' | 'rishikesh' | 'goa') => {
    if (!user?.uid) return;

    const presetConfigs: Record<'jaipur' | 'rishikesh' | 'goa', TripConfig> = {
      jaipur: {
        ...INITIAL_DEMO_TRIP,
        id: makeUniqueId('trip-jaipur'),
        createdAt: offsetLocalDateISO(0),
      },
      rishikesh: {
        id: makeUniqueId('trip-rishikesh'),
        title: 'Rishikesh Rafting & Hostel Weekend',
        destinationId: 'rishikesh',
        departureDate: offsetLocalDateISO(16),
        returnDate: offsetLocalDateISO(18),
        travellers: 5,
        dailyGroupBudget: 6500,
        interests: ['adventure', 'nature'],
        createdAt: offsetLocalDateISO(0),
      },
      goa: {
        id: makeUniqueId('trip-goa'),
        title: 'South Goa Semester Break',
        destinationId: 'goa',
        departureDate: offsetLocalDateISO(24),
        returnDate: offsetLocalDateISO(27),
        travellers: 4,
        dailyGroupBudget: 7400,
        interests: ['nature', 'food', 'heritage'],
        createdAt: offsetLocalDateISO(0),
      },
    };

    const chosen = presetConfigs[presetDest];
    const days = Math.max(1, getTripDays(chosen.departureDate, chosen.returnDate));
    const starterItems = makeUniqueStarterItems(chosen.destinationId, days, chosen.id);
    const defaultAssumptions = buildDefaultAssumptions(
      chosen.destinationId,
      chosen.travellers,
      days
    );

    try {
      await createTripWithStarterItems(user.uid, chosen, starterItems, defaultAssumptions);
      const newRecord: SavedTripRecord = {
        config: chosen,
        itinerary: starterItems,
        assumptions: defaultAssumptions,
        isDemo: false,
      };
      setSavedTrips((prev) => [newRecord, ...prev]);
      setActiveTripId(chosen.id);
      setEditingTripId(null);
      if (activePage === 'dashboard' || activePage === 'setup') {
        setActivePage('itinerary');
      }
      appendActivity(
        'trip_created',
        'Starter trip created',
        `Saved ${days}-day ${DESTINATIONS[chosen.destinationId].name} starter trip to Cloud Firestore.`,
        chosen.title
      );
    } catch (err) {
      setSyncError(getReadableFirestoreErrorMessage(err));
    }
  };

  const handleRestoreDemoTrips = async () => {
    if (!user?.uid) return;

    const starterConfigs: TripConfig[] = [
      {
        ...INITIAL_DEMO_TRIP,
        id: makeUniqueId('trip-jaipur'),
        createdAt: offsetLocalDateISO(0),
      },
      {
        id: makeUniqueId('trip-rishikesh'),
        title: 'Rishikesh Rafting & Hostel Weekend',
        destinationId: 'rishikesh',
        departureDate: offsetLocalDateISO(-18),
        returnDate: offsetLocalDateISO(-16),
        travellers: 5,
        dailyGroupBudget: 6500,
        interests: ['adventure', 'nature'],
        createdAt: offsetLocalDateISO(-24),
      },
    ];

    const createdRecords: SavedTripRecord[] = [];
    for (const cfg of starterConfigs) {
      const days = Math.max(1, getTripDays(cfg.departureDate, cfg.returnDate));
      const items = makeUniqueStarterItems(cfg.destinationId, days, cfg.id);
      const assumptions = buildDefaultAssumptions(cfg.destinationId, cfg.travellers, days);
      await createTripWithStarterItems(user.uid, cfg, items, assumptions);
      createdRecords.push({
        config: cfg,
        itinerary: items,
        assumptions,
        isDemo: false,
      });
    }

    setSavedTrips((prev) => [...createdRecords, ...prev]);
    setActiveTripId((prev) => prev ?? createdRecords[0]?.config.id ?? null);
    appendActivity(
      'trip_created',
      'Starter trips saved',
      'Saved Jaipur (upcoming) and Rishikesh (completed) starter trips to Firestore.',
      'Cloud Workspace'
    );
  };

  // Auth loading gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-canvas text-ink gap-3 px-4">
        <Loader2 className="w-7 h-7 animate-spin text-accent" />
        <p className="text-sm font-medium text-ink-secondary">
          Restoring your session...
        </p>
      </div>
    );
  }

  // Unauthenticated gate
  if (!user) {
    return <AuthGate theme={theme} onToggleTheme={handleToggleTheme} />;
  }

  const activeDestName = activeRecord
    ? DESTINATIONS[activeRecord.config.destinationId].name
    : 'No active trip';

  const userDisplayName =
    user.displayName || user.email?.split('@')[0] || 'Traveller';

  const renderEmptyTripWorkspace = () => (
    <div className="py-16">
      <div className="max-w-lg mx-auto bg-surface border border-line rounded-2xl p-8 text-center space-y-4 shadow-[var(--shadow-card)]">
        <span className="w-11 h-11 rounded-xl bg-accent-tint text-accent-ink flex items-center justify-center mx-auto border border-line-accent">
          <Compass className="w-5 h-5" />
        </span>
        <h1 className="font-display text-xl font-bold text-ink">
          No Active Trip Selected
        </h1>
        <p className="text-sm text-ink-secondary leading-relaxed">
          Create a new group trip or load starter trips from your Dashboard to plan stops and sync INR budgets to Firestore.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleCreateNewTrip}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Trip</span>
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="px-4 py-2.5 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-ink text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Open Dashboard
          </button>
        </div>
      </div>
    </div>
  );

  const navProps = {
    activePage,
    onNavigate: handleNavigate,
    onCreateNewTrip: handleCreateNewTrip,
    savedTrips,
    activeTripId,
    onSelectTrip: (tripId: string) => setActiveTripId(tripId),
    tripTitle: activeRecord?.config.title ?? '',
    travellers: activeRecord?.config.travellers ?? 0,
    itineraryCount: activeRecord?.itinerary.length ?? 0,
    userDisplayName,
    userEmail: user.email ?? '',
    onSignOut: handleSignOut,
    onLoadPreset: handleLoadPreset,
    theme,
    onToggleTheme: handleToggleTheme,
  };

  const effectivePrintRecord = printTarget?.record ?? activeRecord;
  const effectivePrintWeather =
    printTarget && printTarget.record.config.id === effectivePrintRecord?.config.id
      ? printTarget.weather
      : null;

  return (
    <>
      <div className="no-print min-h-screen flex bg-canvas text-ink transition-colors duration-200">
        <DesktopSidebar {...navProps} />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <Navbar {...navProps} />

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-8">
          {syncError && (
            <div
              role="alert"
              className="mb-6 rounded-2xl bg-status-danger-bg border border-[var(--status-danger-border)] p-4 text-xs sm:text-sm text-status-danger space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-status-danger shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">{syncError}</p>
                    {syncError.toLowerCase().includes('permission denied') && (
                      <p className="text-xs text-status-danger/90 mt-1 leading-relaxed">
                        In Firebase Console for project <code className="font-mono font-semibold">ai-travel-planner-cd399</code>, open{' '}
                        <strong>Firestore Database → Rules</strong>, paste <code className="font-mono">firestore.rules</code>, click{' '}
                        <strong>Publish</strong>, and then click <strong>Retry Sync</strong>.
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSyncError(null)}
                  className="text-xs font-semibold underline shrink-0"
                >
                  Dismiss
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSyncRetryKey((k) => k + 1)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Sync</span>
                </button>
                {syncError.toLowerCase().includes('permission denied') && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(firestoreRulesRaw);
                        setCopiedRules(true);
                        window.setTimeout(() => setCopiedRules(false), 2000);
                      } catch {
                        // Ignore clipboard errors
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--status-danger-border)] bg-surface hover:bg-surface-subtle text-ink text-xs font-semibold transition-colors"
                  >
                    {copiedRules ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-status-success" />
                        <span>Copied firestore.rules</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy firestore.rules</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {activePage === 'dashboard' && (
            <DashboardPage
              savedTrips={savedTrips}
              activeTripId={activeTripId}
              activities={activities}
              userName={userDisplayName}
              isLoadingTrips={isLoadingTrips}
              syncError={syncError}
              placesCount={curatedPlaces.length}
              onRetrySync={() => setSyncRetryKey((k) => k + 1)}
              onCreateNewTrip={handleCreateNewTrip}
              onViewTrip={handleViewTrip}
              onEditTrip={handleEditTrip}
              onDeleteTrip={handleDeleteTrip}
              onRestoreDemoTrips={handleRestoreDemoTrips}
              onClearActivities={() => setActivities([])}
              onNavigate={handleNavigate}
              onPrintTrip={(rec) => handlePrintTrip(rec)}
            />
          )}

          {activePage === 'setup' && (
            <TripSetupPage
              currentTrip={editingRecord ? editingRecord.config : createDraftTrip}
              isEditing={Boolean(editingRecord)}
              onSaveTrip={handleSaveTripFromSetup}
              onCancelEdit={() => {
                setEditingTripId(null);
                handleNavigate('dashboard');
              }}
              onNavigate={handleNavigate}
            />
          )}

          {activePage === 'explore' && (
            <ExplorePlacesPage
              trip={activeRecord?.config ?? null}
              savedTrips={savedTrips}
              itinerary={activeRecord?.itinerary ?? []}
              places={curatedPlaces}
              placesSource={placesSource}
              theme={theme}
              onAddPlaceToTrip={handleAddPlaceToTrip}
              onAddAttractionToTrip={handleAddAttractionToTrip}
              onCreateNewTrip={handleCreateNewTrip}
              onViewTrip={handleViewTrip}
              onNavigate={handleNavigate}
            />
          )}

          {activePage === 'itinerary' &&
            (activeRecord ? (
              <ItineraryPage
                trip={activeRecord.config}
                itinerary={activeRecord.itinerary}
                assumptions={activeRecord.assumptions}
                places={curatedPlaces}
                theme={theme}
                onAddCustomOrCurated={handleAddCustomOrCurated}
                onApplyGeneratedPlan={handleApplyGeneratedPlan}
                onUpdateTripInterests={handleUpdateTripInterests}
                onUpdateItem={handleUpdateItem}
                onRemoveItem={handleRemoveItem}
                onReorderItem={handleReorderItem}
                onRestoreItem={handleRestoreItem}
                onNavigate={handleNavigate}
                onPrintTrip={() => handlePrintTrip(activeRecord)}
              />
            ) : (
              renderEmptyTripWorkspace()
            ))}

          {activePage === 'budget' &&
            (activeRecord ? (
              <BudgetSummaryPage
                trip={activeRecord.config}
                itinerary={activeRecord.itinerary}
                assumptions={activeRecord.assumptions}
                onUpdateAssumptions={handleUpdateAssumptions}
                onResetAssumptions={handleResetAssumptions}
                onNavigate={handleNavigate}
                theme={theme}
                userId={user.uid}
                userName={userDisplayName}
                onPrintTrip={() => handlePrintTrip(activeRecord)}
              />
            ) : (
              renderEmptyTripWorkspace()
            ))}
        </main>

        <footer className="border-t border-line bg-surface mt-auto transition-colors duration-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-ink-secondary">
            <div>
              <span className="font-semibold text-ink">AI Travel Planner</span>
              <span className="mx-2 text-ink-muted" aria-hidden="true">·</span>
              <span>
                {activeDestName} · <span className="tabular-nums">{savedTrips.length}</span>{' '}
                {savedTrips.length === 1 ? 'saved trip' : 'saved trips'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              {(
                [
                  { id: 'dashboard', label: 'Dashboard' },
                  { id: 'setup', label: 'Trip Setup' },
                  { id: 'explore', label: 'Explore Places' },
                  { id: 'itinerary', label: 'Itinerary' },
                  { id: 'budget', label: 'Budget Summary' },
                ] as { id: PageId; label: string }[]
              ).map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavigate(link.id)}
                  className="hover:text-accent-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded"
                >
                  {link.label}
                </button>
              ))}
            </div>
          </div>
        </footer>
      </div>
    </div>

      {effectivePrintRecord && (
        <PrintableTripReport
          trip={effectivePrintRecord.config}
          itinerary={effectivePrintRecord.itinerary}
          assumptions={effectivePrintRecord.assumptions}
          userId={user.uid}
          userName={userDisplayName}
          weather={effectivePrintWeather}
        />
      )}
    </>
  );
}

function normalizeSequences(items: ItineraryItem[]): ItineraryItem[] {
  const byDay = new Map<number, ItineraryItem[]>();
  items.forEach((item) => {
    const list = byDay.get(item.day) || [];
    list.push(item);
    byDay.set(item.day, list);
  });

  const result: ItineraryItem[] = [];
  Array.from(byDay.keys())
    .sort((a, b) => a - b)
    .forEach((day) => {
      const sorted = (byDay.get(day) || []).sort((a, b) => a.sequence - b.sequence);
      sorted.forEach((item, idx) => {
        result.push({ ...item, sequence: idx + 1 });
      });
    });

  return result;
}
