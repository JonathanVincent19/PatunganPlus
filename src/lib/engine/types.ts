/** Nominal Rupiah (IDR) wajib integer aman (Number.isSafeInteger). */
export type Rupiah = number;

export const UNCLAIMED_BUCKET_ID = "__UNCLAIMED__" as const;

export interface WeightedEntry {
  id: string;
  /** Bobot integer >= 0 */
  weight: number;
}

export interface EngineParticipant {
  id: string;
  name: string;
  paymentMethod?: string | null;
  paymentAccount?: string | null;
}

export interface EngineItemClaim {
  participantId: string;
  /** Jumlah porsi integer >= 1 */
  shareCount: number;
}

export interface EngineBillItem {
  id: string;
  name: string;
  /** Kuantitas integer >= 1 */
  quantity: number;
  /** Sumber kebenaran harga baris (integer >= 0) */
  isTaxable?: boolean;
  hasService?: boolean;
  sharedFee?: boolean;
  unitPriceSen?: number;
  totalPriceSen?: number;
  totalPrice: Rupiah;
  claims: EngineItemClaim[];
}

export interface EngineBill {
  id: string;
  title: string;
  additionalPayments?: { participantId: string; amount: number }[];
  paidByParticipantId: string;
  sen?: import("@/lib/engine/precision").SenCharges;
  subtotal: Rupiah;
  taxAmount: Rupiah;
  serviceCharge: Rupiah;
  discountAmount: Rupiah;
  /** Pembulatan POS, boleh negatif atau positif integer */
  roundingAdjustment: Rupiah;
  grandTotal: Rupiah;
  items: EngineBillItem[];
}

export interface ParticipantBillBreakdown {
  participantId: string;
  itemsSubtotal: Rupiah;
  taxShare: Rupiah;
  serviceShare: Rupiah;
  /** Nilai positif yang dikurangkan dari grossShare */
  discountShare: Rupiah;
  /** Boleh negatif atau positif integer */
  roundingShare: Rupiah;
  /** itemsSubtotal + taxShare + serviceShare - discountShare + roundingShare */
  total: Rupiah;
}

export interface BillSplitResult {
  billId: string;
  grandTotal: Rupiah;
  participantBreakdowns: Record<string, ParticipantBillBreakdown>;
  unclaimedSubtotal: Rupiah;
  unclaimedTax: Rupiah;
  unclaimedService: Rupiah;
  unclaimedDiscount: Rupiah;
  unclaimedRounding: Rupiah;
  unclaimedTotal: Rupiah;
  unclaimedItemIds: string[];
  isFullyClaimed: boolean;
}

export interface ParticipantBalanceSummary {
  participantId: string;
  totalPaid: Rupiah;
  unclaimedPaidAmount: Rupiah;
  /** totalPaid - unclaimedPaidAmount */
  effectivePaid: Rupiah;
  totalOwed: Rupiah;
  /** effectivePaid - totalOwed (+ kreditur, - debitur) */
  netBalance: Rupiah;
}

export interface SimplifiedTransfer {
  fromParticipantId: string;
  toParticipantId: string;
  /** Integer > 0 */
  amount: Rupiah;
}

export interface RoomSettlementResult {
  billResults: BillSplitResult[];
  participantBalances: ParticipantBalanceSummary[];
  transfers: SimplifiedTransfer[];
  totalRoomSpend: Rupiah;
  totalUnclaimed: Rupiah;
  isComplete: boolean;
  /** true jika >= 2 pembayar unik pada struk di room */
  isExpenseMediatorActive: boolean;
}
