import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { buttonVariants } from "@/components/ui/button";

export function RoomUnavailable({ removed = false }: { removed?: boolean }) {
  if (!removed) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[var(--background)] px-6 py-8">
        <section className="w-full max-w-sm space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
          <BrandLogo size="sm" />
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-semibold">Room tidak ditemukan</h1>
            <p className="text-sm leading-6 text-[var(--ink-secondary)]">
              Cek lagi tautannya atau minta tautan baru ke pembuat room.
            </p>
          </div>
          <Link href="/" className={buttonVariants({ variant: "outline", size: "lg", className: "w-full" })}>
            Ke beranda
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[var(--background)] px-6 py-8">
      <section aria-labelledby="room-removed-title" className="receipt-serrated w-full max-w-sm">
        <div className="space-y-6 rounded-t-2xl border border-b-0 border-[var(--border)] bg-[var(--card)] p-6">
          <BrandLogo size="sm" />
          <div className="space-y-2 border-t border-dashed border-[var(--border-strong)] pt-5">
            <h1 id="room-removed-title" className="font-display text-2xl leading-tight font-semibold">
              Room sudah dihapus oleh sistem
            </h1>
            <p className="text-sm leading-6 text-[var(--ink-secondary)]">
              Room tanpa struk ini sudah 24 jam tidak aktif.
            </p>
          </div>
          <Link href="/#buat-room" className={buttonVariants({ size: "lg", className: "w-full" })}>
            Buat room baru
            <ArrowRight aria-hidden="true" strokeWidth={1.5} />
          </Link>
        </div>
      </section>
    </main>
  );
}
