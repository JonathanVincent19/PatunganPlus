import { z } from "zod";
import { avatarColorSchema, roomSlugSchema, senderClientIdSchema, uuidSchema } from "./common";

export const upsertParticipantSchema = z.object({
  roomSlug: roomSlugSchema,
  participantId: uuidSchema.optional(),
  name: z
    .string()
    .trim()
    .min(1, "Nama peserta wajib diisi.")
    .max(40, "Nama peserta maksimal 40 karakter."),
  paymentMethod: z
    .string()
    .trim()
    .max(30, "Metode pembayaran maksimal 30 karakter.")
    .nullable()
    .optional()
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : null)),
  paymentAccount: z
    .string()
    .trim()
    .max(60, "Nomor rekening / e-wallet maksimal 60 karakter.")
    .nullable()
    .optional()
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : null)),
  avatarColor: avatarColorSchema.optional(),
  senderClientId: senderClientIdSchema,
});

export const deleteParticipantSchema = z.object({
  roomSlug: roomSlugSchema,
  participantId: uuidSchema,
  senderClientId: senderClientIdSchema,
});

export type UpsertParticipantInput = z.input<typeof upsertParticipantSchema>;
export type DeleteParticipantInput = z.input<typeof deleteParticipantSchema>;
