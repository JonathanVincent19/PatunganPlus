import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  getRoomChannelName,
  ROOM_BROADCAST_EVENT,
  type RoomBroadcastPayload,
  type RoomUpdateKind,
} from "@/lib/supabase/realtime-types";

const BROADCAST_TIMEOUT_MS = 3_000;

/**
 * Memancarkan sinyal perubahan Room ke seluruh peserta melalui Supabase Realtime
 * Broadcast HTTP (`httpSend`). Bersifat best-effort agar gangguan sinyal broadcast
 * tidak menggagalkan mutasi database yang sudah berhasil.
 */
export async function broadcastRoomUpdate(
  roomId: string,
  kind: RoomUpdateKind,
  senderClientId?: string | null,
): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    const channel = supabase.channel(getRoomChannelName(roomId));
    const payload: RoomBroadcastPayload = {
      kind,
      senderClientId: senderClientId ?? null,
      updatedAt: new Date().toISOString(),
    };

    try {
      await channel.httpSend(ROOM_BROADCAST_EVENT, payload, {
        timeout: BROADCAST_TIMEOUT_MS,
      });
    } finally {
      await supabase.removeChannel(channel);
    }
  } catch {
    // Best-effort: kegagalan broadcast tidak membatalkan mutasi DB yang sudah sukses
  }
}
