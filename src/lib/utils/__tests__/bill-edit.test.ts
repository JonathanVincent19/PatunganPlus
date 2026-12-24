import { expect, it } from "vitest";
import { billEditDemo } from "@/lib/demo/bill-edit-room";
import { splitItemPrices, getPaidTransferChanges, buildEditedBill } from "../bill-edit";

it("menjaga total dan urutan pembulatan saat satu unit dipisah berulang", () => {
  const item = { quantity: 5, totalPrice: 250003 };
  const all = splitItemPrices(item, "all", 1)!;
  const prices = [];
  let rest = item;
  while (rest.quantity > 1) {
    const [remaining, separated] = splitItemPrices(rest, 1, 1)!;
    prices.unshift(separated!.totalPrice);
    rest = remaining!;
  }
  expect([rest.totalPrice, ...prices]).toEqual(all.map((part) => part.totalPrice));
  expect(all.reduce((sum, part) => sum + part.totalPrice, 0)).toBe(item.totalPrice);
  expect(splitItemPrices(item, "all", 197)).toBeNull();
  expect(splitItemPrices(item, 5, 1)).toBeNull();
});

it("menampilkan dampak berdasarkan transfer yang sudah dibayar", () => {
  const snapshot = billEditDemo(true);
  const bill = snapshot.bills[0]!;
  const edited = { ...bill, serviceCharge: 50_000, grandTotal: 300_000 };
  expect(getPaidTransferChanges(snapshot, { ...bill, title: "Nama baru" })).toEqual([]);
  expect(getPaidTransferChanges(billEditDemo(false), edited)).toEqual([]);
  expect(getPaidTransferChanges(snapshot, edited).map(({paidAmount, nextAmount}) => [paidAmount, nextAmount]))
    .toEqual(Array.from({length: 4}, () => [50_000, 60_000]));

  const rebuilt = buildEditedBill(bill, bill, bill.items, new Map([[0, [{
    participantId: bill.paidByParticipantId, shareCount: 1,
  }]]]));
  expect(getPaidTransferChanges(snapshot, rebuilt).map((entry) => entry.nextAmount))
    .toEqual([null, null, null, null]);
});

it("melepas rincian sen lama ketika semua nominal hasil edit sudah bulat", () => {
  const bill = billEditDemo(true).bills[0]!;
  const previous = {
    ...bill,
    sen: { taxAmount: 11, serviceCharge: 0, discountAmount: 0, roundingAdjustment: -11 },
  };
  const edited = buildEditedBill(previous, bill, bill.items);
  expect(edited.sen).toBeUndefined();
});
