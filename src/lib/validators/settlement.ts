import { z } from "zod";
import { roomSlugSchema, senderClientIdSchema, uuidSchema } from "./common";

export const toggleSettlementPaidSchema = z
  .object({
    roomSlug: roomSlugSchema,
    actorParticipantId: uuidSchema,
    fromParticipantId: uuidSchema,
    toParticipantId: uuidSchema,
    amount: z
      .number()
      .int("Nominal transfer harus bilangan bulat.")
      .positive("Nominal transfer harus lebih dari 0."),
    isPaid: z.boolean(),
    expectedRevision: uuidSchema.optional(),
    senderClientId: senderClientIdSchema,
  })
  .superRefine((data, ctx) => {
    if (data.fromParticipantId === data.toParticipantId) {
      ctx.addIssue({
        code: "custom",
        path: ["toParticipantId"],
        message: "Pengirim dan penerima transfer tidak boleh orang yang sama.",
      });
    }
    if (
      data.actorParticipantId !== data.fromParticipantId &&
      data.actorParticipantId !== data.toParticipantId
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["actorParticipantId"],
        message: "Hanya pengirim atau penerima transfer yang dapat mengubah status lunas.",
      });
    }
  });

export type ToggleSettlementPaidInput = z.input<typeof toggleSettlementPaidSchema>;
