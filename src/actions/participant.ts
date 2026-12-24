"use server";

import { revalidatePath } from "next/cache";
import { formatZodError, type ActionResult } from "@/actions/types";
import { checkActionRateLimit } from "@/lib/security/action-rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { broadcastRoomUpdate } from "@/lib/supabase/broadcast";
import { assertParticipantInRoom, getRoomBySlug } from "@/lib/supabase/room-queries";
import { AVATAR_COLORS } from "@/lib/supabase/types";
import { findParticipantWithSameName } from "@/lib/formatters/participant-name";
import {
  mergeGuestsSchema, type MergeGuestsInput,
  deleteParticipantSchema,
  upsertParticipantSchema,
  type DeleteParticipantInput,
  type UpsertParticipantInput,
} from "@/lib/validators/participant";
import { MAX_PARTICIPANTS_PER_ROOM } from "@/lib/validators/limits";

const hostOnly = {
  ok: false, code: "FORBIDDEN", error: "Hanya Host yang bisa mengatur peserta lain.",
} as const;

interface DbParticipantIdentityRow {
  id: string;
  name: string;
  payment_method: string | null;
  payment_account: string | null;
}

function normalizePaymentValue(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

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
    const { data: roomParticipants, error: listError } = await supabase
      .from("participants")
      .select("id, name, payment_method, payment_account")
      .eq("room_id", room.id)
      .returns<DbParticipantIdentityRow[]>();
    if (listError || !roomParticipants) {
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal memuat peserta di Room ini.",
      };
    }

    const editingId = parsed.data.participantId ?? null;
    if (room.ownerId && !room.hostVerified &&
        (editingId ? editingId === room.ownerId || editingId !== parsed.data.actorParticipantId : !parsed.data.asSelf)) {
      return hostOnly;
    }
    const target = editingId ? roomParticipants.find((p) => p.id === editingId) : null;
    if (editingId && !target) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Peserta tidak ditemukan di Room ini.",
      };
    }
    if (!editingId && roomParticipants.length >= MAX_PARTICIPANTS_PER_ROOM) {
      return {
        ok: false,
        code: "LIMIT_REACHED",
        error: `Maksimal ${MAX_PARTICIPANTS_PER_ROOM} peserta per Room.`,
      };
    }

    const sameName = findParticipantWithSameName(parsed.data.name, roomParticipants, editingId);
    if (sameName) {
      return {
        ok: false,
        code: "DUPLICATE_NAME",
        error: `Nama "${sameName.name}" sudah ada di room ini. Tambahkan inisial atau panggilan supaya berbeda.`,
      };
    }

    if (editingId && target) {
      const paymentChanged =
        normalizePaymentValue(target.payment_method) !== parsed.data.paymentMethod ||
        normalizePaymentValue(target.payment_account) !== parsed.data.paymentAccount;
      if (paymentChanged && parsed.data.actorParticipantId !== editingId) {
        return {
          ok: false,
          code: "FORBIDDEN",
          error: "Rekening hanya bisa diubah oleh pemiliknya.",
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
        .eq("id", editingId)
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
        data: { participantId: editingId },
      };
    }

    const avatarColor =
      parsed.data.avatarColor ??
      AVATAR_COLORS[roomParticipants.length % AVATAR_COLORS.length] ??
      "emerald";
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

    if (room.ownerId && (!room.hostVerified || room.ownerId === parsed.data.participantId.toLowerCase())) return hostOnly;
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

export async function mergeGuestsAction(input: MergeGuestsInput): Promise<ActionResult<{ participantId: string }>> {
  const parsed = mergeGuestsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: formatZodError(parsed.error) };
  const { roomSlug, expectedRevision, source, target, senderClientId } = parsed.data;
  try {
    const room = await getRoomBySlug(roomSlug);
    if (!room || room.billEditRevision !== expectedRevision) {
      return { ok: false, error: "Room berubah. Cek lagi peserta sebelum menggabungkan." };
    }
    if (room.ownerId && (!room.hostVerified || room.ownerId === source.toLowerCase())) return hostOnly;
    const limited = await checkActionRateLimit("participant", room.id);
    if (limited) return limited;
    const { data, error } = await getSupabaseAdmin().rpc("merge_guest_claims", {
      p_room_id: room.id, p_revision: expectedRevision, p_source: source, p_target: target,
    });
    if (error || data !== target) return { ok: false, error: "Tidak bisa digabung. Cek pembayaran dan batas 99 porsi per item." };
    await broadcastRoomUpdate(room.id, "participant", senderClientId);
    revalidatePath(`/room/${room.slug}`);
    return { ok: true, data: { participantId: target } };
  } catch {
    return { ok: false, error: "Gagal menggabungkan peserta. Cek kembali Room." };
  }
}
