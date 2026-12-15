import { NextResponse } from "next/server";
import { consumeRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { getRoomSnapshotBySlug } from "@/lib/supabase/room-queries";
import { roomSlugSchema } from "@/lib/validators/common";
import { STATE_IP_LIMIT_PER_MIN } from "@/lib/validators/limits";

export const dynamic = "force-dynamic";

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
      headers: { "Cache-Control": "no-store, max-age=0", ...extraHeaders },
    },
  );
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const rate = consumeRateLimit({
      key: `state:ip:${extractClientIp(request.headers)}`,
      limit: STATE_IP_LIMIT_PER_MIN,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      return jsonError(
        429,
        "RATE_LIMITED",
        "Terlalu banyak permintaan. Coba lagi sebentar.",
        { "Retry-After": String(rate.retryAfterSeconds) },
      );
    }
    const { slug } = await context.params;
    const slugParsed = roomSlugSchema.safeParse(slug);
    if (!slugParsed.success) {
      return jsonError(400, "INVALID_ROOM", "Slug Room tidak valid.");
    }

    const snapshot = await getRoomSnapshotBySlug(slugParsed.data);
    if (!snapshot) {
      return jsonError(404, "ROOM_NOT_FOUND", "Room tidak ditemukan.");
    }

    return NextResponse.json(
      { ok: true, data: snapshot },
      {
        status: 200,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch {
    return jsonError(
      500,
      "STATE_FETCH_ERROR",
      "Gagal memuat state terbaru Room.",
    );
  }
}
