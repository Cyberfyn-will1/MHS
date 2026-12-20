import { buildPath } from "./geometry.js";
const cache = new Map();
let scratch = null;
function ctx2d() {
    if (!scratch)
        scratch = document.createElement("canvas");
    return scratch.getContext("2d", { willReadFrequently: true });
}
export function fontShorthand(cs) {
    const style = cs.fontStyle && cs.fontStyle !== "normal" ? cs.fontStyle + " " : "";
    return `${style}${cs.fontWeight || "400"} ${cs.fontSize} ${cs.fontFamily}`;
}
function marchingSquares(alpha, W, H, t = 0.5) {
    const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : alpha[y * W + x]);
    const W2 = W + 3;
    const hKey = (i, j) => ((j + 1) * W2 + (i + 1)) * 2;
    const vKey = (i, j) => ((j + 1) * W2 + (i + 1)) * 2 + 1;
    const segs = [];
    const byEdge = new Map();
    const addSeg = (ka, pa, kb, pb) => {
        const idx = segs.length;
        segs.push({ a: ka, b: kb, pa, pb });
        (byEdge.get(ka) || byEdge.set(ka, []).get(ka)).push(idx);
        (byEdge.get(kb) || byEdge.set(kb, []).get(kb)).push(idx);
    };
    for (let j = -1; j < H; j++) {
        for (let i = -1; i < W; i++) {
            const tl = get(i, j);
            const tr = get(i + 1, j);
            const br = get(i + 1, j + 1);
            const bl = get(i, j + 1);
            const c = (tl > t ? 8 : 0) | (tr > t ? 4 : 0) | (br > t ? 2 : 0) | (bl > t ? 1 : 0);
            if (c === 0 || c === 15)
                continue;
            // interpolated crossing points (pixel centres at +0.5)
            const fx = (a, b) => (a === b ? 0.5 : (t - a) / (b - a));
            const top = { x: i + 0.5 + fx(tl, tr), y: j + 0.5 };
            const right = { x: i + 1.5, y: j + 0.5 + fx(tr, br) };
            const bottom = { x: i + 0.5 + fx(bl, br), y: j + 1.5 };
            const left = { x: i + 0.5, y: j + 0.5 + fx(tl, bl) };
            const kT = hKey(i, j);
            const kB = hKey(i, j + 1);
            const kL = vKey(i, j);
            const kR = vKey(i + 1, j);
            switch (c) {
                case 1:
                case 14:
                    addSeg(kL, left, kB, bottom);
                    break;
                case 2:
                case 13:
                    addSeg(kB, bottom, kR, right);
                    break;
                case 3:
                case 12:
                    addSeg(kL, left, kR, right);
                    break;
                case 4:
                case 11:
                    addSeg(kT, top, kR, right);
                    break;
                case 6:
                case 9:
                    addSeg(kT, top, kB, bottom);
                    break;
                case 7:
                case 8:
                    addSeg(kT, top, kL, left);
                    break;
                case 5: {
                    const centre = (tl + tr + br + bl) / 4 > t;
                    if (centre) {
                        addSeg(kT, top, kR, right);
                        addSeg(kL, left, kB, bottom);
                    }
                    else {
                        addSeg(kT, top, kL, left);
                        addSeg(kB, bottom, kR, right);
                    }
                    break;
                }
                case 10: {
                    const centre = (tl + tr + br + bl) / 4 > t;
                    if (centre) {
                        addSeg(kT, top, kL, left);
                        addSeg(kB, bottom, kR, right);
                    }
                    else {
                        addSeg(kT, top, kR, right);
                        addSeg(kL, left, kB, bottom);
                    }
                    break;
                }
            }
        }
    }
    // link segments into closed loops via shared edges
    const used = new Uint8Array(segs.length);
    const loops = [];
    for (let s = 0; s < segs.length; s++) {
        if (used[s])
            continue;
        used[s] = 1;
        const start = segs[s];
        const loop = [start.pa, start.pb];
        let curEdge = start.b;
        let guard = 0;
        while (curEdge !== start.a && guard++ < 200000) {
            const cands = byEdge.get(curEdge);
            let next = -1;
            if (cands)
                for (const k of cands)
                    if (!used[k]) {
                        next = k;
                        break;
                    }
            if (next < 0)
                break;
            used[next] = 1;
            const sg = segs[next];
            if (sg.a === curEdge) {
                curEdge = sg.b;
                loop.push(sg.pb);
            }
            else {
                curEdge = sg.a;
                loop.push(sg.pa);
            }
        }
        if (loop.length >= 3)
            loops.push(loop);
    }
    return loops;
}
/* ---------------- polygon helpers ---------------- */
function rdp(points, eps) {
    if (points.length < 3)
        return points;
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
        const [a, b] = stack.pop();
        const A = points[a];
        const B = points[b];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const len = Math.hypot(dx, dy) || 1e-9;
        let maxD = -1;
        let idx = -1;
        for (let i = a + 1; i < b; i++) {
            const P = points[i];
            const d = Math.abs(dy * P.x - dx * P.y + B.x * A.y - B.y * A.x) / len;
            if (d > maxD) {
                maxD = d;
                idx = i;
            }
        }
        if (maxD > eps && idx > 0) {
            keep[idx] = 1;
            stack.push([a, idx], [idx, b]);
        }
    }
    const out = [];
    for (let i = 0; i < points.length; i++)
        if (keep[i])
            out.push(points[i]);
    return out;
}
/** RDP for closed loops: split at the point farthest from the start so no chord degenerates. */
function rdpClosed(points, eps) {
    let pts = points;
    if (pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y)
        pts = pts.slice(0, -1);
    if (pts.length < 4)
        return pts;
    let k = 1;
    let bd = -1;
    for (let i = 1; i < pts.length; i++) {
        const d = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2;
        if (d > bd) {
            bd = d;
            k = i;
        }
    }
    const a = rdp(pts.slice(0, k + 1), eps);
    const b = rdp(pts.slice(k).concat([pts[0]]), eps);
    return a.concat(b.slice(1, -1));
}
function signedArea(p) {
    let a = 0;
    for (let i = 0, n = p.length; i < n; i++) {
        const q = p[(i + 1) % n];
        a += p[i].x * q.y - q.x * p[i].y;
    }
    return a / 2;
}
/** Make contours clockwise (screen coords) and start them near their top-left so tracing reads like writing. */
function normaliseContour(c) {
    let pts = c;
    if (pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y)
        pts = pts.slice(0, -1);
    if (signedArea(pts) < 0)
        pts = pts.slice().reverse();
    let best = 0;
    let bv = Infinity;
    for (let i = 0; i < pts.length; i++) {
        const v = pts[i].y * 3 + pts[i].x;
        if (v < bv) {
            bv = v;
            best = i;
        }
    }
    return pts.slice(best).concat(pts.slice(0, best));
}
/* ---------------- glyph rasterisation ---------------- */
export function glyphOutline(char, font, fontSize) {
    const key = font + "|" + char;
    const hit = cache.get(key);
    if (hit)
        return hit;
    const ctx = ctx2d();
    if (!ctx)
        return null;
    const cv = scratch;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = font;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    const m = ctx.measureText(char);
    const ascent = m.fontBoundingBoxAscent ?? fontSize * 0.93;
    const descent = m.fontBoundingBoxDescent ?? fontSize * 0.24;
    const inkL = m.actualBoundingBoxLeft ?? 0;
    const inkR = m.actualBoundingBoxRight ?? m.width;
    const inkA = m.actualBoundingBoxAscent ?? ascent;
    const inkD = m.actualBoundingBoxDescent ?? descent;
    const out = { contours: [], advance: m.width, ascent, descent };
    const S = Math.max(1, Math.min(8, Math.ceil(110 / Math.max(fontSize, 1))));
    const pad = 2;
    const x0 = -inkL - pad;
    const y0 = -inkA - pad;
    const W = Math.ceil((inkL + inkR + pad * 2) * S);
    const H = Math.ceil((inkA + inkD + pad * 2) * S);
    if (W > 2 && H > 2 && W * H < 4000000) {
        cv.width = W;
        cv.height = H;
        ctx.setTransform(S, 0, 0, S, -x0 * S, -y0 * S);
        ctx.font = font;
        ctx.textBaseline = "alphabetic";
        ctx.textAlign = "left";
        ctx.fillStyle = "#000";
        ctx.clearRect(x0, y0, W / S, H / S);
        ctx.fillText(char, 0, 0);
        const data = ctx.getImageData(0, 0, W, H).data;
        const alpha = new Float32Array(W * H);
        for (let i = 0, n = W * H; i < n; i++)
            alpha[i] = data[i * 4 + 3] / 255;
        const loops = marchingSquares(alpha, W, H, 0.5);
        const eps = 0.55; // canvas px
        const contours = loops
            .map((l) => normaliseContour(rdpClosed(l, eps)))
            .filter((l) => l.length >= 3 && Math.abs(signedArea(l)) > 1.5)
            .map((l) => l.map((p) => ({ x: x0 + p.x / S, y: ascent + y0 + p.y / S })));
        contours.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
        out.contours = contours;
    }
    if (cache.size > 600)
        cache.clear();
    cache.set(key, out);
    return out;
}
/* ---------------- per-character layout ---------------- */
function applyTransform(ch, tt, atWordStart) {
    if (tt === "uppercase")
        return ch.toUpperCase();
    if (tt === "lowercase")
        return ch.toLowerCase();
    if (tt === "capitalize" && atWordStart)
        return ch.toUpperCase();
    return ch;
}
function isSkippable(cp) {
    // whitespace, emoji & symbol planes
    if (cp <= 32 || cp === 0xa0)
        return true;
    if (cp >= 0x1f000)
        return true;
    if (cp >= 0x2600 && cp <= 0x27bf)
        return true;
    if (cp === 0x200d || cp === 0xfe0f)
        return true;
    return false;
}
/**
 * Letter outlines for all text within an element, in element-local coordinates.
 * `maxChars` guards very long text (typography tasks are meant for headings/labels).
 */
export function layoutTextOutlines(el, elBox, maxChars = 96) {
    const out = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
            const p = n.parentElement;
            if (!p)
                return NodeFilter.FILTER_REJECT;
            if (p.closest("[data-mhs-skip],script,style"))
                return NodeFilter.FILTER_REJECT;
            if (!n.data.trim())
                return NodeFilter.FILTER_SKIP;
            return NodeFilter.FILTER_ACCEPT;
        },
    });
    const range = document.createRange();
    let wordIndex = 0;
    let prevWasSpace = true;
    let node;
    while ((node = walker.nextNode())) {
        const text = node;
        const parent = text.parentElement;
        const cs = getComputedStyle(parent);
        if (cs.visibility === "hidden" || cs.display === "none")
            continue;
        const font = fontShorthand(cs);
        const fontSize = parseFloat(cs.fontSize) || 16;
        const color = cs.color;
        const tt = cs.textTransform;
        const data = text.data;
        let i = 0;
        while (i < data.length) {
            const cp = data.codePointAt(i);
            const len = cp > 0xffff ? 2 : 1;
            if (isSkippable(cp)) {
                if (!prevWasSpace)
                    wordIndex++;
                prevWasSpace = true;
                i += len;
                continue;
            }
            if (out.length >= maxChars)
                return out;
            const raw = data.slice(i, i + len);
            const ch = applyTransform(raw, tt, prevWasSpace);
            prevWasSpace = false;
            range.setStart(text, i);
            range.setEnd(text, i + len);
            const r = range.getBoundingClientRect();
            i += len;
            if (r.width <= 0 || r.height <= 0)
                continue;
            const g = glyphOutline(ch, font, fontSize);
            if (!g || g.contours.length === 0)
                continue;
            const total = g.ascent + g.descent || 1;
            let sy = r.height / total;
            if (sy < 0.8 || sy > 1.25)
                sy = 1;
            const ox = r.left - elBox.left;
            const oy = r.top - elBox.top;
            const contours = g.contours.map((c) => c.map((p) => ({ x: ox + p.x, y: oy + p.y * sy })));
            const paths = contours.map((c) => buildPath(c, true));
            let perimeter = 0;
            let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
            for (const p of paths)
                perimeter += p.length;
            for (const c of contours)
                for (const p of c) {
                    if (p.x < L)
                        L = p.x;
                    if (p.y < T)
                        T = p.y;
                    if (p.x > R)
                        R = p.x;
                    if (p.y > B)
                        B = p.y;
                }
            out.push({
                char: ch,
                contours,
                paths,
                perimeter,
                bbox: { left: L, top: T, right: R, bottom: B },
                color,
                wordIndex,
                x: ox,
                baseline: oy + (r.height - (g.ascent + g.descent)) / 2 + g.ascent,
                fontSize,
                fontFamily: cs.fontFamily,
                fontWeight: cs.fontWeight || "400",
                fontStyle: cs.fontStyle || "normal",
            });
        }
    }
    return out;
}
export function contoursToSvg(contours) {
    let s = "";
    for (const c of contours) {
        if (c.length < 2)
            continue;
        s += `M${c[0].x.toFixed(2)} ${c[0].y.toFixed(2)}`;
        for (let i = 1; i < c.length; i++)
            s += `L${c[i].x.toFixed(2)} ${c[i].y.toFixed(2)}`;
        s += "Z";
    }
    return s;
}
