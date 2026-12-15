import { MAX_RECEIPT_BYTES } from "@/lib/validators/ocr";

const MAX_DIMENSION_PX = 1600;
const JPEG_QUALITY = 0.82;

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("IMAGE_DECODE_FAILED"));
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

/**
 * Mengompres foto struk di browser ke lebar/tinggi maksimal 1600px (JPEG quality 0.82)
 * agar hemat kuota mobile dan tetap di bawah batas 4 MB.
 * Jika format tidak dapat di-decode Canvas (mis. HEIC) namun ukuran <= 4 MB, kembalikan file asli.
 */
export async function compressReceiptImage(file: File): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const width = img.naturalWidth;
    const height = img.naturalHeight;

    if (width <= 0 || height <= 0) {
      return file;
    }

    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const compressedBlob = await canvasToJpegBlob(canvas, JPEG_QUALITY);
    if (!compressedBlob) {
      return file;
    }

    if (compressedBlob.size >= file.size && file.size <= MAX_RECEIPT_BYTES) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "struk";
    return new File([compressedBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
