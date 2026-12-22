import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

// Token hanya untuk sesi Terminal ini. Jangan jadikan argumen CLI atau menulisnya ke log.
async function readToken() {
  if (!process.stdin.isTTY) throw new Error();
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = createInterface({ input: process.stdin, output: silent, terminal: true });
  try {
    process.stdout.write("Tempel token bot uji dari BotFather (tersembunyi), lalu Enter > ");
    const token = (await rl.question("")).trim();
    if (!/^\d+:[\w-]+$/.test(token)) throw new Error();
    return token;
  } finally {
    rl.close();
    console.log();
  }
}

export async function pairTelegram() {
  const token = await readToken();
  async function call(method, body = {}) {
    const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
      method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
      redirect: "error", signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error();
    return result.result;
  }
  const me = await call("getMe");
  if (!me.is_bot || !/^\w+$/.test(me.username)) throw new Error();
  if ((await call("getWebhookInfo")).url) {
    console.error("Bot ini sudah memiliki webhook. Gunakan bot baru untuk tes.");
    throw new Error();
  }
  const challenge = randomBytes(16).toString("hex");
  console.log("Buka tautan ini di Telegram pribadimu, tekan Start, jangan bagikan tautan.");
  console.log("https://t.me/" + me.username + "?start=" + challenge);
  console.log("Jika perlu, kirim sendiri ke bot tersebut pesan /start " + challenge);
  const end = Date.now() + 180000;
  while (Date.now() < end) {
    const updates = await call("getUpdates", { timeout: 8 });
    for (const { message } of updates) {
      if (message?.chat?.type === "private" && message.chat.id === message.from?.id &&
          message.text === "/start " + challenge && /^[1-9]\d+$/.test(String(message.chat.id))) {
        return { token, chat: String(message.chat.id) };
      }
    }
    if (updates.length >= 100) {
      console.error("Antrean bot terlalu panjang. Gunakan bot pengujian baru.");
      break;
    }
    if (updates.length) await new Promise(resolve => setTimeout(resolve, 1500));
  }
  console.error("Waktu penyambungan habis. Jalankan ulang dan tekan Start pada tautan baru.");
  throw new Error();
}
