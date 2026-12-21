import { formatWhatsAppSummary } from "../whatsapp";
import { expect, it } from "vitest";
import { calculateBillSplit, calculateRoomBalances, type EngineBill } from "../index";

const people = ["a", "b", "c"].map(id => ({ id, name: id }));
const bill = {
  id: "food", title: "Pesanan", paidByParticipantId: "a", subtotal: 110000,
  taxAmount: 10000, serviceCharge: 5000, discountAmount: 15000, roundingAdjustment: 0,
  grandTotal: 110000,
  items: ["a", "b", "c"].map((id, index) => ({
    id, name: id, quantity: 1, totalPrice: [60000, 40000, 10000][index]!,
    isTaxable: index === 0, hasService: index === 1, sharedFee: index === 2,
    claims: [{ participantId: id, shareCount: 1 }],
  })),
  additionalPayments: [{ participantId: "b", amount: 30000 }],
};
it("PB1, service, diskon menu dan biaya aplikasi memiliki dasar berbeda", () => {
  const result = calculateBillSplit(bill, ["a", "b", "c"]);
  expect(result.participantBreakdowns.a?.taxShare).toBe(10000);
  expect(result.participantBreakdowns.b?.serviceShare).toBe(5000);
  expect(result.participantBreakdowns.c?.total).toBe(10000);
});
it("DP mengurangi kredit pelunas dan mengaktifkan mediator", () => {
  const result = calculateRoomBalances(people, [bill]);
  expect(result.isExpenseMediatorActive).toBe(true);
  expect(result.participantBalances.map(p => p.totalPaid)).toEqual([80000, 30000, 0]);
  const empty = calculateRoomBalances(people, [{ ...bill, items: bill.items.map(i => ({ ...i, claims: [] })) }]);
  expect(empty.transfers).toEqual([]);
  expect(empty.totalUnclaimed).toBe(110000);
});
it.each([["a", 100], ["z", 1], ["b", -10], ["b", 110001]] as const)("menolak pembayar %s %i", (participantId, amount) => {
  const draft = { ...bill, additionalPayments: [{ participantId, amount }] };
  expect(() => calculateRoomBalances(people, [draft as EngineBill])).toThrow();
});

it("voucher penuh memakai sisa biaya tanpa membuat bagian negatif", () => {
  const result = calculateBillSplit({ ...bill, discountAmount: 125000, grandTotal: 0 }, ["a","b","c"]);
  expect(Object.values(result.participantBreakdowns).map(p => p.total)).toEqual([0,0,0]);
});
it("ringkasan DP tetap terbaca saat data nama tidak tersedia", () => {
  const settlement = calculateRoomBalances(people, [bill]);
  const text = formatWhatsAppSummary({ roomTitle: "", roomUrl: "https://example.org", participants: [], billCount: 1, settlement });
  expect(text).toContain("Peserta");
  expect(text).toContain("Mediator");
});

it("setiap kombinasi DP, porsi, dan pembulatan menyisakan saldo nol", () => {
  for (const amount of [1, 12345, 50000]) {
    for (const roundingAdjustment of [-2, 0, 1, 99]) {
      for (const unclaimed of [-1, 0, 1, 2]) {
        const input = {
          ...bill, roundingAdjustment, grandTotal: 110000 + roundingAdjustment,
          additionalPayments: [{ participantId: "b", amount }, { participantId: "c", amount: 100 }],
          items: bill.items.map((i, n) => ({ ...i, claims: n === unclaimed ? [] :
            [...i.claims, { participantId: ["b","c","a"][n]!, shareCount: 2 }] })),
        };
        const result = calculateRoomBalances(people, [input]);
        expect(result.participantBalances.reduce((sum,p) => sum + p.netBalance, 0)).toBe(0);
        expect(result.participantBalances.reduce((sum,p) => sum + p.totalOwed, result.totalUnclaimed))
          .toBe(input.grandTotal);
        expect(result.participantBalances.every(p => p.effectivePaid >= 0)).toBe(true);
      }
    }
  }
});

it("ringkasan kosong tidak mencetak rincian peserta fiktif", () => {
  const text = formatWhatsAppSummary({ roomTitle: "Kosong", roomUrl: "https://example.org", participants: [],
    billCount: 0, settlement: calculateRoomBalances([], []) });
  expect(text).not.toContain("Rincian per orang");
});
