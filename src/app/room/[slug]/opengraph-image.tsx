import { ImageResponse } from "next/og";
import { BRAND_CONFIG } from "@/config/brand";
import { calculateRoomBalances, type EngineBill } from "@/lib/engine";
import { formatRupiah } from "@/lib/formatters/currency";
import { getRoomSnapshotBySlug } from "@/lib/supabase/room-queries";
import type { AvatarColor } from "@/lib/supabase/types";
import { roomSlugSchema } from "@/lib/validators/common";

export const runtime = "nodejs";
export const alt = "Ringkasan Room";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const OG_PASTEL_CHIPS: Record<AvatarColor, { bg: string; fg: string; border: string }> = {
  sky: { bg: "#DBEAFE", fg: "#1E40AF", border: "#BFDBFE" },
  indigo: { bg: "#EDE9FE", fg: "#5B21B6", border: "#DDD6FE" },
  rose: { bg: "#FFE4E6", fg: "#9F1239", border: "#FECDD3" },
  orange: { bg: "#FAE8FF", fg: "#86198F", border: "#F5D0FE" },
  teal: { bg: "#CFFAFE", fg: "#155E75", border: "#A5F3FC" },
  emerald: { bg: "#E0E7FF", fg: "#3730A3", border: "#C7D2FE" },
  slate: { bg: "#E2E8F0", fg: "#334155", border: "#CBD5E1" },
  amber: { bg: "#F2EEE6", fg: "#5F5A52", border: "#E7E0D5" },
};

function getInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? (trimmed[0]?.toUpperCase() ?? "?") : "?";
}

export default async function RoomOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let snapshot = null;
  try {
    snapshot = roomSlugSchema.safeParse(slug).success ? await getRoomSnapshotBySlug(slug) : null;
  } catch {
    snapshot = null;
  }

  if (!snapshot) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#FAF7F2",
            color: "#1C1A17",
            padding: "48px",
            fontFamily: "sans-serif",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "48px",
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            {BRAND_CONFIG.name}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: "16px",
              fontSize: "26px",
              color: "#5F5A52",
            }}
          >
            {BRAND_CONFIG.tagline}
          </div>
        </div>
      ),
      size,
    );
  }

  let isFullySettled = false;
  try {
    const engineBills: EngineBill[] = snapshot.bills.map((bill) => ({
      id: bill.id,
      title: bill.title,
      paidByParticipantId: bill.paidByParticipantId,
      subtotal: bill.subtotal,
      taxAmount: bill.taxAmount,
      serviceCharge: bill.serviceCharge,
      discountAmount: bill.discountAmount,
      roundingAdjustment: bill.roundingAdjustment,
      grandTotal: bill.grandTotal,
      items: bill.items.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        totalPrice: item.totalPrice,
        claims: item.claims.map((claim) => ({
          participantId: claim.participantId,
          shareCount: claim.shareCount,
        })),
      })),
    }));

    const settlementResult = calculateRoomBalances(
      snapshot.participants.map((p) => ({
        id: p.id,
        name: p.name,
        paymentMethod: p.paymentMethod,
        paymentAccount: p.paymentAccount,
      })),
      engineBills,
    );

    isFullySettled =
      settlementResult.isComplete &&
      settlementResult.transfers.length > 0 &&
      settlementResult.transfers.every((transfer) =>
        snapshot.settlements.some(
          (record) =>
            record.fromParticipantId === transfer.fromParticipantId &&
            record.toParticipantId === transfer.toParticipantId &&
            record.isPaid &&
            record.amount === transfer.amount,
        ),
      );
  } catch {
    isFullySettled = false;
  }

  const totalSpend = snapshot.bills.reduce((sum, bill) => sum + bill.grandTotal, 0);
  const visibleParticipants = snapshot.participants.slice(0, 5);
  const overflowCount = Math.max(0, snapshot.participants.length - visibleParticipants.length);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: isFullySettled ? "#ECFDF5" : "#FAF7F2",
          padding: "42px 64px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "28px",
              fontWeight: 800,
              color: "#1C1A17",
              letterSpacing: "-0.02em",
            }}
          >
            {BRAND_CONFIG.name}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "20px",
              color: isFullySettled ? "#047857" : "#8C857A",
              fontWeight: 600,
            }}
          >
            One-Link Room · Tanpa Login
          </div>
        </div>

        <div
          style={{
            position: "relative",
            width: "760px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#FFFFFF",
            border: isFullySettled ? "2px solid #A7F3D0" : "2px solid #E7E0D5",
            borderRadius: "28px",
            padding: "44px 48px",
            boxShadow: "0 12px 32px rgba(28, 26, 23, 0.06)",
          }}
        >
          {isFullySettled ? (
            <div
              style={{
                position: "absolute",
                top: "-22px",
                right: "-18px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "4px solid #047857",
                backgroundColor: "#ECFDF5",
                color: "#047857",
                borderRadius: "12px",
                padding: "8px 22px",
                fontSize: "28px",
                fontWeight: 800,
                letterSpacing: "0.1em",
                transform: "rotate(-6deg)",
              }}
            >
              LUNAS
            </div>
          ) : null}

          <div
            style={{
              display: "flex",
              fontSize: "22px",
              fontWeight: 600,
              color: isFullySettled ? "#047857" : "#5F5A52",
            }}
          >
            {isFullySettled ? "Semua udah lunas" : "Kamu diajak patungan"}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "12px",
              fontSize: "52px",
              fontWeight: 800,
              color: "#1C1A17",
              textAlign: "center",
              letterSpacing: "-0.02em",
            }}
          >
            {snapshot.room.title}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "16px",
              fontSize: "26px",
              fontWeight: 600,
              color: "#1C1A17",
            }}
          >
            {`${snapshot.bills.length} struk · ${snapshot.participants.length} orang · ${Number.isSafeInteger(totalSpend) ? formatRupiah(totalSpend) : "-"}`}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "12px",
              marginTop: "28px",
            }}
          >
            {visibleParticipants.map((participant) => {
              const chip = OG_PASTEL_CHIPS[participant.avatarColor];
              return (
                <div
                  key={participant.id}
                  style={{
                    width: "52px",
                    height: "52px",
                    borderRadius: "9999px",
                    backgroundColor: chip.bg,
                    color: chip.fg,
                    border: `2px solid ${chip.border}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "22px",
                    fontWeight: 700,
                  }}
                >
                  {getInitial(participant.name)}
                </div>
              );
            })}
            {overflowCount > 0 ? (
              <div
                style={{
                  minWidth: "52px",
                  height: "52px",
                  padding: "0 12px",
                  borderRadius: "9999px",
                  backgroundColor: "#047857",
                  color: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "20px",
                  fontWeight: 700,
                }}
              >
                {`+${overflowCount}`}
              </div>
            ) : null}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "30px",
              paddingTop: "22px",
              borderTop: isFullySettled ? "2px dashed #A7F3D0" : "2px dashed #E7E0D5",
              width: "100%",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: 700,
              color: "#047857",
            }}
          >
            {isFullySettled
              ? "✓ Beres. Sampai nongkrong berikutnya"
              : "Tap buat pilih pesananmu →"}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            fontSize: "18px",
            color: isFullySettled ? "#047857" : "#8C857A",
          }}
        >
          {BRAND_CONFIG.tagline}
        </div>
      </div>
    ),
    size,
  );
}
