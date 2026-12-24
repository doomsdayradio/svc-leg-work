(function attachFireworks(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.Fireworks = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createFireworksModule() {
  "use strict";

  // Feuerwerk ueber der Seite: Gewinner loesen Funken-Regen aus.
  // Eigene Canvas-Partikel ohne Bibliothek. Der Canvas wird nur solange
  // Partikel fliegen angelegt und danach wieder entfernt.

  const COLORS = ["#f6c85f", "#c5f277", "#ffab9e", "#8fd6ff", "#ff9ad5", "#ffffff"];

  function createFireworks(options) {
    const opts = options || {};
    const doc = opts.document;
    const win = opts.window;
    if (!doc || typeof doc.createElement !== "function" || !doc.body) {
      return { burst() { return false; }, enabled: false, debug() { return { particles: 0, running: false }; } };
    }
    let canvas = null;
    let ctx = null;
    let particles = [];
    let running = false;

    function ensureCanvas() {
      if (canvas) {
        return Boolean(ctx);
      }
      canvas = doc.createElement("canvas");
      canvas.className = "fireworks-canvas";
      if (typeof canvas.setAttribute === "function") {
        canvas.setAttribute("aria-hidden", "true");
      }
      doc.body.appendChild(canvas);
      ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
      resize();
      return Boolean(ctx);
    }

    function resize() {
      if (!canvas || !win) {
        return;
      }
      canvas.width = win.innerWidth || 1280;
      canvas.height = win.innerHeight || 800;
    }

    function spawn(x, y, count, power) {
      for (let index = 0; index < count; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (0.35 + Math.random() * 0.65) * power;
        const life = 55 + Math.floor(Math.random() * 55);
        particles.push({
          x,
          y,
          px: x,
          py: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life,
          maxLife: life,
          size: 2 + Math.random() * 2.5,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
        });
      }
    }

    function schedule() {
      if (win && typeof win.requestAnimationFrame === "function") {
        win.requestAnimationFrame(frame);
      } else if (win && typeof win.setTimeout === "function") {
        win.setTimeout(frame, 16);
      }
    }

    function frame() {
      if (!ctx || !canvas) {
        running = false;
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "lighter";
      const alive = [];
      for (const particle of particles) {
        particle.life -= 1;
        if (particle.life <= 0) {
          continue;
        }
        particle.px = particle.x;
        particle.py = particle.y;
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += 0.045;
        particle.vx *= 0.985;
        ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = particle.size;
        ctx.beginPath();
        ctx.moveTo(particle.px, particle.py);
        ctx.lineTo(particle.x, particle.y);
        ctx.stroke();
        alive.push(particle);
      }
      particles = alive;
      ctx.globalAlpha = 1;
      if (particles.length > 0) {
        schedule();
        return;
      }
      running = false;
      if (doc.body && typeof doc.body.removeChild === "function") {
        doc.body.removeChild(canvas);
      }
      canvas = null;
      ctx = null;
    }

    function burst(options) {
      const config = options || {};
      if (!ensureCanvas()) {
        return false;
      }
      const x = Number.isFinite(config.x) ? config.x : canvas.width * (0.2 + Math.random() * 0.6);
      const y = Number.isFinite(config.y) ? config.y : canvas.height * (0.15 + Math.random() * 0.35);
      const power = Number.isFinite(config.power) ? config.power : 5;
      spawn(x, y, config.count || 90, power);
      if (!running) {
        running = true;
        frame();
      }
      return true;
    }

    return {
      burst,
      enabled: true,
      debug() {
        return { particles: particles.length, running, hasCanvas: Boolean(canvas) };
      },
    };
  }

  return { createFireworks };
});
