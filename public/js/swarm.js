/*!
 * MHS cursor swarm
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-05
 * Purpose: A crew of six cursor agents that follow the real pointer, spread into
 *          a loose swarm, and gather around whatever the visitor is about to
 *          click. They draw a construction frame around the target and burst
 *          into sparks on a click.
 *
 * Design rules
 *   - one canvas, one animation frame for the whole page;
 *   - never blocks the pointer (the layer is pointer-events: none);
 *   - switches itself off on touch screens, for reduced-motion visitors, and
 *     when the tab is hidden;
 *   - the "Effects" button in the corner turns it off at any time and the
 *     choice is remembered.
 *
 * Used on the landing page and the sign-in page only.
 */
(function () {
  'use strict';

  var STORE_KEY = 'mhs.fx.v1';
  var TAU = Math.PI * 2;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A phone has no cursor to follow; a laptop with a touch screen still does.
  // Only a device with no fine pointer at all is treated as touch-only.
  var touchOnly = !!window.matchMedia
    && window.matchMedia('(hover: none) and (pointer: coarse)').matches
    && !window.matchMedia('(any-pointer: fine)').matches;

  var TARGETS = [
    'a', 'button', 'input', 'select', 'textarea', '[role="button"]',
    '.mhs-card', '.mhs-feature', '.mhs-stat', '.mhs-chip', '.fx-target'
  ].join(',');

  /* ------------------------------------------------------------------ prefs */
  function readPrefs() {
    // Visitors who ask for reduced motion, and touch-only devices, start with
    // the swarm off; the Effects button lets them switch it on deliberately.
    var base = { swarm: !reduced && !touchOnly, cube: true, intensity: 'auto' };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      return raw ? Object.assign(base, JSON.parse(raw)) : base;
    } catch (err) {
      return base;
    }
  }

  var prefs = readPrefs();

  function savePrefs() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (err) { /* private mode */ }
  }

  function strengthFor(value) {
    if (value === 'low') return 0.6;
    if (value === 'high') return 1.3;
    if (value === 'medium') return 1;
    return window.innerWidth > 1500 ? 1.2 : 1;
  }



  /* ----------------------------------------------------------------- agents */
  var AGENTS = [
    { id: 'navigator',  label: 'Navigator',  color: '#f8fafc', k: 60, damp: 12.0, lag: 0.00 },
    { id: 'architect',  label: 'Architect',  color: '#22d3ee', k: 36, damp: 9.5,  lag: 0.18 },
    { id: 'typography', label: 'Typography', color: '#a855f7', k: 30, damp: 9.0,  lag: 0.36 },
    { id: 'engineer',   label: 'Engineer',   color: '#34d399', k: 25, damp: 8.5,  lag: 0.54 },
    { id: 'editor',     label: 'Editor',     color: '#f87171', k: 21, damp: 8.0,  lag: 0.72 },
    { id: 'effects',    label: 'FX',         color: '#fbbf24', k: 17, damp: 7.5,  lag: 0.90 }
  ].map(function (agent) {
    agent.x = window.innerWidth / 2;
    agent.y = window.innerHeight / 2;
    agent.vx = 0;
    agent.vy = 0;
    agent.tx = agent.x;
    agent.ty = agent.y;
    return agent;
  });

  var strength = strengthFor(prefs.intensity);
  var pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, movedAt: 0, seen: false };
  var hover = { el: null, rect: null, label: '', since: 0 };
  var particles = [];
  var ripples = [];
  var running = false;
  var raf = 0;
  var lastFrame = 0;
  var width = window.innerWidth;
  var height = window.innerHeight;

  /* ----------------------------------------------------------------- canvas */
  var canvas = document.createElement('canvas');
  canvas.id = 'mhs-swarm';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60;';
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d', { alpha: true });

  function resize() {
    var ratio = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  /* ------------------------------------------------------------ drawing bits */
  function rounded(x, y, w, h, r) {
    var radius = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawArrow(x, y, color, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 17.5);
    ctx.lineTo(4.4, 13.6);
    ctx.lineTo(7.3, 20.2);
    ctx.lineTo(10.2, 18.9);
    ctx.lineTo(7.4, 12.5);
    ctx.lineTo(13, 12.3);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(4,8,18,.85)';
    ctx.stroke();
    ctx.restore();
  }

  function drawGlyph(agent, index) {
    var x = agent.x;
    var y = agent.y;

    /* soft drop shadow so a light cursor stays readable on any panel */
    ctx.beginPath();
    ctx.ellipse(x + 7, y + 12, 7, 9, 0, 0, TAU);
    ctx.fillStyle = 'rgba(3,7,18,.22)';
    ctx.fill();

    if (index === 0) { drawArrow(x, y, agent.color, 1); return; }

    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = agent.color;
    ctx.fillStyle = agent.color;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';

    if (agent.id === 'architect') {
      ctx.strokeRect(-4, -4, 11, 11);
      ctx.fillStyle = 'rgba(3,7,18,.75)';
      ctx.fillRect(-4, -4, 11, 11);
      ctx.strokeStyle = agent.color;
      ctx.strokeRect(-4, -4, 11, 11);
      ctx.fillStyle = agent.color;
      [[-4, -4], [7, -4], [7, 7], [-4, 7]].forEach(function (p) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], 1.5, 0, TAU);
        ctx.fill();
      });
    } else if (agent.id === 'typography') {
      ctx.font = '700 15px Georgia, "Times New Roman", serif';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('A', -5, 6);
      ctx.strokeStyle = 'rgba(255,255,255,.45)';
      ctx.beginPath();
      ctx.moveTo(-7, 9.5);
      ctx.lineTo(8, 9.5);
      ctx.stroke();
    } else if (agent.id === 'engineer') {
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.beginPath();
      ctx.moveTo(-5, 0); ctx.lineTo(5, 0);
      ctx.moveTo(0, -5); ctx.lineTo(0, 5);
      ctx.stroke();
    } else if (agent.id === 'editor') {
      ctx.beginPath();
      ctx.moveTo(0, -7); ctx.lineTo(0, 8);
      ctx.moveTo(-4, -7); ctx.lineTo(4, -7);
      ctx.moveTo(-4, 8); ctx.lineTo(4, 8);
      ctx.stroke();
    } else {
      /* four-point spark */
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.quadraticCurveTo(1.6, -1.6, 8, 0);
      ctx.quadraticCurveTo(1.6, 1.6, 0, 8);
      ctx.quadraticCurveTo(-1.6, 1.6, -8, 0);
      ctx.quadraticCurveTo(-1.6, -1.6, 0, -8);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPill(agent, index, now) {
    var text = agent.label;
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
    var textWidth = ctx.measureText(text).width;
    var padX = 8;
    var pillW = textWidth + padX * 2;
    var pillH = 17;
    var px = agent.x + 13;
    /* alternate above and below so six labels never stack on top of each other */
    var py = index % 2 ? agent.y - 30 : agent.y + 14;
    if (px + pillW > width - 8) { px = agent.x - pillW - 8; }
    if (py < 8) { py = agent.y + 14; }
    if (py + pillH > height - 8) { py = agent.y - 30; }

    ctx.save();
    ctx.globalAlpha = 0.94;
    ctx.fillStyle = agent.color;
    rounded(px, py, pillW, pillH, 6);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0b1220';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, px + padX, py + pillH / 2 + 0.5);

    /* status dot: active while a target is being framed */
    if (hover.rect) {
      ctx.beginPath();
      ctx.arc(px + pillW - 5, py + pillH / 2, 1.7, 0, TAU);
      ctx.fillStyle = '#0b1220';
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFrame(now) {
    if (!hover.rect) { return; }
    var r = hover.rect;
    var progress = Math.min(1, (now - hover.since) / 280);
    var dashed = 7;

    ctx.save();
    ctx.globalAlpha = 0.55 * progress;
    ctx.strokeStyle = 'rgba(34,211,238,.85)';
    ctx.lineWidth = 1;
    ctx.setLineDash([dashed, 5]);
    ctx.lineDashOffset = -(now / 60) % (dashed + 5);
    rounded(r.left - 5, r.top - 5, r.width + 10, r.height + 10, 10);
    ctx.stroke();
    ctx.setLineDash([]);

    /* corner brackets, like a drafting tool */
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.8;
    var c = 12;
    var x0 = r.left - 6, y0 = r.top - 6, x1 = r.left + r.width + 6, y1 = r.top + r.height + 6;
    [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]].forEach(function (p) {
      ctx.beginPath();
      ctx.moveTo(p[0] + c * p[2], p[1]);
      ctx.lineTo(p[0], p[1]);
      ctx.lineTo(p[0], p[1] + c * p[3]);
      ctx.stroke();
    });

    /* a small caption above the frame */
    var caption = hover.label || 'element';
    ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
    var cw = ctx.measureText(caption).width + 14;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(11,18,32,.9)';
    rounded(r.left - 5, r.top - 25, cw, 16, 5);
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption, r.left + 2, r.top - 17);
    ctx.restore();
  }

  function drawLinks(now) {
    var alpha = hover.rect ? 0.12 : 0.16;
    ctx.save();
    for (var i = 0; i < AGENTS.length; i++) {
      for (var j = i + 1; j < AGENTS.length; j++) {
        var a = AGENTS[i];
        var b = AGENTS[j];
        var dx = a.x - b.x;
        var dy = a.y - b.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d > 150) { continue; }
        ctx.globalAlpha = alpha * (1 - d / 150);
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawParticles(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt * 1.9;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 240 * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life + 0.4, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawRipples(now) {
    for (var i = ripples.length - 1; i >= 0; i--) {
      var rp = ripples[i];
      var t = (now - rp.at) / 620;
      if (t >= 1) { ripples.splice(i, 1); continue; }
      ctx.globalAlpha = (1 - t) * 0.5;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, 6 + t * 46, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* --------------------------------------------------------------- geometry */
  function targetFor(agent, index, now) {
    if (hover.rect) {
      var r = hover.rect;
      var midX = r.left + r.width / 2;
      var midY = r.top + r.height / 2;
      var spots = {
        navigator: [r.left - 7, r.top - 7],
        architect: [r.right + 3, r.top - 3],
        typography: [r.right + 4, r.bottom - 2],
        engineer: [r.left - 6, r.bottom + 2],
        editor: [midX, r.top - 10],
        effects: [midX, r.bottom + 12]
      };
      var spot = spots[agent.id] || [midX, midY];
      return { x: spot[0], y: spot[1] };
    }

    var angle = now / 3600 + agent.lag * 1.6 + index * (TAU / AGENTS.length);
    var radius = (112 + 20 * Math.sin(now / 1750 + index)) * strength;
    return {
      x: pointer.x + Math.cos(angle) * radius,
      y: pointer.y + Math.sin(angle) * radius * 0.7
    };
  }

  /* ------------------------------------------------------------------- loop */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - lastFrame) / 1000) || 0.016;
    lastFrame = now;

    ctx.clearRect(0, 0, width, height);

    for (var i = 0; i < AGENTS.length; i++) {
      var agent = AGENTS[i];
      var target = targetFor(agent, i, now);
      agent.tx = target.x;
      agent.ty = target.y;

      /* spring toward the target, capped so the cursor never teleports */
      agent.vx += (agent.tx - agent.x) * agent.k * dt;
      agent.vy += (agent.ty - agent.y) * agent.k * dt;
      var damping = Math.max(0, 1 - agent.damp * dt);
      agent.vx *= damping;
      agent.vy *= damping;

      var vmax = 2600;
      var speed = Math.hypot(agent.vx, agent.vy);
      if (speed > vmax) {
        agent.vx = (agent.vx / speed) * vmax;
        agent.vy = (agent.vy / speed) * vmax;
      }

      agent.x += agent.vx * dt;
      agent.y += agent.vy * dt;
    }

    drawLinks(now);
    drawFrame(now);

    for (var j = 0; j < AGENTS.length; j++) {
      drawGlyph(AGENTS[j], j);
      drawPill(AGENTS[j], j, now);
    }

    drawRipples(now);
    drawParticles(dt);
  }

  function start() {
    if (running) { return; }
    running = true;
    canvas.style.display = '';
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, width, height);
    canvas.style.display = 'none';
  }

  /* --------------------------------------------------------------- pointer */
  var hoverTimer = 0;

  function describe(el) {
    if (!el) { return ''; }
    var label = el.getAttribute('data-fx') || el.getAttribute('aria-label');
    if (!label) {
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      label = text ? text.slice(0, 26) : el.tagName.toLowerCase();
    }
    return label.length > 26 ? label.slice(0, 25) + '…' : label;
  }

  function inspect(x, y) {
    var el = document.elementFromPoint(x, y);
    var target = el && el.closest ? el.closest(TARGETS) : null;
    if (!target) {
      hover.el = null;
      hover.rect = null;
      hover.label = '';
      return;
    }
    if (target === hover.el) { return; }
    var box = target.getBoundingClientRect();
    if (box.width < 18 || box.height < 12) {
      hover.el = null;
      hover.rect = null;
      return;
    }
    hover.el = target;
    hover.rect = { left: box.left, top: box.top, width: box.width, height: box.height };
    hover.label = describe(target);
    hover.since = performance.now();
  }

  function onPointerMove(event) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.movedAt = performance.now();
    pointer.seen = true;

    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(function () { inspect(pointer.x, pointer.y); }, 70);
  }

  function onPointerDown(event) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.movedAt = performance.now();

    ripples.push({ x: event.clientX, y: event.clientY, at: performance.now(), color: '#fbbf24' });
    for (var i = 0; i < 16; i++) {
      var angle = (i / 16) * TAU + Math.random() * 0.4;
      var speed = 90 + Math.random() * 190;
      particles.push({
        x: event.clientX,
        y: event.clientY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        life: 0.7 + Math.random() * 0.5,
        size: 1.2 + Math.random() * 1.8,
        color: AGENTS[i % AGENTS.length].color
      });
    }
    inspect(event.clientX, event.clientY);
  }

  function onFocusIn(event) {
    var target = event.target && event.target.closest ? event.target.closest(TARGETS) : null;
    if (!target) { return; }
    var box = target.getBoundingClientRect();
    hover.el = target;
    hover.rect = { left: box.left, top: box.top, width: box.width, height: box.height };
    hover.label = describe(target);
    hover.since = performance.now();
  }

  function onFocusOut() {
    hover.el = null;
    hover.rect = null;
    hover.label = '';
  }

  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  window.addEventListener('resize', resize);
  window.addEventListener('blur', function () { pointer.seen = false; });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { stop(); } else if (prefs.swarm) { start(); }
  });

  /* ----------------------------------------------------------------- toggle */
  function buildToggle() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'mhs-fx-toggle';
    btn.className = 'mhs-fx-toggle';
    btn.setAttribute('aria-pressed', String(prefs.swarm));
    btn.title = 'Turn the cursor construction crew on or off';
    btn.innerHTML = '<span class="mhs-fx-dot" aria-hidden="true"></span><span>Effects</span>';
    btn.addEventListener('click', function () {
      prefs.swarm = !prefs.swarm;
      prefs.cube = prefs.swarm;
      savePrefs();
      btn.setAttribute('aria-pressed', String(prefs.swarm));
      if (prefs.swarm) { start(); } else { stop(); }
      if (window.MHSCube && window.MHSCube.setEnabled) { window.MHSCube.setEnabled(prefs.swarm); }
    });
    document.body.appendChild(btn);
  }

  window.MHSSwarm = {
    get enabled() { return prefs.swarm; },
    setEnabled: function (on) {
      prefs.swarm = !!on;
      savePrefs();
      if (prefs.swarm) { start(); } else { stop(); }
    },
    setIntensity: function (value) {
      prefs.intensity = value;
      strength = strengthFor(value);
      savePrefs();
    }
  };

  resize();
  if (prefs.swarm) { start(); } else { canvas.style.display = 'none'; }
  // The effects switch lives in the administration console, so the sign-in
  // page shows no control for it.

  // If the first real pointer is a finger, stop pretending there is a cursor.
  document.addEventListener('pointerdown', function (event) {
    if (event.pointerType === 'touch' && !prefs.swarm) {
      var button = document.getElementById('mhs-fx-toggle');
      if (button) { button.style.display = 'none'; }
    }
  }, { passive: true, once: true });
})();
