"use server";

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

    let createdRoom: { id: string; slug: string } | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const slug = generateRoomSlug(title);
      const { data, error } = await supabase
        .from("rooms")
        .insert({ slug, title })
        .select("id, slug")
        .single<{ id: string; slug: string }>();

      if (!error && data) {
        createdRoom = data;
        break;
      }

      if (error?.code !== "23505") {
        return {
          ok: false,
          code: "DB_ERROR",
          error: "Gagal membuat Room baru. Silakan coba lagi.",
        };
      }
    }

    if (!createdRoom) {
      return {
        ok: false,
        code: "SLUG_COLLISION",
        error: "Gagal menghasilkan URL Room unik. Silakan coba lagi.",
      };
    }

    const participantRows = participants.map((participant, index) => ({
      id: randomUUID(),
      room_id: createdRoom.id,
      name: participant.name,
      payment_method: participant.paymentMethod,
      payment_account: participant.paymentAccount,
      avatar_color: participant.avatarColor ?? AVATAR_COLORS[index % AVATAR_COLORS.length],
    }));

    const creatorParticipantId = participantRows[0]?.id;
    if (!creatorParticipantId) {
      await supabase.from("rooms").delete().eq("id", createdRoom.id);
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Minimal masukkan namamu untuk membuat Room.",
      };
    }

    const { error: participantsError } = await supabase
      .from("participants")
      .insert(participantRows);

    if (participantsError) {
      await supabase.from("rooms").delete().eq("id", createdRoom.id);
      return {
        ok: false,
        code: "DB_ERROR",
        error: "Gagal menyimpan daftar peserta awal.",
      };
    }

    revalidatePath(`/room/${createdRoom.slug}`);

    return {
      ok: true,
      data: {
        roomId: createdRoom.id,
        slug: createdRoom.slug,
        creatorParticipantId,
      },
    };
  } catch {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Terjadi kesalahan server saat membuat Room.",
    };
  }
}
