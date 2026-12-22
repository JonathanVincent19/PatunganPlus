import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notification, notifyAdmin, type ReportNotification } from "../telegram";

const mock = vi.hoisted(() => ({ send: vi.fn(), request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("node:https", () => ({ request: mock.request }));

const id = "12345678-1234-4000-8000-abcdef123456";
const report: ReportNotification = {
  id, kind: "bug", topic: "ocr", context: "scan", device: "Android · Chrome",
  errorCode: "OCR_MISMATCH", appVersion: "abcdef12",
  receivedAt: new Date("2026-12-22T09:00:00Z"), hasAttachment: true,
};
beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "999:test-local");
  vi.stubEnv("TELEGRAM_CHAT_ID", "123");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://patungan.example");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("mengirim metadata laporan dan tautan dashboard privat", async () => {
  mock.request.mockImplementation((_, reply) => ({
    on: vi.fn(),
    end: (body: string) => {
      mock.send(JSON.parse(body));
      reply({ statusCode: 200, resume: vi.fn() });
    },
  }));
  await notifyAdmin(report);
  expect(mock.request.mock.calls[0]?.[0]).toMatchObject({ hostname: "api.telegram.org", method: "POST" });
  expect(mock.send).toHaveBeenCalledWith({
    chat_id: "123",
    text: expect.stringContaining([
      "#12345678 · Masalah", "", "Kategori: Scan struk / AI", "Asal laporan: Scan gagal",
      "Perangkat: Android · Chrome", "Kode kendala: OCR_MISMATCH",
      "Versi web: abcdef12", "Lampiran: Tersedia",
    ].join("\n")),
    reply_markup: { inline_keyboard: [[{ text: "Buka laporan", url: "https://patungan.example/admin#" + id }]] },
  });
  expect(mock.send.mock.calls[0]?.[0].text).toMatch(/Waktu: .*16[.:]00 WIB\nStatus: Baru$/);
});

it("tidak meneruskan teks bebas maupun metadata yang tidak sesuai format", () => {
  const alert = notification({
    ...report, device: "owner@example.org", appVersion: "private-version",
    errorCode: undefined, hasAttachment: false,
  });
  expect(alert.text).toContain("Perangkat: Tidak diketahui");
  expect(alert.text).toContain("Lampiran: Tidak ada");
  expect(alert.text).not.toContain("owner@example.org");
  expect(alert.text).not.toContain("private-version");
  expect(alert.text).not.toContain("Kode kendala:");
});

it("menolak chat grup dan tidak mencatat token jika pengiriman gagal", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubEnv("TELEGRAM_CHAT_ID", "-123");
  await notifyAdmin(report);
  expect(mock.request).not.toHaveBeenCalled();
  vi.stubEnv("TELEGRAM_CHAT_ID", "123");
  mock.request.mockImplementation(() => ({
    on: (_: string, fail: (error: Error) => void) => fail(new Error("999:test-local")),
    end: vi.fn(),
  }));
  await expect(notifyAdmin(report)).resolves.toBeUndefined();
  expect(warning).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(warning.mock.calls)).not.toContain("999:test-local");
});

it("hanya mengirim teks uji untuk launcher lokal dengan database uji", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://127.0.0.1:3168");
  vi.stubEnv("FEEDBACK_LOCAL_TELEGRAM", "1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:55421");
  mock.request.mockImplementation((_, reply) => ({
    on: vi.fn(),
    end: (body: string) => {
      mock.send(JSON.parse(body));
      reply({ statusCode: 200, resume: vi.fn() });
    },
  }));
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await notifyAdmin(report);
  expect(mock.send).toHaveBeenCalledWith({
    chat_id: "123",
    text: expect.stringMatching(/^\[UJI LOKAL\].*\n#12345678 · Masalah\n\nKategori: Scan struk \/ AI/),
  });
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.org");
  await notifyAdmin(report);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:55421");
  vi.stubEnv("NODE_ENV", "production");
  await notifyAdmin(report);
  expect(mock.request).toHaveBeenCalledTimes(1);
});
