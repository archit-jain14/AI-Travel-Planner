import type { PlaceCategory } from '../src/types/trip';

export interface ExplorerSearchInput {
  query: string;
}

export interface ExplorerAttractionPayload {
  id: string;
  name: string;
  locationLabel: string;
  category: PlaceCategory;
  shortDescription: string;
  imageUrl: string | null;
  sourceUrl: string;
  attribution: string;
  estimatedCostPerPerson: number | null;
  durationHours: number | null;
  bestTime: 'Morning' | 'Afternoon' | 'Evening';
  sourceType: 'wikipedia';
}

export interface ExplorerDestinationOverview {
  name: string;
  locationLabel: string;
  summary: string;
  imageUrl: string | null;
  sourceUrl: string;
  attribution: string;
}

export interface ExplorerSearchResponsePayload {
  available: boolean;
  source: 'wikipedia' | 'cache' | 'unavailable';
  query: string;
  cached: boolean;
  destination: ExplorerDestinationOverview | null;
  attractions: ExplorerAttractionPayload[];
  warning?: string;
}

export class ExplorerValidationError extends Error {
  readonly status = 400;
  readonly code = 'EXPLORER_INVALID_QUERY';
  constructor(message: string) {
    super(message);
    this.name = 'ExplorerValidationError';
  }
}

export class ExplorerUpstreamError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  constructor(message: string, status = 503, code = 'EXPLORER_UNAVAILABLE', retryable = true) {
    super(message);
    this.name = 'ExplorerUpstreamError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

const WIKIPEDIA_API_BASE = 'https://en.wikipedia.org/w/api.php';
const ALLOWED_FETCH_HOSTS = new Set(['en.wikipedia.org']);
const ALLOWED_IMAGE_HOSTS = new Set([
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'en.wikipedia.org',
]);
const USER_AGENT =
  'AI-Travel-Planner-StudentApp/1.0 (https://github.com/ai-travel-planner; zero-cost educational app)';
const FETCH_TIMEOUT_MS = 7500;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 180;
const MAX_ATTRACTIONS = 12;

interface CacheEntry {
  value: ExplorerSearchResponsePayload;
  expiresAt: number;
}

const explorerCache = new Map<string, CacheEntry>();

function normalizeCacheKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

function getCached(query: string): ExplorerSearchResponsePayload | null {
  const key = normalizeCacheKey(query);
  const entry = explorerCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    explorerCache.delete(key);
    return null;
  }
  return {
    ...entry.value,
    source: 'cache',
    cached: true,
  };
}

function setCached(query: string, value: ExplorerSearchResponsePayload): void {
  const now = Date.now();
  if (explorerCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, entry] of explorerCache.entries()) {
      if (entry.expiresAt <= now) {
        explorerCache.delete(k);
      }
    }
    if (explorerCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = explorerCache.keys().next().value;
      if (oldestKey) explorerCache.delete(oldestKey);
    }
  }
  explorerCache.set(normalizeCacheKey(query), {
    value,
    expiresAt: now + CACHE_TTL_MS,
  });
}

export function validateExplorerSearchRequest(rawBody: unknown): ExplorerSearchInput {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ExplorerValidationError('Expected a JSON object with a search query.');
  }

  const rawQuery = (rawBody as Record<string, unknown>).query;
  if (typeof rawQuery !== 'string') {
    throw new ExplorerValidationError('Search query must be a string.');
  }

  const cleaned = rawQuery.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2) {
    throw new ExplorerValidationError('Enter at least 2 characters to search a destination.');
  }
  if (cleaned.length > 80) {
    throw new ExplorerValidationError('Search query must be 80 characters or fewer.');
  }

  return { query: cleaned };
}

function safeHttpsImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    const lowerPath = parsed.pathname.toLowerCase();
    // Skip tiny SVG icons, rendered SVG logos, flags, maps, and coats of arms
    if (
      lowerPath.endsWith('.svg') ||
      lowerPath.includes('.svg/') ||
      lowerPath.includes('_logo.') ||
      lowerPath.includes('flag_of_') ||
      lowerPath.includes('coat_of_arms') ||
      lowerPath.includes('locator_map') ||
      lowerPath.includes('location_map') ||
      lowerPath.includes('_map.') ||
      lowerPath.includes('map_of_')
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function safeWikipediaUrl(raw: unknown, fallbackTitle: string): string {
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'en.wikipedia.org') {
        return parsed.toString();
      }
    } catch {
      // Fallback below
    }
  }
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(fallbackTitle.replace(/\s+/g, '_'))}`;
}

function sanitizeId(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `wiki-${slug || 'place'}`;
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function inferCategory(title: string, description: string, extract: string): PlaceCategory {
  const haystack = `${title} ${description} ${extract}`.toLowerCase();

  if (
    /\b(market|bazaar|bazar|street food|cafe|restaurant|food|souk|cuisine|sweet|bakery|dining)\b/.test(
      haystack
    )
  ) {
    return 'Food & Markets';
  }
  if (
    /\b(rafting|trek|trekking|ski|paragliding|adventure|zip|ropeway|cable car|climbing|camping|theme park|water park)\b/.test(
      haystack
    )
  ) {
    return 'Adventure';
  }
  if (
    /\b(beach|lake|waterfall|fall|hill|mountain|peak|valley|river|garden|park|forest|wildlife|sanctuary|island|bay|desert|viewpoint|point|ghat|cliff|cave|volcano|lagoon|hot spring|botanical)\b/.test(
      haystack
    )
  ) {
    return 'Nature & Views';
  }
  if (
    /\b(fort|palace|castle|citadel|monument|memorial|tomb|mausoleum|ruin|archaeolog|stepwell|baori|tower|gate|arch|bridge|wall|cathedral|basilica|historical|historic|heritage|unesco|pyramid|colosseum)\b/.test(
      haystack
    )
  ) {
    return 'Heritage';
  }
  return 'Culture';
}

function inferBestTime(category: PlaceCategory, text: string): 'Morning' | 'Afternoon' | 'Evening' {
  const lower = text.toLowerCase();
  if (/\b(aarti|sunset|night|evening|light show|illuminat|market|bazaar)\b/.test(lower)) {
    return 'Evening';
  }
  if (/\b(sunrise|morning|ghat|temple|trek|wildlife|park|garden)\b/.test(lower)) {
    return 'Morning';
  }
  if (category === 'Food & Markets') return 'Evening';
  if (category === 'Adventure' || category === 'Nature & Views') return 'Morning';
  return 'Afternoon';
}

const EXCLUDED_TITLE_PATTERNS = [
  /^list of\b/i,
  /^history of\b/i,
  /^economy of\b/i,
  /^geography of\b/i,
  /^culture of\b/i,
  /^demographics of\b/i,
  /^education in\b/i,
  /^climate of\b/i,
  /^transport in\b/i,
  /^politics of\b/i,
  /^tourism in\b/i,
  /^tourist attraction/i,
  /^historical quarters/i,
  /^attractions in\b/i,
  /\bbombings?\b/i,
  /\bterroris[mt]\b/i,
  /\bshooting\b/i,
  /\bmassacre\b/i,
  /\bbattle of\b/i,
  /\bsiege of\b/i,
  /\bearthquake\b/i,
  /\briot\b/i,
  /\battack\b/i,
  /\(department store\)/i,
  /\(disambiguation\)/i,
  /\belection\b/i,
  /\bdistrict$/i,
  /\bdivision$/i,
  /\bmunicipal\b/i,
  /\bconstituency\b/i,
  /\bairport$/i,
  /\brailway station$/i,
  /\bmetro station$/i,
  /\bus station$/i,
  /\bsubway station$/i,
  /\buniversity\b/i,
  /\bcollege\b/i,
  /\bschool\b/i,
  /\bhospital\b/i,
  /\bhotel\b/i,
  /\bweather\b/i,
];

const EXCLUDED_DESCRIPTION_PATTERNS = [
  /\bdisambiguation\b/i,
  /\bhuman settlement\b/i,
  /\badministrative\b/i,
  /\bpolitical party\b/i,
  /\bfootball club\b/i,
  /\bcricket team\b/i,
  /\btelevision series\b/i,
  /\bfilm\b/i,
  /\bnovel\b/i,
  /\balbum\b/i,
  /\bsong\b/i,
  /\bpolitician\b/i,
  /\bactor\b/i,
  /\bactress\b/i,
  /\bwriter\b/i,
  /\bsinger\b/i,
  /\bcricketer\b/i,
  /\bfootballer\b/i,
  /\bbusinessman\b/i,
  /\bmetro station\b/i,
  /\brailway station\b/i,
  /\bairport\b/i,
  /\bneighborhood\b/i,
  /\bsuburb\b/i,
  /\bvillage in\b/i,
  /\bdistrict of\b/i,
  /\bair raid\b/i,
  /\bmilitary\b/i,
];

const ATTRACTION_BOOST_PATTERNS =
  /\b(temple|shrine|mosque|church|cathedral|basilica|fort|palace|castle|museum|gallery|ghat|beach|lake|waterfall|garden|park|tower|bridge|monument|memorial|tomb|stepwell|bazaar|market|plaza|square|island|viewpoint|observatory|sanctuary|zoo|aquarium|theatre|opera|landmark|unesco|heritage|cave|peak|mountain|bay)\b/i;

interface WikiPage {
  pageid?: number;
  title?: string;
  extract?: string;
  description?: string;
  fullurl?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  coordinates?: Array<{ lat?: number; lon?: number }>;
  index?: number;
}

async function fetchWikipediaJson(params: Record<string, string>): Promise<Record<string, unknown>> {
  const url = new URL(WIKIPEDIA_API_BASE);
  if (!ALLOWED_FETCH_HOSTS.has(url.hostname.toLowerCase())) {
    throw new ExplorerUpstreamError('Blocked unexpected upstream host.', 500, 'EXPLORER_HOST_BLOCKED', false);
  }
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new ExplorerUpstreamError(
        `Destination service returned status ${response.status}.`,
        response.status === 429 ? 429 : 503,
        'EXPLORER_HTTP_ERROR',
        true
      );
    }

    const data = (await response.json()) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new ExplorerUpstreamError('Invalid response from destination service.', 502, 'EXPLORER_BAD_JSON', true);
    }
    return data as Record<string, unknown>;
  } catch (err) {
    if (err instanceof ExplorerUpstreamError) throw err;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new ExplorerUpstreamError(
      isAbort
        ? 'Destination search timed out. Please try again.'
        : 'Unable to reach public destination service right now.',
      503,
      isAbort ? 'EXPLORER_TIMEOUT' : 'EXPLORER_NETWORK_ERROR',
      true
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWikipediaSummaryImage(title: string): Promise<string | null> {
  const encodedTitle = encodeURIComponent(title.replace(/\s+/g, '_'));
  const url = new URL(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodedTitle}`);
  if (!ALLOWED_FETCH_HOSTS.has(url.hostname.toLowerCase())) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
    };
    return safeHttpsImageUrl(data?.thumbnail?.source) ?? safeHttpsImageUrl(data?.originalimage?.source);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function extractPagesList(data: Record<string, unknown>): WikiPage[] {
  const query = data.query as { pages?: unknown } | undefined;
  if (!query || !Array.isArray(query.pages)) return [];
  return (query.pages as WikiPage[]).filter((p) => p && typeof p.title === 'string');
}

function isLikelyAttraction(page: WikiPage, destinationTitleLower: string, queryLower: string): boolean {
  const title = (page.title || '').trim();
  const titleLower = title.toLowerCase();
  const description = (page.description || '').trim();
  const extract = (page.extract || '').trim();

  if (!title || title.length < 3) return false;
  if (titleLower === destinationTitleLower || titleLower === queryLower) return false;
  if (EXCLUDED_TITLE_PATTERNS.some((re) => re.test(title))) return false;
  if (EXCLUDED_DESCRIPTION_PATTERNS.some((re) => re.test(description))) return false;
  if (extract.length < 25 && !description) return false;

  const combined = `${title} ${description} ${extract.slice(0, 220)}`;
  if (!ATTRACTION_BOOST_PATTERNS.test(combined)) {
    return false;
  }

  return true;
}

function scoreAttraction(page: WikiPage, hasGeoOrigin: boolean): number {
  let score = 0;
  const img = safeHttpsImageUrl(page.thumbnail?.source);
  if (img) score += 18;
  const title = page.title || '';
  if (ATTRACTION_BOOST_PATTERNS.test(title)) score += 6;
  const combined = `${title} ${page.description || ''} ${(page.extract || '').slice(0, 260)}`;
  if (ATTRACTION_BOOST_PATTERNS.test(combined)) score += 4;
  if (hasGeoOrigin) score += 2;
  if ((page.extract || '').length > 90) score += 3;
  if (typeof page.index === 'number') {
    score += Math.max(0, 10 - page.index);
  }
  return score;
}

export async function searchWorldwideDestination(
  input: ExplorerSearchInput
): Promise<ExplorerSearchResponsePayload> {
  const cached = getCached(input.query);
  if (cached) return cached;

  // Step 1: Resolve primary destination page via Wikipedia search generator
  const destData = await fetchWikipediaJson({
    action: 'query',
    generator: 'search',
    gsrsearch: input.query,
    gsrlimit: '5',
    gsrnamespace: '0',
    prop: 'pageimages|extracts|description|coordinates|info',
    piprop: 'thumbnail',
    pithumbsize: '960',
    pilimit: '5',
    pilicense: 'free',
    exintro: '1',
    explaintext: '1',
    exsentences: '4',
    exlimit: '5',
    inprop: 'url',
    colimit: '5',
  });

  const destCandidates = extractPagesList(destData).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99)
  );

  // Skip disambiguation pages for primary destination
  const primaryPage =
    destCandidates.find(
      (p) =>
        !(p.description || '').toLowerCase().includes('disambiguation') &&
        !(p.title || '').toLowerCase().includes('(disambiguation)')
    ) ?? null;

  if (!primaryPage || !primaryPage.title) {
    const emptyPayload: ExplorerSearchResponsePayload = {
      available: true,
      source: 'wikipedia',
      query: input.query,
      cached: false,
      destination: null,
      attractions: [],
      warning: `No destination overview found for "${input.query}". Try a city or landmark name such as Varanasi, Jaipur, Paris, Tokyo, Bali, or London.`,
    };
    return emptyPayload;
  }

  const destinationTitle = primaryPage.title.trim();
  const destinationTitleLower = destinationTitle.toLowerCase();
  const queryLower = input.query.toLowerCase();
  const destCoords = primaryPage.coordinates?.[0];
  const hasCoords =
    typeof destCoords?.lat === 'number' &&
    Number.isFinite(destCoords.lat) &&
    typeof destCoords?.lon === 'number' &&
    Number.isFinite(destCoords.lon);

  const initialHeroImg = safeHttpsImageUrl(primaryPage.thumbnail?.source);

  // Step 2: Fetch real famous attractions & fallback hero photo in parallel
  const heroImgPromise = initialHeroImg
    ? Promise.resolve(initialHeroImg)
    : fetchWikipediaSummaryImage(destinationTitle);

  const searchPromise = fetchWikipediaJson({
    action: 'query',
    generator: 'search',
    gsrsearch: `${destinationTitle} famous tourist attractions`,
    gsrlimit: '20',
    gsrnamespace: '0',
    prop: 'pageimages|extracts|description|info',
    piprop: 'thumbnail',
    pithumbsize: '720',
    pilimit: '20',
    pilicense: 'free',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
    exlimit: '20',
    inprop: 'url',
  }).catch(() => null);

  const geoPromise = hasCoords
    ? fetchWikipediaJson({
        action: 'query',
        generator: 'geosearch',
        ggscoord: `${destCoords!.lat}|${destCoords!.lon}`,
        ggsradius: '10000',
        ggslimit: '20',
        ggsnamespace: '0',
        prop: 'pageimages|extracts|description|info',
        piprop: 'thumbnail',
        pithumbsize: '720',
        pilimit: '20',
        pilicense: 'free',
        exintro: '1',
        explaintext: '1',
        exsentences: '2',
        exlimit: '20',
        inprop: 'url',
      }).catch(() => null)
    : Promise.resolve(null);

  const [resolvedHeroImg, searchResult, geoResult] = await Promise.all([
    heroImgPromise,
    searchPromise,
    geoPromise,
  ]);

  const destinationOverview: ExplorerDestinationOverview = {
    name: destinationTitle,
    locationLabel: cleanText(primaryPage.description, 90) || 'Global destination',
    summary:
      cleanText(primaryPage.extract, 360) ||
      `Explore notable landmarks, heritage sites, and cultural attractions in ${destinationTitle}.`,
    imageUrl: resolvedHeroImg,
    sourceUrl: safeWikipediaUrl(primaryPage.fullurl, destinationTitle),
    attribution: 'Wikipedia / Wikimedia Commons',
  };

  const mergedByTitle = new Map<string, { page: WikiPage; fromGeo: boolean }>();

  for (const page of searchResult ? extractPagesList(searchResult) : []) {
    const key = (page.title || '').trim().toLowerCase();
    if (!key) continue;
    mergedByTitle.set(key, { page, fromGeo: false });
  }

  for (const page of geoResult ? extractPagesList(geoResult) : []) {
    const key = (page.title || '').trim().toLowerCase();
    if (!key) continue;
    const existing = mergedByTitle.get(key);
    if (!existing) {
      mergedByTitle.set(key, { page, fromGeo: true });
    } else if (!existing.page.thumbnail?.source && page.thumbnail?.source) {
      mergedByTitle.set(key, { page, fromGeo: true });
    }
  }

  const ranked = Array.from(mergedByTitle.values())
    .filter(({ page }) => isLikelyAttraction(page, destinationTitleLower, queryLower))
    .sort((a, b) => scoreAttraction(b.page, b.fromGeo) - scoreAttraction(a.page, a.fromGeo))
    .slice(0, MAX_ATTRACTIONS);

  const attractions: ExplorerAttractionPayload[] = ranked.map(({ page }) => {
    const name = (page.title || '').trim();
    const desc = cleanText(page.description, 100);
    const extract = cleanText(page.extract, 220);
    const category = inferCategory(name, desc, extract);
    const locationLabel = desc ? `${destinationTitle} · ${desc}` : destinationTitle;
    return {
      id: sanitizeId(`${destinationTitle}-${name}`),
      name,
      locationLabel: cleanText(locationLabel, 110),
      category,
      shortDescription:
        extract || desc || `Notable attraction in ${destinationTitle}.`,
      imageUrl: safeHttpsImageUrl(page.thumbnail?.source),
      sourceUrl: safeWikipediaUrl(page.fullurl, name),
      attribution: 'Wikipedia / Wikimedia Commons',
      // Honest factual metadata: never invent prices or durations for external sources
      estimatedCostPerPerson: null,
      durationHours: null,
      bestTime: inferBestTime(category, `${name} ${desc} ${extract}`),
      sourceType: 'wikipedia',
    };
  });

  const result: ExplorerSearchResponsePayload = {
    available: true,
    source: 'wikipedia',
    query: input.query,
    cached: false,
    destination: destinationOverview,
    attractions,
    warning:
      attractions.length === 0
        ? `We found ${destinationTitle}, though fewer individual landmarks were returned right now. Try searching a specific landmark or nearby city.`
        : undefined,
  };

  setCached(input.query, result);
  return result;
}
