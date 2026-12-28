// The figure wearing an outfit: a 3D avatar you can turn, or the drawn figure
// where 3D isn't available. Takes the same props as Figure.
import { useEffect, useMemo, useRef, useState } from "react";
import { categoryName } from "../labels.js";
import Figure, { SKIN_TONES } from "./Figure.jsx";

const NONE = new Set();

export default function AvatarStage({ items, shape, hidden = NONE, animateKey }) {
  const host = useRef(null);
  const avatar = useRef(null);
  const latest = useRef(null);
  const [state, setState] = useState("loading"); // loading, ready, drawn

  const worn = useMemo(() => items.filter((i) => !hidden.has(i.itemId)), [items, hidden]);
  const key = JSON.stringify([shape, worn.map((i) => [i.itemId, i.category, i.fit, i.pattern, i.material, i.colors?.[0]?.hex, i.drape, i.fitMap])]);
  latest.current = {
    items: worn, shape,
    skin: SKIN_TONES[shape.skin] || SKIN_TONES[2],
    hair: shape.body === "feminine" ? "hair-long" : "hair-short",
  };

  useEffect(() => {
    let gone = false;
    import("../avatar3d.js").then(({ Avatar, webglAvailable }) => {
      if (gone) return;
      if (!webglAvailable()) { setState("drawn"); return; }
      avatar.current = new Avatar(host.current, {
        onReady: () => setState("ready"),
        onError: (e) => { console.warn("3D avatar unavailable:", e); setState("drawn"); },
      });
      avatar.current.build(latest.current);
    }).catch((e) => { console.warn("3D avatar unavailable:", e); if (!gone) setState("drawn"); });
    return () => { gone = true; avatar.current?.destroy(); avatar.current = null; };
  }, []);

  useEffect(() => { avatar.current?.build(latest.current); }, [key]);
  useEffect(() => { if (state === "drawn") { avatar.current?.destroy(); avatar.current = null; } }, [state]);

  if (state === "drawn") return <Figure items={items} shape={shape} hidden={hidden} animateKey={animateKey} />;

  const onKey = (e) => {
    const step = { ArrowLeft: -0.35, ArrowRight: 0.35 }[e.key];
    if (step) avatar.current?.turn(step);
    else if (e.key === "+" || e.key === "=") avatar.current?.setZoom(avatar.current.zoom * 1.2);
    else if (e.key === "-") avatar.current?.setZoom(avatar.current.zoom / 1.2);
    else if (e.key === "Home") avatar.current?.face(0);
    else return;
    e.preventDefault();
  };
  const wearing = worn.map((i) => categoryName(i.category).toLowerCase()).join(", ") || "nothing yet";
  return (
    <div className="avatar">
      <div ref={host} className={`avatar__view ${state === "ready" ? "is-ready" : ""}`} tabIndex={0} role="img"
        aria-label={`3D figure wearing ${wearing}. Use the left and right arrow keys to turn it.`} onKeyDown={onKey} />
      {state === "loading" && <p className="avatar__loading">Loading your figure…</p>}
      <div className="avatar__bar" role="group" aria-label="Turn the figure">
        <button type="button" onClick={() => avatar.current?.face(0)}>Front</button>
        <button type="button" onClick={() => avatar.current?.face(-Math.PI / 2)}>Side</button>
        <button type="button" onClick={() => avatar.current?.face(Math.PI)}>Back</button>
        <span className="avatar__hint">Drag to turn, pinch to zoom</span>
      </div>
    </div>
  );
}
