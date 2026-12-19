// Talks to the API Gateway HTTP API. With no VITE_API_URL set, it serves
// sample data so the app can be built and demoed without AWS.
import { sampleItems, sampleOutfits } from "./sample.js";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const USER_ID = import.meta.env.VITE_USER_ID || "demo";
export const usingSampleData = !API;

async function call(path, params = {}, options = {}) {
  const qs = new URLSearchParams({ userId: USER_ID, ...params });
  const res = await fetch(`${API}${path}?${qs}`, options);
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

// Uploads a photo straight to S3, then waits for the tagging Lambda to
// save the item. Returns the tagged item, or null if tagging is slow.
export async function uploadPhoto(file, onStage = () => {}) {
  if (usingSampleData) {
    throw new Error("Uploading needs the API. Set VITE_API_URL to your API Gateway URL.");
  }
  onStage("Uploading");
  const { uploadUrl, itemId, contentType } = await call(
    "/upload-url",
    {},
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType: file.type }),
    }
  );
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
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

export async function getOutfits({ city, describe, undertone, tempC }) {
  const params = { city };
  if (describe && describe.trim()) params.describe = describe.trim();
  if (undertone) params.undertone = undertone;
  if (tempC !== null && tempC !== undefined) params.tempC = String(tempC);
  if (usingSampleData) return sampleOutfits(params);
  return call("/outfits", params);
}
