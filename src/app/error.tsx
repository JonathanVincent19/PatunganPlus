"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#FAF7F2] px-6 text-center">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-[#E7E0D5] bg-white p-6">
        <div className="flex justify-center">
          <BrandLogo size="sm" />
        </div>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E7E0D5] bg-[#F2EEE6] text-[#5F5A52]">
          <AlertTriangle className="h-6 w-6" strokeWidth={1.5} />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-lg font-bold text-[#1C1A17]">
            Ada kendala sementara.
          </h1>
          <p className="text-xs leading-relaxed text-[#5F5A52]">
            Halaman gagal dimuat. Coba muat ulang sebentar lagi.
          </p>
        </div>

        <div className="space-y-2">
          <Button type="button" size="lg" className="w-full" onClick={reset}>
            <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
            Coba lagi
          </Button>
          <Link href="/" className="block">
            <Button type="button" variant="outline" size="lg" className="w-full">
              Ke beranda
            </Button>
          </Link>
        </div>
      </div>
    </main>
  );
}
