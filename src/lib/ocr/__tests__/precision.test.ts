import { expect, it } from "vitest";
import { geminiReceiptRawSchema } from "@/lib/validators/ocr";
import { wholeIdr } from "@/lib/engine/precision";
import { calculateRoomBalances } from "@/lib/engine";
import { normalizeReceipt } from "../normalize";
import { reconcileOcrResult } from "../reconcile";
import { splitItemPrices } from "@/lib/utils/bill-edit";

const input = { isReceipt: true, items: [
  { name: "Paket menit", quantity: 113, unitPrice: "983.33", totalPrice: "111,116.29" },
  { name: "Coffee Cola", quantity: 1, unitPrice: "47.000,00", totalPrice: "47.000,00" },
], subtotal: "158,116.29", serviceCharge: "11.068,14", taxAmount: 16918.44,
roundingAdjustment: "-2.87", grandTotal: "186,100.00" };

function scan(receipt: unknown) {
  const result = reconcileOcrResult(geminiReceiptRawSchema.parse(normalizeReceipt(receipt)));
  if (!result.ok) throw Error(result.code);
  return result.data;
}

it("menjaga sen sampai alokasi akhir, termasuk total eksplisit dan tarif per menit", () => {
  const { draft, validation } = scan(input);
  expect(draft.grandTotal).toBe(186100);
  expect(validation.hasGrandTotalMismatch).toBe(false);
  expect(draft.items[0]).toMatchObject({ unitPriceSen: 98333, totalPriceSen: 11111629 });
  expect(draft.sen).toMatchObject({ serviceCharge: 1106814, roundingAdjustment: -287, taxAmount: 1691844 });
  const parts = splitItemPrices(draft.items[0]!, 1, 2)!;
  expect(parts.reduce((n,p) => n + (p.totalPriceSen ?? p.totalPrice * 100),0)).toBe(11111629);
  const participants = ["a","b","c"].map(id => ({ id, name:id }));
  const bill = { ...draft, id:"1", title:"Pool", paidByParticipantId:"a",
    items: draft.items.map((item,i) => ({...item, id:String(i), claims:
      (i ? participants.slice(0,1) : participants).map(p => ({participantId:p.id,shareCount:1})) })) };
  const result = calculateRoomBalances(participants,[bill]);
  expect(result.participantBalances.reduce((n,p) => n+p.totalOwed,0)).toBe(186100);
  expect(result.participantBalances.reduce((n,p) => n+p.netBalance,0)).toBe(0);
  expect(scan({...input, grandTotal:186101}).validation.hasGrandTotalMismatch).toBe(true);
});

it("menjumlahkan pecahan sebelum membulatkan dan menyisakan bucket belum dipilih", () => {
  const {draft} = scan({isReceipt:true, items:[1,2,3].map(i => ({name:String(i), quantity:1,
    totalPrice:"100,49", unitPrice:"100.49"})), discountAmount:"0,47", grandTotal:301});
  expect(draft.grandTotal).toBe(301);
  const bill = { ...draft, id:"1", title:"Test", paidByParticipantId:"a",
    items:draft.items.map((item,i) => ({...item,id:String(i),claims:i ? [] : [{participantId:"a",shareCount:1}]})) };
  const result = calculateRoomBalances([{id:"a",name:"A"}],[bill]);
  expect(result.totalUnclaimed + result.participantBalances[0]!.totalOwed).toBe(301);
});

it("menolak total yang melenceng dari nilai sen saat masuk mesin", () => {
  const {draft} = scan(input);
  expect(() => calculateRoomBalances([{id:"a",name:"A"}], [{...draft, id:"1", title:"Test",
    paidByParticipantId:"a", grandTotal:186099,
    items:draft.items.map((item,i) => ({...item,id:String(i),claims:[]}))}])).toThrow(/Total sen/);
});

it("menjaga pajak inklusif, pembulatan POS, dan batas aman dalam sen", () => {
  const receipt = {isReceipt:true,items:[{name:"Minum",quantity:1,totalPrice:"100,00"}],
    taxAmount:"0.99",subtotal:"99.01",grandTotal:100};
  expect(scan(receipt).draft).toMatchObject({taxAmount:0,grandTotal:100});
  expect(scan({...receipt,subtotal:100,roundingAdjustment:"-0.99"}).draft.sen?.taxAmount).toBe(99);
  expect(() => scan({...input,serviceCharge:"100000000.01"})).toThrow("OCR_OUT_OF_RANGE");
});

it("tidak menghitung ulang harga paket dari tarif satuan yang tercetak", () => {
  const {draft} = scan({isReceipt:true, items:[
    {name:"Paket", quantity:3, unitPrice:"333.33",totalPrice:"1000.00",notes:"@333.33"},
  ],grandTotal:1000});
  expect(draft.items[0]).toMatchObject({unitPriceSen:33333,totalPriceSen:100000,notes:undefined});
  expect(draft.grandTotal).toBe(1000);
});

it("pembulatan negatif simetris tanpa menghasilkan minus nol", () => {
  expect(wholeIdr(-50)).toBe(-1);
  expect(wholeIdr(-49)).toBe(0);
});
