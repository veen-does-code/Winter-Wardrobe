// Accounts, using the Amazon Cognito user pools API directly (no SDK).
// Without a session the site shows the public, read-only demo wardrobe.
import { useSyncExternalStore } from "react";

const REGION = import.meta.env.VITE_COGNITO_REGION || "ap-southeast-2";
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID || "";
const ENDPOINT = import.meta.env.VITE_COGNITO_ENDPOINT || `https://cognito-idp.${REGION}.amazonaws.com/`;
const KEY = "winter-wardrobe-session";

export const authAvailable = Boolean(CLIENT_ID);

// Cognito's error names, in words that say what to do next.
const MESSAGES = {
  NotAuthorizedException: "That email and password don't match. Try again or reset your password.",
  UserNotFoundException: "That email and password don't match. Try again or reset your password.",
  UsernameExistsException: "There's already an account with this email. Sign in instead.",
  CodeMismatchException: "That code isn't right. Check the latest email and try again.",
  ExpiredCodeException: "That code has expired. Ask for a new one.",
  LimitExceededException: "Too many tries. Wait a few minutes, then try again.",
  TooManyRequestsException: "Too many tries. Wait a few minutes, then try again.",
  TooManyFailedAttemptsException: "Too many tries. Wait a few minutes, then try again.",
  CodeDeliveryFailureException: "The email couldn't be sent. Check the address and try again.",
};

async function cognito(action, body) {
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": `AWSCognitoIdentityProviderService.${action}`,
      },
      body: JSON.stringify({ ClientId: CLIENT_ID, ...body }),
    });
  } catch {
    const e = new Error("Couldn't reach the sign-in service. Check your connection and try again.");
    e.code = "Network";
    throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = String(data.__type || "").split("#").pop();
    if (!MESSAGES[code]) console.warn(`Cognito ${action}: ${code}: ${data.message}`);
    const e = new Error(MESSAGES[code] || data.message || "Something went wrong. Try again.");
    e.code = code;
    e.status = res.status;
    throw e;
  }
  return data;
}

function claims(jwt) {
  try {
    const b64 = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
  } catch {
    return {};
  }
}

function stored() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s?.access && s?.sub ? s : null;
  } catch {
    return null;
  }
}

let session = authAvailable ? stored() : null;
let expired = false; // the last session ended by itself, not by signing out
let snapshot = { session, expired };
const listeners = new Set();

function publish(next, didExpire = false) {
  session = next;
  expired = didExpire;
  snapshot = { session, expired };
  listeners.forEach((l) => l());
}

function setSession(next, didExpire) {
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: signed in until the page closes */
  }
  publish(next, didExpire);
}

// signing in or out in one tab does the same in the others
if (typeof window !== "undefined" && authAvailable) {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY || e.key === null) publish(stored());
  });
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useAuth = () => useSyncExternalStore(subscribe, () => snapshot);
export const currentUser = () => session?.sub || null;

// Per-person browser storage, so two accounts on one computer don't mix.
export const storageKey = (name) => (session ? `${name}:${session.sub}` : name);

function fromTokens(r, old = {}) {
  const c = claims(r.AccessToken);
  return {
    access: r.AccessToken,
    refresh: r.RefreshToken || old.refresh,
    exp: c.exp || 0,
    sub: c.sub,
    email: claims(r.IdToken).email || old.email || "",
  };
}

let refreshing = null;

function refresh() {
  refreshing ||= (async () => {
    // another tab may already have renewed (and rotated) the tokens
    const saved = stored();
    const from = saved?.sub === session?.sub && saved ? saved : session;
    if (!from) return null;
    if (from.access !== session.access && from.exp * 1000 - Date.now() > 60_000) {
      publish(from);
      return from.access;
    }
    try {
      const { AuthenticationResult } = await cognito("GetTokensFromRefreshToken", { RefreshToken: from.refresh });
      if (session?.sub !== from.sub) return null; // signed out meanwhile
      setSession(fromTokens(AuthenticationResult, from));
      return session.access;
    } catch (e) {
      // only a refused token ends the session; a network blip doesn't
      if (["NotAuthorizedException", "RefreshTokenReuseException", "UserNotFoundException"].includes(e.code)) {
        setSession(null, true);
        throw new Error("Your session ended. Sign in again.");
      }
      throw e;
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/** A valid access token, renewed when it's about to run out; null in the demo. */
export async function accessToken({ force = false } = {}) {
  if (!session) return null;
  if (!force && session.exp * 1000 - Date.now() > 60_000) return session.access;
  return refresh();
}

export function endSession() {
  setSession(null, true);
}

const clean = (email) => email.trim().toLowerCase();

export async function signIn(email, password) {
  const r = await cognito("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    AuthParameters: { USERNAME: clean(email), PASSWORD: password },
  });
  if (!r.AuthenticationResult) throw new Error("This account needs an extra sign-in step this site doesn't support yet.");
  setSession(fromTokens(r.AuthenticationResult));
}

/** Returns true if the account still has to be confirmed with an emailed code. */
export async function signUp(email, password) {
  const r = await cognito("SignUp", {
    Username: clean(email), Password: password,
    UserAttributes: [{ Name: "email", Value: clean(email) }],
  });
  return !r.UserConfirmed;
}

export const confirmSignUp = (email, code) =>
  cognito("ConfirmSignUp", { Username: clean(email), ConfirmationCode: code.trim() });
export const resendCode = (email) => cognito("ResendConfirmationCode", { Username: clean(email) });
export const forgotPassword = (email) => cognito("ForgotPassword", { Username: clean(email) });
export const resetPassword = (email, code, password) =>
  cognito("ConfirmForgotPassword", { Username: clean(email), ConfirmationCode: code.trim(), Password: password });

export function signOut() {
  const token = session?.refresh;
  setSession(null);
  if (token) cognito("RevokeToken", { Token: token }).catch(() => {});
}
