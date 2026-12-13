import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatDate,
  formatMoney,
  parseMoney,
  toLocalDateString,
  toMonthKey,
  type Account,
  type Category,
} from '@tallyo/core';
import type { TallyoClientBridge } from '@tallyo/ui';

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
  const [selectedAgreementId, setSelectedAgreementId] = useState('');
  const [newPropertyName, setNewPropertyName] = useState('');
  const [newRentRupees, setNewRentRupees] = useState('');
  const [billMonth, setBillMonth] = useState(
    toMonthKey(toLocalDateString(Date.now(), -new Date().getTimezoneOffset())),
  );
  const [meterReadingText, setMeterReadingText] = useState('');
  const [paymentRupees, setPaymentRupees] = useState('');
  const [paymentBillId, setPaymentBillId] = useState('');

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
    <ScrollView>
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
                    : 'Recommended 06 housing presets are already present.',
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
              Import 06 Presets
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
            {!activeAgreement.billingCycleConfirmed ? (
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  try {
                    await housing.updateAgreement(activeAgreement.id, {
                      ...activeAgreement,
                      billingCycleMode:
                        activeAgreement.billingCycleMode === 'unconfigured'
                          ? 'month_start_previous_utilities'
                          : activeAgreement.billingCycleMode,
                      billingCycleConfirmed: true,
                    });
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
            {(billsQuery.data ?? []).map((bill) => (
              <View
                key={bill.id}
                style={[
                  s.subRow,
                  { borderColor: palette.border, backgroundColor: palette.surfaceMuted },
                ]}
              >
                <View style={s.flex1}>
                  <Text style={{ color: palette.text, fontWeight: '700' }}>
                    {bill.billingMonth ?? bill.periodStart} · {bill.status}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    Total {formatMoney(bill.totalMinor)} · Paid {formatMoney(bill.paidMinor)}
                  </Text>
                </View>
                {bill.status === 'draft' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      try {
                        await housing.issueBill(bill.id);
                        await qc.invalidateQueries({ queryKey: ['housing-bills'] });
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
                    <Text style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}>
                      Issue
                    </Text>
                  </Pressable>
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
              </View>
            ))}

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
            <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 6 }}>
              Deposits &amp; Meter Readings
            </Text>
            {(depositsQuery.data ?? []).map((dep) => (
              <Text
                key={dep.id}
                style={{ color: palette.textMuted, fontSize: 12, marginBottom: 4 }}
              >
                {dep.depositType.replace('_', ' ')}: Paid {formatMoney(dep.paidMinor)} · Applied{' '}
                {formatMoney(dep.appliedMinor)}
              </Text>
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
        <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 6 }}>
          06d Historical Reconciliation ({(reconciliationQuery.data ?? []).length})
        </Text>
        {(reconciliationQuery.data ?? []).map((row) => (
          <View
            key={row.id}
            style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: palette.border }}
          >
            <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
              {row.paymentDate} · {formatMoney(row.amountPaidMinor)} ({row.paidBy})
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 11 }}>{row.reviewStatus}</Text>
          </View>
        ))}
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
  const qc = useQueryClient();
  const [merchant, setMerchant] = useState('');
  const [totalRupees, setTotalRupees] = useState('');
  const [line1CategoryId, setLine1CategoryId] = useState('');
  const [line1Rupees, setLine1Rupees] = useState('');
  const [line2CategoryId, setLine2CategoryId] = useState('');
  const [line2Rupees, setLine2Rupees] = useState('');

  const totalMinor = totalRupees.trim() ? -Math.abs(parseMoney(totalRupees)) : 0;
  const sumMinor =
    (line1Rupees.trim() ? -Math.abs(parseMoney(line1Rupees)) : 0) +
    (line2Rupees.trim() ? -Math.abs(parseMoney(line2Rupees)) : 0);

  return (
    <Modal visible={props.visible} animationType="slide" transparent onRequestClose={props.onClose}>
      <View style={s.backdrop}>
        <View style={[s.sheet, { backgroundColor: palette.surface }]}>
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
          <Text
            style={{
              color: sumMinor === totalMinor && totalMinor !== 0 ? palette.income : palette.expense,
              fontSize: 12,
              marginTop: 8,
            }}
          >
            Remaining: {formatMoney(Math.abs(totalMinor - sumMinor))}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              const acc = props.accounts[0];
              if (!acc || !props.bridge.splits || totalMinor === 0 || sumMinor !== totalMinor) {
                props.onError(new Error('Split lines must sum cleanly to total amount.'));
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
                      amountMinor: -Math.abs(parseMoney(line1Rupees)),
                    },
                    {
                      categoryId: line2CategoryId || null,
                      amountMinor: -Math.abs(parseMoney(line2Rupees)),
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
              { backgroundColor: palette.primary, borderColor: palette.primary, marginTop: 14 },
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
}) {
  const { palette, fontScale } = props;
  const calendarQuery = useQuery({
    queryKey: ['calendar', props.selectedMonth],
    queryFn: () => props.bridge.reports.getCalendar?.(props.selectedMonth) ?? Promise.resolve([]),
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

  return (
    <ScrollView>
      {props.tab === 'calendar' ? (
        <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}>
            Financial Calendar ({props.selectedMonth})
          </Text>
          {(calendarQuery.data ?? []).length === 0 ? (
            <Text style={{ color: palette.textMuted, marginTop: 10 }}>No events this month.</Text>
          ) : (
            (calendarQuery.data ?? []).map((evt) => (
              <View key={evt.id} style={[s.subRow, { borderColor: palette.border, marginTop: 8 }]}>
                <View style={s.flex1}>
                  <Text style={{ color: palette.text, fontWeight: '600' }}>{evt.title}</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    {formatDate(evt.date)} · {evt.status}
                  </Text>
                </View>
                <Text style={{ color: palette.text, fontWeight: '700' }}>
                  {formatMoney(evt.amountMinor)}
                </Text>
              </View>
            ))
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
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
  },
  flex1: { flex: 1 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  touchBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 8,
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
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
  },
});
