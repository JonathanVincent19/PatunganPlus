import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const secure = process.env.NODE_ENV === "production";
const name = secure ? "__Host-patungan-device" : "patungan-device";
const digest = (slug: string, token: string) =>
  createHash("sha256").update(slug).update(":").update(token).digest();

export async function prepareRoomHost() {
  const jar = await cookies();
  const existing = jar.get(name)?.value;
  const token = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString("hex");
  jar.set(name, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 365 * 86400 });
  return (slug: string) => digest(slug, token).toString("hex");
}

export async function verifyRoomHost(slug: string, expected?: string | null) {
  const token = (await cookies()).get(name)?.value;
  return !!token && !!expected && /^[a-f0-9]{64}$/.test(expected)
    && timingSafeEqual(digest(slug, token), Buffer.from(expected, "hex"));
}
