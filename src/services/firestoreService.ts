import {
  Timestamp,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CURATED_PLACES, DESTINATIONS, buildDefaultAssumptions } from '../data/sampleData';
import {
  BudgetAssumptions,
  DestinationId,
  ItineraryItem,
  Place,
  PlaceCategory,
  SavedTripRecord,
  TravelInterest,
  TripConfig,
} from '../types/trip';
import { getTripDays, offsetLocalDateISO } from '../utils/budget';
import { db } from '../lib/firebase';
import { OperationType, handleFirestoreError } from '../lib/firestoreError';

export const COLLECTIONS = {
  TRIPS: 'trips',
  PLACES: 'places',
  ITINERARY_ITEMS: 'itinerary_items',
} as const;

const VALID_DESTINATIONS = new Set<DestinationId>([
  'jaipur',
  'rishikesh',
  'goa',
  'manali',
  'udaipur',
]);

const VALID_CATEGORIES = new Set<PlaceCategory>([
  'Heritage',
  'Adventure',
  'Food & Markets',
  'Nature & Views',
  'Culture',
]);

const INTEREST_TO_CATEGORY: Record<string, PlaceCategory> = {
  heritage: 'Heritage',
  adventure: 'Adventure',
  food: 'Food & Markets',
  shopping: 'Food & Markets',
  nature: 'Nature & Views',
  culture: 'Culture',
};

const CATEGORY_TO_INTEREST: Record<PlaceCategory, TravelInterest> = {
  Heritage: 'heritage',
  Adventure: 'adventure',
  'Food & Markets': 'food',
  'Nature & Views': 'nature',
  Culture: 'culture',
};

function asDestinationId(value: unknown): DestinationId {
  if (typeof value === 'string' && VALID_DESTINATIONS.has(value as DestinationId)) {
    return value as DestinationId;
  }
  return 'jaipur';
}

function asPlaceCategory(value: unknown, fallbackInterest?: string): PlaceCategory {
  if (typeof value === 'string' && VALID_CATEGORIES.has(value as PlaceCategory)) {
    return value as PlaceCategory;
  }
  if (fallbackInterest && INTEREST_TO_CATEGORY[fallbackInterest.toLowerCase()]) {
    return INTEREST_TO_CATEGORY[fallbackInterest.toLowerCase()];
  }
  return 'Heritage';
}

function timestampToISODate(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString().slice(0, 10);
  }
  if (typeof value === 'string' && value.length >= 10) {
    return value.slice(0, 10);
  }
  return offsetLocalDateISO(0);
}

function sanitizeAssumptions(
  raw: unknown,
  destinationId: DestinationId,
  travellers: number,
  days: number
): BudgetAssumptions {
  const defaults = buildDefaultAssumptions(destinationId, travellers, days);
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  return {
    transportTotal:
      typeof obj.transportTotal === 'number' && obj.transportTotal >= 0
        ? Math.round(obj.transportTotal)
        : defaults.transportTotal,
    accommodationPerNightPerPerson:
      typeof obj.accommodationPerNightPerPerson === 'number' &&
      obj.accommodationPerNightPerPerson >= 0
        ? Math.round(obj.accommodationPerNightPerPerson)
        : defaults.accommodationPerNightPerPerson,
    foodPerDayPerPerson:
      typeof obj.foodPerDayPerPerson === 'number' && obj.foodPerDayPerPerson >= 0
        ? Math.round(obj.foodPerDayPerPerson)
        : defaults.foodPerDayPerPerson,
    miscTotal:
      typeof obj.miscTotal === 'number' && obj.miscTotal >= 0
        ? Math.round(obj.miscTotal)
        : defaults.miscTotal,
  };
}

function mapTripDocToConfigAndAssumptions(
  docId: string,
  data: Record<string, unknown>
): {
  config: TripConfig;
  assumptions: BudgetAssumptions;
  updatedAtMs: number;
} {
  const destinationId = asDestinationId(data.destination);
  const departureDate =
    typeof data.start_date === 'string' && data.start_date
      ? data.start_date
      : offsetLocalDateISO(7);
  const returnDate =
    typeof data.end_date === 'string' && data.end_date ? data.end_date : offsetLocalDateISO(9);
  const travellers =
    typeof data.travellers === 'number' && data.travellers >= 1
      ? Math.min(20, Math.round(data.travellers))
      : 4;
  const dailyBudgetPaise =
    typeof data.daily_budget_paise === 'number' && data.daily_budget_paise >= 0
      ? data.daily_budget_paise
      : DESTINATIONS[destinationId].avgDailyBudgetPerPerson * travellers * 100;
  const dailyGroupBudget = Math.max(500, Math.round(dailyBudgetPaise / 100));
  const days = Math.max(1, getTripDays(departureDate, returnDate));
  const interests = Array.isArray(data.interests)
    ? data.interests.filter((i): i is TravelInterest => typeof i === 'string')
    : [];

  const title =
    typeof data.title === 'string' && data.title.trim()
      ? data.title.trim()
      : `${DESTINATIONS[destinationId].name} Group Trip`;

  const updatedAtMs =
    data.updated_at instanceof Timestamp
      ? data.updated_at.toMillis()
      : data.created_at instanceof Timestamp
        ? data.created_at.toMillis()
        : 0;

  return {
    config: {
      id: typeof data.id === 'string' && data.id ? data.id : docId,
      title,
      destinationId,
      departureDate,
      returnDate,
      travellers,
      dailyGroupBudget,
      interests,
      createdAt: timestampToISODate(data.created_at),
    },
    assumptions: sanitizeAssumptions(data.assumptions, destinationId, travellers, days),
    updatedAtMs,
  };
}

function mapItineraryDocToItem(docId: string, data: Record<string, unknown>): {
  tripId: string;
  item: ItineraryItem;
} {
  const destinationId = asDestinationId(data.destination);
  return {
    tripId: typeof data.trip_id === 'string' ? data.trip_id : '',
    item: {
      id: typeof data.id === 'string' && data.id ? data.id : docId,
      placeId:
        typeof data.place_id === 'string' && data.place_id.trim()
          ? data.place_id.trim()
          : undefined,
      name: typeof data.name === 'string' && data.name ? data.name : 'Saved Stop',
      destinationId,
      category: asPlaceCategory(data.category),
      day: typeof data.day === 'number' && data.day >= 1 ? Math.round(data.day) : 1,
      sequence:
        typeof data.sequence === 'number' && data.sequence >= 1 ? Math.round(data.sequence) : 1,
      timeSlot:
        typeof data.time_slot === 'string' && data.time_slot ? data.time_slot : '10:00 AM',
      durationHours:
        typeof data.duration_hours === 'number' && data.duration_hours >= 0.5
          ? data.duration_hours
          : 2,
      costPerPerson:
        typeof data.cost_per_person === 'number' && data.cost_per_person >= 0
          ? Math.round(data.cost_per_person)
          : 0,
      notes: typeof data.notes === 'string' ? data.notes : '',
      recommendationReason:
        typeof data.recommendation_reason === 'string' && data.recommendation_reason
          ? data.recommendation_reason
          : undefined,
    },
  };
}

function serializeTripPayload(
  uid: string,
  config: TripConfig,
  assumptions: BudgetAssumptions,
  isCreate: boolean
) {
  const base = {
    id: config.id,
    owner_id: uid,
    destination: config.destinationId,
    start_date: config.departureDate,
    end_date: config.returnDate,
    daily_budget_paise: Math.min(100000000, Math.round(Math.max(500, config.dailyGroupBudget) * 100)),
    title: config.title.trim().slice(0, 120),
    travellers: Math.min(20, Math.max(1, Math.round(config.travellers))),
    interests: config.interests.slice(0, 6),
    assumptions: {
      transportTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.transportTotal))),
      accommodationPerNightPerPerson: Math.min(
        1000000,
        Math.max(0, Math.round(assumptions.accommodationPerNightPerPerson))
      ),
      foodPerDayPerPerson: Math.min(1000000, Math.max(0, Math.round(assumptions.foodPerDayPerPerson))),
      miscTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.miscTotal))),
    },
    updated_at: serverTimestamp(),
  };

  return isCreate ? { ...base, created_at: serverTimestamp() } : base;
}

function serializeItineraryItemPayload(
  uid: string,
  tripId: string,
  item: ItineraryItem,
  isCreate: boolean
) {
  const base = {
    id: item.id,
    owner_id: uid,
    trip_id: tripId,
    place_id: (item.placeId ?? '').slice(0, 128),
    day: Math.min(14, Math.max(1, Math.round(item.day))),
    sequence: Math.min(100, Math.max(1, Math.round(item.sequence))),
    name: item.name.trim().slice(0, 140),
    destination: item.destinationId,
    category: item.category,
    time_slot: (item.timeSlot.trim() || '10:00 AM').slice(0, 40),
    duration_hours: Math.min(16, Math.max(0.5, item.durationHours)),
    cost_per_person: Math.min(1000000, Math.max(0, Math.round(item.costPerPerson))),
    notes: (item.notes || '').slice(0, 500),
    recommendation_reason: (item.recommendationReason || '').slice(0, 400),
    updated_at: serverTimestamp(),
  };

  return isCreate ? { ...base, created_at: serverTimestamp() } : base;
}

export function subscribeUserTripsAndItems(
  uid: string,
  onUpdate: (records: SavedTripRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  let latestTrips: {
    config: TripConfig;
    assumptions: BudgetAssumptions;
    updatedAtMs: number;
  }[] = [];
  let latestItemsByTrip = new Map<string, ItineraryItem[]>();
  let tripsReady = false;
  let itemsReady = false;

  const emitIfReady = () => {
    if (!tripsReady || !itemsReady) return;
    const sortedTrips = [...latestTrips].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const records: SavedTripRecord[] = sortedTrips.map(({ config, assumptions }) => {
      const items = [...(latestItemsByTrip.get(config.id) || [])].sort(
        (a, b) => a.day - b.day || a.sequence - b.sequence
      );
      return {
        config,
        assumptions,
        itinerary: items,
        isDemo: false,
      };
    });
    onUpdate(records);
  };

  const tripsQuery = query(
    collection(db, COLLECTIONS.TRIPS),
    where('owner_id', '==', uid),
    limit(50)
  );

  const itemsQuery = query(
    collection(db, COLLECTIONS.ITINERARY_ITEMS),
    where('owner_id', '==', uid),
    limit(400)
  );

  const unsubTrips = onSnapshot(
    tripsQuery,
    (snapshot) => {
      latestTrips = snapshot.docs.map((d) =>
        mapTripDocToConfigAndAssumptions(d.id, d.data() as Record<string, unknown>)
      );
      tripsReady = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.TRIPS);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );

  const unsubItems = onSnapshot(
    itemsQuery,
    (snapshot) => {
      const grouped = new Map<string, ItineraryItem[]>();
      snapshot.docs.forEach((d) => {
        const { tripId, item } = mapItineraryDocToItem(d.id, d.data() as Record<string, unknown>);
        if (!tripId) return;
        const list = grouped.get(tripId) || [];
        list.push(item);
        grouped.set(tripId, list);
      });
      latestItemsByTrip = grouped;
      itemsReady = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ITINERARY_ITEMS);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );

  return () => {
    unsubTrips();
    unsubItems();
  };
}

export interface PlacesFetchResult {
  places: Place[];
  source: 'firestore' | 'local-fallback';
}

export async function fetchCuratedPlaces(uid: string): Promise<PlacesFetchResult> {
  if (!uid) {
    return { places: CURATED_PLACES, source: 'local-fallback' };
  }

  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.PLACES), limit(100)));
    if (snap.empty) {
      return { places: CURATED_PLACES, source: 'local-fallback' };
    }

    const fallbackById = new Map(CURATED_PLACES.map((p) => [p.id, p]));
    const mapped: Place[] = snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      const docId = typeof raw.id === 'string' && raw.id ? raw.id : d.id;
      const localMatch = fallbackById.get(docId);
      const destinationId = asDestinationId(raw.destination ?? localMatch?.destinationId);
      const interestStr = typeof raw.interest === 'string' ? raw.interest : undefined;
      const category = asPlaceCategory(raw.category ?? localMatch?.category, interestStr);
      const visitMinutes =
        typeof raw.visit_minutes === 'number' && raw.visit_minutes > 0
          ? raw.visit_minutes
          : (localMatch?.durationHours ?? 2) * 60;
      const estimatedCost =
        typeof raw.estimated_cost === 'number' && raw.estimated_cost >= 0
          ? Math.round(raw.estimated_cost)
          : (localMatch?.estimatedCostPerPerson ?? 0);

      const interests = Array.isArray(raw.interests)
        ? raw.interests.filter((i): i is TravelInterest => typeof i === 'string')
        : interestStr
          ? [interestStr as TravelInterest]
          : localMatch?.interests || [CATEGORY_TO_INTEREST[category]];

      return {
        id: docId,
        name:
          typeof raw.name === 'string' && raw.name.trim()
            ? raw.name.trim()
            : localMatch?.name || 'Curated Place',
        destinationId,
        category,
        estimatedCostPerPerson: estimatedCost,
        durationHours: Math.max(0.5, Number((visitMinutes / 60).toFixed(1))),
        bestTime:
          raw.best_time === 'Morning' ||
          raw.best_time === 'Afternoon' ||
          raw.best_time === 'Evening'
            ? raw.best_time
            : localMatch?.bestTime || 'Morning',
        shortDescription:
          typeof raw.short_description === 'string' && raw.short_description
            ? raw.short_description
            : localMatch?.shortDescription ||
              `Curated ${category.toLowerCase()} stop in ${DESTINATIONS[destinationId].name}.`,
        imageUrl:
          typeof raw.image_url === 'string' && raw.image_url
            ? raw.image_url
            : localMatch?.imageUrl || DESTINATIONS[destinationId].heroImage,
        svgMotif: localMatch?.svgMotif || 'fort',
        studentDiscountNote:
          typeof raw.student_discount_note === 'string'
            ? raw.student_discount_note
            : localMatch?.studentDiscountNote,
        zone: typeof raw.zone === 'string' ? raw.zone : localMatch?.zone,
        interests,
      };
    });

    return { places: mapped, source: 'firestore' };
  } catch (error) {
    // Log structured context but allow fallback catalog if places rule/collection isn't ready
    console.warn('Could not fetch Firestore places collection, using bundled catalog fallback:', error);
    return { places: CURATED_PLACES, source: 'local-fallback' };
  }
}

export async function createTripWithStarterItems(
  uid: string,
  config: TripConfig,
  starterItems: ItineraryItem[],
  assumptions: BudgetAssumptions
): Promise<void> {
  const batch = writeBatch(db);
  const tripRef = doc(db, COLLECTIONS.TRIPS, config.id);
  batch.set(tripRef, serializeTripPayload(uid, config, assumptions, true));

  starterItems.forEach((item) => {
    const itemRef = doc(db, COLLECTIONS.ITINERARY_ITEMS, item.id);
    batch.set(itemRef, serializeItineraryItemPayload(uid, config.id, item, true));
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTIONS.TRIPS}/${config.id}`);
  }
}

export async function updateTripAndOptionalItinerary(
  uid: string,
  config: TripConfig,
  assumptions: BudgetAssumptions,
  options?: {
    previousItemIds?: string[];
    nextItems?: ItineraryItem[];
    replaceItinerary?: boolean;
  }
): Promise<void> {
  const batch = writeBatch(db);
  const tripRef = doc(db, COLLECTIONS.TRIPS, config.id);

  batch.update(tripRef, {
    destination: config.destinationId,
    start_date: config.departureDate,
    end_date: config.returnDate,
    daily_budget_paise: Math.min(100000000, Math.round(Math.max(500, config.dailyGroupBudget) * 100)),
    title: config.title.trim().slice(0, 120),
    travellers: Math.min(20, Math.max(1, Math.round(config.travellers))),
    interests: config.interests.slice(0, 6),
    assumptions: {
      transportTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.transportTotal))),
      accommodationPerNightPerPerson: Math.min(
        1000000,
        Math.max(0, Math.round(assumptions.accommodationPerNightPerPerson))
      ),
      foodPerDayPerPerson: Math.min(1000000, Math.max(0, Math.round(assumptions.foodPerDayPerPerson))),
      miscTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.miscTotal))),
    },
    updated_at: serverTimestamp(),
  });

  if (options?.replaceItinerary && options.previousItemIds && options.nextItems) {
    const nextIds = new Set(options.nextItems.map((i) => i.id));
    options.previousItemIds.forEach((prevId) => {
      if (!nextIds.has(prevId)) {
        batch.delete(doc(db, COLLECTIONS.ITINERARY_ITEMS, prevId));
      }
    });
    const prevSet = new Set(options.previousItemIds);
    options.nextItems.forEach((item) => {
      const ref = doc(db, COLLECTIONS.ITINERARY_ITEMS, item.id);
      if (prevSet.has(item.id)) {
        const payload = serializeItineraryItemPayload(uid, config.id, item, false);
        batch.update(ref, {
          day: payload.day,
          sequence: payload.sequence,
          name: payload.name,
          category: payload.category,
          time_slot: payload.time_slot,
          duration_hours: payload.duration_hours,
          cost_per_person: payload.cost_per_person,
          notes: payload.notes,
          recommendation_reason: payload.recommendation_reason,
          updated_at: serverTimestamp(),
        });
      } else {
        batch.set(ref, serializeItineraryItemPayload(uid, config.id, item, true));
      }
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.TRIPS}/${config.id}`);
  }
}

export async function deleteTripAndItems(
  uid: string,
  tripId: string,
  knownItemIds: string[]
): Promise<void> {
  const batch = writeBatch(db);
  const itemIdsToDelete = new Set<string>(knownItemIds);

  try {
    // Also query any orphaned items for this trip owned by uid to ensure clean deletion
    const q = query(
      collection(db, COLLECTIONS.ITINERARY_ITEMS),
      where('owner_id', '==', uid),
      where('trip_id', '==', tripId),
      limit(200)
    );
    const snap = await getDocs(q);
    snap.docs.forEach((d) => itemIdsToDelete.add(d.id));
  } catch {
    // Fallback to knownItemIds if query fails
  }

  itemIdsToDelete.forEach((itemId) => {
    batch.delete(doc(db, COLLECTIONS.ITINERARY_ITEMS, itemId));
  });
  batch.delete(doc(db, COLLECTIONS.TRIPS, tripId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.TRIPS}/${tripId}`);
  }
}

export async function updateTripInterestsInFirestore(
  tripId: string,
  interests: TravelInterest[]
): Promise<void> {
  try {
    await updateDoc(doc(db, COLLECTIONS.TRIPS, tripId), {
      interests: interests.slice(0, 6),
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.TRIPS}/${tripId}`);
  }
}

export async function updateTripAssumptionsInFirestore(
  tripId: string,
  assumptions: BudgetAssumptions
): Promise<void> {
  try {
    await updateDoc(doc(db, COLLECTIONS.TRIPS, tripId), {
      assumptions: {
        transportTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.transportTotal))),
        accommodationPerNightPerPerson: Math.min(
          1000000,
          Math.max(0, Math.round(assumptions.accommodationPerNightPerPerson))
        ),
        foodPerDayPerPerson: Math.min(
          1000000,
          Math.max(0, Math.round(assumptions.foodPerDayPerPerson))
        ),
        miscTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.miscTotal))),
      },
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.TRIPS}/${tripId}`);
  }
}

export async function createItineraryItemInFirestore(
  uid: string,
  tripId: string,
  item: ItineraryItem
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, COLLECTIONS.ITINERARY_ITEMS, item.id),
      serializeItineraryItemPayload(uid, tripId, item, true)
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${COLLECTIONS.ITINERARY_ITEMS}/${item.id}`
    );
  }
}

export async function updateItineraryItemInFirestore(
  itemId: string,
  updates: Partial<ItineraryItem>
): Promise<void> {
  const payload: Record<string, unknown> = {
    updated_at: serverTimestamp(),
  };

  if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 140);
  if (updates.day !== undefined) payload.day = Math.min(14, Math.max(1, Math.round(updates.day)));
  if (updates.sequence !== undefined) {
    payload.sequence = Math.min(100, Math.max(1, Math.round(updates.sequence)));
  }
  if (updates.timeSlot !== undefined) {
    payload.time_slot = (updates.timeSlot.trim() || '10:00 AM').slice(0, 40);
  }
  if (updates.durationHours !== undefined) {
    payload.duration_hours = Math.min(16, Math.max(0.5, updates.durationHours));
  }
  if (updates.costPerPerson !== undefined) {
    payload.cost_per_person = Math.min(1000000, Math.max(0, Math.round(updates.costPerPerson)));
  }
  if (updates.notes !== undefined) {
    payload.notes = updates.notes.slice(0, 500);
  }
  if (updates.category !== undefined) {
    payload.category = updates.category;
  }

  try {
    await updateDoc(doc(db, COLLECTIONS.ITINERARY_ITEMS, itemId), payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COLLECTIONS.ITINERARY_ITEMS}/${itemId}`
    );
  }
}

export async function deleteItineraryItemAndResequence(
  deletedItemId: string,
  remainingItemsWithUpdatedSequences: ItineraryItem[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, COLLECTIONS.ITINERARY_ITEMS, deletedItemId));
  remainingItemsWithUpdatedSequences.forEach((item) => {
    batch.update(doc(db, COLLECTIONS.ITINERARY_ITEMS, item.id), {
      sequence: Math.min(100, Math.max(1, Math.round(item.sequence))),
      updated_at: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${COLLECTIONS.ITINERARY_ITEMS}/${deletedItemId}`
    );
  }
}

export async function reorderItineraryItemsInFirestore(
  updatedDayItems: ItineraryItem[]
): Promise<void> {
  const batch = writeBatch(db);
  updatedDayItems.forEach((item) => {
    batch.update(doc(db, COLLECTIONS.ITINERARY_ITEMS, item.id), {
      sequence: Math.min(100, Math.max(1, Math.round(item.sequence))),
      updated_at: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, COLLECTIONS.ITINERARY_ITEMS);
  }
}

export async function replaceTripItineraryInFirestore(
  uid: string,
  config: TripConfig,
  assumptions: BudgetAssumptions,
  previousItemIds: string[],
  nextItems: ItineraryItem[],
  tripMetaChanged: boolean
): Promise<void> {
  const batch = writeBatch(db);

  if (tripMetaChanged) {
    batch.update(doc(db, COLLECTIONS.TRIPS, config.id), {
      title: config.title.trim().slice(0, 120),
      destination: config.destinationId,
      end_date: config.returnDate,
      daily_budget_paise: Math.min(100000000, Math.round(Math.max(500, config.dailyGroupBudget) * 100)),
      assumptions: {
        transportTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.transportTotal))),
        accommodationPerNightPerPerson: Math.min(
          1000000,
          Math.max(0, Math.round(assumptions.accommodationPerNightPerPerson))
        ),
        foodPerDayPerPerson: Math.min(
          1000000,
          Math.max(0, Math.round(assumptions.foodPerDayPerPerson))
        ),
        miscTotal: Math.min(10000000, Math.max(0, Math.round(assumptions.miscTotal))),
      },
      updated_at: serverTimestamp(),
    });
  }

  previousItemIds.forEach((oldId) => {
    batch.delete(doc(db, COLLECTIONS.ITINERARY_ITEMS, oldId));
  });

  nextItems.forEach((item) => {
    batch.set(
      doc(db, COLLECTIONS.ITINERARY_ITEMS, item.id),
      serializeItineraryItemPayload(uid, config.id, item, true)
    );
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.ITINERARY_ITEMS);
  }
}
