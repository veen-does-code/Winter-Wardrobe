// The 3D avatar: loads the body and clothes made by tools/avatar, shapes them
// to the user's settings, hides what's covered, and draws them with Three.js.
import * as THREE from "three";
import { displayColour } from "./colour.js";

const BASE = `${import.meta.env.BASE_URL}avatar/`;
const cache = new Map();
let manifest;

const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make().catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
};

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Couldn't load ${url} (${r.status})`);
  return r;
}

async function part(name) {
  manifest ||= await once("manifest", async () => (await get(`${BASE}avatar.json`)).json());
  return once(name, async () => {
    const m = manifest.parts[name];
    const buf = await (await get(`${BASE}${name}.bin`)).arrayBuffer();
    const n = m.n;
    let o = 0;
    const q = new Int16Array(buf, o, n * 3); o += n * 6;
    const base = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) base[i * 3 + k] = q[i * 3 + k] * m.s + m.mid[k];
    const deltas = m.d.map((s) => { const d = new Int8Array(buf, o, n * 3); o += n * 3; return { d, s }; });
    const arm = new Uint8Array(buf, o, n); o += n;
    const tint = new Uint8Array(buf, o, n); o += n;
    o += (4 - (o % 4)) % 4;
    const uv = new Float32Array(buf, o, n * 2); o += n * 8;
    const index = new Uint16Array(buf, o, m.t);
    return { name, n, base, deltas, arm, tint, uv, index, groups: m.g };
  });
}

/* What each garment covers, measured on the reference body (metres). Used to
   leave out triangles nobody can see, so layers never poke through. */
const NECK = 1.487;
const top = (hem, cuff, neck, gap) => ({ hem, cuff, neck, gap });
const COVER = {
  "under-top": top(0.852, 0, 0.115), tshirt: top(0.852, 0.68, 0.088), shirt: top(0.852, 2, 0.078),
  kurta: top(0.56, 2, 0.08), dress: top(0.5, 0.55, 0.105),
  sweater: top(0.852, 2.02, 0.092), sweatshirt: top(0.852, 2.02, 0.092), hoodie: top(0.852, 2.02, 0.1),
  vest: top(0.852, 0, 0.24), cardigan: top(0.852, 2.02, 0.092, [[0.7, 0.012], [1.12, 0.006], [1.447, 0.06], [1.6, 0.07]]),
  blazer: top(0.797, 1.95, 0.09, [[0.7, 0.035], [0.95, 0.004], [1.06, 0.001], [1.437, 0.062], [1.6, 0.07]]),
  jacket: top(0.93, 2, 0.09, [[0.7, 0.03], [1.1, 0.035], [1.467, 0.055], [1.6, 0.06]]),
  fleece: top(0.852, 2, 0.09, [[0.7, 0.012], [1.2, 0.014], [1.467, 0.05], [1.6, 0.055]]),
  coat: top(0.5, 1.98, 0.09, [[0.3, 0.045], [0.7, 0.035], [0.98, 0.012], [1.12, 0.01], [1.437, 0.064], [1.6, 0.07]]),
  skirt: { waist: 1, hem: 0.56 },
  trousers: { waist: 1.005, hem: 0.075 }, jeans: { waist: 0.99, hem: 0.07 }, shorts: { waist: 1.005, hem: 0.54 },
  "under-bottom": { waist: 1.012, hem: 0.66 },
};
const SHOE_TOP = { boots: 0.19, sneakers: 0.1, shoes: 0.088 };

const interp = (pts, y) => {
  if (y <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [y1, v1] = pts[i], [y0, v0] = pts[i - 1];
    if (y <= y1) return v0 + ((v1 - v0) * (y - y0)) / (y1 - y0);
  }
  return pts[pts.length - 1][1];
};

function coversTop(c, x, y, z, arm, m) {
  if (arm) return (arm - 1) / 50 < c.cuff - 0.12;
  if (y < c.hem + m) return false;
  if (y > NECK + 0.02) return false; // head and neck
  const dz = z - (-0.066 + 0.37 * (y - NECK));
  if (y > NECK - (dz > 0 ? 0.15 : 0.06)) {
    if (Math.hypot(x, dz * (dz > 0 ? 0.86 : 1.25)) < c.neck * 0.92 + 0.028) return false;
  }
  if (c.gap && z > (y < 1.25 ? -0.04 : -0.07) && Math.abs(x) < interp(c.gap, y) + 0.03) return false;
  return true;
}

/** Which vertices of `name` are hidden, given everything being worn. */
function hiddenTest(name, kind, look) {
  const over = [];
  const order = ["base", "mid", "outer"];
  const at = order.indexOf(kind);
  if (kind !== "accessory" && kind !== "footwear") for (const l of order) {
    const g = look[l] && COVER[look[l]];
    if (!g || (at >= 0 && order.indexOf(l) <= at)) continue;
    // a layer that ends level with the one above it shouldn't peek out below
    const own = COVER[name]?.cuff !== undefined ? COVER[name].hem : null;
    const m = own !== null && own > g.hem - 0.01 ? -1 : kind === "bottom" ? 0.006 : 0.03;
    over.push((x, y, z, a) => coversTop(g, x, y, z, a, m));
  }
  const b = look.bottom && COVER[look.bottom];
  const shoe = SHOE_TOP[look.footwear];
  if (kind === "skin") {
    if (b) over.push((x, y, z, a) => !a && y < b.waist && y > b.hem + 0.035);
    if (shoe) over.push((x, y, z, a) => !a && y < shoe - 0.02);
    if (look.accessory === "gloves") over.push((x, y, z, a) => a && (a - 1) / 50 > 2);
  }
  if (kind === "bottom" && shoe > 0.15 && name !== "skirt") over.push((x, y, z, a) => !a && y < shoe - 0.012);
  if (look.accessory === "scarf" && at >= 0) over.push((x, y, z, a) => !a && y > 1.465); // collars tuck in
  if (kind === "hair") {
    const line = { beanie: 1.675, cap: 1.68, hat: 1.68 }[look.accessory];
    if (line) over.push((x, y) => y > line);
  }
  return over.length ? (x, y, z, a) => over.some((f) => f(x, y, z, a)) : null;
}

/** Draws trousers and skirts in a little where a top's hem falls over them. */
function tuck(g, p, look) {
  const hem = Math.min(...["base", "mid", "outer"].map((l) => COVER[look[l]]?.hem ?? 9));
  if (hem > 2) return;
  const pos = g.attributes.position.array, n = g.attributes.normal.array;
  for (let i = 0; i < p.n; i++) {
    const t = Math.max(0, Math.min(1, (p.base[i * 3 + 1] - (hem - 0.1)) / 0.1));
    if (t) for (let k = 0; k < 3; k++) pos[i * 3 + k] -= n[i * 3 + k] * 0.011 * t;
  }
}

/* Fabric ---------------------------------------------------------------- */

const canvasTex = (size, draw, repeat, srgb) => {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const noise = (g, s, amount) => {
  const im = g.getImageData(0, 0, s, s);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = (Math.random() - 0.5) * amount;
    for (let k = 0; k < 3; k++) im.data[i + k] += v;
  }
  g.putImageData(im, 0, 0);
};
const memo = {};
const WEAVES = {
  knit: () => canvasTex(128, (g, s) => {
    g.fillStyle = "#555"; g.fillRect(0, 0, s, s);
    const n = 8, w = s / n;
    for (let y = -1; y < n * 2; y++) for (let x = 0; x < n; x++) for (const d of [-1, 1]) {
      g.save(); g.translate(x * w + w / 2 + d * w * 0.22, y * w * 0.5 + w * 0.3); g.rotate(d * 0.5);
      const f = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.42); f.addColorStop(0, "#fff"); f.addColorStop(1, "#444");
      g.fillStyle = f; g.beginPath(); g.ellipse(0, 0, w * 0.2, w * 0.42, 0, 0, 7); g.fill(); g.restore();
    }
  }, 22),
  twill: () => canvasTex(64, (g, s) => {
    g.fillStyle = "#777"; g.fillRect(0, 0, s, s); g.strokeStyle = "#bbb"; g.lineWidth = 2.4;
    for (let i = -s; i < s * 2; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke(); }
    noise(g, s, 50);
  }, 34),
  plain: () => canvasTex(64, (g, s) => { g.fillStyle = "#808080"; g.fillRect(0, 0, s, s); noise(g, s, 70); }, 18),
  leather: () => canvasTex(128, (g, s) => {
    g.fillStyle = "#888"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "60,60,60" : "190,190,190"},.35)`; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 1 + Math.random() * 4, 1 + Math.random() * 3, Math.random() * 3, 0, 7); g.fill(); }
  }, 9),
};
const weave = (k) => (memo[k] ||= WEAVES[k]());

const PATTERN = {
  striped: () => canvasTex(64, (g, s) => { g.fillStyle = "#fff"; g.fillRect(0, 0, s, s); g.fillStyle = "#8d8d8d"; g.fillRect(0, 0, s, s * 0.38); }, 22, true),
  checked: () => canvasTex(128, (g, s) => {
    g.fillStyle = "#fff"; g.fillRect(0, 0, s, s); g.fillStyle = "rgba(0,0,0,.34)"; g.fillRect(0, 0, s, s * 0.4); g.fillRect(0, 0, s * 0.4, s);
    g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(0, s * 0.68, s, s * 0.04); g.fillRect(s * 0.68, 0, s * 0.04, s);
  }, 14, true),
  printed: () => canvasTex(256, (g, s) => {
    g.fillStyle = "#fff"; g.fillRect(0, 0, s, s); g.fillStyle = "rgba(0,0,0,.34)";
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let p = 0; p < 5; p++) {
      const a = (p / 5) * 6.283 + i, x = (i + (j % 2) / 2 + 0.25) * (s / 6), y = (j + 0.5) * (s / 6);
      g.beginPath(); g.ellipse(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 6, 3.4, a, 0, 7); g.fill();
    }
  }, 5, true),
};
const pattern = (k) => (PATTERN[k] ? (memo[`p-${k}`] ||= PATTERN[k]()) : null);

const KNITS = new Set(["sweater", "cardigan", "beanie", "scarf", "vest", "gloves", "shawl"]);
function fabricFor(item) {
  const m = `${item.material || ""} ${item.colors?.[0]?.name || ""}`;
  if (/leather|suede/.test(m) || ["boots", "shoes"].includes(item.category)) return { bump: "leather", scale: 0.9, rough: /suede/.test(m) ? 0.9 : 0.42 };
  if (item.category === "jeans" || /denim|corduroy/.test(m)) return { bump: "twill", scale: 1.1, rough: 0.92 };
  if (KNITS.has(item.category) || /knit|cashmere/.test(m)) return { bump: "knit", scale: 2.2, rough: 0.95 };
  if (/silk|satin/.test(m)) return { bump: "plain", scale: 0.1, rough: 0.38 };
  if (["blazer", "suit", "coat", "trousers"].includes(item.category)) return { bump: "twill", scale: 0.7, rough: 0.88 };
  return { bump: "plain", scale: 0.8, rough: 0.88 };
}

/* Skin and lip colours that come out under the studio lights looking like the
   swatch the user picked. */
const SKIN = {
  "#f1d3bd": ["#e3b496", "#c27a6c"],
  "#e0b18f": ["#d09a72", "#b06654"],
  "#c68b59": ["#b47a4b", "#99513f"],
  "#8d5a3b": ["#875335", "#7a3f34"],
  "#5b3a29": ["#5f3c29", "#6b3a33"],
};

/* Which model stands in for each category -------------------------------- */

const MODEL = {
  tshirt: "tshirt", shirt: "shirt", kurta: "kurta", dress: "dress", saree: "dress",
  sweater: "sweater", sweatshirt: "sweatshirt", hoodie: "hoodie", cardigan: "cardigan", fleece: "fleece", vest: "vest",
  blazer: "blazer", suit: "blazer", jacket: "jacket", coat: "coat", shawl: "cardigan",
  trousers: "trousers", jeans: "jeans", shorts: "shorts", skirt: "skirt",
  boots: "boots", sneakers: "sneakers", shoes: "shoes",
  scarf: "scarf", beanie: "beanie", cap: "cap", hat: "hat", gloves: "gloves",
};
const FALLBACK = { base: "tshirt", mid: "sweater", outer: "jacket", bottom: "trousers", footwear: "sneakers" };
const FIT = { slim: -0.65, regular: 0, relaxed: 0.45, oversized: 1 };
const LAYERS = ["base", "mid", "outer", "bottom", "footwear", "accessory"];

const dispose = (o) => o.traverse((m) => {
  m.geometry?.dispose();
  (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x?.dispose());
});

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2"));
  } catch {
    return false;
  }
}

const slider = (v) => Math.max(-1, Math.min(1, ((v ?? 50) - 50) / 50));

export class Avatar {
  constructor(host, { onReady, onError } = {}) {
    this.host = host;
    this.onReady = onReady;
    this.onError = onError;
    this.angle = 0.32;
    this.target = 0.32;
    this.zoom = 1;
    this.run = 0;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    host.append(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(23, 1, 0.1, 30);
    this.spin = new THREE.Group();
    this.scene.add(this.spin);

    this.scene.add(new THREE.HemisphereLight("#dbe9f7", "#3a322c", 1.25));
    const key = new THREE.DirectionalLight("#fff3e6", 2.25);
    key.position.set(1.7, 3.1, 2.7);
    key.target.position.set(0, 0.9, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 1.25, bottom: -1.1, near: 1, far: 8 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.012;
    this.scene.add(key, key.target);
    const rim = new THREE.DirectionalLight("#9fc8ff", 2.6);
    rim.position.set(-2, 2.2, -2.4);
    const fill = new THREE.DirectionalLight("#ffd9c4", 0.55);
    fill.position.set(-2.4, 1, 2);
    this.scene.add(rim, fill);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.MeshBasicMaterial({
      map: canvasTex(128, (g, s) => {
        const f = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        f.addColorStop(0, "rgba(160,195,230,.34)"); f.addColorStop(0.35, "rgba(120,160,200,.16)"); f.addColorStop(1, "rgba(120,160,200,0)");
        g.fillStyle = f; g.fillRect(0, 0, s, s);
      }, 1, true), transparent: true, depthWrite: false,
    }));
    floor.rotation.x = -Math.PI / 2;
    const shade = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.ShadowMaterial({ opacity: 0.5 }));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.002;
    shade.receiveShadow = true;
    this.scene.add(floor, shade);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.lost = (e) => { e.preventDefault(); this.onError?.(new Error("3D view stopped")); };
    r.domElement.addEventListener("webglcontextlost", this.lost);
    this.controls();
    this.resize();
  }

  controls() {
    const el = this.renderer.domElement;
    el.style.touchAction = "pan-y"; // sideways turns the figure, up and down still scrolls the page
    const touches = new Map();
    let pinch = 0;
    const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const down = (e) => {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
      if (touches.size === 2) pinch = spread() / this.zoom;
      el.style.cursor = "grabbing";
    };
    const move = (e) => {
      const was = touches.get(e.pointerId);
      if (!was) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) this.setZoom(spread() / pinch);
      else this.turn(((e.clientX - was.x) / el.clientWidth) * Math.PI * 1.7, true);
    };
    const up = (e) => { touches.delete(e.pointerId); if (!touches.size) el.style.cursor = "grab"; };
    // plain scrolling keeps scrolling the page; trackpad pinch or Ctrl+scroll zooms
    const wheel = (e) => { if (e.ctrlKey) { e.preventDefault(); this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.006)); } };
    el.style.cursor = "grab";
    const on = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
    Object.entries(on).forEach(([k, f]) => el.addEventListener(k, f));
    el.addEventListener("wheel", wheel, { passive: false });
  }

  turn(by, now = false) {
    this.target += by;
    if (now || matchMedia("(prefers-reduced-motion: reduce)").matches) this.angle = this.target;
    this.draw();
  }

  face(angle) {
    const full = Math.PI * 2;
    this.turn(((((angle - this.target) % full) + full * 1.5) % full) - full / 2);
  }

  setZoom(z) {
    this.zoom = Math.max(1, Math.min(2.6, z));
    this.draw();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.draw();
  }

  /** Draws one frame soon; keeps going only while the figure is still turning. */
  draw() {
    if (this.frame || this.dead) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.dead) return;
      const left = this.target - this.angle;
      this.angle = Math.abs(left) < 0.002 ? this.target : this.angle + left * 0.16;
      this.spin.rotation.y = this.angle;
      // fit the figure, whatever the shape of the box
      const tall = 1.98 / this.zoom, wide = 1.02 / this.zoom;
      const t = 2 * Math.tan((this.camera.fov * Math.PI) / 360);
      const d = Math.max(tall / t, wide / (t * this.camera.aspect));
      const y = 0.9 + (this.zoom - 1) * 0.32;
      this.camera.position.set(0, y + 0.12, d);
      this.camera.lookAt(0, y, 0);
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
      if (this.angle !== this.target) this.draw();
    });
  }

  async build({ items, shape, skin, hair }) {
    const run = ++this.run;
    try {
      const look = {}, wear = {};
      for (const l of LAYERS) {
        const item = items.find((i) => i.layer === l);
        const model = item && (MODEL[item.category] || FALLBACK[l]);
        if (model) { look[l] = model; wear[l] = item; }
      }
      const dress = look.base === "dress";
      if (dress) { delete look.bottom; delete wear.bottom; }
      const names = [["skin", "body"], ["hair", hair]];
      if (!look.base) names.push(["base", "under-top"]);
      if (!look.bottom && !dress) names.push(["bottom", "under-bottom"]);
      for (const l of LAYERS) if (look[l]) names.push([l, look[l]]);
      const cover = { ...look, base: look.base || "under-top", bottom: look.bottom || (dress ? null : "under-bottom") };
      const parts = await Promise.all(names.map(([, n]) => part(n)));
      if (run !== this.run || this.dead) return;

      const fem = shape.body === "feminine" ? 1 : 0;
      const natural = manifest.height[fem];
      const group = new THREE.Group();
      parts.forEach((p, i) => group.add(this.mesh(p, names[i][0], wear[names[i][0]], cover, {
        weights: [fem, slider(shape.shoulders), slider(shape.waist), slider(shape.hips)], skin, look,
      })));
      group.scale.setScalar(shape.height / 100 / natural);
      if (this.group) { this.spin.remove(this.group); dispose(this.group); }
      this.group = group;
      this.spin.add(group);
      this.draw();
      this.onReady?.();
    } catch (e) {
      if (run === this.run && !this.dead) this.onError?.(e);
    }
  }

  mesh(p, kind, item, cover, { weights, skin, look }) {
    // garments bigger than their wearer's usual size hang looser; a scarf sits over the jacket
    const fit = p.name === "scarf" ? (look.outer ? 2.3 : look.mid ? 0.6 : -0.7) : FIT[item?.fit] ?? 0;
    // an oversized shirt mustn't burst through a slim jacket
    const cap = { base: look.outer || look.mid ? 0.1 : 1, mid: look.outer ? 0.25 : 1, bottom: look.outer || ["kurta", "dress"].includes(look.base) ? 0.4 : 1 }[kind] ?? 1;
    const w = [...weights, p.name === "scarf" ? fit : Math.min(fit, cap)];
    const pos = new Float32Array(p.base);
    p.deltas.forEach(({ d, s }, c) => {
      const k = w[c] * s;
      if (k) for (let i = 0; i < pos.length; i++) pos[i] += d[i] * k;
    });
    const hidden = hiddenTest(p.name, kind, cover);
    let index = p.index, groups = p.groups;
    if (hidden) {
      const h = new Uint8Array(p.n), b = p.base;
      for (let i = 0; i < p.n; i++) h[i] = hidden(b[i * 3], b[i * 3 + 1], b[i * 3 + 2], p.arm[i]) ? 1 : 0;
      const out = [];
      groups = groups.map(([slot, from, count]) => {
        const at = out.length;
        for (let i = from; i < from + count; i += 3) {
          const a = index[i], c = index[i + 1], e = index[i + 2];
          if (!(h[a] && h[c] && h[e])) out.push(a, c, e);
        }
        return [slot, at, out.length - at];
      });
      index = new Uint16Array(out);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(p.uv, 2));
    g.setIndex(new THREE.BufferAttribute(p.index, 1));
    g.computeVertexNormals(); // from the whole sheet, so trimmed edges keep their shading
    if (kind === "bottom") tuck(g, p, cover);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    groups.forEach(([, from, count], i) => count && g.addGroup(from, count, i));
    const mats = groups.map(([slot]) => this.material(kind, slot, item, skin));
    if (kind === "skin") {
      const [face, lips] = SKIN[skin] || [skin, skin];
      const col = new Float32Array(p.n * 3), a = new THREE.Color(face), b = new THREE.Color(lips), t = new THREE.Color();
      for (let i = 0; i < p.n; i++) { t.copy(a).lerp(b, p.tint[i] / 255); t.toArray(col, i * 3); }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    const mesh = new THREE.Mesh(g, mats);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  material(kind, slot, item, skin) {
    const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, ...o });
    if (kind === "skin") {
      if (slot === 0) return std({ vertexColors: true, roughness: 0.58 });
      if (slot === 4) return std({ color: "#1d1512", roughness: 0.9 });
      return std({ color: { 1: "#eee9e4", 2: "#3b2415", 3: "#0c0908" }[slot], roughness: slot === 1 ? 0.3 : 0.18 });
    }
    if (kind === "hair") return std({ color: "#1f1512", roughness: 0.55 });
    if (!item) return std({ color: slot ? "#39414f" : "#454e5e", roughness: 0.9 });
    const colour = new THREE.Color(displayColour(item));
    const fixed = { 2: "#e6e3dc", 3: "#17171a", 4: "#aab0b8", 5: "#d9cfbf" }[slot];
    if (fixed) return std({ color: fixed, roughness: slot === 4 ? 0.35 : 0.7, metalness: slot === 4 ? 0.8 : 0 });
    // pure black loses every fold, so lift it just enough to read as cloth
    const hsl = {};
    colour.getHSL(hsl);
    if (hsl.l < 0.012) colour.setHSL(hsl.h, hsl.s, 0.012);
    if (slot === 1) colour.multiplyScalar(0.74);
    const f = fabricFor(item);
    return std({ color: colour, roughness: f.rough, bumpMap: weave(f.bump), bumpScale: f.scale, map: slot === 0 ? pattern(item.pattern) : null });
  }

  destroy() {
    this.dead = true;
    this.run++;
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.renderer.domElement.removeEventListener("webglcontextlost", this.lost);
    dispose(this.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
