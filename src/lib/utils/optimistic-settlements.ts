import type { SettlementRecord } from "@/lib/supabase/types";

export interface OptimisticSettlementToggleParams {
  roomId: string;
  fromParticipantId: string;
  toParticipantId: string;
  amount: number;
  isPaid: boolean;
  nowIso?: string;
}

/**
 * Memperbarui array settlement secara imutabel untuk Optimistic UI saat user menandai lunas.
 */
export function applyOptimisticSettlementToggle(
  settlements: readonly SettlementRecord[],
  params: OptimisticSettlementToggleParams,
): SettlementRecord[] {
  const timestamp = params.nowIso ?? new Date().toISOString();
  const paidAt = params.isPaid ? timestamp : null;
  let updatedExisting = false;

  const next = settlements.map((record) => {
    if (
      record.fromParticipantId === params.fromParticipantId &&
      record.toParticipantId === params.toParticipantId
    ) {
      updatedExisting = true;
      return {
        ...record,
        amount: params.amount,
        isPaid: params.isPaid,
        paidAt,
        updatedAt: timestamp,
      };
    }
    return record;
  });

  if (!updatedExisting) {
    next.push({
      id: `optimistic-${params.fromParticipantId}-${params.toParticipantId}`,
      roomId: params.roomId,
      fromParticipantId: params.fromParticipantId,
      toParticipantId: params.toParticipantId,
      amount: params.amount,
      isPaid: params.isPaid,
      paidAt,
      updatedAt: timestamp,
    });
  }

  return next;
}
