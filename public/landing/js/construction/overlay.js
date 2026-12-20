/* ------------------------------------------------------------------
 * OverlayLayer — fixed, pointer-transparent rendering surfaces.
 *   svg    : blueprint grids, traces, guides, selection, cursors
 *   html   : live component clones during transport
 *   canvas : particles
 * Nothing here ever intercepts DOM interaction (pointer-events: none).
 * ------------------------------------------------------------------ */
const NS = "http://www.w3.org/2000/svg";
export function svgEl(tag, attrs = {}, parent) {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs)
        el.setAttribute(k, String(attrs[k]));
    if (parent)
        parent.appendChild(el);
    return el;
}
export function setAttrs(el, attrs) {
    for (const k in attrs)
        el.setAttribute(k, String(attrs[k]));
}
export class Overlay {
    constructor() {
        this.root = document.createElement("div");
        this.root.id = "mhs-overlay";
        this.root.setAttribute("aria-hidden", "true");
        this.root.className = "mhs-overlay";
        this.svg = svgEl("svg", { class: "mhs-overlay-svg", width: "100%", height: "100%" });
        this.defs = svgEl("defs", {}, this.svg);
        // Blueprint grid pattern
        const pat = svgEl("pattern", { id: "mhs-grid", width: 12, height: 12, patternUnits: "userSpaceOnUse" }, this.defs);
        svgEl("path", { d: "M12 0H0V12", fill: "none", stroke: "currentColor", "stroke-width": 0.5, opacity: 0.45 }, pat);
        const pat2 = svgEl("pattern", { id: "mhs-grid-major", width: 60, height: 60, patternUnits: "userSpaceOnUse" }, this.defs);
        svgEl("rect", { width: 60, height: 60, fill: "url(#mhs-grid)" }, pat2);
        svgEl("path", { d: "M60 0H0V60", fill: "none", stroke: "currentColor", "stroke-width": 0.8, opacity: 0.7 }, pat2);
        // Soft glow filter (used sparingly)
        const f = svgEl("filter", { id: "mhs-glow", x: "-30%", y: "-30%", width: "160%", height: "160%" }, this.defs);
        svgEl("feGaussianBlur", { stdDeviation: 2.2, result: "b" }, f);
        const merge = svgEl("feMerge", {}, f);
        svgEl("feMergeNode", { in: "b" }, merge);
        svgEl("feMergeNode", { in: "SourceGraphic" }, merge);
        // Energy pulse gradient
        const lg = svgEl("linearGradient", { id: "mhs-energy", x1: 0, y1: 0, x2: 1, y2: 0 }, this.defs);
        svgEl("stop", { offset: 0, "stop-color": "#fff", "stop-opacity": 0 }, lg);
        svgEl("stop", { offset: 0.7, "stop-color": "#fff", "stop-opacity": 0.9 }, lg);
        svgEl("stop", { offset: 1, "stop-color": "#fff", "stop-opacity": 0 }, lg);
        this.gBlueprint = svgEl("g", { class: "mhs-l-blueprint" }, this.svg);
        this.gTraces = svgEl("g", { class: "mhs-l-traces" }, this.svg);
        this.gGuides = svgEl("g", { class: "mhs-l-guides" }, this.svg);
        this.gSelection = svgEl("g", { class: "mhs-l-selection" }, this.svg);
        this.gCursors = svgEl("g", { class: "mhs-l-cursors" }, this.svg);
        this.html = document.createElement("div");
        this.html.className = "mhs-overlay-html";
        this.canvas = document.createElement("canvas");
        this.canvas.className = "mhs-overlay-canvas";
        this.root.append(this.html, this.canvas, this.svg);
        document.body.appendChild(this.root);
    }
    /** Fade an SVG node out and remove it. */
    fadeRemove(el, ms = 500) {
        if (!el)
            return;
        el.style.transition = `opacity ${ms}ms ease`;
        requestAnimationFrame(() => {
            el.style.opacity = "0";
        });
        setTimeout(() => el.remove(), ms + 40);
    }
    destroy() {
        this.root.remove();
    }
}
