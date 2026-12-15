"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  UserPlus,
  UserRoundCheck,
  Wallet,
  WifiOff,
} from "lucide-react";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BottomSheet } from "@/components/ui/sheet";
import type { RealtimeConnectionStatus } from "@/hooks/use-room-realtime";
import type { ParticipantRecord } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";
import { MAX_PARTICIPANTS_PER_ROOM } from "@/lib/validators/limits";

export interface QuickJoinPayload {
  name: string;
  paymentMethod: string | null;
  paymentAccount: string | null;
}

interface IdentityBarProps {
  participants: ParticipantRecord[];
  activeParticipant: ParticipantRecord | null;
  realtimeStatus: RealtimeConnectionStatus;
  pickerOpen: boolean;
  hasPendingClaim?: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
  onSelectParticipant: (participantId: string) => void;
  onQuickJoin: (
    payload: QuickJoinPayload,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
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
  hasPendingClaim = false,
  onOpenPicker,
  onClosePicker,
  onSelectParticipant,
  onQuickJoin,
  onManageParticipants,
}: IdentityBarProps) {
  const statusInfo = STATUS_DISPLAY[realtimeStatus];
  const [joinName, setJoinName] = React.useState("");
  const [joinPaymentMethod, setJoinPaymentMethod] = React.useState("");
  const [joinPaymentAccount, setJoinPaymentAccount] = React.useState("");
  const [showJoinPayment, setShowJoinPayment] = React.useState(false);
  const [isJoining, setIsJoining] = React.useState(false);
  const [joinError, setJoinError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!pickerOpen && !isJoining) {
      setJoinName("");
      setJoinPaymentMethod("");
      setJoinPaymentAccount("");
      setShowJoinPayment(false);
      setJoinError(null);
    }
  }, [pickerOpen, isJoining]);

  const trimmedJoinName = joinName.trim();
  const exactMatch = React.useMemo(() => {
    if (!trimmedJoinName) return null;
    const targetLower = trimmedJoinName.toLowerCase();
    return (
      participants.find((participant) => participant.name.trim().toLowerCase() === targetLower) ??
      null
    );
  }, [participants, trimmedJoinName]);

  const prioritizeQuickJoin = participants.length <= 1 && !activeParticipant;

  const sheetTitle = hasPendingClaim
    ? participants.length <= 1
      ? "Tulis namamu dulu"
      : "Pilih atau tulis namamu"
    : activeParticipant
      ? "Ganti identitas"
      : participants.length <= 1
        ? "Masuk ke room"
        : "Pilih atau tulis namamu";

  const sheetDescription = hasPendingClaim
    ? "Setelah masuk, menu yang kamu tap langsung otomatis terpilih"
    : activeParticipant
      ? "Pilih namamu di daftar atau gabung sebagai peserta baru"
      : "Tulis namamu sekali saja, langsung bisa tap menu yang kamu pesan";

  const handleQuickJoinSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trimmedJoinName || isJoining) return;

    setJoinError(null);
    setIsJoining(true);
    try {
      const result = await onQuickJoin({
        name: trimmedJoinName,
        paymentMethod: joinPaymentMethod.trim() || null,
        paymentAccount: joinPaymentAccount.trim() || null,
      });

      if (!result.ok) {
        setJoinError(result.error);
        setIsJoining(false);
        return;
      }

      setJoinName("");
      setJoinPaymentMethod("");
      setJoinPaymentAccount("");
      setShowJoinPayment(false);
      setJoinError(null);
      setIsJoining(false);
    } catch {
      setJoinError("Gagal terhubung ke server. Periksa koneksi lalu coba lagi.");
      setIsJoining(false);
    }
  };

  const quickJoinSection =
    participants.length >= MAX_PARTICIPANTS_PER_ROOM ? (
      <div className="rounded-xl border border-[#E7E0D5] bg-[#FAF7F2] px-4 py-3 text-xs leading-relaxed text-[#5F5A52]">
        Jumlah peserta room sudah mencapai batas maksimal ({MAX_PARTICIPANTS_PER_ROOM} orang). Pilih
        salah satu nama di daftar untuk lanjut.
      </div>
    ) : (
      <form
        onSubmit={handleQuickJoinSubmit}
        className="space-y-3 rounded-xl border border-[#E7E0D5] bg-[#FAF7F2] p-4"
      >
        <div className="space-y-1.5">
          <Label htmlFor="quick-join-name">
            {prioritizeQuickJoin ? "Namamu" : "Namamu belum ada? Gabung langsung"}
          </Label>
          <Input
            id="quick-join-name"
            placeholder="Contoh: Budi"
            autoComplete="name"
            maxLength={40}
            value={joinName}
            onChange={(e) => {
              setJoinName(e.target.value);
              if (joinError) setJoinError(null);
            }}
            disabled={isJoining}
          />
        </div>

        {exactMatch ? (
          <div className="space-y-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] p-3">
            <p className="text-xs leading-relaxed text-[#92400E]">
              Nama &ldquo;{exactMatch.name}&rdquo; sudah ada di room ini. Jika itu kamu, langsung
              pilih di bawah atau tambahkan inisial.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full border-[#FCD34D] bg-white text-[#92400E] hover:bg-[#FEF3C7]"
              onClick={() => onSelectParticipant(exactMatch.id)}
              disabled={isJoining}
            >
              Masuk sebagai {exactMatch.name}
            </Button>
          </div>
        ) : null}

        <div>
          <button
            type="button"
            onClick={() => setShowJoinPayment((prev) => !prev)}
            aria-expanded={showJoinPayment}
            disabled={isJoining}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-1 text-xs font-medium text-[#5F5A52] transition-[color] duration-150 ease-out hover:text-[#1C1A17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-2">
              <Wallet className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              {showJoinPayment ? "Sembunyikan info rekening" : "Tambah bank / e-wallet (opsional)"}
            </span>
            {showJoinPayment ? (
              <ChevronUp className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            )}
          </button>

          {showJoinPayment ? (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                aria-label="Bank atau e-wallet"
                placeholder="Bank / E-Wallet (BCA, GoPay)"
                maxLength={30}
                value={joinPaymentMethod}
                onChange={(e) => setJoinPaymentMethod(e.target.value)}
                disabled={isJoining}
              />
              <Input
                aria-label="Nomor rekening atau nomor HP"
                placeholder="No. Rekening / HP"
                maxLength={60}
                value={joinPaymentAccount}
                onChange={(e) => setJoinPaymentAccount(e.target.value)}
                disabled={isJoining}
              />
            </div>
          ) : null}
        </div>

        {joinError ? (
          <div
            role="alert"
            className="rounded-[10px] border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
          >
            {joinError}
          </div>
        ) : null}

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={isJoining || trimmedJoinName.length === 0}
        >
          {isJoining ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              Menyimpan...
            </>
          ) : (
            <>
              <UserPlus className="h-4 w-4" strokeWidth={1.5} />
              {hasPendingClaim ? "Gabung & pilih menu" : "Gabung & mulai pilih"}
            </>
          )}
        </Button>
      </form>
    );

  const rosterSection = (
    <div>
      <p className="mb-2 text-xs font-medium text-[#5F5A52]">
        {prioritizeQuickJoin ? "Sudah ada di room" : "Pilih namamu"}
      </p>
      <div className="space-y-2">
        {participants.map((participant) => {
          const isSelected = participant.id === activeParticipant?.id;
          return (
            <button
              key={participant.id}
              type="button"
              onClick={() => onSelectParticipant(participant.id)}
              disabled={isJoining}
              className={cn(
                "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60",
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
    </div>
  );

  return (
    <>
      <div className="space-y-2 border-t border-[#E7E0D5]/80 bg-[#FAF7F2] px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenPicker}
            className={cn(
              "inline-flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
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
                    Tulis atau pilih namamu untuk tap pesanan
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
        onClose={() => {
          if (!isJoining) {
            onClosePicker();
          }
        }}
        title={sheetTitle}
        description={sheetDescription}
      >
        <div>
          {prioritizeQuickJoin ? (
            <>
              {quickJoinSection}
              <div className="receipt-divider my-4" />
              {rosterSection}
            </>
          ) : (
            <>
              {rosterSection}
              <div className="receipt-divider my-4" />
              {quickJoinSection}
            </>
          )}

          {onManageParticipants ? (
            <Button
              type="button"
              variant="ghost"
              className="mt-3 w-full text-xs text-[#5F5A52]"
              onClick={onManageParticipants}
              disabled={isJoining}
            >
              Kelola peserta &amp; rekening
            </Button>
          ) : null}
        </div>
      </BottomSheet>
    </>
  );
}
