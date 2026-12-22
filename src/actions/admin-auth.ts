"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import type { ActionResult } from "@/actions/types";
import { ipBucket, takeSlot } from "@/lib/feedback/limits";
import { endSession, isOwner, otpClient, ownerConfig, sameOrigin, startSession } from "@/lib/feedback/session";

const denied = { ok: false, error: "Email atau kode tidak cocok, atau kode sudah kedaluwarsa." } as const;
const unavailable = { ok: false, error: "Login belum tersedia. Coba lagi nanti." } as const;
const limited = { ok: false, error: "Terlalu banyak percobaan. Tunggu 15 menit." } as const;
const ok = { ok: true, data: null } as const;

export async function requestCode(email: string): Promise<ActionResult<null>> {
  try {
    const owner = ownerConfig();
    if (!owner || !await sameOrigin()) return unavailable;
    if (!await takeSlot("send:" + ipBucket(await headers()), 3, 900)) return limited;
    const match = typeof email === "string" && email.trim().toLowerCase() === owner.email;
    after(async () => {
      try {
        if (!match || !await takeSlot("owner-send", 3, 900)) return;
        const { error } = await otpClient().signInWithOtp({
          email: owner.email, options: { shouldCreateUser: false },
        });
        if (error) console.warn("Kode admin tidak terkirim.");
      } catch {
        console.warn("Layanan kode admin tidak tersedia.");
      }
    });
    // Respons sama untuk email lain maupun saat penyedia membatasi pengiriman.
    return ok;
  } catch {
    return unavailable;
  }
}

export async function verifyCode(email: string, code: string): Promise<ActionResult<null>> {
  try {
    const owner = ownerConfig();
    if (!owner || !await sameOrigin()) return unavailable;
    if (!await takeSlot("verify:" + ipBucket(await headers()), 5, 900)) return limited;
    if (typeof email !== "string" || email.trim().toLowerCase() !== owner.email ||
        !z.string().regex(/^\d{6,10}$/).safeParse(code).success ||
        !await takeSlot("owner-verify", 10, 900)) return denied;
    const auth = otpClient();
    const { data, error } = await auth.verifyOtp({ email: owner.email, token: code, type: "email" });
    if (error || !data.session) return denied;
    await auth.signOut({ scope: "local" });
    if (!isOwner(data.user)) return denied;
    await endSession();
    await startSession(owner.id);
    return ok;
  } catch {
    return unavailable;
  }
}

export async function logoutAdmin(): Promise<ActionResult<null>> {
  try {
    if (!await sameOrigin()) return unavailable;
    await endSession();
    return ok;
  } catch {
    return { ok: false, error: "Gagal keluar. Coba lagi." };
  }
}
