// The item's photo, or a simple silhouette in its main colour when there
// is no photo (sample data) or the photo fails to load.
import { useState } from "react";
import { displayColour } from "../colour.js";

const SHAPES = {
  outer: "M26 4 L36 2 L40 14 L44 2 L54 4 L64 14 L68 58 L60 58 L58 24 L58 78 L22 78 L22 24 L20 58 L12 58 L16 14 Z M40 14 L40 78",
  mid: "M24 12 L34 8 Q40 14 46 8 L56 12 L70 30 L62 36 L56 30 L56 72 L24 72 L24 30 L18 36 L10 30 Z",
  base: "M26 12 L34 8 Q40 13 46 8 L54 12 L66 24 L58 30 L54 26 L54 72 L26 72 L26 26 L22 30 L14 24 Z",
  bottom: "M26 8 L54 8 L58 74 L44 74 L40 30 L36 74 L22 74 Z",
  footwear: "M20 22 L34 22 L34 46 Q46 46 60 52 Q66 56 64 62 L18 62 Z",
  accessory: "M18 20 Q40 10 62 20 L62 30 Q40 22 18 30 Z M44 26 L52 70 L44 72 L38 28 Z",
};

export function mainColour(item) {
  return displayColour(item);
}

export default function Garment({ item, className = "" }) {
  const [broken, setBroken] = useState(false);
  if (item.imageUrl && !broken) {
    return (
      <img
        className={`garment ${className}`}
        src={item.imageUrl}
        alt={item.category}
        loading="lazy"
        onError={() => setBroken(true)}
      />
    );
  }
  const fill = mainColour(item);
  return (
    <svg className={`garment garment--shape ${className}`} viewBox="0 0 80 80" role="img" aria-label={item.category}>
      <path d={SHAPES[item.layer] || SHAPES.base} fill={fill} stroke="#1C2541" strokeOpacity="0.25" strokeWidth="1.5" />
    </svg>
  );
}
