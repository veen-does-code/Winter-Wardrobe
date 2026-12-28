// Talks to the API Gateway HTTP API. With no VITE_API_URL set, it serves
// sample data so the app can be built and demoed without AWS.
import { accessToken, currentUser, endSession, storageKey } from "./auth.js";
import { sampleItems, sampleOutfits } from "./sample.js";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const usingSampleData = !API;

// Signed in: the user's own wardrobe, with their token. Otherwise: the public
// demo routes, which can only be read.
async function call(path, params = {}, options = {}) {
  const user = currentUser();
  if (!user && options.method && options.method !== "GET") {
    throw new Error("Sign in to change a wardrobe.");
  }
  const qs = new URLSearchParams(params).toString();
  const url = `${API}${user ? "" : "/demo"}${path}${qs ? `?${qs}` : ""}`;
  const send = async (force) => {
    if (!user) return fetch(url, options);
    const token = await accessToken({ force });
    if (!token || currentUser() !== user) throw new Error("You were signed out. Sign in again.");
    return fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  };
  let res = await send(false);
  if (res.status === 401 && user) {
    res = await send(true); // the token may have just run out
    if (res.status === 401) {
      endSession();
      throw new Error("Your session ended. Sign in again.");
    }
  }
  let body = {};
  try {
    body = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

let sample = [...sampleItems];

export async function listItems() {
  if (usingSampleData) return sample;
  return (await call("/items")).items;
}

export async function deleteItem(itemId) {
  if (usingSampleData) {
    sample = sample.filter((i) => i.itemId !== itemId);
    return;
  }
  await call(`/items/${encodeURIComponent(itemId)}`, {}, { method: "DELETE" });
}

// Fills a new account with an editable copy of the demo clothes.
export async function copyDemo() {
  return (await call("/copy-demo", {}, { method: "POST" })).copied;
}

// Asks the API to find each clothing piece in a photo. Returns
// [{label, category, box: {x, y, w, h}}] as fractions of the photo,
// or [] (add the whole photo as one item).
export async function detectPieces(blob) {
  if (usingSampleData) return [];
  const image = await base64(blob);
  const body = await call("/detect", {}, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image, contentType: blob.type }),
  });
  return body.pieces || [];
}

// Saves the user's corrections to an item and returns the updated item.
export async function updateItem(itemId, changes) {
  if (usingSampleData) {
    sample = sample.map((i) => {
      if (i.itemId !== itemId) return i;
      const next = { ...i, ...changes, edited: true };
      if (changes.colour) next.colors = [{ ...changes.colour, percent: 100 }];
      delete next.colour;
      return next;
    });
    return sample.find((i) => i.itemId === itemId);
  }
  const body = await call(`/items/${encodeURIComponent(itemId)}`, {}, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  });
  return body.item;
}

// Uploads a photo straight to S3, then waits for the tagging Lambda to
// save the item. Returns the tagged item, or null if tagging is slow.
export async function uploadPhoto(file, onStage = () => {}, hint = "") {
  if (usingSampleData) {
    throw new Error("Uploading needs the API. Set VITE_API_URL to your API Gateway URL.");
  }
  onStage("Uploading");
  const { uploadUrl, itemId, contentType, headers } = await call(
    "/upload-url",
    {},
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType: file.type, hint }),
    }
  );
  const put = await fetch(uploadUrl, {
    method: "PUT",
    // the API says which headers the signed URL expects (type, and the hint)
    headers: headers || { "Content-Type": contentType },
    body: file,
  });
  if (!put.ok) throw new Error(`Upload to S3 failed (${put.status})`);

  onStage("Tagging");
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const found = (await listItems()).find((it) => it.itemId === itemId);
    if (found) return found;
  }
  return null;
}

// What was worn on which day, kept in this browser, so the stylist can
// avoid repeating yesterday's clothes.
const WORN_KEY = "winter-wardrobe-worn";
const today = () => new Date().toLocaleDateString("en-CA");

function wearLog() {
  try {
    return JSON.parse(localStorage.getItem(storageKey(WORN_KEY))) || {};
  } catch {
    return {};
  }
}

export function markWorn(itemIds) {
  const log = wearLog();
  log[today()] = itemIds;
  const days = Object.keys(log).sort().slice(-14);
  try {
    localStorage.setItem(storageKey(WORN_KEY), JSON.stringify(Object.fromEntries(days.map((d) => [d, log[d]]))));
  } catch {
    /* storage unavailable */
  }
  // the account's copy; the browser's still works if this fails
  if (currentUser() && !usingSampleData) putProfile({ worn: { [today()]: itemIds, ...log } }).catch(() => {});
}

export function wornToday() {
  return wearLog()[today()] || [];
}

// the most recent day before today that has anything logged
function lastWorn() {
  const log = wearLog();
  const day = Object.keys(log).filter((d) => d < today()).sort().pop();
  return day ? log[day] : [];
}

/** Merges days logged on another device into this browser's log. */
export function mergeWorn(other) {
  const log = { ...other, ...wearLog() };
  const days = Object.keys(log).sort().slice(-14);
  try {
    localStorage.setItem(storageKey(WORN_KEY), JSON.stringify(Object.fromEntries(days.map((d) => [d, log[d]]))));
  } catch {
    /* storage unavailable */
  }
}

// The person's shape, measurements and wear log, kept with their account.
export const getProfile = async () => (await call("/profile")).profile || {};
export const putProfile = (part) => call("/profile", {}, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(part),
});

const base64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1]);
  r.onerror = reject;
  r.readAsDataURL(blob);
});

// Reads a product and its size chart from screenshots, or from the page of a
// shop that allows it. Returns {product, chart, photo, note}.
export async function readProduct({ url, blobs = [] }) {
  const images = await Promise.all(blobs.map(async (b) => ({ image: await base64(b), contentType: b.type })));
  return call("/try-on", {}, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, images }),
  });
}

export async function getOutfits({ city, describe, undertone, tempC }) {
  const params = { city };
  const worn = lastWorn();
  if (worn.length) params.worn = worn.join(",");
  if (describe && describe.trim()) params.describe = describe.trim();
  if (undertone) params.undertone = undertone;
  if (tempC !== null && tempC !== undefined) params.tempC = String(tempC);
  if (usingSampleData) return sampleOutfits(params);
  return call("/outfits", params);
}
