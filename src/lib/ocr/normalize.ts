import { isSharedFee } from "@/lib/utils/receipt-review";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Format kasir Indonesia. Jangan mengubah pecahan, notasi ilmiah atau kelompok ambigu. */
export function readIdr(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isSafeInteger(value) ? value : undefined;
  if (typeof value !== "string") return;
  let text = value.trim().replace(/−/g, "-").replace(/,-$/, "").replace(/^(?:Rp\.?|IDR)\s*/i, "");
  const negative = /^-\s*[^-]+$|^[^-]+-$|^\([^-()]+\)$/.test(text);
  if (negative) text = text.replace(/^[-(]|[-)]$/g, "").trim().replace(/^Rp\.?\s*/i, "");
  else text = text.replace(/^\+/, "");
  if (!/^(?:\d+(?:[.,]00)?|\d{1,3}(?:\.\d{3})+(?:,00)?|\d{1,3}(?:,\d{3})+(?:\.00)?)$/.test(text)) return;
  const amount = Number(text.replace(/[.,]00$/, "").replace(/[.,]/g, ""));
  if (Number.isSafeInteger(amount)) return negative ? -amount : amount;
}

/** Baca karakter desimal langsung, tanpa perkalian bilangan pecahan JS. */
export function readSen(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (!Number.isInteger(value) && !/^-?\d+\.\d{1,2}$/.test(String(value))) return;
    value = String(value);
  }
  if (typeof value !== "string" || value.length > 64) return;
  let text = value.trim().replace(/−/g, "-").replace(/,-$/, "").replace(/^(?:Rp\.?|IDR)\s*/i, "");
  const negative = /^-\s*[^-]+$|^[^-]+-$|^\([^-()]+\)$/.test(text);
  if (negative) text = text.replace(/^[-(]|[-)]$/g, "").trim().replace(/^Rp\.?\s*/i, "");
  else text = text.replace(/^\+/, "");
  if (!/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?)$/.test(text)) return;
  const fraction = text.match(/[.,](\d{1,2})$/);
  const digits = text.slice(0, fraction?.index ?? text.length).replace(/[.,]/g, "");
  const sen = Number(digits + (fraction?.[1] ?? "").padEnd(2, "0"));
  if (Number.isSafeInteger(sen)) return negative && sen ? -sen : sen;
}

const voidLabel = /\b(?:void|cancel(?:led)?|batal)\b/i;
const key = (name: string) => name.replace(voidLabel, "").trim().toLowerCase();

/** Pulihkan baris yang masih terbaca sebelum validasi ketat. Tidak menebak angka buram. */
export function normalizeReceipt(input: unknown): unknown {
  if (!record(input) || !Array.isArray(input.items) || input.items.length > 250) return input;
  const warnings: string[] = [];
  const raw: Record<string, unknown> = { merchantName: null, receiptDate: null, confidence: "low", ...input };
  const fields = ["subtotal", "grandTotal", "taxAmount", "serviceCharge", "discountAmount", "roundingAdjustment", "paymentVoucher", "deliveryFee", "deliveryDiscount"];
  const fractional = (v: unknown) => !!((readSen(v) ?? 0) % 100);
  const inSen = fields.some(k => fractional(input[k])) ||
    input.items.some(i => record(i) && (fractional(i.totalPrice) || fractional(i.unitPrice)));
  raw.inSen = inSen;
  const money = inSen ? readSen : (value: unknown) => {
    const amount = readSen(value);
    return amount == null ? undefined : amount / 100;
  };
  for (const field of fields) {
    const value = raw[field];
    const nullable = field === "subtotal" || field === "grandTotal";
    const amount = money(value);
    if (amount === undefined || (amount < 0 && ["subtotal", "grandTotal", "taxAmount", "serviceCharge", "deliveryFee"].includes(field))) {
      if (value != null) warnings.push("Ada angka yang kurang jelas di bagian total. Cek foto struk.");
      raw[field] = nullable ? null : 0;
    } else if (field === "discountAmount" || field === "paymentVoucher" || field === "deliveryDiscount") raw[field] = Math.abs(amount);
    else raw[field] = amount;
  }
  const items: Record<string, unknown>[] = [];
  let promos = 0;
  for (const [i, source] of input.items.entries()) {
    if (!record(source)) {
      warnings.push("Baris " + (i + 1) + " tidak terbaca. Cek foto dan tambahkan bila perlu.");
      continue;
    }
    const name = typeof source.name === "string" ? source.name.trim() : "";
    const label = name.slice(0, 80) || "Baris " + (i + 1);
    if (!name) warnings.push(label + " perlu diberi nama.");
    const count = readIdr(source.quantity);
    const quantity = count && count > 0 && count <= 999 ? count : 1;
    const total = money(source.totalPrice);
    const unit = money(source.unitPrice);
    if (voidLabel.test(name)) {
      const matches = items.filter(item => key(String(item.name)) === key(name)
        && item.totalPrice === Math.abs(total ?? 0) && item.quantity === quantity);
      if (total && total < 0 && matches.length === 1) items.splice(items.indexOf(matches[0]!), 1);
      warnings.push(label + " ditandai batal. Cek kembali jumlah pesanan.");
      continue;
    }
    if (total !== undefined && total < 0) {
      if (/\b(disc(?:ount)?|diskon|promo|potongan)\b/i.test(name)) promos -= total;
      else warnings.push(label + " bernilai negatif dan belum dihitung. Cek potongannya.");
      continue;
    }
    const parent = items.at(-1);
    if (parent && total == null && !unit && /^(?:no add[- ]?on|less ice|tanpa |pedas |extra ice)/i.test(name)) {
      parent.notes = [parent.notes, label].filter(Boolean).join(", ").slice(0, 240);
      continue;
    }
    if (quantity !== count) warnings.push("Cek jumlah " + label + ", sementara diisi 1.");
    const price = total ?? (unit !== undefined && unit >= 0 ? unit * quantity : 0);
    if (total === undefined) warnings.push("Cek harga " + label + ". Total baris tidak terbaca.");
    if (name.length > 120) warnings.push(label + "… dipendekkan. Periksa nama item.");
    items.push({ isTaxable: typeof source.isTaxable === "boolean" ? source.isTaxable : undefined,
      hasService: typeof source.hasService === "boolean" ? source.hasService : undefined,
      sharedFee: typeof source.sharedFee === "boolean" ? source.sharedFee : isSharedFee(name),
      name: name.slice(0, 120) || label, quantity, totalPrice: price,
      unitPrice: unit !== undefined && unit >= 0 ? unit : Math.floor(price / quantity),
      notes: typeof source.notes === "string" && !/^\s*@\s*[\d.,]+\s*$/.test(source.notes) ? source.notes.slice(0, 240) : undefined });
  }
  const fee = Number(raw.deliveryFee);
  const reduction = Number(raw.deliveryDiscount);
  if (fee > 0 && !items.some(i => /ongkir|ongkos kirim|biaya pengiriman|delivery fee/i.test(String(i.name)))) {
    const net = Math.max(0, fee - reduction);
    if (net) items.push({ name: "Ongkir", sharedFee: true, quantity: 1, unitPrice: net, totalPrice: net });
  } else if (fee > 0) warnings.push("Cek ongkir yang juga terbaca sebagai item.");
  if (reduction > fee) warnings.push("Diskon ongkir melebihi ongkir. Periksa biaya antar.");
  if (promos) {
    if (!raw.discountAmount) raw.discountAmount = promos;
    warnings.push("Cek potongan promo agar tidak dihitung dua kali.");
  }
  if (typeof raw.merchantName === "string") raw.merchantName = raw.merchantName.slice(0, 80);
  if (!Array.isArray(raw.included)) delete raw.included;
  if (raw.handwritten == null) delete raw.handwritten;
  if (raw.handwritten) warnings.push("Nota tulis tangan. Cek singkatan, jumlah dan harga.");
  if (warnings.length && raw.confidence === "high") raw.confidence = "medium";
  const notes = Array.isArray(raw.warnings) ? raw.warnings.filter(w => typeof w === "string") : [];
  return { ...raw, items, warnings: [...new Set([...warnings, ...notes])].slice(0, 30).map(w => w.slice(0, 300)) };
}
