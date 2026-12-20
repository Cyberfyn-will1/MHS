/* BootSequence — blank canvas → welcome panel → cursors take over (vanilla port). */
const WORKERS = [
  { role: "architect",  label: "Structural Architect",   task: "frames · cards · panels · navigation", color: "#22d3ee" },
  { role: "typography", label: "Typography Specialist",  task: "glyph outlines · words · alignment",   color: "#a855f7" },
  { role: "engineer",   label: "Component Engineer",     task: "select · copy · transport · place",    color: "#34d399" },
  { role: "editor",     label: "Content Editor",         task: "select · backspace · retype",          color: "#f87171" },
  { role: "effects",    label: "Effects Specialist",     task: "sparks · pulses · completion",         color: "#fbbf24" },
  { role: "navigator",  label: "Navigation Coordinator", task: "sections · alignment · coordination",  color: "#f8fafc" },
];

export function runBoot({ reduced, onDone }) {
  const el = document.createElement("div");
  el.className = "mhs-boot mhs-boot-blank";
  el.setAttribute("aria-live", "polite");
  el.innerHTML = `
    <div class="mhs-boot-panel">
      <div class="mhs-boot-logo"><span>M</span></div>
      <div class="mhs-boot-title">Mengo<span>Hub</span></div>
      <div class="mhs-boot-sub">Intelligent Multi-Agent Construction System</div>
      <div class="mhs-boot-bar"><i style="width:0%"></i></div>
      <div class="mhs-boot-status"></div>
      <ul class="mhs-boot-workers">${WORKERS.map((w) => `<li style="--c:${w.color}"><span class="dot"></span><span class="who">${w.label}</span><span class="what">${w.task}</span></li>`).join("")}</ul>
      <button type="button" class="mhs-boot-skip">Skip intro</button>
    </div>`;
  document.body.appendChild(el);

  const bar = el.querySelector(".mhs-boot-bar i");
  const status = el.querySelector(".mhs-boot-status");
  const items = [...el.querySelectorAll(".mhs-boot-workers li")];
  const timers = [];
  let finished = false;
  const phase = (p) => (el.className = `mhs-boot mhs-boot-${p}`);

  const render = (shown, handoff) => {
    const pct = Math.round((shown / WORKERS.length) * 100);
    bar.style.width = pct + "%";
    items.forEach((li, i) => li.classList.toggle("on", i < shown));
    status.textContent = handoff ? "Deploying construction team…" : shown < WORKERS.length ? `Registering agents · ${pct}%` : "All agents online";
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    phase("handoff");
    setTimeout(() => el.remove(), 500);
    onDone();
  };
  el.querySelector(".mhs-boot-skip").addEventListener("click", finish);
  render(0, false);

  if (reduced) {
    phase("welcome"); render(WORKERS.length, false);
    timers.push(setTimeout(finish, 350));
    return;
  }
  timers.push(setTimeout(() => phase("welcome"), 520));
  WORKERS.forEach((_, i) => timers.push(setTimeout(() => render(i + 1, false), 900 + i * 210)));
  timers.push(setTimeout(() => { phase("handoff"); render(WORKERS.length, true); }, 900 + WORKERS.length * 210 + 420));
  timers.push(setTimeout(finish, 900 + WORKERS.length * 210 + 760));
}
