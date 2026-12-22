import { randomUUID } from "node:crypto";
import { attachments, objectName, prepareImage } from "@/lib/feedback/attachment";
import { ipBucket, takeSlot } from "@/lib/feedback/limits";
import { notifyAdmin } from "@/lib/feedback/telegram";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isDeclaredBodyTooLarge } from "@/lib/security/request-size";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { MAX_ATTACHMENT, reportSchema } from "@/lib/validators/feedback";

function fail(status: number, error: string) {
  return Response.json({ ok: false, error }, { status });
}

function device(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" :
    /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : "Lainnya";
  const browser = /Edg/.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" :
    /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Lainnya";
  return os + " · " + browser;
}

export async function POST(request: Request) {
  const limited = () => fail(429, "Terlalu banyak masukan. Coba lagi dalam 15 menit.");
  const invalid = () => fail(400, "Periksa isian dan hapus link Room dari pesan.");
  try {
    if (request.headers.get("sec-fetch-site") === "cross-site") return invalid();
    const ip = ipBucket(request.headers);
    if (!consumeRateLimit({ key: "feedback:" + ip, limit: 8, windowMs: 60_000 }).allowed) return limited();
    if (isDeclaredBodyTooLarge(request.headers, MAX_ATTACHMENT + 32_768)) {
      return fail(413, "Pilih gambar yang lebih kecil, maksimal 1 MB setelah kompresi.");
    }
    const form = await request.formData().catch(() => null);
    if (!form || form.getAll("image").length > 1) return invalid();
    const image = form.get("image");
    form.delete("image");
    const parsed = reportSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success || (image !== null && !(image instanceof File))) return invalid();
    const { kind, topic, message, email, context, error_code } = parsed.data;
    if (!await takeSlot("report:" + ip, 3, 900)) return limited();
    const jpeg = image && await prepareImage(image);
    if (image && !jpeg) return fail(400, "Pilih JPG, PNG atau WebP yang jelas, maksimal 1 MB.");
    if (!await takeSlot("reports", 200, 86400)) return fail(429, "Batas harian tercapai. Coba lagi besok.");
    if (jpeg && !await takeSlot("images", 20, 86400)) {
      return fail(429, "Kuota gambar hari ini habis. Kirim tanpa gambar atau coba besok.");
    }

    const db = getSupabaseAdmin();
    const id = randomUUID();
    const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8);
    const appVersion = version && /^[a-f0-9]{8}$/.test(version) ? version : null;
    const userDevice = device(request.headers.get("user-agent") ?? "");
    const receivedAt = new Date();
    // Reservasi sebelum upload supaya pekerjaan terputus bisa dibersihkan cron.
    const { error } = await db.from("feedback_reports").insert({
      id, kind, topic, message, email: email || null, context, error_code: error_code ?? null,
      device: userDevice,
      app_version: appVersion,
      attachment: jpeg ? "pending" : "none",
    });
    if (error) throw new Error();
    if (jpeg) {
      const upload = await attachments().upload(objectName(id), jpeg, { contentType: "image/jpeg" });
      if (upload.error) throw new Error();
      const ready = await db.from("feedback_reports").update({ attachment: "ready" })
        .eq("id", id).eq("attachment", "pending").select("id").single();
      if (ready.error) throw new Error();
    }
    await notifyAdmin({
      id, kind, topic, context, device: userDevice, errorCode: error_code,
      appVersion, receivedAt, hasAttachment: !!jpeg,
    }).catch(() => console.warn("Notifikasi masukan gagal."));
    return Response.json({ ok: true }, { status: 201 });
  } catch {
    return fail(503, "Masukan belum terkirim. Coba lagi sebentar lagi.");
  }
}
