import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  HardDrive,
  Plus,
  Receipt,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ExpenseSplitCategory,
  TripConfig,
  TripExpenseRecord,
  TripExpenseState,
} from '../types/trip';
import { formatDateShort, offsetLocalDateISO } from '../utils/budget';
import {
  EXPENSE_SPLIT_CATEGORIES,
  addTripExpense,
  computeEqualShareBreakdown,
  computeExpenseSplitSummary,
  deleteTripExpense,
  formatExactINR,
  loadTripExpenseState,
  updateTripExpense,
  updateTripTravellerNames,
} from '../utils/expenseSplitter';

interface ExpenseSplitterPanelProps {
  userId: string;
  userName?: string;
  trip: TripConfig;
}

export function ExpenseSplitterPanel({
  userId,
  userName,
  trip,
}: ExpenseSplitterPanelProps) {
  const [expenseState, setExpenseState] = useState<TripExpenseState>(() =>
    loadTripExpenseState(userId, trip.id, trip.travellers, userName)
  );

  // Reload whenever authenticated user, active trip, or traveller count changes
  useEffect(() => {
    setExpenseState(
      loadTripExpenseState(userId, trip.id, trip.travellers, userName)
    );
    setEditingId(null);
    setFormError(null);
  }, [userId, trip.id, trip.travellers, userName]);

  const defaultExpenseDate =
    trip.departureDate && /^\d{4}-\d{2}-\d{2}$/.test(trip.departureDate)
      ? trip.departureDate
      : offsetLocalDateISO(0);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(defaultExpenseDate);
  const [category, setCategory] = useState<ExpenseSplitCategory>('food');
  const [paidBy, setPaidBy] = useState<string>(
    expenseState.travellers[0] ?? 'Traveller 1'
  );
  const [participants, setParticipants] = useState<string[]>(
    expenseState.travellers
  );
  const [notes, setNotes] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [renamingTraveller, setRenamingTraveller] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Keep form payer/participants synced when state resets for a different trip
  useEffect(() => {
    if (!editingId) {
      setDate(defaultExpenseDate);
      setPaidBy((curr) =>
        expenseState.travellers.includes(curr)
          ? curr
          : expenseState.travellers[0] ?? 'Traveller 1'
      );
      setParticipants((curr) => {
        const valid = curr.filter((p) => expenseState.travellers.includes(p));
        return valid.length > 0 ? valid : expenseState.travellers;
      });
    }
  }, [expenseState.travellers, defaultExpenseDate, editingId]);

  const splitSummary = useMemo(
    () =>
      computeExpenseSplitSummary(
        expenseState.travellers,
        expenseState.expenses
      ),
    [expenseState.travellers, expenseState.expenses]
  );

  const parsedAmount = Number(amountText);
  const liveSplitPreview = useMemo(() => {
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || participants.length === 0) {
      return [];
    }
    return computeEqualShareBreakdown(parsedAmount, participants);
  }, [parsedAmount, participants]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setAmountText('');
    setDate(defaultExpenseDate);
    setCategory('food');
    setPaidBy(expenseState.travellers[0] ?? 'Traveller 1');
    setParticipants(expenseState.travellers);
    setNotes('');
    setFormError(null);
  };

  const handleToggleParticipant = (name: string) => {
    setParticipants((prev) =>
      prev.includes(name) ? prev.filter((p) => p !== name) : [...prev, name]
    );
  };

  const handleStartEdit = (record: TripExpenseRecord) => {
    setEditingId(record.id);
    setTitle(record.title);
    setAmountText(String(record.amountInr));
    setDate(record.date);
    setCategory(record.category);
    setPaidBy(record.paidBy);
    setParticipants(record.participants);
    setNotes(record.notes ?? '');
    setFormError(null);
    setFeedback(null);
  };

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    const amountInr = Number(amountText);
    const input = {
      title,
      amountInr,
      date,
      category,
      paidBy,
      participants,
      notes,
    };

    if (editingId) {
      const res = updateTripExpense(
        userId,
        trip.id,
        expenseState,
        editingId,
        input
      );
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      setExpenseState(res.state);
      resetForm();
      setFeedback({
        type: 'success',
        message: `Updated "${res.record.title}" (${formatExactINR(res.record.amountInr)}).`,
      });
      return;
    }

    const res = addTripExpense(userId, trip.id, expenseState, input);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    setExpenseState(res.state);
    resetForm();
    setFeedback({
      type: 'success',
      message: `Added "${res.record.title}" (${formatExactINR(res.record.amountInr)}) split across ${res.record.participants.length} ${
        res.record.participants.length === 1 ? 'person' : 'people'
      }.`,
    });
  };

  const handleDeleteExpense = (record: TripExpenseRecord) => {
    const res = deleteTripExpense(userId, trip.id, expenseState, record.id);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setExpenseState(res.state);
    if (editingId === record.id) {
      resetForm();
    }
    setFeedback({
      type: 'success',
      message: `Deleted "${record.title}". Balances recalculated.`,
    });
  };

  const handleCommitRename = (oldName: string) => {
    const res = updateTripTravellerNames(
      userId,
      trip.id,
      expenseState,
      oldName,
      renameDraft
    );
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    const nextName = renameDraft.trim();
    setExpenseState(res.state);
    setPaidBy((curr) => (curr === oldName ? nextName : curr));
    setParticipants((curr) => curr.map((p) => (p === oldName ? nextName : p)));
    setRenamingTraveller(null);
    setRenameDraft('');
    setFeedback({
      type: 'success',
      message: `Renamed "${oldName}" to "${nextName}" across local trip expenses.`,
    });
  };

  return (
    <section
      aria-labelledby="expense-splitter-heading"
      className="bg-surface border border-line rounded-2xl p-6 space-y-6 shadow-[var(--shadow-card)]"
    >
      {/* Header & Local Storage Notice */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-divider">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-ink">
            <Receipt className="w-3.5 h-3.5" />
            <span>Actual Trip Expense Tracker · Equal Split in INR</span>
          </div>
          <h2
            id="expense-splitter-heading"
            className="mt-1 font-display text-xl font-bold text-ink"
          >
            Group Expense Splitter
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-ink-secondary max-w-2xl">
            Log shared bills during your trip, split equally among selected travellers with zero rounding drift, and see exact who-owes-whom settlements.
          </p>
        </div>

        <div className="inline-flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink-secondary max-w-sm shrink-0">
          <HardDrive className="w-4 h-4 text-accent-ink shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-ink">
              Stored locally in your browser
            </p>
            <p className="text-[11px] leading-relaxed mt-0.5">
              Expenses stay private to this browser, account, and trip. They do not automatically sync across devices or other travellers&apos; accounts.
            </p>
          </div>
        </div>
      </div>

      {/* Corrupted local storage recovery notice */}
      {expenseState.corruptedRecovered && (
        <div
          role="status"
          className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-status-warning-bg border border-[var(--status-warning-border)] text-xs text-ink"
        >
          <AlertCircle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
          <span>
            Corrupted local expense data for this trip was safely ignored so your trip workspace remains usable.
          </span>
        </div>
      )}

      {/* Action feedback banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs sm:text-sm ${
            feedback.type === 'error'
              ? 'bg-status-danger-bg border-[var(--status-danger-border)] text-status-danger'
              : 'bg-accent-tint border-line-accent/70 text-ink'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-status-danger shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-accent-ink shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-ink-secondary hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Editable Traveller Names Bar */}
      <div className="p-4 rounded-xl bg-surface-subtle border border-line space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Users className="w-3.5 h-3.5 text-accent-ink" />
            <span>Trip Travellers ({expenseState.travellers.length})</span>
          </div>
          <span className="text-[11px] text-ink-muted">
            Click any name to customize
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {expenseState.travellers.map((member) =>
            renamingTraveller === member ? (
              <div
                key={member}
                className="inline-flex items-center gap-1.5 bg-surface border border-line-accent rounded-lg px-2 py-1"
              >
                <input
                  type="text"
                  aria-label={`Rename ${member}`}
                  value={renameDraft}
                  maxLength={32}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCommitRename(member);
                    } else if (e.key === 'Escape') {
                      setRenamingTraveller(null);
                    }
                  }}
                  className="w-28 bg-transparent text-xs font-medium text-ink focus:outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => handleCommitRename(member)}
                  aria-label="Save traveller name"
                  className="p-1 text-accent-ink hover:opacity-80"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingTraveller(null)}
                  aria-label="Cancel rename"
                  className="p-1 text-ink-muted hover:opacity-80"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                key={member}
                type="button"
                onClick={() => {
                  setRenamingTraveller(member);
                  setRenameDraft(member);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line-strong hover:border-line-accent text-xs font-medium text-ink transition-colors"
              >
                <span>{member}</span>
                <Edit3 className="w-3 h-3 text-ink-muted" />
              </button>
            )
          )}
        </div>
      </div>

      {/* Main Split Grid: Add/Edit Expense Form (5 cols) + Balances & Ledger (7 cols) */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Add / Edit Expense Form */}
        <form
          onSubmit={handleSubmitExpense}
          noValidate
          className="lg:col-span-5 bg-surface-subtle/70 border border-line rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-ink">
              {editingId ? 'Edit Expense' : 'Add Shared Expense'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-ink-secondary hover:underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-status-danger-bg border border-[var(--status-danger-border)] text-xs text-status-danger"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="exp-title"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Expense Title
            </label>
            <input
              id="exp-title"
              type="text"
              placeholder="e.g., Bapu Bazaar Dinner"
              value={title}
              maxLength={100}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
            />
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="exp-amount"
                className="block text-xs font-medium text-ink-secondary mb-1.5"
              >
                Amount (INR)
              </label>
              <input
                id="exp-amount"
                type="number"
                min="0.01"
                step="any"
                placeholder="1200"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm font-mono tabular-nums text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
              />
            </div>

            <div>
              <label
                htmlFor="exp-date"
                className="block text-xs font-medium text-ink-secondary mb-1.5"
              >
                Date
              </label>
              <input
                id="exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm text-ink focus:outline-none focus:ring-2 focus:ring-focus"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="exp-category"
                className="block text-xs font-medium text-ink-secondary mb-1.5"
              >
                Category
              </label>
              <select
                id="exp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseSplitCategory)}
                className="w-full px-3 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm text-ink focus:outline-none focus:ring-2 focus:ring-focus"
              >
                {EXPENSE_SPLIT_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="exp-paidby"
                className="block text-xs font-medium text-ink-secondary mb-1.5"
              >
                Paid By
              </label>
              <select
                id="exp-paidby"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-input-border bg-input-bg text-sm text-ink focus:outline-none focus:ring-2 focus:ring-focus"
              >
                {expenseState.travellers.map((member) => (
                  <option key={member} value={member}>
                    {member}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Participants checkboxes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink-secondary">
                Split Equally Among ({participants.length} selected)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setParticipants(expenseState.travellers)}
                  className="text-[11px] font-semibold text-accent-ink hover:underline"
                >
                  Select All
                </button>
                <span aria-hidden="true" className="text-ink-muted">·</span>
                <button
                  type="button"
                  onClick={() => setParticipants([])}
                  className="text-[11px] font-medium text-ink-muted hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {expenseState.travellers.map((member) => {
                const checked = participants.includes(member);
                return (
                  <label
                    key={member}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors min-h-[40px] ${
                      checked
                        ? 'bg-accent-tint border-line-accent text-ink'
                        : 'bg-surface border-line-strong text-ink-secondary'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleParticipant(member)}
                      className="accent-[var(--accent-primary)] w-3.5 h-3.5"
                    />
                    <span>{member}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {liveSplitPreview.length > 0 && (
            <div className="p-3 rounded-xl bg-surface border border-line text-xs space-y-1">
              <p className="font-semibold text-ink">
                Equal Share Preview (Exact Sum)
              </p>
              <p className="text-ink-secondary font-mono tabular-nums">
                {liveSplitPreview.map((s, idx) => (
                  <span key={s.participant}>
                    {idx > 0 ? ' · ' : ''}
                    {s.participant}: {formatExactINR(s.shareInr)}
                  </span>
                ))}
              </p>
            </div>
          )}

          <div>
            <label
              htmlFor="exp-notes"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Notes (Optional)
            </label>
            <input
              id="exp-notes"
              type="text"
              placeholder="UPI ref or bill details"
              value={notes}
              maxLength={200}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-input-border bg-input-bg text-xs text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{editingId ? 'Save Expense Changes' : 'Add Expense'}</span>
          </button>
        </form>

        {/* Balances, Settlements, Category Breakdown & Expense History */}
        <div className="lg:col-span-7 space-y-6">
          {/* Summary KPI Row */}
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-surface-subtle border border-line">
              <p className="text-xs font-medium text-ink-muted">
                Total Logged Expenses
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-ink tabular-nums">
                {formatExactINR(splitSummary.totalExpensesInr)}
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5 tabular-nums">
                {splitSummary.expenseCount}{' '}
                {splitSummary.expenseCount === 1 ? 'expense' : 'expenses'} recorded
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-line">
              <p className="text-xs font-medium text-ink-muted">
                Pending Settlements
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-accent-ink tabular-nums">
                {splitSummary.settlements.length}
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                {splitSummary.settlements.length === 0
                  ? 'Everyone is settled'
                  : 'Transfers to settle up'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-subtle border border-line">
              <p className="text-xs font-medium text-ink-muted">
                Categories Used
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-ink tabular-nums">
                {splitSummary.categoryTotals.length}
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Zero-drift paise rounding
              </p>
            </div>
          </div>

          {splitSummary.expenseCount === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-line-strong text-center space-y-2">
              <Receipt className="w-7 h-7 text-accent-ink mx-auto" />
              <p className="font-display text-base font-bold text-ink">
                No expenses logged for this trip yet
              </p>
              <p className="text-xs text-ink-secondary max-w-md mx-auto leading-relaxed">
                Add meals, tickets, cabs, or hostel bookings using the form. Each traveller&apos;s contribution, fair share, and settlement balance updates automatically.
              </p>
            </div>
          ) : (
            <>
              {/* Traveller Balances Table */}
              <div className="border border-line rounded-2xl overflow-hidden">
                <div className="px-4 py-3 bg-surface-subtle border-b border-line flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    Traveller Contributions &amp; Net Balances
                  </h3>
                  <span className="text-[11px] text-ink-muted">
                    Positive = receives · Negative = owes
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs text-ink-muted">
                        <th className="py-2.5 px-4 text-left font-medium">Traveller</th>
                        <th className="py-2.5 px-3 text-right font-medium">Paid</th>
                        <th className="py-2.5 px-3 text-right font-medium">Share</th>
                        <th className="py-2.5 px-4 text-right font-medium">Net Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-divider">
                      {splitSummary.travellerBalances.map((row) => {
                        const receives = row.netBalancePaise > 0;
                        const owes = row.netBalancePaise < 0;
                        return (
                          <tr key={row.name}>
                            <td className="py-2.5 px-4 font-semibold text-ink">
                              {row.name}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                              {formatExactINR(row.totalPaidInr)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                              {formatExactINR(row.totalShareInr)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                              {receives ? (
                                <span className="text-status-success">
                                  Gets {formatExactINR(row.netBalanceInr)}
                                </span>
                              ) : owes ? (
                                <span className="text-status-warning">
                                  Owes {formatExactINR(Math.abs(row.netBalanceInr))}
                                </span>
                              ) : (
                                <span className="text-ink-muted">
                                  Settled
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Who Owes Whom Settlements & Category Breakdown */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-line space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                    Suggested Settlements
                  </h3>
                  {splitSummary.settlements.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      All logged expenses are evenly balanced.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {splitSummary.settlements.map((s) => (
                        <li
                          key={`${s.from}->${s.to}`}
                          className="flex items-center justify-between gap-2 text-xs p-2.5 rounded-xl bg-surface-subtle"
                        >
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink min-w-0">
                            <span className="truncate">{s.from}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-accent-ink shrink-0" />
                            <span className="truncate">{s.to}</span>
                          </span>
                          <span className="font-mono font-bold tabular-nums text-accent-ink shrink-0">
                            {formatExactINR(s.amountInr)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-2xl border border-line space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                    Category Breakdown
                  </h3>
                  <ul className="space-y-2">
                    {splitSummary.categoryTotals.map((cat) => (
                      <li key={cat.category} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-ink">
                            {cat.label} ({cat.count})
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-ink">
                            {formatExactINR(cat.amountInr)} ({cat.percentage}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-subtle overflow-hidden">
                          <div
                            className="h-full rounded-full bg-accent"
                            style={{ width: `${Math.max(4, cat.percentage)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Expense List */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                  Logged Expense History
                </h3>
                <ul className="divide-y divide-divider border border-line rounded-2xl overflow-hidden">
                  {expenseState.expenses.map((exp) => {
                    const catLabel =
                      EXPENSE_SPLIT_CATEGORIES.find((c) => c.id === exp.category)
                        ?.label ?? exp.category;
                    return (
                      <li
                        key={exp.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-sm text-ink truncate">
                              {exp.title}
                            </p>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-surface-subtle text-ink-secondary">
                              {catLabel}
                            </span>
                          </div>
                          <p className="text-xs text-ink-secondary">
                            Paid by <strong className="text-ink">{exp.paidBy}</strong> ·{' '}
                            {formatDateShort(exp.date)} · Split among{' '}
                            {exp.participants.join(', ')}
                          </p>
                          {exp.notes && (
                            <p className="text-xs text-ink-muted">
                              Note: {exp.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                          <span className="font-mono text-sm font-bold tabular-nums text-ink mr-2">
                            {formatExactINR(exp.amountInr)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(exp)}
                            aria-label={`Edit expense ${exp.title}`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-line-strong hover:bg-surface-hover text-ink-secondary hover:text-ink transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp)}
                            aria-label={`Delete expense ${exp.title}`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-line-strong hover:bg-status-danger-bg hover:border-[var(--status-danger-border)] hover:text-status-danger text-ink-secondary transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
