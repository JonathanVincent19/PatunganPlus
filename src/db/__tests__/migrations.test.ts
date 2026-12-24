import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Menjalankan migrasi pada PostgreSQL in-memory (PGlite) untuk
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
  await db.exec(read("0004_room_retention.sql"));
  await db.exec(read("0005_short_room_removals.sql"));
  await db.exec(read("0006_limit_initial_room_cleanup.sql"));
  await db.exec(read("0007_bill_edit_review.sql"));
  await db.exec(read("0008_receipt_details.sql"));
  await db.exec(read("0010_receipt_precision_and_host.sql"));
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

describe("retensi Room", () => {
  const activate = () => db.exec(read("../operations/start-retention.sql"));
  const expire = (id: string) =>
    db.query("update rooms set expires_at = now() - interval '1 day' where id=$1", [id]);
  const days = async (id: string) => (await db.query<{ days: number | null }>(
    "select round(extract(epoch from expires_at-now())/86400)::int as days from rooms where id=$1",
    [id],
  )).rows[0]?.days;
  const mark = async (id: string, emptyOnly = true) =>
    (await db.query<{ ok: boolean }>("select begin_room_cleanup($1,$2) as ok", [id, emptyOnly])).rows[0]?.ok;

  it("memberi masa tenggang sejak aktivasi dan mempertahankan riwayat struk", async () => {
    const { roomId, payerId } = await createRoom("retensi-lama-001");
    expect(await days(roomId)).toBeNull();
    await activate();
    expect(await days(roomId)).toBe(30);
    await expire(roomId);
    expect(await mark(roomId)).toBe(false);
    // Tenggat simulasi dimundurkan. Perpanjangan biasa tidak mengurangi masa tenggang.
    await db.query("update rooms set expires_at=now()+interval '30 days' where id=$1", [roomId]);
    await db.query("select record_room_activity($1)", [roomId]);
    expect(await days(roomId)).toBe(30);
    const next = await createRoom("retensi-baru-001");
    expect(await days(next.roomId)).toBe(1);
    await db.query("insert into bills(room_id,paid_by_participant_id,title) values ($1,$2,'T')",
      [roomId, payerId]);
    await db.query("delete from bills where room_id=$1", [roomId]);
    await expire(roomId);
    expect(await mark(roomId)).toBe(false);
    await db.query("select record_room_activity($1)", [roomId]);
    expect(await days(roomId)).toBe(30);
  });

  it("mengecek kembali klaim dan melindungi upload sampai waktunya habis", async () => {
    await activate();
    const { roomId, payerId } = await createRoom("retensi-klaim-001");
    await expire(roomId);
    await db.query("select hold_room_for_upload($1)", [roomId]);
    expect(await mark(roomId)).toBe(false);
    await db.query("update rooms set upload_hold_until=null where id=$1", [roomId]);
    await db.query("insert into bills(room_id,paid_by_participant_id,title) values ($1,$2,'T')",
      [roomId, payerId]);
    expect(await days(roomId)).toBe(30);
    await db.query("insert into bill_items(room_id,bill_id,name) select $1,id,'X' from bills where room_id=$1", [roomId]);
    await expire(roomId);
    await db.query("insert into item_claims(room_id,bill_item_id,participant_id) select $1,id,$2 from bill_items where room_id=$1", [roomId, payerId]);
    expect(await mark(roomId, false)).toBe(false);
    expect(await days(roomId)).toBe(30);
    await expire(roomId);
    expect(await mark(roomId, false)).toBe(true);
    await expect(db.query("update item_claims set share_count=2 where room_id=$1", [roomId]))
      .rejects.toThrow(/ROOM_UNAVAILABLE/);
    expect(await mark(roomId, false)).toBe(true);
    await db.query("delete from rooms where id=$1", [roomId]);
    expect(await days(roomId)).toBeUndefined();
  });

  it("rollback aktivitas jika transaksi gagal", async () => {
    await activate();
    const { roomId } = await createRoom("retensi-batal-001");
    await expire(roomId);
    await db.exec("begin");
    await db.query("update participants set name='Uji' where room_id=$1", [roomId]);
    await db.exec("rollback");
    expect(await mark(roomId)).toBe(true);
  });

  it("mencatat penghapusan Room 24 jam saja dan membuang penanda lama", async () => {
    const legacy = await db.query<{ id: string }>(
      "insert into rooms(slug,title,expires_at,short_retention) values ('retensi-lama-notice','Lama',null,false) returning id",
    );
    await activate();
    const short = await createRoom("retensi-pendek-notice");
    const billed = await createRoom("retensi-struk-notice");
    await db.query("insert into bills(room_id,paid_by_participant_id,title) values ($1,$2,'T')", [billed.roomId,billed.payerId]);
    const finish = async (id: string) => (await db.query<{ ok: boolean }>(
      "select finish_room_cleanup($1) as ok", [id],
    )).rows[0]?.ok;
    const removed = async (slug: string) => (await db.query<{ ok: boolean }>(
      "select was_short_room_removed($1) as ok", [slug],
    )).rows[0]?.ok;
    expect(await finish(short.roomId)).toBe(false);
    for (const id of [legacy.rows[0]!.id, short.roomId, billed.roomId]) {
      await expire(id);
      expect(await mark(id, false)).toBe(true);
      expect(await finish(id)).toBe(true);
    }
    expect(await finish(short.roomId)).toBe(false);
    expect(await removed("retensi-pendek-notice")).toBe(true);
    expect(await removed("retensi-lama-notice")).toBe(false);
    expect(await removed("retensi-struk-notice")).toBe(false);
    expect(await removed("room-tidak-ada")).toBe(false);
    await db.exec("update short_room_removals set removed_at=now()-interval '31 days'");
    expect(await removed("retensi-pendek-notice")).toBe(false);
    await db.exec("select prune_room_removal_notices()");
    expect((await db.query("select * from short_room_removals")).rows).toHaveLength(0);
  });
});


describe("migrasi 0007_bill_edit_review", () => {
  it("menolak revisi basi dan menyimpan pemisahan, klaim, serta pemberitahuan secara atomik", async () => {
    const { roomId, payerId } = await createRoom("room-edit-checked");
    const getRevision = async () => (await db.query<{ bill_edit_revision: string }>(
      "select bill_edit_revision from rooms where id = $1", [roomId],
    )).rows[0]!.bill_edit_revision;

    const billData = {
      payer: payerId, title: "Makan bersama", subtotal: 250001, tax: 0,
      service: 0, discount: 0, rounding: 0, grand_total: 250001,
    };
    const bill = await db.query<{ id: string }>(`
      select save_bill_atomic($1, null, $2, 'Makan bersama', null, 250001, 0, 0, 0, 0, 250001,
        '[{"name":"Ayam","quantity":5,"unit_price":50000,"total_price":250001,"sort_order":0}]')
        as id`, [roomId, payerId]);
    const billId = bill.rows[0]!.id;
    const itemId = (await db.query<{ id: string }>(
      "select id from bill_items where bill_id = $1", [billId],
    )).rows[0]!.id;
    const stale = await getRevision();
    await db.query("insert into item_claims(room_id,bill_item_id,participant_id,share_count) values ($1,$2,$3,1)", [
      roomId, itemId, payerId,
    ]);
    const items = [
      { id: itemId, name: "Ayam", quantity: 4, unit_price: 50000, total_price: 200000, sort_order: 0 },
      { name: "Ayam", quantity: 1, unit_price: 50001, total_price: 50001, sort_order: 1 },
    ];
    const assignments = [{ position: 0, owners: [] }, {
      position: 1, owners: [{ participantId: payerId, shareCount: 1 }],
    }];
    const notice = [{ fromId: payerId, toId: "demo", paidAmount: 50000, nextAmount: null }];
    const edit = (revision: string, claims = assignments) => db.query(
      "select edit_bill_checked($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb)",
      [roomId, billId, revision, JSON.stringify(billData), JSON.stringify(items), JSON.stringify(claims), JSON.stringify(notice)],
    );
    await expect(edit(stale)).rejects.toThrow(/BILL_EDIT_CONFLICT/);
    const revision = await getRevision();
    await expect(edit(revision, [{ position: 1, owners: [{ participantId: FILE_UUID, shareCount: 1 }] }]))
      .rejects.toThrow(/INVALID_SPLIT_OWNERS/);
    expect(await getRevision()).toBe(revision);
    await edit(revision);
    await expect(edit(revision)).rejects.toThrow(/BILL_EDIT_CONFLICT/);

    const rows = await db.query(`
      select i.quantity, i.total_price::int, c.participant_id
      from bill_items i left join item_claims c on c.bill_item_id = i.id
      where i.bill_id = $1 order by i.sort_order`, [billId]);
    expect(rows.rows).toEqual([
      { quantity: 4, total_price: 200000, participant_id: null },
      { quantity: 1, total_price: 50001, participant_id: payerId },
    ]);
    const result = await db.query<{ title: string; transfers: unknown }>(
      "select bill_edit_notice->>'title' as title, bill_edit_notice->'transfers' as transfers from rooms where id = $1",
      [roomId],
    );
    expect(result.rows).toEqual([{ title: "Makan bersama", transfers: notice }]);
    const recipient = (await db.query<{ id: string }>(
      "insert into participants(room_id,name) values ($1,'B') returning id", [roomId],
    )).rows[0]!.id;
    const mark = (revision: string) => db.query(
      "select (mark_payment_checked($1,$2,$3,$4,50000,true)).is_paid as paid",
      [roomId, revision, payerId, recipient],
    );
    await expect(mark(revision)).rejects.toThrow(/BILL_EDIT_CONFLICT/);
    expect((await mark(await getRevision())).rows).toEqual([{ paid: true }]);

    const privileges = await db.query<{ anonymous: boolean; backend: boolean }>(`
      select has_function_privilege('anon','edit_bill_checked(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb)','execute') as anonymous,
        has_function_privilege('service_role','edit_bill_checked(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb)','execute') as backend
    `);
    expect(privileges.rows).toEqual([{ anonymous: false, backend: true }]);
  });
});

it("0008 menyimpan DP dan atribut item secara atomik, menolak lintas Room", async () => {
  const { roomId, payerId } = await createRoom("room-pesanan-001");
  const other = await createRoom("room-pesanan-002");
  const second = (await db.query<{id:string}>("insert into participants(room_id,name) values ($1,'B') returning id", [roomId])).rows[0]!.id;
  const save = (participantId: string, amount: number, billId: string | null = null) =>
    db.query<{id:string}>(`select save_bill_details($1,$2,(select bill_edit_revision from rooms where id=$1),
      $3::jsonb,$4::jsonb,'[]',$5::jsonb,$6::jsonb) as id`,
    [roomId, billId, JSON.stringify({ title: "Pesanan", payer: payerId, subtotal: 10000,
      tax: 0, service: 0, discount: 0, rounding: 0, grand_total: 10000 }),
    JSON.stringify([{ name: "Ongkir", unit_price: 10000, total_price: 10000,
      quantity: 1, sort_order: 0, shared_fee: true }]), billId ? "[]" : null,
    JSON.stringify([{ participantId, amount }])]);
  await expect(save(other.payerId, 5000)).rejects.toThrow(/INVALID_PAYMENTS/);
  await expect(save(second, 10000)).rejects.toThrow(/INVALID_PAYMENTS/);
  const id = (await save(second, 4000)).rows[0]!.id;
  await save(second, 3000, id);
  await save(second, 2500, id);
  await expect(save(other.payerId, 1000, id)).rejects.toThrow(/INVALID_PAYMENTS/);
  expect((await db.query(`select i.shared_fee, p.amount::int, jsonb_array_length(r.bill_edit_history) as history
    from bill_items i join bill_payments p using(bill_id) join rooms r on i.room_id=r.id where i.room_id=$1`,
    [roomId])).rows).toEqual([{ shared_fee: true, amount: 2500, history: 1 }]);
  await expect(db.query("delete from participants where id=$1",[second])).rejects.toThrow();
});

it("menggabungkan klaim tanpa melewati batas porsi atau melintasi Room", async () => {
  const { roomId, payerId } = await createRoom("room-merge-001");
  const other = await createRoom("room-merge-002");
  const source = (await db.query<{id:string}>("insert into participants(room_id,name) values ($1,'B') returning id",[roomId])).rows[0]!.id;
  const item = (await db.query<{id:string}>(`with b as (insert into bills(room_id,paid_by_participant_id,title)
    values ($1,$2,'T') returning id) insert into bill_items(room_id,bill_id,name) select $1,id,'A' from b returning id`,
    [roomId,payerId])).rows[0]!.id;
  await db.query("insert into item_claims(room_id,bill_item_id,participant_id,share_count) values ($1,$2,$3,2),($1,$2,$4,99)",[roomId,item,payerId,source]);
  const merge = (target:string) => db.query("select merge_guest_claims($1,bill_edit_revision,$2,$3) from rooms where id=$1", [roomId,source,target]);
  await expect(merge(other.payerId)).rejects.toThrow(/MERGE_UNAVAILABLE/);
  await expect(merge(payerId)).rejects.toThrow(/SHARE_LIMIT/);
  await db.query("update item_claims set share_count=1 where participant_id=$1",[source]);
  await db.query("insert into settlements(room_id,from_participant_id,to_participant_id,amount,is_paid) values ($1,$2,$3,100,true)",[roomId,source,payerId]);
  await expect(merge(payerId)).rejects.toThrow(/MERGE_UNAVAILABLE/);
  await db.query("update settlements set is_paid=false where room_id=$1",[roomId]);
  await merge(payerId);
  expect((await db.query("select participant_id,share_count from item_claims where room_id=$1",[roomId])).rows)
    .toEqual([{participant_id:payerId,share_count:3}]);
});

it("0010 menyimpan Host eksplisit, sen dan klaim draf secara atomik", async () => {
  const participants = [1,2].map(i => ({id:crypto.randomUUID(), name:"P"+i, avatar_color:"amber"}));
  const host = participants[0]!.id;
  const guest = participants[1]!.id;
  const room = (await db.query<{id:string}>(`select create_room_with_host($1,'Test',$2::jsonb,$3) id`,
    ["room-test-sen",JSON.stringify(participants),"0".repeat(64)])).rows[0]!.id;
  expect((await db.query("select host_participant_id from rooms where id=$1",[room])).rows)
    .toEqual([{host_participant_id:host}]);
  await expect(db.query("delete from participants where id=$1",[host])).rejects.toThrow();
  const other = await createRoom("room-sen-lain");
  const sen = {taxAmount:1691844,serviceCharge:1106814,discountAmount:0,roundingAdjustment:-287};
  const save = (owner: string, total = 186100, id: string | null = null) =>
    db.query<{id:string}>(`select save_bill_details($1,$2,(select bill_edit_revision from rooms where id=$1),
      $3::jsonb,$4::jsonb,$5::jsonb,null,'[]') as id`,
    [room,id,JSON.stringify({title:"Test",payer:host,subtotal:158116,tax:16918,service:11068,
      discount:0,rounding:total-186102,grand_total:total,sen}),
    JSON.stringify([{name:"Menit",quantity:113,sort_order:0,unit_price:983,total_price:111116,
      unit_price_sen:98333,total_price_sen:11111629},
    {name:"Kopi",quantity:1,sort_order:1,unit_price:47000,total_price:47000}]),
    JSON.stringify([{position:0,owners:[{participantId:owner,shareCount:2}]}])]);
  await expect(save(other.payerId)).rejects.toThrow(/INVALID_CLAIMS/);
  await expect(save(guest,186099)).rejects.toThrow(/INVALID_SEN/);
  const billId = (await save(guest)).rows[0]!.id;
  await save(guest,186100,billId);
  expect((await db.query(`select b.charges_sen,i.unit_price_sen::int,i.total_price_sen::int,c.participant_id,
    c.share_count,b.grand_total::int from bills b join bill_items i on i.bill_id=b.id
    left join item_claims c on c.bill_item_id=i.id where b.room_id=$1 and i.sort_order=0`,[room])).rows)
    .toEqual([{charges_sen:sen,unit_price_sen:98333,total_price_sen:11111629,
      participant_id:guest,share_count:2,grand_total:186100}]);
  await db.query("delete from bills where room_id=$1",[room]);
  await db.query("delete from rooms where id=$1",[room]);
});
