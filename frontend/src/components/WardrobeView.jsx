import { useCallback, useEffect, useRef, useState } from "react";
import { copyDemo, deleteItem, detectPieces, listItems, updateItem, uploadPhoto, usingSampleData } from "../api.js";
import {
  CATALOGUE, FITS, FORMALITIES, LAYER_NAMES, LAYER_ORDER, PATTERNS, categoryName,
} from "../labels.js";
import { cutOut, warmUp } from "../cutout.js";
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

const MAX_SIDE = 1600;   // photos are scaled down to this before anything else
const DETECT_SIDE = 1024; // what the detector sees
const ITEM_SIDE = 1000;   // longest side of each saved piece

function canvasOf(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function scaled(source, maxSide) {
  const s = Math.min(1, maxSide / Math.max(source.width, source.height));
  const c = canvasOf(source.width * s, source.height * s);
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

const toBlob = (canvas, type, q) => new Promise((r) => canvas.toBlob(r, type, q));

async function loadPhoto(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = scaled(bmp, MAX_SIDE);
  bmp.close?.();
  return canvas;
}

// Crop one piece out of the photo, with a little margin so edges aren't cut.
function crop(canvas, box) {
  const m = 0.03;
  const x = Math.max(0, box.x - m), y = Math.max(0, box.y - m);
  const w = Math.min(1 - x, box.w + 2 * m), h = Math.min(1 - y, box.h + 2 * m);
  const c = canvasOf(w * canvas.width, h * canvas.height);
  c.getContext("2d").drawImage(canvas, x * canvas.width, y * canvas.height, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}

const BG_KEY = "winter-wardrobe-remove-bg";

function Review({ photo, removeBg, setRemoveBg, onAdd, onSkip }) {
  const { url, pieces, detecting, name } = photo;
  const [on, setOn] = useState(() => pieces.map(() => true));
  useEffect(() => setOn(pieces.map(() => true)), [pieces]);
  const chosen = pieces.filter((_, i) => on[i]);
  const toggle = (i) => setOn((xs) => xs.map((v, k) => (k === i ? !v : v)));

  return (
    <section className="review" aria-label={`Review ${name}`}>
      <div className="review__photo">
        <img src={url} alt="" />
        {pieces.map((p, i) => (
          <button key={i} type="button" className="review__box" aria-pressed={on[i]}
            style={{ left: `${p.box.x * 100}%`, top: `${p.box.y * 100}%`, width: `${p.box.w * 100}%`, height: `${p.box.h * 100}%` }}
            onClick={() => toggle(i)} aria-label={`${on[i] ? "Skip" : "Add"} ${p.label}`}>
            <span className="review__num">{i + 1}</span>
          </button>
        ))}
        {detecting && <div className="review__scan" aria-hidden="true" />}
      </div>
      <div className="review__side">
        <h2 className="review__title">
          {detecting ? "Finding each piece…" : pieces.length > 1 ? `Found ${pieces.length} pieces`
            : pieces.length === 1 ? "Found 1 piece" : "Add this photo"}
        </h2>
        {!detecting && pieces.length === 0 && (
          <p className="muted">No separate pieces found, so the whole photo becomes one item.</p>
        )}
        {pieces.length > 0 && (
          <ul className="review__list">
            {pieces.map((p, i) => (
              <li key={i}>
                <label className="check">
                  <input type="checkbox" checked={on[i]} onChange={() => toggle(i)} />
                  <span className="review__num">{i + 1}</span>
                  <span>{p.label}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <label className="check review__bg">
          <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} />
          <span>Remove backgrounds <span className="muted">(runs on this device)</span></span>
        </label>
        <div className="review__actions">
          <button type="button" className="button" disabled={detecting || (pieces.length > 0 && !chosen.length)}
            onClick={() => onAdd(pieces.length ? chosen : [null])}>
            {pieces.length ? `Add ${chosen.length} ${chosen.length === 1 ? "piece" : "pieces"}` : "Add photo"}
          </button>
          {pieces.length > 1 && (
            <button type="button" className="button button--ghost" onClick={() => onAdd([null])}>Add as one item</button>
          )}
          <button type="button" className="button button--ghost" onClick={onSkip}>Skip</button>
        </div>
      </div>
    </section>
  );
}

function Uploader({ onUploaded }) {
  const input = useRef(null);
  const [jobs, setJobs] = useState([]);
  const [queue, setQueue] = useState([]); // photos waiting for review
  const [dragging, setDragging] = useState(false);
  const [removeBg, setRemoveBgState] = useState(() => {
    try { return localStorage.getItem(BG_KEY) !== "off"; } catch { return true; }
  });
  const setRemoveBg = (v) => {
    setRemoveBgState(v);
    try { localStorage.setItem(BG_KEY, v ? "on" : "off"); } catch { /* storage unavailable */ }
  };

  const update = (id, patch) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  const patchPhoto = (id, patch) => setQueue((q) => q.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const fail = (name, stage) =>
    setJobs((js) => [{ id: `${name}-${Math.random()}`, name, stage, error: true }, ...js]);

  async function handle(files) {
    if (removeBg) warmUp();
    for (const file of files) {
      if (!ACCEPTED.includes(file.type)) { fail(file.name, "Use a JPG, PNG or WebP photo"); continue; }
      if (file.size > 20 * 1024 * 1024) { fail(file.name, "Photo is over 20 MB. Use a smaller one"); continue; }
      let canvas;
      try {
        canvas = await loadPhoto(file);
      } catch {
        fail(file.name, "Couldn't open this photo"); continue;
      }
      const id = `${file.name}-${Date.now()}-${Math.random()}`;
      const url = URL.createObjectURL(await toBlob(canvas, "image/jpeg", 0.9));
      setQueue((q) => [...q, { id, name: file.name, canvas, url, pieces: [], detecting: true }]);
      try {
        const small = await toBlob(scaled(canvas, DETECT_SIDE), "image/jpeg", 0.85);
        patchPhoto(id, { pieces: await detectPieces(small), detecting: false });
      } catch {
        patchPhoto(id, { pieces: [], detecting: false });
      }
    }
  }

  function done(photo) {
    URL.revokeObjectURL(photo.url);
    setQueue((q) => q.filter((p) => p.id !== photo.id));
  }

  async function add(photo, pieces) {
    done(photo);
    const work = pieces.map((p, i) => ({
      id: `${photo.id}-${i}`,
      name: p ? p.label : photo.name,
      piece: p,
    }));
    setJobs((js) => [...work.map((w) => ({ id: w.id, name: w.name, stage: "Waiting" })), ...js]);
    for (const w of work) {
      try {
        let canvas = w.piece ? crop(photo.canvas, w.piece.box) : photo.canvas;
        let cut = false;
        if (removeBg) {
          update(w.id, { stage: "Removing background" });
          try {
            const c = await cutOut(canvas);
            if (c) { canvas = c; cut = true; }
          } catch (e) {
            console.warn("background removal failed", e);
          }
        }
        canvas = scaled(canvas, ITEM_SIDE);
        const blob = cut ? await toBlob(canvas, "image/png") : await toBlob(canvas, "image/jpeg", 0.9);
        const file = new File([blob], cut ? "piece.png" : "piece.jpg", { type: blob.type });
        const hint = w.piece && w.piece.category !== "unknown" ? `${w.piece.category}: ${w.piece.label}` : "";
        const item = await uploadPhoto(file, (stage) => update(w.id, { stage }), hint);
        update(w.id, item
          ? { stage: `Added as ${categoryName(item.category).toLowerCase()}`, done: true }
          : { stage: "Uploaded. Tagging is taking a while, refresh in a minute", done: true });
        onUploaded();
      } catch (e) {
        update(w.id, { stage: e.message, error: true });
      }
    }
  }

  const current = queue[0];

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
            Drop photos here: one piece, or a few laid out together. Each piece is found, cut out,
            recognised and sorted into a layer.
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
      {current && (
        <Review key={current.id} photo={current} removeBg={removeBg} setRemoveBg={setRemoveBg}
          onAdd={(pieces) => add(current, pieces)} onSkip={() => done(current)} />
      )}
      {queue.length > 1 && <p className="muted review__more">{queue.length - 1} more {queue.length === 2 ? "photo" : "photos"} to review after this one.</p>}
      {jobs.length > 0 && (
        <ul className="jobs" aria-live="polite">
          {jobs.map((j) => (
            <li key={j.id} className={j.error ? "is-error" : j.done ? "is-done" : ""}>
              <span className="jobs__name">{j.name}</span>
              <span>{j.stage}{!j.done && !j.error && j.stage !== "Waiting" ? "…" : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Card({ item, onRemove, onEdit, readOnly }) {
  const details = [
    item.pattern && item.pattern !== "solid" ? item.pattern : null,
    item.material, item.fit, item.formality,
  ].filter(Boolean).join(", ");
  const name = categoryName(item.category).toLowerCase();
  return (
    <li className="card">
      <div className="card__photo">
        <Garment item={item} />
        <span className="card__colour">
          <span className="swatch" style={{ background: displayColour(item) }} />
          {colourName(item)}
        </span>
        {!readOnly && (
        <div className="card__tools">
          <button type="button" className="card__tool" onClick={() => onEdit(item)}
            aria-label={`Edit ${name}`} title="Edit details">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 3.5l2 2M3 13l.6-2.6L10.9 3.1a1.4 1.4 0 012 2L5.6 12.4z" /></svg>
          </button>
          <button type="button" className="card__tool card__tool--remove" onClick={() => onRemove(item)}
            aria-label={`Remove ${name}`} title="Remove">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </div>
        )}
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

function EditDialog({ item, onClose, onSaved }) {
  const ref = useRef(null);
  const first = item.colors?.[0] || {};
  const [f, setF] = useState({
    category: item.category in Object.fromEntries(Object.values(CATALOGUE).flat().map((c) => [c, 1])) ? item.category : "",
    colourName: colourName(item),
    colourHex: (first.hex && /^#[0-9a-f]{6}$/i.test(first.hex) ? first.hex : displayColour(item)).toLowerCase(),
    pattern: item.pattern || "solid",
    material: item.material || "",
    fit: item.fit || "regular",
    formality: item.formality || "casual",
    warmth: item.warmth || 2,
    vibe: (item.vibe || []).join(", "),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    const d = ref.current;
    d?.showModal?.();
    return () => d?.close?.();
  }, []);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const changes = {
      pattern: f.pattern, fit: f.fit, formality: f.formality, warmth: Number(f.warmth),
      material: f.material,
      vibe: f.vibe.split(",").map((v) => v.trim()).filter(Boolean).slice(0, 3),
    };
    if (f.category) changes.category = f.category;
    if (f.colourName.trim()) changes.colour = { name: f.colourName.trim(), hex: f.colourHex };
    try {
      onSaved(await updateItem(item.itemId, changes));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} className="edit" onClose={onClose} onCancel={onClose} aria-labelledby="edit-title">
      <form onSubmit={save}>
        <div className="edit__head">
          <div className="edit__photo"><Garment item={item} /></div>
          <div>
            <h2 id="edit-title" className="edit__title">Edit details</h2>
            <p className="muted">Fix anything the tagger got wrong. Outfits use these details.</p>
          </div>
        </div>
        <div className="edit__grid">
          <label className="field">
            <span>Type</span>
            <select value={f.category} onChange={set("category")} required>
              <option value="" disabled>Choose a type</option>
              {LAYER_ORDER.map((layer) => (
                <optgroup key={layer} label={LAYER_NAMES[layer]}>
                  {CATALOGUE[layer].map((c) => <option key={c} value={c}>{categoryName(c)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="field">
            <label htmlFor="edit-colour">Colour</label>
            <div className="edit__colour">
              <input type="color" value={f.colourHex} onChange={set("colourHex")} aria-label="Pick the colour" />
              <input id="edit-colour" type="text" value={f.colourName} onChange={set("colourName")}
                maxLength={20} placeholder="e.g. navy" />
            </div>
          </div>
          <label className="field">
            <span>Pattern</span>
            <select value={f.pattern} onChange={set("pattern")}>
              {PATTERNS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Material</span>
            <input type="text" value={f.material} onChange={set("material")} maxLength={20} placeholder="e.g. wool" />
          </label>
          <label className="field">
            <span>Fit</span>
            <select value={f.fit} onChange={set("fit")}>
              {FITS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Style</span>
            <select value={f.formality} onChange={set("formality")}>
              {FORMALITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <fieldset className="field edit__warmth">
            <legend>Warmth</legend>
            <div className="seg">
              {[1, 2, 3, 4, 5].map((w) => (
                <label key={w} className={`seg__opt ${Number(f.warmth) === w ? "is-on" : ""}`}>
                  <input type="radio" name="warmth" value={w} checked={Number(f.warmth) === w} onChange={set("warmth")} />
                  {w}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field edit__vibe">
            <span>Vibe tags, up to 3</span>
            <input type="text" value={f.vibe} onChange={set("vibe")} placeholder="e.g. minimal, streetwear" />
          </label>
        </div>
        {error && <p className="notice notice--error">{error}</p>}
        <div className="edit__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="button" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </form>
    </dialog>
  );
}

function EmptyWardrobe({ onCopied }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function copy() {
    setBusy(true);
    setError("");
    try {
      await copyDemo();
      await onCopied();
    } catch (e) {
      setError(`Couldn't copy the demo clothes: ${e.message}`);
      setBusy(false);
    }
  }
  return (
    <section className="empty">
      <h2 className="empty__title">Nothing here yet</h2>
      <p>Add a few photos above: a top, a bottom, shoes and something warm. Or start with the demo clothes and swap in your own later.</p>
      <button type="button" className="button button--ghost" onClick={copy} disabled={busy}>
        {busy ? "Copying…" : "Copy the demo clothes"}
      </button>
      {error && <p className="notice notice--error">{error}</p>}
    </section>
  );
}

export default function WardrobeView({ demo = false }) {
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

  const [editing, setEditing] = useState(null);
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
          <h1 className="closet__title">{demo ? "Demo wardrobe" : "Your wardrobe"}</h1>
          <p className="closet__count">
            {items === null ? "Loading…" : `${all.length} ${all.length === 1 ? "piece" : "pieces"}`}
          </p>
        </div>
        <Palette items={all} />
      </header>

      {!demo && <Uploader onUploaded={load} />}
      {error && <p className="notice notice--error">{error}</p>}
      {items?.length === 0 && (
        demo ? <p className="notice">The demo wardrobe is empty right now.</p> : <EmptyWardrobe onCopied={load} />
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

      {editing && (
        <EditDialog item={editing} onClose={() => setEditing(null)}
          onSaved={(it) => {
            setItems((xs) => xs.map((x) => (x.itemId === it.itemId ? { ...x, ...it } : x)));
            setEditing(null);
          }} />
      )}

      {shown.map(([layer, xs]) => (
        <section key={layer} className="shelf" aria-labelledby={`shelf-${layer}`}>
          <h2 id={`shelf-${layer}`} className="shelf__title">
            {LAYER_NAMES[layer]} <span className="shelf__count">{xs.length}</span>
          </h2>
          <ul className="shelf__items">
            {xs.map((item) => <Card key={item.itemId} item={item} onRemove={remove} onEdit={setEditing} readOnly={demo} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
