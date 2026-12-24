"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Fireworks = require("../fireworks.js");

// Fake-Canvas mit 2D-Kontext, der nur Aufrufe zaehlt.
function createFakeCanvas() {
  const calls = { clearRect: 0, stroke: 0 };
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    strokeStyle: "",
    lineWidth: 1,
    clearRect() { calls.clearRect += 1; },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() { calls.stroke += 1; },
  };
  return {
    className: "",
    width: 0,
    height: 0,
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    getContext() { return ctx; },
    calls,
  };
}

function createFakeDocument() {
  const body = {
    children: [],
    appendChild(child) { this.children.push(child); return child; },
    removeChild(child) {
      const index = this.children.indexOf(child);
      if (index >= 0) {
        this.children.splice(index, 1);
      }
      return child;
    },
  };
  return {
    body,
    createElement(tag) {
      assert.equal(tag, "canvas");
      return createFakeCanvas();
    },
  };
}

function createFakeWindow() {
  return {
    innerWidth: 800,
    innerHeight: 600,
    pendingFrame: null,
    requestAnimationFrame(callback) {
      this.pendingFrame = callback;
      return 1;
    },
  };
}

// Stept die Frame-Schleife, bis keine Partikel mehr fliegen (mit Kappe).
function runFrames(win, cap = 500) {
  let steps = 0;
  while (win.pendingFrame && steps < cap) {
    const callback = win.pendingFrame;
    win.pendingFrame = null;
    callback();
    steps += 1;
  }
  return steps;
}

test("Fireworks: ohne Document ist das Modul ein No-op", () => {
  const fireworks = Fireworks.createFireworks({});
  assert.equal(fireworks.enabled, false);
  assert.equal(fireworks.burst({}), false);
  assert.deepEqual(fireworks.debug(), { particles: 0, running: false });
});

test("Fireworks: Burst legt Canvas an, Partikel fliegen und raeumen auf", () => {
  const doc = createFakeDocument();
  const win = createFakeWindow();
  const fireworks = Fireworks.createFireworks({ document: doc, window: win });
  assert.equal(fireworks.enabled, true);

  const ok = fireworks.burst({ x: 400, y: 200, count: 50, power: 5 });
  assert.equal(ok, true);
  assert.equal(doc.body.children.length, 1, "Canvas haengt am Body");
  const canvas = doc.body.children[0];
  assert.equal(canvas.className, "fireworks-canvas");
  assert.equal(canvas.attributes["aria-hidden"], "true");
  assert.equal(canvas.width, 800, "Canvas auf Fensterbreite");
  assert.equal(canvas.height, 600, "Canvas auf Fensterhoehe");
  assert.ok(fireworks.debug().particles > 0, "Partikel unterwegs");
  assert.equal(fireworks.debug().running, true);
  assert.ok(canvas.calls.stroke > 0, "Partikel wurden gezeichnet");

  // Zweiter Burst waehrend des Flugs: kein zweiter Canvas.
  fireworks.burst({ count: 20 });
  assert.equal(doc.body.children.length, 1, "nur ein Canvas");

  const steps = runFrames(win);
  assert.ok(steps > 0 && steps < 500, "Frame-Schleife laeuft und endet");
  assert.equal(fireworks.debug().particles, 0, "alle Partikel verglueht");
  assert.equal(fireworks.debug().running, false);
  assert.equal(doc.body.children.length, 0, "Canvas wieder entfernt");
});

test("Fireworks: Burst ohne Kontext (kein 2D) ist ein No-op", () => {
  const doc = createFakeDocument();
  const original = doc.createElement;
  doc.createElement = (tag) => {
    const canvas = original(tag);
    canvas.getContext = () => null;
    return canvas;
  };
  const fireworks = Fireworks.createFireworks({ document: doc, window: createFakeWindow() });
  assert.equal(fireworks.burst({}), false);
});
