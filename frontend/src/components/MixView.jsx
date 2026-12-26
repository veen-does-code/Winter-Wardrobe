// Mix & match: pick pieces yourself and see them on your figure straight
// away. "Surprise me" deals a random outfit that still follows the rules.
import { useEffect, useMemo, useState } from "react";
import { listItems } from "../api.js";
import { LAYER_NAMES, categoryName } from "../labels.js";
import AvatarStage from "./AvatarStage.jsx";
import { DEFAULT_SHAPE } from "./Figure.jsx";
import Garment from "./Garment.jsx";
import { colourName } from "../colour.js";
import { storageKey } from "../auth.js";

const LEFT = ["outer", "mid", "base"];
const RIGHT = ["bottom", "footwear", "accessory"];
const TAILORED = new Set(["blazer", "suit"]);
const SPORTY = new Set(["hoodie", "sweatshirt"]);
const CASUAL_ACC = new Set(["beanie", "cap"]);
const LEVEL = { casual: 0, smart: 1, ethnic: 1, formal: 2 };

function shapeFromPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(storageKey("winter-wardrobe-prefs"))) || {};
    return { ...DEFAULT_SHAPE, ...(p.shape || {}) };
  } catch {
    return DEFAULT_SHAPE;
  }
}

// What's wrong with a look, if anything (same spirit as the outfit engine).
function check(picked) {
  const by = Object.fromEntries(picked.map((i) => [i.layer, i]));
  const issues = [];
  if (!by.base) issues.push("Add a base layer, like a shirt or t-shirt.");
  if (by.base?.category !== "dress" && !by.bottom) issues.push("Add something for your legs.");
  if (!by.footwear) issues.push("Pick shoes.");
  if (TAILORED.has(by.outer?.category) && SPORTY.has(by.mid?.category))
    issues.push("A hoodie under a blazer fights it; try a knit or just the shirt.");
  if (TAILORED.has(by.outer?.category) && CASUAL_ACC.has(by.accessory?.category))
    issues.push("A beanie dresses the blazer down too far.");
  const levels = picked.filter((i) => !["accessory", "footwear"].includes(i.layer)).map((i) => LEVEL[i.formality] ?? 0);
  if (levels.length && Math.max(...levels) - Math.min(...levels) >= 2)
    issues.push("This mixes very casual and very formal pieces.");
  return issues;
}

const pickOne = (xs) => xs[Math.floor(Math.random() * xs.length)];

function surprise(byLayer) {
  for (let t = 0; t < 80; t++) {
    const look = {};
    if (!byLayer.base.length) return {};
    look.base = pickOne(byLayer.base);
    if (look.base.category !== "dress" && byLayer.bottom.length) look.bottom = pickOne(byLayer.bottom);
    if (byLayer.footwear.length) look.footwear = pickOne(byLayer.footwear);
    if (byLayer.mid.length && Math.random() < 0.6) look.mid = pickOne(byLayer.mid);
    if (byLayer.outer.length && Math.random() < 0.75) look.outer = pickOne(byLayer.outer);
    if (byLayer.accessory.length && Math.random() < 0.3) look.accessory = pickOne(byLayer.accessory);
    if (!check(Object.values(look)).length) return look;
  }
  return {};
}

function Rail({ layers, byLayer, look, onPick }) {
  return (
    <div className="rail">
      {layers.filter((l) => byLayer[l].length).map((layer) => (
        <section key={layer} className="rail__group" aria-label={LAYER_NAMES[layer]}>
          <h2 className="rail__title">{LAYER_NAMES[layer]}</h2>
          <ul className="rail__items">
            {byLayer[layer].map((item) => {
              const on = look[layer]?.itemId === item.itemId;
              return (
                <li key={item.itemId}>
                  <button type="button" className="pick" aria-pressed={on} onClick={() => onPick(item)}
                    title={`${colourName(item)} ${categoryName(item.category).toLowerCase()}`}>
                    <span className="pick__photo"><Garment item={item} /></span>
                    <span className="pick__name">{categoryName(item.category)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function MixView() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [look, setLook] = useState({});
  const [deal, setDeal] = useState(0);
  const shape = useMemo(shapeFromPrefs, []);

  useEffect(() => {
    listItems().then(setItems).catch((e) => setError(`Couldn't load your wardrobe: ${e.message}`));
  }, []);

  const byLayer = useMemo(() => {
    const g = Object.fromEntries([...LEFT, ...RIGHT].map((l) => [l, []]));
    (items || []).forEach((i) => g[i.layer]?.push(i));
    return g;
  }, [items]);

  useEffect(() => { if (items?.length) setLook(surprise(byLayer)); }, [items, byLayer]);

  const toggle = (item) =>
    setLook((l) => {
      const next = { ...l };
      if (next[item.layer]?.itemId === item.itemId) delete next[item.layer];
      else next[item.layer] = item;
      return next;
    });

  const picked = Object.values(look);
  const issues = check(picked);
  const warmth = picked.filter((i) => ["outer", "mid", "base", "accessory"].includes(i.layer))
    .reduce((s, i) => s + (i.warmth || 0), 0);

  return (
    <div className="mix">
      <header className="mix__head">
        <h1 className="closet__title">Mix and match</h1>
        <p className="closet__count">Tap pieces to try them on. Tap again to take them off.</p>
      </header>
      {error && <p className="notice notice--error">{error}</p>}
      {items === null && !error && <p className="muted">Loading your wardrobe…</p>}
      {items?.length === 0 && <p className="notice">Add some clothes in My wardrobe first.</p>}
      {items?.length > 0 && (
        <div className="mix__grid">
          <Rail layers={LEFT} byLayer={byLayer} look={look} onPick={toggle} />
          <div className="mix__stage">
            <AvatarStage items={picked} shape={shape} animateKey={`${deal}-${picked.map((i) => i.itemId).join()}`} />
            <div className="mix__bar">
              <p className="mix__warmth"><span className="mix__num">{warmth}</span> warmth on top</p>
              <div className="mix__actions">
                <button type="button" className="button button--ghost" onClick={() => setLook({})}>Clear</button>
                <button type="button" className="button" onClick={() => { setLook(surprise(byLayer)); setDeal((d) => d + 1); }}>
                  Surprise me
                </button>
              </div>
            </div>
            <p className={`mix__verdict ${issues.length ? "is-off" : "is-ok"}`} aria-live="polite">
              {issues.length ? issues[0] : "This works. Layers are in order and the pieces suit each other."}
            </p>
          </div>
          <Rail layers={RIGHT} byLayer={byLayer} look={look} onPick={toggle} />
        </div>
      )}
    </div>
  );
}
