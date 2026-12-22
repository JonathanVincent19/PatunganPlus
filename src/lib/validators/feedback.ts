import { z } from "zod";

export const kinds = { bug: "Laporkan masalah", idea: "Usulkan fitur", suggestion: "Kritik dan saran" };
export const topics = {
  ocr: "Scan struk / AI", total: "Perhitungan tagihan", items: "Pembagian item",
  payment: "Pembayaran", room: "Room dan peserta", ui: "Tampilan web", other: "Lainnya",
};
export const statuses = {
  new: "Baru", review: "Ditinjau", working: "Diproses", done: "Selesai", duplicate: "Duplikat",
};
export const priorities = { low: "Rendah", normal: "Normal", high: "Tinggi" };
export const contexts = { home: "Beranda", room: "Room", scan: "Scan gagal", review: "Hasil scan" };
const codes = [
  "OCR_UNAVAILABLE", "OCR_PARSE_FAILED", "OCR_SERVER_ERROR", "NOT_A_RECEIPT",
  "INVALID_FILE", "FILE_TOO_LARGE", "RATE_LIMITED", "PAYLOAD_TOO_LARGE",
  "INVALID_ROOM", "ROOM_NOT_FOUND", "OCR_MISMATCH",
] as const;
export function safeCode(value: unknown) {
  return z.enum(codes).safeParse(value).data ?? null;
}

export const reportSchema = z.strictObject({
  kind: z.enum(Object.keys(kinds) as (keyof typeof kinds)[]),
  topic: z.enum(Object.keys(topics) as (keyof typeof topics)[]),
  context: z.enum(Object.keys(contexts) as (keyof typeof contexts)[]),
  message: z.string().trim().min(10).max(1000).refine(s => Array.from(s).length >= 10 &&
    !/\/room\/[a-z0-9-]+|\u0000/i.test(s)),
  email: z.union([z.literal(""), z.email().max(254)]).default(""),
  website: z.literal("").default(""),
  error_code: z.enum(codes).optional(),
});
export const statusSchema = z.enum(Object.keys(statuses) as (keyof typeof statuses)[]);
export const prioritySchema = z.enum(Object.keys(priorities) as (keyof typeof priorities)[]);
export const idSchema = z.uuid();
export const listSchema = z.strictObject({
  status: z.union([statusSchema, z.literal("")]),
  kind: z.union([reportSchema.shape.kind, z.literal("")]),
  topic: z.union([reportSchema.shape.topic, z.literal("")]),
  page: z.number().int().min(0).max(10000),
});
export const editSchema = z.strictObject({
  id: idSchema, revision: z.number().int().nonnegative(), priority: prioritySchema,
  status: statusSchema, note: z.string().trim().max(2000),
});
export type ReportInput = z.infer<typeof reportSchema>;
export type ReportFilter = z.infer<typeof listSchema>;
export type ReportEdit = z.infer<typeof editSchema>;
export const PAGE_SIZE = 15;
export const MAX_ATTACHMENT = 1024 * 1024;
