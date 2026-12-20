# Mengo Hub landing (Flask)

    pip install flask
    python app.py        # http://127.0.0.1:5000

- app.py                      route + demo data (merge `home()` into your repo's app)
- templates/                  base.html, index.html, _macros.html (Jinja)
- static/css/mhs.css          all custom CSS (cube, boot, overlay, 3D stage)
- static/js/main.js           bootstraps engine, settings panel, modal
- static/js/cube.js           3D nav cube (vanilla JS)
- static/js/boot.js           boot sequence
- static/js/construction/     cursor-swarm engine (compiled from your TS, no React needed)

Tailwind: base.html loads the pinned Tailwind browser build from a CDN so the existing
utility classes work with no build step. Before production, replace it with a compiled CSS file.
