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
    const enabled = s.enabled === null ? !prefersReducedMotion() : s.enabled;
    return {
        ...defaultConfig,
        enabled,
        intensity: s.intensity,
        showLabels: s.showLabels,
        cube: { ...defaultConfig.cube, placement: s.cubePlacement, enabled: s.cubeEnabled },
    };
}
