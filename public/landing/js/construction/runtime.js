import { clamp, lerp } from "./geometry.js";
/* ------------------------------------------------------------------
 * ScrollSynchroniser — the pacing heart of the system.
 * Tracks real scroll position, smoothed velocity, direction, nested
 * scroller activity and idle time; derives a 0..1 "tempo" that every
 * task uses to adapt detail and speed.
 * ------------------------------------------------------------------ */
export class ScrollSynchroniser {
    constructor() {
        this.state = {
            y: scrollY,
            velocity: 0,
            speed: 0,
            direction: 0,
            isScrolling: false,
            lastScrollAt: 0,
            frameDelta: 0,
            tempo: 0,
            idleFor: 0,
        };
        this.lastY = scrollY;
        this.nestedAt = -1e9;
        this.nestedPos = new WeakMap();
        this.nestedDelta = 0;
        this.pointerAt = 0;
        this.onScroll = (e) => {
            const t = e.target;
            if (t && t !== document && t instanceof Element) {
                const pos = t.scrollTop + t.scrollLeft;
                const prev = this.nestedPos.get(t) ?? pos;
                this.nestedDelta += Math.abs(pos - prev);
                this.nestedPos.set(t, pos);
                this.nestedAt = performance.now();
            }
        };
        this.onPointer = () => {
            this.pointerAt = performance.now();
        };
        addEventListener("scroll", this.onScroll, { passive: true, capture: true });
        addEventListener("pointermove", this.onPointer, { passive: true });
        addEventListener("touchmove", this.onPointer, { passive: true });
    }
    update(dt, now) {
        const s = this.state;
        const y = scrollY;
        const dy = y - this.lastY;
        this.lastY = y;
        s.y = y;
        const nested = this.nestedDelta;
        this.nestedDelta = 0;
        s.frameDelta = dy + (dy === 0 ? nested * Math.sign(nested) : 0);
        const moved = Math.abs(dy) > 0 || nested > 0;
        if (moved)
            s.lastScrollAt = now;
        const vInst = dt > 0 ? (Math.abs(dy) > 0 ? dy / dt : nested / dt) : 0;
        const k = 1 - Math.exp(-dt * 9);
        s.velocity = lerp(s.velocity, vInst, k);
        if (!moved && Math.abs(s.velocity) < 8)
            s.velocity = 0;
        s.speed = Math.abs(s.velocity);
        s.direction = s.velocity > 20 ? 1 : s.velocity < -20 ? -1 : 0;
        s.isScrolling = now - s.lastScrollAt < 140 || now - this.nestedAt < 140;
        const tempoTarget = clamp(s.speed / 2300, 0, 1);
        // tempo rises quickly, decays gently so the team eases back into detail
        s.tempo = tempoTarget > s.tempo ? lerp(s.tempo, tempoTarget, 1 - Math.exp(-dt * 14)) : lerp(s.tempo, tempoTarget, 1 - Math.exp(-dt * 4));
        const lastActivity = Math.max(s.lastScrollAt, this.pointerAt, this.nestedAt);
        s.idleFor = Math.max(0, (now - lastActivity) / 1000);
        // scrolling idle (for idle activities) ignores pointer, but pointer activity still counts as "present"
        s.idleFor = Math.max(0, (now - Math.max(s.lastScrollAt, this.nestedAt)) / 1000);
        return dy;
    }
    destroy() {
        removeEventListener("scroll", this.onScroll, { capture: true });
        removeEventListener("pointermove", this.onPointer);
        removeEventListener("touchmove", this.onPointer);
    }
}
/* ------------------------------------------------------------------
 * PerformanceManager — device tiering + adaptive runtime budgets.
 * ------------------------------------------------------------------ */
export class PerformanceManager {
    constructor(intensity) {
        this.intensity = intensity;
        this.frameAcc = 0;
        this.frameN = 0;
        this.slowFor = 0;
        this.fastFor = 0;
        this.downgraded = 0;
        const nav = navigator;
        const cores = nav.hardwareConcurrency || 4;
        const mem = nav.deviceMemory || 4;
        const isTouch = matchMedia("(pointer: coarse)").matches;
        const isSmall = innerWidth < 768;
        let tier = cores >= 8 && mem >= 8 && !isSmall ? "high" : cores >= 4 && mem >= 4 ? "medium" : "low";
        if (isSmall && tier === "high")
            tier = "medium";
        if (intensity !== "auto")
            tier = intensity;
        this.baseTier = tier;
        this.state = { tier, maxParticles: 0, maxCursors: 0, glow: true, isTouch, isSmall, fps: 60 };
        this.apply(tier);
    }
    apply(tier) {
        const s = this.state;
        s.tier = tier;
        s.maxParticles = tier === "high" ? 320 : tier === "medium" ? 170 : 70;
        s.maxCursors = tier === "high" ? 6 : tier === "medium" ? 4 : 3;
        s.glow = tier === "high";
    }
    setIntensity(i) {
        this.intensity = i;
        const auto = this.baseTier;
        this.apply(i === "auto" ? auto : i);
        this.downgraded = 0;
    }
    /** Roles active at the current tier (others' work is picked up by fallbacks). */
    activeRoles() {
        const t = this.state.tier;
        if (t === "high")
            return ["architect", "typography", "engineer", "editor", "effects", "navigator"];
        if (t === "medium")
            return ["architect", "typography", "engineer", "effects"];
        return ["architect", "typography", "effects"];
    }
    /** Feed a frame duration (ms). Returns true if the tier changed. */
    sample(frameMs, dt) {
        this.frameAcc += frameMs;
        this.frameN++;
        if (this.frameN >= 30) {
            this.state.fps = 1000 / (this.frameAcc / this.frameN);
            this.frameAcc = 0;
            this.frameN = 0;
        }
        if (this.intensity !== "auto")
            return false;
        const fps = this.state.fps;
        if (fps < 36) {
            this.slowFor += dt;
            this.fastFor = 0;
        }
        else if (fps > 56) {
            this.fastFor += dt;
            this.slowFor = 0;
        }
        else {
            this.slowFor = Math.max(0, this.slowFor - dt);
        }
        if (this.slowFor > 2 && this.state.tier !== "low") {
            this.apply(this.state.tier === "high" ? "medium" : "low");
            this.downgraded++;
            this.slowFor = 0;
            return true;
        }
        if (this.fastFor > 12 && this.downgraded > 0) {
            this.apply(this.state.tier === "low" ? "medium" : "high");
            this.downgraded--;
            this.fastFor = 0;
            return true;
        }
        return false;
    }
}
