import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, expect, it } from "vitest";

const db = new PGlite();
beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    CREATE TABLE storage.objects(bucket_id text);
  `);
  await db.exec(readFileSync("supabase/migrations/0009_feedback.sql","utf8"));
}, 60_000);
afterAll(() => db.close());

it("laporan, sesi, kuota dan bucket tertutup untuk klien Supabase", async () => {
  for (const role of ["anon", "authenticated"]) {
    for (const table of ["feedback_reports", "feedback_admin_sessions", "feedback_limits"]) {
      const row = await db.query(`select relrowsecurity as rls,
        has_table_privilege($1,oid,'SELECT,INSERT,UPDATE,DELETE') as accessible
        from pg_class where relname=$2`, [role, table]);
      expect(row.rows).toEqual([{ rls: true, accessible: false }]);
    }
    expect((await db.query("select has_function_privilege($1,'take_feedback_slot(text,int,int)','execute') as allowed", [role]))
      .rows).toEqual([{ allowed:false }]);
  }
  expect((await db.query("select public,file_size_limit from storage.buckets where id='feedback'")).rows)
    .toEqual([{ public:false, file_size_limit:1048576 }]);
});

it("batas 3 laporan per 15 menit dengan bucket terpisah", async () => {
  await db.exec("SET ROLE service_role");
  const slot = async (key:string) => (await db.query<{ok:boolean}>(
    "select take_feedback_slot($1,3,900) as ok",[key])).rows[0]?.ok;
  expect([await slot("a"),await slot("a"),await slot("a"),await slot("a"),await slot("b")])
    .toEqual([true,true,true,false,true]);
  await db.exec("update feedback_limits set at_time=now()-interval '16 minutes'");
  expect(await slot("a")).toBe(true);
  await db.exec("RESET ROLE");
});

it("cek status, panjang dan masa sesi di database", async () => {
  const insert = "INSERT INTO feedback_reports(kind,topic,context,message) VALUES('bug','ocr','scan',$1)";
  await expect(db.query(insert, ["pendek"])).rejects.toThrow();
  await db.query(insert, ["Foto tidak terbaca"]);
  await expect(db.exec("UPDATE feedback_reports SET status='unknown'")).rejects.toThrow();
  await db.exec("insert into feedback_admin_sessions(digest,owner_id) values(repeat('a',64),gen_random_uuid())");
  expect((await db.query("select expires_at <= now()+interval '1 hour' as limited from feedback_admin_sessions"))
    .rows).toEqual([{limited:true}]);
});
