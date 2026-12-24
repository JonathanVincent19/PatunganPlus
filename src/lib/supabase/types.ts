import type { Rupiah } from "@/lib/engine";

export const AVATAR_COLORS = [
  "emerald",
  "amber",
  "sky",
  "rose",
  "indigo",
  "teal",
  "orange",
  "slate",
] as const;

export type AvatarColor = (typeof AVATAR_COLORS)[number];

export interface RoomRecord {
  ownerId?: string | null;
  hostVerified?: boolean;
  billEditHistory?: BillEditNotice[];
  billEditRevision?: string;
  billEditNotice?: BillEditNotice | null;
  expiresAt?: string | null;
  everHadBill?: boolean;
  id: string;
  slug: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParticipantRecord {
  id: string;
  roomId: string;
  name: string;
  paymentMethod: string | null;
  paymentAccount: string | null;
  avatarColor: AvatarColor;
  createdAt: string;
}

export interface ItemClaimRecord {
  id: string;
  billItemId: string;
  participantId: string;
  shareCount: number;
  createdAt: string;
}

export interface BillItemRecord {
  id: string;
  billId: string;
  name: string;
  quantity: number;
  unitPrice: Rupiah;
  notes?: string;
  isTaxable?: boolean;
  hasService?: boolean;
  sharedFee?: boolean;
  unitPriceSen?: number;
  totalPriceSen?: number;
  totalPrice: Rupiah;
  sortOrder: number;
  claims: ItemClaimRecord[];
}

export interface BillRecord {
  id: string;
  roomId: string;
  additionalPayments?: { participantId: string; amount: number }[];
  paidByParticipantId: string;
  title: string;
  /** Hanya boolean agar raw storage path & Signed URL tidak dibocorkan di snapshot */
  hasReceiptImage: boolean;
  sen?: import("@/lib/engine/precision").SenCharges;
  subtotal: Rupiah;
  taxAmount: Rupiah;
  serviceCharge: Rupiah;
  discountAmount: Rupiah;
  roundingAdjustment: Rupiah;
  grandTotal: Rupiah;
  createdAt: string;
  updatedAt: string;
  items: BillItemRecord[];
}

export interface SettlementRecord {
  id: string;
  roomId: string;
  fromParticipantId: string;
  toParticipantId: string;
  amount: Rupiah;
  isPaid: boolean;
  paidAt: string | null;
  updatedAt: string;
}

export interface RoomSnapshot {
  room: RoomRecord;
  participants: ParticipantRecord[];
  bills: BillRecord[];
  settlements: SettlementRecord[];
}

export interface PaidTransferChange {
  fromId: string;
  toId: string;
  paidAmount: number;
  nextAmount: number | null;
}

export interface BillEditNotice {
  id: string;
  title: string;
  createdAt: string;
  transfers: PaidTransferChange[];
}

export interface FeedbackRow {
  id: string;
  created_at: string;
  kind: keyof typeof import("@/lib/validators/feedback").kinds;
  topic: keyof typeof import("@/lib/validators/feedback").topics;
  message: string;
  attachment: "none" | "ready";
  status: keyof typeof import("@/lib/validators/feedback").statuses;
  priority: keyof typeof import("@/lib/validators/feedback").priorities;
}

export interface FeedbackDetail extends FeedbackRow {
  context: keyof typeof import("@/lib/validators/feedback").contexts;
  error_code: string | null;
  device: string | null;
  app_version: string | null;
  email: string | null;
  note: string;
  revision: number;
}
