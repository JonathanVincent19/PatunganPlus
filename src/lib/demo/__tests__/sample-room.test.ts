import { describe, expect, it } from "vitest";
import { calculateRoomBalances, type EngineBill } from "@/lib/engine";
import { DEMO_ROOM_SNAPSHOT } from "../sample-room";

describe("DEMO_ROOM_SNAPSHOT", () => {
  it("valid dengan engine calculateRoomBalances (selisih Rp 0, Expense Mediator aktif)", () => {
    const engineBills: EngineBill[] = DEMO_ROOM_SNAPSHOT.bills.map((bill) => ({
      id: bill.id,
      title: bill.title,
      paidByParticipantId: bill.paidByParticipantId,
      subtotal: bill.subtotal,
      taxAmount: bill.taxAmount,
      serviceCharge: bill.serviceCharge,
      discountAmount: bill.discountAmount,
      roundingAdjustment: bill.roundingAdjustment,
      grandTotal: bill.grandTotal,
      items: bill.items.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        totalPrice: item.totalPrice,
        claims: item.claims.map((c) => ({
          participantId: c.participantId,
          shareCount: c.shareCount,
        })),
      })),
    }));

    const result = calculateRoomBalances(DEMO_ROOM_SNAPSHOT.participants, engineBills);
    expect(result.totalRoomSpend).toBe(209_300 + 92_400);
    expect(result.isExpenseMediatorActive).toBe(true);
    expect(result.isComplete).toBe(false);
    expect(result.totalUnclaimed).toBeGreaterThan(0);

    const netSum = result.participantBalances.reduce((s, p) => s + p.netBalance, 0);
    expect(netSum).toBe(0);
  });
});
