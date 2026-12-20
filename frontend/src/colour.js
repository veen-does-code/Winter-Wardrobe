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

export function displayColour(item) {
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
