(function attachAstroOrbits3D(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.AstroOrbits3D = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroOrbits3DModule() {
  "use strict";

  // 3D-Planetenbahnen-Uebersicht fuer das Astro-Dashboard (three.js):
  // Ein leuchtender Tierkreis aus zwoelf Sternzeichen-Sektoren (Element-
  // farben), darauf konzentrische Planetenbahnen mit texturierten Planeten
  // (prozedurale Canvas-Texturen, Saturn mit Ring) auf ihrer ekliptikalen
  // Laenge. Im Zentrum steht die Erde als Globus — geozentrische Sicht:
  // der Beobachter steht auf der Erde, alle Koerper inkl. Mond kreisen
  // nach Laenge um sie. Wie die Winkelboegen der Primetime-Uhr zeigen
  // gebogene Abstandslinien die aktiven Aspekte (Staerke nach Orb), und
  // Naehe zu Zeichengrenzen wird mit pulsierenden Markern angezeigt.
  // Ein eigener rAF-Loop interpoliert zwischen den Snapshots. Ohne THREE
  // wird ein No-op-Stub geliefert. Reine Geometrie-Helfer sind separat
  // exportiert und ohne WebGL testbar.

  const FULL_TURN = Math.PI * 2;
  const DEG = Math.PI / 180;
  const LERP_RATE = 6;
  const BOUNDARY_HINT_DEGREES = 5;

  const SIGN_GLYPHS = Object.freeze(["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"]);
  const SIGN_NAMES = Object.freeze([
    "Widder", "Stier", "Zwillinge", "Krebs", "Löwe", "Jungfrau",
    "Waage", "Skorpion", "Schütze", "Steinbock", "Wassermann", "Fische",
  ]);
  const ELEMENT_COLORS = Object.freeze({
    Feuer: 0xe74c3c,
    Erde: 0x27ae60,
    Luft: 0xf1c40f,
    Wasser: 0x3498db,
  });
  const SIGN_ELEMENTS = Object.freeze([
    "Feuer", "Erde", "Luft", "Wasser", "Feuer", "Erde",
    "Luft", "Wasser", "Feuer", "Erde", "Luft", "Wasser",
  ]);
  const BODY_ORDER = Object.freeze([
    "Moon", "Mercury", "Venus", "Sun", "Mars",
    "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
  ]);
  const BODY_NAMES = Object.freeze({
    Sun: "Sonne", Moon: "Mond", Mercury: "Merkur", Venus: "Venus", Mars: "Mars",
    Jupiter: "Jupiter", Saturn: "Saturn", Uranus: "Uranus", Neptune: "Neptun", Pluto: "Pluto",
  });
  const BODY_COLORS = Object.freeze({
    Sun: 0xffd27a, Moon: 0xcfd8dc, Mercury: 0xb0bec5, Venus: 0xf48fb1, Mars: 0xe74c3c,
    Jupiter: 0xe67e22, Saturn: 0xf1c40f, Uranus: 0x4dd0e1, Neptune: 0x5c6bc0, Pluto: 0x8d6e63,
  });
  // Alle Himmelskoerper gleich gross: Die Groesse hat keine astrologische
  // Bedeutung (zaehlt sind Zeichen, Haus und Aspekte), und proportionale
  // Groessen wirken in der Uebersicht nur unruhig.
  const BODY_SIZE = 0.2;
  const ASPECT_KIND_COLORS = Object.freeze({
    harmonic: 0x7ddf9b,
    tension: 0xff7a6a,
    fusion: 0xffd27a,
    adjustment: 0xc5a3ff,
  });

  // Aspekt-Linien: es sind typischerweise 13-20 Aspekte gleichzeitig aktiv
  // (Orb-Grenzen je Koerper), die Anzeige kappt nicht mehr hart bei 5.
  const MAX_ASPECT_LINES = 24;
  const MAX_ASPECT_LABELS = 6;

  // Erde steht im Zentrum (geozentrische Sicht: der Beobachter steht auf
  // der Erde, alle Koerper — auch der Mond — kreisen nach ekliptikaler
  // Laenge um sie herum). Groesser als die Planeten, damit sie sicht bleibt.
  const EARTH_SIZE = 0.5;

  // Saturnring als Vielfaches des Planetenradius.
  const RING_INNER = 1.5;
  const RING_OUTER = 2.5;

  // 0..1: je enger der Orb am Limit, desto staerker die Aspekt-Linie.
  function aspectStrength(orb, orbLimit) {
    const limit = Number.isFinite(orbLimit) && orbLimit > 0 ? orbLimit : 8;
    const value = Number.isFinite(orb) ? orb : limit;
    return Math.max(0, Math.min(1, 1 - value / limit));
  }

  // --- Prozedurale Planeten-Texturen (Canvas, deterministisch ueber rng) -----
  // Equirektangular 256x128: x = Laenge, y = Breite (0 = Nordpol).

  function paintBlob(ctx, x, y, radius, color) {
    // an den Laengen-Rand gespiegelte Kopien, damit die Textur nahtlos wrappt
    ctx.fillStyle = color;
    for (const offset of [-256, 0, 256]) {
      ctx.beginPath();
      ctx.ellipse(x + offset, y, radius, radius * 0.78, 0, 0, FULL_TURN);
      ctx.fill();
    }
  }

  function paintBands(ctx, random, colors, count) {
    const bandHeight = 128 / count;
    for (let index = 0; index < count; index += 1) {
      const y = index * bandHeight;
      ctx.fillStyle = colors[Math.floor(random() * colors.length)];
      ctx.fillRect(0, y, 256, bandHeight + 1);
      ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
      ctx.fillRect(0, y, 256, 1.5);
    }
    // feine horizontale Streifung wie in Gas-Atmosphaeren
    for (let index = 0; index < 40; index += 1) {
      ctx.fillStyle = random() < 0.5 ? "rgba(255, 255, 255, 0.06)" : "rgba(0, 0, 0, 0.06)";
      ctx.fillRect(0, random() * 128, 256, 0.8 + random() * 1.6);
    }
  }

  function paintCraters(ctx, random, count) {
    for (let index = 0; index < count; index += 1) {
      const x = random() * 256;
      const y = 6 + random() * 116;
      const radius = 1.2 + random() * 4.5;
      paintBlob(ctx, x, y, radius, "rgba(40, 40, 44, 0.35)");
      paintBlob(ctx, x - radius * 0.25, y - radius * 0.25, radius * 0.65, "rgba(230, 230, 235, 0.18)");
    }
  }

  function paintPolarCaps(ctx, color) {
    const top = ctx.createLinearGradient(0, 0, 0, 16);
    top.addColorStop(0, color);
    top.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, 256, 16);
    const bottom = ctx.createLinearGradient(0, 128, 0, 112);
    bottom.addColorStop(0, color);
    bottom.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = bottom;
    ctx.fillRect(0, 112, 256, 16);
  }

  // Equirektangularer Lon/Lat-Pfad (256x128): x = Laenge, y = Breite.
  // Dreifach gezeichnet (Offset -256/0/+256), damit die Textur nahtlos wrappt.
  function lonLatPath(ctx, points) {
    for (const offset of [-256, 0, 256]) {
      points.forEach((point, index) => {
        const x = ((point[0] + 180) / 360) * 256 + offset;
        const y = ((90 - point[1]) / 180) * 128;
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.closePath();
    }
  }

  // Vereinfachte, aber erkennbare echte Kontinent-Umrisse (Lon/Lat in Grad).
  // scorch = Anzahl der Verwuestungs-Flecken, ice = Eis-Kontinent (Antarktis).
  const CONTINENT_OUTLINES = Object.freeze([
    { name: "Nordamerika", scorch: 10, points: [
      [-168, 65], [-160, 71], [-140, 70], [-125, 70], [-110, 73], [-95, 72], [-85, 70],
      [-80, 73], [-70, 70], [-60, 60], [-55, 52], [-65, 45], [-70, 42], [-75, 36],
      [-81, 31], [-80, 25], [-83, 29], [-90, 29], [-97, 26], [-95, 18], [-90, 15],
      [-83, 9], [-85, 13], [-92, 15], [-105, 20], [-110, 24], [-115, 30], [-120, 34],
      [-125, 40], [-124, 48], [-130, 54], [-140, 60], [-150, 59], [-165, 60],
    ] },
    { name: "Suedamerika", scorch: 8, points: [
      [-77, 8], [-70, 12], [-62, 10], [-52, 5], [-50, 0], [-44, -2], [-35, -6],
      [-38, -13], [-40, -20], [-48, -25], [-53, -34], [-58, -38], [-62, -40],
      [-65, -45], [-68, -52], [-75, -52], [-73, -45], [-73, -37], [-71, -30],
      [-70, -23], [-70, -18], [-75, -14], [-81, -6], [-80, 0], [-78, 7],
    ] },
    { name: "Afrika", scorch: 9, points: [
      [-17, 21], [-17, 15], [-13, 9], [-8, 5], [0, 5], [6, 4], [9, 4], [9, 0],
      [12, -5], [13, -12], [15, -22], [18, -29], [20, -35], [26, -34], [32, -29],
      [35, -24], [40, -16], [40, -10], [42, -2], [48, 5], [51, 12], [43, 12],
      [40, 15], [37, 22], [35, 28], [32, 31], [25, 32], [20, 31], [15, 32],
      [10, 37], [3, 36], [-5, 36], [-10, 31], [-14, 28],
    ] },
    { name: "Eurasien", scorch: 14, points: [
      [-9, 37], [-9, 43], [-2, 46], [-1, 49], [2, 51], [8, 54], [10, 57], [5, 58],
      [8, 63], [12, 65], [15, 68], [22, 70], [30, 70], [40, 68], [55, 70], [70, 73],
      [85, 75], [100, 77], [115, 74], [130, 72], [145, 72], [160, 70], [170, 66],
      [178, 65], [170, 60], [162, 58], [156, 51], [142, 46], [135, 43], [128, 42],
      [122, 40], [121, 32], [110, 21], [105, 10], [100, 6], [98, 12], [94, 16],
      [90, 22], [85, 20], [80, 13], [77, 8], [73, 17], [70, 22], [66, 25], [60, 25],
      [57, 22], [52, 24], [50, 27], [55, 25], [58, 22], [52, 15], [45, 12], [38, 18],
      [35, 28], [34, 31], [36, 36], [30, 36], [26, 40], [23, 38], [19, 42], [18, 40],
      [16, 38], [12, 44], [8, 44], [3, 43], [-2, 36],
    ] },
    { name: "Australien", scorch: 6, points: [
      [114, -22], [122, -18], [130, -12], [137, -12], [142, -11], [146, -19],
      [153, -28], [150, -37], [140, -38], [132, -32], [124, -33], [115, -35], [113, -26],
    ] },
    { name: "Gruenland", scorch: 4, points: [
      [-45, 60], [-52, 65], [-55, 70], [-60, 76], [-55, 82], [-35, 83], [-20, 80],
      [-18, 75], [-22, 70], [-32, 66], [-42, 60],
    ] },
    { name: "Antarktis", scorch: 6, ice: true, points: [
      [-180, -72], [-150, -74], [-120, -75], [-90, -73], [-60, -70], [-30, -69],
      [0, -70], [30, -69], [60, -67], [90, -66], [120, -66], [150, -70], [180, -72],
      [180, -90], [-180, -90],
    ] },
    { name: "Britannien", scorch: 2, points: [
      [-5, 50], [-3, 53], [-5, 58], [-2, 58], [0, 53], [1, 51],
    ] },
    { name: "Madagaskar", scorch: 3, points: [
      [43, -12], [50, -15], [50, -25], [45, -25], [43, -20],
    ] },
    { name: "Japan", scorch: 3, points: [
      [130, 31], [132, 34], [136, 35], [140, 36], [142, 40], [145, 44], [141, 45],
      [139, 40], [135, 34], [132, 33],
    ] },
    { name: "Neuguinea", scorch: 3, points: [
      [131, -1], [141, -3], [150, -7], [147, -10], [138, -8], [132, -5],
    ] },
    { name: "Borneo", scorch: 2, points: [
      [109, 2], [117, 4], [119, -2], [116, -4], [110, -3],
    ] },
    { name: "Neuseeland", scorch: 2, points: [
      [173, -35], [178, -38], [174, -42], [170, -46], [167, -46], [172, -41],
    ] },
  ]);

  const TEXTURE_PAINTERS = Object.freeze({
    Sun(ctx, random) {
      ctx.fillStyle = "#ffca5f";
      ctx.fillRect(0, 0, 256, 128);
      for (let index = 0; index < 260; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 1 + random() * 3.5,
          random() < 0.5 ? "rgba(255, 244, 200, 0.5)" : "rgba(224, 138, 42, 0.4)");
      }
      // Sonnenflecken
      for (let index = 0; index < 7; index += 1) {
        paintBlob(ctx, random() * 256, 20 + random() * 88, 2 + random() * 3.5, "rgba(120, 60, 20, 0.55)");
      }
    },
    Moon(ctx, random) {
      ctx.fillStyle = "#9aa0a6";
      ctx.fillRect(0, 0, 256, 128);
      for (let index = 0; index < 30; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 6 + random() * 16, "rgba(120, 124, 128, 0.5)");
      }
      paintCraters(ctx, random, 64);
    },
    Mercury(ctx, random) {
      ctx.fillStyle = "#8a7f70";
      ctx.fillRect(0, 0, 256, 128);
      for (let index = 0; index < 24; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 5 + random() * 14, "rgba(105, 96, 84, 0.5)");
      }
      paintCraters(ctx, random, 54);
    },
    Venus(ctx, random) {
      ctx.fillStyle = "#d9b98a";
      ctx.fillRect(0, 0, 256, 128);
      paintBands(ctx, random, ["#e8cfa4", "#d3b183", "#efdbb8", "#c9a878"], 10);
      for (let index = 0; index < 18; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 4 + random() * 10, "rgba(255, 240, 210, 0.25)");
      }
    },
    Mars(ctx, random) {
      ctx.fillStyle = "#b5502f";
      ctx.fillRect(0, 0, 256, 128);
      for (let index = 0; index < 26; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 5 + random() * 15, "rgba(110, 52, 34, 0.55)");
      }
      for (let index = 0; index < 14; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 3 + random() * 8, "rgba(224, 138, 92, 0.4)");
      }
      paintPolarCaps(ctx, "rgba(240, 244, 248, 0.9)");
    },
    Jupiter(ctx, random) {
      paintBands(ctx, random, ["#e9dcc0", "#c9a876", "#b58a5a", "#e6d3ae", "#a87f52", "#d9c49a"], 14);
      // Grosser Roter Fleck
      ctx.fillStyle = "#b04a38";
      ctx.beginPath();
      ctx.ellipse(176, 86, 17, 9, 0, 0, FULL_TURN);
      ctx.fill();
      ctx.fillStyle = "rgba(240, 190, 160, 0.5)";
      ctx.beginPath();
      ctx.ellipse(176, 86, 10, 5, 0, 0, FULL_TURN);
      ctx.fill();
      // Weisse Ovale und turbulente Festons an den Bandkanten
      for (let index = 0; index < 9; index += 1) {
        const x = random() * 256;
        const y = 12 + random() * 104;
        ctx.fillStyle = "rgba(252, 246, 232, 0.75)";
        ctx.beginPath();
        ctx.ellipse(x, y, 3 + random() * 4, 1.6 + random() * 1.6, 0, 0, FULL_TURN);
        ctx.fill();
      }
      for (let index = 0; index < 14; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 2 + random() * 5, "rgba(150, 110, 70, 0.28)");
      }
    },
    Saturn(ctx, random) {
      paintBands(ctx, random, ["#e3d3a8", "#d3bf90", "#ead9b0", "#c8b183"], 10);
    },
    Uranus(ctx, random) {
      ctx.fillStyle = "#7fd4dc";
      ctx.fillRect(0, 0, 256, 128);
      paintBands(ctx, random, ["rgba(140, 222, 230, 0.5)", "rgba(110, 200, 212, 0.4)", "rgba(160, 235, 240, 0.35)"], 6);
    },
    Neptune(ctx, random) {
      ctx.fillStyle = "#3d5ac8";
      ctx.fillRect(0, 0, 256, 128);
      paintBands(ctx, random, ["rgba(70, 100, 210, 0.6)", "rgba(48, 72, 170, 0.5)", "rgba(90, 120, 225, 0.4)"], 8);
      ctx.fillStyle = "rgba(20, 30, 80, 0.8)";
      ctx.beginPath();
      ctx.ellipse(80, 78, 14, 7, 0, 0, FULL_TURN);
      ctx.fill();
      // Helle Wolkenstreifen
      for (let index = 0; index < 8; index += 1) {
        paintBlob(ctx, random() * 256, 30 + random() * 70, 2 + random() * 4, "rgba(220, 232, 255, 0.5)");
      }
    },
    Pluto(ctx, random) {
      ctx.fillStyle = "#9c8574";
      ctx.fillRect(0, 0, 256, 128);
      for (let index = 0; index < 30; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 4 + random() * 12,
          random() < 0.5 ? "rgba(120, 100, 84, 0.6)" : "rgba(214, 196, 170, 0.5)");
      }
      // Sputnik Planitia als helles Herz
      paintBlob(ctx, 150, 70, 16, "rgba(232, 220, 196, 0.85)");
    },
    Earth(ctx, random) {
      // Ozean bleibt blau (mit Tiefenvariation) — die Verwuestung betrifft
      // das Land, nicht das Meer.
      ctx.fillStyle = "#1c4f9c";
      ctx.fillRect(0, 0, 256, 128);
      for (let index = 0; index < 40; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 10 + random() * 24, "rgba(10, 40, 90, 0.35)");
      }
      // Echte Kontinent-Umrisse in Doomsday-Palette: vertrocknete Braun- und
      // Grau-Toene, verkohlte Flaechen, Rost-/Aschflecken und nur noch wenige
      // gruene Restflecken. Die Flecken werden auf die Kontur geclippt.
      const landBase = ["#6b5a3e", "#5f5540", "#6e6248", "#57503e", "#635a44"];
      const scatter = (continent, count, radiusMin, radiusMax, color) => {
        const lons = continent.points.map((point) => point[0]);
        const lats = continent.points.map((point) => point[1]);
        const minX = ((Math.min(...lons) + 180) / 360) * 256;
        const maxX = ((Math.max(...lons) + 180) / 360) * 256;
        const minY = ((90 - Math.max(...lats)) / 180) * 128;
        const maxY = ((90 - Math.min(...lats)) / 180) * 128;
        for (let index = 0; index < count; index += 1) {
          paintBlob(ctx,
            minX + random() * Math.max(1, maxX - minX),
            minY + random() * Math.max(1, maxY - minY),
            radiusMin + random() * (radiusMax - radiusMin),
            color);
        }
      };
      for (const continent of CONTINENT_OUTLINES) {
        ctx.beginPath();
        lonLatPath(ctx, continent.points);
        ctx.fillStyle = continent.ice ? "#8f959a" : landBase[Math.floor(random() * landBase.length)];
        ctx.fill();
        ctx.save();
        ctx.beginPath();
        lonLatPath(ctx, continent.points);
        ctx.clip();
        if (continent.ice) {
          // Schmutziges Eis mit dunklen Rissen.
          scatter(continent, continent.scorch, 2, 6, "rgba(36, 40, 44, 0.4)");
        } else {
          scatter(continent, continent.scorch, 2, 7, "rgba(28, 24, 20, 0.45)");
          scatter(continent, Math.max(2, Math.round(continent.scorch / 2)), 2, 5, "rgba(122, 66, 42, 0.35)");
          scatter(continent, 2, 1.5, 3.5, "rgba(64, 92, 60, 0.5)");
        }
        ctx.restore();
      }
      // Schmutzige Polkappen statt strahlendem Weiss.
      paintPolarCaps(ctx, "rgba(176, 182, 188, 0.9)");
      // Dünne Ascheschleier statt dichter Wolken.
      for (let index = 0; index < 16; index += 1) {
        paintBlob(ctx, random() * 256, random() * 128, 3 + random() * 6, "rgba(196, 200, 206, 0.18)");
      }
    },
  });

  // Ekliptikale Laenge (Grad) -> Winkel im Kreis (rad). 0° Widder liegt auf
  // +X, die Laengen laufen gegen den Uhrzeigersinn (Richtung -Z).
  function longitudeToAngle(longitude) {
    return (Number(longitude) || 0) * DEG;
  }

  function signIndexForLongitude(longitude) {
    return Math.floor((((Number(longitude) || 0) % 360) + 360) % 360 / 30) % 12;
  }

  // Bahnradius je Planet (Mond innen, Pluto aussen).
  function orbitRadiusForBody(body) {
    const index = BODY_ORDER.indexOf(body);
    return index < 0 ? 4 : 2.6 + index * 0.55;
  }

  // Position auf der Bahn in der XZ-Ebene.
  function orbitPoint(body, longitude) {
    const radius = orbitRadiusForBody(body);
    const angle = longitudeToAngle(longitude);
    return { x: Math.cos(angle) * radius, z: -Math.sin(angle) * radius };
  }

  // --- UFO-Bahn: elliptischer Kepler-Orbit um die Erde -----------------------
  // Periapsis liegt im inneren System (seltener Vorbeiflug im Standard-Blick),
  // die Apoapsis weit ausserhalb (im weit herausgezoomten Blick immer im Bild).
  const UFO_ORBIT = Object.freeze({
    semiMajor: 26,
    eccentricity: 0.68,
    periodSeconds: 100,
    inclination: 35 * DEG,
    nodeRotation: 0.15,
    phaseOffset: 4.7,
  });

  // Zweites UFO: gleiche Ellipse, aber retrograd (direction -1) und phasenversetzt.
  // Die Bahnen kreuzen sich regelmaessig: erstes Treffen bei t ca. 24 s nahe dem
  // Periapsis (im Standard-Blick sichtbar), danach alle ~50 s abwechselnd nah/fern.
  const UFO2_ORBIT = Object.freeze({
    semiMajor: 26,
    eccentricity: 0.68,
    periodSeconds: 100,
    inclination: 35 * DEG,
    nodeRotation: 0.15,
    phaseOffset: 1.5798,
    direction: -1,
  });

  // Luftkampf: Begegnungsabstand, Kampfdauer, Abklingzeit zwischen Kaempfen.
  const ENCOUNTER_DIST = 6;
  const FIGHT_DURATION = 5.5;
  const FIGHT_COOLDOWN = 22;
  const UFO_MODEL_SCALE = 0.72;
  const WARP_FIRST_SECONDS = 36;
  const WARP_INTERVAL_SECONDS = 43;
  const WARP_EFFECT_SECONDS = 0.8;
  const ROLL_FIRST_SECONDS = 22;
  const ROLL_INTERVAL_SECONDS = 34;
  const ROLL_DURATION_SECONDS = 1.6;
  const UFO_MESSAGES = Object.freeze([
    "HALLO, ERDE!",
    "HABT IHR WLAN?",
    "NICHT FÜTTERN!",
    "ICH WAR HIER",
    "HIER PARKT KEIN IRDISCHER",
  ]);

  // Loest die Kepler-Gleichung M = E - e*sin(E) per Newton-Iteration.
  function solveKepler(meanAnomaly, eccentricity) {
    let eccentricAnomaly = meanAnomaly;
    for (let iteration = 0; iteration < 6; iteration += 1) {
      eccentricAnomaly -= (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly)
        / (1 - eccentricity * Math.cos(eccentricAnomaly));
    }
    return eccentricAnomaly;
  }

  // Position des UFOs auf seiner Bahn in Welt-Koordinaten (Erde im Ursprung).
  // Bahnebene zunaechst in der Ekliptik (XZ), dann um die Periapsis-Achse
  // inkliniert und um die Knotenachse (Y) gedreht.
  function ufoOrbitPosition(elapsedSeconds, orbit = UFO_ORBIT) {
    const direction = orbit.direction || 1;
    const meanAnomaly = ((((elapsedSeconds / orbit.periodSeconds) * FULL_TURN * direction + orbit.phaseOffset) % FULL_TURN) + FULL_TURN) % FULL_TURN;
    const eccentricAnomaly = solveKepler(meanAnomaly, orbit.eccentricity);
    const radius = orbit.semiMajor * (1 - orbit.eccentricity * Math.cos(eccentricAnomaly));
    const trueAnomaly = 2 * Math.atan2(
      Math.sqrt(1 + orbit.eccentricity) * Math.sin(eccentricAnomaly / 2),
      Math.sqrt(1 - orbit.eccentricity) * Math.cos(eccentricAnomaly / 2),
    );
    const planeX = Math.cos(trueAnomaly) * radius;
    const planeZ = Math.sin(trueAnomaly) * radius;
    // Inklination um die X-Achse (Periapsis-Achse):
    const inclinedY = -planeZ * Math.sin(orbit.inclination);
    const inclinedZ = planeZ * Math.cos(orbit.inclination);
    // Knotenrotation um Y:
    const cosNode = Math.cos(orbit.nodeRotation);
    const sinNode = Math.sin(orbit.nodeRotation);
    return {
      x: planeX * cosNode + inclinedZ * sinNode,
      y: inclinedY,
      z: -planeX * sinNode + inclinedZ * cosNode,
    };
  }

  function smoothstep(edge0, edge1, value) {
    const u = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
    return u * u * (3 - 2 * u);
  }

  function wrapAngle(angle) {
    return ((angle + Math.PI) % FULL_TURN + FULL_TURN) % FULL_TURN - Math.PI;
  }

  function combatEvasionAt(time, duration = FIGHT_DURATION) {
    const value = Number(time);
    const length = Number(duration);
    if (!Number.isFinite(value) || !Number.isFinite(length) || value <= 0 || value >= length || length <= 0) {
      return 0;
    }
    return smoothstep(0, Math.min(0.8, length / 3), value)
      * (1 - smoothstep(length - Math.min(1.2, length / 3), length, value));
  }

  function warpStateAt(time, index = 0) {
    const value = Number(time);
    const craftIndex = Math.max(0, Math.floor(Number(index) || 0));
    const first = WARP_FIRST_SECONDS + craftIndex * 17;
    const interval = WARP_INTERVAL_SECONDS + craftIndex * 4;
    if (!Number.isFinite(value) || value < first) {
      return { active: false, count: 0, phase: 0, warped: false };
    }
    const sinceFirst = value - first;
    const count = Math.floor(sinceFirst / interval) + 1;
    const phase = sinceFirst - (count - 1) * interval;
    return {
      active: phase < WARP_EFFECT_SECONDS,
      count,
      phase,
      warped: count % 2 === 1,
    };
  }

  function warpedUfoOrbitPosition(elapsedSeconds, orbit = UFO_ORBIT, warpCount = 0) {
    const count = Math.floor(Number(warpCount) || 0);
    const halfTurn = ((count % 2) + 2) % 2;
    return ufoOrbitPosition(elapsedSeconds + halfTurn * orbit.periodSeconds / 2, orbit);
  }

  function ufoRollAngleAt(time, index = 0) {
    const value = Number(time);
    const craftIndex = Math.max(0, Math.floor(Number(index) || 0));
    const first = ROLL_FIRST_SECONDS + craftIndex * 13;
    const interval = ROLL_INTERVAL_SECONDS + craftIndex * 5;
    if (!Number.isFinite(value) || value < first) {
      return 0;
    }
    const phase = (value - first) % interval;
    if (phase >= ROLL_DURATION_SECONDS) {
      return 0;
    }
    return smoothstep(0, 1, phase / ROLL_DURATION_SECONDS) * FULL_TURN;
  }

  function ufoMessageAt(time, index = 0) {
    const value = Number(time);
    const craftIndex = Math.max(0, Math.floor(Number(index) || 0));
    const first = 12 + craftIndex * 9;
    const interval = 27 + craftIndex * 4;
    const duration = 3.2;
    if (!Number.isFinite(value) || value < first) {
      return null;
    }
    const sinceFirst = value - first;
    const cycle = Math.floor(sinceFirst / interval);
    const phase = sinceFirst - cycle * interval;
    if (phase >= duration) {
      return null;
    }
    return {
      text: UFO_MESSAGES[(cycle + craftIndex * 2) % UFO_MESSAGES.length],
      cycle,
      progress: phase / duration,
    };
  }

  function createOrbits(options) {
    const { container } = options || {};
    const stub = { enabled: false, render() {}, dispose() {}, debug() { return null; } };

    if (typeof THREE === "undefined" || !container) {
      return stub;
    }

    let renderer = null;
    try {
      const canvas = document.createElement("canvas");
      canvas.className = "astro-orbits-canvas";
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setClearColor(0x050d0a, 1);
      // r128-Farbraum: Texturen als sRGB dekodieren und sortie sRGB ausgeben.
      if (THREE.sRGBEncoding) {
        renderer.outputEncoding = THREE.sRGBEncoding;
      }
      container.appendChild(canvas);
    } catch (error) {
      return stub;
    }

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x050d0a, 30, 70);
    // Engeres FOV: das Tierkreis-Rad fuellt die grosse Buehne hoehenfuellend,
    // ohne die Perspective stark zu verzerren.
    const camera = new THREE.PerspectiveCamera(35, 1.6, 0.1, 200);
    camera.position.set(0, 30, 24);
    camera.lookAt(0, 0, 0);

    // Nur dezentes Umgebungslicht — Tag/Nacht kommt von der Sonne (sunLight),
    // nicht mehr aus einer festen Richtung.
    scene.add(new THREE.AmbientLight(0xbfd8cc, 0.22));

    const random = (() => {
      let state = 0x5eed1234;
      return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    })();

    function makeTextTexture(text, options2 = {}) {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 128;
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, 512, 128);
      context.fillStyle = options2.color || "#cfe8da";
      context.font = `${options2.weight || "bold"} ${options2.size || 64}px sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(text, 256, 64);
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 4;
      return texture;
    }

    function makeSprite(text, options2 = {}) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeTextTexture(text, options2),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }));
      const scale = options2.scale || 1.6;
      sprite.scale.set(scale * 4, scale, 1);
      return sprite;
    }

    // Prozedurale Koerper-Textur (256x128, deterministisch ueber `random`).
    function makeBodyTexture(body) {
      // 512x256 mit 2x-Kontext-Skalierung: die Painter zeichnen weiter in
      // 256x128-Koordinaten, werden aber in doppelter Aufloesung gerastert.
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 256;
      const context = canvas.getContext("2d");
      context.scale(2, 2);
      const painter = TEXTURE_PAINTERS[body];
      if (painter) {
        painter(context, random);
      } else {
        context.fillStyle = `#${(BODY_COLORS[body] || 0x888888).toString(16).padStart(6, "0")}`;
        context.fillRect(0, 0, 256, 128);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 8;
      texture.wrapS = THREE.RepeatWrapping;
      if (THREE.sRGBEncoding) {
        texture.encoding = THREE.sRGBEncoding;
      }
      return texture;
    }

    // Saturnring: konzentrische Baender auf quadratischer Canvas; die
    // planaren RingGeometry-UVs bilden sie radial auf den Ring ab.
    function makeRingTexture() {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext("2d");
      const center = 128;
      const inner = center * (RING_INNER / RING_OUTER);
      for (let radius = inner; radius < center - 1; radius += 1.2) {
        const t = (radius - inner) / (center - inner);
        const band = 0.35 + 0.45 * Math.abs(Math.sin(t * 26 + 1.3));
        // Cassini-Teilung als dunkle Luecke
        const cassini = Math.abs(t - 0.55) < 0.06 ? 0.08 : 1;
        const fade = 1 - t * 0.55;
        context.strokeStyle = `rgba(216, 200, 164, ${(band * cassini * fade).toFixed(3)})`;
        context.lineWidth = 1.4;
        context.beginPath();
        context.arc(center, center, radius, 0, FULL_TURN);
        context.stroke();
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 4;
      if (THREE.sRGBEncoding) {
        texture.encoding = THREE.sRGBEncoding;
      }
      return texture;
    }

    // Radialer Glow fuer die Koerper-Halos (einmal erzeugen, weiternutzen).
    const glowTexture = (() => {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 128;
      const context = canvas.getContext("2d");
      const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64);
      gradient.addColorStop(0, "rgba(255, 255, 255, 0.9)");
      gradient.addColorStop(0.35, "rgba(255, 255, 255, 0.35)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(canvas);
    })();

    // Die gesamte Himmelsscheibe rotiert langsam.
    const skyGroup = new THREE.Group();
    scene.add(skyGroup);

    // --- Sternenhimmel -------------------------------------------------------
    const starCount = 700;
    const starPositions = new Float32Array(starCount * 3);
    for (let index = 0; index < starCount; index += 1) {
      const theta = random() * FULL_TURN;
      const phi = Math.acos(2 * random() - 1);
      const radius = 42 + random() * 18;
      starPositions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[index * 3 + 1] = Math.abs(radius * Math.cos(phi)) * 0.6 + 2;
      starPositions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMaterial = new THREE.PointsMaterial({
      color: 0xcfe8da,
      size: 0.14,
      transparent: true,
      opacity: 0.8,
      sizeAttenuation: true,
    });
    const stars = new THREE.Points(starGeometry, starMaterial);
    scene.add(stars);

    // --- Tierkreis: zwoelf Sektoren + Glyphen --------------------------------
    const ZODIAC_INNER = 8.6;
    const ZODIAC_OUTER = 10.4;
    for (let signIndex = 0; signIndex < 12; signIndex += 1) {
      const element = SIGN_ELEMENTS[signIndex];
      const sector = new THREE.Mesh(
        new THREE.RingGeometry(
          ZODIAC_INNER,
          ZODIAC_OUTER,
          24,
          1,
          signIndex * 30 * DEG,
          30 * DEG,
        ),
        new THREE.MeshBasicMaterial({
          color: ELEMENT_COLORS[element],
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
        }),
      );
      sector.rotation.x = -Math.PI / 2;
      sector.position.y = 0.01;
      skyGroup.add(sector);

      // Sektorg renze als Linie.
      const boundaryAngle = signIndex * 30 * DEG;
      const boundaryGeometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(Math.cos(boundaryAngle) * ZODIAC_INNER, 0.02, -Math.sin(boundaryAngle) * ZODIAC_INNER),
        new THREE.Vector3(Math.cos(boundaryAngle) * (ZODIAC_OUTER + 0.6), 0.02, -Math.sin(boundaryAngle) * (ZODIAC_OUTER + 0.6)),
      ]);
      skyGroup.add(new THREE.Line(boundaryGeometry, new THREE.LineBasicMaterial({
        color: ELEMENT_COLORS[element],
        transparent: true,
        opacity: 0.5,
      })));

      // Glyphe + Name am Aussenrand.
      const midAngle = (signIndex * 30 + 15) * DEG;
      const glyph = makeSprite(`${SIGN_GLYPHS[signIndex]} ${SIGN_NAMES[signIndex]}`, {
        size: 52,
        color: "#e8f5ee",
        scale: 1.1,
      });
      glyph.position.set(
        Math.cos(midAngle) * (ZODIAC_OUTER + 0.9),
        0.6,
        -Math.sin(midAngle) * (ZODIAC_OUTER + 0.9),
      );
      skyGroup.add(glyph);
    }

    // --- Planetenbahnen + Planeten -------------------------------------------
    const planetEntries = new Map();
    // Alle Text-Labels (Planeten, Erde), damit sie beim Reinzoomen auf die
    // eigene Erde ausgeblendet werden koennen (Kontinent-Inspektion).
    const labelSprites = [];
    for (const body of BODY_ORDER) {
      const radius = orbitRadiusForBody(body);
      const points = [];
      for (let step = 0; step <= 96; step += 1) {
        const angle = (step / 96) * FULL_TURN;
        points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, -Math.sin(angle) * radius));
      }
      const orbitLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({
          color: BODY_COLORS[body],
          transparent: true,
          // Die Mondbahn ist die Innenbahn um die Erde im Zentrum und
          // wird deshalb etwas kraeftiger gezeichnet.
          opacity: body === "Moon" ? 0.45 : 0.22,
        }),
      );
      skyGroup.add(orbitLine);

      const group = new THREE.Group();
      const texture = makeBodyTexture(body);
      const isSun = body === "Sun";
      const emissiveBase = isSun ? 1.0 : 0.05;
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: isSun ? 1 : 0.85,
        metalness: 0.05,
        // Eigenleuchten ueber dieselbe Textur: die Nachtseite bleibt
        // dezent sichtbar, die Sonne leuchtet voll aus sich selbst.
        emissive: 0xffffff,
        emissiveMap: texture,
        emissiveIntensity: emissiveBase,
      });
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(BODY_SIZE, 32, 24), material);
      group.add(sphere);

      // Saturnring (gekipppt gegen die Ekliptik-Ebene).
      if (body === "Saturn") {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(BODY_SIZE * RING_INNER, BODY_SIZE * RING_OUTER, 72, 1),
          new THREE.MeshBasicMaterial({
            map: makeRingTexture(),
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            opacity: 0.95,
          }),
        );
        ring.rotation.x = -Math.PI / 2 + 0.38;
        group.add(ring);
      }

      // Leuchtender Halo (dezenter als frueher, die Textur traegt jetzt).
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(BODY_SIZE * 1.6, 16, 12),
        new THREE.MeshBasicMaterial({
          color: BODY_COLORS[body],
          transparent: true,
          opacity: 0.1,
          depthWrite: false,
        }),
      );
      group.add(halo);
      // Weicher additiver Glow um den Koerper (Sprite folgt der Gruppe).
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture,
        color: BODY_COLORS[body],
        transparent: true,
        opacity: isSun ? 0.5 : 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }));
      glow.scale.setScalar(isSun ? BODY_SIZE * 10 : BODY_SIZE * 4.2);
      group.add(glow);
      const label = makeSprite(BODY_NAMES[body], { size: 44, color: "#ffffff", scale: 0.5 });
      label.position.set(0, BODY_SIZE + 0.45, 0);
      group.add(label);
      labelSprites.push(label);
      skyGroup.add(group);

      planetEntries.set(body, {
        group,
        material,
        halo,
        emissiveBase,
        current: new THREE.Vector3(),
        target: new THREE.Vector3(),
        initialized: false,
      });
    }

    // --- Erde im Zentrum -------------------------------------------------------
    // Geozentrische Sicht: der Beobachter steht auf der Erde. Alle Koerper
    // (auch Mond und Sonne) stehen nach ihrer geozentrischen ekliptikalen
    // Laenge um die Erde herum — die Mond-Innenbahn ist damit genau die
    // Mond-Umlaufbahn um die Erde. Das Sonnen-Punktlicht steht an der
    // Sonnenposition und erzeugt auf der Erde einen echten Tag/Nacht-Terminator.
    const earthGroup = new THREE.Group();
    earthGroup.position.set(0, 0.35, 0);
    const earthTexture = makeBodyTexture("Earth");
    const earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_SIZE, 32, 24),
      new THREE.MeshStandardMaterial({
        map: earthTexture,
        roughness: 0.8,
        metalness: 0.05,
        emissive: 0xffffff,
        emissiveMap: earthTexture,
        emissiveIntensity: 0.07,
        // Bei starkem Reinzoomen soll die eigene Erde nicht im Nebel versinken.
        fog: false,
      }),
    );
    earthGroup.add(earthMesh);
    // Atmosphären-Schimmer
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_SIZE * 1.18, 24, 18),
      new THREE.MeshBasicMaterial({
        color: 0x6fb7ff,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        fog: false,
      }),
    );
    earthGroup.add(atmosphere);
    const earthGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x6fb7ff,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    earthGlow.scale.setScalar(EARTH_SIZE * 4.2);
    earthGroup.add(earthGlow);
    const earthLabel = makeSprite("Erde", { size: 44, color: "#bfe3ff", scale: 0.55 });
    earthLabel.position.set(0, EARTH_SIZE + 0.55, 0);
    earthGroup.add(earthLabel);
    labelSprites.push(earthLabel);
    skyGroup.add(earthGroup);

    // Sonnenlicht als einziger gerichteter Quell: steht an der Sonnenposition
    // im skyGroup (rotiert mit der Scheibe mit) und erzeugt auf allen Koerpern
    // einen echten Tag/Nacht-Terminator. distance 0 = keine Abschwaechung,
    // damit auch Pluto auf der Aussenbahn voll angestrahlt wird. Leicht erhoeht
    // (y 6), damit die von der Kamera sichtbaren Oberseiten lesbar bleiben.
    const sunLight = new THREE.PointLight(0xfff4e0, 1.25, 0);
    sunLight.position.set(0, 6, 0);
    skyGroup.add(sunLight);

    // --- Aspekt-Abstandslinien (wie die Winkelboegen der Uhr) -----------------
    const aspectGroup = new THREE.Group();
    skyGroup.add(aspectGroup);
    let aspectSignature = "";

    function clearGroup(group) {
      for (const child of [...group.children]) {
        group.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (child.material.map) child.material.map.dispose();
          child.material.dispose();
        }
      }
    }

    function buildAspectLines(model) {
      clearGroup(aspectGroup);
      const positions = new Map((model.positions || []).map((position) => [position.body, position]));
      // Alle aktiven Aspekte zeigen (typisch 13-20), nicht nur die fuenf
      // staerksten: die Orb-Grenzen sind die fachliche Schwelle, die
      // Linienstaerke bildet den Orb innerhalb des Limits ab.
      const active = [...(model.activeAspects || [])]
        .filter((aspect) => aspect.active !== false)
        .sort((first, second) => (first.orb || 0) - (second.orb || 0))
        .slice(0, MAX_ASPECT_LINES);
      let labelCount = 0;

      for (const aspect of active) {
        const first = positions.get(aspect.body1);
        const second = positions.get(aspect.body2);
        if (!first || !second) {
          continue;
        }
        const start = orbitPoint(aspect.body1, first.longitude);
        const end = orbitPoint(aspect.body2, second.longitude);
        const startVec = new THREE.Vector3(start.x, 0.15, start.z);
        const endVec = new THREE.Vector3(end.x, 0.15, end.z);
        // Gebogener Bogen zur Mitte hin (wie ein Winkelbogen am Zifferblatt).
        const mid = startVec.clone().add(endVec).multiplyScalar(0.5);
        const lift = mid.clone().multiplyScalar(0.35);
        mid.add(lift);
        mid.y = 1.1;
        const curve = new THREE.QuadraticBezierCurve3(startVec, mid, endVec);
        const color = ASPECT_KIND_COLORS[aspect.kind] || 0xffd27a;
        const strength = aspectStrength(aspect.orb, aspect.orbLimit);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(curve.getPoints(32)),
          new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: 0.25 + strength * 0.6,
          }),
        );
        aspectGroup.add(line);

        // Labels nur fuer die staerksten Aspekte, sonst wird es unleserlich.
        if (labelCount < MAX_ASPECT_LABELS) {
          labelCount += 1;
          const label = makeSprite(
            `${Math.round(aspect.aspectTarget || aspect.angle || 0)}° ${aspect.aspect} · Orb ${(aspect.orb || 0).toFixed(1)}°`,
            { size: 40, color: "#ffffff", scale: 0.42 },
          );
          label.material.color = new THREE.Color(color);
          label.position.copy(curve.getPoint(0.5));
          label.position.y += 0.5;
          aspectGroup.add(label);
        }
      }
    }

    // --- Zeichengrenzen-Hinweise ----------------------------------------------
    const boundaryGroup = new THREE.Group();
    skyGroup.add(boundaryGroup);
    let boundarySignature = "";
    const boundaryPulses = [];

    function buildBoundaryHints(model) {
      clearGroup(boundaryGroup);
      boundaryPulses.length = 0;
      for (const position of model.positions || []) {
        const distance = position.nextSign && Number.isFinite(position.nextSign.distance)
          ? position.nextSign.distance
          : null;
        if (distance === null || distance > BOUNDARY_HINT_DEGREES) {
          continue;
        }
        const nextSignIndex = (signIndexForLongitude(position.longitude) + 1) % 12;
        const boundaryAngle = nextSignIndex * 30 * DEG;
        const radius = orbitRadiusForBody(position.body);
        const marker = new THREE.Mesh(
          new THREE.RingGeometry(0.16, 0.26, 20),
          new THREE.MeshBasicMaterial({
            color: ELEMENT_COLORS[SIGN_ELEMENTS[nextSignIndex]],
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        marker.rotation.x = -Math.PI / 2;
        marker.position.set(
          Math.cos(boundaryAngle) * radius,
          0.08,
          -Math.sin(boundaryAngle) * radius,
        );
        boundaryGroup.add(marker);
        boundaryPulses.push(marker);

        const nextSignName = position.nextSign.sign || SIGN_NAMES[nextSignIndex];
        const label = makeSprite(
          `${BODY_NAMES[position.body] || position.body} ↦ ${nextSignName} in ${distance.toFixed(1)}°`,
          { size: 38, color: "#ffe9b0", scale: 0.4 },
        );
        label.position.set(
          Math.cos(boundaryAngle) * (radius + 0.7),
          0.9,
          -Math.sin(boundaryAngle) * (radius + 0.7),
        );
        boundaryGroup.add(label);
      }
    }

    // --- Snapshot-Annahme ------------------------------------------------------
    let latest = null;

    function render(model) {
      if (!model) {
        return;
      }
      latest = model;
      for (const position of model.positions || []) {
        const entry = planetEntries.get(position.body);
        if (!entry) {
          continue;
        }
        const point = orbitPoint(position.body, position.longitude);
        entry.target.set(point.x, 0.15, point.z);
        if (!entry.initialized) {
          entry.initialized = true;
          entry.current.copy(entry.target);
        }
      }
      const nextAspectSignature = (model.activeAspects || [])
        .map((aspect) => `${aspect.body1}-${aspect.body2}-${aspect.aspect}-${(aspect.orb || 0).toFixed(1)}`)
        .join("|");
      if (nextAspectSignature !== aspectSignature) {
        aspectSignature = nextAspectSignature;
        buildAspectLines(model);
      }
      const nextBoundarySignature = (model.positions || [])
        .map((position) => `${position.body}:${position.sign}:${position.nextSign ? position.nextSign.distance.toFixed(1) : "-"}`)
        .join("|");
      if (nextBoundarySignature !== boundarySignature) {
        boundarySignature = nextBoundarySignature;
        buildBoundaryHints(model);
      }
      const sun = (model.positions || []).find((position) => position.body === "Sun");
      if (sun) {
        const point = orbitPoint("Sun", sun.longitude);
        sunLight.position.set(point.x, 6, point.z);
      }
    }

    // --- Render-Loop ------------------------------------------------------------
    let disposed = false;
    let previousFrameAt = null;
    let elapsed = 0;

    // --- UFO: detailreiche Flugscheibe auf Kepler-Bahn ------------------------
    // Reflexions-Umgebung fuer die Metall-Materialien (dunkler Weltraum mit
    // warmem Sonnen-Fleck), damit der Rumpf realistisch glaenzet.
    function makeUfoEnvMap() {
      const faces = [];
      for (let face = 0; face < 6; face += 1) {
        const canvas = document.createElement("canvas");
        canvas.width = 128;
        canvas.height = 128;
        const context = canvas.getContext("2d");
        const gradient = context.createLinearGradient(0, 0, 0, 128);
        gradient.addColorStop(0, "#0a1420");
        gradient.addColorStop(1, "#02040a");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 128);
        if (face === 2) {
          // +Y-Seite: warmer Sonnen-Fleck als Reflexion.
          const spot = context.createRadialGradient(64, 40, 2, 64, 40, 34);
          spot.addColorStop(0, "rgba(255, 244, 214, 1)");
          spot.addColorStop(0.4, "rgba(255, 220, 150, 0.55)");
          spot.addColorStop(1, "rgba(255, 200, 120, 0)");
          context.fillStyle = spot;
          context.fillRect(0, 0, 128, 128);
        }
        faces.push(canvas);
      }
      const texture = new THREE.CubeTexture(faces);
      if (THREE.sRGBEncoding) {
        texture.encoding = THREE.sRGBEncoding;
      }
      texture.needsUpdate = true;
      return texture;
    }

    function addUfoShield(group, radius) {
      const shield = new THREE.Group();
      const bubble = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 32, 16),
        new THREE.MeshBasicMaterial({
          color: 0x66aaff,
          transparent: true,
          opacity: 0.1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      bubble.scale.y = 0.55;
      shield.add(bubble);
      const equator = new THREE.Mesh(
        new THREE.TorusGeometry(radius, 0.012, 6, 64),
        new THREE.MeshBasicMaterial({
          color: 0x66aaff,
          transparent: true,
          opacity: 0.24,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      equator.rotation.x = Math.PI / 2;
      shield.add(equator);
      shield.position.y = 0.04;
      group.add(shield);
      return shield;
    }

    function addHullPanels(group, material, count, radius, y, width, depth) {
      const geometry = new THREE.BoxGeometry(width, 0.025, depth);
      for (let index = 0; index < count; index += 1) {
        const angle = (index / count) * FULL_TURN;
        const panel = new THREE.Mesh(geometry, material);
        panel.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        panel.rotation.y = Math.PI / 2 - angle;
        group.add(panel);
      }
    }

    function buildUfo() {
      const group = new THREE.Group();
      const envMap = makeUfoEnvMap();
      const hullMaterial = new THREE.MeshStandardMaterial({
        color: 0x9aa4ad,
        metalness: 0.85,
        roughness: 0.28,
        envMap,
      });
      const darkMetal = new THREE.MeshStandardMaterial({
        color: 0x2a2f35,
        metalness: 0.7,
        roughness: 0.35,
        envMap,
      });

      // Rumpf: Lathe-Profil einer klassischen Flugscheibe (72 Segmente).
      const profile = [
        [0.0, 0.3], [0.18, 0.29], [0.36, 0.26], [0.54, 0.21], [0.7, 0.15],
        [0.82, 0.09], [0.9, 0.03], [0.88, -0.03], [0.78, -0.09], [0.62, -0.14],
        [0.44, -0.18], [0.24, -0.21], [0.0, -0.22],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      const hull = new THREE.Mesh(new THREE.LatheGeometry(profile, 72), hullMaterial);
      group.add(hull);

      // Dunkel metallenes Band um die breiteste Kante.
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.895, 0.022, 10, 72), darkMetal);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.03;
      group.add(band);
      addHullPanels(group, darkMetal, 12, 0.72, 0.13, 0.18, 0.08);
      const lowerSeam = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.014, 8, 64), darkMetal);
      lowerSeam.rotation.x = Math.PI / 2;
      lowerSeam.position.y = -0.14;
      group.add(lowerSeam);

      // Glaskuppel mit leuchtendem Kern darin.
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 32, 16, 0, FULL_TURN, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color: 0xbfe8ff,
          metalness: 0.1,
          roughness: 0.05,
          transparent: true,
          opacity: 0.32,
          envMap,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      dome.position.y = 0.27;
      group.add(dome);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }));
      core.position.y = 0.29;
      group.add(core);
      const pilot = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x78d66b, roughness: 0.55 }),
      );
      pilot.scale.set(1, 1.12, 0.9);
      pilot.position.set(0, 0.4, 0.02);
      group.add(pilot);
      for (const side of [1, -1]) {
        const eye = new THREE.Mesh(
          new THREE.SphereGeometry(0.018, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0x101820 }),
        );
        eye.position.set(side * 0.032, 0.42, 0.095);
        group.add(eye);
      }

      // Antenne mit blinkender Spitze.
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.16, 6), hullMaterial);
      antenna.position.y = 0.66;
      group.add(antenna);
      const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5533 }));
      antennaTip.position.y = 0.75;
      group.add(antennaTip);

      // Lichterkranz: 16 Lichter um den Rand, im Kreis laufend blinkend.
      const rimLights = new THREE.Group();
      const rimMaterials = [];
      const palette = [0xff5533, 0xffc233, 0x66ff99, 0x66ccff, 0xffffff];
      for (let index = 0; index < 16; index += 1) {
        const angle = (index / 16) * FULL_TURN;
        const color = palette[index % palette.length];
        const material = new THREE.MeshBasicMaterial({ color });
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), material);
        light.position.set(Math.cos(angle) * 0.86, 0.045, Math.sin(angle) * 0.86);
        rimLights.add(light);
        rimMaterials.push({ material, base: new THREE.Color(color) });
      }
      group.add(rimLights);

      // Kein Triebwerkslicht unter dem Rumpf (ausdruecklicher Wunsch):
      // das erste UFO fliegt ohne Schein, Kegel und Punktlicht darunter.

      for (let index = 0; index < 4; index += 1) {
        const angle = (index / 4) * FULL_TURN + Math.PI / 4;
        const x = Math.cos(angle) * 0.38;
        const z = Math.sin(angle) * 0.38;
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.18, 6), darkMetal);
        strut.position.set(x, -0.25, z);
        strut.rotation.z = Math.cos(angle) * 0.25;
        strut.rotation.x = Math.sin(angle) * 0.25;
        group.add(strut);
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), darkMetal);
        foot.position.set(x * 1.08, -0.34, z * 1.08);
        group.add(foot);
      }
      const shield = addUfoShield(group, 1.12);
      group.scale.setScalar(UFO_MODEL_SCALE);
      return { group, rimLights, rimMaterials, core, antennaTip, shield };
    }

    // --- Zweites UFO: kantiger Stealth-Abfangjaeger (sichtbar anders) --------
    function buildUfo2() {
      const group = new THREE.Group();
      const envMap = makeUfoEnvMap();
      const hullMaterial = new THREE.MeshStandardMaterial({
        color: 0x3a4048,
        metalness: 0.9,
        roughness: 0.38,
        envMap,
      });
      const darkMetal = new THREE.MeshStandardMaterial({
        color: 0x16191d,
        metalness: 0.8,
        roughness: 0.45,
        envMap,
      });

      // Scharfer Delta-Rumpf: vierkantige Lathe-Silhouette statt runder Scheibe.
      const profile = [
        [0.0, 0.2], [0.3, 0.18], [0.6, 0.11], [0.85, 0.02], [0.98, -0.05],
        [0.72, -0.11], [0.38, -0.15], [0.0, -0.17],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      const hull = new THREE.Mesh(new THREE.LatheGeometry(profile, 4), hullMaterial);
      hull.rotation.y = Math.PI / 4;
      group.add(hull);
      addHullPanels(group, hullMaterial, 8, 0.72, 0.04, 0.22, 0.07);
      for (const side of [1, -1]) {
        const wingStrip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.025, 0.035), darkMetal);
        wingStrip.position.set(side * 0.48, 0.09, 0.12);
        wingStrip.rotation.y = side * 0.42;
        group.add(wingStrip);
      }

      // Gepanzerte Sensor-Kuppel statt Glasdom: Blister mit rotem Sensorauge.
      const blister = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), darkMetal);
      blister.scale.set(1, 0.6, 1.2);
      blister.position.set(0, 0.16, 0.18);
      group.add(blister);
      const sensorEye = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xff2222 }),
      );
      sensorEye.position.set(0, 0.2, 0.42);
      group.add(sensorEye);

      // Zwei vertikale Stabilisierungsfinnen hinten.
      for (const side of [1, -1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.42), darkMetal);
        fin.position.set(side * 0.3, 0.24, -0.42);
        fin.rotation.z = side * 0.35;
        group.add(fin);
      }
      const centerFin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.28, 0.36), hullMaterial);
      centerFin.position.set(0, 0.25, -0.42);
      group.add(centerFin);

      // Lichterkranz: 8 rote Lichter statt bunter Palette.
      const rimLights = new THREE.Group();
      const rimMaterials = [];
      for (let index = 0; index < 8; index += 1) {
        const angle = (index / 8) * FULL_TURN;
        const material = new THREE.MeshBasicMaterial({ color: 0xff3322 });
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), material);
        light.position.set(Math.cos(angle) * 0.9, 0.0, Math.sin(angle) * 0.9);
        rimLights.add(light);
        rimMaterials.push({ material, base: new THREE.Color(0xff3322) });
      }
      group.add(rimLights);

      // Doppeltriebwerk hinten: zwei Gondeln mit orange-rotem Schein (anders
      // als das entfernte Unterlicht des ersten UFOs).
      const engineGlows = [];
      const engineCones = [];
      for (const side of [1, -1]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.5, 10), darkMetal);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(side * 0.42, -0.02, -0.62);
        group.add(pod);
        const glow = new THREE.Mesh(
          new THREE.CircleGeometry(0.1, 16),
          new THREE.MeshBasicMaterial({
            color: 0xff7a33,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        glow.position.set(side * 0.42, -0.02, -0.88);
        group.add(glow);
        engineGlows.push(glow);
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.16, 0.9, 12, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xff5a22,
            transparent: true,
            opacity: 0.12,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        cone.rotation.x = -Math.PI / 2;
        cone.position.set(side * 0.42, -0.02, -1.35);
        group.add(cone);
        engineCones.push(cone);
      }

      for (const side of [1, -1]) {
        for (const front of [1, -1]) {
          const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 8), darkMetal);
          thruster.rotation.z = Math.PI / 2;
          thruster.position.set(side * 0.68, -0.03, front * 0.18);
          group.add(thruster);
        }
      }

      // Zwei Blade-Antennen statt Stabantenne.
      for (const side of [1, -1]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.08), hullMaterial);
        blade.position.set(side * 0.16, 0.34, -0.15);
        blade.rotation.z = side * 0.3;
        group.add(blade);
      }

      const shield = addUfoShield(group, 1.16);
      group.scale.setScalar(UFO_MODEL_SCALE);
      return { group, rimLights, rimMaterials, sensorEye, engineGlows, engineCones, shield };
    }

    // --- Flotte und Kampfzustand ---------------------------------------------
    // UFO 1 schiesst rot, UFO 2 blau. heading/bank liegen pro Craft.
    const crafts = [
      {
        index: 0, orbit: UFO_ORBIT, laserColor: 0xff2a1a,
        heading: 0, bank: 0, pitch: 0, roll: 0, warpCount: 0,
        previous: new THREE.Vector3(), hasPrevious: false, warpFrom: null, messageText: "",
        ...buildUfo(),
      },
      {
        index: 1, orbit: UFO2_ORBIT, laserColor: 0x2a6bff,
        heading: 0, bank: 0, pitch: 0, roll: 0, warpCount: 0,
        previous: new THREE.Vector3(), hasPrevious: false, warpFrom: null, messageText: "",
        ...buildUfo2(),
      },
    ];
    for (const craft of crafts) {
      scene.add(craft.group);
      craft.messageSprite = makeSprite("", { size: 34, color: "#8fd8ff", scale: 0.34 });
      craft.messageSprite.visible = false;
      scene.add(craft.messageSprite);
    }

    const combat = {
      active: false,
      t0: 0,
      cooldownUntil: 0,
    };
    const nextFireAt = [0, 0];

    function updateCombatState(t, p1, p2) {
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y, p1.z - p2.z);
      if (!combat.active && t >= combat.cooldownUntil && dist < ENCOUNTER_DIST) {
        combat.active = true;
        combat.t0 = t;
        nextFireAt[0] = t + 0.5;
        nextFireAt[1] = t + 0.75;
      }
      if (!combat.active) {
        return;
      }
      if (t - combat.t0 >= FIGHT_DURATION) {
        combat.active = false;
        combat.cooldownUntil = t + FIGHT_COOLDOWN;
      }
    }

    function updateCraft(craft, t, delta, kepler, warpActive) {
      const ahead = warpedUfoOrbitPosition(t + 0.05, craft.orbit, craft.warpCount);
      const bob = Math.sin(t * 1.3 + craft.index * 2.1) * 0.06;
      let px = kepler.x;
      let py = kepler.y + bob;
      let pz = kepler.z;
      if (combat.active) {
        const evasion = combatEvasionAt(t - combat.t0);
        const dx = ahead.x - kepler.x;
        const dz = ahead.z - kepler.z;
        const length = Math.hypot(dx, dz) || 1;
        const side = craft.index === 0 ? 1 : -1;
        px += (dz / length) * 0.4 * evasion * side;
        pz += (-dx / length) * 0.4 * evasion * side;
        py += (craft.index === 0 ? 1 : -1) * 1.1 * evasion;
      }
      if (!craft.hasPrevious) {
        craft.heading = Math.atan2(ahead.x - kepler.x, ahead.z - kepler.z);
      }
      const dx = craft.hasPrevious ? px - craft.previous.x : ahead.x - kepler.x;
      const dy = craft.hasPrevious ? py - craft.previous.y : ahead.y - kepler.y;
      const dz = craft.hasPrevious ? pz - craft.previous.z : ahead.z - kepler.z;
      const horizontal = Math.hypot(dx, dz);
      const targetHeading = horizontal > 0.000001 ? Math.atan2(dx, dz) : craft.heading;
      const headingDelta = wrapAngle(targetHeading - craft.heading);
      const turnRate = headingDelta / Math.max(delta, 0.001);
      const targetBank = Math.max(-0.45, Math.min(0.45, -turnRate * 0.08));
      const targetPitch = Math.max(-0.25, Math.min(0.25,
        -Math.atan2(dy, Math.max(horizontal, 0.001)) * 0.35));
      craft.heading = wrapAngle(craft.heading + headingDelta * (1 - Math.exp(-5 * delta)));
      craft.bank += (targetBank - craft.bank) * (1 - Math.exp(-4 * delta));
      craft.pitch += (targetPitch - craft.pitch) * (1 - Math.exp(-4 * delta));
      const rollAngle = !combat.active && !warpActive ? ufoRollAngleAt(t, craft.index) : 0;
      if (rollAngle > 0) {
        craft.roll = rollAngle;
      } else {
        craft.roll = wrapAngle(craft.roll + wrapAngle(-craft.roll) * (1 - Math.exp(-8 * delta)));
      }
      craft.group.position.set(px, py, pz);
      craft.group.rotation.order = "YXZ";
      craft.group.rotation.set(craft.pitch, craft.heading, craft.bank + craft.roll);
      craft.previous.set(px, py, pz);
      craft.hasPrevious = true;

      const message = !combat.active && !warpActive ? ufoMessageAt(t, craft.index) : null;
      if (message) {
        if (craft.messageText !== message.text) {
          const previousMap = craft.messageSprite.material.map;
          craft.messageSprite.material.map = makeTextTexture(message.text, { size: 34, color: "#8fd8ff" });
          craft.messageSprite.material.needsUpdate = true;
          if (previousMap) {
            previousMap.dispose();
          }
          craft.messageText = message.text;
        }
        craft.messageSprite.position.set(px, py + 1.05, pz);
        craft.messageSprite.material.opacity = smoothstep(0, 0.12, message.progress)
          * (1 - smoothstep(0.82, 1, message.progress));
        craft.messageSprite.visible = true;
      } else {
        craft.messageSprite.visible = false;
      }

      // Lichterkranz: im Kampf schneller drehen und blitzen.
      const blinkRate = combat.active ? 7.5 : 2.4;
      craft.rimLights.rotation.y = t * (combat.active ? 1.6 : 0.5) * (craft.index === 0 ? 1 : -1);
      craft.rimMaterials.forEach((entry, index) => {
        const phase = t * blinkRate - index * 0.42;
        const blink = Math.pow(Math.max(0, Math.sin(phase)), 6);
        const intensity = 0.18 + 0.82 * blink;
        entry.material.color.setRGB(entry.base.r * intensity, entry.base.g * intensity, entry.base.b * intensity);
      });

      if (craft.antennaTip) {
        craft.antennaTip.material.color.setHex(Math.sin(t * 3.1) > 0.2 ? 0xff5533 : 0x4a1510);
      }
      if (craft.sensorEye) {
        craft.sensorEye.material.color.setHex(Math.sin(t * 5.3) > 0 ? 0xff2222 : 0x4a0d0d);
      }
      if (craft.core) {
        const pulse = 0.75 + 0.25 * Math.sin(t * 7.3) * Math.sin(t * 2.1);
        craft.core.material.color.setRGB(1, 0.95, 0.75 + 0.25 * pulse);
      }
      if (craft.engineGlows) {
        const pulse = 0.75 + 0.25 * Math.sin(t * 7.3 + craft.index) * Math.sin(t * 2.1);
        craft.engineGlows.forEach((glow) => {
          glow.material.opacity = 0.55 + 0.35 * pulse;
          glow.scale.setScalar(0.9 + 0.2 * pulse);
        });
        craft.engineCones.forEach((cone) => {
          cone.material.opacity = 0.06 + 0.08 * pulse;
        });
      }
    }

    // --- Laser-System: rote Strahlen (UFO 1) gegen blaue (UFO 2) --------------
    // Homing-Bolzen mit Kern + Halo, Muendungsfeuer und Einschlagsblitze.
    const bolts = [];
    const flashes = [];
    const boltGeometry = new THREE.CylinderGeometry(0.07, 0.07, 1, 6, 1, true);
    const haloGeometry = new THREE.CylinderGeometry(0.2, 0.2, 1, 6, 1, true);
    const upAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 12; i += 1) {
      const group = new THREE.Group();
      const core = new THREE.Mesh(boltGeometry, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      const halo = new THREE.Mesh(haloGeometry, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      group.add(core);
      group.add(halo);
      group.visible = false;
      scene.add(group);
      bolts.push({
        group, core, halo, active: false,
        from: new THREE.Vector3(), targetIndex: 0, t0: 0, dur: 0.22,
        color: new THREE.Color(),
      });
    }
    // Weiche Glow-Sprites (vorhandene radiale Glow-Textur) fuer Muendungsfeuer und Einschlaege.
    for (let i = 0; i < 10; i += 1) {
      const mesh = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      mesh.visible = false;
      scene.add(mesh);
      flashes.push({ mesh, active: false, t0: 0, dur: 0.3, from: 0.3, to: 1.6, color: new THREE.Color() });
    }

    function spawnFlash(position, color, t, from, to, dur) {
      const slot = flashes.find((flash) => !flash.active) || flashes[0];
      slot.active = true;
      slot.t0 = t;
      slot.dur = dur;
      slot.from = from;
      slot.to = to;
      slot.color.setHex(color);
      slot.mesh.position.copy(position);
      slot.mesh.visible = true;
    }

    function fireBolt(shooterIndex, t) {
      const shooter = crafts[shooterIndex];
      const slot = bolts.find((bolt) => !bolt.active) || bolts[0];
      slot.active = true;
      slot.t0 = t;
      slot.dur = 0.3;
      slot.targetIndex = 1 - shooterIndex;
      slot.color.setHex(shooter.laserColor);
      slot.from.copy(shooter.group.position);
      slot.core.material.color.copy(slot.color);
      slot.halo.material.color.copy(slot.color);
      slot.group.visible = true;
      spawnFlash(shooter.group.position, shooter.laserColor, t, 0.7, 0.1, 0.16);
      nextFireAt[shooterIndex] = t + 0.34 + ((shooterIndex * 3 + Math.floor(t * 7)) % 4) * 0.07;
    }

    // Schockwellen-Ringe: expandierende Torus-Ringe, zur Kamera ausgerichtet.
    const rings = [];
    const ringGeometry = new THREE.TorusGeometry(1, 0.05, 8, 32);
    for (let i = 0; i < 6; i += 1) {
      const mesh = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      mesh.visible = false;
      scene.add(mesh);
      rings.push({ mesh, active: false, t0: 0, dur: 0.5, color: new THREE.Color() });
    }

    function spawnRing(position, color, t) {
      const slot = rings.find((ring) => !ring.active) || rings[0];
      slot.active = true;
      slot.t0 = t;
      slot.dur = 0.5;
      slot.color.setHex(color);
      slot.mesh.position.copy(position);
      slot.mesh.visible = true;
    }

    const boltHead = new THREE.Vector3();
    const boltTail = new THREE.Vector3();
    const boltDir = new THREE.Vector3();
    const boltMid = new THREE.Vector3();

    function updateLasers(t) {
      if (combat.active) {
        const ct = t - combat.t0;
        if (ct > 0.5 && ct < FIGHT_DURATION - 0.5) {
          for (let i = 0; i < 2; i += 1) {
            if (t >= nextFireAt[i]) {
              fireBolt(i, t);
            }
          }
        }
      }
      for (const bolt of bolts) {
        if (!bolt.active) {
          continue;
        }
        const u = (t - bolt.t0) / bolt.dur;
        const target = crafts[bolt.targetIndex].group.position;
        if (u >= 1) {
          bolt.active = false;
          bolt.group.visible = false;
          spawnFlash(target, bolt.color.getHex(), t, 0.3, 2.8, 0.45);
          spawnRing(target, bolt.color.getHex(), t);
          continue;
        }
        // Homing: der Bolzen verfolgt das aktuelle Ziel.
        boltHead.copy(bolt.from).lerp(target, u);
        boltTail.copy(bolt.from).lerp(target, Math.max(0, u - 0.5));
        boltDir.copy(boltHead).sub(boltTail);
        const len = boltDir.length() || 0.001;
        boltMid.copy(boltHead).add(boltTail).multiplyScalar(0.5);
        bolt.group.position.copy(boltMid);
        bolt.group.quaternion.setFromUnitVectors(upAxis, boltDir.normalize());
        bolt.group.scale.set(1, len, 1);
      }
      for (const flash of flashes) {
        if (!flash.active) {
          continue;
        }
        const u = (t - flash.t0) / flash.dur;
        if (u >= 1) {
          flash.active = false;
          flash.mesh.visible = false;
          continue;
        }
        flash.mesh.scale.setScalar(flash.from + (flash.to - flash.from) * u);
        flash.mesh.material.color.copy(flash.color);
        flash.mesh.material.opacity = (1 - u) * 0.9;
      }
      for (const ring of rings) {
        if (!ring.active) {
          continue;
        }
        const u = (t - ring.t0) / ring.dur;
        if (u >= 1) {
          ring.active = false;
          ring.mesh.visible = false;
          continue;
        }
        ring.mesh.scale.setScalar(0.5 + 3.2 * u);
        ring.mesh.material.color.copy(ring.color);
        ring.mesh.material.opacity = (1 - u) * 0.85;
        ring.mesh.lookAt(camera.position);
      }
    }

    function updateWarpJumps(t) {
      const states = crafts.map((craft) => warpStateAt(t, craft.index));
      for (const craft of crafts) {
        const state = states[craft.index];
        if (state.count === craft.warpCount) {
          continue;
        }
        craft.warpFrom = craft.group.position.clone();
        craft.warpCount = state.count;
        craft.hasPrevious = false;
        if (combat.active) {
          combat.active = false;
          combat.cooldownUntil = t + 4;
        }
        for (const bolt of bolts) {
          bolt.active = false;
          bolt.group.visible = false;
        }
      }
      return states;
    }

    // Scrollrad-Zoom: Faktor auf den Kamera-Abstand (1 = Standard-Schwenk).
    // Scrollen nach oben (deltaY < 0) holt die Kamera heran, nach unten
    // schiebt sie weg. Der Nebel wird mit dem Faktor mitgezogen, sonst
    // versinkt die Scheibe beim Herauszoomen im Nebel.
    const ZOOM_MIN = 0.12;
    const ZOOM_MAX = 3;
    let zoom = 1;

    function onWheel(event) {
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * Math.exp(delta * 0.0015)));
    }
    container.addEventListener("wheel", onWheel, { passive: false });

    function syncSize() {
      const width = container.clientWidth || 640;
      const height = container.clientHeight || 480;
      const canvas = renderer.domElement;
      if (canvas.width !== width || canvas.height !== height) {
        renderer.setSize(width, height, false);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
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
      if (!latest || container.offsetWidth === 0) {
        return;
      }
      syncSize();
      const blend = 1 - Math.exp(-LERP_RATE * delta);

      // Langsame Rotation der Himmelsscheibe und Kamera-Schwenk.
      skyGroup.rotation.y = elapsed * 0.03;
      camera.position.set(
        Math.sin(elapsed * 0.1) * 2.2 * zoom,
        30 * zoom,
        (24 + Math.cos(elapsed * 0.08) * 1.5) * zoom,
      );
      camera.lookAt(0, 0, 0);
      scene.fog.near = 30 * zoom;
      scene.fog.far = 70 * zoom;

      // Beim starken Reinzoomen auf die eigene Erde (Kontinent-Inspektion)
      // blenden Labels sowie Aspekt- und Grenz-Overlays aus, damit die Sicht
      // auf die Kontinente frei bleibt. Beim Herauszoomen erscheinen sie wieder.
      const overlaysVisible = zoom > 0.4;
      aspectGroup.visible = overlaysVisible;
      boundaryGroup.visible = overlaysVisible;
      for (const label of labelSprites) {
        label.visible = overlaysVisible;
      }

      // Sterne funkeln dezent.
      starMaterial.opacity = 0.65 + 0.25 * Math.sin(elapsed * 1.7);

      for (const [body, entry] of planetEntries) {
        entry.current.lerp(entry.target, blend);
        entry.group.position.copy(entry.current);
        // Atmosphären (Halo) und Eigenleuchten bleiben statisch — die Planeten
        // atmen nicht mehr groessen- oder helligkeitsmaessig.
      }

      // Die Erde dreht sich langsam um sich selbst.
      earthMesh.rotation.y = elapsed * 0.06;

      // Zwei UFOs auf gegenlaeufigen Kepler-Bahnen; bei Begegnung Luftkampf.
      const warpStates = updateWarpJumps(elapsed);
      const ufoPositions = crafts.map((craft) => warpedUfoOrbitPosition(
        elapsed, craft.orbit, craft.warpCount,
      ));
      updateCombatState(elapsed, ufoPositions[0], ufoPositions[1]);
      for (const craft of crafts) {
        updateCraft(craft, elapsed, delta, ufoPositions[craft.index], warpStates[craft.index].active);
        if (craft.warpFrom) {
          spawnRing(craft.warpFrom, 0x66ccff, elapsed);
          spawnRing(craft.group.position, 0x66ccff, elapsed);
          spawnFlash(craft.group.position, 0x66ccff, elapsed, 0.4, 2.4, 0.65);
          craft.warpFrom = null;
        }
      }
      updateLasers(elapsed);

      for (const marker of boundaryPulses) {
        const pulse = 1 + 0.35 * Math.sin(elapsed * 5);
        marker.scale.setScalar(pulse);
        marker.material.opacity = 0.5 + 0.4 * Math.sin(elapsed * 5);
      }

      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);

    function dispose() {
      disposed = true;
      container.removeEventListener("wheel", onWheel);
      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    }

    function debug() {
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        canvasRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        planetCount: planetEntries.size,
        hasEarth: Boolean(earthGroup.parent),
        aspectLines: aspectGroup.children.length,
        boundaryHints: boundaryGroup.children.length,
        hasSnapshot: Boolean(latest),
        zoom,
        ufo: (() => {
          camera.updateMatrixWorld();
          const projected = crafts[0].group.position.clone().project(camera);
          return {
            position: crafts[0].group.position.toArray().map((value) => Math.round(value * 100) / 100),
            ndc: [projected.x, projected.y, projected.z].map((value) => Math.round(value * 1000) / 1000),
            inFrame: Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 && projected.z < 1,
          };
        })(),
        ufo2: (() => {
          const projected = crafts[1].group.position.clone().project(camera);
          return {
            position: crafts[1].group.position.toArray().map((value) => Math.round(value * 100) / 100),
            ndc: [projected.x, projected.y, projected.z].map((value) => Math.round(value * 1000) / 1000),
            inFrame: Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 && projected.z < 1,
          };
        })(),
        combat: {
          active: combat.active,
          sinceStart: combat.active ? Math.round((elapsed - combat.t0) * 10) / 10 : 0,
          activeBolts: bolts.filter((bolt) => bolt.active).length,
          boltColors: bolts.filter((bolt) => bolt.active).map((bolt) => bolt.color.getHexString()),
          activeRings: rings.filter((ring) => ring.active).length,
          warpCounts: crafts.map((craft) => craft.warpCount),
          warped: crafts.map((craft) => craft.warpCount % 2 === 1),
          messages: crafts.filter((craft) => craft.messageSprite.visible).map((craft) => craft.messageText),
        },
      };
    }

    return { enabled: true, render, dispose, debug };
  }

  return {
    createOrbits,
    solveKepler,
    ufoOrbitPosition,
    warpedUfoOrbitPosition,
    warpStateAt,
    combatEvasionAt,
    wrapAngle,
    ufoRollAngleAt,
    ufoMessageAt,
    UFO_ORBIT,
    UFO2_ORBIT,
    UFO_MODEL_SCALE,
    WARP_FIRST_SECONDS,
    WARP_INTERVAL_SECONDS,
    WARP_EFFECT_SECONDS,
    ROLL_FIRST_SECONDS,
    ROLL_INTERVAL_SECONDS,
    ROLL_DURATION_SECONDS,
    UFO_MESSAGES,
    ENCOUNTER_DIST,
    FIGHT_DURATION,
    longitudeToAngle,
    signIndexForLongitude,
    orbitRadiusForBody,
    orbitPoint,
    aspectStrength,
    BODY_ORDER,
    SIGN_NAMES,
    SIGN_GLYPHS,
  };
});
