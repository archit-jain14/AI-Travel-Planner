import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  MapPin,
  PieChart,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Share2,
  SlidersHorizontal,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { AddPlaceResult, ThemeMode } from '../App';
import {
  CURATED_PLACES,
  DESTINATIONS,
  TRAVEL_INTERESTS,
  buildDefaultAssumptions,
} from '../data/sampleData';
import { getReadableFirestoreErrorMessage } from '../lib/firestoreError';
import { aiPlannerService } from '../services/aiPlannerService';
import {
  AIChatMessage,
  AIChatProposedAction,
  AIGeneratedPlanResult,
  BudgetAssumptions,
  ItineraryItem,
  PageId,
  Place,
  PlaceCategory,
  TravelInterest,
  TripConfig,
} from '../types/trip';
import {
  calculateBudgetSummary,
  formatINR,
  getDayDateLabel,
  getTripDays,
} from '../utils/budget';
import { shareTripSummary } from '../utils/tripSharing';
import { TripWeatherPanel } from './TripWeatherPanel';

interface ItineraryPageProps {
  trip: TripConfig;
  itinerary: ItineraryItem[];
  assumptions: BudgetAssumptions;
  places?: Place[];
  theme?: ThemeMode;
  onAddCustomOrCurated: (
    item: Omit<ItineraryItem, 'id' | 'sequence'>
  ) => Promise<AddPlaceResult> | AddPlaceResult;
  onApplyGeneratedPlan: (plan: AIGeneratedPlanResult) => Promise<void> | void;
  onUpdateTripInterests: (interests: TravelInterest[]) => void;
  onUpdateItem: (id: string, updates: Partial<ItineraryItem>) => Promise<void> | void;
  onRemoveItem: (id: string) => Promise<void> | void;
  onReorderItem: (id: string, direction: 'up' | 'down') => void;
  onRestoreItem: (item: ItineraryItem) => Promise<void> | void;
  onNavigate: (page: PageId) => void;
  onPrintTrip?: () => Promise<void> | void;
}

const CATEGORIES: PlaceCategory[] = [
  'Heritage',
  'Adventure',
  'Food & Markets',
  'Nature & Views',
  'Culture',
];

const QUICK_CHAT_PROMPTS = [
  'Plan a 3-day Jaipur trip under Rs. 15000',
  'Include more heritage places',
  'Replace expensive activities with free alternatives',
  'Make Day 2 less crowded',
  'Suggest budget-friendly food places',
];

export function ItineraryPage({
  trip,
  itinerary,
  assumptions,
  places,
  theme = 'dark',
  onAddCustomOrCurated,
  onApplyGeneratedPlan,
  onUpdateTripInterests,
  onUpdateItem,
  onRemoveItem,
  onReorderItem,
  onRestoreItem,
  onNavigate,
  onPrintTrip,
}: ItineraryPageProps) {
  const catalogPlaces = places && places.length > 0 ? places : CURATED_PLACES;
  const tripDays = Math.max(1, getTripDays(trip.departureDate, trip.returnDate));
  const [selectedDay, setSelectedDay] = useState<'all' | number>('all');

  // Add Form Panel State
  const [showAddForm, setShowAddForm] = useState(false);
  const [addMode, setAddMode] = useState<'curated' | 'custom'>('curated');
  const [selectedCatalogPlaceId, setSelectedCatalogPlaceId] = useState<string>(
    () =>
      catalogPlaces.find((p) => p.destinationId === trip.destinationId)?.id ||
      catalogPlaces[0].id
  );
  const [newDay, setNewDay] = useState<number>(1);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<PlaceCategory>('Heritage');
  const [newTimeSlot, setNewTimeSlot] = useState('10:00 AM');
  const [newDuration, setNewDuration] = useState('2');
  const [newCost, setNewCost] = useState('150');
  const [newNotes, setNewNotes] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Edit Item State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    name: string;
    day: number;
    timeSlot: string;
    durationHours: string;
    costPerPerson: string;
    notes: string;
  } | null>(null);

  // Undo Remove State
  const [lastRemoved, setLastRemoved] = useState<ItineraryItem | null>(null);

  // Advanced AI Assistant State
  const [activeAssistantTab, setActiveAssistantTab] = useState<'generator' | 'chat'>('generator');
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [variantSeed, setVariantSeed] = useState(0);
  const [draftPlan, setDraftPlan] = useState<AIGeneratedPlanResult | null>(null);
  const [modifyTargetDay, setModifyTargetDay] = useState<number>(1);
  const [modifyInstruction, setModifyInstruction] = useState<string>('');

  // AI Chat State
  const [chatInput, setChatInput] = useState('');
  const [isChatBusy, setIsChatBusy] = useState(false);
  const [confirmingActionId, setConfirmingActionId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<AIChatMessage[]>(() => [
    {
      id: 'welcome-msg',
      role: 'assistant',
      timestamp: 'Gemini AI Travel Assistant',
      engineSource: 'gemini-backend',
      content: `Hi! I'm your Gemini AI Travel Assistant for ${DESTINATIONS[trip.destinationId].name}. Ask about local food spots, check your group budget, or propose itinerary changes for confirmation.`,
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const activeDestination = DESTINATIONS[trip.destinationId];

  const liveBudget = useMemo(
    () => calculateBudgetSummary(trip, itinerary, assumptions),
    [trip, itinerary, assumptions]
  );

  // Reset workspace state only when switching to a different trip
  useEffect(() => {
    setSelectedDay('all');
    setModifyTargetDay(1);
    setNewDay(1);
    setLastRemoved(null);
    setDraftPlan(null);
    setAiError(null);
    setStatusNotice(null);
    setEditingId(null);
    setEditDraft(null);
    setConfirmingActionId(null);
    setChatMessages([
      {
        id: `welcome-${trip.id}`,
        role: 'assistant',
        timestamp: 'Gemini AI Travel Assistant',
        engineSource: 'gemini-backend',
        content: `Ready to assist with ${DESTINATIONS[trip.destinationId].name} for ${trip.travellers} ${
          trip.travellers === 1 ? 'traveller' : 'travellers'
        } (${tripDays} ${tripDays === 1 ? 'day' : 'days'}). Ask travel or budget questions, or request itinerary changes for review and confirmation.`,
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id]);

  // Keep destination catalog selection and day bounds synchronized without clearing chat or status banners
  useEffect(() => {
    const firstPlace = catalogPlaces.find((p) => p.destinationId === trip.destinationId);
    if (firstPlace) {
      setSelectedCatalogPlaceId(firstPlace.id);
    }
    setSelectedDay((curr) => (curr === 'all' ? 'all' : Math.min(curr, tripDays)));
    setModifyTargetDay((curr) => Math.min(Math.max(1, curr), tripDays));
    setNewDay((curr) => Math.min(Math.max(1, curr), tripDays));
  }, [catalogPlaces, trip.destinationId, tripDays]);

  useEffect(() => {
    if (activeAssistantTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, activeAssistantTab]);

  const daysToRender = useMemo(() => {
    if (selectedDay === 'all') {
      return Array.from({ length: tripDays }, (_, idx) => idx + 1);
    }
    return [Math.min(selectedDay, tripDays)];
  }, [selectedDay, tripDays]);


  const handleShareTrip = async () => {
    setAiError(null);
    const budgetSummary = calculateBudgetSummary(trip, itinerary, assumptions);
    const result = await shareTripSummary(trip, itinerary, budgetSummary);
    if (result.method === 'cancelled') return;
    if (result.ok) {
      setStatusNotice(result.message);
    } else {
      setAiError(result.message);
    }
  };

  const handleExportPdf = async () => {
    if (onPrintTrip) {
      await onPrintTrip();
      return;
    }
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const totalActivitiesGroupCost = useMemo(
    () => itinerary.reduce((sum, item) => sum + item.costPerPerson * trip.travellers, 0),
    [itinerary, trip.travellers]
  );

  const toggleInterest = (interestId: TravelInterest) => {
    const next = trip.interests.includes(interestId)
      ? trip.interests.filter((i) => i !== interestId)
      : [...trip.interests, interestId];
    onUpdateTripInterests(next);
  };

  // --- AI Generator & Optimizer Handlers ---
  const handleGenerateFullPlan = async (nextSeed = variantSeed) => {
    setIsGenerating(true);
    setAiError(null);
    setActiveAssistantTab('generator');
    try {
      const plan = await aiPlannerService.generateItinerary({
        trip,
        assumptions,
        variantSeed: nextSeed,
      });
      setDraftPlan(plan);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate itinerary right now.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRegenerate = () => {
    const nextSeed = variantSeed + 1;
    setVariantSeed(nextSeed);
    void handleGenerateFullPlan(nextSeed);
  };

  const getEffectiveDraftContext = () => {
    if (!draftPlan?.tripOverride) {
      return { effectiveTrip: trip, effectiveAssumptions: assumptions };
    }
    const effectiveTrip: TripConfig = {
      ...trip,
      ...draftPlan.tripOverride,
    };
    const effectiveDays = Math.max(
      1,
      getTripDays(effectiveTrip.departureDate, effectiveTrip.returnDate)
    );
    const shouldUseDefaultAssumptions =
      (draftPlan.tripOverride.destinationId &&
        draftPlan.tripOverride.destinationId !== trip.destinationId) ||
      Boolean(draftPlan.tripOverride.returnDate);
    const effectiveAssumptions = shouldUseDefaultAssumptions
      ? buildDefaultAssumptions(
          effectiveTrip.destinationId,
          effectiveTrip.travellers,
          effectiveDays
        )
      : assumptions;
    return { effectiveTrip, effectiveAssumptions };
  };

  const handleOptimiseBudget = async () => {
    setIsGenerating(true);
    setAiError(null);
    setActiveAssistantTab('generator');
    try {
      const sourceItems = draftPlan ? draftPlan.items : itinerary;
      const targetCap = draftPlan?.targetTotalBudget;
      const { effectiveTrip, effectiveAssumptions } = getEffectiveDraftContext();
      const optimised = await aiPlannerService.optimiseForBudget({
        trip: effectiveTrip,
        currentItinerary: sourceItems,
        assumptions: effectiveAssumptions,
        targetTotalBudgetCap: targetCap,
      });
      setDraftPlan(
        draftPlan?.tripOverride
          ? { ...optimised, tripOverride: draftPlan.tripOverride }
          : optimised
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to optimise budget right now.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleModifyDay = async (mode: 'lighten' | 'replan') => {
    setIsGenerating(true);
    setAiError(null);
    setActiveAssistantTab('generator');
    const { effectiveTrip, effectiveAssumptions } = getEffectiveDraftContext();
    const effectiveDays = Math.max(
      1,
      getTripDays(effectiveTrip.departureDate, effectiveTrip.returnDate)
    );
    const safeDay = Math.min(Math.max(1, modifyTargetDay), effectiveDays);
    try {
      const sourceItems = draftPlan ? draftPlan.items : itinerary;
      const trimmedInstruction = modifyInstruction.trim();
      const modified = await aiPlannerService.modifyDay({
        trip: effectiveTrip,
        currentItinerary: sourceItems,
        assumptions: effectiveAssumptions,
        targetDay: safeDay,
        mode,
        ...(trimmedInstruction ? { instruction: trimmedInstruction } : {}),
      });
      setDraftPlan(
        draftPlan?.tripOverride
          ? { ...modified, tripOverride: draftPlan.tripOverride }
          : modified
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to modify selected day.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplyDraftPlan = async (planToApply: AIGeneratedPlanResult) => {
    setAiError(null);
    try {
      await onApplyGeneratedPlan(planToApply);
      setDraftPlan(null);
      setSelectedDay('all');
      setStatusNotice(
        `Applied AI itinerary (${planToApply.items.length} stops across ${planToApply.tripDays} days) and saved to Firestore.`
      );
    } catch (err) {
      setAiError(getReadableFirestoreErrorMessage(err));
    }
  };

  // --- AI Chat Handler ---
  const sendChatMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setAiError('Enter a travel request before sending.');
      return;
    }

    setAiError(null);
    setActiveAssistantTab('chat');
    const userMsg: AIChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: 'Now',
    };

    const history = chatMessages
      .filter(
        (m) =>
          !m.errorMessage &&
          m.id !== 'welcome-msg' &&
          !m.id.startsWith('welcome-')
      )
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, 600),
      }));

    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setIsChatBusy(true);

    try {
      const response = await aiPlannerService.processChatCommand({
        message: trimmed,
        trip,
        currentItinerary: itinerary,
        assumptions,
        history,
      });

      const isGemini = response.engineSource === 'gemini-backend';
      const assistantMsg: AIChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        timestamp: isGemini
          ? 'Gemini AI Travel Assistant'
          : 'Rule-Based Fallback Assistant',
        planPreview: response.planPreview,
        suggestedPlaces: response.suggestedPlaces,
        proposedAction: response.proposedAction,
        engineSource: response.engineSource ?? 'demo-rule-based',
        modelUsed: response.modelUsed,
        fallbackReason: response.fallbackReason,
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Request could not be processed.';
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: errText,
          timestamp: 'Error',
          errorMessage: errText,
        },
      ]);
    } finally {
      setIsChatBusy(false);
    }
  };

  const handleConfirmChatAction = async (
    messageId: string,
    action: AIChatProposedAction
  ) => {
    setAiError(null);
    setConfirmingActionId(messageId);
    try {
      let preview: AIGeneratedPlanResult;
      if (action.type === 'modify-day') {
        preview = await aiPlannerService.modifyDay({
          ...action.request,
          trip,
          currentItinerary: itinerary,
          assumptions,
        });
      } else if (action.type === 'optimize') {
        preview = await aiPlannerService.optimiseForBudget({
          ...action.request,
          trip,
          currentItinerary: itinerary,
          assumptions,
        });
      } else {
        preview = await aiPlannerService.generateItinerary({
          ...action.request,
          trip,
        });
      }

      setDraftPlan(preview);
      setActiveAssistantTab('generator');
      setStatusNotice(
        'Prepared proposed AI preview. Review the stops and budget impact, then click "Apply Full Itinerary" to save.'
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to prepare proposed change.'
      );
    } finally {
      setConfirmingActionId(null);
    }
  };

  const handleAddSuggestedPlace = async (place: Place, day: number) => {
    const slotMap = { Morning: '09:30 AM', Afternoon: '02:00 PM', Evening: '05:30 PM' };
    try {
      const result = await onAddCustomOrCurated({
        placeId: place.id,
        name: place.name,
        destinationId: place.destinationId,
        category: place.category,
        day: Math.min(day, tripDays),
        timeSlot: slotMap[place.bestTime],
        durationHours: place.durationHours,
        costPerPerson: place.estimatedCostPerPerson,
        notes: place.studentDiscountNote || place.shortDescription,
        recommendationReason: `Added from AI food/place recommendation · ${place.zone || activeDestination.name}`,
      });

      if (!result.added) {
        setStatusNotice(
          `"${place.name}" is already in your itinerary on Day ${result.existingDay} (duplicates prevented).`
        );
      } else {
        setStatusNotice(`Added "${place.name}" to Day ${Math.min(day, tripDays)}.`);
        setSelectedDay(Math.min(day, tripDays));
      }
    } catch (err) {
      setAiError(getReadableFirestoreErrorMessage(err));
    }
  };

  // --- Existing Manual Timeline Handlers ---
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    try {
      if (addMode === 'curated') {
        const place = catalogPlaces.find((p) => p.id === selectedCatalogPlaceId);
        if (!place) {
          setAddError('Select a place from the catalog.');
          return;
        }
        const slotMap = { Morning: '09:30 AM', Afternoon: '02:00 PM', Evening: '05:30 PM' };
        const res = await onAddCustomOrCurated({
          placeId: place.id,
          name: place.name,
          destinationId: place.destinationId,
          category: place.category,
          day: Math.min(newDay, tripDays),
          timeSlot: slotMap[place.bestTime],
          durationHours: place.durationHours,
          costPerPerson: place.estimatedCostPerPerson,
          notes: place.studentDiscountNote || place.shortDescription,
        });
        if (!res.added) {
          setAddError(
            `"${place.name}" is already scheduled on Day ${res.existingDay}. Edit or move it instead of duplicating.`
          );
          return;
        }
      } else {
        const parsedDuration = parseFloat(newDuration);
        const parsedCost = parseFloat(newCost);
        if (!newName.trim()) {
          setAddError('Enter a place or activity name.');
          return;
        }
        if (Number.isNaN(parsedDuration) || parsedDuration < 0.5 || parsedDuration > 16) {
          setAddError('Visit duration must be between 0.5 and 16 hours.');
          return;
        }
        if (Number.isNaN(parsedCost) || parsedCost < 0) {
          setAddError('Estimated cost cannot be negative.');
          return;
        }
        const res = await onAddCustomOrCurated({
          name: newName.trim(),
          destinationId: trip.destinationId,
          category: newCategory,
          day: Math.min(Math.max(1, newDay), tripDays),
          timeSlot: newTimeSlot.trim() || '10:00 AM',
          durationHours: parsedDuration,
          costPerPerson: Math.round(parsedCost),
          notes: newNotes.trim() || 'Custom group stop',
        });
        if (!res.added) {
          setAddError(
            `"${newName.trim()}" is already scheduled on Day ${res.existingDay}.`
          );
          return;
        }
        setNewName('');
        setNewNotes('');
      }

      setShowAddForm(false);
    } catch (err) {
      setAddError(getReadableFirestoreErrorMessage(err));
    }
  };

  const startEditing = (item: ItineraryItem) => {
    setEditingId(item.id);
    setEditError(null);
    setEditDraft({
      name: item.name,
      day: item.day,
      timeSlot: item.timeSlot,
      durationHours: String(item.durationHours),
      costPerPerson: String(item.costPerPerson),
      notes: item.notes,
    });
  };

  const saveEdit = async (id: string) => {
    if (!editDraft) return;
    if (!editDraft.name.trim()) {
      setEditError('Place name cannot be empty.');
      return;
    }
    const parsedCost = parseFloat(editDraft.costPerPerson);
    if (Number.isNaN(parsedCost) || parsedCost < 0) {
      setEditError('Cost per person must be ₹0 or greater.');
      return;
    }
    const parsedDuration = parseFloat(editDraft.durationHours);
    if (Number.isNaN(parsedDuration) || parsedDuration < 0.5 || parsedDuration > 16) {
      setEditError('Duration must be between 0.5 and 16 hours.');
      return;
    }

    try {
      await onUpdateItem(id, {
        name: editDraft.name.trim(),
        day: Math.min(Math.max(1, editDraft.day), tripDays),
        timeSlot: editDraft.timeSlot.trim() || '10:00 AM',
        durationHours: parsedDuration,
        costPerPerson: Math.round(parsedCost),
        notes: editDraft.notes.trim(),
      });
      setEditError(null);
      setEditingId(null);
      setEditDraft(null);
    } catch (err) {
      setEditError(getReadableFirestoreErrorMessage(err));
    }
  };

  const handleRemove = async (item: ItineraryItem) => {
    try {
      await onRemoveItem(item.id);
      setLastRemoved(item);
    } catch (err) {
      setAiError(getReadableFirestoreErrorMessage(err));
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Hero Header & Organized Action Toolbars */}
      <section className="border-b border-line pb-6 space-y-5">
        {/* Tier 1: Spacious Trip Hero + Primary CTAs */}
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-5">
          <div className="min-w-0 flex-1 max-w-3xl">
            <p className="text-xs font-semibold text-accent-ink">
              {activeDestination.name}, {activeDestination.state} · {tripDays}{' '}
              {tripDays === 1 ? 'Day' : 'Days'} · {trip.travellers}{' '}
              {trip.travellers === 1 ? 'Traveller' : 'Travellers'}
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight leading-tight text-balance">
              {trip.title} — Itinerary
            </h1>
            <p className="mt-2 text-sm text-ink-secondary leading-relaxed max-w-2xl">
              Schedule stops, generate complete AI plans, or optimise for budget. All activity edits sync automatically to your Budget Summary.
            </p>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 xl:pt-1">
            <button
              type="button"
              onClick={() => void handleGenerateFullPlan()}
              disabled={isGenerating}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-hero hover:opacity-90 dark:bg-surface-elevated dark:hover:bg-surface-hover border border-transparent dark:border-line-accent disabled:opacity-60 text-[#E7F2F0] text-xs font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#5EEAD4]" />
              ) : (
                <Wand2 className="w-4 h-4 text-[#5EEAD4]" />
              )}
              <span>Generate AI Itinerary</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNewDay(selectedDay === 'all' ? 1 : selectedDay);
                setShowAddForm((prev) => !prev);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Plus className="w-4 h-4" />
              <span>{showAddForm ? 'Close Add Form' : 'Add Place'}</span>
            </button>
          </div>
        </div>

        {/* Tier 2: Secondary Utility Toolbar */}
        <div className="pt-4 border-t border-divider flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">

            <button
              type="button"
              onClick={() => void handleShareTrip()}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-ink text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Share2 className="w-3.5 h-3.5 text-accent-ink shrink-0" />
              <span>Share Trip</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportPdf()}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-ink text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Printer className="w-3.5 h-3.5 text-accent-ink shrink-0" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('budget')}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-line-strong bg-surface-elevated hover:bg-surface-hover text-ink text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <PieChart className="w-3.5 h-3.5 text-accent-ink shrink-0" />
              <span>Budget Summary</span>
            </button>
          </div>
        </div>
      </section>

      {/* Trip Statistics Strip */}
      <section
        aria-label="Itinerary live summary"
        className="grid grid-cols-1 min-[440px]:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[110px] shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-ink-secondary">
            Planned Stops
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-ink tracking-tight tabular-nums">
            {itinerary.length} {itinerary.length === 1 ? 'stop' : 'stops'}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            Across {tripDays} {tripDays === 1 ? 'day' : 'days'}
          </p>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[110px] shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-ink-secondary">
            Activities Spend
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-ink tracking-tight tabular-nums">
            {formatINR(totalActivitiesGroupCost)}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            Group total ({trip.travellers}{' '}
            {trip.travellers === 1 ? 'traveller' : 'travellers'})
          </p>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[110px] shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-ink-secondary">
            Estimated Trip Total
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-ink tracking-tight tabular-nums">
            {formatINR(liveBudget.totalEstimatedExpenses)}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {formatINR(liveBudget.perPersonTotal)} / person
          </p>
        </div>

        <div
          className={`border rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[110px] shadow-[var(--shadow-card)] ${
            liveBudget.isOverBudget
              ? 'bg-status-danger-bg border-[var(--status-danger-border)]'
              : 'bg-accent-tint border-line-accent/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink-secondary">
              Remaining Budget
            </p>
            {liveBudget.isOverBudget ? (
              <AlertTriangle className="w-4 h-4 text-status-danger shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-accent-ink shrink-0" />
            )}
          </div>
          <p
            className={`mt-2 font-display text-2xl font-bold tracking-tight tabular-nums ${
              liveBudget.isOverBudget
                ? 'text-status-danger'
                : 'text-ink'
            }`}
          >
            {formatINR(liveBudget.remainingBudget)}
          </p>
          <p
            className={`mt-1 text-xs font-medium tabular-nums ${
              liveBudget.isOverBudget
                ? 'text-status-danger'
                : 'text-accent-ink'
            }`}
          >
            {liveBudget.isOverBudget
              ? `Over ${formatINR(liveBudget.totalTripBudget)} cap`
              : `Within ${formatINR(liveBudget.totalTripBudget)} cap`}
          </p>
        </div>
      </section>

      {/* Status Notice Banner */}
      {statusNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-accent-tint border border-line-accent/60 text-sm text-ink"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-accent-ink shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-xs font-medium text-ink-secondary hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Undo Banner */}
      {lastRemoved && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-surface border border-line text-sm shadow-[var(--shadow-card)]"
        >
          <span className="text-ink-secondary">
            Removed <strong className="text-ink">{lastRemoved.name}</strong>{' '}
            from Day {lastRemoved.day}.
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const toRestore = lastRemoved;
                setLastRemoved(null);
                void Promise.resolve(onRestoreItem(toRestore)).catch((err) => {
                  setAiError(getReadableFirestoreErrorMessage(err));
                });
              }}
              className="text-xs font-semibold text-accent-ink hover:underline"
            >
              Undo Remove
            </button>
            <button
              type="button"
              onClick={() => setLastRemoved(null)}
              className="text-xs font-medium text-ink-muted hover:text-ink"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Add Place Form Panel */}
      {showAddForm && (
        <section className="bg-surface border border-line rounded-2xl p-6 space-y-5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-divider">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Add Stop to Itinerary
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Pick a curated destination spot or create a custom group activity (duplicates prevented).
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-line rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAddMode('curated');
                  setAddError(null);
                }}
                aria-pressed={addMode === 'curated'}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  addMode === 'curated'
                    ? 'bg-accent text-on-accent shadow-[var(--shadow-control)] font-semibold'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Curated Catalog
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMode('custom');
                  setAddError(null);
                }}
                aria-pressed={addMode === 'custom'}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  addMode === 'custom'
                    ? 'bg-accent text-on-accent shadow-[var(--shadow-control)] font-semibold'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Custom Place
              </button>
            </div>
          </div>

          <form onSubmit={(e) => void handleAddSubmit(e)} className="space-y-4">
            {addError && (
              <p className="text-xs text-status-danger font-medium">{addError}</p>
            )}

            {addMode === 'curated' ? (
              <div className="grid sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8">
                  <label
                    htmlFor="catalog-place"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Curated Place
                  </label>
                  <select
                    id="catalog-place"
                    value={selectedCatalogPlaceId}
                    onChange={(e) => setSelectedCatalogPlaceId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border text-sm text-ink bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    <optgroup label={`${activeDestination.name} (Current Trip)`}>
                      {catalogPlaces
                        .filter((p) => p.destinationId === trip.destinationId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (
                            {p.estimatedCostPerPerson === 0
                              ? 'Free'
                              : formatINR(p.estimatedCostPerPerson)}
                            , {p.durationHours}h)
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Other Curated Destinations">
                      {catalogPlaces
                        .filter((p) => p.destinationId !== trip.destinationId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {DESTINATIONS[p.destinationId].name} — {p.name} (
                            {p.estimatedCostPerPerson === 0
                              ? 'Free'
                              : formatINR(p.estimatedCostPerPerson)}
                            , {p.durationHours}h)
                          </option>
                        ))}
                    </optgroup>
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="curated-day"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Schedule Day
                  </label>
                  <select
                    id="curated-day"
                    value={Math.min(Math.max(1, newDay), tripDays)}
                    onChange={(e) => setNewDay(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border text-sm text-ink bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    {Array.from({ length: tripDays }, (_, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        Day {idx + 1} ({getDayDateLabel(trip.departureDate, idx + 1)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid sm:grid-cols-12 gap-4">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="custom-name"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Place / Activity Name
                  </label>
                  <input
                    id="custom-name"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g., Hawa Mahal Photo Stop"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="custom-cat"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Category
                  </label>
                  <select
                    id="custom-cat"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as PlaceCategory)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border text-sm text-ink bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="custom-day"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Day
                  </label>
                  <select
                    id="custom-day"
                    value={Math.min(Math.max(1, newDay), tripDays)}
                    onChange={(e) => setNewDay(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border text-sm text-ink bg-input-bg focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    {Array.from({ length: tripDays }, (_, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        Day {idx + 1}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="custom-time"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Time Slot
                  </label>
                  <input
                    id="custom-time"
                    type="text"
                    value={newTimeSlot}
                    onChange={(e) => setNewTimeSlot(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="custom-duration"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Duration (hrs)
                  </label>
                  <input
                    id="custom-duration"
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="16"
                    value={newDuration}
                    onChange={(e) => setNewDuration(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="custom-cost"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Cost / Person (INR)
                  </label>
                  <input
                    id="custom-cost"
                    type="number"
                    min="0"
                    step="10"
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label
                    htmlFor="custom-notes"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Notes
                  </label>
                  <input
                    id="custom-notes"
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Optional student tips or transport note"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors"
              >
                Add to Day {Math.min(Math.max(1, newDay), tripDays)}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main Split: Day-Wise Timeline + AI Travel Assistant Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_408px] gap-7 xl:gap-8 items-start">
        {/* Left: Day Selector, Route Map, Weather & Timeline */}
        <div className="min-w-0 space-y-6">
          {/* Day Filter Tabs */}
          <nav
            aria-label="Itinerary day selector"
            className="bg-surface border border-line rounded-2xl p-2 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 md:flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedDay('all')}
                aria-pressed={selectedDay === 'all'}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                  selectedDay === 'all'
                    ? 'bg-accent text-on-accent shadow-[var(--shadow-control)]'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                }`}
              >
                All Days ({itinerary.length})
              </button>
              {Array.from({ length: tripDays }, (_, idx) => {
                const d = idx + 1;
                const dayItems = itinerary.filter((i) => i.day === d);
                const daySpend = dayItems.reduce(
                  (s, i) => s + i.costPerPerson * trip.travellers,
                  0
                );
                const isSelected = selectedDay === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDay(d)}
                    aria-pressed={isSelected}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      isSelected
                        ? 'bg-accent text-on-accent font-semibold shadow-[var(--shadow-control)]'
                        : 'text-ink-secondary font-medium hover:bg-surface-subtle hover:text-ink'
                    }`}
                  >
                    Day {d} · {dayItems.length} {dayItems.length === 1 ? 'stop' : 'stops'} ·{' '}
                    {formatINR(daySpend)}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Open-Meteo Destination Weather Forecast */}
          <TripWeatherPanel trip={trip} highlightedDay={selectedDay} />

          {/* Day-wise Timeline Sections */}
          {daysToRender.map((dayNum) => {
            const dayItems = itinerary
              .filter((i) => i.day === dayNum)
              .sort((a, b) => a.sequence - b.sequence);
            const dayTotalHours = dayItems.reduce((s, i) => s + i.durationHours, 0);
            const dayGroupCost = dayItems.reduce(
              (s, i) => s + i.costPerPerson * trip.travellers,
              0
            );

            return (
              <section
                key={dayNum}
                className="bg-surface border border-line rounded-2xl p-4 sm:p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-divider">
                  <div>
                    <h2 className="font-display text-lg font-bold text-ink">
                      Day {dayNum} — {getDayDateLabel(trip.departureDate, dayNum)}
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                      {dayItems.length} {dayItems.length === 1 ? 'place' : 'places'} ·{' '}
                      {dayTotalHours} hrs planned · Activities {formatINR(dayGroupCost)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">

                    <button
                      type="button"
                      onClick={() => {
                        setNewDay(dayNum);
                        setShowAddForm(true);
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-line-strong hover:border-line-accent bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 text-accent-ink" />
                      <span>Add Stop</span>
                    </button>
                  </div>
                </div>

                {dayItems.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm font-semibold text-ink">
                      No stops scheduled for Day {dayNum} yet
                    </p>
                    <p className="mt-1 text-xs text-ink-muted max-w-md mx-auto">
                      Click Generate AI Itinerary, pick from Explore Places, or add a custom stop.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleGenerateFullPlan()}
                        className="px-4 py-2 rounded-xl bg-hero hover:opacity-90 dark:bg-surface-elevated dark:hover:bg-surface-hover border border-transparent dark:border-line-accent text-[#E7F2F0] text-xs font-semibold transition-all"
                      >
                        Generate AI Itinerary
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('explore')}
                        className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors"
                      >
                        Browse Explore Places
                      </button>
                    </div>
                  </div>
                ) : (
                  <ol className="mt-6 relative space-y-6">
                    {dayItems.map((item, idx) => {
                      const isEditing = editingId === item.id;
                      const groupCost = item.costPerPerson * trip.travellers;

                      return (
                        <li
                          key={item.id}
                          className="relative pl-10 pb-6 last:pb-0 border-b last:border-b-0 border-divider rounded-xl transition-colors"
                        >
                          {idx < dayItems.length - 1 && (
                            <span
                              aria-hidden="true"
                              className="absolute left-3.5 top-8 bottom-0 w-px bg-line"
                            />
                          )}

                          <span className="absolute left-0 top-0.5 w-7 h-7 rounded-full bg-accent text-on-accent text-xs font-mono font-semibold tabular-nums flex items-center justify-center">
                            {idx + 1}
                          </span>

                          {isEditing && editDraft ? (
                            <div className="space-y-3 bg-surface-subtle border border-line-strong rounded-xl p-4">
                              <div className="grid sm:grid-cols-12 gap-3">
                                <div className="sm:col-span-6">
                                  <label
                                    htmlFor={`edit-stop-name-${item.id}`}
                                    className="block text-xs font-medium text-ink-secondary mb-1"
                                  >
                                    Place Name
                                  </label>
                                  <input
                                    id={`edit-stop-name-${item.id}`}
                                    type="text"
                                    value={editDraft.name}
                                    onChange={(e) =>
                                      setEditDraft({ ...editDraft, name: e.target.value })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-input-border text-sm bg-input-bg text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label
                                    htmlFor={`edit-stop-day-${item.id}`}
                                    className="block text-xs font-medium text-ink-secondary mb-1"
                                  >
                                    Day
                                  </label>
                                  <select
                                    id={`edit-stop-day-${item.id}`}
                                    value={editDraft.day}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        day: Number(e.target.value),
                                      })
                                    }
                                    className="w-full px-2.5 py-2 rounded-xl border border-input-border text-sm bg-input-bg text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                                  >
                                    {Array.from({ length: tripDays }, (_, dIdx) => (
                                      <option key={dIdx + 1} value={dIdx + 1}>
                                        Day {dIdx + 1}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="sm:col-span-3">
                                  <label
                                    htmlFor={`edit-stop-time-${item.id}`}
                                    className="block text-xs font-medium text-ink-secondary mb-1"
                                  >
                                    Time
                                  </label>
                                  <input
                                    id={`edit-stop-time-${item.id}`}
                                    type="text"
                                    value={editDraft.timeSlot}
                                    onChange={(e) =>
                                      setEditDraft({ ...editDraft, timeSlot: e.target.value })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-input-border text-sm bg-input-bg text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label
                                    htmlFor={`edit-stop-duration-${item.id}`}
                                    className="block text-xs font-medium text-ink-secondary mb-1"
                                  >
                                    Duration (hrs)
                                  </label>
                                  <input
                                    id={`edit-stop-duration-${item.id}`}
                                    type="number"
                                    step="0.5"
                                    min="0.5"
                                    value={editDraft.durationHours}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        durationHours: e.target.value,
                                      })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-input-border text-sm font-mono tabular-nums bg-input-bg text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label
                                    htmlFor={`edit-stop-cost-${item.id}`}
                                    className="block text-xs font-medium text-ink-secondary mb-1"
                                  >
                                    Cost / Person (INR)
                                  </label>
                                  <input
                                    id={`edit-stop-cost-${item.id}`}
                                    type="number"
                                    min="0"
                                    step="10"
                                    value={editDraft.costPerPerson}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        costPerPerson: e.target.value,
                                      })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-input-border text-sm font-mono tabular-nums bg-input-bg text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                                  />
                                </div>
                                <div className="sm:col-span-6">
                                  <label
                                    htmlFor={`edit-stop-notes-${item.id}`}
                                    className="block text-xs font-medium text-ink-secondary mb-1"
                                  >
                                    Notes
                                  </label>
                                  <input
                                    id={`edit-stop-notes-${item.id}`}
                                    type="text"
                                    value={editDraft.notes}
                                    onChange={(e) =>
                                      setEditDraft({ ...editDraft, notes: e.target.value })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-input-border text-sm bg-input-bg text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                                  />
                                </div>
                              </div>

                              {editError && (
                                <p className="text-xs font-medium text-status-danger">
                                  {editError}
                                </p>
                              )}

                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditError(null);
                                    setEditingId(null);
                                    setEditDraft(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void saveEdit(item.id)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Save Changes</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                  <span className="font-mono font-semibold text-accent-ink tabular-nums">
                                    {item.timeSlot}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.category}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock className="w-3 h-3" />
                                    {item.durationHours} hrs
                                  </span>
                                </div>

                                <h3 className="font-display text-base font-bold text-ink">
                                  {item.name}
                                </h3>

                                {item.recommendationReason && (
                                  <p className="text-xs font-medium text-accent-ink">
                                    Why: {item.recommendationReason}
                                  </p>
                                )}

                                {item.notes && (
                                  <p className="text-sm text-ink-secondary leading-relaxed">
                                    {item.notes}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                                <div className="text-left sm:text-right tabular-nums">
                                  <span className="font-display text-base font-bold text-ink">
                                    {item.costPerPerson === 0
                                      ? 'Free'
                                      : formatINR(groupCost)}
                                  </span>
                                  {item.costPerPerson > 0 && (
                                    <span className="block text-xs text-ink-muted">
                                      {formatINR(item.costPerPerson)} × {trip.travellers}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onReorderItem(item.id, 'up')}
                                    disabled={idx === 0}
                                    aria-label={`Move ${item.name} up`}
                                    title="Move earlier"
                                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2.5 rounded-xl border border-line-strong bg-surface-subtle text-ink-secondary hover:bg-surface-hover hover:text-ink disabled:opacity-35 disabled:pointer-events-none transition-colors"
                                  >
                                    <ArrowUp className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onReorderItem(item.id, 'down')}
                                    disabled={idx === dayItems.length - 1}
                                    aria-label={`Move ${item.name} down`}
                                    title="Move later"
                                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2.5 rounded-xl border border-line-strong bg-surface-subtle text-ink-secondary hover:bg-surface-hover hover:text-ink disabled:opacity-35 disabled:pointer-events-none transition-colors"
                                  >
                                    <ArrowDown className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startEditing(item)}
                                    aria-label={`Edit ${item.name}`}
                                    title="Edit stop"
                                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2.5 rounded-xl border border-line-strong bg-surface-subtle text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemove(item)}
                                    aria-label={`Remove ${item.name}`}
                                    title="Remove stop"
                                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2.5 rounded-xl border border-line-strong bg-surface-subtle text-ink-secondary hover:bg-status-danger-bg hover:text-status-danger hover:border-[var(--status-danger-border)] transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            );
          })}
        </div>

        {/* Right: Advanced AI Travel Assistant Workspace */}
        <aside className="min-w-0 w-full space-y-5 xl:sticky xl:top-6">
          <div className="bg-surface border border-line rounded-2xl overflow-hidden shadow-[var(--shadow-card)]">
            {/* Assistant Top Header */}
            <div className="p-5 bg-hero border-b border-line text-[#E7F2F0] space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-accent text-on-accent flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold leading-tight text-[#E7F2F0]">
                      AI Travel Assistant
                    </h2>
                    <p className="text-[11px] text-[#5EEAD4] font-medium mt-0.5">
                      {aiPlannerService.engineLabel}
                    </p>
                  </div>
                </div>

                {/* Mode Switcher */}
                <div className="flex items-center gap-1 p-1 bg-white/10 rounded-xl shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveAssistantTab('generator')}
                    aria-pressed={activeAssistantTab === 'generator'}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      activeAssistantTab === 'generator'
                        ? 'bg-accent text-on-accent font-semibold'
                        : 'text-[#BDD1CE] hover:text-white'
                    }`}
                  >
                    Planner
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAssistantTab('chat')}
                    aria-pressed={activeAssistantTab === 'chat'}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      activeAssistantTab === 'chat'
                        ? 'bg-accent text-on-accent font-semibold'
                        : 'text-[#BDD1CE] hover:text-white'
                    }`}
                  >
                    AI Chat
                  </button>
                </div>
              </div>

              {/* Compact Current Budget Snapshot */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/15 text-xs tabular-nums">
                <div>
                  <span className="text-[#BDD1CE] block text-[11px]">
                    Est. Total
                  </span>
                  <span className="font-mono font-semibold text-[#E7F2F0]">
                    {formatINR(liveBudget.totalEstimatedExpenses)}
                  </span>
                </div>
                <div>
                  <span className="text-[#BDD1CE] block text-[11px]">
                    Per Person
                  </span>
                  <span className="font-mono font-semibold text-[#E7F2F0]">
                    {formatINR(liveBudget.perPersonTotal)}
                  </span>
                </div>
                <div>
                  <span className="text-[#BDD1CE] block text-[11px]">
                    Remaining
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      liveBudget.isOverBudget
                        ? 'text-[#FCA5A5]'
                        : 'text-[#5EEAD4]'
                    }`}
                  >
                    {formatINR(liveBudget.remainingBudget)}
                  </span>
                </div>
              </div>
            </div>

            {/* Error Banner */}
            {aiError && (
              <div
                role="alert"
                className="mx-5 mt-4 p-3 rounded-xl bg-status-danger-bg border border-[var(--status-danger-border)] text-xs text-status-danger flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-status-danger shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            {/* TAB 1: Smart Generator, Optimizer & Draft Preview */}
            {activeAssistantTab === 'generator' && (
              <div className="p-5 space-y-5">
                {/* Personalisation Interests Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-accent-ink" />
                      Personalised Interests
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {trip.interests.length === 0
                        ? 'Empty · balanced mode'
                        : `${trip.interests.length} active`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TRAVEL_INTERESTS.map((interest) => {
                      const active = trip.interests.includes(interest.id);
                      return (
                        <button
                          key={interest.id}
                          type="button"
                          onClick={() => toggleInterest(interest.id)}
                          aria-pressed={active}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-accent text-on-accent border-accent font-semibold'
                              : 'bg-surface-subtle text-ink-secondary border-line-strong hover:border-line-accent hover:text-ink'
                          }`}
                        >
                          {interest.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary AI Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleGenerateFullPlan()}
                    disabled={isGenerating}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Generate AI Itinerary</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleOptimiseBudget()}
                    disabled={isGenerating}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-line-strong bg-surface-elevated text-ink hover:bg-surface-hover disabled:opacity-60 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-warm shrink-0" />
                    <span>Optimise Budget</span>
                  </button>
                </div>

                {/* Modify Day Controls */}
                <div className="p-4 rounded-xl bg-surface-subtle border border-line space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="modify-day-select"
                      className="text-xs font-semibold text-ink"
                    >
                      Modify Specific Day
                    </label>
                    <select
                      id="modify-day-select"
                      value={Math.min(modifyTargetDay, tripDays)}
                      onChange={(e) => setModifyTargetDay(Number(e.target.value))}
                      className="px-2.5 py-1 rounded-lg border border-input-border bg-input-bg text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                    >
                      {Array.from({ length: tripDays }, (_, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          Day {idx + 1}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={modifyInstruction}
                    onChange={(e) => setModifyInstruction(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleModifyDay('replan');
                      }
                    }}
                    maxLength={400}
                    placeholder="Optional instruction (e.g. budget-friendly, food, heritage)..."
                    aria-label="Optional day modification instruction"
                    className="w-full px-3 py-2 rounded-xl border border-input-border bg-input-bg text-xs text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleModifyDay('lighten')}
                      disabled={isGenerating}
                      className="px-3 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-hover text-xs font-medium text-ink transition-colors"
                    >
                      Less Crowded
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleModifyDay('replan')}
                      disabled={isGenerating}
                      className="px-3 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-hover text-xs font-medium text-ink transition-colors"
                    >
                      Re-plan Day
                    </button>
                  </div>
                </div>

                {/* Loading Skeleton */}
                {isGenerating && (
                  <div className="space-y-2.5 py-2" aria-label="Generating AI itinerary">
                    <div className="h-4 w-2/3 rounded bg-surface-subtle animate-pulse" />
                    <div className="h-20 rounded-xl bg-surface-subtle animate-pulse" />
                    <div className="h-20 rounded-xl bg-surface-subtle animate-pulse" />
                  </div>
                )}

                {/* Generated / Optimised Draft Preview */}
                {!isGenerating && draftPlan && (
                  <div className="border border-line-accent/60 bg-accent-tint rounded-xl p-4 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-ink">
                          {draftPlan.operation === 'optimize'
                            ? draftPlan.engineSource === 'gemini-backend'
                              ? `Gemini AI Budget Optimization (${draftPlan.modelUsed ?? 'Gemini'})`
                              : 'Rule-Based Fallback Optimization'
                            : draftPlan.operation === 'modify-day'
                              ? draftPlan.engineSource === 'gemini-backend'
                                ? `Gemini AI Day Modification (${draftPlan.modelUsed ?? 'Gemini'})`
                                : 'Rule-Based Fallback Modification'
                              : draftPlan.engineSource === 'gemini-backend'
                                ? `Gemini AI Draft (${draftPlan.modelUsed ?? 'Gemini'})`
                                : 'Rule-Based Fallback Draft'}{' '}
                          · {DESTINATIONS[draftPlan.destinationId].name} ({draftPlan.tripDays}d)
                        </p>
                        {draftPlan.fallbackReason && (
                          <p className="text-[11px] font-medium text-status-warning mt-0.5">
                            Fallback active: {draftPlan.fallbackReason}
                          </p>
                        )}
                        <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                          {draftPlan.summaryText}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDraftPlan(null)}
                        aria-label="Discard draft preview"
                        className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Draft Budget Check */}
                    <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-surface border border-line text-xs tabular-nums">
                      <div>
                        <span className="text-ink-muted block text-[11px]">
                          Draft Total
                        </span>
                        <span className="font-mono font-bold text-ink">
                          {formatINR(draftPlan.totalEstimatedTripCost)}
                        </span>
                      </div>
                      <div>
                        <span className="text-ink-muted block text-[11px]">
                          Per Person
                        </span>
                        <span className="font-mono font-bold text-ink">
                          {formatINR(draftPlan.perPersonCost)}
                        </span>
                      </div>
                      <div>
                        <span className="text-ink-muted block text-[11px]">
                          Remaining
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            draftPlan.isOverBudget
                              ? 'text-status-danger'
                              : 'text-accent-ink'
                          }`}
                        >
                          {formatINR(draftPlan.remainingBudget)}
                        </span>
                      </div>
                    </div>

                    {/* Warnings (Budget Overflow / Empty Interests) */}
                    {draftPlan.warnings.length > 0 && (
                      <div className="space-y-1.5">
                        {draftPlan.warnings.map((w, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 rounded-xl bg-status-warning-bg border border-[var(--status-warning-border)] text-[11px] text-ink flex items-start gap-2"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-status-warning shrink-0 mt-0.5" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Preview Stops List */}
                    <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                      {draftPlan.items.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-surface border border-line text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-accent-ink tabular-nums">
                              Day {item.day} · {item.timeSlot}
                            </span>
                            <span className="font-mono font-semibold text-ink tabular-nums">
                              {item.costPerPerson === 0
                                ? 'Free'
                                : formatINR(item.costPerPerson * draftPlan.travellers)}
                            </span>
                          </div>
                          <p className="font-semibold text-ink">
                            {item.name} ·{' '}
                            <span className="font-normal text-ink-muted">
                              {item.category} · {item.durationHours}h
                            </span>
                          </p>
                          {item.recommendationReason && (
                            <p className="text-[11px] text-ink-secondary">
                              {item.recommendationReason}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Action Bar: Apply Full Itinerary, Regenerate, Optimise Budget */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleApplyDraftPlan(draftPlan)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Apply Full Itinerary</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRegenerate}
                        className="px-3 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-hover text-xs font-semibold text-ink whitespace-nowrap transition-colors"
                      >
                        Regenerate
                      </button>
                      {draftPlan.isOverBudget && (
                        <button
                          type="button"
                          onClick={() => void handleOptimiseBudget()}
                          className="px-3 py-2 rounded-xl bg-warm-surface border border-[var(--accent-warm-border)] hover:opacity-90 text-xs font-semibold text-warm whitespace-nowrap transition-colors"
                        >
                          Optimise
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Overflow Warning on Active Itinerary when no draft is open */}
                {!isGenerating && !draftPlan && liveBudget.isOverBudget && (
                  <div className="p-4 rounded-xl bg-status-warning-bg border border-[var(--status-warning-border)] space-y-2.5">
                    <div className="flex items-start gap-2 text-xs text-ink">
                      <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">
                          Trip exceeds budget by {formatINR(Math.abs(liveBudget.remainingBudget))}
                        </p>
                        <p className="text-ink-secondary mt-0.5">
                          Let the optimiser swap paid stops for free curated attractions in{' '}
                          {activeDestination.name}.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleOptimiseBudget()}
                      className="w-full py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors"
                    >
                      Optimise Budget Now
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Interactive AI Chat Interface */}
            {activeAssistantTab === 'chat' && (
              <div className="p-5 flex flex-col space-y-4">
                {/* Chat Messages Thread */}
                <div
                  className="max-h-80 overflow-y-auto space-y-3 pr-1"
                  aria-live="polite"
                  aria-label="AI assistant conversation"
                >
                  {chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-accent text-on-accent font-medium'
                            : msg.errorMessage
                              ? 'bg-status-danger-bg border border-[var(--status-danger-border)] text-status-danger'
                              : 'bg-surface-subtle border border-line text-ink'
                        }`}
                      >
                        {msg.role === 'assistant' && !msg.errorMessage && (
                          <div className="mb-1.5 space-y-0.5">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-accent-ink">
                              {msg.engineSource === 'gemini-backend'
                                ? `Gemini AI Travel Assistant${
                                    msg.modelUsed ? ` · ${msg.modelUsed}` : ''
                                  }`
                                : 'Rule-Based Fallback Assistant'}
                            </p>
                            {msg.fallbackReason && (
                              <p className="text-[10px] font-medium text-status-warning">
                                Fallback active: {msg.fallbackReason}
                              </p>
                            )}
                          </div>
                        )}
                        <p>{msg.content}</p>

                        {/* Explicit Confirmation Card for Proposed Itinerary Modifications */}
                        {msg.proposedAction && (
                          <div className="mt-2.5 p-2.5 rounded-xl bg-surface border border-line-accent/60 space-y-2">
                            <div className="space-y-0.5">
                              <p className="text-[11px] font-bold text-ink">
                                Proposed Change
                                {msg.proposedAction.type === 'modify-day'
                                  ? ` · Day ${msg.proposedAction.affectedDay}`
                                  : ''}
                              </p>
                              <p className="text-[11px] text-ink-secondary">
                                {msg.proposedAction.summary}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={confirmingActionId === msg.id}
                              onClick={() =>
                                void handleConfirmChatAction(msg.id, msg.proposedAction!)
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent text-[11px] font-semibold transition-colors"
                            >
                              {confirmingActionId === msg.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Check className="w-3 h-3" />
                              )}
                              <span>{msg.proposedAction.label}</span>
                            </button>
                          </div>
                        )}

                        {/* Action button if fallback response produced a full plan preview */}
                        {msg.planPreview && (
                          <div className="mt-2.5 pt-2.5 border-t border-divider flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleApplyDraftPlan(msg.planPreview!)}
                              className="px-2.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-on-accent text-[11px] font-semibold"
                            >
                              Apply Full Itinerary
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDraftPlan(msg.planPreview!);
                                setActiveAssistantTab('generator');
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-ink hover:bg-surface-hover text-[11px] font-semibold"
                            >
                              Inspect Plan ({msg.planPreview.items.length} stops)
                            </button>
                          </div>
                        )}

                        {/* Quick-add cards if response suggested food/budget places */}
                        {msg.suggestedPlaces && msg.suggestedPlaces.length > 0 && (
                          <div className="mt-2.5 space-y-2">
                            {msg.suggestedPlaces.map((place) => {
                              const existingStop = itinerary.find(
                                (i) =>
                                  i.placeId === place.id ||
                                  i.name.trim().toLowerCase() === place.name.trim().toLowerCase()
                              );
                              return (
                                <div
                                  key={place.id}
                                  className="p-2.5 rounded-xl bg-surface border border-line flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="font-semibold text-ink truncate">
                                      {place.name}
                                    </p>
                                    <p className="text-[11px] text-ink-muted tabular-nums">
                                      {place.estimatedCostPerPerson === 0
                                        ? 'Free'
                                        : `${formatINR(place.estimatedCostPerPerson)}/person`}{' '}
                                      · {place.durationHours}h · {place.bestTime}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleAddSuggestedPlace(
                                        place,
                                        selectedDay === 'all' ? 1 : selectedDay
                                      )
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-colors ${
                                      existingStop
                                        ? 'bg-surface-subtle border border-line-strong text-ink-secondary'
                                        : 'bg-accent hover:bg-accent-hover text-on-accent'
                                    }`}
                                  >
                                    {existingStop
                                      ? `In Day ${existingStop.day}`
                                      : `+ Day ${selectedDay === 'all' ? 1 : selectedDay}`}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {isChatBusy && (
                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-ink" />
                      <span>Planning smart schedule...</span>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Quick Example Prompt Chips */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-muted">
                    Try a sample command:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_CHAT_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={isChatBusy}
                        onClick={() => void sendChatMessage(prompt)}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-[11px] text-ink text-left transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chat Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendChatMessage(chatInput);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask to plan, swap, or lighten a day..."
                    aria-label="Ask AI Travel Assistant"
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-input-border bg-input-bg text-xs text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                  <button
                    type="submit"
                    disabled={isChatBusy}
                    className="px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            )}

            {/* Engine Status Footer Note */}
            <div className="px-5 py-3 bg-surface-subtle border-t border-line text-[11px] text-ink-muted leading-relaxed">
              Itinerary generation, budget optimization, day modification, and AI Travel Chat use the authenticated server-side Gemini backend with automatic rule-based fallback; itinerary changes always require your confirmation.
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
