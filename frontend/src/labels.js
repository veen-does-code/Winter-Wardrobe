export const LAYER_ORDER = ["outer", "mid", "base", "bottom", "footwear", "accessory"];

export const LAYER_NAMES = {
  outer: "Outer layers",
  mid: "Mid layers",
  base: "Base layers",
  bottom: "Bottoms",
  footwear: "Shoes",
  accessory: "Accessories",
  unknown: "Not recognised",
};

const CATEGORY_NAMES = { tshirt: "T-shirt", unknown: "Unrecognised item" };

export function categoryName(c = "") {
  return CATEGORY_NAMES[c] || c.charAt(0).toUpperCase() + c.slice(1);
}

export const OCCASIONS = [
  ["casual", "Casual"],
  ["college", "College"],
  ["office", "Office"],
  ["wedding", "Wedding"],
  ["night out", "Night out"],
  ["trek", "Trek"],
];

export const UNDERTONES = [
  ["", "Not sure"],
  ["warm", "Warm"],
  ["cool", "Cool"],
  ["neutral", "Neutral"],
];
