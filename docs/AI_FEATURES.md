# Tallyo AI Features

Each feature tries the cheapest method first: rules, then an on-device model, then a free cloud LLM through the server. Every AI result is a suggestion the user confirms.

## Principles

1. **Rules first, AI second.** A deterministic rule that is right 90% of the time beats a model call.
2. **Opt-in.** Settings `ai_enabled` and `ai_cloud_enabled` default to off for cloud features.
3. **Minimum data.** Cloud calls receive aggregated numbers or a single redacted merchant string, never full histories.
4. **Confirm, don't commit.** AI output creates drafts; only the user's confirmation writes a transaction.
5. **Measure.** Log suggestion accepted or corrected, locally, to compute accuracy.

## Redaction before any cloud call

Remove or mask: account numbers, card numbers (any run of 8 or more digits), UPI IDs (`name@bank`), phone numbers, email addresses, and person names in free-text notes. Send only merchant text, amount bucket and category list. Unit-test the redactor with at least 20 real-looking samples.

## FR-11: Auto-categorization

Pipeline, stop at the first confident match:

1. **User rules:** `merchant_rules` pattern match (case-insensitive, normalized merchant). Confidence 1.0.
2. **History:** most frequent category for the same normalized merchant in the last 12 months, if it covers at least 80% of at least 3 past transactions.
3. **Built-in dictionary:** a bundled JSON of common Indian merchants (Swiggy, Zomato, Uber, Ola, Amazon, Flipkart, Jio, Airtel, IRCTC, and similar) mapped to default categories.
4. **On-device classifier:** TF-IDF plus logistic regression exported to JSON weights, trained locally from the user's corrected transactions. Use it when confidence is at least 0.7.
5. **Cloud fallback** (only if enabled): `POST /api/ai/categorize` with the redacted merchant and the category list.

When the user changes a suggested category, create or update a `merchant_rules` row and store the correction for retraining.

Merchant normalization: lowercase, strip digits and common suffixes (`pvt ltd`, `upi`, `pos`), collapse spaces.

## FR-12: Natural-language entry

Parse locally with rules first: amount (`450`, `4.5k`, `1,20,000`), date words (`today`, `yesterday`, `last friday`, `12 dec`), merchant (text after `on`, `at`, `to`, `from`), and account hints. If parsing is incomplete and cloud is enabled, call the LLM with this contract:

```text
System: You extract one financial transaction from a short message.
Return only JSON matching this schema, no prose:
{"amountMinor": integer or null, "currency": "INR", "occurredOn": "YYYY-MM-DD" or null,
 "merchant": string or null, "type": "expense" | "income" | "transfer",
 "categoryName": one of the provided names or null}
Use the provided today's date to resolve relative dates. If unsure, use null.
User: today=2026-12-07; categories=[...]; message="spent 450 on Swiggy yesterday"
```

Validate the response with Zod. Reject and fall back to the manual form on any schema failure.

## FR-13: Receipt scan

- Mobile: ML Kit text recognition on device. Desktop: Tesseract.js in a worker.
- Extract with rules: total (largest amount near `total`, `grand total`, `amount paid`), date (common formats), merchant (first non-numeric line).
- Show a draft form with the image thumbnail. Keep the original image on the device unless the user enables receipt sync.

## FR-14: Monthly summary

Build an aggregate object locally: totals by category, month-over-month change, top 5 merchants by spend, budget status, and unusual items. Send only that object.

```text
System: You write a short, plain-language monthly spending summary for one person.
Use only the numbers provided. Do not invent figures or give investment advice.
Format: 3 short paragraphs, then 3 bullet suggestions. Amounts are in rupees.
```

The app computes every number; the model only words them. Show the figures next to the text.

## FR-15: Forecast and safe-to-spend

Pure math in `packages/core`, no model:

- Project recurring items still due this month with their exact amounts.
- Estimate variable spend from the trailing 3-month daily average per category, excluding one-off outliers (above the 95th percentile).
- Safe-to-spend today = current balance - upcoming recurring items - (days left x average variable daily spend).
- Show a range using the 25th and 75th percentile of daily spend.

## FR-16: Anomaly and subscription detection

- **Duplicates:** same merchant and amount within 24 hours.
- **Unusual amount:** a transaction above the user's median plus 3 median absolute deviations for that merchant or category.
- **Subscriptions:** same merchant and similar amount (within 5%) at a regular interval of 7, 30 or 365 days for at least 3 occurrences.

## FR-17: Chat with your finances

Use tool calling, not raw data in the prompt. The model receives a list of safe query tools and the user's question; the app executes the tool locally and returns aggregates.

| Tool | Inputs | Returns |
|---|---|---|
| `spend_by_category` | month range | category totals |
| `top_merchants` | month range, limit | merchant totals |
| `compare_months` | month A, month B | per-category change |
| `account_balances` | none | balances |
| `transactions_search` | text, date range, limit up to 20 | redacted rows |

Prefer a local model (Ollama on desktop) when available; otherwise use the cloud proxy with the same tools.

## Cost and quota controls

- Cache cloud responses by hash of the (redacted) input.
- Limit to 10 cloud AI calls per user per day; return a clear message when exceeded.
- Provider keys live in Vercel environment variables. Keep the provider behind `CloudAiProvider` in `packages/ai` (`GeminiFreeProvider` for Google Gemini free tier and `OpenAiCompatibleProvider` for Groq, OpenRouter, or local Ollama) so it can be swapped without touching features.

## Evaluation

- Keep a fixture file of at least 200 labeled merchant strings and run categorization accuracy in CI; fail the build if top-1 accuracy drops by more than 3 points.
- Add unit tests for every parser with both normal and messy inputs (extra spaces, mixed case, lakh formatting).
