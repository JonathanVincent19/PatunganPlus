import { z } from "zod";
import { roomSlugSchema, senderClientIdSchema, uuidSchema } from "./common";

export const setItemClaimSchema = z.object({
  roomSlug: roomSlugSchema,
  billItemId: uuidSchema,
  participantId: uuidSchema,
  shareCount: z
    .number()
    .int("Jumlah porsi harus bilangan bulat.")
    .min(0, "Jumlah porsi tidak boleh negatif.")
    .max(99, "Jumlah porsi maksimal 99."),
  senderClientId: senderClientIdSchema,
});

export type SetItemClaimInput = z.input<typeof setItemClaimSchema>;
