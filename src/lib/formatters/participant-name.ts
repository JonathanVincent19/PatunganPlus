/**
 * Utilitas nama peserta. Dipakai bersama oleh UI dan server supaya aturan "nama sama"
 * selalu konsisten di semua tempat.
 */

const ZERO_WIDTH_CHARS = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const IGNORED_PUNCTUATION = /[.\-_'`’‘´,]/g;
const COMBINING_MARKS = /\p{M}/gu;
const WHITESPACE = /\s+/g;

/**
 * Merapikan nama untuk disimpan dan ditampilkan: menghapus karakter tak terlihat,
 * memangkas spasi di awal/akhir, dan menggabungkan spasi ganda. Huruf kapital dan
 * tanda baca tetap seperti yang diketik.
 */
export function cleanParticipantName(name: string): string {
  return name.replace(ZERO_WIDTH_CHARS, "").replace(WHITESPACE, " ").trim();
}

/**
 * Kunci pembanding nama. Dua nama dianggap sama jika kuncinya sama, yaitu bila hanya
 * berbeda pada huruf kapital, spasi, aksen, karakter tak terlihat, atau tanda baca
 * `. - _ ' ,`. Contoh: "BUDI", "budi ", "Bu-di", dan "Búdi" semuanya "budi".
 */
export function normalizeParticipantName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .replace(ZERO_WIDTH_CHARS, "")
    .toLocaleLowerCase("id-ID")
    .replace(IGNORED_PUNCTUATION, "")
    .replace(WHITESPACE, "");
}

/** Mengembalikan peserta lain yang namanya sama, atau null. */
export function findParticipantWithSameName<T extends { id: string; name: string }>(
  name: string,
  participants: readonly T[],
  excludeId?: string | null,
): T | null {
  const key = normalizeParticipantName(name);
  if (!key) return null;
  return (
    participants.find(
      (participant) =>
        participant.id !== excludeId && normalizeParticipantName(participant.name) === key,
    ) ?? null
  );
}

/** Daftar nama (sesuai tampilan pertama) yang muncul lebih dari sekali. */
export function listDuplicateParticipantNames(names: readonly string[]): string[] {
  const seen = new Map<string, { label: string; count: number }>();
  for (const raw of names) {
    const label = cleanParticipantName(raw);
    const key = normalizeParticipantName(label);
    if (!key) continue;
    const entry = seen.get(key);
    if (entry) {
      entry.count += 1;
    } else {
      seen.set(key, { label, count: 1 });
    }
  }
  return Array.from(seen.values())
    .filter((entry) => entry.count >= 2)
    .map((entry) => entry.label);
}
