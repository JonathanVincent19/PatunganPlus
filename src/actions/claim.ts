"use server";

import { revalidatePath } from "next/cache";
import { formatZodError, type ActionResult } from "@/actions/types";
import { checkActionRateLimit } from "@/lib/security/action-rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { broadcastRoomUpdate } from "@/lib/supabase/broadcast";
import {
  assertBillItemInRoom,
  assertParticipantInRoom,
  getRoomBySlug,
} from "@/lib/supabase/room-queries";
import { setItemClaimSchema, type SetItemClaimInput } from "@/lib/validators/claim";

export async function setItemClaimAction(
  input: SetItemClaimInput,
): Promise<ActionResult<{ billItemId: string; participantId: string; shareCount: number }>> {
  const parsed = setItemClaimSchema.safeParse(input);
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
    const rateLimited = await checkActionRateLimit("claim", room.id);
    if (rateLimited) {
      return rateLimited;
    }

    const [ownsItem, ownsParticipant] = await Promise.all([
      assertBillItemInRoom(room.id, parsed.data.billItemId),
      assertParticipantInRoom(room.id, parsed.data.participantId),
    ]);

    if (!ownsItem || !ownsParticipant) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Item atau peserta tidak valid untuk Room ini.",
      };
    }

    const supabase = getSupabaseAdmin();

    if (parsed.data.shareCount === 0) {
      const { error } = await supabase
        .from("item_claims")
        .delete()
        .eq("room_id", room.id)
        .eq("bill_item_id", parsed.data.billItemId)
        .eq("participant_id", parsed.data.participantId);

      if (error) {
        return {
          ok: false,
          code: "DB_ERROR",
          error: "Gagal menghapus klaim item.",
        };
      }
    } else {
      const { error } = await supabase.from("item_claims").upsert(
        {
          room_id: room.id,
          bill_item_id: parsed.data.billItemId,
          participant_id: parsed.data.participantId,
          share_count: parsed.data.shareCount,
        },
        {
          onConflict: "bill_item_id,participant_id",
        },
      );

      if (error) {
        return {
          ok: false,
          code: "DB_ERROR",
          error: "Gagal menyimpan klaim item.",
        };
      }
    }

    await broadcastRoomUpdate(room.id, "claim", parsed.data.senderClientId);
    revalidatePath(`/room/${room.slug}`);

    return {
      ok: true,
      data: {
        billItemId: parsed.data.billItemId,
        participantId: parsed.data.participantId,
        shareCount: parsed.data.shareCount,
      },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat memperbarui klaim item.",
    };
  }
}
