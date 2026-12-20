import { borderRadii, buildPath, roundedRectPerimeter, slicePath, rand } from "../geometry.js";
import { svgEl, setAttrs } from "../overlay.js";
import { Task, Group, tracePair, viewportPoint, pointAt, toSvgPath, ruler } from "./base.js";
/* ------------------------------------------------------------------
 * Idle activities — occasional, purposeful, never distracting.
 * All idle tasks are pre-emptible (idle = true).
 * ------------------------------------------------------------------ */
/** Inspect a frame: hover at a corner, show a small measurement, leave. */
export class InspectTask extends Task {
    constructor(cursor, el) {
        super(cursor, null);
        this.el = el;
        this.label = "inspecting";
        this.idle = true;
        this.t = 0;
        this.phase = "go";
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus("inspecting");
        const b = ctx.geo.box(this.el);
        const corner = Math.floor(Math.random() * 4);
        const c = [
            { x: 0, y: 0 },
            { x: b.width, y: 0 },
            { x: b.width, y: b.height },
            { x: 0, y: b.height },
        ][corner];
        this.group = new Group(ctx.overlay.gGuides, "mhs-inspect");
        this.own(this.group.g);
        this.cursor.moveTo(viewportPoint(b, c), ctx.config.speeds.travel * 0.8, () => {
            this.phase = "look";
            const r = borderRadii(this.el, b.width, b.height);
            const col = this.cursor.color;
            const radius = [r.tl, r.tr, r.br, r.bl][corner];
            if (radius > 2) {
                // radius indicator arc + label
                const cx = corner === 0 || corner === 3 ? radius : b.width - radius;
                const cy = corner < 2 ? radius : b.height - radius;
                svgEl("circle", { cx, cy, r: radius, fill: "none", stroke: col, "stroke-width": 1, "stroke-dasharray": "2 3", opacity: 0.8 }, this.group.g);
                svgEl("line", { x1: cx, y1: cy, x2: c.x, y2: c.y, stroke: col, "stroke-width": 1, opacity: 0.6 }, this.group.g);
                const tx = svgEl("text", { x: cx + (corner === 0 || corner === 3 ? 6 : -6), y: cy + 4, class: "mhs-ruler-text", fill: col, "text-anchor": corner === 0 || corner === 3 ? "start" : "end" }, this.group.g);
                tx.textContent = `r ${Math.round(radius)}`;
            }
            else {
                this.own(ruler(this.group.g, { x: 0, y: 0 }, { x: b.width, y: 0 }, `${Math.round(b.width)} × ${Math.round(b.height)}`, col, { x: 0, y: -10 }));
            }
            ctx.particles.ring(this.cursor.pos.x, this.cursor.pos.y, col, 18, 0.5, 1);
        });
    }
    update(dt, ctx) {
        if (!this.el.isConnected)
            return this.finish(ctx, false);
        const b = ctx.geo.box(this.el);
        this.group.sync(b);
        if (this.phase !== "look")
            return;
        this.t += dt;
        const p = this.cursor.pos;
        this.cursor.place(p.x + Math.sin(this.t * 5) * 0.3, p.y + Math.cos(this.t * 4) * 0.3);
        if (this.t > 1.5)
            this.finish(ctx, true);
    }
}
/** Follow an existing border for a short stretch (checking the work). */
export class RetraceTask extends Task {
    constructor(cursor, el) {
        super(cursor, null);
        this.el = el;
        this.label = "checking border";
        this.idle = true;
        this.d = 0;
        this.len = 0;
        this.phase = "go";
        this.w = 0;
        this.h = 0;
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus("checking");
        const b = ctx.geo.box(this.el);
        this.w = b.width;
        this.h = b.height;
        const r = borderRadii(this.el, b.width, b.height);
        const pts = roundedRectPerimeter(b.width, b.height, r, Math.floor(Math.random() * 4));
        this.path = buildPath(pts, true);
        this.len = this.path.length * rand(0.18, 0.35);
        this.group = new Group(ctx.overlay.gTraces, "mhs-trace");
        this.own(this.group.g);
        this.trace = tracePair(this.group.g, this.cursor.color, 1.2);
        this.trace.halo.setAttribute("stroke-opacity", "0.12");
        this.trace.core.setAttribute("stroke-opacity", "0.6");
        this.cursor.moveTo(viewportPoint(b, pts[0]), ctx.config.speeds.travel * 0.8, () => (this.phase = "trace"));
    }
    update(dt, ctx) {
        if (!this.el.isConnected)
            return this.finish(ctx, false);
        const b = ctx.geo.box(this.el);
        if (Math.abs(b.width - this.w) > 1 || Math.abs(b.height - this.h) > 1)
            return this.finish(ctx, false);
        this.group.sync(b);
        if (this.phase !== "trace")
            return;
        this.d += dt * 520;
        const dd = Math.min(this.d, this.len);
        const p = pointAt(this.path, dd);
        this.cursor.place(b.left + p.x, b.top + p.y);
        this.trace.set(toSvgPath(slicePath(this.path, dd)));
        if (this.d >= this.len) {
            ctx.particles.embers(b.left + p.x, b.top + p.y, { count: 2, color: this.cursor.color, speed: 30, life: 0.5 });
            this.finish(ctx, true);
        }
    }
}
/** Check alignment between two elements with a laser guide line. */
export class AlignCheckTask extends Task {
    constructor(cursor, a, b) {
        super(cursor, null);
        this.a = a;
        this.b = b;
        this.label = "checking alignment";
        this.idle = true;
        this.t = 0;
        this.phase = "go";
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus("aligning");
        const ba = ctx.geo.box(this.a);
        this.line = svgEl("line", { stroke: this.cursor.color, "stroke-width": 1, "stroke-dasharray": "4 4", opacity: 0 }, ctx.overlay.gGuides);
        this.own(this.line);
        this.cursor.moveTo({ x: ba.left, y: ba.top }, ctx.config.speeds.travel * 0.9, () => {
            this.phase = "check";
            const bb = ctx.geo.box(this.b);
            this.cursor.moveTo({ x: bb.left, y: bb.top }, 700);
            this.line.animate([{ opacity: 0 }, { opacity: 0.8 }], { duration: 200, fill: "forwards" });
        });
    }
    update(dt, ctx) {
        if (!this.a.isConnected || !this.b.isConnected)
            return this.finish(ctx, false);
        const ba = ctx.geo.box(this.a);
        const bb = ctx.geo.box(this.b);
        const horizontal = Math.abs(ba.top - bb.top) < 2;
        if (horizontal)
            setAttrs(this.line, { x1: Math.min(ba.left, bb.left) - 30, x2: Math.max(ba.right, bb.right) + 30, y1: ba.top, y2: ba.top });
        else
            setAttrs(this.line, { x1: ba.left, x2: ba.left, y1: Math.min(ba.top, bb.top) - 30, y2: Math.max(ba.bottom, bb.bottom) + 30 });
        if (this.phase !== "check")
            return;
        this.t += dt;
        if (this.t > 1.6) {
            ctx.particles.flash(bb.left, bb.top, this.cursor.color, 8, 0.2);
            this.finish(ctx, true);
        }
    }
}
/** Effects specialist hops to a corner and adds a small spark. */
export class SparkTask extends Task {
    constructor(cursor, el) {
        super(cursor, null);
        this.el = el;
        this.label = "sparking";
        this.idle = true;
        this.t = 0;
        this.fired = false;
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus("polishing");
        const b = ctx.geo.box(this.el);
        const corner = [
            { x: b.left, y: b.top },
            { x: b.right, y: b.top },
            { x: b.right, y: b.bottom },
            { x: b.left, y: b.bottom },
        ][Math.floor(Math.random() * 4)];
        this.cursor.moveTo(corner, ctx.config.speeds.travel, () => {
            this.fired = true;
            ctx.particles.sparks(corner.x, corner.y, { count: 6, color: ctx.config.colors.spark, speed: 200, life: 0.4 });
            ctx.particles.flash(corner.x, corner.y, ctx.config.colors.effects, 10, 0.2);
        });
    }
    update(dt, ctx) {
        if (!this.fired)
            return;
        this.t += dt;
        if (this.t > 0.5)
            this.finish(ctx, true);
    }
}
/** Two cursors coordinate briefly (a sync link appears between them). */
export class CoordinateTask extends Task {
    constructor(cursor, other) {
        super(cursor, null);
        this.other = other;
        this.label = "coordinating";
        this.idle = true;
        this.t = 0;
        this.phase = "go";
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus("syncing");
        this.link = svgEl("line", { stroke: this.cursor.color, "stroke-width": 1, "stroke-dasharray": "3 5", opacity: 0 }, ctx.overlay.gGuides);
        this.own(this.link);
        const o = this.other.pos;
        this.cursor.moveTo({ x: o.x - 46, y: o.y + 30 }, ctx.config.speeds.travel * 0.8, () => {
            this.phase = "sync";
            this.link.animate([{ opacity: 0 }, { opacity: 0.8 }], { duration: 200, fill: "forwards" });
            ctx.particles.ring(this.cursor.pos.x, this.cursor.pos.y, this.cursor.color, 16, 0.5, 1);
            ctx.particles.ring(o.x, o.y, this.other.color, 16, 0.5, 1);
        });
    }
    update(dt, ctx) {
        if (!this.other.visible)
            return this.finish(ctx, false);
        setAttrs(this.link, { x1: this.cursor.pos.x, y1: this.cursor.pos.y, x2: this.other.pos.x, y2: this.other.pos.y });
        if (this.phase !== "sync")
            return;
        this.t += dt;
        if (this.t > 1.1)
            this.finish(ctx, true);
    }
}
/* ------------------------------------------------------------------
 * Navigation Coordinator tasks
 * ------------------------------------------------------------------ */
/** Marks a newly reached section with a bracket + label. */
export class SectionMarkerTask extends Task {
    constructor(cursor, el, name) {
        super(cursor, null);
        this.el = el;
        this.name = name;
        this.label = "marking section";
        this.t = 0;
        this.phase = "go";
    }
    /** Marker origin in element-local coords: inset to the content container, above it when possible. */
    origin(ctx) {
        const b = ctx.geo.box(this.el);
        const a = ctx.geo.box(this.anchor);
        const x = a.left - b.left;
        const contentTop = a.top - b.top;
        let y = contentTop - 26; // just above the content block
        if (b.top + y < 76)
            y = Math.max(76 - b.top, contentTop) + 6; // never under the sticky header
        return { x, y };
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus("coordinating");
        // content container = first child narrower than the section (e.g. a max-width wrapper)
        const b = ctx.geo.box(this.el);
        const first = this.el.firstElementChild;
        this.anchor = first && first.getBoundingClientRect().width < b.width - 16 ? first : this.el;
        this.group = new Group(ctx.overlay.gGuides, "mhs-section-mark");
        this.own(this.group.g);
        const o = this.origin(ctx);
        this.cursor.moveTo({ x: b.left + o.x + 2, y: b.top + o.y + 2 }, ctx.config.speeds.travel * 1.1, () => {
            this.phase = "mark";
            const col = ctx.config.colors.navigator;
            const { x, y } = this.origin(ctx);
            const br = svgEl("path", { d: `M${x + 18} ${y}H${x}V${y + 18}`, fill: "none", stroke: col, "stroke-width": 1.8, "stroke-linecap": "round", opacity: 0 }, this.group.g);
            br.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: "forwards" });
            const label = this.name.toUpperCase();
            const w = label.length * 6.6 + 18;
            const pill = svgEl("g", { transform: `translate(${x + 26} ${y - 1})`, opacity: 0 }, this.group.g);
            svgEl("rect", { width: w, height: 18, rx: 4, fill: "rgba(15,23,42,.78)", stroke: col, "stroke-opacity": 0.5, "stroke-width": 0.8 }, pill);
            const t = svgEl("text", { x: 9, y: 12.5, class: "mhs-section-text", fill: "#fff" }, pill);
            t.textContent = `SECTION · ${label}`;
            pill.animate([{ opacity: 0, transform: `translate(${x + 16}px, ${y - 1}px)` }, { opacity: 1, transform: `translate(${x + 26}px, ${y - 1}px)` }], { duration: 300, fill: "forwards", easing: "ease-out" });
            ctx.particles.sparks(this.cursor.pos.x, this.cursor.pos.y, { count: 4, color: col, speed: 120, life: 0.3 });
        });
    }
    update(dt, ctx) {
        if (!this.el.isConnected)
            return this.finish(ctx, false);
        this.group.sync(ctx.geo.box(this.el));
        if (this.phase !== "mark")
            return;
        this.t += dt;
        if (this.t > 1.6)
            this.finish(ctx, true);
    }
}
/** Underline sweep across each navigation link in sequence. */
export class NavLinksTask extends Task {
    constructor(cursor, entry) {
        super(cursor, entry);
        this.label = "wiring navigation";
        this.links = [];
        this.i = -1;
        this.t = 0;
        this.line = null;
        this.phase = "go";
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.links = Array.from(this.entry.el.querySelectorAll("a, button")).filter((l) => l.offsetWidth > 0).slice(0, 8);
        if (!this.links.length)
            return this.finish(ctx, false);
        this.next(ctx);
    }
    next(ctx) {
        this.i++;
        this.t = 0;
        if (this.i >= this.links.length) {
            ctx.particles.burst(this.cursor.pos.x, this.cursor.pos.y, ctx.config.colors.navigator, 0.5);
            return this.finish(ctx, true);
        }
        const lb = ctx.geo.box(this.links[this.i]);
        this.phase = "go";
        this.cursor.moveTo({ x: lb.left, y: lb.bottom }, 2400, () => {
            this.phase = "sweep";
            this.line = svgEl("line", { x1: lb.left, x2: lb.left, y1: lb.bottom, y2: lb.bottom, stroke: ctx.config.colors.navigator, "stroke-width": 2, "stroke-linecap": "round" }, ctx.overlay.gGuides);
            this.own(this.line);
        });
    }
    update(dt, ctx) {
        if (!this.entry.el.isConnected)
            return this.finish(ctx, false);
        if (this.phase !== "sweep" || !this.line)
            return;
        const lb = ctx.geo.box(this.links[this.i]);
        this.t = Math.min(1, this.t + dt * 4 * (1 + ctx.scroll.tempo));
        const x = lb.left + lb.width * this.t;
        setAttrs(this.line, { x1: lb.left, x2: x, y1: lb.bottom, y2: lb.bottom });
        this.cursor.place(x, lb.bottom);
        this.cursor.setProgress((this.i + this.t) / this.links.length);
        if (this.t >= 1) {
            ctx.particles.sparks(x, lb.bottom, { count: 2, color: ctx.config.colors.spark, speed: 110, life: 0.25 });
            this.line.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: "forwards", delay: 300 });
            this.next(ctx);
        }
    }
}
