/** Deterministic housing charge calculator. Money is paise; quantity/readings use thousandths. */
export type PricingMode = 'fixed' | 'metered' | 'quantity' | 'per_day' | 'per_person' | 'per_item';
export type UnitCode =
  'flat' | 'unit' | 'kwh' | 'litre' | 'cylinder' | 'day' | 'person' | 'item' | 'month';

export interface ChargeCalculationInput {
  pricingMode: PricingMode;
  unitCode: UnitCode;
  rateMinor: number; // ₹11.00 = 1100 paise
  quantityMilli?: number; // 1.000 unit = 1000; 15.500 units = 15500
  previousReadingMilli?: number;
  currentReadingMilli?: number;
  manualOverride?: boolean;
  manualAmountMinor?: number;
  manualOverrideReason?: string;
}
export interface ChargeCalculationResult {
  quantityMilli: number | null;
  calculatedAmountMinor: number;
  amountMinor: number;
  isManualOverride: boolean;
}

function assertNonNegativeSafeInteger(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error(`${field} must be a non-negative safe integer`);
}
function roundHalfUpDiv(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) throw new Error('Invalid money calculation');
  return (numerator + denominator / 2n) / denominator;
}

export function calculateHousingCharge(input: ChargeCalculationInput): ChargeCalculationResult {
  assertNonNegativeSafeInteger(input.rateMinor, 'rateMinor');
  let quantityMilli: number | null = null;
  let calculatedAmountMinor: number;

  if (input.pricingMode === 'fixed') {
    calculatedAmountMinor = input.rateMinor;
  } else if (input.pricingMode === 'metered') {
    if (input.previousReadingMilli === undefined || input.currentReadingMilli === undefined) {
      throw new Error('Metered charges require previous and current meter readings');
    }
    assertNonNegativeSafeInteger(input.previousReadingMilli, 'previousReadingMilli');
    assertNonNegativeSafeInteger(input.currentReadingMilli, 'currentReadingMilli');
    if (input.currentReadingMilli < input.previousReadingMilli) {
      throw new Error('Current meter reading cannot be lower than previous reading');
    }
    quantityMilli = input.currentReadingMilli - input.previousReadingMilli;
    calculatedAmountMinor = Number(
      roundHalfUpDiv(BigInt(quantityMilli) * BigInt(input.rateMinor), 1000n),
    );
  } else {
    if (input.quantityMilli === undefined)
      throw new Error(`${input.pricingMode} charges require quantityMilli`);
    assertNonNegativeSafeInteger(input.quantityMilli, 'quantityMilli');
    quantityMilli = input.quantityMilli;
    calculatedAmountMinor = Number(
      roundHalfUpDiv(BigInt(quantityMilli) * BigInt(input.rateMinor), 1000n),
    );
  }

  if (!Number.isSafeInteger(calculatedAmountMinor))
    throw new Error('Calculated amount exceeds safe integer range');
  if (input.manualOverride) {
    if (input.manualAmountMinor === undefined)
      throw new Error('Manual override requires manualAmountMinor');
    assertNonNegativeSafeInteger(input.manualAmountMinor, 'manualAmountMinor');
    if (!input.manualOverrideReason || input.manualOverrideReason.trim().length === 0) {
      throw new Error('Manual override requires a non-empty reason');
    }
    return {
      quantityMilli,
      calculatedAmountMinor,
      amountMinor: input.manualAmountMinor,
      isManualOverride: true,
    };
  }
  return {
    quantityMilli,
    calculatedAmountMinor,
    amountMinor: calculatedAmountMinor,
    isManualOverride: false,
  };
}

// Sanity examples:
// 52.0 -> 67.5 at ₹11/unit = 15.5 units = ₹170.50 (17050 paise)
// 68.0 -> 115.3 at ₹11/unit = 47.3 units = ₹520.30 (52030 paise)
// 115.5 -> 171.5 at ₹11/unit = 56 units = ₹616.00 (61600 paise)
