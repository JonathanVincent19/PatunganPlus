import { ArrowRight } from "lucide-react";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { RupiahText } from "@/components/ui/rupiah-text";
import type { PaidTransferChange, ParticipantRecord } from "@/lib/supabase/types";

export function PaidEditReview({
  changes, participants,
}: {
  changes: PaidTransferChange[];
  participants: readonly ParticipantRecord[];
}) {
  const people = new Map(participants.map((person) => [person.id, person]));
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3">
      <p className="border-b border-dashed border-[var(--border-strong)] py-3 text-xs font-medium text-[var(--ink-secondary)]">
        Sudah dibayar → Tagihan baru
      </p>
      <ul className="divide-y divide-[var(--border)]" aria-label="Transfer terdampak">
        {changes.map(({ fromId, toId, paidAmount, nextAmount }) => {
          const sender = people.get(fromId);
          return (
            <li key={`${fromId}-${toId}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="flex min-w-0 items-center gap-2">
                {sender && <AvatarBadge name={sender.name} color={sender.avatarColor} size="sm" />}
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold [overflow-wrap:anywhere]">
                    {sender?.name ?? "Peserta"} → {people.get(toId)?.name ?? "Peserta"}
                  </p>
                  <p className="flex flex-wrap items-center gap-1 text-xs text-[var(--ink-secondary)]">
                    <RupiahText amount={paidAmount} />
                    {nextAmount !== null && (
                      <>
                        <ArrowRight aria-hidden className="size-3" />
                        <RupiahText amount={nextAmount} />
                      </>
                    )}
                  </p>
                </div>
              </div>
              {nextAmount === null ? (
                <p className="text-xs text-[var(--ink-secondary)]">Jalur transfer berubah. Cek bersama sebelum transfer lagi.</p>
              ) : (
                <p className="ml-auto text-right text-xs text-[var(--ink-secondary)]">
                  {nextAmount < paidAmount ? "Lebih bayar" : "Kurang bayar"}
                  <span className="mt-1 block text-sm font-semibold text-[var(--foreground)]">
                    <RupiahText amount={Math.abs(nextAmount - paidAmount)} />
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
