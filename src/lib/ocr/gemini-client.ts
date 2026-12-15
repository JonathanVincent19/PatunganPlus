import "server-only";
import { GoogleGenAI } from "@google/genai";
import { getServerEnv } from "@/lib/env";
import { INDONESIAN_RECEIPT_OCR_PROMPT } from "@/lib/ocr/prompt";
import {
  geminiReceiptRawSchema,
  getReceiptResponseJsonSchema,
  type AllowedReceiptMimeType,
  type GeminiReceiptRaw,
} from "@/lib/validators/ocr";

const OCR_TOTAL_TIMEOUT_MS = 25_000;
const RETRY_DELAYS_MS = [700, 1_500] as const;

export class OcrClientError extends Error {
  readonly code: "OCR_UNAVAILABLE" | "OCR_PARSE_FAILED";

  constructor(code: "OCR_UNAVAILABLE" | "OCR_PARSE_FAILED", message: string) {
    super(message);
    this.name = "OcrClientError";
    this.code = code;
  }
}

function getHttpStatus(error: unknown): number | null {
  if (error && typeof error === "object" && "status" in error) {
    const raw = (error as { status?: unknown }).status;
    if (typeof raw === "number") return raw;
  }
  return null;
}

function isRetryableGeminiError(error: unknown): boolean {
  const status = getHttpStatus(error);
  return status === 503 || status === 429 || status === 500 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithRemainingBudget(
  ai: GoogleGenAI,
  params: {
    model: string;
    mimeType: AllowedReceiptMimeType;
    base64Image: string;
    responseJsonSchema: Record<string, unknown>;
  },
  remainingMs: number,
): Promise<string | undefined> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(
        new OcrClientError(
          "OCR_UNAVAILABLE",
          "Pemindaian struk melebihi batas waktu. Silakan coba lagi atau isi manual.",
        ),
      );
    }, Math.max(1_000, remainingMs));
  });

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model: params.model,
        contents: [
          {
            role: "user",
            parts: [
              { text: INDONESIAN_RECEIPT_OCR_PROMPT },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.base64Image,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseJsonSchema: params.responseJsonSchema,
        },
      }),
      timeoutPromise,
    ]);
    return response.text;
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Memanggil Google Gemini API (@google/genai) dengan Structured JSON Output untuk
 * mengekstrak foto struk Indonesia. Model dibaca dari env `GEMINI_OCR_MODEL`,
 * dilengkapi retry otomatis untuk lonjakan trafik sementara (HTTP 503/429).
 */
export async function extractReceiptWithGemini(params: {
  base64Image: string;
  mimeType: AllowedReceiptMimeType;
}): Promise<GeminiReceiptRaw> {
  const env = getServerEnv();
  if (!env.GEMINI_API_KEY) {
    throw new OcrClientError(
      "OCR_UNAVAILABLE",
      "Layanan scan AI belum dikonfigurasi di server. Kamu tetap bisa mengisi struk secara manual.",
    );
  }

  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const responseJsonSchema = getReceiptResponseJsonSchema();
  const deadline = Date.now() + OCR_TOTAL_TIMEOUT_MS;

  let rawText: string | undefined;
  let lastError: unknown;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 1_000) {
      throw new OcrClientError(
        "OCR_UNAVAILABLE",
        "Pemindaian struk melebihi batas waktu. Silakan coba lagi atau isi manual.",
      );
    }

    try {
      rawText = await callGeminiWithRemainingBudget(
        ai,
        {
          model: env.GEMINI_OCR_MODEL,
          mimeType: params.mimeType,
          base64Image: params.base64Image,
          responseJsonSchema,
        },
        remainingMs,
      );
      lastError = undefined;
      break;
    } catch (error) {
      if (error instanceof OcrClientError) {
        throw error;
      }
      lastError = error;
      const delayMs = RETRY_DELAYS_MS[attempt];
      const canRetry =
        delayMs !== undefined && isRetryableGeminiError(error) && deadline - Date.now() > delayMs + 2_000;
      if (canRetry) {
        await sleep(delayMs);
        continue;
      }
      break;
    }
  }

  if (lastError !== undefined) {
    console.error("[OCR] Gemini request failed", {
      model: env.GEMINI_OCR_MODEL,
      status: getHttpStatus(lastError),
    });
    throw new OcrClientError(
      "OCR_UNAVAILABLE",
      "Layanan AI OCR sedang sibuk atau tidak tersedia. Coba lagi sebentar atau isi manual.",
    );
  }

  if (!rawText) {
    throw new OcrClientError(
      "OCR_PARSE_FAILED",
      "AI tidak mengembalikan hasil pembacaan struk. Silakan foto ulang atau isi manual.",
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new OcrClientError(
      "OCR_PARSE_FAILED",
      "Format hasil pembacaan struk tidak dapat diproses. Silakan foto ulang atau isi manual.",
    );
  }

  const validated = geminiReceiptRawSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new OcrClientError(
      "OCR_PARSE_FAILED",
      "Struktur data struk dari AI belum lengkap. Silakan foto ulang lebih jelas atau isi manual.",
    );
  }

  return validated.data;
}
