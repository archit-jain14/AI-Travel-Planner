import { DESTINATION_COORDINATES } from '../data/placeCoordinates';
import { DESTINATIONS } from '../data/sampleData';
import type {
  CurrentWeatherSnapshot,
  DailyWeatherForecast,
  DestinationId,
  DestinationWeatherResult,
  TripConfig,
  TripDayWeatherMatch,
  WeatherConditionInfo,
} from '../types/trip';
import { addDaysToDateISO, getTripDays } from '../utils/budget';

const OPEN_METEO_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
const WEATHER_FETCH_TIMEOUT_MS = 8500;
const FORCE_REFRESH_COOLDOWN_MS = 3000;
const SESSION_STORAGE_PREFIX = 'ai-travel-planner-weather:v1:';
const FORECAST_DAYS = 14;

export interface FetchWeatherOptions {
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  ttlMs?: number;
  forceRefresh?: boolean;
  timeoutMs?: number;
  baseUrl?: string;
}

interface WeatherCacheEntry {
  result: DestinationWeatherResult;
  expiresAt: number;
}

const memoryWeatherCache = new Map<DestinationId, WeatherCacheEntry>();
const inFlightWeatherRequests = new Map<DestinationId, Promise<DestinationWeatherResult>>();
const lastManualRefreshAt = new Map<DestinationId, number>();

export function clearWeatherCacheForTests(): void {
  memoryWeatherCache.clear();
  inFlightWeatherRequests.clear();
  lastManualRefreshAt.clear();
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith(SESSION_STORAGE_PREFIX)) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
      // Ignore storage restrictions
    }
  }
}

export function getWeatherCacheStats(): { entries: number; inFlight: number } {
  return {
    entries: memoryWeatherCache.size,
    inFlight: inFlightWeatherRequests.size,
  };
}

export function mapWmoWeatherCode(code: number): WeatherConditionInfo {
  if (code === 0) {
    return { code, label: 'Clear sky', category: 'clear', isRainRisk: false };
  }
  if (code === 1) {
    return { code, label: 'Mainly clear', category: 'partly-cloudy', isRainRisk: false };
  }
  if (code === 2) {
    return { code, label: 'Partly cloudy', category: 'partly-cloudy', isRainRisk: false };
  }
  if (code === 3) {
    return { code, label: 'Overcast', category: 'cloudy', isRainRisk: false };
  }
  if (code === 45 || code === 48) {
    return { code, label: 'Fog / mist', category: 'fog', isRainRisk: false };
  }
  if (code >= 51 && code <= 57) {
    return {
      code,
      label: code >= 56 ? 'Freezing drizzle' : 'Light drizzle',
      category: 'drizzle',
      isRainRisk: true,
      warningLabel: 'Drizzle expected',
    };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      code,
      label: code === 65 || code === 82 ? 'Heavy rain' : 'Rain showers',
      category: 'rain',
      isRainRisk: true,
      warningLabel: code === 65 || code === 82 ? 'Heavy rain warning' : 'Rain expected',
    };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return {
      code,
      label: 'Snowfall',
      category: 'snow',
      isRainRisk: false,
      warningLabel: 'Snowfall expected',
    };
  }
  if (code >= 95 && code <= 99) {
    return {
      code,
      label: code >= 96 ? 'Thunderstorm with hail' : 'Thunderstorm',
      category: 'thunderstorm',
      isRainRisk: true,
      warningLabel: 'Thunderstorm warning',
    };
  }

  return {
    code,
    label: 'Variable weather',
    category: 'partly-cloudy',
    isRainRisk: false,
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function getNumberOrNull(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

export function validateAndParseOpenMeteoResponse(
  raw: unknown,
  destinationId: DestinationId,
  fetchedAtISO: string
): DestinationWeatherResult {
  const destInfo = DESTINATIONS[destinationId];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Malformed Open-Meteo weather response payload.');
  }

  const record = raw as Record<string, unknown>;
  if (record.error === true) {
    const reason =
      typeof record.reason === 'string' && record.reason.trim()
        ? record.reason
        : 'Open-Meteo returned an error response.';
    throw new Error(reason);
  }

  const rawCurrent = record.current;
  if (!rawCurrent || typeof rawCurrent !== 'object' || Array.isArray(rawCurrent)) {
    throw new Error('Missing current weather object in Open-Meteo response.');
  }
  const curr = rawCurrent as Record<string, unknown>;
  if (!isFiniteNumber(curr.temperature_2m) || !isFiniteNumber(curr.weather_code)) {
    throw new Error('Missing required current temperature or weather code.');
  }

  const currentCode = Math.round(curr.weather_code);
  const current: CurrentWeatherSnapshot = {
    time: typeof curr.time === 'string' ? curr.time : fetchedAtISO,
    temperatureC: Number(curr.temperature_2m.toFixed(1)),
    feelsLikeC: isFiniteNumber(curr.apparent_temperature)
      ? Number(curr.apparent_temperature.toFixed(1))
      : null,
    humidityPercent: isFiniteNumber(curr.relative_humidity_2m)
      ? Math.round(curr.relative_humidity_2m)
      : null,
    windSpeedKmh: isFiniteNumber(curr.wind_speed_10m)
      ? Number(curr.wind_speed_10m.toFixed(1))
      : null,
    precipitationMm: isFiniteNumber(curr.precipitation)
      ? Number(curr.precipitation.toFixed(1))
      : null,
    weatherCode: currentCode,
    condition: mapWmoWeatherCode(currentCode),
    isDay: isFiniteNumber(curr.is_day) ? curr.is_day === 1 : null,
  };

  const rawDaily = record.daily;
  if (!rawDaily || typeof rawDaily !== 'object' || Array.isArray(rawDaily)) {
    throw new Error('Missing daily forecast object in Open-Meteo response.');
  }
  const dailyRec = rawDaily as Record<string, unknown>;
  const times = Array.isArray(dailyRec.time) ? dailyRec.time : null;
  const maxTemps = Array.isArray(dailyRec.temperature_2m_max)
    ? dailyRec.temperature_2m_max
    : null;
  const minTemps = Array.isArray(dailyRec.temperature_2m_min)
    ? dailyRec.temperature_2m_min
    : null;
  const codes = Array.isArray(dailyRec.weather_code) ? dailyRec.weather_code : null;

  if (!times || !maxTemps || !minTemps || !codes || times.length === 0) {
    throw new Error('Incomplete daily forecast arrays in Open-Meteo response.');
  }

  const rainProbs = Array.isArray(dailyRec.precipitation_probability_max)
    ? dailyRec.precipitation_probability_max
    : [];
  const precipSums = Array.isArray(dailyRec.precipitation_sum)
    ? dailyRec.precipitation_sum
    : [];

  const daily: DailyWeatherForecast[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const dateStr = times[i];
    const tMax = maxTemps[i];
    const tMin = minTemps[i];
    const codeVal = codes[i];
    if (
      typeof dateStr !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ||
      !isFiniteNumber(tMax) ||
      !isFiniteNumber(tMin) ||
      !isFiniteNumber(codeVal)
    ) {
      continue;
    }

    const roundedCode = Math.round(codeVal);
    const rainProb = getNumberOrNull(rainProbs[i]);
    const precipMm = getNumberOrNull(precipSums[i]);

    daily.push({
      date: dateStr,
      tempMinC: Number(tMin.toFixed(1)),
      tempMaxC: Number(tMax.toFixed(1)),
      weatherCode: roundedCode,
      condition: mapWmoWeatherCode(roundedCode),
      rainProbabilityPercent: rainProb !== null ? Math.round(rainProb) : null,
      precipitationMm: precipMm !== null ? Number(precipMm.toFixed(1)) : null,
    });
  }

  if (daily.length === 0) {
    throw new Error('No valid daily forecast entries found in Open-Meteo response.');
  }

  return {
    available: true,
    source: 'open-meteo',
    destinationId,
    destinationName: destInfo.name,
    timezone: typeof record.timezone === 'string' ? record.timezone : null,
    timezoneAbbreviation:
      typeof record.timezone_abbreviation === 'string'
        ? record.timezone_abbreviation
        : null,
    fetchedAt: fetchedAtISO,
    current,
    daily,
  };
}

function readCachedWeather(
  destinationId: DestinationId,
  now: number
): DestinationWeatherResult | null {
  const mem = memoryWeatherCache.get(destinationId);
  if (mem) {
    if (mem.expiresAt > now) {
      return {
        ...mem.result,
        source: 'cache',
      };
    }
    memoryWeatherCache.delete(destinationId);
  }

  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(
        `${SESSION_STORAGE_PREFIX}${destinationId}`
      );
      if (raw) {
        const parsed = JSON.parse(raw) as WeatherCacheEntry;
        if (
          parsed &&
          typeof parsed.expiresAt === 'number' &&
          parsed.expiresAt > now &&
          parsed.result?.available
        ) {
          memoryWeatherCache.set(destinationId, parsed);
          return {
            ...parsed.result,
            source: 'cache',
          };
        }
        window.sessionStorage.removeItem(
          `${SESSION_STORAGE_PREFIX}${destinationId}`
        );
      }
    } catch {
      // Ignore storage parsing errors
    }
  }

  return null;
}

function writeCachedWeather(
  destinationId: DestinationId,
  result: DestinationWeatherResult,
  expiresAt: number
): void {
  const entry: WeatherCacheEntry = { result, expiresAt };
  memoryWeatherCache.set(destinationId, entry);

  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(
        `${SESSION_STORAGE_PREFIX}${destinationId}`,
        JSON.stringify(entry)
      );
    } catch {
      // Ignore quota / storage errors
    }
  }
}

export function buildUnavailableWeather(
  destinationId: DestinationId,
  warning: string,
  fetchedAtISO = new Date().toISOString()
): DestinationWeatherResult {
  return {
    available: false,
    source: 'unavailable',
    destinationId,
    destinationName: DESTINATIONS[destinationId]?.name ?? destinationId,
    timezone: null,
    timezoneAbbreviation: null,
    fetchedAt: fetchedAtISO,
    current: null,
    daily: [],
    warning,
  };
}

export async function fetchDestinationWeather(
  destinationId: DestinationId,
  options: FetchWeatherOptions = {}
): Promise<DestinationWeatherResult> {
  const nowFn = options.nowMs ?? (() => Date.now());
  const now = nowFn();
  const ttlMs = options.ttlMs ?? WEATHER_CACHE_TTL_MS;
  const coords = DESTINATION_COORDINATES[destinationId];
  if (!coords) {
    return buildUnavailableWeather(
      destinationId,
      'Verified destination coordinates are not available for weather lookup.',
      new Date(now).toISOString()
    );
  }

  const cached = readCachedWeather(destinationId, now);
  if (cached) {
    if (!options.forceRefresh) {
      return cached;
    }
    const lastRefresh = lastManualRefreshAt.get(destinationId) ?? 0;
    if (now - lastRefresh < FORCE_REFRESH_COOLDOWN_MS) {
      return cached;
    }
  }

  if (options.forceRefresh) {
    lastManualRefreshAt.set(destinationId, now);
  }

  const pending = inFlightWeatherRequests.get(destinationId);
  if (pending) {
    return pending;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = (options.baseUrl ?? OPEN_METEO_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? WEATHER_FETCH_TIMEOUT_MS;

  const params = new URLSearchParams({
    latitude: String(coords.lat),
    longitude: String(coords.lng),
    current:
      'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum',
    timezone: 'auto',
    forecast_days: String(FORECAST_DAYS),
  });
  const requestUrl = `${baseUrl}?${params.toString()}`;

  const task = (async (): Promise<DestinationWeatherResult> => {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(requestUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        return buildUnavailableWeather(
          destinationId,
          `Open-Meteo weather service returned status ${response.status}.`,
          new Date(nowFn()).toISOString()
        );
      }

      const json = (await response.json()) as unknown;
      const parsed = validateAndParseOpenMeteoResponse(
        json,
        destinationId,
        new Date(nowFn()).toISOString()
      );
      writeCachedWeather(destinationId, parsed, nowFn() + ttlMs);
      return parsed;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return buildUnavailableWeather(
          destinationId,
          'Weather forecast request timed out. Trip planning remains unaffected.',
          new Date(nowFn()).toISOString()
        );
      }
      return buildUnavailableWeather(
        destinationId,
        err instanceof Error && err.message
          ? `Weather forecast temporarily unavailable (${err.message}).`
          : 'Weather forecast temporarily unavailable.',
        new Date(nowFn()).toISOString()
      );
    } finally {
      globalThis.clearTimeout(timer);
    }
  })();

  inFlightWeatherRequests.set(destinationId, task);
  try {
    return await task;
  } finally {
    inFlightWeatherRequests.delete(destinationId);
  }
}

export function getRainAdvisoryForDay(
  forecast: DailyWeatherForecast | null
): string | null {
  if (!forecast) return null;
  if (forecast.condition.category === 'thunderstorm') {
    return forecast.rainProbabilityPercent !== null
      ? `Thunderstorm advisory (${forecast.rainProbabilityPercent}% chance)`
      : 'Thunderstorm advisory';
  }
  if (
    forecast.condition.isRainRisk ||
    (forecast.rainProbabilityPercent !== null && forecast.rainProbabilityPercent >= 45) ||
    (forecast.precipitationMm !== null && forecast.precipitationMm >= 2)
  ) {
    if (forecast.rainProbabilityPercent !== null) {
      return `Rain risk (${forecast.rainProbabilityPercent}% probability)`;
    }
    return forecast.condition.warningLabel || 'Rain indicator active';
  }
  return null;
}

export function matchWeatherToTripDates(
  weather: DestinationWeatherResult | null,
  trip: Pick<TripConfig, 'departureDate' | 'returnDate'>
): {
  tripMatches: TripDayWeatherMatch[];
  matchedCount: number;
  unmatchedCount: number;
  forecastWindowLabel: string | null;
} {
  const tripDays = Math.max(1, getTripDays(trip.departureDate, trip.returnDate));
  const dailyByDate = new Map(
    (weather?.daily ?? []).map((entry) => [entry.date, entry])
  );

  const forecastWindowLabel =
    weather?.available && weather.daily.length > 0
      ? `${weather.daily[0].date} to ${weather.daily[weather.daily.length - 1].date}`
      : null;

  const hasValidDeparture = Boolean(
    trip.departureDate && /^\d{4}-\d{2}-\d{2}$/.test(trip.departureDate)
  );

  const tripMatches: TripDayWeatherMatch[] = [];
  let matchedCount = 0;
  let unmatchedCount = 0;

  for (let i = 0; i < tripDays; i += 1) {
    const dayNum = i + 1;
    const dateStr = hasValidDeparture
      ? addDaysToDateISO(trip.departureDate, i)
      : '';
    const forecast = dateStr ? dailyByDate.get(dateStr) ?? null : null;
    if (forecast) {
      matchedCount += 1;
    } else {
      unmatchedCount += 1;
    }
    tripMatches.push({
      day: dayNum,
      date: dateStr,
      inForecastWindow: Boolean(forecast),
      forecast,
      rainAdvisory: getRainAdvisoryForDay(forecast),
    });
  }

  return {
    tripMatches,
    matchedCount,
    unmatchedCount,
    forecastWindowLabel,
  };
}
