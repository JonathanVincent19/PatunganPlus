import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { consumeRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { isDeclaredBodyTooLarge } from "@/lib/security/request-size";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { pruneOrphanReceiptsAndCount, RECEIPT_BUCKET } from "@/lib/supabase/receipt-storage";
import { getRoomBySlug } from "@/lib/supabase/room-queries";
import { roomSlugSchema } from "@/lib/validators/common";
import { MAX_RECEIPTS_PER_ROOM } from "@/lib/validators/limits";
import {
  validateReceiptImageBytes,
  validateReceiptUploadFile,
  type AllowedReceiptMimeType,
} from "@/lib/validators/ocr";

export const runtime = "nodejs";

const UPLOAD_IP_LIMIT_PER_MIN = 15;
const UPLOAD_ROOM_LIMIT_PER_MIN = 20;
const ONE_MINUTE_MS = 60_000;

const MIME_TO_EXTENSION: Record<AllowedReceiptMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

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

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const clientIp = extractClientIp(request.headers);
    const ipRate = consumeRateLimit({
      key: `upload:ip:${clientIp}`,
      limit: UPLOAD_IP_LIMIT_PER_MIN,
      windowMs: ONE_MINUTE_MS,
    });
    if (!ipRate.allowed) {
      return jsonError(
        429,
        "RATE_LIMITED",
        "Terlalu banyak unggahan foto struk dalam waktu singkat. Coba lagi sebentar.",
        { "Retry-After": String(ipRate.retryAfterSeconds) },
      );
    }

    if (isDeclaredBodyTooLarge(request.headers)) {
      return jsonError(413, "PAYLOAD_TOO_LARGE", "Ukuran foto struk terlalu besar. Maksimal 4 MB.");
    }
    const { slug } = await context.params;
    const slugParsed = roomSlugSchema.safeParse(slug);
    if (!slugParsed.success) {
      return jsonError(400, "INVALID_ROOM", "Slug Room tidak valid.");
    }

    const room = await getRoomBySlug(slugParsed.data);
    if (!room) {
      return jsonError(404, "ROOM_NOT_FOUND", "Room tidak ditemukan.");
    }

    const roomRate = consumeRateLimit({
      key: `upload:room:${room.id}`,
      limit: UPLOAD_ROOM_LIMIT_PER_MIN,
      windowMs: ONE_MINUTE_MS,
    });
    if (!roomRate.allowed) {
      return jsonError(
        429,
        "RATE_LIMITED",
        "Terlalu banyak unggahan di Room ini. Tunggu sebentar lalu coba lagi.",
        { "Retry-After": String(roomRate.retryAfterSeconds) },
      );
    }

    const storedCount = await pruneOrphanReceiptsAndCount(room.id).catch(() => null);
    if (storedCount !== null && storedCount >= MAX_RECEIPTS_PER_ROOM) {
      return jsonError(
        409,
        "RECEIPT_QUOTA_REACHED",
        `Room ini sudah mencapai batas ${MAX_RECEIPTS_PER_ROOM} foto struk.`,
      );
    }
    const formData = await request.formData();
    const rawFile = formData.get("image");
    const fileCheck = validateReceiptUploadFile(rawFile instanceof File ? rawFile : null);

    if (!fileCheck.ok) {
      return jsonError(400, "INVALID_FILE", fileCheck.error);
    }

    const bytes = new Uint8Array(await fileCheck.file.arrayBuffer());
    const magicCheck = validateReceiptImageBytes(bytes);
    if (!magicCheck.ok) {
      return jsonError(400, "INVALID_FILE", magicCheck.error);
    }

    const ext = MIME_TO_EXTENSION[magicCheck.mimeType];
    const objectPath = `${room.id}/${randomUUID()}.${ext}`;

    const supabase = getSupabaseAdmin();
    if (room.expiresAt) {
      const hold = await supabase.rpc("hold_room_for_upload", { p_room_id: room.id });
      if (hold.error) return jsonError(503, "UPLOAD_BUSY", "Coba unggah lagi sebentar.");
      if (!hold.data) return jsonError(410, "ROOM_EXPIRED", "Room sudah kedaluwarsa.");
    }
    const { error } = await supabase.storage
      .from(RECEIPT_BUCKET)
      .upload(objectPath, Buffer.from(bytes), {
        contentType: magicCheck.mimeType,
        upsert: false,
      });

    if (error) {
      return jsonError(
        500,
        "UPLOAD_FAILED",
        "Gagal mengunggah foto struk ke penyimpanan aman.",
      );
    }

    return NextResponse.json(
      { ok: true, data: { path: objectPath } },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return jsonError(
      500,
      "UPLOAD_SERVER_ERROR",
      "Terjadi kesalahan saat mengunggah foto struk.",
    );
  }
}
