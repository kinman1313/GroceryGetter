"use client";

const AVATAR_PX = 256;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

async function decode(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Older Safari: fall back to an <img>, which also applies EXIF rotation.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return Object.assign(img, { width: img.naturalWidth, height: img.naturalHeight });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/**
 * Turn any photo the browser can read into a small square JPEG data URL (centre crop, 256x256).
 * Resizing on the device keeps uploads to ~20-40 KB and strips EXIF data such as GPS location.
 */
export async function toAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/") && !/\.(heic|heif|jpe?g|png|webp|gif|avif)$/i.test(file.name)) throw new Error("Choose an image file.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("That photo is over 25 MB. Pick a smaller one.");
  let img: Awaited<ReturnType<typeof decode>>;
  try { img = await decode(file); } catch { throw new Error("Couldn't read that photo. Try a JPEG or PNG."); }
  const side = Math.min(img.width, img.height);
  if (!side) throw new Error("That image is empty.");
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_PX; canvas.height = AVATAR_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser can't resize images.");
  ctx.fillStyle = "#ffffff"; // transparent PNGs become white, not black, as JPEG
  ctx.fillRect(0, 0, AVATAR_PX, AVATAR_PX);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, AVATAR_PX, AVATAR_PX);
  if ("close" in img && typeof img.close === "function") img.close();
  return canvas.toDataURL("image/jpeg", 0.86);
}
