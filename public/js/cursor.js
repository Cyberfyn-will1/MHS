/*
 * Cursor construction effect (landing page and login page only)
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-05
 * Purpose: Draw a short, warm trail behind the mouse pointer so the page feels
 *          crafted rather than static. It switches itself off on touch screens
 *          and for visitors who ask for reduced motion.
 */
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (reduced || touch) return;

  var canvas = document.createElement('canvas');
  canvas.id = 'mhs-cursor-layer';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;';
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d');
  var points = [];
  var maxPoints = 22;
  var mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

  function resize() {
    var ratio = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * ratio;
    canvas.height = window.innerHeight * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function onMove(event) {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    points.push({ x: mouse.x, y: mouse.y, life: 1 });
    if (points.length > maxPoints) points.shift();
  }

  function draw() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      p.life *= 0.94;
      var size = Math.max(0.4, 3.2 * p.life);
      var alpha = Math.max(0, p.life * 0.55);
      var hue = 38 - (i / points.length) * 14; // amber to red, the school colours

      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fillStyle = 'hsla(' + hue + ', 90%, 58%, ' + alpha + ')';
      ctx.fill();
    }

    // A soft ring right at the pointer.
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 11, 0, Math.PI * 2);
    ctx.strokeStyle = 'hsla(38, 92%, 60%, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMove, { passive: true });
  resize();
  draw();
})();
