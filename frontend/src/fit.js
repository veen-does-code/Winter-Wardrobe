// Sizes and fit: turns someone's measurements into a figure, and a shop's size
// chart into a recommended size. Everything here is in centimetres.
import figure from "./figure.js";

export const TOPS = new Set(["tshirt", "shirt", "kurta", "dress", "sweater", "sweatshirt", "hoodie", "cardigan", "vest", "fleece", "blazer", "jacket", "coat", "suit"]);
export const BOTTOMS = new Set(["jeans", "trousers", "shorts", "skirt"]);
export const sizable = (category) => TOPS.has(category) || BOTTOMS.has(category);

export const AREAS = { shoulder: "Shoulders", chest: "Chest", waist: "Waist", hips: "Hips" };
const AREAS_FOR = (category) => (BOTTOMS.has(category) ? ["waist", "hips"] : ["shoulder", "chest", "waist", "hips"]);

// Room a garment needs over the body: `least` before it pulls, and what a
// regular fit usually has.
const ROOM = {
  base: { least: { chest: 3, waist: 3, hips: 2 }, usual: { chest: 10, waist: 14, hips: 8 } },
  mid: { least: { chest: 5, waist: 4, hips: 3 }, usual: { chest: 14, waist: 18, hips: 9 } },
  outer: { least: { chest: 8, waist: 7, hips: 5 }, usual: { chest: 18, waist: 22, hips: 13 } },
  bottom: { least: { waist: 0, hips: 2 }, usual: { waist: 2, hips: 7 } },
};
const CUT = { slim: -4, regular: 0, relaxed: 6, oversized: 14 };
const LAYER = {
  tshirt: "base", shirt: "base", kurta: "base", dress: "base", sweater: "mid", sweatshirt: "mid", hoodie: "mid",
  cardigan: "mid", vest: "mid", fleece: "outer", blazer: "outer", jacket: "outer", coat: "outer", suit: "outer",
  jeans: "bottom", trousers: "bottom", shorts: "bottom", skirt: "bottom",
};
const WEIGHT = { top: { chest: 1, shoulder: 1.2, waist: 0.3, hips: 0.3 }, bottom: { waist: 1, hips: 0.6 } };

/* Figure --------------------------------------------------------------- */

const LIMITS = [[-2, 2.5], [-2, 3], [-1.5, 2]];
const girth = (k, [s, w, h]) => k[0] + k[1] * s + k[2] * w + k[3] * h + k[4] * s * s + k[5] * w * w + k[6] * h * h + k[7] * s * w + k[8] * s * h + k[9] * w * h;

/** Shape settings whose figure has these measurements. `exact` is false when
    they're beyond what the figure can show. Missing ones stay as they were. */
export function shapeFrom(m, shape) {
  const b = figure.body[shape.body === "feminine" ? 1 : 0];
  const to01 = (v) => ((v ?? 50) - 50) / 50;
  const x = [to01(shape.shoulders), to01(shape.waist), to01(shape.hips)];
  const scale = m.height / b.height;
  const want = ["chest", "waist", "hips"].map((k) => (m[k] ? m[k] / scale : null));
  const keys = ["chest", "waist", "hips"];
  for (let round = 0; round < 60; round++) {
    keys.forEach((k, i) => {
      if (want[i] === null) return;
      const at = girth(b[k], x), e = 0.01, y = [...x];
      y[i] += e;
      const slope = (girth(b[k], y) - at) / e;
      x[i] = Math.max(LIMITS[i][0], Math.min(LIMITS[i][1], x[i] + (0.8 * (want[i] - at)) / Math.max(slope, 2)));
    });
  }
  const exact = keys.every((k, i) => want[i] === null || Math.abs(girth(b[k], x) - want[i]) < 1.5);
  const [shoulders, waist, hips] = x.map((v) => Math.round(50 + v * 50));
  return { shape: { ...shape, height: Math.round(m.height), shoulders, waist, hips, build: "measured" }, exact };
}

export const LIMITS_CM = { height: [130, 215], chest: [60, 160], waist: [45, 160], hips: [60, 170], shoulder: [28, 65] };

/** What's wrong with a set of measurements, by field. */
export function checkMeasures(m) {
  const bad = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS_CM)) {
    if (m[k] === null || m[k] === undefined || m[k] === "") { if (k === "height" || k === "chest" || k === "waist") bad[k] = "Needed"; continue; }
    if (!(m[k] >= lo && m[k] <= hi)) bad[k] = `Usually ${lo} to ${hi} cm`;
  }
  return bad;
}

/* Size charts ---------------------------------------------------------- */

/** "38", "36-38", "36 – 38 in" -> [min, max] */
export function range(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = String(v).replace(/(\d)\s*½/g, "$1.5").replace(/(\d)\s*¼/g, "$1.25").replace(/(\d)\s*¾/g, "$1.75").match(/\d+(?:\.\d+)?/g);
  if (!n) return null;
  const a = n.slice(0, 2).map(Number);
  return [Math.min(...a), Math.max(...a)];
}

const mid = (r) => (r[0] + r[1]) / 2;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Chart rows in cm, with garments measured flat counted all the way round. */
export function normaliseChart(chart) {
  const k = chart.unit === "in" ? 2.54 : 1;
  const rows = (chart.rows || []).map((r) => {
    const out = { size: String(r.size || "").trim() };
    for (const f of ["shoulder", "chest", "waist", "hips", "length"]) { const v = range(r[f]); out[f] = v && v.map((x) => x * k); }
    return out;
  }).filter((r) => r.size && (r.chest || r.waist || r.hips || r.shoulder));
  let flat = chart.kind === "flat";
  // half a body round: nobody's full chest is 52 cm, so it was measured flat
  const least = { chest: 68, waist: 46, hips: 65 };
  if (!flat) {
    for (const f of ["chest", "hips", "waist"]) {
      const xs = rows.filter((r) => r[f]).map((r) => mid(r[f]));
      if (xs.length) { flat = median(xs) < least[f]; break; }
    }
  }
  if (flat) rows.forEach((r) => ["chest", "waist", "hips"].forEach((f) => { if (r[f]) r[f] = r[f].map((x) => x * 2); }));
  const kind = flat ? "garment" : chart.kind === "body" ? "body" : chart.kind === "garment" ? "garment" : "unknown";
  return { rows, kind, flat };
}

/** People are much narrower at the waist than the chest; a sweater or T-shirt
    isn't. So a big drop between the two means the chart is the wearer's body,
    whatever it was labelled. Dresses really are shaped that way. */
export function shapedLikeBody(rows, category) {
  if (!TOPS.has(category) || category === "dress") return false;
  const drops = rows.filter((r) => r.chest && r.waist).map((r) => mid(r.chest) - mid(r.waist));
  return drops.length > 0 && median(drops) >= 13;
}

/** Shops rarely say whether a chart is the body's or the garment's. If the
    middle sizes barely clear a typical body the size is made for, it's the body. */
export function guessKind(rows, category) {
  const at = (names, f) => rows.find((r) => names.includes(r.size.toUpperCase()) && r[f]);
  const f = BOTTOMS.has(category) ? "waist" : "chest";
  const m = at(["M", "MEDIUM"], f);
  if (!m) return "unknown";
  if (f === "chest") return mid(m.chest) >= 103 ? "garment" : "body";
  return "body";
}

/* Fit ------------------------------------------------------------------ */

function area(f, row, body, kind, category, cut) {
  const g = row[f];
  if (!g || !body[f]) return null;
  if (f === "shoulder") { // across the back, seam to seam
    const d = mid(g) - body[f] - (kind === "body" ? 0 : 0.5);
    const drop = { slim: 0, regular: 0.5, relaxed: 3, oversized: 7 }[cut] ?? 0.5;
    const off = d - drop;
    const word = d < -2 ? "tight" : off < -1.5 ? "snug" : off <= 2.5 ? "good" : off <= 5 ? "roomy" : "loose";
    return { area: f, room: d, off: off * 2, word, short: d < -2 ? -2 - d : 0, garment: g };
  }
  const { least, usual } = ROOM[LAYER[category] || "base"];
  const aim = Math.max(least[f] + 1, usual[f] + CUT[cut] * (LAYER[category] === "bottom" && f === "waist" ? 0.15 : 1));
  // a body chart says who the size is for; assume it was cut with the usual room
  const room = kind === "body" ? aim + (body[f] < g[0] ? g[0] - body[f] : body[f] > g[1] ? g[1] - body[f] : 0) : mid(g) - body[f];
  const fine = kind === "body" ? (mid(g) - body[f]) * 0.15 : 0; // which end of the range you're at
  const off = room - aim + fine;
  const step = LAYER[category] === "bottom" ? 2.5 : 4;
  const word = room < least[f] ? "tight" : off < -step ? "snug" : off <= step + 1 ? "good" : off <= step * 2.5 ? "roomy" : "loose";
  return { area: f, room, off, word, short: Math.max(0, least[f] - room), garment: g };
}

/** How every size would fit, and which one to take.
    `prefer`: "closer", "usual" or "looser". */
export function recommend({ chart, measures, category, cut = "regular", prefer = "usual" }) {
  const { rows, kind: said, flat } = normaliseChart(chart);
  // what the shopper says about the chart always wins
  const bodyLike = !chart.picked && !flat && said !== "body" && shapedLikeBody(rows, category);
  const kind = bodyLike ? "body" : said === "unknown" ? guessKind(rows, category) : said;
  const used = kind === "unknown" ? "body" : kind;
  const nudge = { closer: -3, usual: 0, looser: 5 }[prefer] || 0;
  const W = WEIGHT[BOTTOMS.has(category) ? "bottom" : "top"];
  const main = BOTTOMS.has(category) ? "waist" : "chest";
  const sizes = rows.map((row) => {
    const areas = AREAS_FOR(category).map((f) => area(f, row, measures, used, category, cut)).filter(Boolean);
    let score = 0, weight = 0;
    for (const a of areas) {
      const off = a.off - (a.area === "shoulder" ? nudge / 3 : nudge);
      score += W[a.area] * ((off < 0 ? 1.4 : 1) * Math.abs(off) + 4 * a.short);
      weight += W[a.area];
    }
    return { size: row.size, row, areas, score: weight ? score / weight : Infinity };
  }).filter((s) => s.areas.length);
  if (!sizes.length) return { sizes: [], best: null, kind, flat };
  const best = sizes.reduce((a, b) => (b.score < a.score ? b : a));
  const key = best.areas.find((a) => a.area === main);
  const tight = best.areas.filter((a) => a.word === "tight" && (a.area === main || a.area === "shoulder" || a.area === "hips"));
  const verdict = tight.length ? "small" : key && key.word === "loose" ? "big" : "fits";
  const next = [...sizes].sort((a, b) => a.score - b.score)[1];
  const close = next && next.score - best.score < 1.2 && !next.areas.some((a) => a.word === "tight") ? next.size : null;
  const sure = kind === "unknown" || !key ? "rough" : said === "unknown" || best.areas.length < 2 ? "fair" : "good";
  return { sizes, best, kind, flat, verdict, tight, close, sure, guessed: said === "unknown" || bodyLike };
}

/** Extra room to draw on the 3D garment, and the colour map for the fit view. */
export function forFigure(size, category) {
  const main = size?.areas.find((a) => a.area === (BOTTOMS.has(category) ? "hips" : "chest")) || size?.areas[0];
  if (!main) return {};
  const usual = ROOM[LAYER[category] || "base"].usual[main.area] ?? 10;
  const tone = { tight: -1, snug: -0.45, good: 0, roomy: 0.5, loose: 1 };
  return {
    drape: main.area === "shoulder" ? 0 : Math.max(-0.35, Math.min(2.2, (main.room - usual) / 10)),
    fitMap: Object.fromEntries(size.areas.map((a) => [a.area, tone[a.word]])),
  };
}

const cm = (v) => `${Math.round(v)} cm`;
/** One plain line about an area. */
export function explain(a, kind, body) {
  const g = a.garment[0] === a.garment[1] ? cm(a.garment[0]) : `${Math.round(a.garment[0])}–${cm(a.garment[1])}`;
  if (kind !== "garment") return `Made for ${g}. You're ${cm(body[a.area])}.`;
  if (a.area === "shoulder") return a.room < 0 ? `${g} across, ${cm(-a.room)} narrower than you.` : `${g} across, seam sits ${a.room < 1 ? "on your shoulder" : `${cm(a.room)} past it`}.`;
  return a.room < 0 ? `${g} round, ${cm(-a.room)} less than you.` : `${g} round, ${cm(a.room)} of room.`;
}
