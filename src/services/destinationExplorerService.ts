import { auth } from '../lib/firebase';
import { CURATED_PLACES, DESTINATIONS } from '../data/sampleData';
import type {
  DestinationId,
  ExplorerAttraction,
  ExplorerDestinationResult,
} from '../types/trip';

const EXPLORE_CACHE_TTL_MS = 60 * 60 * 1000;
const SESSION_PREFIX = 'ai-travel-planner-explore:v1:';
const REQUEST_TIMEOUT_MS = 10000;

interface CachedEntry {
  result: ExplorerDestinationResult;
  expiresAt: number;
}

const memoryCache = new Map<string, CachedEntry>();
const inFlightRequests = new Map<string, Promise<ExplorerDestinationResult>>();

function normalizeKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

function readFromSession(key: string): ExplorerDestinationResult | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(`${SESSION_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(`${SESSION_PREFIX}${key}`);
      return null;
    }
    return { ...parsed.result, source: 'cache', cached: true };
  } catch {
    return null;
  }
}

function writeToSession(key: string, result: ExplorerDestinationResult): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const entry: CachedEntry = {
      result,
      expiresAt: Date.now() + EXPLORE_CACHE_TTL_MS,
    };
    window.sessionStorage.setItem(`${SESSION_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota restrictions
  }
}

function buildCuratedFallback(query: string, warning: string): ExplorerDestinationResult {
  const q = normalizeKey(query);
  const matchedDestEntry = (Object.entries(DESTINATIONS) as [DestinationId, (typeof DESTINATIONS)[DestinationId]][]).find(
    ([, info]) =>
      info.name.toLowerCase().includes(q) ||
      q.includes(info.name.toLowerCase()) ||
      info.state.toLowerCase().includes(q)
  );

  const matchedPlaces = CURATED_PLACES.filter(
    (p) =>
      (matchedDestEntry && p.destinationId === matchedDestEntry[0]) ||
      p.name.toLowerCase().includes(q) ||
      p.shortDescription.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
  ).slice(0, 10);

  if (matchedDestEntry || matchedPlaces.length > 0) {
    const destInfo = matchedDestEntry?.[1] ?? (matchedPlaces[0] ? DESTINATIONS[matchedPlaces[0].destinationId] : null);
    const attractions: ExplorerAttraction[] = matchedPlaces.map((p) => ({
      id: p.id,
      name: p.name,
      locationLabel: `${DESTINATIONS[p.destinationId].name}, ${DESTINATIONS[p.destinationId].state}`,
      category: p.category,
      shortDescription: p.shortDescription,
      imageUrl: p.imageUrl,
      sourceUrl: null,
      attribution: 'Curated Travel Catalog',
      estimatedCostPerPerson: p.estimatedCostPerPerson,
      durationHours: p.durationHours,
      bestTime: p.bestTime,
      sourceType: 'curated',
      svgMotif: p.svgMotif,
      studentDiscountNote: p.studentDiscountNote,
      curatedDestinationId: p.destinationId,
    }));

    return {
      available: true,
      source: 'curated-fallback',
      query,
      cached: false,
      destination: destInfo
        ? {
            name: destInfo.name,
            locationLabel: destInfo.state,
            summary: destInfo.tagline,
            imageUrl: destInfo.heroImage,
            sourceUrl: null,
            attribution: 'Curated Travel Catalog',
          }
        : null,
      attractions,
      warning,
    };
  }

  return {
    available: false,
    source: 'unavailable',
    query,
    cached: false,
    destination: null,
    attractions: [],
    warning,
  };
}

export async function searchDestinationExplorer(
  rawQuery: string,
  options?: { forceRefresh?: boolean }
): Promise<ExplorerDestinationResult> {
  const query = rawQuery.trim().replace(/\s+/g, ' ');
  if (query.length < 2) {
    return {
      available: false,
      source: 'unavailable',
      query,
      cached: false,
      destination: null,
      attractions: [],
      warning: 'Enter at least 2 characters to search a city, region, or country.',
    };
  }

  const key = normalizeKey(query);

  if (!options?.forceRefresh) {
    const mem = memoryCache.get(key);
    if (mem && mem.expiresAt > Date.now()) {
      return { ...mem.result, source: 'cache', cached: true };
    }
    const stored = readFromSession(key);
    if (stored) {
      memoryCache.set(key, {
        result: stored,
        expiresAt: Date.now() + EXPLORE_CACHE_TTL_MS,
      });
      return stored;
    }
  }

  const pending = inFlightRequests.get(key);
  if (pending) return pending;

  const requestPromise = (async (): Promise<ExplorerDestinationResult> => {
    const user = auth.currentUser;
    if (!user) {
      return buildCuratedFallback(
        query,
        'Sign in to search worldwide destinations. Showing matching curated places instead.'
      );
    }

    let idToken: string;
    try {
      idToken = await user.getIdToken();
    } catch {
      return buildCuratedFallback(
        query,
        'Could not verify your session for live destination search. Showing curated catalog matches.'
      );
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch('/api/explore/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ query }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as
        | (ExplorerDestinationResult & { error?: string })
        | null;

      if (!response.ok || !payload) {
        return buildCuratedFallback(
          query,
          payload?.error ||
            'Live destination search is temporarily unavailable. Showing curated matches when available.'
        );
      }

      const result: ExplorerDestinationResult = {
        available: Boolean(payload.available),
        source: payload.cached ? 'cache' : 'wikipedia',
        query: payload.query || query,
        cached: Boolean(payload.cached),
        destination: payload.destination ?? null,
        attractions: Array.isArray(payload.attractions) ? payload.attractions : [],
        warning: payload.warning,
      };

      if (result.available && (result.destination || result.attractions.length > 0)) {
        memoryCache.set(key, {
          result,
          expiresAt: Date.now() + EXPLORE_CACHE_TTL_MS,
        });
        writeToSession(key, result);
      }

      return result;
    } catch {
      return buildCuratedFallback(
        query,
        'Unable to reach the worldwide destination service right now. Showing local curated matches when available.'
      );
    } finally {
      window.clearTimeout(timeout);
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, requestPromise);
  return requestPromise;
}
