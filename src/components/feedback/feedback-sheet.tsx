"use client";

import * as React from "react";
import { ArrowLeft, Bug, ChevronRight, Lightbulb, MessageCircle, MessageSquarePlus, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BottomSheet } from "@/components/ui/sheet";
import { compressReceiptImage } from "@/lib/utils/compress-image";
import { kinds, MAX_ATTACHMENT, safeCode, topics, type ReportInput } from "@/lib/validators/feedback";

const options = [
  { key: "bug", Icon: Bug, hint: "Ada yang tidak berjalan semestinya" },
  { key: "idea", Icon: Lightbulb, hint: "Ada fitur yang kamu butuhkan" },
  { key: "suggestion", Icon: MessageCircle, hint: "Ceritakan pengalamanmu" },
] as const;

export const fieldClass = "mt-2 block min-h-11 w-full min-w-0 rounded-[10px] border border-[var(--border-strong)] bg-white px-3 py-2 text-base font-normal focus-visible:outline-2 focus-visible:outline-[var(--primary)] sm:text-sm";

type Props = { context: ReportInput["context"]; code?: string | null };

export function FeedbackButton({ context, code }: Props) {
  const [open, setOpen] = React.useState(false);
  const home = context === "home";
  const ocr = context === "scan" || context === "review";
  return (
    <>
      <Button type="button" variant="ghost" size={home ? "default" : "sm"}
        className={home ? "-mr-3 px-3" : "mx-auto flex"} onClick={() => setOpen(true)}>
        <MessageSquarePlus aria-hidden strokeWidth={1.7} />
        {home ? "Masukan" : ocr ? "Laporkan hasil scan" : "Kirim masukan"}
      </Button>
      {open && <FeedbackSheet context={context} code={code} close={() => setOpen(false)} />}
    </>
  );
}

function FeedbackSheet({ context, code, close }: Props & { close: () => void }) {
  const ocr = context === "scan" || context === "review";
  const [kind, setKind] = React.useState<ReportInput["kind"] | null>(ocr ? "bug" : null);
  const [image, setImage] = React.useState<File | null>(null);
  const [message, setMessage] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [topic, setTopic] = React.useState(ocr ? "ocr" : context === "room" ? "room" : "");
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState("");
  const fileInput = React.useRef<HTMLInputElement>(null);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (busy || !kind) return;
    if (Array.from(message.trim()).length < 10) return setError("Tulis minimal 10 karakter.");
    if (/\/room\/[a-z0-9-]+/i.test(message)) return setError("Hapus link Room agar tetap privat.");
    setBusy(true);
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      data.set("context", context);
      data.set("kind", kind);
      const errorCode = safeCode(code);
      if (errorCode) data.set("error_code", errorCode);
      if (image) {
        const compressed = await compressReceiptImage(image);
        if (compressed.size > MAX_ATTACHMENT) return setError("Gambar masih di atas 1 MB. Coba potong dulu.");
        data.set("image", compressed, "lampiran.jpg");
      }
      const res = await fetch("/api/feedback", { method: "POST", body: data, referrerPolicy: "no-referrer" });
      const result = await res.json();
      if (!res.ok || !result.ok) return setError(result.error || "Masukan belum terkirim.");
      setSent(true);
    } catch {
      setError("Masukan belum terkirim. Periksa koneksi dan coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open onClose={close} dismissible={!busy} containFocus
      title={sent ? "Masukan terkirim" : kind ? kinds[kind] : "Masukan untuk Patungan+"}>
      {sent ? (
        <div className="text-center" role="status">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logomark.png" alt="" className="mx-auto size-20" />
          <p className="font-display text-xl font-bold">Makasih sudah cerita</p>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">Masukanmu sudah masuk ke tim Patungan+.</p>
          <Button className="mt-5 w-full" type="button" onClick={close}>Beres</Button>
        </div>
      ) : !kind ? (
        <div className="divide-y divide-[var(--border)]">
          {options.map(({ key, Icon, hint }) => (
            <button key={key} type="button" onClick={() => { setKind(key); setError(""); }}
              className="flex w-full items-center gap-3 py-4 text-left transition-colors hover:bg-[var(--primary-tint)] focus-visible:outline-[var(--primary)]">
              <Icon size={20} strokeWidth={1.7} aria-hidden className="shrink-0 text-[var(--primary)]" />
              <span className="flex-1 text-sm font-semibold">{kinds[key]}
                <span className="mt-1 block text-xs font-normal text-[var(--ink-secondary)]">{hint}</span>
              </span>
              <ChevronRight size={16} aria-hidden />
            </button>
          ))}
        </div>
      ) : (
        <form onSubmit={send} className="space-y-3 text-sm font-medium [&_input]:scroll-mb-24 [&_textarea]:scroll-mb-24" aria-busy={busy}>
          <input name="website" hidden tabIndex={-1} autoComplete="off" />
          <label className="block">Bagian mana?
            <select name="topic" required value={topic} disabled={busy}
              onChange={event => setTopic(event.target.value)} className={fieldClass}>
              <option value="" disabled>Pilih topik</option>
              {Object.entries(topics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="block">{kind === "bug" ? "Apa yang terjadi?" : "Ceritakan idemu"}
            <textarea name="message" value={message} onChange={event => setMessage(event.target.value)}
              disabled={busy} required minLength={10} maxLength={1000} rows={3} className={fieldClass}
              placeholder={ocr ? "Misalnya, harga paket terbaca dua kali" : "Tulis minimal 10 karakter"} />
            <span className="mt-1 block text-right text-xs font-normal text-[var(--ink-secondary)] tabular-nums">{message.length}/1000</span>
          </label>
          <div>
            <input type="file" hidden disabled={busy} accept="image/jpeg,image/png,image/webp" ref={fileInput}
              onChange={event => { setImage(event.target.files?.[0] ?? null); event.target.value = ""; setError(""); }} />
            <Button type="button" variant="outline" className="w-full" disabled={busy}
              onClick={() => image ? setImage(null) : fileInput.current?.click()}>
              {image ? <><X /> Hapus gambar</> : <><Paperclip /> Lampirkan gambar (opsional)</>}
            </Button>
            <p className="mt-2 text-xs leading-relaxed font-normal text-[var(--ink-secondary)]">
              {image && <span className="block break-all font-medium">{image.name}</span>}
              Tutupi data pribadi. Jangan sertakan rekening atau link Room. Gambar disimpan 30 hari.
            </p>
          </div>
          <label className="block">Email untuk dihubungi (opsional)
            <Input className="mt-2 font-normal" name="email" type="email" autoComplete="email" maxLength={254}
              disabled={busy} value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          <p className="receipt-divider pt-3 text-xs leading-relaxed font-normal text-[var(--ink-secondary)]">
            Laporan disimpan 180 hari, termasuk jenis perangkat, browser, versi web dan kode kendala jika ada.
            {ocr && " Foto struk tidak dikirim otomatis."}
          </p>
          <div className="sticky -bottom-[calc(1.5rem+env(safe-area-inset-bottom))] -mx-5 -mb-[calc(1.5rem+env(safe-area-inset-bottom))] border-t border-[var(--border)] bg-white px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {error && <p role="alert" className="mb-2 text-sm text-[var(--owe)]">{error}</p>}
            <div className="flex gap-2">
              {!ocr && <Button type="button" variant="ghost" disabled={busy} onClick={() => setKind(null)}><ArrowLeft /> Kembali</Button>}
              <Button className="flex-1" disabled={busy} type="submit">{busy ? "Mengirim…" : kind === "bug" ? "Kirim laporan" : "Kirim masukan"}</Button>
            </div>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
