"use server";

import { revalidatePath } from "next/cache";
import { formatZodError, type ActionResult } from "@/actions/types";
import { checkActionRateLimit } from "@/lib/security/action-rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { broadcastRoomUpdate } from "@/lib/supabase/broadcast";
import { assertParticipantInRoom, getRoomBySlug } from "@/lib/supabase/room-queries";
import { AVATAR_COLORS } from "@/lib/supabase/types";
import {
  deleteParticipantSchema,
  upsertParticipantSchema,
  type DeleteParticipantInput,
  type UpsertParticipantInput,
} from "@/lib/validators/participant";
import { MAX_PARTICIPANTS_PER_ROOM } from "@/lib/validators/limits";

export async function upsertParticipantAction(
  input: UpsertParticipantInput,
): Promise<ActionResult<{ participantId: string; avatarColor?: string }>> {
  const parsed = upsertParticipantSchema.safeParse(input);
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
    const rateLimited = await checkActionRateLimit("participant", room.id);
    if (rateLimited) {
      return rateLimited;
    }

    const supabase = getSupabaseAdmin();

    if (parsed.data.participantId) {
      const ownsParticipant = await assertParticipantInRoom(room.id, parsed.data.participantId);
      if (!ownsParticipant) {
        return {
          ok: false,
          code: "FORBIDDEN",
          error: "Peserta tidak ditemukan di Room ini.",
        };
      }

      const updatePayload: {
        name: string;
        payment_method: string | null;
        payment_account: string | null;
        avatar_color?: string;
      } = {
        name: parsed.data.name,
        payment_method: parsed.data.paymentMethod,
        payment_account: parsed.data.paymentAccount,
      };
      if (parsed.data.avatarColor) {
        updatePayload.avatar_color = parsed.data.avatarColor;
      }

      const { error } = await supabase
        .from("participants")
        .update(updatePayload)
        .eq("id", parsed.data.participantId)
        .eq("room_id", room.id);

      if (error) {
        return {
          ok: false,
          code: "DB_ERROR",
          error: "Gagal memperbarui data peserta.",
        };
      }

      await broadcastRoomUpdate(room.id, "participant", parsed.data.senderClientId);
      revalidatePath(`/room/${room.slug}`);
      return {
        ok: true,
        data: { participantId: parsed.data.participantId },
      };
    }

    const { count, error: countError } = await supabase
      .from("participants")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id);
    if (countError) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal memeriksa jumlah peserta di Room ini.",
      };
    }
    if ((count ?? 0) >= MAX_PARTICIPANTS_PER_ROOM) {
      return {
        ok: false,
        code: "LIMIT_REACHED",
        error: `Maksimal ${MAX_PARTICIPANTS_PER_ROOM} peserta per Room.`,
      };
    }

    const avatarColor =
      parsed.data.avatarColor ?? AVATAR_COLORS[(count ?? 0) % AVATAR_COLORS.length] ?? "emerald";

    const { data: inserted, error: insertError } = await supabase
      .from("participants")
      .insert({
        room_id: room.id,
        name: parsed.data.name,
        payment_method: parsed.data.paymentMethod,
        payment_account: parsed.data.paymentAccount,
        avatar_color: avatarColor,
      })
      .select("id")
      .single<{ id: string }>();

    if (insertError || !inserted) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal menambahkan peserta baru.",
      };
    }

    await broadcastRoomUpdate(room.id, "participant", parsed.data.senderClientId);
    revalidatePath(`/room/${room.slug}`);
    return {
      ok: true,
      data: { participantId: inserted.id, avatarColor },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat menyimpan peserta.",
    };
  }
}

export async function deleteParticipantAction(
  input: DeleteParticipantInput,
): Promise<ActionResult<{ participantId: string }>> {
  const parsed = deleteParticipantSchema.safeParse(input);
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
    const rateLimited = await checkActionRateLimit("participant", room.id);
    if (rateLimited) {
      return rateLimited;
    }

    const ownsParticipant = await assertParticipantInRoom(room.id, parsed.data.participantId);
    if (!ownsParticipant) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Peserta tidak ditemukan di Room ini.",
      };
    }

    const supabase = getSupabaseAdmin();

    const { count: paidBillsCount, error: countError } = await supabase
      .from("bills")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id)
      .eq("paid_by_participant_id", parsed.data.participantId);

    if (countError) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal memeriksa keterkaitan peserta dengan struk.",
      };
    }

    if ((paidBillsCount ?? 0) > 0) {
      return {
        ok: false,
        code: "PARTICIPANT_IS_PAYER",
        error:
          "Peserta ini tercatat sebagai pembayar struk. Ubah pembayar struk terlebih dahulu sebelum menghapusnya.",
      };
    }

    const { count: totalParticipantsCount, error: totalCountError } = await supabase
      .from("participants")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id);

    if (totalCountError) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal memeriksa jumlah peserta di Room ini.",
      };
    }

    if ((totalParticipantsCount ?? 0) <= 1) {
      return {
        ok: false,
        code: "MIN_PARTICIPANTS",
        error: "Room harus memiliki minimal 1 peserta.",
      };
    }

    const { error: deleteError } = await supabase
      .from("participants")
      .delete()
      .eq("id", parsed.data.participantId)
      .eq("room_id", room.id);

    if (deleteError) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal menghapus peserta.",
      };
    }

    await broadcastRoomUpdate(room.id, "participant", parsed.data.senderClientId);
    revalidatePath(`/room/${room.slug}`);
    return {
      ok: true,
      data: { participantId: parsed.data.participantId },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat menghapus peserta.",
    };
  }
}
