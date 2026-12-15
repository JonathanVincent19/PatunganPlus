import { z } from "zod";
import { AVATAR_COLORS } from "@/lib/supabase/types";

export const uuidSchema = z.string().uuid("ID tidak valid.");

export const roomSlugSchema = z
  .string()
  .trim()
  .min(8, "Slug Room tidak valid.")
  .max(80, "Slug Room terlalu panjang.")
  .regex(/^[a-z0-9-]+$/, "Slug Room hanya boleh berisi huruf kecil, angka, dan tanda hubung.");

export const rupiahNonNegativeSchema = z
  .number()
  .int("Nominal harus berupa bilangan bulat Rupiah.")
  .finite("Nominal tidak valid.")
  .nonnegative("Nominal tidak boleh negatif.");

export const rupiahSignedSchema = z
  .number()
  .int("Nominal harus berupa bilangan bulat Rupiah.")
  .finite("Nominal tidak valid.");

export const senderClientIdSchema = z.string().trim().min(1).max(64).optional();

export const avatarColorSchema = z.enum(AVATAR_COLORS);
