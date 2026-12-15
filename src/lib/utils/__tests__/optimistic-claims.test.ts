import { describe, expect, it } from "vitest";
import { calculateBillSplit } from "@/lib/engine";
import type { BillRecord } from "@/lib/supabase/types";
import { applyOptimisticClaim } from "../optimistic-claims";

const BASE_BILLS: BillRecord[] = [
  {
    id: "bill-1",
    roomId: "room-1",
    paidByParticipantId: "p1",
    title: "Kopi & Dimsum",
    hasReceiptImage: false,
    subtotal: 100_000,
    taxAmount: 10_000,
    serviceCharge: 5_000,
    discountAmount: 0,
    roundingAdjustment: 0,
    grandTotal: 115_000,
    createdAt: "2026-12-15T00:00:00Z",
    updatedAt: "2026-12-15T00:00:00Z",
    items: [
      {
        id: "item-1",
        billId: "bill-1",
        name: "Platter Dimsum",
        quantity: 4,
        unitPrice: 25_000,
        totalPrice: 100_000,
        sortOrder: 0,
        claims: [],
      },
    ],
  },
];

describe("applyOptimisticClaim & multi-share split", () => {
  it("menambah klaim (0 -> 1), mengubah porsi (1 -> 2), lalu menghapus klaim (2 -> 0)", () => {
    const step1 = applyOptimisticClaim(BASE_BILLS, {
      billItemId: "item-1",
      participantId: "p1",
      shareCount: 1,
    });
    expect(step1[0]?.items[0]?.claims).toHaveLength(1);
    expect(step1[0]?.items[0]?.claims[0]?.shareCount).toBe(1);

    const step2 = applyOptimisticClaim(step1, {
      billItemId: "item-1",
      participantId: "p1",
      shareCount: 2,
    });
    expect(step2[0]?.items[0]?.claims).toHaveLength(1);
    expect(step2[0]?.items[0]?.claims[0]?.shareCount).toBe(2);

    const step3 = applyOptimisticClaim(step2, {
      billItemId: "item-1",
      participantId: "p1",
      shareCount: 0,
    });
    expect(step3[0]?.items[0]?.claims).toHaveLength(0);
  });

  it("split 1 item oleh 3 orang dengan shareCount berbeda (2:1:1) tetap tepat Grand Total", () => {
    let bills = applyOptimisticClaim(BASE_BILLS, {
      billItemId: "item-1",
      participantId: "p1",
      shareCount: 2,
    });
    bills = applyOptimisticClaim(bills, {
      billItemId: "item-1",
      participantId: "p2",
      shareCount: 1,
    });
    bills = applyOptimisticClaim(bills, {
      billItemId: "item-1",
      participantId: "p3",
      shareCount: 1,
    });

    const targetBill = bills[0];
    expect(targetBill).toBeDefined();
    if (!targetBill) return;

    const split = calculateBillSplit(
      {
        id: targetBill.id,
        title: targetBill.title,
        paidByParticipantId: targetBill.paidByParticipantId,
        subtotal: targetBill.subtotal,
        taxAmount: targetBill.taxAmount,
        serviceCharge: targetBill.serviceCharge,
        discountAmount: targetBill.discountAmount,
        roundingAdjustment: targetBill.roundingAdjustment,
        grandTotal: targetBill.grandTotal,
        items: targetBill.items.map((item) => ({
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          totalPrice: item.totalPrice,
          claims: item.claims.map((c) => ({
            participantId: c.participantId,
            shareCount: c.shareCount,
          })),
        })),
      },
      ["p1", "p2", "p3"],
    );

    expect(split.participantBreakdowns.p1?.total).toBe(57_500);
    expect(split.participantBreakdowns.p2?.total).toBe(28_750);
    expect(split.participantBreakdowns.p3?.total).toBe(28_750);
    expect(split.unclaimedTotal).toBe(0);
    const totalSum = Object.values(split.participantBreakdowns).reduce(
      (sum, row) => sum + row.total,
      0,
    );
    expect(totalSum + split.unclaimedTotal).toBe(targetBill.grandTotal);
  });
});
