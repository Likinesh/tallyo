import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addDays,
  calculateHousingCharge,
  formatMoney,
  getMonthRange,
  isHousingRateEffectiveForPeriod,
  parseHousingQuantityMilli,
  parseMoney,
  resolveHousingBillPeriod,
  shiftMonthKey,
  toLocalDateString,
  toMonthKey,
} from '@tallyo/core';
import type { HousingChargeCalculation } from '@tallyo/core';
import {
  toHousingAgreementWriteInput,
  type HousingAgreement,
  type HousingBillItem,
  type HousingChargeDefinition,
  type TallyoClientBridge,
} from '@tallyo/ui';

type Section = 'overview' | 'bills' | 'deposits';
type ChargePreview = {
  calculation: HousingChargeCalculation;
  servicePeriod: { start: string; end: string };
  servicePeriodOffsetMonths: number;
  validRate: boolean;
  quantityMilli?: number;
  previous?: number;
  current?: number;
};

const BILLING_MODES = [
  ['month_end_current_period', 'Month-end: current rent + same-month bills'],
  ['month_start_previous_utilities', 'Month-start: current rent + previous-month bills'],
  ['custom', 'Custom issue day and service periods'],
  ['unconfigured', 'Not configured'],
] as const;
const PRICING_MODES = [
  ['fixed', 'Fixed amount'],
  ['metered', 'Meter reading'],
  ['quantity', 'Per quantity'],
  ['per_day', 'Per day'],
  ['per_person', 'Per person'],
  ['per_item', 'Per item'],
] as const;
const UNITS = [
  ['flat', 'Flat amount'],
  ['unit', 'Unit'],
  ['kwh', 'kWh'],
  ['litre', 'Litre'],
  ['cylinder', 'Cylinder'],
  ['day', 'Day'],
  ['person', 'Person'],
  ['item', 'Item'],
  ['month', 'Month'],
] as const;
const BILL_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft — not issued',
  issued: 'Issued — awaiting payment',
  part_paid: 'Part-paid — balance due',
  paid: 'Paid — settled',
  overdue: 'Overdue — payment late',
};

function localMonth(): string {
  return toMonthKey(toLocalDateString(Date.now(), -new Date().getTimezoneOffset()));
}

function moneyInputToMinor(value: string): number {
  return value.trim() ? parseMoney(value) : 0;
}

function statusClass(status: string): string {
  if (status === 'paid') return 'pill pill-gold';
  if (status === 'overdue') return 'pill pill-amber';
  return 'pill';
}

/** Desktop housing workflows backed by the local encrypted SQLite housing repository. */
export function HousingManagerPanel(props: { bridge: TallyoClientBridge }) {
  const api = props.bridge.housing;
  const queryClient = useQueryClient();
  const [section, setSection] = useState<Section>('overview');
  const [selectedAgreementId, setSelectedAgreementId] = useState('');
  const [selectedBillId, setSelectedBillId] = useState('');
  const [showNewAgreement, setShowNewAgreement] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [agreementName, setAgreementName] = useState('');
  const [occupancyType, setOccupancyType] = useState<'rental' | 'pg' | 'other'>('rental');
  const [monthlyRent, setMonthlyRent] = useState('');
  const [newAgreementMode, setNewAgreementMode] =
    useState<HousingAgreement['billingCycleMode']>('unconfigured');
  const [defaultDueAfterDays, setDefaultDueAfterDays] = useState('');
  const [customIssueDay, setCustomIssueDay] = useState('1');
  const [billingMonth, setBillingMonth] = useState(localMonth);
  const [chargeName, setChargeName] = useState('');
  const [chargeRate, setChargeRate] = useState('');
  const [chargeMode, setChargeMode] = useState<HousingChargeDefinition['pricingMode']>('fixed');
  const [chargeUnit, setChargeUnit] = useState<HousingChargeDefinition['unitCode']>('flat');
  const [chargeEffectiveFrom, setChargeEffectiveFrom] = useState('');
  const [chargeEffectiveTo, setChargeEffectiveTo] = useState('');
  const [chargeOffset, setChargeOffset] = useState('');
  const [lineChargeId, setLineChargeId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [previousReading, setPreviousReading] = useState('');
  const [currentReading, setCurrentReading] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() =>
    toLocalDateString(Date.now(), -new Date().getTimezoneOffset()),
  );
  const [paymentBy, setPaymentBy] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [allocationItemId, setAllocationItemId] = useState('');
  const [allocationAmount, setAllocationAmount] = useState('');
  const [prepaidDepositId, setPrepaidDepositId] = useState('');
  const [prepaidBillItemId, setPrepaidBillItemId] = useState('');
  const [prepaidAmount, setPrepaidAmount] = useState('');
  const [prepaidAppliedOn, setPrepaidAppliedOn] = useState(() =>
    toLocalDateString(Date.now(), -new Date().getTimezoneOffset()),
  );
  const [depositType, setDepositType] = useState<
    'security' | 'key' | 'utility' | 'prepaid_rent' | 'other'
  >('security');
  const [depositDue, setDepositDue] = useState('');
  const [depositPaid, setDepositPaid] = useState('');
  const [depositDate, setDepositDate] = useState('');
  const [depositNotes, setDepositNotes] = useState('');

  // Edit & remove state for agreements, charge definitions, and bills
  const [editingAgreement, setEditingAgreement] = useState(false);
  const [editPropName, setEditPropName] = useState('');
  const [editOccupancyType, setEditOccupancyType] =
    useState<HousingAgreement['occupancyType']>('rental');
  const [editAgreementStatus, setEditAgreementStatus] =
    useState<HousingAgreement['status']>('active');
  const [editAgreementRent, setEditAgreementRent] = useState('');
  const [editAgreementNotes, setEditAgreementNotes] = useState('');
  const [confirmDeleteAgreement, setConfirmDeleteAgreement] = useState(false);

  const [editingChargeId, setEditingChargeId] = useState<string | null>(null);
  const [editChargeName, setEditChargeName] = useState('');
  const [editChargeMode, setEditChargeMode] =
    useState<HousingChargeDefinition['pricingMode']>('fixed');
  const [editChargeUnit, setEditChargeUnit] = useState<HousingChargeDefinition['unitCode']>('flat');
  const [editChargeRate, setEditChargeRate] = useState('');

  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [editBillInvoiceOn, setEditBillInvoiceOn] = useState('');
  const [editBillDueOn, setEditBillDueOn] = useState('');

  const agreementsQuery = useQuery({
    queryKey: ['housing', 'agreements'],
    queryFn: () => api?.listAgreements() ?? Promise.resolve([]),
    enabled: Boolean(api),
  });
  const agreements = agreementsQuery.data ?? [];
  const agreement =
    agreements.find((row) => row.id === selectedAgreementId) ?? agreements[0] ?? null;
  const activeAgreementId = agreement?.id ?? '';
  const chargesQuery = useQuery({
    queryKey: ['housing', 'charges', activeAgreementId],
    queryFn: () => api?.listChargeDefinitions(activeAgreementId) ?? Promise.resolve([]),
    enabled: Boolean(api && activeAgreementId),
  });
  const billsQuery = useQuery({
    queryKey: ['housing', 'bills', activeAgreementId],
    queryFn: () => api?.listBills(activeAgreementId) ?? Promise.resolve([]),
    enabled: Boolean(api && activeAgreementId),
  });
  const depositsQuery = useQuery({
    queryKey: ['housing', 'deposits', activeAgreementId],
    queryFn: () => api?.listDeposits(activeAgreementId) ?? Promise.resolve([]),
    enabled: Boolean(api && activeAgreementId),
  });
  const charges = chargesQuery.data ?? [];
  const bills = billsQuery.data ?? [];
  const deposits = depositsQuery.data ?? [];
  const bill =
    bills.find((row) => row.id === selectedBillId) ??
    bills.find((row) => row.status === 'draft') ??
    bills[0] ??
    null;
  const itemsQuery = useQuery({
    queryKey: ['housing', 'bill-items', bill?.id],
    queryFn: () => (api && bill ? api.listBillItems(bill.id) : Promise.resolve([])),
    enabled: Boolean(api && bill),
  });
  const paymentsQuery = useQuery({
    queryKey: ['housing', 'payments', bill?.id],
    queryFn: () => (api && bill ? api.listPayments(bill.id) : Promise.resolve([])),
    enabled: Boolean(api && bill && bill.status !== 'draft'),
  });
  const items = itemsQuery.data ?? [];
  const prepaidDeposits = deposits.filter(
    (row) =>
      row.depositType === 'prepaid_rent' &&
      row.paidMinor - row.refundedMinor - row.retainedMinor - row.appliedMinor > 0,
  );
  const rentItems = items.filter((item) =>
    charges.some((charge) => charge.id === item.chargeDefinitionId && charge.code === 'rent'),
  );
  const currentMonth = localMonth();
  const thisMonthBills = bills.filter((row) => row.billingMonth === currentMonth);
  const billedMinor = thisMonthBills.reduce((sum, row) => sum + row.totalMinor, 0);
  const openMinor = bills
    .filter((row) => row.status !== 'paid')
    .reduce((sum, row) => sum + Math.max(0, row.totalMinor - row.paidMinor), 0);
  const depositAssetsMinor = deposits.reduce(
    (sum, row) =>
      sum + Math.max(0, row.paidMinor - row.refundedMinor - row.retainedMinor - row.appliedMinor),
    0,
  );

  const canGenerateBill = Boolean(
    agreement && agreement.billingCycleMode !== 'unconfigured' && agreement.billingCycleConfirmed,
  );
  const selectedCharge = charges.find((row) => row.id === lineChargeId) ?? null;
  const linePreview = useMemo<ChargePreview | { error: string } | null>(() => {
    if (!agreement || !bill || !selectedCharge) return null;
    try {
      const previous =
        selectedCharge.pricingMode === 'metered'
          ? parseHousingQuantityMilli(previousReading)
          : undefined;
      const current =
        selectedCharge.pricingMode === 'metered'
          ? parseHousingQuantityMilli(currentReading)
          : undefined;
      const quantityMilli =
        selectedCharge.pricingMode === 'fixed' || selectedCharge.pricingMode === 'metered'
          ? undefined
          : parseHousingQuantityMilli(quantity);
      const calculation = calculateHousingCharge({
        pricingMode: selectedCharge.pricingMode,
        rateMinor: selectedCharge.rateMinor,
        previousReadingMilli: previous,
        currentReadingMilli: current,
        quantityMilli,
        manualAmountMinor: manualAmount.trim() ? moneyInputToMinor(manualAmount) : null,
        overrideReason,
      });
      const defaultOffset =
        selectedCharge.code.toLowerCase() === 'rent'
          ? agreement.rentPeriodOffsetMonths
          : agreement.meteredPeriodOffsetMonths;
      const servicePeriodOffsetMonths = selectedCharge.servicePeriodOffsetMonths ?? defaultOffset;
      const serviceMonth = shiftMonthKey(bill.billingMonth ?? '', servicePeriodOffsetMonths);
      const servicePeriod = getMonthRange(serviceMonth);
      const validRate = isHousingRateEffectiveForPeriod({
        effectiveFrom: selectedCharge.effectiveFrom,
        effectiveTo: selectedCharge.effectiveTo,
        periodStart: servicePeriod.start,
        periodEnd: servicePeriod.end,
      });
      return {
        calculation,
        servicePeriod,
        servicePeriodOffsetMonths,
        validRate,
        quantityMilli,
        previous,
        current,
      };
    } catch (previewError) {
      return {
        error: previewError instanceof Error ? previewError.message : 'Check the charge inputs.',
      };
    }
  }, [
    agreement,
    bill,
    selectedCharge,
    previousReading,
    currentReading,
    quantity,
    manualAmount,
    overrideReason,
  ]);

  async function refreshHousing(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['housing'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }

  async function saveAgreementEdits(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !agreement) return;
    setError('');
    setNotice('');
    try {
      await api.updateAgreement(
        agreement.id,
        toHousingAgreementWriteInput(agreement, {
          propertyName: editPropName.trim(),
          occupancyType: editOccupancyType,
          status: editAgreementStatus,
          monthlyRentMinor: moneyInputToMinor(editAgreementRent),
          notes: editAgreementNotes.trim() || null,
        }),
      );
      setEditingAgreement(false);
      setNotice('Agreement updated.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update the agreement.');
    }
  }

  async function handleDeleteAgreement(): Promise<void> {
    if (!api?.deleteAgreement || !agreement) return;
    setError('');
    setNotice('');
    try {
      const removedName = agreement.propertyName;
      await api.deleteAgreement(agreement.id);
      setSelectedAgreementId('');
      setSelectedBillId('');
      setConfirmDeleteAgreement(false);
      setEditingAgreement(false);
      setNotice(`Removed agreement "${removedName}".`);
      await refreshHousing();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Could not remove the agreement.',
      );
    }
  }

  async function saveChargeEdit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api?.updateChargeDefinition || !editingChargeId) return;
    setError('');
    setNotice('');
    try {
      await api.updateChargeDefinition(editingChargeId, {
        name: editChargeName.trim(),
        pricingMode: editChargeMode,
        unitCode: editChargeUnit,
        rateMinor: moneyInputToMinor(editChargeRate),
      });
      setEditingChargeId(null);
      setNotice('Charge rate updated.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update charge rate.');
    }
  }

  async function handleDeleteCharge(chargeId: string, chargeTitle: string): Promise<void> {
    if (!api?.deleteChargeDefinition) return;
    setError('');
    setNotice('');
    try {
      await api.deleteChargeDefinition(chargeId);
      if (editingChargeId === chargeId) setEditingChargeId(null);
      setNotice(`Removed charge rate "${chargeTitle}".`);
      await refreshHousing();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Could not remove charge rate.',
      );
    }
  }

  async function saveBillEdits(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api?.updateBill || !editingBillId) return;
    setError('');
    setNotice('');
    try {
      await api.updateBill(editingBillId, {
        invoiceOn: editBillInvoiceOn || null,
        dueOn: editBillDueOn || null,
      });
      setEditingBillId(null);
      setNotice('Housing bill dates updated.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update bill.');
    }
  }

  async function handleDeleteBill(targetBillId: string, label: string): Promise<void> {
    if (!api?.deleteBill) return;
    setError('');
    setNotice('');
    try {
      await api.deleteBill(targetBillId);
      if (selectedBillId === targetBillId) setSelectedBillId('');
      if (editingBillId === targetBillId) setEditingBillId(null);
      setNotice(`Removed housing bill (${label}).`);
      await refreshHousing();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not remove bill.');
    }
  }

  async function removeDraftBillItem(itemId: string): Promise<void> {
    if (!api || !bill || bill.status !== 'draft') return;
    setError('');
    setNotice('');
    try {
      const remaining = items
        .filter((row) => row.id !== itemId)
        .map((row) => ({
          chargeDefinitionId: row.chargeDefinitionId,
          name: row.name,
          pricingMode: row.pricingMode,
          unitCode: row.unitCode,
          servicePeriodStart: row.servicePeriodStart,
          servicePeriodEnd: row.servicePeriodEnd,
          servicePeriodOffsetMonths: row.servicePeriodOffsetMonths,
          previousReadingMilli: row.previousReadingMilli,
          currentReadingMilli: row.currentReadingMilli,
          quantityMilli: row.quantityMilli,
          rateMinor: row.rateMinor,
          calculatedAmountMinor: row.calculatedAmountMinor,
          manualAmountMinor: row.manualAmountMinor,
          amountMinor: row.amountMinor,
          isManualOverride: row.isManualOverride,
          overrideReason: row.overrideReason,
          categoryId: row.categoryId,
          calculationSnapshotJson: row.calculationSnapshotJson,
        }));
      await api.replaceDraftBillItems(bill.id, remaining);
      setNotice('Removed line item from draft bill.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not remove line item.');
    }
  }

  async function handleDeleteDeposit(depositId: string): Promise<void> {
    if (!api?.deleteDeposit) return;
    setError('');
    setNotice('');
    try {
      await api.deleteDeposit(depositId);
      setNotice('Removed deposit/asset record.');
      await refreshHousing();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Could not remove asset record.',
      );
    }
  }

  async function createAgreement(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api) return;
    setError('');
    setNotice('');
    try {
      const rentMinor = moneyInputToMinor(monthlyRent);
      const timing =
        newAgreementMode === 'month_end_current_period'
          ? 'month_end'
          : newAgreementMode === 'month_start_previous_utilities'
            ? 'month_start'
            : newAgreementMode === 'custom'
              ? 'custom_day'
              : 'month_end';
      const created = await api.createAgreement({
        propertyName: agreementName.trim(),
        occupancyType,
        monthlyRentMinor: rentMinor,
        billingCycleMode: newAgreementMode,
        billingCycleConfirmed: newAgreementMode !== 'unconfigured',
        billingIssueTiming: timing,
        billingIssueDay:
          newAgreementMode === 'custom'
            ? Number(customIssueDay)
            : newAgreementMode === 'month_start_previous_utilities'
              ? 1
              : null,
        defaultDueAfterDays: defaultDueAfterDays.trim() ? Number(defaultDueAfterDays) : null,
        rentPeriodOffsetMonths: 0,
        meteredPeriodOffsetMonths: newAgreementMode === 'month_start_previous_utilities' ? -1 : 0,
        status: 'active',
        currency: 'INR',
      });
      setSelectedAgreementId(created.id);
      setShowNewAgreement(false);
      setAgreementName('');
      setMonthlyRent('');
      setDefaultDueAfterDays('');
      setNewAgreementMode('unconfigured');
      setNotice('Agreement saved to this device.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save the agreement.');
    }
  }

  async function addSuggestedProfiles(): Promise<void> {
    if (!api) return;
    setError('');
    setNotice('');
    try {
      let gurugram = agreements.find((row) => row.propertyName === 'Gurugram 1RK');
      if (!gurugram) {
        gurugram = await api.createAgreement({
          propertyName: 'Gurugram 1RK',
          occupancyType: 'rental',
          status: 'active',
          monthlyRentMinor: 1_600_000,
          securityDepositDueMinor: 1_600_000,
          billingCycleMode: 'month_start_previous_utilities',
          billingCycleConfirmed: false,
          billingIssueTiming: 'month_start',
          billingIssueDay: 1,
          rentPeriodOffsetMonths: 0,
          meteredPeriodOffsetMonths: -1,
          currency: 'INR',
          notes:
            'Suggested month-start/current-rent + previous-month-utilities profile. Pattern match requires confirmation. ₹5,000 advance, historical payment rows, and meter-reading alignment are intentionally not auto-posted.',
        });
      }
      let noida = agreements.find((row) => row.propertyName === 'Noida Boys PG');
      if (!noida) {
        noida = await api.createAgreement({
          propertyName: 'Noida Boys PG',
          occupancyType: 'pg',
          status: 'vacated',
          startOn: '2026-08-20',
          endOn: '2026-09-19',
          monthlyRentMinor: 800_000,
          securityDepositDueMinor: 400_000,
          billingCycleMode: 'unconfigured',
          billingCycleConfirmed: false,
          billingIssueTiming: 'month_end',
          currency: 'INR',
          notes:
            'Historical PG profile. Supplied records do not establish its billing convention. Historical payment allocation remains a review task.',
        });
      }
      const ensureRate = async (
        agreementId: string,
        input: {
          code: string;
          name: string;
          pricingMode: HousingChargeDefinition['pricingMode'];
          unitCode: HousingChargeDefinition['unitCode'];
          rateMinor: number;
          effectiveFrom?: string | null;
          effectiveTo?: string | null;
        },
      ) => {
        const existingRates = await api.listChargeDefinitions(agreementId);
        if (
          existingRates.some(
            (row) => row.code === input.code && row.effectiveFrom === (input.effectiveFrom ?? null),
          )
        )
          return;
        await api.createChargeDefinition({
          agreementId,
          ...input,
          effectiveFrom: input.effectiveFrom ?? null,
          effectiveTo: input.effectiveTo ?? null,
          categoryId: null,
          servicePeriodOffsetMonths: null,
          notes: 'Imported as a suggested rate; verify against current agreement documents.',
        });
      };
      await ensureRate(gurugram.id, {
        code: 'rent',
        name: 'Rent',
        pricingMode: 'fixed',
        unitCode: 'month',
        rateMinor: 1_600_000,
        effectiveFrom: '2026-09-01',
      });
      await ensureRate(gurugram.id, {
        code: 'electricity',
        name: 'Electricity',
        pricingMode: 'metered',
        unitCode: 'kwh',
        rateMinor: 1100,
        effectiveFrom: '2026-09-01',
      });
      await ensureRate(noida.id, {
        code: 'rent',
        name: 'Rent',
        pricingMode: 'fixed',
        unitCode: 'month',
        rateMinor: 800_000,
        effectiveFrom: '2026-08-20',
        effectiveTo: '2026-09-19',
      });
      await ensureRate(noida.id, {
        code: 'electricity',
        name: 'Electricity',
        pricingMode: 'metered',
        unitCode: 'kwh',
        rateMinor: 1200,
        effectiveFrom: '2026-08-20',
        effectiveTo: '2026-09-19',
      });
      setSelectedAgreementId(gurugram.id);
      setNotice(
        'Suggested agreements and rates added. Gurugram billing is pending confirmation; Noida remains unconfigured. No historical payments or meter readings were posted.',
      );
      await refreshHousing();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : 'Could not add the suggested profiles.',
      );
    }
  }

  async function updateBillingMode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !agreement) return;
    setError('');
    setNotice('');
    try {
      const mode = event.currentTarget.elements.namedItem('billing-mode') as HTMLSelectElement;
      const issue = event.currentTarget.elements.namedItem('issue-day') as HTMLInputElement | null;
      const dueAfter = event.currentTarget.elements.namedItem(
        'due-after-days',
      ) as HTMLInputElement | null;
      const selectedMode = mode.value as HousingAgreement['billingCycleMode'];
      const timing =
        selectedMode === 'month_end_current_period'
          ? 'month_end'
          : selectedMode === 'month_start_previous_utilities'
            ? 'month_start'
            : selectedMode === 'custom'
              ? 'custom_day'
              : 'month_end';
      await api.updateAgreement(
        agreement.id,
        toHousingAgreementWriteInput(agreement, {
          billingCycleMode: selectedMode,
          billingCycleConfirmed: selectedMode !== 'unconfigured',
          billingIssueTiming: timing,
          billingIssueDay:
            selectedMode === 'custom'
              ? Number(issue?.value ?? 0)
              : selectedMode === 'month_start_previous_utilities'
                ? 1
                : null,
          defaultDueAfterDays: dueAfter?.value ? Number(dueAfter.value) : null,
          meteredPeriodOffsetMonths:
            selectedMode === 'month_start_previous_utilities'
              ? -1
              : agreement.meteredPeriodOffsetMonths,
        }),
      );
      setNotice('Billing convention updated. Existing issued bills are unchanged.');
      await refreshHousing();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : 'Could not update the billing convention.',
      );
    }
  }

  async function createCharge(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !agreement) return;
    setError('');
    setNotice('');
    try {
      await api.createChargeDefinition({
        agreementId: agreement.id,
        code: chargeName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, ''),
        name: chargeName.trim(),
        pricingMode: chargeMode,
        unitCode: chargeUnit,
        rateMinor: moneyInputToMinor(chargeRate),
        effectiveFrom: chargeEffectiveFrom || null,
        effectiveTo: chargeEffectiveTo || null,
        servicePeriodOffsetMonths: chargeOffset.trim() ? Number(chargeOffset) : null,
        categoryId: null,
        notes: null,
      });
      setChargeName('');
      setChargeRate('');
      setChargeEffectiveFrom('');
      setChargeEffectiveTo('');
      setChargeOffset('');
      setNotice('Rate saved. Future bills use this rate only within its effective dates.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this charge.');
    }
  }

  async function createBill(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !agreement) return;
    setError('');
    setNotice('');
    try {
      const created = await api.createDraftBill({ agreementId: agreement.id, billingMonth });
      setSelectedBillId(created.id);
      setNotice(
        `Draft for ${created.billingMonth ?? billingMonth} created. Add and review its line items before issue.`,
      );
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not create the draft bill.');
    }
  }

  async function addBillItem(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !bill || !selectedCharge || !linePreview || !('calculation' in linePreview)) return;
    setError('');
    setNotice('');
    try {
      if (!linePreview.validRate)
        throw new Error(
          'The selected rate is not effective for this full service period. Add or choose a rate that covers the service dates.',
        );
      const line = {
        chargeDefinitionId: selectedCharge.id,
        name: selectedCharge.name,
        pricingMode: selectedCharge.pricingMode,
        unitCode: selectedCharge.unitCode,
        rateMinor: selectedCharge.rateMinor,
        calculatedAmountMinor: linePreview.calculation.calculatedAmountMinor,
        manualAmountMinor: linePreview.calculation.manualAmountMinor,
        amountMinor: linePreview.calculation.amountMinor,
        isManualOverride: linePreview.calculation.isManualOverride,
        overrideReason: linePreview.calculation.overrideReason,
        categoryId: selectedCharge.categoryId,
        servicePeriodStart: linePreview.servicePeriod.start,
        servicePeriodEnd: linePreview.servicePeriod.end,
        servicePeriodOffsetMonths: linePreview.servicePeriodOffsetMonths,
        previousReadingMilli: linePreview.previous ?? null,
        currentReadingMilli: linePreview.current ?? null,
        quantityMilli:
          linePreview.quantityMilli ??
          (linePreview.previous !== undefined && linePreview.current !== undefined
            ? linePreview.current - linePreview.previous
            : null),
        calculationSnapshotJson: JSON.stringify({
          formula: linePreview.calculation.formula,
          rateMinor: selectedCharge.rateMinor,
          rateEffectiveFrom: selectedCharge.effectiveFrom,
          rateEffectiveTo: selectedCharge.effectiveTo,
          servicePeriod: linePreview.servicePeriod,
          quantityMilli: linePreview.quantityMilli ?? null,
          previousReadingMilli: linePreview.previous ?? null,
          currentReadingMilli: linePreview.current ?? null,
          calculatedAmountMinor: linePreview.calculation.calculatedAmountMinor,
          manualAmountMinor: linePreview.calculation.manualAmountMinor,
          overrideReason: linePreview.calculation.overrideReason,
        }),
      } satisfies Omit<HousingBillItem, 'id' | 'billId'>;
      await api.replaceDraftBillItems(bill.id, [...items, line]);
      setNotice(
        `${selectedCharge.name} added to the draft. The calculated and final amounts are retained separately.`,
      );
      setQuantity('');
      setPreviousReading('');
      setCurrentReading('');
      setManualAmount('');
      setOverrideReason('');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not add this bill line.');
    }
  }

  async function issueBill(): Promise<void> {
    if (!api || !bill) return;
    setError('');
    setNotice('');
    try {
      await api.issueBill(bill.id);
      setNotice('Bill issued. Its line items and rate snapshots are now locked.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Bill could not be issued.');
    }
  }

  async function recordPayment(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !bill) return;
    setError('');
    setNotice('');
    try {
      const amountMinor = moneyInputToMinor(paymentAmount);
      const allocationMinor = allocationAmount.trim() ? moneyInputToMinor(allocationAmount) : 0;
      const payment = await api.recordPayment({
        billId: bill.id,
        paidOn: paymentDate,
        amountMinor,
        paidBy: paymentBy.trim() || null,
        paymentMethod: paymentMethod.trim() || null,
        allocation:
          allocationItemId && allocationMinor > 0
            ? { billItemId: allocationItemId, amountMinor: allocationMinor }
            : null,
      });
      setPaymentAmount('');
      setPaymentBy('');
      setPaymentMethod('');
      setAllocationAmount('');
      setNotice(
        `Payment of ${formatMoney(payment.amountMinor, { currency: bill.currency })} recorded${allocationItemId ? ' with its selected line allocation' : ' as unallocated'}.`,
      );
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not record the payment.');
    }
  }

  async function applyPrepaidRent(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !bill || !prepaidDepositId || !prepaidBillItemId) return;
    setError('');
    setNotice('');
    try {
      const credit = await api.applyPrepaidRentCredit({
        depositId: prepaidDepositId,
        billId: bill.id,
        billItemId: prepaidBillItemId,
        amountMinor: moneyInputToMinor(prepaidAmount),
        appliedOn: prepaidAppliedOn,
      });
      setPrepaidAmount('');
      setNotice(
        `${formatMoney(credit.amountMinor, { currency: bill.currency })} prepaid rent applied to a rent line. The asset and outstanding bill balance were reduced together; no new cash receipt was recorded.`,
      );
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not apply prepaid rent.');
    }
  }

  async function createDeposit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!api || !agreement) return;
    setError('');
    setNotice('');
    try {
      await api.createDeposit({
        agreementId: agreement.id,
        depositType,
        dueMinor: moneyInputToMinor(depositDue),
        paidMinor: moneyInputToMinor(depositPaid),
        paidOn: depositDate || null,
        notes: depositNotes.trim() || null,
      });
      setDepositDue('');
      setDepositPaid('');
      setDepositDate('');
      setDepositNotes('');
      setNotice('Deposit or prepaid-rent asset recorded. It is not included in expense totals.');
      await refreshHousing();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this asset.');
    }
  }

  if (!api)
    return (
      <section className="card" aria-label="Housing Manager">
        <h2 className="text-xl font-semibold">Housing Manager</h2>
        <p className="mt-2 text-sm text-ink-muted">
          Housing records are available in the desktop local vault.
        </p>
      </section>
    );

  return (
    <section className="space-y-5" aria-label="Housing Manager">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="kpi-label">Property records · separate from everyday spending</p>
          <h2 className="mt-2 text-3xl font-semibold text-balance">Housing Manager</h2>
          <p className="mt-2 max-w-3xl text-sm text-ink-muted leading-relaxed">
            Manage independent rental agreements, itemized bills, payments, and refundable or
            prepaid assets. Bill totals stay separate from ledger spending until an actual payment
            is recorded.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              if (!api.importRecommendedAgreements) {
                await addSuggestedProfiles();
                return;
              }
              try {
                const res = await api.importRecommendedAgreements();
                await refreshHousing();
                setNotice(
                  res.createdCount > 0
                    ? `Imported ${res.createdCount} preset agreement(s). Confirm billing convention before issuing bills.`
                    : 'Recommended 06 housing presets are already loaded.',
                );
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to import presets.');
              }
            }}
          >
            Import Sample Presets
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowNewAgreement((shown) => !shown)}
            aria-expanded={showNewAgreement}
          >
            {showNewAgreement ? 'Close agreement form' : 'Add agreement'}
          </button>
        </div>
      </header>

      <div
        className="rounded-xl border border-line bg-raised px-4 py-3 text-sm text-ink-2"
        role="note"
      >
        Housing is an additive Tallyo module. These records are saved in this device&apos;s
        encrypted SQLite vault and are not currently included in cloud sync. The finance app&apos;s
        existing sync uses HTTPS, but its server receives readable change payloads; it is not
        end-to-end encrypted.
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/60 bg-raised px-4 py-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="rounded-lg border border-positive/40 bg-raised px-4 py-3 text-sm text-positive"
        >
          {notice}
        </p>
      ) : null}

      {showNewAgreement ? (
        <form
          className="card grid gap-4 md:grid-cols-2"
          onSubmit={(event) => void createAgreement(event)}
          aria-label="New housing agreement"
        >
          <div className="md:col-span-2">
            <h3 className="text-lg font-semibold">New agreement</h3>
            <p className="mt-1 text-sm text-ink-muted">
              Each property gets its own billing convention. New agreements start with bill
              generation disabled.
            </p>
          </div>
          <label className="space-y-1 text-sm font-medium">
            Property name
            <input
              className="input mt-1"
              required
              maxLength={160}
              value={agreementName}
              onChange={(event) => setAgreementName(event.target.value)}
              placeholder="e.g. Apartment 4B"
            />
          </label>
          <label className="space-y-1 text-sm font-medium">
            Occupancy type
            <select
              className="input mt-1"
              value={occupancyType}
              onChange={(event) => setOccupancyType(event.target.value as typeof occupancyType)}
            >
              <option value="rental">Rental</option>
              <option value="pg">Paying guest (PG)</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium">
            Monthly rent (₹)
            <input
              className="input mt-1"
              inputMode="decimal"
              value={monthlyRent}
              onChange={(event) => setMonthlyRent(event.target.value)}
              placeholder="0.00"
            />
          </label>
          <label className="space-y-1 text-sm font-medium">
            Billing convention
            <select
              className="input mt-1"
              value={newAgreementMode}
              onChange={(event) =>
                setNewAgreementMode(event.target.value as HousingAgreement['billingCycleMode'])
              }
            >
              {BILLING_MODES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium">
            Due after invoice (days)
            <input
              className="input mt-1"
              type="number"
              min="0"
              max="90"
              value={defaultDueAfterDays}
              onChange={(event) => setDefaultDueAfterDays(event.target.value)}
              placeholder="Leave blank for no due date"
            />
            <span className="mt-1 block text-xs font-normal text-ink-muted">
              0–90 days after the invoice date.
            </span>
          </label>
          {newAgreementMode === 'custom' ? (
            <label className="space-y-1 text-sm font-medium">
              Invoice issue day (1–28)
              <input
                className="input mt-1"
                type="number"
                min="1"
                max="28"
                required
                value={customIssueDay}
                onChange={(event) => setCustomIssueDay(event.target.value)}
              />
            </label>
          ) : null}
          <div className="flex items-end justify-end md:col-span-2">
            <button type="submit" className="btn btn-primary">
              Save agreement
            </button>
          </div>
        </form>
      ) : null}

      {agreementsQuery.isLoading ? (
        <p role="status" className="card text-sm text-ink-muted">
          Loading local agreements…
        </p>
      ) : null}
      {agreementsQuery.isError ? (
        <p role="alert" className="card text-sm text-danger">
          Could not load housing agreements.
        </p>
      ) : null}
      {agreements.length > 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-2"
              aria-label="Select property agreement"
            >
              {agreements.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className={`btn ${row.id === activeAgreementId ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setSelectedAgreementId(row.id);
                    setSelectedBillId('');
                    setEditingAgreement(false);
                    setConfirmDeleteAgreement(false);
                    setEditingBillId(null);
                  }}
                >
                  {row.propertyName}
                  <span className="sr-only">, {row.status}</span>
                </button>
              ))}
            </div>
            {agreement ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() => {
                    setEditingAgreement((prev) => !prev);
                    setConfirmDeleteAgreement(false);
                    setEditPropName(agreement.propertyName);
                    setEditOccupancyType(agreement.occupancyType);
                    setEditAgreementStatus(agreement.status);
                    setEditAgreementRent(String(agreement.monthlyRentMinor / 100));
                    setEditAgreementNotes(agreement.notes ?? '');
                  }}
                >
                  {editingAgreement ? 'Cancel edit' : 'Edit property'}
                </button>
                {api.deleteAgreement ? (
                  confirmDeleteAgreement ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDeleteAgreement()}
                        className="btn btn-secondary text-xs font-semibold text-danger-text"
                      >
                        Confirm remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAgreement(false)}
                        className="btn btn-secondary text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAgreement(true)}
                      className="btn btn-secondary text-xs text-danger-text"
                    >
                      Remove property
                    </button>
                  )
                ) : null}
              </div>
            ) : null}
          </div>

          {editingAgreement && agreement ? (
            <form
              className="card grid gap-3 md:grid-cols-4"
              onSubmit={(event) => void saveAgreementEdits(event)}
              aria-label="Edit housing agreement"
            >
              <label className="text-sm font-medium">
                Property name
                <input
                  className="input mt-1"
                  required
                  maxLength={160}
                  value={editPropName}
                  onChange={(e) => setEditPropName(e.target.value)}
                />
              </label>
              <label className="text-sm font-medium">
                Occupancy type
                <select
                  className="input mt-1"
                  value={editOccupancyType}
                  onChange={(e) =>
                    setEditOccupancyType(e.target.value as HousingAgreement['occupancyType'])
                  }
                >
                  <option value="rental">Rental</option>
                  <option value="pg">PG</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="text-sm font-medium">
                Agreement status
                <select
                  className="input mt-1"
                  value={editAgreementStatus}
                  onChange={(e) =>
                    setEditAgreementStatus(e.target.value as HousingAgreement['status'])
                  }
                >
                  <option value="active">Active</option>
                  <option value="draft">Draft</option>
                  <option value="notice_given">Notice given</option>
                  <option value="vacated">Vacated</option>
                  <option value="closed">Closed</option>
                </select>
              </label>
              <label className="text-sm font-medium">
                Monthly rent (₹)
                <input
                  className="input mt-1"
                  inputMode="decimal"
                  value={editAgreementRent}
                  onChange={(e) => setEditAgreementRent(e.target.value)}
                />
              </label>
              <label className="text-sm font-medium md:col-span-3">
                Notes
                <input
                  className="input mt-1"
                  maxLength={2000}
                  value={editAgreementNotes}
                  onChange={(e) => setEditAgreementNotes(e.target.value)}
                />
              </label>
              <div className="flex items-end gap-2">
                <button type="submit" className="btn btn-primary text-sm">
                  Save changes
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : !showNewAgreement && !agreementsQuery.isLoading ? (
        <div className="card space-y-3">
          <h3 className="font-semibold">No housing agreements yet</h3>
          <p className="text-sm text-ink-muted">
            Add a property to start managing bills and deposit assets. New agreements have bill
            generation disabled until the convention is selected.
          </p>
          <p className="text-sm text-ink-muted">
            Use the supplied history as suggested profiles: Gurugram&apos;s month-start pattern
            needs confirmation; Noida remains unconfigured. Historical payments and meter readings
            stay out of the ledger until reviewed.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void addSuggestedProfiles()}
          >
            Add suggested Gurugram and Noida profiles
          </button>
        </div>
      ) : null}

      {agreement ? (
        <>
          <nav
            className="flex flex-wrap gap-2 border-b border-line pb-3"
            aria-label="Housing sections"
          >
            {(
              [
                ['overview', 'Overview'],
                ['bills', 'Bills & payments'],
                ['deposits', 'Deposit ledger'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`btn ${section === id ? 'btn-secondary' : 'btn-ghost'}`}
                aria-current={section === id ? 'page' : undefined}
                onClick={() => setSection(id)}
              >
                {label}
              </button>
            ))}
          </nav>

          {section === 'overview' ? (
            <div className="space-y-5">
              <div className="grid gap-3 md:grid-cols-3">
                <article className="card">
                  <p className="kpi-label">Monthly rent</p>
                  <p className="kpi-value mt-2">
                    {formatMoney(agreement.monthlyRentMinor, { currency: agreement.currency })}
                  </p>
                </article>
                <article className="card">
                  <p className="kpi-label">Billed this rent month</p>
                  <p className="kpi-value mt-2">
                    {formatMoney(billedMinor, { currency: agreement.currency })}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">
                    Billing only; not added to transaction spending.
                  </p>
                </article>
                <article className="card">
                  <p className="kpi-label">Open bill balance</p>
                  <p className="kpi-value mt-2">
                    {formatMoney(openMinor, { currency: agreement.currency })}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">
                    Issued bill totals less recorded payments.
                  </p>
                </article>
              </div>

              <form
                className="card grid gap-4 md:grid-cols-3"
                onSubmit={(event) => void updateBillingMode(event)}
                aria-label="Billing convention settings"
              >
                <div className="md:col-span-3">
                  <h3 className="font-semibold">Agreement billing convention</h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    Invoice date, rent period, utility service period, due date, and payment date
                    are distinct. Due dates are invoice date plus the selected 0–90 days. A policy
                    change affects future drafts only.
                  </p>
                </div>
                <label className="space-y-1 text-sm font-medium">
                  Billing convention
                  <select
                    name="billing-mode"
                    className="input mt-1"
                    defaultValue={agreement.billingCycleMode}
                  >
                    {BILLING_MODES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-sm font-medium">
                  Custom issue day (1–28)
                  <input
                    name="issue-day"
                    className="input mt-1"
                    type="number"
                    min="1"
                    max="28"
                    defaultValue={agreement.billingIssueDay ?? 1}
                  />
                </label>
                <label className="space-y-1 text-sm font-medium">
                  Due after invoice (days)
                  <input
                    name="due-after-days"
                    className="input mt-1"
                    type="number"
                    min="0"
                    max="90"
                    defaultValue={agreement.defaultDueAfterDays ?? ''}
                    placeholder="No due date"
                  />
                </label>
                <div className="flex items-end">
                  <button type="submit" className="btn btn-secondary">
                    {agreement.billingCycleConfirmed ? 'Save convention' : 'Confirm convention'}
                  </button>
                </div>
                {agreement.billingCycleMode === 'unconfigured' ? (
                  <p className="md:col-span-3 rounded-lg border border-warn/40 bg-raised p-3 text-sm text-warn-text">
                    Not configured: bill generation is blocked until you choose a convention.
                  </p>
                ) : !agreement.billingCycleConfirmed ? (
                  <p className="md:col-span-3 rounded-lg border border-warn/40 bg-raised p-3 text-sm text-warn-text">
                    Suggested convention — review the agreement and save to confirm before
                    generating bills.
                  </p>
                ) : null}
                {agreement.billingCycleMode === 'month_start_previous_utilities' ? (
                  <p className="md:col-span-3 text-sm text-ink-muted">
                    Rent uses the selected billing month; utility charges default to the prior
                    calendar month.
                  </p>
                ) : null}
              </form>

              <div className="grid gap-5 lg:grid-cols-2">
                <form
                  className="card space-y-3"
                  onSubmit={(event) => void createCharge(event)}
                  aria-label="Add housing charge rate"
                >
                  <div>
                    <h3 className="font-semibold">Charge rates</h3>
                    <p className="mt-1 text-sm text-ink-muted">
                      Rates are selected by service-period effective dates and snapshotted onto each
                      draft line.
                    </p>
                  </div>
                  <label className="block text-sm font-medium">
                    Charge name
                    <input
                      className="input mt-1"
                      required
                      maxLength={160}
                      value={chargeName}
                      onChange={(event) => setChargeName(event.target.value)}
                      placeholder="Rent, electricity, water…"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm font-medium">
                      Pricing mode
                      <select
                        className="input mt-1"
                        value={chargeMode}
                        onChange={(event) =>
                          setChargeMode(
                            event.target.value as HousingChargeDefinition['pricingMode'],
                          )
                        }
                      >
                        {PRICING_MODES.map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm font-medium">
                      Unit
                      <select
                        className="input mt-1"
                        value={chargeUnit}
                        onChange={(event) =>
                          setChargeUnit(event.target.value as HousingChargeDefinition['unitCode'])
                        }
                      >
                        {UNITS.map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm font-medium">
                      Rate (₹)
                      <input
                        className="input mt-1"
                        inputMode="decimal"
                        required
                        value={chargeRate}
                        onChange={(event) => setChargeRate(event.target.value)}
                      />
                    </label>
                    <label className="text-sm font-medium">
                      Service-period offset in months
                      <input
                        className="input mt-1"
                        type="number"
                        min="-120"
                        max="120"
                        value={chargeOffset}
                        onChange={(event) => setChargeOffset(event.target.value)}
                        placeholder="Inherit agreement"
                      />
                      <span className="mt-1 block text-xs font-normal text-ink-muted">
                        Leave blank to inherit the agreement convention.
                      </span>
                    </label>
                    <label className="text-sm font-medium">
                      Effective from
                      <input
                        className="input mt-1"
                        type="date"
                        value={chargeEffectiveFrom}
                        onChange={(event) => setChargeEffectiveFrom(event.target.value)}
                      />
                    </label>
                    <label className="text-sm font-medium">
                      Effective through
                      <input
                        className="input mt-1"
                        type="date"
                        value={chargeEffectiveTo}
                        onChange={(event) => setChargeEffectiveTo(event.target.value)}
                      />
                    </label>
                  </div>
                  <button type="submit" className="btn btn-secondary">
                    Save rate
                  </button>
                  <ul
                    className="divide-y divide-line-subtle text-sm"
                    aria-label="Saved charge rates"
                  >
                    {charges.map((charge) => (
                      <li key={charge.id} className="space-y-2 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            {charge.name}{' '}
                            <span className="text-ink-muted">
                              · {PRICING_MODES.find(([mode]) => mode === charge.pricingMode)?.[1]}
                            </span>
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="num">
                              {formatMoney(charge.rateMinor, { currency: agreement.currency })}
                            </span>
                            {api.updateChargeDefinition ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingChargeId(charge.id);
                                  setEditChargeName(charge.name);
                                  setEditChargeMode(charge.pricingMode);
                                  setEditChargeUnit(charge.unitCode);
                                  setEditChargeRate(String(charge.rateMinor / 100));
                                }}
                                className="btn btn-secondary px-2 py-0.5 text-xs"
                              >
                                Edit
                              </button>
                            ) : null}
                            {api.deleteChargeDefinition ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteCharge(charge.id, charge.name)}
                                className="btn btn-secondary px-2 py-0.5 text-xs text-danger-text"
                              >
                                Remove
                              </button>
                            ) : null}
                          </div>
                        </div>
                        {editingChargeId === charge.id ? (
                          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-line-subtle bg-raised p-2 text-xs">
                            <input
                              type="text"
                              aria-label={`Edit ${charge.name} name`}
                              value={editChargeName}
                              onChange={(e) => setEditChargeName(e.target.value)}
                              className="input w-36 text-xs"
                            />
                            <select
                              aria-label={`Edit ${charge.name} mode`}
                              value={editChargeMode}
                              onChange={(e) =>
                                setEditChargeMode(
                                  e.target.value as HousingChargeDefinition['pricingMode'],
                                )
                              }
                              className="input w-auto text-xs"
                            >
                              {PRICING_MODES.map(([val, label]) => (
                                <option key={val} value={val}>
                                  {label}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={`Edit ${charge.name} unit`}
                              value={editChargeUnit}
                              onChange={(e) =>
                                setEditChargeUnit(
                                  e.target.value as HousingChargeDefinition['unitCode'],
                                )
                              }
                              className="input w-auto text-xs"
                            >
                              {UNITS.map(([val, label]) => (
                                <option key={val} value={val}>
                                  {label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              aria-label={`Edit ${charge.name} rate`}
                              value={editChargeRate}
                              onChange={(e) => setEditChargeRate(e.target.value)}
                              className="input w-24 text-xs"
                            />
                            <button
                              type="button"
                              onClick={(e) =>
                                void saveChargeEdit(e as unknown as FormEvent<HTMLFormElement>)
                              }
                              className="btn btn-primary px-2 py-1 text-xs"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingChargeId(null)}
                              className="btn btn-secondary px-2 py-1 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </form>
                <form
                  className="card space-y-3"
                  onSubmit={(event) => void createBill(event)}
                  aria-label="Create draft housing bill"
                >
                  <div>
                    <h3 className="font-semibold">Create a draft bill</h3>
                    <p className="mt-1 text-sm text-ink-muted">
                      Billing month names the rent month. The repository resolves and stores the
                      invoice date and service periods.
                    </p>
                  </div>
                  <label className="block text-sm font-medium">
                    Rent billing month
                    <input
                      className="input mt-1"
                      type="month"
                      required
                      value={billingMonth}
                      onChange={(event) => setBillingMonth(event.target.value)}
                    />
                  </label>
                  {!canGenerateBill ? (
                    <p className="text-sm text-warn-text">
                      {agreement.billingCycleMode === 'unconfigured'
                        ? 'Choose a billing convention above before creating a bill.'
                        : 'Confirm the suggested billing convention before creating a bill.'}
                    </p>
                  ) : (
                    <BillPeriodPreview agreement={agreement} month={billingMonth} />
                  )}
                  <button type="submit" className="btn btn-primary" disabled={!canGenerateBill}>
                    Create draft
                  </button>
                </form>
              </div>
            </div>
          ) : null}

          {section === 'bills' ? (
            <div className="grid gap-5 xl:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]">
              <section className="card space-y-3" aria-label="Housing bill list">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">Bills</h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      Statuses are explicit; issued lines cannot be edited.
                    </p>
                  </div>
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(event) => void createBill(event)}
                  >
                    <label className="text-xs font-medium">
                      Billing month
                      <input
                        className="input mt-1"
                        type="month"
                        value={billingMonth}
                        onChange={(event) => setBillingMonth(event.target.value)}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary" disabled={!canGenerateBill}>
                      New draft
                    </button>
                  </form>
                </div>
                {!canGenerateBill ? (
                  <p className="rounded-lg border border-warn/40 bg-raised p-3 text-sm text-warn-text">
                    {agreement.billingCycleMode === 'unconfigured'
                      ? 'Set a billing convention before generating bills.'
                      : 'This suggested billing convention still needs confirmation.'}
                  </p>
                ) : null}
                {bills.length ? (
                  <ul className="space-y-2">
                    {[...bills]
                      .sort((a, b) => (b.billingMonth ?? '').localeCompare(a.billingMonth ?? ''))
                      .map((row) => (
                        <li key={row.id}>
                          <button
                            type="button"
                            className={`w-full rounded-lg border p-3 text-left ${row.id === bill?.id ? 'border-accent bg-raised' : 'border-line-subtle bg-surface'}`}
                            onClick={() => setSelectedBillId(row.id)}
                            aria-pressed={row.id === bill?.id}
                          >
                            <span className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold">
                                {row.billingMonth ?? 'Unassigned period'}
                              </span>
                              <span
                                className={statusClass(row.status)}
                                aria-label={`Bill status: ${BILL_STATUS_LABELS[row.status] ?? row.status}`}
                              >
                                {BILL_STATUS_LABELS[row.status] ?? row.status}
                              </span>
                            </span>
                            <span className="mt-2 block text-xs text-ink-muted">
                              Invoice {row.invoiceOn ?? '—'} · Due {row.dueOn ?? 'not set'}
                            </span>
                            <span className="num mt-2 block text-sm">
                              {formatMoney(row.totalMinor, { currency: row.currency })} total ·{' '}
                              {formatMoney(Math.max(0, row.totalMinor - row.paidMinor), {
                                currency: row.currency,
                              })}{' '}
                              remaining
                            </span>
                          </button>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-line-subtle bg-raised p-4 text-sm text-ink-muted">
                    No bills yet. Create a draft after setting the billing convention and charge
                    rates.
                  </p>
                )}
              </section>

              {bill ? (
                <section
                  className="card space-y-5"
                  aria-label={`Bill details for ${bill.billingMonth ?? 'selected period'}`}
                >
                  <header className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-semibold">
                        {bill.billingMonth ?? 'Housing bill'}
                      </h3>
                      <p className="mt-1 text-sm text-ink-muted">
                        Invoice {bill.invoiceOn ?? '—'} · Due {bill.dueOn ?? 'not set'} · Payment
                        date is recorded separately
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={statusClass(bill.status)}
                        aria-label={`Bill status: ${BILL_STATUS_LABELS[bill.status] ?? bill.status}`}
                      >
                        {BILL_STATUS_LABELS[bill.status] ?? bill.status}
                      </span>
                      {api.updateBill ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBillId((prev) => (prev === bill.id ? null : bill.id));
                            setEditBillInvoiceOn(bill.invoiceOn ?? '');
                            setEditBillDueOn(bill.dueOn ?? '');
                          }}
                          className="btn btn-secondary px-2.5 py-1 text-xs"
                        >
                          {editingBillId === bill.id ? 'Cancel edit' : 'Edit bill'}
                        </button>
                      ) : null}
                      {api.deleteBill ? (
                        <button
                          type="button"
                          disabled={bill.paidMinor > 0}
                          onClick={() =>
                            void handleDeleteBill(
                              bill.id,
                              bill.billingMonth ?? bill.invoiceOn ?? 'bill',
                            )
                          }
                          title={
                            bill.paidMinor > 0
                              ? 'Bills with recorded payments cannot be deleted'
                              : 'Remove this housing bill'
                          }
                          className="btn btn-secondary px-2.5 py-1 text-xs text-danger-text disabled:opacity-50"
                        >
                          Remove bill
                        </button>
                      ) : null}
                    </div>
                  </header>
                  {editingBillId === bill.id ? (
                    <form
                      onSubmit={(event) => void saveBillEdits(event)}
                      className="flex flex-wrap items-end gap-2 rounded-lg border border-line-subtle bg-raised p-3 text-xs"
                      aria-label="Edit housing bill dates"
                    >
                      <label className="space-y-1">
                        <span className="block text-ink-muted">Invoice date</span>
                        <input
                          type="date"
                          value={editBillInvoiceOn}
                          onChange={(e) => setEditBillInvoiceOn(e.target.value)}
                          className="input w-auto text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-ink-muted">Due date</span>
                        <input
                          type="date"
                          value={editBillDueOn}
                          onChange={(e) => setEditBillDueOn(e.target.value)}
                          className="input w-auto text-xs"
                        />
                      </label>
                      <button type="submit" className="btn btn-primary px-2.5 py-1 text-xs">
                        Save bill
                      </button>
                    </form>
                  ) : null}
                  <div className="grid gap-2 rounded-lg bg-raised p-3 text-sm sm:grid-cols-3">
                    <div>
                      <span className="block text-xs text-ink-muted">Rent service period</span>
                      {bill.rentPeriodStart} – {bill.rentPeriodEnd}
                    </div>
                    <div>
                      <span className="block text-xs text-ink-muted">Utility service period</span>
                      {bill.utilityPeriodStart} – {bill.utilityPeriodEnd}
                    </div>
                    <div>
                      <span className="block text-xs text-ink-muted">Bill total / paid</span>
                      {formatMoney(bill.totalMinor, { currency: bill.currency })} /{' '}
                      {formatMoney(bill.paidMinor, { currency: bill.currency })}
                    </div>
                  </div>
                  {items.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <caption className="sr-only">
                          Bill line items with service periods, calculated amounts, overrides, and
                          reasons
                        </caption>
                        <thead>
                          <tr className="border-b border-line text-xs text-ink-muted">
                            <th className="py-2 pr-3">Charge</th>
                            <th className="py-2 pr-3">Service period</th>
                            <th className="py-2 pr-3">Calculated</th>
                            <th className="py-2 pr-3">Final amount</th>
                            <th className="py-2 pr-3">Override reason</th>
                            {bill.status === 'draft' ? <th className="py-2">Action</th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => (
                            <tr key={item.id} className="border-b border-line-subtle align-top">
                              <td className="py-3 pr-3 font-medium">{item.name}</td>
                              <td className="py-3 pr-3 text-xs">
                                {item.servicePeriodStart ?? '—'} – {item.servicePeriodEnd ?? '—'}
                              </td>
                              <td className="num py-3 pr-3">
                                {formatMoney(item.calculatedAmountMinor, {
                                  currency: bill.currency,
                                })}
                              </td>
                              <td className="num py-3 pr-3 font-semibold">
                                {formatMoney(item.amountMinor, { currency: bill.currency })}
                                {item.isManualOverride ? (
                                  <span className="ml-2 pill pill-amber">Manual override</span>
                                ) : null}
                              </td>
                              <td className="py-3 pr-3 text-xs text-ink-muted">
                                {item.isManualOverride
                                  ? item.overrideReason || 'Missing reason'
                                  : '—'}
                              </td>
                              {bill.status === 'draft' ? (
                                <td className="py-3">
                                  <button
                                    type="button"
                                    onClick={() => void removeDraftBillItem(item.id)}
                                    className="btn btn-secondary px-2 py-0.5 text-xs text-danger-text"
                                  >
                                    Remove
                                  </button>
                                </td>
                              ) : null}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-ink-muted">
                      This draft has no saved line items. Add at least one before issue.
                    </p>
                  )}

                  {bill.status === 'draft' ? (
                    <div className="space-y-4 border-t border-line-subtle pt-4">
                      <form
                        className="grid gap-3 md:grid-cols-2"
                        onSubmit={(event) => void addBillItem(event)}
                        aria-label="Add line to draft bill"
                      >
                        <div className="md:col-span-2">
                          <h4 className="font-semibold">Add a charge line</h4>
                          <p className="mt-1 text-xs text-ink-muted">
                            Meter values are never invented. The preview shows the calculation and
                            final override separately.
                          </p>
                        </div>
                        <label className="text-sm font-medium">
                          Charge rate
                          <select
                            className="input mt-1"
                            required
                            value={lineChargeId}
                            onChange={(event) => setLineChargeId(event.target.value)}
                          >
                            <option value="">Choose a saved charge</option>
                            {charges.map((charge) => (
                              <option key={charge.id} value={charge.id}>
                                {charge.name} ·{' '}
                                {formatMoney(charge.rateMinor, { currency: agreement.currency })}
                              </option>
                            ))}
                          </select>
                        </label>
                        {selectedCharge?.pricingMode === 'metered' ? (
                          <>
                            <label className="text-sm font-medium">
                              Previous reading
                              <input
                                className="input mt-1"
                                inputMode="decimal"
                                required
                                value={previousReading}
                                onChange={(event) => setPreviousReading(event.target.value)}
                                placeholder="52.000"
                              />
                              <span className="mt-1 block text-xs font-normal text-ink-muted">
                                Stored in thousandths; must not exceed the current reading.
                              </span>
                            </label>
                            <label className="text-sm font-medium">
                              Current reading
                              <input
                                className="input mt-1"
                                inputMode="decimal"
                                required
                                value={currentReading}
                                onChange={(event) => setCurrentReading(event.target.value)}
                                placeholder="67.500"
                              />
                            </label>
                          </>
                        ) : null}
                        {selectedCharge &&
                        selectedCharge.pricingMode !== 'fixed' &&
                        selectedCharge.pricingMode !== 'metered' ? (
                          <label className="text-sm font-medium">
                            Quantity
                            <input
                              className="input mt-1"
                              inputMode="decimal"
                              required
                              value={quantity}
                              onChange={(event) => setQuantity(event.target.value)}
                              placeholder="1.000"
                            />
                            <span className="mt-1 block text-xs font-normal text-ink-muted">
                              Up to three decimal places.
                            </span>
                          </label>
                        ) : null}
                        <label className="text-sm font-medium">
                          Override amount (₹), optional
                          <input
                            className="input mt-1"
                            inputMode="decimal"
                            value={manualAmount}
                            onChange={(event) => setManualAmount(event.target.value)}
                            placeholder="Leave blank to use calculated amount"
                          />
                        </label>
                        {manualAmount.trim() ? (
                          <label className="text-sm font-medium">
                            Reason for override, required
                            <input
                              className="input mt-1"
                              required
                              maxLength={500}
                              value={overrideReason}
                              onChange={(event) => setOverrideReason(event.target.value)}
                              placeholder="e.g. Landlord rounded bill"
                            />
                          </label>
                        ) : null}
                        {linePreview && 'calculation' in linePreview ? (
                          <div className="rounded-lg border border-line-subtle bg-raised p-3 text-sm md:col-span-2">
                            <p className="font-medium">
                              Service period: {linePreview.servicePeriod.start} –{' '}
                              {linePreview.servicePeriod.end}
                            </p>
                            <p className="mt-1 text-ink-muted">
                              Formula: {linePreview.calculation.formula}
                            </p>
                            <p className="num mt-1">
                              Calculated{' '}
                              {formatMoney(linePreview.calculation.calculatedAmountMinor, {
                                currency: agreement.currency,
                              })}
                              {linePreview.calculation.isManualOverride
                                ? ` · final ${formatMoney(linePreview.calculation.amountMinor, { currency: agreement.currency })}`
                                : ''}
                            </p>
                            {!linePreview.validRate ? (
                              <p role="alert" className="mt-2 text-danger">
                                The selected rate does not cover this complete service period.
                              </p>
                            ) : null}
                          </div>
                        ) : selectedCharge && linePreview && 'error' in linePreview ? (
                          <p role="alert" className="text-sm text-danger md:col-span-2">
                            {linePreview.error}
                          </p>
                        ) : null}
                        <div className="md:col-span-2">
                          <button
                            type="submit"
                            className="btn btn-secondary"
                            disabled={
                              !selectedCharge ||
                              !linePreview ||
                              !('calculation' in linePreview) ||
                              !linePreview.validRate
                            }
                          >
                            Add calculated line
                          </button>
                        </div>
                      </form>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!items.length}
                        onClick={() => void issueBill()}
                      >
                        Issue bill and lock snapshots
                      </button>
                      {!items.length ? (
                        <p className="text-xs text-ink-muted">
                          Issue is disabled until the draft has at least one valid line.
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {bill.status !== 'draft' && bill.status !== 'paid' ? (
                    <form
                      className="space-y-3 border-t border-line-subtle pt-4"
                      onSubmit={(event) => void recordPayment(event)}
                      aria-label="Record bill payment"
                    >
                      <div>
                        <h4 className="font-semibold">Record a payment</h4>
                        <p className="mt-1 text-xs text-ink-muted">
                          The payment date is actual receipt date, not invoice date. Partial
                          payments update the bill balance.
                        </p>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="text-sm font-medium">
                          Amount paid (₹)
                          <input
                            className="input mt-1"
                            inputMode="decimal"
                            required
                            value={paymentAmount}
                            onChange={(event) => setPaymentAmount(event.target.value)}
                            placeholder={formatMoney(
                              Math.max(0, bill.totalMinor - bill.paidMinor),
                              { currency: bill.currency },
                            )}
                          />
                        </label>
                        <label className="text-sm font-medium">
                          Payment date
                          <input
                            className="input mt-1"
                            type="date"
                            required
                            value={paymentDate}
                            onChange={(event) => setPaymentDate(event.target.value)}
                          />
                        </label>
                        <label className="text-sm font-medium">
                          Paid by
                          <input
                            className="input mt-1"
                            maxLength={160}
                            value={paymentBy}
                            onChange={(event) => setPaymentBy(event.target.value)}
                          />
                        </label>
                        <label className="text-sm font-medium">
                          Payment method
                          <input
                            className="input mt-1"
                            maxLength={80}
                            value={paymentMethod}
                            onChange={(event) => setPaymentMethod(event.target.value)}
                            placeholder="Bank, cash, UPI…"
                          />
                        </label>
                        <label className="text-sm font-medium">
                          Allocate to bill line (optional)
                          <select
                            className="input mt-1"
                            value={allocationItemId}
                            onChange={(event) => setAllocationItemId(event.target.value)}
                          >
                            <option value="">Leave unallocated</option>
                            {items.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name} ·{' '}
                                {formatMoney(item.amountMinor, { currency: bill.currency })}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-sm font-medium">
                          Allocation amount (₹)
                          <input
                            className="input mt-1"
                            inputMode="decimal"
                            value={allocationAmount}
                            onChange={(event) => setAllocationAmount(event.target.value)}
                            placeholder="Optional"
                          />
                        </label>
                      </div>
                      <button type="submit" className="btn btn-primary">
                        Record payment
                      </button>
                      <ul
                        className="divide-y divide-line-subtle text-sm"
                        aria-label="Recorded payments"
                      >
                        {(paymentsQuery.data ?? []).map((payment) => (
                          <li
                            key={payment.id}
                            className="flex flex-wrap justify-between gap-2 py-2"
                          >
                            <span>
                              {payment.paidOn} ·{' '}
                              {payment.paidBy ?? payment.paymentMethod ?? 'Payment'}
                            </span>
                            <span className="num">
                              {formatMoney(payment.amountMinor, { currency: bill.currency })}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </form>
                  ) : null}
                  {bill.status !== 'draft' &&
                  bill.status !== 'paid' &&
                  prepaidDeposits.length > 0 ? (
                    <form
                      className="space-y-3 border-t border-line-subtle pt-4"
                      onSubmit={(event) => void applyPrepaidRent(event)}
                      aria-label="Apply prepaid rent credit"
                    >
                      <div>
                        <h4 className="font-semibold">Apply prepaid rent</h4>
                        <p className="mt-1 text-xs text-ink-muted">
                          Only rent charge lines qualify. Applying credit atomically reduces the
                          asset balance and the bill balance; it is not cash received and will not
                          inflate cash collections.
                        </p>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="text-sm font-medium">
                          Prepaid-rent asset
                          <select
                            className="input mt-1"
                            required
                            value={prepaidDepositId}
                            onChange={(event) => setPrepaidDepositId(event.target.value)}
                          >
                            <option value="">Choose an asset</option>
                            {prepaidDeposits.map((asset) => (
                              <option key={asset.id} value={asset.id}>
                                {formatMoney(
                                  asset.paidMinor -
                                    asset.refundedMinor -
                                    asset.retainedMinor -
                                    asset.appliedMinor,
                                  { currency: agreement.currency },
                                )}{' '}
                                available
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-sm font-medium">
                          Rent line
                          <select
                            className="input mt-1"
                            required
                            value={prepaidBillItemId}
                            onChange={(event) => setPrepaidBillItemId(event.target.value)}
                          >
                            <option value="">Choose a rent line</option>
                            {rentItems.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name} ·{' '}
                                {formatMoney(item.amountMinor, { currency: bill.currency })}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-sm font-medium">
                          Credit amount (₹)
                          <input
                            className="input mt-1"
                            inputMode="decimal"
                            required
                            value={prepaidAmount}
                            onChange={(event) => setPrepaidAmount(event.target.value)}
                          />
                        </label>
                        <label className="text-sm font-medium">
                          Applied on
                          <input
                            className="input mt-1"
                            type="date"
                            required
                            value={prepaidAppliedOn}
                            onChange={(event) => setPrepaidAppliedOn(event.target.value)}
                          />
                        </label>
                      </div>
                      <button
                        type="submit"
                        className="btn btn-secondary"
                        disabled={!rentItems.length}
                      >
                        Apply credit to rent
                      </button>
                      {!rentItems.length ? (
                        <p className="text-xs text-ink-muted">
                          No eligible rent line exists on this bill.
                        </p>
                      ) : null}
                    </form>
                  ) : null}
                </section>
              ) : (
                <div className="card text-sm text-ink-muted">
                  Select or create a bill to review its details.
                </div>
              )}
            </div>
          ) : null}

          {section === 'deposits' ? (
            <div className="grid gap-5 lg:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]">
              <form
                className="card space-y-3"
                onSubmit={(event) => void createDeposit(event)}
                aria-label="Record deposit or prepaid rent"
              >
                <div>
                  <h3 className="font-semibold">Record an asset</h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    Refundable deposits and prepaid rent stay out of consumption expense totals.
                  </p>
                </div>
                <label className="block text-sm font-medium">
                  Asset type
                  <select
                    className="input mt-1"
                    value={depositType}
                    onChange={(event) => setDepositType(event.target.value as typeof depositType)}
                  >
                    <option value="security">Refundable security</option>
                    <option value="key">Key deposit</option>
                    <option value="utility">Utility deposit</option>
                    <option value="prepaid_rent">Prepaid rent</option>
                    <option value="other">Other receivable</option>
                  </select>
                </label>
                <label className="block text-sm font-medium">
                  Due (₹)
                  <input
                    className="input mt-1"
                    inputMode="decimal"
                    value={depositDue}
                    onChange={(event) => setDepositDue(event.target.value)}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Paid (₹)
                  <input
                    className="input mt-1"
                    inputMode="decimal"
                    value={depositPaid}
                    onChange={(event) => setDepositPaid(event.target.value)}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Payment date
                  <input
                    className="input mt-1"
                    type="date"
                    value={depositDate}
                    onChange={(event) => setDepositDate(event.target.value)}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Notes
                  <textarea
                    className="input mt-1 min-h-20 py-2"
                    maxLength={2000}
                    value={depositNotes}
                    onChange={(event) => setDepositNotes(event.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary">
                  Save asset record
                </button>
              </form>
              <section className="card space-y-4" aria-label="Deposit and prepaid rent balances">
                <div>
                  <h3 className="font-semibold">Asset ledger</h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    Refundable balance = paid − refunded − retained. Available prepaid rent = paid −
                    refunded − retained − applied.
                  </p>
                </div>
                <p className="kpi-value">
                  {formatMoney(depositAssetsMinor, { currency: agreement.currency })}
                </p>
                {deposits.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <caption className="sr-only">Deposit and prepaid rent asset records</caption>
                      <thead>
                        <tr className="border-b border-line text-xs text-ink-muted">
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Paid</th>
                          <th className="py-2 pr-3">Applied</th>
                          <th className="py-2 pr-3">Asset balance</th>
                          <th className="py-2 pr-3">Outstanding due</th>
                          <th className="py-2 pr-3">Date</th>
                          {api.deleteDeposit ? <th className="py-2">Action</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {deposits.map((row) => (
                          <tr key={row.id} className="border-b border-line-subtle">
                            <td className="py-3 pr-3">{row.depositType.replace('_', ' ')}</td>
                            <td className="num py-3 pr-3">
                              {formatMoney(row.paidMinor, { currency: agreement.currency })}
                            </td>
                            <td className="num py-3 pr-3">
                              {formatMoney(row.appliedMinor, { currency: agreement.currency })}
                            </td>
                            <td className="num py-3 pr-3">
                              {formatMoney(
                                Math.max(
                                  0,
                                  row.paidMinor -
                                    row.refundedMinor -
                                    row.retainedMinor -
                                    row.appliedMinor,
                                ),
                                { currency: agreement.currency },
                              )}
                            </td>
                            <td className="num py-3 pr-3">
                              {formatMoney(Math.max(0, row.dueMinor - row.paidMinor), {
                                currency: agreement.currency,
                              })}
                            </td>
                            <td className="py-3 pr-3">{row.paidOn ?? '—'}</td>
                            {api.deleteDeposit ? (
                              <td className="py-3">
                                <button
                                  type="button"
                                  disabled={row.appliedMinor > 0 || row.refundedMinor > 0}
                                  onClick={() => void handleDeleteDeposit(row.id)}
                                  className="btn btn-secondary px-2 py-0.5 text-xs text-danger-text disabled:opacity-50"
                                >
                                  Remove
                                </button>
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted">
                    No deposit or prepaid rent asset records yet.
                  </p>
                )}
                <p className="rounded-lg border border-line-subtle bg-raised p-3 text-xs text-ink-muted">
                  The ₹5,000 historical advance is not classified or applied automatically. Confirm
                  whether it is prepaid rent or another receivable before adjusting a bill.
                </p>
              </section>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function BillPeriodPreview(props: { agreement: HousingAgreement; month: string }) {
  try {
    const period = resolveHousingBillPeriod({
      billingMonth: props.month,
      mode: props.agreement.billingCycleMode,
      issueDay: props.agreement.billingIssueDay,
      rentPeriodOffsetMonths: props.agreement.rentPeriodOffsetMonths,
      utilityPeriodOffsetMonths: props.agreement.meteredPeriodOffsetMonths,
    });
    return (
      <dl className="grid gap-2 rounded-lg border border-line-subtle bg-raised p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-ink-muted">Invoice date</dt>
          <dd>{period.invoiceOn}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Due date</dt>
          <dd>
            {props.agreement.defaultDueAfterDays === null
              ? 'Not set'
              : addDays(period.invoiceOn, props.agreement.defaultDueAfterDays)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Rent service period</dt>
          <dd>
            {period.rentPeriodStart} – {period.rentPeriodEnd}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs text-ink-muted">Default utility service period</dt>
          <dd>
            {period.utilityPeriodStart} – {period.utilityPeriodEnd}
          </dd>
        </div>
      </dl>
    );
  } catch (previewError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {previewError instanceof Error ? previewError.message : 'Set a valid billing period.'}
      </p>
    );
  }
}
