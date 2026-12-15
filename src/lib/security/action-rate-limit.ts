import { headers } from "next/headers";
import {
  ACTION_IP_LIMIT_PER_MIN,
  ACTION_ROOM_LIMIT_PER_MIN,
} from "@/lib/validators/limits";
import { consumeRateLimit, extractClientIp } from "./rate-limit";

const ONE_MINUTE_MS = 60_000;

export interface ActionRateLimitFailure {
  ok: false;
  code: "RATE_LIMITED";
  error: string;
}

async function resolveClientIp(): Promise<string> {
  try {
    return extractClientIp(await headers());
  } catch {
    return "unknown";
  }
}

/**
 * Membatasi laju Server Action per IP dan, jika `roomId` diberikan, per Room.
 * Mengembalikan objek gagal siap pakai, atau `null` jika request boleh lanjut.
 */
export async function checkActionRateLimit(
  scope: string,
  roomId?: string,
): Promise<ActionRateLimitFailure | null> {
  const clientIp = await resolveClientIp();
  const ipRate = consumeRateLimit({
    key: `action:${scope}:ip:${clientIp}`,
    limit: ACTION_IP_LIMIT_PER_MIN,
    windowMs: ONE_MINUTE_MS,
  });
  if (!ipRate.allowed) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error: "Terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar lalu coba lagi.",
    };
  }
  if (roomId) {
    const roomRate = consumeRateLimit({
      key: `action:${scope}:room:${roomId}`,
      limit: ACTION_ROOM_LIMIT_PER_MIN,
      windowMs: ONE_MINUTE_MS,
    });
    if (!roomRate.allowed) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        error: "Room ini sedang terlalu ramai. Tunggu sebentar lalu coba lagi.",
      };
    }
  }
  return null;
}
