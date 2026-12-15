import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Menjalankan migrasi 0001 sampai 0003 pada PostgreSQL in-memory (PGlite) untuk
 * memastikan batas keras database sama dengan batas di aplikasi.
 */
const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");
const read = (file: string) => fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");

const FILE_UUID = "11111111-1111-4111-8111-111111111111";

let db: PGlite;

async function createRoom(slug: string): Promise<{ roomId: string; payerId: string }> {
  const room = await db.query<{ id: string }>(
    "insert into rooms(slug, title) values ($1, 'T') returning id",
    [slug],
  );
  const roomId = room.rows[0]!.id;
  const payer = await db.query<{ id: string }>(
    "insert into participants(room_id, name) values ($1, 'a') returning id",
    [roomId],
  );
  return { roomId, payerId: payer.rows[0]!.id };
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  // pgcrypto tidak tersedia di PGlite; gen_random_uuid() sudah bawaan PostgreSQL 13+.
  await db.exec(read("0001_initial_schema.sql").replace(/CREATE EXTENSION[^;]+;/, ""));
  await db.exec(read("0002_security_hardening.sql"));
  await db.exec(read("0003_hard_limits.sql"));
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("migrasi 0003_hard_limits", () => {
  it("aman dijalankan ulang", async () => {
    await expect(db.exec(read("0003_hard_limits.sql"))).resolves.toBeDefined();
  });

  it("membatasi peserta 50 per room, termasuk insert massal", async () => {
    const { roomId } = await createRoom("room-peserta-001");
    await expect(
      db.query(
        "insert into participants(room_id, name) select $1, 'p' || g from generate_series(1, 49) g",
        [roomId],
      ),
    ).resolves.toBeDefined();
    await expect(
      db.query("insert into participants(room_id, name) values ($1, 'ke-51')", [roomId]),
    ).rejects.toThrow(/ROOM_LIMIT_REACHED/);

    const bulk = await createRoom("room-peserta-002");
    await expect(
      db.query(
        "insert into participants(room_id, name) select $1, 'p' || g from generate_series(1, 51) g",
        [bulk.roomId],
      ),
    ).rejects.toThrow(/ROOM_LIMIT_REACHED/);
  });

  it("membatasi struk 100 per room", async () => {
    const { roomId, payerId } = await createRoom("room-struk-00001");
    await db.query(
      "insert into bills(room_id, paid_by_participant_id, title) select $1, $2, 'b' || g from generate_series(1, 100) g",
      [roomId, payerId],
    );
    await expect(
      db.query("insert into bills(room_id, paid_by_participant_id, title) values ($1, $2, 'x')", [
        roomId,
        payerId,
      ]),
    ).rejects.toThrow(/ROOM_LIMIT_REACHED/);
  });

  it("membatasi item 200 per struk", async () => {
    const { roomId, payerId } = await createRoom("room-item-000001");
    const bill = await db.query<{ id: string }>(
      "insert into bills(room_id, paid_by_participant_id, title) values ($1, $2, 'b') returning id",
      [roomId, payerId],
    );
    const billId = bill.rows[0]!.id;
    await db.query(
      "insert into bill_items(bill_id, room_id, name) select $1, $2, 'i' || g from generate_series(1, 200) g",
      [billId, roomId],
    );
    await expect(
      db.query("insert into bill_items(bill_id, room_id, name) values ($1, $2, 'x')", [
        billId,
        roomId,
      ]),
    ).rejects.toThrow(/BILL_ITEM_LIMIT_REACHED/);
  });

  it("menegakkan batas nominal pada struk dan item", async () => {
    const { roomId, payerId } = await createRoom("room-nominal-001");
    const insertBill = (cols: string, values: number[]) =>
      db.query(
        `insert into bills(room_id, paid_by_participant_id, title, ${cols}) values ($1, $2, 'b', ${values.join(",")})`,
        [roomId, payerId],
      );

    await expect(
      insertBill("subtotal, tax_amount, discount_amount, grand_total", [
        1_000_000_000,
        100_000_000,
        100_000_000,
        1_000_000_000,
      ]),
    ).resolves.toBeDefined();
    await expect(
      insertBill("subtotal, discount_amount, grand_total", [1_100_000_000, 100_000_000, 1_000_000_000]),
    ).resolves.toBeDefined();
    await expect(
      insertBill("subtotal, grand_total", [1_000_000_001, 1_000_000_001]),
    ).rejects.toThrow(/chk_bills_amount_limits/);
    await expect(
      insertBill("subtotal, tax_amount, grand_total", [0, 100_000_001, 100_000_001]),
    ).rejects.toThrow(/chk_bills_amount_limits/);
    await expect(
      insertBill("subtotal, rounding_adjustment, grand_total", [200_000, 100_001, 300_001]),
    ).rejects.toThrow(/chk_bills_amount_limits/);

    const bill = await db.query<{ id: string }>(
      "insert into bills(room_id, paid_by_participant_id, title) values ($1, $2, 'b2') returning id",
      [roomId, payerId],
    );
    await expect(
      db.query(
        "insert into bill_items(bill_id, room_id, name, unit_price, total_price) values ($1, $2, 'x', 1, 100000001)",
        [bill.rows[0]!.id, roomId],
      ),
    ).rejects.toThrow(/chk_bill_items_amount_limits/);
  });

  it("hanya menerima path foto <room.id>/<uuid>.<ext> milik room sendiri", async () => {
    const { roomId, payerId } = await createRoom("room-foto-000001");
    const other = await createRoom("room-foto-000002");
    const insertWithPath = (receiptPath: string) =>
      db.query(
        "insert into bills(room_id, paid_by_participant_id, title, receipt_image_path) values ($1, $2, 'b', $3)",
        [roomId, payerId, receiptPath],
      );

    await expect(insertWithPath(`${roomId}/${FILE_UUID}.jpg`)).resolves.toBeDefined();
    for (const bad of [
      `${other.roomId}/${FILE_UUID}.jpg`,
      `${roomId}/%2e%2e/${other.roomId}/${FILE_UUID}.jpg`,
      `${roomId}/../${other.roomId}/${FILE_UUID}.jpg`,
      `${roomId}/${FILE_UUID}.exe`,
    ]) {
      await expect(insertWithPath(bad)).rejects.toThrow(/chk_bills_receipt_path_format/);
    }
  });

  it("save_bill_atomic menolak ID item kembar tetapi menerima edit normal", async () => {
    const { roomId, payerId } = await createRoom("room-rpc-0000001");
    const save = (billId: string | null, items: unknown[], subtotal: number) =>
      db.query<{ save_bill_atomic: string }>(
        "select save_bill_atomic($1, $2, $3, 't', null, $4, 0, 0, 0, 0, $4, $5::jsonb)",
        [roomId, billId, payerId, subtotal, JSON.stringify(items)],
      );
    const item = (name: string, price: number, order: number, id?: string) => ({
      ...(id ? { id } : {}),
      name,
      quantity: 1,
      unit_price: price,
      total_price: price,
      sort_order: order,
    });

    const created = await save(null, [item("a", 1000, 0), item("b", 2000, 1)], 3000);
    const billId = created.rows[0]!.save_bill_atomic;
    const rows = await db.query<{ id: string }>(
      "select id from bill_items where bill_id = $1 order by sort_order",
      [billId],
    );
    const [first, second] = rows.rows.map((r) => r.id) as [string, string];

    await expect(
      save(billId, [item("a", 1000, 0, first), item("b", 2000, 1, second)], 3000),
    ).resolves.toBeDefined();
    await expect(
      save(billId, [item("a", 1000, 0, first), item("b", 2000, 1, first.toUpperCase())], 3000),
    ).rejects.toThrow(/DUPLICATE_ITEM_IDS/);
  });
});
