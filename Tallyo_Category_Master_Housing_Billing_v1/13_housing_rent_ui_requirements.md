# Tallyo Housing & Rent Manager — UI and Product Requirements (v2)

## Agreement settings
Each property is an independent agreement. Show property name, occupancy type (rental/PG), status, start/end dates, monthly rent, security deposit, lock-in, notice period, minimum stay, issue timing, billing-cycle mode and due-date rule. Do not merge Gurugram 1RK and Noida Boys PG.

### Billing-cycle dropdown (per agreement)
Provide these options in the agreement setup and bill builder:
1. **Month-end: current month rent + current month bills** (`month_end_current_period`). Issue on the last calendar day. Rent and metered/variable charges use the same service month.
2. **Month-start: current month rent + previous month bills** (`month_start_previous_utilities`). Issue on the first calendar day. Rent uses the selected billing month; electricity and other configured utility charges use the previous month.
3. **Custom billing schedule** (`custom`). User selects issue day (1–28) and service-period offset per charge.
4. **Not configured** (`unconfigured`). Do not generate bills until the user selects a schedule.

Keep three dates distinct: invoice/issue date, service period, and actual payment date. `billing_month` refers to the month whose rent is being billed; it is not necessarily the utility-consumption month. Every bill item stores its own `service_period_start` and `service_period_end`.

## Charge type and unit dropdowns
Every rent bill line must select a pricing mode: Fixed amount / Meter reading / Per quantity / Per day / Per person / Per item. Unit dropdown: Flat amount / Unit / kWh / Litre / Cylinder / Day / Person / Item / Month. Store a default price per charge with effective-from/effective-to dates. Charge definitions can inherit the agreement's billing offset or specify a service-period offset of their own.

## Rent + itemised bill builder
Add-charge row contains charge name, category, pricing mode, unit, rate, effective date, service month/period, quantity or meter readings, calculated amount, and manual-override control.

- Rent: fixed / month, default ₹16,000 Gurugram or ₹8,000 Noida PG.
- Electricity: metered / unit, ₹11/unit Gurugram; ₹12/unit Noida PG.
- Water: fixed or per-unit meter.
- Gas: per cylinder or fixed.
- Maintenance: fixed / month.
- Internet: fixed / month.
- Parking: fixed / month or per day.
- Cleaning: per visit / item.
- Other: fixed, quantity or per item.

## Automatic calculations and manual entry
- Metered: `(current reading - previous reading) × rate`. Example: 52.0 → 67.5 at ₹11/unit = 15.5 units = ₹170.50.
- Quantity/day/person/item: `quantity × rate`.
- Fixed: configured flat amount.
- Manual entry: choose Fixed amount or enable manual override. Do not invent readings.
- Override: keep calculated amount and manual amount side by side; reason is mandatory (e.g. landlord rounded bill, previous balance, correction).
- Money is integer paise; meter readings and quantities are integer thousandths.

## Payment allocation and accounting
Payment can be allocated across rent, electricity and other bill items. Split-payment child lines must sum exactly to the actual cash/bank payment. Do not count group header and child lines twice. If a ₹5,000 advance is applied against rent, record it as a prepaid-rent asset credit and release that asset into rent expense for the covered month; do not silently assume it is a deposit.

Refundable security deposits are assets. Current deposit asset = paid - refunded - retained. Digital gold and SIPs are investments, not expenses. Internal transfers do not count as income or expense.

## Historical profile recommendations
- Gurugram 1RK is **suggested** as month-start current rent + previous-month utilities. Evidence: 4 Oct ₹16,170 is consistent with ₹16,000 rent + ₹170 previous-period electricity; 4 Nov ₹11,520 is consistent with ₹11,000 net rent + ₹520 previous-period electricity; 3 Dec ₹16,616 is consistent with ₹16,000 rent + ₹616 previous-period electricity. The ₹5,000 advance/credit treatment remains unresolved. Keep the mode pending user confirmation.
- Noida Boys PG remains `unconfigured`; it is historical/vacated and supplied data does not prove the bill timing.

## Guardrails
- Rate changes affect only bill periods inside effective dates; never recalculate issued/paid bills automatically.
- Meter readings must be non-decreasing within the same meter series; allow meter replacement/reset as a distinct meter identity or reset event.
- Do not derive electricity amount from rent payment residual unless user confirms.
- Do not infer contractual due dates from irregular historical payment dates.
- Do not auto-post ambiguous historic credits, deposits or payment differences; leave in review queue.


## Billing convention picker (required per agreement)

Every housing agreement must allow the user to choose one of the following conventions; do not assume the same pattern for all landlords or properties:

1. **Month-end: current rent + current-month bills.** Example: October rent is billed on 31 October together with October electricity/water/other metered charges.
2. **Month-start: current rent + previous-month bills.** Example: October rent is billed on 1 October together with September electricity/water/other metered charges.
3. **Custom schedule.** User chooses issue day (1–28) and service-period offset per charge (current month, previous month, or a custom offset where supported).
4. **Not configured.** Do not auto-generate bills until the user selects a convention.

The billing month always identifies the rent month. Each bill line stores its own service-period dates. Show invoice date and rent/utility periods before saving. Payment date is a separate field. Changes to the agreement convention affect future drafts only; issued/paid bills retain their original snapshots.

Gurugram is prefilled with the suggested month-start/previous-utilities pattern, marked **inferred - confirm with user**. Noida PG remains unconfigured.

Manual amount overrides must require a non-empty reason in UI, domain validation and database constraints/triggers.

New housing agreements default to **Not configured**. The user must explicitly choose a billing convention before Tallyo generates recurring bills; do not silently default new agreements to month-end.
