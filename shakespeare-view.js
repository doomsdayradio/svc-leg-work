(function attachShakespeareView(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.ShakespeareView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createShakespeareViewModule() {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const CENTER = 320;
  const STAR_RADIUS = 250;
  const MONKEY_COUNT = 5;
  const MAX_FLYING = 20;

  function svgElement(document, tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) {
      element.setAttribute(key, String(value));
    }
    return element;
  }

  function pointOnCircle(angleDeg, radius) {
    const radians = (angleDeg * Math.PI) / 180;
    return {
      x: CENTER + radius * Math.cos(radians),
      y: CENTER + radius * Math.sin(radians),
    };
  }

  // Tastatur-Mittelpunkt je Affe in Buehnen-Koordinaten. Spiegelt die lokalen
  // Tastatur-Transformationen aus buildBackMonkey/buildBackQuarterMonkey/
  // buildFrontQuarterMonkey wider (Affen-Gruppe skaliert um 1.15, "-flip"-Ansichten
  // spiegeln die x-Achse).
  const KEYBOARD_OFFSETS = [
    { x: 0, y: 52 },    // back
    { x: -48, y: 16 },  // backq
    { x: -52, y: -30 }, // backlow (unterer rechter Affe)
    { x: 52, y: -30 },  // backlow-flip (unterer linker Affe, x gespiegelt)
    { x: 48, y: 16 },   // backq-flip (x gespiegelt)
  ];

  function keyboardPoint(index) {
    const pos = pointOnCircle(-90 + index * 72, STAR_RADIUS);
    const offset = KEYBOARD_OFFSETS[index % KEYBOARD_OFFSETS.length];
    return { x: pos.x + offset.x * 1.15, y: pos.y + offset.y * 1.15 };
  }

  // Deterministischer Zufall (LCG), damit Spritzer/Risse bei jedem Aufbau
  // gleich aussehen.
  function makeRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  // Neon-Akzentfarbe pro Affe (Cyberpunk-Palette im Ritual-Umfeld)
  const MONKEY_ACCENTS = ["#22d3ee", "#e879f9", "#a3e635", "#fbbf24", "#ff5a5a"];

  // Fell-/Hautfarben pro Affe als CSS-Variablen (echte Affen-Toene; die
  // Hardware-Implantate sitzen auf dem organischen Koerper). --fur = Fell,
  // --fur-dark = Fellschatten/Tuft, --skin = nackte Gesichtshandhaut.
  const MONKEY_FUR = [
    "--fur: #8a5a33; --fur-dark: #5e3c20; --skin: #d9a877;",
    "--fur: #7d7466; --fur-dark: #565046; --skin: #c9a37e;",
    "--fur: #9a7b3f; --fur-dark: #6b5426; --skin: #e0b98a;",
    "--fur: #6b4a2f; --fur-dark: #46301d; --skin: #cfa06e;",
    "--fur: #8f4f33; --fur-dark: #5f3320; --skin: #dda57c;",
  ];

  // --- Organische Affen-Anatomie + Hardware-Implantate -----------------------
  // Die Affen sind echte Affen (Fell mit Tufts, Gesichtmaske, Brauenwulst,
  // organische Augen mit Lidern, Ohren mit Innenohr, Haende mit Fingern,
  // Fuesse mit Zehen, Fell-Schweif) mit aufgesetzter Hardware: Okular-
  // Implantat, Schaeedel-Ports, Wirbelsaeulen-Ports, Ellbogen-Servos,
  // Brustgeraet, Ohr-Spule, Handgelenk-Ringe. Fellfarben kommen als CSS-
  // Variablen (--fur/--fur-dark/--skin) von der Affen-Gruppe.

  function tuft(document, x, y, angleDeg, size) {
    // Kleine Fellspitze, zeigt in lokale +X-Richtung, wird um (x,y) gedreht.
    const s = size;
    return svgElement(document, "path", {
      class: "cyber-fur-tuft",
      d: `M 0 0 Q ${s} ${-s * 0.5} ${s * 1.5} ${-s * 0.1} Q ${s * 0.7} ${s * 0.45} 0 ${s * 0.55} Z`,
      transform: `translate(${x} ${y}) rotate(${angleDeg})`,
    });
  }

  function buildEar(document, cx, cy, r, options = {}) {
    // Ohr mit Innenohr; optional Implantat-Spule (Antennenring + LED) und
    // Zuck-Animation. Wichtig: Die CSS-Animation (transform: rotate) wuerde
    // das transform-Attribut derselben Gruppe ueberschreiben — deshalb sitzt
    // die Position auf einer Aussengruppe und die Animation auf einer
    // inneren Gruppe.
    const outer = svgElement(document, "g", { transform: `translate(${cx} ${cy})` });
    const attrs = {};
    if (options.twitch) {
      attrs.class = "cyber-ear-twitch";
      attrs.style = `animation-delay: ${(options.delay || 0).toFixed(2)}s;`;
    }
    const ear = svgElement(document, "g", attrs);
    outer.appendChild(ear);
    ear.appendChild(svgElement(document, "circle", { class: "cyber-ear", cx: 0, cy: 0, r }));
    ear.appendChild(svgElement(document, "ellipse", {
      class: "cyber-ear-inner", cx: r * 0.12, cy: r * 0.08, rx: r * 0.52, ry: r * 0.68,
    }));
    if (options.coil) {
      ear.appendChild(svgElement(document, "circle", { class: "cyber-port-ring", cx: 0, cy: 0, r: r * 1.35 }));
      ear.appendChild(svgElement(document, "circle", {
        class: "cyber-neon", cx: 0, cy: -r * 1.35, r: Math.max(0.6, r * 0.22), fill: "currentColor",
      }));
    }
    return outer;
  }

  function buildEye(document, cx, cy, r, options = {}) {
    // Organisches Auge: Sklera, Iris, Pupille, Glanzpunkt, Augenlid (Blinzeln
    // per CSS). Mit implant: Okular-Implantat (Chromring, Glow-Linse, Buegel).
    const eye = svgElement(document, "g", { transform: `translate(${cx} ${cy})` });
    eye.appendChild(svgElement(document, "circle", { class: "cyber-eye-white", cx: 0, cy: 0, r }));
    eye.appendChild(svgElement(document, "circle", { class: "cyber-iris", cx: r * 0.12, cy: r * 0.1, r: r * 0.52 }));
    eye.appendChild(svgElement(document, "circle", { class: "cyber-pupil", cx: r * 0.12, cy: r * 0.1, r: r * 0.24 }));
    eye.appendChild(svgElement(document, "circle", { class: "cyber-eye-glint", cx: -r * 0.25, cy: -r * 0.3, r: r * 0.16 }));
    if (options.implant) {
      eye.appendChild(svgElement(document, "circle", { class: "cyber-chrome-line", cx: 0, cy: 0, r: r * 1.55 }));
      eye.appendChild(svgElement(document, "circle", {
        class: "cyber-neon cyber-eye", cx: r * 0.12, cy: r * 0.1, r: r * 0.3, fill: "currentColor",
      }));
      eye.appendChild(svgElement(document, "path", {
        class: "cyber-chrome-line", d: `M ${r * 1.5} 0 L ${r * 2.6} ${-r * 0.5}`,
      }));
    }
    eye.appendChild(svgElement(document, "circle", {
      class: "cyber-eyelid", cx: 0, cy: 0, r: r * 1.08,
      style: `animation-delay: ${(options.blinkDelay || 0).toFixed(2)}s;`,
    }));
    return eye;
  }

  function buildImplantPort(document, cx, cy, r, angleDeg = 0) {
    // Implantat-Port: Chromscheibe, dunkle Buchse, Neon-Ring, zwei Schrauben.
    const port = svgElement(document, "g", { transform: `translate(${cx} ${cy}) rotate(${angleDeg})` });
    port.appendChild(svgElement(document, "circle", { class: "cyber-implant", cx: 0, cy: 0, r }));
    port.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: 0, cy: 0, r: r * 0.55 }));
    port.appendChild(svgElement(document, "circle", {
      class: "cyber-neon", cx: 0, cy: 0, r: r * 0.8, fill: "none", stroke: "currentColor", "stroke-width": 0.7,
    }));
    port.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: -r * 0.75, cy: 0, r: Math.max(0.25, r * 0.12) }));
    port.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: r * 0.75, cy: 0, r: Math.max(0.25, r * 0.12) }));
    return port;
  }

  function buildOrganicHand(document, cx, cy, r, angleDeg = 0) {
    // Echte Affenhand: Handflaeche, vier Finger, Daumen — mit Chrom-Knoechel-
    // platte, Schrauben und Handgelenk-Ring als Implantate. Finger zeigen in
    // lokale +Y-Richtung, angleDeg dreht die ganze Hand.
    const hand = svgElement(document, "g", { transform: `translate(${cx} ${cy}) rotate(${angleDeg})` });
    hand.appendChild(svgElement(document, "ellipse", { class: "cyber-palm", cx: 0, cy: 0, rx: r * 0.95, ry: r * 0.8 }));
    for (let i = 0; i < 4; i += 1) {
      hand.appendChild(svgElement(document, "rect", {
        class: "cyber-finger",
        x: -r * 0.62 + i * r * 0.36, y: r * 0.5, width: r * 0.3, height: r * 0.85, rx: r * 0.15,
        transform: `rotate(${(i - 1.5) * 7} ${-r * 0.47 + i * r * 0.36} ${r * 0.5})`,
      }));
    }
    hand.appendChild(svgElement(document, "rect", {
      class: "cyber-finger", x: -r * 1.15, y: -r * 0.1, width: r * 0.3, height: r * 0.75, rx: r * 0.15,
      transform: `rotate(-38 ${-r} ${r * 0.2})`,
    }));
    hand.appendChild(svgElement(document, "rect", {
      class: "cyber-knuckle", x: -r * 0.55, y: -r * 0.72, width: r * 1.1, height: r * 0.3, rx: r * 0.12,
    }));
    hand.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: -r * 0.35, cy: -r * 0.57, r: Math.max(0.2, r * 0.07) }));
    hand.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: r * 0.35, cy: -r * 0.57, r: Math.max(0.2, r * 0.07) }));
    hand.appendChild(svgElement(document, "circle", { class: "cyber-port-ring", cx: 0, cy: -r * 0.95, r: r * 0.42 }));
    return hand;
  }

  function buildFoot(document, cx, cy, r, angleDeg = 0) {
    // Fuss mit drei Zehen und Knoechel-Implantatring.
    const foot = svgElement(document, "g", { transform: `translate(${cx} ${cy}) rotate(${angleDeg})` });
    foot.appendChild(svgElement(document, "ellipse", { class: "cyber-foot", cx: 0, cy: 0, rx: r, ry: r * 0.62 }));
    for (let i = 0; i < 3; i += 1) {
      foot.appendChild(svgElement(document, "circle", { class: "cyber-toe", cx: (i - 1) * r * 0.42, cy: r * 0.55, r: r * 0.2 }));
    }
    foot.appendChild(svgElement(document, "circle", { class: "cyber-port-ring", cx: 0, cy: -r * 0.5, r: r * 0.3 }));
    return foot;
  }

  function buildChestUnit(document, cx, cy, index) {
    // Brustgeraet: Gehaeuse, Lueftungsschlitze, Status-LED, Schrauben.
    const unit = svgElement(document, "g", { transform: `translate(${cx} ${cy})` });
    unit.appendChild(svgElement(document, "rect", { class: "cyber-chest-unit", x: -4, y: -3, width: 8, height: 6, rx: 1.4 }));
    for (let i = 0; i < 3; i += 1) {
      unit.appendChild(svgElement(document, "line", {
        class: "cyber-vent", x1: -2.6, y1: -1.6 + i * 1.4, x2: 0.4, y2: -1.6 + i * 1.4,
      }));
    }
    unit.appendChild(buildLed(document, index, 2.4, -1.4));
    unit.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: -3, cy: 2, r: 0.35 }));
    unit.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: 3, cy: 2, r: 0.35 }));
    return unit;
  }

  function buildTail(document, pathD, tipX, tipY, index, rings) {
    // Fell-Schweif mit Chromringen, Fellquaste und Daten-Stecker-LED; wedelt
    // per CSS (cyber-tail-sway).
    const sway = svgElement(document, "g", {
      class: "cyber-tail-sway",
      style: `animation-delay: ${(index * 0.53).toFixed(2)}s;`,
    });
    sway.appendChild(svgElement(document, "path", { class: "cyber-tail", d: pathD }));
    for (const [rx, ry, rot] of rings) {
      sway.appendChild(svgElement(document, "ellipse", {
        class: "cyber-tail-ring", cx: rx, cy: ry, rx: 2.1, ry: 0.9,
        transform: `rotate(${rot} ${rx} ${ry})`,
      }));
    }
    sway.appendChild(svgElement(document, "path", {
      class: "cyber-tail-tuft",
      d: `M ${tipX - 1} ${tipY + 1} L ${tipX + 3} ${tipY - 3} L ${tipX + 2.5} ${tipY + 0.5} L ${tipX + 5} ${tipY - 1} L ${tipX + 3} ${tipY + 2.5} Z`,
    }));
    sway.appendChild(svgElement(document, "circle", { class: "cyber-neon", cx: tipX, cy: tipY, r: 2.2, fill: "currentColor" }));
    return sway;
  }

  // Tippender Arm mit Ellbogen: Fell-Oberarm, verchromter Unterarm-Servo mit
  // Ellbogen-Gelenkscheibe, echte Hand mit Fingern auf der Tastatur. Die
  // Gruppe wackelt per CSS um die Schulter (Tipp-Animation).
  function buildArm(document, index, armPath, chromePath, handX, handY, handR, delayOffset, origin, withHand = true, handAngle = 0, elbow = null) {
    const arm = svgElement(document, "g", {
      class: "cyber-arm",
      style: `animation-delay: ${(index * 0.17 + delayOffset).toFixed(2)}s; transform-origin: ${origin};`,
    });
    arm.appendChild(svgElement(document, "path", { class: "cyber-arm-limb", d: armPath }));
    arm.appendChild(svgElement(document, "path", { class: "cyber-chrome", d: chromePath }));
    if (elbow) {
      arm.appendChild(svgElement(document, "circle", { class: "cyber-implant", cx: elbow[0], cy: elbow[1], r: 2.3 }));
      arm.appendChild(svgElement(document, "circle", { class: "cyber-implant-dark", cx: elbow[0], cy: elbow[1], r: 1.2 }));
      arm.appendChild(svgElement(document, "circle", { class: "cyber-neon", cx: elbow[0], cy: elbow[1], r: 0.55, fill: "currentColor" }));
    }
    if (withHand) {
      arm.appendChild(buildOrganicHand(document, handX, handY, handR, handAngle));
    }
    return arm;
  }

  // Tastatur in Draufsicht (bei jeder Rotation lesbar): Tastenraster,
  // Leertasten-Reihe zum Affen, Neon-Rahmen in der Akzentfarbe.
  // Jede Taste blitzt in eigenem, zufaelligem Rhythmus kurz auf (eigene
  // Zyklusdauer und Phase pro Taste) — kein festes, sich kurz wiederholendes
  // Muster mehr wie die alte Lit-Sequenz.
  function buildKeyboard(document, index) {
    const keyboard = svgElement(document, "g", { class: "cyber-keyboard" });
    keyboard.appendChild(svgElement(document, "rect", {
      class: "cyber-keyboard-base", x: -28, y: -11, width: 56, height: 22, rx: 3,
    }));
    // Zufalls-Rhythmus pro Taste: Zyklus 2.5..8 s, zufaellige Phase (negativer
    // Delay startet mitten im Zyklus). Math.random wenn verfuegbar, sonst
    // deterministischer Seed pro Affe.
    const flashRandom = typeof Math !== "undefined" && typeof Math.random === "function"
      ? Math.random
      : makeRandom(0x5eed + index * 977);
    const flashStyle = () => {
      const duration = 2.5 + flashRandom() * 5.5;
      const delay = -flashRandom() * duration;
      return `animation-duration: ${duration.toFixed(2)}s; animation-delay: ${delay.toFixed(2)}s;`;
    };
    for (let row = 0; row < 3; row += 1) {
      for (let key = 0; key < 9; key += 1) {
        keyboard.appendChild(svgElement(document, "rect", {
          class: "cyber-key cyber-key-flash",
          x: -25 + key * 5.6, y: -8.5 + row * 5.5, width: 4.6, height: 4, rx: 1,
          style: flashStyle(),
        }));
      }
    }
    keyboard.appendChild(svgElement(document, "rect", { class: "cyber-key cyber-key-flash", x: -25, y: 8, width: 9, height: 2.5, rx: 1, style: flashStyle() }));
    keyboard.appendChild(svgElement(document, "rect", { class: "cyber-key cyber-key-flash", x: -13, y: 8, width: 26, height: 2.5, rx: 1, style: flashStyle() }));
    keyboard.appendChild(svgElement(document, "rect", { class: "cyber-key cyber-key-flash", x: 16, y: 8, width: 9, height: 2.5, rx: 1, style: flashStyle() }));
    keyboard.appendChild(svgElement(document, "rect", {
      class: "cyber-neon", x: -28, y: -11, width: 56, height: 22, rx: 3,
      fill: "none", stroke: "currentColor", "stroke-width": 1.6,
    }));
    return keyboard;
  }

  function buildLed(document, index, cx, cy) {
    return svgElement(document, "circle", {
      class: "cyber-neon cyber-led", cx, cy, r: 2, fill: "currentColor",
      style: `animation-delay: ${(index * 0.3).toFixed(2)}s`,
    });
  }

  // Rueckenansicht (Affe oben am Pentagramm): Fellruecken mit Tufts, Nacken-
  // kragen, Wirbelsaeulen-Ports, Schaeedel-Port, Mohawk, Stirnband-Implantat,
  // Datenkabel, Tastatur Richtung Zentrum, Arme mit Ellbogen-Servos und
  // echten Haenden auf den Tasten. Atmet und zuckt per CSS.
  function buildBackMonkey(document, index) {
    const g = svgElement(document, "g");
    // Schweif mit Chromringen, Fellquaste und Stecker-LED (wedelt).
    g.appendChild(buildTail(document, "M 18 26 C 34 30 42 14 33 3", 33, 3, index, [[24, 28.5, -8], [30, 25, -30], [36, 17, -55]]));
    const breathe = svgElement(document, "g", {
      class: "cyber-breathe",
      style: `animation-delay: ${(index * 0.41).toFixed(2)}s;`,
    });
    g.appendChild(breathe);
    // Fuesse mit Zehen und Knoechel-Ringen.
    breathe.appendChild(buildFoot(document, -10, 36, 4.2, 12));
    breathe.appendChild(buildFoot(document, 10, 36, 4.2, -12));
    // Fellkoerper mit Schulter-Tufts.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-body", d: "M -24 34 C -30 10 -24 -12 -14 -20 L 14 -20 C 24 -12 30 10 24 34 Z",
    }));
    for (const [tx, ty, ta, ts] of [[-24, 8, 190, 2.6], [-26, 18, 200, 2.2], [24, 8, -10, 2.6], [26, 18, 10, 2.2], [-16, -18, 230, 2.4], [16, -18, -50, 2.4]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, ts));
    }
    // Nacken-Fellkragen (gezackt statt glatter Ellipse).
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-hood",
      d: "M -13 -20 L -15 -26 L -10 -23 L -11 -30 L -5 -25 L -4 -32 L 0 -26 L 4 -32 L 5 -25 L 11 -30 L 10 -23 L 15 -26 L 13 -20 Z",
    }));
    // Wirbelsaeulen-Naht mit drei Implantat-Ports.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-seam", d: "M 0 -16 L 0 30" }));
    for (const py of [-8, 4, 16]) {
      breathe.appendChild(buildImplantPort(document, 0, py, 1.7));
    }
    // Subdermale Neon-Leitungen (unter dem Fell).
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M -20 2 L -8 -14", stroke: "currentColor", "stroke-width": 1.5, fill: "none" }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M 20 2 L 8 -14", stroke: "currentColor", "stroke-width": 1.5, fill: "none" }));
    // Kopf von hinten: Ohren mit Innenohr (eins mit Implantat-Spule), Fell-
    // schaedel mit Tufts, Schaeedel-Port hinter dem rechten Ohr.
    breathe.appendChild(buildEar(document, -14, -34, 5, { twitch: true, delay: index * 0.7 }));
    breathe.appendChild(buildEar(document, 14, -34, 5, { coil: true }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-head", cx: 0, cy: -36, r: 15 }));
    for (const [tx, ty, ta] of [[-12, -44, 210], [-6, -48, 240], [6, -48, -60], [12, -44, -30]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, 2.2));
    }
    breathe.appendChild(buildImplantPort(document, 17.5, -28, 2.2, 20));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-cable", d: "M 17.5 -26 C 19 -18 14 -14 10 -16", stroke: "currentColor" }));
    // Mohawk-Finne (Neon) ueber dem Scheitel.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-neon", fill: "currentColor",
      d: "M -11 -42 Q 0 -49 11 -42 L 8 -56 L 4 -46 L 0 -60 L -4 -46 L -8 -56 Z",
    }));
    // Stirnband-Implantat mit Antenne.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M -15 -36 Q 0 -52 15 -36" }));
    breathe.appendChild(svgElement(document, "rect", { class: "cyber-gear-fill", x: -18, y: -40, width: 5, height: 9, rx: 2 }));
    breathe.appendChild(svgElement(document, "rect", { class: "cyber-gear-fill", x: 13, y: -40, width: 5, height: 9, rx: 2 }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M 15 -40 L 19 -54" }));
    breathe.appendChild(buildLed(document, index, 19, -55));
    // Datenkabel vom Schaeedel-Port zur Tastatur.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-cable cable-flow", d: "M 6 -24 C 10 -6 8 20 4 40", stroke: "currentColor",
    }));
    // Tastatur Richtung Zentrum (Position unveraendert).
    const keyboard = buildKeyboard(document, index);
    keyboard.setAttribute("transform", "translate(0 52) rotate(180)");
    g.appendChild(keyboard);
    // Tippende Arme: Fell-Oberarm, Chrome-Unterarm-Servo mit Ellbogen-Gelenk,
    // echte Hand mit Fingern auf den Tasten.
    g.appendChild(buildArm(document, index, "M -20 -8 L -24 16 L -14 42", "M -24 16 L -14 42", -14, 42, 3.4, 0, "top left", true, 0, [-24, 16]));
    g.appendChild(buildArm(document, index, "M 20 -8 L 24 16 L 14 42", "M 24 16 L 14 42", 14, 42, 3.4, 0.09, "top right", true, 0, [24, 16]));
    return g;
  }

  // 3/4-Rueckenansicht (obere Seitenpunkte, Basis blickt nach links):
  // Fellkoerper mit Tufts, Schulter-Port, Kopf mit Ohr, Schnauze mit Mundlinie,
  // organisches Auge mit Okular-Implantat, Mohawk, Stirnband, Kabel, Tastatur
  // links Richtung Zentrum, naher Arm mit Servo-Ellbogen und Finger-Hand.
  function buildBackQuarterMonkey(document, index) {
    const g = svgElement(document, "g");
    // entfernter Arm hinter dem Koerper (Hand auf den fernen Tasten).
    g.appendChild(buildArm(document, index, "M -12 -10 L -28 0 L -43 6", "M -28 0 L -43 6", -43, 6, 3, 0.09, "top right", true, 27, [-28, 0]));
    // Schweif nach aussen.
    g.appendChild(buildTail(document, "M 18 24 C 34 28 44 12 35 0", 35, 0, index, [[25, 26.5, -6], [31, 22, -28], [38, 13, -52]]));
    const breathe = svgElement(document, "g", {
      class: "cyber-breathe",
      style: `animation-delay: ${(index * 0.41 + 0.2).toFixed(2)}s;`,
    });
    g.appendChild(breathe);
    // Fuesse.
    breathe.appendChild(buildFoot(document, -6, 34, 4, 8));
    breathe.appendChild(buildFoot(document, 8, 33, 4, -14));
    // Fellkoerper, nach links gelehnt, mit Tufts.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-body", d: "M -18 32 C -26 12 -22 -8 -12 -18 L 10 -16 C 20 -6 24 12 18 32 Z",
    }));
    for (const [tx, ty, ta, ts] of [[-20, 6, 195, 2.4], [-22, 16, 205, 2], [20, 4, -15, 2.4], [21, 14, 5, 2], [-10, -16, 235, 2.2]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, ts));
    }
    // Nackenkragen (gezackt).
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-hood",
      d: "M -17 -16 L -19 -22 L -14 -19 L -14 -26 L -8 -21 L -6 -28 L -1 -22 L 3 -27 L 5 -20 L 10 -24 L 9 -17 Z",
    }));
    // Schulter-Port + subdermale Leitungen.
    breathe.appendChild(buildImplantPort(document, 12, -10, 2, -30));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M -14 0 L -4 -12", stroke: "currentColor", "stroke-width": 1.5, fill: "none" }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M 8 2 L 14 -8", stroke: "currentColor", "stroke-width": 1.5, fill: "none" }));
    // Kopf in 3/4-Rueckenansicht: fernes Ohr, Fellschaedel mit Tufts.
    breathe.appendChild(buildEar(document, -1, -32, 5, {}));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-head", cx: -12, cy: -34, r: 14 }));
    for (const [tx, ty, ta] of [[-20, -42, 215], [-13, -46, 245], [-4, -45, -65]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, 2));
    }
    // Schnauze mit Nasenloch und Mundlinie.
    breathe.appendChild(svgElement(document, "ellipse", { class: "cyber-muzzle", cx: -23, cy: -29, rx: 4.5, ry: 3.5 }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-nostril", cx: -25.5, cy: -30, r: 0.7 }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-mouth", d: "M -26 -26.5 Q -23 -25.5 -20 -26.5" }));
    // Sichtbares Auge: organisch mit Okular-Implantat (Chromring + Glow).
    breathe.appendChild(buildEye(document, -20, -36, 1.9, { implant: true, blinkDelay: index * 0.9 }));
    // Mohawk-Finne.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-neon", fill: "currentColor",
      d: "M -24 -40 Q -12 -50 0 -40 L -2 -54 L -6 -44 L -10 -58 L -14 -44 L -18 -54 Z",
    }));
    // Stirnband-Implantat + Antenne.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M -24 -38 Q -12 -52 0 -38" }));
    breathe.appendChild(svgElement(document, "rect", { class: "cyber-gear-fill", x: -3, y: -38, width: 5, height: 9, rx: 2 }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M 0 -38 L 4 -52" }));
    breathe.appendChild(buildLed(document, index, 4, -53));
    // Kabel vom Nacken zur Tastatur.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-cable cable-flow", d: "M -18 -22 C -24 -4 -30 10 -36 20", stroke: "currentColor",
    }));
    // Tastatur Richtung Zentrum (Position unveraendert).
    const keyboard = buildKeyboard(document, index);
    keyboard.setAttribute("transform", "translate(-48 16) rotate(-108)");
    g.appendChild(keyboard);
    // naher Arm auf den Tasten.
    g.appendChild(buildArm(document, index, "M 6 -6 L -10 8 L -36 22", "M -10 8 L -36 22", -36, 22, 3.4, 0, "top right", true, 117, [-10, 8]));
    return g;
  }

  // Rueckenansicht der unteren zwei Affen (Index 2+3): Der Affe sitzt mit dem
  // Ruecken zum Zuschauer und tippt Richtung Zentrum. Zu sehen sind der
  // Fellruecken mit Wirbelsaeulen-Ports, der Kopfruecken mit Ohren, Mohawk und
  // Stirnband, die Tastatur ueber der linken Schulter Richtung Zentrum und nur
  // noch die Arme, die daran vorbei nach vorn greifen. Die "-flip"-Variante
  // spiegelt die x-Achse fuer den unteren linken Affen.
  function buildBackLowMonkey(document, index) {
    const g = svgElement(document, "g");
    // Ferner Arm: greift hinter Kopf und Koerper vorbei zur fernen Tastenkante
    // (wird vom Koerper ueberdeckt, nur Hand und Unterarm bleiben sichtbar).
    g.appendChild(buildArm(document, index, "M -18 -46 L -58 -40", "M -30 -43 L -58 -40", -58, -40, 3, 0.09, "top right", true, 130, [-30, -43]));
    // Schweif nach aussen (vom Zentrum weg).
    g.appendChild(buildTail(document, "M 18 26 C 34 30 42 14 33 3", 33, 3, index, [[24, 28.5, -8], [30, 25, -30], [36, 17, -55]]));
    const breathe = svgElement(document, "g", {
      class: "cyber-breathe",
      style: `animation-delay: ${(index * 0.41 + 0.2).toFixed(2)}s;`,
    });
    g.appendChild(breathe);
    // Fuesse mit Zehen und Knoechel-Ringen.
    breathe.appendChild(buildFoot(document, -10, 36, 4.2, 12));
    breathe.appendChild(buildFoot(document, 10, 36, 4.2, -12));
    // Fellruecken mit Schulter-Tufts.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-body", d: "M -24 34 C -30 10 -24 -12 -14 -20 L 14 -20 C 24 -12 30 10 24 34 Z",
    }));
    for (const [tx, ty, ta, ts] of [[-24, 8, 190, 2.6], [-26, 18, 200, 2.2], [24, 8, -10, 2.6], [26, 18, 10, 2.2], [-16, -18, 230, 2.4], [16, -18, -50, 2.4]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, ts));
    }
    // Nacken-Fellkragen (gezackt).
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-hood",
      d: "M -13 -20 L -15 -26 L -10 -23 L -11 -30 L -5 -25 L -4 -32 L 0 -26 L 4 -32 L 5 -25 L 11 -30 L 10 -23 L 15 -26 L 13 -20 Z",
    }));
    // Wirbelsaeulen-Naht mit drei Implantat-Ports.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-seam", d: "M 0 -16 L 0 30" }));
    for (const py of [-8, 4, 16]) {
      breathe.appendChild(buildImplantPort(document, 0, py, 1.7));
    }
    // Subdermale Neon-Leitungen (unter dem Fell).
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M -20 2 L -8 -14", stroke: "currentColor", "stroke-width": 1.5, fill: "none" }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M 20 2 L 8 -14", stroke: "currentColor", "stroke-width": 1.5, fill: "none" }));
    // Kopfruecken: beide Ohren (eins mit Implantat-Spule), Fellschaedel mit
    // Tufts, Schaeedel-Port mit Kabel, Mohawk-Finne, Stirnband mit Antenne.
    breathe.appendChild(buildEar(document, -14, -34, 5, { twitch: true, delay: index * 0.7 }));
    breathe.appendChild(buildEar(document, 14, -34, 5, { coil: true }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-head", cx: 0, cy: -36, r: 15 }));
    for (const [tx, ty, ta] of [[-12, -44, 210], [-6, -48, 240], [6, -48, -60], [12, -44, -30]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, 2.2));
    }
    breathe.appendChild(buildImplantPort(document, 17.5, -28, 2.2, 20));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-cable", d: "M 17.5 -26 C 19 -18 14 -14 10 -16", stroke: "currentColor" }));
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-neon", fill: "currentColor",
      d: "M -11 -42 Q 0 -49 11 -42 L 8 -56 L 4 -46 L 0 -60 L -4 -46 L -8 -56 Z",
    }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M -15 -36 Q 0 -52 15 -36" }));
    breathe.appendChild(svgElement(document, "rect", { class: "cyber-gear-fill", x: -18, y: -40, width: 5, height: 9, rx: 2 }));
    breathe.appendChild(svgElement(document, "rect", { class: "cyber-gear-fill", x: 13, y: -40, width: 5, height: 9, rx: 2 }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M 15 -40 L 19 -54" }));
    breathe.appendChild(buildLed(document, index, 19, -55));
    // Datenkabel vom Schaeedel-Port den Ruecken hinunter.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-cable cable-flow", d: "M 6 -24 C 10 -6 8 20 4 40", stroke: "currentColor",
    }));
    // Tastatur ueber der linken Schulter Richtung Zentrum (Space-Reihe zum Affen).
    const keyboard = buildKeyboard(document, index);
    keyboard.setAttribute("transform", "translate(-52 -30) rotate(-60)");
    g.appendChild(keyboard);
    // Naher Arm: von der linken Schulter zur Tastenkante, Hand auf den Tasten.
    g.appendChild(buildArm(document, index, "M -20 -10 L -32 -16 L -42 -26", "M -32 -16 L -42 -26", -42, -26, 3.4, 0, "top left", true, 120, [-32, -16]));
    return g;
  }

  // 3/4-Frontansicht (untere Seitenpunkte, Basis blickt nach links oben):
  // Das Gesichtstueck — nackte Gesichtmaske, Brauenwulst, Wangen-Tufts,
  // Schnauze mit Mund und Nasenloechern, ein organisches Auge und ein Auge
  // mit Okular-Implantat, Chrome-Kiefer, Ohren (eins mit Spule), Schaeedel-
  // Port, Weste mit Brustgeraet, Mohawk, Stirnband. Der nahe Arm liegt hinter
  // dem Kopf, die Finger-Hand ruht sichtbar auf der Tastatur.
  function buildFrontQuarterMonkey(document, index) {
    const g = svgElement(document, "g");
    // entfernter Arm hinter dem Koerper.
    g.appendChild(buildArm(document, index, "M -10 -14 L -28 -24 L -47 -44", "M -28 -24 L -47 -44", -47, -44, 3, 0.09, "bottom right", true, 190, [-28, -24]));
    // Schweif.
    g.appendChild(buildTail(document, "M 18 28 C 34 34 42 20 34 8", 34, 8, index, [[25, 30.5, 10], [31, 27, -15], [38, 17, -40]]));
    const breathe = svgElement(document, "g", {
      class: "cyber-breathe",
      style: `animation-delay: ${(index * 0.41 + 0.4).toFixed(2)}s;`,
    });
    g.appendChild(breathe);
    // Fuesse mit Zehen.
    breathe.appendChild(buildFoot(document, -8, 36, 4.2, 10));
    breathe.appendChild(buildFoot(document, 8, 35, 4.2, -8));
    // Fellkoerper frontal mit Tufts und hellem Bauchfell.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-body", d: "M -16 34 C -24 14 -20 -6 -10 -16 L 12 -14 C 22 -4 24 14 18 34 Z",
    }));
    for (const [tx, ty, ta, ts] of [[-18, 8, 190, 2.4], [-19, 18, 200, 2], [20, 6, -10, 2.4], [21, 16, 0, 2], [-12, 30, 160, 2], [12, 30, 20, 2]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, ts));
    }
    breathe.appendChild(svgElement(document, "ellipse", { class: "cyber-belly", cx: 1, cy: 26, rx: 7, ry: 5 }));
    // Weste/Geschirr mit Neon-Besatz, Schnalle und Brustgeraet.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-vest", d: "M -8 -12 L 10 -10 L 12 20 L -6 22 Z" }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M -8 -12 L -6 22", stroke: "currentColor", "stroke-width": 1.2, fill: "none" }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-neon", d: "M 10 -10 L 12 20", stroke: "currentColor", "stroke-width": 1.2, fill: "none" }));
    breathe.appendChild(svgElement(document, "rect", { class: "cyber-gear-fill", x: -7, y: 2, width: 3.4, height: 2.6, rx: 0.8 }));
    breathe.appendChild(buildChestUnit(document, 3, 8, index));
    // Kabel vom Hals-Port zum Brustgeraet.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-cable cable-flow", d: "M 2 -8 C 6 0 5 4 3 6", stroke: "currentColor",
    }));
    // naher Arm vor dem Koerper, aber HINTER dem Kopf (wird vor den Kopf-
    // Elementen in die Atem-Gruppe gehaengt, damit das Gesicht frei bleibt).
    breathe.appendChild(buildArm(document, index, "M 8 -4 L 16 -26 L -25 -61", "M 16 -26 L -25 -61", -25, -61, 3.4, 0, "bottom right", false, 0, [16, -26]));
    // Kopf: Ohren (nahes mit Implantat-Spule und Zucken), Fellschaedel.
    breathe.appendChild(buildEar(document, -20, -24, 4.4, { delay: index * 0.5 }));
    breathe.appendChild(buildEar(document, 2, -30, 5, { coil: true, twitch: true, delay: index * 0.9 + 0.3 }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-head", cx: -10, cy: -32, r: 14 }));
    // Gesichtmaske (nackte, hellere Affenhaut) ueber Braue, Augen, Schnauze.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-face",
      d: "M -22 -38 Q -10 -46 0 -38 Q 2 -30 -4 -24 Q -12 -20 -19 -26 Q -24 -31 -22 -38 Z",
    }));
    // Brauenwulst ueber den Augen.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-brow", d: "M -21 -40 Q -13 -44 -4 -39 L -5 -36 Q -13 -40 -20 -37 Z" }));
    // Wangen-Fell-Tufts.
    for (const [tx, ty, ta] of [[-23, -30, 160], [-24, -25, 190], [1, -22, 20]]) {
      breathe.appendChild(tuft(document, tx, ty, ta, 1.8));
    }
    // Schnauze mit Nasenloechern, Mund und Unterlippe.
    breathe.appendChild(svgElement(document, "ellipse", {
      class: "cyber-muzzle", cx: -20, cy: -37, rx: 7, ry: 5.5,
      transform: "rotate(-28 -20 -37)",
    }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-nostril", cx: -24, cy: -39, r: 0.9 }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-nostril", cx: -21, cy: -41, r: 0.9 }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-mouth", d: "M -25 -33 Q -20 -30.5 -15 -33" }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-mouth", d: "M -24 -31.5 Q -20 -29.5 -16 -31.5" }));
    // Augen: fernes organisch mit Lid, nahes mit Okular-Implantat.
    breathe.appendChild(buildEye(document, -16, -40, 1.9, { blinkDelay: index * 1.1 }));
    breathe.appendChild(buildEye(document, -5, -36, 2.3, { implant: true, blinkDelay: index * 1.1 + 0.7 }));
    // Chrome-Kiefer-Implantat entlang der Kieferlinie mit Gelenkpunkten.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-chrome-line", d: "M -17 -28 Q -11 -24 -5 -26" }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-implant", cx: -17, cy: -28, r: 1.1 }));
    breathe.appendChild(svgElement(document, "circle", { class: "cyber-implant", cx: -5, cy: -26, r: 1.1 }));
    // Schaeedel-Port hinter dem nahen Ohr.
    breathe.appendChild(buildImplantPort(document, 6.5, -24, 2, 30));
    // Mohawk-Finne.
    breathe.appendChild(svgElement(document, "path", {
      class: "cyber-neon", fill: "currentColor",
      d: "M -22 -38 Q -10 -48 2 -38 L 0 -52 L -4 -42 L -8 -56 L -12 -42 L -16 -52 Z",
    }));
    // Stirnband-Implantat + Antenne.
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M -22 -40 Q -10 -54 2 -40" }));
    breathe.appendChild(svgElement(document, "rect", { class: "cyber-gear-fill", x: -1, y: -36, width: 5, height: 9, rx: 2 }));
    breathe.appendChild(svgElement(document, "path", { class: "cyber-gear", d: "M 2 -36 L 6 -50" }));
    breathe.appendChild(buildLed(document, index, 6, -51));
    // Tastatur Richtung Zentrum (Position unveraendert) + Finger-Hand des
    // nahen Arms auf den Tasten.
    const keyboard = buildKeyboard(document, index);
    keyboard.setAttribute("transform", "translate(-44 -60) rotate(-36)");
    g.appendChild(keyboard);
    g.appendChild(buildOrganicHand(document, -25, -61, 3.4, 87));
    return g;
  }

  // Ein Cyberpunk-Affe am Sternpunkt — je Position eine eigene perspektivische
  // Grafik: oben Rueckenansicht, obere Seiten 3/4 von hinten, untere Seiten
  // 3/4 von vorn (linke Seite gespiegelt). Alle tippen Richtung Zentrum.
  function buildMonkey(document, index, angleDeg) {
    const group = svgElement(document, "g", {
      class: "shakespeare-monkey cyber-monkey",
      "data-monkey": index,
      style: `color: ${MONKEY_ACCENTS[index % MONKEY_ACCENTS.length]}; ${MONKEY_FUR[index % MONKEY_FUR.length]}`,
    });
    const pos = pointOnCircle(angleDeg, STAR_RADIUS);
    group.setAttribute("transform", `translate(${pos.x} ${pos.y}) scale(1.15)`);

    // Die unteren zwei Affen (Index 2+3) kehren dem Zuschauer den Ruecken und
    // tippen Richtung Zentrum (backlow: Kopfruecken, Tastatur ueber der
    // Schulter, nur die Arme greifen daran vorbei).
    const views = ["back", "backq", "backlow", "backlow-flip", "backq-flip"];
    const view = views[index % views.length];
    const base = view.replace("-flip", "");
    const inner = svgElement(document, "g", view.endsWith("-flip") ? { transform: "scale(-1 1)" } : {});
    if (base === "back") {
      inner.appendChild(buildBackMonkey(document, index));
    } else if (base === "backq") {
      inner.appendChild(buildBackQuarterMonkey(document, index));
    } else if (base === "backlow") {
      inner.appendChild(buildBackLowMonkey(document, index));
    } else {
      inner.appendChild(buildFrontQuarterMonkey(document, index));
    }
    group.appendChild(inner);

    return group;
  }

  function buildCandle(document, angleDeg, index) {
    const pos = pointOnCircle(angleDeg, 150);
    const group = svgElement(document, "g", {
      class: "shakespeare-candle",
      transform: `translate(${pos.x} ${pos.y})`,
    });
    const flickerDelay = (index * 0.37).toFixed(2);
    // Lichtpool auf dem Steinboden
    group.appendChild(svgElement(document, "ellipse", {
      class: "candle-pool", cx: 0, cy: 16, rx: 34, ry: 13,
      fill: "url(#candle-pool-gradient)",
      style: `animation-delay: ${flickerDelay}s`,
    }));
    // Schein um die Flamme
    group.appendChild(svgElement(document, "circle", {
      class: "candle-halo", cx: 0, cy: -8, r: 34,
      fill: "url(#candle-halo-gradient)",
      style: `animation-delay: ${flickerDelay}s`,
    }));
    // Wachskoerper mit Tropfnasen
    group.appendChild(svgElement(document, "rect", {
      class: "candle-body", x: -4.5, y: 0, width: 9, height: 19, rx: 2,
    }));
    group.appendChild(svgElement(document, "path", {
      class: "candle-wax-drip", d: "M -4.5 3 Q -7.5 6 -4.5 9 Z",
    }));
    group.appendChild(svgElement(document, "path", {
      class: "candle-wax-drip", d: "M 4.5 6 Q 7.5 9 4.5 12 Z",
    }));
    // Docht
    group.appendChild(svgElement(document, "line", {
      class: "candle-wick", x1: 0, y1: 0, x2: 0, y2: -3,
    }));
    // Flamme mit hellem Kern
    group.appendChild(svgElement(document, "ellipse", {
      class: "candle-flame", cx: 0, cy: -8, rx: 3.6, ry: 7.5,
      style: `animation-delay: ${(index * 0.23).toFixed(2)}s`,
    }));
    group.appendChild(svgElement(document, "ellipse", {
      class: "candle-flame-core", cx: 0, cy: -7, rx: 1.7, ry: 4,
      style: `animation-delay: ${(index * 0.23 + 0.11).toFixed(2)}s`,
    }));
    return group;
  }

  function createShakespeareView({ document }) {
    const byId = (id) => document.querySelector(`#${id}`);
    const stage = byId("shakespeare-stage");
    const elements = {
      centerWord: byId("shakespeare-center-word"),
      words: byId("shakespeare-words"),
      letters: byId("shakespeare-letters"),
      avgGap: byId("shakespeare-avg-gap"),
      lastGap: byId("shakespeare-last-gap"),
      sinceWord: byId("shakespeare-since-word"),
      buffer: byId("shakespeare-buffer"),
      distinct: byId("shakespeare-distinct"),
      longest: byId("shakespeare-longest"),
      wpm: byId("shakespeare-wpm"),
      umlaut: byId("shakespeare-umlaut"),
      topWords: byId("shakespeare-topwords"),
      recent: byId("shakespeare-recent"),
      monkeyBars: byId("shakespeare-monkey-bars"),
      monkeyStats: byId("shakespeare-monkey-stats"),
    };
    if (!stage) {
      return { render() {} };
    }

    // --- Sub-Tabs (Affen / Gesamtwerk) ---
    const tabs = typeof document.querySelectorAll === "function"
      ? [...document.querySelectorAll("[data-shakespeare-tab]")]
      : [];
    const panels = typeof document.querySelectorAll === "function"
      ? [...document.querySelectorAll("[data-shakespeare-panel]")]
      : [];

    function selectTab(name) {
      for (const tab of tabs) {
        tab.setAttribute("aria-selected", String(tab.dataset.shakespeareTab === name));
      }
      for (const panel of panels) {
        panel.hidden = panel.dataset.shakespearePanel !== name;
      }
    }

    for (const tab of tabs) {
      tab.addEventListener("click", () => selectTab(tab.dataset.shakespeareTab));
    }
    selectTab("affen");

    // --- SVG aufbauen ---
    const svg = svgElement(document, "svg", {
      class: "shakespeare-svg", viewBox: "0 0 640 640", role: "img",
      "aria-label": "Düsteres Pentagramm als blutgefüllte Rille im Steinboden, umgeben von Kerzen, Nebel und fünf Cyberpunk-Affen an Tastaturen",
    });
    const defs = svgElement(document, "defs");
    const glow = svgElement(document, "filter", { id: "shakespeare-glow", x: "-60%", y: "-60%", width: "220%", height: "220%" });
    glow.appendChild(svgElement(document, "feGaussianBlur", { stdDeviation: 4, result: "blur" }));
    const merge = svgElement(document, "feMerge");
    merge.appendChild(svgElement(document, "feMergeNode", { in: "blur" }));
    merge.appendChild(svgElement(document, "feMergeNode", { in: "SourceGraphic" }));
    glow.appendChild(merge);
    defs.appendChild(glow);

    // Steinboden: prozedurales Gestein aus Turbulenz und diffusem Licht
    const stoneFilter = svgElement(document, "filter", {
      id: "stone-filter", x: "0%", y: "0%", width: "100%", height: "100%",
      "color-interpolation-filters": "sRGB",
    });
    stoneFilter.appendChild(svgElement(document, "feTurbulence", {
      type: "fractalNoise", baseFrequency: "0.032 0.048", numOctaves: 4, seed: 11, result: "noise",
    }));
    const stoneLight = svgElement(document, "feDiffuseLighting", {
      in: "noise", "lighting-color": "#ffffff", surfaceScale: 3.2, result: "lit",
    });
    stoneLight.appendChild(svgElement(document, "feDistantLight", { azimuth: 225, elevation: 36 }));
    stoneFilter.appendChild(stoneLight);
    stoneFilter.appendChild(svgElement(document, "feColorMatrix", {
      in: "lit", type: "matrix",
      values: "0.20 0 0 0 0.02  0 0.14 0 0 0.016  0 0 0.11 0 0.013  0 0 0 1 0",
    }));
    stoneFilter.appendChild(svgElement(document, "feComposite", {
      in2: "SourceAlpha", operator: "in",
    }));
    defs.appendChild(stoneFilter);

    // Blut: raue, verschmierte Kanten ueber Turbulenz-Displacement
    const bloodFilter = svgElement(document, "filter", { id: "blood-rough", x: "-25%", y: "-25%", width: "150%", height: "150%" });
    bloodFilter.appendChild(svgElement(document, "feTurbulence", {
      type: "fractalNoise", baseFrequency: "0.045", numOctaves: 3, seed: 5, result: "noise",
    }));
    bloodFilter.appendChild(svgElement(document, "feDisplacementMap", {
      in: "SourceGraphic", in2: "noise", scale: 7, xChannelSelector: "R", yChannelSelector: "G",
    }));
    defs.appendChild(bloodFilter);

    // Farbverlaufe fuer Licht, Nebel, Vignette und Blutlachen
    function radialGradient(id, stops) {
      const gradient = svgElement(document, "radialGradient", { id });
      for (const [offset, color, opacity] of stops) {
        gradient.appendChild(svgElement(document, "stop", {
          offset, "stop-color": color, "stop-opacity": opacity,
        }));
      }
      return gradient;
    }
    defs.appendChild(radialGradient("candle-halo-gradient", [
      ["0%", "#ffb35c", 0.5], ["35%", "#ff8a3d", 0.22], ["100%", "#ff7a2d", 0],
    ]));
    defs.appendChild(radialGradient("candle-pool-gradient", [
      ["0%", "#ff9a4d", 0.28], ["60%", "#c96a2d", 0.1], ["100%", "#c96a2d", 0],
    ]));
    defs.appendChild(radialGradient("fog-gradient", [
      ["0%", "#8a6a6a", 0.13], ["100%", "#8a6a6a", 0],
    ]));
    const vignetteGradient = radialGradient("vignette-gradient", [
      ["45%", "#000000", 0], ["100%", "#000000", 0.72],
    ]);
    vignetteGradient.setAttribute("gradientUnits", "userSpaceOnUse");
    vignetteGradient.setAttribute("cx", String(CENTER));
    vignetteGradient.setAttribute("cy", String(CENTER));
    vignetteGradient.setAttribute("r", "320");
    defs.appendChild(vignetteGradient);
    defs.appendChild(radialGradient("center-pool-gradient", [
      ["0%", "#2a0d0d", 1], ["70%", "#170808", 1], ["100%", "#0d0505", 1],
    ]));
    defs.appendChild(radialGradient("blood-pool-gradient", [
      ["0%", "#7a1414", 0.9], ["100%", "#3d0a0a", 0.9],
    ]));
    svg.appendChild(defs);

    // Steinboden mit Rissen und Vignette (vollflaechig: fuellt die ganze Buehne)
    svg.appendChild(svgElement(document, "rect", {
      class: "ritual-circle", x: -200, y: -200, width: 1040, height: 1040,
      fill: "#1a1210", filter: "url(#stone-filter)",
    }));
    const crackRandom = makeRandom(42);
    for (let crack = 0; crack < 5; crack += 1) {
      const angle = crackRandom() * Math.PI * 2;
      const startRadius = 60 + crackRandom() * 120;
      let x = CENTER + Math.cos(angle) * startRadius;
      let y = CENTER + Math.sin(angle) * startRadius;
      let direction = angle;
      let d = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
      const steps = 4 + Math.floor(crackRandom() * 4);
      for (let step = 0; step < steps; step += 1) {
        direction += (crackRandom() - 0.5) * 1.2;
        const length = 18 + crackRandom() * 30;
        x += Math.cos(direction) * length;
        y += Math.sin(direction) * length;
        d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      svg.appendChild(svgElement(document, "path", { class: "stone-crack", d }));
    }
    // Buchstaben-Strom als halbtransparenter Hintergrund hinter dem Pentagramm
    const streamBg = svgElement(document, "g", { class: "stream-bg", id: "shakespeare-stream-bg" });
    svg.appendChild(streamBg);

    svg.appendChild(svgElement(document, "rect", {
      class: "floor-vignette", x: -200, y: -200, width: 1040, height: 1040, fill: "url(#vignette-gradient)",
    }));

    // Aeusserer Ritualring: in Stein gemeisselt, stellenweise blutverschmiert
    svg.appendChild(svgElement(document, "circle", {
      class: "ritual-ring-groove", cx: CENTER, cy: CENTER, r: 292,
    }));
    svg.appendChild(svgElement(document, "circle", {
      class: "ritual-ring-blood", cx: CENTER, cy: CENTER, r: 292, filter: "url(#blood-rough)",
    }));
    svg.appendChild(svgElement(document, "circle", {
      class: "ritual-ring-inner", cx: CENTER, cy: CENTER, r: 272,
    }));
    // Runen: eingemeisselt mit blutiger Spur
    for (let index = 0; index < 20; index += 1) {
      const angle = index * 18 - 90;
      const pos = pointOnCircle(angle, 282);
      const d = `M ${pos.x - 3} ${pos.y - 5} L ${pos.x + 3} ${pos.y} L ${pos.x - 3} ${pos.y + 5}`;
      const transform = `rotate(${angle + 90} ${pos.x} ${pos.y})`;
      svg.appendChild(svgElement(document, "path", { class: "ritual-rune-groove", d, transform }));
      svg.appendChild(svgElement(document, "path", { class: "ritual-rune", d, transform }));
    }

    // Pentagramm (Stern: jeder zweite Punkt verbunden, geschlossener Pfad)
    const starPoints = [];
    for (let index = 0; index < MONKEY_COUNT; index += 1) {
      starPoints.push(pointOnCircle(-90 + index * 72, STAR_RADIUS));
    }
    let fullStar = "";
    for (let step = 0; step <= MONKEY_COUNT; step += 1) {
      const point = starPoints[(step * 2) % MONKEY_COUNT];
      fullStar += `${step === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)} `;
    }
    fullStar += "Z";

    // Das Pentagramm als blutgefuellte Rille im Steinboden:
    // dunkle Rillen-Kante, pulsierende Glut, altes und frisches Blut, Glanzkern.
    svg.appendChild(svgElement(document, "path", { class: "pentagram-groove", d: fullStar }));
    svg.appendChild(svgElement(document, "path", { class: "pentagram-ember-glow", d: fullStar }));
    svg.appendChild(svgElement(document, "path", {
      class: "pentagram-blood-dark", d: fullStar, filter: "url(#blood-rough)",
    }));
    svg.appendChild(svgElement(document, "path", {
      class: "pentagram-blood", d: fullStar, filter: "url(#blood-rough)",
    }));
    svg.appendChild(svgElement(document, "path", {
      class: "pentagram-blood-core", d: fullStar, filter: "url(#blood-rough)",
    }));

    // Blutspritzer, ablaufende Tropfen und Lachen an den Sternpunkten
    const bloodRandom = makeRandom(77);
    const bloodLayer = svgElement(document, "g", {
      class: "blood-splatter", filter: "url(#blood-rough)",
    });
    const bloodColors = ["#6a1010", "#8a1616", "#a11c1c"];
    for (let step = 0; step < MONKEY_COUNT; step += 1) {
      const from = starPoints[(step * 2) % MONKEY_COUNT];
      const to = starPoints[((step + 1) * 2) % MONKEY_COUNT];
      for (let spot = 0; spot < 9; spot += 1) {
        const t = bloodRandom();
        bloodLayer.appendChild(svgElement(document, "circle", {
          class: "blood-spot",
          cx: (from.x + (to.x - from.x) * t + (bloodRandom() - 0.5) * 10).toFixed(1),
          cy: (from.y + (to.y - from.y) * t + (bloodRandom() - 0.5) * 10).toFixed(1),
          r: (0.7 + bloodRandom() * 2.4).toFixed(2),
          fill: bloodColors[Math.floor(bloodRandom() * bloodColors.length)],
          opacity: (0.5 + bloodRandom() * 0.5).toFixed(2),
        }));
      }
      for (let drip = 0; drip < 2; drip += 1) {
        const t = 0.15 + bloodRandom() * 0.7;
        bloodLayer.appendChild(svgElement(document, "ellipse", {
          class: "blood-drip",
          cx: (from.x + (to.x - from.x) * t).toFixed(1),
          cy: (from.y + (to.y - from.y) * t + 4 + bloodRandom() * 5).toFixed(1),
          rx: (0.9 + bloodRandom() * 0.8).toFixed(2),
          ry: (2 + bloodRandom() * 2.5).toFixed(2),
          fill: "#7a1212", opacity: 0.8,
        }));
      }
    }
    for (let point = 0; point < MONKEY_COUNT; point += 1) {
      const starPoint = starPoints[point];
      bloodLayer.appendChild(svgElement(document, "ellipse", {
        class: "blood-pool",
        cx: starPoint.x.toFixed(1), cy: (starPoint.y + 6).toFixed(1),
        rx: (16 + bloodRandom() * 8).toFixed(1), ry: (7 + bloodRandom() * 3).toFixed(1),
        fill: "url(#blood-pool-gradient)",
      }));
    }
    svg.appendChild(bloodLayer);

    // Kerzen zwischen den Sternpunkten
    for (let index = 0; index < MONKEY_COUNT; index += 1) {
      svg.appendChild(buildCandle(document, -90 + index * 72 + 36, index));
    }

    // Nebelschwaden ueber dem Ritualboden
    const fogSpecs = [
      { cx: 220, cy: 400, rx: 190, ry: 46, delay: 0 },
      { cx: 430, cy: 240, rx: 170, ry: 40, delay: -9 },
      { cx: 320, cy: 520, rx: 210, ry: 50, delay: -17 },
    ];
    for (const fog of fogSpecs) {
      svg.appendChild(svgElement(document, "ellipse", {
        class: "fog", cx: fog.cx, cy: fog.cy, rx: fog.rx, ry: fog.ry,
        fill: "url(#fog-gradient)",
        style: `animation-delay: ${fog.delay}s`,
      }));
    }

    // Aufsteigende Glutfunken
    const emberRandom = makeRandom(99);
    for (let ember = 0; ember < 16; ember += 1) {
      const angle = emberRandom() * Math.PI * 2;
      const radius = 60 + emberRandom() * 240;
      svg.appendChild(svgElement(document, "circle", {
        class: "ember",
        cx: (CENTER + Math.cos(angle) * radius).toFixed(1),
        cy: (CENTER + Math.sin(angle) * radius).toFixed(1),
        r: (0.8 + emberRandom() * 1.4).toFixed(2),
        fill: emberRandom() > 0.5 ? "#ffb84d" : "#ff7a3d",
        style: `animation-delay: ${(emberRandom() * 6).toFixed(2)}s; animation-duration: ${(3.5 + emberRandom() * 3).toFixed(2)}s;`,
      }));
    }

    // Datenkabel: von der zum Zentrum gewandten Tastaturkante natürlich
    // durchhängend (Schwerkraft-Sag) zum Zentrumskreis. Das Ende wird von der
    // Zentrumsscheibe halb verdeckt und wirkt so eingesteckt. Die Pfade tragen
    // IDs — die fliegenden Buchstaben laufen per animateMotion darauf entlang.
    for (let index = 0; index < MONKEY_COUNT; index += 1) {
      const angleDeg = -90 + index * 72;
      const keyboard = keyboardPoint(index);
      const to = pointOnCircle(angleDeg, 66);
      const dx = to.x - keyboard.x;
      const dy = to.y - keyboard.y;
      const distance = Math.hypot(dx, dy) || 1;
      const from = {
        x: keyboard.x + (dx / distance) * 20,
        y: keyboard.y + (dy / distance) * 20,
      };
      const sag = 42 + (index % 3) * 16;
      const c1x = from.x + (to.x - from.x) * 0.2;
      const c1y = from.y + (to.y - from.y) * 0.2 + sag;
      const c2x = from.x + (to.x - from.x) * 0.8;
      const c2y = from.y + (to.y - from.y) * 0.8 + sag;
      const d = `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
      const cable = svgElement(document, "g", {
        class: "data-cable-group",
        style: `color: ${MONKEY_ACCENTS[index % MONKEY_ACCENTS.length]}`,
      });
      cable.appendChild(svgElement(document, "path", { class: "data-cable-glow", d }));
      cable.appendChild(svgElement(document, "path", {
        class: "data-cable", id: `shakespeare-cable-${index}`, d,
      }));
      cable.appendChild(svgElement(document, "path", {
        class: "data-cable-flow", d,
        style: `animation-delay: ${(index * 0.23).toFixed(2)}s`,
      }));
      // Stecker am Kreisrand (wird von der Zentrumsscheibe halb verdeckt)
      cable.appendChild(svgElement(document, "circle", {
        class: "cable-plug", cx: to.x.toFixed(1), cy: to.y.toFixed(1), r: 4.5,
      }));
      svg.appendChild(cable);
    }

    // Zentrum: dunkle Scheibe, in die die Datenkabel eingesteckt sind.
    // Das letzte Wort steht ohne Beschriftung direkt im Kreis.
    svg.appendChild(svgElement(document, "circle", {
      class: "center-circle", cx: CENTER, cy: CENTER, r: 66,
      fill: "url(#center-pool-gradient)",
    }));
    const centerWordText = svgElement(document, "text", {
      class: "center-word",
      id: "shakespeare-center-word",
      x: CENTER,
      y: CENTER,
      "text-anchor": "middle",
      "dominant-baseline": "central",
    });
    centerWordText.textContent = "—";
    svg.appendChild(centerWordText);

    // Affen an den Sternpunkten
    for (let index = 0; index < MONKEY_COUNT; index += 1) {
      svg.appendChild(buildMonkey(document, index, -90 + index * 72));
    }

    // Flug-Ebene fuer frische Buchstaben
    const letterLayer = svgElement(document, "g", { class: "letter-layer", id: "shakespeare-letter-layer" });
    svg.appendChild(letterLayer);

    stage.replaceChildren(svg);
    // Das Zentrum Wort lebt im SVG (nach dem Aufbau aufloesen).
    elements.centerWord = centerWordText;

    // --- Render ---
    let lastStreamSig = null;
    let lastTopSig = null;
    let lastRecentSig = null;
    let flyingCount = 0;
    const monkeyStatOutputs = [];
    const monkeyBarRefs = [];

    // Affen-Chips fuer die Beitrags-Statistik (einmal aufbauen).
    // Erkennungsmerkmal ist die Akzentfarbe (Punkt), keine Nummer mehr.
    if (elements.monkeyStats) {
      for (let index = 0; index < MONKEY_COUNT; index += 1) {
        const chip = document.createElement("span");
        chip.className = "monkey-stat";
        chip.style.color = MONKEY_ACCENTS[index % MONKEY_ACCENTS.length];
        const dot = document.createElement("b");
        dot.textContent = "●";
        const output = document.createElement("output");
        output.textContent = "0";
        chip.append(dot, output);
        elements.monkeyStats.appendChild(chip);
        monkeyStatOutputs.push({ chip, output });
      }
    }

    // Balken "Buchstaben pro Affe" (einmal aufbauen, Breiten laufend aktualisieren).
    // Unter jedem Balken: beitragende Wörter und Trefferquote des Affen.
    if (elements.monkeyBars) {
      for (let index = 0; index < MONKEY_COUNT; index += 1) {
        const row = document.createElement("div");
        row.className = "monkey-bar-row";
        row.style.color = MONKEY_ACCENTS[index % MONKEY_ACCENTS.length];
        const dot = document.createElement("b");
        dot.textContent = "●";
        const track = document.createElement("div");
        track.className = "monkey-bar-track";
        const fill = document.createElement("div");
        fill.className = "monkey-bar-fill";
        track.appendChild(fill);
        const count = document.createElement("output");
        count.className = "monkey-bar-count";
        count.textContent = "0";
        const detail = document.createElement("span");
        detail.className = "monkey-bar-detail";
        detail.textContent = "0 Wörter · Quote 0 %";
        row.append(dot, track, count, detail);
        elements.monkeyBars.appendChild(row);
        monkeyBarRefs.push({ fill, count, detail });
      }
    }

    // Stream als halbtransparente Schrift hinter dem Pentagramm (Zeilen umbrechen).
    // Nur die letzten Zeilen, die auf die Buehne passen — der Rest clippt anyway.
    const STREAM_COLS = 62;
    const STREAM_TOP = 10;
    const STREAM_LINE_HEIGHT = 22;
    const STREAM_MAX_LINES = 32;
    function renderStreamBackground(tokens) {
      const visible = tokens.slice(-STREAM_COLS * STREAM_MAX_LINES);
      if (visible.length === 0) {
        streamBg.replaceChildren();
        return;
      }
      const lines = [];
      for (let index = 0; index < visible.length; index += STREAM_COLS) {
        lines.push(visible.slice(index, index + STREAM_COLS));
      }
      const text = svgElement(document, "text", {
        class: "stream-bg-text",
        x: CENTER,
        y: STREAM_TOP,
        "text-anchor": "middle",
      });
      lines.forEach((line, lineIndex) => {
        const row = svgElement(document, "tspan", {
          x: CENTER,
          dy: lineIndex === 0 ? 0 : STREAM_LINE_HEIGHT,
        });
        for (const token of line) {
          const chunk = svgElement(document, "tspan", token.word ? { class: "stream-bg-word" } : {});
          chunk.textContent = token.letter;
          row.appendChild(chunk);
        }
        text.appendChild(row);
      });
      streamBg.replaceChildren(text);
    }

    function spawnFlyingLetters(pending) {
      for (const entry of pending.slice(0, MAX_FLYING - flyingCount)) {
        // Der Buchstabe laeuft entlang des Datenkabels des tippenden Affen
        // bis in den eingesteckten Zentrumskreis (animateMotion auf dem
        // Kabel-Pfad, aufrecht stehend).
        const monkeyIndex = entry.monkey % MONKEY_COUNT;
        const glyph = svgElement(document, "text", {
          class: "letter-fly",
          x: 0, y: 0, "text-anchor": "middle",
          style: `color: ${MONKEY_ACCENTS[monkeyIndex % MONKEY_ACCENTS.length]}`,
        });
        glyph.textContent = entry.letter;
        const motion = svgElement(document, "animateMotion", {
          dur: "1.4s", fill: "freeze", rotate: "0", begin: "indefinite",
        });
        motion.appendChild(svgElement(document, "mpath", { href: `#shakespeare-cable-${monkeyIndex}` }));
        glyph.appendChild(motion);
        letterLayer.appendChild(glyph);
        flyingCount += 1;
        const remove = () => {
          glyph.remove();
          flyingCount -= 1;
        };
        if (typeof motion.beginElement === "function") {
          // Leicht versetzter Start, damit die Buchstaben nicht im Gleichschritt laufen.
          const delay = Math.random() * 120;
          if (typeof setTimeout === "function" && delay > 1) {
            setTimeout(() => motion.beginElement(), delay);
          } else {
            motion.beginElement();
          }
        }
        if (typeof motion.addEventListener === "function") {
          motion.addEventListener("endEvent", remove);
        }
        // Fallback falls weder endEvent noch animationend feuert
        if (typeof setTimeout === "function") {
          setTimeout(() => {
            if (glyph.parentNode) {
              remove();
            }
          }, 1800);
        }
      }
    }

    // Der Buchstaben-Hintergrund fuellt die ganze Buehne (stream-bg im SVG).

    function render(snapshot) {
      if (elements.centerWord) {
        const word = snapshot.lastWord ? snapshot.lastWord.word : "—";
        elements.centerWord.textContent = word;
        // Lange Wörter verkleinern, damit sie in den Zentrumskreis (r=66) passen.
        const size = word.length <= 5 ? 30 : Math.max(13, Math.floor(170 / word.length));
        elements.centerWord.style.fontSize = `${size}px`;
      }
      if (elements.words) {
        elements.words.textContent = String(snapshot.wordCount);
      }
      if (elements.letters) {
        elements.letters.textContent = String(snapshot.letterCount);
      }
      if (elements.avgGap) {
        elements.avgGap.textContent = snapshot.averageGap === null ? "–" : `${snapshot.averageGap} s`;
      }
      if (elements.lastGap) {
        elements.lastGap.textContent = snapshot.lastGap === null ? "–" : `${snapshot.lastGap} s`;
      }
      if (elements.sinceWord) {
        elements.sinceWord.textContent = `${snapshot.secondsSinceWord} s`;
      }
      if (elements.buffer) {
        elements.buffer.textContent = snapshot.buffer || "–";
      }
      if (elements.distinct) {
        elements.distinct.textContent = String(snapshot.distinctWords || 0);
      }
      if (elements.longest) {
        elements.longest.textContent = snapshot.longestWord || "–";
      }
      if (elements.wpm) {
        elements.wpm.textContent = snapshot.wordsPerMinute === null || snapshot.wordsPerMinute === undefined
          ? "–"
          : String(snapshot.wordsPerMinute);
      }
      if (elements.umlaut) {
        elements.umlaut.textContent = String(snapshot.umlautHits || 0);
      }
      if (elements.topWords && snapshot.topWords) {
        const topSig = snapshot.topWords.map(([word, count]) => `${word}:${count}`).join("|");
        if (topSig !== lastTopSig) {
          lastTopSig = topSig;
          elements.topWords.replaceChildren(...snapshot.topWords.map(([word, count]) => {
            const item = document.createElement("li");
            const name = document.createElement("span");
            name.textContent = word;
            const badge = document.createElement("output");
            badge.textContent = String(count);
            item.append(name, badge);
            return item;
          }));
        }
      }
      if (elements.recent && snapshot.recentWords) {
        const recentSig = snapshot.recentWords.map((entry) => `${entry.word}:${entry.gap}`).join("|");
        if (recentSig !== lastRecentSig) {
          lastRecentSig = recentSig;
          elements.recent.replaceChildren(...snapshot.recentWords.map((entry) => {
            const item = document.createElement("li");
            const name = document.createElement("span");
            name.textContent = entry.word;
            const badge = document.createElement("output");
            badge.textContent = `${entry.gap} s`;
            item.append(name, badge);
            return item;
          }));
        }
      }
      if (snapshot.monkeyStats) {
        const maxLetters = Math.max(1, ...snapshot.monkeyStats.map((stats) => stats.letters));
        snapshot.monkeyStats.forEach((stats, index) => {
          const bar = monkeyBarRefs[index];
          if (bar) {
            bar.fill.style.width = `${Math.round((stats.letters / maxLetters) * 100)}%`;
            bar.count.textContent = String(stats.letters);
            // Quote: Anteil der getippten Buchstaben, die in gefundenen
            // Wörtern landeten — wie treffsicher der Affe tippt.
            const quote = stats.letters > 0 ? Math.round((stats.wordLetters / stats.letters) * 100) : 0;
            const contributed = stats.wordsContributed || 0;
            bar.detail.textContent = `${contributed} Wörter · Quote ${quote} %`;
            bar.detail.title = `Affe ${index + 1}: zu ${contributed} Wörtern beigetragen · Quote ${quote} % (${stats.wordLetters} von ${stats.letters} Buchstaben in Wörtern)`;
          }
          const ref = monkeyStatOutputs[index];
          if (!ref) {
            return;
          }
          ref.output.textContent = String(stats.wordsCompleted);
          ref.chip.title = `Affe ${index + 1}: ${stats.letters} Buchstaben getippt · ${stats.wordLetters} in gefundenen Wörtern · ${stats.wordsContributed || 0} Wörter mitbeitgetragen · ${stats.wordsCompleted} Wörter vollendet`;
        });
      }

      // Stream nur bei Aenderung neu zeichnen (Pentagramm-Hintergrund)
      const sig = snapshot.stream.map((token) => `${token.letter}${token.word ? "*" : ""}`).join("");
      if (sig !== lastStreamSig) {
        lastStreamSig = sig;
        renderStreamBackground(snapshot.stream);
      }

      if (snapshot.pending && snapshot.pending.length > 0) {
        spawnFlyingLetters(snapshot.pending);
      }
    }

    return { render };
  }

  return { createShakespeareView };
});
