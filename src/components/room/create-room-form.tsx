"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronUp, Loader2, Plus, Trash2, Wallet } from "lucide-react";
import { createRoomAction } from "@/actions/room";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listDuplicateParticipantNames } from "@/lib/formatters/participant-name";
import { saveRoomHost, saveRoomIdentity } from "@/lib/utils/room-identity";
import { MAX_PARTICIPANTS_PER_ROOM } from "@/lib/validators/limits";

interface DraftParticipant {
  localId: string;
  name: string;
  paymentMethod: string;
  paymentAccount: string;
  showPayment: boolean;
}

interface DraftFriend {
  localId: string;
  name: string;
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
  const [creator, setCreator] = React.useState<DraftParticipant>(() => createDraftParticipant(1));
  const [extraFriends, setExtraFriends] = React.useState<DraftFriend[]>([]);
  const friendSeedRef = React.useRef(2);
  const [isPending, setIsPending] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const duplicateParticipantNames = React.useMemo(
    () => listDuplicateParticipantNames([creator.name, ...extraFriends.map((f) => f.name)]),
    [creator.name, extraFriends],
  );

  const handleUpdateCreator = (patch: Partial<Omit<DraftParticipant, "localId">>) => {
    setCreator((prev) => ({ ...prev, ...patch }));
  };

  const handleAddFriend = () => {
    if (1 + extraFriends.length >= MAX_PARTICIPANTS_PER_ROOM) return;
    const seed = friendSeedRef.current;
    friendSeedRef.current += 1;
    setExtraFriends((prev) => [
      ...prev,
      { localId: `f-${seed}-${Math.random().toString(36).slice(2, 7)}`, name: "" },
    ]);
  };

  const handleRemoveFriend = (localId: string) => {
    setExtraFriends((prev) => prev.filter((p) => p.localId !== localId));
  };

  const handleUpdateFriend = (localId: string, patch: Partial<Omit<DraftFriend, "localId">>) => {
    setExtraFriends((prev) =>
      prev.map((p) => (p.localId === localId ? { ...p, ...patch } : p)),
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const cleanedTitle = title.trim();
    const cleanedCreatorName = creator.name.trim();

    if (!cleanedTitle) {
      setErrorMessage("Masukkan judul room terlebih dahulu (mis. Bukber Tim Produk)");
      return;
    }

    if (!cleanedCreatorName) {
      setErrorMessage("Masukkan namamu terlebih dahulu");
      return;
    }

    if (duplicateParticipantNames.length > 0) {
      setErrorMessage(
        `Ada nama yang sama (${duplicateParticipantNames.join(", ")}). Tambahkan inisial atau panggilan supaya berbeda.`,
      );
      return;
    }

    // Hanya rekening pembuat room yang dikirim. Rekening teman diisi sendiri olehnya.
    const participantsPayload = [
      {
        name: cleanedCreatorName,
        paymentMethod: creator.paymentMethod.trim() || undefined,
        paymentAccount: creator.paymentAccount.trim() || undefined,
      },
      ...extraFriends
        .filter((f) => f.name.trim().length > 0)
        .map((f) => ({ name: f.name.trim() })),
    ];

    setIsPending(true);
    try {
      const result = await createRoomAction({
        title: cleanedTitle,
        participants: participantsPayload,
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        setIsPending(false);
        return;
      }

      saveRoomIdentity(result.data.slug, result.data.creatorParticipantId);
      saveRoomHost(result.data.slug, result.data.creatorParticipantId);
      router.push(`/room/${result.data.slug}`);
    } catch {
      setErrorMessage("Gagal terhubung ke server. Periksa koneksi internetmu lalu coba lagi.");
      setIsPending(false);
    }
  };

  const totalCount = 1 + extraFriends.length;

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

      <div className="space-y-2">
        <Label htmlFor="creator-name">Namamu</Label>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3">
          <div className="flex items-center gap-2">
            <Input
              id="creator-name"
              placeholder="Contoh: Jojo"
              autoComplete="name"
              value={creator.name}
              onChange={(e) => handleUpdateCreator({ name: e.target.value })}
              maxLength={40}
              required
              disabled={isPending}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Atur rekening pembayaran"
              aria-expanded={creator.showPayment}
              onClick={() => handleUpdateCreator({ showPayment: !creator.showPayment })}
              disabled={isPending}
              title="Info rekening / e-wallet"
            >
              {creator.showPayment ? (
                <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Wallet className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              )}
            </Button>
          </div>

          {creator.showPayment ? (
            <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-2.5 sm:grid-cols-2">
              <Input
                aria-label="Bank atau e-wallet kamu"
                placeholder="Bank / E-Wallet (BCA, GoPay)"
                value={creator.paymentMethod}
                onChange={(e) => handleUpdateCreator({ paymentMethod: e.target.value })}
                maxLength={30}
                disabled={isPending}
              />
              <Input
                aria-label="Nomor rekening kamu"
                placeholder="No. Rekening / HP"
                value={creator.paymentAccount}
                onChange={(e) => handleUpdateCreator({ paymentAccount: e.target.value })}
                maxLength={60}
                disabled={isPending}
              />
            </div>
          ) : null}
        </div>
        <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
          Teman lain tinggal tulis namanya sendiri saat buka link room
        </p>
      </div>

      <div className="receipt-divider" />

      <div className="space-y-3">
        {extraFriends.length > 0 ? (
          <>
            <Label>Teman yang ditambahkan ({extraFriends.length})</Label>
            <p className="-mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
              Rekening teman diisi sendiri olehnya setelah masuk lewat link room
            </p>
            <div className="space-y-2.5">
              {extraFriends.map((friend, index) => (
                <div
                  key={friend.localId}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label={`Nama teman ${index + 1}`}
                      placeholder={`Nama teman ${index + 1}`}
                      value={friend.name}
                      onChange={(e) =>
                        handleUpdateFriend(friend.localId, { name: e.target.value })
                      }
                      maxLength={40}
                      disabled={isPending}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Hapus teman ${index + 1}`}
                      onClick={() => handleRemoveFriend(friend.localId)}
                      disabled={isPending}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--owe)]" strokeWidth={1.5} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}

        <button
          type="button"
          onClick={handleAddFriend}
          disabled={isPending || totalCount >= MAX_PARTICIPANTS_PER_ROOM}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--ink-secondary)] transition-[border-color,color,background-color] duration-150 ease-out hover:border-[var(--primary)] hover:bg-[var(--accent)] hover:text-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          {extraFriends.length === 0 ? "Tambah nama teman sekarang (opsional)" : "Tambah teman lain"}
        </button>

        {duplicateParticipantNames.length > 0 ? (
          <div className="flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3.5 py-2.5 text-xs text-[#92400E]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.5} />
            <p className="leading-relaxed">
              Ada nama yang sama ({duplicateParticipantNames.join(", ")}). Tambahkan panggilan atau
              inisial supaya tidak tertukar saat transfer.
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
