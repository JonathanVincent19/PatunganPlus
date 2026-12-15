import type { ZodError } from "zod";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

/**
 * Mengambil pesan validasi pertama dari ZodError untuk ditampilkan ramah di UI.
 */
export function formatZodError(error: ZodError): string {
  const firstIssue = error.issues[0];
  return firstIssue?.message || "Data yang dikirim tidak valid.";
}
