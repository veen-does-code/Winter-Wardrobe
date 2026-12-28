// The person's shape and measurements, shared by every view. Kept in this
// browser, and with their account when they're signed in.
import { useSyncExternalStore } from "react";
import { getProfile, mergeWorn, putProfile, usingSampleData } from "./api.js";
import { currentUser, storageKey } from "./auth.js";
import { DEFAULT_SHAPE } from "./components/Figure.jsx";

const KEY = "winter-wardrobe-prefs";

export function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(storageKey(KEY))) || {};
  } catch {
    return {};
  }
}

/** Changes some preferences and leaves the rest. */
export function savePrefs(part) {
  try {
    localStorage.setItem(storageKey(KEY), JSON.stringify({ ...loadPrefs(), ...part }));
  } catch {
    /* storage unavailable */
  }
}

let snapshot = null;
let owner; // whose profile the snapshot is
const listeners = new Set();

function current() {
  if (!snapshot || owner !== currentUser()) {
    const { shape, measures } = loadPrefs();
    owner = currentUser();
    snapshot = { shape: { ...DEFAULT_SHAPE, ...shape }, measures: measures || null };
  }
  return snapshot;
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useProfile = () => useSyncExternalStore(subscribe, current);

function apply(part) {
  snapshot = { ...current(), ...part };
  savePrefs(part);
  listeners.forEach((l) => l());
}

let timer = 0;
let edited = false; // changed here since the page opened, so newer than the account's copy

/** Saves {shape} and/or {measures}. */
export function saveProfile(part) {
  apply(part);
  edited = true;
  if (!currentUser() || usingSampleData) return;
  const user = currentUser();
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (currentUser() !== user) return;
    const { shape, measures } = current();
    putProfile({ shape, ...(measures && { measures }) }).catch((e) => console.warn("Profile kept in this browser only:", e.message));
  }, 900);
}

/** Brings in what's saved with the account, or saves what's here if nothing is. */
export async function syncProfile() {
  const user = currentUser();
  edited = false;
  if (!user || usingSampleData) return;
  try {
    const saved = await getProfile();
    if (currentUser() !== user) return;
    if (saved.worn) mergeWorn(saved.worn);
    if (edited) return;
    const part = {};
    if (saved.shape) part.shape = { ...DEFAULT_SHAPE, ...saved.shape };
    if (saved.measures && Object.keys(saved.measures).length) part.measures = saved.measures;
    if (Object.keys(part).length) apply(part);
    else if (loadPrefs().shape) await putProfile({ shape: current().shape, ...(current().measures && { measures: current().measures }) });
  } catch (e) {
    console.warn("Profile kept in this browser only:", e.message);
  }
}
