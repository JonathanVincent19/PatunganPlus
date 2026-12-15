"use client";

import { AlertCircle, ArrowDownRight, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RupiahText } from "@/components/ui/rupiah-text";

interface UnclaimedWarningBannerProps {
  unclaimedCount: number;
  totalUnclaimedAmount: number;
  actionLabel?: string;
  onJumpToUnclaimed: () => void;
  onSplitEqually?: () => void;
  isSplittingEqually?: boolean;
}

export function UnclaimedWarningBanner({
  unclaimedCount,
  totalUnclaimedAmount,
  actionLabel = "Lihat item",
  onJumpToUnclaimed,
  onSplitEqually,
  isSplittingEqually = false,
}: UnclaimedWarningBannerProps) {
  if (unclaimedCount <= 0 && totalUnclaimedAmount <= 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="space-y-2.5 rounded-2xl border border-dashed border-[#F59E0B] bg-[#FEF3C7]/60 p-3.5 text-xs text-[#B45309]"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.5} />
        <p className="min-w-0 flex-1 leading-relaxed font-semibold text-[#92400E]">
          Masih ada {unclaimedCount} item tanpa pemilik (
          <RupiahText amount={totalUnclaimedAmount} className="font-semibold text-[#92400E]" />
          ). Ada yang lupa tap?
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-6">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onJumpToUnclaimed}
          className="border-[#FCD34D] bg-white text-[#92400E] hover:bg-[#FEF3C7]"
        >
          <ArrowDownRight className="h-4 w-4" strokeWidth={1.5} />
          {actionLabel}
        </Button>

        {onSplitEqually ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSplittingEqually}
            onClick={onSplitEqually}
            className="border-[#FCD34D] bg-white text-[#1C1A17] hover:bg-[#FEF3C7]"
          >
            <Users className="h-4 w-4 text-[#B45309]" strokeWidth={1.5} />
            {isSplittingEqually ? "Membagi rata..." : "Bagi rata ke semua"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
