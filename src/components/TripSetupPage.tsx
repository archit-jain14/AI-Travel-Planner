import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  IndianRupee,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Users,
} from 'lucide-react';
import {
  DESTINATIONS,
  DESTINATION_LIST,
  HERO_BANNER_IMAGE,
  TRAVEL_INTERESTS,
} from '../data/sampleData';
import { DestinationId, PageId, TravelInterest, TripConfig } from '../types/trip';
import {
  formatDateShort,
  formatINR,
  getTripDays,
  offsetLocalDateISO,
} from '../utils/budget';

import { getReadableFirestoreErrorMessage } from '../lib/firestoreError';

interface TripSetupPageProps {
  currentTrip: TripConfig;
  isEditing?: boolean;
  onSaveTrip: (trip: TripConfig, isEdit: boolean) => Promise<void> | void;
  onCancelEdit?: () => void;
  onNavigate: (page: PageId) => void;
}

interface FormErrors {
  title?: string;
  destinationId?: string;
  departureDate?: string;
  returnDate?: string;
  travellers?: string;
  dailyGroupBudget?: string;
}

export function TripSetupPage({
  currentTrip,
  isEditing = false,
  onSaveTrip,
  onCancelEdit,
  onNavigate,
}: TripSetupPageProps) {
  const [title, setTitle] = useState(currentTrip.title);
  const [destinationId, setDestinationId] = useState<DestinationId>(currentTrip.destinationId);
  const [departureDate, setDepartureDate] = useState(currentTrip.departureDate);
  const [returnDate, setReturnDate] = useState(currentTrip.returnDate);
  const [travellers, setTravellers] = useState(currentTrip.travellers);
  const [dailyGroupBudget, setDailyGroupBudget] = useState(currentTrip.dailyGroupBudget);
  const [interests, setInterests] = useState<TravelInterest[]>(currentTrip.interests);

  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [lastSavedTitle, setLastSavedTitle] = useState(currentTrip.title);
  const [lastSavedWasEdit, setLastSavedWasEdit] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [destImgFailed, setDestImgFailed] = useState(false);
  const [failedDestCards, setFailedDestCards] = useState<Record<string, boolean>>({});

  // Sync form when switching between Create mode and an edited trip, or resetting demo data
  useEffect(() => {
    setTitle(currentTrip.title);
    setDestinationId(currentTrip.destinationId);
    setDepartureDate(currentTrip.departureDate);
    setReturnDate(currentTrip.returnDate);
    setTravellers(currentTrip.travellers);
    setDailyGroupBudget(currentTrip.dailyGroupBudget);
    setInterests(currentTrip.interests);
    setErrors({});
    setSaveError(null);
    setSubmitStatus('idle');
    setDestImgFailed(false);
    setFailedDestCards({});
  }, [currentTrip.id, isEditing]);

  const selectedDestination = DESTINATIONS[destinationId];
  const rawDays = getTripDays(departureDate, returnDate);
  const isDateOrderInvalid =
    Boolean(departureDate && returnDate) &&
    new Date(`${returnDate}T00:00:00`).getTime() < new Date(`${departureDate}T00:00:00`).getTime();

  const effectiveDays = rawDays > 0 ? rawDays : 0;
  const safeTravellers = Math.max(1, travellers || 1);
  const safeDailyBudget = Math.max(0, dailyGroupBudget || 0);
  const estimatedTotalBudget = effectiveDays * safeDailyBudget;
  const estimatedPerPersonTotal =
    effectiveDays > 0 ? Math.round(estimatedTotalBudget / safeTravellers) : 0;
  const estimatedPerPersonPerDay =
    effectiveDays > 0 ? Math.round(safeDailyBudget / safeTravellers) : 0;

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (!title.trim() || title.trim().length < 2) {
      next.title = 'Enter a trip name for your group (at least 2 characters).';
    }
    if (!destinationId || !DESTINATIONS[destinationId]) {
      next.destinationId = 'Select a destination from the list.';
    }
    if (!departureDate) {
      next.departureDate = 'Select a departure date.';
    }
    if (!returnDate) {
      next.returnDate = 'Select a return date.';
    } else if (departureDate && returnDate < departureDate) {
      next.returnDate = 'Return date cannot be earlier than departure date.';
    } else if (departureDate && rawDays <= 0) {
      next.returnDate = 'Select a valid return date.';
    } else if (rawDays > 14) {
      next.returnDate = 'Demo planner supports trips up to 14 days.';
    }
    if (!travellers || !Number.isInteger(travellers) || travellers < 1 || travellers > 20) {
      next.travellers = 'Group size must be a whole number between 1 and 20 travellers.';
    }
    if (!dailyGroupBudget || dailyGroupBudget < 500 || dailyGroupBudget > 1000000) {
      next.dailyGroupBudget = 'Daily group budget must be between ₹500 and ₹10,00,000.';
    }
    return next;
  };

  const handleDestinationChange = (nextId: DestinationId) => {
    setDestinationId(nextId);
    setDestImgFailed(false);
    setSubmitStatus('idle');
    const destInfo = DESTINATIONS[nextId];
    const isDefaultPattern =
      !title.trim() ||
      DESTINATION_LIST.some((d) => title.trim() === `${d.name} Student Group Trip`);
    if (!isEditing && isDefaultPattern) {
      setTitle(`${destInfo.name} Student Group Trip`);
    }
    setDailyGroupBudget(destInfo.avgDailyBudgetPerPerson * safeTravellers);
    setErrors((prev) => ({ ...prev, destinationId: undefined }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSaveError(null);
      setSubmitStatus('error');
      return;
    }

    setErrors({});
    setSaveError(null);
    setIsSubmitting(true);
    setSubmitStatus('idle');

    const cleanTitle = title.trim();
    const savedConfig: TripConfig = {
      id: isEditing ? currentTrip.id : `trip-${Date.now()}`,
      title: cleanTitle,
      destinationId,
      departureDate,
      returnDate,
      travellers: safeTravellers,
      dailyGroupBudget: safeDailyBudget,
      interests,
      createdAt: isEditing ? currentTrip.createdAt : offsetLocalDateISO(0),
    };

    try {
      await onSaveTrip(savedConfig, isEditing);
      setLastSavedTitle(cleanTitle);
      setLastSavedWasEdit(isEditing);
      setSubmitStatus('success');
    } catch (err) {
      setSaveError(getReadableFirestoreErrorMessage(err));
      setSubmitStatus('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const applyBudgetTier = (perPersonPerDay: number) => {
    setDailyGroupBudget(perPersonPerDay * safeTravellers);
    setErrors((prev) => ({ ...prev, dailyGroupBudget: undefined }));
    setSubmitStatus('idle');
  };

  const toggleInterest = (interestId: TravelInterest) => {
    setInterests((prev) =>
      prev.includes(interestId)
        ? prev.filter((item) => item !== interestId)
        : [...prev, interestId]
    );
    setSubmitStatus('idle');
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-2xl bg-hero border border-line shadow-[var(--shadow-card)]">
        <div className="grid lg:grid-cols-12 items-stretch min-h-[296px]">
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between relative z-10">
            <div>
              <p className="text-xs font-medium tracking-wide text-[#5EEAD4]">
                Trip Setup &amp; Group Budget Planner · Cloud Synced
              </p>
              <h1
                className="mt-2.5 font-display text-2xl sm:text-3xl lg:text-[38px] font-bold text-[#E7F2F0] leading-[1.15] tracking-tight max-w-xl"
                style={{ textWrap: 'balance' }}
              >
                Plan group trips across India without blowing the semester budget.
              </h1>
              <p className="mt-3.5 text-sm sm:text-base text-[#BDD1CE] leading-relaxed max-w-lg">
                Pick a curated destination, set travel dates and group size, and lock a realistic daily spend in INR before building your AI schedule.
              </p>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#trip-builder-form"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>Configure Your Trip</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 text-[#E7F2F0] hover:bg-white/10 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span>Browse Curated Places</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[210px] lg:min-h-full bg-hero-deep">
            {!heroImgFailed ? (
              <img
                src={HERO_BANNER_IMAGE}
                alt="Scenic winding Himalayan mountain highway in India at golden hour"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-[#BDD1CE] bg-hero">
                <Compass className="w-10 h-10 text-[#5EEAD4] mb-2" />
                <span className="text-sm font-medium">Curated Indian Routes</span>
              </div>
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#112523]/90 via-[#112523]/35 to-transparent lg:bg-gradient-to-r lg:from-[#183331] lg:via-[#183331]/40 lg:to-transparent dark:from-[#142321]/90 dark:via-[#142321]/40 dark:lg:from-[#1A2E2B] dark:lg:via-[#1A2E2B]/40"
            />
            <div className="absolute bottom-4 left-4 right-4 lg:left-6 lg:right-6 flex items-center justify-between text-xs text-[#E7F2F0]">
              <span>5 curated student routes</span>
              <span className="font-mono tabular-nums">From ₹1,200 / person / day</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Setup Grid */}
      <section id="trip-builder-form" className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-7 bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-6 shadow-[var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-divider">
            <div>
              <h2 className="font-display text-xl font-bold text-ink tracking-tight">
                {isEditing ? `Edit Trip: ${currentTrip.title}` : 'Create New Trip'}
              </h2>
              <p className="text-sm text-ink-secondary mt-1">
                {isEditing
                  ? 'Update destination, dates, group size, or daily INR cap. Changes sync across Dashboard and Budget Summary.'
                  : 'Set your group details to initialize a starter itinerary and INR budget cap.'}
              </p>
            </div>
            {isEditing && onCancelEdit ? (
              <button
                type="button"
                onClick={onCancelEdit}
                className="text-xs font-semibold text-ink hover:bg-surface-hover border border-line-strong rounded-xl px-3.5 py-2 bg-surface-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Cancel Edit
              </button>
            ) : (
              <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                Cloud Firestore · Account Synced
              </span>
            )}
          </div>

          {/* Feedback Banners */}
          {submitStatus === 'error' && (Object.keys(errors).length > 0 || saveError) && (
            <div
              role="alert"
              className="flex items-start gap-3 p-4 rounded-xl bg-status-danger-bg border border-[var(--status-danger-border)] text-status-danger"
            >
              <AlertCircle className="w-5 h-5 text-status-danger shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold">
                  {saveError ? 'Could not save trip to Firestore' : 'Please fix the highlighted fields'}
                </p>
                <p className="mt-0.5 opacity-90">
                  {saveError ||
                    'Check your dates, traveller count, or daily budget before saving the trip.'}
                </p>
              </div>
            </div>
          )}

          {submitStatus === 'success' && (
            <div
              role="status"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-accent-tint border border-line-accent/60 text-ink"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-accent-ink shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold">
                    {lastSavedWasEdit ? 'Trip updated' : 'Trip created'}: {lastSavedTitle}
                  </p>
                  <p className="text-ink-secondary mt-0.5">
                    {effectiveDays}-day schedule and INR budget ready for {selectedDestination.name}.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface-elevated text-xs font-semibold text-ink hover:bg-surface-hover whitespace-nowrap transition-colors"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface-elevated text-xs font-semibold text-ink hover:bg-surface-hover whitespace-nowrap transition-colors"
                >
                  Explore Places
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('itinerary')}
                  className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-xs font-semibold text-on-accent whitespace-nowrap transition-colors"
                >
                  Open Itinerary
                </button>
              </div>
            </div>
          )}

          {/* Trip Title */}
          <div>
            <label
              htmlFor="trip-title"
              className="block text-sm font-medium text-ink mb-1.5"
            >
              Trip Name
            </label>
            <input
              id="trip-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErrors((prev) => ({ ...prev, title: undefined }));
                setSubmitStatus('idle');
              }}
              placeholder="e.g., Semester Break in Jaipur"
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-ink placeholder:text-input-placeholder bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus ${
                errors.title
                  ? 'border-red-400 dark:border-red-500'
                  : 'border-input-border'
              }`}
            />
            {errors.title && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-status-danger">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.title}</span>
              </p>
            )}
          </div>

          {/* Visual Destination Cards + Accessible Select */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="destination"
                className="block text-sm font-medium text-ink"
              >
                Destination (Curated India Routes)
              </label>
              <span className="text-xs text-ink-muted tabular-nums">
                {DESTINATION_LIST.length} curated hubs
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {DESTINATION_LIST.map((dest) => {
                const isSelected = dest.id === destinationId;
                const cardImgFailed = Boolean(failedDestCards[dest.id]);
                return (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => handleDestinationChange(dest.id)}
                    aria-pressed={isSelected}
                    className={`group relative overflow-hidden rounded-xl border text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      isSelected
                        ? 'border-accent ring-1 ring-accent'
                        : 'border-line hover:border-line-emphasis'
                    }`}
                  >
                    <div className="aspect-[16/10] bg-hero-deep relative overflow-hidden">
                      {!cardImgFailed ? (
                        <img
                          src={dest.heroImage}
                          alt={`${dest.name}, ${dest.state}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedDestCards((prev) => ({ ...prev, [dest.id]: true }))
                          }
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-hero text-[#BDD1CE] pb-6">
                          <MapPin className="w-5 h-5 text-[#5EEAD4]" />
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[#112523]/90 via-[#112523]/30 to-transparent"
                      />
                      <div className="absolute bottom-2 left-2.5 right-2.5 text-[#E7F2F0]">
                        <p className="font-display text-sm font-bold leading-tight truncate">
                          {dest.name}
                        </p>
                        <p className="text-[11px] text-[#BDD1CE] truncate">
                          {dest.state} · ₹{dest.avgDailyBudgetPerPerson.toLocaleString('en-IN')}/day
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <MapPin className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="destination"
                value={destinationId}
                onChange={(e) => handleDestinationChange(e.target.value as DestinationId)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-input-border text-sm text-ink bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus"
              >
                {DESTINATION_LIST.map((dest) => (
                  <option key={dest.id} value={dest.id}>
                    {dest.name}, {dest.state} (Avg ₹{dest.avgDailyBudgetPerPerson.toLocaleString('en-IN')}/person/day)
                  </option>
                ))}
              </select>
            </div>
            {errors.destinationId && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-status-danger">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.destinationId}</span>
              </p>
            )}
          </div>

          {/* Dates Row */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="departure-date"
                className="block text-sm font-medium text-ink mb-1.5"
              >
                Departure Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="departure-date"
                  type="date"
                  value={departureDate}
                  onChange={(e) => {
                    setDepartureDate(e.target.value);
                    setErrors((prev) => ({
                      ...prev,
                      departureDate: undefined,
                      returnDate: undefined,
                    }));
                    setSubmitStatus('idle');
                  }}
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm text-ink font-mono tabular-nums bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus ${
                    errors.departureDate
                      ? 'border-red-400 dark:border-red-500'
                      : 'border-input-border'
                  }`}
                />
              </div>
              {errors.departureDate && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-status-danger">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{errors.departureDate}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="return-date"
                className="block text-sm font-medium text-ink mb-1.5"
              >
                Return Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="return-date"
                  type="date"
                  value={returnDate}
                  onChange={(e) => {
                    setReturnDate(e.target.value);
                    setErrors((prev) => ({ ...prev, returnDate: undefined }));
                    setSubmitStatus('idle');
                  }}
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm text-ink font-mono tabular-nums bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus ${
                    errors.returnDate || isDateOrderInvalid
                      ? 'border-red-400 dark:border-red-500'
                      : 'border-input-border'
                  }`}
                />
              </div>
              {(errors.returnDate || isDateOrderInvalid) && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-status-danger">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {errors.returnDate || 'Return date cannot be earlier than departure date.'}
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Travellers & Daily Group Budget */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="travellers-count"
                className="block text-sm font-medium text-ink mb-1.5"
              >
                Number of Travellers
              </label>
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setTravellers((t) => Math.max(1, t - 1));
                    setErrors((prev) => ({ ...prev, travellers: undefined }));
                    setSubmitStatus('idle');
                  }}
                  className="p-2.5 rounded-l-xl border border-r-0 border-input-border bg-surface-subtle hover:bg-surface-hover text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  aria-label="Decrease travellers"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="relative flex-1">
                  <Users className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="travellers-count"
                    type="number"
                    min={1}
                    max={20}
                    value={travellers > 0 ? travellers : ''}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setTravellers(Number.isNaN(val) ? 0 : val);
                      setErrors((prev) => ({ ...prev, travellers: undefined }));
                      setSubmitStatus('idle');
                    }}
                    className={`w-full pl-9 pr-3 py-2.5 border text-sm text-center font-mono tabular-nums text-ink bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus ${
                      errors.travellers
                        ? 'border-red-400 dark:border-red-500'
                        : 'border-input-border'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTravellers((t) => Math.min(20, (t || 1) + 1));
                    setErrors((prev) => ({ ...prev, travellers: undefined }));
                    setSubmitStatus('idle');
                  }}
                  className="p-2.5 rounded-r-xl border border-l-0 border-input-border bg-surface-subtle hover:bg-surface-hover text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  aria-label="Increase travellers"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {errors.travellers && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-status-danger">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{errors.travellers}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="daily-budget"
                className="block text-sm font-medium text-ink mb-1.5"
              >
                Daily Group Budget (INR)
              </label>
              <div className="relative">
                <IndianRupee className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="daily-budget"
                  type="number"
                  min={500}
                  step={100}
                  value={dailyGroupBudget > 0 ? dailyGroupBudget : ''}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setDailyGroupBudget(Number.isNaN(val) ? 0 : val);
                    setErrors((prev) => ({ ...prev, dailyGroupBudget: undefined }));
                    setSubmitStatus('idle');
                  }}
                  className={`w-full pl-9 pr-4 py-2.5 rounded-xl border text-sm font-mono tabular-nums text-ink bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus ${
                    errors.dailyGroupBudget
                      ? 'border-red-400 dark:border-red-500'
                      : 'border-input-border'
                  }`}
                />
              </div>
              {errors.dailyGroupBudget && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-status-danger">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{errors.dailyGroupBudget}</span>
                </p>
              )}
            </div>
          </div>

          {/* Quick Budget Tier Presets */}
          <div>
            <p className="text-xs font-medium text-ink-muted mb-2">
              Quick student-group budget presets (for {safeTravellers}{' '}
              {safeTravellers === 1 ? 'traveller' : 'travellers'})
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Shoestring', perPerson: 1100 },
                { label: 'Balanced Hostel', perPerson: 1550 },
                { label: 'Comfort Group', perPerson: 2200 },
              ].map((tier) => {
                const targetGroup = tier.perPerson * safeTravellers;
                const isSelected = dailyGroupBudget === targetGroup;
                return (
                  <button
                    key={tier.label}
                    type="button"
                    onClick={() => applyBudgetTier(tier.perPerson)}
                    aria-pressed={isSelected}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      isSelected
                        ? 'bg-accent text-on-accent border-accent font-semibold'
                        : 'bg-surface-subtle text-ink-secondary border-line-strong hover:border-line-accent hover:text-ink'
                    }`}
                  >
                    {tier.label} · {formatINR(targetGroup)}/day
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group Interests */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-medium text-ink">
                Group Interests (used by AI Itinerary Generator)
              </p>
              <span className="text-[11px] text-ink-muted">
                {interests.length === 0
                  ? 'None selected · balanced plan'
                  : `${interests.length} selected`}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {TRAVEL_INTERESTS.map((interest) => {
                const active = interests.includes(interest.id);
                return (
                  <button
                    key={interest.id}
                    type="button"
                    onClick={() => toggleInterest(interest.id)}
                    aria-pressed={active}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      active
                        ? 'bg-accent text-on-accent border-accent font-semibold'
                        : 'bg-surface-elevated text-ink-secondary border-line-strong hover:border-line-accent hover:text-ink'
                    }`}
                  >
                    {interest.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Submit Action */}
          <div className="pt-4 border-t border-divider flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-ink-muted">
              {isEditing
                ? `Updates saved details for ${selectedDestination.name}.`
                : `Creates a fresh day-wise schedule for ${selectedDestination.name}.`}
            </p>
            <div className="flex items-center gap-2.5">
              {isEditing && onCancelEdit && (
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="px-4 py-2.5 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-ink text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isEditing ? 'Saving Changes...' : 'Creating Trip...'}</span>
                  </>
                ) : (
                  <>
                    <span>{isEditing ? 'Save Trip Changes' : 'Create Trip'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Right Preview & Budget Estimator Column */}
        <aside className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
          {/* Destination Preview Card */}
          <div className="bg-surface border border-line rounded-2xl overflow-hidden shadow-[var(--shadow-card)]">
            <div className="aspect-[16/10] bg-surface-subtle relative overflow-hidden">
              {!destImgFailed ? (
                <img
                  src={selectedDestination.heroImage}
                  alt={`${selectedDestination.name}, ${selectedDestination.state}`}
                  referrerPolicy="no-referrer"
                  onError={() => setDestImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-hero text-[#E7F2F0]">
                  <span className="font-display text-lg font-semibold">
                    {selectedDestination.name}
                  </span>
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#112523]/90 via-[#112523]/30 to-transparent"
              />
              <div className="absolute bottom-4 left-5 right-5 text-[#E7F2F0]">
                <p className="text-xs text-[#5EEAD4] font-medium">
                  {selectedDestination.state} · Best season {selectedDestination.bestSeason}
                </p>
                <h3 className="font-display text-2xl font-bold mt-0.5">
                  {selectedDestination.name}
                </h3>
                <p className="text-xs text-[#BDD1CE] mt-1 line-clamp-2">
                  {selectedDestination.tagline}
                </p>
              </div>
            </div>

            {/* Live Budget Estimation Ledger */}
            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ink">
                  Live Budget Estimate
                </h3>
                <span className="text-xs font-mono tabular-nums text-ink-muted">
                  {effectiveDays > 0
                    ? `${effectiveDays} ${effectiveDays === 1 ? 'Day' : 'Days'} · ${Math.max(0, effectiveDays - 1)} ${effectiveDays - 1 === 1 ? 'Night' : 'Nights'}`
                    : 'Invalid dates'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-1">
                <div className="p-4 rounded-xl bg-surface-subtle border border-line">
                  <p className="text-xs text-ink-secondary">Total Trip Budget</p>
                  <p className="mt-1 font-display text-2xl font-bold text-ink tabular-nums">
                    {effectiveDays > 0 ? formatINR(estimatedTotalBudget) : '—'}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted tabular-nums">
                    {formatINR(safeDailyBudget)} / day × {effectiveDays}d
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-accent-tint border border-line-accent/45">
                  <p className="text-xs text-accent-ink font-medium">
                    Per-Person Share
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-ink tabular-nums">
                    {effectiveDays > 0 ? formatINR(estimatedPerPersonTotal) : '—'}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                    {effectiveDays > 0
                      ? `${formatINR(estimatedPerPersonPerDay)} / person / day`
                      : 'Check dates'}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-divider space-y-2.5 text-xs text-ink-secondary">
                <div className="flex items-center justify-between">
                  <span>Travel window</span>
                  <span className="font-mono tabular-nums text-ink">
                    {departureDate && returnDate
                      ? `${formatDateShort(departureDate)} – ${formatDateShort(returnDate)}`
                      : 'Not set'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Group size</span>
                  <span className="font-mono tabular-nums text-ink">
                    {safeTravellers} {safeTravellers === 1 ? 'student' : 'students'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Benchmark stay (hostel)</span>
                  <span className="font-mono tabular-nums text-ink">
                    ~{formatINR(selectedDestination.suggestedStayPerNightPerPerson)} / night / person
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-warm-surface border border-[var(--accent-warm-border)] text-xs text-ink leading-relaxed">
                <span className="font-semibold text-warm">
                  Student tip:{' '}
                </span>
                {selectedDestination.studentTip}
              </div>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
