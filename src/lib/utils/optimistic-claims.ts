import type { BillRecord } from "@/lib/supabase/types";

/**
 * Mengubah klaim peserta pada satu item struk secara immutable untuk Optimistic UI.
 * `shareCount === 0` menghapus klaim; `shareCount >= 1` menambah atau memperbarui porsi.
 */
export function applyOptimisticClaim(
  bills: readonly BillRecord[],
  params: {
    billItemId: string;
    participantId: string;
    shareCount: number;
  },
): BillRecord[] {
  return bills.map((bill) => {
    let hasTargetItem = false;
    const nextItems = bill.items.map((item) => {
      if (item.id !== params.billItemId) {
        return item;
      }
      hasTargetItem = true;

      if (params.shareCount <= 0) {
        return {
          ...item,
          claims: item.claims.filter((c) => c.participantId !== params.participantId),
        };
      }

      const existingIndex = item.claims.findIndex(
        (c) => c.participantId === params.participantId,
      );

      if (existingIndex === -1) {
        return {
          ...item,
          claims: [
            ...item.claims,
            {
              id: `optimistic-${params.billItemId}-${params.participantId}`,
              billItemId: params.billItemId,
              participantId: params.participantId,
              shareCount: params.shareCount,
              createdAt: new Date(0).toISOString(),
            },
          ],
        };
      }

      return {
        ...item,
        claims: item.claims.map((c) =>
          c.participantId === params.participantId
            ? { ...c, shareCount: params.shareCount }
            : c,
        ),
      };
    });

    return hasTargetItem ? { ...bill, items: nextItems } : bill;
  });
}
