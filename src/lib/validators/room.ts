import { z } from "zod";
import { listDuplicateParticipantNames } from "@/lib/formatters/participant-name";
import { avatarColorSchema } from "./common";
import { MAX_PARTICIPANTS_PER_ROOM } from "./limits";
import { participantNameSchema, PAYMENT_OWNER_ONLY_MESSAGE } from "./participant";

export const initialParticipantInputSchema = z.object({
  name: participantNameSchema,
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

export const createRoomSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Judul Room wajib diisi.")
      .max(80, "Judul Room maksimal 80 karakter."),
    participants: z
      .array(initialParticipantInputSchema)
      .min(1, "Minimal masukkan namamu untuk membuat Room.")
      .max(MAX_PARTICIPANTS_PER_ROOM, `Maksimal ${MAX_PARTICIPANTS_PER_ROOM} peserta per Room.`),
  })
  .superRefine((data, ctx) => {
    // Peserta pertama adalah pembuat room. Rekening teman diisi sendiri oleh pemiliknya.
    data.participants.forEach((participant, index) => {
      if (index > 0 && (participant.paymentMethod || participant.paymentAccount)) {
        ctx.addIssue({
          code: "custom",
          path: ["participants", index, "paymentAccount"],
          message: PAYMENT_OWNER_ONLY_MESSAGE,
        });
      }
    });
    const duplicates = listDuplicateParticipantNames(data.participants.map((p) => p.name));
    if (duplicates.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["participants"],
        message: `Ada nama yang sama (${duplicates.join(", ")}). Tambahkan inisial atau panggilan supaya berbeda.`,
      });
    }
  });

export type CreateRoomInput = z.input<typeof createRoomSchema>;
export type ParsedCreateRoomInput = z.output<typeof createRoomSchema>;
