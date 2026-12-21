import { z } from "zod";
import { cleanParticipantName } from "@/lib/formatters/participant-name";
import { avatarColorSchema, roomSlugSchema, senderClientIdSchema, uuidSchema } from "./common";

/** Nama peserta: dirapikan (spasi ganda, karakter tak terlihat) lalu dicek panjangnya. */
export const participantNameSchema = z
  .string()
  .transform(cleanParticipantName)
  .pipe(
    z.string().min(1, "Nama peserta wajib diisi.").max(40, "Nama peserta maksimal 40 karakter."),
  );

export const PAYMENT_OWNER_ONLY_MESSAGE =
  "Rekening diisi sendiri oleh pemiliknya lewat link room.";

export const upsertParticipantSchema = z
  .object({
    roomSlug: roomSlugSchema,
    participantId: uuidSchema.optional(),
    /** Identitas yang sedang aktif di browser pengirim. */
    actorParticipantId: uuidSchema.optional(),
    /** true jika orang ini bergabung sebagai dirinya sendiri lewat sheet masuk. */
    asSelf: z.boolean().optional(),
    name: participantNameSchema,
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
  })
  .superRefine((data, ctx) => {
    const addsSomeoneElse = !data.participantId && !data.asSelf;
    if (addsSomeoneElse && (data.paymentMethod || data.paymentAccount)) {
      ctx.addIssue({
        code: "custom",
        path: ["paymentAccount"],
        message: PAYMENT_OWNER_ONLY_MESSAGE,
      });
    }
  });

export const deleteParticipantSchema = z.object({
  roomSlug: roomSlugSchema,
  participantId: uuidSchema,
  senderClientId: senderClientIdSchema,
});

export type UpsertParticipantInput = z.input<typeof upsertParticipantSchema>;
export type DeleteParticipantInput = z.input<typeof deleteParticipantSchema>;

export const mergeGuestsSchema = z.object({
  roomSlug: roomSlugSchema,
  expectedRevision: uuidSchema,
  source: uuidSchema,
  target: uuidSchema,
  senderClientId: senderClientIdSchema,
}).refine(data => data.source !== data.target, "Pilih dua peserta yang berbeda.");
export type MergeGuestsInput = z.input<typeof mergeGuestsSchema>;
