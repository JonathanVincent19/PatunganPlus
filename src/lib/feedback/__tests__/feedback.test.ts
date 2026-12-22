import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { prepareImage, objectName } from "../attachment";
import { isOwner, hasSession } from "../session";
import { notification } from "../telegram";
import { ipBucket } from "../limits";
import { reportSchema, safeCode, editSchema } from "@/lib/validators/feedback";
import type { User } from "@supabase/supabase-js";
import { getReport, deleteSpam, updateReport, listReports } from "@/actions/admin-feedback";
import { GET } from "@/app/admin/attachment/route";
import { GET as cleanup } from "@/app/api/cron/feedback/route";
import { POST } from "@/app/api/feedback/route";

const mocks = vi.hoisted(() => ({ db: vi.fn(), get: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: mocks.db }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: mocks.get }),
  headers: async () => new Headers({ host: "localhost", origin: "http://localhost" }),
}));

const id = "12345678-1234-4000-8000-abcdef123456";
const user = { id, email: "owner@example.org", email_confirmed_at: "2026-01-01" } as User;
const sample = { kind: "bug", context: "scan", topic: "ocr", message: "Ada dua harga paket." };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("FEEDBACK_ADMIN_EMAIL", user.email);
  vi.stubEnv("FEEDBACK_ADMIN_USER_ID", id);
  vi.stubEnv("FEEDBACK_RATE_SECRET", "x".repeat(32));
  vi.stubEnv("CRON_SECRET", "");
});

describe("batas akses admin", () => {
  it("memeriksa ID tetap dan email terverifikasi, menolak akun diblokir", () => {
    expect(isOwner(user)).toBe(true);
    expect(isOwner({ ...user, id: "lain" })).toBe(false);
    expect(isOwner({ ...user, email: "other@example.org" })).toBe(false);
    expect(isOwner({ ...user, email_confirmed_at: undefined })).toBe(false);
    expect(isOwner({ ...user, banned_until: "2099-01-01" })).toBe(false);
    vi.stubEnv("FEEDBACK_ADMIN_USER_ID", "");
    expect(isOwner(user)).toBe(false);
  });
  it("menutup seluruh jalur ketika tidak ada sesi", async () => {
    const blocked = { ok: false, code: "LOGIN" };
    expect(await getReport(id)).toMatchObject(blocked);
    expect(await deleteSpam(id)).toMatchObject(blocked);
    expect(await updateReport({ id, revision: 0, status: "done", priority: "low", note: "" })).toMatchObject(blocked);
    expect(await listReports({ kind: "", topic: "", status: "", page: 0 })).toMatchObject(blocked);
    expect((await GET(new Request("https://example.org/admin/attachment?id=" + id))).status).toBe(404);
    expect((await cleanup(new Request("https://example.org/api/cron/feedback"))).status).toBe(401);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("mengabaikan cookie sembarang", async () => {
    mocks.get.mockReturnValue({ value: "signed-in" });
    expect(await hasSession()).toBe(false);
    expect(mocks.db).not.toHaveBeenCalled();
  });
});

describe("privasi masukan", () => {
  it("mengizinkan pesan biasa, membatasi panjang dan menolak kolom privat atau honeypot", () => {
    expect(reportSchema.safeParse(sample).success).toBe(true);
    for (const patch of [{ roomSlug: "abc" }, { website: "spam" }, { message: "/room/pribadi-123" },
      { message: " " }, { message: "a".repeat(1001) }, { error_code: "raw stack trace" }]) {
      expect(reportSchema.safeParse({ ...sample, ...patch }).success).toBe(false);
    }
    expect(safeCode("OCR_PARSE_FAILED")).toBe("OCR_PARSE_FAILED");
    expect(safeCode("email@example.org")).toBeNull();
    expect(editSchema.safeParse({ id, status:"new", priority:"high", note:"", revision:1, message:"ubah" }).success).toBe(false);
  });
  it("menolak spam dan body berlebih sebelum meminta akses ke Supabase", async () => {
    const form = new FormData();
    for (const [key,value] of Object.entries({ ...sample, website:"spam" })) form.set(key,value);
    const request = (headers: HeadersInit) => new Request("http://localhost/api/feedback", { method:"POST",body:form,headers });
    expect((await POST(request({}))).status).toBe(400);
    expect((await POST(request({ "content-length": "1200000" }))).status).toBe(413);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("tidak menggunakan IP mentah atau meneruskan isi laporan ke Telegram", () => {
    const ip = ipBucket(new Headers({ "x-real-ip": "192.0.2.1" }));
    expect(ip).toMatch(/^[a-f0-9]{64}$/);
    const alert = notification({
      id, kind: "bug", topic: "ocr", context: "scan", device: "Android · Chrome",
      errorCode: "OCR_MISMATCH", appVersion: null, receivedAt: new Date(), hasAttachment: false,
    });
    expect(alert.text).toContain("Scan struk");
    expect(JSON.stringify(alert)).not.toContain(sample.message);
    expect(Object.keys(alert)).toEqual(["text", "reply_markup"]);
  });
  it("mengubah gambar ke JPEG tanpa EXIF dan menolak file rusak", async () => {
    const input = await sharp({ create: { width: 20, height: 20, channels: 3, background: "white" } })
      .withExif({ IFD0: { Copyright: "tester" } }).png().toBuffer();
    const clean = await prepareImage(new File([new Uint8Array(input)], "test.png"));
    expect(clean).not.toBeNull();
    const metadata = await sharp(clean!).metadata();
    expect(metadata.format).toBe("jpeg");
    expect(metadata.exif).toBeUndefined();
    expect(await prepareImage(new File(["<svg/>"],"test.jpg",{ type:"image/jpeg" }))).toBeNull();
    expect(await prepareImage(new File([new Uint8Array([255,216,255,0])],"test.jpg"))).toBeNull();
    expect(() => objectName("../room")).toThrow();
  });
});
