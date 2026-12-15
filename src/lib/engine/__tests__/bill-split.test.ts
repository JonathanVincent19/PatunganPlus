import { describe, expect, it } from "vitest";
import { calculateBillSplit } from "../bill-split";
import { FinancialEngineError } from "../errors";
import type { EngineBill } from "../types";

describe("calculateBillSplit", () => {
  it("Edge Case #1: single bill, single participant", () => {
    const bill: EngineBill = {
      id: "bill-1",
      title: "Makan Siang",
      paidByParticipantId: "u1",
      subtotal: 50_000,
      taxAmount: 5_000,
      serviceCharge: 2_500,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 57_500,
      items: [
        {
          id: "item-1",
          name: "Nasi Goreng",
          quantity: 1,
          totalPrice: 50_000,
          claims: [{ participantId: "u1", shareCount: 1 }],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["u1"]);
    expect(result.isFullyClaimed).toBe(true);
    expect(result.unclaimedTotal).toBe(0);
    expect(result.participantBreakdowns.u1).toEqual({
      participantId: "u1",
      itemsSubtotal: 50_000,
      taxShare: 5_000,
      serviceShare: 2_500,
      discountShare: 0,
      roundingShare: 0,
      total: 57_500,
    });
  });

  it("Edge Case #5: item bundle promo (3x Dimsum = Rp 20.000) memakai totalPrice", () => {
    const bill: EngineBill = {
      id: "bill-bundle",
      title: "Dimsum",
      paidByParticipantId: "a",
      subtotal: 20_000,
      taxAmount: 0,
      serviceCharge: 0,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 20_000,
      items: [
        {
          id: "dimsum",
          name: "3x Dimsum Bundle",
          quantity: 3,
          totalPrice: 20_000,
          claims: [
            { participantId: "a", shareCount: 1 },
            { participantId: "b", shareCount: 1 },
            { participantId: "c", shareCount: 1 },
          ],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["a", "b", "c"]);
    expect(result.participantBreakdowns.a?.total).toBe(6_667);
    expect(result.participantBreakdowns.b?.total).toBe(6_667);
    expect(result.participantBreakdowns.c?.total).toBe(6_666);
  });

  it("Edge Case #6 & #7: pajak PB1 (10%) + Service Charge (5%) & pajak majemuk proporsional", () => {
    // Subtotal 100.000, Service 5% = 5.000, PB1 10% atas (100.000 + 5.000) = 10.500 -> Grand Total 115.500
    const bill: EngineBill = {
      id: "bill-tax",
      title: "Resto",
      paidByParticipantId: "a",
      subtotal: 100_000,
      taxAmount: 10_500,
      serviceCharge: 5_000,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 115_500,
      items: [
        {
          id: "i1",
          name: "Steak",
          quantity: 1,
          totalPrice: 70_000,
          claims: [{ participantId: "a", shareCount: 1 }],
        },
        {
          id: "i2",
          name: "Pasta",
          quantity: 1,
          totalPrice: 30_000,
          claims: [{ participantId: "b", shareCount: 1 }],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["a", "b"]);
    expect(result.participantBreakdowns.a).toEqual({
      participantId: "a",
      itemsSubtotal: 70_000,
      taxShare: 7_350,
      serviceShare: 3_500,
      discountShare: 0,
      roundingShare: 0,
      total: 80_850,
    });
    expect(result.participantBreakdowns.b).toEqual({
      participantId: "b",
      itemsSubtotal: 30_000,
      taxShare: 3_150,
      serviceShare: 1_500,
      discountShare: 0,
      roundingShare: 0,
      total: 34_650,
    });
    expect(
      (result.participantBreakdowns.a?.total ?? 0) + (result.participantBreakdowns.b?.total ?? 0),
    ).toBe(115_500);
  });

  it("Edge Case #8 & #9: kombinasi pajak + service + diskon + pembulatan POS negatif/positif", () => {
    const billNeg: EngineBill = {
      id: "bill-pos-neg",
      title: "Kafe",
      paidByParticipantId: "a",
      subtotal: 100_000,
      taxAmount: 10_000,
      serviceCharge: 5_000,
      discountAmount: 25_000,
      roundingAdjustment: -3,
      grandTotal: 89_997,
      items: [
        {
          id: "i1",
          name: "Kopi",
          quantity: 3,
          totalPrice: 100_000,
          claims: [
            { participantId: "a", shareCount: 1 },
            { participantId: "b", shareCount: 1 },
            { participantId: "c", shareCount: 1 },
          ],
        },
      ],
    };

    const resNeg = calculateBillSplit(billNeg, ["a", "b", "c"]);
    const sumNeg = Object.values(resNeg.participantBreakdowns).reduce((s, p) => s + p.total, 0);
    expect(sumNeg + resNeg.unclaimedTotal).toBe(89_997);

    const billPos: EngineBill = {
      ...billNeg,
      id: "bill-pos-pos",
      roundingAdjustment: 4,
      grandTotal: 90_004,
    };
    const resPos = calculateBillSplit(billPos, ["a", "b", "c"]);
    const sumPos = Object.values(resPos.participantBreakdowns).reduce((s, p) => s + p.total, 0);
    expect(sumPos + resPos.unclaimedTotal).toBe(90_004);
  });

  it("Edge Case #10: diskon 100% / voucher penuh menghasilkan Rp 0 untuk semua peserta tanpa negatif", () => {
    // Item 10.000 dibagi 3 tak habis bagi, ditambah PB1 1.000 -> total 11.000, diskon 11.000 -> grandTotal 0
    const bill: EngineBill = {
      id: "bill-voucher-100",
      title: "Promo 100%",
      paidByParticipantId: "a",
      subtotal: 10_000,
      taxAmount: 1_000,
      serviceCharge: 0,
      discountAmount: 11_000,
      roundingAdjustment: 0,
      grandTotal: 0,
      items: [
        {
          id: "i1",
          name: "Paket Berbagi",
          quantity: 1,
          totalPrice: 10_000,
          claims: [
            { participantId: "a", shareCount: 1 },
            { participantId: "b", shareCount: 1 },
            { participantId: "c", shareCount: 1 },
          ],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["a", "b", "c"]);
    expect(result.participantBreakdowns.a?.total).toBe(0);
    expect(result.participantBreakdowns.b?.total).toBe(0);
    expect(result.participantBreakdowns.c?.total).toBe(0);
    expect(result.unclaimedTotal).toBe(0);
  });

  it("Edge Case #10b: menolak discountAmount melebihi subtotal + taxAmount + serviceCharge", () => {
    const invalidBill: EngineBill = {
      id: "bill-over-discount",
      title: "Over Discount",
      paidByParticipantId: "a",
      subtotal: 50_000,
      taxAmount: 5_000,
      serviceCharge: 0,
      discountAmount: 60_000,
      roundingAdjustment: 0,
      grandTotal: 0,
      items: [
        {
          id: "i1",
          name: "Ayam",
          quantity: 1,
          totalPrice: 50_000,
          claims: [{ participantId: "a", shareCount: 1 }],
        },
      ],
    };

    expect(() => calculateBillSplit(invalidBill, ["a"])).toThrow(FinancialEngineError);
  });

  it("Edge Case #11: item gratis Rp 0 (complimentary) tidak menyebabkan division by zero", () => {
    const bill: EngineBill = {
      id: "bill-free-item",
      title: "Free Tea",
      paidByParticipantId: "a",
      subtotal: 0,
      taxAmount: 0,
      serviceCharge: 0,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 0,
      items: [
        {
          id: "free-1",
          name: "Air Mineral Gratis",
          quantity: 2,
          totalPrice: 0,
          claims: [
            { participantId: "a", shareCount: 1 },
            { participantId: "b", shareCount: 1 },
          ],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["a", "b"]);
    expect(result.participantBreakdowns.a?.total).toBe(0);
    expect(result.participantBreakdowns.b?.total).toBe(0);
    expect(result.isFullyClaimed).toBe(true);
  });

  it("Edge Case #12: peserta pasif (klaim 0 item) tetap Rp 0 dan tidak kena pajak", () => {
    const bill: EngineBill = {
      id: "bill-passive",
      title: "Makan",
      paidByParticipantId: "a",
      subtotal: 40_000,
      taxAmount: 4_000,
      serviceCharge: 0,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 44_000,
      items: [
        {
          id: "i1",
          name: "Bakmi",
          quantity: 1,
          totalPrice: 40_000,
          claims: [{ participantId: "a", shareCount: 1 }],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["a", "b"]);
    expect(result.participantBreakdowns.b?.total).toBe(0);
    expect(result.participantBreakdowns.b?.taxShare).toBe(0);
    expect(result.participantBreakdowns.a?.total).toBe(44_000);
  });

  it("Edge Case #14: struk diklaim sebagian memakai virtual __UNCLAIMED__ bucket", () => {
    const bill: EngineBill = {
      id: "bill-partial",
      title: "Resto",
      paidByParticipantId: "a",
      subtotal: 100_000,
      taxAmount: 10_000,
      serviceCharge: 5_000,
      discountAmount: 15_000,
      roundingAdjustment: 0,
      grandTotal: 100_000,
      items: [
        {
          id: "i1",
          name: "Menu A",
          quantity: 1,
          totalPrice: 60_000,
          claims: [{ participantId: "a", shareCount: 1 }],
        },
        {
          id: "i2",
          name: "Menu Belum Diklaim",
          quantity: 1,
          totalPrice: 40_000,
          claims: [],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["a", "b"]);
    expect(result.isFullyClaimed).toBe(false);
    expect(result.unclaimedItemIds).toEqual(["i2"]);
    expect(result.participantBreakdowns.a?.total).toBe(60_000);
    expect(result.unclaimedTotal).toBe(40_000);
    expect((result.participantBreakdowns.a?.total ?? 0) + result.unclaimedTotal).toBe(100_000);
  });

  it("Edge Case #15: struk dengan 0 klaim sama sekali menaruh 100% ke unclaimedTotal", () => {
    const bill: EngineBill = {
      id: "bill-unclaimed-all",
      title: "Struk Baru",
      paidByParticipantId: "a",
      subtotal: 50_000,
      taxAmount: 5_000,
      serviceCharge: 2_500,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 57_500,
      items: [
        {
          id: "i1",
          name: "Sate",
          quantity: 1,
          totalPrice: 50_000,
          claims: [],
        },
      ],
    };

    const result = calculateBillSplit(bill, ["a", "b"]);
    expect(result.isFullyClaimed).toBe(false);
    expect(result.participantBreakdowns.a?.total).toBe(0);
    expect(result.participantBreakdowns.b?.total).toBe(0);
    expect(result.unclaimedTotal).toBe(57_500);
    expect(result.unclaimedItemIds).toEqual(["i1"]);
  });

  it("Edge Case #20: determinisme & penolakan input tidak valid", () => {
    const validBill: EngineBill = {
      id: "b1",
      title: "Tes",
      paidByParticipantId: "a",
      subtotal: 30_000,
      taxAmount: 3_001,
      serviceCharge: 0,
      discountAmount: 0,
      roundingAdjustment: 0,
      grandTotal: 33_001,
      items: [
        {
          id: "i1",
          name: "Item 1",
          quantity: 1,
          totalPrice: 10_000,
          claims: [{ participantId: "a", shareCount: 1 }],
        },
        {
          id: "i2",
          name: "Item 2",
          quantity: 1,
          totalPrice: 20_000,
          claims: [
            { participantId: "b", shareCount: 2 },
            { participantId: "c", shareCount: 1 },
          ],
        },
      ],
    };

    const r1 = calculateBillSplit(validBill, ["a", "b", "c"]);
    const r2 = calculateBillSplit(
      {
        ...validBill,
        items: [...validBill.items].reverse(),
      },
      ["c", "b", "a"],
    );
    expect(r1.participantBreakdowns).toEqual(r2.participantBreakdowns);

    expect(() =>
      calculateBillSplit({ ...validBill, subtotal: 29_999, grandTotal: 33_000 }, ["a", "b", "c"]),
    ).toThrow(FinancialEngineError);

    expect(() =>
      calculateBillSplit({ ...validBill, grandTotal: 33_000 }, ["a", "b", "c"]),
    ).toThrow(FinancialEngineError);

    expect(() =>
      calculateBillSplit({ ...validBill, paidByParticipantId: "ghost" }, ["a", "b", "c"]),
    ).toThrow(FinancialEngineError);

    expect(() =>
      calculateBillSplit(
        {
          ...validBill,
          items: [
            {
              id: "i1",
              name: "Bad",
              quantity: 1,
              totalPrice: 30_000,
              claims: [{ participantId: "a", shareCount: 0 }],
            },
          ],
        },
        ["a"],
      ),
    ).toThrow(FinancialEngineError);

    // Duplikat participantIds
    expect(() => calculateBillSplit(validBill, ["a", "a", "b", "c"])).toThrow(
      FinancialEngineError,
    );

    // Duplikat item ID
    expect(() =>
      calculateBillSplit(
        {
          ...validBill,
          subtotal: 20_000,
          taxAmount: 0,
          grandTotal: 20_000,
          items: [
            { id: "dup", name: "A", quantity: 1, totalPrice: 10_000, claims: [] },
            { id: "dup", name: "B", quantity: 1, totalPrice: 10_000, claims: [] },
          ],
        },
        ["a"],
      ),
    ).toThrow(FinancialEngineError);

    // Pengklaim tidak terdaftar & klaim duplikat pada item yang sama
    expect(() =>
      calculateBillSplit(
        {
          ...validBill,
          subtotal: 10_000,
          taxAmount: 0,
          grandTotal: 10_000,
          items: [
            {
              id: "i1",
              name: "Item",
              quantity: 1,
              totalPrice: 10_000,
              claims: [{ participantId: "stranger", shareCount: 1 }],
            },
          ],
        },
        ["a"],
      ),
    ).toThrow(FinancialEngineError);

    expect(() =>
      calculateBillSplit(
        {
          ...validBill,
          subtotal: 10_000,
          taxAmount: 0,
          grandTotal: 10_000,
          items: [
            {
              id: "i1",
              name: "Item",
              quantity: 1,
              totalPrice: 10_000,
              claims: [
                { participantId: "a", shareCount: 1 },
                { participantId: "a", shareCount: 2 },
              ],
            },
          ],
        },
        ["a"],
      ),
    ).toThrow(FinancialEngineError);
  });

  it("Edge Case #11b: fallback alokasi ketika subtotal item Rp 0 namun ada biaya/service", () => {
    // Kasus dengan item Rp 0 diklaim peserta dan biaya layanan Rp 10.000
    const withClaims = calculateBillSplit(
      {
        id: "b-zero-claims",
        title: "Minimum Charge",
        paidByParticipantId: "a",
        subtotal: 0,
        taxAmount: 0,
        serviceCharge: 10_000,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 10_000,
        items: [
          {
            id: "i1",
            name: "Complimentary",
            quantity: 1,
            totalPrice: 0,
            claims: [
              { participantId: "a", shareCount: 1 },
              { participantId: "b", shareCount: 1 },
            ],
          },
        ],
      },
      ["a", "b"],
    );
    expect(withClaims.participantBreakdowns.a?.total).toBe(5_000);
    expect(withClaims.participantBreakdowns.b?.total).toBe(5_000);

    // Kasus tanpa item sama sekali namun ada tax/service masuk ke __UNCLAIMED__
    const noItems = calculateBillSplit(
      {
        id: "b-empty-items",
        title: "Biaya Parkir",
        paidByParticipantId: "a",
        subtotal: 0,
        taxAmount: 5_000,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 5_000,
        items: [],
      },
      ["a"],
    );
    expect(noItems.unclaimedTotal).toBe(5_000);
  });
});
