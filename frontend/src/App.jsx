import { useState } from "react";
import { usingSampleData } from "./api.js";
import OutfitsView from "./components/OutfitsView.jsx";
import WardrobeView from "./components/WardrobeView.jsx";

const TABS = [
  ["outfits", "Tonight's outfits"],
  ["wardrobe", "My wardrobe"],
];

export default function App() {
  const [tab, setTabState] = useState(
    window.location.hash === "#wardrobe" ? "wardrobe" : "outfits"
  );
  const setTab = (id) => {
    setTabState(id);
    window.history.replaceState(null, "", id === "wardrobe" ? "#wardrobe" : "#");
  };
  return (
    <>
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
        {tab === "outfits" && (
          <h1 className="headline">What to wear when it's cold out, from clothes you already own.</h1>
        )}
        {tab === "wardrobe" && <h1 className="headline">Your clothes, sorted by layer.</h1>}
        {usingSampleData && (
          <p className="notice">Showing sample clothes. Connect the API to use your own wardrobe.</p>
        )}
        {tab === "outfits" ? <OutfitsView /> : <WardrobeView />}
      </main>
      <footer className="footer">
        Built on AWS: S3, Rekognition, Lambda, DynamoDB, API Gateway and Amplify.
      </footer>
    </>
  );
}
