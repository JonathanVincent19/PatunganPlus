"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Crown, Loader2, Pencil, Plus, Trash2, Wallet, ArrowDown, UserRoundPlus } from "lucide-react";
import { mergeGuestsAction, deleteParticipantAction, upsertParticipantAction } from "@/actions/participant";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BottomSheet } from "@/components/ui/sheet";
import {
  findParticipantWithSameName,
  listDuplicateParticipantNames,
} from "@/lib/formatters/participant-name";
import type { BillRecord, ParticipantRecord } from "@/lib/supabase/types";

interface ParticipantsSheetProps {
  mergeRevision?: string;
  roomSlug: string;
  participants: ParticipantRecord[];
  bills: BillRecord[];
  /** Browser ini adalah Host (pembuat room). */
  isHost: boolean;
  /** Pemilik Room, terpisah dari hak browser. */
  hostParticipantId: string | null;
  /** Identitas yang sedang aktif. */
  actorParticipantId: string | null;
  /** Peserta yang rekeningnya boleh diedit dari browser ini. */
  selfParticipantId: string | null;
  onRequireIdentity: () => void;
  getSenderClientId?: () => string | undefined;
  onMutated?: () => void;
  onDemoActionBlocked?: () => void;
}

type EditorMode = "add" | "edit-self" | "edit-name";

export function ParticipantsSheet({
  mergeRevision,
  roomSlug,
  participants,
  bills,
  isHost,
  hostParticipantId,
  actorParticipantId,
  selfParticipantId,
  onRequireIdentity,
  getSenderClientId,
  onMutated,
  onDemoActionBlocked,
}: ParticipantsSheetProps) {
  const router = useRouter();
  const [merge, setMerge] = React.useState<{source: string; target: string; revision: string} | null>(null);
  async function handleMerge() {
    if (!merge || isSaving) return;
    setIsSaving(true);
    setFeedbackError(null);
    try {
      const result = await mergeGuestsAction({
        roomSlug, source: merge.source, target: merge.target, expectedRevision: merge.revision,
        senderClientId: getSenderClientId?.(),
      });
      if (!result.ok) setFeedbackError(result.error);
      else { onMutated?.(); router.refresh(); }
    } catch {
      setFeedbackError("Gagal menggabungkan peserta.");
    } finally {
      setIsSaving(false);
      setMerge(null);
    }
  }
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editorMode, setEditorMode] = React.useState<EditorMode>("add");
  const [editingParticipant, setEditingParticipant] = React.useState<ParticipantRecord | null>(null);
  const [name, setName] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState("");
  const [paymentAccount, setPaymentAccount] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [feedbackError, setFeedbackError] = React.useState<string | null>(null);

  const creatorParticipantId = hostParticipantId;
  const showsPaymentFields = editorMode === "edit-self";

  const payerCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const bill of bills) {
      for (const p of bill.additionalPayments ?? []) {
        counts.set(p.participantId, (counts.get(p.participantId) ?? 0) + 1);
      }
      counts.set(bill.paidByParticipantId, (counts.get(bill.paidByParticipantId) ?? 0) + 1);
    }
    return counts;
  }, [bills]);

  const duplicateParticipantNames = React.useMemo(
    () => listDuplicateParticipantNames(participants.map((p) => p.name)),
    [participants],
  );

  const sameNameParticipant = React.useMemo(
    () =>
      editorOpen
        ? findParticipantWithSameName(name, participants, editingParticipant?.id ?? null)
        : null,
    [editorOpen, name, participants, editingParticipant],
  );

  const openEditor = (mode: EditorMode, participant: ParticipantRecord | null) => {
    if (onDemoActionBlocked) {
      onDemoActionBlocked();
      return;
    }
    setEditorMode(mode);
    setEditingParticipant(participant);
    setName(participant?.name ?? "");
    setPaymentMethod(participant?.paymentMethod ?? "");
    setPaymentAccount(participant?.paymentAccount ?? "");
    setFeedbackError(null);
    setEditorOpen(true);
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sameNameParticipant) return;
    setFeedbackError(null);
    setIsSaving(true);
    try {
      // Edit nama saja: kirim rekening yang tersimpan apa adanya supaya tidak dianggap berubah.
      const nextPaymentMethod = showsPaymentFields
        ? paymentMethod.trim() || null
        : (editingParticipant?.paymentMethod ?? null);
      const nextPaymentAccount = showsPaymentFields
        ? paymentAccount.trim() || null
        : (editingParticipant?.paymentAccount ?? null);
      const result = await upsertParticipantAction({
        roomSlug,
        participantId: editingParticipant?.id,
        actorParticipantId: actorParticipantId ?? undefined,
        name: name.trim(),
        paymentMethod: nextPaymentMethod,
        paymentAccount: nextPaymentAccount,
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

  const creatorName = participants.find(p => p.id === hostParticipantId)?.name ?? "pembuat room";
  const editorTitle =
    editorMode === "add"
      ? "Tambah peserta baru"
      : editorMode === "edit-self"
        ? "Edit nama & rekeningmu"
        : `Edit nama ${editingParticipant?.name ?? "peserta"}`;
  const editorDescription =
    editorMode === "edit-self"
      ? "Info rekening opsional untuk memudahkan teman transfer saat beres-beres"
      : "Rekening diisi sendiri oleh pemiliknya lewat link room";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1A17]">
            Peserta room ({participants.length})
          </h2>
          <p className="mt-0.5 text-xs text-[#8C857A]">
            Rekening diisi sendiri oleh masing-masing peserta
          </p>
        </div>
        {isHost ? (
          <Button type="button" size="sm" variant="outline" onClick={() => openEditor("add", null)}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Tambah
          </Button>
        ) : null}
      </div>

      {!actorParticipantId ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3.5 py-2.5 text-xs text-[#92400E]">
          <span>Pilih namamu dulu untuk mengisi rekening.</span>
          <Button type="button" size="sm" variant="outline" onClick={onRequireIdentity}>
            Pilih nama
          </Button>
        </div>
      ) : isHost && !selfParticipantId ? (
        <div className="rounded-xl border border-[#E7E0D5] bg-[#FAF7F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#5F5A52]">
          Kamu sedang bertindak sebagai peserta lain. Kembali jadi dirimu sendiri untuk mengubah
          rekeningmu.
        </div>
      ) : null}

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
            Ada nama peserta yang sama ({duplicateParticipantNames.join(", ")}).{" "}
            {isHost
              ? "Ganti salah satunya dengan panggilan atau inisial supaya tidak tertukar saat transfer."
              : `Minta ${creatorName} membedakan namanya supaya tidak tertukar saat transfer.`}
          </p>
        </div>
      ) : null}

      <div className="space-y-2.5">
        {participants.length === 1 ? (
          <div className="rounded-xl border border-dashed border-[#E7E0D5] bg-[#FAF7F2] px-4 py-3 text-xs leading-relaxed text-[#5F5A52]">
            Baru kamu di room ini. Bagikan link room biar teman bisa tulis namanya sendiri, atau
            tambahkan manual lewat tombol Tambah
          </div>
        ) : !isHost ? (
          <div className="rounded-xl border border-dashed border-[#E7E0D5] bg-[#FAF7F2] px-4 py-3 text-xs leading-relaxed text-[#5F5A52]">
            Ada teman yang belum masuk? Bagikan link room ke dia, atau minta {creatorName}{" "}
            menambahkan namanya.
          </div>
        ) : null}

        {participants.map((participant) => {
          const paidCount = payerCounts.get(participant.id) ?? 0;
          const isConfirming = confirmDeleteId === participant.id;
          const isDeleting = deletingId === participant.id;
          const hasPaymentInfo = Boolean(participant.paymentMethod || participant.paymentAccount);
          const isSelf = participant.id === selfParticipantId && (isHost || participant.id !== hostParticipantId);
          const isCreator = participant.id === creatorParticipantId;
          const canEditName = isSelf || isHost;
          const canDelete =
            isHost && participants.length > 1 && participant.id !== hostParticipantId;

          return (
            <div key={participant.id} className="rounded-2xl border border-[#E7E0D5] bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <AvatarBadge name={participant.name} color={participant.avatarColor} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#1C1A17]">
                        {participant.name}
                      </p>
                      {isSelf ? <Badge variant="secondary">Kamu</Badge> : null}
                      {isCreator ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#D1FAE5] px-2 py-0.5 text-[10px] font-semibold text-[#065F46]">
                          <Crown className="h-3 w-3" strokeWidth={1.75} />
                          Host
                        </span>
                      ) : null}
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
                    ) : isSelf ? (
                      <button
                        type="button"
                        onClick={() => openEditor("edit-self", participant)}
                        className="mt-1.5 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[#E7E0D5] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#047857] transition-[background-color,border-color] duration-150 ease-out hover:border-[#047857] hover:bg-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        <Wallet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                        Isi bank / no. rekening
                      </button>
                    ) : (
                      <p className="mt-1 text-xs text-[#8C857A]">Belum isi rekening</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {canEditName ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={isSelf ? "Edit nama dan rekeningmu" : `Edit nama ${participant.name}`}
                      onClick={() => openEditor(isSelf ? "edit-self" : "edit-name", participant)}
                    >
                      <Pencil className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                    </Button>
                  ) : null}
                  {canDelete ? (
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

              {canDelete && !isSelf && mergeRevision && !paidCount && !participant.paymentAccount && !participant.paymentMethod && (
                <Button variant="ghost" type="button" size="sm" className="mt-1 min-h-11"
                  onClick={() => setMerge({ source: participant.id, target: "", revision: mergeRevision })}>
                  <UserRoundPlus strokeWidth={1.5} /> Gabungkan peserta
                </Button>
              )}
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

      {merge && <BottomSheet open title="Gabungkan peserta" onClose={() => !isSaving && setMerge(null)}>
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
            <p className="mb-2 text-xs font-medium text-[var(--ink-secondary)]">Pindahkan klaim dari</p>
            {participants.filter(p => p.id === merge.source).map(p => (
              <div key={p.id} className="flex items-center gap-2.5">
                <AvatarBadge name={p.name} color={p.avatarColor} />
                <span className="min-w-0 break-words font-semibold">{p.name}</span>
              </div>
            ))}
            <div className="my-3 flex items-center gap-2 text-[var(--ink-secondary)]">
              <ArrowDown size={16} strokeWidth={1.5} />
              <span className="text-xs font-medium">Ke peserta yang dipertahankan</span>
            </div>
            <select aria-label="Pertahankan peserta" value={merge.target} disabled={isSaving}
              onChange={e => setMerge({ ...merge, target: e.target.value })}
              className="min-h-11 w-full cursor-pointer rounded-[10px] border border-[var(--border-strong)] bg-[var(--card)] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]">
              <option value="">Pilih peserta</option>
              {participants.filter(p => p.id !== merge.source).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-soft)] p-3 text-xs leading-relaxed text-[var(--warning)]">
            <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
            <p>Porsi menu yang sama akan dijumlahkan. Nama lama akan dihapus permanen.</p>
          </div>
          {merge.revision !== mergeRevision && <p role="alert" className="text-sm text-[var(--owe)]">Room berubah. Buka ulang daftar peserta.</p>}
          <div className="flex gap-2">
            <Button className="flex-1" variant="outline" disabled={isSaving} onClick={() => setMerge(null)}>Batal</Button>
            <Button className="flex-[2]" disabled={!merge.target || isSaving || merge.revision !== mergeRevision}
              onClick={handleMerge}>{isSaving ? "Menggabungkan…" : "Gabungkan peserta"}</Button>
          </div>
        </div>
      </BottomSheet>}
      <BottomSheet
        open={editorOpen}
        onClose={() => !isSaving && setEditorOpen(false)}
        title={editorTitle}
        description={editorDescription}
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

          {sameNameParticipant ? (
            <div className="rounded-xl border border-[#FCD34D] bg-[#FEF3C7] p-3 text-xs leading-relaxed text-[#92400E]">
              Nama &ldquo;{sameNameParticipant.name}&rdquo; sudah ada di room. Tambahkan inisial atau
              panggilan supaya berbeda, misalnya &ldquo;{sameNameParticipant.name} S&rdquo;.
            </div>
          ) : null}

          {showsPaymentFields ? (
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
          ) : (
            <p className="rounded-xl bg-[#FAF7F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#5F5A52]">
              Rekening {editorMode === "add" ? "teman ini" : (editingParticipant?.name ?? "peserta")}{" "}
              diisi sendiri olehnya setelah masuk lewat link room.
            </p>
          )}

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
            <Button
              type="submit"
              className="flex-1"
              disabled={isSaving || name.trim().length === 0 || sameNameParticipant !== null}
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  Menyimpan...
                </>
              ) : (
                "Simpan"
              )}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
