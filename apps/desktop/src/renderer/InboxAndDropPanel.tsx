import { useEffect, useState, type DragEvent } from 'react';
import {
  CSV_PRESETS,
  enqueueInboxItems,
  formatDate,
  formatMoney,
  parseMoney,
  mapCsvRowsToTransactions,
  parseCsvRows,
  removeInboxItem,
  serializeReviewInboxJson,
  type Account,
  type Category,
  type ReviewInboxItem,
  type RecurringRule,
} from '@tallyo/core';
import { useTallyoBridge } from '@tallyo/ui';
import { useQueryClient } from '@tanstack/react-query';

interface InboxAndDropPanelProps {
  items: readonly ReviewInboxItem[];
  accounts: readonly Account[];
  categories: readonly Category[];
  lockedMonths: readonly string[];
  defaultAccountId: string;
  recurringRules: readonly RecurringRule[];
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}

/** Review Inbox queue + Share/Drop target + SMS/Notification local parser (F-01, F-02, F-03). */
export function InboxAndDropPanel({
  items,
  accounts,
  categories,
  lockedMonths,
  defaultAccountId,
  recurringRules,
  onStatus,
  onError,
}: InboxAndDropPanelProps) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();

  const [alertText, setAlertText] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [editingItem, setEditingItem] = useState<ReviewInboxItem | null>(null);

  const catNameById = new Map(categories.map((c) => [c.id, c.name]));

  async function saveQueue(next: ReviewInboxItem[]) {
    await bridge.settings.set('review_inbox_items', serializeReviewInboxJson(next));
    await qc.invalidateQueries({ queryKey: ['settings'] });
  }

  async function queueDueRecurring() {
    const due = recurringRules.filter(
      (rule) => !rule.deletedAt && rule.nextDueOn <= new Date().toISOString().slice(0, 10),
    );
    const drafts: ReviewInboxItem[] = due.map((rule) => ({
      id: `inb-rec-${rule.id}-${rule.nextDueOn}`,
      source: 'recurring',
      createdAt: Date.now(),
      type: rule.template.amountMinor < 0 ? 'expense' : 'income',
      amountMinor: Math.abs(rule.template.amountMinor),
      merchant: rule.template.merchant ?? rule.template.note ?? 'Recurring item',
      occurredOn: rule.nextDueOn,
      accountId: rule.template.accountId,
      categoryId: rule.template.categoryId,
      accountHint: null,
      note: rule.template.note,
      confidence: 1,
    }));
    await saveQueue(enqueueInboxItems(items, drafts));
    onStatus(`Queued ${drafts.length} due recurring draft(s) for review.`);
  }

  async function approveItem(item: ReviewInboxItem) {
    const month = item.occurredOn.slice(0, 7);
    if (lockedMonths.includes(month)) {
      onStatus(`Month ${month} is locked. Unlock it in Month Close before approving.`);
      return;
    }
    const accountId = item.accountId ?? defaultAccountId;
    if (!accountId) {
      onStatus('Create an account first before approving Inbox drafts.');
      return;
    }
    try {
      const signedMinor =
        item.type === 'expense' ? -Math.abs(item.amountMinor) : Math.abs(item.amountMinor);
      let categoryId = item.categoryId;
      if (!categoryId && item.merchant) {
        const sug = await bridge.ai.suggestCategory(item.merchant, signedMinor);
        categoryId = sug.categoryId;
      }
      const created = await bridge.transactions.create({
        accountId,
        categoryId: categoryId ?? null,
        amountMinor: signedMinor,
        occurredOn: item.occurredOn,
        merchant: item.merchant,
        note: item.note ?? `Source: ${item.source}`,
        source: item.source === 'receipt' ? 'receipt' : 'import',
      });
      if (item.receiptImageBase64 && bridge.receipts) {
        await bridge.receipts.attach({
          transactionId: created.id,
          imageBytesBase64: item.receiptImageBase64,
          extractedText: item.note,
        });
      }
      await saveQueue(removeInboxItem(items, item.id));
      await qc.invalidateQueries();
      onStatus(`Approved "${item.merchant}" (${formatMoney(signedMinor)}).`);
    } catch (err) {
      onError(err);
    }
  }

  async function rejectItem(id: string) {
    try {
      await saveQueue(removeInboxItem(items, id));
      onStatus('Dismissed Inbox draft.');
    } catch (err) {
      onError(err);
    }
  }

  async function saveEditedItem() {
    if (!editingItem) return;
    try {
      const amountMinor = Math.abs(parseMoney(String(editingItem.amountMinor / 100)));
      const next = items.map((item) =>
        item.id === editingItem.id ? { ...editingItem, amountMinor } : item,
      );
      await saveQueue(next);
      setEditingItem(null);
      onStatus('Updated Inbox draft.');
    } catch (err) {
      onError(err);
    }
  }

  useEffect(() => {
    function handleKey(ev: KeyboardEvent) {
      const target = ev.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (items.length === 0) return;
      if (ev.key.toLowerCase() === 'j') {
        ev.preventDefault();
        setSelectedIndex((i) => Math.min(items.length - 1, i + 1));
      } else if (ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setSelectedIndex((i) => Math.max(0, i - 1));
      } else if (ev.key === 'Enter') {
        const current = items[selectedIndex];
        if (current) {
          ev.preventDefault();
          void approveItem(current);
        }
      } else if (ev.key.toLowerCase() === 'x') {
        const current = items[selectedIndex];
        if (current) {
          ev.preventDefault();
          void rejectItem(current.id);
        }
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  async function handleParseAlertText() {
    if (!alertText.trim() || !bridge.ai.parseSmsAlert) return;
    try {
      const parsed = await bridge.ai.parseSmsAlert(alertText);
      if (!parsed) {
        onStatus('No transaction found in message (OTPs and promos are ignored).');
        return;
      }
      const next = enqueueInboxItems(items, [
        {
          id: `inb-${Date.now().toString(36)}`,
          source: 'sms',
          createdAt: Date.now(),
          type: parsed.type,
          amountMinor: parsed.amountMinor,
          merchant: parsed.merchant,
          occurredOn: parsed.occurredOn,
          accountId: defaultAccountId || null,
          categoryId: null,
          accountHint: parsed.accountHint,
          note: null,
          confidence: parsed.confidence,
        },
      ]);
      await saveQueue(next);
      setAlertText('');
      onStatus('Queued extracted fields into Review Inbox (raw alert text discarded).');
    } catch (err) {
      onError(err);
    }
  }

  async function handleDropFile(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    try {
      if (file.type.startsWith('image/') && bridge.ai.ocrReceipt) {
        const buf = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (const b of buf) binary += String.fromCharCode(b);
        const draft = await bridge.ai.ocrReceipt(btoa(binary));
        if (!draft.amountMinor) {
          onStatus('Could not extract amount from dropped image.');
          return;
        }
        const next = enqueueInboxItems(items, [
          {
            id: `inb-${Date.now().toString(36)}`,
            source: 'receipt',
            createdAt: Date.now(),
            type: 'expense',
            amountMinor: Math.abs(draft.amountMinor),
            merchant: draft.merchant ?? file.name,
            occurredOn: draft.occurredOn,
            accountId: defaultAccountId || null,
            categoryId: null,
            accountHint: null,
            note: `Dropped: ${file.name}`,
            confidence: 0.85,
            receiptImageBase64: btoa(binary),
          },
        ]);
        await saveQueue(next);
        onStatus(`Added receipt draft from "${file.name}" to Inbox.`);
        return;
      }

      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.csv')) {
        const mapped = mapCsvRowsToTransactions(parseCsvRows(text), CSV_PRESETS.tallyo, {
          defaultAccountId: defaultAccountId || accounts[0]?.id || 'default',
          accountIdsByName: Object.fromEntries(accounts.map((a) => [a.name, a.id])),
          categoryIdsByName: Object.fromEntries(categories.map((c) => [c.name, c.id])),
        });
        const drafts: ReviewInboxItem[] = mapped.slice(0, 50).map((m, idx) => ({
          id: `inb-${Date.now().toString(36)}-${idx}`,
          source: 'csv',
          createdAt: Date.now(),
          type: m.amountMinor < 0 ? 'expense' : 'income',
          amountMinor: Math.abs(m.amountMinor),
          merchant: m.merchant ?? 'CSV Item',
          occurredOn: m.occurredOn,
          accountId: m.accountId,
          categoryId: m.categoryId,
          accountHint: null,
          note: m.note,
          confidence: 0.9,
        }));
        await saveQueue(enqueueInboxItems(items, drafts));
        onStatus(`Queued ${drafts.length} CSV draft(s) from "${file.name}" into Inbox.`);
      } else if (bridge.ai.parseReceiptText) {
        const draft = await bridge.ai.parseReceiptText(text);
        if (draft.amountMinor) {
          await saveQueue(
            enqueueInboxItems(items, [
              {
                id: `inb-${Date.now().toString(36)}`,
                source: 'share',
                createdAt: Date.now(),
                type: 'expense',
                amountMinor: Math.abs(draft.amountMinor),
                merchant: draft.merchant ?? file.name,
                occurredOn: draft.occurredOn,
                accountId: defaultAccountId || null,
                categoryId: null,
                accountHint: null,
                note: `Dropped: ${file.name}`,
                confidence: 0.8,
              },
            ]),
          );
          onStatus(`Queued draft from "${file.name}" into Review Inbox.`);
        }
      }
    } catch (err) {
      onError(err);
    }
  }

  return (
    <section className="space-y-4" aria-label="Review Inbox">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">Review Inbox ({items.length})</h2>
          <p className="text-xs text-ink-muted">
            Keyboard: J/K navigate · Enter approve · X reject
          </p>
        </div>
        {items.length > 0 ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                for (const it of items) {
                  await approveItem(it);
                }
              }}
              className="btn btn-primary text-xs"
            >
              Approve All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => void saveQueue([])}
              className="btn btn-secondary text-xs text-danger"
            >
              Reject All
            </button>
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => void queueDueRecurring()}
          className="btn btn-secondary text-xs"
        >
          Review Due Recurring (
          {
            recurringRules.filter(
              (rule) => !rule.deletedAt && rule.nextDueOn <= new Date().toISOString().slice(0, 10),
            ).length
          }
          )
        </button>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDropFile}
        className={`card border-dashed p-4 text-center text-xs ${
          dragOver ? 'border-accent bg-accent/10 text-ink' : 'border-line text-ink-muted'
        }`}
      >
        Drag &amp; drop a CSV export, receipt image, or statement text file here to queue drafts for
        review.
      </div>

      <div className="card space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">
            Parse Bank / UPI Alert Locally (F-02 Privacy Filter)
          </h3>
          <span className="text-xs text-ink-muted">Raw alert text is never stored</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            aria-label="Bank or UPI alert message"
            placeholder='e.g. "Rs. 450 debited from A/c XX4321 on 08-12-2026 to VPA swiggy@icici"'
            value={alertText}
            onChange={(e) => setAlertText(e.target.value)}
            className="input flex-1 text-xs"
          />
          <button
            type="button"
            onClick={handleParseAlertText}
            className="btn btn-secondary text-xs text-accent-text"
          >
            Extract Draft
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="card text-xs text-ink-muted">
          Inbox clear. Drop files or extract bank alerts above to review drafts before adding to
          your ledger.
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className={`card flex flex-wrap items-center justify-between gap-3 p-3 ${
                selectedIndex === idx ? 'border-accent' : ''
              }`}
            >
              {editingItem?.id === item.id ? (
                <div className="grid w-full gap-2 md:grid-cols-5">
                  <input
                    aria-label="Draft merchant"
                    value={editingItem.merchant}
                    onChange={(event) =>
                      setEditingItem({ ...editingItem, merchant: event.target.value })
                    }
                    className="input text-xs"
                  />
                  <input
                    aria-label="Draft amount in rupees"
                    inputMode="decimal"
                    value={(editingItem.amountMinor / 100).toFixed(2)}
                    onChange={(event) => {
                      try {
                        setEditingItem({
                          ...editingItem,
                          amountMinor: Math.abs(parseMoney(event.target.value)),
                        });
                      } catch {
                        return;
                      }
                    }}
                    className="input text-xs"
                  />
                  <input
                    aria-label="Draft date"
                    type="date"
                    value={editingItem.occurredOn}
                    onChange={(event) =>
                      setEditingItem({ ...editingItem, occurredOn: event.target.value })
                    }
                    className="input text-xs"
                  />
                  <select
                    aria-label="Draft category"
                    value={editingItem.categoryId ?? ''}
                    onChange={(event) =>
                      setEditingItem({ ...editingItem, categoryId: event.target.value || null })
                    }
                    className="input text-xs"
                  >
                    <option value="">Auto-categorize</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void saveEditedItem()}
                      className="btn btn-primary text-xs"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      className="btn btn-secondary text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="pill">{item.source.toUpperCase()}</span>
                      <span className="font-semibold text-ink">{item.merchant}</span>
                      {item.accountHint ? (
                        <span className="text-xs text-ink-muted">({item.accountHint})</span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-xs text-ink-muted">
                      {formatDate(item.occurredOn)} ·{' '}
                      {item.categoryId
                        ? (catNameById.get(item.categoryId) ?? 'Auto')
                        : 'Auto-categorize'}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`num font-bold ${
                        item.type === 'expense' ? 'text-ink' : 'text-positive'
                      }`}
                    >
                      {formatMoney(item.type === 'expense' ? -item.amountMinor : item.amountMinor)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingItem(item)}
                      className="btn btn-secondary px-3 py-1 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void approveItem(item)}
                      className="btn btn-primary px-3 py-1 text-xs"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void rejectItem(item.id)}
                      className="text-xs text-danger hover:underline"
                    >
                      Reject
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
