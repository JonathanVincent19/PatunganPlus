"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronUp, Loader2, Plus, Trash2, Wallet } from "lucide-react";
import { createRoomAction } from "@/actions/room";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface DraftParticipant {
  localId: string;
  name: string;
  paymentMethod: string;
  paymentAccount: string;
  showPayment: boolean;
}

function createDraftParticipant(seed: number): DraftParticipant {
  return {
    localId: `p-${seed}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    paymentMethod: "",
    paymentAccount: "",
    showPayment: false,
  };
}

interface CreateRoomFormProps {
  inSheet?: boolean;
}

export function CreateRoomForm({ inSheet = false }: CreateRoomFormProps) {
  const router = useRouter();
  const [title, setTitle] = React.useState("");
  const [participants, setParticipants] = React.useState<DraftParticipant[]>(() => [
    createDraftParticipant(1),
    createDraftParticipant(2),
  ]);
  const [isPending, setIsPending] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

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

  const handleAddParticipant = () => {
    setParticipants((prev) => [...prev, createDraftParticipant(prev.length + 1)]);
  };

  const handleRemoveParticipant = (localId: string) => {
    if (participants.length <= 2) return;
    setParticipants((prev) => prev.filter((p) => p.localId !== localId));
  };

  const handleUpdateParticipant = (
    localId: string,
    patch: Partial<Omit<DraftParticipant, "localId">>,
  ) => {
    setParticipants((prev) =>
      prev.map((p) => (p.localId === localId ? { ...p, ...patch } : p)),
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const cleanedTitle = title.trim();
    const filledParticipants = participants
      .map((p) => ({
        name: p.name.trim(),
        paymentMethod: p.paymentMethod.trim() || undefined,
        paymentAccount: p.paymentAccount.trim() || undefined,
      }))
      .filter((p) => p.name.length > 0);

    if (!cleanedTitle) {
      setErrorMessage("Masukkan judul room terlebih dahulu (mis. Bukber Tim Produk).");
      return;
    }

    if (filledParticipants.length < 2) {
      setErrorMessage("Masukkan minimal 2 nama peserta untuk mulai patungan.");
      return;
    }

    setIsPending(true);
    try {
      const result = await createRoomAction({
        title: cleanedTitle,
        participants: filledParticipants,
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        setIsPending(false);
        return;
      }

      router.push(`/room/${result.data.slug}`);
    } catch {
      setErrorMessage("Gagal terhubung ke server. Periksa koneksi internetmu lalu coba lagi.");
      setIsPending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="room-title">Judul room</Label>
        <Input
          id="room-title"
          placeholder="Contoh: Bukber Tim Produk"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          required
          disabled={isPending}
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Label>Daftar peserta ({participants.length})</Label>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Minimal 2 orang. Rekening/e-wallet opsional.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddParticipant}
            disabled={isPending || participants.length >= 50}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Tambah
          </Button>
        </div>

        <div className="space-y-2.5">
          {participants.map((participant, index) => (
            <div
              key={participant.localId}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3"
            >
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Nama peserta ${index + 1}`}
                  placeholder={`Peserta ${index + 1}`}
                  value={participant.name}
                  onChange={(e) =>
                    handleUpdateParticipant(participant.localId, { name: e.target.value })
                  }
                  maxLength={40}
                  required={index < 2}
                  disabled={isPending}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Atur rekening pembayaran"
                  onClick={() =>
                    handleUpdateParticipant(participant.localId, {
                      showPayment: !participant.showPayment,
                    })
                  }
                  disabled={isPending}
                  title="Info rekening / e-wallet"
                >
                  {participant.showPayment ? (
                    <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
                  ) : (
                    <Wallet className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  )}
                </Button>
                {participants.length > 2 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Hapus peserta ${index + 1}`}
                    onClick={() => handleRemoveParticipant(participant.localId)}
                    disabled={isPending}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--owe)]" strokeWidth={1.5} />
                  </Button>
                ) : null}
              </div>

              {participant.showPayment ? (
                <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-2.5 sm:grid-cols-2">
                  <Input
                    aria-label={`Bank atau e-wallet peserta ${index + 1}`}
                    placeholder="Bank / E-Wallet (BCA, GoPay)"
                    value={participant.paymentMethod}
                    onChange={(e) =>
                      handleUpdateParticipant(participant.localId, {
                        paymentMethod: e.target.value,
                      })
                    }
                    maxLength={30}
                    disabled={isPending}
                  />
                  <Input
                    aria-label={`Nomor rekening peserta ${index + 1}`}
                    placeholder="No. Rekening / HP"
                    value={participant.paymentAccount}
                    onChange={(e) =>
                      handleUpdateParticipant(participant.localId, {
                        paymentAccount: e.target.value,
                      })
                    }
                    maxLength={60}
                    disabled={isPending}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handleAddParticipant}
          disabled={isPending || participants.length >= 50}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-[var(--border-strong)] text-xs font-medium text-[var(--ink-secondary)] transition-[border-color,color,background-color] duration-150 ease-out hover:border-[var(--primary)] hover:bg-[var(--accent)] hover:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Tambah peserta lainnya
        </button>

        {duplicateParticipantNames.length > 0 ? (
          <div className="flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3.5 py-2.5 text-xs text-[#92400E]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.5} />
            <p className="leading-relaxed">
              Ada nama peserta yang sama persis ({duplicateParticipantNames.join(", ")}). Tambahkan
              panggilan atau inisial supaya tidak tertukar saat transfer.
            </p>
          </div>
        ) : null}
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-[10px] border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
        >
          {errorMessage}
        </div>
      ) : null}

      <div
        className={
          inSheet
            ? "pt-2"
            : "sticky bottom-0 -mx-4 border-t border-[var(--border)] bg-[var(--card)] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        }
      >
        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              Membuat room...
            </>
          ) : (
            "Buat room & bagikan link"
          )}
        </Button>
      </div>
    </form>
  );
}
