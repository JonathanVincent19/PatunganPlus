"use server";

import { checkActionRateLimit } from "@/lib/security/action-rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { broadcastRoomUpdate } from "@/lib/supabase/broadcast";
import { getRoomBySlug } from "@/lib/supabase/room-queries";
import { roomSlugSchema } from "@/lib/validators/common";
import type { ActionResult } from "./types";

export async function extendRoomAction(slug: string): Promise<ActionResult<string>> {
  const parsed = roomSlugSchema.safeParse(slug);
  if (!parsed.success) return { ok: false, error: "Tautan Room tidak valid." };

  try {
    const limited = await checkActionRateLimit("extend-room", parsed.data);
    if (limited) return limited;
    const room = await getRoomBySlug(parsed.data);
    if (!room?.expiresAt) {
      return { ok: false, error: "Room sudah kedaluwarsa atau belum bisa diperpanjang." };
    }
    const { data, error } = await getSupabaseAdmin().rpc("record_room_activity", {
      p_room_id: room.id,
    });
    if (error || typeof data !== "string" || !Number.isFinite(Date.parse(data))) {
      return { ok: false, error: "Room gagal diperpanjang. Muat ulang untuk memeriksa statusnya." };
    }
    await broadcastRoomUpdate(room.id, "retention");
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Gagal memperpanjang Room. Coba lagi sebentar." };
  }
}
