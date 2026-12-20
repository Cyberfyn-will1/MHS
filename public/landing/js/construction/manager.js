import { GeometryTracker, clamp, rand } from "./geometry.js";
import { Overlay } from "./overlay.js";
import { ParticleEngine } from "./particles.js";
import { CursorAgent } from "./cursor.js";
import { ScrollSynchroniser, PerformanceManager } from "./runtime.js";
import { RevealEngine } from "./reveal.js";
import { FrameTraceTask, ImageTask, TableTask, DividerTask, IconTask, ChartTask } from "./tasks/frameTasks.js";
import { TextTraceTask, TextEditTask } from "./tasks/textTasks.js";
import { CopyTransportTask } from "./tasks/transportTask.js";
import { InspectTask, RetraceTask, AlignCheckTask, SparkTask, CoordinateTask, SectionMarkerTask, NavLinksTask } from "./tasks/idleTasks.js";
const ROLES = ["architect", "typography", "engineer", "editor", "effects", "navigator"];
const PRIMARY = {
    frame: "architect",
    panel: "architect",
    button: "architect",
    image: "architect",
    table: "architect",
    chart: "architect",
    nav: "navigator",
    section: "navigator",
    text: "typography",
    icon: "effects",
    divider: "effects",
    input: "editor",
    edit: "editor",
};
/**
 * Who can take over a job if its specialist is busy. The chain ends with the
 * remaining workers so no task is ever stranded — but only after the primary
 * has been unavailable for a while (see the `waited` gate in schedule()).
 */
const FALLBACKS = {
    architect: ["navigator", "engineer", "effects", "typography", "editor"],
    typography: ["editor", "navigator", "architect", "effects", "engineer"],
    engineer: ["architect", "navigator", "effects", "typography", "editor"],
    editor: ["typography", "navigator", "architect", "effects", "engineer"],
    effects: ["navigator", "architect", "engineer", "typography", "editor"],
    navigator: ["effects", "architect", "engineer", "typography", "editor"],
};
function domPath(el) {
    const parts = [];
    let e = el;
    let depth = 0;
    while (e && e !== document.body && depth++ < 7) {
        const parent = e.parentElement;
        const idx = parent ? Array.prototype.indexOf.call(parent.children, e) : 0;
        parts.push(`${e.tagName.toLowerCase()}${idx}`);
        e = parent;
    }
    return parts.join(">");
}
export class ConstructionSystem {
    constructor(config) {
        this.geo = new GeometryTracker();
        /** Elements currently frozen because they scrolled out of sight (work resumes, never restarts). */
        this.frozen = new WeakSet();
        this.scroll = new ScrollSynchroniser();
        this.cursors = new Map();
        this.tasks = [];
        this.registry = new Map();
        this.doneKeys = new Map();
        this.raf = 0;
        this.last = 0;
        this.running = false;
        this.nextIdleAt = 0;
        this.regId = 0;
        this.hidden = false;
        this.onVisibility = () => {
            this.hidden = document.hidden;
            if (!this.hidden)
                this.last = performance.now();
        };
        this.onResize = () => this.particles.resize();
        /* ---------------- frame loop ---------------- */
        this.tick = (now) => {
            if (!this.running)
                return;
            this.raf = requestAnimationFrame(this.tick);
            if (this.hidden)
                return;
            const frameMs = now - this.last;
            const dt = clamp(frameMs / 1000, 0, 0.1); // low-FPS devices keep real-time pacing
            this.last = now;
            this.ctx.now = now;
            this.geo.beginFrame();
            const dy = this.scroll.update(dt, now);
            if (dy)
                this.particles.shift(0, -dy);
            if (this.perf.sample(frameMs, dt))
                this.applyPerf();
            this.schedule(now);
            this.idle(now);
            // run tasks
            for (const t of this.tasks) {
                try {
                    if (!t.started)
                        t.start(this.ctx);
                    else if (!t.done)
                        t.update(dt, this.ctx);
                }
                catch (err) {
                    console.warn("[MHS construction] task error", err);
                    t.cancel(this.ctx);
                }
            }
            if (this.tasks.some((t) => t.done))
                this.tasks = this.tasks.filter((t) => !t.done);
            // cursors
            const labels = this.config.showLabels;
            for (const c of this.cursors.values()) {
                if (!c.busy && c.state !== "hidden" && c.state !== "leaving") {
                    if (!c.idleSince)
                        c.idleSince = now;
                    else if (now - c.idleSince > 2200)
                        c.hide();
                }
                else
                    c.idleSince = 0;
                c.update(dt, now);
                c.render(labels);
            }
            this.particles.update(dt);
            this.particles.render();
        };
        this.config = config;
        this.overlay = new Overlay();
        this.particles = new ParticleEngine(this.overlay.canvas);
        this.revealEngine = new RevealEngine(this.overlay);
        this.perf = new PerformanceManager(config.intensity);
        this.applyPerf();
        for (const r of ROLES)
            this.cursors.set(r, new CursorAgent(r, config.colors[r], config.roleLabels[r], this.overlay));
        this.io = new IntersectionObserver((entries) => {
            const now = performance.now();
            for (const e of entries) {
                const reg = this.registry.get(e.target);
                if (!reg)
                    continue;
                const vis = e.isIntersecting && e.intersectionRatio > 0;
                if (vis && !reg.visible)
                    reg.visibleSince = now;
                reg.visible = vis;
            }
        }, { rootMargin: "40px 0px 40px 0px", threshold: [0, 0.05] });
        this.mo = new MutationObserver((muts) => {
            for (const m of muts) {
                if (m.target.closest?.("#mhs-overlay"))
                    continue;
                m.addedNodes.forEach((n) => n.nodeType === 1 && this.scan(n));
                m.removedNodes.forEach((n) => n.nodeType === 1 && this.unregisterTree(n));
            }
        });
        this.ctx = {
            geo: this.geo,
            overlay: this.overlay,
            particles: this.particles,
            scroll: this.scroll.state,
            config: this.config,
            perf: this.perf.state,
            now: 0,
            reveal: (el) => this.revealEngine.create(el),
            requestAssist: (role, factory, near) => this.requestAssist(role, factory, near),
            markDone: (entry) => this.markDone(entry),
            isDone: (el) => this.isDone(el),
            builtElements: () => this.builtElements(),
        };
        document.addEventListener("visibilitychange", this.onVisibility);
        addEventListener("resize", this.onResize, { passive: true });
    }
    /* ---------------- lifecycle ---------------- */
    start() {
        if (this.running)
            return;
        this.running = true;
        document.documentElement.classList.add("mhs-construction-on");
        this.scan(document.body);
        this.mo.observe(document.body, { childList: true, subtree: true });
        this.last = performance.now();
        this.nextIdleAt = this.last + 4000;
        this.raf = requestAnimationFrame(this.tick);
    }
    stop() {
        if (!this.running)
            return;
        this.running = false;
        cancelAnimationFrame(this.raf);
        this.mo.disconnect();
        for (const t of this.tasks)
            t.cancel(this.ctx);
        this.tasks = [];
        for (const [, reg] of this.registry)
            this.unregister(reg, false);
        this.registry.clear();
        document.querySelectorAll(".mhs-unbuilt,.mhs-pending,.mhs-materialize").forEach((e) => {
            e.classList.remove("mhs-unbuilt", "mhs-pending", "mhs-materialize");
            e.style.opacity = "";
            e.style.mask = "";
            e.style.webkitMask = "";
        });
        for (const c of this.cursors.values())
            c.forceHide();
        this.particles.clear();
        this.particles.render();
        for (const g of [this.overlay.gBlueprint, this.overlay.gTraces, this.overlay.gGuides, this.overlay.gSelection])
            g.replaceChildren();
        this.overlay.html.replaceChildren();
        document.documentElement.classList.remove("mhs-construction-on");
    }
    destroy() {
        this.stop();
        this.io.disconnect();
        this.geo.destroy();
        this.scroll.destroy();
        document.removeEventListener("visibilitychange", this.onVisibility);
        removeEventListener("resize", this.onResize);
        for (const c of this.cursors.values())
            c.destroy();
        this.overlay.destroy();
    }
    setConfig(patch) {
        Object.assign(this.config, patch);
        if (patch.intensity) {
            this.perf.setIntensity(patch.intensity);
            this.applyPerf();
        }
    }
    /** Public FX hook (used by the cube and page transitions). */
    burstAt(x, y, color, scale = 1) {
        this.particles.burst(x, y, color, scale);
    }
    applyPerf() {
        this.particles.budget = this.perf.state.maxParticles;
        this.particles.glow = this.perf.state.glow;
    }
    /* ---------------- registry / TaskPlanner ---------------- */
    scan(root) {
        if (root.closest("#mhs-overlay, #mhs-cube"))
            return;
        const list = [];
        if (root.matches("[data-mhs],[data-mhs-edit],[data-mhs-section]"))
            list.push(root);
        root.querySelectorAll("[data-mhs],[data-mhs-edit],[data-mhs-section]").forEach((e) => list.push(e));
        for (const el of list)
            this.register(el);
    }
    register(el) {
        if (this.registry.has(el) || el.closest("#mhs-overlay, #mhs-cube"))
            return;
        let kindX;
        if (el.dataset.mhsSection !== undefined && el.dataset.mhs === undefined)
            kindX = "section";
        else if (el.dataset.mhsEdit !== undefined && el.dataset.mhs === undefined)
            kindX = "edit";
        else
            kindX = el.dataset.mhs || "frame";
        if (!(kindX in PRIMARY))
            kindX = "frame";
        let edit;
        if (el.dataset.mhsEdit) {
            try {
                const parsed = JSON.parse(el.dataset.mhsEdit);
                edit = Array.isArray(parsed) ? parsed.map(String) : [String(parsed)];
            }
            catch {
                edit = [el.dataset.mhsEdit];
            }
        }
        const key = `${location.hash || "/"}|${kindX}|${el.id || el.dataset.mhsKey || domPath(el)}`;
        const doneAt = this.doneKeys.get(key);
        const recentlyDone = doneAt !== undefined && performance.now() - doneAt < 90000;
        const reg = {
            id: ++this.regId,
            el,
            kind: (kindX === "edit" || kindX === "section" ? "frame" : kindX),
            kindX,
            key,
            status: recentlyDone ? "done" : "pending",
            copyFrom: el.dataset.mhsCopyFrom,
            edit,
            after: el.dataset.mhsAfter,
            role: el.dataset.mhsRole || undefined,
            section: el.dataset.mhsSection,
            visible: false,
            visibleSince: 0,
            priority: 0,
        };
        this.registry.set(el, reg);
        this.io.observe(el);
        this.geo.observe(el, () => {
            /* geometry invalidated by GeometryTracker */
        });
        // nothing is visible until a cursor has drawn it (section markers are not content)
        if (reg.status === "pending" && kindX !== "section")
            el.classList.add("mhs-unbuilt");
    }
    unregisterTree(root) {
        for (const [el, reg] of this.registry)
            if (root === el || root.contains(el))
                this.unregister(reg, true);
    }
    unregister(reg, removeFromMap) {
        if (reg.task && !reg.task.done) {
            reg.task.cancel(this.ctx);
            this.tasks = this.tasks.filter((t) => t !== reg.task);
        }
        this.io.unobserve(reg.el);
        this.geo.unobserve(reg.el);
        reg.el.classList.remove("mhs-pending", "mhs-unbuilt");
        reg.el.style.opacity = "";
        reg.el.style.mask = "";
        reg.el.style.webkitMask = "";
        if (removeFromMap)
            this.registry.delete(reg.el);
    }
    markDone(reg) {
        if (reg.status === "done")
            return;
        reg.status = "done";
        reg.task = undefined;
        reg.el.classList.remove("mhs-pending", "mhs-unbuilt");
        reg.el.style.opacity = "";
        this.frozen.delete(reg);
        reg.el.classList.add("mhs-built");
        this.doneKeys.set(reg.key, performance.now());
    }
    isDone(el) {
        if (!el)
            return true;
        const r = this.registry.get(el);
        return !r || r.status === "done";
    }
    builtElements() {
        const out = [];
        for (const [el, r] of this.registry) {
            if (r.status === "done" && r.visible && r.kindX !== "edit" && r.kindX !== "section" && r.kindX !== "divider" && !r.el.classList.contains("mhs-unbuilt")) {
                const b = this.geo.box(el);
                if (b.width > 40 && b.height > 20 && this.geo.inViewport(b, -10))
                    out.push(el);
            }
        }
        return out;
    }
    /* ---------------- scheduling ---------------- */
    createTask(cursor, reg) {
        if (reg.copyFrom && reg.kindX !== "edit")
            return new CopyTransportTask(cursor, reg);
        switch (reg.kindX) {
            case "text":
                return new TextTraceTask(cursor, reg);
            case "edit":
                return new TextEditTask(cursor, reg);
            case "image":
                return new ImageTask(cursor, reg);
            case "table":
                return new TableTask(cursor, reg);
            case "divider":
                return new DividerTask(cursor, reg);
            case "icon":
                return new IconTask(cursor, reg);
            case "chart":
                return new ChartTask(cursor, reg);
            case "nav":
                return Math.random() < 0.5 ? new NavLinksTask(cursor, reg) : new FrameTraceTask(cursor, reg, "nav");
            case "section":
                return new SectionMarkerTask(cursor, reg.el, reg.section || "Section");
            case "frame":
            case "panel":
            case "button":
            case "input":
            default:
                return new FrameTraceTask(cursor, reg, reg.kindX);
        }
    }
    requestAssist(role, factory, near, also = []) {
        if (!this.perf.activeRoles().includes(role))
            return null;
        const order = [role, ...also].filter((r) => this.perf.activeRoles().includes(r));
        let c = null;
        for (const r of order) {
            const cand = this.cursors.get(r);
            if (!cand.busy) {
                c = cand;
                break;
            }
            const t = this.tasks.find((t) => t.cursor === cand);
            if (t?.idle) {
                t.cancel(this.ctx);
                this.tasks = this.tasks.filter((x) => x !== t);
                c = cand;
                break;
            }
        }
        if (!c)
            return null;
        const task = factory(c);
        if (c.state === "hidden")
            c.appear(near);
        c.busy = true;
        this.tasks.push(task);
        return task;
    }
    schedule(now) {
        const s = this.scroll.state;
        const active = this.perf.activeRoles();
        const vh = this.geo.vh;
        const focusY = vh * 0.42 + s.direction * s.tempo * vh * 0.3;
        const candidates = [];
        const timeout = this.config.pendingTimeoutSec * 1000;
        for (const [el, reg] of this.registry) {
            if (reg.status === "done")
                continue;
            if (reg.status === "active") {
                const task = reg.task;
                if (task && !task.done) {
                    const box = this.geo.box(el);
                    const visible = this.geo.inViewport(box, 60);
                    if (visible) {
                        // back in sight → resume exactly where it stopped (never restarts)
                        if (task.paused) {
                            this.frozen.delete(reg);
                            if (task.cursor.busy && this.tasks.some((t) => t !== task && !t.done && t.cursor === task.cursor)) {
                                const free = Array.from(this.cursors.values()).find((c) => !c.busy && c.state !== "hidden");
                                if (free)
                                    task.thaw(free);
                                else
                                    continue; // wait for a worker to become available
                            }
                            else
                                task.thaw(task.cursor);
                        }
                    }
                    else {
                        // scrolled away mid-work: freeze (progress is kept) and free the worker for
                        // other duties; the remainder is hurried so nothing stays half-built.
                        task.freeze();
                        this.frozen.add(reg);
                        if (now - reg.visibleSince > timeout)
                            task.fastFinish(this.ctx);
                    }
                }
                continue;
            }
            if (!reg.visible)
                continue;
            if (reg.visible && now - reg.visibleSince > timeout && reg.kindX !== "section" && reg.kindX !== "edit") {
                this.markDone(reg);
                continue;
            }
            if (reg.after && !this.isDone(document.querySelector(reg.after)))
                continue;
            if (reg.copyFrom) {
                const src = document.querySelector(reg.copyFrom);
                if (src && !this.isDone(src))
                    continue;
            }
            const b = this.geo.box(el);
            if (b.width < 2 || b.height < 2)
                continue;
            // only work inside the visitor's sight; below-the-fold work waits for the scroll
            if (!this.geo.inViewport(b, 30))
                continue;
            const cy = b.top + b.height / 2;
            reg.priority = Math.abs(cy - focusY) + (reg.kindX === "section" ? -3000 : reg.kindX === "nav" ? -2000 : reg.kindX === "edit" ? 800 : 0);
            candidates.push(reg);
        }
        if (!candidates.length)
            return;
        const running = this.tasks.filter((t) => !t.idle && !t.done && !t.paused);
        const backlog = candidates.length;
        // a backlog means more workers join in — never faster workers (speed is constant)
        const maxConcurrent = Math.min(this.perf.state.maxCursors, 2 + Math.min(backlog, this.perf.state.maxCursors - 1));
        // expensive work (component transport) is weighted, but must not starve the team
        const maxLoad = maxConcurrent + 2;
        const loadNow = running.reduce((a, t) => a + t.cost, 0);
        if (loadNow >= maxLoad)
            return;
        candidates.sort((a, b) => a.priority - b.priority);
        let load = loadNow;
        for (const reg of candidates) {
            if (load >= maxLoad)
                break;
            const primary = reg.role || (reg.copyFrom && reg.kindX !== "edit" ? "engineer" : PRIMARY[reg.kindX]);
            const order = [primary, ...FALLBACKS[primary]].filter((r) => active.includes(r));
            let chosen = null;
            for (let i = 0; i < order.length; i++) {
                const c = this.cursors.get(order[i]);
                const waited = now - reg.visibleSince;
                // specialists first; helpers only step in once the element has waited a while
                if (i > 0 && waited < 2500)
                    break;
                if (!c.busy) {
                    chosen = c;
                    break;
                }
                const t = this.tasks.find((t) => t.cursor === c);
                if (t?.idle) {
                    t.cancel(this.ctx);
                    this.tasks = this.tasks.filter((x) => x !== t);
                    chosen = c;
                    break;
                }
            }
            if (!chosen)
                continue;
            const b = this.geo.box(reg.el);
            const task = this.createTask(chosen, reg);
            reg.task = task;
            reg.status = "active";
            if (chosen.state === "hidden" || chosen.state === "leaving")
                chosen.appear({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
            chosen.busy = true;
            this.tasks.push(task);
            running.push(task);
            load += task.cost;
        }
    }
    /* ---------------- idle activities ---------------- */
    idle(now) {
        const s = this.scroll.state;
        if (now < this.nextIdleAt)
            return;
        this.nextIdleAt = now + rand(3200, 7500);
        if (s.idleFor < 2.5)
            return;
        const pending = Array.from(this.registry.values()).some((r) => r.visible && r.status !== "done");
        if (pending)
            return;
        const idleActive = this.tasks.filter((t) => t.idle).length;
        if (idleActive >= 2)
            return;
        const built = this.builtElements();
        if (!built.length)
            return;
        const free = this.perf.activeRoles().map((r) => this.cursors.get(r)).filter((c) => !c.busy);
        if (!free.length)
            return;
        const c = free[Math.floor(Math.random() * free.length)];
        const pick = () => built[Math.floor(Math.random() * built.length)];
        let task = null;
        switch (c.role) {
            case "architect":
                task = Math.random() < 0.5 ? new InspectTask(c, pick()) : new RetraceTask(c, pick());
                break;
            case "typography": {
                const texts = built.filter((e) => this.registry.get(e)?.kindX === "text");
                task = new InspectTask(c, texts.length ? texts[Math.floor(Math.random() * texts.length)] : pick());
                break;
            }
            case "engineer": {
                const a = pick();
                const sib = built.filter((e) => e !== a && e.parentElement === a.parentElement);
                task = sib.length ? new AlignCheckTask(c, a, sib[Math.floor(Math.random() * sib.length)]) : new InspectTask(c, a);
                break;
            }
            case "editor":
                task = new InspectTask(c, pick());
                break;
            case "effects":
                task = new SparkTask(c, pick());
                break;
            case "navigator": {
                const visible = Array.from(this.cursors.values()).filter((o) => o !== c && o.visible);
                task = visible.length ? new CoordinateTask(c, visible[Math.floor(Math.random() * visible.length)]) : new RetraceTask(c, pick());
                break;
            }
        }
        if (!task)
            return;
        const b = this.geo.box(pick());
        if (c.state === "hidden" || c.state === "leaving")
            c.appear({ x: b.left, y: b.top });
        c.busy = true;
        this.tasks.push(task);
    }
}
