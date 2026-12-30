import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  toMonthKey,
  type Account,
  type Category,
  type FinancialCalendarEvent,
  type HousingReconciliationCandidate,
  type RecurringFrequency,
} from '@tallyo/core';
import {
  toHousingAgreementWriteInput,
  useSettings,
  type HousingAgreement,
  type HousingChargeDefinition,
  type TallyoClientBridge,
} from '@tallyo/ui';

type Palette = {
  bg: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  income: string;
  expense: string;
};

/** Touch-accessible Housing Manager, Bill Builder, Deposits, Meter Readings & 06d Review for Mobile (Phase 5). */
export function MobileHousingScreen(props: {
  bridge: TallyoClientBridge;
  palette: Palette;
  fontScale: number;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const { palette, fontScale } = props;
  const qc = useQueryClient();
  const housing = props.bridge.housing;
  const settingsQuery = useSettings();
  const [selectedAgreementId, setSelectedAgreementId] = useState('');
  const [editingRecRowId, setEditingRecRowId] = useState<string | null>(null);
  const [recDepositType, setRecDepositType] = useState<
    'prepaid_rent' | 'security' | 'utility' | 'other'
  >('prepaid_rent');
  const [recBillingMonth, setRecBillingMonth] = useState('');
  const [recRentRupees, setRecRentRupees] = useState('');
  const [recUtilityRupees, setRecUtilityRupees] = useState('');
  const [recPaidRupees, setRecPaidRupees] = useState('');
  const [recPaidOn, setRecPaidOn] = useState('');
  const [recPaidBy, setRecPaidBy] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [newPropertyName, setNewPropertyName] = useState('');
  const [newRentRupees, setNewRentRupees] = useState('');
  const [billMonth, setBillMonth] = useState(
    toMonthKey(toLocalDateString(Date.now(), -new Date().getTimezoneOffset())),
  );
  const [meterReadingText, setMeterReadingText] = useState('');
  const [paymentRupees, setPaymentRupees] = useState('');
  const [paymentBillId, setPaymentBillId] = useState('');

  // Agreement edit & delete state
  const [editingAgreement, setEditingAgreement] = useState(false);
  const [editPropName, setEditPropName] = useState('');
  const [editOccupancyType, setEditOccupancyType] =
    useState<HousingAgreement['occupancyType']>('rental');
  const [editAgreementRent, setEditAgreementRent] = useState('');
  const [confirmDeleteAgreement, setConfirmDeleteAgreement] = useState(false);

  // Charge rate edit state
  const [editingChargeId, setEditingChargeId] = useState<string | null>(null);
  const [editChargeName, setEditChargeName] = useState('');
  const [editChargeRate, setEditChargeRate] = useState('');

  // Bill edit & draft items state
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [editBillInvoiceOn, setEditBillInvoiceOn] = useState('');
  const [editBillDueOn, setEditBillDueOn] = useState('');
  const [expandedDraftBillId, setExpandedDraftBillId] = useState<string | null>(null);

  async function refreshHousing() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['housing-agreements'] }),
      qc.invalidateQueries({ queryKey: ['housing-charges'] }),
      qc.invalidateQueries({ queryKey: ['housing-bills'] }),
      qc.invalidateQueries({ queryKey: ['housing-bill-items'] }),
      qc.invalidateQueries({ queryKey: ['housing-deposits'] }),
      qc.invalidateQueries({ queryKey: ['calendar'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }

  const agreementsQuery = useQuery({
    queryKey: ['housing-agreements'],
    queryFn: () => housing?.listAgreements() ?? Promise.resolve([]),
  });
  const agreements = agreementsQuery.data ?? [];
  const activeAgreement =
    agreements.find((a) => a.id === selectedAgreementId) ?? agreements[0] ?? null;

  const chargesQuery = useQuery({
    queryKey: ['housing-charges', activeAgreement?.id],
    queryFn: () =>
      activeAgreement && housing
        ? housing.listChargeDefinitions(activeAgreement.id)
        : Promise.resolve([]),
    enabled: Boolean(activeAgreement),
  });
  const billsQuery = useQuery({
    queryKey: ['housing-bills', activeAgreement?.id],
    queryFn: () =>
      activeAgreement && housing ? housing.listBills(activeAgreement.id) : Promise.resolve([]),
    enabled: Boolean(activeAgreement),
  });
  const depositsQuery = useQuery({
    queryKey: ['housing-deposits', activeAgreement?.id],
    queryFn: () =>
      activeAgreement && housing ? housing.listDeposits(activeAgreement.id) : Promise.resolve([]),
    enabled: Boolean(activeAgreement),
  });
  const expandedBillItemsQuery = useQuery({
    queryKey: ['housing-bill-items', expandedDraftBillId],
    queryFn: () =>
      expandedDraftBillId && housing
        ? housing.listBillItems(expandedDraftBillId)
        : Promise.resolve([]),
    enabled: Boolean(expandedDraftBillId && housing),
  });
  const reconciliationQuery = useQuery({
    queryKey: ['housing-06d-reconciliation'],
    queryFn: () =>
      props.bridge.migration?.listHistoricalHousingReconciliation() ?? Promise.resolve([]),
  });

  if (!housing) {
    return (
      <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={{ color: palette.textMuted }}>Housing repository unavailable.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={s.scrollContent}>
      <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}>
          Housing &amp; Billing Manager
        </Text>
        <View style={[s.row, { marginTop: 10 }]}>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              try {
                const res = await housing.importRecommendedAgreements?.();
                await qc.invalidateQueries({ queryKey: ['housing-agreements'] });
                props.onStatus(
                  res && res.createdCount > 0
                    ? `Imported ${res.createdCount} housing preset agreement(s). Confirm billing cycles below.`
                    : 'Sample housing presets are already present.',
                );
              } catch (err) {
                props.onError(err);
              }
            }}
            style={[
              s.touchBtn,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
          >
            <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
              Import Sample Presets
            </Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          {agreements.map((ag) => (
            <Pressable
              key={ag.id}
              accessibilityRole="button"
              onPress={() => setSelectedAgreementId(ag.id)}
              style={[
                s.touchBtn,
                {
                  marginRight: 8,
                  backgroundColor:
                    activeAgreement?.id === ag.id ? palette.primary : palette.surfaceMuted,
                  borderColor: palette.border,
                },
              ]}
            >
              <Text
                style={{
                  color: activeAgreement?.id === ag.id ? palette.primaryText : palette.text,
                  fontWeight: '600',
                  fontSize: 13,
                }}
              >
                {ag.propertyName}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={[s.row, { marginTop: 12 }]}>
          <TextInput
            placeholder="New property (e.g. 2BHK Flat)"
            placeholderTextColor={palette.textMuted}
            value={newPropertyName}
            onChangeText={setNewPropertyName}
            style={[s.input, s.flex1, { borderColor: palette.border, color: palette.text }]}
          />
          <TextInput
            placeholder="Rent ₹"
            keyboardType="numeric"
            placeholderTextColor={palette.textMuted}
            value={newRentRupees}
            onChangeText={setNewRentRupees}
            style={[s.input, { width: 96, borderColor: palette.border, color: palette.text }]}
          />
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              if (!newPropertyName.trim()) return;
              try {
                const ag = await housing.createAgreement({
                  propertyName: newPropertyName.trim(),
                  occupancyType: 'rental',
                  monthlyRentMinor: newRentRupees.trim() ? parseMoney(newRentRupees) : 0,
                  billingCycleMode: 'month_start_previous_utilities',
                  billingCycleConfirmed: true,
                });
                setNewPropertyName('');
                setNewRentRupees('');
                setSelectedAgreementId(ag.id);
                await qc.invalidateQueries({ queryKey: ['housing-agreements'] });
                props.onStatus(`Created agreement "${ag.propertyName}".`);
              } catch (err) {
                props.onError(err);
              }
            }}
            style={[s.touchBtn, { backgroundColor: palette.primary, borderColor: palette.primary }]}
          >
            <Text style={{ color: palette.primaryText, fontWeight: '700' }}>Add</Text>
          </Pressable>
        </View>
      </View>

      {activeAgreement ? (
        <>
          <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={[s.rowBetween, { gap: 8 }]}>
              <View style={s.flex1}>
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 * fontScale }}>
                  {activeAgreement.propertyName} ({activeAgreement.occupancyType.toUpperCase()})
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 4 }}>
                  Rent: {formatMoney(activeAgreement.monthlyRentMinor)} · Deposit due:{' '}
                  {formatMoney(activeAgreement.securityDepositDueMinor)}
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                  Cycle: {activeAgreement.billingCycleMode} (
                  {activeAgreement.billingCycleConfirmed ? 'Confirmed' : 'Pending confirmation'})
                </Text>
              </View>
              <View style={s.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${activeAgreement.propertyName}`}
                  onPress={() => {
                    setEditingAgreement((v) => !v);
                    setEditPropName(activeAgreement.propertyName);
                    setEditOccupancyType(activeAgreement.occupancyType);
                    setEditAgreementRent(String(activeAgreement.monthlyRentMinor / 100));
                    setConfirmDeleteAgreement(false);
                  }}
                  style={[
                    s.touchBtn,
                    { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                  ]}
                >
                  <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                    {editingAgreement ? 'Cancel' : 'Edit'}
                  </Text>
                </Pressable>
                {housing.deleteAgreement ? (
                  confirmDeleteAgreement ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Confirm remove ${activeAgreement.propertyName}`}
                      onPress={async () => {
                        try {
                          const removed = activeAgreement.propertyName;
                          await housing.deleteAgreement?.(activeAgreement.id);
                          setSelectedAgreementId('');
                          setEditingAgreement(false);
                          setConfirmDeleteAgreement(false);
                          await refreshHousing();
                          props.onStatus(`Removed agreement "${removed}".`);
                        } catch (err) {
                          props.onError(err);
                        }
                      }}
                      style={[
                        s.touchBtn,
                        { backgroundColor: palette.expense, borderColor: palette.expense },
                      ]}
                    >
                      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>
                        Confirm
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${activeAgreement.propertyName}`}
                      onPress={() => setConfirmDeleteAgreement(true)}
                      style={[
                        s.touchBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.expense, fontWeight: '600', fontSize: 12 }}>
                        Remove
                      </Text>
                    </Pressable>
                  )
                ) : null}
              </View>
            </View>

            {editingAgreement ? (
              <View style={{ marginTop: 10, gap: 8 }}>
                <TextInput
                  accessibilityLabel="Property name"
                  placeholder="Property name"
                  placeholderTextColor={palette.textMuted}
                  value={editPropName}
                  onChangeText={setEditPropName}
                  style={[s.input, { borderColor: palette.border, color: palette.text }]}
                />
                <View style={s.row}>
                  <TextInput
                    accessibilityLabel="Monthly rent rupees"
                    placeholder="Monthly Rent ₹"
                    keyboardType="numeric"
                    placeholderTextColor={palette.textMuted}
                    value={editAgreementRent}
                    onChangeText={setEditAgreementRent}
                    style={[s.input, s.flex1, { borderColor: palette.border, color: palette.text }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Occupancy type ${editOccupancyType}`}
                    onPress={() =>
                      setEditOccupancyType((t) =>
                        t === 'rental' ? 'pg' : t === 'pg' ? 'other' : 'rental',
                      )
                    }
                    style={[
                      s.touchBtn,
                      { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                      {editOccupancyType === 'pg'
                        ? 'PG / Hostel'
                        : editOccupancyType === 'other'
                          ? 'Other'
                          : 'Rental'}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Save agreement changes"
                    onPress={async () => {
                      if (!editPropName.trim()) return;
                      try {
                        await housing.updateAgreement(
                          activeAgreement.id,
                          toHousingAgreementWriteInput(activeAgreement, {
                            propertyName: editPropName.trim(),
                            occupancyType: editOccupancyType,
                            monthlyRentMinor: editAgreementRent.trim()
                              ? parseMoney(editAgreementRent)
                              : 0,
                          }),
                        );
                        setEditingAgreement(false);
                        await refreshHousing();
                        props.onStatus('Agreement updated.');
                      } catch (err) {
                        props.onError(err);
                      }
                    }}
                    style={[
                      s.touchBtn,
                      { backgroundColor: palette.primary, borderColor: palette.primary },
                    ]}
                  >
                    <Text style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}>
                      Save
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
            {!activeAgreement.billingCycleConfirmed ? (
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  try {
                    await housing.updateAgreement(
                      activeAgreement.id,
                      toHousingAgreementWriteInput(activeAgreement, {
                        billingCycleMode:
                          activeAgreement.billingCycleMode === 'unconfigured'
                            ? 'month_start_previous_utilities'
                            : activeAgreement.billingCycleMode,
                        billingCycleConfirmed: true,
                      }),
                    );
                    await qc.invalidateQueries({ queryKey: ['housing-agreements'] });
                    props.onStatus('Billing cycle confirmed for draft bill generation.');
                  } catch (err) {
                    props.onError(err);
                  }
                }}
                style={[
                  s.touchBtn,
                  { backgroundColor: palette.primary, borderColor: palette.primary, marginTop: 10 },
                ]}
              >
                <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
                  Confirm Billing Convention
                </Text>
              </Pressable>
            ) : (
              <View style={[s.row, { marginTop: 10 }]}>
                <TextInput
                  value={billMonth}
                  onChangeText={setBillMonth}
                  placeholder="YYYY-MM"
                  placeholderTextColor={palette.textMuted}
                  style={[s.input, s.flex1, { borderColor: palette.border, color: palette.text }]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const bill = await housing.createDraftBill({
                        agreementId: activeAgreement.id,
                        billingMonth: billMonth,
                      });
                      const defs = chargesQuery.data ?? [];
                      if (defs.length > 0) {
                        const fixed = defs.filter((d) => d.pricingMode === 'fixed');
                        if (fixed.length > 0) {
                          await housing.replaceDraftBillItems(
                            bill.id,
                            fixed.map((d) => ({
                              chargeDefinitionId: d.id,
                              name: d.name,
                              pricingMode: d.pricingMode,
                              unitCode: d.unitCode,
                              rateMinor: d.rateMinor,
                              calculatedAmountMinor: d.rateMinor,
                              manualAmountMinor: null,
                              amountMinor: d.rateMinor,
                              isManualOverride: false,
                              overrideReason: null,
                              categoryId: d.categoryId,
                              servicePeriodStart: bill.rentPeriodStart,
                              servicePeriodEnd: bill.rentPeriodEnd,
                              servicePeriodOffsetMonths: d.servicePeriodOffsetMonths,
                              previousReadingMilli: null,
                              currentReadingMilli: null,
                              quantityMilli: 1000,
                              calculationSnapshotJson: '{}',
                            })),
                          );
                        }
                      }
                      await qc.invalidateQueries({ queryKey: ['housing-bills'] });
                      props.onStatus(`Draft bill created for ${billMonth}.`);
                    } catch (err) {
                      props.onError(err);
                    }
                  }}
                  style={[
                    s.touchBtn,
                    { backgroundColor: palette.primary, borderColor: palette.primary },
                  ]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700' }}>Draft Bill</Text>
                </Pressable>
              </View>
            )}
          </View>

          <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
              Bills &amp; Payments ({(billsQuery.data ?? []).length})
            </Text>
            {(billsQuery.data ?? []).map((bill) => {
              const isEditingThisBill = editingBillId === bill.id;
              const isExpandedDraft = expandedDraftBillId === bill.id;
              return (
                <View
                  key={bill.id}
                  style={{
                    borderWidth: 1,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceMuted,
                    borderRadius: 10,
                    padding: 10,
                    marginBottom: 8,
                    gap: 8,
                  }}
                >
                  <View style={s.rowBetween}>
                    <View style={s.flex1}>
                      <Text style={{ color: palette.text, fontWeight: '700' }}>
                        {bill.billingMonth ?? bill.periodStart} · {bill.status}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                        Total {formatMoney(bill.totalMinor)} · Paid {formatMoney(bill.paidMinor)}
                      </Text>
                      {bill.invoiceOn || bill.dueOn ? (
                        <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                          Invoice: {bill.invoiceOn ?? '—'} · Due: {bill.dueOn ?? '—'}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    {bill.status === 'draft' ? (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          onPress={async () => {
                            try {
                              await housing.issueBill(bill.id);
                              await refreshHousing();
                              props.onStatus('Bill issued.');
                            } catch (err) {
                              props.onError(err);
                            }
                          }}
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.primary, borderColor: palette.primary },
                          ]}
                        >
                          <Text
                            style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}
                          >
                            Issue
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            setExpandedDraftBillId((cur) => (cur === bill.id ? null : bill.id))
                          }
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                            {isExpandedDraft ? 'Hide Items' : 'Items'}
                          </Text>
                        </Pressable>
                      </>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPaymentBillId(bill.id)}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                          Pay
                        </Text>
                      </Pressable>
                    )}
                    {housing.updateBill ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Edit bill ${bill.billingMonth ?? bill.periodStart}`}
                        onPress={() => {
                          if (isEditingThisBill) {
                            setEditingBillId(null);
                          } else {
                            setEditingBillId(bill.id);
                            setEditBillInvoiceOn(bill.invoiceOn ?? '');
                            setEditBillDueOn(bill.dueOn ?? '');
                          }
                        }}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                          {isEditingThisBill ? 'Cancel' : 'Edit'}
                        </Text>
                      </Pressable>
                    ) : null}
                    {housing.deleteBill ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove bill ${bill.billingMonth ?? bill.periodStart}`}
                        onPress={async () => {
                          try {
                            await housing.deleteBill?.(bill.id);
                            if (editingBillId === bill.id) setEditingBillId(null);
                            if (paymentBillId === bill.id) setPaymentBillId('');
                            await refreshHousing();
                            props.onStatus(
                              `Removed bill (${bill.billingMonth ?? bill.periodStart}).`,
                            );
                          } catch (err) {
                            props.onError(err);
                          }
                        }}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <Text style={{ color: palette.expense, fontWeight: '600', fontSize: 12 }}>
                          Remove
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {isEditingThisBill ? (
                    <View style={s.row}>
                      <TextInput
                        accessibilityLabel="Invoice date YYYY-MM-DD"
                        placeholder="Invoice YYYY-MM-DD"
                        placeholderTextColor={palette.textMuted}
                        value={editBillInvoiceOn}
                        onChangeText={setEditBillInvoiceOn}
                        style={[
                          s.input,
                          s.flex1,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.border,
                            color: palette.text,
                          },
                        ]}
                      />
                      <TextInput
                        accessibilityLabel="Due date YYYY-MM-DD"
                        placeholder="Due YYYY-MM-DD"
                        placeholderTextColor={palette.textMuted}
                        value={editBillDueOn}
                        onChangeText={setEditBillDueOn}
                        style={[
                          s.input,
                          s.flex1,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.border,
                            color: palette.text,
                          },
                        ]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        onPress={async () => {
                          try {
                            await housing.updateBill?.(bill.id, {
                              invoiceOn: editBillInvoiceOn.trim() || null,
                              dueOn: editBillDueOn.trim() || null,
                            });
                            setEditingBillId(null);
                            await refreshHousing();
                            props.onStatus('Bill dates updated.');
                          } catch (err) {
                            props.onError(err);
                          }
                        }}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.primary, borderColor: palette.primary },
                        ]}
                      >
                        <Text
                          style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}
                        >
                          Save
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {isExpandedDraft ? (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      {(expandedBillItemsQuery.data ?? []).length === 0 ? (
                        <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                          No draft items yet.
                        </Text>
                      ) : (
                        (expandedBillItemsQuery.data ?? []).map((item) => (
                          <View
                            key={item.id}
                            style={[
                              s.rowBetween,
                              {
                                paddingVertical: 4,
                                borderTopWidth: 1,
                                borderTopColor: palette.border,
                              },
                            ]}
                          >
                            <Text style={{ color: palette.text, fontSize: 12, flex: 1 }}>
                              {item.name}: {formatMoney(item.amountMinor)}
                            </Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Remove draft item ${item.name}`}
                              onPress={async () => {
                                try {
                                  const remaining = (expandedBillItemsQuery.data ?? [])
                                    .filter((row) => row.id !== item.id)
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
                                  await housing.replaceDraftBillItems(bill.id, remaining);
                                  await refreshHousing();
                                  props.onStatus(`Removed "${item.name}" from draft.`);
                                } catch (err) {
                                  props.onError(err);
                                }
                              }}
                              style={[
                                s.touchBtn,
                                { backgroundColor: palette.surface, borderColor: palette.border },
                              ]}
                            >
                              <Text
                                style={{ color: palette.expense, fontSize: 12, fontWeight: '600' }}
                              >
                                Remove
                              </Text>
                            </Pressable>
                          </View>
                        ))
                      )}
                    </View>
                  ) : null}
                </View>
              );
            })}

            {paymentBillId ? (
              <View style={[s.row, { marginTop: 10 }]}>
                <TextInput
                  placeholder="Amount ₹"
                  keyboardType="numeric"
                  placeholderTextColor={palette.textMuted}
                  value={paymentRupees}
                  onChangeText={setPaymentRupees}
                  style={[s.input, s.flex1, { borderColor: palette.border, color: palette.text }]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      await housing.recordPayment({
                        billId: paymentBillId,
                        paidOn: toLocalDateString(Date.now(), -new Date().getTimezoneOffset()),
                        amountMinor: parseMoney(paymentRupees),
                        paymentMethod: 'upi',
                      });
                      setPaymentBillId('');
                      setPaymentRupees('');
                      await qc.invalidateQueries();
                      props.onStatus('Payment recorded.');
                    } catch (err) {
                      props.onError(err);
                    }
                  }}
                  style={[
                    s.touchBtn,
                    { backgroundColor: palette.primary, borderColor: palette.primary },
                  ]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700' }}>Save Pay</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
              Charge Rates ({(chargesQuery.data ?? []).length})
            </Text>
            {(chargesQuery.data ?? []).map((charge: HousingChargeDefinition) => {
              const isEditingCharge = editingChargeId === charge.id;
              return (
                <View
                  key={charge.id}
                  style={{
                    borderWidth: 1,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceMuted,
                    borderRadius: 10,
                    padding: 10,
                    marginBottom: 8,
                    gap: 8,
                  }}
                >
                  <View style={s.rowBetween}>
                    <View style={s.flex1}>
                      <Text style={{ color: palette.text, fontWeight: '600' }}>
                        {charge.name} ({charge.pricingMode})
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                        Rate: {formatMoney(charge.rateMinor)} / {charge.unitCode}
                      </Text>
                    </View>
                    <View style={s.row}>
                      {housing.updateChargeDefinition ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Edit charge ${charge.name}`}
                          onPress={() => {
                            if (isEditingCharge) {
                              setEditingChargeId(null);
                            } else {
                              setEditingChargeId(charge.id);
                              setEditChargeName(charge.name);
                              setEditChargeRate(String(charge.rateMinor / 100));
                            }
                          }}
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                            {isEditingCharge ? 'Cancel' : 'Edit'}
                          </Text>
                        </Pressable>
                      ) : null}
                      {housing.deleteChargeDefinition ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove charge ${charge.name}`}
                          onPress={async () => {
                            try {
                              await housing.deleteChargeDefinition?.(charge.id);
                              if (editingChargeId === charge.id) setEditingChargeId(null);
                              await refreshHousing();
                              props.onStatus(`Removed charge "${charge.name}".`);
                            } catch (err) {
                              props.onError(err);
                            }
                          }}
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.expense, fontWeight: '600', fontSize: 12 }}>
                            Remove
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  {isEditingCharge ? (
                    <View style={s.row}>
                      <TextInput
                        accessibilityLabel="Charge name"
                        value={editChargeName}
                        onChangeText={setEditChargeName}
                        style={[
                          s.input,
                          s.flex1,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.border,
                            color: palette.text,
                          },
                        ]}
                      />
                      <TextInput
                        accessibilityLabel="Rate rupees"
                        keyboardType="numeric"
                        value={editChargeRate}
                        onChangeText={setEditChargeRate}
                        style={[
                          s.input,
                          {
                            width: 96,
                            backgroundColor: palette.surface,
                            borderColor: palette.border,
                            color: palette.text,
                          },
                        ]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        onPress={async () => {
                          if (!editChargeName.trim()) return;
                          try {
                            await housing.updateChargeDefinition?.(charge.id, {
                              name: editChargeName.trim(),
                              rateMinor: editChargeRate.trim() ? parseMoney(editChargeRate) : 0,
                            });
                            setEditingChargeId(null);
                            await refreshHousing();
                            props.onStatus('Charge rate updated.');
                          } catch (err) {
                            props.onError(err);
                          }
                        }}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.primary, borderColor: palette.primary },
                        ]}
                      >
                        <Text
                          style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}
                        >
                          Save
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 6 }}>
              Deposits &amp; Meter Readings
            </Text>
            {(depositsQuery.data ?? []).map((dep) => (
              <View
                key={dep.id}
                style={[
                  s.subRow,
                  { borderColor: palette.border, backgroundColor: palette.surfaceMuted },
                ]}
              >
                <Text style={{ color: palette.textMuted, fontSize: 12, flex: 1 }}>
                  {dep.depositType.replace('_', ' ')}: Paid {formatMoney(dep.paidMinor)} · Applied{' '}
                  {formatMoney(dep.appliedMinor)}
                </Text>
                {housing.deleteDeposit ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove deposit ${dep.depositType}`}
                    onPress={async () => {
                      try {
                        await housing.deleteDeposit?.(dep.id);
                        await refreshHousing();
                        props.onStatus('Deposit removed.');
                      } catch (err) {
                        props.onError(err);
                      }
                    }}
                    style={[
                      s.touchBtn,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.expense, fontSize: 12, fontWeight: '600' }}>
                      Remove
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {chargesQuery.data?.find((c) => c.pricingMode === 'metered') ? (
              <View style={[s.row, { marginTop: 8 }]}>
                <TextInput
                  placeholder="Meter reading (kWh)"
                  keyboardType="numeric"
                  placeholderTextColor={palette.textMuted}
                  value={meterReadingText}
                  onChangeText={setMeterReadingText}
                  style={[s.input, s.flex1, { borderColor: palette.border, color: palette.text }]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    const metered = chargesQuery.data?.find((c) => c.pricingMode === 'metered');
                    if (!metered || !meterReadingText.trim()) return;
                    const parsed = Number.parseFloat(meterReadingText);
                    if (!Number.isFinite(parsed) || parsed < 0) return;
                    try {
                      await housing.recordMeterReading?.({
                        agreementId: activeAgreement.id,
                        chargeDefinitionId: metered.id,
                        readingOn: toLocalDateString(Date.now(), -new Date().getTimezoneOffset()),
                        readingMilli: Math.round(parsed * 1000),
                      });
                      setMeterReadingText('');
                      await qc.invalidateQueries();
                      props.onStatus('Meter reading saved.');
                    } catch (err) {
                      props.onError(err);
                    }
                  }}
                  style={[
                    s.touchBtn,
                    { backgroundColor: palette.primary, borderColor: palette.primary },
                  ]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700' }}>Save Meter</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {(() => {
          const allRows = reconciliationQuery.data ?? [];
          const dismissedIds = parseDismissedHousingReconciliationJson(
            settingsQuery.data?.dismissed_housing_reconciliation_ids,
          );
          const visibleRows = filterActiveHousingReconciliation(allRows, dismissedIds);

          const dismissIds = async (idsToDismiss: readonly string[], msg: string) => {
            try {
              let next = dismissedIds;
              for (const id of idsToDismiss) {
                next = addDismissedHousingReconciliationId(next, id);
              }
              await props.bridge.settings.set(
                'dismissed_housing_reconciliation_ids',
                serializeDismissedHousingReconciliationJson(next),
              );
              if (editingRecRowId && idsToDismiss.includes(editingRecRowId)) {
                setEditingRecRowId(null);
              }
              await qc.invalidateQueries({ queryKey: ['settings'] });
              props.onStatus(msg);
            } catch (err) {
              props.onError(err);
            }
          };

          const restoreDismissed = async () => {
            try {
              await props.bridge.settings.set('dismissed_housing_reconciliation_ids', '[]');
              await qc.invalidateQueries({ queryKey: ['settings'] });
              props.onStatus('Restored dismissed reconciliation rows.');
            } catch (err) {
              props.onError(err);
            }
          };

          const beginDetail = (row: HousingReconciliationCandidate) => {
            if (editingRecRowId === row.id) {
              setEditingRecRowId(null);
              return;
            }
            setEditingRecRowId(row.id);
            setRecDepositType(row.sourceType === 'Advance' ? 'prepaid_rent' : 'security');
            setRecBillingMonth(row.paymentDate.slice(0, 7));
            setRecRentRupees(String(row.rentAmountMinor / 100));
            setRecUtilityRupees(String(row.recordedUtilityMinor / 100));
            setRecPaidRupees(String(row.amountPaidMinor / 100));
            setRecPaidOn(row.paymentDate);
            setRecPaidBy(row.paidBy);
            setRecNotes(row.note);
          };

          const saveDetail = async (row: HousingReconciliationCandidate) => {
            try {
              let list = await housing.listAgreements();
              let target = list.find((a) => a.propertyName === row.propertyName) ?? list[0];
              if (!target && housing.importRecommendedAgreements) {
                await housing.importRecommendedAgreements();
                list = await housing.listAgreements();
                target = list.find((a) => a.propertyName === row.propertyName) ?? list[0];
              }
              if (!target) {
                throw new Error(`Create "${row.propertyName}" housing agreement first.`);
              }

              if (row.sourceType === 'Advance') {
                const paidMinor = Math.abs(parseMoney(recPaidRupees));
                await housing.createDeposit({
                  agreementId: target.id,
                  depositType: recDepositType,
                  dueMinor: paidMinor,
                  paidMinor,
                  paidOn: recPaidOn || row.paymentDate,
                  notes: recNotes.trim() || `Paid by ${recPaidBy || row.paidBy}`,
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
                const monthKey = recBillingMonth.trim() || row.paymentDate.slice(0, 7);
                const existingBills = await housing.listBills(target.id);
                let bill =
                  existingBills.find((b) => b.billingMonth === monthKey) ??
                  (await housing.createDraftBill({
                    agreementId: target.id,
                    billingMonth: monthKey,
                  }));

                if (bill.status === 'draft') {
                  const rentMinor = recRentRupees.trim() ? Math.abs(parseMoney(recRentRupees)) : 0;
                  const utilMinor = recUtilityRupees.trim()
                    ? Math.abs(parseMoney(recUtilityRupees))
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
                  if (utilMinor > 0) {
                    lines.push({
                      chargeDefinitionId: null,
                      name:
                        row.sourceType === 'Rent+Deposit' ? 'Deposit / Adjustment' : 'Utilities',
                      pricingMode: 'fixed' as const,
                      unitCode: 'flat' as const,
                      rateMinor: utilMinor,
                      calculatedAmountMinor: utilMinor,
                      manualAmountMinor: null,
                      amountMinor: utilMinor,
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

                const paidMinor = Math.abs(parseMoney(recPaidRupees));
                if (paidMinor > 0) {
                  await housing.recordPayment({
                    billId: bill.id,
                    paidOn: recPaidOn || row.paymentDate,
                    amountMinor: paidMinor,
                    paidBy: recPaidBy.trim() || row.paidBy,
                    notes: recNotes.trim() || null,
                  });
                }
              }

              await refreshHousing();
              await dismissIds(
                [row.id],
                `Saved details for ${row.paymentDate} and marked row reconciled.`,
              );
            } catch (err) {
              props.onError(err);
            }
          };

          return (
            <>
              <View style={[s.rowBetween, { marginBottom: 8, gap: 8 }]}>
                <Text style={[s.flex1, { color: palette.text, fontWeight: '700' }]}>
                  Historical Reconciliation ({visibleRows.length})
                </Text>
                <View style={s.row}>
                  {dismissedIds.length > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void restoreDismissed()}
                      style={[
                        s.touchBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                        Restore ({dismissedIds.length})
                      </Text>
                    </Pressable>
                  ) : null}
                  {visibleRows.length > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void dismissIds(
                          visibleRows.map((r) => r.id),
                          'Dismissed all historical reconciliation rows.',
                        )
                      }
                      style={[
                        s.touchBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.text, fontSize: 12, fontWeight: '600' }}>
                        Dismiss All
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {visibleRows.length === 0 ? (
                <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                  All historical reconciliation items have been reviewed or dismissed.
                </Text>
              ) : (
                visibleRows.map((row) => {
                  const isEntering = editingRecRowId === row.id;
                  return (
                    <View
                      key={row.id}
                      style={{
                        borderWidth: 1,
                        borderColor: palette.border,
                        backgroundColor: palette.surfaceMuted,
                        borderRadius: 10,
                        padding: 12,
                        marginBottom: 8,
                        gap: 8,
                      }}
                    >
                      <View>
                        <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>
                          {row.paymentDate} · {formatMoney(row.amountPaidMinor)} ({row.paidBy})
                        </Text>
                        <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                          {row.note}
                        </Text>
                        <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 2 }}>
                          {row.reviewStatus}
                        </Text>
                      </View>
                      <View style={[s.row, { flexWrap: 'wrap' }]}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => beginDetail(row)}
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.primary, borderColor: palette.primary },
                          ]}
                        >
                          <Text
                            style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}
                          >
                            {isEntering ? 'Close Form' : 'Enter Details'}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            void dismissIds(
                              [row.id],
                              `Dismissed reconciliation row (${row.paymentDate}).`,
                            )
                          }
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                            Dismiss
                          </Text>
                        </Pressable>
                      </View>

                      {isEntering ? (
                        <View
                          style={{
                            gap: 8,
                            borderTopWidth: 1,
                            borderTopColor: palette.border,
                            paddingTop: 8,
                          }}
                        >
                          {row.sourceType === 'Advance' ? (
                            <View style={[s.row, { flexWrap: 'wrap' }]}>
                              {(
                                [
                                  ['prepaid_rent', 'Prepaid Rent'],
                                  ['security', 'Security Deposit'],
                                  ['utility', 'Utility Deposit'],
                                ] as const
                              ).map(([kind, label]) => (
                                <Pressable
                                  key={kind}
                                  accessibilityRole="button"
                                  accessibilityState={{ selected: recDepositType === kind }}
                                  onPress={() => setRecDepositType(kind)}
                                  style={[
                                    s.touchBtn,
                                    {
                                      backgroundColor:
                                        recDepositType === kind ? palette.primary : palette.surface,
                                      borderColor: palette.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      color:
                                        recDepositType === kind
                                          ? palette.primaryText
                                          : palette.text,
                                      fontSize: 12,
                                      fontWeight: '600',
                                    }}
                                  >
                                    {label}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          ) : (
                            <>
                              <View style={s.row}>
                                <TextInput
                                  placeholder="Billing Month YYYY-MM"
                                  placeholderTextColor={palette.textMuted}
                                  value={recBillingMonth}
                                  onChangeText={setRecBillingMonth}
                                  style={[
                                    s.input,
                                    s.flex1,
                                    {
                                      backgroundColor: palette.surface,
                                      borderColor: palette.border,
                                      color: palette.text,
                                    },
                                  ]}
                                />
                                <TextInput
                                  placeholder="Rent ₹"
                                  keyboardType="numeric"
                                  placeholderTextColor={palette.textMuted}
                                  value={recRentRupees}
                                  onChangeText={setRecRentRupees}
                                  style={[
                                    s.input,
                                    s.flex1,
                                    {
                                      backgroundColor: palette.surface,
                                      borderColor: palette.border,
                                      color: palette.text,
                                    },
                                  ]}
                                />
                              </View>
                              <View style={s.row}>
                                <TextInput
                                  placeholder="Utility / Extra ₹"
                                  keyboardType="numeric"
                                  placeholderTextColor={palette.textMuted}
                                  value={recUtilityRupees}
                                  onChangeText={setRecUtilityRupees}
                                  style={[
                                    s.input,
                                    s.flex1,
                                    {
                                      backgroundColor: palette.surface,
                                      borderColor: palette.border,
                                      color: palette.text,
                                    },
                                  ]}
                                />
                                <TextInput
                                  placeholder="Paid By"
                                  placeholderTextColor={palette.textMuted}
                                  value={recPaidBy}
                                  onChangeText={setRecPaidBy}
                                  style={[
                                    s.input,
                                    s.flex1,
                                    {
                                      backgroundColor: palette.surface,
                                      borderColor: palette.border,
                                      color: palette.text,
                                    },
                                  ]}
                                />
                              </View>
                            </>
                          )}
                          <View style={s.row}>
                            <TextInput
                              placeholder="Total Paid ₹"
                              keyboardType="numeric"
                              placeholderTextColor={palette.textMuted}
                              value={recPaidRupees}
                              onChangeText={setRecPaidRupees}
                              style={[
                                s.input,
                                s.flex1,
                                {
                                  backgroundColor: palette.surface,
                                  borderColor: palette.border,
                                  color: palette.text,
                                },
                              ]}
                            />
                            <TextInput
                              placeholder="Paid Date YYYY-MM-DD"
                              placeholderTextColor={palette.textMuted}
                              value={recPaidOn}
                              onChangeText={setRecPaidOn}
                              style={[
                                s.input,
                                s.flex1,
                                {
                                  backgroundColor: palette.surface,
                                  borderColor: palette.border,
                                  color: palette.text,
                                },
                              ]}
                            />
                          </View>
                          <TextInput
                            placeholder="Notes"
                            placeholderTextColor={palette.textMuted}
                            value={recNotes}
                            onChangeText={setRecNotes}
                            style={[
                              s.input,
                              {
                                backgroundColor: palette.surface,
                                borderColor: palette.border,
                                color: palette.text,
                              },
                            ]}
                          />
                          <View style={s.row}>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => void saveDetail(row)}
                              style={[
                                s.touchBtn,
                                { backgroundColor: palette.primary, borderColor: palette.primary },
                              ]}
                            >
                              <Text
                                style={{
                                  color: palette.primaryText,
                                  fontWeight: '700',
                                  fontSize: 12,
                                }}
                              >
                                Save &amp; Mark Reconciled
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => setEditingRecRowId(null)}
                              style={[
                                s.touchBtn,
                                { backgroundColor: palette.surface, borderColor: palette.border },
                              ]}
                            >
                              <Text style={{ color: palette.text, fontSize: 12 }}>Cancel</Text>
                            </Pressable>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </>
          );
        })()}
      </View>
    </ScrollView>
  );
}

/** Mobile Split Transaction Modal (exact integer balancing). */
export function MobileSplitModal(props: {
  visible: boolean;
  bridge: TallyoClientBridge;
  accounts: readonly Account[];
  categories: readonly Category[];
  palette: Palette;
  onClose: () => void;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const { palette } = props;
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [merchant, setMerchant] = useState('');
  const [totalRupees, setTotalRupees] = useState('');
  const [line1CategoryId, setLine1CategoryId] = useState('');
  const [line1Rupees, setLine1Rupees] = useState('');
  const [line2CategoryId, setLine2CategoryId] = useState('');
  const [line2Rupees, setLine2Rupees] = useState('');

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

  const parsedTotal = safeParseMinor(totalRupees);
  const parsedLine1 = safeParseMinor(line1Rupees);
  const parsedLine2 = safeParseMinor(line2Rupees);
  const hasInvalid =
    (totalRupees.trim().length > 0 && parsedTotal === null) ||
    (line1Rupees.trim().length > 0 && parsedLine1 === null) ||
    (line2Rupees.trim().length > 0 && parsedLine2 === null);

  const totalAbsMinor = parsedTotal ?? 0;
  const sumAbsMinor = (parsedLine1 ?? 0) + (parsedLine2 ?? 0);
  const remainingAbsMinor = totalAbsMinor - sumAbsMinor; // >0 under, 0 balanced, <0 OVER total
  const isOverAllocated = totalAbsMinor > 0 && remainingAbsMinor < 0;
  const isBalanced =
    !hasInvalid &&
    totalAbsMinor > 0 &&
    remainingAbsMinor === 0 &&
    (parsedLine1 ?? 0) > 0 &&
    (parsedLine2 ?? 0) > 0;
  const totalMinor = -totalAbsMinor;

  return (
    <Modal visible={props.visible} animationType="slide" transparent onRequestClose={props.onClose}>
      <View style={s.backdrop}>
        <View
          style={[
            s.sheet,
            { backgroundColor: palette.surface, paddingBottom: Math.max(insets.bottom, 20) + 14 },
          ]}
        >
          <View style={s.rowBetween}>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 }}>
              Split Transaction
            </Text>
            <Pressable accessibilityRole="button" onPress={props.onClose} style={s.touchBtn}>
              <Text style={{ color: palette.textMuted }}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            placeholder="Merchant (e.g. PG Rent + Deposit)"
            placeholderTextColor={palette.textMuted}
            value={merchant}
            onChangeText={setMerchant}
            style={[s.input, { borderColor: palette.border, color: palette.text, marginTop: 10 }]}
          />
          <TextInput
            placeholder="Total Outflow ₹"
            keyboardType="numeric"
            placeholderTextColor={palette.textMuted}
            value={totalRupees}
            onChangeText={setTotalRupees}
            style={[s.input, { borderColor: palette.border, color: palette.text, marginTop: 8 }]}
          />
          <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>Line 1 (₹)</Text>
          <View style={s.row}>
            <TextInput
              placeholder="Amount ₹"
              keyboardType="numeric"
              placeholderTextColor={palette.textMuted}
              value={line1Rupees}
              onChangeText={setLine1Rupees}
              style={[s.input, s.flex1, { borderColor: palette.border, color: palette.text }]}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const idx = props.categories.findIndex((c) => c.id === line1CategoryId);
                const next = props.categories[(idx + 1) % Math.max(1, props.categories.length)];
                if (next) setLine1CategoryId(next.id);
              }}
              style={[
                s.touchBtn,
                { borderColor: palette.border, backgroundColor: palette.surfaceMuted },
              ]}
            >
              <Text style={{ color: palette.text, fontSize: 12 }}>
                {props.categories.find((c) => c.id === line1CategoryId)?.name ?? 'Pick Category'}
              </Text>
            </Pressable>
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>Line 2 (₹)</Text>
          <View style={s.row}>
            <TextInput
              placeholder="Amount ₹"
              keyboardType="numeric"
              placeholderTextColor={palette.textMuted}
              value={line2Rupees}
              onChangeText={setLine2Rupees}
              style={[s.input, s.flex1, { borderColor: palette.border, color: palette.text }]}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const idx = props.categories.findIndex((c) => c.id === line2CategoryId);
                const next = props.categories[(idx + 1) % Math.max(1, props.categories.length)];
                if (next) setLine2CategoryId(next.id);
              }}
              style={[
                s.touchBtn,
                { borderColor: palette.border, backgroundColor: palette.surfaceMuted },
              ]}
            >
              <Text style={{ color: palette.text, fontSize: 12 }}>
                {props.categories.find((c) => c.id === line2CategoryId)?.name ?? 'Pick Category'}
              </Text>
            </Pressable>
          </View>
          <View style={[s.rowBetween, { marginTop: 10 }]}>
            <Text
              style={{
                color:
                  isOverAllocated || hasInvalid
                    ? palette.expense
                    : isBalanced
                      ? palette.income
                      : palette.primary,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              {hasInvalid
                ? 'Invalid amount entered'
                : isOverAllocated
                  ? `Exceeds total by ${formatMoney(Math.abs(remainingAbsMinor))}`
                  : isBalanced
                    ? 'Balanced — ready to save'
                    : `Remaining: ${formatMoney(Math.max(0, remainingAbsMinor))}`}
            </Text>
            {remainingAbsMinor > 0 && totalAbsMinor > 0 && !hasInvalid ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const formatted = (remainingAbsMinor / 100).toFixed(2);
                  if (!line1Rupees.trim()) setLine1Rupees(formatted);
                  else setLine2Rupees(formatted);
                }}
              >
                <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
                  Fill remaining
                </Text>
              </Pressable>
            ) : null}
          </View>
          {isOverAllocated ? (
            <Text style={{ color: palette.expense, fontSize: 11, marginTop: 4 }}>
              Split total ({formatMoney(sumAbsMinor)}) cannot exceed Total Outflow (
              {formatMoney(totalAbsMinor)}).
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={!isBalanced}
            onPress={async () => {
              const acc = props.accounts[0];
              if (!acc || !props.bridge.splits) {
                props.onError(new Error('Split transactions require an initialized account.'));
                return;
              }
              if (hasInvalid) {
                props.onError(new Error('Enter valid numeric amounts for total and split lines.'));
                return;
              }
              if (totalAbsMinor <= 0) {
                props.onError(new Error('Total outflow must be greater than zero.'));
                return;
              }
              if (remainingAbsMinor < 0) {
                props.onError(
                  new Error(
                    `Split lines exceed the total by ${formatMoney(Math.abs(remainingAbsMinor))}.`,
                  ),
                );
                return;
              }
              if (!isBalanced) {
                props.onError(
                  new Error('Both split lines must be greater than zero and equal the total.'),
                );
                return;
              }
              try {
                await props.bridge.splits.create({
                  accountId: acc.id,
                  totalMinor,
                  occurredOn: toLocalDateString(Date.now(), -new Date().getTimezoneOffset()),
                  merchant: merchant.trim() || null,
                  lines: [
                    {
                      categoryId: line1CategoryId || null,
                      amountMinor: -(parsedLine1 ?? 0),
                    },
                    {
                      categoryId: line2CategoryId || null,
                      amountMinor: -(parsedLine2 ?? 0),
                    },
                  ],
                });
                await qc.invalidateQueries();
                props.onStatus('Balanced split transaction saved.');
                props.onClose();
              } catch (err) {
                props.onError(err);
              }
            }}
            style={[
              s.touchBtn,
              {
                backgroundColor: palette.primary,
                borderColor: palette.primary,
                marginTop: 14,
                opacity: isBalanced ? 1 : 0.45,
              },
            ]}
          >
            <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
              Save Balanced Split
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** Mobile Command Screens: Financial Calendar, Cashflow Analysis, and Document Vault. */
export function MobileCommandScreens(props: {
  tab: 'calendar' | 'cashflow' | 'vault';
  selectedMonth: string;
  bridge: TallyoClientBridge;
  palette: Palette;
  fontScale: number;
  onStatus?: (msg: string) => void;
  onError?: (err: unknown) => void;
  onOpenHousing?: () => void;
}) {
  const { palette, fontScale } = props;
  const qc = useQueryClient();
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<'recurring' | 'housing_bill' | null>(null);
  const [editSourceId, setEditSourceId] = useState('');
  const [editMerchant, setEditMerchant] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editFrequency, setEditFrequency] = useState<RecurringFrequency>('monthly');
  const [editNextDueOn, setEditNextDueOn] = useState('');
  const [editInvoiceOn, setEditInvoiceOn] = useState('');
  const [editDueOn, setEditDueOn] = useState('');

  const calendarQuery = useQuery({
    queryKey: ['calendar', props.selectedMonth],
    queryFn: () => props.bridge.reports.getCalendar?.(props.selectedMonth) ?? Promise.resolve([]),
    enabled: props.tab === 'calendar',
  });
  const recurringQuery = useQuery({
    queryKey: ['recurring'],
    queryFn: () => props.bridge.recurring.list(),
    enabled: props.tab === 'calendar',
  });
  const cashflowQuery = useQuery({
    queryKey: ['cashflow', props.selectedMonth],
    queryFn: () => props.bridge.reports.getCashflow?.(props.selectedMonth) ?? Promise.resolve(null),
    enabled: props.tab === 'cashflow',
  });
  const vaultQuery = useQuery({
    queryKey: ['receipts-vault'],
    queryFn: () => props.bridge.receipts.listAll?.(100) ?? Promise.resolve([]),
    enabled: props.tab === 'vault',
  });

  const rulesById = new Map((recurringQuery.data ?? []).map((r) => [r.id, r]));

  async function refreshCalendar() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['calendar'] }),
      qc.invalidateQueries({ queryKey: ['recurring'] }),
      qc.invalidateQueries({ queryKey: ['housing-bills'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }

  async function beginEditEvent(evt: FinancialCalendarEvent) {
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

  async function saveEventEdit() {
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
        props.onStatus?.('Recurring schedule updated.');
      } else if (editKind === 'housing_bill') {
        await props.bridge.housing?.updateBill?.(editSourceId, {
          invoiceOn: editInvoiceOn.trim() || null,
          dueOn: editDueOn.trim() || null,
        });
        props.onStatus?.('Housing bill dates updated.');
      }
      setEditingEventId(null);
      setEditKind(null);
      await refreshCalendar();
    } catch (err) {
      props.onError?.(err);
    }
  }

  async function removeEvent(evt: FinancialCalendarEvent) {
    if (!evt.sourceId) return;
    try {
      if (evt.sourceType === 'recurring_rule') {
        await props.bridge.recurring.softDelete(evt.sourceId);
        props.onStatus?.(`Removed recurring schedule "${evt.title}".`);
      } else if (evt.sourceType === 'housing_bill') {
        await props.bridge.housing?.deleteBill?.(evt.sourceId);
        props.onStatus?.(`Removed housing bill for "${evt.title}".`);
      }
      if (editingEventId === evt.id) {
        setEditingEventId(null);
        setEditKind(null);
      }
      await refreshCalendar();
    } catch (err) {
      props.onError?.(err);
    }
  }

  return (
    <ScrollView contentContainerStyle={s.scrollContent}>
      {props.tab === 'calendar' ? (
        <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}>
            Financial Calendar ({props.selectedMonth})
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale, marginTop: 4 }}>
            Upcoming recurring schedules, rent invoices, and due dates.
          </Text>
          {(calendarQuery.data ?? []).length === 0 ? (
            <Text style={{ color: palette.textMuted, marginTop: 10 }}>No events this month.</Text>
          ) : (
            (calendarQuery.data ?? []).map((evt) => {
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
                <View
                  key={evt.id}
                  style={{
                    borderWidth: 1,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceMuted,
                    borderRadius: 10,
                    padding: 12,
                    marginTop: 8,
                    gap: 8,
                  }}
                >
                  <View style={s.rowBetween}>
                    <View style={s.flex1}>
                      <Text
                        style={{ color: palette.text, fontWeight: '700', fontSize: 14 * fontScale }}
                      >
                        {evt.title}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
                        {formatDate(evt.date)} · {evt.detail} ({evt.status})
                      </Text>
                    </View>
                    <Text
                      style={{ color: palette.text, fontWeight: '700', fontSize: 14 * fontScale }}
                    >
                      {formatMoney(evt.amountMinor)}
                    </Text>
                  </View>

                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    {evt.sourceType === 'housing_bill' && props.onOpenHousing ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Open Housing for ${evt.title}`}
                        onPress={props.onOpenHousing}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <Text style={{ color: palette.primary, fontWeight: '600', fontSize: 12 }}>
                          Housing
                        </Text>
                      </Pressable>
                    ) : null}
                    {canEdit ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${evt.title}`}
                        onPress={() => void beginEditEvent(evt)}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                          Edit
                        </Text>
                      </Pressable>
                    ) : null}
                    {canRemove ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${evt.title}`}
                        onPress={() => void removeEvent(evt)}
                        style={[
                          s.touchBtn,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <Text style={{ color: palette.expense, fontWeight: '600', fontSize: 12 }}>
                          Remove
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {isEditing ? (
                    <View
                      style={{
                        gap: 8,
                        borderTopWidth: 1,
                        borderTopColor: palette.border,
                        paddingTop: 8,
                      }}
                    >
                      {editKind === 'recurring' ? (
                        <>
                          <TextInput
                            accessibilityLabel="Edit recurring label"
                            placeholder="Label"
                            placeholderTextColor={palette.textMuted}
                            value={editMerchant}
                            onChangeText={setEditMerchant}
                            style={[
                              s.input,
                              {
                                backgroundColor: palette.surface,
                                borderColor: palette.border,
                                color: palette.text,
                              },
                            ]}
                          />
                          <View style={s.row}>
                            <TextInput
                              accessibilityLabel="Edit recurring amount rupees"
                              placeholder="Amount ₹"
                              keyboardType="numeric"
                              placeholderTextColor={palette.textMuted}
                              value={editAmount}
                              onChangeText={setEditAmount}
                              style={[
                                s.input,
                                s.flex1,
                                {
                                  backgroundColor: palette.surface,
                                  borderColor: palette.border,
                                  color: palette.text,
                                },
                              ]}
                            />
                            <TextInput
                              accessibilityLabel="Edit next due date YYYY-MM-DD"
                              placeholder="YYYY-MM-DD"
                              placeholderTextColor={palette.textMuted}
                              value={editNextDueOn}
                              onChangeText={setEditNextDueOn}
                              style={[
                                s.input,
                                s.flex1,
                                {
                                  backgroundColor: palette.surface,
                                  borderColor: palette.border,
                                  color: palette.text,
                                },
                              ]}
                            />
                          </View>
                          <View style={[s.row, { flexWrap: 'wrap' }]}>
                            {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((freq) => (
                              <Pressable
                                key={freq}
                                accessibilityRole="button"
                                accessibilityState={{ selected: editFrequency === freq }}
                                onPress={() => setEditFrequency(freq)}
                                style={[
                                  s.touchBtn,
                                  {
                                    backgroundColor:
                                      editFrequency === freq ? palette.primary : palette.surface,
                                    borderColor: palette.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={{
                                    color:
                                      editFrequency === freq ? palette.primaryText : palette.text,
                                    fontSize: 12,
                                    fontWeight: '600',
                                  }}
                                >
                                  {freq}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </>
                      ) : (
                        <View style={s.row}>
                          <TextInput
                            accessibilityLabel="Edit invoice date YYYY-MM-DD"
                            placeholder="Invoice YYYY-MM-DD"
                            placeholderTextColor={palette.textMuted}
                            value={editInvoiceOn}
                            onChangeText={setEditInvoiceOn}
                            style={[
                              s.input,
                              s.flex1,
                              {
                                backgroundColor: palette.surface,
                                borderColor: palette.border,
                                color: palette.text,
                              },
                            ]}
                          />
                          <TextInput
                            accessibilityLabel="Edit due date YYYY-MM-DD"
                            placeholder="Due YYYY-MM-DD"
                            placeholderTextColor={palette.textMuted}
                            value={editDueOn}
                            onChangeText={setEditDueOn}
                            style={[
                              s.input,
                              s.flex1,
                              {
                                backgroundColor: palette.surface,
                                borderColor: palette.border,
                                color: palette.text,
                              },
                            ]}
                          />
                        </View>
                      )}
                      <View style={s.row}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void saveEventEdit()}
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.primary, borderColor: palette.primary },
                          ]}
                        >
                          <Text
                            style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}
                          >
                            Save
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setEditingEventId(null);
                            setEditKind(null);
                          }}
                          style={[
                            s.touchBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.text, fontSize: 12 }}>Cancel</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      ) : null}

      {props.tab === 'cashflow' && cashflowQuery.data ? (
        <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}>
            Cashflow Analysis ({props.selectedMonth})
          </Text>
          <Text style={{ color: palette.income, marginTop: 10 }}>
            Actual Inflow: {formatMoney(cashflowQuery.data.actualIncomeMinor)}
          </Text>
          <Text style={{ color: palette.expense, marginTop: 4 }}>
            Actual Outflow: {formatMoney(cashflowQuery.data.actualOutflowMinor)}
          </Text>
          <Text style={{ color: palette.textMuted, marginTop: 4 }}>
            Essential: {formatMoney(cashflowQuery.data.essentialOutflowMinor)} · Discretionary:{' '}
            {formatMoney(cashflowQuery.data.discretionaryOutflowMinor)}
          </Text>
        </View>
      ) : null}

      {props.tab === 'vault' ? (
        <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}>
            Document &amp; Receipt Vault
          </Text>
          {(vaultQuery.data ?? []).length === 0 ? (
            <Text style={{ color: palette.textMuted, marginTop: 10 }}>
              No local receipts attached yet.
            </Text>
          ) : (
            (vaultQuery.data ?? []).map((r) => (
              <View key={r.id} style={[s.subRow, { borderColor: palette.border, marginTop: 8 }]}>
                <View style={s.flex1}>
                  <Text style={{ color: palette.text, fontWeight: '600' }}>
                    Tx: {r.transactionId ?? 'Unlinked'}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    {r.extractedText ?? 'Encrypted receipt stored locally'}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

/** Mobile Legacy Taxonomy Migration review card. */
export function MobileLegacyMigrationCard(props: {
  bridge: TallyoClientBridge;
  palette: Palette;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const qc = useQueryClient();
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
  const items = previewQuery.data?.items ?? [];

  return (
    <View
      style={[
        s.card,
        { backgroundColor: props.palette.surface, borderColor: props.palette.border },
      ]}
    >
      <Text style={{ color: props.palette.text, fontWeight: '700' }}>
        Legacy Category Review ({previewQuery.data?.candidateCount ?? 0})
      </Text>
      <Text style={{ color: props.palette.textMuted, fontSize: 12, marginTop: 4 }}>
        Safely upgrade historical Food/Extra/Travel labels with explicit confirmation.
      </Text>
      {items.slice(0, 5).map((item) => (
        <Text
          key={item.transactionId}
          style={{ color: props.palette.textMuted, fontSize: 11, marginTop: 4 }}
        >
          {item.merchant || item.currentCategoryName} → {item.suggestion.targetCategoryLabel}
        </Text>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={async () => {
          if (!props.bridge.migration) return;
          const safe = items.filter(
            (r) => !r.suggestion.needsReview && r.suggestion.targetCategoryId,
          );
          if (safe.length === 0) {
            props.onStatus('No automatic safe legacy mappings left.');
            return;
          }
          try {
            const res = await props.bridge.migration.applyLegacyCategoryBatch(
              safe.map((r) => ({
                transactionId: r.transactionId,
                categoryId: r.suggestion.targetCategoryId ?? '',
              })),
            );
            await qc.invalidateQueries();
            props.onStatus(`Updated ${res.updatedCount} legacy transactions.`);
          } catch (err) {
            props.onError(err);
          }
        }}
        style={[
          s.touchBtn,
          {
            backgroundColor: props.palette.primary,
            borderColor: props.palette.primary,
            marginTop: 10,
          },
        ]}
      >
        <Text style={{ color: props.palette.primaryText, fontWeight: '700', fontSize: 12 }}>
          Apply Safe Mappings
        </Text>
      </Pressable>
    </View>
  );
}

/** Mobile Sync Conflict Review banner + One-Time Device Pairing OTP/QR generator. */
export function MobileSyncConflictAndPairingCard(props: {
  bridge: TallyoClientBridge;
  palette: Palette;
  conflictWarnings: readonly { table: string; rowId: string; field: string; resolution: string }[];
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const qc = useQueryClient();
  const [pairingCodeInput, setPairingCodeInput] = useState('482910');
  const [pairingQrText, setPairingQrText] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<string | null>(null);

  return (
    <View
      style={[
        s.card,
        { backgroundColor: props.palette.surface, borderColor: props.palette.border },
      ]}
    >
      <Text style={{ color: props.palette.text, fontWeight: '700' }}>
        Sync Conflicts &amp; Device Pairing
      </Text>
      <Text style={{ color: props.palette.textMuted, fontSize: 12, marginTop: 4 }}>
        Vault: encrypted SQLite stored on this device. Sync never exposes raw passphrases.
      </Text>

      {props.conflictWarnings.length > 0 ? (
        <View
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: props.palette.expense,
          }}
        >
          <Text style={{ color: props.palette.expense, fontWeight: '700', fontSize: 12 }}>
            {props.conflictWarnings.length} Sync Conflict Warning(s) Flagged for Review
          </Text>
          {props.conflictWarnings.slice(0, 3).map((cw, idx) => (
            <Text key={idx} style={{ color: props.palette.textMuted, fontSize: 11, marginTop: 2 }}>
              {cw.table} · {cw.field}: {cw.resolution}
            </Text>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              await props.bridge.sync.dismissConflictWarnings?.();
              await qc.invalidateQueries({ queryKey: ['sync-status'] });
              props.onStatus('Conflict warnings dismissed.');
            }}
            style={[
              s.touchBtn,
              {
                backgroundColor: props.palette.surfaceMuted,
                borderColor: props.palette.border,
                marginTop: 8,
              },
            ]}
          >
            <Text style={{ color: props.palette.text, fontSize: 12, fontWeight: '600' }}>
              Acknowledge Warnings
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[s.row, { marginTop: 10 }]}>
        <TextInput
          value={pairingCodeInput}
          onChangeText={setPairingCodeInput}
          placeholder="6-digit pairing code"
          placeholderTextColor={props.palette.textMuted}
          style={[
            s.input,
            s.flex1,
            { borderColor: props.palette.border, color: props.palette.text },
          ]}
        />
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            try {
              const res = await props.bridge.auth.createPairingCode?.(pairingCodeInput);
              if (res) {
                setPairingQrText(res.qrText);
                setVerifyResult(null);
                props.onStatus('One-time pairing URI generated.');
              }
            } catch (err) {
              props.onError(err);
            }
          }}
          style={[
            s.touchBtn,
            { backgroundColor: props.palette.primary, borderColor: props.palette.primary },
          ]}
        >
          <Text style={{ color: props.palette.primaryText, fontWeight: '700', fontSize: 12 }}>
            Generate Pairing
          </Text>
        </Pressable>
      </View>

      {pairingQrText ? (
        <View style={{ marginTop: 8 }}>
          <Text style={{ color: props.palette.textMuted, fontSize: 11 }} numberOfLines={2}>
            {pairingQrText}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              const ok = await props.bridge.auth.verifyPairingCode?.(
                pairingQrText,
                pairingCodeInput,
              );
              setVerifyResult(ok ? 'Verified (code valid & unexpired)' : 'Verification failed');
            }}
            style={[
              s.touchBtn,
              {
                backgroundColor: props.palette.surfaceMuted,
                borderColor: props.palette.border,
                marginTop: 6,
              },
            ]}
          >
            <Text style={{ color: props.palette.text, fontSize: 12 }}>
              Verify Pairing Code{verifyResult ? ` (${verifyResult})` : ''}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  scrollContent: { paddingBottom: 96 },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  flex1: { flex: 1 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  touchBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 34,
  },
});
