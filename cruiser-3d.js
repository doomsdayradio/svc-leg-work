(function attachCruiser3D(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.Cruiser3D = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createCruiser3DModule() {
  "use strict";

  // 3D-Wasteland fuer den Chaos Cruiser (three.js, r128 wie im Projekt):
  // Wuestenboden mit Felsen, Zonen (Strahlung gruen, Nebel grau, Schotter),
  // Doomsday-Masten mit roten Beacons, die Basis "Doomsday Radio" als
  // Funkturm mit Schuessel und Radar-Sweep, drei Autos mit Dachsensoren,
  // Datensammel-Partikeln und Schadensrauch, zwei kreisende Aufklaerungs-Drohnen
  // mit Laser-Warnkreis, Einschlagstrahl, Kratern und Wetter-Partikeln
  // (Sandsturm, Säureregen, Nebel, Strahlensturm).
  // Reine Visualisierung: die Spiellogik bleibt in cruiser.js.
  // Ohne THREE wird ein No-op-Stub geliefert.

  const FULL_TURN = Math.PI * 2;
  const ORBIT_RADIUS = 62;
  const ORBIT_HEIGHT = 34;
  const PARTICLE_COUNT = 900;
  const WORLD_HALF = 130;

  const TERRAIN_COLORS = Object.freeze({ road: 0x7d7160, gravel: 0x6a5a42, sand: 0x97855a });

  const WEATHER_VISUALS = Object.freeze({
    clear: Object.freeze({ fog: 0x0d1410, density: 0.006, particle: 0x8a7a5f, opacity: 0.25, size: 0.4, beam: 0.14 }),
    sandstorm: Object.freeze({ fog: 0x6b5a3e, density: 0.016, particle: 0xb09a6a, opacity: 0.75, size: 0.55, beam: 0.3 }),
    acid: Object.freeze({ fog: 0x1e2a18, density: 0.012, particle: 0x7fbf3f, opacity: 0.7, size: 0.45, beam: 0.2 }),
    fog: Object.freeze({ fog: 0x3a444e, density: 0.009, particle: 0x9fb4c7, opacity: 0.25, size: 0.8, beam: 0.34 }),
    strahlung: Object.freeze({ fog: 0x14251a, density: 0.014, particle: 0x39ff6a, opacity: 0.6, size: 0.5, beam: 0.24 }),
  });

  // Deterministischer LCG fuer die Szenen-Dekoration (stabile Optik).
  function makeRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  // Weicher Lichtverlauf fuer die Scheinwerfer: entlang der Laenge (u) vom Auto
  // weg ausblendend, quer (v) an beiden Raendern weich auslaufend. Eine
  // gemeinsame Textur fuer alle Lichtflaechen aller Autos.
  let beamTexture = null;
  function buildBeamTexture() {
    if (beamTexture) {
      return beamTexture;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    const image = context.createImageData(256, 64);
    for (let y = 0; y < 64; y += 1) {
      const edge = Math.pow(Math.sin((Math.PI * y) / 63), 0.45);
      for (let x = 0; x < 256; x += 1) {
        const fade = Math.pow(1 - x / 255, 1.0);
        const offset = (y * 256 + x) * 4;
        image.data[offset] = 255;
        image.data[offset + 1] = 242;
        image.data[offset + 2] = 204;
        image.data[offset + 3] = Math.round(255 * fade * edge);
      }
    }
    context.putImageData(image, 0, 0);
    beamTexture = new THREE.CanvasTexture(canvas);
    return beamTexture;
  }

  function createCruiser3D(options) {
    const { container, getSnapshot } = options || {};
    const stub = { enabled: false, dispose() {}, debug() { return null; } };
    if (typeof THREE === "undefined" || !container || typeof getSnapshot !== "function") {
      return stub;
    }

    let renderer = null;
    try {
      const canvas = document.createElement("canvas");
      canvas.className = "cruiser-3d-canvas";
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setClearColor(0x070d0a, 1);
      // Bewusst WITHOUT outputEncoding (r128, siehe slotmachine-3d.js).
      container.appendChild(canvas);
    } catch (error) {
      return stub;
    }

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(WEATHER_VISUALS.clear.fog, WEATHER_VISUALS.clear.density);
    // Hintergrund in Nebelfarbe: Jenseits der Karte geht der Horizont
    // nahtlos im Wetter auf, statt schwarz abzubrechen.
    scene.background = new THREE.Color(WEATHER_VISUALS.clear.fog);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1500);
    camera.position.set(0, 60, 100);
    camera.lookAt(0, 1, 0);

    scene.add(new THREE.AmbientLight(0x9fb4a8, 0.7));
    const sun = new THREE.DirectionalLight(0xffe8c0, 1.0);
    sun.position.set(40, 80, 30);
    scene.add(sun);

    const random = makeRandom(1337);
    const disposables = [];
    const track = (resource) => {
      disposables.push(resource);
      return resource;
    };

    // --- Gelaende-Anbindung (Spiellogik aus cruiser.js) ---------------------
    // Die 3D-Szene bleibt reine Visualisierung; Hoehen und Kurven kommen aus
    // CruiserGame (groundHeight, pointOnEdge).
    let gameApiCache = null;
    function gameApi() {
      if (gameApiCache === null) {
        const game = typeof globalThis !== "undefined" ? globalThis.CruiserGame : null;
        gameApiCache = game && typeof game.groundHeight === "function" ? game : false;
      }
      return gameApiCache || null;
    }

    function terrainY(x, z) {
      const game = gameApi();
      return game ? game.groundHeight(x, z) : 0;
    }

    function edgePoint(aId, bId, t) {
      const game = gameApi();
      if (game && typeof game.pointOnEdge === "function") {
        return game.pointOnEdge(aId, bId, t);
      }
      return null;
    }

    // Legt eine in der XY-Ebene liegende Geometrie aufs Gelaende.
    // Verwendung: mesh.rotation.x = -PI/2, mesh.position.set(offsetX, 0, offsetZ).
    // scaleXY kompensiert eine Skalierung der Mesh-X/Y-Achsen, damit z. B.
    // expandierende Ringe bodenhaft bleiben (mesh.scale.set(scaleXY, scaleXY, 1)
    // laesst die lokalen Z-Hoehen unskaliert). relativeToY zieht eine Basis-
    // Hoehe ab (fuer Teile in einer Gruppe, die selbst auf baseY sitzt).
    function drapeGeometry(geometry, offsetX, offsetZ, lift, scaleXY, relativeToY) {
      const scale = scaleXY || 1;
      const baseY = relativeToY || 0;
      const position = geometry.attributes.position;
      for (let index = 0; index < position.count; index += 1) {
        const worldX = offsetX + position.getX(index) * scale;
        const worldZ = offsetZ - position.getY(index) * scale;
        position.setZ(index, terrainY(worldX, worldZ) + lift - baseY);
      }
      position.needsUpdate = true;
      return geometry;
    }

    // Scheibe mit mehreren Ringen, die dem Gelaende folgt (Zonen-Markierungen).
    // Die Vertices liegen direkt in der XZ-Ebene (Y = Hoehe), kein Rotation
    // noetig. relativeToY wie bei drapeGeometry.
    function terrainDiscGeometry(centerX, centerZ, radius, lift, relativeToY) {
      const RINGS = 5;
      const SEGMENTS = 48;
      const baseY = relativeToY || 0;
      const positions = [centerX, terrainY(centerX, centerZ) + lift - baseY, centerZ];
      const indices = [];
      for (let ring = 1; ring <= RINGS; ring += 1) {
        const ringRadius = (radius * ring) / RINGS;
        for (let segment = 0; segment < SEGMENTS; segment += 1) {
          const angle = (segment / SEGMENTS) * FULL_TURN;
          const worldX = centerX + Math.cos(angle) * ringRadius;
          const worldZ = centerZ + Math.sin(angle) * ringRadius;
          positions.push(worldX, terrainY(worldX, worldZ) + lift - baseY, worldZ);
        }
      }
      const ringStart = (ring) => 1 + (ring - 1) * SEGMENTS;
      for (let segment = 0; segment < SEGMENTS; segment += 1) {
        const next = (segment + 1) % SEGMENTS;
        indices.push(0, ringStart(1) + next, ringStart(1) + segment);
      }
      for (let ring = 1; ring < RINGS; ring += 1) {
        for (let segment = 0; segment < SEGMENTS; segment += 1) {
          const next = (segment + 1) % SEGMENTS;
          const inner = ringStart(ring);
          const outer = ringStart(ring + 1);
          indices.push(inner + segment, outer + next, outer + segment);
          indices.push(inner + segment, inner + next, outer + next);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return geometry;
    }

    // --- Boden und Dekoration -------------------------------------------

    // Boden mit sanften Erhebungen: segmentierte Ebene, deren Vertices auf die
    // Hoehenfunktion der Spiellogik gelegt werden (PlaneGeometry liegt in XY;
    // nach rotation.x = -PI/2 wird lokale +Z zur Welt-Hoehe und lokale y zur
    // Welt-z mit umgekehrtem Vorzeichen — drapeGeometry bildet das ab).
    const groundGeometry = track(new THREE.PlaneGeometry(1200, 1200, 200, 200));
    drapeGeometry(groundGeometry, 0, 0, 0);
    groundGeometry.computeVertexNormals();
    const ground = track(new THREE.Mesh(
      groundGeometry,
      track(new THREE.MeshLambertMaterial({ color: 0x2e2618 })),
    ));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const rockGeometry = track(new THREE.DodecahedronGeometry(1, 0));
    const rockMaterial = track(new THREE.MeshLambertMaterial({ color: 0x3a332a }));
    for (let index = 0; index < 60; index += 1) {
      const angle = random() * FULL_TURN;
      const radius = 20 + random() * 105;
      const scale = 0.6 + random() * 1.8;
      const rock = new THREE.Mesh(rockGeometry, rockMaterial);
      const rockX = Math.cos(angle) * radius;
      const rockZ = Math.sin(angle) * radius;
      rock.position.set(rockX, terrainY(rockX, rockZ) + scale * 0.35, rockZ);
      rock.scale.set(scale, scale * (0.6 + random() * 0.5), scale);
      rock.rotation.set(random() * FULL_TURN, random() * FULL_TURN, random() * FULL_TURN);
      scene.add(rock);
    }

    // Ferne Bergkette am Horizont: dunkle Silhouetten, die je nach Wetter
    // im Nebel verschwinden — so endet die Karte nicht im schwarzen Nichts.
    const mountainGeometry = track(new THREE.ConeGeometry(1, 1, 5));
    const mountainMaterial = track(new THREE.MeshLambertMaterial({ color: 0x1c1710 }));
    for (let index = 0; index < 30; index += 1) {
      const angle = (index / 30) * FULL_TURN + random() * 0.12;
      const radius = 240 + random() * 140;
      const height = 35 + random() * 45;
      const width = 45 + random() * 55;
      const mountain = new THREE.Mesh(mountainGeometry, mountainMaterial);
      mountain.position.set(Math.cos(angle) * radius, height / 2 - 2, Math.sin(angle) * radius);
      mountain.scale.set(width, height, width);
      mountain.rotation.y = random() * FULL_TURN;
      scene.add(mountain);
    }

    // --- Strassennetz ------------------------------------------------------

    const nodeById = new Map();
    const edgeVisuals = new Map();
    function edgeKeyOf(aId, bId) {
      return aId < bId ? aId + "|" + bId : bId + "|" + aId;
    }
    function buildNetwork(snapshot) {
      for (const node of snapshot.nodes) {
        nodeById.set(node.id, node);
      }
      // Deterministischer Phasen-Hash pro Kante (Breiten-Wobble der Fahrbahn).
      const edgePhase = (key) => {
        let hash = 0;
        for (let index = 0; index < key.length; index += 1) {
          hash = (hash * 31 + key.charCodeAt(index)) % 997;
        }
        return hash / 997;
      };
      // Knotengrad: nur an echten Kreuzungen wird ueber den Knoten hinausgebaut.
      const degree = new Map();
      for (const edge of snapshot.edges) {
        degree.set(edge.a, (degree.get(edge.a) || 0) + 1);
        degree.set(edge.b, (degree.get(edge.b) || 0) + 1);
      }
      let edgeOrdinal = 0;
      for (const edge of snapshot.edges) {
        const a = nodeById.get(edge.a);
        const b = nodeById.get(edge.b);
        if (!a || !b) {
          continue;
        }
        const baseColor = TERRAIN_COLORS[edge.terrain] || TERRAIN_COLORS.road;
        const edgeKey = edgeKeyOf(edge.a, edge.b);
        // Fahrbahn als flaches Band entlang der Kurve aus der Spiellogik —
        // die Mittellinie bleibt identisch mit pointOnEdge, damit die Autos
        // auf der Piste bleiben. Neu: die Baender laufen an Kreuzungen ueber
        // den Knoten hinaus (Ueberlappung statt harter Stosskanten), die
        // Breite wobbelt leicht und zwei dunklere Reifenspuren geben der
        // Piste natuerlichen Verschleiss. Die Lift-Staffelung pro Kante
        // verhindert Z-Fighting in den Ueberlappungen.
        const SAMPLES = 40;
        const HALF_WIDTH = 2.1; // wie ROAD_HALF_WORLD in cruiser.js (Hindernis-Freiraum)
        const OVERSHOOT = 2.6; // so weit ueber Kreuzungsknoten hinausgebaut
        const phase = edgePhase(edgeKey);
        const lift = 0.12 + (edgeOrdinal % 4) * 0.05;
        edgeOrdinal += 1;
        const fallbackHeading = Math.atan2(b.z - a.z, b.x - a.x);
        const startPoint = edgePoint(edge.a, edge.b, 0) || { x: a.x, z: a.z, heading: fallbackHeading };
        const endPoint = edgePoint(edge.a, edge.b, 1) || { x: b.x, z: b.z, heading: fallbackHeading };
        const startOvershoot = (degree.get(edge.a) || 0) >= 2 ? OVERSHOOT : 0;
        const endOvershoot = (degree.get(edge.b) || 0) >= 2 ? OVERSHOOT : 0;
        const samples = [];
        // Overshoot-Enden verjuengern sich keilfoermig (Breite bis 20 %), damit
        // die Ueberlappung an Kreuzungen ohne harte Schnittkante auslaeuft.
        if (startOvershoot > 0) {
          for (let k = 3; k >= 1; k -= 1) {
            const dist = (startOvershoot * k) / 3;
            samples.push({
              x: startPoint.x - Math.cos(startPoint.heading) * dist,
              z: startPoint.z - Math.sin(startPoint.heading) * dist,
              heading: startPoint.heading,
              t: 0,
              w: 1 - 0.8 * (k / 3),
            });
          }
        }
        for (let index = 0; index <= SAMPLES; index += 1) {
          const t = index / SAMPLES;
          const point = edgePoint(edge.a, edge.b, t) || {
            x: a.x + (b.x - a.x) * t,
            z: a.z + (b.z - a.z) * t,
            heading: fallbackHeading,
          };
          samples.push({ x: point.x, z: point.z, heading: point.heading, t });
        }
        if (endOvershoot > 0) {
          for (let k = 1; k <= 3; k += 1) {
            const dist = (endOvershoot * k) / 3;
            samples.push({
              x: endPoint.x + Math.cos(endPoint.heading) * dist,
              z: endPoint.z + Math.sin(endPoint.heading) * dist,
              heading: endPoint.heading,
              t: 1,
              w: 1 - 0.8 * (k / 3),
            });
          }
        }
        // Wobble mit sin(pi*t)-Huellkurve: an den Band-Enden (Kreuzungen) ist die
        // Breite exakt HALF_WIDTH, damit Ueberlappungen sauber abschliessen.
        const halfWidthAt = (t) => HALF_WIDTH * (1 + 0.06 * Math.sin(t * Math.PI * 3 + phase * FULL_TURN) * Math.sin(Math.PI * t));
        const buildRibbon = (centerOffset, widthAt, ribbonLift, color, offsetFactor) => {
          const positions = [];
          const indices = [];
          for (let index = 0; index < samples.length; index += 1) {
            const sample = samples[index];
            const perpX = -Math.sin(sample.heading);
            const perpZ = Math.cos(sample.heading);
            const halfWidth = widthAt(sample.t) * (sample.w === undefined ? 1 : sample.w);
            const centerX = sample.x + perpX * centerOffset;
            const centerZ = sample.z + perpZ * centerOffset;
            const y = terrainY(centerX, centerZ) + ribbonLift;
            positions.push(
              centerX + perpX * halfWidth, y, centerZ + perpZ * halfWidth,
              centerX - perpX * halfWidth, y, centerZ - perpZ * halfWidth,
            );
            if (index < samples.length - 1) {
              const cursor = index * 2;
              indices.push(cursor, cursor + 1, cursor + 2);
              indices.push(cursor + 1, cursor + 3, cursor + 2);
            }
          }
          const geometry = track(new THREE.BufferGeometry());
          geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
          geometry.setIndex(indices);
          geometry.computeVertexNormals();
          const material = track(new THREE.MeshLambertMaterial({
            color,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: offsetFactor,
            polygonOffsetUnits: offsetFactor,
          }));
          const mesh = new THREE.Mesh(geometry, material);
          scene.add(mesh);
          return { mesh, material };
        };
        const road = buildRibbon(0, halfWidthAt, lift, baseColor, -1);
        // Reifenspuren: zwei schmale, dunklere Baender auf der Fahrbahn.
        const rutColor = new THREE.Color(baseColor).multiplyScalar(0.72);
        buildRibbon(0.85, () => 0.16, lift + 0.03, rutColor, -3);
        buildRibbon(-0.85, () => 0.16, lift + 0.03, rutColor, -3);
        edgeVisuals.set(edgeKey, {
          material: road.material,
          baseColor: new THREE.Color(baseColor),
          mesh: road.mesh,
        });
      }
    }

    // --- Zonen -------------------------------------------------------------

    const zonePulses = [];
    function addZoneDisc(x, z, radius, color, opacity) {
      const material = track(new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const disc = new THREE.Mesh(track(terrainDiscGeometry(x, z, radius, 0.06)), material);
      scene.add(disc);
      zonePulses.push({ material, base: opacity, speed: 1.4 + random() });
      return disc;
    }

    function buildMast(x, z) {
      const group = new THREE.Group();
      const baseY = terrainY(x, z);
      const metal = track(new THREE.MeshLambertMaterial({ color: 0x4a5560 }));
      const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.35, 0.5, 20, 8)), metal);
      pole.position.y = 10;
      group.add(pole);
      for (const height of [6, 12, 17]) {
        const bar = new THREE.Mesh(track(new THREE.BoxGeometry(4.5, 0.18, 0.18)), metal);
        bar.position.y = height;
        bar.rotation.y = height;
        group.add(bar);
      }
      const beaconMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff4433 }));
      const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.5, 10, 8)), beaconMaterial);
      beacon.position.y = 20.6;
      group.add(beacon);
      zonePulses.push({ material: beaconMaterial, base: 1, speed: 2.2, beacon: true, color: new THREE.Color(0xff4433) });
      // Abspannungen
      const wireMaterial = track(new THREE.LineBasicMaterial({ color: 0x2c443a, transparent: true, opacity: 0.5 }));
      for (let index = 0; index < 3; index += 1) {
        const angle = (index / 3) * FULL_TURN;
        const anchorX = x + Math.cos(angle) * 7;
        const anchorZ = z + Math.sin(angle) * 7;
        const geometry = track(new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 19, 0),
          new THREE.Vector3(Math.cos(angle) * 7, terrainY(anchorX, anchorZ) - baseY, Math.sin(angle) * 7),
        ]));
        group.add(new THREE.Line(geometry, wireMaterial));
      }
      group.position.set(x, baseY, z);
      scene.add(group);
    }

    function buildRuins(x, z) {
      const material = track(new THREE.MeshLambertMaterial({ color: 0x6b6252 }));
      for (let index = 0; index < 5; index += 1) {
        const wall = new THREE.Mesh(track(new THREE.BoxGeometry(2 + random() * 3, 1.5 + random() * 3, 0.6)), material);
        const wallX = x + (random() - 0.5) * 10;
        const wallZ = z + (random() - 0.5) * 10;
        wall.position.set(wallX, terrainY(wallX, wallZ) + wall.geometry.parameters.height / 2, wallZ);
        wall.rotation.y = random() * FULL_TURN;
        wall.rotation.z = (random() - 0.5) * 0.3;
        scene.add(wall);
      }
    }

    function buildZones(snapshot) {
      for (const node of snapshot.nodes) {
        switch (node.zone) {
          case "radiation":
            addZoneDisc(node.x, node.z, 16, 0x39ff6a, 0.14);
            addZoneDisc(node.x, node.z, 8, 0x39ff6a, 0.12);
            break;
          case "fog":
            addZoneDisc(node.x, node.z, 18, 0x9fb4c7, 0.1);
            break;
          case "gravel":
            addZoneDisc(node.x, node.z, 12, 0x8a7a4f, 0.1);
            break;
          case "ruins":
            addZoneDisc(node.x, node.z, 12, 0x7a6f5f, 0.08);
            buildRuins(node.x, node.z);
            break;
          case "mast":
            addZoneDisc(node.x, node.z, 6, 0xff4433, 0.12);
            buildMast(node.x, node.z);
            break;
          case "wild":
            addZoneDisc(node.x, node.z, 10, 0x3f5b4c, 0.07);
            break;
          case "waste":
            // Nadelöhr: dezente Markierung des Engpasses.
            addZoneDisc(node.x, node.z, 9, 0x6b6252, 0.12);
            break;
          default:
            break;
        }
      }
    }

    // --- Basis: Doomsday Radio ---------------------------------------------

    const baseGroup = new THREE.Group();
    let baseGroundY = 0;
    const broadcast = { beam: null, ring: null, ringLife: 0, beamLife: 0 };
    let radarSweep = null;
    let beaconMaterial = null;

    function buildBase() {
      baseGroundY = terrainY(0, 0);
      baseGroup.position.y = baseGroundY;
      const padMaterial = track(new THREE.MeshBasicMaterial({ color: 0xc5f277, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      const pad = new THREE.Mesh(track(drapeGeometry(new THREE.RingGeometry(7, 8.5, 48), 0, 0, 0.06, 1, baseGroundY)), padMaterial);
      pad.rotation.x = -Math.PI / 2;
      baseGroup.add(pad);
      const innerMaterial = track(new THREE.MeshBasicMaterial({ color: 0x1a2a1e, transparent: true, opacity: 0.65, depthWrite: false }));
      const inner = new THREE.Mesh(track(terrainDiscGeometry(0, 0, 7, 0.05, baseGroundY)), innerMaterial);
      baseGroup.add(inner);

      const hull = track(new THREE.MeshLambertMaterial({ color: 0x3d4a42 }));
      const segments = [[5, 2.5], [3.6, 7.5], [2.4, 12.5]];
      for (const [size, y] of segments) {
        const block = new THREE.Mesh(track(new THREE.BoxGeometry(size, 5, size)), hull);
        block.position.y = y;
        baseGroup.add(block);
      }
      // Schuessel
      const dish = new THREE.Mesh(
        track(new THREE.SphereGeometry(2.4, 18, 12, 0, FULL_TURN, 0, Math.PI / 2.6)),
        track(new THREE.MeshLambertMaterial({ color: 0xb8c4cc, side: THREE.DoubleSide })),
      );
      dish.position.set(0, 15.6, 0);
      dish.rotation.x = -0.95;
      baseGroup.add(dish);
      // Antenne + Beacon
      const antenna = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.12, 6, 6)), hull);
      antenna.position.y = 18.6;
      baseGroup.add(antenna);
      beaconMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff4433 }));
      const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.45, 10, 8)), beaconMaterial);
      beacon.position.y = 21.8;
      baseGroup.add(beacon);
      // Radar-Sweep
      const sweepMaterial = track(new THREE.MeshBasicMaterial({ color: 0xc5f277, transparent: true, opacity: 0.55 }));
      radarSweep = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.15, 9)), sweepMaterial);
      radarSweep.position.y = 16.2;
      baseGroup.add(radarSweep);
      // Broadcast-Strahl (bei Datenlieferung)
      const beamMaterial = track(new THREE.MeshBasicMaterial({
        color: 0xc5f277, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      broadcast.beam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.9, 1.4, 70, 12, 1, true)), beamMaterial);
      broadcast.beam.position.y = 35;
      baseGroup.add(broadcast.beam);
      const ringMaterial = track(new THREE.MeshBasicMaterial({ color: 0xc5f277, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      broadcast.ring = new THREE.Mesh(track(new THREE.RingGeometry(1, 1.5, 40)), ringMaterial);
      broadcast.ring.rotation.x = -Math.PI / 2;
      broadcast.ring.position.y = 0;
      baseGroup.add(broadcast.ring);

      scene.add(baseGroup);
    }

    // --- Autos ---------------------------------------------------------------

    const carVisuals = new Map();

    function buildCar(car, options) {
      const group = new THREE.Group();
      group.scale.set(1.7, 1.7, 1.7);
      // YXZ: Erst Kurs (Y), dann Roll um die Fahrtrichtung (X), dann Nick (Z).
      group.rotation.order = "YXZ";
      // Fahrbare Teile in einer eigenen Gruppe, damit das Wrack bei
      // Zerstoerung sichtbar bleiben kann.
      const bodyGroup = new THREE.Group();
      group.add(bodyGroup);
      const bodyColor = new THREE.Color(car.color || "#c96f4a");
      // Leicht emissiv: Bei Nebel/Sandsturm bleibt die Silhouette sichtbar.
      const bodyMaterial = track(new THREE.MeshLambertMaterial({ color: bodyColor, emissive: bodyColor, emissiveIntensity: 0.25 }));
      const darkMaterial = track(new THREE.MeshLambertMaterial({ color: bodyColor.clone().multiplyScalar(0.55) }));
      const steelMaterial = track(new THREE.MeshLambertMaterial({ color: 0x4a4f55 }));
      const darkSteelMaterial = track(new THREE.MeshLambertMaterial({ color: 0x2a2d30 }));
      const metalMaterial = track(new THREE.MeshLambertMaterial({ color: 0x8a8f94 }));
      const rubberMaterial = track(new THREE.MeshLambertMaterial({ color: 0x151515 }));
      const rustMaterial = track(new THREE.MeshLambertMaterial({ color: 0x5c3a22 }));
      const oliveMaterial = track(new THREE.MeshLambertMaterial({ color: 0x4a5a3a }));
      const canvasMaterial = track(new THREE.MeshLambertMaterial({ color: 0x6b5f4a }));
      const glassMaterial = track(new THREE.MeshLambertMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.35 }));
      const glassDarkMaterial = track(new THREE.MeshLambertMaterial({ color: 0x1a2428, transparent: true, opacity: 0.6 }));

      function part(geometry, material, x, y, z) {
        const mesh = new THREE.Mesh(track(geometry), material);
        mesh.position.set(x, y, z);
        bodyGroup.add(mesh);
        return mesh;
      }

      // --- Fahrgestell und Karosserie ----------------------------------------
      part(new THREE.BoxGeometry(3.2, 0.22, 1.3), darkSteelMaterial, 0, 0.62, 0); // Rahmen
      const skid = part(new THREE.BoxGeometry(0.7, 0.12, 1.2), steelMaterial, 1.35, 0.5, 0);
      skid.rotation.z = 0.25; // Front-Schutzplatte
      part(new THREE.BoxGeometry(2.9, 0.55, 1.7), bodyMaterial, 0, 0.95, 0); // Rumpf
      part(new THREE.BoxGeometry(2.9, 0.3, 0.08), darkMaterial, 0, 0.85, 0.87); // Seitenteile/Tuerlinien
      part(new THREE.BoxGeometry(2.9, 0.3, 0.08), darkMaterial, 0, 0.85, -0.87);
      part(new THREE.BoxGeometry(1.1, 0.3, 1.55), bodyMaterial, 0.95, 1.28, 0); // Motorhaube
      part(new THREE.BoxGeometry(0.4, 0.12, 0.5), darkMaterial, 0.9, 1.47, 0); // Lufthutze
      part(new THREE.BoxGeometry(0.08, 0.3, 1.2), darkSteelMaterial, 1.52, 1.0, 0); // Kuehlergrill
      for (let index = 0; index < 3; index += 1) {
        part(new THREE.BoxGeometry(0.1, 0.05, 1.1), steelMaterial, 1.53, 0.92 + index * 0.1, 0); // Lamellen
      }
      // Ueberrollbuegel vorn
      const bullBar = part(new THREE.CylinderGeometry(0.07, 0.07, 1.7, 8), steelMaterial, 1.72, 0.85, 0);
      bullBar.rotation.x = Math.PI / 2;
      for (const bz of [0.6, -0.6]) {
        part(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8), steelMaterial, 1.72, 0.85, bz);
      }

      // --- Kabine -------------------------------------------------------------
      part(new THREE.BoxGeometry(1.5, 0.62, 1.5), bodyMaterial, -0.35, 1.52, 0);
      const windshield = part(new THREE.BoxGeometry(0.06, 0.5, 1.3), glassMaterial, 0.42, 1.55, 0);
      windshield.rotation.z = -0.35;
      part(new THREE.BoxGeometry(1.1, 0.4, 0.06), glassDarkMaterial, -0.35, 1.6, 0.76);
      part(new THREE.BoxGeometry(1.1, 0.4, 0.06), glassDarkMaterial, -0.35, 1.6, -0.76);
      part(new THREE.BoxGeometry(0.06, 0.4, 1.2), glassDarkMaterial, -1.12, 1.55, 0);
      part(new THREE.BoxGeometry(1.6, 0.08, 1.55), darkMaterial, -0.35, 1.87, 0); // Dach
      // Dachgepaecktraeger mit Ladung (Kanister + Planenrolle)
      for (const rz of [0.6, -0.6]) {
        part(new THREE.BoxGeometry(1.5, 0.06, 0.06), steelMaterial, -0.35, 1.95, rz);
      }
      for (const rx of [-0.9, -0.35, 0.2]) {
        part(new THREE.BoxGeometry(0.06, 0.06, 1.3), steelMaterial, rx, 1.95, 0);
      }
      part(new THREE.BoxGeometry(0.35, 0.45, 0.25), oliveMaterial, -0.7, 2.2, 0.35);
      part(new THREE.BoxGeometry(0.35, 0.45, 0.25), oliveMaterial, -0.7, 2.2, -0.35);
      const tarp = part(new THREE.CylinderGeometry(0.18, 0.18, 1.1, 8), canvasMaterial, 0.1, 2.15, 0);
      tarp.rotation.x = Math.PI / 2;

      // --- Kotfluegel, Federbeine und Raeder ----------------------------------
      const wheels = [];
      for (const [wx, wz] of [[1.05, 0.88], [1.05, -0.88], [-1.05, 0.88], [-1.05, -0.88]]) {
        part(new THREE.BoxGeometry(1.05, 0.14, 0.42), darkMaterial, wx, 1.05, wz * 1.05);
        const shock = part(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 6), steelMaterial, wx * 0.95, 0.75, wz * 0.8);
        shock.rotation.z = wx > 0 ? -0.35 : 0.35;
        // Rad dreht sich um die Achse (Z): Reifen-Torus, Felgenring, Speichen, Nabe.
        const spinner = new THREE.Group();
        spinner.position.set(wx, 0.5, wz);
        spinner.add(new THREE.Mesh(track(new THREE.TorusGeometry(0.36, 0.16, 8, 16)), rubberMaterial));
        spinner.add(new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.045, 6, 12)), metalMaterial));
        for (let spoke = 0; spoke < 5; spoke += 1) {
          const spokeMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.42, 0.035)), metalMaterial);
          spokeMesh.rotation.z = (spoke / 5) * Math.PI * 2;
          spinner.add(spokeMesh);
        }
        const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 0.36, 8)), darkSteelMaterial);
        hub.rotation.x = Math.PI / 2;
        spinner.add(hub);
        bodyGroup.add(spinner);
        wheels.push(spinner);
      }

      // --- Licht, Auspuff, Ersatzrad, Antenne, Spiegel, Rost, Namensschild -----
      const lightMaterial = track(new THREE.MeshBasicMaterial({ color: 0xfff2cc }));
      const tailMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff4433 }));
      for (const lz of [0.55, -0.55]) {
        part(new THREE.BoxGeometry(0.12, 0.22, 0.26), darkSteelMaterial, 1.56, 1.05, lz);
        const head = part(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10), lightMaterial, 1.63, 1.05, lz);
        head.rotation.z = Math.PI / 2;
        part(new THREE.BoxGeometry(0.06, 0.12, 0.2), tailMaterial, -1.48, 1.0, lz);
      }
      part(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8), darkSteelMaterial, -1.25, 1.6, 0.55); // Auspuff
      const spare = new THREE.Mesh(track(new THREE.TorusGeometry(0.36, 0.14, 8, 14)), rubberMaterial);
      spare.position.set(-1.62, 1.1, 0);
      spare.rotation.y = Math.PI / 2;
      bodyGroup.add(spare);
      part(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), darkSteelMaterial, -1.0, 2.42, -0.6); // Antenne
      const flag = part(new THREE.PlaneGeometry(0.35, 0.2), track(new THREE.MeshLambertMaterial({ color: bodyColor.clone().multiplyScalar(0.8), side: THREE.DoubleSide })), -0.82, 2.9, -0.6);
      flag.rotation.y = Math.PI / 2;
      for (const mz of [0.85, -0.85]) {
        part(new THREE.BoxGeometry(0.2, 0.03, 0.03), darkSteelMaterial, 0.35, 1.72, mz * 0.93);
        part(new THREE.BoxGeometry(0.12, 0.1, 0.05), darkSteelMaterial, 0.35, 1.75, mz);
      }
      for (const [rx, ry, rz] of [[0.6, 0.9, 0.92], [-0.8, 1.1, 0.92], [0.2, 0.8, -0.92]]) {
        part(new THREE.BoxGeometry(0.3, 0.18, 0.02), rustMaterial, rx, ry, rz);
      }
      // Namensschild an beiden Seiten (Canvas-Textur).
      const nameCanvas = document.createElement("canvas");
      nameCanvas.width = 256;
      nameCanvas.height = 64;
      const nameContext = nameCanvas.getContext("2d");
      nameContext.font = "bold 34px sans-serif";
      nameContext.textAlign = "center";
      nameContext.textBaseline = "middle";
      nameContext.fillStyle = "#e8dcc8";
      nameContext.fillText(car.name || "", 128, 34);
      const nameTexture = track(new THREE.CanvasTexture(nameCanvas));
      nameTexture.anisotropy = 4;
      const nameMaterial = track(new THREE.MeshBasicMaterial({ map: nameTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      for (const nz of [0.93, -0.93]) {
        const plate = new THREE.Mesh(track(new THREE.PlaneGeometry(0.9, 0.22)), nameMaterial);
        plate.position.set(-0.2, 1.02, nz);
        plate.rotation.y = nz > 0 ? 0 : Math.PI;
        bodyGroup.add(plate);
      }

      // --- Dachsensor (Schuessel, Position fuer Daten-Partikel unveraendert) ----
      const mastMaterial = track(new THREE.MeshLambertMaterial({ color: 0x8fae9f }));
      part(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), mastMaterial, 0.6, 1.95, 0);
      const sensorMaterial = track(new THREE.MeshBasicMaterial({ color: 0x8fae9f, side: THREE.DoubleSide }));
      const dish = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), sensorMaterial);
      dish.position.set(0.6, 2.4, 0);
      dish.rotation.z = -0.9;
      bodyGroup.add(dish);

      // Echte Scheinwerfer: SpotLight plus weicher Lichtkegel aus
      // gradiententexturierten Flaechen. Ein harter Kegelkoerper wirkt wie eine
      // geometrische Figur — der weiche Verlauf aus Bodenfächer und zwei
      // gekreuzten, geneigten Flaechen liest sich als Licht. Alle Flaechen
      // teilen sich ein Material pro Auto, damit die Wetter-Logik
      // (beamMaterial.opacity) weiter greift.
      const beamMaterial = track(new THREE.MeshBasicMaterial({
        color: 0xfff2cc, map: track(buildBeamTexture()), transparent: true, opacity: 0.06,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      const BEAM_LENGTH = 14;
      // Lichtfächer auf dem Boden (aus der Vogelperspektive am besten sichtbar).
      const groundFan = new THREE.Mesh(track(new THREE.PlaneGeometry(BEAM_LENGTH, 7)), beamMaterial);
      groundFan.rotation.x = -Math.PI / 2;
      groundFan.position.set(1.75 + BEAM_LENGTH / 2, 0.35, 0);
      bodyGroup.add(groundFan);
      // Zwei gekreuzte, leicht geneigte Flaechen fuer den räumlichen Lichtkegel.
      for (const tilt of [0.55, -0.55]) {
        const fan = new THREE.Mesh(track(new THREE.PlaneGeometry(BEAM_LENGTH, 4)), beamMaterial);
        fan.rotation.x = tilt;
        fan.position.set(1.75 + BEAM_LENGTH / 2, 1.2, 0);
        bodyGroup.add(fan);
      }
      const headlight = new THREE.SpotLight(0xfff2cc, 2.2, 34, 0.5, 0.8, 1.0);
      headlight.position.set(1.75, 0.9, 0);
      const headlightTarget = new THREE.Object3D();
      headlightTarget.position.set(14, 0, 0);
      bodyGroup.add(headlightTarget);
      headlight.target = headlightTarget;
      bodyGroup.add(headlight);

      // Schadensrauch (Quelle: Auspuff, Position wird in updateCarVisual gesetzt)
      const smoke = [];
      for (let index = 0; index < 4; index += 1) {
        const material = track(new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0, depthWrite: false }));
        const puff = new THREE.Mesh(track(new THREE.SphereGeometry(0.35 + index * 0.08, 8, 6)), material);
        puff.position.set(-1.25, 2.0, 0.55);
        bodyGroup.add(puff);
        smoke.push({ mesh: puff, material, phase: index / 4 });
      }
      // Daten-Partikel (Quelle: Sensor-Schuessel)
      const dataParticles = [];
      for (let index = 0; index < 6; index += 1) {
        const material = track(new THREE.MeshBasicMaterial({ color: 0xc5f277, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        const mote = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 6, 5)), material);
        mote.position.set(0.6, 2.4, 0);
        bodyGroup.add(mote);
        dataParticles.push({ mesh: mote, material, life: 0, maxLife: 1.2 });
      }

      // Wrack (zerstoert): verkohlte Karosserie als eigene Gruppe.
      const wreck = new THREE.Group();
      const wreckMaterial = track(new THREE.MeshLambertMaterial({ color: 0x211d1a }));
      const wreckLightMaterial = track(new THREE.MeshLambertMaterial({ color: 0x33291f }));
      const wreckHull = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 0.5, 1.6)), wreckMaterial);
      wreckHull.position.y = 0.4;
      wreckHull.rotation.z = 0.08;
      wreck.add(wreckHull);
      const wreckCabin = new THREE.Mesh(track(new THREE.BoxGeometry(1.3, 0.45, 1.3)), wreckLightMaterial);
      wreckCabin.position.set(-0.3, 0.85, 0);
      wreckCabin.rotation.z = -0.12;
      wreck.add(wreckCabin);
      for (const [wx, wz] of [[1.0, 0.8], [1.0, -0.8], [-1.0, 0.8], [-1.0, -0.8]]) {
        const burntHub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 8)), wreckLightMaterial);
        burntHub.rotation.x = Math.PI / 2;
        burntHub.position.set(wx, 0.28, wz);
        wreck.add(burntHub);
      }
      wreck.visible = false;
      group.add(wreck);
      // Feuer ueber dem Wrack (Gruppe, damit updateCarVisual .visible schaltet).
      const fireMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff7733, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      const fire = new THREE.Group();
      const fireCore = new THREE.Mesh(track(new THREE.SphereGeometry(0.5, 8, 6)), fireMaterial);
      fireCore.position.y = 1;
      fire.add(fireCore);
      const fireTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 1.1, 8)), fireMaterial);
      fireTip.position.y = 1.7;
      fire.add(fireTip);
      fire.visible = false;
      group.add(fire);

      // Reparatur-Drohne (fliegt von der Basis zum kaputten Auto)
      const droneGroup = new THREE.Group();
      const droneBody = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.9, 0.3, 0.9)),
        track(new THREE.MeshLambertMaterial({ color: 0x4a5560 })),
      );
      droneGroup.add(droneBody);
      const droneLightMaterial = track(new THREE.MeshBasicMaterial({ color: 0xffaa33 }));
      const droneLight = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 8, 6)), droneLightMaterial);
      droneLight.position.y = 0.3;
      droneGroup.add(droneLight);
      for (const [dx, dz] of [[0.55, 0.55], [0.55, -0.55], [-0.55, 0.55], [-0.55, -0.55]]) {
        const rotor = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 8)),
          track(new THREE.MeshBasicMaterial({ color: 0x8fae9f, transparent: true, opacity: 0.5 })),
        );
        rotor.position.set(dx, 0.12, dz);
        droneGroup.add(rotor);
      }
      droneGroup.visible = false;
      const visual = {
        group, bodyGroup, sensorMaterial, smoke, dataParticles, wreck, fire, fireMaterial,
        drone: droneGroup, droneLightMaterial, beamMaterial,
        wheels, wheelSpin: 0, lastX: undefined, lastZ: undefined,
        smokeClock: 0, dataClock: 0, lastStatus: car.status, pitch: 0, roll: 0,
      };
      // detached: nur das Modell bauen (Flotten-Preview), ohne Haupt-Szene
      // oder Auto-Visuals zu veraendern.
      if (!options || !options.detached) {
        scene.add(droneGroup);
        scene.add(group);
        carVisuals.set(car.id, visual);
      }
      return visual;
    }

    // --- Drohnen und Laser -----------------------------------------------------
    // Aufklaerungs-Quadcopter kreisen ueber dem Wasteland und feuern bei
    // Feindkontakt den Laser. Intern heissen sie weiter "satellites"
    // (Spiellogik und Snapshot), alle sichtbaren Texte sagen "Drohne".

    const satellites = [];
    function buildDrone(index) {
      const group = new THREE.Group();
      const shellMaterial = track(new THREE.MeshLambertMaterial({ color: 0x4a5158 }));
      const darkMaterial = track(new THREE.MeshLambertMaterial({ color: 0x23282d }));
      const metalMaterial = track(new THREE.MeshLambertMaterial({ color: 0x8a9199 }));
      const copperMaterial = track(new THREE.MeshLambertMaterial({ color: 0xb87333, emissive: 0x2a1408 }));
      const hazardMaterial = track(new THREE.MeshLambertMaterial({ color: 0xd9b44a, emissive: 0x3a2c08 }));
      const glassMaterial = track(new THREE.MeshLambertMaterial({ color: 0x0a1a24, emissive: 0x1f6f8f, emissiveIntensity: 0.9 }));
      const bladeMaterial = track(new THREE.MeshLambertMaterial({ color: 0x14181c, transparent: true, opacity: 0.82 }));
      const upVector = new THREE.Vector3(0, 1, 0);

      // Rumpf: stromlinienfoermiger Koerper mit Kanzel und Panellinien.
      const hull = new THREE.Mesh(track(new THREE.SphereGeometry(1, 18, 12)), shellMaterial);
      hull.scale.set(0.62, 0.34, 1.05);
      group.add(hull);
      const canopy = new THREE.Mesh(track(new THREE.SphereGeometry(1, 16, 10, 0, FULL_TURN, 0, Math.PI / 2)), darkMaterial);
      canopy.scale.set(0.44, 0.22, 0.62);
      canopy.position.set(0, 0.16, 0.18);
      group.add(canopy);
      for (const zPos of [-0.45, 0.1, 0.55]) {
        const seam = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.03, 0.05)), darkMaterial);
        seam.position.set(0, 0.02, zPos);
        group.add(seam);
      }
      // Bug-Sensorik: Linse und Sonar.
      const noseLens = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 12)), glassMaterial);
      noseLens.rotation.x = Math.PI / 2;
      noseLens.position.set(0, -0.02, 1.02);
      group.add(noseLens);
      const sonar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.2, 0.1, 12)), metalMaterial);
      sonar.rotation.x = Math.PI / 2;
      sonar.position.set(0, -0.14, 0.86);
      group.add(sonar);

      // Vier Ausleger im X-Layout mit Motoren, Kupferwicklung und Rotoren.
      const rotors = [];
      const navLights = [];
      const ARM = 1.35;
      for (let arm = 0; arm < 4; arm += 1) {
        const angle = Math.PI / 4 + (arm * Math.PI) / 2;
        const dirX = Math.cos(angle);
        const dirZ = Math.sin(angle);
        const dir = new THREE.Vector3(dirX, 0, dirZ).normalize();
        const armMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.09, ARM, 8)), darkMaterial);
        armMesh.position.set(dirX * ARM * 0.5, 0.06, dirZ * ARM * 0.5);
        armMesh.quaternion.setFromUnitVectors(upVector, dir);
        group.add(armMesh);
        // Warnstreifen auf dem Ausleger.
        const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.02, 0.16)), hazardMaterial);
        stripe.position.set(dirX * ARM * 0.62, 0.15, dirZ * ARM * 0.62);
        stripe.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
        group.add(stripe);
        // Motor mit Kupferwicklung.
        const motorX = dirX * ARM;
        const motorZ = dirZ * ARM;
        const motor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.17, 0.2, 0.22, 12)), metalMaterial);
        motor.position.set(motorX, 0.12, motorZ);
        group.add(motor);
        const winding = new THREE.Mesh(track(new THREE.TorusGeometry(0.17, 0.035, 6, 14)), copperMaterial);
        winding.rotation.x = Math.PI / 2;
        winding.position.set(motorX, 0.2, motorZ);
        group.add(winding);
        // Rotor: zwei gekreuzte Blaetter plus Nabe, dreht sich im Frame-Loop.
        const rotor = new THREE.Group();
        rotor.position.set(motorX, 0.26, motorZ);
        for (const bladeAngle of [0, Math.PI / 2]) {
          const blade = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.015, 0.1)), bladeMaterial);
          blade.rotation.y = bladeAngle;
          rotor.add(blade);
        }
        const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8)), darkMaterial);
        rotor.add(hub);
        group.add(rotor);
        rotors.push(rotor);
        // Navigationslicht (rot/gruen alternierend), blinkt im Frame-Loop.
        const lightMaterial = track(new THREE.MeshLambertMaterial({
          color: arm % 2 === 0 ? 0xff4433 : 0x33ff66,
          emissive: arm % 2 === 0 ? 0xff2211 : 0x22ff44,
          emissiveIntensity: 1,
        }));
        const navLight = new THREE.Mesh(track(new THREE.SphereGeometry(0.05, 6, 5)), lightMaterial);
        navLight.position.set(motorX, 0.02, motorZ);
        group.add(navLight);
        navLights.push({ material: lightMaterial, phase: arm * 1.7 + index });
      }

      // Kamera-Gimbal unter dem Bug.
      const gimbalMount = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 8)), metalMaterial);
      gimbalMount.position.set(0, -0.3, 0.55);
      group.add(gimbalMount);
      const gimbal = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 12, 10)), darkMaterial);
      gimbal.position.set(0, -0.42, 0.55);
      group.add(gimbal);
      const gimbalLens = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 10)), glassMaterial);
      gimbalLens.rotation.x = Math.PI / 2;
      gimbalLens.position.set(0, -0.44, 0.72);
      group.add(gimbalLens);

      // Antenne mit Blinklicht und Landegestell.
      const antenna = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.02, 0.6, 6)), metalMaterial);
      antenna.position.set(0.18, 0.42, -0.5);
      antenna.rotation.z = -0.25;
      group.add(antenna);
      const antennaTip = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.045, 6, 5)),
        track(new THREE.MeshLambertMaterial({ color: 0xff5533, emissive: 0xff2200, emissiveIntensity: 1 })),
      );
      antennaTip.position.set(0.25, 0.71, -0.5);
      group.add(antennaTip);
      for (const side of [1, -1]) {
        const skid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 6)), darkMaterial);
        skid.rotation.x = Math.PI / 2;
        skid.position.set(side * 0.42, -0.42, -0.1);
        group.add(skid);
        const strut = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6)), metalMaterial);
        strut.position.set(side * 0.42, -0.3, 0.3);
        group.add(strut);
      }
      // Bauch-Elektronik mit Kuehlrippen.
      const belly = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.14, 0.7)), darkMaterial);
      belly.position.set(0, -0.28, -0.25);
      group.add(belly);
      for (let fin = 0; fin < 3; fin += 1) {
        const rib = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.05, 0.03)), metalMaterial);
        rib.position.set(0, -0.36, -0.45 + fin * 0.18);
        group.add(rib);
      }

      group.scale.setScalar(1.5); // schwererer Aufklaerer, auf der Orbit-Distanz gut lesbar
      group.userData.rotors = rotors;
      group.userData.navLights = navLights;
      scene.add(group);
      satellites.push(group);
      return group;
    }

    const laserVisual = {
      warningRing: null, warningMaterial: null,
      beam: null, beamMaterial: null,
      impactRing: null, impactMaterial: null, impactLife: 0, impactX: 0, impactZ: 0,
      light: null,
      targetLine: null, targetPositions: null,
      scorches: [],
      prevPhase: "idle",
    };

    function buildLaser() {
      laserVisual.warningMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      laserVisual.warningRing = new THREE.Mesh(track(new THREE.RingGeometry(13, 14.5, 48)), laserVisual.warningMaterial);
      laserVisual.warningRing.rotation.x = -Math.PI / 2;
      laserVisual.warningRing.position.y = 0.08;
      laserVisual.warningRing.visible = false;
      scene.add(laserVisual.warningRing);

      laserVisual.beamMaterial = track(new THREE.MeshBasicMaterial({
        color: 0xff7733, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      laserVisual.beam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.7, 60, 10, 1, true)), laserVisual.beamMaterial);
      laserVisual.beam.visible = false;
      scene.add(laserVisual.beam);

      laserVisual.impactMaterial = track(new THREE.MeshBasicMaterial({ color: 0xffaa55, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      laserVisual.impactRing = new THREE.Mesh(track(new THREE.RingGeometry(1, 1.6, 32)), laserVisual.impactMaterial);
      laserVisual.impactRing.rotation.x = -Math.PI / 2;
      laserVisual.impactRing.position.y = 0.12;
      laserVisual.impactRing.visible = false;
      scene.add(laserVisual.impactRing);

      laserVisual.light = new THREE.PointLight(0xff8844, 0, 70);
      scene.add(laserVisual.light);

      laserVisual.targetPositions = new Float32Array(6);
      const geometry = track(new THREE.BufferGeometry());
      geometry.setAttribute("position", new THREE.BufferAttribute(laserVisual.targetPositions, 3));
      laserVisual.targetLine = new THREE.Line(geometry, track(new THREE.LineBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.3 })));
      laserVisual.targetLine.visible = false;
      scene.add(laserVisual.targetLine);

      for (let index = 0; index < 6; index += 1) {
        const material = track(new THREE.MeshBasicMaterial({ color: 0x0a0806, transparent: true, opacity: 0, depthWrite: false }));
        const scorch = new THREE.Mesh(track(new THREE.CircleGeometry(3.5, 24)), material);
        scorch.rotation.x = -Math.PI / 2;
        scorch.position.y = 0.04;
        scorch.visible = false;
        scene.add(scorch);
        laserVisual.scorches.push({ mesh: scorch, material, life: 0 });
      }
    }

    let scorchCursor = 0;
    function spawnScorch(x, z) {
      const scorch = laserVisual.scorches[scorchCursor % laserVisual.scorches.length];
      scorchCursor += 1;
      drapeGeometry(scorch.mesh.geometry, x, z, 0.05);
      scorch.mesh.position.set(x, 0, z);
      scorch.mesh.visible = true;
      scorch.life = 25;
      scorch.material.opacity = 0.85;
    }

    // --- Strassensperren -----------------------------------------------------

    const closureVisuals = new Map();
    function buildClosureBarrier(closure) {
      const group = new THREE.Group();
      const postMaterial = track(new THREE.MeshLambertMaterial({ color: 0x3a3a3a }));
      const barMaterial = track(new THREE.MeshLambertMaterial({ color: 0xb03024, emissive: 0x400804 }));
      const lampMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff2233 }));
      const game = gameApi();
      // Je eine Absperrung nahe beiden Enden der Kante, quer zur Fahrbahn.
      for (const t of [0.08, 0.92]) {
        const point = game && typeof game.pointOnEdge === "function"
          ? game.pointOnEdge(closure.a, closure.b, t)
          : null;
        if (!point) {
          continue;
        }
        const barrier = new THREE.Group();
        for (const side of [1, -1]) {
          const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.11, 1.5, 6)), postMaterial);
          post.position.set(0, 0.75, side * 1.7);
          barrier.add(post);
        }
        const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.3, 3.8)), barMaterial);
        bar.position.y = 1.25;
        barrier.add(bar);
        const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 8, 6)), lampMaterial);
        lamp.position.y = 1.75;
        barrier.add(lamp);
        barrier.position.set(point.x, terrainY(point.x, point.z), point.z);
        barrier.rotation.y = -point.heading;
        group.add(barrier);
      }
      scene.add(group);
      return { group, lampMaterial };
    }

    function updateClosures(snapshot) {
      const active = new Set();
      for (const closure of snapshot.closures || []) {
        active.add(closure.key);
        let visual = closureVisuals.get(closure.key);
        if (!visual) {
          visual = buildClosureBarrier(closure);
          closureVisuals.set(closure.key, visual);
        }
        visual.group.visible = true;
        visual.lampMaterial.color.setHex(Math.sin(elapsed * 9) > 0 ? 0xff2233 : 0x551118);
        const edgeVisual = edgeVisuals.get(closure.key);
        if (edgeVisual) {
          // Gesperrte Strasse rot einfaerben.
          edgeVisual.material.color.setHex(0x8a3326);
          edgeVisual.material.emissive.setHex(0x330a06);
        }
      }
      for (const [key, visual] of closureVisuals) {
        if (!active.has(key)) {
          visual.group.visible = false;
          const edgeVisual = edgeVisuals.get(key);
          if (edgeVisual) {
            edgeVisual.material.color.copy(edgeVisual.baseColor);
            edgeVisual.material.emissive.setHex(0x000000);
          }
        }
      }
    }

    // --- Wetter-Partikel -------------------------------------------------------

    const weather = {
      points: null, positions: null, material: null,
      current: "clear", fogColor: new THREE.Color(WEATHER_VISUALS.clear.fog),
      fogDensity: WEATHER_VISUALS.clear.density,
    };

    // --- Hindernisse -------------------------------------------------------
    // Positionen/Typen kommen aus der Spiellogik (snapshot.obstacles); die
    // Strassen biegen in cruiser.js (edgeCurveInfo) um sie herum.
    const obstacleVisuals = [];

    function buildBurningTires(group, obstacle) {
      const rubber = track(new THREE.MeshLambertMaterial({ color: 0x1c1c1c }));
      const rim = track(new THREE.MeshLambertMaterial({ color: 0x3a3f42 }));
      const count = 2 + Math.floor(random() * 2);
      for (let index = 0; index < count; index += 1) {
        const tire = new THREE.Mesh(track(new THREE.TorusGeometry(0.85, 0.32, 8, 16)), rubber);
        tire.rotation.x = Math.PI / 2;
        tire.rotation.y = random() * 0.6;
        tire.position.set((random() - 0.5) * 0.3, 0.32 + index * 0.56, (random() - 0.5) * 0.3);
        group.add(tire);
        const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 10)), rim);
        hub.position.y = 0.32 + index * 0.56;
        group.add(hub);
      }
      // Feuer: zwei additive Kegel (aussen orange, innen hell) + Punktlicht.
      const fireOuter = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.75, 1.9, 8, 1, true)),
        track(new THREE.MeshBasicMaterial({ color: 0xff6a1f, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
      );
      fireOuter.position.y = 1.9;
      group.add(fireOuter);
      const fireInner = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.4, 1.2, 8, 1, true)),
        track(new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
      );
      fireInner.position.y = 1.7;
      group.add(fireInner);
      const light = new THREE.PointLight(0xff7722, 1.1, 16, 1.6);
      light.position.y = 2.2;
      group.add(light);
      const smoke = [];
      for (let index = 0; index < 3; index += 1) {
        const material = track(new THREE.MeshBasicMaterial({ color: 0x2e2e2e, transparent: true, opacity: 0, depthWrite: false }));
        const puff = new THREE.Mesh(track(new THREE.SphereGeometry(0.5, 7, 6)), material);
        group.add(puff);
        smoke.push({ mesh: puff, material, phase: index / 3 });
      }
      obstacleVisuals.push({ type: "tires", fireOuter, fireInner, light, smoke, phase: random() * 6.28, clock: random() * 10 });
    }

    function buildBarrels(group, obstacle, baseY) {
      const rust = track(new THREE.MeshLambertMaterial({ color: 0x7a4526 }));
      const rustDark = track(new THREE.MeshLambertMaterial({ color: 0x5c3320 }));
      const band = track(new THREE.MeshLambertMaterial({ color: 0x4a3a2a }));
      const count = 2 + Math.floor(random() * 2);
      for (let index = 0; index < count; index += 1) {
        const barrel = new THREE.Group();
        const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 0.55, 1.5, 12)), index % 2 === 0 ? rust : rustDark);
        barrel.add(body);
        for (const by of [-0.45, 0.45]) {
          const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.56, 0.06, 6, 12)), band);
          ring.rotation.x = Math.PI / 2;
          ring.position.y = by;
          barrel.add(ring);
        }
        const lid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 12)), band);
        lid.position.y = 0.79;
        barrel.add(lid);
        if (index === count - 1 && count > 2) {
          // Letzte Tonne liegt umgekippst daneben.
          barrel.rotation.z = Math.PI / 2;
          barrel.position.set(1.3, 0.55, 0.4);
        } else {
          barrel.position.set((random() - 0.5) * 1.6, 0.75, (random() - 0.5) * 1.6);
          barrel.rotation.y = random() * 3;
        }
        group.add(barrel);
      }
      // Oelfleck, dem Gelaende folgen.
      const stain = new THREE.Mesh(
        track(terrainDiscGeometry(obstacle.x, obstacle.z, 1.7, 0.07, baseY)),
        track(new THREE.MeshBasicMaterial({ color: 0x14100c, transparent: true, opacity: 0.5, depthWrite: false })),
      );
      group.add(stain);
      obstacleVisuals.push({ type: "barrels", phase: random() * 6.28 });
    }

    function buildRock(group, obstacle) {
      const stone = track(new THREE.MeshLambertMaterial({ color: 0x6b6f66, flatShading: true }));
      const rock = new THREE.Mesh(track(new THREE.IcosahedronGeometry(obstacle.r * 0.9, 0)), stone);
      rock.position.y = obstacle.r * 0.32;
      rock.rotation.set(random() * 3, random() * 3, random() * 3);
      rock.scale.set(1, 0.75 + random() * 0.3, 0.85 + random() * 0.3);
      group.add(rock);
      for (let index = 0; index < 2; index += 1) {
        const small = new THREE.Mesh(track(new THREE.IcosahedronGeometry(obstacle.r * 0.3, 0)), stone);
        small.position.set((random() - 0.5) * obstacle.r * 2.4, obstacle.r * 0.12, (random() - 0.5) * obstacle.r * 2.4);
        small.rotation.set(random() * 3, random() * 3, random() * 3);
        group.add(small);
      }
      obstacleVisuals.push({ type: "rock", phase: random() * 6.28 });
    }

    function buildHill(group, obstacle) {
      const sand = track(new THREE.MeshLambertMaterial({ color: 0x8a7a4f, flatShading: true }));
      const stone = track(new THREE.MeshLambertMaterial({ color: 0x6b6f66, flatShading: true }));
      // Flacher, halb eingegrabener Hügel (kein Berg, nur eine Erhebung).
      const hill = new THREE.Mesh(track(new THREE.SphereGeometry(obstacle.r, 10, 7)), sand);
      hill.scale.set(1.5, 0.5, 1.2);
      hill.position.y = -obstacle.r * 0.18;
      group.add(hill);
      for (let index = 0; index < 3; index += 1) {
        const angle = random() * 6.28;
        const radius = obstacle.r * (0.3 + random() * 0.5);
        const small = new THREE.Mesh(track(new THREE.IcosahedronGeometry(0.3 + random() * 0.3, 0)), stone);
        small.position.set(Math.cos(angle) * radius * 1.4, obstacle.r * 0.22, Math.sin(angle) * radius);
        small.rotation.set(random() * 3, random() * 3, random() * 3);
        group.add(small);
      }
      obstacleVisuals.push({ type: "hill", phase: random() * 6.28 });
    }

    function buildWreck(group, obstacle) {
      const charred = track(new THREE.MeshLambertMaterial({ color: 0x211d1a }));
      const charredLight = track(new THREE.MeshLambertMaterial({ color: 0x33291f }));
      const burntMetal = track(new THREE.MeshLambertMaterial({ color: 0x3a3430 }));
      // Ausgebrannter Koerper: eingesunkene Karosserie ohne Raeder.
      const hull = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 0.55, 1.5)), charred);
      hull.position.y = 0.45;
      hull.rotation.z = 0.06;
      group.add(hull);
      const cabin = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.5, 1.3)), charredLight);
      cabin.position.set(-0.3, 0.95, 0);
      cabin.rotation.z = -0.1;
      group.add(cabin);
      for (const [wx, wz] of [[1.0, 0.8], [1.0, -0.8], [-1.0, 0.8], [-1.0, -0.8]]) {
        const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.3, 0.25, 8)), burntMetal);
        hub.rotation.x = Math.PI / 2;
        hub.position.set(wx, 0.3, wz);
        group.add(hub);
      }
      // Glutreste + dunner Rauchfaden.
      const emberMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff5522, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      const ember = new THREE.Mesh(track(new THREE.SphereGeometry(0.3, 6, 5)), emberMaterial);
      ember.position.set(0.6, 0.7, 0.2);
      group.add(ember);
      const smoke = [];
      for (let index = 0; index < 2; index += 1) {
        const material = track(new THREE.MeshBasicMaterial({ color: 0x262626, transparent: true, opacity: 0, depthWrite: false }));
        const puff = new THREE.Mesh(track(new THREE.SphereGeometry(0.4, 6, 5)), material);
        group.add(puff);
        smoke.push({ mesh: puff, material, phase: index / 2 });
      }
      obstacleVisuals.push({ type: "wreck", emberMaterial, smoke, phase: random() * 6.28, clock: random() * 10 });
    }

    function buildObstacles(snapshot) {
      for (const obstacle of snapshot.obstacles || []) {
        const group = new THREE.Group();
        const baseY = terrainY(obstacle.x, obstacle.z);
        group.position.set(obstacle.x, baseY, obstacle.z);
        group.rotation.y = obstacle.rot || 0;
        if (obstacle.type === "tires") {
          buildBurningTires(group, obstacle);
        } else if (obstacle.type === "barrels") {
          buildBarrels(group, obstacle, baseY);
        } else if (obstacle.type === "rock") {
          buildRock(group, obstacle);
        } else if (obstacle.type === "hill") {
          buildHill(group, obstacle);
        } else if (obstacle.type === "wreck") {
          buildWreck(group, obstacle);
        }
        scene.add(group);
      }
    }

    function updateObstacles(delta) {
      for (const visual of obstacleVisuals) {
        if (visual.type !== "tires" && visual.type !== "wreck") {
          continue;
        }
        visual.clock += delta;
        const flicker = 0.75 + 0.25 * Math.sin(visual.clock * 11 + visual.phase) * Math.sin(visual.clock * 7.3 + visual.phase * 2);
        if (visual.fireOuter) {
          visual.fireOuter.scale.set(1, flicker * 1.15, 1);
          visual.fireOuter.material.opacity = 0.4 + 0.25 * flicker;
          visual.fireInner.scale.set(1, 0.8 + 0.4 * flicker, 1);
          visual.light.intensity = 0.8 + 0.6 * flicker;
        }
        if (visual.emberMaterial) {
          visual.emberMaterial.opacity = 0.3 + 0.3 * flicker;
        }
        for (const puff of visual.smoke) {
          const phase = (visual.clock * 0.35 + puff.phase) % 1;
          puff.mesh.position.y = 2.2 + phase * 4;
          puff.mesh.position.x = Math.sin(phase * 5 + puff.phase * 9) * 0.5;
          puff.mesh.position.z = Math.cos(phase * 4 + puff.phase * 7) * 0.5;
          puff.material.opacity = (1 - phase) * 0.35;
          const size = 0.6 + phase * 1.2;
          puff.mesh.scale.set(size, size, size);
        }
      }
    }

    function buildWeather() {
      weather.positions = new Float32Array(PARTICLE_COUNT * 3);
      for (let index = 0; index < PARTICLE_COUNT; index += 1) {
        weather.positions[index * 3] = (random() * 2 - 1) * WORLD_HALF;
        weather.positions[index * 3 + 1] = random() * 50;
        weather.positions[index * 3 + 2] = (random() * 2 - 1) * WORLD_HALF;
      }
      const geometry = track(new THREE.BufferGeometry());
      geometry.setAttribute("position", new THREE.BufferAttribute(weather.positions, 3));
      weather.material = track(new THREE.PointsMaterial({
        color: WEATHER_VISUALS.clear.particle,
        size: WEATHER_VISUALS.clear.size,
        transparent: true,
        opacity: WEATHER_VISUALS.clear.opacity,
        depthWrite: false,
      }));
      weather.points = new THREE.Points(geometry, weather.material);
      scene.add(weather.points);
    }

    function updateWeatherParticles(dt, type) {
      const positions = weather.positions;
      for (let index = 0; index < PARTICLE_COUNT; index += 1) {
        const ix = index * 3;
        switch (type) {
          case "sandstorm":
            positions[ix] += 38 * dt;
            positions[ix + 1] += Math.sin(positions[ix] * 0.1) * dt * 2;
            if (positions[ix] > WORLD_HALF) {
              positions[ix] = -WORLD_HALF;
            }
            break;
          case "acid":
            positions[ix + 1] -= 22 * dt;
            if (positions[ix + 1] < 0) {
              positions[ix + 1] = 50;
            }
            break;
          case "fog":
            positions[ix] += 3 * dt;
            if (positions[ix] > WORLD_HALF) {
              positions[ix] = -WORLD_HALF;
            }
            break;
          case "strahlung":
            positions[ix + 1] += 6 * dt;
            if (positions[ix + 1] > 50) {
              positions[ix + 1] = 0;
            }
            break;
          default:
            positions[ix] += 1.5 * dt;
            if (positions[ix] > WORLD_HALF) {
              positions[ix] = -WORLD_HALF;
            }
            break;
        }
      }
      weather.points.geometry.attributes.position.needsUpdate = true;
    }

    function applyWeatherVisual(type, dt) {
      const visual = WEATHER_VISUALS[type] || WEATHER_VISUALS.clear;
      if (type !== weather.current) {
        weather.current = type;
        weather.material.color.setHex(visual.particle);
        weather.material.opacity = visual.opacity;
        weather.material.size = visual.size;
      }
      // Weiche Fog-Uebergaenge.
      const target = new THREE.Color(visual.fog);
      const blend = 1 - Math.exp(-dt * 1.5);
      weather.fogColor.lerp(target, blend);
      weather.fogDensity += (visual.density - weather.fogDensity) * blend;
      scene.fog.color.copy(weather.fogColor);
      scene.fog.density = weather.fogDensity;
      scene.background.copy(weather.fogColor);
      // Scheinwerfer-Kegel: bei schlechtem Wetter staerker sichtbar.
      const beamOpacity = typeof visual.beam === "number" ? visual.beam : 0.06;
      carVisuals.forEach((carVisual) => {
        if (carVisual.beamMaterial) {
          carVisual.beamMaterial.opacity = beamOpacity;
        }
      });
      updateWeatherParticles(dt, type);
    }

    // --- Aufbau ---------------------------------------------------------------

    let built = false;
    function ensureBuilt(snapshot) {
      if (built) {
        return;
      }
      built = true;
      buildNetwork(snapshot);
      buildZones(snapshot);
      buildObstacles(snapshot);
      buildBase();
      for (const car of snapshot.cars) {
        buildCar(car);
      }
      buildDrone(0);
      buildDrone(1);
      buildLaser();
      buildWeather();
    }

    // --- Frame-Loop --------------------------------------------------------------

    let disposed = false;
    let elapsed = 0;
    let previousFrameAt = null;
    let orbitOverride = null; // Debug-Hook: manueller Orbit-Winkel (null = Automatik)
    // Kamera-Orbit: Radius/Hoehe als Objekt, damit der Debug-Hook Varianten
    // zum Vergleich setzen kann (setOrbit).
    const orbitCam = { radius: 96, height: 54 };
    let prevTotalDumped = 0;
    const canvas = renderer.domElement;

    function syncSize() {
      const width = container.clientWidth || 640;
      const height = container.clientHeight || 420;
      if (canvas.width !== width || canvas.height !== height) {
        renderer.setSize(width, height, false);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
      }
    }

    function updateCarVisual(car, dt) {
      const visual = carVisuals.get(car.id);
      if (!visual) {
        return;
      }
      visual.lastStatus = car.status;
      const destroyed = car.status === "destroyed";
      visual.bodyGroup.visible = !destroyed;
      visual.wreck.visible = destroyed;
      visual.fire.visible = destroyed;
      const groundY = terrainY(car.x, car.z);
      visual.group.position.set(car.x, groundY, car.z);
      if (destroyed) {
        visual.drone.visible = false;
        visual.fireMaterial.opacity = 0.5 + 0.4 * Math.sin(elapsed * 12 + car.x);
        return;
      }
      // Fahrzeug dem Gelaende anpassen: Nick und Roll aus vier Hoehenproben
      // um das Auto (vorne/hinten, beide Seiten), weich nachgefuehrt.
      const forwardX = Math.cos(car.heading);
      const forwardZ = Math.sin(car.heading);
      const hFront = terrainY(car.x + forwardX * 2.0, car.z + forwardZ * 2.0);
      const hBack = terrainY(car.x - forwardX * 2.0, car.z - forwardZ * 2.0);
      const hSideA = terrainY(car.x - forwardZ * 1.2, car.z + forwardX * 1.2);
      const hSideB = terrainY(car.x + forwardZ * 1.2, car.z - forwardX * 1.2);
      const targetPitch = Math.atan2(hFront - hBack, 4.0) + (car.status === "broken" ? 0.14 : 0);
      const targetRoll = -Math.atan2(hSideA - hSideB, 2.4);
      const blend = Math.min(1, dt * 6);
      visual.pitch += (targetPitch - visual.pitch) * blend;
      visual.roll += (targetRoll - visual.roll) * blend;
      visual.group.rotation.set(visual.roll, -car.heading, visual.pitch);

      // Raeder drehen sich mit der zurueckgelegten Strecke (Achse = Z).
      const movedX = car.x - (typeof visual.lastX === "number" ? visual.lastX : car.x);
      const movedZ = car.z - (typeof visual.lastZ === "number" ? visual.lastZ : car.z);
      visual.lastX = car.x;
      visual.lastZ = car.z;
      const speed = dt > 0 ? Math.hypot(movedX, movedZ) / dt : 0;
      visual.wheelSpin += speed * dt * 1.8;
      for (const spinner of visual.wheels) {
        spinner.rotation.z = -visual.wheelSpin;
      }

      // Reparatur-Drohne: fliegt von der Basis zum Auto und schwebt dort.
      if (car.status === "broken") {
        visual.drone.visible = true;
        const progress = car.repairProgress || 0;
        const approach = Math.min(1, progress * 2);
        const droneX = car.x * approach;
        const droneZ = car.z * approach;
        visual.drone.position.set(
          droneX,
          terrainY(droneX, droneZ) + 8 - approach * 5 + Math.sin(elapsed * 6) * 0.3,
          droneZ,
        );
        visual.droneLightMaterial.color.setHex(Math.sin(elapsed * 10) > 0 ? 0xffaa33 : 0x553311);
      } else {
        visual.drone.visible = false;
      }

      // Sensor-Head pulsiert beim Sammeln.
      if (car.sampling) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8);
        visual.sensorMaterial.color.setRGB(0.55 + 0.45 * pulse, 0.85 + 0.15 * pulse, 0.35 + 0.3 * pulse);
      } else {
        visual.sensorMaterial.color.setHex(0x8fae9f);
      }

      // Schadensrauch.
      const smoking = car.damage > 55 || car.status === "broken";
      visual.smokeClock += dt;
      for (const puff of visual.smoke) {
        if (!smoking) {
          puff.material.opacity = 0;
          continue;
        }
        const phase = (visual.smokeClock * 0.5 + puff.phase) % 1;
        puff.mesh.position.y = 2.0 + phase * 3;
        puff.mesh.position.x = -1.25 + Math.sin(phase * 6 + puff.phase * 10) * 0.3;
        puff.mesh.position.z = 0.55;
        puff.material.opacity = (1 - phase) * 0.5;
      }

      // Daten-Partikel beim Sammeln.
      visual.dataClock += dt;
      if (car.sampling && visual.dataClock > 0.45) {
        visual.dataClock = 0;
        const mote = visual.dataParticles.find((entry) => entry.life <= 0);
        if (mote) {
          mote.life = mote.maxLife;
          mote.mesh.position.set(0.6, 2.4, 0);
        }
      }
      for (const mote of visual.dataParticles) {
        if (mote.life <= 0) {
          mote.material.opacity = 0;
          continue;
        }
        mote.life -= dt;
        const progress = 1 - mote.life / mote.maxLife;
        mote.mesh.position.y = 2.4 + progress * 3.5;
        mote.material.opacity = (1 - progress) * 0.9;
      }
    }

    function updateLaserVisual(snapshot, dt) {
      const laser = snapshot.laser || { phase: "idle" };
      const phase = laser.phase;
      // Uebergang Warning -> Firing: Einschlag-Effekte ausloesen.
      if (laserVisual.prevPhase === "warning" && phase === "firing") {
        laserVisual.impactLife = 0.9;
        laserVisual.impactRing.visible = true;
        laserVisual.impactX = laser.x;
        laserVisual.impactZ = laser.z;
        laserVisual.impactRing.position.set(laser.x, 0, laser.z);
        laserVisual.impactRing.scale.set(1, 1, 1);
        spawnScorch(laser.x, laser.z);
      }
      laserVisual.prevPhase = phase;

      if (phase === "warning") {
        laserVisual.warningRing.visible = true;
        laserVisual.warningRing.position.set(laser.x, 0, laser.z);
        const progress = 1 - Math.min(1, laser.secondsLeft / 3.5);
        const scale = 1.6 - 0.6 * progress;
        // Ring dem Gelaende anpassen; lokale Z-Hoehen bleiben bei der
        // Skalierung unveraendert (scale z = 1), damit er bodenhaft bleibt.
        drapeGeometry(laserVisual.warningRing.geometry, laser.x, laser.z, 0.08, scale);
        laserVisual.warningRing.scale.set(scale, scale, 1);
        laserVisual.warningMaterial.opacity = 0.35 + 0.35 * Math.sin(elapsed * 10);
        // Ziellinie von der Drohne.
        const sat = satellites[laser.satIndex % satellites.length];
        if (sat) {
          laserVisual.targetLine.visible = true;
          const positions = laserVisual.targetPositions;
          positions[0] = sat.position.x;
          positions[1] = sat.position.y;
          positions[2] = sat.position.z;
          positions[3] = laser.x;
          positions[4] = terrainY(laser.x, laser.z);
          positions[5] = laser.z;
          laserVisual.targetLine.geometry.attributes.position.needsUpdate = true;
        }
      } else {
        laserVisual.warningRing.visible = false;
        laserVisual.targetLine.visible = false;
      }

      if (phase === "firing") {
        laserVisual.beam.visible = true;
        const laserGroundY = terrainY(laser.x, laser.z);
        laserVisual.beam.position.set(laser.x, laserGroundY + 30, laser.z);
        laserVisual.beamMaterial.opacity = 0.7 + 0.25 * Math.sin(elapsed * 40);
        laserVisual.light.position.set(laser.x, laserGroundY + 3, laser.z);
        laserVisual.light.intensity = 3.5;
      } else {
        laserVisual.beam.visible = false;
        laserVisual.light.intensity = 0;
      }

      if (laserVisual.impactLife > 0) {
        laserVisual.impactLife -= dt;
        const progress = 1 - Math.max(0, laserVisual.impactLife) / 0.9;
        const scale = 1 + progress * 9;
        drapeGeometry(laserVisual.impactRing.geometry, laserVisual.impactX, laserVisual.impactZ, 0.12, scale);
        laserVisual.impactRing.scale.set(scale, scale, 1);
        laserVisual.impactMaterial.opacity = (1 - progress) * 0.9;
        if (laserVisual.impactLife <= 0) {
          laserVisual.impactRing.visible = false;
        }
      }

      for (const scorch of laserVisual.scorches) {
        if (scorch.life > 0) {
          scorch.life -= dt;
          scorch.material.opacity = Math.max(0, scorch.life / 25) * 0.85;
          if (scorch.life <= 0) {
            scorch.mesh.visible = false;
          }
        }
      }
    }

    function updateBroadcast(snapshot, dt) {
      if (snapshot.totalDumped > prevTotalDumped) {
        broadcast.beamLife = 2.5;
        broadcast.ringLife = 1.6;
        broadcast.ring.scale.set(1, 1, 1);
      }
      prevTotalDumped = snapshot.totalDumped;
      if (broadcast.beamLife > 0) {
        broadcast.beamLife -= dt;
        broadcast.beam.material.opacity = Math.max(0, broadcast.beamLife / 2.5) * 0.8;
      } else {
        broadcast.beam.material.opacity = 0;
      }
      if (broadcast.ringLife > 0) {
        broadcast.ringLife -= dt;
        const progress = 1 - Math.max(0, broadcast.ringLife) / 1.6;
        const scale = 1 + progress * 10;
        drapeGeometry(broadcast.ring.geometry, 0, 0, 0.1, scale, baseGroundY);
        broadcast.ring.scale.set(scale, scale, 1);
        broadcast.ring.material.opacity = (1 - progress) * 0.8;
      } else {
        broadcast.ring.material.opacity = 0;
      }
    }

    // --- Flotten-Preview (Tab "Flotte") ----------------------------------------
    // Wie bei den Motorradschweinen: ein eigener, lazy erzeugter Renderer zeigt
    // das gewaehlte Auto rotierend in gross — unabhaengig von der Hauptbuehne,
    // die im Tab "Spiel" steckt.
    const fleetPreview = {
      renderer: null, scene: null, camera: null, model: null,
      carId: null, container: null, active: false, failed: false,
    };

    function initFleetPreview() {
      if (fleetPreview.renderer || fleetPreview.failed) {
        return;
      }
      try {
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2));
        renderer.setClearColor(0x000000, 0);
        const previewScene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(34, 4 / 3, 0.1, 100);
        camera.position.set(7.6, 4.4, 9.4);
        camera.lookAt(0, 1.7, 0);
        previewScene.add(new THREE.HemisphereLight(0xfff2e0, 0x203028, 1.15));
        const sun = new THREE.DirectionalLight(0xffe8c0, 0.9);
        sun.position.set(4, 8, 5);
        previewScene.add(sun);
        fleetPreview.renderer = renderer;
        fleetPreview.scene = previewScene;
        fleetPreview.camera = camera;
      } catch (error) {
        fleetPreview.failed = true;
      }
    }

    function disposeObject3D(root) {
      root.traverse((node) => {
        if (node.geometry && typeof node.geometry.dispose === "function") {
          node.geometry.dispose();
        }
        const materials = node.material
          ? (Array.isArray(node.material) ? node.material : [node.material])
          : [];
        for (const material of materials) {
          if (material && typeof material.dispose === "function") {
            material.dispose();
          }
        }
      });
    }

    function syncFleetPreviewSize() {
      const target = fleetPreview.container;
      if (!target || !fleetPreview.renderer) {
        return;
      }
      const width = target.clientWidth || 320;
      const height = target.clientHeight || 240;
      fleetPreview.renderer.setSize(width, height, false);
      fleetPreview.camera.aspect = width / Math.max(1, height);
      fleetPreview.camera.updateProjectionMatrix();
    }

    function showFleetCar(carId, target) {
      initFleetPreview();
      if (!fleetPreview.renderer || !target) {
        return;
      }
      let snapshot = null;
      try {
        snapshot = getSnapshot();
      } catch (error) {
        return;
      }
      const car = snapshot && Array.isArray(snapshot.cars)
        ? snapshot.cars.find((entry) => entry.id === carId)
        : null;
      if (!car) {
        return;
      }
      if (fleetPreview.carId !== carId || !fleetPreview.model) {
        if (fleetPreview.model) {
          fleetPreview.scene.remove(fleetPreview.model);
          disposeObject3D(fleetPreview.model);
          fleetPreview.model = null;
        }
        const visual = buildCar(car, { detached: true });
        // Effekt-Gruppen (Rauch, Feuer, Wrack, Repair-Drohne) bleiben in der
        // Preview aus — sie werden sonst nur vom Haupt-Loop gesteuert.
        for (const extra of [visual.wreck, visual.fire, visual.drone]) {
          if (extra) {
            extra.visible = false;
          }
        }
        for (const particle of visual.smoke.concat(visual.dataParticles)) {
          particle.visible = false;
        }
        fleetPreview.model = visual.group;
        fleetPreview.model.position.set(0, 0, 0);
        fleetPreview.model.rotation.set(0, Math.PI * 0.18, 0);
        fleetPreview.scene.add(fleetPreview.model);
        fleetPreview.carId = carId;
      }
      if (fleetPreview.container !== target) {
        fleetPreview.container = target;
        fleetPreview.renderer.domElement.className = "cruiser-fleet-canvas";
        target.appendChild(fleetPreview.renderer.domElement);
      }
      fleetPreview.active = true;
      syncFleetPreviewSize();
    }

    function hideFleetPreview() {
      fleetPreview.active = false;
    }

    function frame(frameAt) {
      if (disposed) {
        return;
      }
      requestAnimationFrame(frame);
      const delta = previousFrameAt === null ? 0.016 : Math.min(0.1, (frameAt - previousFrameAt) / 1000);
      previousFrameAt = frameAt;
      elapsed += delta;
      // Flotten-Preview rendert unabhaengig davon, ob die Hauptbuehne sichtbar ist.
      if (fleetPreview.active && fleetPreview.renderer && fleetPreview.model
        && fleetPreview.container && fleetPreview.container.offsetWidth > 0) {
        syncFleetPreviewSize();
        fleetPreview.model.rotation.y += delta * 0.6;
        fleetPreview.renderer.render(fleetPreview.scene, fleetPreview.camera);
      }
      if (container.offsetWidth === 0) {
        return;
      }
      syncSize();

      let snapshot = null;
      try {
        snapshot = getSnapshot();
      } catch (error) {
        return;
      }
      if (!snapshot) {
        return;
      }
      ensureBuilt(snapshot);

      // Kamera: langsame 360-Grad-Umrundung der Mitte (eine Runde in ca. 2,6 min),
      // so wird die ganze Karte nach und nach gut sichtbar.
      const orbitAngle = orbitOverride !== null ? orbitOverride : elapsed * 0.04;
      // Naeher und flacher als frueher: Die Karte fuellt die Buehne groesser,
      // die Autos sind von der Seite besser zu erkennen. Bei schmalen
      // Seitenverhaeltnissen zieht die Kamera zurueck (fit), damit am Rand
      // nichts Wichtiges abgeschnitten wird.
      const fit = Math.max(1, 1.5 / Math.max(0.4, camera.aspect));
      camera.position.x = Math.sin(orbitAngle) * orbitCam.radius * fit;
      camera.position.z = Math.cos(orbitAngle) * orbitCam.radius * fit;
      camera.position.y = (orbitCam.height + Math.sin(elapsed * 0.11) * 3) * fit;
      camera.lookAt(0, 1, 0);

      // Zonen pulsieren, Beacons blinken.
      for (const pulse of zonePulses) {
        if (pulse.beacon) {
          const on = Math.sin(elapsed * pulse.speed * 3) > 0;
          pulse.material.color.setHex(on ? 0xff4433 : 0x551510);
        } else {
          pulse.material.opacity = pulse.base + Math.sin(elapsed * pulse.speed) * pulse.base * 0.35;
        }
      }
      if (beaconMaterial) {
        beaconMaterial.color.setHex(Math.sin(elapsed * 4) > 0 ? 0xff4433 : 0x551510);
      }
      if (radarSweep) {
        radarSweep.rotation.y += delta * 1.4;
      }

      // Drohnen kreisen auf eigenen, geneigten Bahnen: ein sanftes Auf und Ab
      // pro Umrundung (Bahnneigung) statt Bobbing und Taumeln.
      snapshot.satellites.forEach((sat, index) => {
        const group = satellites[index];
        if (!group) {
          return;
        }
        const angle = sat.angle;
        const radius = typeof sat.radius === "number" ? sat.radius : ORBIT_RADIUS;
        const height = typeof sat.height === "number" ? sat.height : ORBIT_HEIGHT;
        const tilt = typeof sat.tilt === "number" ? sat.tilt : 0;
        group.position.set(
          Math.cos(angle) * radius,
          height + Math.sin(angle) * radius * tilt,
          Math.sin(angle) * radius,
        );
        group.lookAt(0, 10, 0);
        // Drohnen-Details: Rotoren drehen sich, Navigationslichter blinken,
        // die Drohne legt sich mit konstantem Roll in die Kurve.
        const rotors = group.userData.rotors || [];
        for (let rotorIndex = 0; rotorIndex < rotors.length; rotorIndex += 1) {
          rotors[rotorIndex].rotation.y += delta * (rotorIndex % 2 === 0 ? 46 : -46);
        }
        for (const light of group.userData.navLights || []) {
          light.material.emissiveIntensity = 0.25 + 0.75 * Math.abs(Math.sin(elapsed * 2.6 + light.phase));
        }
        group.rotateZ((sat.speed || 0) >= 0 ? -0.16 : 0.16);
      });

      for (const car of snapshot.cars) {
        updateCarVisual(car, delta);
      }
      updateObstacles(delta);
      updateLaserVisual(snapshot, delta);
      updateBroadcast(snapshot, delta);
      updateClosures(snapshot);
      applyWeatherVisual(snapshot.weather ? snapshot.weather.type : "clear", delta);

      renderer.render(scene, camera);
    }

    requestAnimationFrame(frame);

    function dispose() {
      disposed = true;
      if (fleetPreview.renderer) {
        fleetPreview.renderer.dispose();
        const canvas = fleetPreview.renderer.domElement;
        if (canvas && canvas.parentNode) {
          canvas.parentNode.removeChild(canvas);
        }
      }
      for (const resource of disposables) {
        if (resource && typeof resource.dispose === "function") {
          resource.dispose();
        }
      }
      if (canvas.parentNode) {
        canvas.parentNode.removeChild(canvas);
      }
      renderer.dispose();
    }

    function debug() {
      return {
        enabled: true,
        cars: carVisuals.size,
        satellites: satellites.length,
        weather: weather.current,
        camera: { x: Math.round(camera.position.x), y: Math.round(camera.position.y), z: Math.round(camera.position.z) },
        laserPhase: laserVisual.prevPhase,
        elapsed: Math.round(elapsed * 10) / 10,
        closuresActive: [...closureVisuals.values()].filter((visual) => visual.group.visible).length,
        obstacles: obstacleVisuals.length,
        terrainCenterY: Math.round(terrainY(0, 0) * 100) / 100,
        carY: [...carVisuals.values()].map((visual) => Math.round(visual.group.position.y * 100) / 100),
        // Projizierte Bildschirmpositionen der Autos (CSS-Pixel im Canvas).
        carScreen: [...carVisuals.values()].map((visual) => {
          const vector = visual.group.position.clone();
          vector.y += 1;
          vector.project(camera);
          const rect = canvas.getBoundingClientRect();
          return {
            x: Math.round((vector.x * 0.5 + 0.5) * rect.width),
            y: Math.round((-vector.y * 0.5 + 0.5) * rect.height),
            inFrame: vector.z < 1 && Math.abs(vector.x) < 1 && Math.abs(vector.y) < 1,
          };
        }),
      };
    }

    return {
      enabled: true,
      dispose,
      debug,
      showFleetCar,
      hideFleetPreview,
      // Debug-Hook fuer die Verifikation: manueller Orbit-Winkel (null = Automatik)
      // und optionale Kamera-Varianten (Radius/Hoehe) zum Vergleichen.
      setOrbit(angle, radius, height) {
        orbitOverride = typeof angle === "number" ? angle : null;
        if (typeof radius === "number") {
          orbitCam.radius = radius;
        }
        if (typeof height === "number") {
          orbitCam.height = height;
        }
      },
    };
  }

  return { createCruiser3D, WEATHER_VISUALS };
});
