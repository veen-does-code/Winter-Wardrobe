// Opening, shrinking and saving photos in the browser.
export const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIDE = 1600; // photos are scaled down to this before anything else

export function canvasOf(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function scaled(source, maxSide) {
  const s = Math.min(1, maxSide / Math.max(source.width, source.height));
  const c = canvasOf(source.width * s, source.height * s);
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

export const toBlob = (canvas, type, q) => new Promise((r) => canvas.toBlob(r, type, q));

export async function loadPhoto(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = scaled(bmp, MAX_SIDE);
  bmp.close?.();
  return canvas;
}
