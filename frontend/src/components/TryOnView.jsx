// Try before you buy: paste a shop link, add its size chart, and see which
// size to take and how it sits on a figure with your measurements.
import { useEffect, useMemo, useRef, useState } from "react";
import { listItems, readProduct, usingSampleData } from "../api.js";
import { storageKey } from "../auth.js";
import { colourName, displayColour } from "../colour.js";
import { BOTTOMS, LIMITS_CM, TOPS, checkMeasures, explain, forFigure, recommend, shapeFrom, sizable } from "../fit.js";
import { CATALOGUE, FITS, PATTERNS, categoryName } from "../labels.js";
import { ACCEPTED, loadPhoto, toBlob } from "../photo.js";
import { layerOf, match, readLink } from "../product.js";
import { saveProfile, useProfile } from "../profile.js";
import AvatarStage from "./AvatarStage.jsx";
import Garment from "./Garment.jsx";

const KEY = "winter-wardrobe-try";
const SOMEONE = { height: 172, chest: 96, waist: 82, hips: 96, shoulder: 45 }; // until they add their own
const FIELDS = [
  ["height", "Height", "Barefoot, against a wall."],
  ["chest", "Chest", "Round the fullest part, under your arms, tape level."],
  ["waist", "Waist", "Round your middle, at your belly button. Don't pull in."],
  ["hips", "Hips", "Round the widest part of your seat."],
  ["shoulder", "Shoulders", "Across your back, from one shoulder edge to the other. Easiest from a shirt that fits you."],
];
const KINDS = [
  ["unknown", "It doesn't say"], ["body", "Your body"], ["garment", "The garment, all the way round"], ["flat", "The garment, laid flat"],
];
const COLUMNS = { top: ["chest", "shoulder", "waist", "hips"], bottom: ["waist", "hips"] };
const COLUMN_NAMES = { chest: "Chest", shoulder: "Shoulder", waist: "Waist", hips: "Hips" };
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const WORDS = { tight: "Tight", snug: "Snug", good: "Good", roomy: "Roomy", loose: "Loose" };

const blankChart = (category) => ({
  unit: "in", kind: "unknown",
  rows: (BOTTOMS.has(category) ? ["28", "30", "32", "34", "36"] : ["S", "M", "L", "XL", "XXL"]).map((size) => ({ size })),
});
const EXAMPLE = {
  example: true, store: null, url: null, title: "Navy cotton t-shirt", category: "tshirt", hex: "#27375c", pattern: "solid", fit: "regular",
  chart: {
    unit: "cm", kind: "garment",
    rows: [["S", 98, 43, 94], ["M", 103, 44.5, 99], ["L", 108, 46, 104], ["XL", 113, 47.5, 109], ["XXL", 118, 49, 114]]
      .map(([size, chest, shoulder, waist]) => ({ size, chest, shoulder, waist })),
  },
};

const hasNumbers = (chart) => Boolean(chart?.rows.some((r) => r.chest || r.waist || r.hips || r.shoulder));

function lastTried() {
  try {
    return JSON.parse(localStorage.getItem(storageKey(KEY))) || EXAMPLE;
  } catch {
    return EXAMPLE;
  }
}

/* Measurements ----------------------------------------------------------- */

function Measures({ shape, measures, usual }) {
  const [unit, setUnit] = useState("cm");
  const [asked, setOpen] = useState(null); // null: open only while there's nothing saved
  const open = asked ?? !measures;
  const [draft, setDraft] = useState({});
  const [bad, setBad] = useState({});
  const k = (f) => (unit === "in" && f !== "height" ? 2.54 : 1);
  const show = (f) => draft[f] ?? (measures?.[f] ? String(Math.round((measures[f] / k(f)) * 10) / 10) : "");

  function save(e) {
    e.preventDefault();
    const m = {};
    for (const [f] of FIELDS) {
      const n = parseFloat(show(f).replace(",", "."));
      if (draft[f] === undefined && measures?.[f]) m[f] = measures[f]; // untouched: no rounding
      else if (show(f).trim()) m[f] = Math.round(n * k(f) * 10) / 10;
    }
    const wrong = checkMeasures(m);
    setBad(wrong);
    const first = Object.keys(wrong)[0];
    if (first) { document.getElementById(`m-${first}`)?.focus(); return; }
    saveProfile({ measures: m, shape: shapeFrom(m, shape).shape });
    setDraft({});
    setOpen(false);
  }

  const setBody = (body) => {
    const next = { ...shape, body };
    saveProfile({ shape: measures ? shapeFrom(measures, next).shape : next });
  };
  const exact = !measures || shapeFrom(measures, shape).exact;

  return (
    <section className="shape you" aria-labelledby="you-title">
      <h2 className="shape__title" id="you-title">Your measurements</h2>
      <div className="seg" role="group" aria-label="Body type">
        {["masculine", "feminine"].map((b) => (
          <button key={b} type="button" aria-pressed={(shape.body || "masculine") === b} onClick={() => setBody(b)}>
            {b.charAt(0).toUpperCase() + b.slice(1)}
          </button>
        ))}
      </div>
      {!open ? (
        <>
          <dl className="you__list">
            {FIELDS.filter(([f]) => measures[f]).map(([f, label]) => (
              <div key={f}><dt>{label}</dt><dd>{Math.round(measures[f])} cm</dd></div>
            ))}
          </dl>
          {!exact && <p className="you__note">The figure can't quite reach these measurements, but the sizing uses your real numbers.</p>}
          <button type="button" className="button button--ghost" onClick={() => setOpen(true)}>Change</button>
        </>
      ) : (
        <form onSubmit={save} noValidate>
          {!measures && <p className="muted shape__hint">Showing someone {usual.height} cm tall with a {usual.chest} cm chest. Add yours to see it on you.</p>}
          <div className="seg you__unit" role="group" aria-label="Units">
            {["cm", "in"].map((u) => (
              <button key={u} type="button" aria-pressed={unit === u} onClick={() => { setUnit(u); setDraft({}); }}>{u === "cm" ? "Centimetres" : "Inches"}</button>
            ))}
          </div>
          {FIELDS.map(([f, label]) => (
            <label key={f} className="you__field" htmlFor={`m-${f}`}>
              <span>{label}{f === "hips" || f === "shoulder" ? <small> optional</small> : null}</span>
              <span className="you__box">
                <input id={`m-${f}`} inputMode="decimal" autoComplete="off" value={show(f)} aria-invalid={Boolean(bad[f])}
                  aria-describedby={bad[f] ? `m-${f}-bad` : undefined}
                  onChange={(e) => { setDraft((d) => ({ ...d, [f]: e.target.value })); setBad((b) => ({ ...b, [f]: undefined })); }} />
                <small>{f === "height" ? "cm" : unit}</small>
              </span>
              {bad[f] && <small className="you__bad" id={`m-${f}-bad`}>{unit === "in" && f !== "height" && bad[f] !== "Needed"
                ? `Usually ${LIMITS_CM[f].map((v) => Math.round(v / 2.54)).join(" to ")} in` : bad[f]}</small>}
            </label>
          ))}
          <details className="you__how">
            <summary>How to measure</summary>
            <ul>{FIELDS.map(([f, label, how]) => <li key={f}><strong>{label}.</strong> {how}</li>)}</ul>
          </details>
          <button className="button" type="submit">Save measurements</button>
        </form>
      )}
    </section>
  );
}

/* Size chart ------------------------------------------------------------- */

function Chart({ product, onChange }) {
  const chart = product.chart || blankChart(product.category);
  const columns = COLUMNS[BOTTOMS.has(product.category) ? "bottom" : "top"];
  const set = (patch) => onChange({ ...chart, ...patch });
  const cell = (i, f, v) => set({ rows: chart.rows.map((r, n) => (n === i ? { ...r, [f]: v } : r)) });
  return (
    <div className="chart">
      <div className="chart__options">
        <div className="seg" role="group" aria-label="Chart units">
          {[["in", "Inches"], ["cm", "Centimetres"]].map(([u, l]) => (
            <button key={u} type="button" aria-pressed={chart.unit === u} onClick={() => set({ unit: u })}>{l}</button>
          ))}
        </div>
        <label className="field">
          <span>What the chart measures</span>
          <select value={chart.kind} onChange={(e) => set({ kind: e.target.value, picked: e.target.value !== "unknown" })}>
            {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <div className="chart__scroll">
        <table>
          <thead><tr><th scope="col">Size</th>{columns.map((c) => <th key={c} scope="col">{COLUMN_NAMES[c]}</th>)}<th><span className="sr">Remove</span></th></tr></thead>
          <tbody>
            {chart.rows.map((r, i) => (
              <tr key={i}>
                <td><input value={r.size ?? ""} aria-label={`Size ${i + 1}`} onChange={(e) => cell(i, "size", e.target.value)} /></td>
                {columns.map((c) => (
                  <td key={c}><input value={r[c] ?? ""} inputMode="text" aria-label={`${COLUMN_NAMES[c]}, size ${r.size || i + 1}`} onChange={(e) => cell(i, c, e.target.value)} /></td>
                ))}
                <td><button type="button" className="chart__x" aria-label={`Remove size ${r.size || i + 1}`} onClick={() => set({ rows: chart.rows.filter((_, n) => n !== i) })}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="chip chip--quiet" onClick={() => set({ rows: [...chart.rows, { size: "" }] })}>Add a size</button>
      <p className="muted chart__hint">Copy the numbers as the shop shows them. Ranges like 36-38 work, and empty columns are fine.</p>
    </div>
  );
}

/* Verdict ---------------------------------------------------------------- */

function headline(fit, size, prefer) {
  const { best, verdict } = fit;
  if (size !== best.size) return null;
  if (verdict === "small") return `Even ${best.size} runs small on you`;
  if (verdict === "big") return `Even ${best.size} is big on you`;
  return prefer === "usual" ? `Take ${best.size}` : `Take ${best.size} for a ${prefer} fit`;
}

function Verdict({ fit, size, onSize, prefer, onPrefer, measures, mine, product, onKind }) {
  const shown = fit.sizes.find((s) => s.size === size) || fit.best;
  const tight = shown.areas.filter((a) => a.word === "tight").map((a) => a.area);
  const NAMES = { shoulder: "shoulders", chest: "chest", waist: "waist", hips: "hips" };
  const usedBody = fit.kind !== "garment";
  const missing = Object.keys(NAMES).filter((f) => shown.row[f] && !measures[f] && !(f === "chest" && BOTTOMS.has(product.category))).map((f) => NAMES[f]);
  return (
    <section className="detail verdict" aria-labelledby="verdict-title">
      <div aria-live="polite">
        <h2 className="verdict__title" id="verdict-title">{headline(fit, shown.size, prefer) || `${shown.size} on ${mine ? "you" : "them"}`}</h2>
        <p className="verdict__line">
          {tight.length ? `It would pull across the ${list(tight.map((t) => NAMES[t]))}.`
            : shown.size !== fit.best.size ? `${fit.best.size} is the closer match.`
            : fit.verdict === "big" ? "It's the smallest that's listed, and there's still a lot of room."
            : fit.close ? `You're between sizes, so ${fit.close} would work too.` : "The other sizes are further from how this cut should sit."}
        </p>
      </div>
      <div className="verdict__sizes" role="group" aria-label="See another size">
        {fit.sizes.map((s, i) => (
          <button key={`${s.size}-${i}`} type="button" aria-pressed={s.size === shown.size} onClick={() => onSize(s.size)}
            className={s.size === fit.best.size ? "is-best" : ""}>{s.size}</button>
        ))}
      </div>
      <ul className="verdict__areas">
        {shown.areas.map((a) => (
          <li key={a.area}>
            <span className={`tonedot is-${a.word}`} aria-hidden="true" />
            <span className="verdict__area">{NAMES[a.area].replace(/^./, (c) => c.toUpperCase())}</span>
            <span className="verdict__word">{WORDS[a.word]}</span>
            <span className="verdict__why">{mine ? explain(a, fit.kind, measures) : explain(a, fit.kind, measures).replace("You're", "They're").replace("than you", "than them").replace("your shoulder", "their shoulder")}
              {a.word === "snug" && ["relaxed", "oversized"].includes(product.fit) && ` That's closer than ${product.fit === "oversized" ? "an oversized" : "a relaxed"} cut usually sits.`}</span>
          </li>
        ))}
      </ul>
      <div className="verdict__prefer">
        <span id="prefer">I like my clothes</span>
        <div className="seg" role="group" aria-labelledby="prefer">
          {[["closer", "Closer"], ["usual", "As cut"], ["looser", "Looser"]].map(([v, l]) => (
            <button key={v} type="button" aria-pressed={prefer === v} onClick={() => onPrefer(v)}>{l}</button>
          ))}
        </div>
      </div>
      {!fit.flat && (
        <p className="verdict__read">
          {usedBody ? `Reading the chart as body sizes${fit.guessed ? ", because that's what the numbers look like" : ""}. `
            : `Reading the chart as the garment's own measurements${fit.guessed ? ", because that's what the numbers look like" : ""}. `}
          <button type="button" className="linkish" onClick={() => onKind(usedBody ? "garment" : "body")}>
            {usedBody ? "They're the garment's" : "They're body sizes"}
          </button>
        </p>
      )}
      <p className="verdict__sure">
        {fit.flat && "The chart was measured flat, so widths are doubled. "}
        {missing.length > 0 && `The chart lists ${list(missing)} too; add yours for a closer answer. `}
        A preview from the size chart, not a photo of the product. Stretch and cut vary, so check the shop's return policy.
      </p>
      {product.url && <a className="button verdict__shop" href={product.url} target="_blank" rel="noopener noreferrer">Back to {product.store}</a>}
    </section>
  );
}

/* The section ------------------------------------------------------------ */

const strip = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== null && v !== undefined));

export default function TryOnView({ demo, onSignIn }) {
  const { shape: savedShape, measures: savedMeasures } = useProfile();
  const mine = Boolean(savedMeasures);
  const measures = savedMeasures || SOMEONE;
  const shape = useMemo(() => (mine ? savedShape : shapeFrom(SOMEONE, savedShape).shape), [mine, savedShape]);
  const [product, setProduct] = useState(lastTried);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState(null); // {text, bad, signIn}
  const [items, setItems] = useState([]);
  const [size, setSize] = useState(null);
  const [prefer, setPrefer] = useState("usual");
  const [map, setMap] = useState(false);
  const [withIds, setWithIds] = useState({});
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [chartOpen, setChartOpen] = useState(!hasNumbers(product.chart));
  const input = useRef(null);
  const run = useRef(0);
  const canRead = !demo && !usingSampleData;

  useEffect(() => { listItems().then(setItems).catch(() => {}); }, []);

  function change(next) {
    setProduct(next);
    try { localStorage.setItem(storageKey(KEY), JSON.stringify(next)); } catch { /* storage unavailable */ }
  }
  const patch = (p) => change({ ...product, ...p, example: false });

  // what a reading found wins over the link's words, except what it didn't see
  function merge(base, r) {
    const p = strip(r.product);
    return {
      ...base, ...strip({ title: p.title, category: p.category, pattern: p.pattern, fit: p.fit, hex: p.colour?.hex, colour: p.colour?.name }),
      chart: r.chart || base.chart, photo: r.photo || base.photo || null,
    };
  }

  async function open(e) {
    e.preventDefault();
    const found = readLink(link);
    if (!found) { setNote({ bad: true, text: "That doesn't look like a product link. Copy it from the shop's page or its share button." }); return; }
    const id = ++run.current;
    const category = found.category && found.category !== "other" ? found.category : null;
    const next = {
      url: found.url, store: found.store, title: found.title || `Something from ${found.store}`, category: category || (found.category === "other" ? "other" : "tshirt"),
      hex: found.colour?.hex || "#8b8f95", colour: found.colour?.name || null, pattern: found.pattern, fit: found.fit, chart: null, photo: null,
    };
    change(next);
    setSize(null); setWithIds({}); setLink(""); setEditing(!category); setChartOpen(true);
    if (found.category === "other") { setNote(null); return; }
    const guess = category ? `The link says it's a ${found.colour ? `${found.colour.name} ` : ""}${categoryName(category).toLowerCase()}. ` : "This link doesn't say what the product is. ";
    if (found.closed || !canRead) {
      setNote({
        text: `${guess}${found.closed ? `${found.store} doesn't let other sites read its pages, so open its size chart, take a screenshot, and paste or drop it here.` : "Add its size chart to get your size."}`,
        signIn: demo,
      });
      return;
    }
    setBusy(`Reading ${found.store}`);
    setNote(null);
    try {
      const r = await readProduct({ url: found.url });
      if (id !== run.current) return;
      if (r.chart) setChartOpen(false);
      if (r.product) { change(merge(next, r)); setEditing(!(r.product.category || category)); }
      setNote(r.chart ? null : { text: `${r.product ? "" : guess}Couldn't find a size chart on ${found.store}'s page. Take a screenshot of it and paste or drop it here.` });
    } catch (err) {
      if (id === run.current) setNote({ bad: true, text: `Couldn't read the page: ${err.message}` });
    } finally {
      if (id === run.current) setBusy("");
    }
  }

  async function addShots(files) {
    const shots = files.filter((f) => ACCEPTED.includes(f.type)).slice(0, 3);
    if (!shots.length) { setNote({ bad: true, text: "Use a JPEG, PNG or WebP screenshot." }); return; }
    if (!canRead) {
      setNote({ signIn: demo, text: demo ? "Reading screenshots needs a free account. You can type the numbers in below without one." : "Reading screenshots needs the API. Type the numbers in below." });
      return;
    }
    const id = ++run.current;
    setBusy("Reading your screenshot");
    setNote(null);
    try {
      const blobs = await Promise.all(shots.map(async (f) => toBlob(await loadPhoto(f), "image/jpeg", 0.88)));
      const r = await readProduct({ blobs });
      if (id !== run.current) return;
      const from = product.example ? { ...EXAMPLE, example: false, title: "Your screenshot", chart: null } : product;
      change(merge(from, r));
      setChartOpen(!r.chart);
      setSize(null);
      setNote(r.chart ? null : { bad: true, text: "No size chart in that screenshot. Try one where the numbers are easy to read, or type them in below." });
    } catch (err) {
      if (id === run.current) setNote({ bad: true, text: `Couldn't read the screenshot: ${err.message}` });
    } finally {
      if (id === run.current) setBusy("");
    }
  }

  const shots = useRef(addShots);
  shots.current = addShots;
  useEffect(() => {
    const paste = (e) => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) { e.preventDefault(); shots.current(files); }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  const fits = sizable(product.category);
  const ready = fits && hasNumbers(product.chart);
  const fit = useMemo(() => (ready ? recommend({ chart: product.chart, measures, category: product.category, cut: product.fit || "regular", prefer }) : null),
    [ready, product.chart, product.category, product.fit, measures, prefer]);
  const shown = fit?.best ? fit.sizes.find((s) => s.size === size) || fit.best : null;

  const { goes, twins } = useMemo(() => (fits ? match(product, items, displayColour) : { goes: [], twins: [] }), [fits, product, items]);
  // dress the figure: the first match for the legs, feet, and top if it's trousers
  const layer = layerOf(product.category);
  const wants = layer === "bottom" ? ["base", "footwear"] : product.category === "dress" ? ["footwear"] : layer === "base" ? ["bottom", "footwear"] : ["base", "bottom", "footwear"];
  const byLayer = Object.fromEntries(wants.map((l) => [l, goes.filter((i) => i.layer === l && i.category !== "dress")
    // a T-shirt under knits and hoodies, unless they pick the shirt
    .sort((a, b) => (l === "base" && layer === "mid" ? (b.category === "tshirt") - (a.category === "tshirt") : 0))]));
  const others = wants.map((l) => byLayer[l].find((i) => i.itemId === withIds[l]) || byLayer[l][0]).filter(Boolean);
  const figure = shown ? forFigure(shown, product.category) : {};
  const piece = fits && {
    itemId: "try", category: product.category, layer, fit: product.fit, pattern: product.pattern, colors: [{ hex: product.hex }],
    ...(shown && { drape: figure.drape }), ...(map && shown && { fitMap: figure.fitMap }),
  };
  const worn = piece ? [piece, ...others] : others;
  const what = `${product.colour || colourName({ category: product.category, colors: [{ hex: product.hex }] })} ${categoryName(product.category).toLowerCase()}`;

  return (
    <div className={`try ${dragging ? "is-dragging" : ""}`}
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); addShots([...e.dataTransfer.files]); } setDragging(false); }}>
      <form className="try__head" onSubmit={open}>
        <h1 className="closet__title">Try before you buy</h1>
        <p className="closet__count">Paste a link to something you're eyeing. See it on your figure, and get your size from the brand's own chart.</p>
        <div className="plan__row try__row">
          <input className="plan__input" value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoComplete="off"
            aria-label="Product link" placeholder="Link from Amazon, Myntra or any shop" />
          <button className="button plan__go" type="submit" disabled={Boolean(busy) || !link.trim()}>Try it on</button>
        </div>
        <div className="try__shots">
          <button type="button" className="button button--ghost" disabled={Boolean(busy)} onClick={() => input.current?.click()}>Add a size chart screenshot</button>
          <span className="muted">or paste or drop one anywhere here</span>
          <input ref={input} type="file" accept={ACCEPTED.join(",")} multiple hidden
            onChange={(e) => { addShots([...e.target.files]); e.target.value = ""; }} />
        </div>
      </form>
      <div aria-live="polite">
        {busy && <p className="notice">{busy}…</p>}
        {note && !busy && (
          <p className={`notice ${note.bad ? "notice--error" : ""}`}>
            {note.text}
            {note.signIn && <> <button type="button" className="linkish" onClick={onSignIn}>Sign in</button> to have screenshots read for you.</>}
          </p>
        )}
      </div>

      <div className="dressing try__grid">
        <Measures shape={shape} measures={savedMeasures} usual={SOMEONE} />
        <div className="stage">
          <div className="try__product">
            {product.photo && <img src={product.photo} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}
            <div>
              <h2>{product.title}</h2>
              <p className="muted">{product.example ? "An example. Paste a link to try your own." : [product.store, fits ? what : ""].filter(Boolean).join(", ")}</p>
            </div>
            <button type="button" className="chip chip--quiet" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>{editing ? "Done" : "Edit details"}</button>
          </div>
          {editing && (
            <div className="try__edit">
              <label className="field"><span>Type</span>
                <select value={fits ? product.category : ""} onChange={(e) => patch({ category: e.target.value })}>
                  {!fits && <option value="">Choose one</option>}
                  {["base", "mid", "outer", "bottom"].flatMap((l) => CATALOGUE[l]).filter((c) => TOPS.has(c) || BOTTOMS.has(c)).map((c) => <option key={c} value={c}>{categoryName(c)}</option>)}
                </select></label>
              <label className="field"><span>Cut</span>
                <select value={product.fit || "regular"} onChange={(e) => patch({ fit: e.target.value })}>{FITS.map((f) => <option key={f} value={f}>{categoryName(f)}</option>)}</select></label>
              <label className="field"><span>Pattern</span>
                <select value={product.pattern || "solid"} onChange={(e) => patch({ pattern: e.target.value })}>{PATTERNS.map((f) => <option key={f} value={f}>{categoryName(f)}</option>)}</select></label>
              <label className="field"><span>Colour</span><input type="color" value={product.hex} onChange={(e) => patch({ hex: e.target.value, colour: null })} /></label>
            </div>
          )}
          {fits ? <AvatarStage items={worn} shape={shape} animateKey={product.title} />
            : <p className="notice">Sizing works for tops, jackets, dresses and bottoms. {product.category === "other" ? "This looks like something else; if it isn't, set its type in Edit details." : ""}</p>}
          {shown && (
            <div className="try__map">
              <button type="button" className="chip" aria-pressed={map} onClick={() => setMap((v) => !v)}>Show where it's tight or loose</button>
              {map && (
                <p className="try__key">
                  {Object.entries(WORDS).map(([w, l]) => <span key={w}><i className={`tonedot is-${w}`} aria-hidden="true" />{l}</span>)}
                </p>
              )}
            </div>
          )}
        </div>
        <div className="try__side">
          {fit?.best && (
            <Verdict fit={fit} size={shown.size} onSize={setSize} prefer={prefer} onPrefer={(v) => { setPrefer(v); setSize(null); }} measures={measures} mine={mine} product={product}
              onKind={(kind) => { patch({ chart: { ...product.chart, kind, picked: true } }); setSize(null); }} />
          )}
          {fits && (
            <details className="detail try__chart" open={chartOpen} onToggle={(e) => setChartOpen(e.currentTarget.open)}>
              <summary>{ready ? "Size chart" : "Add the size chart"}</summary>
              <Chart product={product} onChange={(chart) => patch({ chart })} />
            </details>
          )}
        </div>
      </div>

      {fits && items.length > 0 && (
        <section className="try__own" aria-labelledby="own-title">
          <h2 id="own-title" className="buynext__title">{demo ? "With the demo wardrobe" : "With what you own"}</h2>
          {twins.length > 0 && (
            <p className="try__twin">
              {demo ? "The demo wardrobe already has" : "You already have"} {twins.length === 1 ? "one a lot like this" : `${twins.length} a lot like this`}. Worth it only if this one fits better.
            </p>
          )}
          <p className="muted">
            {goes.length ? `Goes with ${goes.length} ${goes.length === 1 ? "piece" : "pieces"}. Tap one to put it on the figure.` : "Nothing in the wardrobe goes with it yet."}
          </p>
          <ul className="try__goes">
            {wants.flatMap((l) => byLayer[l]).map((i) => (
              <li key={i.itemId}>
                <button type="button" className="pick" aria-pressed={others.includes(i)} onClick={() => setWithIds((w) => ({ ...w, [i.layer]: i.itemId }))}>
                  <span className="pick__photo"><Garment item={i} /></span>
                  <span className="pick__name">{categoryName(i.category)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
