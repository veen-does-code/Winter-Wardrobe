// Run with: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { checkMeasures, forFigure, range, recommend, shapeFrom } from "../src/fit.js";
import { match, readLink } from "../src/product.js";

const ME = { height: 172, chest: 96, waist: 82, hips: 96, shoulder: 44 };
const SHAPE = { height: 170, shoulders: 55, waist: 45, hips: 45, body: "masculine" };
const TEE = { kind: "garment", unit: "cm", rows: [["S", 96, 43], ["M", 101, 44.5], ["L", 106, 46], ["XL", 111, 47.5], ["XXL", 116, 49]].map(([size, chest, shoulder]) => ({ size, chest, shoulder })) };
const BODY = { kind: "body", unit: "in", rows: [["S", "34-36"], ["M", "36-38"], ["L", "38-40"]].map(([size, chest]) => ({ size, chest })) };
const pick = (o) => recommend({ chart: TEE, measures: ME, category: "tshirt", ...o });

test("garment chart: leaves room over the body", () => assert.equal(pick().best.size, "L"));
test("a chart laid flat in inches gives the same size", () => {
  const rows = TEE.rows.map((r) => ({ size: r.size, chest: (r.chest / 5.08).toFixed(1), shoulder: (r.shoulder / 2.54).toFixed(1) }));
  const r = pick({ chart: { kind: "unknown", unit: "in", rows } });
  assert.equal(r.best.size, "L");
  assert.equal(r.flat, true);
});
test("body chart: the range you fall in", () => {
  assert.equal(pick({ chart: BODY, category: "shirt" }).best.size, "M");
  assert.equal(pick({ chart: { ...BODY, kind: "unknown" }, category: "shirt" }).kind, "body");
});
test("body sizes labelled as the garment's are still read as body sizes", () => {
  const rows = [["XS", 91, 72], ["S", 96, 77], ["M", 101, 82], ["L", 106, 87], ["XL", 111, 92]].map(([size, chest, waist]) => ({ size, chest, waist }));
  const o = { chart: { unit: "cm", kind: "garment", rows }, measures: { height: 174, chest: 97, waist: 76 }, category: "sweater" };
  assert.equal(pick(o).best.size, "S");
  assert.equal(pick({ ...o, chart: { ...o.chart, picked: true } }).kind, "garment"); // unless the shopper says otherwise
  const straight = rows.map((r) => ({ ...r, waist: r.chest - 4 }));
  assert.equal(pick({ ...o, chart: { ...o.chart, rows: straight } }).kind, "garment");
});
test("jeans go by the waist", () => {
  const chart = { kind: "body", unit: "in", rows: [28, 30, 32, 34].map((w) => ({ size: String(w), waist: w, hips: w + 6 })) };
  assert.equal(pick({ chart, category: "jeans" }).best.size, "32");
});
test("says so when nothing fits", () => {
  assert.equal(pick({ measures: { ...ME, chest: 124, shoulder: 50 } }).verdict, "small");
  assert.equal(pick({ measures: { height: 150, chest: 72, waist: 60, shoulder: 36 } }).verdict, "big");
  assert.equal(pick({ chart: { unit: "cm", kind: "garment", rows: [{ size: "M" }] } }).best, null);
});
test("looser preference sizes up", () => assert.equal(pick({ prefer: "looser" }).best.size, "XL"));
test("bigger sizes hang looser on the figure", () => {
  const { sizes } = pick();
  assert.ok(forFigure(sizes[4], "tshirt").drape > forFigure(sizes[0], "tshirt").drape);
});
test("the figure follows measurements", () => {
  const { shape, exact } = shapeFrom(ME, SHAPE);
  assert.ok(exact);
  assert.equal(shape.height, 172);
  assert.ok(shapeFrom({ ...ME, waist: 100 }, SHAPE).shape.waist > shape.waist);
  assert.equal(shapeFrom({ height: 170, chest: 150, waist: 150, hips: 150 }, SHAPE).exact, false);
});
test("chart cells", () => {
  assert.deepEqual(range("36 – 38 in"), [36, 38]);
  assert.deepEqual(range("17½"), [17.5, 17.5]);
  assert.equal(range(""), null);
});
test("measurements that can't be right", () => assert.deepEqual(Object.keys(checkMeasures({ height: 17, chest: 96 })).sort(), ["height", "waist"]));
test("links say what the product is", () => {
  const m = readLink("https://www.myntra.com/tshirts/roadster/roadster-men-navy-blue-striped-pure-cotton-t-shirt/1700944/buy");
  assert.deepEqual([m.store, m.closed, m.category, m.pattern, m.colour.name], ["Myntra", true, "tshirt", "striped", "navy blue"]);
  const s = readLink("See this! https://www.snitch.co.in/products/olive-oversized-hooded-sweatshirt?variant=3");
  assert.deepEqual([s.store, s.closed, s.category, s.fit], ["Snitch", false, "hoodie", "oversized"]);
  assert.equal(readLink("https://amzn.in/d/abc").category, null);
  assert.equal(readLink("hello"), null);
});
test("matches from the wardrobe", () => {
  const item = (category, layer, hex, formality = "casual") => ({ category, layer, hex, formality });
  const r = match({ category: "tshirt", hex: "#27375c" }, [item("jeans", "bottom", "#40618f"), item("trousers", "bottom", "#222222", "formal"), item("tshirt", "base", "#24304f")], (i) => i.hex);
  assert.deepEqual([r.goes.map((i) => i.category), r.twins.length], [["jeans"], 1]);
});
