import { useEffect, useRef, useState } from "react";
import { confirmSignUp, forgotPassword, resendCode, resetPassword, signIn, signUp } from "../auth.js";

const COPY = {
  signin: { title: "Sign in", lede: "Open your own wardrobe.", go: "Sign in", busy: "Signing in…" },
  signup: { title: "Create an account", lede: "Your clothes stay private to you.", go: "Create account", busy: "Creating account…" },
  confirm: { title: "Check your email", go: "Confirm", busy: "Confirming…" },
  forgot: { title: "Reset your password", lede: "We'll email you a code.", go: "Email me a code", busy: "Sending…" },
  reset: { title: "Choose a new password", go: "Save and sign in", busy: "Saving…" },
};
const RULE = "At least 8 characters, with a capital letter, a small letter, a number and a symbol.";

export default function AuthDialog({ start = "signin", onClose }) {
  const ref = useRef(null);
  const formRef = useRef(null);
  const [mode, setModeState] = useState(start);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const setMode = (m) => { setModeState(m); setError(""); setNote(""); setCode(""); };

  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  // put the cursor in the first empty box of each step
  useEffect(() => {
    const boxes = [...formRef.current.querySelectorAll("input:not([type=checkbox])")];
    (boxes.find((i) => !i.value) || boxes[0])?.focus();
  }, [mode]);

  const newPassword = mode === "signup" || mode === "reset";
  const copy = COPY[mode];

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNote("");
    try {
      if (mode === "signin") {
        try {
          await signIn(email, password);
        } catch (err) {
          if (err.code === "UserNotConfirmedException") {
            await resendCode(email);
            setMode("confirm");
            return;
          }
          if (err.code === "PasswordResetRequiredException") {
            await forgotPassword(email);
            setMode("reset");
            return;
          }
          throw err;
        }
        onClose();
      } else if (mode === "signup") {
        if (await signUp(email, password)) setMode("confirm");
        else { await signIn(email, password); onClose(); }
      } else if (mode === "confirm") {
        await confirmSignUp(email, code);
        try {
          await signIn(email, password);
          onClose();
        } catch {
          setMode("signin");
          setNote("Your email is confirmed. Sign in to continue.");
        }
      } else if (mode === "forgot") {
        await forgotPassword(email);
        setPassword("");
        setMode("reset");
      } else {
        await resetPassword(email, code, password);
        await signIn(email, password);
        onClose();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    setNote("");
    try {
      await (mode === "reset" ? forgotPassword(email) : resendCode(email));
      setNote("A new code is on its way.");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <dialog ref={ref} className="edit auth" onCancel={(e) => { e.preventDefault(); onClose(); }} aria-labelledby="auth-title">
      <form ref={formRef} onSubmit={submit}>
        <h2 id="auth-title" className="auth__title">{copy.title}</h2>
        <p className="auth__lede">
          {mode === "confirm" || mode === "reset"
            ? <>We sent a code to <strong>{email.trim()}</strong>. It can take a minute, so check spam too.</>
            : copy.lede}
        </p>

        {(mode === "signin" || mode === "signup" || mode === "forgot") && (
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input id="auth-email" name="email" type="email" autoComplete="username" required
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        )}
        {(mode === "confirm" || mode === "reset") && (
          <div className="field">
            <label htmlFor="auth-code">6-digit code</label>
            <input id="auth-code" name="code" type="text" className="auth__code" inputMode="numeric"
              autoComplete="one-time-code" pattern="\s*[0-9]{6}\s*" title="The 6 digits from the email" required
              value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
        )}
        {(mode === "signin" || newPassword) && (
          <div className="field">
            <label htmlFor="auth-password">{mode === "reset" ? "New password" : "Password"}</label>
            <input id="auth-password" name="password" type={show ? "text" : "password"} required
              minLength={newPassword ? 8 : undefined}
              autoComplete={newPassword ? "new-password" : "current-password"}
              aria-describedby={newPassword ? "auth-rule" : undefined}
              value={password} onChange={(e) => setPassword(e.target.value)} />
            {newPassword && <p id="auth-rule" className="auth__rule">{RULE}</p>}
            <label className="check auth__show">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              Show password
            </label>
          </div>
        )}

        <div aria-live="polite">
          {note && <p className="notice">{note}</p>}
          {error && <p className="notice notice--error">{error}</p>}
        </div>

        <div className="auth__actions">
          <button type="submit" className="button" disabled={busy}>{busy ? copy.busy : copy.go}</button>
          <button type="button" className="button button--ghost" onClick={onClose}>Cancel</button>
        </div>

        <p className="auth__links">
          {mode === "signin" && (
            <>
              <button type="button" className="link" onClick={() => setMode("signup")}>Create an account</button>
              <button type="button" className="link" onClick={() => setMode("forgot")}>Forgot password?</button>
            </>
          )}
          {(mode === "confirm" || mode === "reset") && (
            <button type="button" className="link" onClick={resend}>Send a new code</button>
          )}
          {mode !== "signin" && (
            <button type="button" className="link" onClick={() => setMode("signin")}>Back to sign in</button>
          )}
        </p>
      </form>
    </dialog>
  );
}
