import { describe, expect, it, vi } from "vitest";
import { runCleanup } from "../../../scripts/room-cleanup.mjs";

function fixture() {
  const file = { id: "object", name: "foto.jpg", metadata: { size: 123 } };
  const storage = {
    list: vi.fn().mockResolvedValue({ data: [file] }),
    remove: vi.fn().mockResolvedValue({ error: null }),
  };
  const query = {
    select: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [{ id: "room-a" }], count: 1 }),
    delete: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnValue({ select: async () => ({ data: [{ id: "room-a" }] }) }),
  };
  const client = {
    from: () => query,
    rpc: vi.fn().mockResolvedValue({ data: true }),
    storage: { from: () => storage },
  };
  return { client, query, storage };
}

describe("job retensi", () => {
  it("default hanya menghitung kandidat kosong dan byte", async () => {
    const { client, query, storage } = fixture();
    expect(await runCleanup(client)).toMatchObject({ bytes: 123, files: 1, deleted: 0 });
    expect(query.eq).toHaveBeenCalledWith("ever_had_bill", false);
    expect(client.rpc).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
    expect(query.delete).not.toHaveBeenCalled();
  });

  it("melewati kandidat yang baru aktif", async () => {
    const { client, storage, query } = fixture();
    client.rpc.mockResolvedValueOnce({ data: false });
    expect(await runCleanup(client, { apply: true })).toMatchObject({ skipped: 1 });
    expect(storage.list).not.toHaveBeenCalled();
    expect(query.delete).not.toHaveBeenCalled();
  });

  it("mempertahankan Room sampai folder benar-benar kosong dan bisa dicoba ulang", async () => {
    const { client, storage, query } = fixture();
    const run = () => runCleanup(client, { apply: true, emptyOnly: false });
    storage.remove.mockResolvedValueOnce({ error: new Error() });
    expect(await run()).toMatchObject({ failed: 1 });
    expect(await run()).toMatchObject({ failed: 1 });
    expect(storage.remove).toHaveBeenCalledWith(["room-a/foto.jpg"]);
    expect(query.delete).not.toHaveBeenCalled();
    storage.list.mockResolvedValue({ data: [] });
    expect(await run()).toMatchObject({ deleted: 1 });
    expect(query.not).toHaveBeenCalledWith("cleanup_started_at", "is", null);
  });
});
