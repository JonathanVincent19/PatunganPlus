"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { deleteParticipantAction, upsertParticipantAction } from "@/actions/participant";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BottomSheet } from "@/components/ui/sheet";
import type { BillRecord, ParticipantRecord } from "@/lib/supabase/types";

interface ParticipantsSheetProps {
  roomSlug: string;
  participants: ParticipantRecord[];
  bills: BillRecord[];
  getSenderClientId?: () => string | undefined;
  onMutated?: () => void;
  onDemoActionBlocked?: () => void;
}

export function ParticipantsSheet({
  roomSlug,
  participants,
  bills,
  getSenderClientId,
  onMutated,
  onDemoActionBlocked,
}: ParticipantsSheetProps) {
  const router = useRouter();
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingParticipant, setEditingParticipant] = React.useState<ParticipantRecord | null>(null);
  const [name, setName] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState("");
  const [paymentAccount, setPaymentAccount] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [feedbackError, setFeedbackError] = React.useState<string | null>(null);

  const payerCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const bill of bills) {
      counts.set(bill.paidByParticipantId, (counts.get(bill.paidByParticipantId) ?? 0) + 1);
    }
    return counts;
  }, [bills]);

  const duplicateParticipantNames = React.useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const participant of participants) {
      const trimmed = participant.name.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label: trimmed, count: 1 });
      }
    }
    return Array.from(counts.values())
      .filter((entry) => entry.count >= 2)
      .map((entry) => entry.label);
  }, [participants]);

  const openAddSheet = () => {
    if (onDemoActionBlocked) {
      onDemoActionBlocked();
      return;
    }
    setEditingParticipant(null);
    setName("");
    setPaymentMethod("");
    setPaymentAccount("");
    setFeedbackError(null);
    setEditorOpen(true);
  };

  const openEditSheet = (participant: ParticipantRecord) => {
    if (onDemoActionBlocked) {
      onDemoActionBlocked();
      return;
    }
    setEditingParticipant(participant);
    setName(participant.name);
    setPaymentMethod(participant.paymentMethod ?? "");
    setPaymentAccount(participant.paymentAccount ?? "");
    setFeedbackError(null);
    setEditorOpen(true);
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedbackError(null);
    setIsSaving(true);

    try {
      const result = await upsertParticipantAction({
        roomSlug,
        participantId: editingParticipant?.id,
        name: name.trim(),
        paymentMethod: paymentMethod.trim() || null,
        paymentAccount: paymentAccount.trim() || null,
        senderClientId: getSenderClientId?.(),
      });

      if (!result.ok) {
        setFeedbackError(result.error);
        setIsSaving(false);
        return;
      }

      setEditorOpen(false);
      setIsSaving(false);
      onMutated?.();
      router.refresh();
    } catch {
      setFeedbackError("Gagal menyimpan data peserta.");
      setIsSaving(false);
    }
  };

  const handleDelete = async (participantId: string) => {
    if (onDemoActionBlocked) {
      onDemoActionBlocked();
      return;
    }
    setFeedbackError(null);
    setDeletingId(participantId);

    try {
      const result = await deleteParticipantAction({
        roomSlug,
        participantId,
        senderClientId: getSenderClientId?.(),
      });

      if (!result.ok) {
        setFeedbackError(result.error);
        setDeletingId(null);
        setConfirmDeleteId(null);
        return;
      }

      setDeletingId(null);
      setConfirmDeleteId(null);
      onMutated?.();
      router.refresh();
    } catch {
      setFeedbackError("Gagal menghapus peserta.");
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1A17]">
            Peserta room ({participants.length})
          </h2>
          <p className="mt-0.5 text-xs text-[#8C857A]">
            Tambahkan bank atau e-wallet supaya teman gampang transfer saat beres-beres
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={openAddSheet}>
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Tambah
        </Button>
      </div>

      {feedbackError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
        >
          {feedbackError}
        </div>
      ) : null}

      {duplicateParticipantNames.length > 0 ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3.5 py-2.5 text-xs text-[#92400E]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.5} />
          <p className="leading-relaxed">
            Ada nama peserta yang sama persis ({duplicateParticipantNames.join(", ")}). Tambahkan
            panggilan atau inisial supaya tidak tertukar saat transfer.
          </p>
        </div>
      ) : null}

      <div className="space-y-2.5">
        {participants.length === 1 ? (
          <div className="rounded-xl border border-dashed border-[#E7E0D5] bg-[#FAF7F2] px-4 py-3 text-xs leading-relaxed text-[#5F5A52]">
            Baru kamu di room ini. Bagikan link room biar teman bisa tulis namanya sendiri, atau
            tambahkan manual lewat tombol Tambah
          </div>
        ) : null}
        {participants.map((participant) => {
          const paidCount = payerCounts.get(participant.id) ?? 0;
          const isConfirming = confirmDeleteId === participant.id;
          const isDeleting = deletingId === participant.id;
          const hasPaymentInfo = Boolean(participant.paymentMethod || participant.paymentAccount);

          return (
            <div
              key={participant.id}
              className="rounded-2xl border border-[#E7E0D5] bg-white p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <AvatarBadge name={participant.name} color={participant.avatarColor} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#1C1A17]">
                        {participant.name}
                      </p>
                      {paidCount > 0 ? (
                        <Badge variant="success">Pembayar ({paidCount})</Badge>
                      ) : null}
                    </div>
                    {hasPaymentInfo ? (
                      <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#5F5A52]">
                        <Wallet className="h-3.5 w-3.5 shrink-0 text-[#8C857A]" strokeWidth={1.5} />
                        <span className="font-receipt-mono truncate">
                          {[participant.paymentMethod, participant.paymentAccount]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openEditSheet(participant)}
                        className="mt-1.5 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[#E7E0D5] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#047857] transition-[background-color,border-color] duration-150 ease-out hover:border-[#047857] hover:bg-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        <Wallet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                        Isi bank / no. rekening
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {hasPaymentInfo ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Edit ${participant.name}`}
                      onClick={() => openEditSheet(participant)}
                    >
                      <Pencil className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                    </Button>
                  ) : null}
                  {participants.length > 1 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Hapus ${participant.name}`}
                      onClick={() => setConfirmDeleteId(isConfirming ? null : participant.id)}
                      disabled={isDeleting}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--owe)]" strokeWidth={1.5} />
                    </Button>
                  ) : null}
                </div>
              </div>

              {isConfirming ? (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-[var(--owe-soft)] px-3 py-2.5 text-xs text-[var(--owe)]">
                  <span>
                    {paidCount > 0
                      ? "Tidak bisa dihapus karena masih menjadi pembayar struk."
                      : `Hapus ${participant.name} dan seluruh klaim itemnya?`}
                  </span>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDeleteId(null)}
                      disabled={isDeleting}
                    >
                      Batal
                    </Button>
                    {paidCount === 0 ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDelete(participant.id)}
                        disabled={isDeleting}
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                        ) : (
                          "Ya, hapus"
                        )}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <BottomSheet
        open={editorOpen}
        onClose={() => !isSaving && setEditorOpen(false)}
        title={editingParticipant ? "Edit peserta" : "Tambah peserta baru"}
        description="Info rekening opsional untuk memudahkan transfer saat settlement"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="participant-name">Nama peserta</Label>
            <Input
              id="participant-name"
              placeholder="Contoh: Siti"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              required
              disabled={isSaving}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="participant-method">Bank / E-Wallet (opsional)</Label>
              <Input
                id="participant-method"
                placeholder="BCA / Mandiri / GoPay"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                maxLength={30}
                disabled={isSaving}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="participant-account">No. rekening / HP (opsional)</Label>
              <Input
                id="participant-account"
                placeholder="1234567890"
                value={paymentAccount}
                onChange={(e) => setPaymentAccount(e.target.value)}
                maxLength={60}
                disabled={isSaving}
              />
            </div>
          </div>

          {feedbackError ? (
            <div
              role="alert"
              className="rounded-[10px] border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
            >
              {feedbackError}
            </div>
          ) : null}

          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setEditorOpen(false)}
              disabled={isSaving}
            >
              Batal
            </Button>
            <Button type="submit" className="flex-1" disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  Menyimpan...
                </>
              ) : (
                "Simpan peserta"
              )}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
