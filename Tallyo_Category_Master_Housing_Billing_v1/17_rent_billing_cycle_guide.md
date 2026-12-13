# Tallyo Housing Billing Cycle Guide

## Why the billing convention matters

A rent invoice can combine the current month's rent with either the same month's utility charges or the previous month's utility charges. Tallyo must store the rent period and each charge's service period independently. The selected convention belongs to each housing agreement, not to the whole app.

## Convention A — month-end, current-period bills

- Invoice timing: last calendar day of the rent billing month.
- Rent service period: current billing month.
- Electricity, water and other metered charges: current billing month.
- Example: 30 September 2026 invoice = September rent + September electricity/water/other bills.

For the sample meter range 68.0 to 115.3 at ₹11/unit:

`(115.3 - 68.0) × ₹11 = 47.3 × ₹11 = ₹520.30`

## Convention B — month-start, previous-month utilities

- Invoice timing: first day of the rent billing month.
- Rent service period: current billing month.
- Electricity, water and other metered charges: previous calendar month.
- Example: 1 October 2026 invoice = October rent + September electricity/water/other bills.

For the sample meter range 52.0 to 67.5 at ₹11/unit:

`(67.5 - 52.0) × ₹11 = 15.5 × ₹11 = ₹170.50`

The illustrative total is ₹16,170.50 when October rent is ₹16,000. This is a sample calculation, not a claim that the historic paid amount was exactly that value.

## Convention C — custom

The user selects an invoice day from 1 to 28 and a service-period offset for each charge. For example, rent may cover October, electricity may cover September, and a fixed internet charge may cover October. The chosen issue day and each line's resolved service dates are saved on the bill.

## Not configured

Do not auto-generate recurring bills. Show a setup prompt. Historical agreements should not receive an inferred mode unless the user confirms it.

## Fields that must remain separate

| Field | Meaning |
|---|---|
| Billing month | Month whose rent is being billed |
| Invoice date | Date the bill is issued |
| Rent service period | Dates covered by the rent line |
| Charge service period | Dates covered by an individual electricity/water/etc. line |
| Due date | Date payment is due |
| Payment date | Date money was actually paid |

## Agreement defaults from the supplied records

| Property | Suggested setting | State |
|---|---|---|
| Gurugram 1RK | Month-start + previous-month utilities | Inferred from payments; user confirmation required |
| Noida Boys PG | Not configured | Historical/vacated; insufficient evidence |

Gurugram's October, November and December amounts appear consistent with month-start billing, but the 5,000 advance and payment differences require review. Do not auto-allocate those amounts. The full source payment history is in `06d_rent_payment_history_reconciliation.csv`.

## Reading the Gurugram sheet correctly (candidate interpretation)

The utility amount and meter readings are written on the rent-date row, but the paid amount on that date appears to contain the *previous row's* utility amount. Therefore the utility amount recorded on a row is tentatively linked to the next rent payment date, not the same row's payment date.

| Payment date | Payment composition candidate using sheet-entered amount | Meter formula for prior row | Review |
|---|---|---:|---|
| 4 Oct 2026 | ₹16,000 rent + ₹170 recorded on 23 Sep = ₹16,170 | ₹170.50 | ₹0.50 source/calculation difference |
| 4 Nov 2026 | ₹11,000 rent + ₹520 recorded on 4 Oct = ₹11,520 | ₹520.30 | ₹0.30 source/calculation difference; ₹5,000 advance may explain reduced rent |
| 3 Dec 2026 | ₹16,000 rent + ₹616 recorded on 4 Nov = ₹16,616 | ₹616.00 | Exact arithmetic match; no 3 Dec meter pair for January |

This is a strong temporal pattern, not final accounting approval. Keep the sheet amount, calculated meter amount, amount paid and candidate linkage as separate values. Ask the user to confirm the cycle and the ₹5,000 advance before allocating bills or ledger transactions. The 23 Sep ₹20,130 Rent+Deposit payment remains unresolved.

## Unresolved source-sheet summary values
The pasted sheet also includes an undated starting-meter value `950.2` and a summary row labelled `Month 1` with raw values `1117.5`, `167.3`, `2007.6`, and `9003.8` near the labels `Current bill` and `Month total`. The pasted table layout does not identify the columns reliably. These values are preserved in `06_housing_agreement_import.json` as unresolved source data and must not be used in meter calculations or bill allocation until the user clarifies the headers, reading date and billing period.

## Implementation guardrails

1. Keep money in integer paise and meter readings/quantities in integer thousandths.
2. Resolve periods using calendar dates in `Asia/Kolkata`; test year boundaries and leap years.
3. Save rate, reading, quantity, formula, service period and final amount snapshots on each bill item.
4. A charge can inherit the agreement offset or override it.
5. Changing agreement settings affects future drafts only; issued/paid bills remain unchanged.
6. A manual amount override must preserve the computed amount and require a non-empty reason.
7. Do not create bill allocations or ledger transactions from the prototype; production writes must use the domain service and transaction/change-log layer.

New agreements should default to `unconfigured`; the app must wait for the user to select a billing convention. The default is intentionally not month-end because different landlords use different cycles.
