"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Loader2,
  Undo2,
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
import { findParticipantWithSameName } from "@/lib/formatters/participant-name";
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
  /** Pemilik Room, terlepas dari identitas aktif. */
  hostParticipant: ParticipantRecord | null;
  isHost: boolean;
  isActingAsOther: boolean;
  canSwitchIdentity: boolean;
  /** Peserta yang sudah mengklaim item atau menjadi pembayar. */
  activeParticipantIds: ReadonlySet<string>;
  realtimeStatus: RealtimeConnectionStatus;
  pickerOpen: boolean;
  hasPendingClaim?: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
  onSelectParticipant: (participantId: string) => void;
  onQuickJoin: (
    payload: QuickJoinPayload,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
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

function HostBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#D1FAE5] px-2 py-0.5 text-[10px] font-semibold text-[#065F46]">
      <Crown className="h-3 w-3" strokeWidth={1.75} />
      Host
    </span>
  );
}

export function IdentityBar({
  participants,
  activeParticipant,
  hostParticipant,
  isHost,
  isActingAsOther,
  canSwitchIdentity,
  activeParticipantIds,
  realtimeStatus,
  pickerOpen,
  hasPendingClaim = false,
  onOpenPicker,
  onClosePicker,
  onSelectParticipant,
  onQuickJoin,
}: IdentityBarProps) {
  const statusInfo = STATUS_DISPLAY[realtimeStatus];
  const [joinName, setJoinName] = React.useState("");
  const [joinPaymentMethod, setJoinPaymentMethod] = React.useState("");
  const [joinPaymentAccount, setJoinPaymentAccount] = React.useState("");
  const [showJoinPayment, setShowJoinPayment] = React.useState(false);
  const [isJoining, setIsJoining] = React.useState(false);
  const [joinError, setJoinError] = React.useState<string | null>(null);
  const [notMeParticipantId, setNotMeParticipantId] = React.useState<string | null>(null);
  const [confirmPickId, setConfirmPickId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!pickerOpen && !isJoining) {
      setJoinName("");
      setJoinPaymentMethod("");
      setJoinPaymentAccount("");
      setShowJoinPayment(false);
      setJoinError(null);
      setNotMeParticipantId(null);
      setConfirmPickId(null);
    }
  }, [pickerOpen, isJoining]);

  const hasIdentity = activeParticipant !== null;
  // Tamu memilih nama sekali dan tidak bisa berganti, jadi pilihan dari daftar perlu konfirmasi.
  // Host boleh berganti kapan saja, jadi langsung dipilih.
  const requiresPickConfirmation = !isHost;
  const trimmedJoinName = joinName.trim();
  const sameNameParticipant = React.useMemo(
    () => findParticipantWithSameName(joinName, participants),
    [joinName, participants],
  );
  const saidNotMe =
    sameNameParticipant !== null && notMeParticipantId === sameNameParticipant.id;
  const prioritizeQuickJoin = participants.length <= 1 && !hasIdentity;

  const sheetTitle = hasIdentity
    ? "Bertindak sebagai siapa?"
    : hasPendingClaim
      ? "Tulis atau pilih namamu dulu"
      : participants.length <= 1
        ? "Masuk ke room"
        : "Pilih atau tulis namamu";
  const sheetDescription = hasIdentity
    ? "Sebagai host, kamu bisa bantu teman tap pesanannya. Rekening tetap diisi masing-masing."
    : "Namamu tidak bisa diganti setelah masuk, jadi pastikan sudah benar ya";

  const handlePickFromRoster = (participantId: string) => {
    if (requiresPickConfirmation) {
      setConfirmPickId((current) => (current === participantId ? null : participantId));
      return;
    }
    onSelectParticipant(participantId);
  };

  const handleQuickJoinSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trimmedJoinName || isJoining || sameNameParticipant) return;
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

  const sameNameSection = sameNameParticipant ? (
    saidNotMe || (!isHost && sameNameParticipant.id === hostParticipant?.id) ? (
      <div className="rounded-xl border border-[#FCD34D] bg-[#FEF3C7] p-3 text-xs leading-relaxed text-[#92400E]">
        Nama &ldquo;{sameNameParticipant.name}&rdquo; sudah dipakai. Tambahkan inisial atau
        panggilan supaya berbeda, misalnya &ldquo;{sameNameParticipant.name} S&rdquo;.
      </div>
    ) : (
      <div className="space-y-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] p-3">
        <p className="text-xs leading-relaxed text-[#92400E]">
          <strong className="font-semibold">&ldquo;{sameNameParticipant.name}&rdquo;</strong> sudah
          ada di room ini. Itu kamu?
          {activeParticipantIds.has(sameNameParticipant.id)
            ? " Nama ini sudah aktif dipakai, pastikan memang kamu."
            : ""}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-[#FCD34D] bg-white text-[#92400E] hover:bg-[#FEF3C7]"
            onClick={() => setNotMeParticipantId(sameNameParticipant.id)}
            disabled={isJoining}
          >
            Bukan, aku orang lain
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => onSelectParticipant(sameNameParticipant.id)}
            disabled={isJoining}
          >
            Ya, aku {sameNameParticipant.name}
          </Button>
        </div>
      </div>
    )
  ) : null;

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
        {sameNameSection}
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
          disabled={isJoining || trimmedJoinName.length === 0 || sameNameParticipant !== null}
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
        {hasIdentity ? "Peserta room" : prioritizeQuickJoin ? "Sudah ada di room" : "Pilih namamu"}
      </p>
      <div className="space-y-2">
        {participants.map((participant) => {
          const isSelected = participant.id === activeParticipant?.id;
          const isHostOwn = participant.id === hostParticipant?.id;
          const isConfirming = confirmPickId === participant.id;
          const isAlreadyActive = activeParticipantIds.has(participant.id);
          return (
            <div key={participant.id} className="space-y-2">
              <button
                type="button"
                onClick={() => handlePickFromRoster(participant.id)}
                disabled={isJoining || (isHostOwn && !isHost)}
                aria-expanded={requiresPickConfirmation ? isConfirming : undefined}
                className={cn(
                  "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60",
                  isSelected || isConfirming
                    ? "border-[#047857] bg-[#ECFDF5]"
                    : "border-[#E7E0D5] bg-white hover:bg-[#FAF7F2]",
                )}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <AvatarBadge name={participant.name} color={participant.avatarColor} />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[#1C1A17]">
                        {participant.name}
                      </span>
                      {isHostOwn ? <HostBadge /> : null}
                    </span>
                    <span className="block truncate text-[11px] text-[#8C857A]">
                      {isAlreadyActive ? "Sudah aktif di room" : "Belum pilih pesanan"}
                    </span>
                  </span>
                </span>
                {isSelected ? (
                  <Check className="h-5 w-5 shrink-0 text-[#047857]" strokeWidth={1.5} />
                ) : null}
              </button>
              {isConfirming ? (
                <div className="space-y-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3">
                  <p className="text-xs leading-relaxed text-[#065F46]">
                    Masuk sebagai <strong className="font-semibold">{participant.name}</strong>?
                    {isAlreadyActive
                      ? ` ${participant.name} sudah aktif di room, pastikan ini benar kamu.`
                      : ""}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="bg-white"
                      onClick={() => setConfirmPickId(null)}
                    >
                      Batal
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onSelectParticipant(participant.id)}
                    >
                      Ya, aku {participant.name}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );

  const identityLabel = activeParticipant ? (
    <span className="flex min-w-0 items-center gap-2">
      <AvatarBadge
        name={activeParticipant.name}
        color={activeParticipant.avatarColor}
        size="sm"
        singleInitial
      />
      <span className="truncate text-xs text-[#5F5A52]">
        <span className={cn("mr-1", isHost && !isActingAsOther && "max-sm:sr-only")}>
          {isActingAsOther ? "Bantu" : "Kamu sebagai"}
        </span>
        <strong className="font-semibold text-[#1C1A17]">{activeParticipant.name}</strong>
      </span>
      {isHost && activeParticipant.id === hostParticipant?.id ? <HostBadge /> : null}
    </span>
  ) : null;

  return (
    <>
      <div className="space-y-2 border-t border-[#E7E0D5]/80 bg-[#FAF7F2] px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          {!activeParticipant ? (
            <button
              type="button"
              onClick={onOpenPicker}
              className="inline-flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3 py-1.5 text-left text-[#B45309] transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <UserRoundCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate text-xs font-semibold">
                  Tulis atau pilih namamu untuk tap pesanan
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-[#8C857A]" strokeWidth={1.5} />
            </button>
          ) : canSwitchIdentity ? (
            <button
              type="button"
              onClick={onOpenPicker}
              aria-label={`Ganti peserta yang dibantu. Saat ini: ${activeParticipant.name}`}
              className="inline-flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#E7E0D5] bg-white px-3 py-1.5 text-left transition-[background-color,border-color] duration-150 ease-out hover:border-[#047857] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              {identityLabel}
              <ChevronDown className="h-4 w-4 shrink-0 text-[#8C857A]" strokeWidth={1.5} />
            </button>
          ) : (
            <div className="inline-flex min-h-11 min-w-0 flex-1 items-center rounded-xl border border-[#E7E0D5] bg-white px-3 py-1.5">
              {identityLabel}
            </div>
          )}
          <div
            className="inline-flex shrink-0 items-center gap-1.5 px-1 text-[11px] font-medium"
            title={`Status sinkronisasi: ${statusInfo.label}`}
          >
            <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", statusInfo.dotClass)} />
            <span className={statusInfo.textClass}>{statusInfo.label}</span>
          </div>
        </div>
        {isActingAsOther && hostParticipant ? (
          <button
            type="button"
            onClick={() => onSelectParticipant(hostParticipant.id)}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#A7F3D0] bg-[#ECFDF5] px-3 text-xs font-semibold text-[#047857] transition-[background-color,border-color] duration-150 ease-out hover:border-[#047857] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <Undo2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Kembali jadi {hostParticipant.name}
          </button>
        ) : null}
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
        dismissible={hasIdentity}
        title={sheetTitle}
        description={sheetDescription}
      >
        {hasIdentity ? (
          rosterSection
        ) : prioritizeQuickJoin ? (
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
      </BottomSheet>
    </>
  );
}
