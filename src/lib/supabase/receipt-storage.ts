import "server-only";
import { ORPHAN_RECEIPT_MIN_AGE_MS } from "@/lib/validators/limits";
import { getSupabaseAdmin } from "./admin";

export const RECEIPT_BUCKET = "receipts";
const LIST_PAGE_SIZE = 1_000;

/**
 * Menghapus foto struk yatim di folder Room (tidak dirujuk struk mana pun dan lebih tua
 * dari `ORPHAN_RECEIPT_MIN_AGE_MS`), lalu mengembalikan jumlah foto yang tersisa.
 * Mengembalikan `null` jika penyimpanan tidak bisa dibaca, supaya pemanggil bisa memilih
 * perilaku saat gagal.
 */
export async function pruneOrphanReceiptsAndCount(roomId: string): Promise<number | null> {
  const supabase = getSupabaseAdmin();
  const { data: files, error: listError } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .list(roomId, { limit: LIST_PAGE_SIZE });
  if (listError || !files) {
    return null;
  }

  const { data: bills, error: billsError } = await supabase
    .from("bills")
    .select("receipt_image_path")
    .eq("room_id", roomId)
    .not("receipt_image_path", "is", null)
    .returns<Array<{ receipt_image_path: string | null }>>();
  if (billsError || !bills) {
    return null;
  }

  const referenced = new Set(bills.map((row) => row.receipt_image_path));
  const now = Date.now();
  const orphanPaths: string[] = [];
  for (const file of files) {
    const path = `${roomId}/${file.name}`;
    if (referenced.has(path)) continue;
    const createdAt = file.created_at ? Date.parse(file.created_at) : Number.NaN;
    if (Number.isFinite(createdAt) && now - createdAt > ORPHAN_RECEIPT_MIN_AGE_MS) {
      orphanPaths.push(path);
    }
  }

  if (orphanPaths.length > 0) {
    const { error: removeError } = await supabase.storage.from(RECEIPT_BUCKET).remove(orphanPaths);
    if (removeError) {
      return files.length;
    }
  }
  return files.length - orphanPaths.length;
}
