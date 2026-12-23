// Background removal in the browser with U²-Net-p (4.6 MB, Apache-2.0, from
// the rembg project). The model and ONNX Runtime load the first time a photo
// is cut out, then stay in memory.
const MODEL_URL = `${import.meta.env.BASE_URL}models/u2netp.onnx`;
const SIZE = 320; // the model's input is 320×320
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

let session = null;
let ortModule = null;

async function getSession() {
  if (session) return session;
  ortModule = await import("onnxruntime-web/wasm");
  const ort = ortModule.default || ortModule;
  // one thread: no cross-origin isolation needed, works on every host
  ort.env.wasm.numThreads = 1;
  session = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ["wasm"] });
  return session;
}

/** Start downloading the model early (e.g. when the user picks photos). */
export function warmUp() {
  getSession().catch(() => {});
}

function canvasOf(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Cut the garment out of `source` (a canvas). Returns a new canvas with a
 * transparent background, trimmed to the garment, or null if nothing was found.
 */
export async function cutOut(source) {
  const sess = await getSession();
  const ort = ortModule.default || ortModule;
  const { width: w, height: h } = source;

  // model input: 320×320, scaled to 0–1 by the brightest value, ImageNet-normalised
  const small = canvasOf(SIZE, SIZE);
  const sctx = small.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(source, 0, 0, SIZE, SIZE);
  const px = sctx.getImageData(0, 0, SIZE, SIZE).data;
  let max = 1;
  for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
  const n = SIZE * SIZE;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) input[k * n + i] = (px[i * 4 + k] / max - MEAN[k]) / STD[k];
  }
  const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) });
  const pred = out[sess.outputNames[0]].data;

  // normalise the prediction to 0–255 and draw it as a mask
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { lo = Math.min(lo, pred[i]); hi = Math.max(hi, pred[i]); }
  const mask = canvasOf(SIZE, SIZE);
  const mctx = mask.getContext("2d");
  const mimg = mctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < n; i++) {
    const a = (pred[i] - lo) / (hi - lo || 1);
    mimg.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (a - 0.04) / 0.92)) * 255);
  }
  mctx.putImageData(mimg, 0, 0);

  // photo, then keep only where the (smoothly scaled) mask is solid
  const outC = canvasOf(w, h);
  const octx = outC.getContext("2d", { willReadFrequently: true });
  octx.drawImage(source, 0, 0);
  octx.globalCompositeOperation = "destination-in";
  octx.imageSmoothingQuality = "high";
  octx.drawImage(mask, 0, 0, w, h);
  octx.globalCompositeOperation = "source-over";

  // trim to the garment, with a little air around it
  const alpha = octx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0 || (x1 - x0) * (y1 - y0) < w * h * 0.02) return null;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const trimmed = canvasOf(x1 - x0 + 1, y1 - y0 + 1);
  trimmed.getContext("2d").drawImage(outC, x0, y0, trimmed.width, trimmed.height, 0, 0, trimmed.width, trimmed.height);
  return trimmed;
}
