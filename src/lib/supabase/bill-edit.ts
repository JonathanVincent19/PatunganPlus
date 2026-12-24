import "server-only";

import type { ActionResult } from "@/actions/types";
import { computeBillTotals, type SaveBillInput } from "@/lib/validators/bill";
import { buildEditedBill, getPaidTransferChanges } from "@/lib/utils/bill-edit";
import { getSupabaseAdmin } from "./admin";
import type { BillRecord, PaidTransferChange, RoomSnapshot } from "./types";

export const billEditConflict = {
  ok: false, code: "BILL_EDIT_CONFLICT",
  error: "Room berubah sejak kamu membuka struk. Periksa lagi sebelum menyimpan.",
} as const;

export type BillEditResult =
  | { billId: string }
  | { paidChanges: PaidTransferChange[] };

export async function persistCheckedBill(
  snapshot: RoomSnapshot,
  bill: BillRecord,
  draft: SaveBillInput,
  owners = new Map<number, { participantId: string; shareCount: number }[]>(),
): Promise<ActionResult<BillEditResult>> {
  const revision = snapshot.room.billEditRevision;
  if (!revision || revision !== draft.expectedRevision) return billEditConflict;
  const participants = new Set(snapshot.participants.map((person) => person.id));
  draft.items.forEach((item, position) => {
    if (item.splitOwners) owners.set(position, item.splitOwners);
  });
  for (const group of owners.values()) {
    if (new Set(group.map((claim) => claim.participantId)).size !== group.length ||
        group.some((claim) => !participants.has(claim.participantId))) {
      return { ok: false, error: "Pilihan peserta tidak valid untuk Room ini." };
    }
  }
  if (draft.additionalPayments?.some(p => !participants.has(p.participantId))) {
    return { ok: false, error: "Pembayar DP tidak terdaftar di Room ini." };
  }
  if (bill.additionalPayments?.length && !draft.additionalPayments) return billEditConflict;
  const totals = computeBillTotals(draft);
  const edited = buildEditedBill(bill, { ...draft, ...totals }, draft.items, owners);
  const paidChanges = getPaidTransferChanges(snapshot, edited);
  if (paidChanges.length && !draft.confirmPaidChanges) {
    return { ok: true, data: { paidChanges } };
  }

  return writeBill(snapshot.room.id, draft, !!snapshot.room.billEditHistory, owners, paidChanges);
}

export function requiresDetails(draft: SaveBillInput) {
  return !!draft.sen || !!draft.additionalPayments?.length || draft.items.some(item =>
    item.splitOwners !== undefined || !!item.notes || item.sharedFee || item.isTaxable === false || item.hasService === false);
}

export async function writeBill(
  roomId: string, draft: SaveBillInput, supportsDetails: boolean,
  owners = new Map<number, { participantId: string; shareCount: number }[]>(),
  paidChanges: PaidTransferChange[] = [],
): Promise<ActionResult<BillEditResult>> {
  if (!supportsDetails && requiresDetails(draft)) {
    return { ok: false, error: "Fitur rincian struk belum tersedia di server ini." };
  }
  if (!draft.billId) {
    draft.items.forEach((item, position) => {
      if (item.splitOwners) owners.set(position, item.splitOwners);
    });
  }
  const totals = computeBillTotals(draft);
  const { data, error } = await getSupabaseAdmin().rpc(supportsDetails ? "save_bill_details" : "edit_bill_checked", {
    p_room_id: roomId,
    p_bill_id: draft.billId ?? null,
    p_revision: draft.expectedRevision ?? null,
    ...(supportsDetails ? { p_payments: draft.additionalPayments ?? [] } : {}),
    p_bill: {
      sen: draft.sen,
      title: draft.title,
      payer: draft.paidByParticipantId,
      receipt: draft.receiptImagePath ?? null,
      subtotal: totals.subtotal,
      tax: draft.taxAmount,
      service: draft.serviceCharge,
      discount: draft.discountAmount,
      rounding: draft.roundingAdjustment,
      grand_total: totals.grandTotal,
    },
    p_items: draft.items.map((item, index) => ({
      id: item.id ?? null,
      name: item.name,
      quantity: item.quantity,
      unit_price_sen: item.unitPriceSen, total_price_sen: item.totalPriceSen,
      unit_price: item.unitPrice,
      total_price: item.totalPrice,
      sort_order: index,
      notes: item.notes,
      shared_fee: item.sharedFee, is_taxable: item.isTaxable, has_service: item.hasService,
    })),
    p_claims: Array.from(owners, ([position, group]) => ({ position, owners: group })),
    p_notice: paidChanges.length ? paidChanges : null,
  });

  if (error?.message === "BILL_EDIT_CONFLICT" || error?.code === "40P01") return billEditConflict;
  if (error || typeof data !== "string") {
    return { ok: false, code: "DB_ERROR", error: "Gagal menyimpan perubahan struk." };
  }
  return { ok: true, data: { billId: data } };
}
