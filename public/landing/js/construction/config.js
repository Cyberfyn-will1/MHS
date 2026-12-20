export const defaultConfig = {
    enabled: true,
    intensity: "auto",
    showLabels: true,
    pendingDim: true,
    colors: {
        architect: "#22d3ee", // cyan
        typography: "#a855f7", // purple
        engineer: "#34d399", // green
        editor: "#f87171", // red
        effects: "#fbbf24", // amber
        navigator: "#f8fafc", // white
        spark: "#fbbf24",
        delete: "#f87171",
        grid: "#38bdf8",
    },
    roleLabels: {
        architect: "Architect",
        typography: "Typography",
        engineer: "Engineer",
        editor: "Editor",
        effects: "FX",
        navigator: "Nav",
    },
    speeds: { travel: 1500, frame: 1100, glyph: 1400, typeMs: 46, deleteMs: 27 },
    pendingTimeoutSec: 11,
    cube: {
        enabled: true,
        placement: "bottom-right",
        size: 68,
        faces: [
            { id: "dashboard", label: "Dashboard", route: "/dashboard-modern", icon: "▦", accent: "#22d3ee" },
            { id: "home", label: "Home", route: "/", icon: "⌂", accent: "#60a5fa" },
            { id: "teachers", label: "Teachers", route: "/teacher-chat", icon: "✎", accent: "#a855f7" },
            { id: "features", label: "Features", route: "/features", icon: "✦", accent: "#34d399" },
            { id: "admin", label: "Administration", route: "/admin", icon: "⚙", accent: "#fbbf24" },
            { id: "login", label: "Login", route: "/login", icon: "⇥", accent: "#f87171" },
        ],
    },
};
const KEY = "mhs.construction.settings.v1";
export function loadUserSettings() {
    const base = {
        enabled: null,
        intensity: "auto",
        showLabels: true,
        cubePlacement: "bottom-right",
        cubeEnabled: true,
    };
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw)
            return base;
        return { ...base, ...JSON.parse(raw) };
    }
    catch {
        return base;
    }
}
export function saveUserSettings(s) {
    try {
        localStorage.setItem(KEY, JSON.stringify(s));
    }
    catch {
        /* ignore quota / privacy mode */
    }
}
export function prefersReducedMotion() {
    return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
/** Resolve a full config from defaults + user settings. */
export function resolveConfig(s) {
    // On by default (the school asked for the construction team on the landing
    // and sign-in pages). A visitor can switch it off with the FX button, and
    // that choice is remembered. Reduced-motion users keep the choice too.
    const enabled = s.enabled === null ? true : s.enabled;
    // The server may send the faces this visitor is allowed to open (see
    // landing/base.html). Signed-in faces differ from anonymous ones, and a
    // locked face sends the visitor to the sign-in page.
    const faces = Array.isArray(globalThis.MHS_CUBE_FACES) && globalThis.MHS_CUBE_FACES.length
        ? globalThis.MHS_CUBE_FACES
        : defaultConfig.cube.faces;
    return {
        ...defaultConfig,
        enabled,
        intensity: s.intensity,
        showLabels: s.showLabels,
        cube: { ...defaultConfig.cube, faces, placement: s.cubePlacement, enabled: s.cubeEnabled },
    };
}
