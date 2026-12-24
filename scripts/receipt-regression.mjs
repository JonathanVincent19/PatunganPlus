// Jalankan dari root dengan Chrome dan playwright-core lokal. Data sintetis saja.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { cpSync, mkdtempSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve("playwright-core", { paths: [process.cwd(), resolve("marketing/video")] }));
const cwd = mkdtempSync(join(tmpdir(), "patungan-receipt-"));
const slug = "room-sen-test";
const host = randomUUID();
const guest = randomUUID();
const token = randomBytes(32).toString("hex");
const room = {
  id: randomUUID(), slug, title: "Uji struk", bill_edit_history: [], bill_edit_revision: randomUUID(),
  host_participant_id: host,
  host_key_hash: createHash("sha256").update(slug + ":" + token).digest("hex"),
};
const participants = [{ id: guest, name: "Rani" }, { id: host, name: "Bayu" }]
  .map(person => ({ ...person, room_id: room.id, avatar_color: "sky" }));
const db = createServer((req, res) => {
  const table = req.url.split("?")[0].split("/").at(-1);
  const data = table === "rooms" ? room : table === "participants" ? participants : [];
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(data));
});
const payload = {
  draft: {
    merchantName: "Pool",
    items: [
      { name: "Paket (Menit)", quantity: 113, unitPrice: 983, totalPrice: 111116, unitPriceSen: 98333, totalPriceSen: 11111629 },
      { name: "Coffee Cola", quantity: 1, unitPrice: 47000, totalPrice: 47000 },
    ],
    subtotal: 158116, taxAmount: 16918, serviceCharge: 11068, roundingAdjustment: -2, discountAmount: 0,
    grandTotal: 186100, sen: { taxAmount: 1691844, serviceCharge: 1106814, roundingAdjustment: -287, discountAmount: 0 },
  },
  validation: { inSen: true, receiptGrandTotal: 18610000, receiptSubtotal: 15811629, warnings: [], confidence: "high" },
};

async function check(browser, url, width) {
  const context = await browser.newContext({
    viewport: { width, height: 820 }, isMobile: width < 500, hasTouch: width < 500,
  });
  await context.addCookies([{
    url: "https://127.0.0.1/", name: "__Host-patungan-device", secure: true, httpOnly: true, value: token,
  }]);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = (name, root = page) => root.getByRole("button", { name, exact: true }).first();
  const capture = name => page.screenshot({ path: join(cwd, name + "-" + width + ".png") });
  await page.route("**/api/ocr", route => route.fulfill({ json: { ok: true, data: payload } }));
  await page.route("**/receipts", route => route.fulfill({ status: 503, json: { ok: false, error: "Uji gagal unggah" } }));
  await page.goto(url);
  await page.getByText("Bayu", { exact: true }).first().waitFor();
  await button("Peserta (2)").click();
  await capture("host");
  await page.getByRole("button", { name: /Ganti peserta/ }).click();
  await page.getByRole("button", { name: /Rani/ }).last().click();
  assert(!(await page.locator("header").innerText()).includes("Host"));
  await button("Struk (0)").click();
  await button("Foto struk").click();
  await page.locator("input[type=file]").last().setInputFiles(resolve("public/brand/logomark.png"));
  const title = page.locator("#bill-title");
  await title.fill("Pool revisi");
  assert.equal(await page.getByLabel("Harga satuan item 1", { exact: true }).inputValue(), "983,33");
  assert.equal(await page.locator("#bill-rounding").inputValue(), "-2,87");

  const dialogs = page.getByRole("dialog");
  const child = page.getByRole("dialog", { name: /Pisahkan Paket/ });
  for (const action of ["Batal", "Escape", "Tutup panel", "backdrop", "confirm"]) {
    await button("Pisahkan item").click();
    await child.waitFor();
    assert.equal(await dialogs.count(), 2);
    if (action === "Escape") await page.keyboard.press("Escape");
    else if (action === "backdrop") await page.mouse.click(12, 10);
    else if (action === "confirm") {
      await child.locator("label").filter({ hasText: "Rani" }).first().click();
      await capture("split");
      await button("Pisahkan item", child).click();
    } else await button(action, child).click();
    await child.waitFor({ state: "detached" });
    assert.equal(await title.inputValue(), "Pool revisi");
    assert.equal(await dialogs.count(), 1);
    assert((await dialogs.innerText()).includes("186.100"));
  }
  assert.equal(await page.getByLabel("Jumlah item 1", { exact: true }).inputValue(), "112");
  await button("Pisahkan item").click();
  await child.waitFor();
  assert.equal(await child.locator("input:checked").count(), 1);
  await page.keyboard.press("Escape");
  for (const action of ["Tutup panel", "Scan ulang"]) {
    await button(action).click();
    await button("Lanjut edit").click();
    assert.equal(await title.inputValue(), "Pool revisi");
  }
  await page.locator("#bill-rounding").scrollIntoViewIfNeeded();
  await capture("amounts");
  await button("Simpan struk").click();
  await page.getByText("Uji gagal unggah").first().waitFor();
  assert.equal(await title.inputValue(), "Pool revisi");
  await button("Batal").click();
  await button("Buang draf").click();
  await dialogs.first().waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.body.style.overflow), "");

  // Penanda lokal saja tidak boleh mengaktifkan Host di Room baru.
  await context.clearCookies();
  await page.evaluate(([key, id, owner]) => {
    localStorage.setItem("patungan_host:" + key, owner);
    localStorage.setItem("patungan_identity:" + key, id);
  }, [slug, guest, host]);
  await page.reload();
  await page.getByText("Rani", { exact: true }).first().waitFor();
  await button("Peserta (2)").click();
  await page.getByText("Host", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: /Ganti peserta|Hapus Bayu|Tambah$|Gabungkan peserta/ }).count(), 0);
  assert.deepEqual(errors, []);
  console.log("Lulus", width);
  await context.close();
}

// Build terisolasi tanpa menyalin .env atau memakai URL database dari proyek.
let server, browser;
try {
  db.listen(0, "127.0.0.1");
  await once(db, "listening");
  const env = {
    PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + db.address().port,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-anon", SUPABASE_SERVICE_ROLE_KEY: "local-test",
  };
  for (const file of ["src", "public", "package.json", "package-lock.json", "tsconfig.json",
    "next.config.ts", "postcss.config.mjs", "eslint.config.mjs"]) {
    cpSync(file, join(cwd, file), { recursive: true });
  }
  symlinkSync(resolve("node_modules"), join(cwd, "node_modules"), "dir");
  execFileSync("npm", ["run", "build"], { cwd, env, stdio: "inherit" });
  server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", "3397"],
    { cwd, env, stdio: "inherit" });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const app = "http://127.0.0.1:3397";
  for (let i = 0; i < 40; i++) {
    if (server.exitCode !== null) throw new Error("Server uji berhenti.");
    if (await fetch(app).then(res => res.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  for (const width of [360, 390, 1280]) await check(browser, app + "/room/" + slug, width);
} finally {
  server?.kill();
  db.closeAllConnections();
  db.close();
  await browser?.close();
  console.log("Build uji dan tangkapan layar", cwd);
}
