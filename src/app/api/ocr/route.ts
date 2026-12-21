import { NextResponse } from "next/server";
import { extractReceiptWithGemini, OcrClientError } from "@/lib/ocr/gemini-client";
import { reconcileOcrResult } from "@/lib/ocr/reconcile";
import { consumeRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { isDeclaredBodyTooLarge } from "@/lib/security/request-size";
import { getRoomBySlug } from "@/lib/supabase/room-queries";
import { roomSlugSchema } from "@/lib/validators/common";
import { MAX_RECEIPT_BYTES, validateReceiptImageBytes, validateReceiptUploadFile } from "@/lib/validators/ocr";

export const runtime = "nodejs";
export const maxDuration = 30;

const OCR_IP_LIMIT_PER_MIN = 10;
const OCR_ROOM_LIMIT_PER_MIN = 15;
const ONE_MINUTE_MS = 60_000;

function jsonError(
  status: number,
  code: string,
  error: string,
  extraHeaders?: Record<string, string>,
) {
  return NextResponse.json(
    { ok: false, code, error },
    {
      status,
      headers: { "Cache-Control": "no-store", ...extraHeaders },
    },
  );
}

export async function POST(request: Request) {
  try {
    const clientIp = extractClientIp(request.headers);
    const ipRate = consumeRateLimit({
      key: `ocr:ip:${clientIp}`,
      limit: OCR_IP_LIMIT_PER_MIN,
      windowMs: ONE_MINUTE_MS,
    });
    if (!ipRate.allowed) {
      return jsonError(
        429,
        "RATE_LIMITED",
        "Terlalu banyak permintaan scan struk. Coba lagi sebentar atau ketik itemnya manual.",
        { "Retry-After": String(ipRate.retryAfterSeconds) },
      );
    }

    if (isDeclaredBodyTooLarge(request.headers)) {
      return jsonError(413, "PAYLOAD_TOO_LARGE", "Ukuran foto struk terlalu besar. Maksimal 4 MB.");
    }
    const formData = await request.formData();
    const rawSlug = formData.get("roomSlug");
    const slugParsed = roomSlugSchema.safeParse(typeof rawSlug === "string" ? rawSlug : "");

    if (!slugParsed.success) {
      return jsonError(400, "INVALID_ROOM", "Slug Room tidak valid.");
    }

    const room = await getRoomBySlug(slugParsed.data);
    if (!room) {
      return jsonError(404, "ROOM_NOT_FOUND", "Room tidak ditemukan.");
    }

    const roomRate = consumeRateLimit({
      key: `ocr:room:${room.id}`,
      limit: OCR_ROOM_LIMIT_PER_MIN,
      windowMs: ONE_MINUTE_MS,
    });
    if (!roomRate.allowed) {
      return jsonError(
        429,
        "RATE_LIMITED",
        "Room ini terlalu sering memindai struk dalam 1 menit terakhir. Coba lagi sebentar.",
        { "Retry-After": String(roomRate.retryAfterSeconds) },
      );
    }

    const files = formData.getAll("image");
    if (!files.length || files.length > 4) return jsonError(400, "INVALID_FILE", "Pilih 1–4 foto satu struk.");
    const images = [];
    let size = 0;
    for (const file of files) {
      const check = validateReceiptUploadFile(file instanceof File ? file : null);
      if (!check.ok) return jsonError(400, "INVALID_FILE", check.error);
      size += check.file.size;
      if (size > MAX_RECEIPT_BYTES) return jsonError(400, "INVALID_FILE", "Total foto maksimal 4 MB.");
      const bytes = new Uint8Array(await check.file.arrayBuffer());
      const magic = validateReceiptImageBytes(bytes);
      if (!magic.ok) return jsonError(400, "INVALID_FILE", magic.error);
      images.push({ mimeType: magic.mimeType, data: Buffer.from(bytes).toString("base64") });
    }
    const extracted = await extractReceiptWithGemini(images);
    if (images.length > 1) extracted.warnings = [...extracted.warnings,
      "Cek sambungan foto agar tidak ada baris yang terlewat atau terhitung dua kali."];
    const reconciled = reconcileOcrResult(extracted);
    if (!reconciled.ok) {
      return jsonError(422, reconciled.code, reconciled.error);
    }

    return NextResponse.json(
      { ok: true, data: reconciled.data },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    if (error instanceof OcrClientError) {
      const status = error.code === "OCR_PARSE_FAILED" ? 502 : 503;
      return jsonError(status, error.code, error.message);
    }

    return jsonError(
      500,
      "OCR_SERVER_ERROR",
      "Terjadi gangguan saat memproses foto struk. Silakan coba lagi atau isi manual.",
    );
  }
}
