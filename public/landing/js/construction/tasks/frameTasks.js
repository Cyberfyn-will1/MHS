import { borderRadii, buildPath, nearestCorner, roundedRectPerimeter, slicePath } from "../geometry.js";
import { svgEl } from "../overlay.js";
import { Task, Group, tracePair, cornerBracket, ruler, completionBadge, energyPulse, lightSweep, advance, detailed, travelSpeed, viewportPoint, pointAt, toSvgPath, } from "./base.js";
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/* ------------------------------------------------------------------
 * FrameTraceTask — Structural Architect
 * Traces the REAL perimeter (incl. real border radii) of boxes, cards,
 * panels, buttons, navigation frames and inputs. The element itself is
 * revealed along the traced path, so the interface is literally drawn
 * into existence by the cursor. Constant speed, corner sparks,
 * blueprint grid, measurement rulers, energy pulse, completion burst.
 * ------------------------------------------------------------------ */
export class FrameTraceTask extends Task {
    constructor(cursor, entry, kind = "frame") {
        super(cursor, entry);
        this.kind = kind;
        this.phase = "approach";
        this.w = 0;
        this.h = 0;
        this.pts = [];
        this.perimD = "";
        this.d = 0;
        this.cornerDist = [];
        this.cornerPts = [];
        this.cornerIdx = 0;
        this.rulerW = false;
        this.rulerH = false;
        this.emberAcc = 0;
        this.color = "#22d3ee";
        this.bandWidth = 12;
        this.label = kind === "button" ? "building button" : kind === "nav" ? "tracing navigation" : kind === "panel" ? "framing panel" : kind === "input" ? "framing field" : "tracing frame";
    }
    buildGeometry(ctx, startFrom) {
        const el = this.entry.el;
        this.box = ctx.geo.box(el);
        this.w = this.box.width;
        this.h = this.box.height;
        this.radii = borderRadii(el, this.w, this.h);
        const start = nearestCorner(this.box, startFrom);
        this.pts = roundedRectPerimeter(this.w, this.h, this.radii, start);
        this.path = buildPath(this.pts, true);
        this.perimD = toSvgPath(this.pts, true);
        this.bandWidth = Math.max(9, Math.min(30, Math.min(this.w, this.h) / 4));
        const cornerLocal = [
            { x: this.radii.tl * 0.29, y: this.radii.tl * 0.29 },
            { x: this.w - this.radii.tr * 0.29, y: this.radii.tr * 0.29 },
            { x: this.w - this.radii.br * 0.29, y: this.h - this.radii.br * 0.29 },
            { x: this.radii.bl * 0.29, y: this.h - this.radii.bl * 0.29 },
        ];
        this.cornerDist = [];
        this.cornerPts = [];
        for (let k = 0; k < 4; k++) {
            const c = cornerLocal[(start + k) % 4];
            let bi = 0;
            let bd = Infinity;
            for (let i = 0; i < this.path.points.length; i++) {
                const dd = dist(this.path.points[i], c);
                if (dd < bd) {
                    bd = dd;
                    bi = i;
                }
            }
            this.cornerDist.push(this.path.cum[bi]);
            this.cornerPts.push(this.path.points[bi]);
        }
        this.cornerIdx = 0;
    }
    start(ctx) {
        this.started = true;
        this.color = ctx.config.colors.architect;
        this.buildGeometry(ctx, this.cursor.pos);
        this.reveal = ctx.reveal(this.entry.el);
        this.reveal.start();
        this.bpGroup = new Group(ctx.overlay.gBlueprint, "mhs-blueprint");
        this.group = new Group(ctx.overlay.gTraces, `mhs-trace mhs-trace-${this.kind}`);
        this.own(this.bpGroup.g);
        this.own(this.group.g);
        const bp = svgEl("path", { d: this.perimD, fill: "url(#mhs-grid)", opacity: 0, style: `color:${ctx.config.colors.grid}` }, this.bpGroup.g);
        bp.animate([{ opacity: 0 }, { opacity: this.kind === "panel" ? 0.3 : 0.5 }], { duration: 400, fill: "forwards" });
        this.trace = tracePair(this.group.g, this.color, this.kind === "panel" ? 1.6 : 1.8);
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.cursor.moveTo(viewportPoint(this.box, this.pts[0]), travelSpeed(ctx), () => {
            this.phase = "trace";
            this.fireCorner(ctx, this.pts[0], 0.6);
        });
    }
    fireCorner(ctx, local, scale = 1) {
        const p = viewportPoint(this.box, local);
        const ang = Math.atan2(local.y - this.h / 2, local.x - this.w / 2);
        const det = detailed(ctx);
        ctx.particles.sparks(p.x, p.y, { count: Math.round((det ? 7 : 4) * scale), color: ctx.config.colors.spark, angle: ang, spread: 0.7, speed: 230, life: 0.4 });
        ctx.particles.flash(p.x, p.y, this.color, 9 * scale, 0.18);
        const dx = local.x < this.w / 2 ? 1 : -1;
        const dy = local.y < this.h / 2 ? 1 : -1;
        const bx = local.x < this.w / 2 ? -3 : this.w + 3;
        const by = local.y < this.h / 2 ? -3 : this.h + 3;
        this.own(cornerBracket(this.group.g, bx, by, dx, dy, Math.min(10, this.w / 5, this.h / 5), this.color));
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        const el = this.entry.el;
        const box = ctx.geo.box(el);
        if (Math.abs(box.width - this.w) > 1 || Math.abs(box.height - this.h) > 1) {
            const frac = this.path.length ? this.d / this.path.length : 0;
            this.buildGeometry(ctx, this.cursor.pos);
            this.d = frac * this.path.length;
            this.reveal.band(toSvgPath(slicePath(this.path, this.d)), this.bandWidth);
        }
        this.box = box;
        this.group.sync(box);
        this.bpGroup.sync(box);
        if (this.phase === "approach") {
            if (!this.cursor.moving)
                this.phase = "trace";
            return;
        }
        if (this.phase !== "trace")
            return;
        const speedK = this.kind === "panel" ? 2.1 : this.kind === "nav" ? 1.6 : this.kind === "button" || this.kind === "input" ? 0.85 : 1;
        this.d += advance(ctx, dt, ctx.config.speeds.frame * speedK, 0.15);
        const L = this.path.length;
        const dd = Math.min(this.d, L);
        const p = pointAt(this.path, dd);
        this.cursor.place(box.left + p.x, box.top + p.y);
        this.cursor.setProgress(dd / L);
        const drawn = toSvgPath(slicePath(this.path, dd));
        this.trace.set(drawn);
        this.reveal.band(drawn, this.bandWidth);
        this.emberAcc += dt;
        if (this.emberAcc > 0.05) {
            this.emberAcc = 0;
            ctx.particles.embers(box.left + p.x, box.top + p.y, { count: 1, color: this.color, speed: 28, life: 0.45, size: 1.1 });
        }
        while (this.cornerIdx < 4 && dd >= this.cornerDist[this.cornerIdx] && this.cornerDist[this.cornerIdx] > 1) {
            this.fireCorner(ctx, this.cornerPts[this.cornerIdx]);
            this.cornerIdx++;
        }
        if (this.cornerIdx === 0 && dd > 1)
            this.cornerIdx = 1;
        if (detailed(ctx) && this.kind !== "button" && this.kind !== "input") {
            if (!this.rulerW && dd > L * 0.27 && this.w > 120) {
                this.rulerW = true;
                this.own(ruler(this.group.g, { x: 0, y: 0 }, { x: this.w, y: 0 }, `${Math.round(this.w)} px`, this.color, { x: 0, y: -12 }));
            }
            if (!this.rulerH && dd > L * 0.52 && this.h > 90) {
                this.rulerH = true;
                this.own(ruler(this.group.g, { x: this.w, y: 0 }, { x: this.w, y: this.h }, `${Math.round(this.h)} px`, this.color, { x: 12, y: 0 }));
            }
        }
        if (this.d >= L)
            this.complete(ctx);
    }
    complete(ctx) {
        this.phase = "finish";
        const box = this.box;
        const end = this.cursor.pos;
        // the outline has closed → the whole component becomes real
        this.reveal.fill(this.perimD);
        const flash = svgEl("path", { d: this.perimD, fill: this.color, opacity: 0.2 }, this.group.g);
        flash.animate([{ opacity: 0.2 }, { opacity: 0 }], { duration: 520, fill: "forwards" });
        energyPulse(this.group.g, this.perimD, this.path.length, this.color, Math.min(1200, 500 + this.path.length * 0.35));
        completionBadge(ctx, box, this.color);
        ctx.particles.burst(end.x, end.y, this.color, this.kind === "button" ? 0.6 : 0.8);
        if (this.kind === "button" || this.kind === "nav")
            lightSweep(ctx, this.group.g, this.w, this.h, this.perimD, "#ffffff");
        if (this.kind === "input") {
            const caret = svgEl("rect", { x: 14, y: this.h / 2 - 8, width: 1.6, height: 16, fill: this.color }, this.group.g);
            caret.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 900 });
        }
        this.finish(ctx, true);
    }
}
/* ------------------------------------------------------------------
 * ImageTask — corner brackets placed one by one, then a scan sweep that
 * develops the photograph with an artistic holographic treatment.
 * ------------------------------------------------------------------ */
export class ImageTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "developing image";
        this.phase = "corners";
        this.corner = 0;
        this.scanY = 0;
        this.art = null;
        this.lastFilter = "";
    }
    start(ctx) {
        this.started = true;
        this.box = ctx.geo.box(this.entry.el);
        this.group = new Group(ctx.overlay.gTraces, "mhs-trace mhs-trace-image");
        this.own(this.group.g);
        this.reveal = ctx.reveal(this.entry.el);
        this.reveal.start();
        // artistic treatment layer over the real image
        this.art = document.createElement("div");
        this.art.className = "mhs-image-art";
        this.art.style.cssText = `position:fixed;left:${this.box.left}px;top:${this.box.top}px;width:${this.box.width}px;height:${this.box.height}px;pointer-events:none;`;
        ctx.overlay.html.appendChild(this.art);
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.hop(ctx);
    }
    cornerLocal(i) {
        const { width: w, height: h } = this.box;
        return [
            { x: 0, y: 0 },
            { x: w, y: 0 },
            { x: w, y: h },
            { x: 0, y: h },
        ][i];
    }
    hop(ctx) {
        const c = this.cornerLocal(this.corner);
        this.cursor.moveTo(viewportPoint(this.box, c), travelSpeed(ctx) * 1.3, () => {
            const col = ctx.config.colors.architect;
            const dx = c.x === 0 ? 1 : -1;
            const dy = c.y === 0 ? 1 : -1;
            this.own(cornerBracket(this.group.g, c.x - dx * 4, c.y - dy * 4, dx, dy, Math.min(16, this.box.width / 4), col));
            const p = viewportPoint(this.box, c);
            ctx.particles.sparks(p.x, p.y, { count: 5, color: ctx.config.colors.spark, speed: 200, life: 0.35 });
            ctx.particles.flash(p.x, p.y, col, 8, 0.15);
            this.corner++;
            this.cursor.setProgress(this.corner / 6);
            if (this.corner < 4)
                this.hop(ctx);
            else
                this.beginScan(ctx);
        });
    }
    beginScan(ctx) {
        this.phase = "scan";
        const col = ctx.config.colors.architect;
        const { width: w } = this.box;
        this.scan = svgEl("rect", { x: 0, y: -18, width: w, height: 18, fill: col, opacity: 0.16 }, this.group.g);
        this.line = svgEl("line", { x1: 0, x2: w, y1: 0, y2: 0, stroke: col, "stroke-width": 1.5, opacity: 0.9 }, this.group.g);
        this.own(this.scan);
        this.own(this.line);
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        this.box = ctx.geo.box(this.entry.el);
        this.group.sync(this.box);
        if (this.art) {
            this.art.style.left = this.box.left + "px";
            this.art.style.top = this.box.top + "px";
            this.art.style.width = this.box.width + "px";
            this.art.style.height = this.box.height + "px";
        }
        if (this.phase !== "scan")
            return;
        const h = this.box.height;
        this.scanY += advance(ctx, dt, Math.max(180, h * 1.4), 0.4);
        const y = Math.min(this.scanY, h);
        const k = y / h;
        this.scan.setAttribute("y", String(y - 18));
        this.line.setAttribute("y1", String(y));
        this.line.setAttribute("y2", String(y));
        this.cursor.place(this.box.right, this.box.top + y);
        this.cursor.setProgress(0.66 + k * 0.34);
        // reveal + artistic treatment follow the scan line
        this.reveal.set([
            { d: `M0 0H${this.box.width}V${y}H0Z`, fill: true },
            { d: `M0 ${y}H${this.box.width}`, w: 26 },
        ]);
        const filter = `blur(${(1 - k) * 3}px) saturate(${0.25 + k * 0.75}) contrast(${1.35 - k * 0.35}) brightness(${0.9 + k * 0.1})`;
        if (filter !== this.lastFilter) {
            this.lastFilter = filter;
            this.entry.el.style.filter = filter;
        }
        if (this.art)
            this.art.style.opacity = String(1 - k);
        if (Math.random() < 0.4)
            ctx.particles.embers(this.box.right, this.box.top + y, { count: 1, color: ctx.config.colors.effects, speed: 25, life: 0.4 });
        if (this.scanY >= h) {
            this.phase = "done";
            this.entry.el.style.filter = "";
            if (this.art) {
                this.art.style.transition = "opacity .5s ease";
                this.art.style.opacity = "0";
                setTimeout(() => this.art?.remove(), 520);
            }
            completionBadge(ctx, this.box, ctx.config.colors.architect);
            ctx.particles.burst(this.box.right, this.box.bottom, ctx.config.colors.architect, 0.7);
            lightSweep(ctx, this.group.g, this.box.width, this.box.height, `M0 0H${this.box.width}V${this.box.height}H0Z`, "#ffffff");
            this.finish(ctx, true);
        }
    }
}
/* ------------------------------------------------------------------
 * TableTask — header outline, then row rules swept left → right. Rows
 * become visible as their rule is drawn.
 * ------------------------------------------------------------------ */
export class TableTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "ruling table";
        this.rows = [];
        this.rowIdx = -1;
        this.rowPath = null;
        this.d = 0;
        this.headerPath = null;
        this.headerD = "";
        this.phase = "approach";
        this.emberAcc = 0;
        this.revealed = [];
    }
    start(ctx) {
        this.started = true;
        const el = this.entry.el;
        this.box = ctx.geo.box(el);
        this.group = new Group(ctx.overlay.gTraces, "mhs-trace mhs-trace-table");
        this.own(this.group.g);
        this.trace = tracePair(this.group.g, ctx.config.colors.architect, 1.5);
        this.reveal = ctx.reveal(el);
        this.reveal.start();
        const all = Array.from(el.querySelectorAll("tr, [data-mhs-row]"));
        const header = all[0] || el;
        const hb = ctx.geo.box(header);
        const pts = roundedRectPerimeter(hb.width, hb.height, { tl: 0, tr: 0, br: 0, bl: 0 }, 0).map((p) => ({ x: p.x + hb.left - this.box.left, y: p.y + hb.top - this.box.top }));
        this.headerPath = buildPath(pts, true);
        this.headerD = toSvgPath(pts, true);
        this.rows = all.slice(1, 11);
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.cursor.moveTo(viewportPoint(this.box, pts[0]), travelSpeed(ctx), () => (this.phase = "header"));
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        const box = ctx.geo.box(this.entry.el);
        this.box = box;
        this.group.sync(box);
        const col = ctx.config.colors.architect;
        if (this.phase === "approach")
            return;
        if (this.phase === "header" && this.headerPath) {
            this.d += advance(ctx, dt, ctx.config.speeds.frame * 1.5, 0.15);
            const L = this.headerPath.length;
            const dd = Math.min(this.d, L);
            const p = pointAt(this.headerPath, dd);
            this.cursor.place(box.left + p.x, box.top + p.y);
            this.cursor.setProgress((dd / L) * 0.4);
            const drawn = toSvgPath(slicePath(this.headerPath, dd));
            this.trace.set(drawn);
            this.reveal.band(drawn, 12);
            if (this.d >= L) {
                const keep = svgEl("path", { d: this.headerD, fill: col, opacity: 0.12, stroke: col, "stroke-width": 1 }, this.group.g);
                keep.animate([{ opacity: 0.25 }, { opacity: 0.08 }], { duration: 600, fill: "forwards" });
                this.revealed = [this.headerD];
                this.phase = "rows";
                this.nextRow(ctx);
            }
            return;
        }
        if (this.phase === "rows" && this.rowPath) {
            const n = this.rows.length;
            this.d += advance(ctx, dt, Math.max(900, this.box.width * 2.2) * (n > 5 ? 1.5 : 1), 0.2);
            const L = this.rowPath.length;
            const dd = Math.min(this.d, L);
            const p = pointAt(this.rowPath, dd);
            this.cursor.place(box.left + p.x, box.top + p.y);
            this.cursor.setProgress(0.4 + ((this.rowIdx + dd / L) / Math.max(1, n)) * 0.6);
            const drawn = toSvgPath(slicePath(this.rowPath, dd));
            this.trace.set(drawn);
            this.reveal.set([...this.revealed.map((d) => ({ d, fill: true })), { d: drawn, w: 14 }]);
            this.emberAcc += dt;
            if (this.emberAcc > 0.06) {
                this.emberAcc = 0;
                ctx.particles.embers(box.left + p.x, box.top + p.y, { count: 1, color: col, speed: 20, life: 0.4 });
            }
            if (this.d >= L) {
                const rule = svgEl("path", { d: toSvgPath(this.rowPath.points), stroke: col, "stroke-width": 1, opacity: 0.55 }, this.group.g);
                rule.animate([{ opacity: 0.8 }, { opacity: 0.3 }], { duration: 500, fill: "forwards" });
                this.revealed.push(toSvgPath(this.rowPath.points));
                ctx.particles.sparks(box.left + p.x, box.top + p.y, { count: 3, color: ctx.config.colors.spark, speed: 150, life: 0.3, angle: 0, spread: 1 });
                this.nextRow(ctx);
            }
        }
    }
    nextRow(ctx) {
        this.rowIdx++;
        this.d = 0;
        if (this.rowIdx >= this.rows.length) {
            this.phase = "done";
            completionBadge(ctx, this.box, ctx.config.colors.architect);
            ctx.particles.burst(this.cursor.pos.x, this.cursor.pos.y, ctx.config.colors.architect, 0.7);
            this.finish(ctx, true);
            return;
        }
        const rb = ctx.geo.box(this.rows[this.rowIdx]);
        const y = rb.bottom - this.box.top;
        this.rowPath = buildPath([
            { x: rb.left - this.box.left, y },
            { x: rb.right - this.box.left, y },
        ]);
    }
}
/* ------------------------------------------------------------------
 * DividerTask — Effects Specialist sends an energy pulse along a rule.
 * ------------------------------------------------------------------ */
export class DividerTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "energising divider";
        this.d = 0;
        this.phase = "approach";
    }
    start(ctx) {
        this.started = true;
        this.box = ctx.geo.box(this.entry.el);
        const horizontal = this.box.width >= this.box.height;
        const pts = horizontal
            ? [
                { x: 0, y: this.box.height / 2 },
                { x: this.box.width, y: this.box.height / 2 },
            ]
            : [
                { x: this.box.width / 2, y: 0 },
                { x: this.box.width / 2, y: this.box.height },
            ];
        this.path = buildPath(pts);
        this.group = new Group(ctx.overlay.gTraces, "mhs-trace mhs-trace-divider");
        this.own(this.group.g);
        const col = ctx.config.colors.effects;
        this.trail = svgEl("path", { fill: "none", stroke: col, "stroke-width": 1.4, "stroke-opacity": 0.5, "stroke-linecap": "round" }, this.group.g);
        this.head = svgEl("path", { fill: "none", stroke: "#fff", "stroke-width": 2.4, "stroke-linecap": "round" }, this.group.g);
        this.reveal = ctx.reveal(this.entry.el);
        this.reveal.start();
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.cursor.moveTo(viewportPoint(this.box, pts[0]), travelSpeed(ctx), () => (this.phase = "run"));
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        this.box = ctx.geo.box(this.entry.el);
        this.group.sync(this.box);
        if (this.phase !== "run")
            return;
        this.d += advance(ctx, dt, Math.max(700, this.path.length * 1.6), 0.2);
        const L = this.path.length;
        const dd = Math.min(this.d, L);
        const p = pointAt(this.path, dd);
        const q = pointAt(this.path, Math.max(0, dd - 38));
        this.cursor.place(this.box.left + p.x, this.box.top + p.y);
        this.cursor.setProgress(dd / L);
        const drawn = toSvgPath(slicePath(this.path, dd));
        this.trail.setAttribute("d", drawn);
        this.head.setAttribute("d", `M${q.x} ${q.y}L${p.x} ${p.y}`);
        this.reveal.band(drawn, Math.max(6, this.box.height));
        if (Math.random() < 0.35)
            ctx.particles.embers(this.box.left + p.x, this.box.top + p.y, { count: 1, color: ctx.config.colors.effects, speed: 25, life: 0.4 });
        if (this.d >= L) {
            this.phase = "done";
            ctx.particles.sparks(this.box.left + p.x, this.box.top + p.y, { count: 8, color: ctx.config.colors.spark, speed: 220, life: 0.4, angle: p.angle, spread: 0.6 });
            ctx.particles.flash(this.box.left + p.x, this.box.top + p.y, "#fff", 10, 0.2);
            this.finish(ctx, true);
        }
    }
}
/* ------------------------------------------------------------------
 * IconTask — radial scan around an icon with ticks and sparks.
 * ------------------------------------------------------------------ */
export class IconTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "calibrating icon";
        this.t = 0;
        this.phase = "approach";
        this.perimD = "";
    }
    start(ctx) {
        this.started = true;
        this.box = ctx.geo.box(this.entry.el);
        this.group = new Group(ctx.overlay.gTraces, "mhs-trace mhs-trace-icon");
        this.own(this.group.g);
        const col = ctx.config.colors.effects;
        const cx = this.box.width / 2;
        const cy = this.box.height / 2;
        const r = Math.max(this.box.width, this.box.height) / 2 + 6;
        this.ringEl = svgEl("circle", { cx, cy, r, fill: "none", stroke: col, "stroke-width": 1.2, "stroke-dasharray": `${2 * Math.PI * r}`, "stroke-dashoffset": `${2 * Math.PI * r}`, opacity: 0.9 }, this.group.g);
        this.perimD = `M${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}Z`;
        this.ticks = svgEl("g", { transform: `translate(${cx} ${cy})`, opacity: 0 }, this.group.g);
        for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            svgEl("line", { x1: Math.cos(a) * (r + 3), y1: Math.sin(a) * (r + 3), x2: Math.cos(a) * (r + 9), y2: Math.sin(a) * (r + 9), stroke: col, "stroke-width": 1.5, "stroke-linecap": "round" }, this.ticks);
        }
        this.reveal = ctx.reveal(this.entry.el);
        this.reveal.start();
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.cursor.moveTo(viewportPoint(this.box, { x: cx + r, y: cy }), travelSpeed(ctx), () => (this.phase = "scan"));
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        this.box = ctx.geo.box(this.entry.el);
        this.group.sync(this.box);
        if (this.phase !== "scan")
            return;
        const dur = detailed(ctx) ? 0.75 : 0.45;
        this.t += (dt * (1 + ctx.scroll.tempo * 0.3)) / dur;
        const k = Math.min(1, this.t);
        const cx = this.box.width / 2;
        const cy = this.box.height / 2;
        const r = Math.max(this.box.width, this.box.height) / 2 + 6;
        const a = k * Math.PI * 2;
        const C = 2 * Math.PI * r;
        this.ringEl.setAttribute("stroke-dashoffset", String(C * (1 - k)));
        this.ticks.setAttribute("opacity", String(k));
        this.ticks.setAttribute("transform", `translate(${cx} ${cy}) rotate(${k * 120})`);
        this.cursor.place(this.box.left + cx + Math.cos(a) * r, this.box.top + cy + Math.sin(a) * r);
        this.cursor.setProgress(k);
        this.reveal.set([
            { d: this.perimD, fill: k > 0.5 },
            { d: `M${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}A${r} ${r} 0 0 1 ${cx + Math.cos(a - 0.001) * r} ${cy + Math.sin(a - 0.001) * r}`, w: 10 },
        ]);
        if (Math.random() < 0.3)
            ctx.particles.embers(this.cursor.pos.x, this.cursor.pos.y, { count: 1, color: ctx.config.colors.effects, speed: 20, life: 0.35 });
        if (this.t >= 1) {
            this.phase = "done";
            ctx.particles.sparks(this.cursor.pos.x, this.cursor.pos.y, { count: 6, color: ctx.config.colors.spark, speed: 180, life: 0.35 });
            ctx.particles.ring(this.box.left + cx, this.box.top + cy, ctx.config.colors.effects, r + 14, 0.5, 1.4);
            this.finish(ctx, true);
        }
    }
}
/* ------------------------------------------------------------------
 * ChartTask — bars rise one by one as the cursor touches them.
 * ------------------------------------------------------------------ */
export class ChartTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "plotting chart";
        this.bars = [];
        this.idx = -1;
        this.t = 0;
        this.rect = null;
        this.phase = "approach";
        this.drawn = [];
    }
    start(ctx) {
        this.started = true;
        const el = this.entry.el;
        this.box = ctx.geo.box(el);
        this.bars = Array.from(el.querySelectorAll("[data-mhs-bar]")).slice(0, 14);
        this.group = new Group(ctx.overlay.gTraces, "mhs-trace mhs-trace-chart");
        this.own(this.group.g);
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        if (this.bars.length === 0) {
            this.finish(ctx, false);
            return;
        }
        this.reveal = ctx.reveal(el);
        this.reveal.start();
        this.next(ctx, true);
    }
    next(ctx, first = false) {
        this.idx++;
        this.t = 0;
        if (this.idx >= this.bars.length) {
            this.phase = "done";
            completionBadge(ctx, this.box, ctx.config.colors.architect);
            ctx.particles.burst(this.cursor.pos.x, this.cursor.pos.y, ctx.config.colors.architect, 0.7);
            this.finish(ctx, true);
            return;
        }
        const bb = ctx.geo.box(this.bars[this.idx]);
        const col = ctx.config.colors.architect;
        this.rect = svgEl("rect", { x: bb.left - this.box.left, y: bb.bottom - this.box.top, width: bb.width, height: 0, fill: col, opacity: 0.45, rx: 2 }, this.group.g);
        this.own(this.rect);
        this.phase = "approach";
        const target = { x: bb.left + bb.width / 2, y: bb.bottom };
        this.cursor.moveTo(target, first ? travelSpeed(ctx) : 2600, () => (this.phase = "rise"));
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        this.box = ctx.geo.box(this.entry.el);
        this.group.sync(this.box);
        if (this.phase !== "rise" || !this.rect)
            return;
        const bb = ctx.geo.box(this.bars[this.idx]);
        this.t = Math.min(1, this.t + dt * 3.2 + Math.abs(ctx.scroll.frameDelta) * 0.004);
        const e = 1 - Math.pow(1 - this.t, 3);
        const h = bb.height * e;
        this.rect.setAttribute("y", String(bb.bottom - this.box.top - h));
        this.rect.setAttribute("height", String(h));
        this.cursor.place(bb.left + bb.width / 2, bb.bottom - h);
        this.cursor.setProgress((this.idx + this.t) / this.bars.length);
        this.reveal.set([
            ...this.drawn.map((d) => ({ d, fill: true })),
            { d: `M${bb.left - this.box.left} ${bb.bottom - this.box.top}H${bb.right - this.box.left}V${bb.bottom - this.box.top - h}H${bb.left - this.box.left}Z`, fill: true },
        ]);
        if (this.t >= 1) {
            ctx.particles.sparks(bb.left + bb.width / 2, bb.top, { count: 4, color: ctx.config.colors.spark, speed: 160, life: 0.3, angle: -Math.PI / 2, spread: 0.9 });
            this.rect.animate([{ opacity: 0.45 }, { opacity: 0 }], { duration: 700, fill: "forwards", delay: 200 });
            this.drawn.push(`M${bb.left - this.box.left} ${bb.bottom - this.box.top}H${bb.right - this.box.left}V${bb.top - this.box.top}H${bb.left - this.box.left}Z`);
            this.next(ctx);
        }
    }
}
