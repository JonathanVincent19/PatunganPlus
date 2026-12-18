"use client";

import { useEffect, useState } from "react";
import { extendRoomAction } from "@/actions/retention";
import { Button } from "@/components/ui/button";

const formatDeadline = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

const HOUR_MS = 60 * 60 * 1_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

export function RoomExpiry({ slug, expiresAt, everHadBill, onExtended }: {
  slug: string;
  expiresAt: string;
  everHadBill: boolean;
  onExtended: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [extendedUntil, setExtendedUntil] = useState(0);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const deadline = Math.max(Date.parse(expiresAt), extendedUntil);
  const warningStartsAt = deadline - (everHadBill ? 24 : 6) * HOUR_MS;

  useEffect(() => {
    let timer: number | undefined;
    function updateClock() {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      const wait = warningStartsAt - current;
      if (wait > 0) timer = window.setTimeout(updateClock, Math.min(wait, MAX_TIMEOUT_MS));
    }
    updateClock();
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, [warningStartsAt]);

  async function extend() {
    setPending(true);
    setMessage("");
    try {
      const result = await extendRoomAction(slug);
      if (result.ok) {
        setExtendedUntil(Date.parse(result.data));
        setNow(Date.now());
        onExtended();
      } else {
        setMessage(result.error);
      }
    } catch {
      setMessage("Periksa koneksi dan coba lagi.");
    } finally {
      setPending(false);
    }
  }

  if (now === null || !Number.isFinite(deadline) || now < warningStartsAt) return null;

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
      <p role="status" className={message ? "mt-2 text-xs text-[var(--ink-secondary)]" : "sr-only"}>
        {message}
      </p>
    </div>
  );
}
