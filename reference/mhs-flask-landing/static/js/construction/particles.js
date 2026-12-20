import { rand } from "./geometry.js";
export class ParticleEngine {
    constructor(canvas) {
        this.canvas = canvas;
        this.ps = [];
        this.dpr = 1;
        this.budget = 300;
        this.glow = true;
        this.ctx = canvas.getContext("2d");
        this.resize();
    }
    get count() {
        return this.ps.length;
    }
    resize() {
        this.dpr = Math.min(devicePixelRatio || 1, 2);
        this.canvas.width = Math.floor(innerWidth * this.dpr);
        this.canvas.height = Math.floor(innerHeight * this.dpr);
        this.canvas.style.width = innerWidth + "px";
        this.canvas.style.height = innerHeight + "px";
    }
    /** Move all live particles (page scrolled underneath them). */
    shift(dx, dy) {
        if (!dx && !dy)
            return;
        for (const p of this.ps) {
            p.x += dx;
            p.y += dy;
        }
    }
    clear() {
        this.ps.length = 0;
    }
    push(p) {
        if (this.ps.length >= this.budget) {
            // drop the oldest small particle to stay within budget
            const i = this.ps.findIndex((q) => q.kind !== "ring" && q.kind !== "flash");
            if (i >= 0)
                this.ps.splice(i, 1);
            else
                return;
        }
        this.ps.push(p);
    }
    sparks(x, y, o = {}) {
        const n = Math.max(0, Math.round(o.count ?? 6));
        const base = o.angle;
        for (let i = 0; i < n; i++) {
            const a = base === undefined ? rand(0, Math.PI * 2) : base + rand(-(o.spread ?? 0.9), o.spread ?? 0.9);
            const sp = (o.speed ?? 260) * rand(0.35, 1.15);
            this.push({
                kind: "spark",
                x,
                y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp,
                life: 0,
                max: (o.life ?? 0.45) * rand(0.6, 1.3),
                size: (o.size ?? 1.6) * rand(0.7, 1.3),
                color: o.color ?? "#fbbf24",
                gravity: o.gravity ?? 520,
                friction: 0.985,
            });
        }
    }
    embers(x, y, o = {}) {
        const n = Math.max(0, Math.round(o.count ?? 3));
        for (let i = 0; i < n; i++) {
            const a = rand(0, Math.PI * 2);
            const sp = (o.speed ?? 40) * rand(0.3, 1);
            this.push({
                kind: "ember",
                x: x + rand(-1, 1),
                y: y + rand(-1, 1),
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp - 10,
                life: 0,
                max: (o.life ?? 0.7) * rand(0.6, 1.3),
                size: (o.size ?? 1.4) * rand(0.6, 1.4),
                color: o.color ?? "#a855f7",
                gravity: o.gravity ?? -20,
                friction: 0.96,
            });
        }
    }
    dust(x, y, o = {}) {
        const n = Math.max(0, Math.round(o.count ?? 8));
        for (let i = 0; i < n; i++) {
            const a = o.angle === undefined ? rand(0, Math.PI * 2) : o.angle + rand(-1.2, 1.2);
            const sp = (o.speed ?? 90) * rand(0.2, 1);
            this.push({
                kind: "dust",
                x,
                y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp,
                life: 0,
                max: (o.life ?? 0.6) * rand(0.6, 1.2),
                size: (o.size ?? 1.2) * rand(0.5, 1.3),
                color: o.color ?? "#22d3ee",
                gravity: 60,
                friction: 0.94,
            });
        }
    }
    flash(x, y, color = "#fff", size = 14, life = 0.22) {
        this.push({ kind: "flash", x, y, vx: 0, vy: 0, life: 0, max: life, size, color, gravity: 0, friction: 1 });
    }
    ring(x, y, color = "#22d3ee", r1 = 36, life = 0.55, width = 2) {
        this.push({ kind: "ring", x, y, vx: 0, vy: 0, life: 0, max: life, size: 0, color, gravity: 0, friction: 1, r0: 2, r1, width });
    }
    streak(x, y, angle, color, speed = 600, life = 0.3) {
        this.push({
            kind: "streak",
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            max: life,
            size: 2,
            color,
            gravity: 0,
            friction: 0.9,
        });
    }
    /** Completion burst — flash + ring + a few sparks and embers. */
    burst(x, y, color, scale = 1) {
        this.flash(x, y, color, 18 * scale, 0.25);
        this.ring(x, y, color, 40 * scale, 0.6, 1.5);
        this.sparks(x, y, { count: Math.round(10 * scale), color, speed: 240 * scale, life: 0.5, size: 1.5 });
        this.embers(x, y, { count: Math.round(6 * scale), color, speed: 50, life: 0.9 });
    }
    update(dt) {
        const ps = this.ps;
        for (let i = ps.length - 1; i >= 0; i--) {
            const p = ps[i];
            p.life += dt;
            if (p.life >= p.max) {
                ps.splice(i, 1);
                continue;
            }
            if (p.kind === "ring" || p.kind === "flash")
                continue;
            p.vy += p.gravity * dt;
            p.vx *= p.friction;
            p.vy *= p.friction;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        }
    }
    render() {
        const c = this.ctx;
        const d = this.dpr;
        c.setTransform(d, 0, 0, d, 0, 0);
        c.clearRect(0, 0, innerWidth, innerHeight);
        if (this.ps.length === 0)
            return;
        c.globalCompositeOperation = "lighter";
        for (const p of this.ps) {
            const t = p.life / p.max;
            const fade = 1 - t;
            switch (p.kind) {
                case "spark":
                case "streak": {
                    const k = p.kind === "spark" ? 0.035 : 0.06;
                    c.strokeStyle = p.color;
                    c.globalAlpha = Math.min(1, fade * 1.4);
                    c.lineWidth = p.size * (p.kind === "spark" ? 1 : 1.5);
                    c.lineCap = "round";
                    if (this.glow) {
                        c.shadowBlur = 6;
                        c.shadowColor = p.color;
                    }
                    c.beginPath();
                    c.moveTo(p.x, p.y);
                    c.lineTo(p.x - p.vx * k, p.y - p.vy * k);
                    c.stroke();
                    c.shadowBlur = 0;
                    // hot white core on fresh sparks
                    if (t < 0.3 && p.kind === "spark") {
                        c.globalAlpha = (0.3 - t) * 2;
                        c.fillStyle = "#fff";
                        c.beginPath();
                        c.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
                        c.fill();
                    }
                    break;
                }
                case "ember":
                case "dust": {
                    c.globalAlpha = fade * 0.9;
                    c.fillStyle = p.color;
                    if (this.glow) {
                        c.shadowBlur = 8;
                        c.shadowColor = p.color;
                    }
                    c.beginPath();
                    c.arc(p.x, p.y, p.size * (1 - t * 0.4), 0, Math.PI * 2);
                    c.fill();
                    c.shadowBlur = 0;
                    break;
                }
                case "flash": {
                    const r = p.size * (0.6 + t * 0.8);
                    const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
                    g.addColorStop(0, "rgba(255,255,255," + 0.9 * fade + ")");
                    g.addColorStop(0.35, p.color);
                    g.addColorStop(1, "rgba(0,0,0,0)");
                    c.globalAlpha = fade;
                    c.fillStyle = g;
                    c.beginPath();
                    c.arc(p.x, p.y, r, 0, Math.PI * 2);
                    c.fill();
                    break;
                }
                case "ring": {
                    const e = 1 - Math.pow(1 - t, 3);
                    const r = (p.r0 ?? 0) + ((p.r1 ?? 30) - (p.r0 ?? 0)) * e;
                    c.globalAlpha = fade * 0.9;
                    c.strokeStyle = p.color;
                    c.lineWidth = (p.width ?? 2) * (1 - t * 0.6);
                    c.beginPath();
                    c.arc(p.x, p.y, r, 0, Math.PI * 2);
                    c.stroke();
                    break;
                }
            }
        }
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
    }
}
