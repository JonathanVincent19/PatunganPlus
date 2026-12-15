/**
 * Aturan identitas di dalam room. Fungsi murni supaya mudah diuji.
 *
 * - Host adalah browser yang membuat room. Host boleh bertindak sebagai siapa pun.
 * - Tamu memilih atau menulis namanya sekali, lalu tidak bisa berganti.
 * - Rekening hanya bisa diedit oleh pemiliknya sendiri (Host tidak bisa mengedit rekening
 *   orang lain walau sedang bertindak sebagai orang itu).
 *
 * Semua status ini tersimpan di browser. Server tidak bisa membedakan Host dan tamu.
 */

/**
 * Room yang dibuat sebelum waktu ini dibuat oleh versi lama yang belum menyimpan penanda
 * Host. Untuk room seperti itu, browser yang identitasnya peserta pertama dianggap Host.
 * Ubah ke waktu deploy fitur ini ke produksi.
 */
export const HOST_FLAG_SINCE = "2026-12-16T00:00:00+07:00";

export interface ResolveHostInput {
  demoMode: boolean;
  /** ID peserta milik Host yang tersimpan di browser ini, jika ada. */
  storedHostId: string | null;
  /** Identitas aktif yang tersimpan di browser ini, jika ada. */
  savedIdentityId: string | null;
  roomCreatedAt: string;
  /** Peserta room, urut dari yang paling awal dibuat. */
  participants: ReadonlyArray<{ id: string }>;
}

/** Mengembalikan ID peserta milik Host jika browser ini adalah Host, atau null. */
export function resolveHostParticipantId(input: ResolveHostInput): string | null {
  const firstParticipantId = input.participants[0]?.id ?? null;
  if (input.demoMode) {
    return firstParticipantId;
  }
  if (input.storedHostId) {
    return input.storedHostId;
  }
  const createdAt = Date.parse(input.roomCreatedAt);
  const isLegacyRoom = Number.isFinite(createdAt) && createdAt < Date.parse(HOST_FLAG_SINCE);
  if (isLegacyRoom && firstParticipantId && input.savedIdentityId === firstParticipantId) {
    return firstParticipantId;
  }
  return null;
}

export interface IdentityState {
  isHost: boolean;
  /** Host sedang bertindak sebagai peserta lain. */
  isActingAsOther: boolean;
  /** Boleh membuka pilihan identitas untuk berganti. */
  canSwitchIdentity: boolean;
  /** Peserta yang rekeningnya boleh diedit dari browser ini, atau null. */
  selfParticipantId: string | null;
}

export function getIdentityState(
  hostParticipantId: string | null,
  activeParticipantId: string | null,
): IdentityState {
  const isHost = hostParticipantId !== null;
  const isActingAsOther =
    isHost && activeParticipantId !== null && activeParticipantId !== hostParticipantId;
  return {
    isHost,
    isActingAsOther,
    canSwitchIdentity: isHost || activeParticipantId === null,
    selfParticipantId: isActingAsOther ? null : activeParticipantId,
  };
}

/** ID peserta yang sudah aktif: pernah mengklaim item atau menjadi pembayar struk. */
export function getActiveParticipantIds(
  bills: ReadonlyArray<{
    paidByParticipantId: string;
    items: ReadonlyArray<{ claims: ReadonlyArray<{ participantId: string }> }>;
  }>,
): Set<string> {
  const ids = new Set<string>();
  for (const bill of bills) {
    ids.add(bill.paidByParticipantId);
    for (const item of bill.items) {
      for (const claim of item.claims) ids.add(claim.participantId);
    }
  }
  return ids;
}
