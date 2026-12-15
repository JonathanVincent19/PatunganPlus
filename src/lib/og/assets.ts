import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface OgFont {
  name: string;
  data: ArrayBuffer;
  weight: 500 | 700 | 800;
  style: "normal";
}

const FONT_WEIGHTS = [500, 700, 800] as const;

let fontsPromise: Promise<OgFont[]> | null = null;
let logoPromise: Promise<string | null> | null = null;

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
}

async function readFonts(): Promise<OgFont[]> {
  const files = await Promise.all([
    readFile(join(process.cwd(), "src/assets/fonts/PlusJakartaSans-500.woff")),
    readFile(join(process.cwd(), "src/assets/fonts/PlusJakartaSans-700.woff")),
    readFile(join(process.cwd(), "src/assets/fonts/PlusJakartaSans-800.woff")),
  ]);
  return files.map((file, index) => ({
    name: "Plus Jakarta Sans",
    data: toArrayBuffer(file),
    weight: FONT_WEIGHTS[index] as OgFont["weight"],
    style: "normal" as const,
  }));
}

/**
 * Font merek (Plus Jakarta Sans) untuk gambar OpenGraph. Mengembalikan array kosong jika
 * file font tidak terbaca, sehingga gambar tetap dibuat dengan font bawaan.
 */
export function loadOgFonts(): Promise<OgFont[]> {
  fontsPromise ??= readFonts().catch(() => []);
  return fontsPromise;
}

/** Logomark merek sebagai data URI, atau null jika file tidak terbaca. */
export function loadOgLogoDataUri(): Promise<string | null> {
  logoPromise ??= readFile(join(process.cwd(), "src/assets/brand/logomark-200.png"))
    .then((file) => `data:image/png;base64,${file.toString("base64")}`)
    .catch(() => null);
  return logoPromise;
}
