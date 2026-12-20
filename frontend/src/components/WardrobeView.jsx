import { useCallback, useEffect, useRef, useState } from "react";
import { deleteItem, listItems, uploadPhoto, usingSampleData } from "../api.js";
import { LAYER_NAMES, LAYER_ORDER, categoryName } from "../labels.js";
import Garment from "./Garment.jsx";
import { displayColour, colourName } from "../colour.js";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

function Warmth({ value }) {
  return (
    <span className="warmth" role="img" aria-label={`Warmth ${value} of 5`} title={`Warmth ${value} of 5`}>
      <span className="warmth__track"><span className="warmth__fill" style={{ width: `${(value / 5) * 100}%` }} /></span>
      <span className="warmth__num">{value}/5</span>
    </span>
  );
}

// Every item's colour as one strip, widest for the colours you own most.
function Palette({ items }) {
  const cols = items.filter((i) => i.layer !== "unknown").map((i) => ({ hex: displayColour(i), name: colourName(i), id: i.itemId }));
  if (!cols.length) return null;
  const lum = (h) => { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
  cols.sort((a, b) => lum(a.hex) - lum(b.hex));
  const names = [...new Set(cols.map((c) => c.name))];
  return (
    <div className="palette">
      <div className="palette__strip" role="img" aria-label={`Your colours: ${names.join(", ")}`}>
        {cols.map((c) => <span key={c.id} style={{ background: c.hex }} title={c.name} />)}
      </div>
      <p className="palette__names">{names.slice(0, 8).join(", ")}{names.length > 8 ? ` and ${names.length - 8} more` : ""}</p>
    </div>
  );
}

function Uploader({ onUploaded }) {
  const input = useRef(null);
  const [jobs, setJobs] = useState([]);
  const [dragging, setDragging] = useState(false);

  const update = (id, patch) =>
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  async function handle(files) {
    for (const file of files) {
      const id = `${file.name}-${Date.now()}-${Math.random()}`;
      if (!ACCEPTED.includes(file.type)) {
        setJobs((js) => [{ id, name: file.name, stage: "Use a JPG, PNG or WebP photo", error: true }, ...js]);
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        setJobs((js) => [{ id, name: file.name, stage: "Photo is over 5 MB. Use a smaller one", error: true }, ...js]);
        continue;
      }
      setJobs((js) => [{ id, name: file.name, stage: "Starting" }, ...js]);
      try {
        const item = await uploadPhoto(file, (stage) => update(id, { stage }));
        update(id, item
          ? { stage: `Added as ${categoryName(item.category).toLowerCase()}`, done: true }
          : { stage: "Uploaded. Tagging is taking a while, refresh in a minute", done: true });
        onUploaded();
      } catch (e) {
        update(id, { stage: e.message, error: true });
      }
    }
  }

  return (
    <section className="uploader">
      <div
        className={`dropzone ${dragging ? "is-dragging" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); handle([...e.dataTransfer.files]); }}
      >
        <div className="dropzone__text">
          <p className="dropzone__title">Add clothes</p>
          <p className="dropzone__hint">
            Drop photos here, one piece per photo. Each is recognised, colour-read and sorted into a layer.
            {usingSampleData && " Uploads work once the app is connected to the API."}
          </p>
        </div>
        <button type="button" className="button" onClick={() => input.current?.click()} disabled={usingSampleData}>
          Choose photos
        </button>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED.join(",")}
          multiple
          hidden
          onChange={(e) => { handle([...e.target.files]); e.target.value = ""; }}
        />
      </div>
      {jobs.length > 0 && (
        <ul className="jobs" aria-live="polite">
          {jobs.map((j) => (
            <li key={j.id} className={j.error ? "is-error" : j.done ? "is-done" : ""}>
              <span className="jobs__name">{j.name}</span>
              <span>{j.stage}{!j.done && !j.error ? "…" : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Card({ item, onRemove }) {
  const details = [item.fit, item.formality].filter(Boolean).join(", ");
  return (
    <li className="card">
      <div className="card__photo">
        <Garment item={item} />
        <span className="card__colour">
          <span className="swatch" style={{ background: displayColour(item) }} />
          {colourName(item)}
        </span>
        <button type="button" className="card__remove" onClick={() => onRemove(item)}
          aria-label={`Remove ${categoryName(item.category).toLowerCase()}`} title="Remove">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
      </div>
      <div className="card__body">
        <div className="card__head">
          <h3 className="card__name">{categoryName(item.category)}</h3>
          <Warmth value={item.warmth || 0} />
        </div>
        {details && <p className="card__details">{details}</p>}
        {item.vibe?.length > 0 && (
          <div className="vibes">{item.vibe.map((v) => <span key={v} className="vibe">{v}</span>)}</div>
        )}
      </div>
    </li>
  );
}

export default function WardrobeView() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(await listItems());
      setError("");
    } catch (e) {
      setError(`Couldn't load your wardrobe: ${e.message}`);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function remove(item) {
    if (!window.confirm(`Remove this ${categoryName(item.category).toLowerCase()} from your wardrobe?`)) return;
    try {
      await deleteItem(item.itemId);
      setItems((xs) => xs.filter((x) => x.itemId !== item.itemId));
    } catch (e) {
      setError(`Couldn't remove the item: ${e.message}`);
    }
  }

  const [filter, setFilter] = useState("all");
  const all = items || [];
  const groups = [...LAYER_ORDER, "unknown"]
    .map((layer) => [layer, all.filter((i) => (i.layer || "unknown") === layer)])
    .filter(([, xs]) => xs.length);
  const shown = filter === "all" ? groups : groups.filter(([l]) => l === filter);

  return (
    <div className="wardrobe">
      <header className="closet">
        <div>
          <h1 className="closet__title">Your wardrobe</h1>
          <p className="closet__count">
            {items === null ? "Loading…" : `${all.length} ${all.length === 1 ? "piece" : "pieces"}`}
          </p>
        </div>
        <Palette items={all} />
      </header>

      <Uploader onUploaded={load} />
      {error && <p className="notice notice--error">{error}</p>}
      {items?.length === 0 && (
        <p className="notice">Your wardrobe is empty. Add a few photos: a top, a bottom, shoes and something warm.</p>
      )}

      {groups.length > 1 && (
        <div className="filters" role="tablist" aria-label="Show layer">
          {[["all", "All", all.length], ...groups.map(([l, xs]) => [l, LAYER_NAMES[l], xs.length])].map(([key, label, n]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key}
              className="filter" onClick={() => setFilter(key)}>
              {label} <span className="filter__n">{n}</span>
            </button>
          ))}
        </div>
      )}

      {shown.map(([layer, xs]) => (
        <section key={layer} className="shelf" aria-labelledby={`shelf-${layer}`}>
          <h2 id={`shelf-${layer}`} className="shelf__title">
            {LAYER_NAMES[layer]} <span className="shelf__count">{xs.length}</span>
          </h2>
          <ul className="shelf__items">
            {xs.map((item) => <Card key={item.itemId} item={item} onRemove={remove} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
