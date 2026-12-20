import { useCallback, useEffect, useRef, useState } from "react";
import { deleteItem, listItems, uploadPhoto, usingSampleData } from "../api.js";
import { LAYER_NAMES, LAYER_ORDER, categoryName } from "../labels.js";
import Garment from "./Garment.jsx";
import { displayColour } from "../colour.js";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

function Warmth({ value }) {
  return (
    <span className="warmth" aria-label={`Warmth ${value} of 5`} title={`Warmth ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= value ? "warmth__dot is-on" : "warmth__dot"} />
      ))}
    </span>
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
        <p className="dropzone__title">Add clothes</p>
        <p className="dropzone__hint">
          One item per photo, on a plain background. Each one is recognised and sorted into a layer automatically.
        </p>
        <button type="button" className="button" onClick={() => input.current?.click()} disabled={usingSampleData}>
          Choose photos
        </button>
        {usingSampleData && <p className="dropzone__hint">Uploads work once the app is connected to the API.</p>}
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

  const groups = [...LAYER_ORDER, "unknown"]
    .map((layer) => [layer, (items || []).filter((i) => (i.layer || "unknown") === layer)])
    .filter(([, xs]) => xs.length);

  return (
    <div className="wardrobe">
      <Uploader onUploaded={load} />
      {error && <p className="notice notice--error">{error}</p>}
      {items === null && !error && <p className="muted">Loading your wardrobe…</p>}
      {items?.length === 0 && (
        <p className="notice">Your wardrobe is empty. Add a few photos: a top, a bottom, shoes and something warm.</p>
      )}
      {groups.map(([layer, xs]) => (
        <section key={layer} className="shelf" aria-labelledby={`shelf-${layer}`}>
          <h2 id={`shelf-${layer}`} className="shelf__title">
            {LAYER_NAMES[layer]} <span className="shelf__count">{xs.length}</span>
          </h2>
          <ul className="shelf__items">
            {xs.map((item) => (
              <li key={item.itemId} className="tile">
                <div className="tile__photo"><Garment item={item} /></div>
                <div className="tile__meta">
                  <span className="tile__name">{categoryName(item.category)}</span>
                  <Warmth value={item.warmth || 0} />
                </div>
                <div className="tile__sub">
                  <span className="swatch" style={{ background: displayColour(item) }} />
                  {item.colors?.[0]?.name || "colour unknown"}, {item.fit ? `${item.fit}, ` : ""}{item.formality}
                </div>
                {item.vibe?.length > 0 && (
                  <div className="vibes">{item.vibe.map((v) => <span key={v} className="vibe">{v}</span>)}</div>
                )}
                <button type="button" className="tile__remove" onClick={() => remove(item)} aria-label={`Remove ${item.category}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
