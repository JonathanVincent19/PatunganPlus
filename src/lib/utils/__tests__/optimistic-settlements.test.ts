import { describe, expect, it } from "vitest";
import type { SettlementRecord } from "@/lib/supabase/types";
import { applyOptimisticSettlementToggle } from "../optimistic-settlements";

describe("applyOptimisticSettlementToggle", () => {
  it("menambahkan record baru jika pasangan transfer belum ada tanpa memutasi array asal", () => {
    const initial: SettlementRecord[] = [];
    const next = applyOptimisticSettlementToggle(initial, {
      roomId: "room-1",
      fromParticipantId: "p-a",
      toParticipantId: "p-b",
      amount: 45_000,
      isPaid: true,
      nowIso: "2026-12-15T10:00:00Z",
    });

    expect(initial).toHaveLength(0);
    expect(next).toEqual([
      {
        id: "optimistic-p-a-p-b",
        roomId: "room-1",
        fromParticipantId: "p-a",
        toParticipantId: "p-b",
        amount: 45_000,
        isPaid: true,
        paidAt: "2026-12-15T10:00:00Z",
        updatedAt: "2026-12-15T10:00:00Z",
      },
    ]);
  });

  it("memperbarui record yang sudah ada saat nominal berubah atau status dibatalkan", () => {
    const initial: SettlementRecord[] = [
      {
        id: "settle-1",
        roomId: "room-1",
        fromParticipantId: "p-a",
        toParticipantId: "p-b",
        amount: 30_000,
        isPaid: true,
        paidAt: "2026-12-15T09:00:00Z",
        updatedAt: "2026-12-15T09:00:00Z",
      },
    ];

    const updatedPaid = applyOptimisticSettlementToggle(initial, {
      roomId: "room-1",
      fromParticipantId: "p-a",
      toParticipantId: "p-b",
      amount: 52_500,
      isPaid: true,
      nowIso: "2026-12-15T10:05:00Z",
    });

    expect(updatedPaid[0]).toMatchObject({
      id: "settle-1",
      amount: 52_500,
      isPaid: true,
      paidAt: "2026-12-15T10:05:00Z",
    });

    const cancelled = applyOptimisticSettlementToggle(updatedPaid, {
      roomId: "room-1",
      fromParticipantId: "p-a",
      toParticipantId: "p-b",
      amount: 52_500,
      isPaid: false,
      nowIso: "2026-12-15T10:06:00Z",
    });

    expect(cancelled[0]).toMatchObject({
      id: "settle-1",
      amount: 52_500,
      isPaid: false,
      paidAt: null,
    });
  });
});
