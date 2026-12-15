import { describe, expect, it } from "vitest";
import {
  cleanParticipantName,
  findParticipantWithSameName,
  listDuplicateParticipantNames,
  normalizeParticipantName,
} from "../participant-name";

describe("normalizeParticipantName", () => {
  it("menganggap sama nama yang hanya beda huruf kapital, spasi, aksen, dan tanda baca", () => {
    const variants = [
      "Budi",
      "BUDI",
      "budi",
      "  Budi  ",
      "Bu di",
      "Bu-di",
      "Budi.",
      "Bu_di",
      "B'udi",
      "Búdi",
      "Bu\u200Bdi",
      "Ｂｕｄｉ",
    ];
    for (const variant of variants) {
      expect(normalizeParticipantName(variant), variant).toBe("budi");
    }
    expect(normalizeParticipantName("Budi Santoso")).toBe(normalizeParticipantName("budisantoso"));
    expect(normalizeParticipantName("André")).toBe(normalizeParticipantName("Andre"));
    expect(normalizeParticipantName("Jo-Jo")).toBe(normalizeParticipantName("Jojo"));
  });

  it("tetap membedakan nama yang memang berbeda", () => {
    expect(normalizeParticipantName("Budi")).not.toBe(normalizeParticipantName("Budi S"));
    expect(normalizeParticipantName("Budi")).not.toBe(normalizeParticipantName("Budy"));
    expect(normalizeParticipantName("Rani")).not.toBe(normalizeParticipantName("Rina"));
    expect(normalizeParticipantName("Budi 2")).not.toBe(normalizeParticipantName("Budi"));
  });
});

describe("cleanParticipantName", () => {
  it("merapikan spasi dan karakter tak terlihat tanpa mengubah huruf kapital", () => {
    expect(cleanParticipantName("  Budi   Santoso \u200B")).toBe("Budi Santoso");
    expect(cleanParticipantName("JoJo")).toBe("JoJo");
  });
});

describe("findParticipantWithSameName", () => {
  const participants = [
    { id: "a", name: "Budi" },
    { id: "b", name: "Rani" },
  ];

  it("menemukan peserta dengan nama yang sama", () => {
    expect(findParticipantWithSameName("BUDI ", participants)?.id).toBe("a");
    expect(findParticipantWithSameName("Budi S", participants)).toBeNull();
    expect(findParticipantWithSameName("   ", participants)).toBeNull();
  });

  it("mengabaikan peserta yang sedang diedit", () => {
    expect(findParticipantWithSameName("budi", participants, "a")).toBeNull();
    expect(findParticipantWithSameName("rani", participants, "a")?.id).toBe("b");
  });
});

describe("listDuplicateParticipantNames", () => {
  it("mendaftar nama yang muncul lebih dari sekali", () => {
    expect(listDuplicateParticipantNames(["Budi", "budi.", "Rani", "", "Sari", "SARI"])).toEqual([
      "Budi",
      "Sari",
    ]);
    expect(listDuplicateParticipantNames(["Budi", "Budi S"])).toEqual([]);
  });
});
