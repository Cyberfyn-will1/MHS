/* HoloCube — interactive 3D navigation cube (vanilla JS port of HoloCube.tsx)
 * CSS 3D cube · drag/long-press to rotate · momentum · two deliberate taps (or Enter) to open a face.
 * Usage: const cube = mountCube({ faces, placement, size, reducedMotion, onNavigate }); cube.destroy();
 */
import { getConstructionSystem } from "./construction/index.js";

const FACE_ORDER = ["front", "right", "back", "left", "top", "bottom"];
const FACE_TRANSFORM = {
  front: "rotateY(0deg)", right: "rotateY(90deg)", back: "rotateY(180deg)",
  left: "rotateY(-90deg)", top: "rotateX(90deg)", bottom: "rotateX(-90deg)",
};
const NORMALS = {
  front: [0, 0, 1], right: [1, 0, 0], back: [0, 0, -1],
  left: [-1, 0, 0], top: [0, -1, 0], bottom: [0, 1, 0],
};
const ACCENTS = ["#22d3ee", "#a855f7", "#60a5fa", "#34d399", "#fbbf24"];

const rad = (d) => (d * Math.PI) / 180;
const norm = (a) => ((a % 360) + 360) % 360;
const angDiff = (a, b) => { const d = norm(a - b); return d > 180 ? d - 360 : d; };

function facingZ([x, y, z], rx, ry) {
  const z1 = -x * Math.sin(rad(ry)) + z * Math.cos(rad(ry));
  return y * Math.sin(rad(rx)) + z1 * Math.cos(rad(rx));
}
function frontFace(rx, ry) {
  let best = "front", bz = -Infinity;
  for (const f of FACE_ORDER) {
    const z = facingZ(NORMALS[f], rx, ry);
    if (z > bz) { bz = z; best = f; }
  }
  return best;
}
function anglesFor(face, rx, ry) {
  let best = [rx, ry], bd = Infinity;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const tx = i * 90, ty = j * 90;
    if (facingZ(NORMALS[face], tx, ty) < 0.99) continue;
    const d = Math.abs(angDiff(tx, rx)) + Math.abs(angDiff(ty, ry));
    if (d < bd) { bd = d; best = [rx + angDiff(tx, rx), ry + angDiff(ty, ry)]; }
  }
  return best;
}

function circuitSVG(seed) {
  const r = (i) => { const x = Math.sin(seed * 97 + i * 13.7) * 10000; return x - Math.floor(x); };
  const paths = [];
  for (let i = 0; i < 5; i++) {
    const x0 = 6 + r(i) * 50, y0 = 6 + r(i + 20) * 50;
    const x1 = x0 + (r(i + 40) > 0.5 ? 1 : -1) * (8 + r(i + 60) * 20);
    const y1 = y0 + (r(i + 80) > 0.5 ? 1 : -1) * (8 + r(i + 100) * 20);
    paths.push({ d: `M${x0} ${y0}H${x1}V${y1}`, x0, y0 });
  }
  return `<svg class="circuit" viewBox="0 0 64 64" aria-hidden="true">
    <defs><pattern id="cg${seed}" width="8" height="8" patternUnits="userSpaceOnUse">
      <path d="M8 0H0V8" fill="none" stroke="currentColor" stroke-width="0.3" opacity="0.5"/></pattern></defs>
    <rect width="64" height="64" fill="url(#cg${seed})"/>
    ${paths.map((p) => `<g><path d="${p.d}" fill="none" stroke="currentColor" stroke-width="0.8" opacity="0.7"/>
      <path d="${p.d}" class="pulse" fill="none" stroke="#fff" stroke-width="0.9"/></g>`).join("")}
    ${paths.map((p) => `<circle cx="${p.x0}" cy="${p.y0}" r="1.3" fill="currentColor"/>`).join("")}
  </svg>`;
}

export function mountCube({ faces, placement, size: baseSize, reducedMotion, onNavigate }) {
  const small = matchMedia("(max-width: 640px)").matches;
  const size = placement === "top-right" ? (small ? 46 : 50) : small ? Math.min(baseSize, 56) : baseSize;
  const faceMap = new Map(FACE_ORDER.map((f, i) => [f, faces[i % faces.length]]));

  // One cube per page: drop an older mount before drawing a new one.
  document.querySelectorAll("#mhs-cube").forEach((old) => old.remove());

  const root = document.createElement("div");
  root.id = "mhs-cube";
  root.className = `mhs-cube-root ${placement}`;
  root.style.setProperty("--size", `${size}px`);
  root.setAttribute("role", "button");
  root.tabIndex = 0;
  root.innerHTML = `
    <div class="mhs-cube-tip" aria-live="polite"></div>
    <div class="mhs-cube-scene">
      <div class="mhs-cube-shadow"></div>
      <div class="mhs-cube-dots" aria-hidden="true">
        ${ACCENTS.map((c, i) => `<span class="mhs-cube-dot" style="--d:${5 + i * 1.7}s;--o:${-i * 1.3}s;--c:${c}"></span>`).join("")}
      </div>
      <div class="mhs-cube"><div class="mhs-cube-body">
        <div class="mhs-core"><div class="mhs-core-glow"></div>
          <div class="mhs-core-ring r1"></div><div class="mhs-core-ring r2"></div><div class="mhs-core-ring r3"></div></div>
        <div class="mhs-inner">${FACE_ORDER.map((f) => `<div class="mhs-inner-face" style="transform:${FACE_TRANSFORM[f]} translateZ(calc(var(--size) * 0.18))"></div>`).join("")}</div>
        ${FACE_ORDER.map((f, i) => {
          const c = faceMap.get(f);
          return `<div class="mhs-face${c.locked ? " is-locked" : ""}" data-face="${f}" data-route="${c.route}"${c.locked ? ' data-locked="true"' : ""} style="--accent:${c.accent};transform:${FACE_TRANSFORM[f]} translateZ(calc(var(--size) / 2))">
            ${circuitSVG(i + 1)}<span class="icon" aria-hidden="true">${c.icon}</span>
            <span class="label">${c.label.length > 9 ? c.label.slice(0, 5) : c.label}</span>
            ${c.locked ? '<span class="lock" aria-hidden="true">🔒</span>' : ""}</div>`;
        }).join("")}
      </div></div>
    </div>`;
  document.body.appendChild(root);

  const cubeEl = root.querySelector(".mhs-cube");
  const tipEl = root.querySelector(".mhs-cube-tip");
  const faceEls = Object.fromEntries([...root.querySelectorAll(".mhs-face")].map((el) => [el.dataset.face, el]));
  let portalEl = null, front = "front", raf = 0, last = performance.now(), lastFront = "front";
  const timers = [];

  const s = {
    rx: -22, ry: 34, vx: 0, vy: 0, mode: "auto",
    settleFrom: [0, 0], settleTo: [0, 0], settleT: 0, holdUntil: 0,
    armed: null, armedUntil: 0,
    pointer: { id: -1, x: 0, y: 0, t: 0, sx: 0, sy: 0, moved: false },
    pressTimer: 0, pendingTap: false,
  };

  function setTip(tip) {
    root.classList.toggle("tip", !!tip);
    tipEl.innerHTML = tip ? `${tip.label}<small>${tip.sub}</small>` : "";
  }
  function setFront(f) {
    front = f;
    for (const k of FACE_ORDER) faceEls[k].classList.toggle("front-face", k === f);
    const faceCfg = faceMap.get(f);
    root.setAttribute("aria-label", `Navigation cube. Front face: ${faceCfg.label}${faceCfg.locked ? " (sign in required)" : ""}. Long-press and drag to rotate, press Enter to open.`);
  }
  setFront("front");

  function settleTo(target, then = "hold") {
    s.settleFrom = [s.rx, s.ry]; s.settleTo = target; s.settleT = 0; s.mode = "settle";
    s.holdUntil = performance.now() + (then === "hold" ? 7000 : 1e9);
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    switch (s.mode) {
      case "auto":
        if (!reducedMotion) { s.ry += 16 * dt; s.rx = -22 + Math.sin(now / 2600) * 8; }
        break;
      case "momentum": {
        s.rx += s.vx * dt; s.ry += s.vy * dt;
        const k = Math.exp(-dt * 3.2); s.vx *= k; s.vy *= k;
        if (Math.abs(s.vx) < 25 && Math.abs(s.vy) < 25) settleTo([Math.round(s.rx / 90) * 90, Math.round(s.ry / 90) * 90]);
        break;
      }
      case "settle": {
        s.settleT = Math.min(1, s.settleT + dt / 0.5);
        const e = 1 - Math.pow(1 - s.settleT, 3);
        s.rx = s.settleFrom[0] + (s.settleTo[0] - s.settleFrom[0]) * e;
        s.ry = s.settleFrom[1] + (s.settleTo[1] - s.settleFrom[1]) * e;
        if (s.settleT >= 1) {
          s.rx = s.settleTo[0]; s.ry = s.settleTo[1];
          s.mode = s.holdUntil > 1e8 ? "open" : "hold";
          if (s.mode === "hold") {
            const f = frontFace(s.rx, s.ry);
            s.armed = f; s.armedUntil = now + 3500;
            const armedFace = faceMap.get(f);
            setTip({
              label: armedFace.label,
              sub: armedFace.locked ? "Sign in required — tap to continue" : "Tap again or press Enter to open",
            });
          }
        }
        break;
      }
      case "hold":
        if (now > s.holdUntil) s.mode = "auto";
        if (s.armed && now > s.armedUntil) { s.armed = null; setTip(null); }
        break;
      case "open": s.ry += 40 * dt; break;
    }
    cubeEl.style.transform = `rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg)`;
    const f = frontFace(s.rx, s.ry);
    if (f !== lastFront) { lastFront = f; setFront(f); }
  }
  raf = requestAnimationFrame(loop);

  function open(face) {
    if (s.mode === "open") return;
    const cfg = faceMap.get(face);
    s.armed = null; setTip(null);
    root.classList.add("open"); faceEls[face].classList.add("opening");
    const [tx, ty] = anglesFor(face, s.rx, s.ry);
    settleTo([tx, ty], "open");
    const r = root.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    getConstructionSystem()?.burstAt(cx, cy, cfg.accent, 1.6);
    timers.push(setTimeout(() => {
      portalEl = document.createElement("div");
      portalEl.className = "mhs-portal";
      portalEl.setAttribute("aria-hidden", "true");
      portalEl.style.cssText = `--x:${cx}px;--y:${cy}px;--accent:${cfg.accent}`;
      document.body.appendChild(portalEl);
      getConstructionSystem()?.burstAt(cx, cy, "#ffffff", 1.2);
    }, 380));
    // Locked faces belong to signed-in areas: send the visitor to sign in and
    // come back to the page they asked for.
    const destination = cfg.locked
      ? "/login?next=" + encodeURIComponent(cfg.route)
      : cfg.route;
    timers.push(setTimeout(() => onNavigate(destination), 760));
    timers.push(setTimeout(() => { // only reached if navigation is blocked/same-page
      portalEl?.remove(); portalEl = null;
      root.classList.remove("open"); faceEls[face].classList.remove("opening");
      s.mode = "auto";
    }, 1400));
  }

  function arm() {
    const [tx, ty] = anglesFor(frontFace(s.rx, s.ry), s.rx, s.ry);
    settleTo([tx, ty]);
  }

  root.addEventListener("pointerdown", (e) => {
    if (s.mode === "open") return;
    root.setPointerCapture(e.pointerId);
    s.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), sx: e.clientX, sy: e.clientY, moved: false };
    s.pendingTap = true;
    clearTimeout(s.pressTimer);
    s.pressTimer = setTimeout(() => {
      s.mode = "grab"; s.vx = s.vy = 0;
      root.classList.add("grabbed");
      setTip({ label: "Rotate", sub: "Drag in any direction · release to settle" });
      navigator.vibrate?.(8);
    }, 320);
  });

  root.addEventListener("pointermove", (e) => {
    if (s.pointer.id !== e.pointerId) return;
    const dx = e.clientX - s.pointer.x, dy = e.clientY - s.pointer.y;
    const now = performance.now();
    const dt = Math.max(1, now - s.pointer.t) / 1000;
    const total = Math.hypot(e.clientX - s.pointer.sx, e.clientY - s.pointer.sy);
    if (s.mode !== "grab" && total > 7 && e.pointerType === "mouse") {
      clearTimeout(s.pressTimer); s.mode = "grab";
      root.classList.add("grabbed");
      setTip({ label: "Rotate", sub: "Release to settle" });
    }
    if (total > 10) s.pointer.moved = true;
    if (s.mode === "grab") {
      s.ry += dx * 0.55; s.rx -= dy * 0.55;
      s.rx = Math.max(-179, Math.min(179, s.rx));
      s.vx = s.vx * 0.5 + ((-dy * 0.55) / dt) * 0.5;
      s.vy = s.vy * 0.5 + ((dx * 0.55) / dt) * 0.5;
      Object.assign(s.pointer, { x: e.clientX, y: e.clientY, t: now });
    }
  });

  root.addEventListener("pointerup", (e) => {
    if (s.pointer.id !== e.pointerId) return;
    clearTimeout(s.pressTimer); s.pointer.id = -1;
    if (s.mode === "grab") {
      root.classList.remove("grabbed");
      if (performance.now() - s.pointer.t > 90) s.vx = s.vy = 0;
      s.vx = Math.max(-700, Math.min(700, s.vx));
      s.vy = Math.max(-700, Math.min(700, s.vy));
      s.mode = "momentum"; setTip(null);
      return;
    }
    if (s.pendingTap && !s.pointer.moved) {
      const f = frontFace(s.rx, s.ry);
      if (s.armed === f && performance.now() < s.armedUntil) open(f); else arm();
    }
    s.pendingTap = false;
  });

  root.addEventListener("pointercancel", () => {
    clearTimeout(s.pressTimer); s.pointer.id = -1;
    if (s.mode === "grab") { root.classList.remove("grabbed"); s.mode = "momentum"; }
  });

  root.addEventListener("keydown", (e) => {
    const step = (dx, dy) => {
      e.preventDefault();
      settleTo([Math.round((s.rx + dx) / 90) * 90, Math.round((s.ry + dy) / 90) * 90]);
      s.holdUntil = performance.now() + 9000;
    };
    if (e.key === "ArrowLeft") step(0, -90);
    else if (e.key === "ArrowRight") step(0, 90);
    else if (e.key === "ArrowUp") step(90, 0);
    else if (e.key === "ArrowDown") step(-90, 0);
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(frontFace(s.rx, s.ry)); }
    else if (e.key === "Escape") { s.armed = null; setTip(null); }
  });
  root.addEventListener("blur", () => { s.armed = null; setTip(null); });
  root.addEventListener("contextmenu", (e) => e.preventDefault());

  return {
    destroy() {
      cancelAnimationFrame(raf); clearTimeout(s.pressTimer); timers.forEach(clearTimeout);
      portalEl?.remove(); root.remove();
    },
  };
}
