import { z } from "zod";
import {
  roomSlugSchema,
  rupiahNonNegativeSchema,
  rupiahSignedSchema,
  senderClientIdSchema,
  uuidSchema,
} from "./common";

export const billItemInputSchema = z.object({
  id: uuidSchema.optional(),
  name: z
    .string()
    .trim()
    .min(1, "Nama item wajib diisi.")
    .max(120, "Nama item maksimal 120 karakter."),
  quantity: z
    .number()
    .int("Kuantitas item harus bilangan bulat.")
    .min(1, "Kuantitas item minimal 1.")
    .max(999, "Kuantitas item maksimal 999."),
  unitPrice: rupiahNonNegativeSchema,
  totalPrice: rupiahNonNegativeSchema,
});

export const saveBillSchema = z
  .object({
    roomSlug: roomSlugSchema,
    billId: uuidSchema.optional(),
    paidByParticipantId: uuidSchema,
    title: z
      .string()
      .trim()
      .min(1, "Judul struk wajib diisi.")
      .max(80, "Judul struk maksimal 80 karakter."),
    receiptImagePath: z.string().trim().min(1).max(300).nullable().optional(),
    taxAmount: rupiahNonNegativeSchema,
    serviceCharge: rupiahNonNegativeSchema,
    discountAmount: rupiahNonNegativeSchema,
    roundingAdjustment: rupiahSignedSchema,
    items: z
      .array(billItemInputSchema)
      .min(1, "Struk wajib memiliki minimal 1 item.")
      .max(200, "Maksimal 200 item per struk."),
    senderClientId: senderClientIdSchema,
  })
  .superRefine((data, ctx) => {
    const totals = computeBillTotals(data);
    if (data.discountAmount > totals.maxAllowedDiscount) {
      ctx.addIssue({
        code: "custom",
        path: ["discountAmount"],
        message: `Diskon maksimal Rp ${totals.maxAllowedDiscount.toLocaleString("id-ID")} (subtotal + pajak + service).`,
      });
    }
    if (totals.grandTotal < 0) {
      ctx.addIssue({
        code: "custom",
        path: ["roundingAdjustment"],
        message: "Grand total struk tidak boleh bernilai negatif.",
      });
    }
  });

export const deleteBillSchema = z.object({
  roomSlug: roomSlugSchema,
  billId: uuidSchema,
  senderClientId: senderClientIdSchema,
});

export const getReceiptSignedUrlSchema = z.object({
  roomSlug: roomSlugSchema,
  billId: uuidSchema,
});

export function getMaxAllowedDiscount(params: {
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
}): number {
  return params.subtotal + params.taxAmount + params.serviceCharge;
}

export function computeBillTotals(params: {
  items: ReadonlyArray<{ totalPrice: number }>;
  taxAmount: number;
  serviceCharge: number;
  discountAmount: number;
  roundingAdjustment: number;
}): {
  subtotal: number;
  maxAllowedDiscount: number;
  grandTotal: number;
} {
  const subtotal = params.items.reduce((acc, item) => acc + item.totalPrice, 0);
  const maxAllowedDiscount = getMaxAllowedDiscount({
    subtotal,
    taxAmount: params.taxAmount,
    serviceCharge: params.serviceCharge,
  });
  const grandTotal =
    subtotal +
    params.taxAmount +
    params.serviceCharge -
    params.discountAmount +
    params.roundingAdjustment;

  return {
    subtotal,
    maxAllowedDiscount,
    grandTotal,
  };
}

export type BillItemInput = z.input<typeof billItemInputSchema>;
export type SaveBillInput = z.input<typeof saveBillSchema>;
export type DeleteBillInput = z.input<typeof deleteBillSchema>;
export type GetReceiptSignedUrlInput = z.input<typeof getReceiptSignedUrlSchema>;
