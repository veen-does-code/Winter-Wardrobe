// Sample wardrobe used when no API is configured. Same shape as the API.
const item = (itemId, category, layer, warmth, formality, name, hex) => ({
  userId: "demo",
  itemId,
  category,
  layer,
  warmth,
  formality,
  colors: [{ name, hex, percent: 60 }],
});

export const sampleItems = [
  item("coat", "coat", "outer", 5, "smart", "black", "#2B2D33"),
  item("jacket", "jacket", "outer", 4, "casual", "blue", "#3A5A8C"),
  item("hoodie", "hoodie", "mid", 3, "casual", "gray", "#8E959C"),
  item("sweater", "sweater", "mid", 4, "casual", "green", "#2F5D50"),
  item("shirt", "shirt", "base", 1, "smart", "white", "#EDEFF0"),
  item("tshirt", "tshirt", "base", 1, "casual", "black", "#24262B"),
  item("jeans", "jeans", "bottom", 2, "casual", "blue", "#40618F"),
  item("trousers", "trousers", "bottom", 2, "smart", "black", "#2A2B30"),
  item("boots", "boots", "footwear", 4, "casual", "brown", "#6B4A33"),
  item("sneakers", "sneakers", "footwear", 2, "casual", "white", "#E4E6E7"),
  item("scarf", "scarf", "accessory", 2, "casual", "red", "#B23A48"),
];

const byId = Object.fromEntries(sampleItems.map((i) => [i.itemId, i]));
const pick = (...ids) => ids.map((id) => byId[id]);

export function sampleOutfits({ city = "Delhi", describe = "", tempC }) {
  const occasion = /interview|office|work|meeting/i.test(describe) ? "work"
    : /wedding|sangeet|reception/i.test(describe) ? "a wedding or function"
    : /trek|hike/i.test(describe) ? "a trek" : /date|dinner|party/i.test(describe) ? "a night out" : "a casual day out";
  const t = tempC !== undefined ? Number(tempC) : 6;
  const target = Math.max(0, (25 - t) / 2.5);
  const cold = t < 10;
  const sets = cold
    ? [
        [pick("coat", "hoodie", "shirt", "jeans", "boots", "scarf"), "three layers: shirt, hoodie and a coat on top. The red scarf is the one accent against neutrals, and boots keep your feet warm."],
        [pick("jacket", "sweater", "tshirt", "trousers", "boots"), "three layers: t-shirt, sweater and a jacket on top. Green and blue sit next to each other on the colour wheel, so they work together."],
        [pick("coat", "sweater", "shirt", "trousers", "boots"), "three layers: shirt, sweater and a coat on top. The green sweater is the one accent against neutrals."],
      ]
    : [
        [pick("jacket", "shirt", "jeans", "sneakers"), "a shirt with a jacket on top. The blue jacket is the one accent against neutrals."],
        [pick("sweater", "tshirt", "trousers", "boots"), "a t-shirt with a sweater on top. The green sweater is the one accent against neutrals."],
        [pick("hoodie", "shirt", "jeans", "sneakers"), "a shirt with a hoodie on top. All neutral colours, so everything goes together."],
      ];
  const outfits = sets.map(([items, why], i) => {
    const warmth = items
      .filter((x) => ["base", "mid", "outer", "accessory"].includes(x.layer))
      .reduce((s, x) => s + x.warmth, 0);
    return {
      items,
      warmth,
      score: 5 - i,
      explanation: `Feels like ${Math.round(t)}\u00a0°C in ${city}, so ${why} Works for ${occasion}.`,
    };
  });
  return {
    weather: { city, tempC: t, feelsLikeMinC: t, source: tempC !== undefined ? "override" : "sample" },
    occasion,
    targetWarmth: Math.round(target * 10) / 10,
    itemCount: sampleItems.length,
    outfits,
    message: null,
    plan: describe ? { summary: `Planning for ${occasion}.` } : null,
    gaps: [
      { label: "smart shoes", layer: "footwear", hex: "#1d1f24", unlocksTonight: 4, unlocksColder: 3,
        reason: `4 more ${occasion} outfits for tonight, and 3 for a night around ${Math.round(t - 6)}\u00a0°C. Pairs with your shirt and trousers.` },
      { label: "thermal top", layer: "base", hex: "#e9e6df", unlocksTonight: 6, unlocksColder: 8,
        reason: `6 more ${occasion} outfits for tonight, and 8 for a night around ${Math.round(t - 6)}\u00a0°C. Pairs with your jeans and jacket.` },
    ],
  };
}
