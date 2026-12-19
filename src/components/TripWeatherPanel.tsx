import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  RefreshCw,
  Snowflake,
  Sun,
  Thermometer,
  Umbrella,
  Wind,
} from 'lucide-react';
import { DESTINATIONS } from '../data/sampleData';
import {
  fetchDestinationWeather,
  getRainAdvisoryForDay,
  matchWeatherToTripDates,
} from '../services/weatherService';
import type {
  DestinationWeatherResult,
  TripConfig,
  WeatherConditionCategory,
} from '../types/trip';
import { formatDateShort } from '../utils/budget';

interface TripWeatherPanelProps {
  trip: Pick<
    TripConfig,
    'id' | 'destinationId' | 'departureDate' | 'returnDate' | 'title'
  >;
  highlightedDay?: 'all' | number;
  compact?: boolean;
}

function WeatherConditionIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: WeatherConditionCategory;
  className?: string;
}) {
  switch (category) {
    case 'clear':
      return <Sun className={`${className} text-amber-500 dark:text-amber-400`} />;
    case 'partly-cloudy':
      return <CloudSun className={`${className} text-amber-500 dark:text-amber-400`} />;
    case 'cloudy':
      return <Cloud className={`${className} text-ink-secondary`} />;
    case 'fog':
      return <CloudFog className={`${className} text-ink-secondary`} />;
    case 'drizzle':
      return <CloudDrizzle className={`${className} text-accent-ink`} />;
    case 'rain':
      return <CloudRain className={`${className} text-accent-ink`} />;
    case 'snow':
      return <Snowflake className={`${className} text-sky-600 dark:text-sky-300`} />;
    case 'thunderstorm':
      return <CloudLightning className={`${className} text-status-warning`} />;
  }
}

export function TripWeatherPanel({
  trip,
  highlightedDay = 'all',
  compact = false,
}: TripWeatherPanelProps) {
  const [weather, setWeather] = useState<DestinationWeatherResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const destInfo = DESTINATIONS[trip.destinationId];

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    void fetchDestinationWeather(trip.destinationId).then((res) => {
      if (!cancelled) {
        setWeather(res);
        setIsLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [trip.destinationId]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    const res = await fetchDestinationWeather(trip.destinationId, {
      forceRefresh: true,
    });
    setWeather(res);
    setIsRefreshing(false);
  };

  const tripMatchSummary = useMemo(
    () => matchWeatherToTripDates(weather, trip),
    [weather, trip]
  );

  const rainDaysCount = useMemo(
    () => tripMatchSummary.tripMatches.filter((m) => Boolean(m.rainAdvisory)).length,
    [tripMatchSummary.tripMatches]
  );

  const referenceOutlook = useMemo(() => {
    if (!weather?.available) return [];
    return weather.daily.slice(0, compact ? 5 : 6);
  }, [weather, compact]);

  const matchedForecastDays = useMemo(
    () => tripMatchSummary.tripMatches.filter((m) => m.inForecastWindow && m.forecast),
    [tripMatchSummary.tripMatches]
  );

  return (
    <section
      aria-label={`Weather forecast for ${destInfo.name}`}
      className="bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-[var(--shadow-card)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-accent-ink">
            Destination Weather · {destInfo.name}, {destInfo.state}
          </p>
          <h3 className="mt-0.5 font-display text-base font-bold text-ink">
            Conditions &amp; Trip Forecast
          </h3>
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={isLoading || isRefreshing}
          aria-label={`Refresh weather for ${destInfo.name}`}
          className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle disabled:opacity-60 text-xs font-semibold text-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? 'Updating...' : 'Refresh'}</span>
        </button>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="space-y-3" aria-label="Loading weather forecast">
          <div className="h-20 rounded-xl bg-surface-subtle animate-pulse" />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {[0, 1, 2, 3, 4].map((slot) => (
              <div
                key={slot}
                className="h-20 rounded-xl bg-surface-subtle animate-pulse"
              />
            ))}
          </div>
        </div>
      )}

      {/* Unavailable / Error Fallback */}
      {!isLoading && (!weather || !weather.available || !weather.current) && (
        <div
          role="status"
          className="p-4 rounded-xl bg-status-warning-bg border border-[var(--status-warning-border)] text-xs text-ink flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Weather forecast unavailable right now
              </p>
              <p className="text-ink-secondary mt-0.5">
                {weather?.warning ||
                  'Unable to reach Open-Meteo. Trip editing and AI planning remain fully available.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold whitespace-nowrap transition-colors"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Populated Current + Trip-Date Weather */}
      {!isLoading && weather?.available && weather.current && (
        <div className="space-y-4">
          {/* Current Weather Summary */}
          <div className="grid sm:grid-cols-12 gap-4 items-center p-4 rounded-xl bg-surface-subtle border border-line">
            <div className="sm:col-span-5 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-surface border border-line flex items-center justify-center shrink-0">
                <WeatherConditionIcon
                  category={weather.current.condition.category}
                  className="w-6 h-6"
                />
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-2xl font-bold text-ink tabular-nums">
                    {weather.current.temperatureC}°C
                  </span>
                  <span className="text-xs font-semibold text-accent-ink">
                    {weather.current.condition.label}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
                  {weather.timezoneAbbreviation
                    ? `Local time (${weather.timezoneAbbreviation})`
                    : 'Current local conditions'}
                </p>
              </div>
            </div>

            <div className="sm:col-span-7 grid grid-cols-3 gap-3 text-xs tabular-nums">
              <div className="space-y-0.5">
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Thermometer className="w-3.5 h-3.5" />
                  <span>Feels like</span>
                </span>
                <p className="font-semibold text-ink">
                  {weather.current.feelsLikeC !== null
                    ? `${weather.current.feelsLikeC}°C`
                    : 'Unavailable'}
                </p>
              </div>

              <div className="space-y-0.5">
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Droplets className="w-3.5 h-3.5" />
                  <span>Humidity</span>
                </span>
                <p className="font-semibold text-ink">
                  {weather.current.humidityPercent !== null
                    ? `${weather.current.humidityPercent}%`
                    : 'Unavailable'}
                </p>
              </div>

              <div className="space-y-0.5">
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Wind className="w-3.5 h-3.5" />
                  <span>Wind</span>
                </span>
                <p className="font-semibold text-ink">
                  {weather.current.windSpeedKmh !== null
                    ? `${weather.current.windSpeedKmh} km/h`
                    : 'Unavailable'}
                </p>
              </div>
            </div>
          </div>

          {/* Current or Trip Rain Advisory */}
          {(weather.current.condition.warningLabel || rainDaysCount > 0) && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-status-warning-bg border border-[var(--status-warning-border)] text-xs text-ink">
              <Umbrella className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <p>
                {weather.current.condition.warningLabel
                  ? `${weather.current.condition.warningLabel} currently reported in ${destInfo.name}. `
                  : ''}
                {rainDaysCount > 0
                  ? `${rainDaysCount} ${
                      rainDaysCount === 1 ? 'trip day shows' : 'trip days show'
                    } elevated rain probability — pack light rain gear or keep indoor backup stops ready.`
                  : ''}
              </p>
            </div>
          )}

          {/* Trip-Date Forecast Window Status */}
          {tripMatchSummary.matchedCount > 0 ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="font-semibold text-ink">
                  Forecast for Your Trip Dates ({tripMatchSummary.matchedCount} of{' '}
                  {tripMatchSummary.tripMatches.length}{' '}
                  {tripMatchSummary.tripMatches.length === 1 ? 'day' : 'days'})
                </p>
                {tripMatchSummary.unmatchedCount > 0 && tripMatchSummary.forecastWindowLabel && (
                  <span className="text-ink-muted">
                    Forecast window: {tripMatchSummary.forecastWindowLabel}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {matchedForecastDays.map((match) => {
                  const forecast = match.forecast!;
                  const isHighlighted =
                    highlightedDay !== 'all' && highlightedDay === match.day;
                  return (
                    <div
                      key={match.day}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 transition-colors ${
                        isHighlighted
                          ? 'bg-accent-tint border-line-accent'
                          : 'bg-surface-subtle/60 border-line'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-semibold text-ink tabular-nums">
                          Day {match.day} · {formatDateShort(match.date)}
                        </span>
                        <WeatherConditionIcon
                          category={forecast.condition.category}
                          className="w-4 h-4 shrink-0"
                        />
                      </div>

                      <p className="text-ink-secondary truncate">
                        {forecast.condition.label}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-0.5 tabular-nums">
                        <span className="font-mono font-bold text-ink">
                          {Math.round(forecast.tempMinC)}° / {Math.round(forecast.tempMaxC)}°C
                        </span>
                        {forecast.rainProbabilityPercent !== null && (
                          <span
                            className={`font-medium ${
                              forecast.rainProbabilityPercent >= 45
                                ? 'text-status-warning'
                                : 'text-ink-muted'
                            }`}
                          >
                            Rain {forecast.rainProbabilityPercent}%
                          </span>
                        )}
                      </div>

                      {match.rainAdvisory && (
                        <p className="text-[11px] font-medium text-status-warning">
                          {match.rainAdvisory}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {tripMatchSummary.unmatchedCount > 0 && (
                <p className="text-[11px] text-ink-muted">
                  {tripMatchSummary.unmatchedCount} later trip{' '}
                  {tripMatchSummary.unmatchedCount === 1 ? 'date falls' : 'dates fall'} outside Open-Meteo&apos;s 14-day forecast window and {tripMatchSummary.unmatchedCount === 1 ? 'is' : 'are'} not predicted in advance.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink-secondary">
                Your trip dates ({formatDateShort(trip.departureDate)} –{' '}
                {formatDateShort(trip.returnDate)}) are outside Open-Meteo&apos;s 14-day forecast window
                {tripMatchSummary.forecastWindowLabel
                  ? ` (${tripMatchSummary.forecastWindowLabel})`
                  : ''}
                . Showing the upcoming {referenceOutlook.length}-day outlook for{' '}
                {destInfo.name} as a current reference only.
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {referenceOutlook.map((day) => {
                  const advisory = getRainAdvisoryForDay(day);
                  return (
                    <div
                      key={day.date}
                      className="p-3 rounded-xl border border-line bg-surface-subtle/60 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-semibold text-ink tabular-nums">
                          {formatDateShort(day.date)}
                        </span>
                        <WeatherConditionIcon
                          category={day.condition.category}
                          className="w-4 h-4 shrink-0"
                        />
                      </div>
                      <p className="text-ink-secondary truncate">
                        {day.condition.label}
                      </p>
                      <div className="flex items-center justify-between gap-1 pt-0.5 tabular-nums">
                        <span className="font-mono font-bold text-ink">
                          {Math.round(day.tempMinC)}° / {Math.round(day.tempMaxC)}°C
                        </span>
                        {day.rainProbabilityPercent !== null && (
                          <span className="text-ink-muted">
                            {day.rainProbabilityPercent}%
                          </span>
                        )}
                      </div>
                      {advisory && (
                        <p className="text-[11px] font-medium text-status-warning">
                          {advisory}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Attribution Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-divider text-[11px] text-ink-muted">
            <span>
              Weather data by{' '}
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-accent-ink hover:underline"
              >
                Open-Meteo.com
              </a>{' '}
              (Free API)
            </span>
            <span>
              {weather.source === 'cache'
                ? `Cached reading · fetched ${new Date(weather.fetchedAt).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                  })} (30m cache)`
                : `Fetched ${new Date(weather.fetchedAt).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}`}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
