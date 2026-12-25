(function attachRace3D(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.Race3D = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRace3DModule() {
  "use strict";

  // 3D-Oedlandarena fuer die Motorradschweine (three.js): NASCAR-Oval mit
  // Bankung, gestrichelten Fahrstreifen, Schachbrett-Startlinie, rosten
  // Wällen mit Warnstreifen, Tribünen mit Menge, Flutlicht und einer
  // Doomsday-Funkmast im Infield. Die Rennscheine sind Hybrid-Wesen:
  // vorn Schwein, hinten Maschine mit Motor und Reifen, dazwischen Sattel
  // und Reiter — alles in einem Modell, Team-Farbe an Reifen, Sattel und
  // Reiter. Galopp, Staub, Duell-Funken und Konfetti bei der
  // Siegerehrung machen das Rennen aktionreich. Ein eigener rAF-Loop
  // interpoliert zwischen den Snapshots (app.js liefert alle ~80 ms).
  // Ohne THREE oder WebGL wird ein No-op-Stub geliefert. Reine Geometrie-
  // Hilfsfunktionen sind separat exportiert und ohne WebGL testbar.

  const FULL_TURN = Math.PI * 2;
  const SCALE = 0.06; // 2D-viewBox-Einheiten -> Welt-Einheiten
  const LERP_RATE = 12; // Annäherung der Wagen an die Zielposition
  const SPARK_LIFE = 0.7; // Sekunden Duell-Funken
  const SPARK_COUNT = 30;
  const DUST_COUNT = 90;
  const SMOKE_COUNT = 150;
  const FIRE_COUNT = 70;
  const DUST_LIFE = 0.9;
  const CONFETTI_COUNT = 160;
  const BANK_HEIGHT = 1.15; // Hoehe der Aussenkante (Banking)
  const TRACK_MARGIN = 0.9; // Asphalt ragt ueber die aeussersten Spuren hinaus
  const BOARD_REFRESH_HZ = 4;
  const CONNECTION_LOST_REFRESH_HZ = 8;
  const CONNECTION_LOST_FIRST_SECONDS = 90;
  const CONNECTION_LOST_INTERVAL_SECONDS = 150;
  const CONNECTION_LOST_DURATION_SECONDS = 2.5;

  function connectionLostAt(time) {
    const value = Number(time);
    if (!Number.isFinite(value) || value < CONNECTION_LOST_FIRST_SECONDS) {
      return false;
    }
    const phase = (value - CONNECTION_LOST_FIRST_SECONDS) % CONNECTION_LOST_INTERVAL_SECONDS;
    return phase < CONNECTION_LOST_DURATION_SECONDS;
  }

  // Wie frueher: Spur-Radien in Welt-Einheiten (X/Z-Ebene).
  // Langgezogenes 400m-Oval (lange Geraden, enge Kurven): rx deutlich
  // groesser als rz, damit die Arena wie eine Olympia-Bahn wirkt.
  function laneRadii3D(lane) {
    return {
      rx: (270 + (lane - 1) * 30) * SCALE,
      rz: (100 + (lane - 1) * 19) * SCALE,
    };
  }

  // Position auf der ovalen Spur: progress ist der Winkel.
  function ovalPoint(lane, angle) {
    const { rx, rz } = laneRadii3D(lane);
    return {
      x: Math.cos(angle) * rx,
      z: Math.sin(angle) * rz,
    };
  }

  // Blickrichtung entlang der Fahrtrichtung (Tangente der Ellipse).
  function tangentYaw(lane, angle) {
    const { rx, rz } = laneRadii3D(lane);
    const vx = -Math.sin(angle) * rx;
    const vz = Math.cos(angle) * rz;
    return Math.atan2(-vz, vx);
  }

  // Hoehe der Fahrbahn durch das Banking an einer Spur (0..BANK_HEIGHT).
  function trackBankY(lane) {
    return BANK_HEIGHT * ((lane - 0.5) / 6);
  }

  // Deterministischer PRNG (Mulberry32).
  function makeRandom(seed) {
    let state = seed | 0;
    return function random() {
      state = (state + 0x6d2b79f5) | 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clampMod(value) {
    const level = Math.round(Number(value) || 0);
    return Math.min(3, Math.max(0, level));
  }

  function createStadium(options) {
    const { container } = options || {};
    const stub = {
      enabled: false,
      render() {},
      dispose() {},
      toggle() {},
      mountPreview() { return false; },
      updatePreview() {},
      unmountPreview() {},
    };

    if (typeof THREE === "undefined" || !container) {
      return stub;
    }

    let renderer = null;
    try {
      const canvas = document.createElement("canvas");
      canvas.className = "race-3d-canvas";
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      renderer.setClearColor(0x0a0705, 1);
      container.appendChild(canvas);
    } catch (error) {
      return stub;
    }

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0a0705, 70, 170);
    const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 400);
    const CAMERA_HOME = new THREE.Vector3(0, 22, 40);
    camera.position.copy(CAMERA_HOME);
    camera.lookAt(0, 0, -1);
    // Start/Ziel vorn mittig: Die Renn-Logik zaehlt progress ab Winkel 0,
    // die 3D-Ansicht dreht alles um START_ANGLE, damit die Ziellinie auf der
    // +Z-Seite liegt (direkt vor der Kamera, horizontal zentriert).
    const START_ANGLE = Math.PI / 2;

    // Zoom wie bei Astro: Scrollrad holt die Kamera heran oder schiebt sie weg.
    let zoom = 1;
    const ZOOM_MIN = 0.42;
    const ZOOM_MAX = 2.6;
    function onWheel(event) {
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * Math.exp(delta * 0.0012)));
    }
    container.addEventListener("wheel", onWheel, { passive: false });

    scene.add(new THREE.AmbientLight(0xbfd8cc, 0.55));
    scene.add(new THREE.HemisphereLight(0xcfe8da, 0x2a1f14, 0.5));
    const moonLight = new THREE.DirectionalLight(0xdfeee6, 0.75);
    moonLight.position.set(-30, 60, 20);
    scene.add(moonLight);

    const random = makeRandom(0x5eed);

    const inner = laneRadii3D(1);
    const outer = laneRadii3D(6);
    const trackInnerRx = inner.rx - TRACK_MARGIN;
    const trackInnerRz = inner.rz - TRACK_MARGIN;
    const trackOuterRx = outer.rx + TRACK_MARGIN;
    const trackOuterRz = outer.rz + TRACK_MARGIN;
    const LANE_STEP_RX = 30 * SCALE;
    const LANE_STEP_RZ = 19 * SCALE;

    // --- Boden (Oedland) ---------------------------------------------------
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: 0x14100a, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.06;
    scene.add(ground);

    // --- Asphaltbahn mit Banking -------------------------------------------
    function makeAsphaltTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext("2d");
      context.fillStyle = "#2b2d2c";
      context.fillRect(0, 0, 256, 256);
      for (let index = 0; index < 2600; index += 1) {
        const shade = 30 + Math.floor(random() * 40);
        context.fillStyle = `rgb(${shade},${shade + 2},${shade})`;
        context.fillRect(random() * 256, random() * 256, 1.6, 1.6);
      }
      // Fahrspur-Abnutzung: dunklere Bahnen.
      context.fillStyle = "rgba(10,10,10,0.25)";
      for (const laneY of [40, 96, 152, 208]) {
        context.fillRect(0, laneY, 256, 18);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(8, 1);
      texture.anisotropy = 4;
      return texture;
    }

    function buildTrackGeometry() {
      const SEGMENTS = 160;
      const positions = [];
      const uvs = [];
      const indices = [];
      for (let step = 0; step <= SEGMENTS; step += 1) {
        const angle = (step / SEGMENTS) * FULL_TURN;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        // Innenkante (flach) und Aussenkante (angehoben durch Banking).
        positions.push(cos * trackInnerRx, 0.02, sin * trackInnerRz);
        uvs.push(step / SEGMENTS, 0);
        positions.push(cos * trackOuterRx, BANK_HEIGHT, sin * trackOuterRz);
        uvs.push(step / SEGMENTS, 1);
      }
      for (let step = 0; step < SEGMENTS; step += 1) {
        const a = step * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return geometry;
    }

    const asphalt = new THREE.Mesh(
      buildTrackGeometry(),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: makeAsphaltTexture(),
        roughness: 0.95,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
    );
    scene.add(asphalt);

    // Infield: sandiges Oedland.
    const infieldShape = new THREE.Shape();
    infieldShape.absellipse(0, 0, trackInnerRx, trackInnerRz, 0, FULL_TURN, false, 0);
    const infield = new THREE.Mesh(
      new THREE.ShapeGeometry(infieldShape, 96),
      new THREE.MeshStandardMaterial({ color: 0x6b5a3c, roughness: 1 }),
    );
    infield.rotation.x = -Math.PI / 2;
    infield.position.y = 0.01;
    scene.add(infield);

    // --- Fahrstreifen: gestrichelt weiss, innen gelb, aussen weiss ----------
    const laneLineMaterials = [];
    function boundaryRadii(boundary) {
      // boundary 0..6: 0 = Innenkante, 6 = Aussenkante.
      return {
        rx: trackInnerRx + boundary * LANE_STEP_RX,
        rz: trackInnerRz + boundary * LANE_STEP_RZ,
        y: BANK_HEIGHT * (boundary / 6) + 0.035,
      };
    }
    for (let boundary = 0; boundary <= 6; boundary += 1) {
      const { rx, rz, y } = boundaryRadii(boundary);
      const points = [];
      for (let step = 0; step <= 160; step += 1) {
        const angle = (step / 160) * FULL_TURN;
        points.push(new THREE.Vector3(Math.cos(angle) * rx, y, Math.sin(angle) * rz));
      }
      const isEdge = boundary === 0 || boundary === 6;
      const material = isEdge
        ? new THREE.LineBasicMaterial({
            color: boundary === 0 ? 0xffcc33 : 0xf0f0e8,
            transparent: true,
            opacity: 0.9,
          })
        : new THREE.LineDashedMaterial({
            color: 0xd8d8d0,
            dashSize: 0.4,
            gapSize: 0.3,
            transparent: true,
            opacity: 0.75,
          });
      laneLineMaterials.push(material);
      const lineMesh = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
      if (!isEdge) {
        lineMesh.computeLineDistances();
      }
      scene.add(lineMesh);
    }

    // --- Start/Ziel: breites Schachbrett-Band vorn mittig -------------------
    // Liegt bei START_ANGLE (PI/2 = +Z-Seite, direkt vor der Kamera) und ist
    // als dreireihiges Band ueber die ganze Bahnbreite gezogen. Die Kacheln
    // werden pro Spalte exakt auf Spalten- bzw. Reihenabstand bemessen, damit
    // das Band lueckenlos liegt.
    const checkerGroup = new THREE.Group();
    const checkerCols = 12;
    const checkerRows = 3;
    const CHECKER_ROW_STEP = 0.03; // Winkelabstand der Reihen entlang der Bahn
    const colStepRx = (trackOuterRx - trackInnerRx) / (checkerCols - 1);
    const colStepRz = (trackOuterRz - trackInnerRz) / (checkerCols - 1);
    // Spaltenabstand in radialer Richtung am Ziellinien-Winkel.
    const colSpacing = Math.cos(START_ANGLE) ** 2 * colStepRx + Math.sin(START_ANGLE) ** 2 * colStepRz;
    for (let col = 0; col < checkerCols; col += 1) {
      const t = col / (checkerCols - 1);
      const rx = trackInnerRx + (trackOuterRx - trackInnerRx) * t;
      const rz = trackInnerRz + (trackOuterRz - trackInnerRz) * t;
      const y = BANK_HEIGHT * t + 0.045;
      // Reihenabstand entlang der Bahn haengt am Oval vom rx der Spalte ab.
      const rowDepth = CHECKER_ROW_STEP * rx;
      for (let row = 0; row < checkerRows; row += 1) {
        const angle = START_ANGLE + (row - (checkerRows - 1) / 2) * CHECKER_ROW_STEP;
        const square = new THREE.Mesh(
          new THREE.PlaneGeometry(colSpacing, rowDepth),
          new THREE.MeshBasicMaterial({ color: (row + col) % 2 === 0 ? 0xf0f0e8 : 0x101510 }),
        );
        square.rotation.x = -Math.PI / 2;
        square.rotation.z = -angle;
        square.position.set(Math.cos(angle) * rx, y, Math.sin(angle) * rz);
        checkerGroup.add(square);
      }
    }
    scene.add(checkerGroup);

    // --- Wälle: rostig mit Warnstreifen --------------------------------------
    function buildWall(rx, rz, baseY, height, color, stripeColor) {
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, height, 96, 1, true),
        new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.35, side: THREE.DoubleSide }),
      );
      wall.scale.set(rx, 1, rz);
      wall.position.y = baseY + height / 2;
      scene.add(wall);
      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(1.005, 1.005, 0.14, 96, 1, true),
        new THREE.MeshStandardMaterial({
          color: stripeColor,
          emissive: stripeColor,
          emissiveIntensity: 1.1,
          side: THREE.DoubleSide,
        }),
      );
      stripe.scale.set(rx, 1, rz);
      stripe.position.y = baseY + height - 0.1;
      scene.add(stripe);
    }
    buildWall(trackOuterRx + 0.55, trackOuterRz + 0.55, BANK_HEIGHT - 0.1, 0.95, 0x5a4632, 0xff7a1a);
    buildWall(trackInnerRx - 0.45, trackInnerRz - 0.45, 0, 0.6, 0x3a3f3c, 0xffcc33);

    // --- Infield-Deko: Schutt und Doomsday-Funkmast ---------------------------
    const rubbleMaterial = new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 1 });
    for (let index = 0; index < 36; index += 1) {
      const angle = random() * FULL_TURN;
      const radius = Math.sqrt(random()) * 0.82;
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.12 + random() * 0.3, 0),
        rubbleMaterial,
      );
      rock.position.set(
        Math.cos(angle) * trackInnerRx * radius,
        0.08,
        Math.sin(angle) * trackInnerRz * radius,
      );
      rock.rotation.set(random() * 3, random() * 3, random() * 3);
      scene.add(rock);
    }

    const mastGroup = new THREE.Group();
    const mastMaterial = new THREE.MeshStandardMaterial({ color: 0x4a4f4a, roughness: 0.7, metalness: 0.5 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.16, 6.5, 8), mastMaterial);
    mast.position.y = 3.25;
    mastGroup.add(mast);
    for (let bar = 0; bar < 3; bar += 1) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1.6 - bar * 0.4, 0.06, 0.06), mastMaterial);
      cross.position.y = 4.4 + bar * 0.8;
      mastGroup.add(cross);
    }
    const mastLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 2 }),
    );
    mastLight.position.y = 6.6;
    mastGroup.add(mastLight);
    for (let wire = 0; wire < 3; wire += 1) {
      // Abspannungen zeigen nach vorn und seitlich, damit sie im Infield bleiben
      // und das Siegerehrungs-Podest in der Mitte frei bleibt.
      const angle = Math.PI / 2 + (wire / 3) * FULL_TURN;
      const wireGeometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 6.2, 0),
        new THREE.Vector3(Math.cos(angle) * 2.0, 0.05, Math.sin(angle) * 2.0),
      ]);
      mastGroup.add(new THREE.Line(wireGeometry, new THREE.LineBasicMaterial({ color: 0x2a2a26 })));
    }
    mastGroup.position.set(12, 0, -2.5);
    scene.add(mastGroup);

    // --- Tribünen mit Zuschauern ----------------------------------------------
    // Bewusst wenige, dafuer grosse Zuschauerfiguren (instanziiert) statt
    // Punkte-Schwarm: Koerpergroesse ~1,5 Welt-Einheiten, damit das Publikum
    // im Verhaeltnis zu Schwein und Fahrer steht. Wippt sanft im Takt und
    // springt waehrend der Siegerehrung.
    const standTiers = 4;
    const CROWD_PER_TIER = 56;
    const spectators = [];
    const crowdBodyColors = [0x6b5a3c, 0x4a4238, 0x5d4326, 0x3a3f3c, 0x6e3b2a, 0x2f3b4a, 0x7a6a4a, 0x53354a];
    const crowdSkinColors = [0xd9b38c, 0xb98d5f, 0x8a5f3c, 0xe0b98f, 0x6f4a2f];
    const crowdHatColors = [0x1f1a14, 0x3a2a1a, 0x5a1f1f, 0x1f2f3f, 0x4a4a4a, 0x6b5a3c];
    const crowdHairColors = [0x2a1c12, 0x4a3520, 0x6b5a3c, 0x9a9a9a];
    const crowdLegColors = [0x241d16, 0x1c1712, 0x2e2620];
    for (let tier = 0; tier < standTiers; tier += 1) {
      const rx = trackOuterRx + 2.6 + tier * 2.1;
      const rz = trackOuterRz + 2.6 + tier * 2.1;
      const height = 1.1 + tier * 0.9;
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, height, 72, 1, true),
        new THREE.MeshStandardMaterial({
          color: tier % 2 === 0 ? 0x241c14 : 0x1c150f,
          roughness: 0.9,
          emissive: 0x120d08,
          emissiveIntensity: 0.8,
          side: THREE.DoubleSide,
        }),
      );
      stand.scale.set(rx, 1, rz);
      stand.position.y = height / 2;
      scene.add(stand);
      // Zuschauer in Gruppen und einzeln: Cluster stehen eng, Einzelne haben Abstand.
      let index = 0;
      while (index < CROWD_PER_TIER) {
        const clusterSize = random() < 0.55 ? 3 + Math.floor(random() * 4) : 1;
        const centerAngle = random() * FULL_TURN;
        for (let member = 0; member < clusterSize && index < CROWD_PER_TIER; member += 1) {
          const angle = centerAngle + (member - (clusterSize - 1) / 2) * 0.024 + (random() - 0.5) * 0.008;
          const radiusJitter = 0.94 + random() * 0.08;
          const px = Math.cos(angle) * rx * radiusJitter;
          const pz = Math.sin(angle) * rz * radiusJitter;
          const hasHat = random() < 0.38;
          spectators.push({
            x: px,
            z: pz,
            baseY: height,
            yaw: Math.atan2(-px, -pz), // schaut zur Arenamitte
            phase: random() * FULL_TURN,
            cheer: random() < 0.5,
            bodyColor: crowdBodyColors[Math.floor(random() * crowdBodyColors.length)],
            skinColor: crowdSkinColors[Math.floor(random() * crowdSkinColors.length)],
            hat: hasHat ? Math.floor(random() * 3) : -1,
            hatColor: crowdHatColors[Math.floor(random() * crowdHatColors.length)],
            hair: hasHat ? -1 : (random() < 0.7 ? Math.floor(random() * crowdHairColors.length) : -1),
            smoker: random() < 0.09,
          });
          index += 1;
        }
      }
    }

    const crowdBodyGeometry = new THREE.BoxGeometry(0.5, 1.15, 0.36);
    const crowdHeadGeometry = new THREE.SphereGeometry(0.2, 8, 6);
    const crowdArmGeometry = new THREE.BoxGeometry(0.14, 0.6, 0.14);
    const crowdBodyMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const crowdHeadMaterial = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const crowdArmMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const cheerCount = spectators.filter((spectator) => spectator.cheer).length;
    const hatCounts = [0, 0, 0];
    let hairCount = 0;
    let smokerCount = 0;
    spectators.forEach((spectator) => {
      if (spectator.hat >= 0) {
        hatCounts[spectator.hat] += 1;
      }
      if (spectator.hair >= 0) {
        hairCount += 1;
      }
      if (spectator.smoker) {
        smokerCount += 1;
      }
    });
    const crowdBodyMesh = new THREE.InstancedMesh(crowdBodyGeometry, crowdBodyMaterial, spectators.length);
    const crowdHeadMesh = new THREE.InstancedMesh(crowdHeadGeometry, crowdHeadMaterial, spectators.length);
    const crowdArmMesh = new THREE.InstancedMesh(crowdArmGeometry, crowdArmMaterial, cheerCount * 2);
    const crowdLegMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.42, 0.5, 0.3),
      new THREE.MeshStandardMaterial({ roughness: 0.95 }),
      spectators.length,
    );
    const crowdHairMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.21, 8, 6),
      new THREE.MeshStandardMaterial({ roughness: 1 }),
      Math.max(hairCount, 1),
    );
    const capCrownMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.21, 0.23, 0.12, 10),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      Math.max(hatCounts[0], 1),
    );
    const capBrimMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.3, 0.035, 0.2),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      Math.max(hatCounts[0], 1),
    );
    const topCrownMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.17, 0.36, 10),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      Math.max(hatCounts[1], 1),
    );
    const topBrimMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.03, 12),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      Math.max(hatCounts[1], 1),
    );
    const helmetMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.24, 10, 8, 0, FULL_TURN, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.3 }),
      Math.max(hatCounts[2], 1),
    );
    const cigaretteMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.14, 5),
      new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.8 }),
      Math.max(smokerCount, 1),
    );
    const emberMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.02, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff6a2a }),
      Math.max(smokerCount, 1),
    );
    const crowdMeshes = [
      crowdBodyMesh, crowdHeadMesh, crowdArmMesh, crowdLegMesh, crowdHairMesh,
      capCrownMesh, capBrimMesh, topCrownMesh, topBrimMesh, helmetMesh,
      cigaretteMesh, emberMesh,
    ];
    for (const mesh of crowdMeshes) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    // Unbenutzte Instanz-Slots unsichtbar parken.
    {
      const hideDummy = new THREE.Object3D();
      hideDummy.position.set(0, -999, 0);
      hideDummy.updateMatrix();
      for (const mesh of [crowdHairMesh, capCrownMesh, capBrimMesh, topCrownMesh, topBrimMesh, helmetMesh, cigaretteMesh, emberMesh]) {
        for (let slot = 0; slot < mesh.count; slot += 1) {
          mesh.setMatrixAt(slot, hideDummy.matrix);
        }
      }
    }
    const crowdColor = new THREE.Color();
    spectators.forEach((spectator, index) => {
      crowdBodyMesh.setColorAt(index, crowdColor.setHex(spectator.bodyColor));
      crowdHeadMesh.setColorAt(index, crowdColor.setHex(spectator.skinColor));
      crowdLegMesh.setColorAt(index, crowdColor.setHex(crowdLegColors[index % crowdLegColors.length]));
    });
    {
      let armIndex = 0;
      let hairIndex = 0;
      let capIndex = 0;
      let topIndex = 0;
      let helmetIndex = 0;
      spectators.forEach((spectator) => {
        if (spectator.cheer) {
          crowdArmMesh.setColorAt(armIndex, crowdColor.setHex(spectator.bodyColor));
          crowdArmMesh.setColorAt(armIndex + 1, crowdColor.setHex(spectator.bodyColor));
          armIndex += 2;
        }
        if (spectator.hair >= 0) {
          crowdHairMesh.setColorAt(hairIndex, crowdColor.setHex(crowdHairColors[spectator.hair]));
          hairIndex += 1;
        }
        if (spectator.hat === 0) {
          capCrownMesh.setColorAt(capIndex, crowdColor.setHex(spectator.hatColor));
          capBrimMesh.setColorAt(capIndex, crowdColor.setHex(spectator.hatColor));
          capIndex += 1;
        } else if (spectator.hat === 1) {
          topCrownMesh.setColorAt(topIndex, crowdColor.setHex(spectator.hatColor));
          topBrimMesh.setColorAt(topIndex, crowdColor.setHex(spectator.hatColor));
          topIndex += 1;
        } else if (spectator.hat === 2) {
          helmetMesh.setColorAt(helmetIndex, crowdColor.setHex(spectator.hatColor));
          helmetIndex += 1;
        }
      });
    }

    const crowdDummy = new THREE.Object3D();
    crowdDummy.rotation.order = "YXZ";
    let crowdSmokeReady = false;
    function updateCrowd(time, excited) {
      let armIndex = 0;
      let hairIndex = 0;
      let capIndex = 0;
      let topIndex = 0;
      let helmetIndex = 0;
      let cigIndex = 0;
      spectators.forEach((spectator, index) => {
        const bob = excited
          ? Math.abs(Math.sin(time * 9 + spectator.phase)) * 0.3
          : Math.sin(time * 2.2 + spectator.phase) * 0.05;
        const forwardX = Math.sin(spectator.yaw);
        const forwardZ = Math.cos(spectator.yaw);
        const rightX = Math.cos(spectator.yaw);
        const rightZ = -Math.sin(spectator.yaw);
        const headY = spectator.baseY + bob + 1.35;
        crowdDummy.rotation.set(0, spectator.yaw, 0);
        crowdDummy.position.set(spectator.x, spectator.baseY + bob + 0.575, spectator.z);
        crowdDummy.updateMatrix();
        crowdBodyMesh.setMatrixAt(index, crowdDummy.matrix);
        crowdDummy.position.set(spectator.x, headY, spectator.z);
        crowdDummy.updateMatrix();
        crowdHeadMesh.setMatrixAt(index, crowdDummy.matrix);
        // Beine.
        crowdDummy.position.set(spectator.x, spectator.baseY + bob + 0.25, spectator.z);
        crowdDummy.updateMatrix();
        crowdLegMesh.setMatrixAt(index, crowdDummy.matrix);
        // Haare (leicht nach hinten versetzt, flach gedrueckt).
        if (spectator.hair >= 0) {
          crowdDummy.position.set(spectator.x - forwardX * 0.05, headY + 0.07, spectator.z - forwardZ * 0.05);
          crowdDummy.scale.set(1.05, 0.55, 1.05);
          crowdDummy.updateMatrix();
          crowdHairMesh.setMatrixAt(hairIndex, crowdDummy.matrix);
          hairIndex += 1;
          crowdDummy.scale.set(1, 1, 1);
        }
        // Huete: 0 = Kappe, 1 = Zylinder, 2 = Helm.
        if (spectator.hat === 0) {
          crowdDummy.position.set(spectator.x, headY + 0.17, spectator.z);
          crowdDummy.updateMatrix();
          capCrownMesh.setMatrixAt(capIndex, crowdDummy.matrix);
          crowdDummy.position.set(spectator.x + forwardX * 0.17, headY + 0.12, spectator.z + forwardZ * 0.17);
          crowdDummy.updateMatrix();
          capBrimMesh.setMatrixAt(capIndex, crowdDummy.matrix);
          capIndex += 1;
        } else if (spectator.hat === 1) {
          crowdDummy.position.set(spectator.x, headY + 0.35, spectator.z);
          crowdDummy.updateMatrix();
          topCrownMesh.setMatrixAt(topIndex, crowdDummy.matrix);
          crowdDummy.position.set(spectator.x, headY + 0.15, spectator.z);
          crowdDummy.updateMatrix();
          topBrimMesh.setMatrixAt(topIndex, crowdDummy.matrix);
          topIndex += 1;
        } else if (spectator.hat === 2) {
          crowdDummy.position.set(spectator.x, headY + 0.03, spectator.z);
          crowdDummy.updateMatrix();
          helmetMesh.setMatrixAt(helmetIndex, crowdDummy.matrix);
          helmetIndex += 1;
        }
        // Zigarette mit Glut; Raucher pusten gelegentlich Qualm.
        if (spectator.smoker) {
          const cigX = spectator.x + rightX * 0.24 + forwardX * 0.1;
          const cigY = headY - 0.13;
          const cigZ = spectator.z + rightZ * 0.24 + forwardZ * 0.1;
          crowdDummy.position.set(cigX, cigY, cigZ);
          crowdDummy.rotation.set(0.9, spectator.yaw, 0);
          crowdDummy.updateMatrix();
          cigaretteMesh.setMatrixAt(cigIndex, crowdDummy.matrix);
          const emberX = cigX + forwardX * 0.055;
          const emberY = cigY + 0.043;
          const emberZ = cigZ + forwardZ * 0.055;
          crowdDummy.position.set(emberX, emberY, emberZ);
          crowdDummy.rotation.set(0, spectator.yaw, 0);
          crowdDummy.updateMatrix();
          emberMesh.setMatrixAt(cigIndex, crowdDummy.matrix);
          cigIndex += 1;
          if (crowdSmokeReady && random() < 0.008) {
            spawnSmoke(emberX, emberY + 0.05, emberZ, 0.3);
          }
        }
        if (spectator.cheer) {
          // Hochgereissene Arme seitlich am Koerper, nach aussen geneigt.
          for (const side of [-1, 1]) {
            crowdDummy.position.set(
              spectator.x + rightX * 0.36 * side,
              spectator.baseY + bob + 1.0,
              spectator.z + rightZ * 0.36 * side,
            );
            crowdDummy.rotation.set(0, spectator.yaw, -side * 0.55);
            crowdDummy.updateMatrix();
            crowdArmMesh.setMatrixAt(armIndex, crowdDummy.matrix);
            armIndex += 1;
          }
        }
      });
      for (const mesh of crowdMeshes) {
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    updateCrowd(0, false);

    // --- Flutlichtmasten --------------------------------------------------------
    for (const [mx, mz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const mastX = mx * (trackOuterRx + 11);
      const mastZ = mz * (trackOuterRz + 9);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.18, 15, 8),
        new THREE.MeshStandardMaterial({ color: 0x2a3530, roughness: 0.8 }),
      );
      pole.position.set(mastX, 7.5, mastZ);
      scene.add(pole);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.5, 0.8),
        new THREE.MeshStandardMaterial({
          color: 0xfff4d6,
          emissive: 0xffe9b0,
          emissiveIntensity: 1.6,
        }),
      );
      head.position.set(mastX, 15.1, mastZ);
      head.lookAt(0, 0, 0);
      scene.add(head);
      const light = new THREE.PointLight(0xfff0cc, 1.3, 80);
      light.position.set(mastX, 15, mastZ);
      scene.add(light);
    }

    // --- Texturen und Status-Anzeige --------------------------------------------
    function makeTextTexture(text, options2 = {}) {
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = 256;
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, 1024, 256);
      context.fillStyle = options2.color || "#cfe8da";
      context.font = `bold ${options2.size || 96}px sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      if (options2.stroke) {
        context.lineWidth = options2.strokeWidth || 8;
        context.strokeStyle = options2.stroke;
        context.strokeText(text, 512, 128);
      }
      context.fillText(text, 512, 128);
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 4;
      return texture;
    }

    // Weiche runde Partikel-Textur (Radialverlauf) fuer Qualm, Feuer und Staub.
    function makePuffTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext("2d");
      const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 30);
      gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
      gradient.addColorStop(0.5, "rgba(255, 255, 255, 0.55)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(canvas);
    }
    const puffTexture = makePuffTexture();

    const infieldLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 3.2),
      new THREE.MeshBasicMaterial({
        map: makeTextTexture("COLOSSEUM ÖDLAND", { size: 84, color: "#d8c9a3" }),
        transparent: true,
        opacity: 0.85,
      }),
    );
    infieldLabel.rotation.x = -Math.PI / 2;
    infieldLabel.position.set(0, 0.03, 2.8);
    scene.add(infieldLabel);

    // --- Schrott-Anzeigetafel im Infield -----------------------------------
    // Statt schwebendem Text-Sprite: eine Tafel aus Schweiss-Rohren, Reifen
    // und Blechpatches mit Leinwand-Display — zeigt Countdown, Live-Stand
    // aller Schweine, Gelbphase und Sieger im Wasteland-Look.
    const boardCanvas = document.createElement("canvas");
    boardCanvas.width = 1024;
    boardCanvas.height = 340;
    const boardContext = boardCanvas.getContext("2d");
    const boardTexture = new THREE.CanvasTexture(boardCanvas);
    let boardKey = null;
    let boardHeadline = "";
    let lastBoardDrawAt = -Infinity;
    let boardConnectionLost = false;
    // Tafel-Wechsel: alle BOARD_VIEW_SECONDS wird die Ansicht gewechselt,
    // je nach Rennphase gibt es verschiedene sinnvolle Views.
    const BOARD_VIEW_SECONDS = 6;
    let boardViewIndex = 0;
    let boardViewTimer = 0;

    const rustMaterial = new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.9, metalness: 0.35 });
    const rustDarkMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.95, metalness: 0.3 });
    const rubberMaterial = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 1 });

    const scoreboard = new THREE.Group();
    scoreboard.position.set(0, 0, -1.5);
    scoreboard.scale.set(1.5, 1.5, 1.5);
    scene.add(scoreboard);

    // Geruestoehre mit Reifenfuessen — stehen ausserhalb des Tafelrahmens,
    // damit kein Rohr durch das Display ragt.
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 7.6, 8), rustMaterial);
      pipe.position.set(side * 7.1, 3.8, 0);
      pipe.rotation.z = side * 0.03;
      scoreboard.add(pipe);
      for (let tire = 0; tire < 3; tire += 1) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.2, 8, 14), rubberMaterial);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(side * 7.1, 0.22 + tire * 0.34, 0);
        scoreboard.add(wheel);
      }
    }
    // Querstreben.
    for (const braceY of [2.2, 4.6]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.14, 0.14), rustDarkMaterial);
      brace.position.set(0, braceY, 0);
      brace.rotation.z = braceY === 2.2 ? 0.06 : -0.05;
      scoreboard.add(brace);
    }

    // Tafel mit Display, leicht zur Kamera geneigt.
    const boardGroup = new THREE.Group();
    boardGroup.position.set(0, 6.6, 0);
    boardGroup.rotation.x = -0.22;
    scoreboard.add(boardGroup);
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(13.6, 5.1, 0.3), rustDarkMaterial);
    boardGroup.add(boardFrame);
    // Angeschweisste Blechpatches — nur noch auf dem Rahmen, nie ueber dem
    // Display (die alten Patches deckten die Anzeige oben links/unten rechts ab).
    for (const patch of [
      { x: 0.4, y: 2.33, w: 3.0, h: 0.38, r: 0.02, m: rustDarkMaterial },
    ]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(patch.w, patch.h, 0.12), patch.m);
      plate.position.set(patch.x, patch.y, 0.2);
      plate.rotation.z = patch.r;
      boardGroup.add(plate);
    }
    const boardScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(12.6, 4.2),
      new THREE.MeshBasicMaterial({
        map: boardTexture,
        color: 0xffffff,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    boardScreen.position.set(0, 0, 0.24);
    boardGroup.add(boardScreen);

    // Warnleuchte auf dem Gestell.
    const beaconMaterial = new THREE.MeshStandardMaterial({
      color: 0xffaa33, emissive: 0xffaa33, emissiveIntensity: 2,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), beaconMaterial);
    beacon.position.set(7.0, 7.75, 0);
    scoreboard.add(beacon);

    function hazardStripes(ctx, y, height) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y, 1024, height);
      ctx.clip();
      ctx.fillStyle = "#d8a92a";
      ctx.fillRect(0, y, 1024, height);
      ctx.fillStyle = "#14100c";
      for (let x = -height; x < 1024 + height; x += 56) {
        ctx.beginPath();
        ctx.moveTo(x, y + height);
        ctx.lineTo(x + height, y);
        ctx.lineTo(x + height + 28, y);
        ctx.lineTo(x + 28, y + height);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    function boardText(ctx, text, x, y, font, color, align = "left") {
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(text, x, y);
      ctx.textAlign = "left";
    }

    // CRT-Effekte und Laufband fuer den Screen: Scanlines, Sweep-Streifen,
    // Vignette, gelegentlicher Glitch, blinkender LIVE-Punkt, Konfetti bei
    // der Siegerehrung und ein unten durchlaufender Ereignis-Ticker.
    function drawScreenFX(ctx, t, snapshot) {
      const phase = snapshot.phase;
      // Konfetti auf dem Screen waehrend der Siegerehrung.
      if (phase === "finished") {
        const confettiColors = ["#ffd27a", "#8affc1", "#ff7a6a", "#7ab8ff"];
        for (let i = 0; i < 26; i += 1) {
          const seedX = (i * 97) % 1024;
          const fallY = ((t * 60 + i * 53) % 380) - 20;
          const sway = Math.sin(t * 2 + i) * 14;
          ctx.fillStyle = confettiColors[i % 4];
          ctx.fillRect(seedX + sway, fallY, 5, 9);
        }
      }
      // Scanlines.
      ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
      for (let y = 0; y < 340; y += 4) {
        ctx.fillRect(0, y, 1024, 1);
      }
      // Laufender Sweep-Streifen.
      const sweepY = ((t * 70) % 420) - 40;
      const sweepGrad = ctx.createLinearGradient(0, sweepY - 24, 0, sweepY + 24);
      sweepGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
      sweepGrad.addColorStop(0.5, "rgba(255, 240, 200, 0.07)");
      sweepGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = sweepGrad;
      ctx.fillRect(0, sweepY - 24, 1024, 48);
      // Vignette.
      const vig = ctx.createRadialGradient(512, 170, 180, 512, 170, 620);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.38)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, 1024, 340);
      // Seltener, kurzer Pixelfehler: ein schmaler Streifen, kaum versetzt.
      if (Math.sin(t * 0.37) > 0.985) {
        const sy = Math.floor((Math.sin(t * 1.7) * 0.5 + 0.5) * 300);
        const shift = Math.round(Math.sin(t * 2.3) * 3);
        ctx.drawImage(ctx.canvas, 0, sy, 1024, 6, shift, sy, 1024, 6);
      }
      // Ruhig pulsierender LIVE-Punkt oben rechts.
      if (phase === "running" || phase === "countdown") {
        const blink = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.5));
        ctx.fillStyle = "rgba(255, 60, 40, " + blink.toFixed(2) + ")";
        ctx.beginPath();
        ctx.arc(952, 44, 7, 0, FULL_TURN);
        ctx.fill();
        boardText(ctx, "LIVE", 966, 52, "bold 22px sans-serif", "rgba(255, 120, 100, " + blink.toFixed(2) + ")");
      }
      // Ticker-Band unten: Ereignisse laufen von rechts nach links durch.
      const events = snapshot.events || [];
      const tickerText = events.length
        ? events.map((event) => event.text).join("   +++   ")
        : (phase === "finished"
          ? "Rennen beendet — Siegerehrung auf dem Podest"
          : "Colosseum Ödland · Motorradschweine Grand Prix");
      ctx.fillStyle = "rgba(12, 9, 6, 0.94)";
      ctx.fillRect(0, 306, 1024, 34);
      ctx.fillStyle = "#d8a92a";
      ctx.fillRect(0, 306, 1024, 2);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 308, 1024, 32);
      ctx.clip();
      ctx.font = "bold 21px sans-serif";
      const textWidth = ctx.measureText(tickerText).width;
      const span = textWidth + 80;
      const offset = -((t * 90) % span);
      ctx.fillStyle = "#e8d9b0";
      ctx.textAlign = "left";
      ctx.fillText(tickerText, offset, 330);
      ctx.fillText(tickerText, offset + span, 330);
      ctx.restore();
      ctx.textAlign = "left";
    }

    function drawConnectionLost(ctx, time) {
      const noiseFrame = Math.floor(time * CONNECTION_LOST_REFRESH_HZ);
      ctx.fillStyle = "#080b0a";
      ctx.fillRect(0, 0, 1024, 340);
      for (let i = 0; i < 72; i += 1) {
        const x = (i * 157 + noiseFrame * 83) % 1024;
        const y = (i * 73 + noiseFrame * 47) % 340;
        ctx.fillStyle = i % 3 === 0 ? "rgba(255, 110, 90, 0.24)" : "rgba(220, 235, 220, 0.12)";
        ctx.fillRect(x, y, i % 7 === 0 ? 4 : 2, 1);
      }
      ctx.strokeStyle = "#a83f32";
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, 1008, 324);
      ctx.fillStyle = "#a83f32";
      ctx.fillRect(280, 104, 464, 3);
      ctx.fillRect(280, 230, 464, 3);
      boardText(ctx, "SIGNALFEHLER · KANAL 03", 512, 78, "bold 28px monospace", "#d8a92a", "center");
      boardText(ctx, "Connection Lost", 512, 190, "bold 76px monospace", "#ff6b57", "center");
      boardText(ctx, "NO CARRIER · BITTE WARTEN", 512, 278, "bold 24px monospace", "#d8c9a3", "center");
      ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
      for (let y = 0; y < 340; y += 4) {
        ctx.fillRect(0, y, 1024, 1);
      }
    }

    function drawBoard(snapshot, animTime) {
      const time = animTime || 0;
      const connectionLost = connectionLostAt(time);
      const refreshHz = connectionLost ? CONNECTION_LOST_REFRESH_HZ : BOARD_REFRESH_HZ;
      if (connectionLost === boardConnectionLost && time - lastBoardDrawAt < 1 / refreshHz) {
        return;
      }
      const pigs = [...snapshot.pigs].sort((a, b) => a.position - b.position);
      const leader = pigs[0];
      const winnerPig = snapshot.winner
        ? snapshot.pigs.find((pig) => pig.id === snapshot.winner)
        : null;
      const phase = snapshot.phase;
      const viewCount = phase === "running" ? 3 : 2;
      const view = boardViewIndex % viewCount;
      const key = [
        phase,
        Math.floor(time * refreshHz),
        connectionLost ? 1 : 0,
        view,
        Math.ceil(snapshot.countdownLeft),
        snapshot.cautionActive ? 1 : 0,
        snapshot.raceNumber,
        winnerPig ? winnerPig.id : "",
        (snapshot.events || []).slice(0, 2).map((event) => event.text).join("|"),
        pigs.map((pig) => `${pig.id}:${pig.position}:${pig.lap}:${pig.finished ? 1 : 0}${pig.eliminated ? 1 : 0}:${(pig.speed || 0).toFixed(2)}`).join(","),
      ].join("|");
      if (key === boardKey) {
        lastBoardDrawAt = time;
        return;
      }
      boardKey = key;
      boardConnectionLost = connectionLost;
      lastBoardDrawAt = time;
      const ctx = boardContext;
      ctx.clearRect(0, 0, 1024, 340);
      ctx.fillStyle = "#14100c";
      ctx.fillRect(0, 0, 1024, 340);
      hazardStripes(ctx, 0, 26);
      hazardStripes(ctx, 314, 26);

      if (phase === "countdown") {
        if (view === 0) {
          boardHeadline = "COUNTDOWN";
          boardText(ctx, "STARTKLAR", 512, 92, "bold 44px sans-serif", "#ffd27a", "center");
          boardText(ctx, String(Math.max(1, Math.ceil(snapshot.countdownLeft))), 512, 268, "bold 190px sans-serif", "#ffd27a", "center");
          // Pulsierender Ring + rotierender Strichkranz um die Countdown-Zahl.
          const pulse = 0.5 + 0.5 * Math.sin(animTime * 5);
          ctx.strokeStyle = "rgba(255, 210, 122, " + (0.2 + 0.35 * pulse).toFixed(2) + ")";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(512, 200, 96 + pulse * 9, 0, FULL_TURN);
          ctx.stroke();
          ctx.save();
          ctx.translate(512, 200);
          ctx.rotate(animTime * 0.9);
          ctx.strokeStyle = "rgba(255, 210, 122, 0.45)";
          ctx.lineWidth = 3;
          for (let i = 0; i < 12; i += 1) {
            ctx.beginPath();
            ctx.arc(0, 0, 110, (i / 12) * FULL_TURN, (i / 12) * FULL_TURN + 0.16);
            ctx.stroke();
          }
          ctx.restore();
        } else {
          boardHeadline = "STARTFELD";
          boardText(ctx, "STARTFELD", 36, 80, "bold 46px sans-serif", "#ffd27a");
          boardText(ctx, `RENNEN #${snapshot.raceNumber}`, 988, 78, "bold 30px sans-serif", "#d8c9a3", "right");
          [...snapshot.pigs].sort((a, b) => a.lane - b.lane).forEach((pig, index) => {
            const y = 124 + index * 31;
            ctx.fillStyle = pig.color;
            ctx.fillRect(36, y - 19, 20, 20);
            boardText(ctx, `Spur ${pig.lane} · ${pig.name}`, 68, y, "bold 31px sans-serif", "#f0e6d2");
          });
        }
      } else if (phase === "finished" && winnerPig) {
        if (view === 0) {
          boardHeadline = `SIEGER: ${winnerPig.name}`;
          // Rotierender goldener Sonnenstrahl hinter dem Siegernamen.
          ctx.save();
          ctx.translate(512, 160);
          ctx.rotate(animTime * 0.5);
          ctx.fillStyle = "rgba(255, 215, 120, 0.09)";
          for (let i = 0; i < 16; i += 1) {
            ctx.rotate(FULL_TURN / 16);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(470, -30);
            ctx.lineTo(470, 30);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          boardText(ctx, "SIEGER", 512, 84, "bold 40px sans-serif", "#8affc1", "center");
          boardText(ctx, winnerPig.name, 512, 164, "bold 74px sans-serif", "#8affc1", "center");
          pigs.slice(0, 3).forEach((pig, index) => {
            boardText(ctx, `${index + 1}. ${pig.name}`, 512, 216 + index * 36, "bold 30px sans-serif", "#d8c9a3", "center");
          });
          // Pulsierender goldener Rahmen um den Sieger-Screen.
          const borderPulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(animTime * 6));
          ctx.strokeStyle = "rgba(255, 215, 120, " + borderPulse.toFixed(2) + ")";
          ctx.lineWidth = 6;
          ctx.strokeRect(3, 3, 1018, 334);
        } else {
          boardHeadline = "ENDSTAND";
          boardText(ctx, "ENDSTAND", 36, 80, "bold 46px sans-serif", "#8affc1");
          boardText(ctx, `RENNEN #${snapshot.raceNumber}`, 988, 78, "bold 30px sans-serif", "#d8c9a3", "right");
          pigs.forEach((pig, index) => {
            const y = 124 + index * 31;
            ctx.fillStyle = pig.color;
            ctx.fillRect(36, y - 19, 20, 20);
            boardText(ctx, `${pig.position}. ${pig.name}`, 68, y, "bold 31px sans-serif", pig.eliminated ? "#7a6a5a" : "#f0e6d2");
            boardText(ctx, pig.eliminated ? "OUT" : pig.finished ? "ZIEL" : `R${pig.lap}`, 988, y, "bold 31px sans-serif", "#d8c9a3", "right");
          });
        }
      } else if (view === 0) {
        // Laufendes Rennen: Live-Stand aller sechs Schweine.
        boardHeadline = snapshot.cautionActive ? "GELBPHASE" : `RUNDE ${leader ? leader.lap : 1}/${snapshot.laps}`;
        boardText(ctx, boardHeadline, 36, 80, "bold 46px sans-serif", snapshot.cautionActive ? "#ffcc33" : "#ffd27a");
        boardText(ctx, `RENNEN #${snapshot.raceNumber}`, 988, 78, "bold 30px sans-serif", "#d8c9a3", "right");
        pigs.forEach((pig, index) => {
          const y = 124 + index * 31;
          ctx.fillStyle = pig.color;
          ctx.fillRect(36, y - 19, 20, 20);
          boardText(ctx, `${pig.position}. ${pig.name}`, 68, y, "bold 31px sans-serif", pig.eliminated ? "#7a6a5a" : "#f0e6d2");
          boardText(ctx, pig.eliminated ? "OUT" : pig.finished ? "ZIEL" : `R${pig.lap}`, 988, y, "bold 31px sans-serif", "#d8c9a3", "right");
        });
      } else if (view === 1) {
        // Renninfo: Flagge, Fuehrender und Ereignisse-Ticker.
        boardHeadline = "RENNINFO";
        boardText(ctx, "RENNINFO", 36, 80, "bold 46px sans-serif", "#ffd27a");
        boardText(ctx, `Runde ${leader ? leader.lap : 1}/${snapshot.laps} · Rennen #${snapshot.raceNumber}`, 988, 78, "bold 30px sans-serif", "#d8c9a3", "right");
        boardText(ctx, snapshot.cautionActive ? "GELBPHASE — Vorsicht auf der Strecke!" : "GRÜNE FLAGGE — freies Fahren", 36, 132, "bold 32px sans-serif", snapshot.cautionActive ? "#ffcc33" : "#8affc1");
        boardText(ctx, leader ? `Führend: ${leader.name} (Runde ${leader.lap})` : "Noch kein Führender", 36, 178, "bold 30px sans-serif", "#f0e6d2");
        boardText(ctx, "Ticker:", 36, 222, "bold 26px sans-serif", "#d8c9a3");
        (snapshot.events || []).slice(0, 3).forEach((event, index) => {
          const text = event.text.length > 88 ? `${event.text.slice(0, 88)}…` : event.text;
          boardText(ctx, `• ${text}`, 36, 250 + index * 22, "24px sans-serif", "#c8b89a");
        });
      } else {
        // Tempo & Status: Balken je Schwein.
        boardHeadline = "TEMPO";
        boardText(ctx, "TEMPO & STATUS", 36, 80, "bold 46px sans-serif", "#ffd27a");
        boardText(ctx, `Runde ${leader ? leader.lap : 1}/${snapshot.laps}`, 988, 78, "bold 30px sans-serif", "#d8c9a3", "right");
        const maxSpeed = Math.max(1, ...pigs.map((pig) => pig.speed || 0));
        pigs.forEach((pig, index) => {
          const y = 124 + index * 31;
          const speed = pig.speed || 0;
          ctx.fillStyle = pig.color;
          ctx.fillRect(36, y - 19, 20, 20);
          boardText(ctx, pig.name, 68, y, "bold 28px sans-serif", pig.eliminated ? "#7a6a5a" : "#f0e6d2");
          ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
          ctx.fillRect(300, y - 14, 420, 16);
          ctx.fillStyle = pig.eliminated ? "#5a4a3a" : pig.color;
          const barWidth = Math.max(4, (speed / maxSpeed) * 420);
          ctx.fillRect(300, y - 14, barWidth, 16);
          // Laufende Schrägstreifen im Tempo-Balken.
          if (!pig.eliminated && barWidth > 12) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(300, y - 14, barWidth, 16);
            ctx.clip();
            ctx.fillStyle = "rgba(255, 255, 255, 0.15)";
            const stripeOffset = (animTime * 70) % 26;
            for (let sx = -26; sx < barWidth + 26; sx += 26) {
              ctx.beginPath();
              ctx.moveTo(300 + sx + stripeOffset, y + 2);
              ctx.lineTo(300 + sx + stripeOffset + 9, y - 14);
              ctx.lineTo(300 + sx + stripeOffset + 15, y - 14);
              ctx.lineTo(300 + sx + stripeOffset + 6, y + 2);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
          }
          const status = pig.eliminated ? "OUT" : pig.insideBoost ? "BOOST" : pig.blocking ? "BLOCKT" : pig.finished ? "ZIEL" : `${Math.round(speed * 100)} %`;
          const statusColor = status === "BOOST" || status === "BLOCKT"
            ? "rgba(255, 210, 122, " + (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(animTime * 8))).toFixed(2) + ")"
            : "#d8c9a3";
          boardText(ctx, status, 988, y, "bold 26px sans-serif", statusColor, "right");
        });
      }
      if (connectionLost) {
        boardHeadline = "Connection Lost";
        drawConnectionLost(ctx, time);
      } else {
        drawScreenFX(ctx, time, snapshot);
      }
      boardTexture.needsUpdate = true;
    }

    // --- Roemische Arena: Kolosseum-Fassade, Ruinen, Fackeln, Banner ---------
    // Die Arena wirkt jetzt wie ein zertruemmertes roemisches Amphitheater:
    // Travertin-Fassade mit Bogenstellung (auf der Kameraseite eingestuerzt),
    // Podiumsmauer, Sand mit Rissen und Kratern, Saeulenruinen und ein
    // ausgebrannter Streitwagen im Infield, Fackeln mit Flammen, SPQR-Banner,
    // Schuttfeld im Oedland und Staub in der Luft. Animiert in updateArenaFX.
    const stoneLight = new THREE.MeshStandardMaterial({ color: 0x8f8268, roughness: 0.95 });
    const stoneMid = new THREE.MeshStandardMaterial({ color: 0x7d7259, roughness: 1 });
    const stoneDark = new THREE.MeshStandardMaterial({ color: 0x574e3f, roughness: 1 });
    const charredMaterial = new THREE.MeshStandardMaterial({ color: 0x241d16, roughness: 1 });

    // Infield: Sand mit Rissen, Flecken und Brandstellen statt glatter Flaeche.
    // ShapeGeometry-UVs sind Weltkoordinaten, daher kleiner Repeat-Wert.
    function makeSandTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#57492f";
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4200; i += 1) {
        const shade = 55 + Math.floor(random() * 45);
        ctx.fillStyle = "rgba(" + (shade + 20) + "," + shade + "," + (shade - 30) + ",0.35)";
        ctx.fillRect(random() * 512, random() * 512, 2, 2);
      }
      for (let i = 0; i < 26; i += 1) {
        const x = random() * 512;
        const y = random() * 512;
        const r = 6 + random() * 26;
        const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
        grad.addColorStop(0, "rgba(30,22,14,0.55)");
        grad.addColorStop(1, "rgba(30,22,14,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, FULL_TURN);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(40,30,20,0.6)";
      for (let i = 0; i < 14; i += 1) {
        ctx.lineWidth = 1 + random() * 1.5;
        ctx.beginPath();
        let x = random() * 512;
        let y = random() * 512;
        ctx.moveTo(x, y);
        for (let seg = 0; seg < 5; seg += 1) {
          x += (random() - 0.5) * 60;
          y += (random() - 0.5) * 60;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(0.16, 0.16);
      texture.anisotropy = 4;
      return texture;
    }
    infield.material = new THREE.MeshStandardMaterial({ map: makeSandTexture(), color: 0xbfae90, roughness: 1 });

    // Krater-Decals im Sand (dunkle Senke mit hellem Rand).
    const craterMaterial = new THREE.MeshBasicMaterial({ color: 0x2a2018, transparent: true, opacity: 0.55, depthWrite: false });
    const craterRimMaterial = new THREE.MeshBasicMaterial({ color: 0x8a7a5c, transparent: true, opacity: 0.5, depthWrite: false });
    for (const [cx, cz, cr] of [[-3.2, -3.8, 0.9], [4.1, -4.1, 0.7], [-11.2, 1.2, 0.8], [9.8, 2.6, 0.6], [-4.6, -4.2, 0.5]]) {
      const rim = new THREE.Mesh(new THREE.RingGeometry(cr * 0.8, cr * 1.15, 20), craterRimMaterial);
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(cx, 0.025, cz);
      scene.add(rim);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(cr * 0.8, 20), craterMaterial);
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(cx, 0.03, cz);
      scene.add(hole);
    }

    // Podiumsmauer aus Travertin hinter der rostigen Aussenbegrenzung.
    const podiumWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1.9, 96, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x8a7d62, roughness: 0.95, side: THREE.DoubleSide }),
    );
    podiumWall.scale.set(trackOuterRx + 1.15, 1, trackOuterRz + 1.15);
    podiumWall.position.y = 0.95;
    scene.add(podiumWall);
    const podiumCoping = new THREE.Mesh(
      new THREE.CylinderGeometry(1.01, 1.01, 0.16, 96, 1, true),
      stoneLight,
    );
    podiumCoping.scale.set(trackOuterRx + 1.15, 1, trackOuterRz + 1.15);
    podiumCoping.position.y = 1.95;
    scene.add(podiumCoping);

    // Schutthaufen (fuer Einsturz-Luecken und Ruinen-Segmente).
    function addRubblePile(x, z, size) {
      const pile = new THREE.Group();
      pile.position.set(x, 0, z);
      const count = 3 + Math.floor(random() * 3);
      for (let i = 0; i < count; i += 1) {
        const rock = new THREE.Mesh(
          random() < 0.5
            ? new THREE.DodecahedronGeometry(0.18 + random() * 0.3 * size, 0)
            : new THREE.BoxGeometry(0.3 + random() * 0.4 * size, 0.2 + random() * 0.25, 0.3 + random() * 0.3),
          random() < 0.5 ? stoneMid : stoneDark,
        );
        rock.position.set((random() - 0.5) * 1.6 * size, 0.1 + random() * 0.15, (random() - 0.5) * 1.6 * size);
        rock.rotation.set(random() * 3, random() * 3, random() * 3);
        pile.add(rock);
      }
      scene.add(pile);
    }

    // Kolosseum-Fassade: Bogenstellung aus Pfeilern, Bogen und Gebälk.
    // Die Kameraseite (+Z) ist als Einsturz-Luecke frei gelassen, damit die
    // Sicht auf die Bahn frei bleibt; dort und an Ruinen-Segmenten liegt Schutt.
    function buildRomanFacade() {
      const fx = trackOuterRx + 12.5;
      const fz = trackOuterRz + 9.5;
      const SEGMENTS = 26;
      const pillarGeometry = new THREE.BoxGeometry(0.55, 1, 0.75);
      const archGeometry = new THREE.TorusGeometry(2.55, 0.26, 6, 14, Math.PI);
      const beamGeometry = new THREE.BoxGeometry(1, 0.45, 0.95);
      for (let seg = 0; seg < SEGMENTS; seg += 1) {
        const angle = (seg / SEGMENTS) * FULL_TURN;
        const x = Math.cos(angle) * fx;
        const z = Math.sin(angle) * fz;
        const dx = Math.atan2(Math.sin(angle - Math.PI / 2), Math.cos(angle - Math.PI / 2));
        if (Math.abs(dx) < 0.85) {
          addRubblePile(x, z, 1.2);
          continue;
        }
        const tx = -Math.sin(angle) * fx;
        const tz = Math.cos(angle) * fz;
        const yaw = Math.atan2(-tz, tx);
        const roll = random();
        const group = new THREE.Group();
        group.position.set(x, 0, z);
        group.rotation.y = yaw;
        scene.add(group);
        const segWidth = 5.4;
        if (roll < 0.22) {
          // Ruine: nur ein schiefer Pfeilerstumpf.
          const stumpH = 1.1 + random() * 1.6;
          const stump = new THREE.Mesh(pillarGeometry, stoneMid);
          stump.scale.y = stumpH;
          stump.position.set((random() - 0.5) * 3.4, stumpH / 2, 0);
          stump.rotation.z = (random() - 0.5) * 0.3;
          group.add(stump);
          addRubblePile(x, z, 0.8);
          continue;
        }
        const pillarH = roll < 0.4 ? 3.4 : 5.2;
        for (const side of [-1, 1]) {
          const pillar = new THREE.Mesh(pillarGeometry, roll < 0.4 ? stoneDark : stoneMid);
          pillar.scale.y = pillarH;
          pillar.position.set(side * segWidth * 0.5, pillarH / 2, 0);
          if (roll > 0.85) {
            pillar.rotation.z = side * 0.06;
          }
          group.add(pillar);
        }
        if (roll > 0.3) {
          const arch = new THREE.Mesh(archGeometry, stoneLight);
          arch.position.set(0, pillarH - 2.55, 0);
          group.add(arch);
        }
        const beam = new THREE.Mesh(beamGeometry, stoneLight);
        beam.scale.x = segWidth + 1.1;
        beam.position.set(0, pillarH + 0.22, 0);
        group.add(beam);
        // Zweites, kleineres Bogen-Geschoss auf intakten Segmenten.
        if (roll > 0.55) {
          const upperH = 2.3;
          for (const side of [-1, 1]) {
            const upper = new THREE.Mesh(pillarGeometry, stoneMid);
            upper.scale.set(0.7, upperH, 0.8);
            upper.position.set(side * segWidth * 0.32, pillarH + 0.45 + upperH / 2, 0);
            group.add(upper);
          }
          const upperArch = new THREE.Mesh(archGeometry, stoneLight);
          upperArch.scale.set(0.62, 0.62, 0.62);
          upperArch.position.set(0, pillarH + 0.45 + upperH - 1.58, 0);
          group.add(upperArch);
          const topBeam = new THREE.Mesh(beamGeometry, stoneLight);
          topBeam.scale.set((segWidth + 1.1) * 0.8, 0.7, 0.8);
          topBeam.position.set(0, pillarH + 0.45 + upperH + 0.3, 0);
          group.add(topBeam);
        }
      }
    }
    buildRomanFacade();

    // Fackeln auf der inneren Begrenzung: Stab, Korb, crossed Flammen-Billboards.
    function makeFlameTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 128;
      const ctx = canvas.getContext("2d");
      const grad = ctx.createRadialGradient(32, 96, 4, 32, 84, 60);
      grad.addColorStop(0, "rgba(255, 240, 180, 1)");
      grad.addColorStop(0.35, "rgba(255, 160, 60, 0.85)");
      grad.addColorStop(0.7, "rgba(255, 90, 30, 0.35)");
      grad.addColorStop(1, "rgba(255, 60, 20, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(32, 4);
      ctx.quadraticCurveTo(58, 70, 32, 124);
      ctx.quadraticCurveTo(6, 70, 32, 4);
      ctx.fill();
      return new THREE.CanvasTexture(canvas);
    }
    const flameMaterial = new THREE.MeshBasicMaterial({
      map: makeFlameTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const torchFlames = [];
    const torchBasketMaterial = new THREE.MeshStandardMaterial({
      color: 0x3a2a1a, emissive: 0xff7a2a, emissiveIntensity: 1.4, roughness: 0.8,
    });
    const torchPoleMaterial = new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 0.7, metalness: 0.4 });
    for (let k = 0; k < 8; k += 1) {
      const angle = Math.PI / 8 + (k / 8) * FULL_TURN;
      const torch = new THREE.Group();
      torch.position.set(
        Math.cos(angle) * (trackInnerRx - 0.45),
        0.6,
        Math.sin(angle) * (trackInnerRz - 0.45),
      );
      scene.add(torch);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 1.5, 6), torchPoleMaterial);
      pole.position.y = 0.75;
      torch.add(pole);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.1, 0.24, 8), torchBasketMaterial);
      basket.position.y = 1.58;
      torch.add(basket);
      for (let f = 0; f < 2; f += 1) {
        const flame = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.72), flameMaterial);
        flame.position.y = 2.0;
        flame.rotation.y = (f * Math.PI) / 2;
        torch.add(flame);
        torchFlames.push({ mesh: flame, phase: random() * FULL_TURN, baseY: 2.0 });
      }
    }

    // SPQR-Banner an der Fassade (wehen im Wind).
    function makeBannerTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 256;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#7a1f1f";
      ctx.fillRect(0, 0, 128, 256);
      ctx.strokeStyle = "#d8a92a";
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, 112, 240);
      ctx.beginPath();
      ctx.arc(64, 92, 34, 0, FULL_TURN);
      ctx.strokeStyle = "#e8c860";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#e8c860";
      ctx.font = "bold 34px serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("SPQR", 64, 94);
      ctx.fillStyle = "#d8a92a";
      for (let x = 10; x < 120; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, 248);
        ctx.lineTo(x + 6, 256);
        ctx.lineTo(x + 12, 248);
        ctx.closePath();
        ctx.fill();
      }
      return new THREE.CanvasTexture(canvas);
    }
    const bannerTexture = makeBannerTexture();
    const bannerCloths = [];
    const bannerPoleMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3a24, roughness: 0.8 });
    for (const angle of [2.55, 2.95, 3.35, 3.75, 4.15, 4.55]) {
      const bx = Math.cos(angle) * (trackOuterRx + 12.5);
      const bz = Math.sin(angle) * (trackOuterRz + 9.5);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 7.4, 6), bannerPoleMaterial);
      pole.position.set(bx, 3.7, bz);
      scene.add(pole);
      const cloth = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 2.1),
        new THREE.MeshStandardMaterial({ map: bannerTexture, side: THREE.DoubleSide, roughness: 0.9 }),
      );
      cloth.position.set(bx, 5.9, bz);
      cloth.rotation.y = Math.atan2(-bx, -bz);
      scene.add(cloth);
      bannerCloths.push({ mesh: cloth, phase: random() * FULL_TURN });
    }

    // Saeulenruinen im Infield (Positionen innerhalb der inneren Mauer-Ellipse).
    function addColumnStump(x, z, h) {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, h, 10), stoneMid);
      shaft.position.y = h / 2;
      group.add(shaft);
      const breakTop = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.2, 0.14, 10), stoneLight);
      breakTop.position.y = h + 0.05;
      breakTop.rotation.z = 0.18;
      group.add(breakTop);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.18, 0.75), stoneDark);
      base.position.y = 0.09;
      group.add(base);
      scene.add(group);
    }
    addColumnStump(-9.8, -2.6, 1.5);
    addColumnStump(7.9, -3.3, 0.9);
    addColumnStump(-12.4, 0.6, 0.6);
    for (const [dx2, dz2, rot] of [[9.0, -3.1, 0.4], [6.0, -3.9, 1.1], [-8.9, -3.3, 2.2], [11.6, 1.8, 0.8]]) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.95, 10), stoneMid);
      drum.rotation.z = Math.PI / 2;
      drum.rotation.y = rot;
      drum.position.set(dx2, 0.24, dz2);
      scene.add(drum);
    }
    const capital = new THREE.Group();
    capital.position.set(-6.4, 0, -3.6);
    capital.rotation.y = 0.6;
    const capBase = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.8), stoneLight);
    capBase.position.y = 0.15;
    capital.add(capBase);
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.95), stoneMid);
    capTop.position.y = 0.38;
    capTop.rotation.z = 0.08;
    capital.add(capTop);
    scene.add(capital);

    // Ausgebrannter Streitwagen im Sand.
    const wreck = new THREE.Group();
    wreck.position.set(-9.6, 0, 2.6);
    wreck.rotation.y = 0.7;
    scene.add(wreck);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 14), charredMaterial);
      wheel.position.set(side * 0.55, 0.42, 0.1);
      wheel.rotation.y = 0.15;
      wreck.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 6), rustDarkMaterial);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(side * 0.55, 0.42, 0.1);
      wreck.add(hub);
      for (let s = 0; s < 4; s += 1) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.05), charredMaterial);
        spoke.position.set(side * 0.55, 0.42, 0.1);
        spoke.rotation.z = (s / 4) * Math.PI;
        wreck.add(spoke);
      }
    }
    const wreckBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.45, 0.75), charredMaterial);
    wreckBody.position.set(0, 0.62, 0);
    wreckBody.rotation.z = 0.14;
    wreck.add(wreckBody);
    const wreckShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 6), charredMaterial);
    wreckShaft.rotation.z = Math.PI / 2 - 0.25;
    wreckShaft.position.set(1.15, 0.5, 0);
    wreck.add(wreckShaft);

    // Schuttfeld im Oedland ausserhalb der Fassade.
    for (let i = 0; i < 14; i += 1) {
      const angle = random() * FULL_TURN;
      const rad = 1.12 + random() * 0.35;
      const x = Math.cos(angle) * (trackOuterRx + 12.5) * rad;
      const z = Math.sin(angle) * (trackOuterRz + 9.5) * rad;
      if (random() < 0.5) {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.1 + random(), 8), stoneDark);
        drum.rotation.z = Math.PI / 2;
        drum.rotation.y = random() * FULL_TURN;
        drum.position.set(x, 0.28, z);
        scene.add(drum);
      } else {
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(0.6 + random() * 0.8, 0.3 + random() * 0.5, 0.5 + random() * 0.7),
          random() < 0.5 ? stoneMid : stoneDark,
        );
        block.position.set(x, 0.2, z);
        block.rotation.set(random() * 0.4, random() * FULL_TURN, random() * 0.4);
        scene.add(block);
      }
    }

    // Staub, der durch die Arena schwebt.
    const MOTE_COUNT = 140;
    const motePositions = new Float32Array(MOTE_COUNT * 3);
    const moteVelocities = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i += 1) {
      motePositions[i * 3] = (random() - 0.5) * 90;
      motePositions[i * 3 + 1] = 0.4 + random() * 13;
      motePositions[i * 3 + 2] = (random() - 0.5) * 60;
      moteVelocities[i * 3] = 0.15 + random() * 0.25;
      moteVelocities[i * 3 + 1] = (random() - 0.5) * 0.12;
      moteVelocities[i * 3 + 2] = (random() - 0.5) * 0.1;
    }
    const moteGeometry = new THREE.BufferGeometry();
    moteGeometry.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
    const dustMotes = new THREE.Points(moteGeometry, new THREE.PointsMaterial({
      color: 0xd8c9a3,
      size: 0.09,
      map: puffTexture,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    }));
    dustMotes.frustumCulled = false;
    scene.add(dustMotes);

    // Screen-Hardware an der Tafel: Nieten, Lautsprecher, Sensor-Auge,
    // ON-AIR-Lampe und herabhaengende Kabel.
    const rivetGeometry = new THREE.SphereGeometry(0.05, 6, 5);
    const rivetMaterial = new THREE.MeshStandardMaterial({ color: 0x9a8a6a, roughness: 0.5, metalness: 0.6 });
    const rivetSpots = [];
    for (let i = 0; i <= 12; i += 1) {
      rivetSpots.push([-6.5 + (i / 12) * 13, 2.42]);
      rivetSpots.push([-6.5 + (i / 12) * 13, -2.42]);
    }
    for (let i = 1; i < 5; i += 1) {
      rivetSpots.push([-6.72, -2.42 + (i / 5) * 4.84]);
      rivetSpots.push([6.72, -2.42 + (i / 5) * 4.84]);
    }
    for (const [rx4, ry4] of rivetSpots) {
      const rivet = new THREE.Mesh(rivetGeometry, rivetMaterial);
      rivet.position.set(rx4, ry4, 0.2);
      boardGroup.add(rivet);
    }
    for (const side of [-1, 1]) {
      const speaker = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.45), rustDarkMaterial);
      speaker.position.set(side * 4.6, 2.8, 0);
      boardGroup.add(speaker);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.1, 10), rubberMaterial);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(side * 4.6, 2.8, 0.26);
      boardGroup.add(cone);
    }
    const sensorEye = new THREE.Group();
    sensorEye.position.set(0, 2.95, 0.1);
    boardGroup.add(sensorEye);
    const sensorBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.18, 8), rustMaterial);
    sensorEye.add(sensorBase);
    const sensorHead = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.24), rustDarkMaterial);
    sensorHead.position.y = 0.16;
    sensorEye.add(sensorHead);
    const sensorLens = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 2.2 }),
    );
    sensorLens.position.set(0, 0.16, 0.14);
    sensorEye.add(sensorLens);
    const onAirMaterial = new THREE.MeshStandardMaterial({
      color: 0x5a1a1a, emissive: 0xff2a2a, emissiveIntensity: 2.2, roughness: 0.6,
    });
    const onAirBox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.4, 0.28), onAirMaterial);
    onAirBox.position.set(-4.6, -2.85, 0.05);
    boardGroup.add(onAirBox);
    const onAirLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.3),
      new THREE.MeshBasicMaterial({
        map: makeTextTexture("ON AIR", { size: 120, color: "#ffd9d0" }),
        transparent: true,
      }),
    );
    onAirLabel.position.set(-4.6, -2.85, 0.2);
    boardGroup.add(onAirLabel);
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 5.6, -2.5, 0),
        new THREE.Vector3(side * 6.1, -4.2, 0.35),
        new THREE.Vector3(side * 5.7, -6.5, 0.15),
      ]);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.035, 5), rubberMaterial);
      boardGroup.add(cable);
    }

    // Arena-Animationen: Fackeln, Banner, Staub, Sensor-Auge, ON-AIR-Lampe.
    function updateArenaFX(time, delta) {
      for (const flame of torchFlames) {
        const flicker = 0.82 + 0.22 * Math.sin(time * 13 + flame.phase) + 0.08 * Math.sin(time * 29 + flame.phase * 2);
        flame.mesh.scale.set(0.9 + 0.15 * Math.sin(time * 17 + flame.phase), flicker, 1);
        flame.mesh.rotation.y += delta * 2.2;
        flame.mesh.position.y = flame.baseY + 0.05 * Math.sin(time * 9 + flame.phase);
      }
      flameMaterial.opacity = 0.8 + 0.2 * Math.sin(time * 17);
      torchBasketMaterial.emissiveIntensity = 1.1 + 0.5 * Math.abs(Math.sin(time * 11));
      for (const banner of bannerCloths) {
        banner.mesh.rotation.z = Math.sin(time * 1.7 + banner.phase) * 0.08;
        banner.mesh.rotation.x = 0.04 + Math.sin(time * 2.3 + banner.phase) * 0.05;
      }
      for (let i = 0; i < MOTE_COUNT; i += 1) {
        motePositions[i * 3] += moteVelocities[i * 3] * delta;
        motePositions[i * 3 + 1] += moteVelocities[i * 3 + 1] * delta;
        motePositions[i * 3 + 2] += moteVelocities[i * 3 + 2] * delta;
        if (motePositions[i * 3] > 45) motePositions[i * 3] = -45;
        if (motePositions[i * 3 + 1] > 13.5) motePositions[i * 3 + 1] = 0.4;
        if (motePositions[i * 3 + 1] < 0.3) motePositions[i * 3 + 1] = 13.4;
        if (motePositions[i * 3 + 2] > 30) motePositions[i * 3 + 2] = -30;
        if (motePositions[i * 3 + 2] < -30) motePositions[i * 3 + 2] = 30;
      }
      moteGeometry.attributes.position.needsUpdate = true;
      sensorEye.rotation.y = Math.sin(time * 0.7) * 0.9;
      onAirMaterial.emissiveIntensity = 1.4 + 0.5 * Math.sin(time * 1.4);
    }

    // --- Streitwagen mit Schwein und Fahrer --------------------------------------
    const pigs = new Map();
    let lastRaceNumber3D = null;

    // Feste Eigenschaften je Rennschein (Ohren, Hauer, Auspuff, Reifen, Statur).

    // Feste Merkmale pro Rennschein (neben der Team-Farbe): Ohrenform,
    // Schnauzen-Extra, Auspuff-Art, Schwanz, Koerperbau, Kotfluegel und
    // Reifen-Setup. So ist jeder Hybrid auch ohne Farbe erkennbar.
    // Index entspricht der PIGS-Reihenfolge in race.js.
    const PIG_TRAITS = Object.freeze([
      { ears: "point", snout: "ring", exhaust: "single", tail: "curl", build: 1.0, fender: false, brow: false, dualTires: false }, // 1 Grunzeldra
      { ears: "flop", snout: "tusks", exhaust: "dual", tail: "bolt", build: 1.08, fender: false, brow: false, dualTires: false }, // 2 Speckberg
      { ears: "crest", snout: "big", exhaust: "side", tail: "curl", build: 1.0, fender: false, brow: false, dualTires: false }, // 3 Rüsselgewalt
      { ears: "cap", snout: "none", exhaust: "dual", tail: "bolt", build: 1.12, fender: true, brow: false, dualTires: false }, // 4 Kotelett
      { ears: "point", snout: "lamp", exhaust: "single", tail: "antenna", build: 0.95, fender: false, brow: false, dualTires: false }, // 5 Schweinwerfer
      { ears: "flop", snout: "tusks", exhaust: "dual", tail: "bolt", build: 1.15, fender: true, brow: true, dualTires: true }, // 6 Mastvieh
    ]);

    // Der Rennschein als ein einziges Frankenstein-Wesen: vorn das
    // Schwein (Kopf, Schnauze, Vorderbeine), in der Mitte Sattel und
    // Reiter, hinten Maschine mit Motor, Auspuff und Reifen. Die
    // Team-Farbe sitzt an Reifen, Sattel und Reiter. Mods (Training,
    // Panzerung, Reifen, Motor) veraendern das Modell sichtbar.
    function buildHybrid(pig, index, setup) {
      const trait = PIG_TRAITS[index % PIG_TRAITS.length];
      const mods = {
        training: clampMod(setup && setup.training),
        armor: clampMod(setup && setup.armor),
        tires: clampMod(setup && setup.tires),
        engine: clampMod(setup && setup.engine),
      };
      const driver = setup && setup.driver ? setup.driver : null;
      const teamColor = new THREE.Color(pig.color || "#e74c3c");
      const build = trait.build;
      const group = new THREE.Group();

      // Materialien.
      const bodyMaterial = new THREE.MeshStandardMaterial({
        color: 0xf29bb0, roughness: 0.75, metalness: 0.05,
        emissive: 0xf29bb0, emissiveIntensity: 0.08,
      });
      const snoutMaterial = new THREE.MeshStandardMaterial({ color: 0xe07f9a, roughness: 0.7 });
      const mudMaterial = new THREE.MeshStandardMaterial({ color: 0x5d4326, roughness: 1 });
      const leatherMaterial = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 });
      const metalMaterial = new THREE.MeshStandardMaterial({ color: 0x8a94a6, roughness: 0.35, metalness: 0.85 });
      const darkMetalMaterial = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.5, metalness: 0.7 });
      const cableMaterial = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
      const eyeGlowMaterial = new THREE.MeshStandardMaterial({ color: 0xff3344, emissive: 0xff3344, emissiveIntensity: 2.5 });
      const exhaustGlowMaterial = new THREE.MeshStandardMaterial({ color: 0xff7722, emissive: 0xff7722, emissiveIntensity: 2 });
      const goldMaterial = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.3, metalness: 0.9 });
      const tireMaterial = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.95 });
      // Team-Farbe: Sattel, Reiter, Reifen-Felgen und -Seitenringe.
      const teamMaterial = new THREE.MeshStandardMaterial({
        color: teamColor, roughness: 0.5, metalness: 0.25,
        emissive: teamColor, emissiveIntensity: 0.15,
      });
      const teamGlowMaterial = new THREE.MeshStandardMaterial({
        color: teamColor, emissive: teamColor, emissiveIntensity: 0.6, roughness: 0.4, metalness: 0.3,
      });

      // --- Vorn: das Schwein (organisch + Kybernetik) ---------------------
      // Wasteland-Motor-Schwein: rundes Ellipsoid-Koerpermodell statt Boxen,
      // mit Stachelwirbelsaeule, Metallkiefer mit Zaehnen, Kybernetik-Augen,
      // Atemschlauch, Ketten und Schulter-Schornstein.
      const toothMaterial = new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.45 });
      const hoseMaterial = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.85, metalness: 0.2 });

      // Obere Rumpfoberflaeche der beiden Rumpf-Ellipsoide (Welt-Y bei
      // gegebenem X) — fuer Stacheln, Naehte und Kabel exakt auf der Haut.
      function backSurfaceY(x) {
        const chestDx = (x - 0.6) / (0.52 * build);
        const bellyDx = (x - 0.1) / (0.5 * build);
        const chestY = Math.abs(chestDx) < 1 ? 0.87 + 0.29 * Math.sqrt(1 - chestDx * chestDx) : 0;
        const bellyY = Math.abs(bellyDx) < 1 ? 0.81 + 0.26 * Math.sqrt(1 - bellyDx * bellyDx) : 0;
        return Math.max(chestY, bellyY);
      }

      // Rumpf: Brust + Bauch + Hinterhaunches als verschmolzene Ellipsoide.
      // pigBody ist die Gruppe — die Update-Loop animiert ihre position.y.
      const torso = new THREE.Group();
      torso.position.set(0.35, 0.85, 0);
      group.add(torso);
      const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), bodyMaterial);
      chest.scale.set(0.52 * build, 0.29, 0.33 * build);
      chest.position.set(0.25, 0.02, 0);
      torso.add(chest);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), bodyMaterial);
      belly.scale.set(0.5 * build, 0.26, 0.34 * build);
      belly.position.set(-0.25, -0.04, 0);
      torso.add(belly);
      for (const side of [-1, 1]) {
        const haunch = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), bodyMaterial);
        haunch.scale.set(0.2, 0.2, 0.12);
        haunch.position.set(-0.38, -0.02, side * 0.24 * build);
        torso.add(haunch);
      }

      // Stachelwirbelsaeule: Metallstacheln exakt auf der Rueckenhaut
      // (immer an — Wasteland-Look; mit Panzerung kommen weitere hinzu).
      const spineSpikeCount = 5 + mods.armor;
      for (let s = 0; s < spineSpikeCount; s += 1) {
        const t = spineSpikeCount === 1 ? 0.5 : s / (spineSpikeCount - 1);
        const sx = 0.95 - t * 1.3;
        const sy = backSurfaceY(sx);
        const spikeH = 0.09 + Math.sin(t * Math.PI) * 0.08;
        const spikeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.03, 8), darkMetalMaterial);
        spikeBase.position.set(sx, sy + 0.005, 0);
        group.add(spikeBase);
        const spineSpike = new THREE.Mesh(new THREE.ConeGeometry(0.026, spikeH, 8), metalMaterial);
        spineSpike.position.set(sx - 0.01, sy + spikeH / 2 + 0.02, 0);
        spineSpike.rotation.z = -0.3 - t * 0.25;
        group.add(spineSpike);
      }

      // Kopf: runder Schaedel mit Wangen und Stirnwulst statt Box.
      const head = new THREE.Group();
      head.position.set(1.28, 1.0, 0);
      group.add(head);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), bodyMaterial);
      skull.scale.set(0.24, 0.21, 0.22 * build);
      head.add(skull);
      for (const side of [-1, 1]) {
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), bodyMaterial);
        cheek.scale.set(0.13, 0.11, 0.09);
        cheek.position.set(0.08, -0.07, side * 0.15 * build);
        head.add(cheek);
      }
      const forehead = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), bodyMaterial);
      forehead.scale.set(0.14, 0.07, 0.16 * build);
      forehead.position.set(0.06, 0.16, 0);
      head.add(forehead);

      // Schnauze: gerundeter Zylinder (gleiche Anker wie bisher, damit
      // Schnauzenscheibe, Nuestern, Ring, Zigarre usw. weiter passen).
      const snoutLen = trait.snout === "big" ? 0.32 : 0.2;
      const snoutX = 1.51 + snoutLen / 2 - 0.04;
      const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.125, snoutLen, 16), snoutMaterial);
      snout.rotation.z = -Math.PI / 2;
      snout.position.set(snoutX, 0.94, 0);
      group.add(snout);
      const snoutFrontX = snoutX + snoutLen / 2;

      // Schnauzen-Extras je nach Merkmal.
      if (trait.snout === "ring") {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 16), goldMaterial);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(snoutFrontX + 0.01, 0.94, 0);
        group.add(ring);
      } else if (trait.snout === "tusks") {
        for (const side of [-1, 1]) {
          const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 10), toothMaterial);
          tusk.position.set(snoutFrontX - 0.05, 0.88, side * 0.11 * build);
          tusk.rotation.x = side * 0.35;
          tusk.rotation.z = -0.55;
          group.add(tusk);
        }
      } else if (trait.snout === "lamp") {
        const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 12), darkMetalMaterial);
        lampBody.rotation.z = Math.PI / 2;
        lampBody.position.set(1.3, 1.24, 0);
        group.add(lampBody);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffe9a0, emissiveIntensity: 2.2 }));
        lens.position.set(1.37, 1.24, 0);
        group.add(lens);
      }

      // Ohren: organisch gerundet je nach Merkmal.
      if (trait.ears === "point") {
        for (const side of [-1, 1]) {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 12), bodyMaterial);
          ear.position.set(1.2, 1.24, side * 0.15 * build);
          ear.rotation.z = 0.25;
          ear.rotation.x = side * 0.35;
          group.add(ear);
          const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 10), snoutMaterial);
          innerEar.position.set(1.21, 1.23, side * 0.15 * build);
          innerEar.rotation.z = 0.25;
          innerEar.rotation.x = side * 0.35;
          group.add(innerEar);
        }
      } else if (trait.ears === "flop") {
        for (const side of [-1, 1]) {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), bodyMaterial);
          ear.scale.set(0.05, 0.13, 0.09);
          ear.position.set(1.16, 1.12, side * 0.24 * build);
          ear.rotation.z = -0.5;
          ear.rotation.x = side * 0.9;
          group.add(ear);
        }
      } else if (trait.ears === "crest") {
        // Metall-Mohawk: Stachelreihe ueber den Schaedel.
        for (let s = 0; s < 5; s += 1) {
          const h = 0.1 + Math.sin((s / 4) * Math.PI) * 0.14;
          const crestSpike = new THREE.Mesh(new THREE.ConeGeometry(0.03, h, 8), darkMetalMaterial);
          crestSpike.position.set(1.14 + s * 0.07, 1.2 + h / 2, 0);
          crestSpike.rotation.z = -0.15;
          group.add(crestSpike);
        }
      } else if (trait.ears === "cap") {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), metalMaterial);
        cap.scale.set(0.27, 0.13, 0.25 * build);
        cap.position.set(1.26, 1.14, 0);
        group.add(cap);
        const capStrap = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 20), leatherMaterial);
        capStrap.rotation.y = Math.PI / 2;
        capStrap.scale.y = 0.9;
        capStrap.position.set(1.2, 1.02, 0);
        group.add(capStrap);
        for (const side of [-1, 1]) {
          const capRivet = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), metalMaterial);
          capRivet.position.set(1.26, 1.2, side * 0.2 * build);
          group.add(capRivet);
        }
      }

      // Grimmige Stirnfalte (Merkmal) und Metallkiefer mit Zaehnen.
      if (trait.brow) {
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.46 * build), darkMetalMaterial);
        brow.position.set(1.4, 1.15, 0);
        brow.rotation.z = 0.15;
        group.add(brow);
      }
      const jaw = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.4), darkMetalMaterial);
      jaw.scale.set(0.16, 0.09, 0.19 * build);
      jaw.position.set(snoutX - 0.04, 0.8, 0);
      group.add(jaw);
      for (const side of [-1, 1]) {
        for (let t = 0; t < 3; t += 1) {
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.06, 6), toothMaterial);
          tooth.position.set(snoutX - 0.02 + t * 0.06, 0.85, side * (0.07 + t * 0.015) * build);
          tooth.rotation.x = Math.PI;
          group.add(tooth);
        }
      }

      // Kabelbaum entlang der oberen Flanke und Bolzen an der Hufte.
      for (const side of [-1, 1]) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 8), cableMaterial);
        cable.rotation.z = Math.PI / 2 - 0.12;
        cable.position.set(0.55, backSurfaceY(0.55) - 0.05, side * 0.2 * build);
        group.add(cable);
      }
      for (const [bx, by, bz] of [[0.7, 0.85, 0.34 * build], [0.7, 0.85, -0.34 * build], [0.0, 0.85, 0.34 * build], [0.0, 0.85, -0.34 * build]]) {
        const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), metalMaterial);
        bolt.position.set(bx, by, bz);
        group.add(bolt);
      }

      // Atemschlauch von der Wange zum Tank — Wasteland-Modifikation.
      const hoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(1.42, 0.86, 0.16 * build),
        new THREE.Vector3(1.1, 0.72, 0.3 * build),
        new THREE.Vector3(0.6, 0.66, 0.36 * build),
        new THREE.Vector3(0.1, 0.78, 0.34 * build),
        new THREE.Vector3(-0.35, 1.05, 0.24 * build),
        new THREE.Vector3(-0.55, 1.18, 0.12 * build),
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 24, 0.028, 8, false), hoseMaterial);
      group.add(hose);
      for (const [hx, hy, hz] of [[1.42, 0.86, 0.16 * build], [-0.55, 1.18, 0.12 * build]]) {
        const connector = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 10), metalMaterial);
        connector.position.set(hx, hy, hz);
        connector.rotation.z = Math.PI / 2;
        group.add(connector);
      }

      // Schulter-Schornstein: kleiner Auspuff, der durch den Ruecken stösst.
      const stackY = backSurfaceY(0.62);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.3, 10), darkMetalMaterial);
      stack.position.set(0.62, stackY + 0.12, -0.18 * build);
      stack.rotation.z = 0.15;
      group.add(stack);
      const stackGlow = new THREE.Mesh(
        new THREE.CircleGeometry(0.035, 10),
        new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.8 }),
      );
      stackGlow.rotation.x = -Math.PI / 2;
      stackGlow.position.set(0.64, stackY + 0.27, -0.18 * build);
      group.add(stackGlow);

      // Vorderbeine: Oberschenkel, Knie, Schienbein und gespaltener Huf
      // statt Boxen. Training-Mod verlaengert die Kolben und legt leuchtende
      // Trainings-BAender an.
      const legs = [];
      for (const side of [-1, 1]) {
        const legPivot = new THREE.Group();
        legPivot.position.set(0.85, 0.62, side * 0.24 * build);
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.26, 12), bodyMaterial);
        thigh.position.y = -0.13;
        legPivot.add(thigh);
        const knee = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), bodyMaterial);
        knee.position.y = -0.27;
        legPivot.add(knee);
        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.2, 10), bodyMaterial);
        shin.position.y = -0.38;
        legPivot.add(shin);
        for (const toeSide of [-1, 1]) {
          const toe = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), darkMetalMaterial);
          toe.scale.set(0.045, 0.05, 0.032);
          toe.position.set(0.01, -0.5, toeSide * 0.035);
          legPivot.add(toe);
        }
        const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.26 + mods.training * 0.07, 8), metalMaterial);
        piston.position.set(0.08, -0.28, 0);
        legPivot.add(piston);
        for (let band = 0; band < mods.training; band += 1) {
          const bandMesh = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 12), teamGlowMaterial);
          bandMesh.rotation.x = Math.PI / 2;
          bandMesh.position.y = -0.14 - band * 0.09;
          legPivot.add(bandMesh);
        }
        group.add(legPivot);
        legs.push(legPivot);
      }

      // Matsch an den Flanken, Bauchgurt als Ring und Stachelhalsband.
      for (const [mx, my, mz, size] of [[0.55, 0.66, 0.28 * build, 0.13], [0.1, 0.62, -0.3 * build, 0.11], [0.95, 0.7, 0.24 * build, 0.09], [-0.15, 0.6, 0.26 * build, 0.1]]) {
        const blob = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8), mudMaterial);
        blob.scale.y = 0.4;
        blob.position.set(mx, my, mz);
        group.add(blob);
      }
      const bellyStrap = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.032, 10, 24), leatherMaterial);
      bellyStrap.rotation.y = Math.PI / 2;
      bellyStrap.scale.y = 0.88;
      bellyStrap.position.set(0.55, 0.85, 0);
      group.add(bellyStrap);
      const strapBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.06), goldMaterial);
      strapBuckle.position.set(0.55, 0.85, 0.33 * build);
      group.add(strapBuckle);
      // Stachelhalsband: Lederring mit Metallstacheln (jetzt fuer alle).
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 10, 24), leatherMaterial);
      collar.rotation.y = Math.PI / 2;
      collar.scale.y = 0.92;
      collar.position.set(1.06, 0.95, 0);
      group.add(collar);
      for (let s = 0; s < 8; s += 1) {
        const angle = (s / 8) * Math.PI * 2;
        const collarSpike = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09, 6), metalMaterial);
        collarSpike.position.set(1.06, 0.95 + Math.cos(angle) * 0.22, Math.sin(angle) * 0.24 * build);
        collarSpike.rotation.x = angle;
        group.add(collarSpike);
      }
      // Ketten am Halsband — Wasteland-Schmuck.
      for (const side of [-1, 1]) {
        for (let link = 0; link < 4; link += 1) {
          const chainLink = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.009, 6, 10), metalMaterial);
          chainLink.position.set(1.0 - link * 0.015, 0.78 - link * 0.055, side * (0.2 + link * 0.012) * build);
          chainLink.rotation.y = link % 2 === 0 ? 0 : Math.PI / 2;
          chainLink.rotation.x = 0.2;
          group.add(chainLink);
        }
      }

      // Schwanz je nach Merkmal (hinten am Rumpf, ueber der Maschine).
      // tailParts sammelt die Teile fuer das spaetere Wedeln in der Update-Loop.
      const tailParts = [];
      if (trait.tail === "curl") {
        // Kringelschwanz als TubeGeometry entlang einer Spirale.
        const tailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(-0.07, 0.05, 0.03),
          new THREE.Vector3(-0.13, 0.13, -0.02),
          new THREE.Vector3(-0.09, 0.21, 0.03),
          new THREE.Vector3(-0.01, 0.23, 0),
          new THREE.Vector3(0.05, 0.17, -0.03),
          new THREE.Vector3(0.03, 0.1, 0.02),
        ]);
        const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 24, 0.02, 8, false), bodyMaterial);
        tail.position.set(-0.34, 0.94, 0);
        group.add(tail);
        tailParts.push({ mesh: tail, axis: "y", base: 0 });
      } else if (trait.tail === "bolt") {
        const tailBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), metalMaterial);
        tailBolt.rotation.z = Math.PI / 2;
        tailBolt.position.set(-0.42, 0.88, 0);
        group.add(tailBolt);
        tailParts.push({ mesh: tailBolt, axis: "y", base: 0 });
      } else if (trait.tail === "antenna") {
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6), metalMaterial);
        antenna.position.set(-0.3, 1.17, 0.08);
        antenna.rotation.z = 0.3;
        group.add(antenna);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), eyeGlowMaterial);
        tip.position.set(-0.36, 1.37, 0.08);
        group.add(tip);
        tailParts.push({ mesh: antenna, axis: "x", base: 0 });
      }

      // --- Mitte: Sattel und Reiter in Team-Farbe --------------------------
      const saddle = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), teamMaterial);
      saddle.scale.set(0.34, 0.08, 0.3 * build);
      saddle.position.set(-0.22, 1.02, 0);
      group.add(saddle);
      const riderScale = 0.8 + ((driver && driver.weight) || 0.5) * 0.4;
      const rider = new THREE.Group();
      rider.position.set(-0.22, 1.06, 0);
      rider.scale.setScalar(riderScale);
      // Runder Panzerleib mit Guertel statt Zylinder.
      const riderBody = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), teamMaterial);
      riderBody.scale.set(0.15, 0.26, 0.17);
      riderBody.position.y = 0.3;
      rider.add(riderBody);
      const riderBelt = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 18), leatherMaterial);
      riderBelt.rotation.x = Math.PI / 2;
      riderBelt.position.y = 0.22;
      rider.add(riderBelt);
      const riderBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.03), goldMaterial);
      riderBuckle.position.set(0.14, 0.22, 0);
      rider.add(riderBuckle);
      for (const side of [-1, 1]) {
        const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), darkMetalMaterial);
        pad.scale.set(0.07, 0.05, 0.07);
        pad.position.set(0, 0.48, side * 0.15);
        rider.add(pad);
      }
      const riderHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.8 }));
      riderHead.position.y = 0.66;
      rider.add(riderHead);
      // Helm: runde Schale mit Stachel statt Kegel.
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), teamMaterial);
      helmet.scale.set(0.16, 0.13, 0.16);
      helmet.position.y = 0.74;
      rider.add(helmet);
      const helmetSpike = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 8), metalMaterial);
      helmetSpike.position.y = 0.9;
      rider.add(helmetSpike);
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.5, 8), teamMaterial);
        arm.position.set(0.24, 0.44, side * 0.17);
        arm.rotation.z = -0.95;
        rider.add(arm);
        const glove = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), leatherMaterial);
        glove.position.set(0.45, 0.59, side * 0.17);
        rider.add(glove);
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.08), leatherMaterial);
        boot.position.set(0.02, 0.06, side * 0.12);
        rider.add(boot);
      }
      // Schutzbrille und wehender Schal — Charakter des Reiters.
      const goggleLensMaterial = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.2, metalness: 0.6 });
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10), goggleLensMaterial);
        lens.rotation.z = Math.PI / 2;
        lens.position.set(0.13, 0.78, side * 0.06);
        rider.add(lens);
      }
      const goggleBridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.1), leatherMaterial);
      goggleBridge.position.set(0.13, 0.78, 0);
      rider.add(goggleBridge);
      const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.12), teamMaterial);
      scarf.position.set(-0.2, 0.52, 0);
      scarf.rotation.z = 0.35;
      rider.add(scarf);
      group.add(rider);

      // --- Hinten: Maschine, Auspuff und Reifen ---------------------------
      const engineW = 0.55 + mods.engine * 0.1;
      const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(engineW, 0.34 + mods.engine * 0.05, 0.5 * build), darkMetalMaterial);
      engineBlock.position.set(-0.88, 0.95, 0);
      group.add(engineBlock);
      const turbine = new THREE.Mesh(new THREE.CylinderGeometry(0.14 + mods.engine * 0.02, 0.14 + mods.engine * 0.02, 0.34 + mods.engine * 0.04, 10), metalMaterial);
      turbine.rotation.z = Math.PI / 2;
      turbine.position.set(-0.88, 1.2 + mods.engine * 0.03, 0);
      group.add(turbine);

      // Auspuffrohre mit Glut — Art je nach Merkmal, ab Motor-Stufe 2 ein
      // zusaetzliches Rohr.
      const exhaustCount = (trait.exhaust === "dual" ? 2 : 1) + (mods.engine >= 2 ? 1 : 0);
      const flames = [];
      for (let e = 0; e < exhaustCount; e += 1) {
        const side = trait.exhaust === "side" ? (e % 2 === 0 ? -1 : 1) : (exhaustCount === 1 ? 0 : (e === 0 ? -1 : 1));
        const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.4 + mods.engine * 0.05, 8), metalMaterial);
        exhaust.position.set(-1.12 - e * 0.06, 1.3 + e * 0.05, trait.exhaust === "side" ? side * 0.3 : side * 0.13);
        exhaust.rotation.z = trait.exhaust === "side" ? side * 0.9 : 0.6;
        group.add(exhaust);
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), exhaustGlowMaterial);
        flame.position.set(-1.3 - e * 0.06, 1.48 + e * 0.06, trait.exhaust === "side" ? side * 0.42 : side * 0.13);
        group.add(flame);
        flames.push(flame);
      }

      // Hinterreifen: Team-Farbe an Felge und Seitenringen. Reifen-Mod
      // macht sie groesser und breiter; Mastvieh faehrt Doppelreifen.
      const tireR = 0.44 + mods.tires * 0.06;
      const tireW = 0.2 + mods.tires * 0.05;
      const wheels = [];
      const axles = trait.dualTires ? [-0.72, -1.18] : [-0.95];
      for (const axleX of axles) {
        for (const side of [-1, 1]) {
          const pivot = new THREE.Group();
          pivot.position.set(axleX, tireR, side * (0.4 * build + tireW / 2));
          pivot.rotation.x = Math.PI / 2;
          const tire = new THREE.Mesh(new THREE.CylinderGeometry(tireR, tireR, tireW, 18), tireMaterial);
          pivot.add(tire);
          for (const wall of [-1, 1]) {
            const rim = new THREE.Mesh(new THREE.TorusGeometry(tireR * 0.55, 0.045, 8, 20), teamGlowMaterial);
            rim.rotation.x = Math.PI / 2;
            rim.position.y = wall * (tireW / 2 + 0.015);
            pivot.add(rim);
            const sideRing = new THREE.Mesh(new THREE.TorusGeometry(tireR * 0.85, 0.028, 6, 20), teamMaterial);
            sideRing.rotation.x = Math.PI / 2;
            sideRing.position.y = wall * (tireW / 2 + 0.01);
            pivot.add(sideRing);
          }
          for (let spoke = 0; spoke < 4; spoke += 1) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(tireR * 1.05, 0.05, 0.05), metalMaterial);
            bar.rotation.y = (spoke / 4) * Math.PI;
            pivot.add(bar);
          }
          group.add(pivot);
          wheels.push(tire);
          if (trait.fender || mods.armor >= 2) {
            const fender = new THREE.Mesh(new THREE.BoxGeometry(tireR * 1.7, 0.07, tireW + 0.12), darkMetalMaterial);
            fender.position.set(axleX, tireR * 2 + 0.08, side * (0.4 * build + tireW / 2));
            group.add(fender);
          }
        }
      }

      // Panzerung: gewoelbte Platten mit Nieten und Stacheln, die mit der
      // Stufe wachsen (Schultern, Flanken, Kopf).
      if (mods.armor >= 1) {
        for (const side of [-1, 1]) {
          const shoulder = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), darkMetalMaterial);
          shoulder.scale.set(0.22, 0.14, 0.1);
          shoulder.position.set(0.78, 1.0, side * 0.3 * build);
          shoulder.rotation.x = side * 0.5;
          group.add(shoulder);
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.02), teamMaterial);
          stripe.position.set(0.78, 1.06, side * 0.36 * build);
          stripe.rotation.x = side * 0.5;
          group.add(stripe);
          for (let sp = 0; sp < 2; sp += 1) {
            const armorSpike = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.1, 6), metalMaterial);
            armorSpike.position.set(0.72 + sp * 0.12, 1.12, side * 0.32 * build);
            armorSpike.rotation.x = side * 0.6;
            group.add(armorSpike);
          }
          for (let rv = 0; rv < 3; rv += 1) {
            const armorRivet = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), metalMaterial);
            armorRivet.position.set(0.68 + rv * 0.1, 0.98, side * 0.37 * build);
            group.add(armorRivet);
          }
        }
      }
      if (mods.armor >= 2) {
        for (const side of [-1, 1]) {
          const flank = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), darkMetalMaterial);
          flank.scale.set(0.3, 0.18, 0.08);
          flank.position.set(-0.05, 0.88, side * 0.31 * build);
          flank.rotation.x = side * 0.35;
          group.add(flank);
          for (let rv = 0; rv < 4; rv += 1) {
            const flankRivet = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), metalMaterial);
            flankRivet.position.set(-0.25 + rv * 0.13, 0.95, side * 0.36 * build);
            group.add(flankRivet);
          }
        }
      }
      if (mods.armor >= 3) {
        const headCap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), darkMetalMaterial);
        headCap.scale.set(0.26, 0.12, 0.24 * build);
        headCap.position.set(1.28, 1.12, 0);
        group.add(headCap);
        for (const side of [-1, 1]) {
          const capSpike = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.12, 6), metalMaterial);
          capSpike.position.set(1.2, 1.26, side * 0.1 * build);
          capSpike.rotation.z = -0.3;
          group.add(capSpike);
        }
        const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.3 * build), darkMetalMaterial);
        chinGuard.position.set(snoutFrontX - 0.1, 0.76, 0);
        group.add(chinGuard);
      }

      // Startnummer an den Maschinenflanken und als Sprite darueber.
      const numberTexture = makeTextTexture(String(index + 1), { size: 190, color: "#ffffff" });
      for (const side of [-1, 1]) {
        const plate = new THREE.Mesh(
          new THREE.PlaneGeometry(0.5, 0.36),
          new THREE.MeshBasicMaterial({ map: numberTexture, transparent: true, side: THREE.DoubleSide }),
        );
        plate.position.set(-0.88, 1.0, side * (0.26 * build + 0.03));
        plate.rotation.y = side > 0 ? 0 : Math.PI;
        group.add(plate);
      }
      const numberSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: numberTexture, transparent: true, depthTest: false, depthWrite: false,
      }));
      numberSprite.scale.set(1.8, 0.9, 1);
      numberSprite.position.set(0, 2.5, 0);
      group.add(numberSprite);

      // Bremslicht und Boost-Flamme am Heck.
      const brakeLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.16, 0.42),
        new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 2.2 }),
      );
      brakeLight.position.set(-1.3, 0.82, 0);
      brakeLight.visible = false;
      group.add(brakeLight);
      const boostFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.65, 8),
        new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.85 }),
      );
      boostFlame.rotation.z = Math.PI / 2;
      boostFlame.position.set(-1.55, 0.95, 0);
      boostFlame.visible = false;
      group.add(boostFlame);


      // --- Details: Augen, Brauen, Nuestern, Auspuff ----------------------------
      // Kybernetische Augen mit bernsteinfarbenem Glimmen.
      const eyeMaterial = new THREE.MeshStandardMaterial({
        color: 0x140d08,
        emissive: 0xffa833,
        emissiveIntensity: 0.9,
        roughness: 0.3,
      });
      const glintMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6e0 });
      const darkDetailMaterial = new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.9 });
      const eyes = [];
      const pupilMaterial = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
      for (const side of [-1, 1]) {
        // Metallene Augenhoehle + bernsteinfarbenes Kybernetik-Auge mit
        // roter Pupille (Kind des Auges: skaliert beim Blinzeln mit).
        const socket = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 8, 16), darkMetalMaterial);
        socket.rotation.y = Math.PI / 2;
        socket.position.set(1.44, 1.08, side * 0.14 * build);
        group.add(socket);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), eyeMaterial);
        eye.position.set(1.48, 1.08, side * 0.14 * build);
        group.add(eye);
        eyes.push(eye);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), pupilMaterial);
        pupil.position.set(0.032, 0.004, 0);
        eye.add(pupil);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), glintMaterial);
        glint.position.set(1.51, 1.1, side * 0.14 * build + 0.02);
        group.add(glint);
        // Grimmige Braue ueber dem Auge, nach innen geneigt.
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.15), darkDetailMaterial);
        brow.position.set(1.47, 1.16, side * 0.14 * build);
        brow.rotation.x = -side * 0.4;
        brow.rotation.z = side * 0.3;
        group.add(brow);
      }
      // Schnauzenscheibe mit Nuestern (nicht bei Nasenring).
      if (trait.snout !== "ring") {
        const snoutDisk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.115, 0.13, 0.05, 12),
          new THREE.MeshStandardMaterial({ color: 0xc96a86, roughness: 0.6 }),
        );
        snoutDisk.rotation.z = Math.PI / 2;
        snoutDisk.position.set(snoutFrontX + 0.02, 0.94, 0);
        group.add(snoutDisk);
        for (const side of [-1, 1]) {
          const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), darkDetailMaterial);
          nostril.position.set(snoutFrontX + 0.05, 0.95, side * 0.055 * build);
          group.add(nostril);
        }
      }
      // Schnauzen-Spitze als Anker fuer gelegentliches Schnauben.
      const snoutTip = new THREE.Object3D();
      snoutTip.position.set(snoutFrontX + 0.08, 0.94, 0);
      group.add(snoutTip);
      // --- Charakter: Frankenstein-Naht, persoenliches Gear, Maschinen-Details
      // Nahte ueber Rumpf und Kopf (Frankenstein-Charakter).
      const stitchMaterial = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.95 });
      // Naht laeuft neben der Stachelwirbelsaeule ueber den Ruecken.
      for (let s = 0; s < 6; s += 1) {
        const sx = 0.8 - s * 0.19;
        const stitch = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.09), stitchMaterial);
        stitch.position.set(sx, backSurfaceY(sx) - 0.02, -0.07 + (s % 2 === 0 ? 0.02 : -0.02));
        stitch.rotation.y = (s % 2 === 0 ? 1 : -1) * 0.6;
        group.add(stitch);
      }
      for (let s = 0; s < 3; s += 1) {
        const headStitch = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.1), stitchMaterial);
        headStitch.position.set(1.28, 1.21, (-0.12 + s * 0.12) * build);
        headStitch.rotation.y = (s % 2 === 0 ? 1 : -1) * 0.5;
        group.add(headStitch);
      }

      // Persoenliches Gear je Rennschein — jedes Schwein hat seinen own Stil.
      const gear = index % 6;
      if (gear === 0) {
        // Grunzeldra: goldenes Monokel mit Kette.
        const monocle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.014, 6, 16), goldMaterial);
        monocle.rotation.y = Math.PI / 2;
        monocle.position.set(1.53, 1.08, 0.14 * build);
        group.add(monocle);
        const monocleChain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 4), goldMaterial);
        monocleChain.position.set(1.4, 0.95, 0.2 * build);
        monocleChain.rotation.z = 0.9;
        group.add(monocleChain);
      } else if (gear === 1) {
        // Speckberg: Team-Bandana und Narbe ueber dem Auge.
        const bandana = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.16, 4), teamMaterial);
        bandana.rotation.x = Math.PI;
        bandana.position.set(0.37 + 0.75 * build, 0.78, 0);
        group.add(bandana);
        const scar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.02), new THREE.MeshStandardMaterial({ color: 0xb06a6a, roughness: 0.8 }));
        scar.position.set(1.38, 1.12, -(0.22 * build + 0.012));
        scar.rotation.z = 0.7;
        group.add(scar);
      } else if (gear === 2) {
        // Rüsselgewalt: Kriegsbemalung in Team-Farbe.
        for (const side of [-1, 1]) {
          for (let s = 0; s < 2; s += 1) {
            const warStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.02), teamGlowMaterial);
            warStripe.position.set(1.36 + s * 0.07, 1.0 - s * 0.06, side * 0.225 * build);
            warStripe.rotation.x = side * 0.3;
            group.add(warStripe);
          }
        }
      } else if (gear === 3) {
        // Kotelett: Schutzbrille auf der Kappe und eine Zigarre.
        const lensMaterial = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.2, metalness: 0.6 });
        for (const side of [-1, 1]) {
          const capLens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), lensMaterial);
          capLens.rotation.z = Math.PI / 2;
          capLens.position.set(1.54, 1.27, side * 0.1 * build);
          group.add(capLens);
        }
        const capStrap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.5 * build + 0.02), leatherMaterial);
        capStrap.position.set(1.53, 1.27, 0);
        group.add(capStrap);
        const cigar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x5a3a1e, roughness: 0.9 }));
        cigar.rotation.z = Math.PI / 2 - 0.25;
        cigar.position.set(snoutFrontX + 0.06, 0.82, 0.1 * build);
        group.add(cigar);
        const ember = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), exhaustGlowMaterial);
        ember.position.set(snoutFrontX + 0.16, 0.85, 0.1 * build);
        group.add(ember);
      } else if (gear === 4) {
        // Schweinwerfer: Team-Faench am Antennenschwanz.
        const flag = new THREE.Mesh(
          new THREE.PlaneGeometry(0.22, 0.14),
          new THREE.MeshStandardMaterial({ color: teamColor, side: THREE.DoubleSide, emissive: teamColor, emissiveIntensity: 0.3 }),
        );
        flag.position.set(-0.54, 1.42, 0.08);
        flag.rotation.y = 0.4;
        group.add(flag);
      } else {
        // Mastvieh: Hornstirnband — Metallplatte mit zwei Hoernern.
        const hornPlate = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), darkMetalMaterial);
        hornPlate.scale.set(0.16, 0.06, 0.2 * build);
        hornPlate.position.set(1.3, 1.19, 0);
        group.add(hornPlate);
        for (const side of [-1, 1]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 8), toothMaterial);
          horn.position.set(1.24, 1.32, side * 0.12 * build);
          horn.rotation.z = -0.5;
          horn.rotation.x = side * 0.3;
          group.add(horn);
        }
      }

      // Maschinen-Details: Kuehlrippen, Kettenantrieb, Tank, Nieten.
      for (let fin = 0; fin < 3; fin += 1) {
        const coolingFin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.5 * build), darkMetalMaterial);
        coolingFin.position.set(-1.12, 1.13 + fin * 0.05, 0);
        group.add(coolingFin);
      }
      const driveChain = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.03), cableMaterial);
      driveChain.position.set(-0.95, 0.62, -(0.365 * build));
      driveChain.rotation.z = 0.25;
      group.add(driveChain);
      for (const sprocketX of [-0.72, -1.18]) {
        const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 10), darkMetalMaterial);
        sprocket.rotation.x = Math.PI / 2;
        sprocket.position.set(sprocketX, 0.5, -(0.365 * build));
        group.add(sprocket);
      }
      const fuelTank = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), teamMaterial);
      fuelTank.scale.set(1.3, 0.75, 0.9);
      fuelTank.position.set(-0.55, 1.22, 0);
      group.add(fuelTank);
      const tankCap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), metalMaterial);
      tankCap.position.set(-0.55, 1.37, 0);
      group.add(tankCap);
      for (const [rivetX, rivetZ] of [
        [-0.88 + engineW / 2 - 0.04, 0.22 * build],
        [-0.88 + engineW / 2 - 0.04, -0.22 * build],
        [-0.88 - engineW / 2 + 0.04, 0.22 * build],
        [-0.88 - engineW / 2 + 0.04, -0.22 * build],
      ]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), metalMaterial);
        rivet.position.set(rivetX, 1.08, rivetZ);
        group.add(rivet);
      }

      // Auspuffrohr hinten an der Seite mit Hitzeglut und Regenkappe.
      const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.8, 10), darkMetalMaterial);
      exhaustPipe.position.set(-1.0, 1.35, 0.45);
      group.add(exhaustPipe);
      const exhaustCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 10), metalMaterial);
      exhaustCollar.position.set(-1.0, 1.72, 0.45);
      group.add(exhaustCollar);
      const exhaustGlow = new THREE.Mesh(
        new THREE.CircleGeometry(0.05, 10),
        new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.85 }),
      );
      exhaustGlow.rotation.x = -Math.PI / 2;
      exhaustGlow.position.set(-1.0, 1.78, 0.45);
      group.add(exhaustGlow);
      const exhaustCap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.08, 10), metalMaterial);
      exhaustCap.position.set(-1.0, 1.86, 0.45);
      group.add(exhaustCap);
      const exhaustTip = new THREE.Object3D();
      exhaustTip.position.set(-1.0, 1.92, 0.45);
      group.add(exhaustTip);
      group.scale.set(1.25, 1.25, 1.25);
      scene.add(group);
      return {
        group,
        legs,
        wheels,
        eyes,
        tailParts,
        flames,
        scarf,
        snoutTip,
        phase: index,
        pigBody: torso,
        bodyMaterial,
        teamMaterial,
        brakeLight,
        boostFlame,
        exhaustTip,
        current: new THREE.Vector3(),
        target: new THREE.Vector3(),
        yaw: 0,
        targetYaw: 0,
        initialized: false,
      };
    }

    // --- Siegerehrungs-Podest in der Arena-Mitte ---------------------------------
    // Waenhrend der Siegerehrung stehen hier die ersten drei Rennscheine als
    // Hybrid-Modelle in ihrer Team-Farbe.
    const podium = new THREE.Group();
    podium.visible = false;
    scene.add(podium);

    const podiumSlots = [
      { place: 1, x: 0, z: -0.6, height: 1.5, color: 0xd4af37 },
      { place: 2, x: -2.5, z: 0.5, height: 1.0, color: 0xc0c0c0 },
      { place: 3, x: 2.5, z: 0.5, height: 0.65, color: 0xcd7f32 },
    ];
    const podiumEntries = podiumSlots.map((slot) => {
      const blockMaterial = new THREE.MeshStandardMaterial({
        color: slot.color,
        roughness: 0.4,
        metalness: 0.6,
        emissive: slot.color,
        emissiveIntensity: 0.15,
      });
      const block = new THREE.Mesh(new THREE.BoxGeometry(2.0, slot.height, 2.0), blockMaterial);
      block.position.set(slot.x, slot.height / 2, slot.z);
      podium.add(block);
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(0.8, 0.8),
        new THREE.MeshBasicMaterial({
          map: makeTextTexture(String(slot.place), {
            size: 190,
            color: "#ffffff",
            stroke: "#2a1a0a",
            strokeWidth: 14,
          }),
          transparent: true,
        }),
      );
      plate.position.set(slot.x, slot.height * 0.55, slot.z + 1.01);
      podium.add(plate);
      const holder = new THREE.Group();
      holder.position.set(slot.x, slot.height, slot.z);
      holder.rotation.y = -Math.PI / 2; // Schau zur Kamera.
      podium.add(holder);
      const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }));
      nameSprite.scale.set(3.6, 0.9, 1);
      nameSprite.position.set(slot.x, slot.height + 2.9, slot.z);
      podium.add(nameSprite);
      return { slot, holder, model: null, pigId: null, nameSprite };
    });

    const podiumNameTextures = new Map();
    function podiumNameTexture(pig, startNumber) {
      if (!podiumNameTextures.has(pig.id)) {
        podiumNameTextures.set(
          pig.id,
          makeTextTexture(`#${startNumber} ${pig.name}`, {
            size: 100,
            color: "#fff3c4",
            stroke: "#2a1a0a",
            strokeWidth: 12,
          }),
        );
      }
      return podiumNameTextures.get(pig.id);
    }

    // --- Brennender Reifen + Schweineskelett im Infield -------------------------
    const fireTire = new THREE.Group();
    fireTire.position.set(5.5, 0, 2.2);
    scene.add(fireTire);
    const burningTire = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.22, 10, 20),
      new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 1 }),
    );
    burningTire.rotation.x = Math.PI / 2;
    burningTire.position.y = 0.24;
    fireTire.add(burningTire);
    const fireGlowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 20),
      new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.55 }),
    );
    fireGlowDisc.rotation.x = -Math.PI / 2;
    fireGlowDisc.position.y = 0.27;
    fireTire.add(fireGlowDisc);
    const fireLight = new THREE.PointLight(0xff7a2a, 1.6, 14);
    fireLight.position.set(5.5, 1.2, 2.2);
    scene.add(fireLight);

    // Feuer-Partikel ueber dem Reifen.
    const firePositions = new Float32Array(FIRE_COUNT * 3).fill(-999);
    const fireVelocities = new Float32Array(FIRE_COUNT * 3);
    const fireLife = new Float32Array(FIRE_COUNT);
    const fireGeometry = new THREE.BufferGeometry();
    fireGeometry.setAttribute("position", new THREE.BufferAttribute(firePositions, 3));
    const firePoints = new THREE.Points(fireGeometry, new THREE.PointsMaterial({
      color: 0xffa03a,
      size: 0.85,
      map: puffTexture,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    scene.add(firePoints);
    firePoints.frustumCulled = false;
    let fireCursor = 0;
    let fireTimer = 0;

    function spawnFire() {
      const index = fireCursor % FIRE_COUNT;
      fireCursor += 1;
      const angle = random() * FULL_TURN;
      const radius = random() * 0.45;
      firePositions[index * 3] = 5.5 + Math.cos(angle) * radius;
      firePositions[index * 3 + 1] = 0.35 + random() * 0.2;
      firePositions[index * 3 + 2] = 2.2 + Math.sin(angle) * radius;
      fireVelocities[index * 3] = (random() - 0.5) * 0.3;
      fireVelocities[index * 3 + 1] = 1.2 + random() * 1.4;
      fireVelocities[index * 3 + 2] = (random() - 0.5) * 0.3;
      fireLife[index] = 0.45 + random() * 0.5;
    }

    // Liegendes Schweineskelett (Bone-Look).
    const boneMaterial = new THREE.MeshStandardMaterial({ color: 0xd8cbb0, roughness: 0.8 });
    const socketMaterial = new THREE.MeshBasicMaterial({ color: 0x1a140e });
    const skeleton = new THREE.Group();
    skeleton.position.set(-5.5, 0.12, 2.2);
    skeleton.rotation.y = 0.5;
    scene.add(skeleton);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.45), boneMaterial);
    skull.position.set(0.9, 0.2, 0);
    skeleton.add(skull);
    const skullSnout = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.26), boneMaterial);
    skullSnout.position.set(1.28, 0.14, 0);
    skeleton.add(skullSnout);
    for (const side of [-1, 1]) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), socketMaterial);
      socket.position.set(1.02, 0.26, side * 0.13);
      skeleton.add(socket);
    }
    // Wirbelsaeule.
    for (let i = 0; i < 6; i += 1) {
      const vertebra = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 6), boneMaterial);
      vertebra.rotation.z = Math.PI / 2;
      vertebra.position.set(0.55 - i * 0.22, 0.16, 0);
      skeleton.add(vertebra);
    }
    // Rippenbogen ueber der Wirbelsaeule.
    for (let i = 0; i < 4; i += 1) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.28 - i * 0.03, 0.035, 6, 12, Math.PI), boneMaterial);
      rib.rotation.y = Math.PI / 2;
      rib.position.set(0.35 - i * 0.2, 0.16, 0);
      skeleton.add(rib);
    }
    // Ausgestreckte Bein-Knochen mit Gelenkkugeln.
    const legBones = [[0.5, 1], [0.5, -1], [-0.7, 1], [-0.7, -1]];
    for (const [lx, side] of legBones) {
      const legBone = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 6), boneMaterial);
      legBone.rotation.x = side * Math.PI / 2;
      legBone.rotation.z = (lx > 0 ? 1 : -1) * 0.25;
      legBone.position.set(lx, 0.08, side * 0.3);
      skeleton.add(legBone);
      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), boneMaterial);
      joint.position.set(lx + (lx > 0 ? 0.06 : -0.06), 0.06, side * 0.55);
      skeleton.add(joint);
    }

    // --- Staub hinter den Raedern ------------------------------------------------
    const dustPositions = new Float32Array(DUST_COUNT * 3).fill(-999);
    const dustVelocities = new Float32Array(DUST_COUNT * 3);
    const dustLife = new Float32Array(DUST_COUNT);
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
      color: 0x9a8a6a,
      size: 0.5,
      map: puffTexture,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }));
    scene.add(dust);
    dust.frustumCulled = false;
    let dustCursor = 0;

    function spawnDust(x, y, z) {
      const index = dustCursor % DUST_COUNT;
      dustCursor += 1;
      dustPositions[index * 3] = x + (random() - 0.5) * 0.3;
      dustPositions[index * 3 + 1] = y;
      dustPositions[index * 3 + 2] = z + (random() - 0.5) * 0.3;
      dustVelocities[index * 3] = (random() - 0.5) * 0.6;
      dustVelocities[index * 3 + 1] = 0.4 + random() * 0.5;
      dustVelocities[index * 3 + 2] = (random() - 0.5) * 0.6;
      dustLife[index] = DUST_LIFE;
    }

    // --- Auspuff-Qualm -----------------------------------------------------------
    const smokePositions = new Float32Array(SMOKE_COUNT * 3).fill(-999);
    const smokeVelocities = new Float32Array(SMOKE_COUNT * 3);
    const smokeLife = new Float32Array(SMOKE_COUNT);
    const smokeGeometry = new THREE.BufferGeometry();
    smokeGeometry.setAttribute("position", new THREE.BufferAttribute(smokePositions, 3));
    const smoke = new THREE.Points(smokeGeometry, new THREE.PointsMaterial({
      color: 0x8a8a8a,
      size: 0.75,
      map: puffTexture,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }));
    scene.add(smoke);
    smoke.frustumCulled = false;
    let smokeCursor = 0;
    const smokeVec = new THREE.Vector3();

    function spawnSmoke(x, y, z, rise) {
      const index = smokeCursor % SMOKE_COUNT;
      smokeCursor += 1;
      smokePositions[index * 3] = x + (random() - 0.5) * 0.12;
      smokePositions[index * 3 + 1] = y;
      smokePositions[index * 3 + 2] = z + (random() - 0.5) * 0.12;
      smokeVelocities[index * 3] = (random() - 0.5) * 0.25;
      smokeVelocities[index * 3 + 1] = rise * (0.7 + random() * 0.6);
      smokeVelocities[index * 3 + 2] = (random() - 0.5) * 0.25;
      smokeLife[index] = 1.4 + random() * 0.9;
    }

    crowdSmokeReady = true;

    // --- Duell-Funken --------------------------------------------------------------
    const sparkPositions = new Float32Array(SPARK_COUNT * 3);
    const sparkVelocities = new Float32Array(SPARK_COUNT * 3);
    const sparkGeometry = new THREE.BufferGeometry();
    sparkGeometry.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
    const sparkMaterial = new THREE.PointsMaterial({
      color: 0xffd27a,
      size: 0.35,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
    sparks.visible = false;
    scene.add(sparks);
    sparks.frustumCulled = false;
    let sparkLife = 0;

    function burstSparks(lane, progress, attackerWins) {
      const origin = ovalPoint(lane, progress + START_ANGLE);
      sparkMaterial.color.set(attackerWins ? 0xffd27a : 0xff7a6a);
      for (let index = 0; index < SPARK_COUNT; index += 1) {
        sparkPositions[index * 3] = origin.x;
        sparkPositions[index * 3 + 1] = trackBankY(lane) + 0.6;
        sparkPositions[index * 3 + 2] = origin.z;
        const angle = random() * FULL_TURN;
        const speed = 2 + random() * 5;
        sparkVelocities[index * 3] = Math.cos(angle) * speed;
        sparkVelocities[index * 3 + 1] = 3 + random() * 5;
        sparkVelocities[index * 3 + 2] = Math.sin(angle) * speed;
      }
      sparkGeometry.attributes.position.needsUpdate = true;
      sparkLife = SPARK_LIFE;
      sparks.visible = true;
    }

    // --- Konfetti fuer die Siegerehrung ---------------------------------------------
    const confettiPositions = new Float32Array(CONFETTI_COUNT * 3).fill(-999);
    const confettiVelocities = new Float32Array(CONFETTI_COUNT * 3);
    const confettiColors = new Float32Array(CONFETTI_COUNT * 3);
    const confettiGeometry = new THREE.BufferGeometry();
    confettiGeometry.setAttribute("position", new THREE.BufferAttribute(confettiPositions, 3));
    confettiGeometry.setAttribute("color", new THREE.BufferAttribute(confettiColors, 3));
    const confetti = new THREE.Points(confettiGeometry, new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }));
    confetti.visible = false;
    scene.add(confetti);
    confetti.frustumCulled = false;

    function burstConfetti(center) {
      for (let index = 0; index < CONFETTI_COUNT; index += 1) {
        confettiPositions[index * 3] = center.x + (random() - 0.5) * 6;
        confettiPositions[index * 3 + 1] = 5 + random() * 4;
        confettiPositions[index * 3 + 2] = center.z + (random() - 0.5) * 6;
        confettiVelocities[index * 3] = (random() - 0.5) * 1.2;
        confettiVelocities[index * 3 + 1] = -0.8 - random() * 1.2;
        confettiVelocities[index * 3 + 2] = (random() - 0.5) * 1.2;
        confettiColors[index * 3] = random();
        confettiColors[index * 3 + 1] = random();
        confettiColors[index * 3 + 2] = random();
      }
      confettiGeometry.attributes.position.needsUpdate = true;
      confettiGeometry.attributes.color.needsUpdate = true;
      confetti.visible = true;
    }

    // Gelbphasen-Warnlichter.
    const cautionLights = [];
    for (const side of [-1, 1]) {
      const light = new THREE.PointLight(0xffcc33, 0, 40);
      light.position.set(side * (trackOuterRx + 1), 5, 0);
      scene.add(light);
      cautionLights.push(light);
    }

    // --- Resize (Container-basiert, kein SVG mehr) ----------------------------------
    function syncSize() {
      const width = container.clientWidth || 1000;
      const height = container.clientHeight || 560;
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) {
        renderer.setSize(width, height, false);
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
      }
    }

    // --- Feuerwerk zur Siegerehrung -------------------------------------------
    const FIREWORK_COUNT = 700;
    const FIREWORK_COLORS = [
      [1.0, 0.78, 0.25], // Gold
      [1.0, 0.35, 0.3], // Rot
      [0.45, 1.0, 0.5], // Gruen
      [0.4, 0.7, 1.0], // Blau
      [1.0, 0.55, 0.85], // Pink
      [1.0, 1.0, 1.0], // Weiss
    ];
    const fireworkPositions = new Float32Array(FIREWORK_COUNT * 3).fill(-999);
    const fireworkVelocities = new Float32Array(FIREWORK_COUNT * 3);
    const fireworkColors = new Float32Array(FIREWORK_COUNT * 3);
    const fireworkBaseColors = new Float32Array(FIREWORK_COUNT * 3);
    const fireworkLife = new Float32Array(FIREWORK_COUNT);
    const fireworkMaxLife = new Float32Array(FIREWORK_COUNT);
    const fireworkGeometry = new THREE.BufferGeometry();
    fireworkGeometry.setAttribute("position", new THREE.BufferAttribute(fireworkPositions, 3));
    fireworkGeometry.setAttribute("color", new THREE.BufferAttribute(fireworkColors, 3));
    const fireworkPoints = new THREE.Points(fireworkGeometry, new THREE.PointsMaterial({
      size: 0.8,
      map: puffTexture,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    fireworkPoints.frustumCulled = false;
    scene.add(fireworkPoints);
    let fireworkCursor = 0;
    let fireworkTimer = 0;

    function spawnFireworkBurst() {
      // Explosionszentrum zufaellig ueber und um das Podest herum.
      const centerX = (random() - 0.5) * 18;
      const centerY = 6 + random() * 5;
      const centerZ = (random() - 0.5) * 10;
      const palette = FIREWORK_COLORS[Math.floor(random() * FIREWORK_COLORS.length)];
      const salvos = 80 + Math.floor(random() * 40);
      for (let salvo = 0; salvo < salvos; salvo += 1) {
        const index = fireworkCursor % FIREWORK_COUNT;
        fireworkCursor += 1;
        // Gleichmaessig auf der Kugel verteilte Richtungen.
        const theta = random() * FULL_TURN;
        const phi = Math.acos(2 * random() - 1);
        const speed = 3.2 + random() * 4.3;
        fireworkPositions[index * 3] = centerX;
        fireworkPositions[index * 3 + 1] = centerY;
        fireworkPositions[index * 3 + 2] = centerZ;
        fireworkVelocities[index * 3] = Math.sin(phi) * Math.cos(theta) * speed;
        fireworkVelocities[index * 3 + 1] = Math.cos(phi) * speed;
        fireworkVelocities[index * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
        fireworkBaseColors[index * 3] = palette[0];
        fireworkBaseColors[index * 3 + 1] = palette[1];
        fireworkBaseColors[index * 3 + 2] = palette[2];
        fireworkColors[index * 3] = palette[0];
        fireworkColors[index * 3 + 1] = palette[1];
        fireworkColors[index * 3 + 2] = palette[2];
        fireworkMaxLife[index] = 1.1 + random() * 0.9;
        fireworkLife[index] = fireworkMaxLife[index];
      }
      fireworkGeometry.attributes.position.needsUpdate = true;
      fireworkGeometry.attributes.color.needsUpdate = true;
    }

    // --- Snapshot-Annahme -------------------------------------------------------------
    let latest = null;
    let lastDuelSeq = 0;
    let ceremonyActive = false;

    function render(snapshot) {
      if (!snapshot) {
        return;
      }
      latest = snapshot;
      // Neues Rennen: Hybrid-Modelle mit den dann aktiven Mods neu bauen.
      if (lastRaceNumber3D !== snapshot.raceNumber) {
        if (lastRaceNumber3D !== null) {
          for (const entry of pigs.values()) {
            scene.remove(entry.group);
          }
          pigs.clear();
        }
        lastRaceNumber3D = snapshot.raceNumber;
      }
      for (const pig of snapshot.pigs) {
        let entry = pigs.get(pig.id);
        if (!entry) {
          entry = buildHybrid(pig, snapshot.pigs.indexOf(pig), {
            training: pig.training,
            armor: pig.armor,
            tires: pig.tires,
            engine: pig.engine,
            driver: pig.driver || null,
          });
          pigs.set(pig.id, entry);
        }
        // Zielwerte fuer die weiche Bewegung im Frame-Loop: Spur und Winkel
        // werden getrennt geglaettet, die Position folgt der Oval-Geometrie.
        entry.targetLane = pig.lane;
        entry.targetAngle = pig.progress + START_ANGLE;
        if (!entry.initialized) {
          entry.initialized = true;
          entry.laneCurrent = pig.lane;
          entry.angleCurrent = pig.progress + START_ANGLE;
          const startAngle = (((pig.progress + START_ANGLE) % FULL_TURN) + FULL_TURN) % FULL_TURN;
          const point = ovalPoint(pig.lane, startAngle);
          entry.current.set(point.x, trackBankY(pig.lane) + 0.02, point.z);
          entry.prevX = point.x;
          entry.prevZ = point.z;
          entry.yaw = tangentYaw(pig.lane, startAngle);
          entry.bank = 0;
        }
      }
      if (snapshot.duelSeq !== lastDuelSeq) {
        lastDuelSeq = snapshot.duelSeq;
        if (snapshot.lastDuel) {
          burstSparks(snapshot.lastDuel.lane, snapshot.lastDuel.progress, snapshot.lastDuel.attackerWins);
        }
      }
      const nowCeremony = snapshot.phase === "finished" && Boolean(snapshot.winner);
      if (nowCeremony && !ceremonyActive) {
        burstConfetti(new THREE.Vector3(0, 0, 0));
        fireworkTimer = 0;
        spawnFireworkBurst();
        spawnFireworkBurst();
      }
      ceremonyActive = nowCeremony;
      podium.visible = nowCeremony && Boolean(snapshot.lastResult);
      if (podium.visible) {
        const places = snapshot.lastResult.places.slice(0, 3);
        podiumEntries.forEach((podiumEntry, slotIndex) => {
          const place = places[slotIndex];
          const pig = place ? snapshot.pigs.find((candidate) => candidate.id === place.id) : null;
          podiumEntry.nameSprite.visible = Boolean(pig);
          podiumEntry.holder.visible = Boolean(pig);
          if (pig && podiumEntry.pigId !== pig.id) {
            if (podiumEntry.model) {
              podiumEntry.holder.remove(podiumEntry.model);
            }
            const built = buildHybrid(pig, snapshot.pigs.indexOf(pig), {
              training: pig.training,
              armor: pig.armor,
              tires: pig.tires,
              engine: pig.engine,
              driver: pig.driver || null,
            });
            // Volle Groesse wie auf der Bahn; eigene Nummern-Sprites aus,
            // das Podest zeigt den Namen bereits ueber dem Schwein.
            built.group.traverse((child) => {
              if (child.isSprite) {
                child.visible = false;
              }
            });
            podiumEntry.holder.add(built.group);
            podiumEntry.model = built.group;
            podiumEntry.pigId = pig.id;
          }
          if (pig) {
            podiumEntry.nameSprite.material.map = podiumNameTexture(pig, snapshot.pigs.indexOf(pig) + 1);
            podiumEntry.nameSprite.material.needsUpdate = true;
          }
        });
      }
      if (!nowCeremony) {
        confetti.visible = false;
      }
    }

    // --- Eigener Render-Loop mit Interpolation ------------------------------------------
    let disposed = false;
    let previousFrameAt = null;
    let elapsed = 0;

    function frame(frameAt) {
      if (disposed) {
        return;
      }
      requestAnimationFrame(frame);
      const delta = previousFrameAt === null ? 0.016 : Math.min(0.1, (frameAt - previousFrameAt) / 1000);
      previousFrameAt = frameAt;
      elapsed += delta;

      // Designer-Vorschau rendert unabhaengig davon, ob die Arena sichtbar ist
      // (bei geoeffnetem Schweine-Tab ist der Arena-Container ausgeblendet).
      if (previewRenderer && previewModel && previewContainer) {
        previewModel.rotation.y += delta * 0.6;
        syncPreviewSize();
        previewRenderer.render(previewScene, previewCamera);
      }

      if (!latest || container.clientWidth === 0) {
        return;
      }
      syncSize();
      const snapshot = latest;
      const blend = 1 - Math.exp(-LERP_RATE * delta);

      // Kamera: ruhiger, tiefer Bird's-Eye-Schwenk ueber das Oval.
      camera.position.set(
        (CAMERA_HOME.x + Math.sin(elapsed * 0.12) * 3) * zoom,
        (CAMERA_HOME.y + Math.sin(elapsed * 0.07) * 1.5) * zoom,
        (CAMERA_HOME.z + Math.cos(elapsed * 0.09) * 2) * zoom,
      );
      camera.lookAt(0, 0, -1);
      scene.fog.near = 70 * zoom;
      scene.fog.far = 170 * zoom;

      for (const pig of snapshot.pigs) {
        const entry = pigs.get(pig.id);
        if (!entry) {
          continue;
        }
        // Weiche Bewegung: Spurwechsel und Winkel werden unabhaengig geglaettet,
        // die Position folgt daraus der Oval-Geometrie — kein seitliches Ruckeln.
        const laneBlend = 1 - Math.exp(-3.4 * delta);
        entry.laneCurrent += (entry.targetLane - entry.laneCurrent) * laneBlend;
        let angleDelta = entry.targetAngle - entry.angleCurrent;
        if (Math.abs(angleDelta) > Math.PI * 3) {
          // Sprung (z. B. Reset): direkt uebernehmen statt zurueckzuspulen.
          entry.angleCurrent = entry.targetAngle;
          angleDelta = 0;
        }
        entry.angleCurrent += angleDelta * blend;
        const angle = ((entry.angleCurrent % FULL_TURN) + FULL_TURN) % FULL_TURN;
        const point = ovalPoint(entry.laneCurrent, angle);
        entry.current.set(point.x, trackBankY(entry.laneCurrent) + 0.02, point.z);
        // Fahrtrichtung aus der tatsaechlichen Bewegung ableiten: Kurven und
        // Spurwechsel ergeben so einen natuerlichen, weichen Lenkwinkel.
        const moveX = point.x - entry.prevX;
        const moveZ = point.z - entry.prevZ;
        if (moveX * moveX + moveZ * moveZ > 1e-8) {
          const moveYaw = Math.atan2(-moveZ, moveX);
          let yawDelta = moveYaw - entry.yaw;
          while (yawDelta > Math.PI) yawDelta -= FULL_TURN;
          while (yawDelta < -Math.PI) yawDelta += FULL_TURN;
          entry.yaw += yawDelta * (1 - Math.exp(-9 * delta));
          // Banking: in die Kurve lehnen, aus der Lenk-aenderung geglaettet.
          const targetBank = Math.max(-0.32, Math.min(0.32, -yawDelta * 1.6));
          entry.bank += (targetBank - entry.bank) * (1 - Math.exp(-5 * delta));
        }
        entry.prevX = point.x;
        entry.prevZ = point.z;
        entry.group.position.copy(entry.current);
        const spinWobble = pig.spinning ? Math.sin(elapsed * 25) * 0.5 : 0;
        entry.group.rotation.order = "YXZ";
        entry.group.rotation.set(
          pig.eliminated ? 1.15 : entry.bank + spinWobble,
          entry.yaw,
          pig.insideBoost && !pig.eliminated ? 0.1 : 0,
        );
        const hop = pig.cheerActive || (ceremonyActive && snapshot.winner === pig.id)
          ? Math.abs(Math.sin(elapsed * 9)) * 0.4
          : 0;
        entry.group.position.y += hop;
        entry.group.visible = !ceremonyActive;
        entry.bodyMaterial.opacity = pig.eliminated ? 0.35 : 1;
        entry.bodyMaterial.transparent = pig.eliminated;
        entry.teamMaterial.emissiveIntensity = pig.insideBoost ? 0.8 : pig.cheerActive ? 0.55 : 0.15;
        entry.brakeLight.visible = Boolean(pig.blocking) && !pig.eliminated;
        entry.boostFlame.visible = Boolean(pig.insideBoost) && !pig.eliminated;

        // Galopp und Rad-Drehung.
        const gait = elapsed * (6 + (pig.speed || 1) * 6);
        entry.legs.forEach((leg, index) => {
          leg.rotation.x = Math.sin(gait + (index % 2 === 0 ? 0 : Math.PI) + Math.floor(index / 2) * 1.6) * 0.7;
        });
        entry.pigBody.position.y = 0.85 + Math.abs(Math.sin(gait)) * 0.07;
        const wheelSpin = (pig.speed || 1) * delta * 9;
        for (const wheel of entry.wheels) {
          wheel.rotation.y += wheelSpin;
        }

        // Charakter-Animation: Schwanz wedeln, Schal flattern, blinzeln,
        // Auspufflammen flackern, gelegentlich aus der Schnauze schnauben.
        const phase = entry.phase * 1.7;
        for (const part of entry.tailParts) {
          const wag = Math.sin(elapsed * 7 + phase) * 0.3;
          if (part.axis === "x") {
            part.mesh.rotation.x = part.base + wag;
          } else {
            part.mesh.rotation.y = part.base + wag;
          }
        }
        if (entry.scarf) {
          entry.scarf.rotation.z = 0.35 + Math.sin(elapsed * 9 + phase) * 0.18;
        }
        const blink = Math.sin(elapsed * 0.8 + phase * 3) > 0.995 ? 0.12 : 1;
        for (const eye of entry.eyes) {
          eye.scale.y = blink;
        }
        entry.flames.forEach((flame, flameIndex) => {
          flame.scale.setScalar(0.75 + 0.45 * Math.abs(Math.sin(elapsed * 21 + flameIndex * 2.1 + phase)));
        });
        if (!pig.eliminated && random() < 0.015) {
          entry.snoutTip.getWorldPosition(smokeVec);
          spawnSmoke(smokeVec.x, smokeVec.y, smokeVec.z, 0.25);
        }

        // Staub hinter dem Wagen.
        if (!pig.eliminated && (pig.speed || 0) > 0.2 && random() < 0.6) {
          const behindX = entry.current.x - Math.cos(entry.yaw) * 1.7;
          const behindZ = entry.current.z + Math.sin(entry.yaw) * 1.7;
          spawnDust(behindX, entry.current.y + 0.15, behindZ);
        }

        // Qualm aus dem Auspuff.
        if (!pig.eliminated && random() < 0.1 + (pig.speed || 0) * 0.12) {
          entry.exhaustTip.getWorldPosition(smokeVec);
          spawnSmoke(smokeVec.x, smokeVec.y, smokeVec.z, 0.7 + (pig.speed || 0) * 0.5);
        }
      }

      // Staub fortschreiben.
      let dustDirty = false;
      for (let index = 0; index < DUST_COUNT; index += 1) {
        if (dustLife[index] <= 0) {
          continue;
        }
        dustLife[index] -= delta;
        dustPositions[index * 3] += dustVelocities[index * 3] * delta;
        dustPositions[index * 3 + 1] += dustVelocities[index * 3 + 1] * delta;
        dustPositions[index * 3 + 2] += dustVelocities[index * 3 + 2] * delta;
        if (dustLife[index] <= 0) {
          dustPositions[index * 3 + 1] = -999;
        }
        dustDirty = true;
      }
      if (dustDirty) {
        dustGeometry.attributes.position.needsUpdate = true;
      }

      // Qualm fortschreiben.
      let smokeDirty = false;
      for (let index = 0; index < SMOKE_COUNT; index += 1) {
        if (smokeLife[index] <= 0) {
          continue;
        }
        smokeLife[index] -= delta;
        smokePositions[index * 3] += smokeVelocities[index * 3] * delta;
        smokePositions[index * 3 + 1] += smokeVelocities[index * 3 + 1] * delta;
        smokePositions[index * 3 + 2] += smokeVelocities[index * 3 + 2] * delta;
        smokeVelocities[index * 3 + 1] += 0.2 * delta;
        if (smokeLife[index] <= 0) {
          smokePositions[index * 3 + 1] = -999;
        }
        smokeDirty = true;
      }
      if (smokeDirty) {
        smokeGeometry.attributes.position.needsUpdate = true;
      }

      // Feuer ueber dem brennenden Reifen.
      fireTimer += delta;
      while (fireTimer > 0.04) {
        fireTimer -= 0.04;
        spawnFire();
      }
      let fireDirty = false;
      for (let index = 0; index < FIRE_COUNT; index += 1) {
        if (fireLife[index] <= 0) {
          continue;
        }
        fireLife[index] -= delta;
        firePositions[index * 3] += fireVelocities[index * 3] * delta;
        firePositions[index * 3 + 1] += fireVelocities[index * 3 + 1] * delta;
        firePositions[index * 3 + 2] += fireVelocities[index * 3 + 2] * delta;
        fireVelocities[index * 3 + 1] += 0.6 * delta;
        if (fireLife[index] <= 0) {
          firePositions[index * 3 + 1] = -999;
        }
        fireDirty = true;
      }
      if (fireDirty) {
        fireGeometry.attributes.position.needsUpdate = true;
      }
      fireLight.intensity = 1.4 + Math.abs(Math.sin(elapsed * 7.3)) * 0.9;
      fireGlowDisc.material.opacity = 0.4 + Math.abs(Math.sin(elapsed * 5.1)) * 0.25;

      // Duell-Funken fortschreiben.
      if (sparkLife > 0) {
        sparkLife -= delta;
        for (let index = 0; index < SPARK_COUNT; index += 1) {
          sparkVelocities[index * 3 + 1] -= 9.8 * delta;
          sparkPositions[index * 3] += sparkVelocities[index * 3] * delta;
          sparkPositions[index * 3 + 1] = Math.max(0.05, sparkPositions[index * 3 + 1] + sparkVelocities[index * 3 + 1] * delta);
          sparkPositions[index * 3 + 2] += sparkVelocities[index * 3 + 2] * delta;
        }
        sparkGeometry.attributes.position.needsUpdate = true;
        sparkMaterial.opacity = Math.max(0, sparkLife / SPARK_LIFE);
        sparks.visible = sparkLife > 0;
      }

      // Konfetti waehrend der Siegerehrung.
      if (ceremonyActive && confetti.visible) {
        for (let index = 0; index < CONFETTI_COUNT; index += 1) {
          confettiPositions[index * 3] += confettiVelocities[index * 3] * delta;
          confettiPositions[index * 3 + 1] += confettiVelocities[index * 3 + 1] * delta;
          confettiPositions[index * 3 + 2] += confettiVelocities[index * 3 + 2] * delta;
          if (confettiPositions[index * 3 + 1] < 0.1) {
            confettiPositions[index * 3 + 1] = 6 + random() * 3;
          }
        }
        confettiGeometry.attributes.position.needsUpdate = true;
      }

      // Podest-Schweine huepfen waehrend der Siegerehrung.
      if (podium.visible) {
        podiumEntries.forEach((podiumEntry, slotIndex) => {
          if (!podiumEntry.model) {
            return;
          }
          const hopHeight = slotIndex === 0 ? 0.45 : 0.22;
          podiumEntry.model.position.y =
            Math.abs(Math.sin(elapsed * (slotIndex === 0 ? 7 : 5) + slotIndex * 1.7)) * hopHeight;
        });
      }

      // Feuerwerk ueber dem Podest waehrend der Siegerehrung.
      if (ceremonyActive) {
        fireworkTimer += delta;
        while (fireworkTimer > 0.45) {
          fireworkTimer -= 0.45;
          spawnFireworkBurst();
        }
      }
      let fireworkDirty = false;
      for (let index = 0; index < FIREWORK_COUNT; index += 1) {
        if (fireworkLife[index] <= 0) {
          continue;
        }
        fireworkLife[index] -= delta;
        fireworkVelocities[index * 3 + 1] -= 2.6 * delta;
        fireworkPositions[index * 3] += fireworkVelocities[index * 3] * delta;
        fireworkPositions[index * 3 + 1] += fireworkVelocities[index * 3 + 1] * delta;
        fireworkPositions[index * 3 + 2] += fireworkVelocities[index * 3 + 2] * delta;
        // Additive Mischung: Farbe ausblenden laesst die Funken verhauchen.
        const fade = Math.max(0, fireworkLife[index] / fireworkMaxLife[index]);
        fireworkColors[index * 3] = fireworkBaseColors[index * 3] * fade;
        fireworkColors[index * 3 + 1] = fireworkBaseColors[index * 3 + 1] * fade;
        fireworkColors[index * 3 + 2] = fireworkBaseColors[index * 3 + 2] * fade;
        if (fireworkLife[index] <= 0) {
          fireworkPositions[index * 3 + 1] = -999;
        }
        fireworkDirty = true;
      }
      if (fireworkDirty) {
        fireworkGeometry.attributes.position.needsUpdate = true;
        fireworkGeometry.attributes.color.needsUpdate = true;
      }

      // Gelbphase: Streifen und Warnlichter pulsieren gelb.
      const caution = Boolean(snapshot.cautionActive);
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8);
      laneLineMaterials.forEach((material, index) => {
        if (index === 0) {
          material.color.set(caution ? 0xffcc33 : 0xffcc33);
        } else if (index === laneLineMaterials.length - 1) {
          material.color.set(caution ? 0xffcc33 : 0xf0f0e8);
        } else {
          material.color.set(caution ? 0xffcc33 : 0xd8d8d0);
        }
      });
      for (const light of cautionLights) {
        light.intensity = caution ? 1.2 + pulse * 1.6 : 0;
      }

      // Funkmast blinkt.
      mastLight.material.emissiveIntensity = 1 + Math.abs(Math.sin(elapsed * 2.2)) * 2.5;

      // Publikum wippt mit, bei der Siegerehrung springt es.
      updateCrowd(elapsed, ceremonyActive);
      updateArenaFX(elapsed, delta);

      // Schrott-Anzeigetafel im Infield + Warnleuchte. Die Tafel wechselt
      // alle paar Sekunden ihre Ansicht (Stand, Renninfo, Tempo ...).
      boardViewTimer += delta;
      if (boardViewTimer >= BOARD_VIEW_SECONDS) {
        boardViewTimer = 0;
        boardViewIndex += 1;
      }
      drawBoard(snapshot, elapsed);
      beaconMaterial.emissive.setHex(caution ? 0xff2a2a : 0xffaa33);
      beaconMaterial.emissiveIntensity = caution
        ? 2 + Math.abs(Math.sin(elapsed * 9)) * 3
        : 1.4 + Math.abs(Math.sin(elapsed * 2.5)) * 1.2;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);

    // --- Designer-Vorschau: echtes 3D-Modell des konkreten Rennscheins ------
    // Eigener kleiner Renderer mit Turntable-Kamera; race-view.js haengt die
    // Canvas in den Schweine-Tab und aktualisiert bei Setup-Aenderungen.
    let previewRenderer = null;
    let previewScene = null;
    let previewCamera = null;
    let previewModel = null;
    let previewContainer = null;
    let previewPigId = null;
    let previewSetupSig = "";

    function ensurePreviewRenderer() {
      if (previewRenderer) {
        return true;
      }
      try {
        previewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        previewRenderer.setPixelRatio(Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2));
        previewRenderer.setClearColor(0x000000, 0);
        previewScene = new THREE.Scene();
        previewCamera = new THREE.PerspectiveCamera(32, 4 / 3, 0.1, 100);
        // Weiter zurueck als frueher: die Buehne ist jetzt vollbild gross,
        // das ganze Schwein mit Streitwagen muss ins Bild passen.
        previewCamera.position.set(3.4, 2.3, 4.6);
        previewCamera.lookAt(0, 0.95, 0);
        previewScene.add(new THREE.HemisphereLight(0xfff2e0, 0x203028, 1.15));
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
        keyLight.position.set(4, 6, 5);
        previewScene.add(keyLight);
        const rimLight = new THREE.DirectionalLight(0xffd27a, 0.55);
        rimLight.position.set(-5, 3, -4);
        previewScene.add(rimLight);
        const floor = new THREE.Mesh(
          new THREE.CircleGeometry(2.7, 32),
          new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1 }),
        );
        floor.rotation.x = -Math.PI / 2;
        previewScene.add(floor);
        return true;
      } catch (error) {
        previewRenderer = null;
        return false;
      }
    }

    function syncPreviewSize() {
      if (!previewRenderer || !previewContainer) {
        return;
      }
      const width = Math.max(1, previewContainer.clientWidth || 480);
      const height = Math.max(1, previewContainer.clientHeight || 260);
      previewRenderer.setSize(width, height, false);
      previewCamera.aspect = width / height;
      // Schwein nach links ruecken: die rechte Seite wird von der Stats-Leiste
      // ueberblendet, dafuer wandert das Sichtfenster nach rechts.
      previewCamera.setViewOffset(width, height, Math.round(width * 0.18), 0, width, height);
      previewCamera.updateProjectionMatrix();
    }

    function rebuildPreview(pig, setup) {
      if (previewModel) {
        previewScene.remove(previewModel);
        previewModel = null;
      }
      const built = buildHybrid(pig, pig.index || 0, setup || {});
      // buildHybrid haengt die Gruppe an die Arena-Szene; fuer die Vorschau umhaengen.
      scene.remove(built.group);
      built.group.scale.set(1.05, 1.05, 1.05);
      // Nummer-Sprite ausblenden: die Panel-Ueberschrift zeigt die Nummer bereits.
      built.group.traverse((object) => {
        if (object.isSprite) {
          object.visible = false;
        }
      });
      previewScene.add(built.group);
      previewModel = built.group;
      previewPigId = pig.id;
      previewSetupSig = JSON.stringify(setup || {});
    }

    function mountPreview(container, pig, setup) {
      if (!container || !pig || !ensurePreviewRenderer()) {
        return false;
      }
      previewContainer = container;
      const canvas = previewRenderer.domElement;
      canvas.className = "race-preview-canvas";
      if (canvas.parentNode !== container) {
        container.appendChild(canvas);
      }
      rebuildPreview(pig, setup);
      syncPreviewSize();
      return true;
    }

    function updatePreview(pig, setup) {
      if (!previewRenderer || !previewContainer || !pig) {
        return;
      }
      const sig = JSON.stringify(setup || {});
      if (previewPigId !== pig.id || sig !== previewSetupSig) {
        rebuildPreview(pig, setup);
      }
    }

    function unmountPreview() {
      if (previewRenderer && previewRenderer.domElement.parentNode) {
        previewRenderer.domElement.parentNode.removeChild(previewRenderer.domElement);
      }
      previewContainer = null;
      previewPigId = null;
      previewSetupSig = "";
      if (previewModel && previewScene) {
        previewScene.remove(previewModel);
        previewModel = null;
      }
    }

    function dispose() {
      disposed = true;
      container.removeEventListener("wheel", onWheel);
      unmountPreview();
      if (previewRenderer) {
        previewRenderer.dispose();
        previewRenderer = null;
      }
      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    }

    function toggle() {}

    // Debug-Zugriff fuer Verifikation.
    function debug() {
      const canvas = renderer.domElement;
      const rect = canvas.getBoundingClientRect();
      return {
        canvasRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        pigCount: pigs.size,
        sparksVisible: sparks.visible,
        confettiVisible: confetti.visible,
        fireworkAlive: Array.from(fireworkLife).filter((life) => life > 0).length,
        podiumScales: podiumEntries.map((podiumEntry) => (podiumEntry.model ? podiumEntry.model.scale.x : null)),
        trackPigsVisible: Array.from(pigs.values()).filter((entry) => entry.group.visible).length,
        statusText: boardHeadline,
        ceremonyActive,
        podiumVisible: podium.visible,
        previewMounted: Boolean(previewModel),
        cameraPosition: camera.position.toArray(),
        preview: previewRenderer ? {
          container: Boolean(previewContainer),
          sceneChildren: previewScene ? previewScene.children.length : -1,
          modelPos: previewModel ? previewModel.position.toArray() : null,
          modelScale: previewModel ? previewModel.scale.toArray() : null,
          modelVisible: previewModel ? previewModel.visible : null,
          modelChildren: previewModel ? previewModel.children.length : -1,
          calls: previewRenderer.info.render.calls,
          triangles: previewRenderer.info.render.triangles,
          aspect: previewCamera ? previewCamera.aspect : null,
          camPos: previewCamera ? previewCamera.position.toArray() : null,
          canvasSize: [previewRenderer.domElement.width, previewRenderer.domElement.height],
          ctxLost: previewRenderer.getContext().isContextLost(),
        } : null,
      };
    }

    return { enabled: true, render, dispose, toggle, debug, mountPreview, updatePreview, unmountPreview };
  }

  return {
    createStadium,
    laneRadii3D,
    ovalPoint,
    tangentYaw,
    trackBankY,
    connectionLostAt,
    BOARD_REFRESH_HZ,
    CONNECTION_LOST_REFRESH_HZ,
    CONNECTION_LOST_FIRST_SECONDS,
    CONNECTION_LOST_INTERVAL_SECONDS,
    CONNECTION_LOST_DURATION_SECONDS,
  };
});
