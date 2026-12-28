// Works out a product from its shop link. The big shops don't let other sites
// read their pages, but their links already spell out what the product is.
const COLOURS = [
  ["navy blue", "#1f2a44"], ["sky blue", "#8fbbe0"], ["light blue", "#a9c6e2"], ["royal blue", "#2a4fb0"], ["off white", "#f0ebdf"], ["olive green", "#5c6238"],
  ["navy", "#1f2a44"], ["black", "#1c1d20"], ["white", "#f3f3f1"], ["charcoal", "#3d4146"], ["grey", "#8b8f95"], ["gray", "#8b8f95"], ["red", "#b3282d"],
  ["maroon", "#5e1b28"], ["burgundy", "#5e1b28"], ["wine", "#5e1b28"], ["blue", "#33619e"], ["teal", "#1f6d72"], ["green", "#35694a"], ["olive", "#5c6238"],
  ["khaki", "#a89870"], ["beige", "#d3c1a0"], ["cream", "#eee5d0"], ["brown", "#6a4630"], ["tan", "#b98d5f"], ["camel", "#b98d5f"], ["rust", "#a24d28"],
  ["mustard", "#c8982f"], ["yellow", "#e5c23e"], ["orange", "#d9722e"], ["peach", "#efb596"], ["pink", "#dc97a8"], ["lavender", "#b3a4d1"], ["purple", "#674a8c"],
];
const TYPES = [
  [/\b(t-?shirts?|tshirts?|tees?|polos?)\b/, "tshirt"], [/\bsweat-?shirts?\b/, "sweatshirt"], [/\bhood(ie|ies|ed)\b/, "hoodie"],
  [/\bcardigans?\b/, "cardigan"], [/\b(sweaters?|pullovers?|jumpers?)\b/, "sweater"], [/\bkurt(a|as|i|is)\b/, "kurta"], [/\bfleece\b/, "fleece"],
  [/\b(waistcoats?|nehru jackets?|gilets?|sleeveless jackets?)\b/, "vest"], [/\bblazers?\b/, "blazer"], [/\b(overcoats?|trench ?coats?|coats?)\b/, "coat"],
  [/\b(jackets?|bombers?|windcheaters?|shackets?)\b/, "jacket"], [/\bshirts?\b/, "shirt"], [/\b(dress|dresses|gowns?)\b/, "dress"], [/\bjeans?\b/, "jeans"],
  [/\bskirts?\b/, "skirt"], [/\bshorts\b/, "shorts"], [/\b(trousers?|chinos?|pants?|joggers?|track ?pants?|cargos?)\b/, "trousers"],
  [/\b(sneakers?|boots?|shoes?|sandals?|loafers?|scar(f|ves)|beanies?|caps?|gloves?|socks?|belts?|watches|watch|bags?|backpacks?)\b/, "other"],
];
// shops whose terms rule out automatic reading: we never fetch these pages
const CLOSED = [
  [/(^|\.)(amazon\.[a-z.]+|amzn\.(in|to|eu))$/, "Amazon"], [/(^|\.)(myntra\.com|myntr\.it)$/, "Myntra"], [/(^|\.)(flipkart\.com|fkrt\.(it|in|co))$/, "Flipkart"],
  [/(^|\.)ajio\.com$/, "Ajio"], [/(^|\.)(nykaafashion|nykaa)\.com$/, "Nykaa"], [/(^|\.)meesho\.com$/, "Meesho"], [/(^|\.)tatacliq\.com$/, "Tata CLiQ"],
];

export function guessDetails(text) {
  const t = ` ${text.toLowerCase().replace(/[-_+]+/g, " ").replace(/\bt shirts?\b/g, "tshirt")} `;
  const type = TYPES.map(([re, c]) => [t.search(re), c]).filter(([i]) => i >= 0);
  // "hooded sweatshirt" is a hoodie; otherwise the last type named is the thing itself
  const category = type.some(([, c]) => c === "hoodie") && !type.some(([, c]) => c === "jacket" || c === "coat") ? "hoodie" : type.sort((a, b) => b[0] - a[0])[0]?.[1] || null;
  const colour = COLOURS.find(([n]) => new RegExp(`\\b${n}\\b`).test(t));
  return {
    category,
    colour: colour ? { name: colour[0], hex: colour[1] } : null,
    pattern: /\b(striped?|stripes)\b/.test(t) ? "striped" : /\b(check(s|ed|ered)?|plaid|tartan)\b/.test(t) ? "checked" : /\b(print(s|ed)?|floral)\b/.test(t) ? "printed" : /\bgraphic\b/.test(t) ? "graphic" : "solid",
    fit: /\bover ?sized?\b/.test(t) ? "oversized" : /\b(relaxed|loose|baggy|boxy)\b/.test(t) ? "relaxed" : /\b(slim|skinny|muscle)\b/.test(t) ? "slim" : "regular",
    body: /\b(women|womens|woman|ladies|girls?)\b/.test(t) ? "feminine" : /\b(men|mens|man|boys?)\b/.test(t) ? "masculine" : null,
  };
}

/** Everything a link tells us, or null if it isn't one. */
export function readLink(raw) {
  // phones share "Look at this! https://…", so take the link out of the text
  const found = String(raw || "").trim().match(/https?:\/\/[^\s"'<>]+/i)?.[0] || (/^[\w-]+(\.[\w-]+)+\/\S*$/.test(String(raw).trim()) ? `https://${raw.trim()}` : null);
  if (!found) return null;
  let u;
  try { u = new URL(found); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const closed = CLOSED.find(([re]) => re.test(host));
  const parts = u.pathname.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  const words = parts.filter((p) => /[a-z]{3}/i.test(p) && p.includes("-") && !/^dp$/i.test(p)).sort((a, b) => b.length - a.length)[0] || "";
  const name = words.replace(/[-_+]+/g, " ").replace(/\.(html?|php)$/, "").trim();
  const store = closed?.[1] || host.replace(/^(shop|store|in)\./, "").split(".")[0].replace(/^./, (c) => c.toUpperCase());
  return {
    url: `${u.origin}${u.pathname}`, store, closed: Boolean(closed),
    title: name ? name.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : "",
    // Myntra: /type/brand/name/id; the type is the surest word we have
    ...guessDetails(closed?.[1] === "Myntra" ? `${name} ${parts[0] || ""}` : name),
  };
}

/* What it goes with ---------------------------------------------------- */

const LAYER = {
  tshirt: "base", shirt: "base", kurta: "base", dress: "base", sweater: "mid", sweatshirt: "mid", hoodie: "mid", cardigan: "mid", vest: "mid",
  fleece: "outer", blazer: "outer", jacket: "outer", coat: "outer", jeans: "bottom", trousers: "bottom", shorts: "bottom", skirt: "bottom",
};
export const layerOf = (c) => LAYER[c];
const LEVEL = { casual: 0, smart: 1, ethnic: 1, formal: 2 };
const DRESSY = { shirt: 1, blazer: 1, coat: 1, trousers: 1, kurta: 1, dress: 1, sweater: 1, cardigan: 1, vest: 1 };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function hue(hex) {
  const [r, g, b] = rgb(hex), max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 32 || max < 52) return null; // neutral
  const h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  return (h * 60 + 360) % 360;
}
export function coloursAgree(a, b) {
  const x = hue(a), y = hue(b);
  if (x === null || y === null) return true;
  const d = Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
  return d <= 40 || d >= 150;
}

/** Pieces in a wardrobe that suit a product, and any it nearly repeats. */
export function match(product, items, hexOf) {
  const layer = LAYER[product.category], level = DRESSY[product.category] ?? 0;
  const others = items.filter((i) => i.layer && i.layer !== layer && i.layer !== "unknown" && !(product.category === "dress" && i.layer === "bottom"));
  const sporty = new Set(["hoodie", "sweatshirt"]), tailored = new Set(["blazer", "suit"]);
  const goes = others.filter((i) => Math.abs((LEVEL[i.formality] ?? 0) - level) < 2
    && !(tailored.has(product.category) && sporty.has(i.category)) && !(sporty.has(product.category) && tailored.has(i.category))
    && (i.layer === "footwear" || i.category === "jeans" || coloursAgree(product.hex, hexOf(i))));
  const twins = items.filter((i) => i.category === product.category && Math.hypot(...rgb(hexOf(i)).map((v, k) => v - rgb(product.hex)[k])) < 75);
  return { goes, twins, others: others.length };
}
