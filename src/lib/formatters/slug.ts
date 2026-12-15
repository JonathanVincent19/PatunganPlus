import { customAlphabet } from "nanoid";

const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const SLUG_SUFFIX_LENGTH = 12;
const MAX_PREFIX_LENGTH = 24;

const generateSuffix = customAlphabet(SLUG_ALPHABET, SLUG_SUFFIX_LENGTH);

/**
 * Menghasilkan slug URL Room berentropi tinggi (~60-bit) dengan prefix kebab-case opsional.
 */
export function generateRoomSlug(title?: string): string {
  const suffix = generateSuffix();
  if (!title) {
    return suffix;
  }

  const normalizedPrefix = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_PREFIX_LENGTH)
    .replace(/-+$/g, "");

  return normalizedPrefix ? `${normalizedPrefix}-${suffix}` : suffix;
}
