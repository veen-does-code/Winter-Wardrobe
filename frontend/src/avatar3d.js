// The 3D avatar: loads the body and clothes made by tools/avatar, shapes them
// to the user's settings, hides what's covered, and draws them with Three.js.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { displayColour } from "./colour.js";

const BASE = `${import.meta.env.BASE_URL}avatar-v3/`;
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
    const take = (Type, count) => { const a = new Type(buf, o, count); o += a.byteLength; return a; };
    const q = take(Int16Array, n * 3);
    const base = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) base[i * 3 + k] = q[i * 3 + k] * m.s + m.mid[k];
    const deltas = m.d.map((s) => (s ? { d: take(Int16Array, n * 3), s } : null));
    const uv = Float32Array.from(take(Uint16Array, n * 2), (v) => v / 65535);
    const cloth = Float32Array.from(take(Int16Array, n * 2), (v) => v / 8000); // metres along the fabric
    const weld = take(Uint16Array, n); // the first copy of each point, where a seam splits it
    const index = take(Uint16Array, m.t);
    const shade = take(Uint8Array, n); // soft shadow in folds and creases
    const hid = Object.fromEntries(m.hid.map((k) => [k, take(Uint8Array, Math.ceil(n / 8))]));
    const tex = {};
    await Promise.all(Object.entries(m.tex).map(async ([slot, t]) => {
      const d = [].concat(t.d);
      tex[slot] = { ...t, d: await Promise.all(d.map((f) => image(f, t.own))), n: t.n && await image(t.n) };
    }));
    return { name, n, base, deltas, uv, cloth, weld, index, shade, hid, tex, groups: m.g };
  });
}

const image = (file, colour) => once(`tex-${file}`, async () => {
  const t = await new THREE.TextureLoader().loadAsync(BASE + file);
  t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
});

/** Which points of a part can't be seen, given everything else being worn. The
    bitmaps were ray-traced when the models were made. Null when nothing is. */
function hiddenPoints(p, kind, worn, look) {
  const maps = worn.filter((n) => n !== p.name && p.hid[n]).map((n) => p.hid[n]);
  const line = kind === "hair" && { beanie: 1.655, cap: 1.67, hat: 1.655 }[look.accessory];
  const collar = look.accessory === "scarf" && ["base", "mid", "outer"].includes(kind); // collars tuck in
  if (!maps.length && !line && !collar) return null;
  const h = new Uint8Array(p.n);
  for (let i = 0; i < p.n; i++) {
    const y = p.base[i * 3 + 1];
    if (maps.some((b) => (b[i >> 3] >> (i & 7)) & 1) || (line && y > line) || (collar && y > 1.475)) h[i] = 1;
  }
  return h;
}

/** Smooth shading that ignores the seams where the texture is cut. */
function normals(pos, index, weld) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const w = weld[index[i + k]] * 3; n[w] += x; n[w + 1] += y; n[w + 2] += z; }
  }
  for (let i = 0; i < weld.length; i++) {
    const w = weld[i] * 3, l = Math.hypot(n[w], n[w + 1], n[w + 2]) || 1;
    if (w === i * 3) { n[w] /= l; n[w + 1] /= l; n[w + 2] /= l; }
    else { n[i * 3] = n[w]; n[i * 3 + 1] = n[w + 1]; n[i * 3 + 2] = n[w + 2]; }
  }
  return n;
}

/** Colours a photographed texture: it keeps its light and shade, the item brings
    the colour. With `masked`, green says how much of the colour to take, so
    white trainer soles and dark belts stay as they are. */
function dyed(mat, t, tex, level) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.dyeMap = { value: tex };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vDye;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvDye = uv;");
    const paint = t.rgb ? "diffuseColor.rgb *= pow(dy.rgb * LEVEL, vec3(2.2));"
      : t.m ? "diffuseColor.rgb = mix(vec3(0.86), diffuseColor.rgb, dy.g) * pow(dy.r * LEVEL, 2.2);"
        : "diffuseColor.rgb *= pow(dy.r * LEVEL, 2.2);";
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vDye;\nuniform sampler2D dyeMap;")
      .replace("#include <map_fragment>", `#include <map_fragment>\nvec4 dy = texture2D(dyeMap, vDye);\n${paint.replace("LEVEL", level.toFixed(4))}${t.a ? "\ndiffuseColor.a *= dy.a;" : ""}`)
      // weave on top of the creases: three.js normally uses only one of the two
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n#if defined(USE_BUMPMAP) && defined(USE_NORMALMAP_TANGENTSPACE)\nnormal = perturbNormalArb(-vViewPosition, normal, dHdxy_fwd(), faceDirection);\n#endif");
  };
  mat.customProgramCacheKey = () => `dyed-${t.rgb ? "rgb" : t.m ? "m" : "g"}-${level}-${t.a || 0}`;
  return mat;
}

/* Fabric ---------------------------------------------------------------- */

const canvasTex = (size, draw, repeat, srgb) => {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.channel = 1;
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
PATTERN.pinstriped = () => { // the same stripes, running down shirts and suits
  const t = PATTERN.striped();
  t.rotation = Math.PI / 2;
  t.repeat.set(34, 34);
  return t;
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

/* Skin tones that come out under the studio lights looking like the swatch the
   user picked. */
const SKIN = {
  "#f1d3bd": "#d09a7c",
  "#e0b18f": "#c28460",
  "#c68b59": "#b67a55",
  "#8d5a3b": "#85523a",
  "#5b3a29": "#5f3c29",
};
const HAIR = "#2a1d17";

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
const FIT = { slim: -0.35, regular: 0, relaxed: 0.45, oversized: 1 };
const LAYERS = ["base", "mid", "outer", "bottom", "footwear", "accessory"];

// textures are shared and kept, so only shapes and materials are thrown away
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

// sliders stay within -1 to 1; a figure made from measurements can go past them
const slider = (v) => Math.max(-2, Math.min(3, ((v ?? 50) - 50) / 50));

// Fit view: how a garment sits at each height on the body, tight to loose
const TONES = [[-1, "#e5533d"], [-0.45, "#f0a24e"], [0, "#58c98f"], [0.5, "#5aa7ee"], [1, "#8c78ee"]].map(([v, c]) => [v, new THREE.Color(c)]);
const LEVELS = [["shoulder", 1.42], ["chest", 1.29], ["waist", 1.075], ["hips", 0.87]];
const UNKNOWN = new THREE.Color("#98a3b0");
function toneAt(v, out) {
  const i = Math.max(0, TONES.findIndex(([t], k) => k === TONES.length - 2 || v <= TONES[k + 1][0]));
  const [a, ca] = TONES[i], [b, cb] = TONES[i + 1];
  return out.copy(ca).lerp(cb, Math.max(0, Math.min(1, (v - a) / (b - a))));
}
function paintFit(p, shade, map) {
  const known = LEVELS.filter(([k]) => map[k] !== undefined);
  if (!known.length) return;
  const c = new THREE.Color();
  for (let i = 0; i < p.n; i++) {
    const x = Math.abs(p.base[i * 3]), y = p.base[i * 3 + 1];
    let a = known.findIndex(([, h]) => y >= h);
    if (a < 0) a = known.length;
    const hi = known[a - 1] || known[0], lo = known[a] || known[known.length - 1];
    const t = hi === lo ? 0 : THREE.MathUtils.smoothstep((hi[1] - y) / (hi[1] - lo[1]), 0.25, 0.75);
    toneAt(map[hi[0]] + (map[lo[0]] - map[hi[0]]) * t, c);
    // sleeves, legs and long hems aren't in a size chart, so they stay grey
    const away = Math.max(THREE.MathUtils.smoothstep(x, 0.2, 0.24), THREE.MathUtils.smoothstep(lo[1] - y, 0.1, 0.2));
    c.lerp(UNKNOWN, away);
    shade[i * 3] *= c.r; shade[i * 3 + 1] *= c.g; shade[i * 3 + 2] *= c.b;
  }
}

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

    const pm = new THREE.PMREMGenerator(r);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04);
    pm.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.42;
    this.scene.add(new THREE.HemisphereLight("#dbe9f7", "#3a322c", 0.75));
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
      // a hood lies over the collar of whatever goes on top; a zipped fleece or a
      // scarf over a coat covers it completely
      if (look.mid === "hoodie" && !(look.outer && (look.outer === "fleece" || look.accessory === "scarf"))) {
        names.push(["hood", look.outer ? "hood-over" : "hood"]);
        wear.hood = wear.mid;
      }
      const worn = names.map(([, n]) => n);
      const parts = await Promise.all(names.map(([, n]) => part(n)));
      if (run !== this.run || this.dead) return;

      const fem = shape.body === "feminine" ? 1 : 0;
      const natural = manifest.height[fem];
      const group = new THREE.Group();
      parts.forEach((p, i) => group.add(this.mesh(p, names[i][0], wear[names[i][0]], worn, {
        weights: [fem, slider(shape.shoulders), slider(shape.waist), slider(shape.hips)], skin, look, fem,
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

  mesh(p, kind, item, worn, { weights, skin, look, fem }) {
    // garments bigger than their wearer's usual size hang looser; a scarf sits over the jacket
    const fit = p.name === "scarf" ? (look.outer ? 1.9 : look.mid ? 0.6 : -0.7) : item?.drape ?? FIT[item?.fit] ?? 0;
    // an oversized shirt mustn't burst through a slim jacket
    const cap = { base: look.outer || look.mid ? 0.1 : 2.2, mid: look.outer ? 0.2 : 2.2, outer: 2.2, bottom: look.outer || ["kurta", "dress"].includes(look.base) ? 0.3 : 1 }[kind] ?? 1;
    // a jacket presses the layers under it flat
    const press = look.outer ? { base: 0.25, mid: 0.6 }[kind] || 0 : look.mid && kind === "base" ? 0.2 : 0;
    const w = [...weights, p.name === "scarf" ? fit : Math.min(fit, cap) - press];
    const pos = new Float32Array(p.base);
    p.deltas.forEach((delta, c) => {
      const k = delta && w[c] * delta.s;
      if (k) for (let i = 0; i < pos.length; i++) pos[i] += delta.d[i] * k;
    });
    let index = p.index, groups = p.groups;
    const h = hiddenPoints(p, kind, worn, look);
    if (h) {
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
    g.setAttribute("normal", new THREE.BufferAttribute(normals(pos, p.index, p.weld), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(p.uv, 2));
    g.setAttribute("uv1", new THREE.BufferAttribute(p.cloth, 2));
    const shade = new Float32Array(p.n * 3);
    for (let i = 0; i < p.n; i++) shade.fill(p.shade[i] / 255, i * 3, i * 3 + 3);
    if (item?.fitMap) paintFit(p, shade, item.fitMap);
    g.setAttribute("color", new THREE.BufferAttribute(shade, 3));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    groups.forEach(([, from, count], i) => count && g.addGroup(from, count, i));
    const mesh = new THREE.Mesh(g, groups.map(([slot]) => this.material(kind, slot, item, skin, p.tex[slot], fem)));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  material(kind, slot, item, skin, tex, fem) {
    const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, vertexColors: true, ...o });
    if (kind === "skin") {
      if (slot === 0) return dyed(std({ color: SKIN[skin] || skin, roughness: 0.56, envMapIntensity: 0.8 }), tex, tex.d[fem], 255 / 170);
      if (slot === 1) return std({ map: tex.d[0], roughness: 0.12, vertexColors: false });
      return std({ map: tex.d[0], color: slot === 2 ? "#6b5a50" : "#fff", transparent: true, depthWrite: false, roughness: 0.9, vertexColors: false });
    }
    if (kind === "hair") return dyed(std({ color: HAIR, roughness: 0.5, alphaToCoverage: true, alphaTest: 0.25, vertexColors: false }), tex, tex.d[0], 255 / 190);
    if (!item) return std({ color: slot ? "#39414f" : "#454e5e", roughness: 0.9 });
    if (item.fitMap) return std({ color: "#a8a8a8", roughness: 1, envMapIntensity: 0.6, normalMap: tex?.n || null });
    const colour = new THREE.Color(displayColour(item));
    const fixed = { 2: "#e6e3dc", 3: "#1b1a1c", 4: "#aab0b8", 5: "#d9cfbf" }[slot];
    if (fixed) return std({ color: fixed, roughness: slot === 4 ? 0.35 : 0.6, metalness: slot === 4 ? 0.8 : 0 });
    // pure black loses every fold, so lift it just enough to read as cloth
    const hsl = {};
    colour.getHSL(hsl);
    if (hsl.l < 0.012) colour.setHSL(hsl.h, hsl.s, 0.012);
    if (slot === 1) colour.multiplyScalar(0.8);
    const f = fabricFor(item);
    const down = item.pattern === "striped" && !["tshirt", "sweater", "sweatshirt", "hoodie", "cardigan"].includes(MODEL[item.category]);
    const mat = std({
      color: colour, roughness: f.rough, bumpMap: weave(f.bump), bumpScale: f.scale,
      map: slot === 0 && kind !== "footwear" ? pattern(down ? "pinstriped" : item.pattern) : null,
      normalMap: tex?.n || null,
    });
    return tex ? dyed(mat, tex, tex.d[0], 255 / 190) : mat;
  }

  destroy() {
    this.dead = true;
    this.run++;
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.renderer.domElement.removeEventListener("webglcontextlost", this.lost);
    dispose(this.scene);
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
