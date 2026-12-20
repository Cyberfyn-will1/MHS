import { clamp, dist, easeInOutCubic } from "./geometry.js";
import { svgEl, setAttrs } from "./overlay.js";
/* ------------------------------------------------------------------
 * CursorAgent — one independent digital worker.
 *  - unique identity, colour, pointer shape and label
 *  - purposeful travel along a gentle arc with ease-in/out + magnetic
 *    settle near the target
 *  - exact placement while working (tip sits precisely on geometry)
 *  - progress ring, status label and dynamic drop shadow
 * ------------------------------------------------------------------ */
export const ROLE_ICON = {
    architect: "▭",
    typography: "A",
    engineer: "⧉",
    editor: "I",
    effects: "✦",
    navigator: "➤",
};
const POINTER_PATH = {
    architect: "M0 0L0 17.5L4.4 13.6L7.3 20.2L10.2 18.9L7.4 12.5L13 12.3Z",
    engineer: "M0 0L0 17.5L4.4 13.6L7.3 20.2L10.2 18.9L7.4 12.5L13 12.3Z",
    effects: "M0 0L0 17.5L4.4 13.6L7.3 20.2L10.2 18.9L7.4 12.5L13 12.3Z",
    navigator: "M0 0L0 17.5L4.4 13.6L7.3 20.2L10.2 18.9L7.4 12.5L13 12.3Z",
    typography: "M0 0L4 1.6L13.5 12.8L10.8 15.5L-0.4 6Z",
    editor: "M-3.5 0H3.5M0 0V17M-3.5 17H3.5",
};
let uid = 0;
export class CursorAgent {
    constructor(role, color, label, overlay) {
        this.role = role;
        this.color = color;
        this.label = label;
        this.overlay = overlay;
        this.id = ++uid;
        this.pos = { x: -100, y: -100 };
        this.state = "hidden";
        this.opacity = 0;
        this.targetOpacity = 0;
        this.busy = false;
        this.lastActiveAt = 0;
        this.idleSince = 0;
        /** Set by the manager when a task is attached. */
        this.taskLabel = "";
        this.travel = null;
        this.progress = null;
        this.lift = 0; // 0 = touching, 1 = lifted (moving fast)
        this.hoverT = Math.random() * 10;
        this.labelsOn = true;
        this.lastRenderKey = "";
        this.g = svgEl("g", { class: `mhs-cursor mhs-cursor-${role}`, opacity: 0 }, overlay.gCursors);
        this.shadow = svgEl("ellipse", { cx: 6, cy: 11, rx: 7, ry: 9, fill: "rgba(2,6,23,.28)", class: "mhs-cursor-shadow" }, this.g);
        this.ringBg = svgEl("circle", { r: 11, cx: 0, cy: 0, fill: "none", stroke: color, "stroke-opacity": 0.18, "stroke-width": 2, opacity: 0 }, this.g);
        this.ring = svgEl("circle", { r: 11, cx: 0, cy: 0, fill: "none", stroke: color, "stroke-width": 2, "stroke-linecap": "round", opacity: 0, transform: "rotate(-90)" }, this.g);
        this.dot = svgEl("circle", { r: 2.2, cx: 0, cy: 0, fill: color, opacity: 0 }, this.g);
        const isBeam = role === "editor";
        this.pointer = svgEl("path", {
            d: POINTER_PATH[role],
            fill: isBeam ? "none" : color,
            stroke: isBeam ? color : "rgba(2,6,23,.85)",
            "stroke-width": isBeam ? 2.4 : 1.2,
            "stroke-linejoin": "round",
            "stroke-linecap": "round",
            "paint-order": "stroke",
        }, this.g);
        if (isBeam) {
            // dark halo so the red I-beam stays visible on any background
            const halo = svgEl("path", { d: POINTER_PATH[role], fill: "none", stroke: "rgba(2,6,23,.6)", "stroke-width": 4.5, "stroke-linecap": "round" }, this.g);
            this.g.insertBefore(halo, this.pointer);
        }
        this.pill = svgEl("g", { transform: "translate(14,18)" }, this.g);
        this.pillRect = svgEl("rect", { rx: 7, ry: 7, height: 18, width: 70, fill: color, class: "mhs-cursor-pill" }, this.pill);
        this.pillText = svgEl("text", { x: 8, y: 12.5, class: "mhs-cursor-label" }, this.pill);
        this.statusText = svgEl("text", { x: 0, y: 32, class: "mhs-cursor-status", fill: color }, this.pill);
        this.setLabelText(label);
    }
    setLabelText(text) {
        this.pillText.textContent = text;
        const w = Math.max(28, text.length * 6.4 + 16);
        setAttrs(this.pillRect, { width: w });
        const dark = this.role === "navigator" || this.role === "effects";
        this.pillText.setAttribute("fill", dark ? "#0f172a" : "#fff");
    }
    setLabelsVisible(on) {
        this.labelsOn = on;
        this.pill.style.display = on ? "" : "none";
    }
    setStatus(text) {
        if (this.statusText.textContent !== text)
            this.statusText.textContent = text;
    }
    setProgress(p) {
        this.progress = p;
    }
    get moving() {
        return this.travel !== null;
    }
    get visible() {
        return this.state !== "hidden" && this.opacity > 0.02;
    }
    /** Appear near the viewport edge closest to `towards` (or at a point) and fade in. */
    appear(towards) {
        if (this.state !== "hidden" && this.opacity > 0.3)
            return;
        const vw = innerWidth;
        const vh = innerHeight;
        const edges = [
            { x: -30, y: towards.y + (Math.random() - 0.5) * 120 },
            { x: vw + 30, y: towards.y + (Math.random() - 0.5) * 120 },
            { x: towards.x + (Math.random() - 0.5) * 200, y: -30 },
            { x: towards.x + (Math.random() - 0.5) * 200, y: vh + 30 },
        ];
        let best = edges[0];
        let bd = Infinity;
        for (const e of edges) {
            const d = dist(e, towards);
            if (d < bd) {
                bd = d;
                best = e;
            }
        }
        this.pos = { ...best };
        this.state = "arriving";
        this.targetOpacity = 1;
        this.travel = null;
    }
    show() {
        this.targetOpacity = 1;
        if (this.state === "hidden")
            this.state = "idle";
    }
    hide() {
        this.targetOpacity = 0;
        this.state = "leaving";
        this.busy = false;
        this.progress = null;
        this.setStatus("");
    }
    /** Immediate hide (system stopped — no animation frames will follow). */
    forceHide() {
        this.hide();
        this.opacity = 0;
        this.state = "hidden";
        this.travel = null;
        this.render(this.labelsOn);
    }
    /** Travel to a point along a gentle arc. Speed in px/s. */
    moveTo(to, speed = 1500, onArrive) {
        const from = { ...this.pos };
        const d = dist(from, to);
        if (d < 1.5) {
            this.travel = null;
            this.pos = { ...to };
            onArrive?.();
            return;
        }
        const dur = clamp(d / speed + 0.08, 0.16, 1.6);
        const nx = -(to.y - from.y) / d;
        const ny = (to.x - from.x) / d;
        const bend = Math.min(d * 0.16, 90) * (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.8);
        const ctrl = { x: (from.x + to.x) / 2 + nx * bend, y: (from.y + to.y) / 2 + ny * bend };
        this.travel = { from, to, ctrl, t: 0, dur, onArrive };
        if (this.state !== "arriving")
            this.state = "moving";
        this.targetOpacity = 1;
    }
    /** Exact placement while working (tip on geometry). */
    place(x, y) {
        this.travel = null;
        this.pos.x = x;
        this.pos.y = y;
        this.state = "working";
        this.targetOpacity = 1;
        this.lift = Math.max(0, this.lift - 0.2);
    }
    stop() {
        this.travel = null;
    }
    update(dt, now) {
        // opacity easing
        this.opacity += (this.targetOpacity - this.opacity) * Math.min(1, dt * 6);
        if (this.state === "leaving" && this.opacity < 0.02) {
            this.state = "hidden";
            this.opacity = 0;
        }
        this.hoverT += dt;
        if (this.travel) {
            const tr = this.travel;
            tr.t += dt / tr.dur;
            let t = Math.min(1, tr.t);
            // ease with a slight magnetic settle at the end
            const e = easeInOutCubic(t);
            const mt = 1 - e;
            this.pos.x = mt * mt * tr.from.x + 2 * mt * e * tr.ctrl.x + e * e * tr.to.x;
            this.pos.y = mt * mt * tr.from.y + 2 * mt * e * tr.ctrl.y + e * e * tr.to.y;
            this.lift = Math.min(1, this.lift + dt * 4) * (1 - Math.max(0, (t - 0.8) * 5));
            if (t >= 1) {
                this.pos = { ...tr.to };
                this.travel = null;
                this.state = this.busy ? "working" : "idle";
                this.lift = 0;
                tr.onArrive?.();
            }
        }
        else if (this.state === "idle" || this.state === "parked") {
            // subtle, alive hover drift
            this.pos.x += Math.sin(this.hoverT * 1.3) * 0.08;
            this.pos.y += Math.cos(this.hoverT * 0.9) * 0.08;
            this.lift += (0 - this.lift) * dt * 4;
        }
        if (!this.busy && this.state === "working")
            this.state = "idle";
        if (this.busy)
            this.lastActiveAt = now;
    }
    render(labelsOn) {
        if (labelsOn !== this.labelsOn)
            this.setLabelsVisible(labelsOn);
        const key = `${this.pos.x.toFixed(1)},${this.pos.y.toFixed(1)},${this.opacity.toFixed(2)},${this.progress?.toFixed(2)},${this.lift.toFixed(2)}`;
        if (key === this.lastRenderKey)
            return;
        this.lastRenderKey = key;
        const lift = this.lift;
        this.g.setAttribute("transform", `translate(${this.pos.x.toFixed(1)} ${this.pos.y.toFixed(1)})`);
        this.g.setAttribute("opacity", this.opacity.toFixed(2));
        this.g.style.display = this.opacity < 0.01 ? "none" : "";
        // dynamic shadow: farther + softer while lifted
        setAttrs(this.shadow, { cx: 6 + lift * 6, cy: 11 + lift * 9, rx: 7 + lift * 3, ry: 9 + lift * 3, opacity: 0.9 - lift * 0.5 });
        this.pointer.setAttribute("transform", `translate(${-lift * 2} ${-lift * 3})`);
        // keep the label inside the viewport: flip it to the left near the right edge
        const pillW = parseFloat(this.pillRect.getAttribute("width") || "70");
        const flip = this.pos.x + 14 + Math.max(pillW, 110) > innerWidth;
        this.pill.setAttribute("transform", flip ? `translate(${-pillW - 10},18)` : "translate(14,18)");
        this.statusText.setAttribute("text-anchor", flip ? "end" : "start");
        this.statusText.setAttribute("x", flip ? String(pillW) : "0");
        if (this.progress !== null) {
            const c = 2 * Math.PI * 11;
            setAttrs(this.ring, { opacity: 0.95, "stroke-dasharray": `${(c * clamp(this.progress, 0, 1)).toFixed(1)} ${c.toFixed(1)}` });
            this.ringBg.setAttribute("opacity", "1");
            this.dot.setAttribute("opacity", "1");
        }
        else {
            this.ring.setAttribute("opacity", "0");
            this.ringBg.setAttribute("opacity", "0");
            this.dot.setAttribute("opacity", "0");
        }
    }
    destroy() {
        this.g.remove();
    }
    /** Expose overlay for tasks that need per-cursor decorations. */
    get layer() {
        return this.overlay;
    }
}
