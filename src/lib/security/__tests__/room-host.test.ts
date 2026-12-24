import { expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string,string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) => ({value:jar.get(key)}),
    set: (key: string, value: string) => jar.set(key,value),
  }),
}));
import { prepareRoomHost, verifyRoomHost } from "../room-host";

it("bukti Host hanya berlaku untuk browser dan Room yang tepat", async () => {
  const digest = await prepareRoomHost();
  const hash = digest("ruang-pertama");
  expect(await verifyRoomHost("ruang-pertama",hash)).toBe(true);
  expect(await verifyRoomHost("ruang-lain",hash)).toBe(false);
  expect((await prepareRoomHost())("ruang-pertama")).toBe(hash);
  jar.clear();
  expect(await verifyRoomHost("ruang-pertama",hash)).toBe(false);
  await prepareRoomHost();
  expect(await verifyRoomHost("ruang-pertama",hash)).toBe(false);
});
