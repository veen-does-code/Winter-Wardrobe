import { displayColour } from "../colour.js";

// An illustrated figure that wears an outfit. Each item is drawn in its own
// colour and in a shape that matches its category, layered in the order it
// is worn. The body follows the person's shape settings.

const CX = 200;
const Y = { neck: 140, shoulder: 152, armpit: 206, waist: 292, hip: 338, crotch: 372, knee: 470, ankle: 598, floor: 640 };
const STROKE = "rgba(214,229,243,0.42)"; // light outline so dark clothes read on the night background

export const SKIN_TONES = ["#f1d3bd", "#e0b18f", "#c68b59", "#8d5a3b", "#5b3a29"];

export const BUILDS = {
  slim: { shoulders: 35, waist: 25, hips: 30 },
  regular: { shoulders: 55, waist: 45, hips: 45 },
  athletic: { shoulders: 85, waist: 40, hips: 40 },
  curvy: { shoulders: 45, waist: 50, hips: 85 },
};

export const DEFAULT_SHAPE = { height: 170, ...BUILDS.regular, build: "regular", body: "masculine", skin: 2 };

const lerp = (a, b, t) => a + (b - a) * t;

function bodyDims(shape) {
  return {
    S: lerp(54, 84, shape.shoulders / 100),
    W: lerp(38, 60, shape.waist / 100),
    H: lerp(44, 68, shape.hips / 100),
    scale: lerp(0.9, 1.06, (shape.height - 150) / 45),
  };
}

const colourOf = (item) => displayColour(item);

function lighten(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s) => Math.min(255, Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * amt));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// x of the body edge at height y (left side; mirror for right)
function edgeX({ S, W, H }, k, y) {
  if (y <= Y.armpit) return CX - S - k + 2;
  if (y <= Y.waist) return CX - lerp(S - 6, W, (y - Y.armpit) / (Y.waist - Y.armpit)) - k;
  if (y <= Y.hip) return CX - lerp(W, H, (y - Y.waist) / (Y.hip - Y.waist)) - k;
  return CX - H - k - (y - Y.hip) * 0.06; // gentle flare below the hips
}

// Left outline of a top as points, from the neck down to the hem.
function leftPoints(d, k, hem, neckW) {
  const pts = [
    [CX - neckW, Y.neck],
    [CX - d.S * 0.72 - k, Y.neck + 5],
    [CX - d.S - k, Y.shoulder + 5],
    [edgeX(d, k, Y.armpit), Y.armpit],
  ];
  if (hem > Y.waist) pts.push([edgeX(d, k, Y.waist), Y.waist]);
  if (hem > Y.hip) pts.push([edgeX(d, k, Y.hip), Y.hip]);
  pts.push([edgeX(d, k, hem), hem]);
  return pts;
}

const mirror = ([x, y]) => [2 * CX - x, y];
const toPath = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");

function closedTop(d, k, hem, neckW = 20, neckDip = 12) {
  const left = leftPoints(d, k, hem, neckW);
  const right = left.map(mirror).reverse();
  return `${toPath([...left, ...right])} Q ${CX} ${Y.neck + neckDip} ${CX - neckW} ${Y.neck} Z`;
}

// One front panel of an open garment (coat, blazer, cardigan).
function openPanel(d, k, hem, gap, lapelY, side) {
  let pts = [...leftPoints(d, k, hem, 22), [CX - gap, hem], [CX - gap, lapelY]];
  if (side > 0) pts = pts.map(mirror);
  return `${toPath(pts)} Z`;
}

function sleeve(d, k, cuffY, side) {
  const s = side;
  const x0 = CX + s * (d.S + k);
  // inner edge hugs the torso so no gap shows between arm and body
  const innerWaistX = CX + s * (d.W + k - 6);
  const lowY = Math.min(cuffY, Y.waist);
  // at the cuff, reach in to the body's edge so nothing shows between them
  const bodyAtCuff = CX + s * (CX - edgeX(d, k, cuffY)) - s * 3;
  const innerCuffX = s < 0 ? Math.max(x0 + 14, bodyAtCuff) : Math.min(x0 - 14, bodyAtCuff);
  return `M ${x0 - s * 8} ${Y.shoulder - 2} Q ${x0 + s * 14} ${Y.shoulder + 6} ${x0 + s * 16} ${Y.armpit}
          L ${x0 + s * (12 + (cuffY - Y.armpit) * 0.03)} ${cuffY} L ${innerCuffX} ${cuffY + 2}
          L ${lerp(x0 - s * 16, innerWaistX, (lowY - Y.armpit) / (Y.waist - Y.armpit))} ${lowY}
          L ${x0 - s * 16} ${Y.armpit + 4} Z`;
}

function legPath(d, side, bottomY, flare = 0) {
  const s = side;
  const mx = (x) => CX + s * (CX - x);
  const top = Y.waist + 6;
  return `M ${mx(CX - d.W - 2)} ${top} L ${mx(CX)} ${top} L ${mx(CX - 2)} ${Y.crotch}
          L ${mx(CX - 10 + flare * 0.3)} ${bottomY} L ${mx(CX - d.H + 14 - flare)} ${bottomY}
          L ${mx(edgeX(d, 2, Y.hip))} ${Y.hip} Z`;
}

/* ---------------- garments ---------------- */

// A garment panel: its colour plus soft light from the left and shadow on
// the right, so flat shapes read as cloth with some volume.
function P({ d, c }) {
  return (
    <>
      <path d={d} fill={c} stroke={STROKE} strokeLinejoin="round" />
      <path d={d} fill="url(#ww-shade)" stroke="none" />
    </>
  );
}

function Bottom({ item, d }) {
  const c = colourOf(item);
  const cat = item.category;
  if (cat === "skirt") {
    return <P d={`M ${CX - d.W - 2} ${Y.waist + 4} L ${CX + d.W + 2} ${Y.waist + 4} L ${CX + d.H + 20} ${Y.knee} L ${CX - d.H - 20} ${Y.knee} Z`} c={c} />;
  }
  const bottomY = cat === "shorts" ? 420 : Y.ankle;
  return (
    <g>
      <P d={legPath(d, -1, bottomY)} c={c} />
      <P d={legPath(d, 1, bottomY)} c={c} />
      <rect x={CX - d.W - 3} y={Y.waist + 2} width={(d.W + 3) * 2} height={10} rx={3} fill={c} stroke={STROKE} />
      {cat === "jeans" && (
        <g stroke={lighten(c, 0.35)} strokeWidth="1.5" fill="none" opacity="0.8">
          <path d={`M ${CX - d.W + 8} ${Y.waist + 14} q 12 18 26 4`} />
          <path d={`M ${CX + d.W - 8} ${Y.waist + 14} q -12 18 -26 4`} />
          <path d={`M ${CX - 1} ${Y.waist + 12} L ${CX - 1} ${Y.crotch - 6}`} />
        </g>
      )}
      {(cat === "trousers") && (
        <g stroke="rgba(0,0,0,0.18)" strokeWidth="1.5">
          <path d={`M ${CX - d.H / 2 - 2} ${Y.hip} L ${CX - d.H / 2 + 2} ${bottomY}`} />
          <path d={`M ${CX + d.H / 2 + 2} ${Y.hip} L ${CX + d.H / 2 - 2} ${bottomY}`} />
        </g>
      )}
    </g>
  );
}

function Shoes({ item }) {
  const c = colourOf(item);
  const cat = item.category;
  const foot = (s) => {
    const x = CX + s * 26;
    if (cat === "boots") {
      return (
        <g key={s} transform={s < 0 ? `translate(${2 * x},0) scale(-1,1)` : undefined}>
          <P d={`M ${x - 14} ${Y.ankle - 40} h 30 v 44 q 0 4 4 6 q 10 4 10 14 v 6 h -58 v -8 q 0 -10 14 -14 z`} c={c} />
          <path d={`M ${x - 14} ${Y.ankle - 40} h 30 v 44 q 0 4 4 6 q 10 4 10 14 v 6 h -58 v -8 q 0 -10 14 -14 z`} fill="url(#ww-shade)" />
          <path d={`M ${x - 6} ${Y.ankle - 30} h 14 M ${x - 6} ${Y.ankle - 20} h 14 M ${x - 6} ${Y.ankle - 10} h 14`} stroke={lighten(c, 0.35)} strokeWidth="2" strokeLinecap="round" />
          <rect x={x - 28} y={Y.ankle + 18} width={58} height={6} rx={2} fill={lighten(c, 0.2)} stroke={STROKE} />
        </g>
      );
    }
    const sole = cat === "sneakers" ? "#f3f3f1" : lighten(c, 0.15);
    return (
      <g key={s} transform={s > 0 ? `translate(${2 * x},0) scale(-1,1)` : undefined}>
        <P d={`M ${x - 16} ${Y.ankle - 6} h 30 q 6 0 6 8 v 12 h -52 q 0 -12 16 -20 z`} c={c} />
        <rect x={x - 36} y={Y.ankle + 12} width={56} height={cat === "sneakers" ? 8 : 5} rx={3} fill={sole} stroke={STROKE} />
      </g>
    );
  };
  return <g>{foot(-1)}{foot(1)}</g>;
}

function BaseTop({ item, d, sleeves }) {
  const c = colourOf(item);
  const cat = item.category;
  if (cat === "dress" || cat === "saree" || cat === "kurta") {
    const hem = cat === "kurta" ? 430 : 540;
    return (
      <g>
        <P d={closedTop(d, 2, hem, 18, 18)} c={c} />
        {sleeves && <><P d={sleeve(d, 2, cat === "dress" ? 230 : 360, -1)} c={c} /><P d={sleeve(d, 2, cat === "dress" ? 230 : 360, 1)} c={c} /></>}
      </g>
    );
  }
  const short = cat === "tshirt";
  return (
    <g>
      <P d={closedTop(d, 2, Y.hip + 6, 18, 10)} c={c} />
      {sleeves && (
        <>
          <P d={sleeve(d, 2, short ? 222 : 372, -1)} c={c} />
          <P d={sleeve(d, 2, short ? 222 : 372, 1)} c={c} />
        </>
      )}
      {(cat === "shirt" || cat === "thermal") && (
        <path d={`M ${CX} ${Y.neck + 18} L ${CX} ${Y.hip}`} stroke="rgba(0,0,0,0.15)" strokeWidth="1.5" />
      )}
    </g>
  );
}

function ShirtCollar({ item }) {
  const c = colourOf(item);
  return (
    <g>
      <path d={`M ${CX - 20} ${Y.neck - 4} L ${CX} ${Y.neck + 26} L ${CX - 12} ${Y.neck + 30} L ${CX - 26} ${Y.neck + 8} Z`} fill={lighten(c, 0.1)} stroke={STROKE} />
      <path d={`M ${CX + 20} ${Y.neck - 4} L ${CX} ${Y.neck + 26} L ${CX + 12} ${Y.neck + 30} L ${CX + 26} ${Y.neck + 8} Z`} fill={lighten(c, 0.1)} stroke={STROKE} />
    </g>
  );
}

function MidTop({ item, d, sleeves }) {
  const c = colourOf(item);
  const cat = item.category;
  if (cat === "cardigan") {
    return (
      <g>
        <P d={openPanel(d, 5, Y.hip + 14, 6, Y.armpit + 20, -1)} c={c} />
        <P d={openPanel(d, 5, Y.hip + 14, 6, Y.armpit + 20, 1)} c={c} />
        {[230, 262, 294, 326].map((y) => <circle key={y} cx={CX + 10} cy={y} r={3} fill={lighten(c, 0.4)} />)}
        {sleeves && <><P d={sleeve(d, 5, 372, -1)} c={c} /><P d={sleeve(d, 5, 372, 1)} c={c} /></>}
      </g>
    );
  }
  const hem = Y.hip + 6;
  return (
    <g>
      {cat === "hoodie" && <path d={`M ${CX - 34} ${Y.neck + 6} Q ${CX} ${Y.neck - 26} ${CX + 34} ${Y.neck + 6} L ${CX + 24} ${Y.neck + 18} Q ${CX} ${Y.neck + 4} ${CX - 24} ${Y.neck + 18} Z`} fill={lighten(c, 0.08)} stroke={STROKE} />}
      <P d={closedTop(d, 5, hem, cat === "vest" ? 26 : 18, cat === "vest" ? 50 : 8)} c={c} />
      <rect x={CX - d.H - 4} y={hem - 10} width={(d.H + 4) * 2} height={10} rx={3} fill={lighten(c, 0.1)} opacity="0.9" />
      {cat === "hoodie" && (
        <g>
          <path d={`M ${CX - 34} ${Y.hip - 44} h 68 l 8 30 h -84 z`} fill="rgba(0,0,0,0.12)" />
          <path d={`M ${CX - 6} ${Y.neck + 14} v 44 M ${CX + 6} ${Y.neck + 14} v 40`} stroke={lighten(c, 0.5)} strokeWidth="2" />
        </g>
      )}
      {(cat === "sweater" || cat === "fleece") && (
        <path d={`M ${CX - 20} ${Y.neck + 2} Q ${CX} ${Y.neck + 16} ${CX + 20} ${Y.neck + 2}`} stroke={lighten(c, 0.15)} strokeWidth="5" fill="none" />
      )}
      {sleeves && cat !== "vest" && (
        <>
          <P d={sleeve(d, 5, 372, -1)} c={c} />
          <P d={sleeve(d, 5, 372, 1)} c={c} />
        </>
      )}
    </g>
  );
}

function Outer({ item, d }) {
  const c = colourOf(item);
  const cat = item.category;
  const lapel = lighten(c, 0.12);
  if (cat === "jacket") {
    const hem = Y.hip + 18;
    return (
      <g>
        <P d={closedTop(d, 9, hem, 22, 4)} c={c} />
        <path d={`M ${CX} ${Y.neck + 4} L ${CX} ${hem}`} stroke={lighten(c, 0.35)} strokeWidth="2.5" />
        <path d={`M ${CX - 24} ${Y.neck - 6} L ${CX - 4} ${Y.neck + 16} L ${CX - 30} ${Y.neck + 22} Z M ${CX + 24} ${Y.neck - 6} L ${CX + 4} ${Y.neck + 16} L ${CX + 30} ${Y.neck + 22} Z`} fill={lapel} stroke={STROKE} />
        <path d={`M ${CX - d.W - 4} ${Y.waist + 8} h 22 M ${CX + d.W + 4} ${Y.waist + 8} h -22`} stroke="rgba(0,0,0,0.25)" strokeWidth="2.5" />
        <rect x={edgeX(d, 9, hem) - 1} y={hem - 12} width={(CX - edgeX(d, 9, hem) + 1) * 2} height={12} rx={4} fill={lighten(c, 0.06)} stroke={STROKE} />
        <P d={sleeve(d, 9, 368, -1)} c={c} />
        <P d={sleeve(d, 9, 368, 1)} c={c} />
      </g>
    );
  }
  const long = cat === "coat" || cat === "shawl";
  const hem = long ? 482 : Y.hip + 26;
  const gap = cat === "blazer" || cat === "suit" ? 4 : 14;
  const lapelY = cat === "blazer" || cat === "suit" ? 262 : 214;
  return (
    <g>
      <P d={openPanel(d, 9, hem, gap, lapelY, -1)} c={c} />
      <P d={openPanel(d, 9, hem, gap, lapelY, 1)} c={c} />
      <path d={`M ${CX - 22} ${Y.neck} L ${CX - gap - 2} ${lapelY} L ${CX - 34} ${Y.neck + 44} Z`} fill={lapel} stroke={STROKE} />
      <path d={`M ${CX + 22} ${Y.neck} L ${CX + gap + 2} ${lapelY} L ${CX + 34} ${Y.neck + 44} Z`} fill={lapel} stroke={STROKE} />
      {(long ? [262, 312, 362] : [286, 320]).map((y) => (
        <circle key={y} cx={CX + gap + 10} cy={y} r={4} fill="rgba(0,0,0,0.35)" />
      ))}
      <path d={`M ${CX - d.W - 8} ${Y.waist + 14} h 24 M ${CX + d.W + 8} ${Y.waist + 14} h -24`} stroke="rgba(0,0,0,0.28)" strokeWidth="3" />
      <P d={sleeve(d, 9, 368, -1)} c={c} />
      <P d={sleeve(d, 9, 368, 1)} c={c} />
    </g>
  );
}

function Accessory({ item, d }) {
  const c = colourOf(item);
  const stripe = lighten(c, 0.45);
  if (item.category === "scarf") {
    return (
      <g>
        <P d={`M ${CX - 26} ${Y.neck - 10} Q ${CX} ${Y.neck + 14} ${CX + 26} ${Y.neck - 10} L ${CX + 30} ${Y.neck + 6} Q ${CX} ${Y.neck + 32} ${CX - 30} ${Y.neck + 6} Z`} c={c} />
        <P d={`M ${CX - 22} ${Y.neck + 12} L ${CX + 4} ${Y.neck + 16} L ${CX - 6} ${Y.waist + 20} L ${CX - 30} ${Y.waist + 16} Z`} c={c} />
        <path d={`M ${CX - 18} ${Y.neck + 60} l 22 2 M ${CX - 20} ${Y.neck + 80} l 22 2 M ${CX - 25} ${Y.waist} l 22 2`} stroke={stripe} strokeWidth="4" />
        <path d={`M ${CX - 30} ${Y.waist + 18} l -1 10 M ${CX - 22} ${Y.waist + 19} l -1 10 M ${CX - 14} ${Y.waist + 20} l -1 10 M ${CX - 6} ${Y.waist + 21} l -1 10`} stroke={c} strokeWidth="2" />
      </g>
    );
  }
  if (item.category === "beanie" || item.category === "hat" || item.category === "cap") {
    return (
      <g>
        <P d={`M ${CX - 33} 74 Q ${CX - 32} 30 ${CX} 30 Q ${CX + 32} 30 ${CX + 33} 74 Z`} c={c} />
        <rect x={CX - 35} y={66} width={70} height={14} rx={5} fill={lighten(c, 0.12)} stroke={STROKE} />
      </g>
    );
  }
  if (item.category === "gloves") {
    const x = (s) => CX + s * (d.S + 22);
    return <g>{[-1, 1].map((s) => <ellipse key={s} cx={x(s)} cy={388} rx={14} ry={18} fill={c} stroke={STROKE} />)}</g>;
  }
  return null;
}

/* ---------------- the figure ---------------- */

const SNOW = [[48, 90, 3], [92, 160, 2], [70, 260, 2.5], [330, 110, 3], [352, 210, 2], [310, 300, 2.5],
  [26, 380, 2], [372, 400, 2.5], [60, 480, 2], [340, 500, 3], [118, 60, 2], [290, 54, 2]];

export default function Figure({ items, shape, hidden = new Set(), animateKey }) {
  const d = bodyDims(shape);
  const skin = SKIN_TONES[shape.skin] || SKIN_TONES[2];
  const shown = items.filter((i) => !hidden.has(i.itemId));
  const pick = (layer) => shown.filter((i) => i.layer === layer);
  const [base] = pick("base");
  const [mid] = pick("mid");
  const [outer] = pick("outer");
  const [bottom] = pick("bottom");
  const [shoes] = pick("footwear");
  const accessories = pick("accessory");
  const isDress = base && ["dress", "saree"].includes(base.category);
  const hasCollar = base && base.category === "shirt";
  const order = [bottom, shoes, base, mid, outer, ...accessories].filter(Boolean);
  const delay = (it) => `${order.indexOf(it) * 90}ms`;
  const L = (it, child) => (
    <g key={`${animateKey}-${it.itemId}`} className="fig-layer" style={{ animationDelay: delay(it) }}>
      {child}
    </g>
  );

  return (
    <svg className="figure" viewBox="0 0 400 680" role="img"
      aria-label={`Figure wearing ${shown.map((i) => i.category).join(", ") || "nothing yet"}`}>
      <defs>
        <linearGradient id="ww-shade" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.7" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
        <radialGradient id="ww-frost" cx="0.5" cy="0.42" r="0.5">
          <stop offset="0" stopColor="#9fc0dd" stopOpacity="0.28" />
          <stop offset="0.6" stopColor="#9fc0dd" stopOpacity="0.06" />
          <stop offset="1" stopColor="#9fc0dd" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ww-floor" x1="0" x2="1">
          <stop offset="0" stopColor="#cfe3f5" stopOpacity="0" />
          <stop offset="0.5" stopColor="#cfe3f5" stopOpacity="0.55" />
          <stop offset="1" stopColor="#cfe3f5" stopOpacity="0" />
        </linearGradient>
        <filter id="ww-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <radialGradient id="ww-skin" cx="0.38" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#fff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </radialGradient>
      </defs>
      {/* backdrop: a pale frost circle and a little snow */}
      <circle cx={CX} cy={300} r={210} fill="url(#ww-frost)" />
      <circle cx={CX} cy={300} r={150} fill="none" stroke="#cfe3f5" strokeOpacity="0.12" />
      <circle cx={CX} cy={300} r={205} fill="none" stroke="#cfe3f5" strokeOpacity="0.06" strokeDasharray="2 6" />
      {SNOW.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#ffffff" opacity="0.55" />)}
      <path d={`M 30 ${Y.floor + 2} H 370`} stroke="url(#ww-floor)" strokeWidth="1.5" />
      <ellipse cx={CX} cy={Y.floor} rx="100" ry="10" fill="#cfe3f5" opacity="0.08" />
      <g transform={`translate(${CX} ${Y.floor}) scale(${d.scale}) translate(${-CX} ${-Y.floor})`}>
        {/* body */}
        <g fill={skin}>
          <path d={legPath(d, -1, Y.ankle + 4)} />
          <path d={legPath(d, 1, Y.ankle + 4)} />
          <path d={closedTop(d, 0, Y.hip, 16, 10)} />
          <path d={sleeve(d, 0, 372, -1)} />
          <path d={sleeve(d, 0, 372, 1)} />
          <ellipse cx={CX - d.S - 8} cy={386} rx="12" ry="16" />
          <ellipse cx={CX + d.S + 8} cy={386} rx="12" ry="16" />
          <rect x={CX - 12} y={104} width="24" height="44" rx="10" />
          <ellipse cx={CX - 30} cy={84} rx="6" ry="9" />
          <ellipse cx={CX + 30} cy={84} rx="6" ry="9" />
          <ellipse cx={CX} cy={80} rx="31" ry="37" />
        </g>
        <ellipse cx={CX} cy={80} rx="31" ry="37" fill="url(#ww-skin)" />
        <path d={`M ${CX - 12} 116 q 12 8 24 0 v 6 q -12 7 -24 0 z`} fill="#000" opacity="0.12" />
        <path d={`M ${CX - 32} 82 Q ${CX - 34} 36 ${CX + 2} 38 Q ${CX + 34} 38 ${CX + 33} 80 Q ${CX + 30} 58 ${CX + 6} 52 Q ${CX - 14} 60 ${CX - 26} 58 Q ${CX - 30} 66 ${CX - 32} 82 Z`} fill="#2a1d17" />
        <path d={`M ${CX - 18} 46 Q ${CX + 4} 40 ${CX + 22} 50`} stroke="#4a362c" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.6" />

        {bottom && !isDress && L(bottom, <Bottom item={bottom} d={d} />)}
        {shoes && L(shoes, <Shoes item={shoes} />)}
        {base && L(base, <BaseTop item={base} d={d} sleeves={!outer && !mid} />)}
        {mid && L(mid, <MidTop item={mid} d={d} sleeves={!outer} />)}
        {hasCollar && (mid || outer) && L(base, <ShirtCollar item={base} />)}
        {outer && L(outer, <Outer item={outer} d={d} />)}
        {accessories.map((a) => L(a, <Accessory item={a} d={d} />))}
      </g>
    </svg>
  );
}

