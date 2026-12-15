"use server";

import { revalidatePath } from "next/cache";
import { formatZodError, type ActionResult } from "@/actions/types";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { broadcastRoomUpdate } from "@/lib/supabase/broadcast";
import {
  assertBillInRoom,
  assertParticipantInRoom,
  getRoomBySlug,
} from "@/lib/supabase/room-queries";
import {
  computeBillTotals,
  deleteBillSchema,
  getReceiptSignedUrlSchema,
  saveBillSchema,
  type DeleteBillInput,
  type GetReceiptSignedUrlInput,
  type SaveBillInput,
} from "@/lib/validators/bill";

const RECEIPT_BUCKET = "receipts";
const SIGNED_URL_EXPIRES_SECONDS = 900; // 15 menit

export async function saveBillAction(
  input: SaveBillInput,
): Promise<ActionResult<{ billId: string }>> {
  const parsed = saveBillSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: formatZodError(parsed.error),
    };
  }

  try {
    const room = await getRoomBySlug(parsed.data.roomSlug);
    if (!room) {
      return {
        ok: false,
        code: "ROOM_NOT_FOUND",
        error: "Room tidak ditemukan.",
      };
    }

    const payerValid = await assertParticipantInRoom(room.id, parsed.data.paidByParticipantId);
    if (!payerValid) {
      return {
        ok: false,
        code: "INVALID_PAYER",
        error: "Pembayar struk tidak terdaftar di Room ini.",
      };
    }

    if (parsed.data.billId) {
      const billValid = await assertBillInRoom(room.id, parsed.data.billId);
      if (!billValid) {
        return {
          ok: false,
          code: "FORBIDDEN",
          error: "Struk tidak ditemukan di Room ini.",
        };
      }
    }

    if (parsed.data.receiptImagePath) {
      const path = parsed.data.receiptImagePath;
      if (!path.startsWith(`${room.id}/`) || path.includes("..")) {
        return {
          ok: false,
          code: "FORBIDDEN",
          error: "Path lampiran foto struk tidak valid untuk Room ini.",
        };
      }
    }

    const { subtotal, grandTotal } = computeBillTotals(parsed.data);
    const itemsPayload = parsed.data.items.map((item, index) => ({
      id: item.id ?? null,
      name: item.name,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      total_price: item.totalPrice,
      sort_order: index,
    }));

    const supabase = getSupabaseAdmin();
    const { data: savedBillId, error } = await supabase.rpc("save_bill_atomic", {
      p_room_id: room.id,
      p_bill_id: parsed.data.billId ?? null,
      p_paid_by_participant_id: parsed.data.paidByParticipantId,
      p_title: parsed.data.title,
      p_receipt_image_path: parsed.data.receiptImagePath ?? null,
      p_subtotal: subtotal,
      p_tax_amount: parsed.data.taxAmount,
      p_service_charge: parsed.data.serviceCharge,
      p_discount_amount: parsed.data.discountAmount,
      p_rounding_adjustment: parsed.data.roundingAdjustment,
      p_grand_total: grandTotal,
      p_items: itemsPayload,
    });

    if (error || typeof savedBillId !== "string") {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal menyimpan struk secara atomik. Silakan periksa kembali rincian harga.",
      };
    }

    await broadcastRoomUpdate(room.id, "bill", parsed.data.senderClientId);
    revalidatePath(`/room/${room.slug}`);
    return {
      ok: true,
      data: { billId: savedBillId },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat menyimpan struk.",
    };
  }
}

export async function deleteBillAction(
  input: DeleteBillInput,
): Promise<ActionResult<{ billId: string }>> {
  const parsed = deleteBillSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: formatZodError(parsed.error),
    };
  }

  try {
    const room = await getRoomBySlug(parsed.data.roomSlug);
    if (!room) {
      return {
        ok: false,
        code: "ROOM_NOT_FOUND",
        error: "Room tidak ditemukan.",
      };
    }

    const supabase = getSupabaseAdmin();
    const { data: existingBill, error: fetchError } = await supabase
      .from("bills")
      .select("id, receipt_image_path")
      .eq("id", parsed.data.billId)
      .eq("room_id", room.id)
      .maybeSingle<{ id: string; receipt_image_path: string | null }>();

    if (fetchError) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal memverifikasi struk.",
      };
    }
    if (!existingBill) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Struk tidak ditemukan di Room ini.",
      };
    }

    const { error: deleteError } = await supabase
      .from("bills")
      .delete()
      .eq("id", existingBill.id)
      .eq("room_id", room.id);

    if (deleteError) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal menghapus struk.",
      };
    }

    if (existingBill.receipt_image_path) {
      await supabase.storage.from(RECEIPT_BUCKET).remove([existingBill.receipt_image_path]);
    }

    await broadcastRoomUpdate(room.id, "bill", parsed.data.senderClientId);
    revalidatePath(`/room/${room.slug}`);
    return {
      ok: true,
      data: { billId: existingBill.id },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat menghapus struk.",
    };
  }
}

export async function getReceiptSignedUrlAction(
  input: GetReceiptSignedUrlInput,
): Promise<ActionResult<{ signedUrl: string; expiresInSeconds: number }>> {
  const parsed = getReceiptSignedUrlSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: formatZodError(parsed.error),
    };
  }

  try {
    const room = await getRoomBySlug(parsed.data.roomSlug);
    if (!room) {
      return {
        ok: false,
        code: "ROOM_NOT_FOUND",
        error: "Room tidak ditemukan.",
      };
    }

    const supabase = getSupabaseAdmin();
    const { data: bill, error: fetchError } = await supabase
      .from("bills")
      .select("id, receipt_image_path")
      .eq("id", parsed.data.billId)
      .eq("room_id", room.id)
      .maybeSingle<{ id: string; receipt_image_path: string | null }>();

    if (fetchError) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal mengambil metadata foto struk.",
      };
    }

    if (!bill) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Struk tidak ditemukan di Room ini.",
      };
    }

    if (!bill.receipt_image_path) {
      return {
        ok: false,
        code: "RECEIPT_NOT_FOUND",
        error: "Struk ini tidak memiliki lampiran foto.",
      };
    }

    const { data: signed, error: signError } = await supabase.storage
      .from(RECEIPT_BUCKET)
      .createSignedUrl(bill.receipt_image_path, SIGNED_URL_EXPIRES_SECONDS);

    if (signError || !signed?.signedUrl) {
      return {
        ok: false,
        code: "STORAGE_ERROR",
        error: "Gagal membuat tautan foto struk sementara.",
      };
    }

    return {
      ok: true,
      data: {
        signedUrl: signed.signedUrl,
        expiresInSeconds: SIGNED_URL_EXPIRES_SECONDS,
      },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat membuka foto struk.",
    };
  }
}
