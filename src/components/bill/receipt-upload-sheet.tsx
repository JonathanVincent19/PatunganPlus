"use client";

import { FeedbackButton } from "@/components/feedback/feedback-sheet";

import * as React from "react";
import { AlertTriangle, Camera, ImagePlus, Layers, PenLine, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { compressReceiptImage, stackReceiptPhotos } from "@/lib/utils/compress-image";
import {
  MAX_RECEIPT_BYTES,
  type OcrDraftBill,
  type OcrSuccessPayload,
  type OcrValidationSummary,
} from "@/lib/validators/ocr";

export interface OcrReadyPayload {
  draft: OcrDraftBill;
  validation: OcrValidationSummary;
  receiptFile: File;
}

interface ReceiptUploadSheetProps {
  roomSlug: string;
  onOcrReady: (payload: OcrReadyPayload) => void;
  onChooseManual: () => void;
  onCancel: () => void;
}

type UploadStage = "idle" | "compressing" | "scanning" | "error";

const FRIENDLY_OCR_ERROR =
  "Struknya kurang jelas kebaca. Coba foto ulang di tempat yang lebih terang, atau ketik itemnya manual.";

function getScanningCopy(elapsedMs: number): { label: string; progressPercent: number } {
  if (elapsedMs < 1800) {
    return { label: "Lagi baca struknya...", progressPercent: 32 };
  }
  if (elapsedMs < 3600) {
    return { label: "Ngecek pajak sama service...", progressPercent: 64 };
  }
  if (elapsedMs < 8000) {
    return { label: "Nyocokin total sama struk...", progressPercent: 86 };
  }
  return { label: "Struknya panjang juga. Sebentar lagi.", progressPercent: 94 };
}

export function ReceiptUploadSheet({
  roomSlug,
  onOcrReady,
  onChooseManual,
  onCancel,
}: ReceiptUploadSheetProps) {
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const galleryInputRef = React.useRef<HTMLInputElement>(null);

  const pendingScan = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => pendingScan.current?.abort(), []);

  const [stage, setStage] = React.useState<UploadStage>("idle");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [scanningElapsedMs, setScanningElapsedMs] = React.useState(0);

  React.useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  React.useEffect(() => {
    if (stage !== "scanning") {
      setScanningElapsedMs(0);
      return;
    }

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setScanningElapsedMs(Date.now() - startedAt);
    }, 450);

    return () => window.clearInterval(timer);
  }, [stage]);

  const processSelectedFile = async (files: File[]) => {
    const rawFile = files[0];
    if (!rawFile) return;
    if (files.length > 4) {
      setStage("error");
      setErrorMessage("Pilih maksimal 4 foto dari satu struk.");
      return;
    }
    setErrorMessage(null);
    setErrorCode(null);
    pendingScan.current?.abort();
    const scan = new AbortController();
    pendingScan.current = scan;
    setStage("compressing");

    const localPreview = URL.createObjectURL(rawFile);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return localPreview;
    });

    try {
      const pages = [];
      for (const file of files) pages.push(await compressReceiptImage(file));
      const compressed = await stackReceiptPhotos(pages);
      if (compressed.size > MAX_RECEIPT_BYTES || pages.reduce((n, page) => n + page.size, 0) > MAX_RECEIPT_BYTES) {
        setStage("error");
        setErrorMessage(
          "Ukuran fotonya masih di atas 4 MB setelah dikompres. Coba foto ulang lebih dekat, atau ketik itemnya manual.",
        );
        return;
      }

      if (scan.signal.aborted) return;
      setStage("scanning");
      const formData = new FormData();
      formData.append("roomSlug", roomSlug);
      for (const page of pages) formData.append("image", page);

      const response = await fetch("/api/ocr", {
        method: "POST",
        body: formData,
        signal: scan.signal,
      });

      const payload = (await response.json()) as
        | { ok: true; data: OcrSuccessPayload }
        | { ok: false; error: string; code?: string };

      if (scan.signal.aborted) return;
      if (!response.ok || !payload.ok) {
        setStage("error");
        const serverCode = !payload.ok ? (payload.code ?? null) : null;
        setErrorCode(serverCode);
        const preserveServerMessage =
          response.status === 429 ||
          response.status === 413 ||
          response.status === 422 ||
          response.status === 400 ||
          serverCode === "NOT_A_RECEIPT" ||
          serverCode === "INVALID_FILE" ||
          serverCode === "RATE_LIMITED" ||
          serverCode === "FILE_TOO_LARGE" ||
          serverCode === "OCR_UNAVAILABLE" ||
          serverCode === "OCR_PARSE_FAILED";
        setErrorMessage(
          preserveServerMessage && !payload.ok && payload.error
            ? payload.error
            : FRIENDLY_OCR_ERROR,
        );
        return;
      }

      setStage("idle");
      onOcrReady({
        draft: payload.data.draft,
        validation: payload.data.validation,
        receiptFile: compressed,
      });
    } catch (error) {
      if (scan.signal.aborted) return;
      setStage("error");
      if (error instanceof Error && error.message === "IMAGE_DECODE_FAILED") {
        setErrorMessage("Foto belum bisa digabung. Pilih JPG atau PNG, atau pindai satu foto.");
        return;
      }
      setErrorMessage(
        "Koneksi terputus waktu baca struk. Periksa sinyal dulu lalu foto ulang, atau ketik itemnya manual.",
      );
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    void processSelectedFile(files);
  };

  const isBusy = stage === "compressing" || stage === "scanning";
  const scanningState =
    stage === "compressing"
      ? { label: "Lagi baca struknya...", progressPercent: 18 }
      : getScanningCopy(scanningElapsedMs);

  return (
    <div className="space-y-4">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={galleryInputRef}
        multiple
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="hidden"
        onChange={handleFileChange}
      />

      {isBusy ? (
        <div className="space-y-4 rounded-2xl border border-[#E7E0D5] bg-[#F2EEE6] p-4">
          {previewUrl ? (
            <div className="overflow-hidden rounded-xl border border-[#E7E0D5] bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Pratinjau struk yang sedang dipindai"
                className="mx-auto max-h-48 w-full object-contain"
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[#1C1A17]">{scanningState.label}</p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E7E0D5]">
              <div
                className="h-full rounded-full bg-[#047857] transition-[width] duration-300 ease-out"
                style={{ width: `${scanningState.progressPercent}%` }}
              />
            </div>
            <p className="text-xs text-[#8C857A]">
              Habis ini hasilnya bisa kamu cek dan edit dulu sebelum disimpan.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-[#E7E0D5] bg-[#FAF7F2] p-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/empty-receipt-illustration.png"
              alt="Ilustrasi pindai struk"
              className="mx-auto h-32 w-32 object-contain mix-blend-multiply"
            />
            <p className="font-display mt-2 text-base font-bold text-[#1C1A17]">
              {stage === "error"
                ? errorCode === "NOT_A_RECEIPT"
                  ? "Gambar belum terbaca sebagai struk."
                  : "Struknya kurang jelas kebaca."
                : "Foto struknya dulu."}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#5F5A52]">
              {stage === "error"
                ? "Coba foto ulang di tempat yang lebih terang, atau ketik itemnya manual."
                : "Pastikan menu dan total terlihat jelas."}
            </p>
          </div>

          {stage === "error" && errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-[#FCD34D] bg-[#FEF3C7] p-3.5 text-xs text-[#B45309]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <p className="leading-relaxed font-medium">{errorMessage}</p>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Button
              type="button"
              size="lg"
              onClick={() => cameraInputRef.current?.click()}
              className="w-full"
            >
              {stage === "error" ? (
                <>
                  <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                  Foto ulang
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" strokeWidth={1.5} />
                  Foto struk
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => galleryInputRef.current?.click()}
              className="w-full"
            >
              <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
              Pilih dari galeri
            </Button>
          </div>

          {stage === "error" && <FeedbackButton context="scan" code={errorCode} />}
          {stage !== "error" && (
            <div className="flex items-start gap-3 rounded-xl bg-[var(--surface-inset)] p-3">
              <Layers size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--ink-secondary)]" />
              <div className="min-w-0">
                <p className="text-sm font-medium">Struk panjang?</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Pilih 1–4 foto berurutan dari atas. Sisakan satu baris yang sama di tiap sambungan.
                </p>
              </div>
            </div>
          )}
          <div className="receipt-divider my-2" />

          <div className="flex gap-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={onCancel}>
              Batal
            </Button>
            <Button type="button" variant="secondary" className="flex-1" onClick={onChooseManual}>
              <PenLine className="h-4 w-4" strokeWidth={1.5} />
              Ketik manual
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
