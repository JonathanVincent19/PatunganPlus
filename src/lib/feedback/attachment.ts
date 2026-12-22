import "server-only";
import sharp from "sharp";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validateReceiptImageBytes } from "@/lib/validators/ocr";
import { idSchema, MAX_ATTACHMENT } from "@/lib/validators/feedback";

export const cutoff = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
export const objectName = (id: string) => idSchema.parse(id) + ".jpg";
export const attachments = () => getSupabaseAdmin().storage.from("feedback");

// Dekode ulang, buang EXIF dan jangan teruskan nama/file asli ke admin.
export async function prepareImage(file: File) {
  if (file.size > MAX_ATTACHMENT || !file.size) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateReceiptImageBytes(bytes);
  if (!check.ok || !["image/jpeg", "image/png", "image/webp"].includes(check.mimeType)) return null;
  try {
    const jpeg = await sharp(bytes, { limitInputPixels: 16_000_000 })
      .rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" }).jpeg({ quality: 82 }).toBuffer();
    return jpeg.length <= MAX_ATTACHMENT ? jpeg : null;
  } catch {
    return null;
  }
}
