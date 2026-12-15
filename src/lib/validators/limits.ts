/**
 * Batas operasional Room. Dipakai bersama oleh validator, Server Action, dan Route Handler
 * agar angkanya konsisten di satu tempat.
 */

/** Nominal maksimal per field uang (harga item, pajak, service, diskon): Rp 100 juta. */
export const MAX_RUPIAH_FIELD = 100_000_000;

/** Selisih pembulatan maksimal (positif atau negatif): Rp 100 ribu. */
export const MAX_ROUNDING_ABS = 100_000;

/** Grand total maksimal per struk: Rp 1 miliar. */
export const MAX_BILL_GRAND_TOTAL = 1_000_000_000;

export const MAX_ITEMS_PER_BILL = 200;
export const MAX_BILLS_PER_ROOM = 100;
export const MAX_PARTICIPANTS_PER_ROOM = 50;
export const MAX_RECEIPTS_PER_ROOM = 100;

/** File foto yang tidak dirujuk struk mana pun dan lebih tua dari ini dianggap yatim. */
export const ORPHAN_RECEIPT_MIN_AGE_MS = 60 * 60 * 1000;

/** Rate limit Server Action (jendela 1 menit). */
export const ACTION_IP_LIMIT_PER_MIN = 120;
export const ACTION_ROOM_LIMIT_PER_MIN = 300;

/** Rate limit GET /api/rooms/[slug]/state per IP (jendela 1 menit). */
export const STATE_IP_LIMIT_PER_MIN = 120;
