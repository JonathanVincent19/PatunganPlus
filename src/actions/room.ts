"use server";

import { prepareRoomHost } from "@/lib/security/room-host";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { formatZodError, type ActionResult } from "@/actions/types";
import { generateRoomSlug } from "@/lib/formatters/slug";
import { consumeRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { AVATAR_COLORS } from "@/lib/supabase/types";
import { createRoomSchema, type CreateRoomInput } from "@/lib/validators/room";

export async function createRoomAction(
  input: CreateRoomInput,
): Promise<ActionResult<{ roomId: string; slug: string; creatorParticipantId: string }>> {
  const parsed = createRoomSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: formatZodError(parsed.error),
    };
  }

  try {
    let clientIp = "unknown";
    try {
      clientIp = extractClientIp(await headers());
    } catch {
      clientIp = "unknown";
    }

    const rate = consumeRateLimit({
      key: `create_room:ip:${clientIp}`,
      limit: 10,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        error: "Terlalu banyak pembuatan room dalam waktu singkat. Silakan tunggu sebentar lalu coba lagi.",
      };
    }

    const supabase = getSupabaseAdmin();
    const { title, participants } = parsed.data;

    const hostDigest = await prepareRoomHost();
    const rows = participants.map((participant, index) => ({
      id: randomUUID(),
      name: participant.name,
      payment_method: participant.paymentMethod,
      payment_account: participant.paymentAccount,
      avatar_color: participant.avatarColor ?? AVATAR_COLORS[index % AVATAR_COLORS.length],
    }));
    for (let attempt = 0; attempt < 3; attempt++) {
      const slug = generateRoomSlug(title);
      const { data, error } = await supabase.rpc("create_room_with_host", {
        p_slug: slug, p_title: title, p_participants: rows, p_host_hash: hostDigest(slug),
      });
      if (!error && typeof data === "string") {
        revalidatePath(`/room/${slug}`);
        return { ok: true, data: {roomId: data, slug, creatorParticipantId: rows[0]!.id} };
      }
      if (error?.code !== "23505") {
        return { ok: false, code: "DB_ERROR", error: "Gagal membuat Room baru. Silakan coba lagi." };
      }
    }
    return { ok: false, code: "SLUG_COLLISION", error: "Gagal membuat tautan Room. Coba lagi." };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat membuat Room.",
    };
  }
}
