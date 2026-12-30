import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addDismissedHousingReconciliationId,
  filterActiveHousingReconciliation,
  formatDate,
  formatMoney,
  parseDismissedHousingReconciliationJson,
  parseMoney,
  serializeDismissedHousingReconciliationJson,
  toLocalDateString,
  type Account,
  type Category,
  type FinancialCalendarEvent,
  type HousingReconciliationCandidate,
  type RecurringFrequency,
} from '@tallyo/core';
import { toHousingAgreementWriteInput, useSettings, type TallyoClientBridge } from '@tallyo/ui';
import { formatUiError } from './ui/format-error.js';

/** Modal composer for exact-balanced split transactions across multiple categories (Phase 3/4 parity). */
export function SplitTransactionModal(props: {
  open: boolean;
  bridge: TallyoClientBridge;
  accounts: readonly Account[];
  categories: readonly Category[];
  onClose: () => void;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const qc = useQueryClient();
  const [accountId, setAccountId] = useState(props.accounts[0]?.id ?? '');
  const [merchant, setMerchant] = useState('');
  const [occurredOn, setOccurredOn] = useState(
    toLocalDateString(Date.now(), -new Date().getTimezoneOffset()),
  );
  const [totalRupees, setTotalRupees] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<
    Array<{ categoryId: string; amountRupees: string; note: string }>
  >([
    { categoryId: '', amountRupees: '', note: '' },
    { categoryId: '', amountRupees: '', note: '' },
  ]);

  if (!props.open) return null;

  const safeParseMinor = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = parseMoney(trimmed);
      return Number.isFinite(parsed) ? Math.abs(parsed) : null;
    } catch {
      return null;
    }
  };

  const targetAccountId = accountId || props.accounts[0]?.id || '';
  const parsedTotalMinor = safeParseMinor(totalRupees);
  const totalAbsMinor = parsedTotalMinor ?? 0;
  const hasInvalidTotal = totalRupees.trim().length > 0 && parsedTotalMinor === null;
  const lineAmounts = lines.map((line) => ({
    hasText: line.amountRupees.trim().length > 0,
    minor: safeParseMinor(line.amountRupees),
  }));
  const hasInvalidLine = lineAmounts.some((item) => item.hasText && item.minor === null);
  const allocatedAbsMinor = lineAmounts.reduce((sum, item) => sum + (item.minor ?? 0), 0);
  const remainingAbsMinor = totalAbsMinor - allocatedAbsMinor; // >0 under, 0 balanced, <0 OVER total
  const isOverAllocated = totalAbsMinor > 0 && remainingAbsMinor < 0;
  const isBalanced =
    !hasInvalidTotal &&
    !hasInvalidLine &&
    totalAbsMinor > 0 &&
    remainingAbsMinor === 0 &&
    lineAmounts.every((item) => (item.minor ?? 0) > 0);
  const allocPct =
    totalAbsMinor > 0 ? Math.min(100, Math.round((allocatedAbsMinor / totalAbsMinor) * 100)) : 0;

  const totalMinor = -totalAbsMinor;

  const fillRemaining = () => {
    if (remainingAbsMinor <= 0) return;
    const emptyIdx = lines.findIndex((line) => !line.amountRupees.trim());
    const formatted = (remainingAbsMinor / 100).toFixed(2);
    if (emptyIdx >= 0) {
      setLines((prev) =>
        prev.map((row, i) => (i === emptyIdx ? { ...row, amountRupees: formatted } : row)),
      );
      return;
    }
    setLines((prev) => [...prev, { categoryId: '', amountRupees: formatted, note: '' }]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!props.bridge.splits) {
      props.onError(new Error('Split transactions require an updated local bridge.'));
      return;
    }
    if (hasInvalidTotal || hasInvalidLine) {
      props.onError(new Error('Enter valid numeric amounts for the total and every split line.'));
      return;
    }
    if (totalAbsMinor <= 0) {
      props.onError(new Error('Total outflow must be greater than zero.'));
      return;
    }
    if (remainingAbsMinor < 0) {
      props.onError(
        new Error(
          `Split lines exceed the total by ${formatMoney(Math.abs(remainingAbsMinor))}. Reduce a line amount or raise the total.`,
        ),
      );
      return;
    }
    if (remainingAbsMinor > 0) {
      props.onError(
        new Error(
          `${formatMoney(remainingAbsMinor)} is still unallocated. Split lines must equal the total exactly.`,
        ),
      );
      return;
    }
    if (!isBalanced) {
      props.onError(new Error('Every split line must have an amount greater than zero.'));
      return;
    }
    try {
      await props.bridge.splits.create({
        accountId: targetAccountId,
        totalMinor,
        occurredOn,
        merchant: merchant.trim() || null,
        note: note.trim() || null,
        lines: lines.map((line, i) => ({
          categoryId: line.categoryId || null,
          amountMinor: -(lineAmounts[i]?.minor ?? 0),
          note: line.note.trim() || null,
        })),
      });
      await qc.invalidateQueries();
      props.onStatus('Split transaction created across categories.');
      props.onClose();
    } catch (err) {
      props.onError(err);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Create Split Transaction"
    >
      <form
        onSubmit={submit}
        className="card max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink">Split Transaction</h3>
            <p className="text-xs text-ink-muted">
              Allocates one receipt or transfer payment across multiple categories without
              double-counting.
            </p>
          </div>
          <button type="button" onClick={props.onClose} className="btn btn-secondary text-xs">
            Close
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-ink-muted">
            Account
            <select
              value={targetAccountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="input mt-1 text-sm"
            >
              {props.accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-ink-muted">
            Date
            <input
              type="date"
              value={occurredOn}
              onChange={(e) => setOccurredOn(e.target.value)}
              className="input mt-1 text-sm"
              required
            />
          </label>
          <label className="text-xs text-ink-muted">
            Merchant / Payee
            <input
              type="text"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="e.g. Noida Boys PG / Multiplex"
              className="input mt-1 text-sm"
            />
          </label>
          <label className="text-xs text-ink-muted">
            Total Outflow (₹)
            <input
              type="text"
              value={totalRupees}
              onChange={(e) => setTotalRupees(e.target.value)}
              placeholder="12000.00"
              className="input mt-1 text-sm"
              required
            />
          </label>
        </div>

        <label className="block text-xs text-ink-muted">
          Group Note
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional context for all split lines"
            className="input mt-1 text-sm"
          />
        </label>

        <div className="space-y-2.5 rounded-lg border border-line-subtle bg-raised p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink">Split Lines ({lines.length})</span>
            <span
              className={
                isOverAllocated || hasInvalidTotal || hasInvalidLine
                  ? 'font-semibold text-danger'
                  : isBalanced
                    ? 'font-semibold text-positive'
                    : 'font-semibold text-warn-text'
              }
            >
              {hasInvalidTotal || hasInvalidLine
                ? 'Invalid amount entered'
                : isOverAllocated
                  ? `Exceeds total by ${formatMoney(Math.abs(remainingAbsMinor))}`
                  : isBalanced
                    ? 'Balanced — ready to save'
                    : `Remaining to allocate: ${formatMoney(Math.max(0, remainingAbsMinor))}`}
            </span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-base">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                isOverAllocated
                  ? 'bg-danger'
                  : isBalanced
                    ? 'bg-positive'
                    : 'bg-accent'
              }`}
              style={{ width: `${allocPct}%` }}
            />
          </div>

          {isOverAllocated ? (
            <p role="alert" className="text-[11px] text-danger">
              Split total ({formatMoney(allocatedAbsMinor)}) cannot exceed Total Outflow (
              {formatMoney(totalAbsMinor)}).
            </p>
          ) : null}
          {lines.map((line, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-12">
              <select
                value={line.categoryId}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((row, i) =>
                      i === index ? { ...row, categoryId: e.target.value } : row,
                    ),
                  )
                }
                className="input text-xs sm:col-span-5"
              >
                <option value="">Uncategorized</option>
                {props.categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={line.amountRupees}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((row, i) =>
                      i === index ? { ...row, amountRupees: e.target.value } : row,
                    ),
                  )
                }
                placeholder="Amount ₹"
                className="input text-xs sm:col-span-3"
                required
              />
              <input
                type="text"
                value={line.note}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((row, i) => (i === index ? { ...row, note: e.target.value } : row)),
                  )
                }
                placeholder="Line note"
                className="input text-xs sm:col-span-3"
              />
              {lines.length > 2 ? (
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                  className="text-xs text-danger hover:underline sm:col-span-1"
                >
                  ×
                </button>
              ) : null}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [...prev, { categoryId: '', amountRupees: '', note: '' }])
              }
              className="btn btn-secondary text-xs"
            >
              + Add Split Line
            </button>
            {remainingAbsMinor > 0 && totalAbsMinor > 0 ? (
              <button
                type="button"
                onClick={fillRemaining}
                className="btn btn-secondary text-xs text-accent-text"
              >
                Fill remaining ({formatMoney(remainingAbsMinor)})
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={props.onClose} className="btn btn-secondary text-sm">
            Cancel
          </button>
          <button type="submit" disabled={!isBalanced} className="btn btn-primary text-sm">
            Save Balanced Split
          </button>
        </div>
      </form>
    </div>
  );
}

/** Unified Financial Calendar panel (Brief 20). */
export function FinancialCalendarPanel(props: {
  bridge: TallyoClientBridge;
  selectedMonth: string;
  onOpenHousing?: () => void;
}) {
  const qc = useQueryClient();
  const calendarQuery = useQuery({
    queryKey: ['calendar', props.selectedMonth],
    queryFn: () => props.bridge.reports.getCalendar?.(props.selectedMonth) ?? Promise.resolve([]),
  });
  const recurringQuery = useQuery({
    queryKey: ['recurring'],
    queryFn: () => props.bridge.recurring.list(),
  });

  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<'recurring' | 'housing_bill' | null>(null);
  const [editSourceId, setEditSourceId] = useState('');
  const [editMerchant, setEditMerchant] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editFrequency, setEditFrequency] = useState<RecurringFrequency>('monthly');
  const [editNextDueOn, setEditNextDueOn] = useState('');
  const [editInvoiceOn, setEditInvoiceOn] = useState('');
  const [editDueOn, setEditDueOn] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const events = calendarQuery.data ?? [];
  const rulesById = new Map((recurringQuery.data ?? []).map((rule) => [rule.id, rule]));

  async function refreshCalendar() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['calendar'] }),
      qc.invalidateQueries({ queryKey: ['recurring'] }),
      qc.invalidateQueries({ queryKey: ['housing'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }

  async function beginEditEvent(evt: FinancialCalendarEvent) {
    setErrorMessage(null);
    setStatusMessage(null);
    if (evt.sourceType === 'recurring_rule' && evt.sourceId) {
      const rule = rulesById.get(evt.sourceId);
      setEditingEventId(evt.id);
      setEditKind('recurring');
      setEditSourceId(evt.sourceId);
      setEditMerchant(rule?.template.merchant ?? evt.title);
      setEditAmount(String(Math.abs(rule?.template.amountMinor ?? evt.amountMinor) / 100));
      setEditFrequency(rule?.frequency ?? 'monthly');
      setEditNextDueOn(rule?.nextDueOn ?? evt.date);
      return;
    }
    if (evt.sourceType === 'housing_bill' && evt.sourceId) {
      let invoiceOn = evt.kind === 'housing_invoice' ? evt.date : '';
      let dueOn = evt.kind === 'housing_due' ? evt.date : '';
      if (evt.agreementId && props.bridge.housing?.listBills) {
        const bills = await props.bridge.housing.listBills(evt.agreementId);
        const matched = bills.find((b) => b.id === evt.sourceId);
        if (matched) {
          invoiceOn = matched.invoiceOn ?? '';
          dueOn = matched.dueOn ?? '';
        }
      }
      setEditingEventId(evt.id);
      setEditKind('housing_bill');
      setEditSourceId(evt.sourceId);
      setEditInvoiceOn(invoiceOn);
      setEditDueOn(dueOn);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (editKind === 'recurring') {
        const existing = rulesById.get(editSourceId);
        const isIncome = (existing?.template.amountMinor ?? -1) > 0;
        const absMinor = Math.abs(parseMoney(editAmount));
        await props.bridge.recurring.update?.(editSourceId, {
          merchant: editMerchant.trim() || null,
          amountMinor: isIncome ? absMinor : -absMinor,
          frequency: editFrequency,
          nextDueOn: editNextDueOn,
        });
        setStatusMessage('Recurring schedule updated.');
      } else if (editKind === 'housing_bill') {
        await props.bridge.housing?.updateBill?.(editSourceId, {
          invoiceOn: editInvoiceOn || null,
          dueOn: editDueOn || null,
        });
        setStatusMessage('Housing bill dates updated.');
      }
      setEditingEventId(null);
      setEditKind(null);
      await refreshCalendar();
    } catch (err) {
      setErrorMessage(formatUiError(err, 'Unable to update calendar entry.'));
    }
  }

  async function handleRemoveEvent(evt: FinancialCalendarEvent) {
    if (!evt.sourceId) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (evt.sourceType === 'recurring_rule') {
        await props.bridge.recurring.softDelete(evt.sourceId);
        setStatusMessage(`Removed recurring schedule "${evt.title}".`);
      } else if (evt.sourceType === 'housing_bill') {
        await props.bridge.housing?.deleteBill?.(evt.sourceId);
        setStatusMessage(`Removed housing bill for "${evt.title}".`);
      }
      if (editingEventId === evt.id) {
        setEditingEventId(null);
        setEditKind(null);
      }
      await refreshCalendar();
    } catch (err) {
      setErrorMessage(formatUiError(err, 'Unable to remove calendar entry.'));
    }
  }

  return (
    <section className="space-y-4" aria-label="Financial Calendar">
      <header>
        <h2 className="text-2xl font-bold">Financial Calendar ({props.selectedMonth})</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Upcoming recurring schedules, rent invoices, and due dates — kept distinct from payment
          settlement dates.
        </p>
      </header>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/60 bg-raised px-3 py-2 text-xs text-danger"
        >
          {errorMessage}
        </p>
      ) : null}
      {statusMessage ? (
        <p
          role="status"
          className="rounded-lg border border-positive/40 bg-raised px-3 py-2 text-xs text-positive"
        >
          {statusMessage}
        </p>
      ) : null}

      <div className="card space-y-2">
        {events.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No scheduled bills, rent due dates, or recurring events found for {props.selectedMonth}.
          </p>
        ) : (
          events.map((evt) => {
            const isEditing = editingEventId === evt.id;
            const canEdit =
              (evt.sourceType === 'recurring_rule' &&
                Boolean(evt.sourceId && props.bridge.recurring.update)) ||
              (evt.sourceType === 'housing_bill' &&
                evt.kind !== 'housing_payment' &&
                Boolean(evt.sourceId && props.bridge.housing?.updateBill));
            const canRemove =
              (evt.sourceType === 'recurring_rule' && Boolean(evt.sourceId)) ||
              (evt.sourceType === 'housing_bill' &&
                evt.kind !== 'housing_payment' &&
                Boolean(evt.sourceId && props.bridge.housing?.deleteBill));

            return (
              <div
                key={evt.id}
                className="space-y-2 rounded-lg border border-line-subtle bg-raised px-3 py-2 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-ink">{evt.title}</div>
                    <div className="text-xs text-ink-muted">
                      {formatDate(evt.date)} · {evt.detail}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="pill text-xs">{evt.status}</span>
                    <span className="num font-semibold">{formatMoney(evt.amountMinor)}</span>
                    {evt.sourceType === 'housing_bill' && props.onOpenHousing ? (
                      <button
                        type="button"
                        onClick={props.onOpenHousing}
                        className="btn btn-secondary px-2 py-1 text-xs"
                      >
                        Housing
                      </button>
                    ) : null}
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => void beginEditEvent(evt)}
                        aria-label={`Edit ${evt.title}`}
                        className="btn btn-secondary px-2 py-1 text-xs"
                      >
                        Edit
                      </button>
                    ) : null}
                    {canRemove ? (
                      <button
                        type="button"
                        onClick={() => void handleRemoveEvent(evt)}
                        aria-label={`Remove ${evt.title}`}
                        className="btn btn-secondary px-2 py-1 text-xs text-danger-text"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => void handleSaveEdit(e)}
                    className="flex flex-wrap items-end gap-2 border-t border-line-subtle pt-2 text-xs"
                  >
                    {editKind === 'recurring' ? (
                      <>
                        <label className="space-y-1">
                          <span className="block text-ink-muted">Label</span>
                          <input
                            type="text"
                            required
                            aria-label="Edit recurring label"
                            value={editMerchant}
                            onChange={(e) => setEditMerchant(e.target.value)}
                            className="input w-44 text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block text-ink-muted">Amount (₹)</span>
                          <input
                            type="text"
                            required
                            aria-label="Edit recurring amount"
                            value={editAmount}
                            onChange={(e) => setEditAmount(e.target.value)}
                            className="input w-28 text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block text-ink-muted">Frequency</span>
                          <select
                            aria-label="Edit recurring frequency"
                            value={editFrequency}
                            onChange={(e) => setEditFrequency(e.target.value as RecurringFrequency)}
                            className="input w-auto text-xs"
                          >
                            <option value="daily">Daily</option>
                            <option value="weekly">Weekly</option>
                            <option value="monthly">Monthly</option>
                            <option value="yearly">Yearly</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="block text-ink-muted">Next due date</span>
                          <input
                            type="date"
                            required
                            aria-label="Edit recurring next due date"
                            value={editNextDueOn}
                            onChange={(e) => setEditNextDueOn(e.target.value)}
                            className="input w-auto text-xs"
                          />
                        </label>
                      </>
                    ) : (
                      <>
                        <label className="space-y-1">
                          <span className="block text-ink-muted">Invoice date</span>
                          <input
                            type="date"
                            aria-label="Edit bill invoice date"
                            value={editInvoiceOn}
                            onChange={(e) => setEditInvoiceOn(e.target.value)}
                            className="input w-auto text-xs"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block text-ink-muted">Due date</span>
                          <input
                            type="date"
                            aria-label="Edit bill due date"
                            value={editDueOn}
                            onChange={(e) => setEditDueOn(e.target.value)}
                            className="input w-auto text-xs"
                          />
                        </label>
                      </>
                    )}
                    <button type="submit" className="btn btn-primary px-2.5 py-1 text-xs">
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEventId(null);
                        setEditKind(null);
                      }}
                      className="btn btn-secondary px-2.5 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  </form>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

/** Cashflow Analysis panel (Brief 06) excluding own-account transfers and investment movements. */
export function CashflowAnalysisPanel(props: {
  bridge: TallyoClientBridge;
  selectedMonth: string;
}) {
  const cashflowQuery = useQuery({
    queryKey: ['cashflow', props.selectedMonth],
    queryFn: () => props.bridge.reports.getCashflow?.(props.selectedMonth) ?? Promise.resolve(null),
  });
  const data = cashflowQuery.data;

  return (
    <section className="space-y-4" aria-label="Cashflow Analysis">
      <header>
        <h2 className="text-2xl font-bold">Cashflow Analysis ({props.selectedMonth})</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Actual and projected inflow/outflow plus essential vs discretionary mix, excluding
          transfers and investments.
        </p>
      </header>

      {data ? (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="card">
              <div className="kpi-label">Actual Inflow</div>
              <div className="kpi-value mt-1 text-positive">
                {formatMoney(data.actualIncomeMinor)}
              </div>
              <div className="mt-1 text-xs text-ink-muted">
                Projected: {formatMoney(data.projectedIncomeMinor)}
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">Actual Outflow</div>
              <div className="kpi-value mt-1">{formatMoney(data.actualOutflowMinor)}</div>
              <div className="mt-1 text-xs text-ink-muted">
                Projected: {formatMoney(data.projectedOutflowMinor)}
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">Essential Spend</div>
              <div className="kpi-value mt-1">{formatMoney(data.essentialOutflowMinor)}</div>
            </div>
            <div className="card">
              <div className="kpi-label">Discretionary Spend</div>
              <div className="kpi-value mt-1">{formatMoney(data.discretionaryOutflowMinor)}</div>
            </div>
          </div>

          <div className="card space-y-2">
            <h3 className="font-semibold text-ink">Top Cashflow Groups</h3>
            {data.byGroup.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No posted inflows or outflows in this period.
              </p>
            ) : (
              data.byGroup.map((row) => (
                <div
                  key={`${row.kind}-${row.label}`}
                  className="flex items-center justify-between border-b border-line-subtle py-2 text-sm last:border-b-0"
                >
                  <span>
                    {row.label} <span className="text-xs text-ink-muted">({row.kind})</span>
                  </span>
                  <span className="num font-semibold">{formatMoney(row.amountMinor)}</span>
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="card text-sm text-ink-muted">Calculating cashflow…</div>
      )}
    </section>
  );
}

/** Local encrypted Receipt & Document Vault browser (Brief 16). */
export function DocumentVaultPanel(props: { bridge: TallyoClientBridge }) {
  const [search, setSearch] = useState('');
  const vaultQuery = useQuery({
    queryKey: ['receipts-vault'],
    queryFn: () => props.bridge.receipts.listAll?.(100) ?? Promise.resolve([]),
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = vaultQuery.data ?? [];
    if (!q) return all;
    return all.filter(
      (r) =>
        (r.extractedText ?? '').toLowerCase().includes(q) ||
        (r.transactionId ?? '').toLowerCase().includes(q),
    );
  }, [vaultQuery.data, search]);

  return (
    <section className="space-y-4" aria-label="Document and Receipt Vault">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">Document &amp; Receipt Vault</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Receipts stay strictly local in your encrypted SQLite vault (excluded from cloud sync).
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search OCR text or transaction ID…"
          className="input max-w-xs text-sm"
        />
      </div>

      {rows.length === 0 ? (
        <div className="card text-sm text-ink-muted">
          No receipts stored in the vault yet. Attach one when creating or editing a transaction.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {rows.map((item) => (
            <div key={item.id} className="card space-y-2">
              {item.thumbnailDataUrl || item.imageBytes ? (
                <img
                  src={
                    item.thumbnailDataUrl ??
                    `data:image/jpeg;base64,${String(item.imageBytes ?? '')}`
                  }
                  alt="Stored receipt"
                  className="h-36 w-full rounded border border-line-subtle bg-raised object-contain"
                />
              ) : null}
              <div className="text-xs font-semibold text-ink">
                Tx: {item.transactionId ?? 'Unlinked'}
              </div>
              <div className="line-clamp-3 text-xs text-ink-muted">
                {item.extractedText ?? 'No OCR text extracted'}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Reversible legacy-category migration & 06d historical housing review queue (Phase 4). */
export function LegacyMigrationPanel(props: {
  bridge: TallyoClientBridge;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const qc = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const settingsQuery = useSettings();
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [detailDepositType, setDetailDepositType] = useState<
    'prepaid_rent' | 'security' | 'utility' | 'other'
  >('prepaid_rent');
  const [detailBillingMonth, setDetailBillingMonth] = useState('');
  const [detailRentRupees, setDetailRentRupees] = useState('');
  const [detailUtilityRupees, setDetailUtilityRupees] = useState('');
  const [detailPaidRupees, setDetailPaidRupees] = useState('');
  const [detailPaidOn, setDetailPaidOn] = useState('');
  const [detailPaidBy, setDetailPaidBy] = useState('');
  const [detailNotes, setDetailNotes] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);

  const previewQuery = useQuery({
    queryKey: ['legacy-migration-preview'],
    queryFn: () =>
      props.bridge.migration?.previewLegacyCategories() ??
      Promise.resolve({
        totalTransactionsScanned: 0,
        candidateCount: 0,
        highConfidenceCount: 0,
        reviewRequiredCount: 0,
        items: [],
      }),
  });

  const reconciliationQuery = useQuery({
    queryKey: ['housing-06d-reconciliation'],
    queryFn: () =>
      props.bridge.migration?.listHistoricalHousingReconciliation() ?? Promise.resolve([]),
  });

  const items = previewQuery.data?.items ?? [];
  const allReconciliationRows = reconciliationQuery.data ?? [];
  const dismissedRecIds = parseDismissedHousingReconciliationJson(
    settingsQuery.data?.dismissed_housing_reconciliation_ids,
  );
  const reconciliationRows = filterActiveHousingReconciliation(
    allReconciliationRows,
    dismissedRecIds,
  );

  async function dismissReconciliationIds(idsToDismiss: readonly string[], message: string) {
    try {
      let next = dismissedRecIds;
      for (const id of idsToDismiss) {
        next = addDismissedHousingReconciliationId(next, id);
      }
      await props.bridge.settings.set(
        'dismissed_housing_reconciliation_ids',
        serializeDismissedHousingReconciliationJson(next),
      );
      if (editingRowId && idsToDismiss.includes(editingRowId)) {
        setEditingRowId(null);
      }
      await qc.invalidateQueries({ queryKey: ['settings'] });
      props.onStatus(message);
    } catch (err) {
      props.onError(err);
    }
  }

  async function restoreDismissedReconciliation() {
    try {
      await props.bridge.settings.set('dismissed_housing_reconciliation_ids', '[]');
      await qc.invalidateQueries({ queryKey: ['settings'] });
      props.onStatus('Restored dismissed historical reconciliation rows.');
    } catch (err) {
      props.onError(err);
    }
  }

  function beginEnterDetail(row: HousingReconciliationCandidate) {
    if (editingRowId === row.id) {
      setEditingRowId(null);
      return;
    }
    setEditingRowId(row.id);
    setDetailDepositType(row.sourceType === 'Advance' ? 'prepaid_rent' : 'security');
    setDetailBillingMonth(row.paymentDate.slice(0, 7));
    setDetailRentRupees(String(row.rentAmountMinor / 100));
    setDetailUtilityRupees(String(row.recordedUtilityMinor / 100));
    setDetailPaidRupees(String(row.amountPaidMinor / 100));
    setDetailPaidOn(row.paymentDate);
    setDetailPaidBy(row.paidBy);
    setDetailNotes(row.note);
  }

  async function saveDetailForRow(e: FormEvent, row: HousingReconciliationCandidate) {
    e.preventDefault();
    const housing = props.bridge.housing;
    if (!housing) {
      props.onError(new Error('Housing bridge is unavailable.'));
      return;
    }
    setSavingDetail(true);
    try {
      let agreements = await housing.listAgreements();
      let target = agreements.find((a) => a.propertyName === row.propertyName) ?? agreements[0];
      if (!target && housing.importRecommendedAgreements) {
        await housing.importRecommendedAgreements();
        agreements = await housing.listAgreements();
        target = agreements.find((a) => a.propertyName === row.propertyName) ?? agreements[0];
      }
      if (!target) {
        throw new Error(`Create or import the "${row.propertyName}" housing agreement first.`);
      }

      if (row.sourceType === 'Advance') {
        const paidMinor = Math.abs(parseMoney(detailPaidRupees));
        await housing.createDeposit({
          agreementId: target.id,
          depositType: detailDepositType,
          dueMinor: paidMinor,
          paidMinor,
          paidOn: detailPaidOn || row.paymentDate,
          notes: detailNotes.trim() || `Paid by ${detailPaidBy || row.paidBy}`,
        });
      } else {
        if (!target.billingCycleConfirmed) {
          target = await housing.updateAgreement(
            target.id,
            toHousingAgreementWriteInput(target, {
              billingCycleMode:
                target.billingCycleMode === 'unconfigured'
                  ? 'month_start_previous_utilities'
                  : target.billingCycleMode,
              billingCycleConfirmed: true,
            }),
          );
        }
        const monthKey = detailBillingMonth.trim() || row.paymentDate.slice(0, 7);
        const existingBills = await housing.listBills(target.id);
        let bill =
          existingBills.find((b) => b.billingMonth === monthKey) ??
          (await housing.createDraftBill({ agreementId: target.id, billingMonth: monthKey }));

        if (bill.status === 'draft') {
          const rentMinor = detailRentRupees.trim() ? Math.abs(parseMoney(detailRentRupees)) : 0;
          const utilityMinor = detailUtilityRupees.trim()
            ? Math.abs(parseMoney(detailUtilityRupees))
            : 0;
          const lines = [];
          if (rentMinor > 0) {
            lines.push({
              chargeDefinitionId: null,
              name: 'Rent',
              pricingMode: 'fixed' as const,
              unitCode: 'flat' as const,
              rateMinor: rentMinor,
              calculatedAmountMinor: rentMinor,
              manualAmountMinor: null,
              amountMinor: rentMinor,
              isManualOverride: false,
              overrideReason: null,
              categoryId: null,
              servicePeriodStart: bill.rentPeriodStart,
              servicePeriodEnd: bill.rentPeriodEnd,
              servicePeriodOffsetMonths: 0,
              previousReadingMilli: null,
              currentReadingMilli: null,
              quantityMilli: 1000,
              calculationSnapshotJson: '{}',
            });
          }
          if (utilityMinor > 0) {
            lines.push({
              chargeDefinitionId: null,
              name: row.sourceType === 'Rent+Deposit' ? 'Deposit / Adjustment' : 'Utilities',
              pricingMode: 'fixed' as const,
              unitCode: 'flat' as const,
              rateMinor: utilityMinor,
              calculatedAmountMinor: utilityMinor,
              manualAmountMinor: null,
              amountMinor: utilityMinor,
              isManualOverride: false,
              overrideReason: null,
              categoryId: null,
              servicePeriodStart: bill.utilityPeriodStart,
              servicePeriodEnd: bill.utilityPeriodEnd,
              servicePeriodOffsetMonths: -1,
              previousReadingMilli: row.meterStartMilli,
              currentReadingMilli: row.meterEndMilli,
              quantityMilli: 1000,
              calculationSnapshotJson: '{}',
            });
          }
          if (lines.length > 0) {
            await housing.replaceDraftBillItems(bill.id, lines);
          }
          bill = await housing.issueBill(bill.id);
        }

        const totalPaidMinor = Math.abs(parseMoney(detailPaidRupees));
        if (totalPaidMinor > 0) {
          await housing.recordPayment({
            billId: bill.id,
            paidOn: detailPaidOn || row.paymentDate,
            amountMinor: totalPaidMinor,
            paidBy: detailPaidBy.trim() || row.paidBy,
            notes: detailNotes.trim() || null,
          });
        }
      }

      await Promise.all([
        qc.invalidateQueries({ queryKey: ['housing'] }),
        qc.invalidateQueries({ queryKey: ['housing-agreements'] }),
        qc.invalidateQueries({ queryKey: ['housing-bills'] }),
        qc.invalidateQueries({ queryKey: ['housing-deposits'] }),
        qc.invalidateQueries({ queryKey: ['calendar'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      await dismissReconciliationIds(
        [row.id],
        `Saved details for ${row.paymentDate} (${row.propertyName}) and dismissed from queue.`,
      );
    } catch (err) {
      props.onError(err);
    } finally {
      setSavingDetail(false);
    }
  }

  const applySafeMappings = async () => {
    if (!props.bridge.migration) return;
    const eligible = items.filter(
      (row) =>
        row.suggestion.targetCategoryId !== null &&
        (selectedIds.size === 0 ? !row.suggestion.needsReview : selectedIds.has(row.transactionId)),
    );
    if (eligible.length === 0) {
      props.onStatus('No mapped candidates selected to apply.');
      return;
    }
    try {
      const res = await props.bridge.migration.applyLegacyCategoryBatch(
        eligible.map((row) => ({
          transactionId: row.transactionId,
          categoryId: row.suggestion.targetCategoryId ?? '',
        })),
      );
      setSelectedIds(new Set());
      await qc.invalidateQueries();
      props.onStatus(`Updated ${res.updatedCount} transactions via reversible migration batch.`);
    } catch (err) {
      props.onError(err);
    }
  };

  return (
    <div className="space-y-4">
      <div className="card space-y-3" aria-label="Legacy Taxonomy Migration Queue">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-ink">
              Legacy Category Review &amp; Migration Queue ({previewQuery.data?.candidateCount ?? 0}
              )
            </h3>
            <p className="text-xs text-ink-muted">
              Reviews ambiguous legacy labels (Food, Extra, Travel, Gift, Savings, 1RK GGN, Noida
              PG) without silent mutation.
            </p>
          </div>
          <button
            type="button"
            onClick={applySafeMappings}
            disabled={items.length === 0}
            className="btn btn-primary text-xs"
          >
            {selectedIds.size > 0 ? `Apply Selected (${selectedIds.size})` : 'Apply Safe Mappings'}
          </button>
        </div>

        {items.length === 0 ? (
          <p className="text-xs text-ink-muted">
            All scanned ledger transactions already use v4 canonical categories.
          </p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {items.slice(0, 50).map((row) => (
              <label
                key={row.transactionId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-raised px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(row.transactionId)}
                    onChange={(e) => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(row.transactionId);
                        else next.delete(row.transactionId);
                        return next;
                      });
                    }}
                  />
                  <span>
                    <strong>{row.merchant || row.note || row.currentCategoryName}</strong> ·{' '}
                    {formatDate(row.occurredOn)} · {formatMoney(row.amountMinor)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="pill">{row.currentCategoryName}</span>
                  <span>→</span>
                  <span
                    className={row.suggestion.needsReview ? 'pill pill-amber' : 'pill pill-gold'}
                  >
                    {row.suggestion.targetCategoryLabel}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="card space-y-3" aria-label="Historical Housing Reconciliation Queue">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-ink">
              Gurugram 1RK Historical Reconciliation Queue ({reconciliationRows.length})
            </h3>
            <p className="text-xs text-ink-muted">
              Combined historical rent + utility payments preserved for explicit line allocation
              after billing confirmation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dismissedRecIds.length > 0 ? (
              <button
                type="button"
                onClick={() => void restoreDismissedReconciliation()}
                className="btn btn-secondary px-3 py-1.5 text-xs"
              >
                Restore Dismissed ({dismissedRecIds.length})
              </button>
            ) : null}
            {reconciliationRows.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  void dismissReconciliationIds(
                    reconciliationRows.map((r) => r.id),
                    'Dismissed all historical reconciliation rows.',
                  )
                }
                className="btn btn-secondary px-3 py-1.5 text-xs"
              >
                Dismiss All
              </button>
            ) : null}
          </div>
        </div>

        {reconciliationRows.length === 0 ? (
          <p className="text-xs text-ink-muted">
            All historical housing reconciliation items have been reviewed or dismissed.
          </p>
        ) : (
          <div className="space-y-2">
            {reconciliationRows.map((row) => {
              const isEntering = editingRowId === row.id;
              return (
                <div
                  key={row.id}
                  className="space-y-2 rounded-lg border border-line-subtle bg-raised px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ink">
                        {row.paymentDate} · {row.propertyName} ({row.paidBy})
                      </div>
                      <div className="text-ink-muted">{row.note}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-right">
                        <div className="num font-semibold">{formatMoney(row.amountPaidMinor)}</div>
                        <div className="pill pill-amber mt-1">{row.reviewStatus}</div>
                      </div>
                      <button
                        type="button"
                        aria-expanded={isEntering}
                        onClick={() => beginEnterDetail(row)}
                        className="btn btn-primary px-3 py-1.5 text-xs"
                      >
                        {isEntering ? 'Close Form' : 'Enter Details'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Dismiss ${row.paymentDate} ${row.propertyName}`}
                        onClick={() =>
                          void dismissReconciliationIds(
                            [row.id],
                            `Dismissed reconciliation row (${row.paymentDate}).`,
                          )
                        }
                        className="btn btn-secondary px-3 py-1.5 text-xs"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>

                  {isEntering ? (
                    <form
                      onSubmit={(e) => void saveDetailForRow(e, row)}
                      className="grid gap-2.5 border-t border-line-subtle pt-3 sm:grid-cols-3"
                    >
                      {row.sourceType === 'Advance' ? (
                        <>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Advance Type</span>
                            <select
                              value={detailDepositType}
                              onChange={(e) =>
                                setDetailDepositType(
                                  e.target.value as
                                    'prepaid_rent' | 'security' | 'utility' | 'other',
                                )
                              }
                              className="input text-xs"
                            >
                              <option value="prepaid_rent">Prepaid Rent Credit</option>
                              <option value="security">Refundable Security Deposit</option>
                              <option value="utility">Utility Deposit</option>
                              <option value="other">Other Advance</option>
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Amount (₹)</span>
                            <input
                              type="text"
                              required
                              value={detailPaidRupees}
                              onChange={(e) => setDetailPaidRupees(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Paid Date</span>
                            <input
                              type="date"
                              required
                              value={detailPaidOn}
                              onChange={(e) => setDetailPaidOn(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                        </>
                      ) : (
                        <>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Billing Month (YYYY-MM)</span>
                            <input
                              type="text"
                              required
                              value={detailBillingMonth}
                              onChange={(e) => setDetailBillingMonth(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Rent Amount (₹)</span>
                            <input
                              type="text"
                              required
                              value={detailRentRupees}
                              onChange={(e) => setDetailRentRupees(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">
                              {row.sourceType === 'Rent+Deposit'
                                ? 'Deposit / Extra (₹)'
                                : 'Utility Amount (₹)'}
                            </span>
                            <input
                              type="text"
                              value={detailUtilityRupees}
                              onChange={(e) => setDetailUtilityRupees(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Total Paid (₹)</span>
                            <input
                              type="text"
                              required
                              value={detailPaidRupees}
                              onChange={(e) => setDetailPaidRupees(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Paid Date</span>
                            <input
                              type="date"
                              required
                              value={detailPaidOn}
                              onChange={(e) => setDetailPaidOn(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block text-ink-muted">Paid By</span>
                            <input
                              type="text"
                              value={detailPaidBy}
                              onChange={(e) => setDetailPaidBy(e.target.value)}
                              className="input text-xs"
                            />
                          </label>
                        </>
                      )}
                      <label className="space-y-1 sm:col-span-2">
                        <span className="block text-ink-muted">Notes</span>
                        <input
                          type="text"
                          value={detailNotes}
                          onChange={(e) => setDetailNotes(e.target.value)}
                          className="input text-xs"
                        />
                      </label>
                      <div className="flex items-end gap-2">
                        <button
                          type="submit"
                          disabled={savingDetail}
                          className="btn btn-primary px-3 py-1.5 text-xs"
                        >
                          {savingDetail ? 'Saving…' : 'Save & Mark Reconciled'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRowId(null)}
                          className="btn btn-secondary px-3 py-1.5 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
