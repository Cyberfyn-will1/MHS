import { layoutTextOutlines, contoursToSvg } from "../glyphs.js";
import { slicePath, dist, rand } from "../geometry.js";
import { svgEl, setAttrs } from "../overlay.js";
import { Task, Group, tracePair, advance, detailed, travelSpeed, viewportPoint, pointAt, toSvgPath } from "./base.js";
/* ------------------------------------------------------------------
 * TextTraceTask — Typography Specialist
 * Traces each glyph's real contours at its displayed position, fills
 * the letter in its real colour, assembles words with a subtle pop,
 * and finishes with an underline sweep. Detail adapts to tempo:
 *   idle/slow  → all contours (incl. counters), embers at the nib
 *   medium     → outer contour only
 *   fast       → sweep reveal (no racing)
 * ------------------------------------------------------------------ */
export class TextTraceTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "tracing letters";
        this.letters = [];
        this.li = 0;
        this.ci = 0;
        this.d = 0;
        this.w = 0;
        this.h = 0;
        this.letterD = "";
        this.fills = [];
        this.wordStart = 0;
        this.phase = "approach";
        this.emberAcc = 0;
        this.color = "#a855f7";
        /** px/s normalised so every letter takes roughly the same time regardless of font size. */
        this.speed = 1400;
    }
    layout(ctx) {
        const el = this.entry.el;
        this.box = ctx.geo.box(el);
        this.w = this.box.width;
        this.h = this.box.height;
        this.letters = layoutTextOutlines(el, this.box, ctx.perf.tier === "low" ? 48 : 96);
        const avg = this.letters.length ? this.letters.reduce((a, l) => a + l.paths[0].length, 0) / this.letters.length : 120;
        // ~6 letters/s for short labels, up to ~9 letters/s for long headings
        const perSec = this.letters.length > 24 ? 13 : this.letters.length > 12 ? 10 : 7;
        this.speed = Math.max(ctx.config.speeds.glyph, avg * perSec);
    }
    start(ctx) {
        this.started = true;
        const el = this.entry.el;
        this.color = ctx.config.colors.typography;
        this.layout(ctx);
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        if (this.letters.length === 0) {
            this.finish(ctx, false);
            return;
        }
        this.group = new Group(ctx.overlay.gTraces, "mhs-trace mhs-trace-text");
        this.own(this.group.g);
        this.outline = tracePair(this.group.g, this.color, 1.4);
        // the real text stays hidden until every letter has been drawn
        this.reveal = ctx.reveal(el);
        this.reveal.start();
        this.lettersG = new Group(ctx.overlay.gTraces, "mhs-trace-letters");
        this.own(this.lettersG.g);
        const s = this.letters[0].contours[0][0];
        this.cursor.moveTo(viewportPoint(this.box, s), travelSpeed(ctx), () => (this.phase = "trace"));
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        const box = ctx.geo.box(this.entry.el);
        if (Math.abs(box.width - this.w) > 1 || Math.abs(box.height - this.h) > 1) {
            // text re-wrapped — re-measure glyph positions and continue where we were
            const li = this.li;
            this.layout(ctx);
            this.li = Math.min(li, this.letters.length);
            this.ci = 0;
            this.d = 0;
            this.letterD = "";
            for (const f of this.fills)
                f.remove();
            this.fills = [];
            this.lettersG.g.replaceChildren();
            for (let i = 0; i < this.li; i++)
                this.addFill(ctx, i, false);
            if (this.li >= this.letters.length) {
                this.complete(ctx);
                return;
            }
        }
        this.box = box;
        this.group.sync(box);
        if (this.lettersG)
            this.lettersG.sync(box);
        if (this.phase === "approach" || this.phase === "hop") {
            if (!this.cursor.moving)
                this.phase = "trace";
            else
                return;
        }
        if (this.phase !== "trace")
            return;
        // very fast scrolling: reveal without tracing (never race)
        if (ctx.scroll.tempo > 0.72) {
            let n = 3;
            while (n-- > 0 && this.li < this.letters.length) {
                this.addFill(ctx, this.li, false);
                this.li++;
            }
            if (this.li >= this.letters.length)
                this.complete(ctx);
            else {
                const s = this.letters[this.li].contours[0][0];
                this.cursor.place(box.left + s.x, box.top + s.y);
            }
            return;
        }
        const letter = this.letters[this.li];
        // counters (inner contours) are traced only for short, detailed work; fills are evenodd so holes always render correctly
        const contours = detailed(ctx) && this.letters.length <= 20 ? letter.paths : [letter.paths[0]];
        const path = contours[Math.min(this.ci, contours.length - 1)];
        this.d += advance(ctx, dt, this.speed, 1.0);
        const L = path.length || 1;
        const dd = Math.min(this.d, L);
        const p = pointAt(path, dd);
        this.cursor.place(box.left + p.x, box.top + p.y);
        this.outline.set(this.letterD + toSvgPath(slicePath(path, dd)));
        this.cursor.setProgress((this.li + (this.ci + dd / L) / contours.length) / this.letters.length);
        this.emberAcc += dt;
        if (this.emberAcc > 0.045 && detailed(ctx)) {
            this.emberAcc = 0;
            ctx.particles.embers(box.left + p.x, box.top + p.y, { count: 1, color: this.color, speed: 22, life: 0.4, size: 1 });
        }
        if (this.d >= L) {
            this.letterD += toSvgPath(path.points, true);
            this.ci++;
            this.d = 0;
            if (this.ci >= contours.length) {
                this.addFill(ctx, this.li, true);
                this.li++;
                this.ci = 0;
                this.letterD = "";
                this.outline.set("");
                if (this.li >= this.letters.length) {
                    this.complete(ctx);
                    return;
                }
                const s = this.letters[this.li].contours[0][0];
                const target = viewportPoint(box, s);
                // adjacent letters: step straight to the next glyph; new word/line: a quick hop
                if (dist(target, this.cursor.pos) > 70) {
                    this.phase = "hop";
                    this.cursor.moveTo(target, 3600, () => (this.phase = "trace"));
                }
                else
                    this.cursor.place(target.x, target.y);
            }
        }
    }
    addFill(ctx, i, effects) {
        const L = this.letters[i];
        // the outline is complete → the letter itself appears at its exact position
        const t = svgEl("text", {
            x: L.x,
            y: L.baseline,
            fill: L.color,
            "font-family": L.fontFamily,
            "font-size": L.fontSize,
            "font-weight": L.fontWeight,
            "font-style": L.fontStyle,
            "text-anchor": "start",
            class: "mhs-letter",
        }, this.lettersG.g);
        t.textContent = L.char;
        t.style.transformBox = "fill-box";
        t.style.transformOrigin = "bottom center";
        t.animate([{ opacity: 0, transform: "scale(1.08)" }, { opacity: 1, transform: "scale(1)" }], { duration: 190, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" });
        this.own(t);
        this.fills.push(t);
        const glow = svgEl("path", { d: contoursToSvg(L.contours), fill: this.color, "fill-rule": "evenodd", opacity: 0.5 }, this.group.g);
        glow.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: 460, fill: "forwards" }).onfinish = () => glow.remove();
        const cx = this.box.left + (L.bbox.left + L.bbox.right) / 2;
        const cy = this.box.top + (L.bbox.top + L.bbox.bottom) / 2;
        if (effects)
            ctx.particles.flash(cx, cy, this.color, 6, 0.16);
        // word assembled?
        const last = i === this.letters.length - 1 || this.letters[i + 1].wordIndex !== L.wordIndex;
        if (last) {
            const word = this.fills.slice(this.wordStart, i + 1);
            for (const f of word) {
                f.style.transformBox = "fill-box";
                f.style.transformOrigin = "center";
                f.animate([{ transform: "scale(1)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
            }
            if (effects)
                ctx.particles.embers(cx, cy, { count: 3, color: this.color, speed: 45, life: 0.6 });
            this.wordStart = i + 1;
        }
    }
    complete(ctx) {
        this.phase = "done";
        // swap the drawn letters for the real text node (identical position & glyph)
        const lf = this.lettersG.g;
        this.disown(lf);
        lf.style.transition = "opacity .18s ease";
        requestAnimationFrame(() => (lf.style.opacity = "0"));
        setTimeout(() => lf.remove(), 220);
        this.reveal.end(this.color);
        const first = this.letters[0].bbox;
        let right = -Infinity;
        let bottom = -Infinity;
        for (const L of this.letters) {
            if (L.bbox.right > right)
                right = L.bbox.right;
            if (L.bbox.bottom > bottom)
                bottom = L.bbox.bottom;
        }
        // underline sweep as a completion indicator (first line only)
        const firstBottom = first.bottom;
        const y = firstBottom + 4;
        const x2 = Math.min(right, this.w);
        const u = svgEl("line", { x1: first.left, y1: y, x2: first.left, y2: y, stroke: this.color, "stroke-width": 2, "stroke-linecap": "round", opacity: 0.9 }, this.group.g);
        u.animate([{ x2: first.left }, { x2 }], { duration: 420, easing: "ease-out", fill: "forwards" });
        ctx.particles.burst(this.cursor.pos.x, this.cursor.pos.y, this.color, 0.6);
        this.finish(ctx, true);
    }
}
/* ------------------------------------------------------------------
 * TextEditor — the realistic select → backspace → retype primitive.
 * Works on a single Text node (demo copy or an overlay clone).
 * ------------------------------------------------------------------ */
export class TextEditor {
    constructor(node, to, cursor, ctx, 
    /** clone fields are retyped briskly — the selection/transport is the story here */
    fast = false) {
        this.node = node;
        this.to = to;
        this.cursor = cursor;
        this.ctx = ctx;
        this.fast = fast;
        this.phase = "approach";
        this.t = 0;
        this.wait = 0;
        this.typed = 0;
        this.range = document.createRange();
        this.selT = 0;
        this.blink = 0;
        this.hl = svgEl("g", { class: "mhs-edit-hl" }, ctx.overlay.gSelection);
        this.caret = svgEl("rect", { width: 1.8, height: 16, fill: ctx.config.colors.editor, opacity: 0 }, ctx.overlay.gSelection);
        this.initialLen = node.data.length;
        const c = this.caretRect();
        this.cursor.moveTo({ x: c.x, y: c.y }, ctx.config.speeds.travel, () => (this.phase = "select"));
    }
    parentEl() {
        return this.node.parentElement;
    }
    caretRect() {
        const len = this.node.data.length;
        const p = this.parentEl();
        try {
            if (len > 0) {
                this.range.setStart(this.node, len - 1);
                this.range.setEnd(this.node, len);
                const r = this.range.getBoundingClientRect();
                if (r.height > 0)
                    return { x: r.right, y: r.top, h: r.height };
            }
            if (p) {
                this.range.selectNodeContents(p);
                const r = this.range.getBoundingClientRect();
                const cs = getComputedStyle(p);
                const fs = parseFloat(cs.fontSize) || 16;
                const align = cs.textAlign;
                const x = align === "center" ? r.left + r.width / 2 : align === "right" || align === "end" ? r.right - parseFloat(cs.paddingRight) : r.left + parseFloat(cs.paddingLeft);
                return { x, y: r.top + (r.height - fs * 1.2) / 2, h: fs * 1.2 };
            }
        }
        catch {
            /* node detached */
        }
        return { x: this.cursor.pos.x, y: this.cursor.pos.y, h: 16 };
    }
    lineRects() {
        if (!this.node.data.length)
            return [];
        try {
            this.range.selectNodeContents(this.node);
            return Array.from(this.range.getClientRects());
        }
        catch {
            return [];
        }
    }
    drawHighlight(frac) {
        const rects = this.lineRects();
        while (this.hl.childNodes.length > rects.length)
            this.hl.lastChild.remove();
        while (this.hl.childNodes.length < rects.length)
            svgEl("rect", { rx: 2, fill: this.ctx.config.colors.editor, opacity: 0.28 }, this.hl);
        rects.forEach((r, i) => {
            const n = this.hl.childNodes[i];
            const w = i === rects.length - 1 ? r.width * frac : r.width;
            setAttrs(n, { x: r.left, y: r.top, width: Math.max(0, w), height: r.height });
        });
    }
    placeCaret() {
        const c = this.caretRect();
        setAttrs(this.caret, { x: c.x, y: c.y, height: c.h, opacity: this.blink < 0.5 ? 1 : 0.15 });
        this.cursor.place(c.x, c.y);
        return c;
    }
    /** @returns true when finished */
    update(dt) {
        const ctx = this.ctx;
        if (!this.node.isConnected) {
            this.phase = "done";
        }
        this.blink = (this.blink + dt * 1.6) % 1;
        const tempo = 1 + ctx.scroll.tempo * 1.5;
        switch (this.phase) {
            case "approach":
                if (!this.cursor.moving)
                    this.phase = "select";
                return false;
            case "select": {
                this.selT += dt * 3 * tempo;
                this.drawHighlight(Math.min(1, this.selT));
                this.placeCaret();
                this.cursor.setStatus("selecting text");
                if (this.selT >= (this.fast ? 0.85 : 1.3)) {
                    this.phase = "delete";
                    this.wait = 0;
                }
                return false;
            }
            case "delete": {
                this.cursor.setStatus("deleting");
                this.wait -= dt * 1000 * tempo * (this.fast ? 1.8 : 1);
                const c = this.placeCaret();
                this.drawHighlight(1);
                if (this.wait <= 0) {
                    if (this.node.data.length === 0) {
                        this.phase = "pause";
                        this.wait = 200;
                        this.hl.replaceChildren();
                        return false;
                    }
                    this.node.data = this.node.data.slice(0, -1);
                    const prog = 1 - this.node.data.length / Math.max(1, this.initialLen);
                    this.wait = Math.max(12, ctx.config.speeds.deleteMs * (1 - prog * 0.55) * (this.fast ? 0.6 : 1)) * rand(0.8, 1.2);
                    ctx.particles.embers(c.x, c.y + c.h / 2, { count: 1, color: ctx.config.colors.delete, speed: 60, life: 0.45, size: 1.3, gravity: 80 });
                    if (Math.random() < 0.18)
                        ctx.particles.sparks(c.x, c.y + c.h / 2, { count: 2, color: ctx.config.colors.delete, speed: 120, life: 0.25, size: 1.2 });
                }
                return false;
            }
            case "pause":
                this.placeCaret();
                this.wait -= dt * 1000;
                if (this.wait <= 0) {
                    this.phase = "type";
                    this.wait = 0;
                    this.cursor.setStatus("typing");
                }
                return false;
            case "type": {
                this.wait -= dt * 1000 * tempo * (this.fast ? 1.8 : 1);
                const c = this.placeCaret();
                if (this.wait <= 0) {
                    if (this.typed >= this.to.length) {
                        this.phase = "settle";
                        this.t = 0;
                        return false;
                    }
                    const ch = this.to[this.typed++];
                    this.node.data += ch;
                    let ms = ctx.config.speeds.typeMs * rand(0.55, 1.5) * (this.fast ? 0.55 : 1);
                    if (ch === " ")
                        ms += 70;
                    if (/[.,!?;:]/.test(ch))
                        ms += 150;
                    if (Math.random() < 0.04)
                        ms += 220;
                    this.wait = ms;
                    const nc = this.caretRect();
                    ctx.particles.sparks(nc.x, nc.y + nc.h / 2, { count: 1, color: ctx.config.colors.spark, speed: 80, life: 0.22, size: 1.1, gravity: 300 });
                    if (ch === " ")
                        ctx.particles.flash(c.x, c.y + c.h / 2, ctx.config.colors.editor, 5, 0.12);
                }
                return false;
            }
            case "settle":
                this.t += dt;
                this.placeCaret();
                this.cursor.setStatus("done");
                if (this.t > (this.fast ? 0.2 : 0.45))
                    this.phase = "done";
                return false;
            case "done":
                this.destroy();
                return true;
        }
    }
    destroy() {
        this.hl.remove();
        this.caret.remove();
    }
}
/* ------------------------------------------------------------------
 * TextEditTask — Content Editor rewrites explicitly-marked demo copy.
 * Never touches real records: only elements carrying data-mhs-edit.
 * ------------------------------------------------------------------ */
export class TextEditTask extends Task {
    constructor() {
        super(...arguments);
        this.label = "editing content";
        this.editor = null;
        this.reveal = null;
    }
    start(ctx) {
        this.started = true;
        const el = this.entry.el;
        const node = firstTextNode(el);
        const options = (this.entry.edit || []).filter((s) => s.length > 0);
        if (!node || options.length === 0) {
            this.finish(ctx, false);
            return;
        }
        const current = node.data;
        // the demo copy becomes visible as the editor arrives, then it is rewritten
        const r = ctx.reveal(el);
        r.start();
        r.fill(`M0 0H${ctx.geo.box(el).width}V${ctx.geo.box(el).height}H0Z`);
        this.reveal = r;
        const idx = parseInt(el.dataset.mhsEditIdx || "-1", 10);
        let next = (idx + 1) % options.length;
        if (options[next] === current && options.length > 1)
            next = (next + 1) % options.length;
        el.dataset.mhsEditIdx = String(next);
        this.cursor.busy = true;
        this.cursor.setStatus(this.label);
        this.editor = new TextEditor(node, options[next], this.cursor, ctx);
    }
    update(dt, ctx) {
        if (this.paused) {
            this.cursor.stop();
            return;
        }
        if (!this.editor)
            return;
        this.cursor.setProgress(this.editor.phase === "type" ? 0.6 : this.editor.phase === "delete" ? 0.3 : 0.9);
        if (this.editor.update(dt)) {
            const el = this.entry.el;
            const b = ctx.geo.box(el);
            ctx.particles.ring(b.left + b.width / 2, b.top + b.height / 2, ctx.config.colors.editor, Math.max(b.width, 60) * 0.6, 0.5, 1.2);
            this.editor = null;
            this.reveal?.end();
            this.reveal = null;
            this.finish(ctx, true);
        }
    }
    cancel(ctx) {
        this.editor?.destroy();
        this.editor = null;
        this.reveal?.end();
        this.reveal = null;
        super.cancel(ctx);
    }
    fastFinish(ctx) {
        // complete the text instantly so the copy is never left half-typed
        if (this.editor) {
            this.editor.node.data = this.editor.to;
            this.editor.destroy();
            this.editor = null;
        }
        this.reveal?.end();
        this.reveal = null;
        super.fastFinish(ctx);
    }
}
export function firstTextNode(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
    });
    return walker.nextNode();
}
