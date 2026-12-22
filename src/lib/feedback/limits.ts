import "server-only";
import { createHmac } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { extractClientIp } from "@/lib/security/rate-limit";

export async function takeSlot(bucket: string, limit: number, seconds: number) {
  const { data, error } = await getSupabaseAdmin().rpc("take_feedback_slot", {
    p_bucket: bucket, p_limit: limit, p_seconds: seconds,
  });
  if (error) throw new Error("Kuota masukan belum tersedia.");
  return data === true;
}

export function ipBucket(headers: Pick<Headers, "get">) {
  const salt = process.env.FEEDBACK_RATE_SECRET;
  if (!salt || salt.length < 32) throw new Error("Konfigurasi masukan belum lengkap.");
  return createHmac("sha256", salt).update(extractClientIp(headers)).digest("hex");
}
