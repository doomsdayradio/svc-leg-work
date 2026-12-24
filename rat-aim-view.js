(function attachRatAimView(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.RatAimView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRatAimViewModule() {
  "use strict";

  const decimalFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const fineFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  // Vier Hamsterräder: drei Seilräder (eines pro Seil) plus Triggerrad.
  // min/max steuern die Tempo-Slider im Ratten-Tooltip-Menü.
  const WHEELS = Object.freeze({
    height: Object.freeze({ x: 140, y: 105, radius: 62, rope: "rope-height", rat: "#c5f277", label: "Höhenrad", min: -120, max: 120 }),
    width: Object.freeze({ x: 140, y: 250, radius: 62, rope: "rope-width", rat: "#7db8f2", label: "Breitenrad", min: -120, max: 120 }),
    tilt: Object.freeze({ x: 140, y: 395, radius: 62, rope: "rope-tilt", rat: "#f6c85f", label: "Neigungsrad", min: -120, max: 120 }),
    trigger: Object.freeze({ x: 355, y: 395, radius: 52, rope: "rope-trigger", rat: "#f2994a", label: "Triggerrad", min: 0, max: 180 }),
  });
  const WHEEL_KEYS = Object.freeze(["height", "width", "tilt", "trigger"]);
  const ROPE_KEYS = Object.freeze(["height", "width", "tilt"]);
  const WHIPPER_COLOR = "#b59a6a";
  const RING_CATEGORIES = Object.freeze(["10", "9", "8", "7", "6", "5", "miss"]);
  const RING_LABELS = Object.freeze({
    "10": "10er", "9": "9er", "8": "8er", "7": "7er", "6": "6er", "5": "5er", miss: "daneben",
  });

  // Ring-Band-Chart fuer den Radius-Verlauf: jede Kategorie ist ein gleich
  // hohes horizontales Band (10er unten, Daneben oben), innerhalb des Bandes
  // linear ueber den Radius skaliert. So bleibt jeder Ring unabhaengig von
  // der Verteilung sichtbar. Geometrie in viewBox-Einheiten (600 x 150).
  const SEQ_BANDS = Object.freeze([
    { category: "10", min: 0, max: 5 },
    { category: "9", min: 5, max: 10 },
    { category: "8", min: 10, max: 20 },
    { category: "7", min: 20, max: 30 },
    { category: "6", min: 30, max: 40 },
    { category: "5", min: 40, max: 50 },
    { category: "miss", min: 50, max: null },
  ]);
  const SEQ_GEOM = Object.freeze({ left: 38, right: 592, top: 10, bottom: 132 });

  function createSvgNode(document, tagName, attributes = {}, text = "") {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tagName);
    for (const [name, value] of Object.entries(attributes)) {
      node.setAttribute(name, String(value));
    }
    if (text) node.textContent = text;
    return node;
  }

  function formatSigned(value, digits = 1) {
    const formatter = digits === 2 ? fineFormatter : decimalFormatter;
    return `${value > 0 ? "+" : ""}${formatter.format(value)}`;
  }

  function pointOnWheel(wheel, angle, radius = wheel.radius * 0.82) {
    const radians = angle * Math.PI / 180;
    return {
      x: wheel.x + Math.cos(radians) * radius,
      y: wheel.y + Math.sin(radians) * radius,
    };
  }

  function line(document, first, second, className) {
    return createSvgNode(document, "line", {
      x1: first.x.toFixed(2),
      y1: first.y.toFixed(2),
      x2: second.x.toFixed(2),
      y2: second.y.toFixed(2),
      class: className,
    });
  }

  // Schlitten-Ruecklauf in px, abhaengig von der Zeit seit dem Schuss:
  // schnell nach hinten, dann geduaempft zurueck in Ruhestellung.
  function recoilOffset(secondsSinceShot) {
    const t = secondsSinceShot;
    if (!(t >= 0) || t > 0.3) {
      return 0;
    }
    if (t < 0.06) {
      return 16 * (t / 0.06);
    }
    return 16 * (1 - (t - 0.06) / 0.24);
  }

  // Komplette Schuss-Animation als SVG-Knoten, rein zeitgesteuert aus
  // snapshot.time - latestShot.time: Muendungsfeuer, Projektil mit Spur,
  // Einschlag-Explosion mit Funken und ausgeworfene Huelse (Parabel + Drall).
  function renderShotEffects(document, snapshot, pivot, tiltDegrees, recoil, scene, targetDy = 0) {
    const nodes = [];
    const latest = snapshot.latestShot;
    if (!latest) {
      return nodes;
    }
    const t = snapshot.time - latest.time;
    if (!(t >= 0) || t > scene.flightSeconds + 1.2) {
      return nodes;
    }

    const radians = (tiltDegrees * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const impact = {
      x: scene.targetX + latest.x * scene.pxPerCm,
      y: scene.targetY + targetDy + latest.y * scene.pxPerCm,
    };
    // Mündung wandert mit dem Schlitten-Ruecklauf mit.
    const muzzle = {
      x: pivot.x + cos * (scene.barrelLength - recoil),
      y: pivot.y + sin * (scene.barrelLength - recoil),
    };
    // Langsame Flugzeit: die 3D-Kugel (three.js) fliegt auf derselben
    // Zeitachse, die 2D-Einschlageffekte starten bei ihrer Ankunft.
    const flight = scene.flightSeconds;

    // Muendungsfeuer: kurzer Blitz plus Strahlen.
    if (t < 0.06) {
      const strength = 1 - t / 0.06;
      nodes.push(createSvgNode(document, "circle", {
        cx: muzzle.x.toFixed(2),
        cy: muzzle.y.toFixed(2),
        r: (4 + 10 * strength).toFixed(2),
        class: "rat-muzzle-flash",
        opacity: strength.toFixed(2),
      }));
      for (let spike = 0; spike < 4; spike += 1) {
        const angle = radians + (spike - 1.5) * 0.5;
        const length = 18 * strength;
        nodes.push(line(document, muzzle, {
          x: muzzle.x + Math.cos(angle) * length,
          y: muzzle.y + Math.sin(angle) * length,
        }, "rat-muzzle-spike"));
      }
    }

    // Mündungsglut: glüht nach dem Schuss kurz an der Mündung nach.
    const heat = Math.max(0, 1 - t / 0.9);
    if (heat > 0) {
      nodes.push(createSvgNode(document, "circle", {
        cx: muzzle.x.toFixed(2),
        cy: muzzle.y.toFixed(2),
        r: (4 + 4 * heat).toFixed(2),
        class: "rat-muzzle-heat",
        opacity: (heat * 0.5).toFixed(2),
      }));
    }

    // Das Projektil selbst rendert die 3D-Ebene (three.js) auf derselben
    // Zeitachse; hier bleiben Mündungsfeuer, Glut, Einschlag und Hülse.

    // Einschlag: Blitz, expandierender Ring und deterministische Funken.
    const sinceImpact = t - flight;
    if (sinceImpact >= 0 && sinceImpact < 0.55) {
      const fade = 1 - sinceImpact / 0.55;
      if (sinceImpact < 0.08) {
        nodes.push(createSvgNode(document, "circle", {
          cx: impact.x.toFixed(2),
          cy: impact.y.toFixed(2),
          r: (3 + 10 * (1 - sinceImpact / 0.08)).toFixed(2),
          class: "rat-impact-flash",
        }));
      }
      nodes.push(createSvgNode(document, "circle", {
        cx: impact.x.toFixed(2),
        cy: impact.y.toFixed(2),
        r: (5 + sinceImpact * 60).toFixed(2),
        class: "rat-impact-ring",
        opacity: fade.toFixed(2),
      }));
      for (let spark = 0; spark < 6; spark += 1) {
        const angle = (((latest.id * 37 + spark * 61) % 360) * Math.PI) / 180;
        const length = 16 * fade;
        nodes.push(line(document, impact, {
          x: impact.x + Math.cos(angle) * length,
          y: impact.y + Math.sin(angle) * length,
        }, "rat-spark"));
      }
    }

    // Auswurf: Huelse fliegt aus dem Auswurffenster mit Parabel und Drall.
    if (t > 0.02) {
      const sinceEject = t - 0.02;
      const port = {
        x: pivot.x + (30 - recoil) * cos + 12 * sin,
        y: pivot.y + (30 - recoil) * sin - 12 * cos,
      };
      const velocityX = 40 * cos + 160 * sin;
      const velocityY = 40 * sin - 160 * cos;
      const gravity = 520;
      const casingX = port.x + velocityX * sinceEject;
      const casingY = port.y + velocityY * sinceEject + 0.5 * gravity * sinceEject * sinceEject;
      const opacity = sinceEject < 0.7 ? 1 : Math.max(0, 1 - (sinceEject - 0.7) / 0.28);
      if (opacity > 0) {
        nodes.push(createSvgNode(document, "rect", {
          x: -3.5,
          y: -1.5,
          width: 7,
          height: 3,
          rx: 1,
          class: "rat-casing",
          opacity: opacity.toFixed(2),
          transform: `translate(${casingX.toFixed(2)} ${casingY.toFixed(2)}) rotate(${(sinceEject * 900).toFixed(1)})`,
        }));
      }
    }

    return nodes;
  }

  // --- Laufratten in den Hamsterraedern -------------------------------------
  // Anatomisch aufgebaute Ratte mit Galopp-Gang: vier Beine mit drei Segmenten
  // und Zehen, langer Schweif mit Ringeln, Ohren mit Innenohr und Fellbuescheln,
  // Auge mit Pupille und Glanz, Nase mit Nasenloch, Maul, Wange und sieben
  // Schnurrhaare. Fell-Streichungen entlang von Ruecken und Bauch. Alles wird
  // deterministisch aus dem Radwinkel abgeleitet — die Animation laeuft im Takt
  // des Rads und bleibt in Tests stabil.
  function createRat(document, x, y, color, angle, scale = 1) {
    const phase = (angle * Math.PI) / 180;
    const bob = Math.sin(phase * 2) * 2.2;
    const shuffle = Math.sin(phase * 2 + 1) * 1.6;
    const pitch = Math.sin(phase * 4) * 1.6; // leichter Koerper-Nick im Galopp
    const group = createSvgNode(document, "g", {
      class: "rat-runner",
      transform: `translate(${(x + shuffle).toFixed(2)} ${(y + bob).toFixed(2)}) scale(${scale})`,
      style: `color: ${color}`,
    });
    const body = createSvgNode(document, "g", {
      transform: `rotate(${pitch.toFixed(2)} 0 2)`,
    });
    group.append(body);

    // Schweif: langer, sich verjungender Ratten-Schweif mit Ringeln und Welle.
    const wave = Math.sin(phase * 3) * 3.5;
    const tipY = -2 + wave * 1.4;
    body.append(createSvgNode(document, "path", {
      d: `M -13 1 Q -27 ${(6 + wave).toFixed(1)} -42 ${tipY.toFixed(1)} Q -27 ${(10 + wave).toFixed(1)} -13 5 Z`,
      class: "rat-tail",
    }));
    for (let ring = 0; ring < 7; ring += 1) {
      const t = 0.14 + ring * 0.12;
      const rx = -13 - 29 * t;
      const ry = 3 + (tipY - 3) * t + wave * t * 0.6;
      body.append(line(document, { x: rx, y: ry - 1.4 }, { x: rx - 1.2, y: ry + 1.4 }, "rat-tail-ring"));
    }

    // Hinterbeine (fern, dunkler, gegenphasig): Hüfte-Knie-Sprunggelenk-Pfote.
    const farSwing = Math.sin(phase * 4 + Math.PI) * 4.5;
    const farLegs = [
      { hip: { x: -7, y: 3 }, knee: { x: -9 + farSwing * 0.4, y: 8 }, ankle: { x: -7 + farSwing * 0.8, y: 11.5 }, foot: { x: -5 + farSwing, y: 14.5 } },
      { hip: { x: 7, y: 3 }, knee: { x: 9 - farSwing * 0.4, y: 8 }, ankle: { x: 7 - farSwing * 0.8, y: 11.5 }, foot: { x: 5 - farSwing, y: 14.5 } },
    ];
    for (const leg of farLegs) {
      body.append(createSvgNode(document, "path", {
        d: `M ${leg.hip.x} ${leg.hip.y} L ${leg.knee.x.toFixed(1)} ${leg.knee.y} L ${leg.ankle.x.toFixed(1)} ${leg.ankle.y} L ${leg.foot.x.toFixed(1)} ${leg.foot.y}`,
        class: "rat-legs-far",
      }));
      body.append(createSvgNode(document, "ellipse", {
        cx: leg.foot.x.toFixed(2), cy: leg.foot.y, rx: 2.1, ry: 1.2, class: "rat-foot rat-foot-far",
      }));
    }

    // Koerper: gespitzte Schnauze, gewölbter Ruecken, schwere Kruppe, Schulter.
    body.append(createSvgNode(document, "path", {
      d: "M 30 -4 Q 26 -11 18 -11 Q 12 -13 4 -13 Q -8 -13 -15 -7 Q -21 -2 -19 3 Q -17 8 -8 9 Q 2 10 10 7 Q 18 5 22 1 Q 27 -1 30 -4 Z",
      class: "rat-body",
    }));
    body.append(
      createSvgNode(document, "ellipse", { cx: -10, cy: 1.5, rx: 8.5, ry: 7, class: "rat-haunch" }),
      createSvgNode(document, "ellipse", { cx: 12, cy: -2, rx: 6.5, ry: 6, class: "rat-shoulder" }),
      createSvgNode(document, "path", {
        d: "M -14 6 Q -4 10 8 7 Q 14 5 18 2 Q 8 8 -4 8 Q -12 8 -14 6 Z",
        class: "rat-belly",
      }),
      createSvgNode(document, "path", {
        d: "M 18 -11 Q 4 -13 -8 -12 Q -14 -10 -17 -6 Q -10 -11 2 -11 Q 12 -11 18 -11 Z",
        class: "rat-shade",
      }),
      createSvgNode(document, "path", {
        d: "M 16 -10.5 Q 4 -12.4 -6 -11.4",
        class: "rat-sheen",
      }),
    );
    // Fell-Streichungen entlang von Ruecken und Kruppe plus Bauchfell.
    for (let fur = 0; fur < 10; fur += 1) {
      const fx = -17 + fur * 3.6;
      const fy = -6.5 - Math.sin((fur / 9) * Math.PI) * 5.5;
      body.append(line(document, { x: fx, y: fy }, { x: fx - 2.2, y: fy + 2.4 }, "rat-fur"));
    }
    for (let fur = 0; fur < 4; fur += 1) {
      const fx = -8 + fur * 5;
      body.append(line(document, { x: fx, y: 7.6 }, { x: fx + 1.6, y: 9.2 }, "rat-fur"));
    }

    // Kopf: Wange, Ohren mit Innenohr, Auge mit Pupille und Glanz, Nase mit
    // Nasenloch, Maul und Kieferlinie.
    const earTwitch = Math.sin(phase * 5) * 1.2;
    const blink = Math.floor(((angle % 360) + 360) % 360) % 137 < 6 ? 0.4 : 1.9;
    body.append(
      createSvgNode(document, "path", {
        d: "M 14 -6 Q 20 -8 24 -5 Q 26 -2 24 0 Q 19 1 15 -1 Z",
        class: "rat-cheek",
      }),
      createSvgNode(document, "circle", { cx: 11.5, cy: (-13.5 + earTwitch).toFixed(2), r: 3.6, class: "rat-ear rat-ear-far" }),
      createSvgNode(document, "circle", { cx: 17, cy: (-14.5 - earTwitch).toFixed(2), r: 4.4, class: "rat-ear" }),
      createSvgNode(document, "circle", { cx: 17, cy: (-14.5 - earTwitch).toFixed(2), r: 2.3, class: "rat-ear-inner" }),
      createSvgNode(document, "ellipse", { cx: 21, cy: -7.5, rx: 1.9, ry: blink, class: "rat-eye" }),
      createSvgNode(document, "ellipse", { cx: 21.2, cy: -7.5, rx: 0.8, ry: (blink * 0.75).toFixed(2), class: "rat-pupil" }),
      createSvgNode(document, "circle", { cx: 20.4, cy: -8.2, r: 0.55, class: "rat-eye-glint" }),
      createSvgNode(document, "circle", { cx: 29.6, cy: -4.2, r: 1.5, class: "rat-nose" }),
      createSvgNode(document, "circle", { cx: 30.1, cy: -4.6, r: 0.45, class: "rat-nostril" }),
      createSvgNode(document, "path", { d: "M 25 -1.5 Q 27.5 -0.5 29.5 -2", class: "rat-mouth" }),
      createSvgNode(document, "path", { d: "M 23 0.5 Q 26 1.5 28.5 0.2", class: "rat-mouth" }),
    );
    // Fellbueschel an den Ohren.
    body.append(
      line(document, { x: 15.5, y: -17.5 - earTwitch }, { x: 14.8, y: -19.6 - earTwitch }, "rat-fur"),
      line(document, { x: 18.5, y: -18.2 - earTwitch }, { x: 18.2, y: -20.4 - earTwitch }, "rat-fur"),
    );
    // Schnurrhaare: sieben feine, geschwungene Haare in zwei Laengen.
    for (let whisker = 0; whisker < 7; whisker += 1) {
      const spread = (whisker - 3) * 2.1;
      const reach = whisker % 2 === 0 ? 38 : 34;
      body.append(createSvgNode(document, "path", {
        d: `M 27 -4 Q 32 ${(-4 + spread * 0.6).toFixed(1)} ${reach} ${(-3 + spread).toFixed(1)}`,
        class: "rat-whisker",
      }));
    }

    // Vorderbeine (nah) im Galopp-Takt: Schulter-Ellenbogen-Handgelenk-Pfote
    // mit Zehen.
    const nearSwing = Math.sin(phase * 4) * 4.5;
    const nearLegs = [
      { hip: { x: 8, y: 4 }, knee: { x: 9 + nearSwing * 0.4, y: 9 }, ankle: { x: 10 + nearSwing * 0.8, y: 12 }, foot: { x: 10 + nearSwing, y: 14.5 } },
      { hip: { x: -5, y: 4 }, knee: { x: -6 - nearSwing * 0.4, y: 9 }, ankle: { x: -6 - nearSwing * 0.8, y: 12 }, foot: { x: -6 - nearSwing, y: 14.5 } },
    ];
    for (const leg of nearLegs) {
      body.append(createSvgNode(document, "path", {
        d: `M ${leg.hip.x} ${leg.hip.y} L ${leg.knee.x.toFixed(1)} ${leg.knee.y} L ${leg.ankle.x.toFixed(1)} ${leg.ankle.y} L ${leg.foot.x.toFixed(1)} ${leg.foot.y}`,
        class: "rat-legs",
      }));
      body.append(createSvgNode(document, "ellipse", {
        cx: leg.foot.x.toFixed(2), cy: leg.foot.y, rx: 2.2, ry: 1.3, class: "rat-foot",
      }));
      for (let toe = -1; toe <= 1; toe += 1) {
        body.append(line(document,
          { x: leg.foot.x + toe * 1.1, y: leg.foot.y + 0.8 },
          { x: leg.foot.x + toe * 1.5 + 0.8, y: leg.foot.y + 2.1 },
          "rat-toes"));
      }
    }

    return group;
  }

  function createRotor(document, wheel, angle, className) {
    const group = createSvgNode(document, "g", {
      class: `rat-rotor ${className}`,
      transform: `rotate(${angle.toFixed(2)} ${wheel.x} ${wheel.y})`,
      style: `color: ${wheel.rat}`,
    });
    for (let index = 0; index < 12; index += 1) {
      const end = pointOnWheel(wheel, index * 30, wheel.radius - 7);
      group.append(line(document, wheel, end, "rat-spoke"));
    }
    for (const phase of [0, 120, 240]) {
      const pin = pointOnWheel(wheel, phase);
      group.append(createSvgNode(document, "circle", {
        cx: pin.x,
        cy: pin.y,
        r: 5,
        class: "rat-crank-pin",
      }));
    }
    return group;
  }

  function createCircle(document, cx, cy, radius, className) {
    return createSvgNode(document, "circle", { cx, cy, r: radius, class: className });
  }

  function createRatAimView(options) {
    const { document, RatAim } = options;
    // Geometrie kommt aus dem Modell, damit Lauf, Flugbahn und Einschlag
    // dieselben Konstanten verwenden und visuell zusammenpassen.
    const SCENE = RatAim.SCENE;
    const TARGET = Object.freeze({ x: SCENE.targetX, y: SCENE.targetY, scale: SCENE.pxPerCm });
    const byId = (id) => document.querySelector(`#${id}`);
    const elements = {
      sceneStatic: byId("rat-scene-static-layer"),
      ropes: byId("rat-rope-layer"),
      rotors: byId("rat-rotor-layer"),
      rats: byId("rat-runner-layer"),
      gun: byId("rat-gun-layer"),
      shot: byId("rat-shot-layer"),
      targetShots: byId("rat-target-shot-layer"),
      scatterStatic: byId("rat-scatter-static-layer"),
      scatterLine: byId("rat-scatter-line-layer"),
      scatterShots: byId("rat-scatter-shot-layer"),
      sequence: byId("rat-sequence-layer"),
      histogram: byId("rat-ring-histogram"),
      shotBody: byId("rat-shot-body"),
      tabs: typeof document.querySelectorAll === "function"
        ? [...document.querySelectorAll("[data-rat-tab]")]
        : [],
      panels: typeof document.querySelectorAll === "function"
        ? [...document.querySelectorAll("[data-rat-panel]")]
        : [],
      statCount: byId("rat-stat-count"),
      statAverageX: byId("rat-stat-average-x"),
      statAverageY: byId("rat-stat-average-y"),
      statAverageRadius: byId("rat-stat-average-radius"),
      statStdDev: byId("rat-stat-stddev"),
      statCep: byId("rat-stat-cep"),
      statHitRate: byId("rat-stat-hitrate"),
      statEntropy: byId("rat-stat-entropy"),
      entropyBar: byId("rat-entropy-bar"),
    };
    let snapshot = null;
    let staticBuilt = false;
    let shotKey = null;
    let lastShotFrame = null;
    let targetGroupRef = null;

    // --- Sub-Tabs (Arena / Auswertung) ---

    function selectTab(name) {
      for (const tab of elements.tabs) {
        tab.setAttribute("aria-selected", String(tab.dataset.ratTab === name));
      }
      for (const panel of elements.panels) {
        panel.hidden = panel.dataset.ratPanel !== name;
      }
    }

    // --- Kleine DOM-Helfer ---

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) {
        node.className = className;
      }
      if (text !== undefined) {
        node.textContent = text;
      }
      return node;
    }

    function buildStaticLayers() {
      const scene = [];

      // Defs: Verlaeufe fuer Hintergrund, Metall und Holo-Ziel (per CSS referenziert).
      const defs = createSvgNode(document, "defs");
      defs.innerHTML =
        '<radialGradient id="rat-bg-glow" cx="50%" cy="42%" r="75%">' +
        '<stop offset="0%" stop-color="#16233d"/><stop offset="55%" stop-color="#0b1120"/><stop offset="100%" stop-color="#05070d"/>' +
        "</radialGradient>" +
        '<linearGradient id="rat-metal" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="#3d4a63"/><stop offset="45%" stop-color="#1c2536"/><stop offset="100%" stop-color="#0d1320"/>' +
        "</linearGradient>" +
        '<linearGradient id="rat-metal-slide" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="#55637f"/><stop offset="45%" stop-color="#2a3448"/><stop offset="100%" stop-color="#141b28"/>' +
        "</linearGradient>" +
        '<linearGradient id="rat-metal-frame" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="#4a5670"/><stop offset="50%" stop-color="#262f42"/><stop offset="100%" stop-color="#131a26"/>' +
        "</linearGradient>" +
        '<pattern id="rat-grip-checker" width="5" height="5" patternUnits="userSpaceOnUse">' +
        '<rect width="5" height="5" fill="#10151f"/>' +
        '<path d="M0 5 L5 0 M0 0 L5 5" stroke="#33415c" stroke-width="0.9"/>' +
        "</pattern>" +
        '<radialGradient id="rat-target-holo" cx="50%" cy="50%" r="50%">' +
        '<stop offset="0%" stop-color="#1b2f4d" stop-opacity="0.85"/>' +
        '<stop offset="70%" stop-color="#0e1a2e" stop-opacity="0.85"/>' +
        '<stop offset="100%" stop-color="#0e1a2e" stop-opacity="0.3"/>' +
        "</radialGradient>";
      scene.push(defs);

      // Hintergrund: tiefer Blau-Schwarz-Verlauf.
      scene.push(createSvgNode(document, "rect", {
        x: 0, y: 0, width: 1000, height: 500, fill: "url(#rat-bg-glow)", class: "rat-bg",
      }));

      // Perspektivgitter am Boden (Horizont bei 52 % der Szenenhoehe).
      const grid = createSvgNode(document, "g", { class: "rat-grid" });
      const horizon = 500 * 0.52;
      for (let index = 0; index <= 14; index += 1) {
        const gx = (index / 14) * 1000;
        grid.append(line(document,
          { x: 500 + (gx - 500) * 0.18, y: horizon },
          { x: gx, y: 500 },
          "rat-grid-line"));
      }
      for (let row = 0; row < 6; row += 1) {
        const t = row / 6;
        const gy = horizon + Math.pow(t, 1.7) * (500 - horizon);
        grid.append(line(document, { x: 0, y: gy }, { x: 1000, y: gy }, "rat-grid-line rat-grid-h"));
      }
      scene.push(grid);

      for (const key of WHEEL_KEYS) {
        const wheel = WHEELS[key];
        const group = createSvgNode(document, "g", { class: `rat-wheel rat-wheel-${key}` });
        // Neon-Halo, Akzentring und Bodenglow in der Radfarbe.
        group.append(
          createSvgNode(document, "ellipse", {
            cx: wheel.x, cy: wheel.y + wheel.radius + 14,
            rx: wheel.radius * 1.25, ry: 10,
            class: "rat-wheel-underglow", style: `color: ${wheel.rat}`,
          }),
          createSvgNode(document, "circle", {
            cx: wheel.x, cy: wheel.y, r: wheel.radius + 7,
            class: "rat-wheel-halo", style: `color: ${wheel.rat}`,
          }),
          createSvgNode(document, "circle", { cx: wheel.x, cy: wheel.y, r: wheel.radius, class: "rat-wheel-rim" }),
          createSvgNode(document, "circle", { cx: wheel.x, cy: wheel.y, r: wheel.radius - 7, class: "rat-wheel-inner" }),
          createSvgNode(document, "circle", {
            cx: wheel.x, cy: wheel.y, r: wheel.radius + 3,
            class: "rat-wheel-accent", style: `color: ${wheel.rat}`,
          }),
        );
        // Schrauben am Aussenrand.
        for (let bolt = 0; bolt < 8; bolt += 1) {
          const point = pointOnWheel(wheel, bolt * 45, wheel.radius - 3.5);
          group.append(createSvgNode(document, "circle", {
            cx: point.x.toFixed(2), cy: point.y.toFixed(2), r: 1.6, class: "rat-wheel-bolt",
          }));
        }
        group.append(createSvgNode(document, "circle", { cx: wheel.x, cy: wheel.y, r: 8, class: "rat-wheel-hub" }));
        scene.push(group);
      }

      // Zielscheibe als Holo-Projektion: Scheibe, Ringe, Achsen, Rahmen mit
      // Eck-Brackets und Scanline. Treffer rendert die dynamische Ebene
      // #rat-target-shot-layer direkt darueber.
      const targetGroup = createSvgNode(document, "g", { class: "rat-scene-target" });
      const holoRadius = 105;
      const bracketR = holoRadius + 22;
      targetGroup.append(createSvgNode(document, "circle", {
        cx: TARGET.x, cy: TARGET.y, r: holoRadius, fill: "url(#rat-target-holo)", class: "rat-target-disc",
      }));
      for (const radius of [7.5, 15, 30, 45, 60, 75, 105]) {
        targetGroup.append(createCircle(document, TARGET.x, TARGET.y, radius,
          radius === 75 ? "rat-target-ring is-key" : "rat-target-ring"));
      }
      targetGroup.append(
        line(document, { x: TARGET.x - bracketR, y: TARGET.y }, { x: TARGET.x + bracketR, y: TARGET.y }, "rat-target-axis"),
        line(document, { x: TARGET.x, y: TARGET.y - bracketR }, { x: TARGET.x, y: TARGET.y + bracketR }, "rat-target-axis"),
        createSvgNode(document, "circle", {
          cx: TARGET.x, cy: TARGET.y, r: holoRadius + 14, class: "rat-target-halo",
        }),
      );
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const bx = TARGET.x + sx * bracketR;
        const by = TARGET.y + sy * bracketR;
        targetGroup.append(createSvgNode(document, "path", {
          d: `M ${(bx - sx * 16).toFixed(1)} ${by.toFixed(1)} L ${bx.toFixed(1)} ${by.toFixed(1)} L ${bx.toFixed(1)} ${(by - sy * 16).toFixed(1)}`,
          class: "rat-target-bracket",
        }));
      }
      targetGroup.append(createSvgNode(document, "line", {
        x1: TARGET.x - bracketR, y1: TARGET.y - bracketR,
        x2: TARGET.x + bracketR, y2: TARGET.y - bracketR,
        class: "rat-target-scan",
      }));
      targetGroupRef = targetGroup;
      scene.push(targetGroup);
      elements.sceneStatic.replaceChildren(...scene);

      const scatter = [];
      for (const radius of [5, 10, 20, 30, 40, 50, 70]) {
        scatter.push(createCircle(document, 0, 0, radius, radius === 50 ? "rat-scatter-ring is-outer" : "rat-scatter-ring"));
      }
      scatter.push(
        line(document, { x: -70, y: 0 }, { x: 70, y: 0 }, "rat-scatter-axis"),
        line(document, { x: 0, y: -70 }, { x: 0, y: 70 }, "rat-scatter-axis"),
      );
      elements.scatterStatic.replaceChildren(...scatter);
      staticBuilt = true;
    }

    function gunGeometry(pivot, angleDegrees) {
      const radians = (angleDegrees * Math.PI) / 180;
      const barrelEnd = {
        x: pivot.x + Math.cos(radians) * SCENE.barrelLength,
        y: pivot.y + Math.sin(radians) * SCENE.barrelLength,
      };
      return { pivot, barrelEnd };
    }

    // Treffer-Laeufe fuer Verbindungslinien: aufeinanderfolgende Treffer
    // (Ring gesetzt) bilden ein Segment; Daneben-Schuesse unterbrechen die
    // Linie und werden nicht mit verbunden. Die Eintraege behalten ihren
    // Index in der Schussreihe fuer die Zeitachse der Auswertungs-Charts.
    function hitRuns(chrono) {
      const runs = [];
      let current = [];
      chrono.forEach((shot, index) => {
        if (RatAim.shotCategory(shot) === "miss") {
          if (current.length > 0) {
            runs.push(current);
            current = [];
          }
        } else {
          current.push({ shot, index });
        }
      });
      if (current.length > 0) {
        runs.push(current);
      }
      return runs;
    }

    // Treffer an der Zielscheibe in der Szene: nur Treffer in Schussreihenfolge
    // verbunden (aeltester zuerst), Daneben-Schuesse unterbrechen die Linie.
    // Neuester Schuss hervorgehoben.
    function renderTargetShots() {
      if (!elements.targetShots) {
        return;
      }
      const chrono = snapshot.shotsChrono || [];
      const nodes = [];
      for (const run of hitRuns(chrono)) {
        if (run.length > 1) {
          const points = run.map(({ shot }) => (
            `${(TARGET.x + shot.x * TARGET.scale).toFixed(2)},${(TARGET.y + shot.y * TARGET.scale).toFixed(2)}`
          ));
          nodes.push(createSvgNode(document, "polyline", {
            points: points.join(" "),
            class: "rat-target-line",
          }));
        }
      }
      chrono.forEach((shot, index) => {
        const latest = index === chrono.length - 1;
        const cx = TARGET.x + shot.x * TARGET.scale;
        const cy = TARGET.y + shot.y * TARGET.scale;
        nodes.push(createSvgNode(document, "circle", {
          cx: cx.toFixed(2),
          cy: cy.toFixed(2),
          r: latest ? 4 : 2.4,
          class: `rat-target-dot${latest ? " is-latest" : ""}`,
        }));
        if (latest) {
          nodes.push(createSvgNode(document, "text", {
            x: (cx + 7).toFixed(2),
            y: (cy - 6).toFixed(2),
            class: "rat-target-label",
          }, `#${shot.index}`));
        }
      });
      elements.targetShots.replaceChildren(...nodes);
    }

    // Realistische Pistole (1911-Stil) in Seitenansicht: Lauf zeigt nach +X,
    // Montagebolzen im Ursprung. Der Schlitten laeuft beim Schuss zurueck
    // und spannt dabei den Hahn, der Abzug folgt dem Seilzug.
    function buildGun(doc, options) {
      const { recoil, triggerPull, pivot, barrelAngle } = options;
      const node = (tag, attrs) => createSvgNode(doc, tag, attrs);
      const gunGroup = node("g", {
        class: "rat-gun",
        transform: `translate(${pivot.x.toFixed(2)} ${pivot.y.toFixed(2)}) rotate(${barrelAngle.toFixed(2)})`,
      });

      // Schlitten (laeuft zurueck): Koerper, Rillen, Auswerferfenster, Visier.
      const slide = node("g", {
        class: "rat-gun-slide",
        transform: `translate(${(-recoil).toFixed(2)} 0)`,
      });
      slide.append(node("path", {
        d: "M -16 2 L -16 -9 Q -16 -14 -10 -14 L 124 -14 L 130 -8 L 130 2 Z",
        class: "rat-gun-slide-body",
      }));
      slide.append(node("line", { x1: -10, y1: -11.5, x2: 122, y2: -11.5, class: "rat-gun-rib" }));
      for (let index = 0; index < 6; index += 1) {
        const x = -13 + index * 2;
        slide.append(node("line", { x1: x, y1: -12, x2: x - 1.5, y2: 0, class: "rat-gun-serration" }));
      }
      for (let index = 0; index < 5; index += 1) {
        const x = 102 + index * 3;
        slide.append(node("line", { x1: x, y1: -12, x2: x - 1.5, y2: 0, class: "rat-gun-serration" }));
      }
      slide.append(node("rect", { x: 32, y: -12, width: 30, height: 7, rx: 1.5, class: "rat-gun-port" }));
      // Korn (vorne) und Kimme (hinten) mit Notch.
      slide.append(node("rect", { x: 115, y: -19, width: 5, height: 5, class: "rat-gun-sight-post" }));
      slide.append(node("circle", { cx: 117.5, cy: -16.5, r: 1.3, class: "rat-gun-sight" }));
      slide.append(node("rect", { x: -15, y: -19, width: 5, height: 5, class: "rat-gun-rear-sight" }));
      slide.append(node("rect", { x: -7, y: -19, width: 5, height: 5, class: "rat-gun-rear-sight" }));
      slide.append(node("line", { x1: 129.2, y1: -8, x2: 129.2, y2: 2, class: "rat-gun-muzzle-line" }));
      slide.append(node("circle", { cx: 126.5, cy: 0, r: 1.8, class: "rat-gun-pin" }));

      // Rahmen (steht): Staubschutz mit Schiene, Abzugsbuegel, Griff, Hahn.
      const frame = node("g", { class: "rat-gun-frame-group" });
      frame.append(node("rect", { x: 58, y: 2, width: 68, height: 7, class: "rat-gun-frame" }));
      frame.append(node("rect", { x: -16, y: 2, width: 74, height: 7, class: "rat-gun-frame" }));
      for (let index = 0; index < 3; index += 1) {
        frame.append(node("rect", { x: 70 + index * 12, y: 4.5, width: 6, height: 2, class: "rat-gun-rail" }));
      }
      frame.append(node("path", {
        d: "M 20 9 Q 14 32 32 35 Q 52 37 58 9",
        class: "rat-gun-guard",
      }));
      // Abzug folgt dem Seilzug.
      const trigger = node("g", { transform: `translate(${(triggerPull * 3.5).toFixed(2)} 0)` });
      trigger.append(node("path", { d: "M 31 13 Q 27 22 33 29", class: "rat-gun-trigger" }));
      frame.append(trigger);
      // Griff mit Fischhaut-Panel und Magazinboden.
      frame.append(node("path", {
        d: "M -24 3 Q -26 6 -16 9 Q -22 34 -31 60 L -36 68 L -6 74 L -2 66 Q 8 40 22 14 L 24 9 Z",
        class: "rat-gun-grip",
      }));
      frame.append(node("path", {
        d: "M -13 14 Q -18 36 -26 58 L -30 64 L -8 69 L -5 63 Q 3 38 17 17 Z",
        class: "rat-gun-grip-panel",
      }));
      frame.append(node("path", {
        d: "M -36 68 L -6 74 L -4 79 L -38 73 Z",
        class: "rat-gun-baseplate",
      }));
      frame.append(node("circle", { cx: -8, cy: 42, r: 2.2, class: "rat-gun-pin" }));
      // Hahn spannt mit dem Schlitten-Ruecklauf.
      const hammer = node("g", {
        transform: `rotate(${(-30 * (recoil / 16)).toFixed(2)} -16 2)`,
      });
      hammer.append(node("path", { d: "M -16 2 L -27 -7 L -23 -12 L -15 -3 Z", class: "rat-gun-hammer" }));
      hammer.append(node("circle", { cx: -16, cy: 2, r: 2, class: "rat-gun-pin" }));
      frame.append(hammer);
      frame.append(node("rect", { x: 14, y: 3, width: 14, height: 4, rx: 2, class: "rat-gun-lever" }));
      frame.append(node("circle", { cx: 12, cy: 12, r: 2.2, class: "rat-gun-pin" }));

      // Montagebolzen am Drehpunkt (Seile greifen hier an).
      const bolt = node("g", { class: "rat-gun-bolt" });
      bolt.append(node("circle", { cx: 0, cy: 0, r: 10, class: "rat-gun-pivot" }));
      bolt.append(node("circle", { cx: 0, cy: 0, r: 5.5, class: "rat-gun-pivot-inner" }));
      bolt.append(node("line", { x1: -3.5, y1: 0, x2: 3.5, y2: 0, class: "rat-gun-pivot-slot" }));

      gunGroup.append(slide, frame, bolt);
      return gunGroup;
    }

    function renderScene() {
      // Der Lauf zeigt auf den vorhergesagten Einschlag (aimPoint aus dem
      // Modell): Optik und Schussergebnis passen damit zusammen.
      const { gun } = snapshot;
      // Zielscheibe schwebt leicht auf und ab (nur Optik; die Schuss-Logik
      // rechnet weiter gegen die feste Zielposition).
      const targetDy = Math.sin(snapshot.time * 0.9) * 14;
      const targetTransform = `translate(0 ${targetDy.toFixed(2)})`;
      if (targetGroupRef) {
        targetGroupRef.setAttribute("transform", targetTransform);
      }
      if (elements.targetShots) {
        elements.targetShots.setAttribute("transform", targetTransform);
      }
      const pivot = {
        x: SCENE.pivotBaseX + gun.width * SCENE.widthRange,
        y: SCENE.pivotBaseY - gun.height * SCENE.heightRange,
      };
      const aim = RatAim.aimPoint(gun);
      const aimPx = {
        x: SCENE.targetX + aim.x * SCENE.pxPerCm,
        y: SCENE.targetY + targetDy + aim.y * SCENE.pxPerCm,
      };
      const barrelAngle = (Math.atan2(aimPx.y - pivot.y, aimPx.x - pivot.x) * 180) / Math.PI;
      const { barrelEnd } = gunGeometry(pivot, barrelAngle);
      // Seilspannung: Schnell drehende Räder straffen das Seil sichtbar.
      const tensionLine = (first, second, className, speed) => {
        const node = line(document, first, second, className);
        node.setAttribute("stroke-width", (1.4 + Math.min(2.4, Math.abs(speed) / 50)).toFixed(2));
        return node;
      };
      const ropeNodes = [
        tensionLine(pointOnWheel(WHEELS.height, snapshot.ropes.height.angle), { x: pivot.x - 18, y: pivot.y - 22 }, WHEELS.height.rope, snapshot.ropes.height.effectiveSpeed),
        tensionLine(pointOnWheel(WHEELS.width, snapshot.ropes.width.angle), { x: pivot.x - 42, y: pivot.y + 32 }, WHEELS.width.rope, snapshot.ropes.width.effectiveSpeed),
        tensionLine(pointOnWheel(WHEELS.tilt, snapshot.ropes.tilt.angle), barrelEnd, WHEELS.tilt.rope, snapshot.ropes.tilt.effectiveSpeed),
      ];
      // Roter Seilzug: Laenge und Staerke folgen dem Seilzug des Triggerrads.
      const triggerRope = line(
        document,
        pointOnWheel(WHEELS.trigger, snapshot.trigger.angle),
        { x: pivot.x + 12, y: pivot.y + 28 },
        WHEELS.trigger.rope,
      );
      triggerRope.setAttribute("stroke-width", (1.2 + 3 * snapshot.trigger.pull).toFixed(2));
      triggerRope.setAttribute("opacity", (0.45 + 0.55 * snapshot.trigger.pull).toFixed(2));
      ropeNodes.push(triggerRope);
      elements.ropes.replaceChildren(...ropeNodes);

      const rotors = [];
      const rats = [];
      for (const key of WHEEL_KEYS) {
        const wheel = WHEELS[key];
        const isTrigger = key === "trigger";
        const data = isTrigger ? snapshot.trigger : snapshot.ropes[key];
        rotors.push(createRotor(document, wheel, data.angle, `${key}-rotor`));
        // Laufratte unten im Rad; der Lauf-Takt folgt dem Radwinkel.
        rats.push(createRat(document, wheel.x, wheel.y + wheel.radius * 0.62, wheel.rat, data.angle, 1));
      }
      elements.rotors.replaceChildren(...rotors);
      if (elements.rats) {
        elements.rats.replaceChildren(...rats);
      }

      // Schlitten laeuft beim Schuss zurueck, Hahn spannt mit, Griff steht.
      const latest = snapshot.latestShot;
      const sinceShot = latest ? snapshot.time - latest.time : Number.POSITIVE_INFINITY;
      const recoil = recoilOffset(sinceShot);
      elements.gun.replaceChildren(buildGun(document, {
        recoil,
        triggerPull: snapshot.trigger.pull,
        pivot,
        barrelAngle,
      }));

      // Zielhilfe: zeigt, wohin die Seile die Vorrichtung gerade richten.
      const aimRadians = (barrelAngle * Math.PI) / 180;
      const aimCos = Math.cos(aimRadians);
      const aimLength = aimCos > 0.2
        ? Math.min(700, Math.max(80, (TARGET.x - barrelEnd.x) / aimCos))
        : 120;
      const aimGuide = line(document, barrelEnd, {
        x: barrelEnd.x + Math.cos(aimRadians) * aimLength,
        y: barrelEnd.y + Math.sin(aimRadians) * aimLength,
      }, "rat-aim-guide");

      // Stressring am Drehpunkt: je steiler der Tilts, desto stärker der Ring.
      const tiltStress = Math.min(1, Math.abs(snapshot.gun.tilt) / 35);
      const pivotRing = createSvgNode(document, "circle", {
        cx: pivot.x.toFixed(2),
        cy: pivot.y.toFixed(2),
        r: (12 + 10 * tiltStress).toFixed(2),
        class: "rat-gun-stress",
        opacity: (0.15 + 0.5 * tiltStress).toFixed(2),
      });

      // Abzug-Klick: kurzer Blitz am Abzugsbügel, wenn der Seilzug auslöst.
      let triggerClick = null;
      if (sinceShot >= 0 && sinceShot < 0.15) {
        const strength = 1 - sinceShot / 0.15;
        const cosTilt = Math.cos((barrelAngle * Math.PI) / 180);
        const sinTilt = Math.sin((barrelAngle * Math.PI) / 180);
        triggerClick = createSvgNode(document, "circle", {
          cx: (pivot.x + 37 * cosTilt - 23 * sinTilt).toFixed(2),
          cy: (pivot.y + 37 * sinTilt + 23 * cosTilt).toFixed(2),
          r: (3 + 6 * strength).toFixed(2),
          class: "rat-trigger-click",
          opacity: strength.toFixed(2),
        });
      }

      // Frame fuer die 3D-Schussebene (three.js): gleiche Geometrie und
      // Zeitachse wie die 2D-Effekte, damit Kugel und Einschlag zusammenpassen.
      const barrelRadians = (barrelAngle * Math.PI) / 180;
      lastShotFrame = latest ? {
        muzzle: {
          x: pivot.x + Math.cos(barrelRadians) * (SCENE.barrelLength - recoil),
          y: pivot.y + Math.sin(barrelRadians) * (SCENE.barrelLength - recoil),
        },
        impact: {
          x: SCENE.targetX + latest.x * SCENE.pxPerCm,
          y: SCENE.targetY + targetDy + latest.y * SCENE.pxPerCm,
        },
        t: sinceShot,
        flight: SCENE.flightSeconds,
      } : null;

      elements.shot.replaceChildren(
        aimGuide,
        pivotRing,
        ...(triggerClick ? [triggerClick] : []),
        ...renderShotEffects(document, snapshot, pivot, barrelAngle, recoil, SCENE, targetDy),
      );
      renderTargetShots();
    }

    // --- Auswertung: Streudiagramm mit Verbindungslinie, Verlauf, Histogramm ---

    function renderAnalysis() {
      const chrono = snapshot.shotsChrono || [];

      // Verbindungslinie in Schussreihenfolge (aeltester zuerst): nur
      // Treffer, Daneben-Schuesse unterbrechen die Linie.
      if (elements.scatterLine) {
        const polylines = [];
        for (const run of hitRuns(chrono)) {
          if (run.length > 1) {
            const points = run.map(({ shot }) => `${shot.x.toFixed(2)},${shot.y.toFixed(2)}`);
            polylines.push(createSvgNode(document, "polyline", {
              points: points.join(" "),
              class: "rat-scatter-line",
            }));
          }
        }
        elements.scatterLine.replaceChildren(...polylines);
      }

      const shotNodes = snapshot.shots.map((shot, index) => {
        const group = createSvgNode(document, "g", {
          class: `rat-scatter-shot${index === 0 ? " is-latest" : ""}`,
          "data-shot-id": shot.id,
        });
        group.append(
          createSvgNode(document, "circle", { cx: shot.x, cy: shot.y, r: index === 0 ? 3 : 1.8 }),
          createSvgNode(document, "title", {}, `Schuss ${shot.index}: X ${shot.x} cm, Y ${shot.y} cm`),
        );
        return group;
      });
      elements.scatterShots.replaceChildren(...shotNodes);

      // Radius-Verlauf als Ring-Band-Chart: Baender pro Ring-Kategorie,
      // alle Schuesse in Schussreihenfolge als farbcodierte Punkte mit
      // durchgehender Linie (inkl. Fehlschuesse) plus Referenzlinien
      // fuer Ø-Radius und CEP.
      if (elements.sequence) {
        const nodes = [];
        const bandHeight = (SEQ_GEOM.bottom - SEQ_GEOM.top) / SEQ_BANDS.length;
        const maxRadius = chrono.reduce((max, shot) => Math.max(max, shot.radius), 0);
        const missMax = Math.max(60, Math.ceil(maxRadius / 10) * 10);
        const yFor = (radius) => {
          for (let index = 0; index < SEQ_BANDS.length; index += 1) {
            const band = SEQ_BANDS[index];
            const bandMax = band.max === null ? missMax : band.max;
            if (radius <= bandMax || index === SEQ_BANDS.length - 1) {
              const fraction = Math.min(1, Math.max(0, (radius - band.min) / (bandMax - band.min)));
              return SEQ_GEOM.bottom - index * bandHeight - fraction * bandHeight;
            }
          }
          return SEQ_GEOM.top;
        };
        const xFor = (index) => SEQ_GEOM.left
          + (chrono.length > 1 ? index / (chrono.length - 1) : 0.5) * (SEQ_GEOM.right - SEQ_GEOM.left);

        // Baender mit Beschriftung (10er unten, Daneben oben).
        SEQ_BANDS.forEach((band, index) => {
          const yTop = SEQ_GEOM.bottom - (index + 1) * bandHeight;
          nodes.push(createSvgNode(document, "rect", {
            x: SEQ_GEOM.left,
            y: yTop.toFixed(2),
            width: SEQ_GEOM.right - SEQ_GEOM.left,
            height: bandHeight.toFixed(2),
            class: `rat-seq-band rat-seq-band-${band.category}`,
          }));
          nodes.push(createSvgNode(document, "text", {
            x: SEQ_GEOM.left - 4,
            y: (yTop + bandHeight / 2 + 2.5).toFixed(2),
            class: "rat-seq-band-label",
            "text-anchor": "end",
          }, RING_LABELS[band.category]));
        });

        if (chrono.length === 0) {
          nodes.push(createSvgNode(document, "text", {
            x: (SEQ_GEOM.left + SEQ_GEOM.right) / 2,
            y: (SEQ_GEOM.top + SEQ_GEOM.bottom) / 2,
            class: "rat-seq-empty",
            "text-anchor": "middle",
          }, "Noch keine Schüsse – feuern in der Arena"));
        } else {
          // Referenzlinien: Ø-Radius und CEP.
          const formatRadius = (value) => value.toFixed(1).replace(".", ",");
          const refs = [
            { value: snapshot.stats.averageRadius, kind: "average", label: `Ø ${formatRadius(snapshot.stats.averageRadius)}` },
            { value: snapshot.stats.cep, kind: "cep", label: `CEP ${formatRadius(snapshot.stats.cep)}` },
          ];
          for (const ref of refs) {
            const yValue = yFor(ref.value);
            const y = yValue.toFixed(2);
            nodes.push(createSvgNode(document, "line", {
              x1: SEQ_GEOM.left, x2: SEQ_GEOM.right, y1: y, y2: y,
              class: `rat-seq-ref is-${ref.kind}`,
            }));
            nodes.push(createSvgNode(document, "text", {
              x: SEQ_GEOM.right - 14,
              y: (ref.kind === "average" ? yValue - 3 : yValue + 8).toFixed(2),
              class: `rat-seq-ref-label is-${ref.kind}`,
              "text-anchor": "end",
            }, ref.label));
          }

          // Durchgehende Linie ueber die komplette Schussreihe.
          const points = chrono.map((shot, index) => (
            `${xFor(index).toFixed(2)},${yFor(shot.radius).toFixed(2)}`
          ));
          nodes.push(createSvgNode(document, "polyline", {
            points: points.join(" "),
            class: "rat-sequence-line",
          }));

          // Ein Punkt pro Schuss, farbcodiert nach Ring-Kategorie.
          chrono.forEach((shot, index) => {
            const category = RatAim.shotCategory(shot);
            const latest = index === chrono.length - 1;
            const dot = createSvgNode(document, "circle", {
              cx: xFor(index).toFixed(2),
              cy: yFor(shot.radius).toFixed(2),
              r: latest ? 4 : 2.6,
              class: `rat-sequence-dot rat-seq-dot-${category}${latest ? " is-latest" : ""}`,
            });
            dot.append(createSvgNode(document, "title", {},
              `Schuss ${shot.index}: ${decimalFormatter.format(shot.radius)} cm · ${RING_LABELS[category]}`));
            nodes.push(dot);
          });

          // Zeitachsen-Beschriftung (erster/letzter Schuss).
          nodes.push(createSvgNode(document, "text", {
            x: SEQ_GEOM.left,
            y: SEQ_GEOM.bottom + 10,
            class: "rat-seq-axis-label",
            "text-anchor": "start",
          }, "1"));
          nodes.push(createSvgNode(document, "text", {
            x: SEQ_GEOM.right,
            y: SEQ_GEOM.bottom + 10,
            class: "rat-seq-axis-label",
            "text-anchor": "end",
          }, String(chrono.length)));
        }
        elements.sequence.replaceChildren(...nodes);
      }

      // Ring-Histogramm: Balken pro Kategorie.
      if (elements.histogram) {
        const counts = snapshot.stats.ringCounts || {};
        const max = Math.max(1, ...RING_CATEGORIES.map((category) => counts[category] || 0));
        const rows = RING_CATEGORIES.map((category) => {
          const count = counts[category] || 0;
          const row = el("div", "rat-hist-row");
          row.dataset.ring = category;
          const fill = el("div", "rat-hist-fill");
          fill.style.width = `${Math.round((count / max) * 100)}%`;
          const bar = el("div", "rat-hist-bar");
          bar.append(fill);
          row.append(
            el("span", "rat-hist-label", RING_LABELS[category]),
            bar,
            el("output", "rat-hist-count", String(count)),
          );
          return row;
        });
        elements.histogram.replaceChildren(...rows);
      }

      // Schussprotokoll (neuester zuerst).
      const rows = snapshot.shots.map((shot) => {
        const row = document.createElement("tr");
        row.dataset.shotId = String(shot.id);
        for (const value of [
          shot.index,
          `${decimalFormatter.format(shot.time)} s`,
          formatSigned(shot.x),
          formatSigned(shot.y),
          decimalFormatter.format(shot.radius),
          shot.ring === null ? "daneben" : shot.ring,
        ]) {
          const cell = document.createElement("td");
          cell.textContent = String(value);
          row.append(cell);
        }
        return row;
      });
      if (rows.length === 0) {
        const row = document.createElement("tr");
        row.className = "rat-shot-empty";
        const cell = document.createElement("td");
        cell.colSpan = 6;
        cell.textContent = "–";
        row.append(cell);
        rows.push(row);
      }
      elements.shotBody.replaceChildren(...rows);
    }

    function syncControls() {
      const { stats } = snapshot;
      elements.statCount.value = String(stats.count);
      elements.statAverageX.value = stats.count ? `${formatSigned(stats.averageX)} cm` : "–";
      elements.statAverageY.value = stats.count ? `${formatSigned(stats.averageY)} cm` : "–";
      elements.statAverageRadius.value = stats.count ? `${decimalFormatter.format(stats.averageRadius)} cm` : "–";
      elements.statStdDev.value = stats.count ? `± ${decimalFormatter.format(stats.stdDevRadius)} cm` : "–";
      elements.statCep.value = stats.count ? `${decimalFormatter.format(stats.cep)} cm` : "–";
      elements.statHitRate.value = stats.count ? `${Math.round(stats.hitRate * 100)} %` : "–";
      elements.statEntropy.value = stats.count
        ? `${fineFormatter.format(stats.entropy)} bit (${Math.round(stats.entropyNorm * 100)} %)`
        : "–";
      if (elements.entropyBar) {
        elements.entropyBar.max = 1;
        elements.entropyBar.value = stats.count ? stats.entropyNorm : 0;
      }
    }

    function render(nextSnapshot) {
      snapshot = nextSnapshot;
      if (!staticBuilt) buildStaticLayers();
      renderScene();
      const nextShotKey = snapshot.shots.map((shot) => shot.id).join(",");
      if (nextShotKey !== shotKey) {
        shotKey = nextShotKey;
        renderAnalysis();
      }
      syncControls();
    }

    for (const tab of elements.tabs) {
      tab.addEventListener("click", () => selectTab(tab.dataset.ratTab));
    }
    selectTab("arena");

    return { render, getShotFrame: () => lastShotFrame, selectTab };
  }

  return { createRatAimView, WHEELS };
});
