import { z } from "zod";
import { avatarColorSchema } from "./common";
import { MAX_PARTICIPANTS_PER_ROOM } from "./limits";

export const initialParticipantInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama peserta wajib diisi.")
    .max(40, "Nama peserta maksimal 40 karakter."),
  paymentMethod: z
    .string()
    .trim()
    .max(30, "Metode pembayaran maksimal 30 karakter.")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  paymentAccount: z
    .string()
    .trim()
    .max(60, "Nomor rekening / e-wallet maksimal 60 karakter.")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  avatarColor: avatarColorSchema.optional(),
});

export const createRoomSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Judul Room wajib diisi.")
    .max(80, "Judul Room maksimal 80 karakter."),
  participants: z
    .array(initialParticipantInputSchema)
    .min(2, "Minimal masukkan 2 peserta untuk membuat Room.")
    .max(MAX_PARTICIPANTS_PER_ROOM, `Maksimal ${MAX_PARTICIPANTS_PER_ROOM} peserta per Room.`),
});

export type CreateRoomInput = z.input<typeof createRoomSchema>;
export type ParsedCreateRoomInput = z.output<typeof createRoomSchema>;
