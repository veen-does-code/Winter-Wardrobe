import { useEffect, useState } from "react";
import { getOutfits, listItems } from "../api.js";
import { LAYER_ORDER, OCCASIONS, UNDERTONES, categoryName } from "../labels.js";
import Figure, { BUILDS, DEFAULT_SHAPE, SKIN_TONES } from "./Figure.jsx";
import Garment from "./Garment.jsx";

const PREFS_KEY = "winter-wardrobe-prefs";

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
  } catch {
    return {};
  }
}

function savePrefs(p) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}

function Thermometer({ warmth, target }) {
  const max = Math.max(target + 4, warmth, 6);
  const fill = Math.min(100, (warmth / max) * 100);
  const mark = Math.min(100, (target / max) * 100);
  return (
    <div className="thermo" role="img" aria-label={`Warmth ${warmth}, about ${Math.round(target)} needed`}>
      <div className="thermo__tube">
        <div className="thermo__fill" style={{ height: `${fill}%` }} />
        <div className="thermo__mark" style={{ bottom: `${mark}%` }}>
          <span>needs {Math.round(target)}</span>
        </div>
      </div>
      <div className="thermo__bulb" />
      <div className="thermo__value">{warmth}</div>
    </div>
  );
}

function OutfitDetail({ outfit, target, photos }) {
  const items = [...outfit.items].sort(
    (a, b) => LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer)
  );
  return (
    <div className="detail">
      <div className="outfit__body">
        <ol className="stack">
          {items.map((it) => (
            <li key={it.itemId} className={`stack__item stack__item--${it.layer}`}>
              <Garment item={{ ...it, imageUrl: photos[it.itemId] }} />
              <span className="stack__label">{categoryName(it.category)}</span>
            </li>
          ))}
        </ol>
        <Thermometer warmth={outfit.warmth} target={target} />
      </div>
      <p className="outfit__why">{outfit.explanation}</p>
    </div>
  );
}

function ShapePanel({ shape, onChange }) {
  const set = (patch) => onChange({ ...shape, ...patch });
  const slider = (key, label, min, max, show) => (
    <label className="shape__row">
      <span className="shape__label">{label}<span className="muted">{show(shape[key])}</span></span>
      <input type="range" min={min} max={max} value={shape[key]}
        onChange={(e) => set({ [key]: Number(e.target.value), build: key === "height" ? shape.build : "custom" })} />
    </label>
  );
  const word = (v) => (v < 34 ? "Narrow" : v < 67 ? "Medium" : "Broad");
  return (
    <div className="shape">
      <h2 className="shape__title">Your shape</h2>
      <p className="muted shape__hint">Outfits are shown on a figure like you. Saved in this browser.</p>
      <div className="seg" role="group" aria-label="Build">
        {Object.keys(BUILDS).map((b) => (
          <button key={b} type="button" aria-pressed={shape.build === b}
            onClick={() => set({ ...BUILDS[b], build: b })}>
            {b.charAt(0).toUpperCase() + b.slice(1)}
          </button>
        ))}
      </div>
      {slider("height", "Height", 150, 195, (v) => `${v} cm`)}
      {slider("shoulders", "Shoulders", 0, 100, word)}
      {slider("waist", "Waist", 0, 100, word)}
      {slider("hips", "Hips", 0, 100, word)}
      <div className="shape__row">
        <span className="shape__label">Skin tone</span>
        <div className="tones">
          {SKIN_TONES.map((t, i) => (
            <button key={t} type="button" className="tone" style={{ background: t }}
              aria-label={`Skin tone ${i + 1}`} aria-pressed={shape.skin === i}
              onClick={() => set({ skin: i })} />
          ))}
        </div>
      </div>
    </div>
  );
}

function DressingRoom({ result, photos, shape, onShape }) {
  const [pick, setPick] = useState(0);
  const [hidden, setHidden] = useState(new Set());
  const outfits = result.outfits;
  const outfit = outfits[Math.min(pick, outfits.length - 1)];

  useEffect(() => { setPick(0); setHidden(new Set()); }, [result]);
  useEffect(() => { setHidden(new Set()); }, [pick]);

  const toggle = (id) =>
    setHidden((h) => {
      const n = new Set(h);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const worn = [...outfit.items].sort(
    (a, b) => LAYER_ORDER.indexOf(b.layer) - LAYER_ORDER.indexOf(a.layer)
  );

  return (
    <section className="dressing" aria-label="Outfits">
      <ShapePanel shape={shape} onChange={onShape} />
      <div className="stage">
        <div className="seg seg--outfits" role="tablist" aria-label="Choose an outfit">
          {outfits.map((_, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === pick} onClick={() => setPick(i)}>
              Outfit {i + 1}
            </button>
          ))}
        </div>
        <Figure items={outfit.items} shape={shape} hidden={hidden} animateKey={`${pick}-${outfit.items.map((i) => i.itemId).join()}`} />
        <div className="layers">
          <span className="layers__title">Layers</span>
          {worn.map((it) => (
            <button key={it.itemId} type="button" className="chip" aria-pressed={!hidden.has(it.itemId)}
              onClick={() => toggle(it.itemId)}
              title={hidden.has(it.itemId) ? "Put it back on" : "Take it off"}>
              <span className="swatch" style={{ background: it.colors?.[0]?.hex || "#9AA5AE" }} />
              {categoryName(it.category)}
            </button>
          ))}
          <span className="muted layers__hint">Tap a layer to take it off</span>
        </div>
      </div>
      <OutfitDetail outfit={outfit} target={result.targetWarmth} photos={photos} />
    </section>
  );
}

function BuyNext({ gaps }) {
  if (!gaps?.length) return null;
  return (
    <section className="buynext" aria-labelledby="buynext-title">
      <h2 id="buynext-title" className="buynext__title">Buy next</h2>
      <p className="muted">What your wardrobe is missing for this weather and occasion.</p>
      <ul className="buynext__list">
        {gaps.map((g) => (
          <li key={g.label} className="buynext__item">
            <div className="buynext__shape">
              <Garment item={{ category: g.label, layer: g.layer, colors: [{ hex: g.hex }] }} />
            </div>
            <div>
              <p className="buynext__name">{g.label.charAt(0).toUpperCase() + g.label.slice(1)}</p>
              <p className="buynext__why">{g.reason}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function OutfitsView() {
  const saved = loadPrefs();
  const [city, setCity] = useState(saved.city || "Delhi");
  const [occasion, setOccasion] = useState(saved.occasion || "casual");
  const [undertone, setUndertone] = useState(saved.undertone || "");
  const [shape, setShape] = useState({ ...DEFAULT_SHAPE, ...(saved.shape || {}) });
  const [useLive, setUseLive] = useState(true);
  const [tempC, setTempC] = useState(6);
  const [result, setResult] = useState(null);
  const [photos, setPhotos] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(e) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    savePrefs({ city, occasion, undertone, shape });
    try {
      const [res, items] = await Promise.all([
        getOutfits({ city, occasion, undertone, tempC: useLive ? null : tempC }),
        listItems(),
      ]);
      setPhotos(Object.fromEntries(items.map((i) => [i.itemId, i.imageUrl])));
      setResult(res);
    } catch (err) {
      setError(`Couldn't get outfits: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function changeShape(next) {
    setShape(next);
    savePrefs({ city, occasion, undertone, shape: next });
  }

  const w = result?.weather;
  return (
    <div className="outfits">
      <form className="controls" onSubmit={run}>
        <label className="field">
          <span>City</span>
          <input value={city} onChange={(e) => setCity(e.target.value)} required />
        </label>
        <label className="field">
          <span>Occasion</span>
          <select value={occasion} onChange={(e) => setOccasion(e.target.value)}>
            {OCCASIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Skin undertone</span>
          <select value={undertone} onChange={(e) => setUndertone(e.target.value)}>
            {UNDERTONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <fieldset className="field field--weather">
          <legend>Weather</legend>
          <label className="check">
            <input type="checkbox" checked={useLive} onChange={(e) => setUseLive(e.target.checked)} />
            Live forecast
          </label>
          {!useLive && (
            <label className="range">
              <input type="range" min="-10" max="30" value={tempC} onChange={(e) => setTempC(Number(e.target.value))} />
              <span>{tempC} °C</span>
            </label>
          )}
        </fieldset>
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Dressing you…" : "Get outfits"}
        </button>
      </form>

      {error && <p className="notice notice--error">{error}</p>}

      {w && (
        <header className="readout">
          <p className="readout__temp">
            <span className="readout__num">{Math.round(w.feelsLikeMinC)}°</span>
          </p>
          <div className="readout__text">
            <p className="readout__line">Feels like {Math.round(w.feelsLikeMinC)} °C in {w.city} at its coldest over the next 12 hours.</p>
            <p className="muted">
              {w.source === "open-meteo" && `Now ${Math.round(w.tempC)} °C. Forecast from Open-Meteo.`}
              {w.source === "override" && "Temperature picked by you."}
              {w.source === "fallback" && "Live forecast unavailable, so 15 °C is assumed."}
              {w.source === "sample" && "Sample forecast."}
              {" "}Outfits need a warmth of about {Math.round(result.targetWarmth)}.
            </p>
          </div>
        </header>
      )}

      {result?.message && <p className="notice">{result.message}</p>}

      {result?.outfits?.length > 0 && (
        <DressingRoom result={result} photos={photos} shape={shape} onShape={changeShape} />
      )}

      <BuyNext gaps={result?.gaps} />
    </div>
  );
}
