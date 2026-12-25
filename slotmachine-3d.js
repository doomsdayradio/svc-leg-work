(function attachSlotMachine3D(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.SlotMachine3D = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createSlotMachine3DModule() {
  "use strict";

  // 3D-Doomsday-Slot-Machine (three.js, r128 wie im Projekt):
  // Ein Einarmiger Bandit als Emaille-Kabinett mit Chrom-Pfosten, Krone,
  // Glas ueber den Trommeln und LEG-WORK-Schild, drei Symboltrommeln
  // (Zahlen 1-7 plus Bombe/Strahlung/Komet/Totenkopf), die beim Dreh mit
  // Hebel-Animation beschleunigen und gestaffelt abbremsen, ein schwebender
  // Bot mit Thruster und Visier neben der Maschine, der im SLOT-BOT-
  // Modus die Kutte traegt, Münzregen und blinkende Lichter bei Jackpot.
  // Reine Visualisierung: die Spiellogik bleibt in slotmachine.js.
  // Ohne THREE wird ein No-op-Stub geliefert.

  const FULL_TURN = Math.PI * 2;
  const DRUM_FACES = Object.freeze([
    { kind: "number", value: 1 }, { kind: "number", value: 2 }, { kind: "number", value: 3 },
    { kind: "number", value: 4 }, { kind: "number", value: 5 }, { kind: "number", value: 6 },
    { kind: "number", value: 7 },
    { kind: "symbol", value: "bombe" }, { kind: "symbol", value: "strahlung" },
    { kind: "symbol", value: "komet" }, { kind: "symbol", value: "totenkopf" },
  ]);
  const SYMBOL_GLYPHS = Object.freeze({ bombe: "✸", strahlung: "☢", komet: "☄", totenkopf: "☠" });
  const SYMBOL_LABELS = Object.freeze({ bombe: "BOMBE", strahlung: "STRAHLUNG", komet: "KOMET", totenkopf: "TOTENKOPF" });

  const SPIN_LEAD_IN = 0.15; // s bis die erste Trommel anlaeuft
  const DRUM_STAGGER = 0.4; // s Versatz pro Trommel
  const DRUM_SPIN_TIME = 1.9; // s pro Trommel bis zum Stopp
  const LEVER_PULL_TIME = 0.28;
  const LEVER_RELEASE_TIME = 0.5;

  function easeOutQuart(t) {
    const p = 1 - Math.min(1, Math.max(0, t));
    return 1 - p * p * p * p;
  }

  function easeInOutSine(t) {
    return -(Math.cos(Math.PI * Math.min(1, Math.max(0, t))) - 1) / 2;
  }

  // Index der Trommel-Flaeche fuer ein Walzen-Ergebnis.
  function faceIndexForResult(result) {
    if (!result) {
      return 0;
    }
    if (result.symbol && result.symbol !== "none") {
      const index = DRUM_FACES.findIndex((face) => face.kind === "symbol" && face.value === result.symbol);
      if (index >= 0) {
        return index;
      }
      // Unbekanntes Symbol: auf die Zahlen-Flaeche fallen.
    }
    const number = Math.max(1, Math.min(7, Math.round(result.number || 1)));
    return number - 1;
  }

  function createSlot3D(options) {
    const { container, onLeverPull } = options || {};
    const stub = { enabled: false, spin() {}, setState() {}, dispose() {}, debug() { return null; }, anchorScreen() { return null; } };
    if (typeof THREE === "undefined" || !container) {
      return stub;
    }

    let renderer = null;
    try {
      const canvas = document.createElement("canvas");
      canvas.className = "slot-3d-canvas";
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      // Transparenter Clear: die Machine schwebt auf dem Seitenhintergrund,
      // kein schwarzer Kasten hinter der Buehne.
      renderer.setClearColor(0x000000, 0);
      // Bewusst WITHOUT outputEncoding: im klassischen r128-Workflow erscheinen
      // die Hex-Farben so, wie sie authoriert sind (sRGBEncoding wuerde sie
      // als linear interpretieren und massiv aufhellen).
      container.appendChild(canvas);
    } catch (error) {
      return stub;
    }

    const scene = new THREE.Scene();
    const VIEW_X = -0.4; // Blickachse weiter rechts: Machine rueckt im Bild nach
    // links, der Hebel-Schwenk beim Ziehen bleibt rechts im Bild.
    const VIEW_Y = 1.65; // tiefer anvisieren rueckt Bot + Machine im Bild nach oben
    const camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 100);
    camera.position.set(VIEW_X, 2.2, 6.1);
    camera.lookAt(VIEW_X, VIEW_Y, 0);

    scene.add(new THREE.AmbientLight(0xbfd8cc, 0.5));
    const keyLight = new THREE.DirectionalLight(0xfff0cc, 0.9);
    keyLight.position.set(4, 8, 6);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffe9c0, 0.35);
    fillLight.position.set(-2, 3, 10);
    scene.add(fillLight);
    const rimLight = new THREE.PointLight(0xc5f277, 0.5, 20);
    rimLight.position.set(-4, 3, 4);
    scene.add(rimLight);

    const goldMaterial = new THREE.MeshStandardMaterial({ color: 0xf6c85f, metalness: 0.65, roughness: 0.28, emissive: 0x4a3812, emissiveIntensity: 0.45 });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x18271f, metalness: 0.35, roughness: 0.6 });
    const darkerMaterial = new THREE.MeshStandardMaterial({ color: 0x0a120e, metalness: 0.2, roughness: 0.9 });
    // Gehaeuse-Palette: Emaille-Lack, Chrom, gebuessteter Stahl, Messing, Glas.
    const enamelMaterial = new THREE.MeshStandardMaterial({ color: 0x1e3d2c, metalness: 0.35, roughness: 0.3, emissive: 0x0c1f14, emissiveIntensity: 0.3 });
    const chromeMaterial = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, metalness: 0.7, roughness: 0.25, emissive: 0x1a2226, emissiveIntensity: 0.3 });
    const steelMaterial = new THREE.MeshStandardMaterial({ color: 0x5a6a72, metalness: 0.6, roughness: 0.45, emissive: 0x14181c, emissiveIntensity: 0.25 });
    const brassDarkMaterial = new THREE.MeshStandardMaterial({ color: 0x8a6d3a, metalness: 0.7, roughness: 0.35, emissive: 0x2a1f0c, emissiveIntensity: 0.3 });
    const glassMaterial = new THREE.MeshBasicMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.05, depthWrite: false });

    function box(w, h, d, material, x, y, z) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      return mesh;
    }

    function makeTextTexture(draw, width = 256, height = 96) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      draw(context, width, height);
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 4;
      return texture;
    }

    // --- Kabinett ------------------------------------------------------------
    // Aufbau wie ein echter Einarmiger: Emaille-Korpus, verchromte Eckpfosten
    // mit Nieten, Krone mit Gesims, Sockel, Glas ueber den Trommeln, Muenztuer.
    const machine = new THREE.Group();
    // Direkt auf den Betrachter ausgerichtet; der Hebel steht durch seinen
    // eigenen Abstand rechts frei neben dem Kabinett.
    machine.rotation.y = 0;
    scene.add(machine);

    // Korpus (Emaille) — Rueckwand innen dunkel.
    machine.add(box(3.4, 3.8, 0.08, darkerMaterial, 0, 1.9, -0.76)); // Rueckwand
    machine.add(box(0.08, 3.8, 1.6, enamelMaterial, -1.66, 1.9, 0)); // Seite links
    machine.add(box(0.08, 3.8, 1.6, enamelMaterial, 1.66, 1.9, 0)); // Seite rechts
    machine.add(box(3.4, 0.08, 1.6, enamelMaterial, 0, 3.76, 0)); // Deckel
    machine.add(box(3.4, 1.5, 0.08, enamelMaterial, 0, 0.79, 0.76)); // Front unten
    machine.add(box(3.4, 0.75, 0.08, enamelMaterial, 0, 3.35, 0.76)); // Front oben (Schild)

    // Verchromte Eckpfosten mit Nieten — geben dem Kasten Tiefe.
    for (const side of [-1, 1]) {
      machine.add(box(0.12, 3.8, 0.12, chromeMaterial, side * 1.7, 1.9, 0.78));
      for (let index = 0; index < 7; index += 1) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), chromeMaterial);
        rivet.position.set(side * 1.7, 0.35 + index * 0.52, 0.85);
        machine.add(rivet);
      }
    }

    // Krone: Gesims + Aufsatz + Goldkante + Lichtleiste.
    machine.add(box(3.62, 0.12, 1.72, goldMaterial, 0, 3.84, 0));
    machine.add(box(3.3, 0.14, 1.5, enamelMaterial, 0, 3.97, 0));
    machine.add(box(3.34, 0.05, 1.54, goldMaterial, 0, 4.06, 0));
    machine.add(box(2.6, 0.04, 0.04, new THREE.MeshBasicMaterial({ color: 0xffe9b0 }), 0, 3.74, 0.82));

    // Sockel mit Messing-Trittleiste.
    machine.add(box(3.62, 0.16, 1.72, darkerMaterial, 0, 0.08, 0));
    machine.add(box(3.64, 0.05, 1.74, brassDarkMaterial, 0, 0.18, 0));

    // Goldene Kantenlinie um den Korpus (unter der Krone, ueber dem Sockel).
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(3.44, 3.6, 1.64)),
      new THREE.LineBasicMaterial({ color: 0xf6c85f, transparent: true, opacity: 0.5 }),
    );
    edges.position.set(0, 1.9, 0);
    machine.add(edges);

    // Trommelfenster: schlanker Goldrahmen + Chrom-Innenkante + Trennstege + Glas.
    machine.add(box(0.14, 1.44, 0.1, goldMaterial, -1.6, 2.26, 0.83));
    machine.add(box(0.14, 1.44, 0.1, goldMaterial, 1.6, 2.26, 0.83));
    machine.add(box(3.34, 0.1, 0.1, goldMaterial, 0, 2.93, 0.83));
    machine.add(box(3.34, 0.1, 0.1, goldMaterial, 0, 1.59, 0.83));
    machine.add(box(0.05, 1.3, 0.05, chromeMaterial, -1.5, 2.26, 0.87));
    machine.add(box(0.05, 1.3, 0.05, chromeMaterial, 1.5, 2.26, 0.87));
    machine.add(box(3.05, 0.05, 0.05, chromeMaterial, 0, 2.88, 0.87));
    machine.add(box(3.05, 0.05, 0.05, chromeMaterial, 0, 1.64, 0.87));
    machine.add(box(0.05, 1.3, 0.06, chromeMaterial, -0.5, 2.26, 0.86));
    machine.add(box(0.05, 1.3, 0.06, chromeMaterial, 0.5, 2.26, 0.86));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.26), glassMaterial);
    glass.position.set(0, 2.26, 0.9);
    machine.add(glass);
    const glint = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 1.7),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.05, depthWrite: false }),
    );
    glint.position.set(-0.9, 2.26, 0.91);
    glint.rotation.z = 0.5;
    machine.add(glint);

    // Marquee als Lichtkasten mit Goldrahmen.
    const marqueeTexture = makeTextTexture((context, w, h) => {
      context.fillStyle = "#0c1512";
      context.fillRect(0, 0, w, h);
      context.strokeStyle = "#8a6d3a";
      context.lineWidth = 3;
      context.strokeRect(5, 5, w - 10, h - 10);
      context.fillStyle = "#f6c85f";
      for (let index = 0; index < 12; index += 1) {
        const x = 18 + index * ((w - 36) / 11);
        context.beginPath();
        context.arc(x, 12, 3.5, 0, Math.PI * 2);
        context.fill();
        context.beginPath();
        context.arc(x, h - 12, 3.5, 0, Math.PI * 2);
        context.fill();
      }
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#f6c85f";
      context.font = "bold 40px sans-serif";
      context.fillText("DREH DAS RAD.", w / 2, h * 0.36);
      context.fillStyle = "#ff9a8a";
      context.fillText("MACH MICH REICH", w / 2, h * 0.68);
    }, 512, 128);
    const marquee = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.62),
      new THREE.MeshBasicMaterial({ map: marqueeTexture, transparent: true }),
    );
    marquee.position.set(0, 1.02, 0.81);
    machine.add(marquee);
    machine.add(box(2.72, 0.06, 0.06, goldMaterial, 0, 1.36, 0.82));
    machine.add(box(2.72, 0.06, 0.06, goldMaterial, 0, 0.68, 0.82));
    machine.add(box(0.06, 0.74, 0.06, goldMaterial, -1.36, 1.02, 0.82));
    machine.add(box(0.06, 0.74, 0.06, goldMaterial, 1.36, 1.02, 0.82));

    // Auszahlungs-Schild ueber dem Münzfach.
    const payoutTexture = makeTextTexture((context, w, h) => {
      context.fillStyle = "#0c1512";
      context.fillRect(0, 0, w, h);
      context.strokeStyle = "#8a6d3a";
      context.lineWidth = 3;
      context.strokeRect(4, 4, w - 8, h - 8);
      context.fillStyle = "#f6c85f";
      context.font = "bold 30px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("AUSZAHLUNG", w / 2, h / 2);
    }, 256, 64);
    const payoutPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.16),
      new THREE.MeshBasicMaterial({ map: payoutTexture }),
    );
    payoutPlate.position.set(0, 0.55, 0.81);
    machine.add(payoutPlate);

    // Münzausgabe (Kabel-Anker bleibt auf der Fach-Front bei y 0.32, z 1.2).
    machine.add(box(2.2, 0.15, 0.5, goldMaterial, 0, 0.32, 0.95));
    machine.add(box(0.36, 0.1, 0.03, brassDarkMaterial, 0.55, 0.34, 1.21));
    machine.add(box(0.26, 0.035, 0.02, darkerMaterial, 0.55, 0.34, 1.23));
    const trayLock = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16), goldMaterial);
    trayLock.rotation.x = Math.PI / 2;
    trayLock.position.set(-0.55, 0.34, 1.21);
    machine.add(trayLock);
    machine.add(box(0.02, 0.05, 0.015, darkerMaterial, -0.55, 0.34, 1.23));

    // Schild als Lichtkasten mit Doppelrahmen und Gloehen.
    const signTexture = makeTextTexture((context, w, h) => {
      const gradient = context.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.6);
      gradient.addColorStop(0, "#1c2f24");
      gradient.addColorStop(1, "#0c1512");
      context.fillStyle = gradient;
      context.fillRect(0, 0, w, h);
      context.strokeStyle = "#f6c85f";
      context.lineWidth = 4;
      context.strokeRect(6, 6, w - 12, h - 12);
      context.strokeStyle = "rgba(246, 200, 95, 0.4)";
      context.lineWidth = 1.5;
      context.strokeRect(12, 12, w - 24, h - 24);
      context.fillStyle = "#f6c85f";
      context.font = "bold 64px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.shadowColor = "rgba(246, 200, 95, 0.8)";
      context.shadowBlur = 18;
      context.fillText("LEG-WORK", w / 2, h / 2);
    }, 512, 96);
    machine.add(box(2.7, 0.65, 0.04, darkMaterial, 0, 3.35, 0.78));
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.55),
      new THREE.MeshBasicMaterial({ map: signTexture }),
    );
    sign.position.set(0, 3.35, 0.81);
    machine.add(sign);
    machine.add(box(2.72, 0.06, 0.06, goldMaterial, 0, 3.66, 0.82));
    machine.add(box(2.72, 0.06, 0.06, goldMaterial, 0, 3.04, 0.82));
    machine.add(box(0.06, 0.68, 0.06, goldMaterial, -1.36, 3.35, 0.82));
    machine.add(box(0.06, 0.68, 0.06, goldMaterial, 1.36, 3.35, 0.82));

    // Jackpot-Birnen um den Schildrahmen (3 oben, 3 unten, je 1 seitlich).
    const jackpotLights = [];
    const bulbPositions = [
      [-0.9, 3.72], [0, 3.72], [0.9, 3.72],
      [-0.9, 2.99], [0, 2.99], [0.9, 2.99],
      [-1.5, 3.35], [1.5, 3.35],
    ];
    for (const [x, y] of bulbPositions) {
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.25 }),
      );
      light.position.set(x, y, 0.92);
      machine.add(light);
      jackpotLights.push(light);
    }

    // Seiten-Decals mit Vertikal-Schriftzug und Lueftungsschlitzen.
    const sideArtTexture = makeTextTexture((context, w, h) => {
      context.fillStyle = "#16281e";
      context.fillRect(0, 0, w, h);
      context.strokeStyle = "#f6c85f";
      context.lineWidth = 6;
      context.strokeRect(8, 8, w - 16, h - 16);
      context.strokeStyle = "rgba(246, 200, 95, 0.35)";
      context.lineWidth = 2;
      context.strokeRect(18, 18, w - 36, h - 36);
      context.beginPath();
      context.arc(w / 2, h * 0.24, 44, 0, Math.PI * 2);
      context.fillStyle = "#f6c85f";
      context.fill();
      context.fillStyle = "#8a6d3a";
      context.font = "bold 50px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("S", w / 2, h * 0.24 + 4);
      context.fillStyle = "#f6c85f";
      context.font = "bold 36px sans-serif";
      const word = "LEG-WORK";
      for (let index = 0; index < word.length; index += 1) {
        context.fillText(word[index], w / 2, h * 0.44 + index * 30);
      }
      context.fillStyle = "#ff9a8a";
      for (const y of [h * 0.1, h * 0.9]) {
        context.beginPath();
        context.arc(w / 2, y, 7, 0, Math.PI * 2);
        context.fill();
      }
    }, 256, 512);
    for (const side of [-1, 1]) {
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 2.2),
        new THREE.MeshBasicMaterial({ map: sideArtTexture }),
      );
      decal.position.set(side * 1.705, 2.05, 0);
      decal.rotation.y = side * Math.PI / 2;
      machine.add(decal);
      for (const y of [0.5, 0.63, 0.76]) {
        machine.add(box(0.03, 0.05, 0.6, steelMaterial, side * 1.71, y, 0.15));
      }
    }

    // --- Symboltrommeln -------------------------------------------------------
    const DRUM_RADIUS = 0.58;
    const FACE_COUNT = DRUM_FACES.length;

    function makeFaceTexture(face) {
      return makeTextTexture((context, w, h) => {
        context.fillStyle = "#0c1512";
        context.fillRect(0, 0, w, h);
        context.strokeStyle = "#8a6d3a";
        context.lineWidth = 2;
        context.strokeRect(4, 4, w - 8, h - 8);
        context.textAlign = "center";
        context.textBaseline = "middle";
        if (face.kind === "number") {
          context.fillStyle = "#edf5f0";
          context.font = "bold 72px sans-serif";
          context.fillText(String(face.value), w / 2, h / 2 + 4);
        } else {
          context.fillStyle = face.value === "totenkopf" ? "#ffd27a" : "#ff9a8a";
          context.font = "bold 56px sans-serif";
          context.fillText(SYMBOL_GLYPHS[face.value] || "?", w / 2, h / 2 - 12);
          context.fillStyle = "#c8d8ce";
          context.font = "bold 18px sans-serif";
          context.fillText(SYMBOL_LABELS[face.value] || "", w / 2, h - 20);
        }
      }, 256, 96);
    }

    const drums = [];
    const drumCenters = [-1.0, 0, 1.0];
    for (let drumIndex = 0; drumIndex < 3; drumIndex += 1) {
      const group = new THREE.Group();
      group.position.set(drumCenters[drumIndex], 2.26, 0.28);
      for (let faceIndex = 0; faceIndex < FACE_COUNT; faceIndex += 1) {
        const angle = (faceIndex / FACE_COUNT) * FULL_TURN;
        const face = new THREE.Mesh(
          new THREE.PlaneGeometry(0.78, 0.32),
          new THREE.MeshBasicMaterial({ map: makeFaceTexture(DRUM_FACES[faceIndex]), side: THREE.DoubleSide }),
        );
        face.position.set(0, DRUM_RADIUS * Math.sin(angle), DRUM_RADIUS * Math.cos(angle));
        face.rotation.x = -angle;
        group.add(face);
      }
      // Trommelachsen-Optik: zwei goldfarbene Scheiben an den Enden
      for (const side of [-1, 1]) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(DRUM_RADIUS + 0.03, DRUM_RADIUS + 0.03, 0.04, 24), goldMaterial);
        disc.rotation.z = Math.PI / 2;
        disc.position.x = side * 0.41;
        group.add(disc);
      }
      machine.add(group);
      // Runden-Markierung auf der Front unter dem Fenster
      const bar = box(0.78, 0.05, 0.05, new THREE.MeshBasicMaterial({ color: 0xf6c85f, transparent: true, opacity: 0.15 }), drumCenters[drumIndex], 1.45, 0.83);
      machine.add(bar);
      drums.push({ group, bar, anim: null, rotation: 0 });
    }

    // --- Hebel (Einarmiger Bandit) --------------------------------------------
    const lever = new THREE.Group();
    // Mit Abstand rechts neben dem Kabinett, damit Arm und Knauf frei
    // sichtbar sind.
    lever.position.set(2.5, 1.7, 0.3);
    const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 10), chromeMaterial);
    leverArm.position.y = 0.575;
    lever.add(leverArm);
    const leverKnob = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe74c3c, emissive: 0x5a1410, emissiveIntensity: 0.6, roughness: 0.4 }));
    leverKnob.position.y = 1.18;
    lever.add(leverKnob);
    const leverBase = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), goldMaterial);
    lever.add(leverBase);
    // Schwenk um die x-Achse (zum Betrachter hin), damit Arm und Knauf
    // beim Ziehen vollstaendig im Bild bleiben.
    const LEVER_REST = -0.3;
    const LEVER_PULLED = 1.75;
    lever.rotation.x = LEVER_REST;
    machine.add(lever);
    // Montagekonsole als Ausleger zwischen Seitenwand und Hebelbasis.
    machine.add(box(0.85, 0.14, 0.14, goldMaterial, 2.08, 1.7, 0.3));
    let leverAnim = null; // { t0, phase }

    // Hebel per Maus/Touch ziehen: Raycast auf Arm, Knauf und eine
    // unsichtbare groessere Trefferflaeche um den Knauf.
    const leverHitArea = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    leverHitArea.position.y = 1.18;
    lever.add(leverHitArea);
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const leverTargets = [leverArm, leverKnob, leverHitArea];
    let leverHover = false;

    function leverHit(event) {
      const canvas = renderer.domElement;
      const rect = typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : null;
      if (!rect || !rect.width || !rect.height) {
        return false;
      }
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(leverTargets, false).length > 0;
    }

    function onLeverPointerMove(event) {
      const hit = leverHit(event);
      if (hit !== leverHover) {
        leverHover = hit;
        renderer.domElement.style.cursor = hit ? "pointer" : "";
        leverKnob.material.emissiveIntensity = hit ? 1.4 : 0.6;
      }
    }

    function onLeverPointerDown(event) {
      if (leverHit(event) && typeof onLeverPull === "function") {
        onLeverPull();
      }
    }

    renderer.domElement.style.touchAction = "pan-y";
    renderer.domElement.addEventListener("pointermove", onLeverPointerMove);
    renderer.domElement.addEventListener("pointerdown", onLeverPointerDown);

    // --- Bot mit Kutte ---------------------------------------------------------
    // Schwebender Zocker-Automat: Thruster statt Beine, Chrom-Gelenke, Visier
    // mit leuchtenden Augen, Brustdisplay, Croupier-Krempe, Münze in der Kralle.
    const BOT_BASE_Y = 1.25; // schwebt ueber dem Boden — auf Wunsch hoeher gesetzt
    const bot = new THREE.Group();
    // Viel Abstand links von der Machine: der Bot schwebt frei neben dem
    // Kabinett, statt daran zu kleben.
    bot.position.set(-4.6, BOT_BASE_Y, -1.3);
    bot.rotation.y = 0.32; // leicht zur Machine gedreht
    scene.add(bot);

    const botBodyMaterial = new THREE.MeshStandardMaterial({ color: 0x24382e, metalness: 0.55, roughness: 0.42, emissive: 0x0c1a12, emissiveIntensity: 0.3 });
    const botDarkMaterial = new THREE.MeshStandardMaterial({ color: 0x101c16, metalness: 0.4, roughness: 0.6 });

    // Thruster-Skirt statt Beine.
    const thrusterSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.2, 20), botDarkMaterial);
    thrusterSkirt.position.y = 0.02;
    bot.add(thrusterSkirt);
    const thrusterMaterial = new THREE.MeshBasicMaterial({ color: 0x8affc1, transparent: true, opacity: 0.25, depthWrite: false });
    const thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 24), thrusterMaterial);
    thrusterRing.rotation.x = Math.PI / 2;
    thrusterRing.position.y = -0.09;
    bot.add(thrusterRing);
    const thrusterCone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.3, 20, 1, true), thrusterMaterial);
    thrusterCone.position.y = -0.24;
    thrusterCone.rotation.x = Math.PI;
    bot.add(thrusterCone);
    const thrusterLight = new THREE.PointLight(0x8affc1, 0.5, 2.5);
    thrusterLight.position.y = -0.3;
    bot.add(thrusterLight);

    // Torso mit Brustplatte, Display und Tasten.
    bot.add(box(0.8, 0.9, 0.5, botBodyMaterial, 0, 0.75, 0));
    bot.add(box(0.62, 0.56, 0.06, botDarkMaterial, 0, 0.78, 0.26));
    const chestGlowMaterial = new THREE.MeshBasicMaterial({ color: 0x6b7f74 });
    bot.add(box(0.4, 0.03, 0.02, chestGlowMaterial, 0, 0.98, 0.3));
    bot.add(box(0.4, 0.03, 0.02, chestGlowMaterial, 0, 0.74, 0.3));
    bot.add(box(0.03, 0.27, 0.02, chestGlowMaterial, -0.19, 0.86, 0.3));
    bot.add(box(0.03, 0.27, 0.02, chestGlowMaterial, 0.19, 0.86, 0.3));
    const chestTexture = makeTextTexture((context, w, h) => {
      context.fillStyle = "#0a120e";
      context.fillRect(0, 0, w, h);
      const glyphs = ["7", "★", "●"];
      const colors = ["#f6c85f", "#ff9a8a", "#8affc1"];
      for (let index = 0; index < 3; index += 1) {
        const x = 14 + index * 36;
        context.fillStyle = "#1c2f24";
        context.fillRect(x, 12, 28, 40);
        context.strokeStyle = "#8a6d3a";
        context.lineWidth = 2;
        context.strokeRect(x, 12, 28, 40);
        context.fillStyle = colors[index];
        context.font = "bold 24px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(glyphs[index], x + 14, 33);
      }
    }, 128, 64);
    const chestDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.2),
      new THREE.MeshBasicMaterial({ map: chestTexture }),
    );
    chestDisplay.position.set(0, 0.86, 0.295);
    bot.add(chestDisplay);
    const buttonColors = [0xe74c3c, 0xf6c85f, 0x8affc1];
    buttonColors.forEach((color, index) => {
      const button = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 10, 8),
        new THREE.MeshBasicMaterial({ color }),
      );
      button.position.set(-0.14 + index * 0.14, 0.62, 0.27);
      bot.add(button);
    });

    // Schultern, Arme mit Gelenken, Greifklauen; rechts eine Münze.
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), chromeMaterial);
      shoulder.position.set(side * 0.47, 1.02, 0);
      bot.add(shoulder);
      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 10), botBodyMaterial);
      upperArm.position.set(side * 0.55, 0.84, 0.02);
      upperArm.rotation.z = side * 0.22;
      bot.add(upperArm);
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), goldMaterial);
      elbow.position.set(side * 0.6, 0.66, 0.04);
      bot.add(elbow);
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 10), chromeMaterial);
      forearm.position.set(side * 0.62, 0.5, 0.1);
      forearm.rotation.x = -0.4;
      bot.add(forearm);
      bot.add(box(0.1, 0.08, 0.1, botDarkMaterial, side * 0.62, 0.34, 0.18));
      for (const fingerSide of [-1, 1]) {
        bot.add(box(0.03, 0.07, 0.03, chromeMaterial, side * 0.62 + fingerSide * 0.03, 0.29, 0.21));
      }
    }
    const heldCoin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 20), goldMaterial);
    heldCoin.rotation.x = Math.PI / 2;
    heldCoin.position.set(0.62, 0.33, 0.26);
    bot.add(heldCoin);

    // Hals + Kopf mit Visier, Augen, Grill, Ohren, Krempe, Antenne.
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.12, 12), chromeMaterial);
    neck.position.y = 1.24;
    bot.add(neck);
    const botHead = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 18), botBodyMaterial);
    botHead.position.y = 1.52;
    bot.add(botHead);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.305, 0.305, 0.17, 24, 1, true, -0.95, 1.9),
      new THREE.MeshStandardMaterial({ color: 0x0a1410, metalness: 0.6, roughness: 0.25, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    visor.position.y = 1.56;
    bot.add(visor);
    const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x6b7f74 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), eyeMaterial);
      eye.position.set(side * 0.11, 1.57, 0.26);
      bot.add(eye);
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 12), goldMaterial);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(side * 0.3, 1.52, 0);
      bot.add(ear);
    }
    bot.add(box(0.2, 0.09, 0.03, botDarkMaterial, 0, 1.36, 0.27));
    for (let index = 0; index < 3; index += 1) {
      bot.add(box(0.16, 0.012, 0.01, chromeMaterial, 0, 1.33 + index * 0.03, 0.29));
    }
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.025, 24), goldMaterial);
    brim.position.set(0, 1.7, 0.05);
    brim.rotation.x = 0.14;
    bot.add(brim);
    const headBand = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.022, 8, 24), goldMaterial);
    headBand.rotation.x = Math.PI / 2;
    headBand.position.y = 1.66;
    bot.add(headBand);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.26, 6), chromeMaterial);
    antenna.position.set(0.16, 1.86, -0.05);
    antenna.rotation.z = -0.18;
    bot.add(antenna);
    const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf6c85f }));
    antennaTip.position.set(0.19, 1.99, -0.05);
    bot.add(antennaTip);

    // Kutte (weiche Stoffweste mit Metall-Schulterkappen und Patch-Icons) —
    // nur sichtbar im SLOT-BOT-Modus. Die Stoffbahnen folgen der Torso-Kontur
    // (oben schmaler = fallender Stoff, Radius >= 0.48 und damit ausserhalb
    // des Koerpers max. 0.47), die Icons schweben 0.03 darueber: keine
    // koplanaren Flaechen, kein Z-Fighting/Flackern.
    const kutte = new THREE.Group();

    // Stoff: gewebte Leinwand-Textur, matt und weich (kein Leder, kein Metall).
    const fabricTexture = makeTextTexture((context, w, h) => {
      context.fillStyle = "#5c2430";
      context.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 4) {
        context.fillStyle = y % 8 === 0 ? "rgba(255, 190, 200, 0.05)" : "rgba(0, 0, 0, 0.08)";
        context.fillRect(0, y, w, 2);
      }
      for (let x = 0; x < w; x += 4) {
        context.fillStyle = x % 8 === 0 ? "rgba(255, 190, 200, 0.04)" : "rgba(0, 0, 0, 0.06)";
        context.fillRect(x, 0, 2, h);
      }
      for (let index = 0; index < 220; index += 1) {
        context.fillStyle = Math.random() > 0.5 ? "rgba(255, 220, 225, 0.05)" : "rgba(0, 0, 0, 0.07)";
        context.fillRect(Math.random() * w, Math.random() * h, 2, 1);
      }
    }, 128, 128);
    fabricTexture.wrapS = THREE.RepeatWrapping;
    fabricTexture.wrapT = THREE.RepeatWrapping;
    fabricTexture.repeat.set(3, 2);
    const fabricMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: fabricTexture,
      roughness: 0.96,
      metalness: 0.0,
      emissive: 0x2a0f16,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    });

    // Stoffbahn als Zylindersegment um den Torso (Theta: 0 = vorn, 90 = rechts).
    function fabricBand(radiusTop, radiusBottom, height, y, thetaStartDeg, thetaLengthDeg, material) {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(
          radiusTop,
          radiusBottom,
          height,
          24,
          1,
          true,
          (thetaStartDeg * Math.PI) / 180,
          (thetaLengthDeg * Math.PI) / 180,
        ),
        material,
      );
      mesh.position.y = y;
      kutte.add(mesh);
      return mesh;
    }

    // Ruecken und Seiten (Seiten enden unter den Schultern = Armausschnitt),
    // vorn zwei Bahnen, die bis ueber die Schultern reichen und oben schmaler
    // werden (fallender Stoff), mit offener Mitte fuer das Brustdisplay.
    fabricBand(0.5, 0.6, 0.88, 0.86, 110, 140, fabricMaterial);
    fabricBand(0.52, 0.6, 0.46, 0.65, 70, 40, fabricMaterial);
    fabricBand(0.52, 0.6, 0.46, 0.65, 250, 40, fabricMaterial);
    fabricBand(0.48, 0.58, 0.77, 0.835, 32, 38, fabricMaterial);
    fabricBand(0.48, 0.58, 0.77, 0.835, 290, 38, fabricMaterial);
    // Metallpaspeln: Saumring und Kragen, vertikal versetzt zu den Bahnen.
    fabricBand(0.585, 0.585, 0.04, 0.425, 32, 38, brassDarkMaterial);
    fabricBand(0.585, 0.585, 0.04, 0.425, 290, 38, brassDarkMaterial);
    fabricBand(0.605, 0.605, 0.04, 0.395, 110, 140, brassDarkMaterial);
    fabricBand(0.51, 0.51, 0.04, 1.325, 110, 140, brassDarkMaterial);

    for (const side of [-1, 1]) {
      // Schultertraeger: Stoffsteg, der vorn ueber die Schulter in den Ruecken
      // laeuft — die Kutte geht ueber die Schultern.
      kutte.add(box(0.12, 0.07, 0.62, fabricMaterial, side * 0.34, 1.255, 0.02));
      // Metall ueber den Schultern: gebuesstete Kappe mit Goldrand und Niete.
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), steelMaterial);
      cap.scale.y = 0.8;
      cap.position.set(side * 0.47, 1.06, 0);
      kutte.add(cap);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 8, 24), goldMaterial);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(side * 0.47, 1.06, 0);
      kutte.add(rim);
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), chromeMaterial);
      rivet.position.set(side * 0.47, 1.196, 0);
      kutte.add(rivet);
      // Metallschnalle vorn am Traeger.
      kutte.add(box(0.08, 0.05, 0.06, goldMaterial, side * 0.34, 1.255, 0.3));
    }

    // Patch-Icons in Originalform: die schildfoermigen Kuttenpatch-Bilder als
    // kleine Icons auf den vorderen Stoffbahnen (keine bunten Punkte mehr).
    const PATCH_ICON_FALLBACK = Object.freeze([
      { id: "prime-mate", name: "Prime-Mate", image: "prime-mate-kuttenpatch.png" },
      { id: "astro", name: "Astro", image: "astro-kuttenpatch.png" },
      { id: "chaos-cruiser", name: "Chaos Cruiser", image: "chaos-cruiser-kuttenpatch.png" },
      { id: "rat-aim", name: "Rat-Aim", image: "rat-aim-kuttenpatch.png" },
      { id: "schweinerei", name: "Motoradschweine", image: "motoradschweine-kuttenpatch.png" },
      { id: "shakespeare", name: "Shakespeare Monkey", image: "shakespeare-kuttenpatch.png" },
      { id: "nagelbrett", name: "Nagelbrett", image: "nagelbrett-kuttenpatch.png" },
    ]);

    function patchIconDefs() {
      const scope = typeof globalThis !== "undefined" ? globalThis : null;
      const list = scope && scope.Patches && Array.isArray(scope.Patches.PATCHES) ? scope.Patches.PATCHES : null;
      const source = list && list.length ? list : PATCH_ICON_FALLBACK;
      return source.map((patch) => ({ id: patch.id, name: patch.name || patch.id, image: patch.image }));
    }

    function patchAssetUrl(file) {
      // Cache-Version wie bei den statischen Assets uebernehmen (?v= am Script-Tag).
      const script = document.querySelector('script[src^="slotmachine-3d.js"]');
      const src = script && typeof script.getAttribute === "function" ? script.getAttribute("src") : "";
      const match = src ? src.match(/\?v=([\w-]+)/) : null;
      return `${file}${match ? `?v=${match[1]}` : ""}`;
    }

    const patchIcons = [];
    const patchIconLoader = new THREE.TextureLoader();
    function addPatchIcon(def, thetaDeg, y, iconHeight) {
      const theta = (thetaDeg * Math.PI) / 180;
      // Radius folgt der Bahnkontur (oben schmaler) plus 0.03 Abstand.
      const radius = 0.48 + ((1.22 - y) / 0.77) * 0.1 + 0.03;
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.0,
        transparent: true,
        alphaTest: 0.3,
        side: THREE.DoubleSide,
        emissive: 0xffffff,
        emissiveIntensity: 0.35,
      });
      const pivot = new THREE.Group();
      pivot.rotation.y = theta;
      pivot.position.y = y;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      mesh.position.set(0, 0, radius);
      mesh.rotation.x = -0.13; // Neigung der Bahn (oben schmaler) ausgleichen
      mesh.scale.set(iconHeight, iconHeight, 1);
      mesh.visible = false; // erst sichtbar, wenn die Textur geladen ist
      pivot.add(mesh);
      kutte.add(pivot);
      patchIcons.push(mesh);
      const show = (texture) => {
        texture.anisotropy = 4;
        material.map = texture;
        material.emissiveMap = texture;
        material.needsUpdate = true;
        const image = texture.image;
        if (image && image.width && image.height) {
          mesh.scale.set(iconHeight * (image.width / image.height), iconHeight, 1);
        }
        mesh.visible = true;
      };
      patchIconLoader.load(patchAssetUrl(def.image), show, undefined, () => {
        // Fallback ohne Bilddatei: goldener Button mit Initiale.
        show(makeTextTexture((context, w, h) => {
          context.clearRect(0, 0, w, h);
          context.fillStyle = "#f6c85f";
          context.font = "bold 40px sans-serif";
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.fillText((def.name || "?").charAt(0), w / 2, h / 2 + 2);
        }, 64, 64));
      });
    }

    // Vier Icons vorn rechts (2x2), drei vorn links — alle sieben Patches.
    const iconLayout = [
      [41, 1.0], [61, 1.0], [41, 0.75], [61, 0.75],
      [300, 1.0], [318, 1.0], [309, 0.75],
    ];
    patchIconDefs().slice(0, iconLayout.length).forEach((def, index) => {
      addPatchIcon(def, iconLayout[index][0], iconLayout[index][1], 0.14);
    });

    kutte.visible = false;
    bot.add(kutte);

    // --- Münzen -----------------------------------------------------------------
    const coins = [];
    const coinGeometry = new THREE.CylinderGeometry(0.07, 0.07, 0.025, 12);
    const coinMaterial = new THREE.MeshStandardMaterial({ color: 0xf6c85f, metalness: 0.8, roughness: 0.3, emissive: 0x3a2c10, emissiveIntensity: 0.5 });

    function burstCoins(count) {
      for (let index = 0; index < count; index += 1) {
        const coin = new THREE.Mesh(coinGeometry, coinMaterial);
        coin.position.set((Math.random() - 0.5) * 1.6, 0.5, 1.0);
        coin.rotation.x = Math.PI / 2;
        scene.add(coin);
        coins.push({
          mesh: coin,
          velocity: new THREE.Vector3((Math.random() - 0.5) * 3, 3 + Math.random() * 3, 1 + Math.random() * 2),
          spin: (Math.random() - 0.5) * 12,
          life: 2.2 + Math.random(),
        });
      }
    }

    // --- Zustand & Animation ----------------------------------------------------
    let latestSnapshot = null;
    let latestBot = null;
    let jackpotUntil = 0;
    let coinBurstAt = null;
    let elapsed = 0;
    let previousFrameAt = null;
    let disposed = false;

    function applyState() {
      if (latestSnapshot) {
        kutte.visible = Boolean(latestSnapshot.slotBot);
        const active = latestSnapshot.phase === "active";
        drums.forEach((drum, index) => {
          const current = active && index === latestSnapshot.roundIndex;
          drum.bar.material.opacity = current ? 0.95 : 0.15;
        });
        if (latestSnapshot.jackpot && latestSnapshot.phase === "active") {
          jackpotUntil = Math.max(jackpotUntil, elapsed + 4);
        }
      }
      if (latestBot) {
        const glow = latestBot.owned ? (latestBot.active ? 0xc5f277 : 0xf6c85f) : 0x6b7f74;
        eyeMaterial.color.setHex(glow);
        chestGlowMaterial.color.setHex(glow);
        thrusterMaterial.color.setHex(latestBot.owned && latestBot.active ? 0x8affc1 : 0x5a8a6a);
      }
    }

    function setState(snapshot, botInfo) {
      latestSnapshot = snapshot || latestSnapshot;
      latestBot = botInfo || latestBot;
      applyState();
    }

    // Dreh-Animation: Hebel ziehen, Trommeln beschleunigen und gestaffelt
    // auf den Ergebnis-Flaechen abbremsen.
    function spin(results, jackpot) {
      const now = elapsed;
      leverAnim = { t0: now, pulled: false };
      const faceTargets = (results || []).map(faceIndexForResult);
      drums.forEach((drum, index) => {
        const target = faceTargets[index] !== undefined ? faceTargets[index] : 0;
        const targetAngle = (target / FACE_COUNT) * FULL_TURN;
        const current = drum.rotation % FULL_TURN;
        let delta = targetAngle - current;
        while (delta < 0) {
          delta += FULL_TURN;
        }
        const turns = 3 + index; // jede Trommel dreht sich mehr Runden
        drum.anim = {
          t0: now + SPIN_LEAD_IN + index * DRUM_STAGGER,
          duration: DRUM_SPIN_TIME,
          from: drum.rotation,
          delta: delta + turns * FULL_TURN,
        };
      });
      if (jackpot) {
        jackpotUntil = now + DRUM_SPIN_TIME + 2 * DRUM_STAGGER + 4;
        coinBurstAt = now + SPIN_LEAD_IN + DRUM_SPIN_TIME + 2 * DRUM_STAGGER;
      }
    }

    function updateAnimations(delta) {
      // Hebel
      if (leverAnim) {
        const t = elapsed - leverAnim.t0;
        if (t < LEVER_PULL_TIME) {
          lever.rotation.x = LEVER_REST + (LEVER_PULLED - LEVER_REST) * easeInOutSine(t / LEVER_PULL_TIME);
        } else if (t < LEVER_PULL_TIME + 0.15) {
          lever.rotation.x = LEVER_PULLED;
          leverAnim.pulled = true;
        } else if (t < LEVER_PULL_TIME + 0.15 + LEVER_RELEASE_TIME) {
          const p = (t - LEVER_PULL_TIME - 0.15) / LEVER_RELEASE_TIME;
          lever.rotation.x = LEVER_PULLED + (LEVER_REST - LEVER_PULLED) * easeInOutSine(p);
        } else {
          lever.rotation.x = LEVER_REST;
          leverAnim = null;
        }
      }
      // Trommeln
      for (const drum of drums) {
        if (!drum.anim) {
          continue;
        }
        const t = (elapsed - drum.anim.t0) / drum.anim.duration;
        if (t <= 0) {
          continue;
        }
        if (t >= 1) {
          drum.rotation = drum.anim.from + drum.anim.delta;
          drum.anim = null;
        } else {
          drum.rotation = drum.anim.from + drum.anim.delta * easeOutQuart(t);
        }
        drum.group.rotation.x = drum.rotation;
      }
      // Münzregen
      if (coinBurstAt !== null && elapsed >= coinBurstAt) {
        coinBurstAt = null;
        burstCoins(36);
      }
      for (let index = coins.length - 1; index >= 0; index -= 1) {
        const coin = coins[index];
        coin.life -= delta;
        coin.velocity.y -= 9.8 * delta;
        coin.mesh.position.addScaledVector(coin.velocity, delta);
        coin.mesh.rotation.z += coin.spin * delta;
        if (coin.mesh.position.y < 0.22) {
          coin.mesh.position.y = 0.22;
          coin.velocity.y = Math.abs(coin.velocity.y) * 0.35;
          coin.velocity.x *= 0.6;
          coin.velocity.z *= 0.6;
        }
        if (coin.life <= 0) {
          scene.remove(coin.mesh);
          coins.splice(index, 1);
        }
      }
      // Jackpot-Lichter
      const jackpotActive = elapsed < jackpotUntil;
      jackpotLights.forEach((light, index) => {
        light.material.opacity = jackpotActive
          ? 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 8 + index * 0.8))
          : 0.25;
      });
      // Bot-Idle: schwebt ueber dem Thruster, schaut sich um, Spitze blinkt.
      bot.position.y = BOT_BASE_Y + Math.sin(elapsed * 2) * 0.05;
      bot.rotation.y = 0.32 + Math.sin(elapsed * 0.6) * 0.08;
      thrusterMaterial.opacity = 0.2 + 0.12 * Math.abs(Math.sin(elapsed * 5));
      antennaTip.material.color.setHex(Math.sin(elapsed * 3) > 0 ? 0xf6c85f : 0x8a6d3a);
      // Kamera-Schwenk
      camera.position.x = VIEW_X + Math.sin(elapsed * 0.3) * 0.12;
      camera.lookAt(VIEW_X, VIEW_Y, 0);
    }

    function syncSize() {
      const width = container.clientWidth || 640;
      const height = container.clientHeight || 340;
      const canvas = renderer.domElement;
      if (canvas.width !== width || canvas.height !== height) {
        renderer.setSize(width, height, false);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
        // Fit auf die ganze Huellkurve inkl. Pull-Schwenk: Bot links (hinter
        // der Machine), Maschinenfront und Hebelknauf rechts muessen bei jeder
        // Buehnenbreite ins Bild passen — auch wenn der Knauf beim Ziehen auf
        // z ca. 1.48 zum Betrachter hin schwenkt und dort am weitesten nach
        // aussen projiziert.
        const halfFovTan = Math.tan((42 * Math.PI) / 360);
        const fitZ = Math.max(
          6.5,
          2.65 / (halfFovTan * camera.aspect) + 0.3,
          1.61 / (halfFovTan * camera.aspect) + 0.84,
          3.25 / (halfFovTan * camera.aspect) - 0.5,
          // Weit links stehender Bot (linke Kante x = -5.25, Tiefe z = -1.3,
          // Blickachse x = -0.4) inkl. Kamera-Sway.
          4.95 / (halfFovTan * camera.aspect) - 1.3,
          // Hebelknauf rechts (x = 2.65) im schlimmsten Pull-Moment (Schwenk
          // durch 90 Grad: Tiefe z ca. 1.48) inkl. Kamera-Sway.
          3.2 / (halfFovTan * camera.aspect) + 1.6,
        );
        camera.position.z = fitZ;
      }
    }

    function frame(frameAt) {
      if (disposed) {
        return;
      }
      requestAnimationFrame(frame);
      const delta = previousFrameAt === null ? 0.016 : Math.min(0.1, (frameAt - previousFrameAt) / 1000);
      previousFrameAt = frameAt;
      elapsed += delta;
      if (container.offsetWidth === 0) {
        return;
      }
      syncSize();
      updateAnimations(delta);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);

    function dispose() {
      disposed = true;
      renderer.domElement.removeEventListener("pointermove", onLeverPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onLeverPointerDown);
      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    }

    function debug() {
      return {
        drums: drums.length,
        coins: coins.length,
        leverPulled: Boolean(leverAnim),
        leverHover,
        jackpotActive: elapsed < jackpotUntil,
        kutteVisible: kutte.visible,
        patchIcons: patchIcons.length,
        spinning: drums.some((drum) => drum.anim),
      };
    }

    // Bildschirmposition des Muenzfachs (Kabel-Ankerpunkt) in CSS-Pixeln
    // der Buehne — folgt Kamera-Dolly und Schwenk automatisch.
    function anchorScreen() {
      const canvas = renderer.domElement;
      const rect = typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : null;
      if (!rect || !rect.width || !rect.height) {
        return null;
      }
      const v = new THREE.Vector3(0, 0.32, 1.2);
      // Anker haftet am Muenzfach: Maschinen-Rotation mitnehmen.
      machine.updateWorldMatrix(true, false);
      machine.localToWorld(v);
      v.project(camera);
      return {
        x: (v.x * 0.5 + 0.5) * rect.width,
        y: (-v.y * 0.5 + 0.5) * rect.height,
      };
    }

    return { enabled: true, spin, setState, dispose, debug, anchorScreen };
  }

  return { createSlot3D, faceIndexForResult, easeOutQuart, DRUM_FACES };
});
