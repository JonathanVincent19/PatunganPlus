import { MAX_RECEIPT_BYTES } from "@/lib/validators/ocr";

/** Batas body multipart: ukuran foto maksimal ditambah ruang untuk boundary dan field form. */
export const MAX_UPLOAD_BODY_BYTES = MAX_RECEIPT_BYTES + 512 * 1024;

/**
 * Mengembalikan true jika header Content-Length menyatakan body lebih besar dari batas.
 * Dipakai sebelum `request.formData()` agar body besar ditolak tanpa di-buffer.
 * Request tanpa Content-Length (chunked) tidak tertangkap di sini; batas ukuran file
 * tetap dicek setelah body terbaca.
 */
export function isDeclaredBodyTooLarge(
  headers: Pick<Headers, "get">,
  maxBytes: number = MAX_UPLOAD_BODY_BYTES,
): boolean {
  const raw = headers.get("content-length");
  if (!raw) {
    return false;
  }
  const declared = Number(raw);
  return Number.isFinite(declared) && declared > maxBytes;
}
