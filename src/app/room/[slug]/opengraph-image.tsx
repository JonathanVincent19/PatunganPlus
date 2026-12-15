import { ImageResponse } from "next/og";
import { BRAND_CONFIG } from "@/config/brand";
import { calculateRoomBalances, type EngineBill } from "@/lib/engine";
import { formatRupiah } from "@/lib/formatters/currency";
import { loadOgFonts, loadOgLogoDataUri } from "@/lib/og/assets";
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

const FONT_FAMILY = '"Plus Jakarta Sans", sans-serif';

/** Ukuran judul menyesuaikan panjang teks agar tetap muat di dua baris. */
function getTitleFontSize(title: string): number {
  const length = title.length;
  if (length <= 12) return 88;
  if (length <= 22) return 72;
  if (length <= 36) return 58;
  return 46;
}

/** Ukuran nominal menyesuaikan panjang teks agar muat di kolom struk. */
function getAmountFontSize(text: string): number {
  if (text.length <= 10) return 50;
  if (text.length <= 13) return 40;
  return 32;
}

const ZIGZAG_TOOTH = 18;
const TICKET_WIDTH = 360;
const ZIGZAG_POINTS = (() => {
  const teeth = TICKET_WIDTH / ZIGZAG_TOOTH;
  const points: string[] = ["0,0"];
  for (let i = 0; i < teeth; i += 1) {
    points.push(`${i * ZIGZAG_TOOTH + ZIGZAG_TOOTH / 2},14`, `${(i + 1) * ZIGZAG_TOOTH},0`);
  }
  return points.join(" ");
})();

function ArrowIcon({ color }: { color: string }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
      <path
        d="M5 12h14M13 6l6 6-6 6"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CheckIcon({ color }: { color: string }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
      <path
        d="M5 12.5l4.5 4.5L19 7.5"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BrandBadge({ logo, size: badgeSize }: { logo: string | null; size: number }) {
  return (
    <div
      style={{
        width: `${badgeSize}px`,
        height: `${badgeSize}px`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderRadius: "9999px",
        backgroundColor: "#FFFFFF",
        border: "2px solid #E7E0D5",
      }}
    >
      {logo ? (
        <img
          src={logo}
          alt=""
          width={badgeSize + 8}
          height={badgeSize + 8}
          style={{ width: `${badgeSize + 8}px`, height: `${badgeSize + 8}px` }}
        />
      ) : (
        <div style={{ display: "flex", fontSize: `${badgeSize * 0.5}px`, fontWeight: 800, color: "#047857" }}>
          P
        </div>
      )}
    </div>
  );
}

export default async function RoomOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [fonts, logo] = await Promise.all([loadOgFonts(), loadOgLogoDataUri()]);
  const imageOptions = { ...size, ...(fonts.length > 0 ? { fonts } : {}) };
  const fontFamily = fonts.length > 0 ? FONT_FAMILY : "sans-serif";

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
            fontFamily,
          }}
        >
          <BrandBadge logo={logo} size={150} />
          <div
            style={{
              display: "flex",
              marginTop: "28px",
              fontSize: "64px",
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            {BRAND_CONFIG.name}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: "12px",
              fontSize: "28px",
              fontWeight: 500,
              color: "#047857",
            }}
          >
            {BRAND_CONFIG.tagline}
          </div>
        </div>
      ),
      imageOptions,
    );
  }

  let isFullySettled = false;
  let transferCount: number | null = null;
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
    if (settlementResult.isComplete && snapshot.bills.length > 0) {
      transferCount = settlementResult.transfers.length;
    }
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
    transferCount = null;
  }

  const totalSpend = snapshot.bills.reduce((sum, bill) => sum + bill.grandTotal, 0);
  const totalText = Number.isSafeInteger(totalSpend) ? formatRupiah(totalSpend) : "-";
  const visibleParticipants = snapshot.participants.slice(0, 6);
  const overflowCount = Math.max(0, snapshot.participants.length - visibleParticipants.length);
  const rawTitle = snapshot.room.title;
  const title = rawTitle.length > 56 ? `${rawTitle.slice(0, 55).trimEnd()}…` : rawTitle;

  const accent = "#047857";
  const accentDeep = "#063B2B";
  const pageBackground = isFullySettled ? "#ECFDF5" : "#FAF7F2";
  const eyebrow = isFullySettled ? "SEMUA UDAH LUNAS" : "KAMU DIAJAK PATUNGAN";
  const ctaText = isFullySettled ? "Beres. Sampai nongkrong berikutnya" : "Tap buat pilih pesananmu";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          backgroundColor: pageBackground,
          fontFamily,
          color: "#1C1A17",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: "-190px",
            right: "-150px",
            width: "640px",
            height: "640px",
            borderRadius: "9999px",
            backgroundColor: "#D1FAE5",
            opacity: 0.75,
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-130px",
            left: "-90px",
            width: "360px",
            height: "360px",
            borderRadius: "9999px",
            backgroundColor: isFullySettled ? "#D1FAE5" : "#F2EEE6",
          }}
        />

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "720px",
            height: "100%",
            padding: "56px 0 56px 72px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <BrandBadge logo={logo} size={64} />
            <div
              style={{
                display: "flex",
                marginLeft: "16px",
                fontSize: "34px",
                fontWeight: 800,
                letterSpacing: "-0.02em",
              }}
            >
              {BRAND_CONFIG.name}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                display: "flex",
                alignSelf: "flex-start",
                padding: "10px 20px",
                borderRadius: "9999px",
                backgroundColor: "#D1FAE5",
                color: "#065F46",
                fontSize: "20px",
                fontWeight: 700,
                letterSpacing: "0.08em",
              }}
            >
              {eyebrow}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: "22px",
                maxWidth: "640px",
                maxHeight: `${Math.round(getTitleFontSize(title) * 2.2)}px`,
                overflow: "hidden",
                fontSize: `${getTitleFontSize(title)}px`,
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: "-0.03em",
                wordBreak: "break-word",
              }}
            >
              {title}
            </div>
            <div style={{ display: "flex", alignItems: "center", marginTop: "30px" }}>
              {visibleParticipants.map((participant, index) => {
                const chip = OG_PASTEL_CHIPS[participant.avatarColor];
                return (
                  <div
                    key={participant.id}
                    style={{
                      width: "60px",
                      height: "60px",
                      marginLeft: index === 0 ? "0px" : "-14px",
                      borderRadius: "9999px",
                      backgroundColor: chip.bg,
                      color: chip.fg,
                      border: `4px solid ${pageBackground}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "24px",
                      fontWeight: 800,
                    }}
                  >
                    {getInitial(participant.name)}
                  </div>
                );
              })}
              {overflowCount > 0 ? (
                <div
                  style={{
                    height: "60px",
                    minWidth: "60px",
                    marginLeft: "-14px",
                    padding: "0 14px",
                    borderRadius: "9999px",
                    backgroundColor: accent,
                    color: "#FFFFFF",
                    border: `4px solid ${pageBackground}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "22px",
                    fontWeight: 700,
                  }}
                >
                  {`+${overflowCount}`}
                </div>
              ) : null}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              alignItems: "center",
              padding: "16px 28px",
              borderRadius: "9999px",
              backgroundColor: accent,
              color: "#FFFFFF",
              fontSize: "26px",
              fontWeight: 700,
            }}
          >
            <div style={{ display: "flex" }}>{ctaText}</div>
            <div style={{ display: "flex", marginLeft: "12px" }}>
              {isFullySettled ? <CheckIcon color="#FFFFFF" /> : <ArrowIcon color="#FFFFFF" />}
            </div>
          </div>
        </div>

        <div
          style={{
            position: "relative",
            display: "flex",
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: `${TICKET_WIDTH}px`,
              transform: "rotate(3deg)",
              position: "relative",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: "#FFFFFF",
                borderTopLeftRadius: "22px",
                borderTopRightRadius: "22px",
                padding: "34px 30px 24px 30px",
                boxShadow: "0 20px 44px rgba(6, 59, 43, 0.14)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: "18px",
                  fontWeight: 700,
                  letterSpacing: "0.12em",
                  color: "#8C857A",
                }}
              >
                RINGKASAN ROOM
              </div>
              <div
                style={{
                  display: "flex",
                  marginTop: "22px",
                  fontSize: "20px",
                  fontWeight: 500,
                  color: "#5F5A52",
                }}
              >
                Total pengeluaran
              </div>
              <div
                style={{
                  display: "flex",
                  marginTop: "4px",
                  fontSize: `${getAmountFontSize(totalText)}px`,
                  fontWeight: 800,
                  letterSpacing: "-0.03em",
                  color: accentDeep,
                }}
              >
                {totalText}
              </div>
              <div
                style={{
                  display: "flex",
                  marginTop: "22px",
                  borderTop: "3px dashed #E7E0D5",
                }}
              />
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginTop: "20px",
                  fontSize: "24px",
                  fontWeight: 500,
                  color: "#5F5A52",
                }}
              >
                <div style={{ display: "flex" }}>Struk</div>
                <div style={{ display: "flex", fontWeight: 800, color: "#1C1A17" }}>
                  {String(snapshot.bills.length)}
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginTop: "12px",
                  fontSize: "24px",
                  fontWeight: 500,
                  color: "#5F5A52",
                }}
              >
                <div style={{ display: "flex" }}>Peserta</div>
                <div style={{ display: "flex", fontWeight: 800, color: "#1C1A17" }}>
                  {String(snapshot.participants.length)}
                </div>
              </div>
              {transferCount !== null && transferCount > 0 ? (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginTop: "24px",
                    padding: "12px 0",
                    borderRadius: "14px",
                    backgroundColor: "#ECFDF5",
                    color: "#065F46",
                    fontSize: "22px",
                    fontWeight: 700,
                  }}
                >
                  {`Cuma ${transferCount} transfer`}
                </div>
              ) : null}
            </div>
            <svg
              width={TICKET_WIDTH}
              height="14"
              viewBox={`0 0 ${TICKET_WIDTH} 14`}
              style={{ display: "flex" }}
            >
              <polygon points={ZIGZAG_POINTS} fill="#FFFFFF" />
            </svg>
            {isFullySettled ? (
              <div
                style={{
                  position: "absolute",
                  top: "-50px",
                  right: "-30px",
                  display: "flex",
                  border: `5px solid ${accent}`,
                  backgroundColor: "#ECFDF5",
                  color: accent,
                  borderRadius: "14px",
                  padding: "6px 22px",
                  fontSize: "34px",
                  fontWeight: 800,
                  letterSpacing: "0.1em",
                  transform: "rotate(-10deg)",
                }}
              >
                LUNAS
              </div>
            ) : null}
          </div>
        </div>
      </div>
    ),
    imageOptions,
  );
}
