import { LIMITS } from "@/lib/appearance";

const MAX_EDGE = 1920;

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Shrinks a picked photo in the browser before upload: longest side at most 1920 px, re-encoded as WebP (or JPEG
 * where WebP isn't supported). A phone photo goes from several MB to a few hundred KB, which keeps the database
 * small and the page fast. Only JPEG, PNG and WebP are accepted, so animated or scriptable formats never get in.
 */
export async function prepareImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choose a JPEG, PNG or WebP image.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image couldn't be read.");
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser can't process images.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const [type, quality] of [["image/webp", 0.85], ["image/webp", 0.65], ["image/jpeg", 0.8], ["image/jpeg", 0.6]] as const) {
    const blob = await encode(canvas, type, quality);
    // toBlob silently falls back to PNG when a format isn't supported; skip those.
    if (blob && blob.type === type && blob.size <= LIMITS.maxImageBytes) return blob;
  }
  throw new Error("That image is too large even after shrinking. Try a smaller one.");
}
