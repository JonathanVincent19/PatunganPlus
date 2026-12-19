"use server";

import { revalidatePath } from "next/cache";
import { formatZodError, type ActionResult } from "@/actions/types";
import { checkActionRateLimit } from "@/lib/security/action-rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { broadcastRoomUpdate } from "@/lib/supabase/broadcast";
import { assertParticipantInRoom, getRoomBySlug } from "@/lib/supabase/room-queries";
import type { SettlementRecord } from "@/lib/supabase/types";
import {
  toggleSettlementPaidSchema,
  type ToggleSettlementPaidInput,
} from "@/lib/validators/settlement";

interface DbSettlementRow {
  id: string;
  room_id: string;
  from_participant_id: string;
  to_participant_id: string;
  amount: number | string;
  is_paid: boolean;
  paid_at: string | null;
  updated_at: string;
}

export async function toggleSettlementPaidAction(
  input: ToggleSettlementPaidInput,
): Promise<ActionResult<SettlementRecord>> {
  const parsed = toggleSettlementPaidSchema.safeParse(input);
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
    const rateLimited = await checkActionRateLimit("settlement", room.id);
    if (rateLimited) {
      return rateLimited;
    }

    const [ownsFrom, ownsTo, ownsActor] = await Promise.all([
      assertParticipantInRoom(room.id, parsed.data.fromParticipantId),
      assertParticipantInRoom(room.id, parsed.data.toParticipantId),
      assertParticipantInRoom(room.id, parsed.data.actorParticipantId),
    ]);

    if (!ownsFrom || !ownsTo || !ownsActor) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Peserta pengirim, penerima, atau aktor tidak valid untuk Room ini.",
      };
    }

    if (
      parsed.data.actorParticipantId !== parsed.data.fromParticipantId &&
      parsed.data.actorParticipantId !== parsed.data.toParticipantId
    ) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Hanya pengirim atau penerima transfer yang dapat mengubah status lunas.",
      };
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = room.billEditRevision
      ? await supabase.rpc("mark_payment_checked", {
        p_room_id: room.id,
        p_revision: parsed.data.expectedRevision ?? null,
        p_from: parsed.data.fromParticipantId,
        p_to: parsed.data.toParticipantId,
        p_amount: parsed.data.amount,
        p_paid: parsed.data.isPaid,
      }).single<DbSettlementRow>()
      : await supabase
      .from("settlements")
      .upsert(
        {
          room_id: room.id,
          from_participant_id: parsed.data.fromParticipantId,
          to_participant_id: parsed.data.toParticipantId,
          amount: parsed.data.amount,
          is_paid: parsed.data.isPaid,
          paid_at: parsed.data.isPaid ? new Date().toISOString() : null,
        },
        {
          onConflict: "room_id,from_participant_id,to_participant_id",
        },
      )
      .select("id, room_id, from_participant_id, to_participant_id, amount, is_paid, paid_at, updated_at")
      .single<DbSettlementRow>();

    if (error?.message === "BILL_EDIT_CONFLICT") {
      return { ok: false, code: "BILL_EDIT_CONFLICT", error: "Ringkasan berubah. Cek nominal terbaru sebelum menandai lunas." };
    }
    if (error || !data) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal memperbarui status pembayaran.",
      };
    }

    const numericAmount = typeof data.amount === "number" ? data.amount : Number(data.amount);
    if (!Number.isSafeInteger(numericAmount)) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Nominal settlement dari database tidak valid.",
      };
    }

    await broadcastRoomUpdate(room.id, "settlement", parsed.data.senderClientId);
    revalidatePath(`/room/${room.slug}`);

    return {
      ok: true,
      data: {
        id: data.id,
        roomId: data.room_id,
        fromParticipantId: data.from_participant_id,
        toParticipantId: data.to_participant_id,
        amount: numericAmount,
        isPaid: data.is_paid,
        paidAt: data.paid_at,
        updatedAt: data.updated_at,
      },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat memperbarui status transfer.",
    };
  }
}
