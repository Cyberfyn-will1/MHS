/*!
 * MHS navigation cube (HoloCube)
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-05
 * Purpose: A small 3D cube that turns slowly, can be dragged, and opens one of
 *          six school destinations. It is the second half of the construction
 *          experience (the cursor swarm is the first).
 *
 * Behaviour
 *   - turns by itself, pauses while the pointer is over it;
 *   - drag to rotate, release to keep the momentum;
 *   - click, tap or press Enter on a face to open that page;
 *   - arrow keys turn it, Escape stops the rotation;
 *   - placement: fixed bottom-right, top-right, or inline in a page slot.
 *
 * Markup is created here, so any page only needs:
 *   <script src="/js/cube.js"></script>
 *   <div data-cube-inline></div>   (optional inline slot)
 */
(function () {
  'use strict';

  var STORE_KEY = 'mhs.fx.v1';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function readPrefs() {
    var base = { swarm: true, cube: true, intensity: 'auto' };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      return raw ? Object.assign(base, JSON.parse(raw)) : base;
    } catch (err) {
      return base;
    }
  }

  var prefs = readPrefs();
  if (!prefs.cube) { return; }

  var FACES = [
    { label: 'Home',    icon: '⌂', route: '/',               accent: '#60a5fa' },
    { label: 'Login',   icon: '⇥', route: '/login',          accent: '#f87171' },
    { label: 'Subjects',icon: '✦', route: '/subject-detail', accent: '#34d399' },
    { label: 'Feedback',icon: '✎', route: '/feedback',       accent: '#a855f7' },
    { label: 'Offline', icon: '⇣', route: '/#offline',        accent: '#fbbf24' },
    { label: 'Console', icon: '⚙', route: '/admin',          accent: '#22d3ee' }
  ];

  var ORDER = ['front', 'right', 'back', 'left', 'top', 'bottom'];
  var FACING = {
    front:  'rotateY(0deg)',
    right:  'rotateY(90deg)',
    back:   'rotateY(180deg)',
    left:   'rotateY(-90deg)',
    top:    'rotateX(90deg)',
    bottom: 'rotateX(-90deg)'
  };

  var slot = document.querySelector('[data-cube-inline]');
  var inline = !!slot;

  var root = document.createElement('div');
  root.className = 'mhsfx-cube-root' + (inline ? ' mhsfx-cube-root--inline' : ' mhsfx-cube-root--fixed');
  root.setAttribute('role', 'navigation');
  root.setAttribute('aria-label', 'School navigation cube. Drag to turn, press Enter to open the front face.');
  root.tabIndex = 0;

  root.innerHTML =
    '<div class="mhsfx-cube-tip" aria-live="polite">Drag to turn · Enter to open</div>' +
    '<div class="mhsfx-cube-scene">' +
      '<div class="mhsfx-cube-shadow" aria-hidden="true"></div>' +
      '<div class="mhsfx-cube">' +
        '<div class="mhsfx-cube-core" aria-hidden="true"></div>' +
        ORDER.map(function (face, i) {
          var cfg = FACES[i % FACES.length];
          return '<button type="button" class="mhsfx-face" data-face="' + face + '" data-route="' + cfg.route + '"' +
            ' style="transform:' + FACING[face] + ' translateZ(calc(var(--size) / 2));' +
            '--accent:' + cfg.accent + ';--accent-soft:' + cfg.accent + '33" tabindex="-1">' +
            '<span class="mhsfx-face-icon" aria-hidden="true">' + cfg.icon + '</span>' +
            '<span class="mhsfx-face-label">' + cfg.label + '</span>' +
            '</button>';
        }).join('') +
      '</div>' +
    '</div>';

  (slot || document.body).appendChild(root);
  if (inline) { root.classList.add('mhsfx-cube-root--ready'); }

  var cubeEl = root.querySelector('.mhsfx-cube');
  var tipEl = root.querySelector('.mhsfx-cube-tip');
  var faces = Array.prototype.slice.call(root.querySelectorAll('.mhsfx-face'));
  var state = {
    rx: -18,
    ry: 28,
    vx: 0,
    vy: 0,
    dragging: false,
    moved: 0,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    hover: false,
    running: true
  };
  var raf = 0;
  var previous = performance.now();

  function render() {
    cubeEl.style.transform = 'rotateX(' + state.rx.toFixed(2) + 'deg) rotateY(' + state.ry.toFixed(2) + 'deg)';
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    var dt = Math.min(0.05, (now - previous) / 1000) || 0.016;
    previous = now;
    if (!state.running) { return; }

    if (!state.dragging) {
      if (Math.abs(state.vx) > 0.4 || Math.abs(state.vy) > 0.4) {
        state.rx += state.vx * dt;
        state.ry += state.vy * dt;
        var decay = Math.exp(-dt * 2.6);
        state.vx *= decay;
        state.vy *= decay;
      } else if (!reduced && !state.hover) {
        state.ry += 11 * dt;
      }
    }
    render();
  }

  function setTip(text) {
    if (tipEl.textContent !== text) { tipEl.textContent = text; }
  }

  function applyPrefs() {
    root.style.display = prefs.cube ? '' : 'none';
    state.running = !!prefs.cube;
  }

  root.addEventListener('pointerenter', function () { state.hover = true; });
  root.addEventListener('pointerleave', function () { state.hover = false; });

  root.addEventListener('pointerdown', function (event) {
    if (!prefs.cube) { return; }
    state.dragging = true;
    state.moved = 0;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastT = performance.now();
    state.vx = 0;
    state.vy = 0;
    root.classList.add('is-dragging');
    if (root.setPointerCapture) { try { root.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ } }
    event.preventDefault();
  });

  root.addEventListener('pointermove', function (event) {
    if (!state.dragging) { return; }
    var dx = event.clientX - state.lastX;
    var dy = event.clientY - state.lastY;
    var now = performance.now();
    var dt = Math.max(16, now - state.lastT) / 1000;
    state.moved += Math.abs(dx) + Math.abs(dy);
    state.ry += dx * 0.6;
    state.rx = Math.max(-179, Math.min(179, state.rx - dy * 0.6));
    state.vy = (dx * 0.6) / dt;
    state.vx = (-dy * 0.6) / dt;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastT = now;
    render();
  });

  function release() {
    if (!state.dragging) { return; }
    state.dragging = false;
    root.classList.remove('is-dragging');
    state.vx = Math.max(-420, Math.min(420, state.vx));
    state.vy = Math.max(-420, Math.min(420, state.vy));
    state.moved = 0;
  }

  root.addEventListener('pointerup', function (event) {
    if (!state.dragging) { return; }
    var moved = state.moved;
    release();
    if (moved < 8) {
      var face = event.target.closest ? event.target.closest('.mhsfx-face') : null;
      if (face) { open(face.dataset.route); }
    }
  });

  root.addEventListener('pointercancel', release);

  function open(route) {
    if (!route) { return; }
    root.classList.add('is-opening');
    setTip('Opening…');
    setTimeout(function () { window.location.href = route; }, 220);
  }

  /* keyboard support: arrows turn, Enter opens the face pointing at the visitor */
  root.addEventListener('keydown', function (event) {
    var turned = true;
    if (event.key === 'ArrowLeft') { state.ry -= 90; }
    else if (event.key === 'ArrowRight') { state.ry += 90; }
    else if (event.key === 'ArrowUp') { state.rx = Math.max(-179, state.rx - 90); }
    else if (event.key === 'ArrowDown') { state.rx = Math.min(179, state.rx + 90); }
    else if (event.key === 'Enter' || event.key === ' ') {
      var front = frontFace();
      var match = FACES[ORDER.indexOf(front)];
      if (match) { open(match.route); }
      event.preventDefault();
      return;
    } else if (event.key === 'Escape') {
      state.vx = 0;
      state.vy = 0;
      setTip('Drag to turn · Enter to open');
      return;
    } else {
      turned = false;
    }
    if (turned) {
      event.preventDefault();
      state.vx = 0;
      state.vy = 0;
      render();
      setTip(FACES[ORDER.indexOf(frontFace())].label + ' — press Enter to open');
    }
  });

  /* which face is facing the visitor after a rotation */
  function frontFace() {
    var rx = (state.rx * Math.PI) / 180;
    var ry = (state.ry * Math.PI) / 180;
    var normals = {
      front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0],
      left: [-1, 0, 0], top: [0, -1, 0], bottom: [0, 1, 0]
    };
    var best = 'front';
    var bestZ = -Infinity;
    ORDER.forEach(function (face) {
      var n = normals[face];
      var z1 = -n[0] * Math.sin(ry) + n[2] * Math.cos(ry);
      var z = n[1] * Math.sin(rx) + z1 * Math.cos(rx);
      if (z > bestZ) { bestZ = z; best = face; }
    });
    return best;
  }

  window.MHSCube = {
    setEnabled: function (on) {
      prefs.cube = !!on;
      applyPrefs();
    },
    get enabled() { return prefs.cube; }
  };

  applyPrefs();
  render();
  raf = requestAnimationFrame(tick);
})();
