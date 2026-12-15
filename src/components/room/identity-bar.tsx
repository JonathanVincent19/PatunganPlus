"use client";

import * as React from "react";
import { Check, ChevronDown, UserRoundCheck, Wallet, WifiOff } from "lucide-react";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/sheet";
import type { RealtimeConnectionStatus } from "@/hooks/use-room-realtime";
import type { ParticipantRecord } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface IdentityBarProps {
  participants: ParticipantRecord[];
  activeParticipant: ParticipantRecord | null;
  realtimeStatus: RealtimeConnectionStatus;
  pickerOpen: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
  onSelectParticipant: (participantId: string) => void;
  onManageParticipants?: () => void;
}

const STATUS_DISPLAY: Record<
  RealtimeConnectionStatus,
  { label: string; dotClass: string; textClass: string }
> = {
  live: {
    label: "Live",
    dotClass: "bg-[#047857]",
    textClass: "text-[#047857]",
  },
  connecting: {
    label: "Menghubungkan",
    dotClass: "bg-[#F59E0B]",
    textClass: "text-[#8C857A]",
  },
  reconnecting: {
    label: "Menyambung...",
    dotClass: "bg-[#F59E0B]",
    textClass: "text-[#B45309]",
  },
  offline: {
    label: "Offline",
    dotClass: "bg-[#8C857A]",
    textClass: "text-[#5F5A52]",
  },
};

export function IdentityBar({
  participants,
  activeParticipant,
  realtimeStatus,
  pickerOpen,
  onOpenPicker,
  onClosePicker,
  onSelectParticipant,
  onManageParticipants,
}: IdentityBarProps) {
  const statusInfo = STATUS_DISPLAY[realtimeStatus];

  return (
    <>
      <div className="space-y-2 border-t border-[#E7E0D5]/80 bg-[#FAF7F2] px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenPicker}
            className={cn(
              "inline-flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left transition-[background-color,border-color] duration-150 ease-out",
              activeParticipant
                ? "border-[#E7E0D5] bg-white hover:border-[#047857]"
                : "border-[#FCD34D] bg-[#FEF3C7] text-[#B45309]",
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {activeParticipant ? (
                <>
                  <AvatarBadge
                    name={activeParticipant.name}
                    color={activeParticipant.avatarColor}
                    size="sm"
                    singleInitial
                  />
                  <span className="truncate text-xs text-[#5F5A52]">
                    Kamu sebagai{" "}
                    <strong className="font-semibold text-[#1C1A17]">
                      {activeParticipant.name}
                    </strong>
                  </span>
                </>
              ) : (
                <>
                  <UserRoundCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span className="truncate text-xs font-semibold">
                    Pilih namamu dulu untuk tap pesanan
                  </span>
                </>
              )}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-[#8C857A]" strokeWidth={1.5} />
          </button>

          <div
            className="inline-flex shrink-0 items-center gap-1.5 px-1 text-[11px] font-medium"
            title={`Status sinkronisasi: ${statusInfo.label}`}
          >
            <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", statusInfo.dotClass)} />
            <span className={statusInfo.textClass}>{statusInfo.label}</span>
          </div>
        </div>

        {realtimeStatus === "offline" ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-[#E7E0D5] bg-white px-3 py-2 text-xs text-[#5F5A52]"
          >
            <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8C857A]" strokeWidth={1.5} />
            <p className="leading-snug">
              <strong className="font-semibold text-[#1C1A17]">Koneksi terputus.</strong> Periksa
              sinyal dulu sebelum ubah pilihan; data otomatis sinkron saat online lagi.
            </p>
          </div>
        ) : null}
      </div>

      <BottomSheet
        open={pickerOpen}
        onClose={onClosePicker}
        title="Pilih namamu dulu"
        description="Pilihan disimpan di HP ini biar nggak perlu milih ulang"
      >
        <div className="space-y-2">
          {participants.map((participant) => {
            const isSelected = participant.id === activeParticipant?.id;
            return (
              <button
                key={participant.id}
                type="button"
                onClick={() => onSelectParticipant(participant.id)}
                className={cn(
                  "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-[background-color,border-color] duration-150 ease-out",
                  isSelected
                    ? "border-[#047857] bg-[#ECFDF5]"
                    : "border-[#E7E0D5] bg-white hover:bg-[#FAF7F2]",
                )}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <AvatarBadge name={participant.name} color={participant.avatarColor} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[#1C1A17]">
                      {participant.name}
                    </span>
                    {participant.paymentMethod || participant.paymentAccount ? (
                      <span className="font-receipt-mono block truncate text-[11px] text-[#8C857A]">
                        {[participant.paymentMethod, participant.paymentAccount]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    ) : (
                      <span className="block truncate text-[11px] text-[#8C857A]">
                        Belum isi rekening
                      </span>
                    )}
                  </span>
                </span>
                {isSelected ? (
                  <Check className="h-5 w-5 shrink-0 text-[#047857]" strokeWidth={1.5} />
                ) : null}
              </button>
            );
          })}
        </div>

        {onManageParticipants ? (
          <div className="mt-4 border-t border-[#E7E0D5] pt-3">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={onManageParticipants}
            >
              <Wallet className="h-4 w-4" strokeWidth={1.5} />
              Tambah peserta / isi rekening
            </Button>
          </div>
        ) : null}
      </BottomSheet>
    </>
  );
}
