import { useState } from 'react';
import type { SubscriptionDetection, SubscriptionPlan } from '@tallyo/core';
import { formatMoney } from '@tallyo/core';

export function SubscriptionManagerPanel(props: {
  detections: readonly SubscriptionDetection[];
  plans: readonly SubscriptionPlan[];
  onSave: (plan: SubscriptionPlan) => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Record<string, SubscriptionPlan>>({});
  const planFor = (detection: SubscriptionDetection) =>
    drafts[detection.merchant.toLowerCase()] ??
    props.plans.find(
      (plan) => plan.merchant.toLowerCase() === detection.merchant.toLowerCase(),
    ) ?? {
      merchant: detection.merchant,
      renewalOn: detection.nextExpectedOn,
      note: '',
    };

  return (
    <section className="card space-y-3" aria-label="Subscription Manager">
      <h3 className="font-semibold text-ink">Subscription Manager (F-16)</h3>
      {props.detections.length === 0 ? (
        <p className="text-xs text-ink-muted">No recurring subscriptions detected yet.</p>
      ) : (
        props.detections.map((detection) => {
          const plan = planFor(detection);
          const key = detection.merchant.toLowerCase();
          return (
            <div key={key} className="grid gap-2 border-t border-line-subtle pt-3 md:grid-cols-4">
              <div>
                <div className="font-semibold text-ink">{detection.merchant}</div>
                <div className="text-xs text-ink-muted">
                  {formatMoney(detection.averageAmountMinor)} · every {detection.intervalDays} days
                </div>
              </div>
              <label className="text-xs text-ink-muted">
                Renewal date
                <input
                  type="date"
                  aria-label={`${detection.merchant} renewal date`}
                  value={plan.renewalOn}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [key]: { ...plan, renewalOn: event.target.value },
                    }))
                  }
                  className="input mt-1 text-xs"
                />
              </label>
              <label className="text-xs text-ink-muted">
                Note
                <input
                  type="text"
                  aria-label={`${detection.merchant} subscription note`}
                  value={plan.note}
                  maxLength={500}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [key]: { ...plan, note: event.target.value },
                    }))
                  }
                  className="input mt-1 text-xs"
                />
              </label>
              <button
                type="button"
                onClick={() => void props.onSave(plan)}
                className="btn btn-secondary self-end text-xs"
              >
                Save Details
              </button>
            </div>
          );
        })
      )}
    </section>
  );
}
