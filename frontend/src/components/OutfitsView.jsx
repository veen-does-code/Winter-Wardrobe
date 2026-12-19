import { useEffect, useState } from "react";
import { getOutfits, listItems } from "../api.js";
import { LAYER_ORDER, OCCASIONS, UNDERTONES, categoryName } from "../labels.js";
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

function OutfitCard({ outfit, target, photos, index }) {
  const items = [...outfit.items].sort(
    (a, b) => LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer)
  );
  return (
    <article className="outfit">
      <h3 className="outfit__title">Outfit {index + 1}</h3>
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
    </article>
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
    savePrefs({ city, occasion, undertone });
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
        <div className="outfit-row">
          {result.outfits.map((o, i) => (
            <OutfitCard key={i} index={i} outfit={o} target={result.targetWarmth} photos={photos} />
          ))}
        </div>
      )}

      <BuyNext gaps={result?.gaps} />
    </div>
  );
}
