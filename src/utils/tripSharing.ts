import { DESTINATIONS } from '../data/sampleData';
import {
  BudgetSummaryMetrics,
  ItineraryItem,
  TripConfig,
  TripShareResult,
} from '../types/trip';
import {
  formatDateShort,
  formatINR,
  getDayDateLabel,
  getTripDays,
} from './budget';

export interface ShareNavigatorLike {
  share?: (data: { title?: string; text?: string }) => Promise<void>;
  clipboard?: {
    writeText?: (text: string) => Promise<void>;
  };
}

/**
 * Builds a concise, read-only trip summary safe for external sharing.
 * Strictly constructs output from allowlisted public-safe trip metadata
 * (never includes UIDs, emails, document IDs, tokens, or local expenses).
 */
export function buildSafeTripShareText(
  trip: TripConfig,
  itinerary: ItineraryItem[],
  budgetSummary?: BudgetSummaryMetrics
): string {
  const dest = DESTINATIONS[trip.destinationId];
  const days = Math.max(1, getTripDays(trip.departureDate, trip.returnDate));
  const nights = Math.max(0, days - 1);

  const lines: string[] = [
    `${trip.title} — ${dest.name}, ${dest.state}`,
    `Dates: ${formatDateShort(trip.departureDate)} to ${formatDateShort(trip.returnDate)} (${days} ${
      days === 1 ? 'day' : 'days'
    }${nights > 0 ? ` / ${nights} ${nights === 1 ? 'night' : 'nights'}` : ''})`,
    `Travellers: ${trip.travellers} ${trip.travellers === 1 ? 'person' : 'people'}`,
  ];

  if (budgetSummary) {
    lines.push(
      `Est. Budget: ${formatINR(budgetSummary.totalEstimatedExpenses)} total (${formatINR(
        budgetSummary.perPersonTotal
      )}/person)`
    );
  }

  if (itinerary.length > 0) {
    lines.push('');
    lines.push('Itinerary Highlights:');

    const byDay = new Map<number, ItineraryItem[]>();
    for (const item of itinerary) {
      const list = byDay.get(item.day) ?? [];
      list.push(item);
      byDay.set(item.day, list);
    }

    const sortedDays = Array.from(byDay.keys()).sort((a, b) => a - b);
    for (const dayNum of sortedDays) {
      const dayItems = (byDay.get(dayNum) ?? [])
        .slice()
        .sort((a, b) => a.sequence - b.sequence);
      const previewItems = dayItems.slice(0, 3);
      const extraCount = Math.max(0, dayItems.length - previewItems.length);
      const dateLabel = getDayDateLabel(trip.departureDate, dayNum);
      const stopNames = previewItems
        .map((it) => (it.timeSlot ? `${it.name} (${it.timeSlot})` : it.name))
        .join(' · ');

      lines.push(
        `• Day ${dayNum} (${dateLabel}): ${stopNames}${
          extraCount > 0 ? ` +${extraCount} more` : ''
        }`
      );
    }
  } else {
    lines.push('');
    lines.push('Itinerary Highlights: Stops not scheduled yet.');
  }

  lines.push('');
  lines.push(
    'Shared trip summary (read-only snapshot — recipients cannot view private account data or edit this trip).'
  );

  return lines.join('\n');
}

export async function shareTripSummary(
  trip: TripConfig,
  itinerary: ItineraryItem[],
  budgetSummary?: BudgetSummaryMetrics,
  navigatorOverride?: ShareNavigatorLike
): Promise<TripShareResult> {
  const nav: ShareNavigatorLike | undefined =
    navigatorOverride ??
    (typeof navigator !== 'undefined' ? (navigator as ShareNavigatorLike) : undefined);

  const dest = DESTINATIONS[trip.destinationId];
  const summaryText = buildSafeTripShareText(trip, itinerary, budgetSummary);
  const shareTitle = `${trip.title} · ${dest.name} Trip Summary`;

  // 1. Prefer native Web Share API when available
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({
        title: shareTitle,
        text: summaryText,
      });
      return {
        ok: true,
        method: 'web-share',
        message: `Shared read-only summary for "${trip.title}". Recipients cannot edit your trip.`,
        summaryText,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          method: 'cancelled',
          message: 'Share dialog closed before sending.',
          summaryText,
        };
      }
      // Fall through to clipboard fallback if Web Share throws NotAllowedError / TypeError
    }
  }

  // 2. Fallback: Async Clipboard API
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(summaryText);
      return {
        ok: true,
        method: 'clipboard',
        message: `Copied read-only summary for "${trip.title}" to clipboard (recipients cannot edit your trip).`,
        summaryText,
      };
    } catch {
      // Fall through to execCommand fallback
    }
  }

  // 3. Legacy browser textarea copy fallback
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = summaryText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) {
        return {
          ok: true,
          method: 'clipboard',
          message: `Copied read-only summary for "${trip.title}" to clipboard (recipients cannot edit your trip).`,
          summaryText,
        };
      }
    } catch {
      // Return failure below
    }
  }

  return {
    ok: false,
    method: 'failed',
    message:
      'Unable to open device sharing or copy to clipboard in this browser.',
    summaryText,
  };
}
