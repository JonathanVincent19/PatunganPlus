/**
 * Aturan identitas di dalam room. Fungsi murni supaya mudah diuji.
 *
 * - Host adalah browser yang membuat room. Host boleh bertindak sebagai siapa pun.
 * - Tamu memilih atau menulis namanya sekali, lalu tidak bisa berganti.
 * - Rekening hanya bisa diedit oleh pemiliknya sendiri (Host tidak bisa mengedit rekening
 *   orang lain walau sedang bertindak sebagai orang itu).
 *
 * Room baru memisahkan ID pemilik dari bukti browser yang diverifikasi server.
 */

export interface ResolveHostInput {
  demoMode: boolean;
  ownerId?: string | null;
  hostVerified?: boolean;
  /** ID peserta milik Host yang tersimpan di browser ini, jika ada. */
  storedHostId: string | null;
  /** Peserta room, urut dari yang paling awal dibuat. */
  participants: ReadonlyArray<{ id: string }>;
}

/**
 * Mengembalikan ID peserta milik Host jika browser ini adalah Host, atau null.
 * Penanda lokal hanya dipakai untuk kompatibilitas Room lama.
 */
export function resolveHostParticipantId(input: ResolveHostInput): string | null {
  if (input.demoMode) {
    return input.participants[0]?.id ?? null;
  }
  const id = input.ownerId ? (input.hostVerified ? input.ownerId : null) : input.storedHostId;
  return input.participants.some(person => person.id === id) ? id : null;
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
    additionalPayments?: ReadonlyArray<{participantId: string}>;
    items: ReadonlyArray<{ claims: ReadonlyArray<{ participantId: string }> }>;
  }>,
): Set<string> {
  const ids = new Set<string>();
  for (const bill of bills) {
    ids.add(bill.paidByParticipantId);
    for (const payment of bill.additionalPayments ?? []) ids.add(payment.participantId);
    for (const item of bill.items) {
      for (const claim of item.claims) ids.add(claim.participantId);
    }
  }
  return ids;
}
