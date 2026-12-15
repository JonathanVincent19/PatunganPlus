import { describe, expect, it } from "vitest";
import {
  getActiveParticipantIds,
  getIdentityState,
  HOST_FLAG_SINCE,
  resolveHostParticipantId,
} from "../identity-lock";

const participants = [{ id: "host" }, { id: "rani" }, { id: "budi" }];
const NEW_ROOM = new Date(Date.parse(HOST_FLAG_SINCE) + 60_000).toISOString();
const OLD_ROOM = new Date(Date.parse(HOST_FLAG_SINCE) - 60_000).toISOString();

describe("resolveHostParticipantId", () => {
  const base = { demoMode: false, storedHostId: null, savedIdentityId: null, participants };

  it("memakai penanda Host yang tersimpan di browser", () => {
    expect(
      resolveHostParticipantId({ ...base, storedHostId: "host", roomCreatedAt: NEW_ROOM }),
    ).toBe("host");
  });

  it("room baru tanpa penanda: tamu yang memilih nama Host tidak menjadi Host", () => {
    expect(
      resolveHostParticipantId({ ...base, savedIdentityId: "host", roomCreatedAt: NEW_ROOM }),
    ).toBeNull();
  });

  it("room lama: browser dengan identitas peserta pertama dianggap Host", () => {
    expect(
      resolveHostParticipantId({ ...base, savedIdentityId: "host", roomCreatedAt: OLD_ROOM }),
    ).toBe("host");
    expect(
      resolveHostParticipantId({ ...base, savedIdentityId: "rani", roomCreatedAt: OLD_ROOM }),
    ).toBeNull();
  });

  it("mode demo selalu Host", () => {
    expect(
      resolveHostParticipantId({ ...base, demoMode: true, roomCreatedAt: NEW_ROOM }),
    ).toBe("host");
  });
});

describe("getIdentityState", () => {
  it("tamu tanpa identitas boleh memilih, tamu dengan identitas terkunci", () => {
    expect(getIdentityState(null, null)).toMatchObject({
      isHost: false,
      canSwitchIdentity: true,
      selfParticipantId: null,
    });
    expect(getIdentityState(null, "rani")).toMatchObject({
      isHost: false,
      canSwitchIdentity: false,
      isActingAsOther: false,
      selfParticipantId: "rani",
    });
  });

  it("Host boleh berganti, tapi tidak bisa mengedit rekening saat bertindak sebagai orang lain", () => {
    expect(getIdentityState("host", "host")).toMatchObject({
      isHost: true,
      canSwitchIdentity: true,
      isActingAsOther: false,
      selfParticipantId: "host",
    });
    expect(getIdentityState("host", "rani")).toMatchObject({
      isHost: true,
      canSwitchIdentity: true,
      isActingAsOther: true,
      selfParticipantId: null,
    });
  });
});

describe("getActiveParticipantIds", () => {
  it("mengumpulkan pembayar struk dan peserta yang mengklaim item", () => {
    const ids = getActiveParticipantIds([
      {
        paidByParticipantId: "host",
        items: [{ claims: [{ participantId: "rani" }] }, { claims: [] }],
      },
    ]);
    expect([...ids].sort()).toEqual(["host", "rani"]);
  });
});
