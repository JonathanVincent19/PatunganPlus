import { describe, expect, it } from "vitest";
import {
  getActiveParticipantIds,
  getIdentityState,
  resolveHostParticipantId,
} from "../identity-lock";

const participants = [{ id: "host" }, { id: "rani" }, { id: "budi" }];

describe("resolveHostParticipantId", () => {
  const base = { demoMode: false, storedHostId: null, participants };

  it("memakai penanda Host yang tersimpan di browser pembuat room", () => {
    expect(resolveHostParticipantId({ ...base, storedHostId: "host" })).toBe("host");
  });

  it("tanpa penanda tidak ada Host, termasuk untuk tamu yang memilih nama pembuat room", () => {
    expect(resolveHostParticipantId(base)).toBeNull();
  });

  it("mode demo selalu Host", () => {
    expect(resolveHostParticipantId({ ...base, demoMode: true })).toBe("host");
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

it("mengabaikan penanda usang dan tidak memberi hak Host dari urutan atau identitas aktif", () => {
  const base = {demoMode:false, storedHostId:"rani", participants, ownerId:"host"};
  expect(resolveHostParticipantId({...base, hostVerified:false})).toBeNull();
  expect(resolveHostParticipantId({...base, hostVerified:true})).toBe("host");
  expect(resolveHostParticipantId({...base, ownerId:null, storedHostId:"hilang"})).toBeNull();
});
