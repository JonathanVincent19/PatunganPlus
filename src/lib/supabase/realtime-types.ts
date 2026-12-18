export const ROOM_BROADCAST_EVENT = "room_updated" as const;

export type RoomUpdateKind = "claim" | "bill" | "participant" | "settlement" | "retention";

export interface RoomBroadcastPayload {
  kind: RoomUpdateKind;
  senderClientId: string | null;
  updatedAt: string;
}

/**
 * Menghasilkan nama channel Realtime Broadcast yang terikat UUID Room.
 */
export function getRoomChannelName(roomId: string): string {
  return `room:${roomId}`;
}
