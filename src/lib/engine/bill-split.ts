import { exactSubtotal, wholeIdr } from "./precision";
import { allocateProportional } from "./allocate";
import {
  assertNonNegativeInteger,
  assertPositiveInteger,
  assertSafeInteger,
  FinancialEngineError,
} from "./errors";
import {
  UNCLAIMED_BUCKET_ID,
  type BillSplitResult,
  type EngineBill,
  type ParticipantBillBreakdown,
  type Rupiah,
  type WeightedEntry,
} from "./types";

function buildWeightedEntries(
  keys: readonly string[],
  values: Record<string, Rupiah>,
): WeightedEntry[] {
  const entries: WeightedEntry[] = [];
  for (const key of keys) {
    const weight = values[key] ?? 0;
    if (weight > 0) {
      entries.push({ id: key, weight });
    }
  }
  return entries;
}

function allocateOrZero(
  amount: Rupiah,
  primaryWeights: readonly WeightedEntry[],
  fallbackWeights: readonly WeightedEntry[],
): Record<string, Rupiah> {
  if (amount === 0) {
    return {};
  }
  if (primaryWeights.length > 0) {
    return allocateProportional(amount, primaryWeights);
  }
  if (fallbackWeights.length > 0) {
    return allocateProportional(amount, fallbackWeights);
  }
  return { [UNCLAIMED_BUCKET_ID]: amount };
}

/**
 * Menghitung pembagian tagihan 1 struk secara proporsional per peserta menggunakan
 * integer-only Largest Remainder Method dan virtual bucket `__UNCLAIMED__`.
 *
 * Invariant: `sum(participantBreakdowns[id].total) + unclaimedTotal === bill.grandTotal`.
 */
export function calculateBillSplit(
  bill: EngineBill,
  participantIds: readonly string[],
): BillSplitResult {
  if (bill.sen) {
    const subtotal = exactSubtotal(bill.items);
    const { taxAmount, serviceCharge, discountAmount, roundingAdjustment } = bill.sen;
    const grandTotal = subtotal + taxAmount + serviceCharge - discountAmount + roundingAdjustment;
    if (wholeIdr(grandTotal) !== bill.grandTotal) {
      throw new FinancialEngineError("GRAND_TOTAL_MISMATCH", "Total sen berbeda dari total struk.");
    }
    const exact = calculateBillSplit({
      ...bill, ...bill.sen, sen: undefined, subtotal, grandTotal,
      items: bill.items.map(i => ({ ...i, totalPrice: i.totalPriceSen ?? i.totalPrice * 100 })),
    }, participantIds);
    return settleSen(exact, bill);
  }
  const uniqueParticipantIds: string[] = [];
  const participantSet = new Set<string>();
  for (const pid of participantIds) {
    if (participantSet.has(pid)) {
      throw new FinancialEngineError("DUPLICATE_ID", `ID peserta duplikat: ${pid}`);
    }
    participantSet.add(pid);
    uniqueParticipantIds.push(pid);
  }

  if (!participantSet.has(bill.paidByParticipantId)) {
    throw new FinancialEngineError(
      "UNKNOWN_PARTICIPANT",
      `Pembayar struk (${bill.paidByParticipantId}) tidak terdaftar di Room.`,
    );
  }

  const subtotal = assertNonNegativeInteger(bill.subtotal, "bill.subtotal");
  const taxAmount = assertNonNegativeInteger(bill.taxAmount, "bill.taxAmount");
  const serviceCharge = assertNonNegativeInteger(bill.serviceCharge, "bill.serviceCharge");
  const discountAmount = assertNonNegativeInteger(bill.discountAmount, "bill.discountAmount");
  const roundingAdjustment = assertSafeInteger(
    bill.roundingAdjustment,
    "bill.roundingAdjustment",
  );
  const grandTotal = assertNonNegativeInteger(bill.grandTotal, "bill.grandTotal");

  const maxAllowedDiscount = subtotal + taxAmount + serviceCharge;
  if (discountAmount > maxAllowedDiscount) {
    throw new FinancialEngineError(
      "DISCOUNT_EXCEEDS_TOTAL",
      `Diskon (${discountAmount}) tidak boleh melebihi subtotal + pajak + service (${maxAllowedDiscount}).`,
    );
  }

  const expectedGrandTotal =
    subtotal + taxAmount + serviceCharge - discountAmount + roundingAdjustment;
  if (expectedGrandTotal !== grandTotal) {
    throw new FinancialEngineError(
      "GRAND_TOTAL_MISMATCH",
      `Grand total struk (${grandTotal}) tidak cocok dengan rumus (${expectedGrandTotal}).`,
    );
  }

  const itemsSubtotalByKey: Record<string, Rupiah> = {
    [UNCLAIMED_BUCKET_ID]: 0,
  };

  for (const pid of uniqueParticipantIds) {
    itemsSubtotalByKey[pid] = 0;
  }

  const taxable: Record<string, number> = {};
  const serviceable: Record<string, number> = {};
  const fees: Record<string, number> = {};
  const taxFallback: Record<string, number> = {};
  const serviceFallback: Record<string, number> = {};
  const claimWeightFallback: Record<string, number> = {};
  const seenItemIds = new Set<string>();
  const unclaimedItemIds: string[] = [];
  let computedItemsSubtotal = 0;

  for (const item of bill.items) {
    if (seenItemIds.has(item.id)) {
      throw new FinancialEngineError("DUPLICATE_ID", `ID item duplikat pada struk: ${item.id}`);
    }
    seenItemIds.add(item.id);

    assertPositiveInteger(item.quantity, `item(${item.id}).quantity`, "INVALID_QUANTITY");
    const itemTotalPrice = assertNonNegativeInteger(item.totalPrice, `item(${item.id}).totalPrice`);
    computedItemsSubtotal += itemTotalPrice;

    function addBasis(key: string, amount: number, weight: number) {
      claimWeightFallback[key] = (claimWeightFallback[key] ?? 0) + weight;
      if (item.sharedFee) {
        fees[key] = (fees[key] ?? 0) + amount;
        return;
      }
      if (item.isTaxable !== false) {
        taxable[key] = (taxable[key] ?? 0) + amount;
        taxFallback[key] = (taxFallback[key] ?? 0) + weight;
      }
      if (item.hasService !== false) {
        serviceable[key] = (serviceable[key] ?? 0) + amount;
        serviceFallback[key] = (serviceFallback[key] ?? 0) + weight;
      }
    }
    if (item.claims.length === 0) {
      addBasis(UNCLAIMED_BUCKET_ID, itemTotalPrice, 1);
      itemsSubtotalByKey[UNCLAIMED_BUCKET_ID]! += itemTotalPrice;

      unclaimedItemIds.push(item.id);
      continue;
    }

    const seenClaimers = new Set<string>();
    const claimWeights: WeightedEntry[] = [];

    for (const claim of item.claims) {
      if (!participantSet.has(claim.participantId)) {
        throw new FinancialEngineError(
          "UNKNOWN_PARTICIPANT",
          `Pengklaim (${claim.participantId}) pada item ${item.id} tidak terdaftar di Room.`,
        );
      }
      if (seenClaimers.has(claim.participantId)) {
        throw new FinancialEngineError(
          "DUPLICATE_ID",
          `Klaim duplikat oleh ${claim.participantId} pada item ${item.id}.`,
        );
      }
      seenClaimers.add(claim.participantId);

      const shareCount = assertPositiveInteger(
        claim.shareCount,
        `claim(${item.id}:${claim.participantId}).shareCount`,
        "INVALID_SHARE_COUNT",
      );
      claimWeights.push({ id: claim.participantId, weight: shareCount });
    }

    const itemAllocation = allocateProportional(itemTotalPrice, claimWeights);
    for (const { id: pid, weight } of claimWeights) {
      const share = itemAllocation[pid]!;
      addBasis(pid, share, weight);
      itemsSubtotalByKey[pid]! += share;
    }
  }

  if (computedItemsSubtotal !== subtotal) {
    throw new FinancialEngineError(
      "SUBTOTAL_MISMATCH",
      `Jumlah harga item (${computedItemsSubtotal}) tidak sama dengan subtotal struk (${subtotal}).`,
    );
  }

  const allKeys = [...uniqueParticipantIds, UNCLAIMED_BUCKET_ID];


  const taxAllocation = allocateOrZero(taxAmount, buildWeightedEntries(allKeys, taxable), buildWeightedEntries(allKeys, taxFallback));
  const serviceAllocation = allocateOrZero(serviceCharge, buildWeightedEntries(allKeys, serviceable), buildWeightedEntries(allKeys, serviceFallback));

  const grossByKey: Record<string, Rupiah> = {};
  for (const key of allKeys) {
    grossByKey[key] =
      itemsSubtotalByKey[key]! + (taxAllocation[key] ?? 0) + (serviceAllocation[key] ?? 0);
  }
  const grossWeights = buildWeightedEntries(allKeys, grossByKey);

  // Alokasikan diskon terhadap grossShare menjamin 0 <= discountShare <= grossShare.
  const foodGross = Object.fromEntries(allKeys.map(key => [key, grossByKey[key]! - (fees[key] ?? 0)]));
  const foodLimit = Object.values(foodGross).reduce((sum, v) => sum + v, 0);
  // Voucher penuh bisa melampaui nilai makanan. Hanya kelebihannya mengurangi biaya bersama.
  const discountAllocation = allocateOrZero(Math.min(discountAmount, foodLimit),
    buildWeightedEntries(allKeys, foodGross), grossWeights);
  if (discountAmount > foodLimit) {
    const extra = allocateProportional(discountAmount - foodLimit, buildWeightedEntries(allKeys, fees));
    for (const key of allKeys) discountAllocation[key] = (discountAllocation[key] ?? 0) + (extra[key] ?? 0);
  }

  const afterDiscountByKey: Record<string, Rupiah> = {};
  for (const key of allKeys) {
    afterDiscountByKey[key] = grossByKey[key]! - (discountAllocation[key] ?? 0);
  }
  const afterDiscountWeights = buildWeightedEntries(allKeys, afterDiscountByKey);

  // Jika pembulatan negatif, alokasi terhadap afterDiscount memastikan total per peserta >= 0.
  const roundingAllocation =
    roundingAdjustment < 0
      ? allocateOrZero(roundingAdjustment, afterDiscountWeights, grossWeights)
      : allocateOrZero(roundingAdjustment, grossWeights, buildWeightedEntries(allKeys, claimWeightFallback));

  const participantBreakdowns: Record<string, ParticipantBillBreakdown> = {};

  for (const pid of uniqueParticipantIds) {
    const pItems = itemsSubtotalByKey[pid]!;
    const pTax = taxAllocation[pid] ?? 0;
    const pService = serviceAllocation[pid] ?? 0;
    const pDiscount = discountAllocation[pid] ?? 0;
    const pRounding = roundingAllocation[pid] ?? 0;
    const rawTotal = pItems + pTax + pService - pDiscount + pRounding;

    participantBreakdowns[pid] = {
      participantId: pid,
      itemsSubtotal: pItems,
      taxShare: pTax,
      serviceShare: pService,
      discountShare: pDiscount,
      roundingShare: pRounding,
      total: rawTotal === 0 ? 0 : rawTotal,
    };
  }

  const unclaimedSubtotal = itemsSubtotalByKey[UNCLAIMED_BUCKET_ID]!;
  const unclaimedTax = taxAllocation[UNCLAIMED_BUCKET_ID] ?? 0;
  const unclaimedService = serviceAllocation[UNCLAIMED_BUCKET_ID] ?? 0;
  const unclaimedDiscount = discountAllocation[UNCLAIMED_BUCKET_ID] ?? 0;
  const unclaimedRounding = roundingAllocation[UNCLAIMED_BUCKET_ID] ?? 0;
  const rawUnclaimedTotal =
    unclaimedSubtotal + unclaimedTax + unclaimedService - unclaimedDiscount + unclaimedRounding;

  return {
    billId: bill.id,
    grandTotal,
    participantBreakdowns,
    unclaimedSubtotal,
    unclaimedTax,
    unclaimedService,
    unclaimedDiscount,
    unclaimedRounding,
    unclaimedTotal: rawUnclaimedTotal === 0 ? 0 : rawUnclaimedTotal,
    unclaimedItemIds,
    isFullyClaimed: unclaimedItemIds.length === 0,
  };
}

/** Bagikan sisa Rupiah sekali dari beban akhir dalam sen, termasuk bagian belum diklaim. */
function settleSen(exact: BillSplitResult, bill: EngineBill): BillSplitResult {
  const bucket = UNCLAIMED_BUCKET_ID;
  const rows = [...Object.values(exact.participantBreakdowns), {
    participantId: bucket, itemsSubtotal: exact.unclaimedSubtotal, taxShare: exact.unclaimedTax,
    serviceShare: exact.unclaimedService, discountShare: exact.unclaimedDiscount,
    total: exact.unclaimedTotal,
  }];
  function project(amount: number, field: "itemsSubtotal" | "taxShare" | "serviceShare" | "discountShare" | "total") {
    return allocateProportional(amount, rows.map(row => ({ id: row.participantId, weight: row[field] })));
  }
  const items = project(bill.subtotal, "itemsSubtotal");
  const tax = project(bill.taxAmount, "taxShare");
  const service = project(bill.serviceCharge, "serviceShare");
  const discount = project(bill.discountAmount, "discountShare");
  const totals = project(bill.grandTotal, "total");
  function breakdown(id: string) {
    return {
      participantId: id, itemsSubtotal: items[id]!, taxShare: tax[id]!, serviceShare: service[id]!,
      discountShare: discount[id]!, total: totals[id]!,
      roundingShare: totals[id]! - items[id]! - tax[id]! - service[id]! + discount[id]!,
    };
  }
  const unclaimed = breakdown(bucket);
  return {
    ...exact, grandTotal: bill.grandTotal,
    participantBreakdowns: Object.fromEntries(Object.keys(exact.participantBreakdowns).map(id => [id, breakdown(id)])),
    unclaimedSubtotal: unclaimed.itemsSubtotal, unclaimedTax: unclaimed.taxShare,
    unclaimedService: unclaimed.serviceShare, unclaimedDiscount: unclaimed.discountShare,
    unclaimedRounding: unclaimed.roundingShare, unclaimedTotal: unclaimed.total,
  };
}
