import { describe, expect, it } from "vitest";
import { FinancialEngineError } from "../errors";
import { calculateRoomBalances, simplifyDebts } from "../settlement";
import type { EngineBill, EngineParticipant } from "../types";

const participants3: EngineParticipant[] = [
  { id: "a", name: "Ani" },
  { id: "b", name: "Budi" },
  { id: "c", name: "Citi" },
];

describe("calculateRoomBalances & simplifyDebts", () => {
  it("Edge Case #1 & #13: single bill + sponsor non-makan", () => {
    const bills: EngineBill[] = [
      {
        id: "bill-1",
        title: "Traktir Talangan",
        paidByParticipantId: "a",
        subtotal: 200_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 200_000,
        items: [
          {
            id: "i1",
            name: "Paket Berdua",
            quantity: 2,
            totalPrice: 200_000,
            claims: [
              { participantId: "b", shareCount: 1 },
              { participantId: "c", shareCount: 1 },
            ],
          },
        ],
      },
    ];

    const res = calculateRoomBalances(participants3, bills);
    expect(res.isExpenseMediatorActive).toBe(false);
    expect(res.isComplete).toBe(true);
    expect(res.transfers).toEqual([
      { fromParticipantId: "b", toParticipantId: "a", amount: 100_000 },
      { fromParticipantId: "c", toParticipantId: "a", amount: 100_000 },
    ]);
  });

  it("Edge Case #16: circular debt cancellation (A->B->C->A) menjadi 0 transfer", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Struk 1",
        paidByParticipantId: "a",
        subtotal: 90_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 90_000,
        items: [
          {
            id: "i1",
            name: "Menu 1",
            quantity: 3,
            totalPrice: 90_000,
            claims: [
              { participantId: "a", shareCount: 1 },
              { participantId: "b", shareCount: 1 },
              { participantId: "c", shareCount: 1 },
            ],
          },
        ],
      },
      {
        id: "b2",
        title: "Struk 2",
        paidByParticipantId: "b",
        subtotal: 90_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 90_000,
        items: [
          {
            id: "i2",
            name: "Menu 2",
            quantity: 3,
            totalPrice: 90_000,
            claims: [
              { participantId: "a", shareCount: 1 },
              { participantId: "b", shareCount: 1 },
              { participantId: "c", shareCount: 1 },
            ],
          },
        ],
      },
      {
        id: "b3",
        title: "Struk 3",
        paidByParticipantId: "c",
        subtotal: 90_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 90_000,
        items: [
          {
            id: "i3",
            name: "Menu 3",
            quantity: 3,
            totalPrice: 90_000,
            claims: [
              { participantId: "a", shareCount: 1 },
              { participantId: "b", shareCount: 1 },
              { participantId: "c", shareCount: 1 },
            ],
          },
        ],
      },
    ];

    const res = calculateRoomBalances(participants3, bills);
    expect(res.isExpenseMediatorActive).toBe(true);
    expect(res.transfers).toEqual([]);
    for (const p of res.participantBalances) {
      expect(p.netBalance).toBe(0);
    }
  });

  it("Edge Case #17: two-way offset menjadi 1 transfer bersih", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Makan",
        paidByParticipantId: "a",
        subtotal: 100_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 100_000,
        items: [
          {
            id: "i1",
            name: "Share",
            quantity: 2,
            totalPrice: 100_000,
            claims: [
              { participantId: "a", shareCount: 1 },
              { participantId: "b", shareCount: 1 },
            ],
          },
        ],
      },
      {
        id: "b2",
        title: "Kopi",
        paidByParticipantId: "b",
        subtotal: 60_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 60_000,
        items: [
          {
            id: "i2",
            name: "Kopi Berdua",
            quantity: 2,
            totalPrice: 60_000,
            claims: [
              { participantId: "a", shareCount: 1 },
              { participantId: "b", shareCount: 1 },
            ],
          },
        ],
      },
    ];

    const res = calculateRoomBalances(participants3.slice(0, 2), bills);
    expect(res.transfers).toEqual([
      { fromParticipantId: "b", toParticipantId: "a", amount: 20_000 },
    ]);
  });

  it("Edge Case #18: multi-bill kompleks 5 peserta, 3 pembayar menghasilkan <= N-1 transfer & saldo akhir 0", () => {
    const people: EngineParticipant[] = [
      { id: "p1", name: "P1" },
      { id: "p2", name: "P2" },
      { id: "p3", name: "P3" },
      { id: "p4", name: "P4" },
      { id: "p5", name: "P5" },
    ];
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Makan Malam",
        paidByParticipantId: "p1",
        subtotal: 350_000,
        taxAmount: 35_000,
        serviceCharge: 17_500,
        discountAmount: 20_000,
        roundingAdjustment: -2,
        grandTotal: 382_498,
        items: [
          {
            id: "i1",
            name: "Set Menu",
            quantity: 5,
            totalPrice: 350_000,
            claims: [
              { participantId: "p1", shareCount: 2 },
              { participantId: "p2", shareCount: 1 },
              { participantId: "p3", shareCount: 1 },
              { participantId: "p4", shareCount: 2 },
              { participantId: "p5", shareCount: 1 },
            ],
          },
        ],
      },
      {
        id: "b2",
        title: "Kopi",
        paidByParticipantId: "p2",
        subtotal: 120_000,
        taxAmount: 12_000,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 3,
        grandTotal: 132_003,
        items: [
          {
            id: "i2",
            name: "Kopi",
            quantity: 4,
            totalPrice: 120_000,
            claims: [
              { participantId: "p1", shareCount: 1 },
              { participantId: "p2", shareCount: 1 },
              { participantId: "p3", shareCount: 1 },
              { participantId: "p5", shareCount: 1 },
            ],
          },
        ],
      },
      {
        id: "b3",
        title: "Parkir & Tol",
        paidByParticipantId: "p3",
        subtotal: 50_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 50_000,
        items: [
          {
            id: "i3",
            name: "Tol",
            quantity: 1,
            totalPrice: 50_000,
            claims: people.map((p) => ({ participantId: p.id, shareCount: 1 })),
          },
        ],
      },
    ];

    const res = calculateRoomBalances(people, bills);
    expect(res.isExpenseMediatorActive).toBe(true);
    expect(res.totalRoomSpend).toBe(382_498 + 132_003 + 50_000);
    expect(res.transfers.length).toBeLessThanOrEqual(4);

    // Verifikasi semua transfer valid dan menihilkan netBalance
    const residual = new Map<string, number>();
    for (const b of res.participantBalances) {
      residual.set(b.participantId, b.netBalance);
    }
    for (const t of res.transfers) {
      expect(t.amount).toBeGreaterThan(0);
      expect(t.fromParticipantId).not.toBe(t.toParticipantId);
      residual.set(t.fromParticipantId, (residual.get(t.fromParticipantId) ?? 0) + t.amount);
      residual.set(t.toParticipantId, (residual.get(t.toParticipantId) ?? 0) - t.amount);
    }
    for (const val of residual.values()) {
      expect(val).toBe(0);
    }
  });

  it("Edge Case #14 & #15 pada level room: partially claimed & unclaimed menjaga saldo tetap seimbang", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Struk Campur",
        paidByParticipantId: "a",
        subtotal: 100_000,
        taxAmount: 10_000,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 110_000,
        items: [
          {
            id: "i1",
            name: "Klaim B",
            quantity: 1,
            totalPrice: 60_000,
            claims: [{ participantId: "b", shareCount: 1 }],
          },
          {
            id: "i2",
            name: "Belum Diklaim",
            quantity: 1,
            totalPrice: 40_000,
            claims: [],
          },
        ],
      },
    ];

    const res = calculateRoomBalances(participants3.slice(0, 2), bills);
    expect(res.isComplete).toBe(false);
    expect(res.totalUnclaimed).toBe(44_000);
    expect(res.transfers).toEqual([
      { fromParticipantId: "b", toParticipantId: "a", amount: 66_000 },
    ]);
  });

  it("simplifyDebts memakai tie-breaker ID dan menolak input invalid/duplikat", () => {
    const tied = simplifyDebts([
      {
        participantId: "b",
        totalPaid: 50_000,
        unclaimedPaidAmount: 0,
        effectivePaid: 50_000,
        totalOwed: 0,
        netBalance: 50_000,
      },
      {
        participantId: "a",
        totalPaid: 50_000,
        unclaimedPaidAmount: 0,
        effectivePaid: 50_000,
        totalOwed: 0,
        netBalance: 50_000,
      },
      {
        participantId: "d",
        totalPaid: 0,
        unclaimedPaidAmount: 0,
        effectivePaid: 0,
        totalOwed: 50_000,
        netBalance: -50_000,
      },
      {
        participantId: "c",
        totalPaid: 0,
        unclaimedPaidAmount: 0,
        effectivePaid: 0,
        totalOwed: 50_000,
        netBalance: -50_000,
      },
    ]);

    expect(tied).toEqual([
      { fromParticipantId: "c", toParticipantId: "a", amount: 50_000 },
      { fromParticipantId: "d", toParticipantId: "b", amount: 50_000 },
    ]);

    expect(() =>
      simplifyDebts([
        {
          participantId: "a",
          totalPaid: 100,
          unclaimedPaidAmount: 0,
          effectivePaid: 100,
          totalOwed: 0,
          netBalance: 100,
        },
        {
          participantId: "a",
          totalPaid: 0,
          unclaimedPaidAmount: 0,
          effectivePaid: 0,
          totalOwed: 100,
          netBalance: -100,
        },
      ]),
    ).toThrow(FinancialEngineError);

    expect(() =>
      simplifyDebts([
        {
          participantId: "a",
          totalPaid: 100,
          unclaimedPaidAmount: 0,
          effectivePaid: 100,
          totalOwed: 0,
          netBalance: 100,
        },
        {
          participantId: "b",
          totalPaid: 0,
          unclaimedPaidAmount: 0,
          effectivePaid: 0,
          totalOwed: 90,
          netBalance: -90,
        },
      ]),
    ).toThrow(FinancialEngineError);
  });

  it("calculateRoomBalances menangani room kosong dan menolak duplikat peserta/struk", () => {
    const emptyRes = calculateRoomBalances(participants3, []);
    expect(emptyRes.totalRoomSpend).toBe(0);
    expect(emptyRes.transfers).toEqual([]);
    expect(emptyRes.isComplete).toBe(true);
    expect(emptyRes.isExpenseMediatorActive).toBe(false);

    expect(() =>
      calculateRoomBalances(
        [
          { id: "a", name: "Ani" },
          { id: "a", name: "Ani 2" },
        ],
        [],
      ),
    ).toThrow(FinancialEngineError);

    const bill: EngineBill = {
      id: "dup-bill",
      title: "Struk",
      paidByParticipantId: "a",
      subtotal: 10_000,
      taxAmount: 0,
      serviceCharge: 0,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 10_000,
      items: [
        {
          id: "i1",
          name: "Teh",
          quantity: 1,
          totalPrice: 10_000,
          claims: [{ participantId: "a", shareCount: 1 }],
        },
      ],
    };
    expect(() => calculateRoomBalances(participants3, [bill, bill])).toThrow(
      FinancialEngineError,
    );
  });
});
