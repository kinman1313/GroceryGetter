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

const RECEIPT_MAX_SIDE = 2400;
const RECEIPT_MAX_PIXELS = 2_400_000;
const PDF_MAX_BYTES = 3 * 1024 * 1024;

const toBase64 = (buf: ArrayBuffer) => {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * Prepare a receipt photo for upload, on the device: scaled to at most ~2.4 MP (plenty for small print), grey with a
 * little extra contrast (easier to read, half the size), re-encoded as JPEG, which also drops EXIF data such as GPS
 * location. A PDF e-receipt goes as is. Returns base64 without the data: prefix.
 */
export async function toReceiptUpload(file: File): Promise<{ mime: string; data: string }> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    if (file.size > PDF_MAX_BYTES) throw new Error("That PDF is over 3 MB. Take a photo of the receipt instead.");
    return { mime: "application/pdf", data: toBase64(await file.arrayBuffer()) };
  }
  if (!file.type.startsWith("image/") && !/\.(heic|heif|jpe?g|png|webp|gif|avif)$/i.test(file.name)) throw new Error("Choose a photo of the receipt, or a PDF e-receipt.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("That photo is over 25 MB. Pick a smaller one.");
  let img: Awaited<ReturnType<typeof decode>>;
  try { img = await decode(file); } catch { throw new Error("Couldn't open that photo. Try a JPEG or PNG, or take it again."); }
  if (!img.width || !img.height) throw new Error("That image is empty.");
  const scale = Math.min(1, RECEIPT_MAX_SIDE / Math.max(img.width, img.height), Math.sqrt(RECEIPT_MAX_PIXELS / (img.width * img.height)));
  const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser can't prepare photos.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.filter = "grayscale(1) contrast(1.15)"; // ignored where unsupported, which is fine
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  if ("close" in img && typeof img.close === "function") img.close();
  const url = canvas.toDataURL("image/jpeg", 0.82);
  return { mime: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
}
