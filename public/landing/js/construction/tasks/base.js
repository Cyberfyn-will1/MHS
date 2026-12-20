import { pointAt, toSvgPath, clamp } from "../geometry.js";
import { svgEl, setAttrs } from "../overlay.js";
export class Task {
    constructor(cursor, entry) {
        this.cursor = cursor;
        this.entry = entry;
        /** Scheduling weight — expensive work (component transport) counts more. */
        this.cost = 1;
        this.done = false;
        this.started = false;
        this.idle = false;
        /** True when the element has scrolled out of sight — the task freezes (never restarts). */
        this.paused = false;
        this.nodes = [];
        this.timers = [];
    }
    /** Element left the viewport / page changed — conclude promptly without fanfare. */
    fastFinish(ctx) {
        this.finish(ctx, false);
    }
    cancel(ctx) {
        this.finish(ctx, false);
    }
    finish(ctx, celebrate = true) {
        if (this.done)
            return;
        this.done = true;
        this.cursor.busy = false;
        this.cursor.setProgress(null);
        this.cursor.setStatus("");
        if (this.entry)
            ctx.markDone(this.entry);
        for (const t of this.timers)
            clearTimeout(t);
        this.timers = [];
        const fade = celebrate ? 700 : 220;
        for (const n of this.nodes)
            ctx.overlay.fadeRemove(n, fade);
        this.nodes = [];
    }
    /** Re-attach to another worker (used when a frozen task resumes). */
    setCursor(c) {
        this.cursor = c;
    }
    /** Called when the element leaves the viewport: freeze, but free the worker. */
    freeze() {
        if (this.paused)
            return;
        this.paused = true;
        this.cursor.busy = false;
        this.cursor.stop();
        this.cursor.setProgress(null);
    }
    /** Called when the element comes back into view. */
    thaw(cursor) {
        this.paused = false;
        this.cursor = cursor;
        this.cursor.busy = true;
    }
    later(fn, ms) {
        this.timers.push(window.setTimeout(fn, ms));
    }
    own(n) {
        this.nodes.push(n);
        return n;
    }
    disown(n) {
        const i = this.nodes.indexOf(n);
        if (i >= 0)
            this.nodes.splice(i, 1);
    }
}
/* ---------- pacing: CONSTANT speed, never driven by scroll velocity ---------- */
/**
 * Progress added this frame. The construction rate is CONSTANT (px/s of real
 * geometry per second) — scrolling never speeds the workers up or slows them
 * down. The only scroll coupling is a small compensation so a trace keeps pace
 * with content sliding underneath the cursor, capped well below 2x.
 */
export function advance(ctx, dt, pxPerSec, scrollGain = 0.25) {
    const d = pxPerSec * dt;
    const scrolled = Math.abs(ctx.scroll.frameDelta);
    return scrolled > 0 ? d + Math.min(scrolled * scrollGain, d * 0.8) : d;
}
/** Detailed work (rulers, inner contours, extra sparks) when the visitor is idle or scrolling slowly. */
export function detailed(ctx) {
    return ctx.scroll.tempo < 0.4 && ctx.perf.tier !== "low";
}
/** Travel speed — constant; a long queue only means more cursors, not faster cursors. */
export function travelSpeed(ctx) {
    return ctx.config.speeds.travel * (ctx.perf.tier === "low" ? 1.25 : 1);
}
/** True when the task's element is at least partly on screen (tasks freeze otherwise). */
export function onScreen(ctx, el, margin = 40) {
    if (!el)
        return false;
    return ctx.geo.inViewport(ctx.geo.box(el), margin);
}
/* ---------- geometry/group helpers ---------- */
export class Group {
    constructor(parent, cls = "") {
        this.lastKey = "";
        this.g = svgEl("g", { class: cls }, parent);
    }
    sync(box) {
        const key = `${box.left.toFixed(1)},${box.top.toFixed(1)}`;
        if (key !== this.lastKey) {
            this.lastKey = key;
            this.g.setAttribute("transform", `translate(${box.left.toFixed(1)} ${box.top.toFixed(1)})`);
        }
    }
}
/** Two-layer stroke (soft halo + bright core) that reads as a glowing trace without filters. */
export function tracePair(parent, color, width = 1.8) {
    const halo = svgEl("path", { fill: "none", stroke: color, "stroke-width": width * 4, "stroke-opacity": 0.22, "stroke-linecap": "round", "stroke-linejoin": "round" }, parent);
    const core = svgEl("path", { fill: "none", stroke: color, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" }, parent);
    return {
        halo,
        core,
        set(d) {
            halo.setAttribute("d", d);
            core.setAttribute("d", d);
        },
    };
}
export function cornerBracket(parent, x, y, dirX, dirY, size, color) {
    const d = `M${x + dirX * size} ${y}L${x} ${y}L${x} ${y + dirY * size}`;
    const p = svgEl("path", { d, fill: "none", stroke: color, "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0 }, parent);
    p.animate([{ opacity: 0, transform: `translate(${-dirX * 4}px, ${-dirY * 4}px)` }, { opacity: 1, transform: "translate(0,0)" }], {
        duration: 220,
        fill: "forwards",
        easing: "ease-out",
    });
    return p;
}
/** Animated measurement ruler (dimension line with ticks + label). Local coords. */
export function ruler(parent, a, b, label, color, offsetSide) {
    const g = svgEl("g", { class: "mhs-ruler", opacity: 0 }, parent);
    const ax = a.x + offsetSide.x;
    const ay = a.y + offsetSide.y;
    const bx = b.x + offsetSide.x;
    const by = b.y + offsetSide.y;
    const horizontal = Math.abs(bx - ax) > Math.abs(by - ay);
    const t = 4;
    if (horizontal)
        svgEl("path", { d: `M${ax} ${ay - t}V${ay + t}M${bx} ${by - t}V${by + t}`, stroke: color, "stroke-width": 1 }, g);
    else
        svgEl("path", { d: `M${ax - t} ${ay}H${ax + t}M${bx - t} ${by}H${bx + t}`, stroke: color, "stroke-width": 1 }, g);
    const line = svgEl("line", { x1: ax, y1: ay, x2: ax, y2: ay, stroke: color, "stroke-width": 1, "stroke-dasharray": "3 3" }, g);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const tw = label.length * 6.2 + 10;
    const bg = svgEl("rect", { x: mx - tw / 2, y: horizontal ? my - 16 : my - 8, width: tw, height: 14, rx: 3, fill: "rgba(15,23,42,.72)", stroke: color, "stroke-opacity": 0.6, "stroke-width": 0.6 }, g);
    const tx = svgEl("text", { x: mx, y: horizontal ? my - 5.5 : my + 2.5, "text-anchor": "middle", class: "mhs-ruler-text", fill: color }, g);
    tx.textContent = label;
    if (!horizontal) {
        bg.setAttribute("x", String(mx + 6));
        tx.setAttribute("x", String(mx + 6 + tw / 2));
    }
    g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, fill: "forwards" });
    line.animate([{ x2: ax, y2: ay }, { x2: bx, y2: by }], { duration: 420, fill: "forwards", easing: "ease-out" });
    return g;
}
/** Small check badge at the top-right corner of a built element. */
export function completionBadge(ctx, box, color) {
    const g = svgEl("g", { transform: `translate(${box.right - 6} ${box.top + 6})`, opacity: 0, class: "mhs-badge" }, ctx.overlay.gGuides);
    svgEl("circle", { r: 8, fill: color }, g);
    svgEl("path", { d: "M-3.5 0.2L-1 2.8L3.6 -2.6", fill: "none", stroke: "#0f172a", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
    g.animate([
        { opacity: 0, transform: `translate(${box.right - 6}px, ${box.top + 6}px) scale(.4)` },
        { opacity: 1, transform: `translate(${box.right - 6}px, ${box.top + 6}px) scale(1.15)`, offset: 0.5 },
        { opacity: 1, transform: `translate(${box.right - 6}px, ${box.top + 6}px) scale(1)` },
    ], { duration: 380, easing: "ease-out", fill: "forwards" });
    setTimeout(() => ctx.overlay.fadeRemove(g, 400), 1100);
}
/** Energy pulse travelling once around a closed local path. */
export function energyPulse(parent, d, length, color, duration = 900) {
    const seg = Math.max(30, Math.min(140, length * 0.18));
    const p = svgEl("path", { d, fill: "none", stroke: color, "stroke-width": 2.6, "stroke-linecap": "round", "stroke-dasharray": `${seg} ${length + seg}`, "stroke-dashoffset": seg, opacity: 0.95 }, parent);
    const halo = svgEl("path", { d, fill: "none", stroke: "#fff", "stroke-width": 1, "stroke-linecap": "round", "stroke-dasharray": `${seg * 0.4} ${length + seg}`, "stroke-dashoffset": seg * 0.4, opacity: 0.9 }, parent);
    const anim = { duration, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" };
    p.animate([{ strokeDashoffset: seg }, { strokeDashoffset: -(length) }], anim);
    halo.animate([{ strokeDashoffset: seg * 0.4 }, { strokeDashoffset: -(length + seg * 0.6) }], anim);
    setTimeout(() => {
        p.remove();
        halo.remove();
    }, duration + 60);
}
/** Light sweep across a box (clipped), used for buttons/nav/images. */
export function lightSweep(ctx, group, w, h, pathD, color) {
    const id = "mhs-clip-" + Math.random().toString(36).slice(2, 8);
    const clip = svgEl("clipPath", { id }, ctx.overlay.defs);
    svgEl("path", { d: pathD }, clip);
    const band = svgEl("rect", { x: -w * 0.3, y: -h, width: w * 0.28, height: h * 3, fill: color, opacity: 0.35, transform: "skewX(-20)", "clip-path": `url(#${id})` }, group);
    band.animate([{ transform: `translateX(${-w * 0.4}px) skewX(-20deg)` }, { transform: `translateX(${w * 1.4}px) skewX(-20deg)` }], {
        duration: 520,
        easing: "ease-in-out",
    }).onfinish = () => {
        band.remove();
        clip.remove();
    };
}
export function viewportPoint(box, local) {
    return { x: box.left + local.x, y: box.top + local.y };
}
export { pointAt, toSvgPath, clamp, setAttrs, svgEl };
