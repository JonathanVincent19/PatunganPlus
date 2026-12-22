import "server-only";
import { request } from "node:https";
import { getSiteUrl } from "@/config/site";
import { BRAND_CONFIG } from "@/config/brand";
import { contexts, safeCode, topics, type ReportInput } from "@/lib/validators/feedback";

const labels = { bug: "Masalah", idea: "Usulan fitur", suggestion: "Kritik dan saran" };

export interface ReportNotification {
  id: string;
  kind: ReportInput["kind"];
  topic: ReportInput["topic"];
  context: ReportInput["context"];
  device: string;
  errorCode: ReportInput["error_code"];
  appVersion: string | null;
  receivedAt: Date;
  hasAttachment: boolean;
}

const receivedTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "medium",
  timeStyle: "short",
});

// Hanya launcher khusus pengujian yang boleh mengirim dari loopback.
// Tombol Telegram ke localhost tidak berguna di HP, sertakan referensi saja.
function localTest() {
  return process.env.NODE_ENV === "development" && process.env.FEEDBACK_LOCAL_TELEGRAM === "1" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:55421" &&
    getSiteUrl().origin === "http://127.0.0.1:3168";
}

export function notification(report: ReportNotification) {
  const { id, kind, topic, context, device, errorCode, appVersion, receivedAt, hasAttachment } = report;
  // Gunakan metadata yang terbatas. Jangan menambahkan kolom teks bebas dari laporan.
  const safeDevice = /^(iOS|Android|Windows|Mac|Lainnya) · (Edge|Firefox|Chrome|Safari|Lainnya)$/.test(device)
    ? device : "Tidak diketahui";
  const text = [
    BRAND_CONFIG.name + " · Masukan baru",
    "#" + id.slice(0, 8) + " · " + labels[kind],
    "",
    "Kategori: " + topics[topic],
    "Asal laporan: " + contexts[context],
    "Perangkat: " + safeDevice,
    ...(safeCode(errorCode) ? ["Kode kendala: " + safeCode(errorCode)] : []),
    ...(appVersion && /^[a-f0-9]{8}$/.test(appVersion) ? ["Versi web: " + appVersion] : []),
    "Lampiran: " + (hasAttachment ? "Tersedia" : "Tidak ada"),
    "Waktu: " + receivedTime.format(receivedAt) + " WIB",
    "Status: Baru",
  ].join("\n");
  if (localTest()) return { text: "[UJI LOKAL] " + text + "\n\nBuka /admin di Mac" };
  return {
    text,
    reply_markup: { inline_keyboard: [[{
      text: "Buka laporan", url: new URL("/admin#" + id, getSiteUrl()).href,
    }]] },
  };
}

// Jangan masukkan URL Bot (mengandung token) ke log fetch Next atau error telemetry.
export async function notifyAdmin(report: ReportNotification) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token && !chat) return;
  if (!token || !/^\d+:[\w-]+$/.test(token) || !chat || !/^[1-9]\d+$/.test(chat) ||
      (getSiteUrl().protocol !== "https:" && !localTest())) {
    console.warn("Konfigurasi notifikasi masukan belum lengkap.");
    return;
  }
  const sent = await new Promise<boolean>(resolve => {
    const req = request({
      hostname: "api.telegram.org", path: "/bot" + token + "/sendMessage",
      method: "POST", headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(3500),
    }, response => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.end(JSON.stringify({ chat_id: chat, ...notification(report) }));
  });
  if (!sent) console.warn("Notifikasi masukan gagal dikirim.");
  else if (localTest()) console.info("Telegram menerima notifikasi uji lokal.");
}
