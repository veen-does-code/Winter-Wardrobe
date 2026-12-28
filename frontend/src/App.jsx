import { useEffect, useRef, useState } from "react";
import { usingSampleData } from "./api.js";
import { authAvailable, signOut, useAuth } from "./auth.js";
import AuthDialog from "./components/AuthDialog.jsx";
import Backdrop from "./components/Backdrop.jsx";
import OutfitsView from "./components/OutfitsView.jsx";
import WardrobeView from "./components/WardrobeView.jsx";
import MixView from "./components/MixView.jsx";
import TryOnView from "./components/TryOnView.jsx";
import { syncProfile } from "./profile.js";

const tabsFor = (demo) => [
  ["outfits", "Tonight's outfits"],
  ["mix", "Mix and match"],
  ["try", "Try it on"],
  ["wardrobe", demo ? "Demo wardrobe" : "My wardrobe"],
];

const tabFromHash = () =>
  ["#wardrobe", "#mix", "#try"].includes(window.location.hash) ? window.location.hash.slice(1) : "outfits";

function Account({ email }) {
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) ref.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details className="account" ref={ref}>
      <summary className="account__button" aria-label={`Account: ${email}`}>{(email[0] || "?").toUpperCase()}</summary>
      <div className="account__menu">
        <p className="account__email">{email}</p>
        <button type="button" className="button button--ghost" onClick={signOut}>Sign out</button>
      </div>
    </details>
  );
}

export default function App() {
  const { session, expired } = useAuth();
  const demo = !usingSampleData && !session;
  const [auth, setAuth] = useState(null); // which sign-in screen is open
  const [tab, setTabState] = useState(tabFromHash);
  useEffect(() => {
    const onHash = () => setTabState(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // signing in or out swaps the whole wardrobe, so start each view afresh
  const who = session?.sub || "demo";
  useEffect(() => { syncProfile(); }, [who]);
  const setTab = (id) => {
    setTabState(id);
    window.history.replaceState(null, "", id === "outfits" ? "#" : `#${id}`);
  };
  return (
    <>
      <Backdrop />
      <header className="masthead">
        <div className="masthead__inner">
          <p className="wordmark">
            <span className="wordmark__bars" aria-hidden="true"><i /><i /><i /></span>
            Winter Wardrobe
          </p>
          <nav className="tabs" aria-label="Sections">
            {tabsFor(demo).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="tabs__tab"
                aria-current={tab === id ? "page" : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          {session ? <Account email={session.email} />
            : authAvailable && !usingSampleData && (
              <button type="button" className="button masthead__signin" onClick={() => setAuth("signin")}>Sign in</button>
            )}
        </div>
      </header>
      <main className="page">
        {usingSampleData && (
          <p className="notice">Showing sample clothes. Connect the API to use your own wardrobe.</p>
        )}
        {demo && authAvailable && (
          <div className="demo">
            <p>
              {expired && <strong>Your session ended. </strong>}
              You're trying the demo wardrobe. Create a free account to use your own clothes.
            </p>
            <button type="button" className="button button--ghost" onClick={() => setAuth(expired ? "signin" : "signup")}>
              {expired ? "Sign in again" : "Create an account"}
            </button>
          </div>
        )}
        {tab === "outfits" && <OutfitsView key={who} />}
        {tab === "mix" && <MixView key={who} />}
        {tab === "try" && <TryOnView key={who} demo={demo} onSignIn={() => setAuth("signin")} />}
        {tab === "wardrobe" && <WardrobeView key={who} demo={demo} />}
      </main>
      <footer className="footer">
        Built on AWS: S3, Rekognition, Lambda, DynamoDB, API Gateway{authAvailable ? ", Cognito" : ""} and Amplify.
      </footer>
      {auth && <AuthDialog start={auth} onClose={() => setAuth(null)} />}
    </>
  );
}
