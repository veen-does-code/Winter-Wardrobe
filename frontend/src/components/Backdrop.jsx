// A full-screen 3D backdrop: a woven "fabric" of thin warp and weft threads
// that ripples slowly, bends as you scroll and follows the mouse, with snow
// drifting through it. Static when reduced motion is on.
import { useEffect, useRef } from "react";
import * as THREE from "three";

const WARP = 46;      // threads running away from the camera
const WEFT = 46;      // threads running across
const SEG = 90;       // points per thread
const SIZE = 60;      // world units the fabric spans
const FLAKES = 900;

export default function Backdrop() {
  const host = useRef(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      return undefined; // no WebGL: the CSS background stays
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x05070c, 0.034);
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);

    // fabric: every thread is a line strip; positions are rewritten each frame
    const threads = [];
    const mat = new THREE.LineBasicMaterial({ color: 0xc9d8e6, transparent: true, opacity: 0.4 });
    const matStrong = new THREE.LineBasicMaterial({ color: 0xe6f0fa, transparent: true, opacity: 0.7 });
    const makeThread = (dir, i, n) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SEG * 3), 3));
      const line = new THREE.Line(g, i % 6 === 0 ? matStrong : mat);
      line.userData = { dir, t: i / (n - 1) };
      scene.add(line);
      threads.push(line);
    };
    for (let i = 0; i < WARP; i++) makeThread("warp", i, WARP);
    for (let i = 0; i < WEFT; i++) makeThread("weft", i, WEFT);

    // snow
    const snowGeo = new THREE.BufferGeometry();
    const snow = new Float32Array(FLAKES * 3);
    const speed = new Float32Array(FLAKES);
    for (let i = 0; i < FLAKES; i++) {
      snow[i * 3] = (Math.random() - 0.5) * 70;
      snow[i * 3 + 1] = Math.random() * 40 - 6;
      snow[i * 3 + 2] = (Math.random() - 0.5) * 70;
      speed[i] = 0.6 + Math.random() * 1.4;
    }
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snow, 3));
    // soft round flake instead of the default square point
    const dot = document.createElement("canvas");
    dot.width = dot.height = 32;
    const ctx = dot.getContext("2d");
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.6)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    const flakeTex = new THREE.CanvasTexture(dot);
    const flakes = new THREE.Points(snowGeo, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.22, map: flakeTex, transparent: true, opacity: 0.85,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    scene.add(flakes);

    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    let scroll = 0;
    const onMove = (e) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    const onScroll = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scroll = window.scrollY / max;
    };
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", resize);
    resize();
    onScroll();

    // height of the cloth at (u, v) in [0,1]: slow swell + a ripple that
    // travels with time + a fold that deepens as you scroll
    const height = (u, v, time) =>
      Math.sin(u * 5.2 + time * 0.35) * 0.9 +
      Math.cos(v * 4.1 - time * 0.27) * 0.8 +
      Math.sin((u + v) * 9 + time * 0.6) * 0.18 -
      Math.exp(-((u - 0.5) ** 2) * 18) * scroll * 9;

    const update = (time) => {
      for (const line of threads) {
        const pos = line.geometry.attributes.position.array;
        const { dir, t } = line.userData;
        for (let k = 0; k < SEG; k++) {
          const s = k / (SEG - 1);
          const u = dir === "warp" ? t : s;
          const v = dir === "warp" ? s : t;
          pos[k * 3] = (u - 0.5) * SIZE;
          pos[k * 3 + 1] = height(u, v, time) - 4;
          pos[k * 3 + 2] = (v - 0.5) * SIZE;
        }
        line.geometry.attributes.position.needsUpdate = true;
      }
    };

    let raf = 0;
    let last = performance.now();
    let time = 0;
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;
      mouse.x += (mouse.tx - mouse.x) * 0.04;
      mouse.y += (mouse.ty - mouse.y) * 0.04;
      update(time);
      for (let i = 0; i < FLAKES; i++) {
        snow[i * 3 + 1] -= speed[i] * dt * 1.6;
        snow[i * 3] += Math.sin(time + i) * dt * 0.3;
        if (snow[i * 3 + 1] < -8) snow[i * 3 + 1] = 32;
      }
      snowGeo.attributes.position.needsUpdate = true;
      camera.position.set(mouse.x * 3, 7 + scroll * 5 - mouse.y * 1.5, 26 - scroll * 8);
      camera.lookAt(0, -2 - scroll * 4, -6);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    if (reduce) {
      update(0);
      camera.position.set(0, 7, 26);
      camera.lookAt(0, -2, -6);
      renderer.render(scene, camera);
    } else {
      raf = requestAnimationFrame(frame);
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      threads.forEach((l) => l.geometry.dispose());
      snowGeo.dispose();
      flakeTex.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={host} className="backdrop" aria-hidden="true" />;
}
