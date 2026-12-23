// Rekognition snaps colours to the nearest CSS colour name, so a black
// leather jacket can come back as "#2f4f4f" (dark slate grey, which looks
// green). We blend an item's top colours by how much of the garment each
// covers, and take most of the tint out of neutrals.

const NEUTRAL = new Set(["black", "grey", "gray", "white", "silver"]);

const rgb = (hex) => {
  const n = parseInt((hex || "#8a939b").replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

// Denim is almost always blue, but Rekognition often calls it grey. Grey
// jeans that aren't near-black are drawn as denim of the same lightness.
const DARK_DENIM = [44, 62, 92];
const LIGHT_DENIM = [150, 172, 204];

export function displayColour(item) {
  const base = rawColour(item);
  if (item?.category !== "jeans") return base;
  const [r, g, b] = rgb(base);
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (sat > 40 || grey < 45) return base; // already coloured, or truly black
  const t = Math.min(1, Math.max(0, (grey - 45) / 160));
  return toHex(DARK_DENIM.map((v, k) => v + (LIGHT_DENIM[k] - v) * t));
}

function rawColour(item) {
  const cols = (item?.colors || []).filter((c) => c && c.hex);
  if (!cols.length) return "#8a939b";
  if (cols.length === 1 || cols[0].percent === undefined) {
    return neutralise(rgb(cols[0].hex), cols[0].name);
  }
  // blend the colours that make up most of the garment
  const top = cols.slice(0, 3).filter((c) => (c.percent ?? 0) >= 5);
  const total = top.reduce((s, c) => s + (c.percent || 0), 0) || 1;
  const mix = [0, 1, 2].map((k) => top.reduce((s, c) => s + rgb(c.hex)[k] * (c.percent || 0), 0) / total);
  const neutralShare = top.filter((c) => NEUTRAL.has((c.name || "").toLowerCase()))
    .reduce((s, c) => s + (c.percent || 0), 0) / total;
  return neutralShare >= 0.6 ? neutralise(mix, "grey") : toHex(mix);
}

function neutralise(c, name) {
  if (!NEUTRAL.has((name || "").toLowerCase())) return toHex(c);
  const grey = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  // dark neutrals lose most of their tint (no green "black" jackets);
  // light ones keep more, so a chambray shirt still reads blue-grey
  const keep = grey < 90 ? 0.25 : 0.6;
  return toHex(c.map((v) => grey + (v - grey) * keep));
}

// Rekognition's colour words are mostly "grey" (it snaps to slate greys).
// Gemini-tagged items keep their own name; for the rest we name the shade
// we actually draw.
export function colourName(item) {
  const given = item?.colors?.[0]?.name;
  if ((item?.aiLook || item?.edited) && given) return given;
  const [r, g, b] = rgb(displayColour(item));
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const light = (max + min) / 2 / 255;
  const sat = max === min ? 0 : (max - min) / 255 / (1 - Math.abs(2 * light - 1));
  if (item?.category === "jeans") return light < 0.3 ? "dark denim" : light > 0.55 ? "light wash denim" : "mid blue denim";
  if (light < 0.2) return "black";
  if (sat < 0.12 || max - min < 18) {
    // Rekognition files blue-grey (chambray, washed fleece) under "grey";
    // the unflattened blend still leans blue, so say so.
    const [rr, rg, rb] = rgb(rawBlend(item));
    if (light > 0.35 && rb - rr >= 18 && rb >= rg) return light > 0.62 ? "light blue-grey" : "blue-grey";
    if (light > 0.82) return "white";
    if (light > 0.62) return "light grey";
    if (light < 0.32) return "charcoal";
    return "grey";
  }
  let h = 0;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  if (h >= 15 && h < 50 && light > 0.5 && sat < 0.65) return "camel";
  const hue = h < 15 || h >= 345 ? "red" : h < 40 ? (light < 0.45 ? "brown" : "orange")
    : h < 65 ? (light < 0.45 ? "olive" : "yellow") : h < 165 ? "green" : h < 195 ? "teal"
    : h < 255 ? "blue" : h < 290 ? "purple" : "pink";
  const muted = sat < 0.3 && hue === "blue" ? "slate blue" : sat < 0.3 ? `muted ${hue}` : hue;
  return light < 0.3 ? `dark ${muted}` : light > 0.7 ? `light ${muted}` : muted;
}

function rawBlend(item) {
  const top = (item?.colors || []).filter((c) => c && c.hex).slice(0, 3);
  if (!top.length) return "#8a939b";
  const total = top.reduce((s, c) => s + (c.percent ?? 1), 0) || 1;
  return toHex([0, 1, 2].map((k) => top.reduce((s, c) => s + rgb(c.hex)[k] * (c.percent ?? 1), 0) / total));
}
