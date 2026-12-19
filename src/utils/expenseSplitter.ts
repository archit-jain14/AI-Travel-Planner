import {
  ExpenseCategoryTotal,
  ExpenseSettlementTransfer,
  ExpenseShareAllocation,
  ExpenseSplitCategory,
  ExpenseSplitSummary,
  TravellerBalanceSummary,
  TripExpenseInput,
  TripExpenseRecord,
  TripExpenseState,
} from '../types/trip';

export const EXPENSE_STORAGE_PREFIX = 'ai_travel_planner_expenses_v1';

export const EXPENSE_SPLIT_CATEGORIES: {
  id: ExpenseSplitCategory;
  label: string;
}[] = [
  { id: 'food', label: 'Food & Dining' },
  { id: 'transport', label: 'Transport & Fuel' },
  { id: 'accommodation', label: 'Stay & Hostels' },
  { id: 'activities', label: 'Activities & Entry' },
  { id: 'shopping', label: 'Shopping & Gear' },
  { id: 'misc', label: 'Miscellaneous' },
];

const CATEGORY_LABEL_MAP = new Map<ExpenseSplitCategory, string>(
  EXPENSE_SPLIT_CATEGORIES.map((c) => [c.id, c.label])
);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getExpenseStorageKey(userId: string, tripId: string): string {
  const safeUser = (userId || 'anon').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeTrip = (tripId || 'draft').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${EXPENSE_STORAGE_PREFIX}:${safeUser}:${safeTrip}`;
}

export function paiseToInr(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function inrToPaise(amountInr: number): number {
  return Math.round(amountInr * 100);
}

export function formatExactINR(amountInr: number): string {
  const paise = inrToPaise(amountInr);
  const absPaise = Math.abs(paise);
  const rupees = absPaise / 100;
  const hasFraction = absPaise % 100 !== 0;
  const formatted = rupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });
  return paise < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function buildDefaultTravellerNames(
  travellerCount: number,
  primaryUserName?: string
): string[] {
  const count = Math.max(1, Math.min(20, Math.round(travellerCount || 1)));
  const names: string[] = [];
  const cleanedUser = primaryUserName?.trim();
  const firstMember =
    cleanedUser && cleanedUser.length >= 2 && cleanedUser.length <= 32
      ? cleanedUser.split(/\s+/)[0]
      : 'Traveller 1';

  names.push(firstMember);
  for (let i = 2; i <= count; i += 1) {
    let candidate = `Traveller ${i}`;
    while (names.some((n) => n.toLowerCase() === candidate.toLowerCase())) {
      candidate = `Traveller ${i} (${names.length + 1})`;
    }
    names.push(candidate);
  }
  return names;
}

export function sanitizeParticipantList(participants: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of participants) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned;
}

export function computeEqualShareBreakdown(
  amountInr: number,
  participants: string[]
): ExpenseShareAllocation[] {
  const cleaned = sanitizeParticipantList(participants);
  if (cleaned.length === 0) return [];
  const totalPaise = Math.max(0, inrToPaise(amountInr));
  const n = cleaned.length;
  const basePaise = Math.floor(totalPaise / n);
  const remainderPaise = totalPaise - basePaise * n;

  return cleaned.map((participant, idx) => {
    const sharePaise = basePaise + (idx < remainderPaise ? 1 : 0);
    return {
      participant,
      sharePaise,
      shareInr: paiseToInr(sharePaise),
    };
  });
}

export function validateExpenseInput(
  input: TripExpenseInput
): { ok: true; sanitized: TripExpenseInput } | { ok: false; error: string } {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length < 2) {
    return {
      ok: false,
      error: 'Enter an expense title of at least 2 characters.',
    };
  }
  if (title.length > 100) {
    return {
      ok: false,
      error: 'Expense title must be 100 characters or fewer.',
    };
  }

  if (
    typeof input.amountInr !== 'number' ||
    !Number.isFinite(input.amountInr) ||
    input.amountInr <= 0
  ) {
    return {
      ok: false,
      error: 'Enter a valid expense amount greater than ₹0.',
    };
  }
  if (input.amountInr > 10_000_000) {
    return {
      ok: false,
      error: 'Expense amount cannot exceed ₹1,00,00,000.',
    };
  }

  const date = typeof input.date === 'string' ? input.date.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00`))) {
    return {
      ok: false,
      error: 'Select a valid expense date.',
    };
  }

  if (!CATEGORY_LABEL_MAP.has(input.category)) {
    return {
      ok: false,
      error: 'Select a valid expense category.',
    };
  }

  const paidBy = typeof input.paidBy === 'string' ? input.paidBy.trim() : '';
  if (!paidBy) {
    return {
      ok: false,
      error: 'Select who paid for this expense.',
    };
  }

  const participants = sanitizeParticipantList(
    Array.isArray(input.participants) ? input.participants : []
  );
  if (participants.length === 0) {
    return {
      ok: false,
      error: 'Select at least one participant to split this expense.',
    };
  }

  const notes =
    typeof input.notes === 'string' && input.notes.trim()
      ? input.notes.trim().slice(0, 200)
      : undefined;

  return {
    ok: true,
    sanitized: {
      title,
      amountInr: paiseToInr(inrToPaise(input.amountInr)),
      date,
      category: input.category,
      paidBy,
      participants,
      notes,
    },
  };
}

export function computeExpenseSplitSummary(
  travellers: string[],
  expenses: TripExpenseRecord[]
): ExpenseSplitSummary {
  const roster = sanitizeParticipantList(travellers);
  const memberOrder: string[] = [...roster];
  const canonicalNameByLower = new Map<string, string>(
    roster.map((name) => [name.toLowerCase(), name])
  );

  const ensureMember = (rawName: string): string => {
    const trimmed = rawName.trim();
    const existing = canonicalNameByLower.get(trimmed.toLowerCase());
    if (existing) return existing;
    canonicalNameByLower.set(trimmed.toLowerCase(), trimmed);
    memberOrder.push(trimmed);
    return trimmed;
  };

  const paidByMember = new Map<string, number>();
  const shareByMember = new Map<string, number>();
  const categoryStats = new Map<
    ExpenseSplitCategory,
    { amountPaise: number; count: number }
  >();

  let totalExpensesPaise = 0;

  for (const exp of expenses) {
    if (
      typeof exp.amountInr !== 'number' ||
      !Number.isFinite(exp.amountInr) ||
      exp.amountInr <= 0
    ) {
      continue;
    }

    const amountPaise = inrToPaise(exp.amountInr);
    totalExpensesPaise += amountPaise;

    const payer = ensureMember(exp.paidBy);
    paidByMember.set(payer, (paidByMember.get(payer) ?? 0) + amountPaise);

    const participants = sanitizeParticipantList(exp.participants).map(ensureMember);
    const effectiveParticipants = participants.length > 0 ? participants : [payer];
    const shares = computeEqualShareBreakdown(
      paiseToInr(amountPaise),
      effectiveParticipants
    );
    for (const alloc of shares) {
      shareByMember.set(
        alloc.participant,
        (shareByMember.get(alloc.participant) ?? 0) + alloc.sharePaise
      );
    }

    const catKey = CATEGORY_LABEL_MAP.has(exp.category) ? exp.category : 'misc';
    const prevCat = categoryStats.get(catKey) ?? { amountPaise: 0, count: 0 };
    categoryStats.set(catKey, {
      amountPaise: prevCat.amountPaise + amountPaise,
      count: prevCat.count + 1,
    });
  }

  const travellerBalances: TravellerBalanceSummary[] = memberOrder.map((name) => {
    const totalPaidPaise = paidByMember.get(name) ?? 0;
    const totalSharePaise = shareByMember.get(name) ?? 0;
    const netBalancePaise = totalPaidPaise - totalSharePaise;
    return {
      name,
      totalPaidPaise,
      totalPaidInr: paiseToInr(totalPaidPaise),
      totalSharePaise,
      totalShareInr: paiseToInr(totalSharePaise),
      netBalancePaise,
      netBalanceInr: paiseToInr(netBalancePaise),
    };
  });

  const netSumPaise = travellerBalances.reduce((sum, b) => sum + b.netBalancePaise, 0);

  // Greedy minimum-transfer settlement matching debtors to creditors
  const debtors = travellerBalances
    .filter((b) => b.netBalancePaise < 0)
    .map((b) => ({ name: b.name, remainingPaise: -b.netBalancePaise }))
    .sort((a, b) => b.remainingPaise - a.remainingPaise);

  const creditors = travellerBalances
    .filter((b) => b.netBalancePaise > 0)
    .map((b) => ({ name: b.name, remainingPaise: b.netBalancePaise }))
    .sort((a, b) => b.remainingPaise - a.remainingPaise);

  const settlements: ExpenseSettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transferPaise = Math.min(debtor.remainingPaise, creditor.remainingPaise);
    if (transferPaise > 0) {
      settlements.push({
        from: debtor.name,
        to: creditor.name,
        amountPaise: transferPaise,
        amountInr: paiseToInr(transferPaise),
      });
    }
    debtor.remainingPaise -= transferPaise;
    creditor.remainingPaise -= transferPaise;
    if (debtor.remainingPaise === 0) i += 1;
    if (creditor.remainingPaise === 0) j += 1;
  }

  const categoryTotals: ExpenseCategoryTotal[] = EXPENSE_SPLIT_CATEGORIES.map((cat) => {
    const entry = categoryStats.get(cat.id) ?? { amountPaise: 0, count: 0 };
    return {
      category: cat.id,
      label: cat.label,
      amountPaise: entry.amountPaise,
      amountInr: paiseToInr(entry.amountPaise),
      count: entry.count,
      percentage:
        totalExpensesPaise > 0
          ? Math.round((entry.amountPaise / totalExpensesPaise) * 100)
          : 0,
    };
  })
    .filter((c) => c.count > 0)
    .sort((a, b) => b.amountPaise - a.amountPaise);

  return {
    totalExpensesPaise,
    totalExpensesInr: paiseToInr(totalExpensesPaise),
    expenseCount: expenses.length,
    categoryTotals,
    travellerBalances,
    settlements,
    exactBalanceZero: netSumPaise === 0,
  };
}

function isValidStoredExpense(raw: unknown): raw is TripExpenseRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== 'string' || !rec.id.trim()) return false;
  if (typeof rec.title !== 'string' || rec.title.trim().length < 2) return false;
  if (
    typeof rec.amountInr !== 'number' ||
    !Number.isFinite(rec.amountInr) ||
    rec.amountInr <= 0
  ) {
    return false;
  }
  if (typeof rec.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) {
    return false;
  }
  if (
    typeof rec.category !== 'string' ||
    !CATEGORY_LABEL_MAP.has(rec.category as ExpenseSplitCategory)
  ) {
    return false;
  }
  if (typeof rec.paidBy !== 'string' || !rec.paidBy.trim()) return false;
  if (!Array.isArray(rec.participants) || rec.participants.length === 0) return false;
  const validParticipants = sanitizeParticipantList(
    rec.participants.filter((p): p is string => typeof p === 'string')
  );
  return validParticipants.length > 0;
}

export function loadTripExpenseState(
  userId: string,
  tripId: string,
  travellerCount: number,
  primaryUserName?: string,
  storageOverride?: StorageLike | null
): TripExpenseState {
  const defaultTravellers = buildDefaultTravellerNames(travellerCount, primaryUserName);
  const storage = storageOverride !== undefined ? storageOverride : getDefaultStorage();
  if (!storage || !userId || !tripId) {
    return {
      travellers: defaultTravellers,
      expenses: [],
    };
  }

  const key = getExpenseStorageKey(userId, tripId);
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return {
      travellers: defaultTravellers,
      expenses: [],
    };
  }

  if (!raw) {
    return {
      travellers: defaultTravellers,
      expenses: [],
    };
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        travellers: defaultTravellers,
        expenses: [],
        corruptedRecovered: true,
      };
    }

    const obj = parsed as Record<string, unknown>;
    const rawTravellers = Array.isArray(obj.travellers)
      ? sanitizeParticipantList(
          obj.travellers.filter((t): t is string => typeof t === 'string')
        )
      : [];

    const travellers =
      rawTravellers.length > 0
        ? rawTravellers
        : defaultTravellers;

    // If trip traveller count increased, pad missing slots safely
    while (travellers.length < Math.max(1, travellerCount)) {
      const nextIndex = travellers.length + 1;
      let candidate = `Traveller ${nextIndex}`;
      while (travellers.some((t) => t.toLowerCase() === candidate.toLowerCase())) {
        candidate = `Traveller ${nextIndex}-${travellers.length + 1}`;
      }
      travellers.push(candidate);
    }

    const rawExpenses = Array.isArray(obj.expenses) ? obj.expenses : null;
    if (!rawExpenses) {
      return {
        travellers,
        expenses: [],
        corruptedRecovered: true,
      };
    }

    const validExpenses: TripExpenseRecord[] = [];
    let droppedCorruptEntries = false;

    for (const item of rawExpenses) {
      if (isValidStoredExpense(item)) {
        validExpenses.push({
          ...item,
          title: item.title.trim(),
          amountInr: paiseToInr(inrToPaise(item.amountInr)),
          paidBy: item.paidBy.trim(),
          participants: sanitizeParticipantList(item.participants),
          notes:
            typeof item.notes === 'string' && item.notes.trim()
              ? item.notes.trim()
              : undefined,
        });
      } else {
        droppedCorruptEntries = true;
      }
    }

    return {
      travellers,
      expenses: validExpenses,
      ...(droppedCorruptEntries ? { corruptedRecovered: true } : {}),
    };
  } catch {
    return {
      travellers: defaultTravellers,
      expenses: [],
      corruptedRecovered: true,
    };
  }
}

export function saveTripExpenseState(
  userId: string,
  tripId: string,
  state: TripExpenseState,
  storageOverride?: StorageLike | null
): { ok: true } | { ok: false; error: string } {
  const storage = storageOverride !== undefined ? storageOverride : getDefaultStorage();
  if (!storage) {
    return {
      ok: false,
      error: 'Browser local storage is unavailable in this environment.',
    };
  }
  if (!userId || !tripId) {
    return {
      ok: false,
      error: 'Missing user or trip identifier for local expense storage.',
    };
  }

  try {
    const payload: TripExpenseState = {
      travellers: sanitizeParticipantList(state.travellers),
      expenses: state.expenses,
    };
    storage.setItem(getExpenseStorageKey(userId, tripId), JSON.stringify(payload));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Unable to save expenses locally (browser storage quota or privacy restriction).',
    };
  }
}

export function addTripExpense(
  userId: string,
  tripId: string,
  currentState: TripExpenseState,
  input: TripExpenseInput,
  storageOverride?: StorageLike | null
): { ok: true; state: TripExpenseState; record: TripExpenseRecord } | { ok: false; error: string; state: TripExpenseState } {
  const validation = validateExpenseInput(input);
  if (!validation.ok) {
    return { ok: false, error: validation.error, state: currentState };
  }

  const nowISO = new Date().toISOString();
  const record: TripExpenseRecord = {
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...validation.sanitized,
    createdAt: nowISO,
    updatedAt: nowISO,
  };

  const nextTravellers = sanitizeParticipantList([
    ...currentState.travellers,
    record.paidBy,
    ...record.participants,
  ]);

  const nextState: TripExpenseState = {
    travellers: nextTravellers,
    expenses: [record, ...currentState.expenses],
  };

  const saved = saveTripExpenseState(userId, tripId, nextState, storageOverride);
  if (!saved.ok) {
    return { ok: false, error: saved.error, state: currentState };
  }

  return { ok: true, state: nextState, record };
}

export function updateTripExpense(
  userId: string,
  tripId: string,
  currentState: TripExpenseState,
  expenseId: string,
  input: TripExpenseInput,
  storageOverride?: StorageLike | null
): { ok: true; state: TripExpenseState; record: TripExpenseRecord } | { ok: false; error: string; state: TripExpenseState } {
  const target = currentState.expenses.find((e) => e.id === expenseId);
  if (!target) {
    return {
      ok: false,
      error: 'Expense record could not be found.',
      state: currentState,
    };
  }

  const validation = validateExpenseInput(input);
  if (!validation.ok) {
    return { ok: false, error: validation.error, state: currentState };
  }

  const updatedRecord: TripExpenseRecord = {
    ...target,
    ...validation.sanitized,
    updatedAt: new Date().toISOString(),
  };

  const nextTravellers = sanitizeParticipantList([
    ...currentState.travellers,
    updatedRecord.paidBy,
    ...updatedRecord.participants,
  ]);

  const nextState: TripExpenseState = {
    travellers: nextTravellers,
    expenses: currentState.expenses.map((e) =>
      e.id === expenseId ? updatedRecord : e
    ),
  };

  const saved = saveTripExpenseState(userId, tripId, nextState, storageOverride);
  if (!saved.ok) {
    return { ok: false, error: saved.error, state: currentState };
  }

  return { ok: true, state: nextState, record: updatedRecord };
}

export function deleteTripExpense(
  userId: string,
  tripId: string,
  currentState: TripExpenseState,
  expenseId: string,
  storageOverride?: StorageLike | null
): { ok: true; state: TripExpenseState } | { ok: false; error: string; state: TripExpenseState } {
  const exists = currentState.expenses.some((e) => e.id === expenseId);
  if (!exists) {
    return {
      ok: false,
      error: 'Expense record was already removed.',
      state: currentState,
    };
  }

  const nextState: TripExpenseState = {
    travellers: currentState.travellers,
    expenses: currentState.expenses.filter((e) => e.id !== expenseId),
  };

  const saved = saveTripExpenseState(userId, tripId, nextState, storageOverride);
  if (!saved.ok) {
    return { ok: false, error: saved.error, state: currentState };
  }

  return { ok: true, state: nextState };
}

export function updateTripTravellerNames(
  userId: string,
  tripId: string,
  currentState: TripExpenseState,
  oldName: string,
  newName: string,
  storageOverride?: StorageLike | null
): { ok: true; state: TripExpenseState } | { ok: false; error: string; state: TripExpenseState } {
  const trimmedNew = newName.trim();
  if (trimmedNew.length < 2 || trimmedNew.length > 32) {
    return {
      ok: false,
      error: 'Traveller name must be between 2 and 32 characters.',
      state: currentState,
    };
  }

  const conflict = currentState.travellers.some(
    (t) =>
      t.toLowerCase() === trimmedNew.toLowerCase() &&
      t.toLowerCase() !== oldName.toLowerCase()
  );
  if (conflict) {
    return {
      ok: false,
      error: `"${trimmedNew}" already exists in this trip's traveller list.`,
      state: currentState,
    };
  }

  const nextTravellers = currentState.travellers.map((t) =>
    t === oldName ? trimmedNew : t
  );
  const nextExpenses = currentState.expenses.map((exp) => ({
    ...exp,
    paidBy: exp.paidBy === oldName ? trimmedNew : exp.paidBy,
    participants: exp.participants.map((p) => (p === oldName ? trimmedNew : p)),
  }));

  const nextState: TripExpenseState = {
    travellers: nextTravellers,
    expenses: nextExpenses,
  };

  const saved = saveTripExpenseState(userId, tripId, nextState, storageOverride);
  if (!saved.ok) {
    return { ok: false, error: saved.error, state: currentState };
  }

  return { ok: true, state: nextState };
}
