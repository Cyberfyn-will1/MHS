export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const rand = (lo, hi) => lo + Math.random() * (hi - lo);
export function buildPath(points, closed = false) {
    const pts = closed && points.length > 1 ? [...points, points[0]] : points.slice();
    const cum = [0];
    for (let i = 1; i < pts.length; i++)
        cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    return { points: pts, cum, length: cum[cum.length - 1] || 0, closed };
}
/** Point + tangent angle at a distance along the path. */
export function pointAt(path, d) {
    const pts = path.points;
    if (pts.length === 0)
        return { x: 0, y: 0, angle: 0, index: 0 };
    if (pts.length === 1 || d <= 0) {
        const p = pts[0];
        const q = pts[1] || p;
        return { x: p.x, y: p.y, angle: Math.atan2(q.y - p.y, q.x - p.x), index: 0 };
    }
    if (d >= path.length) {
        const p = pts[pts.length - 1];
        const q = pts[pts.length - 2];
        return { x: p.x, y: p.y, angle: Math.atan2(p.y - q.y, p.x - q.x), index: pts.length - 1 };
    }
    // binary search segment
    let lo = 0;
    let hi = path.cum.length - 1;
    while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (path.cum[mid] <= d)
            lo = mid;
        else
            hi = mid;
    }
    const segLen = path.cum[hi] - path.cum[lo] || 1;
    const t = (d - path.cum[lo]) / segLen;
    const a = pts[lo];
    const b = pts[hi];
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), angle: Math.atan2(b.y - a.y, b.x - a.x), index: lo };
}
/** The portion of the path from 0..d as a polyline (for progressive drawing). */
export function slicePath(path, d) {
    if (d <= 0)
        return [];
    const out = [];
    const pts = path.points;
    for (let i = 0; i < pts.length; i++) {
        if (path.cum[i] <= d)
            out.push(pts[i]);
        else {
            const p = pointAt(path, d);
            out.push({ x: p.x, y: p.y });
            break;
        }
    }
    return out;
}
export function toSvgPath(points, close = false) {
    if (points.length === 0)
        return "";
    let s = `M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
    for (let i = 1; i < points.length; i++)
        s += `L${points[i].x.toFixed(2)} ${points[i].y.toFixed(2)}`;
    return close ? s + "Z" : s;
}
function parseRadius(v, w, h) {
    // first value of e.g. "12px" / "50%" / "12px 8px"
    const first = v.trim().split(/\s+/)[0] || "0";
    if (first.endsWith("%"))
        return (parseFloat(first) / 100) * Math.min(w, h);
    return parseFloat(first) || 0;
}
export function borderRadii(el, w, h) {
    const cs = getComputedStyle(el);
    const r = {
        tl: parseRadius(cs.borderTopLeftRadius, w, h),
        tr: parseRadius(cs.borderTopRightRadius, w, h),
        br: parseRadius(cs.borderBottomRightRadius, w, h),
        bl: parseRadius(cs.borderBottomLeftRadius, w, h),
    };
    const m = Math.min(w, h) / 2;
    r.tl = Math.min(r.tl, m);
    r.tr = Math.min(r.tr, m);
    r.br = Math.min(r.br, m);
    r.bl = Math.min(r.bl, m);
    return r;
}
/**
 * Perimeter of a rounded rectangle in local coordinates (origin = top-left),
 * starting at a real corner and travelling clockwise.
 */
export function roundedRectPerimeter(w, h, r, startCorner = 0) {
    const pts = [];
    const arc = (cx, cy, rad, a0, a1) => {
        if (rad <= 0.5) {
            pts.push({ x: cx, y: cy });
            return;
        }
        const steps = Math.max(3, Math.ceil(rad / 3));
        for (let i = 0; i <= steps; i++) {
            const a = a0 + ((a1 - a0) * i) / steps;
            pts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
        }
    };
    // corners in clockwise order starting top-left (after its arc start)
    const corners = [
        () => arc(r.tl, r.tl, r.tl, Math.PI, Math.PI * 1.5), // tl: 180° → 270°
        () => arc(w - r.tr, r.tr, r.tr, Math.PI * 1.5, Math.PI * 2), // tr
        () => arc(w - r.br, h - r.br, r.br, 0, Math.PI * 0.5), // br
        () => arc(r.bl, h - r.bl, r.bl, Math.PI * 0.5, Math.PI), // bl
    ];
    for (let i = 0; i < 4; i++)
        corners[(startCorner + i) % 4]();
    return pts;
}
export const toBox = (r) => ({
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    right: r.right,
    bottom: r.bottom,
});
export function nearestCorner(box, p) {
    const cs = [
        { x: box.left, y: box.top },
        { x: box.right, y: box.top },
        { x: box.right, y: box.bottom },
        { x: box.left, y: box.bottom },
    ];
    let best = 0;
    let bd = Infinity;
    cs.forEach((c, i) => {
        const d = dist(c, p);
        if (d < bd) {
            bd = d;
            best = i;
        }
    });
    return best;
}
/* ------------------------------------------------------------------ */
export class GeometryTracker {
    constructor() {
        this.frame = 0;
        this.cache = new Map();
        this.ro = null;
        this.resizeHandlers = new Map();
        this.dirty = true;
        this.vw = innerWidth;
        this.vh = innerHeight;
        this.onResize = () => {
            this.vw = innerWidth;
            this.vh = innerHeight;
            this.dirty = true;
        };
        this.onScroll = () => {
            this.dirty = true;
        };
        if (typeof ResizeObserver !== "undefined") {
            this.ro = new ResizeObserver((entries) => {
                for (const e of entries) {
                    this.cache.delete(e.target);
                    this.resizeHandlers.get(e.target)?.forEach((h) => h());
                }
                this.dirty = true;
            });
        }
        addEventListener("resize", this.onResize, { passive: true });
        // capture phase catches nested scrollers too
        addEventListener("scroll", this.onScroll, { passive: true, capture: true });
    }
    /** Call once per animation frame before measuring. */
    beginFrame() {
        this.frame++;
        if (this.dirty) {
            this.cache.clear();
            this.dirty = false;
        }
    }
    box(el) {
        const c = this.cache.get(el);
        if (c && c.frame === this.frame)
            return c.box;
        const box = toBox(el.getBoundingClientRect());
        this.cache.set(el, { frame: this.frame, box });
        return box;
    }
    observe(el, onResize) {
        this.ro?.observe(el);
        let set = this.resizeHandlers.get(el);
        if (!set)
            this.resizeHandlers.set(el, (set = new Set()));
        set.add(onResize);
    }
    unobserve(el) {
        this.ro?.unobserve(el);
        this.resizeHandlers.delete(el);
        this.cache.delete(el);
    }
    inViewport(box, margin = 0) {
        return box.bottom > -margin && box.top < this.vh + margin && box.right > -margin && box.left < this.vw + margin;
    }
    destroy() {
        this.ro?.disconnect();
        removeEventListener("resize", this.onResize);
        removeEventListener("scroll", this.onScroll, { capture: true });
        this.cache.clear();
    }
}
