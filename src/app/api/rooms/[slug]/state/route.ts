import { NextResponse } from "next/server";
import { getRoomSnapshotBySlug } from "@/lib/supabase/room-queries";
import { roomSlugSchema } from "@/lib/validators/common";

export const dynamic = "force-dynamic";

function jsonError(status: number, code: string, error: string) {
  return NextResponse.json(
    { ok: false, code, error },
    {
      status,
      headers: { "Cache-Control": "no-store, max-age=0" },
    },
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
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
