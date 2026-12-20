/* Mengo Hub landing — bootstraps construction engine, boot screen, cube and settings. */
import {
  createConstructionSystem, loadUserSettings, saveUserSettings, resolveConfig, prefersReducedMotion,
} from "./construction/index.js";
import { mountCube } from "./cube.js";
import { runBoot } from "./boot.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = prefersReducedMotion();

let settings = loadUserSettings();
let system = null;
let cube = null;

/* ---------- apply settings (engine + cube + UI) ---------- */
function apply() {
  const config = resolveConfig(settings);
  const app = $("#app");
  app.dataset.cube = config.cube.enabled ? config.cube.placement : "off";

  // engine
  if (!config.enabled) system?.stop();
  else {
    system = system || createConstructionSystem(config);
    system.setConfig({ intensity: config.intensity, showLabels: config.showLabels });
    system.start();
  }

  // cube (re-mount on change)
  cube?.destroy(); cube = null;
  if (config.cube.enabled) {
    cube = mountCube({
      faces: config.cube.faces, placement: config.cube.placement, size: config.cube.size,
      reducedMotion: reduced, onNavigate: (route) => (location.href = route),
    });
  }

  renderSettingsUI(config);
  saveUserSettings(settings);
}

/* ---------- construction FX settings panel ---------- */
const panel = $("#fx-panel");
const fxBtn = $("#fx-button");

function renderSettingsUI(config) {
  // The landing page no longer shows the effects panel. An administrator
  // controls it from the console; the panel only appears if the markup is
  // actually on the page.
  if (!panel || !fxBtn) return;
  fxBtn.classList.toggle("fx-on", config.enabled);
  $("#fx-dot").classList.toggle("fx-dot-on", config.enabled);
  $$("[data-toggle]", panel).forEach((b) => {
    const k = b.dataset.toggle;
    const on = k === "enabled" ? config.enabled : settings[k];
    b.setAttribute("aria-checked", String(on));
    b.classList.toggle("bg-cyan-500", on);
    b.classList.toggle("bg-slate-600", !on);
    $("span", b).style.left = on ? "22px" : "2px";
  });
  $$("[data-seg]", panel || document.createElement("div")).forEach((b) => {
    const active = settings[b.dataset.seg] === b.dataset.value;
    b.classList.toggle("bg-blue-600", active);
    b.classList.toggle("text-white", active);
    b.classList.toggle("text-slate-300", !active);
  });
}

fxBtn?.addEventListener("click", () => {
  const open = panel.hidden;
  panel.hidden = !open;
  fxBtn.setAttribute("aria-expanded", String(open));
});
$("#fx-close")?.addEventListener("click", () => { panel.hidden = true; fxBtn.setAttribute("aria-expanded", "false"); });
document.addEventListener("mousedown", (e) => {
  if (panel && !panel.hidden && !panel.contains(e.target) && !fxBtn.contains(e.target)) panel.hidden = true;
});
$$("[data-toggle]", panel || document.createElement("div")).forEach((b) =>
  b.addEventListener("click", () => {
    const k = b.dataset.toggle;
    const cur = k === "enabled" ? resolveConfig(settings).enabled : settings[k];
    settings = { ...settings, [k]: !cur };
    apply();
  }),
);
$$("[data-seg]", panel || document.createElement("div")).forEach((b) =>
  b.addEventListener("click", () => { settings = { ...settings, [b.dataset.seg]: b.dataset.value }; apply(); }),
);

/* ---------- mobile menu + role modal ---------- */
$("#menu-btn")?.addEventListener("click", () => $("#mobile-nav").toggleAttribute("hidden"));

const modal = $("#role-modal");
const setModal = (open) => (modal.hidden = !open);
$$("[data-open-role]").forEach((b) => b.addEventListener("click", () => setModal(true)));
$$("[data-close-role]").forEach((b) => b.addEventListener("click", () => setModal(false)));
modal.addEventListener("click", (e) => { if (e.target === modal) setModal(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setModal(false); });

/* ---------- go ---------- */
apply();                                  // engine starts behind the boot screen, like the React build
runBoot({ reduced, onDone: () => scrollTo({ top: 0, behavior: "auto" }) });
