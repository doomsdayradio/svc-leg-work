(function attachKillCoin3D(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.KillCoin3D = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createKillCoin3DModule() {
  "use strict";

  // 3D-Nagelbrett fuer den Doomsday Kill Coin (three.js): Holzbrett-
  // Rueckwand, metallene Naegel mit Schaft und Teller-Kopf in zehn Reihen
  // (krumme Naegel haengen sichtbar in ihre Bierichtung), Messerspitze in
  // der Mitte und zwei Behaelter mit farbigem Glow (links orange-rot,
  // rechts giftgruen).
  // Der Coin traegt die Kill-Coin-Textur und faellt entlang der vom
  // Spiel vorgegebene Pfad-Wegpunkte: x linear, y mit Gravitations-
  // Beschleunigung plus abklingende Hüpfer an jedem Nagel. Ein eigener
  // rAF-Loop rendert zeitgesteuert (Snapshot liefert spawnedAt/progress).
  // Ohne THREE, WebGL oder KillCoinGame wird ein No-op-Stub geliefert.

  const SPACING = 1.05; // Welt-Einheiten pro Nagel-Abstand (x)
  const ROW_HEIGHT = 0.95; // Welt-Einheiten pro Reihe (y)
  const COIN_RADIUS = 0.4;
  const COIN_THICKNESS = 0.09;
  const PEG_RADIUS = 0.09;
  const PEG_LENGTH = 0.5;
  const BOARD_TOP_Y = 4.6; // Welt-y der ersten Nagelreihe
  const HOP_HEIGHT = 0.18; // Hüpfer nach Nagelkontakt (Brett-Einheiten)
  const COIN_Z = 0.55; // Coin schwebt vor dem Backplate
  const LEFT_COLOR = 0xff6a3d;
  const RIGHT_COLOR = 0xa8ff60;

  // Welt-y einer Brett-y-Position (Brett-y waechst nach unten).
  function boardYtoWorld(y) {
    return BOARD_TOP_Y - y * ROW_HEIGHT;
  }

  function createBoard(options) {
    const { container, KillCoinGame } = options || {};
    const stub = { enabled: false, render() {}, dispose() {} };

    const Game = KillCoinGame
      || (typeof globalThis !== "undefined" && globalThis.KillCoinGame ? globalThis.KillCoinGame : null);
    if (typeof THREE === "undefined" || !container || !Game) {
      return stub;
    }

    let renderer = null;
    let canvas = null;
    try {
      canvas = document.createElement("canvas");
      canvas.className = "killcoin-3d-canvas";
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      renderer.setClearColor(0x070a08, 1);
      renderer.setPixelRatio(Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1));
      container.appendChild(canvas);
    } catch (error) {
      return stub;
    }

    const ROWS = Game.ROWS;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x070a08, 24, 46);
    const camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 120);

    // Rand 1.2 statt 1.7: bei ROWS=11 bleibt die Brettbreite exakt wie
    // zuvor bei ROWS=10 mit Rand 1.7 (je 6.7 Brett-Einheiten pro Seite).
    const halfWidth = (ROWS / 2 + 1.2) * SPACING;
    const restY = boardYtoWorld(ROWS + 1.4); // Ende des Fallpfads (Brett-y)
    // Behaelter: gross genug fuer Stapel aus liegendem Coins.
    const binFloorY = restY - COIN_RADIUS - 0.07;
    const binInnerX = 0.18;
    const binOuterX = halfWidth - 0.25;
    const binWidth = binOuterX - binInnerX;
    const binCenterX = (binOuterX + binInnerX) / 2;
    const binDepth = 2.4;
    const binHeight = 1.5;
    // Platte und Rahmen reichen bis unter die (hoheren) Behaelter.
    const plateTop = BOARD_TOP_Y + 1.2 * ROW_HEIGHT + 0.4;
    const plateBottom = binFloorY - 0.45;
    const plateHeight = plateTop - plateBottom;
    const centerY = (plateTop + plateBottom) / 2;
    // Kamera so weit zurueck, dass das Brett mit Rand ins Bild passt.
    const fitDistance = (plateHeight * 1.18) / (2 * Math.tan((42 * Math.PI) / 360));
    camera.position.set(0, centerY + 0.4, fitDistance);
    camera.lookAt(0, centerY - 0.2, 0);

    // Perspektive leicht nach links/rechts drehbar (reine Sicht, kein
    // Einfluss auf das Spiel): Ziehen mit Maus/Finger rotiert die Kamera um
    // die Brettmitte, Doppelklick setzt die Sicht zurueck.
    const YAW_LIMIT = 0.38; // ca. 22 Grad pro Seite
    let yawTarget = 0;
    let yawCurrent = 0;
    let dragState = null;

    scene.add(new THREE.AmbientLight(0xcfd4dc, 0.5));
    const keyLight = new THREE.DirectionalLight(0xfff0dd, 1.05);
    keyLight.position.set(4, 8, 10);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x88aaff, 0.35);
    rimLight.position.set(-6, 3, -4);
    scene.add(rimLight);

    // Holzbrett-Textur fuer die Rueckwand: vertikale Bohlen mit Maserung,
    // Fugen, Astknoten und gebrauchter Vignette.
    function makeWoodTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const context = canvas.getContext("2d");
      const planks = 6;
      const plankWidth = 512 / planks;
      const tones = ["#6b4a2f", "#755234", "#5f4028", "#7d5a38", "#684629", "#715032"];
      for (let plank = 0; plank < planks; plank += 1) {
        const x = plank * plankWidth;
        context.fillStyle = tones[plank % tones.length];
        context.fillRect(x, 0, plankWidth, 512);
        for (let grain = 0; grain < 14; grain += 1) {
          const gx = x + 4 + ((grain * 37 + plank * 11) % (plankWidth - 8));
          context.strokeStyle = grain % 3 === 0 ? "rgba(30, 18, 8, 0.35)" : "rgba(30, 18, 8, 0.18)";
          context.lineWidth = 1 + (grain % 2);
          context.beginPath();
          for (let y = 0; y <= 512; y += 16) {
            const wobble = Math.sin(y * 0.03 + grain * 1.7 + plank) * 3;
            if (y === 0) {
              context.moveTo(gx + wobble, y);
            } else {
              context.lineTo(gx + wobble, y);
            }
          }
          context.stroke();
        }
        context.fillStyle = "rgba(20, 12, 6, 0.85)";
        context.fillRect(x + plankWidth - 2, 0, 2, 512);
      }
      for (const [kx, ky, kr] of [[90, 140, 16], [300, 380, 12], [430, 90, 10], [180, 460, 14]]) {
        for (let ring = kr; ring > 2; ring -= 3) {
          context.strokeStyle = `rgba(40, 24, 12, ${(0.5 - ring * 0.02).toFixed(3)})`;
          context.lineWidth = 2;
          context.beginPath();
          context.ellipse(kx, ky, ring, ring * 0.62, 0.3, 0, Math.PI * 2);
          context.stroke();
        }
        context.fillStyle = "rgba(30, 18, 8, 0.9)";
        context.beginPath();
        context.ellipse(kx, ky, 3.5, 2.4, 0.3, 0, Math.PI * 2);
        context.fill();
      }
      const vignette = context.createRadialGradient(256, 256, 120, 256, 256, 380);
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(1, "rgba(0, 0, 0, 0.35)");
      context.fillStyle = vignette;
      context.fillRect(0, 0, 512, 512);
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 4;
      if (THREE.sRGBEncoding) {
        texture.encoding = THREE.sRGBEncoding;
      }
      return texture;
    }

    // --- Backplate und Rahmen --------------------------------------------
    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(halfWidth * 2 + 0.5, plateHeight + 0.5, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.95, metalness: 0.3 }),
    );
    frameMesh.position.set(0, centerY, -0.5);
    scene.add(frameMesh);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(halfWidth * 2, plateHeight, 0.25),
      new THREE.MeshStandardMaterial({
        map: makeWoodTexture(), roughness: 0.85, metalness: 0.05,
      }),
    );
    plate.position.set(0, centerY, -0.32);
    scene.add(plate);

    // --- Naegel -----------------------------------------------------------
    // Echte Nagel-Optik: duenderer Schaft, Teller-Kopf mit leichter Woelbung.
    // Krumme Naegel (Game.nailBend) neigen sich sichtbar in ihre Bierichtung.
    const nailShaftGeometry = new THREE.CylinderGeometry(PEG_RADIUS * 0.5, PEG_RADIUS * 0.5, PEG_LENGTH, 10);
    nailShaftGeometry.rotateX(Math.PI / 2);
    const nailHeadGeometry = new THREE.CylinderGeometry(PEG_RADIUS * 1.35, PEG_RADIUS * 1.35, 0.07, 14);
    nailHeadGeometry.rotateX(Math.PI / 2);
    const nailDomeGeometry = new THREE.SphereGeometry(PEG_RADIUS * 1.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    nailDomeGeometry.rotateX(Math.PI / 2);
    const nailMaterial = new THREE.MeshStandardMaterial({
      color: 0xb9bec7, roughness: 0.32, metalness: 0.88, emissive: 0x14161a,
    });
    const nailMaterialWorn = new THREE.MeshStandardMaterial({
      color: 0x8f8578, roughness: 0.5, metalness: 0.75, emissive: 0x100e0c,
    });
    // Weicher Kontakt-Schatten hinter jedem Nagel (erdet ihn auf dem Holz).
    const nailShadowTexture = (() => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext("2d");
      const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
      gradient.addColorStop(0, "rgba(0, 0, 0, 0.55)");
      gradient.addColorStop(0.6, "rgba(0, 0, 0, 0.25)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(canvas);
    })();
    const nailShadowGeometry = new THREE.PlaneGeometry(PEG_RADIUS * 4.2, PEG_RADIUS * 4.2);
    const nailShadowMaterial = new THREE.MeshBasicMaterial({
      map: nailShadowTexture, transparent: true, opacity: 0.5, depthWrite: false,
    });
    for (let row = 0; row < ROWS; row += 1) {
      for (let index = 0; index <= row; index += 1) {
        const bend = typeof Game.nailBend === "function" ? Game.nailBend(row, index) : 0;
        const material = (row * 7 + index * 13) % 5 === 0 ? nailMaterialWorn : nailMaterial;
        const shadow = new THREE.Mesh(nailShadowGeometry, nailShadowMaterial);
        shadow.position.set((index - row / 2) * SPACING, boardYtoWorld(row), -0.18);
        scene.add(shadow);
        const nail = new THREE.Group();
        nail.position.set((index - row / 2) * SPACING, boardYtoWorld(row), -0.32);
        const shaft = new THREE.Mesh(nailShaftGeometry, material);
        shaft.position.z = PEG_LENGTH / 2;
        nail.add(shaft);
        const head = new THREE.Mesh(nailHeadGeometry, material);
        head.position.z = PEG_LENGTH + 0.035;
        nail.add(head);
        const dome = new THREE.Mesh(nailDomeGeometry, material);
        dome.position.z = PEG_LENGTH + 0.07;
        nail.add(dome);
        if (bend !== 0) {
          // Um die y-Achse kippen: die Nagelspitze zeigt in Bierichtung.
          nail.rotation.y = bend * 0.45;
        }
        scene.add(nail);
      }
    }

    // --- Messerspitze (Wedge) unter der letzten Reihe ---------------------
    const wedgeY = boardYtoWorld(ROWS + 0.55);
    const wedge = new THREE.Mesh(
      new THREE.ConeGeometry(0.3, 0.85, 4),
      new THREE.MeshStandardMaterial({
        color: 0x3a3f46, roughness: 0.4, metalness: 0.85, emissive: 0x1a0d08,
      }),
    );
    wedge.position.set(0, wedgeY, 0.1);
    wedge.rotation.y = Math.PI / 4;
    scene.add(wedge);

    // Glow-Textur (radialer Verlauf) fuer Halo, Schweif, Funken und Fontänen.
    function makeGlowTexture() {
      const size = 128;
      const glowCanvas = document.createElement("canvas");
      glowCanvas.width = size;
      glowCanvas.height = size;
      const glowCtx = glowCanvas.getContext("2d");
      const gradient = glowCtx.createRadialGradient(
        size / 2, size / 2, 0, size / 2, size / 2, size / 2,
      );
      gradient.addColorStop(0, "rgba(255, 224, 140, 0.5)");
      gradient.addColorStop(0.4, "rgba(255, 184, 64, 0.16)");
      gradient.addColorStop(1, "rgba(255, 150, 40, 0)");
      glowCtx.fillStyle = gradient;
      glowCtx.fillRect(0, 0, size, size);
      return new THREE.CanvasTexture(glowCanvas);
    }
    const glowTexture = makeGlowTexture();

    // --- Behaelter --------------------------------------------------------
    const steelMaterial = new THREE.MeshStandardMaterial({
      color: 0x3a4048, roughness: 0.5, metalness: 0.8,
    });

    function buildBin(side) {
      const sign = side === "left" ? -1 : 1;
      const color = side === "left" ? LEFT_COLOR : RIGHT_COLOR;
      const group = new THREE.Group();
      const strips = [];
      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(binWidth, 0.12, binDepth),
        steelMaterial,
      );
      floor.position.set(sign * binCenterX, binFloorY, 0.35);
      group.add(floor);
      for (const wallX of [binInnerX, binOuterX]) {
        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, binHeight, binDepth),
          steelMaterial,
        );
        wall.position.set(sign * wallX, binFloorY + binHeight / 2, 0.35);
        group.add(wall);
        // Leuchtkante oben auf der Wand (atmet im Idle).
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.05, binDepth),
          new THREE.MeshBasicMaterial({ color, transparent: true }),
        );
        strip.position.set(sign * wallX, binFloorY + binHeight + 0.03, 0.35);
        group.add(strip);
        strips.push(strip);
      }
      // Boden-Glow.
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(binWidth - 0.2, binDepth - 0.3),
        new THREE.MeshBasicMaterial({
          color, transparent: true, opacity: 0.07, depthWrite: false,
        }),
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(sign * binCenterX, binFloorY + 0.07, 0.35);
      group.add(glow);
      // Punktlicht ueber dem Behaelter (flackert bei Landung).
      const light = new THREE.PointLight(color, 0.25, 7);
      light.position.set(sign * binCenterX, binFloorY + binHeight + 0.5, 1.4);
      group.add(light);
      // Lande-Animation: Fontäne aus Glow-Sprites in der Seitenfarbe.
      const fountain = [];
      for (let index = 0; index < 16; index += 1) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTexture, color, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        sprite.scale.set(0.3, 0.3, 1);
        sprite.visible = false;
        scene.add(sprite);
        fountain.push({ sprite, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1 });
      }
      // Schockwellenring auf dem Behälterboden.
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 0.85, 32),
        new THREE.MeshBasicMaterial({
          color, transparent: true, opacity: 0, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(sign * binCenterX, binFloorY + 0.09, 0.35);
      ring.visible = false;
      scene.add(ring);
      scene.add(group);
      return {
        light, glow, strips, fountain, ring, ringLife: 0,
        color, centerX: sign * binCenterX, floorY: binFloorY, width: binWidth,
      };
    }

    const leftBin = buildBin("left");
    const rightBin = buildBin("right");

    // --- Grosser Countdown hinter den Naegeln ------------------------------
    // Eine leuchtende Textur-Ebene liegt auf dem Backplate (z=-0.15), also
    // HINTER den Nagelkoepfen (vordere Kante z=0.18) und hinter dem Coin
    // (z=0.55): die Zahl glaeht gross durch das Nagelfeld hindurch.
    const countdownCanvas = document.createElement("canvas");
    countdownCanvas.width = 512;
    countdownCanvas.height = 256;
    const countdownCtx = countdownCanvas.getContext("2d");
    const countdownTexture = new THREE.CanvasTexture(countdownCanvas);
    const countdownMaterial = new THREE.MeshBasicMaterial({
      map: countdownTexture, transparent: true, opacity: 0.9, depthWrite: false,
    });
    const countdownPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(halfWidth * 1.5, halfWidth * 0.75),
      countdownMaterial,
    );
    countdownPlane.position.set(0, boardYtoWorld(ROWS / 2), -0.15);
    scene.add(countdownPlane);
    let countdownSig = null;

    function paintCountdown(main, caption, color) {
      countdownCtx.clearRect(0, 0, 512, 256);
      countdownCtx.textAlign = "center";
      countdownCtx.textBaseline = "middle";
      countdownCtx.shadowColor = color;
      countdownCtx.shadowBlur = 34;
      countdownCtx.fillStyle = color;
      countdownCtx.font = "bold 150px monospace";
      countdownCtx.fillText(main, 256, 116);
      countdownCtx.shadowBlur = 0;
      countdownCtx.font = "bold 26px monospace";
      countdownCtx.fillStyle = "rgba(200, 216, 206, 0.75)";
      countdownCtx.fillText(caption, 256, 220);
      countdownTexture.needsUpdate = true;
    }

    function updateCountdown(now) {
      const snapshot = latest;
      if (!snapshot) {
        return;
      }
      // Waerend des Falls kein Counter — der fallende Coin ist die Anzeige.
      // Erst nach der Landung zaehlt die Tafel bis zum naechsten Coin.
      if (snapshot.activeCoin) {
        countdownPlane.visible = false;
        countdownSig = null;
        return;
      }
      countdownPlane.visible = true;
      const nextIn = snapshot.nextCoinIn;
      const main = nextIn === null ? "–" : String(Math.ceil(nextIn));
      const caption = "NÄCHSTER COIN";
      const color = "#f6c85f";
      const sig = `${main}|${caption}|${color}`;
      if (sig !== countdownSig) {
        countdownSig = sig;
        paintCountdown(main, caption, color);
      }
      countdownMaterial.opacity = 0.9;
    }

    // --- Coin -------------------------------------------------------------
    // Der fallende Coin ist bewusst groesser, heller und von Glow, Licht
    // und Schweif begleitet — sonst geht er vor dem dunklen Backplate unter.
    const FALL_SCALE = 1.15;
    const coin = new THREE.Group();
    coin.scale.setScalar(FALL_SCALE);
    const edge = new THREE.Mesh(
      new THREE.CylinderGeometry(COIN_RADIUS, COIN_RADIUS, COIN_THICKNESS, 40, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x9a8a6a, roughness: 0.35, metalness: 0.9, emissive: 0x1a1408,
      }),
    );
    edge.rotation.x = Math.PI / 2;
    coin.add(edge);

    // Textur: Bild kreisrund maskiert auf ein Canvas malen (weisse Ecken
    // des PNG verschwinden so), Platzhalter bis das Bild geladen ist.
    const textureSize = 512;
    const textureCanvas = document.createElement("canvas");
    textureCanvas.width = textureSize;
    textureCanvas.height = textureSize;
    const textureCtx = textureCanvas.getContext("2d");
    function paintCoin(image) {
      textureCtx.clearRect(0, 0, textureSize, textureSize);
      textureCtx.save();
      textureCtx.beginPath();
      textureCtx.arc(textureSize / 2, textureSize / 2, textureSize / 2 - 4, 0, Math.PI * 2);
      textureCtx.clip();
      if (image) {
        textureCtx.drawImage(image, 0, 0, textureSize, textureSize);
      } else {
        const gradient = textureCtx.createRadialGradient(
          textureSize / 2, textureSize / 2, 10,
          textureSize / 2, textureSize / 2, textureSize / 2,
        );
        gradient.addColorStop(0, "#8a8f98");
        gradient.addColorStop(1, "#3a3f46");
        textureCtx.fillStyle = gradient;
        textureCtx.fillRect(0, 0, textureSize, textureSize);
      }
      textureCtx.restore();
    }
    paintCoin(null);
    const coinTexture = new THREE.CanvasTexture(textureCanvas);
    coinTexture.anisotropy = 4;
    if (typeof Image === "function") {
      const image = new Image();
      image.onload = () => {
        paintCoin(image);
        coinTexture.needsUpdate = true;
      };
      image.src = "killcoin.png";
    }
    const faceMaterial = new THREE.MeshStandardMaterial({
      map: coinTexture, transparent: true, roughness: 0.35, metalness: 0.55,
      emissive: 0x151515,
    });
    // Der fallende Coin leuchtet waermer als die liegenden Stapel-Coins.
    const fallFaceMaterial = faceMaterial.clone();
    fallFaceMaterial.emissive = new THREE.Color(0x3a2c10);
    fallFaceMaterial.emissiveIntensity = 0.45;
    const faceGeometry = new THREE.CircleGeometry(COIN_RADIUS, 40);
    const front = new THREE.Mesh(faceGeometry, fallFaceMaterial);
    front.position.z = COIN_THICKNESS / 2;
    coin.add(front);
    const back = new THREE.Mesh(faceGeometry, fallFaceMaterial);
    back.position.z = -COIN_THICKNESS / 2;
    back.rotation.y = Math.PI;
    coin.add(back);

    // Halo um den fallenden Coin (additiv, folgt als Kind automatisch).
    const coinGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: 0xffc860, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    coinGlow.scale.set(1.5 / FALL_SCALE, 1.5 / FALL_SCALE, 1);
    coin.add(coinGlow);

    // Punktlicht am Coin: erhellt die Naegel, an denen er vorbeifällt.
    const coinLight = new THREE.PointLight(0xffcf7a, 0.8, 5);
    coinLight.position.set(0, 0, 0.6);
    coin.add(coinLight);

    coin.visible = false;
    scene.add(coin);

    // Schweif: verblassende Glow-Sprites an den letzten Positionen.
    const TRAIL_LENGTH = 18;
    const trailSprites = [];
    for (let index = 0; index < TRAIL_LENGTH; index += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture, color: 0xffb040, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sprite.scale.set(0.4, 0.4, 1);
      sprite.visible = false;
      scene.add(sprite);
      trailSprites.push(sprite);
    }
    const trailPositions = [];

    // Funken bei Nagelkontakt: kurze radiale Ausbrueche am Coin.
    const SPARK_COUNT = 24;
    const sparks = [];
    for (let index = 0; index < SPARK_COUNT; index += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture, color: 0xffe08a, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sprite.scale.set(0.16, 0.16, 1);
      sprite.visible = false;
      scene.add(sprite);
      sparks.push({ sprite, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5 });
    }
    let sparkCursor = 0;

    function spawnSparks(x, y, z, count) {
      for (let index = 0; index < count; index += 1) {
        const spark = sparks[sparkCursor % sparks.length];
        sparkCursor += 1;
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.2 + Math.random() * 2.2;
        spark.vx = Math.cos(angle) * speed;
        spark.vy = Math.abs(Math.sin(angle)) * speed + 0.8;
        spark.vz = (Math.random() - 0.5) * 1.5;
        spark.life = spark.maxLife = 0.35 + Math.random() * 0.3;
        spark.sprite.position.set(x, y, z);
        spark.sprite.material.opacity = 1;
        spark.sprite.visible = true;
      }
    }

    function updateSparks(dt) {
      for (const spark of sparks) {
        if (spark.life <= 0) {
          continue;
        }
        spark.life -= dt;
        spark.vy -= 9 * dt;
        spark.sprite.position.x += spark.vx * dt;
        spark.sprite.position.y += spark.vy * dt;
        spark.sprite.position.z += spark.vz * dt;
        spark.sprite.material.opacity = Math.max(0, spark.life / spark.maxLife);
        if (spark.life <= 0) {
          spark.sprite.visible = false;
        }
      }
    }

    // --- Liegende Coins: Stapel in den Behaeltern -------------------------
    // Jeder gelandete Coin bleibt flach liegend im Behaelter seiner Seite
    // liegen. Pro Seite stapeln sich bis zu MAX_COLUMNS Saeulen zu je
    // STACK_SIZE Coins; der elfte Coin beginnt eine neue Saeule daneben.
    // Als InstancedMesh gezeichnet (Kante + Oberseite), damit hunderte
    // liegender Coins nur zwei Draw-Calls kosten.
    const MAX_COLUMNS = 6;
    const REST_CAP = MAX_COLUMNS * Game.STACK_SIZE; // sichtbare Coins pro Seite
    const COLUMN_PITCH = 0.9; // Achsabstand benachbarter Saeulen
    const LEVEL_PITCH = COIN_THICKNESS + 0.02; // Lagenhoehe im Stapel
    const REST_Z = 0.35; // mittig in der Behaelter-Tiefe

    const restEdgeGeometry = new THREE.CylinderGeometry(
      COIN_RADIUS, COIN_RADIUS, COIN_THICKNESS, 24, 1, true,
    );
    const restFaceGeometry = new THREE.CircleGeometry(COIN_RADIUS, 24);
    restFaceGeometry.rotateX(-Math.PI / 2); // Oberseite zeigt nach oben
    const restEdgeMaterial = new THREE.MeshStandardMaterial({
      color: 0x4a4038, roughness: 0.5, metalness: 0.85, emissive: 0x141008,
    });
    const restEdge = new THREE.InstancedMesh(restEdgeGeometry, restEdgeMaterial, REST_CAP * 2);
    const restFace = new THREE.InstancedMesh(restFaceGeometry, faceMaterial, REST_CAP * 2);
    restEdge.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    restFace.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    restEdge.frustumCulled = false;
    restFace.frustumCulled = false;
    restEdge.count = 0;
    restFace.count = 0;
    scene.add(restEdge);
    scene.add(restFace);

    // Welt-Position eines Stapel-Slots (column/level aus stackLayout).
    function slotPosition(side, column, level) {
      const sign = side === "left" ? -1 : 1;
      return {
        x: sign * (binInnerX + COIN_RADIUS + 0.12 + column * COLUMN_PITCH),
        y: binFloorY + 0.06 + COIN_THICKNESS / 2 + level * LEVEL_PITCH,
        z: REST_Z,
      };
    }

    const restCounts = { left: 0, right: 0 };
    let restSig = null;
    const restDummy = new THREE.Object3D();

    // Stapel aus dem Snapshot neu aufbauen — nur wenn sich die Landungen
    // geaendert haben (Signatur: Anzahl + Nummer des juengsten Coins).
    function rebuildResting(snapshot) {
      const landed = snapshot && Array.isArray(snapshot.landed) ? snapshot.landed : [];
      const sig = landed.length > 0
        ? `${landed.length}:${landed[landed.length - 1].number}`
        : "0";
      if (sig === restSig) {
        return;
      }
      restSig = sig;
      const perSide = { left: [], right: [] };
      for (const entry of landed) {
        if (entry && (entry.side === "left" || entry.side === "right")) {
          perSide[entry.side].push(entry);
        }
      }
      const slots = [];
      for (const side of ["left", "right"]) {
        // Nur die juengsten REST_CAP Coins der Seite bleiben sichtbar.
        const recent = perSide[side].slice(-REST_CAP);
        restCounts[side] = recent.length;
        for (const slot of Game.stackLayout(recent)) {
          slots.push(slot);
        }
      }
      const total = Math.min(slots.length, REST_CAP * 2);
      for (let index = 0; index < total; index += 1) {
        const slot = slots[index];
        const position = slotPosition(slot.side, slot.column, slot.level);
        restDummy.position.set(position.x, position.y, position.z);
        // Deterministische Drehung pro Coin, damit die Stapel leben.
        restDummy.rotation.set(0, (slot.number * 0.9) % (Math.PI * 2), 0);
        restDummy.updateMatrix();
        restEdge.setMatrixAt(index, restDummy.matrix);
        restFace.setMatrixAt(index, restDummy.matrix);
      }
      restEdge.count = total;
      restFace.count = total;
      restEdge.instanceMatrix.needsUpdate = true;
      restFace.instanceMatrix.needsUpdate = true;
    }

    // --- Animation --------------------------------------------------------
    let latest = null;
    let currentNumber = null;
    let landed = false;
    let prevDirX = null;
    const flash = { left: 0, right: 0 };
    let lastFrameAt = null;
    let frameHandle = null;
    let disposed = false;

    function resize() {
      const width = container.clientWidth || 0;
      const height = container.clientHeight || 0;
      if (width > 0 && height > 0) {
        const size = renderer.getSize(new THREE.Vector2());
        if (size.x !== width || size.y !== height) {
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        }
      }
    }

    function updateCoin(now) {
      const snapshot = latest;
      const active = snapshot && snapshot.activeCoin;
      if (active) {
        if (currentNumber !== active.number) {
          currentNumber = active.number;
          landed = false;
          prevDirX = null;
        }
        const progress = Math.min(1, Math.max(0, (now - active.spawnedAt) / Game.FALL_SECONDS));
        const sample = Game.samplePath(active.waypoints, progress, HOP_HEIGHT);
        let x = sample.x * SPACING;
        let y = boardYtoWorld(sample.y) + sample.hop * ROW_HEIGHT;
        // Letzte Anflugphase: der Coin steuert den naechsten freien Slot
        // seines Stapels im Behaelter an, statt starr auf dem Pfad zu enden.
        const sideCount = restCounts[active.side] || 0;
        const column = Math.min(Math.floor(sideCount / Game.STACK_SIZE), MAX_COLUMNS - 1);
        const level = sideCount % Game.STACK_SIZE;
        const slot = slotPosition(active.side, column, level);
        const blend = Math.min(1, Math.max(0, (progress - 0.72) / 0.28));
        const eased = blend * blend * (3 - 2 * blend);
        x += (slot.x - x) * eased;
        y += (slot.y - y) * eased;
        // Tiefe angleichen, damit der Uebergang zum liegenden Stapel-Coin
        // (REST_Z) nahtlos ist.
        const z = COIN_Z + (REST_Z - COIN_Z) * eased;
        coin.position.set(x, y, z);
        // Beim Einfliegen in den Stapel auf Normalgroesse zurueckskalieren.
        coin.scale.setScalar(FALL_SCALE - (FALL_SCALE - 1) * eased);
        // Kein Drehen waehrend des Falls — der Coin bleibt flach zur Kamera.
        // Erst beim Einflug in den Behaelter legt er sich flach auf den Stapel.
        coin.rotation.set(0, 0, 0);
        coin.rotation.x = (-Math.PI / 2) * eased;
        // Halo reagiert auf die aktuelle Fallgeschwindigkeit: schneller Fall
        // leuchtet heller und groesser, am Nagelkontakt (Tempoverlust) wird
        // es kurz dunkler — das unterstreicht die neue Physik.
        const speedGlow = Math.min(1, sample.speed / 8);
        coinGlow.material.opacity = 0.2 + 0.45 * speedGlow;
        const glowScale = (1.3 + 0.5 * speedGlow) / coin.scale.x;
        coinGlow.scale.set(glowScale, glowScale, 1);
        // Funken bei jedem Nagelkontakt (Richtungswechsel im Pfad).
        if (prevDirX !== null && sample.dirX !== prevDirX) {
          spawnSparks(x, y, z, 5);
        }
        prevDirX = sample.dirX;
        coin.visible = true;

        // Schweif aus den letzten Positionen aufbauen.
        trailPositions.unshift({ x, y, z });
        if (trailPositions.length > TRAIL_LENGTH) {
          trailPositions.pop();
        }
        for (let index = 0; index < TRAIL_LENGTH; index += 1) {
          const sprite = trailSprites[index];
          const position = trailPositions[index];
          if (position) {
            sprite.position.set(position.x, position.y, position.z);
            sprite.material.opacity = 0.28 * (1 - index / TRAIL_LENGTH);
            sprite.visible = true;
          } else {
            sprite.visible = false;
          }
        }

        if (sample.done && !landed) {
          landed = true;
          flash[active.side] = 1;
          triggerLanding(active.side);
        }
      } else {
        // Liegende Coins zeichnet der Stapelpool (rebuildResting).
        coin.visible = false;
        coin.scale.setScalar(FALL_SCALE);
        coin.rotation.set(0, 0, 0);
        prevDirX = null;
        trailPositions.length = 0;
        for (const sprite of trailSprites) {
          sprite.visible = false;
        }
      }
    }

    // Landung in einem Behaelter: Fontäne + Schockwellenring ausloesen.
    function triggerLanding(side) {
      const bin = side === "left" ? leftBin : rightBin;
      for (const drop of bin.fountain) {
        drop.vx = (Math.random() - 0.5) * 2.4;
        drop.vy = 2.6 + Math.random() * 2.6;
        drop.vz = (Math.random() - 0.5) * 1.4;
        drop.life = drop.maxLife = 0.9 + Math.random() * 0.5;
        drop.sprite.position.set(
          bin.centerX + (Math.random() - 0.5) * bin.width * 0.6,
          bin.floorY + 0.3,
          0.35,
        );
        drop.sprite.material.opacity = 0.9;
        drop.sprite.visible = true;
      }
      bin.ring.visible = true;
      bin.ringLife = 0.7;
      bin.ring.scale.set(1, 1, 1);
      bin.ring.material.opacity = 0.85;
    }

    // Behälter-Effekte: atmende Leuchtkanten, Fontänen, Schockwellenringe.
    function updateBinFx(now, dt) {
      for (const side of ["left", "right"]) {
        const bin = side === "left" ? leftBin : rightBin;
        // Atmen alternierend pro Seite, damit Links/Rechts leben.
        const phase = side === "left" ? 0 : Math.PI;
        const breathe = 0.5 + 0.5 * Math.sin(now * 1.8 + phase);
        for (const strip of bin.strips) {
          strip.material.opacity = 0.35 + 0.65 * breathe;
        }
        for (const drop of bin.fountain) {
          if (drop.life <= 0) {
            continue;
          }
          drop.life -= dt;
          drop.vy -= 6.5 * dt;
          drop.sprite.position.x += drop.vx * dt;
          drop.sprite.position.y += drop.vy * dt;
          drop.sprite.position.z += drop.vz * dt;
          drop.sprite.material.opacity = Math.max(0, drop.life / drop.maxLife) * 0.9;
          if (drop.life <= 0) {
            drop.sprite.visible = false;
          }
        }
        if (bin.ringLife > 0) {
          bin.ringLife -= dt;
          const progress = 1 - Math.max(0, bin.ringLife) / 0.7;
          const scale = 1 + progress * 3.5;
          bin.ring.scale.set(scale, scale, scale);
          bin.ring.material.opacity = (1 - progress) * 0.85;
          if (bin.ringLife <= 0) {
            bin.ring.visible = false;
          }
        }
      }
    }

    function updateLights(dt) {
      flash.left = Math.max(0, flash.left - dt * 1.6);
      flash.right = Math.max(0, flash.right - dt * 1.6);
      leftBin.light.intensity = 0.25 + flash.left * 3.5;
      rightBin.light.intensity = 0.25 + flash.right * 3.5;
      leftBin.glow.material.opacity = 0.07 + flash.left * 0.5;
      rightBin.glow.material.opacity = 0.07 + flash.right * 0.5;
    }

    // --- Perspektiv-Drehung (nur Sicht) -------------------------------------

    function applyCameraYaw() {
      // Kamera um die Brettmitte (Blickpunkt) auf der Y-Achse drehen.
      camera.position.set(
        Math.sin(yawCurrent) * fitDistance,
        centerY + 0.4,
        Math.cos(yawCurrent) * fitDistance,
      );
      camera.lookAt(0, centerY - 0.2, 0);
    }

    function onPointerDown(event) {
      dragState = { startX: event.clientX, startYaw: yawTarget };
      canvas.style.cursor = "grabbing";
      if (typeof canvas.setPointerCapture === "function") {
        canvas.setPointerCapture(event.pointerId);
      }
    }

    function onPointerMove(event) {
      if (!dragState) {
        return;
      }
      const width = container.clientWidth || 1;
      const dx = event.clientX - dragState.startX;
      const next = dragState.startYaw + (dx / width) * Math.PI * 0.5;
      yawTarget = Math.max(-YAW_LIMIT, Math.min(YAW_LIMIT, next));
    }

    function onPointerUp() {
      dragState = null;
      canvas.style.cursor = "grab";
    }

    function onDoubleClick() {
      yawTarget = 0;
    }

    canvas.style.cursor = "grab";
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("dblclick", onDoubleClick);

    function frame() {
      if (disposed) {
        return;
      }
      const now = Date.now() / 1000;
      const dt = lastFrameAt === null ? 0 : Math.min(0.1, Math.max(0, now - lastFrameAt));
      lastFrameAt = now;
      resize();
      updateCoin(now);
      updateSparks(dt);
      updateBinFx(now, dt);
      updateLights(dt);
      updateCountdown(now);
      // Perspektiv-Drehung weich nachfuehren (reine Sicht, kein Spiel-Einfluss).
      if (yawCurrent !== yawTarget) {
        yawCurrent += (yawTarget - yawCurrent) * Math.min(1, dt * 10);
        if (Math.abs(yawTarget - yawCurrent) < 0.0005) {
          yawCurrent = yawTarget;
        }
        applyCameraYaw();
      }
      renderer.render(scene, camera);
      if (typeof requestAnimationFrame === "function") {
        frameHandle = requestAnimationFrame(frame);
      }
    }

    resize();
    if (typeof requestAnimationFrame === "function") {
      frameHandle = requestAnimationFrame(frame);
    }

    return {
      enabled: true,
      getYaw() {
        return yawCurrent;
      },
      render(snapshot) {
        latest = snapshot;
        rebuildResting(snapshot);
      },
      dispose() {
        disposed = true;
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        canvas.removeEventListener("dblclick", onDoubleClick);
        if (frameHandle !== null && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(frameHandle);
        }
        renderer.dispose();
        if (canvas && canvas.parentNode) {
          canvas.parentNode.removeChild(canvas);
        }
      },
    };
  }

  return {
    SPACING,
    ROW_HEIGHT,
    COIN_RADIUS,
    BOARD_TOP_Y,
    boardYtoWorld,
    createBoard,
  };
});
