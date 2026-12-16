import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { buttonVariants } from "@/components/ui/button";
import { BRAND_CONFIG } from "@/config/brand";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Cara Split Bill dan Patungan Tanpa Ribet",
  description:
    "Panduan split bill dan patungan makan bareng: foto struk, kirim satu link ke grup, tiap orang tap pesanannya. Pajak, service charge, dan diskon terbagi adil.",
  alternates: { canonical: "/cara-split-bill" },
};

const STEPS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Bikin room",
    body: "Isi nama acara dan daftar peserta, tanpa login. Info rekening atau e-wallet boleh diisi supaya teman tahu ke mana harus transfer.",
  },
  {
    title: "Foto struknya",
    body: "AI membaca item, harga, pajak, service charge, dan diskon dari foto struk. Hasilnya kamu cek dulu sebelum disimpan. Kalau tidak ada struk, ketik manual saja.",
  },
  {
    title: "Kirim link ke grup",
    body: "Salin satu link dan tempel di grup WhatsApp. Teman membukanya di browser HP, memilih namanya, lalu tap menu yang dia pesan.",
  },
  {
    title: "Salin ringkasan",
    body: "Tagihan tiap orang dan siapa transfer ke siapa muncul otomatis. Salin ke WhatsApp, lalu tandai yang sudah bayar.",
  },
];

const AUTO_CALCULATED: readonly string[] = [
  "Pajak (PB1/PPN) dan service charge dibagi sesuai nilai pesanan tiap orang.",
  "Diskon dan voucher ikut mengurangi tagihan tiap orang secara proporsional.",
  "Menu yang dimakan berdua atau lebih terbagi sesuai jumlah porsi masing-masing.",
  "Pembulatan kasir dan sisa Rupiah dibagi adil, tanpa selisih Rp 1 yang bikin ribut.",
  "Menu yang belum dipilih siapa pun ditandai, jadi tidak ada yang terlewat.",
];

const FAQ: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: "Perlu daftar atau install aplikasi?",
    answer: `Tidak. ${BRAND_CONFIG.name} jalan di browser HP dan tanpa login. Teman cukup membuka link dari grup, memilih namanya, lalu tap pesanannya.`,
  },
  {
    question: "Bagaimana kalau satu menu dimakan berdua?",
    answer:
      "Tap menu yang sama, biayanya terbagi sesuai porsi masing-masing. Kalau ada 3 es teh dan satu orang minum 2, atur porsinya dengan tombol − dan +.",
  },
  {
    question: "Pajak dan service charge dibagi bagaimana?",
    answer:
      "Secara proporsional dengan nilai pesanan tiap orang. Yang pesanannya lebih mahal menanggung pajak dan service lebih besar, sama seperti hitungan di struk aslinya.",
  },
  {
    question: "Bisa dipakai tanpa foto struk?",
    answer:
      "Bisa. Pilih ketik manual, isi item dan harganya, lalu bagikan link seperti biasa.",
  },
  {
    question: "Apakah hasil baca struk selalu benar?",
    answer:
      "AI bisa salah baca, jadi hasilnya selalu tampil di formulir yang bisa kamu edit sebelum disimpan. Kalau jumlah item tidak cocok dengan subtotal atau total di struk, kamu diberi peringatan beserta selisihnya.",
  },
  {
    question: "Bagaimana cara menagih teman lewat WhatsApp?",
    answer:
      "Buka tab Ringkasan lalu tekan Salin untuk WhatsApp. Teksnya berisi siapa transfer ke siapa, nominalnya, rekening tujuan kalau diisi, dan link room.",
  },
  {
    question: "Bagaimana kalau ada beberapa struk dengan pembayar berbeda?",
    answer:
      "Tambahkan semua struk di room yang sama dan pilih siapa yang membayar tiap struk. Di Ringkasan, utang antar orang disederhanakan jadi transfer sesedikit mungkin, jadi tidak saling transfer bolak-balik.",
  },
  {
    question: "Siapa saja yang bisa membuka room?",
    answer:
      "Siapa pun yang punya link-nya. Link room sulit ditebak dan tidak ditampilkan di Google, jadi bagikan hanya ke orang yang ikut patungan.",
  },
];

const ctaClassName = "h-13 w-full rounded-xl text-base font-semibold";

export default function CaraSplitBillPage() {
  return (
    <main className="px-5 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/"
          aria-label={`${BRAND_CONFIG.name}, ke beranda`}
          className="inline-flex min-h-11 items-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <BrandLogo size="sm" />
        </Link>
        <Link
          href="/demo"
          className="inline-flex min-h-11 items-center rounded-[10px] px-3 text-sm font-medium text-[var(--foreground)] transition-[background-color] duration-150 ease-out hover:bg-[var(--surface-inset)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          Lihat contoh
        </Link>
      </header>

      <div className="pt-8">
        <h1 className="font-display text-[30px] leading-[1.12] font-bold tracking-tight text-[var(--foreground)] sm:text-[34px]">
          Cara split bill dan patungan tanpa ribet.
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-secondary)]">
          Biasanya satu orang menalangi di kasir, lalu sibuk menghitung pajak, service charge, dan
          pesanan masing-masing di grup. Dengan {BRAND_CONFIG.name}, semua orang menghitung
          pesanannya sendiri dari satu link.
        </p>
      </div>

      <section aria-labelledby="langkah" className="mt-9">
        <h2
          id="langkah"
          className="font-display text-xl font-bold tracking-tight text-[var(--foreground)]"
        >
          Empat langkah, satu link
        </h2>
        <div className="receipt-serrated mt-4 drop-shadow-[0_10px_24px_rgba(30,37,34,0.06)]">
          <ol className="rounded-t-2xl border-x border-t border-[var(--border)] bg-[var(--card)] px-4 pt-1 pb-2">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className={cn("flex gap-3 py-4", index > 0 && "receipt-divider")}
              >
                <span
                  aria-hidden="true"
                  className="font-mono-num mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-sm font-semibold text-[var(--primary-hover)]"
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-[var(--foreground)]">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="otomatis" className="mt-10">
        <h2
          id="otomatis"
          className="font-display text-xl font-bold tracking-tight text-[var(--foreground)]"
        >
          Yang dihitung otomatis
        </h2>
        <ul className="mt-4 space-y-3">
          {AUTO_CALCULATED.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--ink-secondary)]"
                strokeWidth={1.5}
              />
              <span className="text-sm leading-relaxed text-[var(--foreground)]">{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="faq" className="mt-10">
        <h2
          id="faq"
          className="font-display text-xl font-bold tracking-tight text-[var(--foreground)]"
        >
          Pertanyaan yang sering muncul
        </h2>
        <div className="mt-2 border-t border-[var(--border)]">
          {FAQ.map((item) => (
            <details key={item.question} className="group border-b border-[var(--border)]">
              <summary className="-mx-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-[10px] px-2 py-3 text-left text-[15px] font-semibold text-[var(--foreground)] transition-[background-color] duration-150 ease-out hover:bg-[var(--surface-inset)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-[18px] w-[18px] shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
                  strokeWidth={1.5}
                />
              </summary>
              <p className="pb-4 text-sm leading-relaxed text-[var(--ink-secondary)]">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="mulai" className="mt-10 space-y-4">
        <div className="space-y-2">
          <h2
            id="mulai"
            className="font-display text-xl font-bold tracking-tight text-[var(--foreground)]"
          >
            Coba di struk berikutnya
          </h2>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Tanpa login. Satu link cukup untuk seluruh grup.
          </p>
        </div>
        <div className="space-y-3">
          <Link href="/" className={cn(buttonVariants({ size: "lg" }), ctaClassName)}>
            Bikin room
          </Link>
          <Link
            href="/demo"
            className={cn(
              buttonVariants({ size: "lg", variant: "outline" }),
              ctaClassName,
              "bg-[var(--card)]",
            )}
          >
            Lihat contoh room
          </Link>
        </div>
      </section>
    </main>
  );
}
