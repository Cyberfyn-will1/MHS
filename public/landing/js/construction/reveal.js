import { svgEl } from "./overlay.js";
/* ------------------------------------------------------------------
 * RevealEngine — draws the real interface into existence.
 *
 * Registered elements are invisible until a cursor reaches them. While
 * a cursor traces an element's real geometry, a <mask> is updated with
 * the traced path (strokes are supported inside masks), so the actual
 * DOM element — with its real text, images and children — becomes
 * visible exactly where the cursor has drawn it. Nothing is shown in
 * advance and no clone or screenshot is involved.
 *
 * Coordinates are element-local (verified in Chromium/Firefox), so the
 * same path data produced by the geometry tracer drives the mask.
 * ------------------------------------------------------------------ */
let seq = 0;
export class Reveal {
    constructor(el, overlay) {
        this.done = false;
        this.el = el;
        this.id = `mhs-reveal-${++seq}`;
        this.host = svgEl("g", { style: "display:none" }, overlay.svg);
        this.mask = svgEl("mask", {
            id: this.id,
            maskContentUnits: "userSpaceOnUse",
            maskUnits: "objectBoundingBox",
            style: "position:absolute;width:0;height:0;overflow:visible",
        }, this.host);
    }
    /** Make the element participate in the reveal (mask hides everything not yet drawn). */
    start() {
        if (this.el.style.opacity !== "1")
            this.el.style.opacity = "1";
        this.setMask();
    }
    setMask() {
        this.el.style.mask = `url(#${this.id})`;
        this.el.style.webkitMask = `url(#${this.id})`;
    }
    /** Replace the revealed region. */
    set(pieces) {
        this.mask.replaceChildren();
        for (const p of pieces) {
            if (p.fill)
                svgEl("path", { d: p.d, fill: "#fff" }, this.mask);
            else
                svgEl("path", {
                    d: p.d,
                    fill: "none",
                    stroke: "#fff",
                    "stroke-width": p.w ?? 12,
                    "stroke-linecap": "round",
                    "stroke-linejoin": "round",
                }, this.mask);
        }
    }
    /** Reveal the traced band (element appears as the cursor draws it). */
    band(d, width) {
        this.set([{ d, w: width }]);
    }
    /** Reveal the whole shape (used when an outline closes). */
    fill(d) {
        this.set([{ d, fill: true }]);
    }
    /** Finish: remove the mask, restore the element and flash it into place. */
    end(flashColor) {
        if (this.done)
            return;
        this.done = true;
        this.el.style.mask = "";
        this.el.style.webkitMask = "";
        this.el.style.opacity = "";
        this.el.classList.remove("mhs-unbuilt");
        this.el.classList.add("mhs-materialize");
        setTimeout(() => this.el.classList.remove("mhs-materialize"), 700);
        this.mask.replaceChildren();
        this.host.remove();
        void flashColor;
    }
    destroy() {
        if (!this.done) {
            this.el.style.mask = "";
            this.el.style.webkitMask = "";
            this.el.style.opacity = "";
            this.el.classList.remove("mhs-unbuilt");
        }
        this.host.remove();
    }
}
export class RevealEngine {
    /** Element-local masks + progressive reveal. */
    constructor(overlay) {
        this.overlay = overlay;
    }
    create(el) {
        return new Reveal(el, this.overlay);
    }
}
