import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { createClient, type User } from "@supabase/supabase-js";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const secure = process.env.NODE_ENV === "production";
const cookie = secure ? "__Secure-patungan-admin" : "patungan-admin";
const options = { httpOnly: true, secure, path: "/admin", sameSite: "lax" as const };
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export function ownerConfig() {
  const email = z.email().safeParse(process.env.FEEDBACK_ADMIN_EMAIL?.trim().toLowerCase());
  const id = z.uuid().safeParse(process.env.FEEDBACK_ADMIN_USER_ID);
  return email.success && id.success ? { id: id.data, email: email.data } : null;
}

// Auth khusus per permintaan. Jangan login pada singleton service_role.
export function otpClient() {
  const env = getServerEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }).auth;
}

export function isOwner(user: User | null) {
  const owner = ownerConfig();
  return !!owner && !!user?.email_confirmed_at && user.id === owner.id &&
    user.email?.toLowerCase() === owner.email && !user.is_anonymous &&
    (!user.banned_until || Date.parse(user.banned_until) <= Date.now());
}

export async function sameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin || !h.get("host")) return false;
  try {
    const url = new URL(origin);
    return url.host === h.get("host") && (!secure || url.protocol === "https:" ||
      ["localhost", "127.0.0.1"].includes(url.hostname));
  } catch {
    return false;
  }
}

export async function startSession(ownerId: string) {
  const token = randomBytes(32).toString("hex");
  const { error } = await getSupabaseAdmin().from("feedback_admin_sessions")
    .insert({ digest: digest(token), owner_id: ownerId });
  if (error) throw new Error();
  (await cookies()).set(cookie, token, { ...options, maxAge: 3600 });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(cookie)?.value;
  if (token) {
    const { error } = await getSupabaseAdmin().from("feedback_admin_sessions")
      .delete().eq("digest", digest(token));
    if (error) throw new Error();
  }
  jar.set(cookie, "", { ...options, maxAge: 0 });
}

export async function sessionExpiry() {
  const token = (await cookies()).get(cookie)?.value;
  const owner = ownerConfig();
  if (!owner || !token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const db = getSupabaseAdmin();
  const { data, error } = await db.from("feedback_admin_sessions").select("owner_id,expires_at")
    .eq("digest", digest(token)).eq("owner_id", owner.id)
    .gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error || data?.owner_id !== owner.id) return false;
  const account = await db.auth.admin.getUserById(owner.id);
  return !account.error && isOwner(account.data.user) ? Date.parse(data.expires_at) : false;
}

export async function hasSession() {
  const expiry = await sessionExpiry();
  return !!expiry && expiry > Date.now();
}
