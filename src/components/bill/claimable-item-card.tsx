"use client";

import * as React from "react";
import { Minus, Plus } from "lucide-react";
import { AvatarStack, type AvatarStackItem } from "@/components/room/avatar-stack";
import { RupiahText } from "@/components/ui/rupiah-text";
import { allocateProportional } from "@/lib/engine";
import type { BillItemRecord, ParticipantRecord } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface ClaimableItemCardProps {
  item: BillItemRecord;
  itemNumber?: number;
  participantMap: Map<string, ParticipantRecord>;
  totalParticipantsCount?: number;
  activeParticipantId: string | null;
  isHighlighted?: boolean;
  onSetClaim: (billItemId: string, nextShareCount: number) => void;
}

export function ClaimableItemCard({
  item,
  itemNumber,
  participantMap,
  totalParticipantsCount = 0,
  activeParticipantId,
  isHighlighted = false,
  onSetClaim,
}: ClaimableItemCardProps) {
  const activeClaim = React.useMemo(
    () =>
      activeParticipantId
        ? item.claims.find((c) => c.participantId === activeParticipantId) ?? null
        : null,
    [item.claims, activeParticipantId],
  );

  const isClaimedByMe = Boolean(activeClaim && activeClaim.shareCount > 0);
  const isUnclaimed = item.claims.length === 0;
  const myShareCount = activeClaim?.shareCount ?? 0;

  const shareAmounts = React.useMemo(() => {
    if (item.claims.length === 0) return {};
    return allocateProportional(
      item.totalPriceSen ?? item.totalPrice,
      item.claims.map((c) => ({ id: c.participantId, weight: c.shareCount })),
    );
  }, [item.claims, item.totalPrice, item.totalPriceSen]);

  const claimerNames = React.useMemo(() => {
    return item.claims
      .map((claim) => {
        const participant = participantMap.get(claim.participantId);
        if (!participant) return null;
        return claim.shareCount > 1 ? `${participant.name} (${claim.shareCount}×)` : participant.name;
      })
      .filter((name): name is string => Boolean(name));
  }, [item.claims, participantMap]);

  const claimerStack: AvatarStackItem[] = React.useMemo(
    () =>
      item.claims
        .map((claim) => participantMap.get(claim.participantId))
        .filter((p): p is ParticipantRecord => Boolean(p))
        .map((p) => ({
          id: p.id,
          name: p.name,
          avatarColor: p.avatarColor,
        })),
    [item.claims, participantMap],
  );

  const isSplitEquallyAll =
    totalParticipantsCount >= 2 &&
    item.claims.length === totalParticipantsCount &&
    item.claims.every((c) => c.shareCount === 1);

  const handleCardTap = () => {
    if (!isClaimedByMe) {
      onSetClaim(item.id, 1);
    } else {
      onSetClaim(item.id, 0);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleCardTap();
    }
  };

  const myShareAmount =
    activeParticipantId && isClaimedByMe ? shareAmounts[activeParticipantId] ?? null : null;

  return (
    <div
      id={`bill-item-${item.id}`}
      role="button"
      tabIndex={0}
      aria-pressed={isClaimedByMe}
      onClick={handleCardTap}
      onKeyDown={handleKeyDown}
      className={cn(
        "min-h-11 w-full cursor-pointer text-left transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        isUnclaimed
          ? "my-1.5 rounded-xl border border-dashed border-[#F59E0B] bg-[#FEF3C7]/45 px-3 py-2.5 hover:bg-[#FEF3C7]/70"
          : isHighlighted
            ? "my-1 rounded-xl border border-[#F59E0B] bg-[#FEF3C7]/75 px-3 py-2.5"
            : isClaimedByMe
              ? "my-1 rounded-xl bg-[#ECFDF5] px-3 py-2.5 ring-1 ring-[#A7F3D0]"
              : "rounded-xl border-b border-[#F2EEE6] px-2 py-2.5 last:border-b-0 hover:bg-[#FAF7F2]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="text-sm font-semibold leading-snug text-[#1C1A17]">
              {item.name}{itemNumber ? ` · ${itemNumber}` : ""}
            </span>
            {item.quantity > 1 || itemNumber ? (
              <span className="font-mono-num text-xs font-medium text-[#8C857A]">
                ×{item.quantity}
              </span>
            ) : null}
          </div>

          {item.notes && <p className="mt-1 text-xs break-words text-[var(--ink-secondary)]">{item.notes}</p>}
          <p
            className={cn(
              "mt-0.5 text-xs leading-snug",
              isUnclaimed ? "font-medium text-[#B45309]" : "text-[#8C857A]",
            )}
          >
            {isUnclaimed
              ? "Belum ada yang pilih"
              : isSplitEquallyAll
                ? `Dibagi rata ${totalParticipantsCount} orang`
                : claimerNames.join(", ")}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 pt-0.5">
          {!isUnclaimed ? <AvatarStack participants={claimerStack} maxVisible={4} size="xs" /> : null}
          <RupiahText
            amount={item.totalPrice} sen={item.totalPriceSen}
            className="text-right text-sm font-semibold text-[#1C1A17]"
          />
        </div>
      </div>

      {isClaimedByMe ? (
        <div
          className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#D1FAE5] pt-2"
          onClick={(event) => event.stopPropagation()}
        >
          <span className="text-xs font-medium text-[#047857]">
            {myShareAmount !== null ? (
              <>
                Bagianmu: <RupiahText amount={myShareAmount} sen={item.totalPriceSen == null ? undefined : myShareAmount} className="font-semibold" />
              </>
            ) : (
              "Pesananmu"
            )}
          </span>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label={`Kurangi porsi ${item.name}`}
              onClick={() => onSetClaim(item.id, Math.max(0, myShareCount - 1))}
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[10px] border border-[#A7F3D0] bg-white text-[#1C1A17] transition-[background-color] duration-150 ease-out hover:bg-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <Minus className="h-4 w-4" strokeWidth={1.5} />
            </button>

            <span className="font-mono-num min-w-7 text-center text-xs font-semibold text-[#1C1A17]">
              {myShareCount}×
            </span>

            <button
              type="button"
              aria-label={`Tambah porsi ${item.name}`}
              onClick={() => onSetClaim(item.id, Math.min(99, myShareCount + 1))}
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-[10px] border border-[#A7F3D0] bg-white text-[#1C1A17] transition-[background-color] duration-150 ease-out hover:bg-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
