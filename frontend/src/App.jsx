import { useState } from "react";
import { usingSampleData } from "./api.js";
import Backdrop from "./components/Backdrop.jsx";
import OutfitsView from "./components/OutfitsView.jsx";
import WardrobeView from "./components/WardrobeView.jsx";
import MixView from "./components/MixView.jsx";

const TABS = [
  ["outfits", "Tonight's outfits"],
  ["mix", "Mix and match"],
  ["wardrobe", "My wardrobe"],
];

export default function App() {
  const [tab, setTabState] = useState(
    ["#wardrobe", "#mix"].includes(window.location.hash) ? window.location.hash.slice(1) : "outfits"
  );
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
            {TABS.map(([id, label]) => (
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
        </div>
      </header>
      <main className="page">
        {usingSampleData && (
          <p className="notice">Showing sample clothes. Connect the API to use your own wardrobe.</p>
        )}
        {tab === "outfits" && <OutfitsView />}
        {tab === "mix" && <MixView />}
        {tab === "wardrobe" && <WardrobeView />}
      </main>
      <footer className="footer">
        Built on AWS: S3, Rekognition, Lambda, DynamoDB, API Gateway and Amplify.
      </footer>
    </>
  );
}
