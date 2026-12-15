import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { consumeRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getRoomBySlug } from "@/lib/supabase/room-queries";
import { roomSlugSchema } from "@/lib/validators/common";
import {
  validateReceiptImageBytes,
  validateReceiptUploadFile,
  type AllowedReceiptMimeType,
} from "@/lib/validators/ocr";

export const runtime = "nodejs";

const RECEIPT_BUCKET = "receipts";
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
