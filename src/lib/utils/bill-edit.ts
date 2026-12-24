import { projectPrices, projectCharges } from "@/lib/engine/precision";
import { calculateRoomBalances, type EngineBill } from "@/lib/engine";
import type { BillItemRecord, BillRecord, PaidTransferChange, RoomSnapshot } from "@/lib/supabase/types";
import type { BillItemInput } from "@/lib/validators/bill";
import { MAX_ITEMS_PER_BILL } from "@/lib/validators/limits";

export function toEngineBills(bills: BillRecord[]): EngineBill[] {
  return bills.map((bill) => ({
    id: bill.id,
    title: bill.title,
    additionalPayments: bill.additionalPayments,
    paidByParticipantId: bill.paidByParticipantId,
    sen: bill.sen,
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
      totalPriceSen: item.totalPriceSen,
      totalPrice: item.totalPrice,
      isTaxable: item.isTaxable, hasService: item.hasService, sharedFee: item.sharedFee,
      claims: item.claims.map((claim) => ({
        participantId: claim.participantId,
        shareCount: claim.shareCount,
      })),
    })),
  }));
}

export function splitItemPrices(
  item: Pick<BillItemRecord, "quantity" | "totalPrice" | "totalPriceSen" | "unitPriceSen">,
  separated: number | "all",
  currentItemCount: number,
): Pick<BillItemRecord, "quantity" | "unitPrice" | "totalPrice" | "unitPriceSen" | "totalPriceSen">[] | null {
  if (item.totalPriceSen != null) {
    const exact = splitUnits(item.quantity, item.totalPriceSen, separated, currentItemCount);
    return exact?.map(p => ({ quantity: p.quantity,
      ...projectPrices(item.unitPriceSen ?? p.unitPrice, p.totalPrice) })) ?? null;
  }
  return splitUnits(item.quantity, item.totalPrice, separated, currentItemCount);
}

function splitUnits(count: number, price: number, separated: number | "all", currentItemCount: number) {
  const item = { quantity: count, totalPrice: price };
  if (item.quantity < 2 || item.totalPrice <= 0) return null;
  if (separated !== "all" && (!Number.isInteger(separated) || separated < 1 || separated >= item.quantity)) {
    return null;
  }
  const quantities = separated === "all"
    ? Array<number>(item.quantity).fill(1)
    : [item.quantity - separated, separated];
  if (currentItemCount + quantities.length - 1 > MAX_ITEMS_PER_BILL) return null;
  const unitPrice = Math.floor(item.totalPrice / item.quantity);
  let remainder = item.totalPrice % item.quantity;
  let unitsLeft = item.quantity;
  return quantities.map((quantity) => {
    // Taruh Rupiah ekstra di unit paling akhir. Memisahkan unit dari akhir
    // berulang kali menghasilkan harga unit yang sama dengan pemisahan sekaligus.
    const unitsAfter = (unitsLeft -= quantity);
    const extra = Math.max(0, remainder - unitsAfter);
    remainder -= extra;
    return { quantity, unitPrice, totalPrice: quantity * unitPrice + extra };
  });
}

export function buildEditedBill(
  bill: BillRecord,
  draft: Pick<BillRecord, "title" | "paidByParticipantId" | "taxAmount" | "serviceCharge" |
    "discountAmount" | "sen" | "roundingAdjustment" | "subtotal" | "grandTotal">,
  items: readonly BillItemInput[],
  owners: ReadonlyMap<number, readonly { participantId: string; shareCount: number }[]> = new Map(),
): BillRecord {
  const existing = new Map(bill.items.map((item) => [item.id, item]));
  return {
    ...bill,
    ...draft,
    ...(draft.sen ? projectCharges(items, draft.sen) : { sen: undefined }),
    items: items.map((item, sortOrder) => {
      const id = item.id ?? `new-${sortOrder}`;
      const previous = existing.get(id);
      const assigned = owners.get(sortOrder);
      return {
        ...item, id, billId: bill.id, sortOrder,
        claims: assigned?.map((claim) => ({
          ...claim, id: `${id}-${claim.participantId}`, billItemId: id, createdAt: bill.updatedAt,
        })) ?? previous?.claims ?? [],
      };
    }),
  };
}

export function getPaidTransferChanges(snapshot: RoomSnapshot, edited: BillRecord): PaidTransferChange[] {
  const paid = snapshot.settlements.filter((entry) => entry.isPaid);
  if (paid.length === 0) return [];
  const previous = calculateRoomBalances(snapshot.participants, toEngineBills(snapshot.bills));
  const next = calculateRoomBalances(snapshot.participants, toEngineBills(
    snapshot.bills.map((bill) => bill.id === edited.id ? edited : bill),
  ));
  const byPair = (result: typeof previous) => new Map(result.transfers.map((transfer) => [
    `${transfer.fromParticipantId}:${transfer.toParticipantId}`, transfer.amount,
  ]));
  const before = byPair(previous);
  const after = byPair(next);
  return paid.flatMap((entry) => {
    const key = `${entry.fromParticipantId}:${entry.toParticipantId}`;
    const nextAmount = after.get(key) ?? null;
    return before.get(key) === after.get(key) || nextAmount === entry.amount ? [] : [{
      fromId: entry.fromParticipantId,
      toId: entry.toParticipantId,
      paidAmount: entry.amount,
      nextAmount,
    }];
  });
}
