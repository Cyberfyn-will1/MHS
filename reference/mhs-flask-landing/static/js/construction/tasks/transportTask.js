import { borderRadii, roundedRectPerimeter, clamp, easeInOutCubic, easeOutCubic, dist, lerp } from "../geometry.js";
import { svgEl, setAttrs } from "../overlay.js";
import { Task, completionBadge, toSvgPath, travelSpeed } from "./base.js";
import { TextEditor, firstTextNode } from "./textTasks.js";
export class CopyTransportTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "copying component";
        this.cost = 3;
        this.phase = "approach";
        this.t = 0;
        this.handles = [];
        this.clone = null;
        this.cloneShadow = "";
        this.edits = [];
        this.editTask = null;
        this.inlineEditor = null;
        this.guide = null;
        this.color = "#34d399";
        this.dur = 1;
    }
    start(ctx) {
        this.started = true;
        this.color = ctx.config.colors.engineer;
        this.dst = this.entry.el;
        const src = this.entry.copyFrom ? document.querySelector(this.entry.copyFrom) : null;
        if (!src || src === this.dst || !src.isConnected) {
            this.finish(ctx, false);
            return;
        }
        this.src = src;
        this.srcBox = ctx.geo.box(src);
        this.dstBox = ctx.geo.box(this.dst);
        this.sel = svgEl("g", { class: "mhs-selection" }, ctx.overlay.gSelection);
        this.own(this.sel);
        this.selRect = svgEl("rect", { fill: this.color, "fill-opacity": 0.08, stroke: this.color, "stroke-width": 1.4, "stroke-dasharray": "6 4", rx: 4 }, this.sel);
        this.ghost = svgEl("path", { fill: this.color, "fill-opacity": 0.06, stroke: this.color, "stroke-opacity": 0.5, "stroke-width": 1, "stroke-dasharray": "4 4", opacity: 0 }, this.sel);
        this.cursor.busy = true;
        this.cursor.setStatus("selecting component");
        this.cursor.moveTo({ x: this.srcBox.left + 10, y: this.srcBox.top + 10 }, travelSpeed(ctx), () => (this.phase = "select"));
    }
    makeClone(ctx) {
        const clone = this.src.cloneNode(true);
        clone.removeAttribute("id");
        clone.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
        // pair fields BEFORE stripping attributes
        const cloneFields = Array.from(clone.querySelectorAll("[data-mhs-field]"));
        const dstFields = new Map();
        this.dst.querySelectorAll("[data-mhs-field]").forEach((e) => dstFields.set(e.dataset.mhsField, e));
        this.edits = [];
        for (const cf of cloneFields) {
            const name = cf.dataset.mhsField;
            const df = dstFields.get(name);
            if (!df)
                continue;
            if (name === "icon" || cf.dataset.mhsFieldSwap !== undefined) {
                if (cf.innerHTML !== df.innerHTML)
                    this.edits.push({ cloneEl: cf, to: "", kind: "swap", html: df.innerHTML });
            }
            else {
                const to = (df.textContent || "").trim();
                const from = (cf.textContent || "").trim();
                if (to !== from)
                    this.edits.push({ cloneEl: cf, to, kind: "text" });
            }
        }
        const strip = (e) => {
            for (const a of Array.from(e.attributes))
                if (a.name.startsWith("data-mhs"))
                    e.removeAttribute(a.name);
            e.classList.remove("mhs-pending", "mhs-built");
        };
        strip(clone);
        clone.querySelectorAll("*").forEach(strip);
        clone.classList.add("mhs-clone");
        const b = this.srcBox;
        clone.style.cssText += `;position:fixed;left:0;top:0;width:${b.width}px;height:${b.height}px;margin:0;transform-origin:0 0;pointer-events:none;box-sizing:border-box;will-change:transform;`;
        this.cloneShadow = getComputedStyle(this.src).boxShadow;
        ctx.overlay.html.appendChild(clone);
        this.clone = clone;
        this.placeClone(b.left, b.top, 1, 1, 0);
    }
    placeClone(x, y, sx, sy, lift) {
        if (!this.clone)
            return;
        this.clone.style.transform = `translate(${x.toFixed(1)}px, ${(y - lift * 8).toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        const sh = lift > 0.01 ? `0 ${12 + lift * 18}px ${24 + lift * 30}px rgba(2,6,23,${0.18 + lift * 0.22}), 0 0 0 1px ${this.color}` : this.cloneShadow;
        this.clone.style.boxShadow = sh;
    }
    drawSelection(box, frac) {
        setAttrs(this.selRect, { x: box.left, y: box.top, width: Math.max(0, box.width * frac), height: Math.max(0, box.height * frac) });
    }
    makeHandles(box) {
        const pts = [
            [0, 0],
            [0.5, 0],
            [1, 0],
            [1, 0.5],
            [1, 1],
            [0.5, 1],
            [0, 1],
            [0, 0.5],
        ];
        for (const [fx, fy] of pts) {
            const h = svgEl("rect", { width: 7, height: 7, rx: 1.5, fill: "#fff", stroke: this.color, "stroke-width": 1.4 }, this.sel);
            h.dataset.fx = String(fx);
            h.dataset.fy = String(fy);
            h.animate([{ transform: "scale(0)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }], { duration: 240, easing: "ease-out" });
            this.handles.push(h);
        }
        this.layoutHandles(box);
    }
    layoutHandles(box, x = box.left, y = box.top, w = box.width, h = box.height) {
        for (const hd of this.handles) {
            const fx = parseFloat(hd.dataset.fx);
            const fy = parseFloat(hd.dataset.fy);
            hd.style.transformOrigin = `${x + w * fx}px ${y + h * fy}px`;
            setAttrs(hd, { x: x + w * fx - 3.5, y: y + h * fy - 3.5 });
        }
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        if (!this.src.isConnected || !this.dst.isConnected) {
            this.finish(ctx, false);
            return;
        }
        this.srcBox = ctx.geo.box(this.src);
        this.dstBox = ctx.geo.box(this.dst);
        const s = this.srcBox;
        const d = this.dstBox;
        const tempo = 1 + ctx.scroll.tempo;
        switch (this.phase) {
            case "approach":
                this.drawSelection(s, 0);
                return;
            case "select": {
                this.t = Math.min(1, this.t + dt * 2.4 * tempo);
                const e = easeOutCubic(this.t);
                this.drawSelection(s, e);
                this.cursor.place(s.left + s.width * e, s.top + s.height * e);
                this.cursor.setProgress(this.t * 0.2);
                if (this.t >= 1) {
                    this.makeHandles(s);
                    for (const [fx, fy] of [
                        [0, 0],
                        [1, 0],
                        [1, 1],
                        [0, 1],
                    ])
                        ctx.particles.sparks(s.left + s.width * fx, s.top + s.height * fy, { count: 3, color: this.color, speed: 140, life: 0.3 });
                    this.makeClone(ctx);
                    this.phase = "lift";
                    this.t = 0;
                    this.cursor.setStatus("lifting");
                }
                return;
            }
            case "lift": {
                this.t = Math.min(1, this.t + dt * 3.2);
                const e = easeOutCubic(this.t);
                this.drawSelection(s, 1);
                this.layoutHandles(s, s.left, s.top - e * 8, s.width * (1 + 0.02 * e), s.height * (1 + 0.02 * e));
                this.placeClone(s.left, s.top, 1 + 0.02 * e, 1 + 0.02 * e, e);
                this.cursor.place(s.left + s.width / 2, s.top + 14 - e * 8);
                this.ghost.setAttribute("opacity", String(e));
                const r = borderRadii(this.src, s.width, s.height);
                this.ghost.setAttribute("d", toSvgPath(roundedRectPerimeter(s.width, s.height, r, 0).map((p) => ({ x: p.x + s.left, y: p.y + s.top })), true));
                if (this.t >= 1) {
                    this.phase = "transport";
                    this.t = 0;
                    this.dur = clamp(dist({ x: s.left, y: s.top }, { x: d.left, y: d.top }) / 850, 0.55, 1.4);
                    this.cursor.setStatus("transporting");
                    // Navigator prepares the destination
                    this.guide = ctx.requestAssist("navigator", (c) => new PlacementGuideTask(c, this.dst), { x: d.left, y: d.top });
                }
                return;
            }
            case "transport": {
                this.t = Math.min(1, this.t + (dt / this.dur) * (1 + ctx.scroll.tempo * 0.6));
                const e = easeInOutCubic(this.t);
                const from = { x: s.left, y: s.top };
                const to = { x: d.left, y: d.top };
                const dd = dist(from, to) || 1;
                const nx = -(to.y - from.y) / dd;
                const ny = (to.x - from.x) / dd;
                const bend = Math.min(dd * 0.18, 120) * (ny <= 0 ? 1 : -1);
                const ctrl = { x: (from.x + to.x) / 2 + nx * bend, y: (from.y + to.y) / 2 + ny * bend };
                const mt = 1 - e;
                const px = mt * mt * from.x + 2 * mt * e * ctrl.x + e * e * to.x;
                const py = mt * mt * from.y + 2 * mt * e * ctrl.y + e * e * to.y;
                const sx = lerp(1.02, d.width / s.width, e);
                const sy = lerp(1.02, d.height / s.height, e);
                const lift = Math.sin(e * Math.PI) * 0.6 + 0.4;
                this.placeClone(px, py, sx, sy, lift);
                this.layoutHandles(s, px, py - lift * 8, s.width * sx, s.height * sy);
                this.cursor.place(px + (s.width * sx) / 2, py + 14 - lift * 8);
                this.cursor.setProgress(0.2 + e * 0.5);
                if (Math.random() < 0.5)
                    ctx.particles.embers(px + (s.width * sx) / 2, py + 10, { count: 1, color: this.color, speed: 30, life: 0.5, size: 1.2 });
                this.selRect.setAttribute("opacity", String(1 - e * 0.5));
                if (this.t >= 1) {
                    this.phase = "place";
                    this.t = 0;
                    this.cursor.setStatus("placing");
                }
                return;
            }
            case "place": {
                this.t = Math.min(1, this.t + dt * 4);
                // snap: tiny overshoot then settle
                const k = this.t < 0.5 ? 1 - this.t * 0.03 : 0.985 + (this.t - 0.5) * 0.03;
                const sx = (d.width / s.width) * k;
                const sy = (d.height / s.height) * k;
                const ox = (d.width - s.width * sx) / 2;
                const oy = (d.height - s.height * sy) / 2;
                this.placeClone(d.left + ox, d.top + oy, sx, sy, (1 - this.t) * 0.4);
                this.layoutHandles(d);
                this.cursor.place(d.left + d.width / 2, d.top + 14);
                if (this.t >= 1) {
                    for (const [fx, fy] of [
                        [0, 0],
                        [1, 0],
                        [1, 1],
                        [0, 1],
                    ])
                        ctx.particles.sparks(d.left + d.width * fx, d.top + d.height * fy, { count: 4, color: ctx.config.colors.spark, speed: 170, life: 0.35 });
                    ctx.particles.flash(d.left + d.width / 2, d.top + d.height / 2, this.color, Math.min(40, d.width / 4), 0.22);
                    this.guide?.release();
                    this.guide = null;
                    // the destination becomes real as the copy lands on it
                    this.reveal = ctx.reveal(this.dst);
                    this.reveal.start();
                    this.reveal.fill(`M0 0H${d.width}V${d.height}H0Z`);
                    // icon swaps happen instantly with a flicker; text fields are retyped by the Editor
                    const textEdits = this.edits.filter((e) => e.kind === "text");
                    for (const sw of this.edits.filter((e) => e.kind === "swap")) {
                        const el = sw.cloneEl;
                        el.animate([{ opacity: 1 }, { opacity: 0.1 }, { opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }], { duration: 320 });
                        setTimeout(() => (el.innerHTML = sw.html || ""), 150);
                    }
                    if (textEdits.length) {
                        this.phase = "edit";
                        this.cursor.setStatus("awaiting edits");
                        this.editTask = ctx.requestAssist("editor", (c) => new CloneEditTask(c, textEdits), { x: d.left + d.width / 2, y: d.top + d.height / 2 }, ["typography"]);
                        if (!this.editTask) {
                            // no editor available on this device tier — the engineer edits inline
                            this.edits = textEdits;
                            this.nextInlineEdit(ctx);
                        }
                    }
                    else {
                        this.phase = "merge";
                        this.t = 0;
                    }
                }
                return;
            }
            case "edit": {
                this.layoutHandles(d);
                if (this.editTask) {
                    if (this.editTask.done) {
                        this.editTask = null;
                        this.phase = "merge";
                        this.t = 0;
                    }
                    else {
                        // engineer waits beside the component
                        this.cursor.place(d.right - 16, d.top + 14);
                    }
                }
                else if (this.inlineEditor) {
                    if (this.inlineEditor.update(dt)) {
                        this.inlineEditor = null;
                        this.nextInlineEdit(ctx);
                    }
                }
                else {
                    this.phase = "merge";
                    this.t = 0;
                }
                return;
            }
            case "merge": {
                this.t = Math.min(1, this.t + dt * 2.2);
                if (this.clone)
                    this.clone.style.opacity = String(1 - this.t);
                this.sel.setAttribute("opacity", String(1 - this.t));
                this.cursor.place(d.left + d.width / 2, d.top + 14);
                this.cursor.setProgress(0.8 + this.t * 0.2);
                if (this.t >= 1) {
                    this.phase = "done";
                    completionBadge(ctx, d, this.color);
                    ctx.particles.burst(d.right, d.top, this.color, 0.7);
                    ctx.particles.ring(d.left + d.width / 2, d.top + d.height / 2, this.color, Math.max(d.width, d.height) * 0.55, 0.6, 1.2);
                    this.reveal.end();
                    this.cleanup();
                    this.finish(ctx, true);
                }
                return;
            }
        }
    }
    nextInlineEdit(ctx) {
        const next = this.edits.shift();
        if (!next) {
            this.phase = "merge";
            this.t = 0;
            return;
        }
        const node = firstTextNode(next.cloneEl);
        if (!node) {
            this.nextInlineEdit(ctx);
            return;
        }
        this.cursor.setStatus("editing copy");
        this.inlineEditor = new TextEditor(node, next.to, this.cursor, ctx, true);
    }
    cleanup() {
        this.clone?.remove();
        this.clone = null;
        this.inlineEditor?.destroy();
        this.inlineEditor = null;
    }
    cancel(ctx) {
        this.guide?.release();
        this.editTask?.cancel(ctx);
        this.reveal?.end();
        this.cleanup();
        super.cancel(ctx);
    }
    fastFinish(ctx) {
        this.guide?.release();
        this.editTask?.fastFinish(ctx);
        this.reveal?.end();
        this.cleanup();
        super.fastFinish(ctx);
    }
}
/* ------------------------------------------------------------------
 * CloneEditTask — Content Editor retypes fields on the overlay clone.
 * ------------------------------------------------------------------ */
export class CloneEditTask extends Task {
    constructor(cursor, queue) {
        super(cursor, null);
        this.queue = queue;
        this.label = "editing copy";
        this.editor = null;
    }
    start(ctx) {
        this.started = true;
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.next(ctx);
    }
    next(ctx) {
        const e = this.queue.shift();
        if (!e) {
            this.finish(ctx, true);
            return;
        }
        const node = e.cloneEl.isConnected ? firstTextNode(e.cloneEl) : null;
        if (!node) {
            this.next(ctx);
            return;
        }
        this.editor = new TextEditor(node, e.to, this.cursor, ctx);
    }
    update(dt, ctx) {
        if (!this.editor)
            return;
        if (this.editor.update(dt)) {
            this.editor = null;
            this.next(ctx);
        }
    }
    cancel(ctx) {
        this.editor?.destroy();
        this.editor = null;
        super.cancel(ctx);
    }
    fastFinish(ctx) {
        if (this.editor) {
            this.editor.node.data = this.editor.to;
            this.editor.destroy();
            this.editor = null;
        }
        for (const e of this.queue) {
            const n = firstTextNode(e.cloneEl);
            if (n)
                n.data = e.to;
        }
        this.queue = [];
        super.fastFinish(ctx);
    }
}
/* ------------------------------------------------------------------
 * PlacementGuideTask — Navigation Coordinator prepares a destination:
 * dashed placement outline + laser alignment guides + corner ticks.
 * ------------------------------------------------------------------ */
export class PlacementGuideTask extends Task {
    constructor(cursor, target) {
        super(cursor, null);
        this.target = target;
        this.label = "preparing destination";
        this.released = false;
        this.t = 0;
    }
    start(ctx) {
        this.started = true;
        const col = ctx.config.colors.engineer;
        this.g = svgEl("g", { class: "mhs-guide", opacity: 0 }, ctx.overlay.gGuides);
        this.own(this.g);
        this.hLine = svgEl("line", { stroke: col, "stroke-width": 1, "stroke-dasharray": "2 6", opacity: 0.55 }, this.g);
        this.vLine = svgEl("line", { stroke: col, "stroke-width": 1, "stroke-dasharray": "2 6", opacity: 0.55 }, this.g);
        this.outline = svgEl("path", { fill: "none", stroke: col, "stroke-width": 1.6, "stroke-dasharray": "8 5" }, this.g);
        this.g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, fill: "forwards" });
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        const b = ctx.geo.box(this.target);
        this.cursor.moveTo({ x: b.left, y: b.top }, travelSpeed(ctx) * 1.2);
    }
    release() {
        this.released = true;
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        if (!this.target.isConnected) {
            this.finish(ctx, false);
            return;
        }
        const b = ctx.geo.box(this.target);
        const r = borderRadii(this.target, b.width, b.height);
        this.outline.setAttribute("d", toSvgPath(roundedRectPerimeter(b.width, b.height, r, 0).map((p) => ({ x: p.x + b.left, y: p.y + b.top })), true));
        setAttrs(this.hLine, { x1: 0, x2: innerWidth, y1: b.top, y2: b.top });
        setAttrs(this.vLine, { x1: b.left, x2: b.left, y1: 0, y2: innerHeight });
        this.t += dt;
        this.outline.setAttribute("stroke-dashoffset", String(-this.t * 30));
        if (!this.cursor.moving) {
            this.cursor.place(b.left - 2 + Math.sin(this.t * 3) * 1.5, b.top - 2);
            this.cursor.setProgress(null);
        }
        if (this.released) {
            ctx.particles.sparks(b.left, b.top, { count: 4, color: ctx.config.colors.navigator, speed: 150, life: 0.3 });
            this.finish(ctx, true);
        }
        else if (this.t > 6) {
            this.finish(ctx, false);
        }
    }
}
