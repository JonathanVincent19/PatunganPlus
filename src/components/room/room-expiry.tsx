"use client";

import { useState } from "react";
import { extendRoomAction } from "@/actions/retention";
import { Button } from "@/components/ui/button";

const formatDeadline = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

export function RoomExpiry({ slug, expiresAt }: { slug: string; expiresAt: string }) {
  const [pending, setPending] = useState(false);
  const [extendedUntil, setExtendedUntil] = useState(0);
  const [message, setMessage] = useState("");
  const deadline = Math.max(Date.parse(expiresAt), extendedUntil);

  async function extend() {
    setPending(true);
    setMessage("");
    try {
      const result = await extendRoomAction(slug);
      if (result.ok) {
        setExtendedUntil(Date.parse(result.data));
        setMessage(Date.parse(result.data) > deadline
          ? "Masa berlaku Room sudah diperbarui."
          : "Masa berlaku masih mengikuti tenggat yang lebih panjang.");
      } else {
        setMessage(result.error);
      }
    } catch {
      setMessage("Periksa koneksi dan coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p>Room dan foto bisa dihapus mulai</p>
          <time className="font-semibold tabular-nums" dateTime={new Date(deadline).toISOString()}>
            {formatDeadline.format(deadline)} WIB
          </time>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={extend}>
          {pending ? "Memperpanjang…" : "Perpanjang Room"}
        </Button>
      </div>
      <p role="status">{message}</p>
    </div>
  );
}
