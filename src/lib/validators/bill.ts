import { exactSubtotal, projectCharges, wholeIdr } from "@/lib/engine/precision";
import { z } from "zod";
import {
  roomSlugSchema,
  rupiahNonNegativeSchema,
  rupiahSignedSchema,
  senderClientIdSchema,
  uuidSchema,
} from "./common";
import {
  MAX_BILL_GRAND_TOTAL,
  MAX_ITEMS_PER_BILL,
  MAX_PARTICIPANTS_PER_ROOM,
  MAX_ROUNDING_ABS,
  MAX_RUPIAH_FIELD,
} from "./limits";

const MAX_RUPIAH_MESSAGE = `Nominal maksimal Rp ${MAX_RUPIAH_FIELD.toLocaleString("id-ID")} per kolom.`;
const UUID_SOURCE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const RECEIPT_PATH_PATTERN = new RegExp(`^(${UUID_SOURCE})/${UUID_SOURCE}\\.(?:jpg|png|webp|heic|heif)$`);

/**
 * Path foto struk hanya sah jika persis `<room.id>/<uuid>.<ext>`, yaitu bentuk yang dibuat
 * oleh route upload. Pola ketat ini menolak segmen tambahan, `..`, dan path ter-encode.
 */
export function isReceiptPathForRoom(path: string, roomId: string): boolean {
  const match = RECEIPT_PATH_PATTERN.exec(path);
  return match !== null && match[1] === roomId.toLowerCase();
}

const senField = z.number().int().nonnegative().max(MAX_RUPIAH_FIELD * 100);
export const senChargesSchema = z.object({
  taxAmount: senField, serviceCharge: senField, discountAmount: senField,
  roundingAdjustment: z.number().int().min(-MAX_ROUNDING_ABS * 100).max(MAX_ROUNDING_ABS * 100),
});

export const billItemInputSchema = z.object({
  totalPriceSen: senField.optional(),
  unitPriceSen: senField.optional(),
  notes: z.string().trim().max(240).optional(),
  isTaxable: z.boolean().optional(),
  hasService: z.boolean().optional(),
  sharedFee: z.boolean().optional(),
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
  unitPrice: rupiahNonNegativeSchema.max(MAX_RUPIAH_FIELD, MAX_RUPIAH_MESSAGE),
  totalPrice: rupiahNonNegativeSchema.max(MAX_RUPIAH_FIELD, MAX_RUPIAH_MESSAGE),
  splitOwners: z.array(z.object({
    participantId: uuidSchema,
    shareCount: z.number().int().min(1).max(99),
  })).max(MAX_PARTICIPANTS_PER_ROOM).optional(),
});

export const saveBillSchema = z
  .object({
    roomSlug: roomSlugSchema,
    billId: uuidSchema.optional(),
    sen: senChargesSchema.optional(),
    paidByParticipantId: uuidSchema,
    additionalPayments: z.array(z.object({
      participantId: uuidSchema, amount: z.number().int().positive().max(MAX_BILL_GRAND_TOTAL),
    })).max(MAX_PARTICIPANTS_PER_ROOM - 1).optional(),
    title: z
      .string()
      .trim()
      .min(1, "Judul struk wajib diisi.")
      .max(80, "Judul struk maksimal 80 karakter."),
    receiptImagePath: z.string().trim().min(1).max(120).nullable().optional(),
    taxAmount: rupiahNonNegativeSchema.max(MAX_RUPIAH_FIELD, MAX_RUPIAH_MESSAGE),
    serviceCharge: rupiahNonNegativeSchema.max(MAX_RUPIAH_FIELD, MAX_RUPIAH_MESSAGE),
    discountAmount: rupiahNonNegativeSchema.max(MAX_RUPIAH_FIELD, MAX_RUPIAH_MESSAGE),
    roundingAdjustment: rupiahSignedSchema
      .min(-MAX_ROUNDING_ABS, `Pembulatan maksimal ±Rp ${MAX_ROUNDING_ABS.toLocaleString("id-ID")}.`)
      .max(MAX_ROUNDING_ABS, `Pembulatan maksimal ±Rp ${MAX_ROUNDING_ABS.toLocaleString("id-ID")}.`),
    items: z
      .array(billItemInputSchema)
      .min(1, "Struk wajib memiliki minimal 1 item.")
      .max(MAX_ITEMS_PER_BILL, `Maksimal ${MAX_ITEMS_PER_BILL} item per struk.`),
    senderClientId: senderClientIdSchema,
    expectedRevision: uuidSchema.optional(),
    confirmPaidChanges: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const seenItemIds = new Set<string>();
    data.items.forEach((item, index) => {
      if ((item.totalPriceSen != null || item.unitPriceSen != null) &&
          (!data.sen || item.unitPriceSen == null || item.totalPriceSen == null ||
           wholeIdr(item.unitPriceSen) !== item.unitPrice || wholeIdr(item.totalPriceSen) !== item.totalPrice)) {
        ctx.addIssue({code:"custom", path:["items",index], message:"Periksa pecahan harga item."});
      }
      if (!item.id) return;
      const normalizedId = item.id.toLowerCase();
      if (seenItemIds.has(normalizedId)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "id"],
          message: "ID item duplikat dalam satu struk.",
        });
      }
      seenItemIds.add(normalizedId);
    });
    if (data.sen) {
      const projected = projectCharges(data.items, data.sen);
      const gross = exactSubtotal(data.items) + data.sen.taxAmount + data.sen.serviceCharge;
      const net = gross - data.sen.discountAmount + data.sen.roundingAdjustment;
      if (data.sen.discountAmount > gross || net < 0 || net > MAX_BILL_GRAND_TOTAL * 100 ||
          projected.taxAmount !== data.taxAmount || projected.serviceCharge !== data.serviceCharge ||
          projected.discountAmount !== data.discountAmount || projected.roundingAdjustment !== data.roundingAdjustment) {
        ctx.addIssue({code:"custom", path:["sen"], message:"Rincian sen tidak cocok dengan total struk."});
      }
    }
    const totals = computeBillTotals(data);
    if (
      !Number.isSafeInteger(totals.subtotal) ||
      !Number.isSafeInteger(totals.grandTotal) ||
      totals.grandTotal > MAX_BILL_GRAND_TOTAL
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: `Total struk maksimal Rp ${MAX_BILL_GRAND_TOTAL.toLocaleString("id-ID")}.`,
      });
      return;
    }
    if (((data.sen?.taxAmount ?? data.taxAmount) && !data.items.some(i => !i.sharedFee && i.isTaxable !== false))
      || ((data.sen?.serviceCharge ?? data.serviceCharge) && !data.items.some(i => !i.sharedFee && i.hasService !== false))) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "Pilih item yang dikenai pajak atau service." });
    }
    const payments = data.additionalPayments ?? [];
    if (new Set([data.paidByParticipantId, ...payments.map(p => p.participantId)].map(id => id.toLowerCase())).size !== payments.length + 1 ||
        (payments.length && payments.reduce((sum, p) => sum + p.amount, 0) >= totals.grandTotal)) {
      ctx.addIssue({ code: "custom", path: ["additionalPayments"],
        message: "Pembayar harus berbeda dan total DP harus kurang dari total struk." });
    }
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

export const splitBillItemSchema = z.object({
  roomSlug: roomSlugSchema,
  billId: uuidSchema,
  itemId: uuidSchema,
  separated: z.union([z.number().int().min(1).max(998), z.literal("all")]),
  owners: z.array(z.array(uuidSchema).max(MAX_PARTICIPANTS_PER_ROOM)).min(2).max(MAX_ITEMS_PER_BILL),
  expectedRevision: uuidSchema,
  confirmPaidChanges: z.boolean().optional(),
  senderClientId: senderClientIdSchema,
});
export type SplitBillItemInput = z.input<typeof splitBillItemSchema>;
