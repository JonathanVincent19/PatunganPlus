import "server-only";
import { verifyRoomHost } from "@/lib/security/room-host";
import { senChargesSchema } from "@/lib/validators/bill";
import { getSupabaseAdmin } from "./admin";
import {
  AVATAR_COLORS,
  type AvatarColor,
  type BillEditNotice,
  type BillItemRecord,
  type BillRecord,
  type ItemClaimRecord,
  type ParticipantRecord,
  type RoomRecord,
  type RoomSnapshot,
  type SettlementRecord,
} from "./types";

interface DbRoomRow {
  host_participant_id?: string | null;
  host_key_hash?: string | null;
  id: string;
  slug: string;
  title: string;
  created_at: string;
  updated_at: string;
  expires_at?: string | null;
  ever_had_bill?: boolean;
  bill_edit_history?: BillEditNotice[];
  bill_edit_revision?: string;
  bill_edit_notice?: BillEditNotice | null;
  cleanup_started_at?: string | null;
}

export async function wasShortRoomRemoved(slug: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().rpc("was_short_room_removed", { p_slug: slug });
  if (error?.code === "PGRST202") return false; // Migrasi 0005 belum tersedia.
  if (error) throw new Error("Gagal memeriksa status Room.");
  return data === true;
}

interface DbParticipantRow {
  id: string;
  room_id: string;
  name: string;
  payment_method: string | null;
  payment_account: string | null;
  avatar_color: string;
  created_at: string;
}

interface DbBillRow {
  charges_sen?: unknown;
  bill_payments?: { participant_id: string; amount: number | string }[];
  id: string;
  room_id: string;
  paid_by_participant_id: string;
  title: string;
  receipt_image_path: string | null;
  subtotal: number | string;
  tax_amount: number | string;
  service_charge: number | string;
  discount_amount: number | string;
  rounding_adjustment: number | string;
  grand_total: number | string;
  created_at: string;
  updated_at: string;
}

interface DbBillItemRow {
  unit_price_sen?: number | string | null;
  total_price_sen?: number | string | null;
  shared_fee?: boolean;
  has_service?: boolean;
  notes?: string | null;
  is_taxable?: boolean;
  id: string;
  bill_id: string;
  room_id: string;
  name: string;
  quantity: number | string;
  unit_price: number | string;
  total_price: number | string;
  sort_order: number | string;
}

interface DbItemClaimRow {
  id: string;
  bill_item_id: string;
  participant_id: string;
  room_id: string;
  share_count: number | string;
  created_at: string;
}

interface DbSettlementRow {
  id: string;
  room_id: string;
  from_participant_id: string;
  to_participant_id: string;
  amount: number | string;
  is_paid: boolean;
  paid_at: string | null;
  updated_at: string;
}

function toSafeInt(value: number | string, fieldName: string): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(num)) {
    throw new Error(`Nilai kolom ${fieldName} bukan integer aman: ${String(value)}`);
  }
  return num === 0 ? 0 : num;
}

function normalizeAvatarColor(raw: string): AvatarColor {
  if ((AVATAR_COLORS as readonly string[]).includes(raw)) {
    return raw as AvatarColor;
  }
  return "emerald";
}

/**
 * Mengambil metadata dasar Room berdasarkan slug URL.
 */
export async function getRoomBySlug(slug: string): Promise<RoomRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("rooms")
    // Kompatibel dengan database sebelum 0004. Hanya field eksplisit di bawah masuk snapshot.
    .select("*")
    .eq("slug", slug)
    .maybeSingle<DbRoomRow>();

  if (error) {
    throw new Error(`Gagal memuat Room: ${error.message}`);
  }
  if (!data || data.cleanup_started_at) {
    return null;
  }

  return {
    ownerId: data.host_participant_id,
    hostVerified: data.host_participant_id ? await verifyRoomHost(data.slug, data.host_key_hash) : false,
    id: data.id,
    slug: data.slug,
    title: data.title,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    billEditHistory: data.bill_edit_history,
    billEditRevision: data.bill_edit_revision,
    billEditNotice: data.bill_edit_notice,
    expiresAt: data.expires_at ?? null,
    everHadBill: data.ever_had_bill ?? false,
  };
}

async function readRoomRows<T>(
  readPage: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let start = 0; ; start += pageSize) {
    const page = await readPage(start, start + pageSize - 1);
    if (page.error || !page.data) return page;
    rows.push(...page.data);
    if (page.data.length < pageSize) return { data: rows, error: null };
  }
}

/**
 * Memuat snapshot lengkap Room (peserta, struk, item, klaim, settlement) tanpa membuat Signed URL.
 */
export async function getRoomSnapshotBySlug(slug: string, checkRevision = false): Promise<RoomSnapshot | null> {
  const room = await getRoomBySlug(slug);
  if (!room) {
    return null;
  }

  const supabase = getSupabaseAdmin();
  const [participantsRes, billsRes, billItemsRes, claimsRes, settlementsRes] = await Promise.all([
    supabase
      .from("participants")
      .select("id, room_id, name, payment_method, payment_account, avatar_color, created_at")
      .eq("room_id", room.id)
      .order("created_at", { ascending: true }),
    (room.billEditHistory
      ? supabase.from("bills").select("*, bill_payments(participant_id,amount)")
      : supabase.from("bills").select("*"))
      .eq("room_id", room.id)
      .order("created_at", { ascending: true }),
    readRoomRows<DbBillItemRow>((start, end) => supabase
      .from("bill_items")
      .select("*")
      .eq("room_id", room.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id")
      .range(start, end)),
    readRoomRows<DbItemClaimRow>((start, end) => supabase
      .from("item_claims")
      .select("id, bill_item_id, participant_id, room_id, share_count, created_at")
      .eq("room_id", room.id)
      .order("created_at", { ascending: true })
      .order("id")
      .range(start, end)),
    readRoomRows<DbSettlementRow>((start, end) => supabase
      .from("settlements")
      .select(
        "id, room_id, from_participant_id, to_participant_id, amount, is_paid, paid_at, updated_at",
      )
      .eq("room_id", room.id)
      .order("id")
      .range(start, end)),
  ]);

  if (checkRevision && room.billEditRevision) {
    const current = await getRoomBySlug(slug);
    if (!current || current.billEditRevision !== room.billEditRevision) {
      throw new Error("BILL_EDIT_CONFLICT");
    }
  }

  if (participantsRes.error) {
    throw new Error(`Gagal memuat peserta: ${participantsRes.error.message}`);
  }
  if (billsRes.error) {
    throw new Error(`Gagal memuat struk: ${billsRes.error.message}`);
  }
  if (billItemsRes.error) {
    throw new Error(`Gagal memuat item struk: ${billItemsRes.error.message}`);
  }
  if (claimsRes.error) {
    throw new Error(`Gagal memuat klaim item: ${claimsRes.error.message}`);
  }
  if (settlementsRes.error) {
    throw new Error(`Gagal memuat status settlement: ${settlementsRes.error.message}`);
  }

  const participants: ParticipantRecord[] = ((participantsRes.data ?? []) as DbParticipantRow[]).map(
    (row) => ({
      id: row.id,
      roomId: row.room_id,
      name: row.name,
      paymentMethod: row.payment_method,
      paymentAccount: row.payment_account,
      avatarColor: normalizeAvatarColor(row.avatar_color),
      createdAt: row.created_at,
    }),
  );

  const claimsByItemId = new Map<string, ItemClaimRecord[]>();
  for (const row of (claimsRes.data ?? []) as DbItemClaimRow[]) {
    const list = claimsByItemId.get(row.bill_item_id) ?? [];
    list.push({
      id: row.id,
      billItemId: row.bill_item_id,
      participantId: row.participant_id,
      shareCount: toSafeInt(row.share_count, "item_claims.share_count"),
      createdAt: row.created_at,
    });
    claimsByItemId.set(row.bill_item_id, list);
  }

  const itemsByBillId = new Map<string, BillItemRecord[]>();
  for (const row of (billItemsRes.data ?? []) as DbBillItemRow[]) {
    const list = itemsByBillId.get(row.bill_id) ?? [];
    list.push({
      id: row.id,
      billId: row.bill_id,
      name: row.name,
      quantity: toSafeInt(row.quantity, "bill_items.quantity"),
      unitPriceSen: row.unit_price_sen == null ? undefined : toSafeInt(row.unit_price_sen, "unit_price_sen"),
      totalPriceSen: row.total_price_sen == null ? undefined : toSafeInt(row.total_price_sen, "total_price_sen"),
      unitPrice: toSafeInt(row.unit_price, "bill_items.unit_price"),
      notes: row.notes ?? undefined,
      isTaxable: row.is_taxable,
      hasService: row.has_service,
      sharedFee: row.shared_fee,
      totalPrice: toSafeInt(row.total_price, "bill_items.total_price"),
      sortOrder: toSafeInt(row.sort_order, "bill_items.sort_order"),
      claims: claimsByItemId.get(row.id) ?? [],
    });
    itemsByBillId.set(row.bill_id, list);
  }

  const bills: BillRecord[] = ((billsRes.data ?? []) as DbBillRow[]).map((row) => ({
    id: row.id,
    roomId: row.room_id,
    additionalPayments: row.bill_payments?.map(p => ({
      participantId: p.participant_id, amount: toSafeInt(p.amount, "bill_payments.amount"),
    })),
    paidByParticipantId: row.paid_by_participant_id,
    title: row.title,
    hasReceiptImage: Boolean(row.receipt_image_path && row.receipt_image_path.trim().length > 0),
    sen: row.charges_sen == null ? undefined : senChargesSchema.parse(row.charges_sen),
    subtotal: toSafeInt(row.subtotal, "bills.subtotal"),
    taxAmount: toSafeInt(row.tax_amount, "bills.tax_amount"),
    serviceCharge: toSafeInt(row.service_charge, "bills.service_charge"),
    discountAmount: toSafeInt(row.discount_amount, "bills.discount_amount"),
    roundingAdjustment: toSafeInt(row.rounding_adjustment, "bills.rounding_adjustment"),
    grandTotal: toSafeInt(row.grand_total, "bills.grand_total"),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: itemsByBillId.get(row.id) ?? [],
  }));

  const settlements: SettlementRecord[] = ((settlementsRes.data ?? []) as DbSettlementRow[]).map(
    (row) => ({
      id: row.id,
      roomId: row.room_id,
      fromParticipantId: row.from_participant_id,
      toParticipantId: row.to_participant_id,
      amount: toSafeInt(row.amount, "settlements.amount"),
      isPaid: row.is_paid,
      paidAt: row.paid_at,
      updatedAt: row.updated_at,
    }),
  );

  return {
    room,
    participants,
    bills,
    settlements,
  };
}

/**
 * Guard anti-IDOR: memastikan participantId benar-benar milik roomId aktif.
 */
export async function assertParticipantInRoom(
  roomId: string,
  participantId: string,
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("participants")
    .select("id")
    .eq("id", participantId)
    .eq("room_id", roomId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memverifikasi peserta: ${error.message}`);
  }
  return Boolean(data);
}

/**
 * Guard anti-IDOR: memastikan billId benar-benar milik roomId aktif.
 */
export async function assertBillInRoom(roomId: string, billId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("bills")
    .select("id")
    .eq("id", billId)
    .eq("room_id", roomId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memverifikasi struk: ${error.message}`);
  }
  return Boolean(data);
}

/**
 * Guard anti-IDOR: memastikan billItemId benar-benar milik roomId aktif.
 */
export async function assertBillItemInRoom(roomId: string, billItemId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("bill_items")
    .select("id")
    .eq("id", billItemId)
    .eq("room_id", roomId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memverifikasi item struk: ${error.message}`);
  }
  return Boolean(data);
}
