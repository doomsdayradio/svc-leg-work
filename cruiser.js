/*
 * cruiser.js — Chaos Cruiser: Echtzeit-Wasteland "Doomsday Radio".
 *
 * Drei Autos fahren in Echtzeit durch ein Wasteland, sammeln an
 * selbst gewählten Stopps mit Sensoren Zufallsdaten und muessen sie
 * innerhalb eines Zeitlimits zur Basis "Doomsday Radio" zurueckbringen. Das Wetter stoert
 * (Sandsturm, Säureregen, Nebel, Strahlensturm), Drohnen schiessen
 * mit Laser-Staffeln auf Ziele — auch auf Autos. Kaputte Autos werden
 * von einer Reparatur-Drohne abgeschleppt, zerstoerte Autos werden
 * nach einer Weile neu gebaut.
 *
 * Der Bot rüstet die Sensoren selbst aus, schickt die Autos los und
 * ruft sie bei voller Ladung, Schaden oder nahender Deadline zurueck.
 * Der Spieler schaut zu, wettet und kann per recallCar() ein Auto
 * zurueckfunken.
 *
 * Reine Logik mit injizierbarem Zufall und delta-basiertem Update:
 * update(state, deltaSeconds, rng) gibt die Ereignisse seit dem
 * letzten Aufruf zurueck (fuer Betting-Integrationen).
 * UMD: window.CruiserGame im Browser, module.exports unter Node.
 */
(function attachCruiserGame(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.CruiserGame = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createCruiserGameModule() {
  "use strict";

  const STATUS = Object.freeze({
    BASE: "base",
    OUT: "out",
    RETURNING: "returning",
    BROKEN: "broken",
    DESTROYED: "destroyed",
    DOWNLOADING: "downloading",
    DOWNLOAD: "downloading",
  });

  const SENSOR_TYPES = Object.freeze([
    Object.freeze({ id: "radio", label: "Funkrauschen", rate: 2.4, hint: "Liefert in Ruinen und Ödland — Doomsday-Masten stören den Empfang komplett." }),
    Object.freeze({ id: "radiation", label: "Zerfallsmesser", rate: 2.8, hint: "Misst nur in der Nähe von Strahlungszonen richtig." }),
    Object.freeze({ id: "tire", label: "Reifensensor", rate: 2.0, hint: "Liefert auf Schotter und Sand die besten Daten." }),
    Object.freeze({ id: "visibility", label: "Sichtsensor", rate: 2.2, hint: "In Nebelzonen und bei Nebelwetter am stärksten." }),
  ]);

  const WEATHER_TYPES = Object.freeze([
    Object.freeze({ id: "clear", label: "Klar", speedMul: 1, damagePerSec: 0, satSpeedMul: 1, laserScatterMul: 1, yieldMul: Object.freeze({ radio: 1, radiation: 1, tire: 1, visibility: 1 }) }),
    Object.freeze({ id: "sandstorm", label: "Sandsturm", speedMul: 0.65, damagePerSec: 0.8, satSpeedMul: 0.7, laserScatterMul: 1.6, yieldMul: Object.freeze({ radio: 0.5, radiation: 0.8, tire: 1.6, visibility: 0.7 }) }),
    Object.freeze({ id: "acid", label: "Säureregen", speedMul: 0.85, damagePerSec: 2.2, satSpeedMul: 0.85, laserScatterMul: 1.3, yieldMul: Object.freeze({ radio: 0.7, radiation: 0.7, tire: 0.7, visibility: 0.7 }) }),
    Object.freeze({ id: "fog", label: "Nebel", speedMul: 0.75, damagePerSec: 0, satSpeedMul: 1, laserScatterMul: 2.4, yieldMul: Object.freeze({ radio: 0.6, radiation: 0.9, tire: 0.8, visibility: 1.9 }) }),
    Object.freeze({ id: "strahlung", label: "Strahlensturm", speedMul: 0.9, damagePerSec: 1.2, satSpeedMul: 1.3, laserScatterMul: 1.8, yieldMul: Object.freeze({ radio: 0.7, radiation: 1.9, tire: 0.9, visibility: 0.8 }) }),
  ]);

  // Welt: Basis in der Mitte, drei Korridore mit je einer schnellen,
  // riskanten und einer langsameren, sicheren Variante. x/z in Welteinheiten.
  // Taktik: Auf einer Kante zaehlt die Zone des ZIELknotens plus das
  // Terrain der Kante — Routenwahl und Sensor-Bestueckung entscheiden,
  // welcher Korridor sich fuer eine Fahrt lohnt.
  const NODES = Object.freeze([
    Object.freeze({ id: "base", name: "Doomsday Radio", x: 0, z: 0, zone: "base" }),
    Object.freeze({ id: "wild", name: "Niemandsland", x: 0, z: -45, zone: "wild" }),
    Object.freeze({ id: "sand", name: "Sandsenke", x: -40, z: 15, zone: "gravel" }),
    Object.freeze({ id: "ruine", name: "Funkruine", x: -55, z: -40, zone: "ruins" }),
    Object.freeze({ id: "rad1", name: "Verstrahltes Becken", x: 60, z: -35, zone: "radiation" }),
    Object.freeze({ id: "rad2", name: "Glutkessel", x: -70, z: 45, zone: "radiation" }),
    Object.freeze({ id: "fog", name: "Nebelbruch", x: 15, z: 70, zone: "fog" }),
    Object.freeze({ id: "gravel", name: "Schotterfeld", x: 45, z: 55, zone: "gravel" }),
    // Mast Nord liegt auf der kurzen Achse Basis—Funkruine: Die Anfahrt
    // ist fuer Funkrauschen taub, die Abkuerzung kostet also Ertrag.
    Object.freeze({ id: "mast1", name: "Doomsday-Mast Nord", x: -30, z: -55, zone: "mast" }),
    Object.freeze({ id: "mast2", name: "Doomsday-Mast Ost", x: 80, z: 25, zone: "mast" }),
    // Nadelöhr: Engpass zwischen Basis und Osten. Schnell, aber der
    // gesamte Ost-Verkehr buendelt sich hier — ein Laser-Magnet.
    Object.freeze({ id: "pass", name: "Nadelöhr", x: 35, z: -10, zone: "waste" }),
  ]);

  // terrain: road/gravel/sand (Reifensensor). Die Kanten bilden drei
  // Korridore mit bewussten Trade-offs (siehe NODES).
  const EDGES = Object.freeze([
    // Nord-Korridor: Funk-Heimat, mit Mast-Abkuerzung als Funk-Falle.
    Object.freeze({ a: "base", b: "wild", terrain: "road" }),
    Object.freeze({ a: "base", b: "mast1", terrain: "road" }),
    Object.freeze({ a: "wild", b: "ruine", terrain: "sand" }),
    Object.freeze({ a: "wild", b: "mast1", terrain: "gravel" }),
    Object.freeze({ a: "mast1", b: "ruine", terrain: "road" }),
    // West-/Suedwest-Korridor: Reifen-Heimat, Glutkessel mit zwei Anfahrten.
    Object.freeze({ a: "base", b: "sand", terrain: "gravel" }),
    Object.freeze({ a: "sand", b: "ruine", terrain: "gravel" }),
    Object.freeze({ a: "sand", b: "rad2", terrain: "sand" }),
    Object.freeze({ a: "ruine", b: "rad2", terrain: "gravel" }),
    // Ost-Korridor: Nadelöhr als schnelle Risiko-Route, Nord-Umweg ueber
    // Niemandsland als sichere Alternative (Sand = Reifen vollgas).
    Object.freeze({ a: "base", b: "pass", terrain: "road" }),
    Object.freeze({ a: "pass", b: "rad1", terrain: "road" }),
    Object.freeze({ a: "pass", b: "gravel", terrain: "gravel" }),
    Object.freeze({ a: "pass", b: "mast2", terrain: "road" }),
    Object.freeze({ a: "wild", b: "rad1", terrain: "sand" }),
    Object.freeze({ a: "rad1", b: "mast2", terrain: "gravel" }),
    Object.freeze({ a: "rad1", b: "gravel", terrain: "sand" }),
    // Süd-Ring: lange Alternativroute ueber Nebelbruch (Sicht-Heimat, tief).
    Object.freeze({ a: "gravel", b: "fog", terrain: "road" }),
    Object.freeze({ a: "fog", b: "rad2", terrain: "gravel" }),
  ]);

  // Natuerliche Hindernisse entlang der Routen: brennende Reifen, rostige
  // Oeltonnen, Steine, ein kleiner Huegel und ausgebrannte Wracks. Sie liegen
  // nahe der jeweiligen Sehne — edgeCurveInfo biegt die Strasse dann um sie
  // herum (Fahrlogik und 3D teilen sich diese Kurve ueber pointOnEdge).
  const OBSTACLES = Object.freeze([
    Object.freeze({ id: "reifen-nord", type: "tires", x: 3, z: -20, r: 2.2, rot: 0.4 }),
    Object.freeze({ id: "tonnen-ost", type: "barrels", x: 18.3, z: -2.1, r: 2.0, rot: 1.1 }),
    Object.freeze({ id: "wrack-pass", type: "wreck", x: 45.4, z: -24.6, r: 2.8, rot: 2.2 }),
    Object.freeze({ id: "stein-ruine", type: "rock", x: -27.2, z: -39, r: 2.6, rot: 0.8 }),
    Object.freeze({ id: "huegel-suedwest", type: "hill", x: -52.9, z: 32.1, r: 3.5, rot: 0 }),
    Object.freeze({ id: "reifen-sued", type: "tires", x: 31.4, z: 65.2, r: 2.2, rot: 2.8 }),
    Object.freeze({ id: "tonnen-ost2", type: "barrels", x: 55.5, z: 10.5, r: 2.0, rot: 0.2 }),
    Object.freeze({ id: "stein-sued", type: "rock", x: -26.5, z: 54.1, r: 2.4, rot: 1.9 }),
    Object.freeze({ id: "reifen-west", type: "tires", x: -18.9, z: 10.3, r: 2.2, rot: 1.4 }),
    Object.freeze({ id: "wrack-mast", type: "wreck", x: -41, z: -53, r: 2.8, rot: 0.6 }),
    Object.freeze({ id: "tonnen-west", type: "barrels", x: -59.6, z: 2.0, r: 2.0, rot: 2.5 }),
    Object.freeze({ id: "stein-ost", type: "rock", x: 29.5, z: -37, r: 2.4, rot: 3.0 }),
  ]);

  const CAR_NAMES = Object.freeze(["Rostfalle", "Staubteufel", "Chromschwein"]);
  const CAR_COLORS = Object.freeze(["#c96f4a", "#d9b44a", "#7aa8c9"]);

  const CAR_SPEED = 16; // Welteinheiten pro Sekunde
  const ROAD_HALF_WORLD = 4.0; // visuelle Fahrbahn-Halbbreite (3D), fuer Hindernis-Freiraum
  const CAR_SLOT_OFFSET = 3.2;
  const NODE_QUEUE_SPACING = 6.0;
  const CAR_FOLLOW_DISTANCE = 5.8;
  const CAR_COLLISION_DISTANCE = 3.3;
  const JUNCTION_CLEARANCE = CAR_COLLISION_DISTANCE;
  const TRIP_LIMIT = 90; // Sekunden bis die Daten verfallen
  const CARGO_CAP = 100;
  const DAMAGE_MAX = 100;
  const RETURN_DAMAGE = 65; // Bot kehrt ab diesem Schaden zurueck
  const RETURN_DEADLINE_SOON = 20; // ... oder wenn nur noch so viel Zeit bleibt
  const SERVICE_TIME = 3; // Sekunden an der Basis vor dem naechsten Start
  const DOWNLOAD_TIME = 1.5;
  const DOWNLOAD_DURATION = DOWNLOAD_TIME;
  const BASE_QUEUE_PROGRESS = 0.9;
  const GARAGE_CAPACITY = 3;
  const BASE_RADIUS = 17;
  const BASE_QUEUE_DISTANCE = BASE_RADIUS + CAR_COLLISION_DISTANCE + 2;
  const REPAIR_MIN_SECONDS = 15;
  const REPAIR_MAX_SECONDS = 30;
  const REPAIR_TIME = REPAIR_MIN_SECONDS;
  const RESPAWN_TIME = 25; // Neuaufbau nach Totalverlust
  const NODE_WAIT_UTURN_DELAY = 1.5;
  const UTURN_COOLDOWN = 8;
  const REPAIRED_DAMAGE = 25; // Schaden nach der Reparatur
  const LASER_RADIUS = 14;
  const LASER_WARNING = 3.5;
  const LASER_FIRING = 1.5;
  const LASER_DAMAGE_MIN = 22;
  const LASER_DAMAGE_MAX = 38;
  const LASER_DESTROY_CHANCE = 0.25;
  const LASER_CAR_TARGET_CHANCE = 0.35;
  const ONCOMING_SLOW_MUL = 0.6; // Entgegenkommende Autos werden langsamer
  const DEPTH_VALUE_PER_HOP = 0.1;
  const EVENT_LIMIT = 60; // Log-Tab zeigt die volle Historie (war 14).
  const SAMPLE_EVENT_INTERVAL = 1;
  const SAMPLE_STOP_DURATION = 2.5;
  const SAMPLE_COOLDOWN = 4;
  const SAMPLE_MIN_RATE = 1.8;
  const SAMPLE_MIN_VALUE = 6;
  const SAMPLE_MIN_SCORE = 6;
  const SAMPLE_TRAFFIC_RADIUS = CAR_FOLLOW_DISTANCE + 1.2;
  const SAMPLE_TRAFFIC_LOOKAHEAD = 1;
  const SAMPLE_LASER_RADIUS = LASER_RADIUS + 2;
  const SAMPLE_REASON_LABELS = Object.freeze({
    returning: "Rückfahrt",
    "cargo-full": "Laderaum voll",
    cooldown: "Sammelpause",
    deadline: "Deadline",
    traffic: "Verkehr",
    laser: "Lasergefahr",
    damage: "Schaden",
    weather: "Wetterrisiko",
    "low-yield": "geringer Ertrag",
    "not-worthwhile": "Abwägung",
    complete: "Ladevorgang abgeschlossen",
  });

  function repairDurationForRng(rng) {
    return REPAIR_MIN_SECONDS + rng() * (REPAIR_MAX_SECONDS - REPAIR_MIN_SECONDS);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function num(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }

  function findNode(id) {
    return NODES.find((node) => node.id === id) || null;
  }

  function findSensor(id) {
    return SENSOR_TYPES.find((sensor) => sensor.id === id) || null;
  }

  function findWeather(id) {
    return WEATHER_TYPES.find((weather) => weather.id === id) || WEATHER_TYPES[0];
  }

  function findCar(state, carId) {
    return state.cars.find((car) => car.id === carId) || null;
  }

  function edgeKey(a, b) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  function findEdge(a, b) {
    return EDGES.find((edge) => edgeKey(edge.a, edge.b) === edgeKey(a, b)) || null;
  }

  function neighbors(nodeId) {
    const result = [];
    for (const edge of EDGES) {
      if (edge.a === nodeId) {
        result.push({ node: edge.b, edge });
      } else if (edge.b === nodeId) {
        result.push({ node: edge.a, edge });
      }
    }
    return result;
  }

  function shortestPath(from, to, isBlocked) {
    if (from === to) {
      return [from];
    }
    const queue = [[from]];
    const seen = new Set([from]);
    while (queue.length > 0) {
      const path = queue.shift();
      const last = path[path.length - 1];
      for (const next of neighbors(last)) {
        if (seen.has(next.node)) {
          continue;
        }
        if (typeof isBlocked === "function" && isBlocked(edgeKey(last, next.node))) {
          continue;
        }
        const extended = [...path, next.node];
        if (next.node === to) {
          return extended;
        }
        seen.add(next.node);
        queue.push(extended);
      }
    }
    return [from];
  }

  function hopsToBase(nodeId) {
    return shortestPath(nodeId, "base").length - 1;
  }

  function euclid(a, b) {
    const nodeA = findNode(a);
    const nodeB = findNode(b);
    if (!nodeA || !nodeB) {
      return 0;
    }
    return Math.hypot(nodeA.x - nodeB.x, nodeA.z - nodeB.z);
  }


  // --- Kurvenreiche Strassen und sanftes Terrain -----------------------------
  // Der Seitenversatz laeuft an beiden Knoten mit Ableitung null aus. Dadurch
  // treffen alle Fahrbahnen tangential auf ihre gerade Knotenverbindung.
  const edgeCurveCache = new Map();

  function hashString(text) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967296;
  }

  function curvePoints(a, b, offset) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const direct = Math.max(1, Math.hypot(dx, dz));
    const points = [];
    const SAMPLES = 40;
    for (let index = 0; index <= SAMPLES; index += 1) {
      const t = index / SAMPLES;
      const bend = Math.pow(Math.sin(Math.PI * t), 2);
      points.push({
        x: a.x + dx * t - (dz / direct) * offset * bend,
        z: a.z + dz * t + (dx / direct) * offset * bend,
      });
    }
    return points;
  }

  function pointSegmentDistance(x, z, a, b) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared > 0 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / lengthSquared, 0, 1) : 0;
    return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
  }

  // Kanonische Kurven-Info einer Kante (Richtung: sortierte Knoten-IDs).
  function edgeCurveInfo(aId, bId) {
    const key = edgeKey(aId, bId);
    if (edgeCurveCache.has(key)) {
      return edgeCurveCache.get(key);
    }
    const parts = key.split("|");
    const a = findNode(parts[0]);
    const b = findNode(parts[1]);
    const direct = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
    const magnitude = Math.min(14, direct * 0.22) * (0.5 + 0.5 * hashString(key + "#curve"));
    const desired = (hashString(key) < 0.5 ? -1 : 1) * magnitude;
    const maxOffset = Math.min(30, Math.max(12, direct * 0.35));
    let bestOffset = desired;
    let bestValid = false;
    let bestClearance = -Infinity;
    let bestDistance = Infinity;
    for (let candidate = -maxOffset; candidate <= maxOffset; candidate += 0.5) {
      if (Math.abs(candidate) < 2.5) {
        continue;
      }
      const points = curvePoints(a, b, candidate);
      let clearance = Infinity;
      for (const obstacle of OBSTACLES) {
        let distance = Infinity;
        for (let index = 1; index < points.length; index += 1) {
          distance = Math.min(distance, pointSegmentDistance(
            obstacle.x, obstacle.z, points[index - 1], points[index],
          ));
        }
        clearance = Math.min(clearance, distance - obstacle.r - ROAD_HALF_WORLD);
      }
      const valid = clearance >= 0.8;
      const distance = Math.abs(candidate - desired);
      if ((valid && !bestValid)
        || (valid === bestValid && valid && distance < bestDistance)
        || (valid === bestValid && !valid && clearance > bestClearance)) {
        bestOffset = candidate;
        bestValid = valid;
        bestClearance = clearance;
        bestDistance = distance;
      }
    }
    const points = curvePoints(a, b, bestOffset);
    const cumulative = [0];
    for (let index = 1; index < points.length; index += 1) {
      cumulative.push(cumulative[index - 1] + Math.hypot(
        points[index].x - points[index - 1].x,
        points[index].z - points[index - 1].z,
      ));
    }
    const info = {
      key,
      a: parts[0],
      b: parts[1],
      points,
      cumulative,
      length: cumulative[cumulative.length - 1],
      offset: bestOffset,
      obstacleClearance: bestClearance,
    };
    edgeCurveCache.set(key, info);
    return info;
  }

  function distanceToRoad(x, z) {
    let best = Infinity;
    for (const edge of EDGES) {
      const points = edgeCurveInfo(edge.a, edge.b).points;
      for (let index = 1; index < points.length; index += 1) {
        best = Math.min(best, pointSegmentDistance(x, z, points[index - 1], points[index]));
      }
    }
    return best;
  }

  // Punkt und Fahrtrichtung auf der Kantenkurve bei t (0..1, Richtung wie
  // uebergeben: a→b faehrt vorwaerts auf der kanonischen Kurve, b→a rueckwaerts).
  function pointOnEdge(aId, bId, t) {
    const info = edgeCurveInfo(aId, bId);
    const forward = aId === info.a;
    const clamped = clamp(num(t, 0), 0, 1);
    const target = (forward ? clamped : 1 - clamped) * info.length;
    let segment = 1;
    while (segment < info.cumulative.length - 1 && info.cumulative[segment] < target) {
      segment += 1;
    }
    const start = info.cumulative[segment - 1];
    const end = info.cumulative[segment];
    const local = end > start ? (target - start) / (end - start) : 0;
    const p0 = info.points[segment - 1];
    const p1 = info.points[segment];
    const dirX = forward ? p1.x - p0.x : p0.x - p1.x;
    const dirZ = forward ? p1.z - p0.z : p0.z - p1.z;
    return {
      x: p0.x + (p1.x - p0.x) * local,
      z: p0.z + (p1.z - p0.z) * local,
      heading: Math.atan2(dirZ, dirX),
    };
  }

  function carPointOnEdge(car, aId, bId, t) {
    const point = pointOnEdge(aId, bId, t);
    const slotIndex = typeof car.baseSlot === "number" ? car.baseSlot : Number(car.id.split("-")[1]) - 1;
    const progress = clamp(num(t, 0), 0, 1);
    const nodeBlend = Math.pow(Math.cos(Math.PI * progress), 2);
    const queueOffset = (slotIndex - 1) * NODE_QUEUE_SPACING * nodeBlend;
    const directionX = Math.cos(point.heading);
    const directionZ = Math.sin(point.heading);
    return {
      x: point.x + directionZ * CAR_SLOT_OFFSET + directionX * queueOffset,
      z: point.z - directionX * CAR_SLOT_OFFSET + directionZ * queueOffset,
      heading: point.heading,
    };
  }

  // Sanfte Bodenwellen mit mehreren ueberlagerten Huegeln und Senken.
  // Ausserhalb der Spielarea blendet die Hoehe bis r = 220 auf 0 aus.
  function groundHeight(x, z) {
    const radius = Math.hypot(x, z);
    if (radius > 220) {
      return 0;
    }
    const envelope = radius <= 130 ? 1 : 1 - (radius - 130) / 90;
    const waves = 3.8 * Math.sin(x * 0.032 + 1.3) * Math.cos(z * 0.028 - 0.7)
      + 2.4 * Math.sin((x + z) * 0.021 + 2.1)
      + 1.4 * Math.cos((x - z) * 0.037 + 0.4)
      + 0.8 * Math.sin(x * 0.052 - 0.8) * Math.sin(z * 0.043 + 1.7);
    return waves * envelope;
  }

  // --- Strassensperren --------------------------------------------------------
  const CLOSURE_MIN_SECONDS = 16;
  const CLOSURE_MAX_SECONDS = 30;
  const CLOSURE_MAX_ACTIVE = 2;

  function isEdgeClosed(state, key) {
    const endsAt = state.closures ? state.closures[key] : undefined;
    return typeof endsAt === "number" && endsAt > state.time;
  }

  function isEdgeUnavailable(state, aId, bId) {
    const key = edgeKey(aId, bId);
    if (isEdgeClosed(state, key)) {
      return true;
    }
    return state.cars.some((car) => (car.status === STATUS.BROKEN || car.status === STATUS.DESTROYED)
      && car.from !== car.to && edgeKey(car.from, car.to) === key);
  }

  function updateClosures(state, rng) {
    // Abgelaufene Sperren aufheben.
    for (const key of Object.keys(state.closures)) {
      if (state.closures[key] <= state.time) {
        delete state.closures[key];
        const parts = key.split("|");
        const nameA = (findNode(parts[0]) || {}).name || parts[0];
        const nameB = (findNode(parts[1]) || {}).name || parts[1];
        logEvent(state, "closure", `Sperrung aufgehoben: ${nameA} – ${nameB} ist wieder frei.`);
        emit(state, { kind: "closure-end", edge: key });
      }
    }
    if (state.time < state.nextClosureAt) {
      return;
    }
    state.nextClosureAt = state.time + 18 + rng() * 22;
    if (Object.keys(state.closures).length >= CLOSURE_MAX_ACTIVE) {
      return;
    }
    // Zufaellige noch offene Kante sperren — die Autos muessen umleiten.
    const candidates = EDGES.filter((edge) => !isEdgeClosed(state, edgeKey(edge.a, edge.b)));
    if (candidates.length === 0) {
      return;
    }
    const edge = candidates[Math.floor(rng() * candidates.length) % candidates.length];
    const key = edgeKey(edge.a, edge.b);
    const duration = CLOSURE_MIN_SECONDS + rng() * (CLOSURE_MAX_SECONDS - CLOSURE_MIN_SECONDS);
    state.closures[key] = state.time + duration;
    const nameA = (findNode(edge.a) || {}).name || edge.a;
    const nameB = (findNode(edge.b) || {}).name || edge.b;
    logEvent(state, "closure", `Straßensperre: ${nameA} – ${nameB} für ${Math.round(duration)} s gesperrt — Umleitung!`);
    emit(state, { kind: "closure", edge: key, a: edge.a, b: edge.b, seconds: Math.round(duration) });
  }

  function nodeNear(nodeId, zone) {
    const node = findNode(nodeId);
    if (!node) {
      return false;
    }
    if (node.zone === zone) {
      return true;
    }
    return neighbors(nodeId).some((next) => (findNode(next.node) || {}).zone === zone);
  }

  function logEvent(state, kind, text) {
    state.events.unshift({ time: Math.round(state.time), kind, text });
    if (state.events.length > EVENT_LIMIT) {
      state.events.length = EVENT_LIMIT;
    }
  }

  function emit(state, event) {
    state.pendingEvents.push(event);
    return event;
  }

  function getDownloadingCar(state) {
    return state.cars.find((car) => car.status === STATUS.DOWNLOADING) || null;
  }

  function isBaseLocked(state, car) {
    const active = getDownloadingCar(state);
    if (active) {
      return !car || active.id !== car.id;
    }
    return Boolean(state.baseLocked) && (!car || state.downloadCarId !== car.id);
  }

  function syncBaseLock(state) {
    const active = getDownloadingCar(state);
    if (active) {
      state.downloadCarId = active.id;
      state.baseLocked = true;
    } else if (state.downloadCarId) {
      state.downloadCarId = null;
      state.baseLocked = false;
    }
  }

  function baseParkingSlot(index) {
    const home = findNode("base");
    const angle = (60 + index * 120) * Math.PI / 180;
    const x = home.x + Math.cos(angle) * 12;
    const z = home.z + Math.sin(angle) * 12;
    return { x, z, heading: Math.atan2(home.z - z, home.x - x) };
  }

  function createCar(index) {
    const slot = baseParkingSlot(index);
    return {
      id: `car-${index + 1}`,
      name: CAR_NAMES[index],
      color: CAR_COLORS[index],
      status: STATUS.BASE,
      x: slot.x,
      z: slot.z,
      heading: slot.heading,
      baseSlot: index,
      from: "base",
      to: "base",
      progress: 0,
      target: "base",
      sensors: [],
      cargo: 0,
      cargoValue: 0,
      damage: 0,
      tripTime: 0,
      deadlineHit: false,
      serviceTimer: 1 + index * 1.5,
      repairTimer: 0,
      repairDuration: REPAIR_TIME,
      respawnTimer: 0,
      downloadTimer: 0,
      downloadDuration: DOWNLOAD_TIME,
      downloadProgress: 0,
      sampling: false,
      sampleElapsed: 0,
      sampleDuration: 0,
      sampleProgress: 0,
      sampleCollected: 0,
      sampleCooldownUntil: 0,
      sampleNode: null,
      sampleRate: 0,
      waiting: false,
      baseWaiting: false,
      baseWaitingOnEdge: false,
      trafficWaiting: false,
      trafficBlockerId: null,
      trafficWaitingSince: 0,
      waitStartedAt: 0,
      uturnCooldownUntil: 0,
      reverseUntil: 0,
      waitLogged: false,
      arrivedFrom: null,
      lastSampleEventAt: -99,
      distanceDriven: 0,
    };
  }

  function createState() {
    return {
      time: 0,
      score: 0,
      totalDumped: 0,
      cars: [createCar(0), createCar(1), createCar(2)],
      events: [],
      pendingEvents: [],
      weather: { type: "clear", endsAt: 30 },
      satellites: [
        { id: "sat-1", angle: 0, speed: 0.25, radius: 46, height: 30, tilt: 0.2 },
        { id: "sat-2", angle: Math.PI, speed: -0.16, radius: 64, height: 42, tilt: -0.24 },
      ],
      laser: { nextAt: 14, active: null, satIndex: 0 },
      closures: {},
      nextClosureAt: 26,
      lastEncounterKey: null,
      baseLocked: false,
      downloadCarId: null,
      garageCapacity: GARAGE_CAPACITY,
    };
  }

  function clearSampling(car) {
    car.sampling = false;
    car.sampleElapsed = 0;
    car.sampleDuration = 0;
    car.sampleProgress = 0;
    car.sampleCollected = 0;
    car.sampleNode = null;
    car.sampleRate = 0;
  }

  // --- Sensoren ---------------------------------------------------------

  // Datenfaktor eines Sensors am aktuellen Zielknoten (0..1).
  // Zonen wirken am Zonen-Knoten selbst — die Routenwahl entscheidet.
  function sensorFactor(sensorId, nodeId, terrain) {
    const zone = (findNode(nodeId) || {}).zone;
    switch (sensorId) {
      case "radio":
        // Masten stoeren nur direkt am Mast — die Funkruine bleibt nutzbar.
        if (zone === "mast") {
          return 0;
        }
        return zone === "ruins" || zone === "wild" ? 1 : 0.4;
      case "radiation":
        return zone === "radiation" ? 1 : 0.15;
      case "tire":
        return terrain === "gravel" || terrain === "sand" ? 1 : 0.4;
      case "visibility":
        return zone === "fog" ? 1 : 0.4;
      default:
        return 0;
    }
  }

  function currentTerrain(car) {
    const edge = findEdge(car.from, car.to);
    return edge ? edge.terrain : "road";
  }

  function sampleYield(state, car, nodeId = car.to, terrain = currentTerrain(car)) {
    const weather = findWeather(state.weather.type);
    let rate = 0;
    for (const sensorId of car.sensors) {
      const sensor = findSensor(sensorId);
      if (!sensor) {
        continue;
      }
      rate += sensor.rate * sensorFactor(sensorId, nodeId, terrain) * (weather.yieldMul[sensorId] || 1);
    }
    const valueFactor = 1 + DEPTH_VALUE_PER_HOP * hopsToBase(nodeId);
    return { rate, valueRate: rate * valueFactor, valueFactor };
  }

  // --- Wetter -----------------------------------------------------------

  function rollWeather(state, rng) {
    const current = state.weather.type;
    const options = WEATHER_TYPES.filter((weather) => weather.id !== current);
    const next = options[Math.floor(rng() * options.length)] || WEATHER_TYPES[0];
    const duration = 25 + rng() * 20;
    state.weather = { type: next.id, endsAt: state.time + duration };
    logEvent(state, "weather", `Wetterwechsel: ${next.label} (${Math.round(duration)} s).`);
    emit(state, { kind: "weather", weather: next.id, label: next.label });
  }

  // --- Drohnen und Laser ---------------------------------------------

  function laserTarget(state, rng) {
    // Wetter streut die Zielerfassung: Je schlechter das Wetter, desto
    // ungenauer zielen die Drohnen — und desto seltener aufs Auto.
    const scatter = findWeather(state.weather.type).laserScatterMul;
    // Mit einer gewissen Chance zielt die Drohne direkt auf ein Auto.
    const moving = state.cars.filter((car) => car.status === STATUS.OUT
      || car.status === STATUS.RETURNING);
    if (moving.length > 0 && rng() < LASER_CAR_TARGET_CHANCE / scatter) {
      const car = moving[Math.floor(rng() * moving.length)];
      return {
        x: car.x + (rng() - 0.5) * 12 * scatter,
        z: car.z + (rng() - 0.5) * 12 * scatter,
        carId: car.id,
      };
    }
    const node = NODES[1 + Math.floor(rng() * (NODES.length - 1))];
    return {
      x: node.x + (rng() - 0.5) * 16 * scatter,
      z: node.z + (rng() - 0.5) * 16 * scatter,
      carId: null,
    };
  }

  function damageCar(state, car, amount, reason, rng) {
    if (car.status === STATUS.BROKEN || car.status === STATUS.DESTROYED || car.status === STATUS.DOWNLOADING) {
      return;
    }
    car.damage = clamp(car.damage + amount, 0, DAMAGE_MAX);
    if (car.damage < DAMAGE_MAX) {
      return;
    }
    const workshopBusy = state.cars.some((other) => other !== car
      && (other.status === STATUS.BROKEN || other.status === STATUS.DESTROYED));
    if (workshopBusy) {
      car.damage = RETURN_DAMAGE;
      clearSampling(car);
      const returnReason = "Werkstatt besetzt — schadensbegrenzte Rückkehr";
      if (car.status === STATUS.OUT) {
        becomeReturning(state, car, returnReason);
      } else {
        logEvent(state, "return", `${car.name} ${returnReason}.`);
        emit(state, { kind: "return", carId: car.id, carName: car.name, reason: returnReason });
      }
    } else if (reason === "laser" && rng() < LASER_DESTROY_CHANCE) {
      car.status = STATUS.DESTROYED;
      car.respawnTimer = RESPAWN_TIME;
      car.cargo = 0;
      car.cargoValue = 0;
      clearSampling(car);
      logEvent(state, "loss", `${car.name} wurde vom Drohnen-Laser zerstört. Neuer Wagen in ${RESPAWN_TIME} s.`);
      emit(state, { kind: "loss", carId: car.id, carName: car.name, reason: "Drohnen-Laser" });
    } else {
      car.status = STATUS.BROKEN;
      car.repairDuration = repairDurationForRng(rng);
      car.repairTimer = car.repairDuration;
      clearSampling(car);
      logEvent(state, "broken", `${car.name} ist kaputt (${reason}) — Reparatur in ${Math.ceil(car.repairDuration)} s.`);
      emit(state, {
        kind: "broken",
        carId: car.id,
        carName: car.name,
        reason,
        repairDuration: car.repairDuration,
        secondsLeft: Math.ceil(car.repairTimer),
      });
    }
    car.waiting = false;
    car.baseWaiting = false;
    car.baseWaitingOnEdge = false;
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.waitStartedAt = 0;
    car.reverseUntil = 0;
  }

  function updateLaser(state, rng) {
    const laser = state.laser;
    if (!laser.active) {
      // Regel: Entgegenkommende Autos sind IMMER das naechste Laserziel —
      // der Schlag wird dafuer sogar vorgezogen.
      const encounter = findOncomingEncounter(state);
      if (!encounter && state.time < laser.nextAt) {
        return;
      }
      const target = encounter
        ? { x: encounter.x, z: encounter.z, carId: null, encounter: true }
        : laserTarget(state, rng);
      laser.active = {
        satIndex: laser.satIndex % state.satellites.length,
        target,
        phase: "warning",
        endsAt: state.time + LASER_WARNING,
      };
      laser.satIndex += 1;
      const carNote = target.carId ? ` — Ziel: ${findCar(state, target.carId).name}!` : "";
      logEvent(state, "laser", encounter
        ? `Drohne erfasst Kollisionskurs (${encounter.carNames.join(" / ")}) — Laser auf den Treffpunkt in ${LASER_WARNING} s!`
        : `Drohne erfasst Ziel${carNote} — Laser in ${LASER_WARNING} s.`);
      emit(state, { kind: "laserWarning", x: target.x, z: target.z, carId: target.carId, encounter: Boolean(encounter) });
      return;
    }
    const active = laser.active;
    if (state.time < active.endsAt) {
      // Den Treffpunkt verfolgen, solange der Kollisionskurs besteht.
      if (active.phase === "warning" && active.target.encounter) {
        const live = findOncomingEncounter(state);
        if (live) {
          active.target.x = live.x;
          active.target.z = live.z;
        }
      }
      return;
    }
    if (active.phase === "warning") {
      active.phase = "firing";
      active.endsAt = state.time + LASER_FIRING;
      const hits = [];
      for (const car of state.cars) {
        if (car.status !== STATUS.OUT && car.status !== STATUS.RETURNING) {
          continue;
        }
        const distance = Math.hypot(car.x - active.target.x, car.z - active.target.z);
        if (distance > LASER_RADIUS) {
          continue;
        }
        const damage = LASER_DAMAGE_MIN + rng() * (LASER_DAMAGE_MAX - LASER_DAMAGE_MIN);
        hits.push({ carId: car.id, damage: Math.round(damage) });
        damageCar(state, car, damage, "laser", rng);
      }
      logEvent(state, "laser", hits.length > 0
        ? `Laser-Einschlag! Getroffen: ${hits.map((hit) => findCar(state, hit.carId).name).join(", ")}.`
        : "Laser-Einschlag ins Ödland — kein Auto getroffen.");
      emit(state, { kind: "laserFired", x: active.target.x, z: active.target.z, hits });
      return;
    }
    // firing vorbei
    laser.active = null;
    laser.nextAt = state.time + 16 + rng() * 12;
  }

  // --- Gegenverkehr -------------------------------------------------------

  // Findet ein entgegenkommendes Auto-Paar auf derselben Kante (Gegenrichtung,
  // noch nicht aneinander vorbei). Treffpunkt = Mitte in First-Richtung.
  function findOncomingEncounter(state) {
    const moving = state.cars.filter((car) => (car.status === STATUS.OUT || car.status === STATUS.RETURNING)
      && !car.waiting && !car.sampling && findNode(car.from) && findNode(car.to) && car.from !== car.to);
    for (let i = 0; i < moving.length; i += 1) {
      for (let j = i + 1; j < moving.length; j += 1) {
        const first = moving[i];
        const second = moving[j];
        if (first.from !== second.to || first.to !== second.from) {
          continue;
        }
        // Schon aneinander vorbei? Dann kein Gegenverkehr mehr.
        if (first.progress + second.progress >= 1) {
          continue;
        }
        const meetT = (clamp(first.progress, 0, 1) + (1 - clamp(second.progress, 0, 1))) / 2;
        const point = pointOnEdge(first.from, first.to, meetT);
        return {
          key: edgeKey(first.from, first.to),
          x: point.x,
          z: point.z,
          carIds: [first.id, second.id],
          carNames: [first.name, second.name],
        };
      }
    }
    return null;
  }

  // Fahrt das Auto gerade jemandem entgegen? (dann wird es langsamer)
  function hasOncomingPartner(state, car) {
    if ((car.status !== STATUS.OUT && car.status !== STATUS.RETURNING) || car.waiting || car.sampling) {
      return false;
    }
    return state.cars.some((other) => other !== car
      && (other.status === STATUS.OUT || other.status === STATUS.RETURNING)
      && !other.waiting && !other.sampling
      && other.from === car.to
      && other.to === car.from
      && car.progress + other.progress < 1);
  }

  // --- Auto-Bewegung ------------------------------------------------------

  function isTrafficCar(car) {
    return (car.status === STATUS.OUT || car.status === STATUS.RETURNING)
      && findNode(car.from) && findNode(car.to) && car.from !== car.to;
  }

  function findTrafficBlocker(state, car, fromId, toId, progress) {
    if (fromId === toId || !findNode(fromId) || !findNode(toId)) {
      return null;
    }
    const candidate = carPointOnEdge(car, fromId, toId, progress);
    const clearance = JUNCTION_CLEARANCE;
    for (const other of state.cars) {
      const operational = isTrafficCar(other);
      const stationary = other.status === STATUS.BASE || other.status === STATUS.DOWNLOADING
        || other.status === STATUS.BROKEN || other.status === STATUS.DESTROYED;
      if (other === car || (!operational && !stationary)) {
        continue;
      }
      const distance = Math.hypot(candidate.x - other.x, candidate.z - other.z);
      const currentDistance = Math.hypot(num(car.x, candidate.x) - other.x, num(car.z, candidate.z) - other.z);
      const sameEdge = edgeKey(fromId, toId) === edgeKey(other.from, other.to);
      if (operational && sameEdge && fromId === other.from && toId === other.to
        && progress < other.progress && distance < CAR_FOLLOW_DISTANCE && distance < currentDistance) {
        return other;
      }
      if (distance < clearance && distance < currentDistance) {
        return other;
      }
    }
    return null;
  }

  function trafficBlockerForCar(state, car, fromId, toId, progress) {
    return findTrafficBlocker(state, car, fromId, toId, progress);
  }

  function startLeg(car, toNode) {
    clearSampling(car);
    car.from = car.to;
    car.to = toNode;
    car.progress = 0;
  }

  function pickNextNode(state, car, rng, arrivedFrom, allowUTurn = false, excludedNodes = null) {
    const excluded = excludedNodes || new Set();
    const openOptions = neighbors(car.to).filter((option) => (allowUTurn || option.node !== arrivedFrom)
      && !excluded.has(option.node) && !isEdgeUnavailable(state, car.to, option.node));
    const routeBlocked = (key) => {
      const parts = key.split("|");
      return isEdgeUnavailable(state, parts[0], parts[1]);
    };
    if (car.status === STATUS.RETURNING) {
      const path = shortestPath(car.to, "base", routeBlocked);
      if (path && path.length > 1 && openOptions.some((option) => option.node === path[1])) {
        return path[1];
      }
      let best = null;
      for (const option of openOptions) {
        const sub = shortestPath(option.node, "base", routeBlocked);
        if (!sub || sub.length === 0 || (sub.length <= 1 && option.node !== "base")) {
          continue;
        }
        const candidate = [car.to, ...sub];
        if (!best || candidate.length < best.length) {
          best = candidate;
        }
      }
      return best ? best[1] : null;
    }
    if (openOptions.length === 0) {
      return null;
    }
    let best = openOptions[0];
    let bestScore = -Infinity;
    for (const option of openOptions) {
      const node = findNode(option.node);
      let score = rng() * 2;
      for (const sensorId of car.sensors) {
        if (sensorFactor(sensorId, option.node, option.edge.terrain) >= 1) {
          score += 2.5;
        }
      }
      if (node && node.zone === "mast" && car.sensors.includes("radio")) {
        score -= 3;
      }
      if (node && node.zone === "base") {
        score -= 2;
      }
      if (score > bestScore) {
        bestScore = score;
        best = option;
      }
    }
    return best.node;
  }

  // Startet die naechste Etappe regelkonform. Rueckgabe false, wenn das Auto
  // an der Kreuzung warten muss (alle Alternativen gesperrt / nur U-Turn).
  // car.from bleibt dabei die Ankunfts-Kante — sie braucht die Regel beim
  // naechsten Versuch noch.
  function tryStartNextLeg(state, car, rng) {
    const waited = car.waiting ? state.time - num(car.waitStartedAt, state.time) : 0;
    const allowUTurn = waited >= NODE_WAIT_UTURN_DELAY && state.time >= num(car.uturnCooldownUntil, 0);
    const next = pickNextNode(state, car, rng, car.from, allowUTurn);
    if (next === null || next === undefined) {
      if (!car.waiting) {
        car.waitStartedAt = state.time;
      }
      car.waiting = true;
      car.trafficWaiting = false;
      car.trafficBlockerId = null;
      return false;
    }
    if (next === "base" && (car.status === STATUS.OUT || car.status === STATUS.RETURNING)
      && isBaseLocked(state, car)) {
      holdForBase(state, car);
      return false;
    }
    const isUTurn = next === car.from;
    car.waiting = false;
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.waitStartedAt = 0;
    car.waitLogged = false;
    if (isUTurn) {
      car.uturnCooldownUntil = state.time + UTURN_COOLDOWN;
    }
    if (car.status === STATUS.RETURNING) {
      startLeg(car, next);
      return true;
    }
    if (car.to === car.target || rng() < 0.35) {
      car.target = next;
    }
    startLeg(car, next);
    return true;
  }

  function queueProgressForBase(car) {
    const curve = edgeCurveInfo(car.from, car.to);
    return Math.min(BASE_QUEUE_PROGRESS, clamp(1 - BASE_QUEUE_DISTANCE / Math.max(1, curve.length), 0, 1));
  }

  function holdForBase(state, car) {
    const onEdge = car.to === "base" && car.from !== "base";
    if (!car.waiting) {
      car.waitStartedAt = state.time;
    }
    car.waiting = true;
    car.baseWaiting = true;
    car.baseWaitingOnEdge = onEdge;
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.sampling = false;
    car.reverseUntil = 0;
    if (onEdge) {
      car.progress = Math.min(clamp(num(car.progress, 0), 0, 1), queueProgressForBase(car));
      const point = carPointOnEdge(car, car.from, car.to, car.progress);
      car.x = point.x;
      car.z = point.z;
      car.heading = point.heading;
    }
    if (!car.waitLogged) {
      car.waitLogged = true;
      logEvent(state, "wait", `${car.name} wartet vor der gesperrten Zentrale — ein Download läuft.`);
      emit(state, {
        kind: "wait",
        carId: car.id,
        carName: car.name,
        node: car.to,
        traffic: false,
        reason: "base-locked",
        baseLocked: true,
      });
    }
  }

  function beginDownload(state, car) {
    if (isBaseLocked(state, car)) {
      holdForBase(state, car);
      return false;
    }
    const arrivedFrom = car.from;
    if (car.cargo <= 0 && car.cargoValue <= 0) {
      car.arrivedFrom = arrivedFrom;
      dumpCargo(state, car);
      return true;
    }
    car.arrivedFrom = arrivedFrom;
    car.status = STATUS.DOWNLOADING;
    car.downloadDuration = DOWNLOAD_TIME;
    car.downloadTimer = DOWNLOAD_TIME;
    car.downloadProgress = 0;
    car.serviceTimer = 0;
    car.target = "base";
    car.sampling = false;
    car.waiting = false;
    car.baseWaiting = false;
    car.baseWaitingOnEdge = false;
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.waitStartedAt = 0;
    car.waitLogged = false;
    car.reverseUntil = 0;
    car.from = "base";
    car.to = "base";
    car.progress = 0;
    const slot = baseParkingSlot(car.baseSlot);
    car.x = slot.x;
    car.z = slot.z;
    car.heading = slot.heading;
    state.downloadCarId = car.id;
    state.baseLocked = true;
    logEvent(state, "download", `${car.name} steht in der Garage — Daten-Download läuft, Zentrale gesperrt.`);
    emit(state, {
      kind: "downloadStart",
      carId: car.id,
      carName: car.name,
      duration: DOWNLOAD_TIME,
      secondsLeft: DOWNLOAD_TIME,
      progress: 0,
    });
    return true;
  }

  function arriveAtNode(state, car, rng) {
    if (car.to === "base" && (car.status === STATUS.OUT || car.status === STATUS.RETURNING)) {
      car.progress = 0;
      if (isBaseLocked(state, car)) {
        holdForBase(state, car);
      } else {
        beginDownload(state, car);
      }
      return;
    }
    if (startSamplingIfUseful(state, car)) {
      return;
    }
    car.progress = 0;
    if (!tryStartNextLeg(state, car, rng) && !car.waitLogged) {
      car.waitLogged = true;
      const nodeName = (findNode(car.to) || {}).name || car.to;
      const reason = car.trafficWaiting ? "Kreuzung besetzt" : "kein regelkonformer Weg frei (kein U-Turn)";
      logEvent(state, "wait", `${car.name} wartet an ${nodeName} — ${reason}.`);
      emit(state, { kind: "wait", carId: car.id, carName: car.name, node: car.to, traffic: car.trafficWaiting });
    }
  }

  function dumpCargo(state, car) {
    const wasDownloading = car.status === STATUS.DOWNLOADING;
    const amount = Math.round(car.cargoValue);
    const cargo = Math.round(car.cargo);
    if (amount > 0) {
      state.score += amount;
      state.totalDumped += 1;
      logEvent(state, "dump", `${car.name} hat ${cargo} Daten aus der Garage geladen — +${amount} Punkte.`);
      emit(state, { kind: "dump", carId: car.id, carName: car.name, amount, cargo });
    } else {
      logEvent(state, "dump", `${car.name} ist leer zurück an Doomsday Radio.`);
    }
    car.cargo = 0;
    car.cargoValue = 0;
    car.tripTime = 0;
    car.deadlineHit = false;
    car.damage = Math.max(0, car.damage - 30);
    if (car.from !== "base") {
      car.arrivedFrom = car.from;
    }
    car.status = STATUS.BASE;
    car.downloadTimer = 0;
    car.downloadProgress = wasDownloading ? 1 : 0;
    car.serviceTimer = state.cars.some((other) => other !== car
      && (other.status === STATUS.OUT || other.status === STATUS.RETURNING)) ? SERVICE_TIME : 0.5;
    car.target = "base";
    clearSampling(car);
    car.waiting = false;
    car.baseWaiting = false;
    car.baseWaitingOnEdge = false;
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.waitStartedAt = 0;
    car.waitLogged = false;
    car.reverseUntil = 0;
    if (state.downloadCarId === car.id) {
      state.downloadCarId = null;
      state.baseLocked = false;
    }
    syncBaseLock(state);
    if (wasDownloading) {
      logEvent(state, "download", `${car.name} ist fertig — die Zentrale ist wieder frei.`);
      emit(state, {
        kind: "downloadComplete",
        carId: car.id,
        carName: car.name,
        amount,
        cargo,
        progress: 1,
      });
    }
  }

  function departCar(state, car, rng) {
    // Bot ruestet zwei zufaellige Sensoren aus und waehlt ein Ziel.
    const shuffled = [...SENSOR_TYPES].sort(() => rng() - 0.5);
    car.sensors = shuffled.slice(0, 2).map((sensor) => sensor.id);
    const options = NODES.filter((node) => node.id !== "base");
    let best = options[0];
    let bestScore = -Infinity;
    for (const node of options) {
      let score = rng() * 2;
      for (const sensorId of car.sensors) {
        if (sensorFactor(sensorId, node.id, "road") >= 1 || nodeNear(node.id, zoneForSensor(sensorId))) {
          score += 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = node;
      }
    }
    car.target = best.id;
    car.status = STATUS.OUT;
    car.downloadTimer = 0;
    car.downloadProgress = 0;
    car.baseWaiting = false;
    car.baseWaitingOnEdge = false;
    car.tripTime = 0;
    car.deadlineHit = false;
    car.from = "base";
    car.to = "base";
    car.progress = 0;
    const firstLeg = pickNextNode(state, car, rng, car.arrivedFrom || car.from);
    if (firstLeg === null || firstLeg === undefined) {
      car.status = STATUS.BASE;
      car.target = "base";
      car.serviceTimer = 0.5;
      car.trafficBlockerId = null;
      return;
    }
    const blocker = trafficBlockerForCar(state, car, "base", firstLeg, 0);
    if (blocker) {
      car.status = STATUS.BASE;
      car.target = "base";
      car.serviceTimer = 0.35;
      car.trafficBlockerId = blocker.id;
      return;
    }
    car.damage = Math.max(0, car.damage - 20);
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.waitStartedAt = 0;
    car.reverseUntil = 0;
    startLeg(car, firstLeg);
    const start = carPointOnEdge(car, car.from, car.to, 0);
    car.x = start.x;
    car.z = start.z;
    car.heading = start.heading;
    const sensorLabels = car.sensors.map((id) => findSensor(id).label).join(" + ");
    logEvent(state, "depart", `${car.name} rückt aus (${sensorLabels}) — Ziel: ${best.name}. Daten müssen in ${TRIP_LIMIT} s zurück sein.`);
    emit(state, { kind: "depart", carId: car.id, carName: car.name, sensors: [...car.sensors], target: best.id });
  }

  function zoneForSensor(sensorId) {
    switch (sensorId) {
      case "radio":
        return "ruins";
      case "radiation":
        return "radiation";
      case "visibility":
        return "fog";
      default:
        return "gravel";
    }
  }

  function becomeReturning(state, car, reason) {
    if (car.status !== STATUS.OUT) {
      return;
    }
    car.status = STATUS.RETURNING;
    car.target = "base";
    clearSampling(car);
    logEvent(state, "return", `${car.name} kehrt zu Doomsday Radio zurück (${reason}, Ladungswert ${Math.round(car.cargoValue)}).`);
    emit(state, { kind: "return", carId: car.id, carName: car.name, reason });
  }

  function evaluateSamplingStop(state, car) {
    const weather = findWeather(state.weather.type);
    const yieldInfo = sampleYield(state, car);
    const secondsLeft = TRIP_LIMIT - car.tripTime;
    const remainingCapacity = Math.max(0, CARGO_CAP - car.cargo);
    const expectedData = Math.min(yieldInfo.rate * SAMPLE_STOP_DURATION, remainingCapacity);
    const expectedValue = expectedData * yieldInfo.valueFactor;
    const weatherPenalty = weather.damagePerSec * SAMPLE_STOP_DURATION * 4;
    const deadlinePenalty = secondsLeft < 45 ? (45 - secondsLeft) * 0.2 : 0;
    const decision = {
      shouldStop: false,
      reason: "not-worthwhile",
      rate: yieldInfo.rate,
      valueRate: yieldInfo.valueRate,
      expectedValue,
      score: expectedValue - weatherPenalty - car.damage * 0.05 - deadlinePenalty,
      duration: SAMPLE_STOP_DURATION,
      secondsLeft,
    };
    const reject = (reason) => {
      decision.reason = reason;
      return decision;
    };
    if (car.status !== STATUS.OUT) {
      return reject("returning");
    }
    if (remainingCapacity <= 0) {
      return reject("cargo-full");
    }
    if (state.time < num(car.sampleCooldownUntil, 0)) {
      return reject("cooldown");
    }
    if (secondsLeft <= RETURN_DEADLINE_SOON + SAMPLE_STOP_DURATION + 5) {
      return reject("deadline");
    }
    const traffic = state.cars.some((other) => {
      if (other === car || (other.status !== STATUS.OUT && other.status !== STATUS.RETURNING
        && other.status !== STATUS.BROKEN && other.status !== STATUS.DESTROYED)) {
        return false;
      }
      const distance = Math.hypot(car.x - other.x, car.z - other.z);
      if (distance < SAMPLE_TRAFFIC_RADIUS) {
        return true;
      }
      const approaching = (other.status === STATUS.OUT || other.status === STATUS.RETURNING)
        && !other.waiting && !other.trafficWaiting && !other.sampling
        && other.to === car.to && other.from !== other.to;
      const eta = distance / Math.max(1, CAR_SPEED * weather.speedMul);
      return approaching && eta < SAMPLE_STOP_DURATION + SAMPLE_TRAFFIC_LOOKAHEAD;
    });
    if (traffic) {
      return reject("traffic");
    }
    const laser = state.laser.active;
    if (laser && (laser.target.carId === car.id
      || Math.hypot(car.x - laser.target.x, car.z - laser.target.z) <= SAMPLE_LASER_RADIUS)) {
      return reject("laser");
    }
    if (car.damage >= RETURN_DAMAGE - 10) {
      return reject("damage");
    }
    if (car.damage + weather.damagePerSec * SAMPLE_STOP_DURATION >= RETURN_DAMAGE) {
      return reject("weather");
    }
    if (decision.rate < SAMPLE_MIN_RATE || expectedValue < SAMPLE_MIN_VALUE) {
      return reject("low-yield");
    }
    if (decision.score < SAMPLE_MIN_SCORE) {
      return reject("not-worthwhile");
    }
    decision.shouldStop = true;
    decision.reason = "worthwhile";
    return decision;
  }

  function startSamplingIfUseful(state, car) {
    const decision = evaluateSamplingStop(state, car);
    if (!decision.shouldStop) {
      return false;
    }
    const point = carPointOnEdge(car, car.from, car.to, 1);
    car.x = point.x;
    car.z = point.z;
    car.heading = point.heading;
    car.progress = 1;
    car.sampling = true;
    car.sampleElapsed = 0;
    car.sampleDuration = SAMPLE_STOP_DURATION;
    car.sampleProgress = 0;
    car.sampleCollected = 0;
    car.sampleNode = car.to;
    car.sampleRate = decision.rate;
    car.lastSampleEventAt = state.time;
    car.waiting = false;
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.waitStartedAt = 0;
    car.reverseUntil = 0;
    const nodeName = (findNode(car.to) || {}).name || car.to;
    logEvent(state, "sample", `${car.name} stoppt an ${nodeName} zum Datenladen (${decision.rate.toFixed(1)} Daten/s).`);
    emit(state, {
      kind: "sampleStart",
      carId: car.id,
      carName: car.name,
      node: car.to,
      duration: SAMPLE_STOP_DURATION,
      rate: decision.rate,
      score: decision.score,
    });
    return true;
  }

  function finishSampling(state, car, rng, reason) {
    if (!car.sampling) {
      return;
    }
    const amount = car.sampleCollected;
    const progress = car.sampleProgress;
    const node = car.sampleNode || car.to;
    const nodeName = (findNode(node) || {}).name || node;
    const completed = reason === "complete";
    clearSampling(car);
    car.sampleCooldownUntil = state.time + SAMPLE_COOLDOWN;
    car.progress = 0;
    const reasonLabel = SAMPLE_REASON_LABELS[reason] || reason;
    logEvent(state, "sample", completed
      ? `${car.name} hat ${Math.round(amount * 10) / 10} Daten an ${nodeName} geladen und fährt weiter.`
      : `${car.name} bricht den Daten-Load an ${nodeName} ab (${reasonLabel}) und fährt weiter.`);
    emit(state, {
      kind: completed ? "sampleComplete" : "sampleAbort",
      carId: car.id,
      carName: car.name,
      node,
      amount: Math.round(amount * 10) / 10,
      progress,
      reason,
    });
    if (car.status === STATUS.OUT) {
      const weather = findWeather(state.weather.type);
      const secondsLeft = TRIP_LIMIT - car.tripTime;
      if (car.cargo >= CARGO_CAP) {
        becomeReturning(state, car, "Laderaum voll");
      } else if (car.damage >= RETURN_DAMAGE) {
        becomeReturning(state, car, "Schaden zu hoch");
      } else if (secondsLeft <= RETURN_DEADLINE_SOON) {
        becomeReturning(state, car, "Deadline nähert sich");
      } else if (weather.damagePerSec > 0 && car.damage >= 40) {
        becomeReturning(state, car, `${weather.label} bei Schaden ${Math.round(car.damage)}`);
      }
    }
    arriveAtNode(state, car, rng);
  }

  function collectSampleData(state, car, dt) {
    const weather = findWeather(state.weather.type);
    const terrain = currentTerrain(car);
    const { valueFactor } = sampleYield(state, car);
    let remaining = Math.max(0, CARGO_CAP - car.cargo);
    let sampled = 0;
    for (const sensorId of car.sensors) {
      const sensor = findSensor(sensorId);
      if (!sensor || remaining <= 0) {
        continue;
      }
      const factor = sensorFactor(sensorId, car.to, terrain);
      const weatherMul = weather.yieldMul[sensorId] || 1;
      const data = Math.min(sensor.rate * factor * weatherMul * dt, remaining);
      if (data > 0) {
        car.cargo += data;
        car.cargoValue += data * valueFactor;
        remaining -= data;
        sampled += data;
      }
    }
    return sampled;
  }

  function updateSampling(state, car, dt, rng) {
    car.tripTime += dt;
    checkDeadline(state, car);
    if (!car.sampling) {
      return;
    }
    const decision = evaluateSamplingStop(state, car);
    if (!decision.shouldStop) {
      finishSampling(state, car, rng, decision.reason);
      return;
    }
    const weather = findWeather(state.weather.type);
    if (weather.damagePerSec > 0) {
      car.damage = clamp(car.damage + weather.damagePerSec * dt, 0, DAMAGE_MAX);
      if (car.damage >= DAMAGE_MAX) {
        damageCar(state, car, 0, weather.label, rng);
        return;
      }
    }
    if (car.damage >= RETURN_DAMAGE || (weather.damagePerSec > 0 && car.damage >= 40)) {
      finishSampling(state, car, rng, car.damage >= RETURN_DAMAGE ? "damage" : "weather");
      return;
    }
    const sampleDt = Math.min(dt, Math.max(0, car.sampleDuration - car.sampleElapsed));
    const sampled = collectSampleData(state, car, sampleDt);
    car.sampleCollected += sampled;
    car.sampleElapsed += sampleDt;
    car.sampleProgress = clamp(car.sampleElapsed / car.sampleDuration, 0, 1);
    car.sampleRate = decision.rate;
    if (sampled > 0 && state.time - car.lastSampleEventAt >= SAMPLE_EVENT_INTERVAL) {
      car.lastSampleEventAt = state.time;
      emit(state, { kind: "sample", carId: car.id, amount: Math.round(sampled * 10) / 10 });
    }
    if (car.sampleElapsed >= car.sampleDuration || car.cargo >= CARGO_CAP) {
      finishSampling(state, car, rng, "complete");
    }
  }

  // Deadline: Daten verfallen, wenn die Rueckkehr zu spaet kommt.
  function checkDeadline(state, car) {
    if (car.deadlineHit || car.tripTime <= TRIP_LIMIT) {
      return;
    }
    car.deadlineHit = true;
    const lost = Math.round(car.cargoValue);
    car.cargo = 0;
    car.cargoValue = 0;
    logEvent(state, "timeout", `${car.name} ist zu spät — ${lost} Datenpunkte verfallen!`);
    emit(state, { kind: "timeout", carId: car.id, carName: car.name, lost });
    if (car.status === STATUS.OUT) {
      becomeReturning(state, car, "Deadline verpasst");
    }
  }

  function tryRerouteBlockedLeg(state, car, blocker, rng) {
    const waited = state.time - num(car.trafficWaitingSince, state.time);
    const mutual = blocker && blocker.trafficBlockerId === car.id;
    const delay = mutual ? 1.5 : 2;
    if (waited < delay || (waited < 2.5 && state.time < num(car.uturnCooldownUntil, 0))) {
      return false;
    }
    car.waiting = false;
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.waitStartedAt = 0;
    car.uturnCooldownUntil = state.time + UTURN_COOLDOWN;
    if (car.progress >= 0.3) {
      car.reverseUntil = state.time + 1.2;
      logEvent(state, "reroute", `${car.name} setzt nach der Wartezeit kurz zurück, damit der Weg wieder frei wird.`);
      emit(state, { kind: "reroute", carId: car.id, carName: car.name, reason: "reverse" });
      return true;
    }
    const currentNode = car.from;
    const blockedNode = car.to;
    car.from = blockedNode;
    car.to = currentNode;
    car.progress = 0;
    if (!tryStartNextLeg(state, car, rng)) {
      return true;
    }
    logEvent(state, "reroute", `${car.name} umfährt die Blockade über ${findNode(car.to).name}.`);
    emit(state, { kind: "reroute", carId: car.id, carName: car.name, from: car.from, to: car.to });
    return true;
  }

  function updateCar(state, car, dt, rng) {
    const weather = findWeather(state.weather.type);

    if (car.status === STATUS.DESTROYED) {
      car.respawnTimer -= dt;
      if (car.respawnTimer <= 0) {
        const fresh = createCar(Number(car.id.split("-")[1]) - 1);
        fresh.serviceTimer = 1;
        Object.assign(car, fresh);
        logEvent(state, "spawn", `${car.name} ist neu gebaut und an Doomsday Radio einsatzbereit.`);
        emit(state, { kind: "spawn", carId: car.id, carName: car.name });
      }
      return;
    }

    if (car.status === STATUS.BROKEN) {
      car.repairTimer -= dt;
      if (car.repairTimer <= 0) {
        car.damage = REPAIRED_DAMAGE;
        car.status = STATUS.RETURNING;
        car.target = "base";
        car.waiting = false;
        car.trafficWaiting = false;
        car.trafficBlockerId = null;
        car.trafficWaitingSince = 0;
        car.waitStartedAt = 0;
        car.reverseUntil = 0;
        logEvent(state, "repair", `${car.name} ist repariert und kehrt mit der Ladung zurück.`);
        emit(state, { kind: "repair", carId: car.id, carName: car.name });
      }
      return;
    }

    if (car.status === STATUS.DOWNLOADING) {
      car.downloadTimer = Math.max(0, num(car.downloadTimer, 0) - dt);
      car.downloadProgress = car.downloadDuration > 0
        ? clamp(1 - car.downloadTimer / car.downloadDuration, 0, 1)
        : 1;
      if (car.downloadTimer <= 0) {
        dumpCargo(state, car);
      }
      return;
    }

    if (car.status === STATUS.BASE) {
      const slot = baseParkingSlot(car.baseSlot);
      const blend = Math.min(1, dt * 2.5);
      car.x += (slot.x - car.x) * blend;
      car.z += (slot.z - car.z) * blend;
      car.heading = slot.heading;
      car.baseWaiting = false;
      car.serviceTimer -= dt;
      if (car.serviceTimer <= 0) {
        departCar(state, car, rng);
      }
      return;
    }

    if (car.baseWaiting) {
      if (isBaseLocked(state, car)) {
        car.tripTime += dt;
        checkDeadline(state, car);
        holdForBase(state, car);
        return;
      }
      const resumeOnEdge = car.baseWaitingOnEdge;
      car.baseWaiting = false;
      car.baseWaitingOnEdge = false;
      car.waiting = false;
      car.waitLogged = false;
      car.waitStartedAt = 0;
      if (!resumeOnEdge) {
        if (tryStartNextLeg(state, car, rng)) {
          logEvent(state, "resume", `${car.name} kann nach dem Download weiterfahren.`);
          emit(state, { kind: "resume", carId: car.id, carName: car.name, reason: "base-unlocked" });
        }
        return;
      }
      logEvent(state, "resume", `${car.name} darf nach dem Download in die Zentrale fahren.`);
      emit(state, { kind: "resume", carId: car.id, carName: car.name, reason: "base-unlocked" });
    }

    if ((car.status === STATUS.OUT || car.status === STATUS.RETURNING)
      && car.from === "base" && car.to === "base" && car.progress === 0) {
      if (isBaseLocked(state, car)) {
        holdForBase(state, car);
      } else {
        beginDownload(state, car);
      }
      return;
    }

    if ((car.status === STATUS.OUT || car.status === STATUS.RETURNING)
      && car.to === "base" && isBaseLocked(state, car)) {
      car.tripTime += dt;
      checkDeadline(state, car);
      holdForBase(state, car);
      return;
    }
    if (car.sampling) {
      updateSampling(state, car, dt, rng);
      return;
    }

    // An der Kreuzung warten (kein regelkonformer Weg frei): Die Zeit
    // laeuft weiter, aber das Auto bewegt sich nicht, bis eine
    // Alternativkante wieder offen ist.
    if (car.waiting) {
      car.tripTime += dt;
      checkDeadline(state, car);
      if (tryStartNextLeg(state, car, rng)) {
        logEvent(state, "resume", `${car.name} kann weiterfahren — die Kreuzung ist wieder frei.`);
        emit(state, { kind: "resume", carId: car.id, carName: car.name });
      }
      return;
    }

    if (car.reverseUntil > 0) {
      car.tripTime += dt;
      clearSampling(car);
      const speed = CAR_SPEED * weather.speedMul * 0.65;
      const curve = edgeCurveInfo(car.from, car.to);
      const length = Math.max(1, curve.length);
      const nextProgress = car.progress - (speed * dt) / length;
      const blocker = trafficBlockerForCar(state, car, car.from, car.to, clamp(nextProgress, 0, 1));
      if (blocker) {
        if (!car.trafficWaitingSince) {
          car.trafficWaitingSince = state.time;
        }
        car.trafficWaiting = true;
        car.trafficBlockerId = blocker.id;
      } else {
        car.progress = Math.max(0, nextProgress);
        car.trafficWaiting = false;
        car.trafficBlockerId = null;
        car.trafficWaitingSince = 0;
        const point = carPointOnEdge(car, car.from, car.to, car.progress);
        car.x = point.x;
        car.z = point.z;
        car.heading = point.heading + Math.PI;
      }
      checkDeadline(state, car);
      if (car.progress <= 0) {
        const currentNode = car.from;
        const blockedNode = car.to;
        car.from = blockedNode;
        car.to = currentNode;
        car.progress = 0;
        car.reverseUntil = 0;
        car.uturnCooldownUntil = state.time + UTURN_COOLDOWN;
        if (tryStartNextLeg(state, car, rng)) {
          logEvent(state, "reroute", `${car.name} hat zurückgesetzt und nutzt jetzt eine freie Alternativroute.`);
          emit(state, { kind: "reroute", carId: car.id, carName: car.name, from: car.from, to: car.to });
        }
      } else if (state.time >= car.reverseUntil) {
        car.reverseUntil = 0;
      }
      return;
    }

    // Unterwegs (out oder returning).
    car.tripTime += dt;
    const speed = CAR_SPEED * weather.speedMul * (car.status === STATUS.RETURNING ? 1.15 : 1)
      * (hasOncomingPartner(state, car) ? ONCOMING_SLOW_MUL : 1);
    const curve = edgeCurveInfo(car.from, car.to);
    const length = Math.max(1, curve.length);
    const nextProgress = car.progress + (speed * dt) / length;
    const blocker = trafficBlockerForCar(state, car, car.from, car.to, clamp(nextProgress, 0, 1));
    if (blocker) {
      if (!car.trafficWaitingSince) {
        car.trafficWaitingSince = state.time;
      }
      car.trafficWaiting = true;
      car.trafficBlockerId = blocker.id;
      clearSampling(car);
      if (tryRerouteBlockedLeg(state, car, blocker, rng)) {
        return;
      }
      checkDeadline(state, car);
      return;
    }
    car.trafficWaiting = false;
    car.trafficBlockerId = null;
    car.trafficWaitingSince = 0;
    car.progress = nextProgress;
    car.distanceDriven += speed * dt;

    // Position und Kurs auf der kurvenförmigen, fahrzeugeigenen Spur interpolieren.
    if (findNode(car.from) && findNode(car.to)) {
      const point = carPointOnEdge(car, car.from, car.to, clamp(car.progress, 0, 1));
      car.x = point.x;
      car.z = point.z;
      car.heading = point.heading;
    }

    // Wetter-Schaden.
    if (weather.damagePerSec > 0) {
      car.damage = clamp(car.damage + weather.damagePerSec * dt, 0, DAMAGE_MAX);
      if (car.damage >= DAMAGE_MAX) {
        damageCar(state, car, 0, weather.label, rng);
        return;
      }
    }

    // Deadline: Daten verfallen, wenn die Rueckkehr zu spaet kommt.
    checkDeadline(state, car);

    // Ankunft am Knotenumkehrpunkt.
    if (car.progress >= 1) {
      arriveAtNode(state, car, rng);
      if (car.sampling || car.status === STATUS.BASE || car.status === STATUS.DOWNLOADING
        || car.status === STATUS.BROKEN || car.status === STATUS.DESTROYED || car.baseWaiting) {
        return;
      }
    }

    // Rueckkehr-Trigger des Bots.
    if (car.status === STATUS.OUT) {
      const secondsLeft = TRIP_LIMIT - car.tripTime;
      if (car.cargo >= CARGO_CAP) {
        becomeReturning(state, car, "Laderaum voll");
      } else if (car.damage >= RETURN_DAMAGE) {
        becomeReturning(state, car, "Schaden zu hoch");
      } else if (secondsLeft <= RETURN_DEADLINE_SOON) {
        becomeReturning(state, car, "Deadline nähert sich");
      } else if (weather.damagePerSec > 0 && car.damage >= 40) {
        becomeReturning(state, car, `${weather.label} bei Schaden ${Math.round(car.damage)}`);
      }
    }
  }

  // --- Oeffentliche API ---------------------------------------------------

  // Echtzeit-Update. deltaSeconds nach oben deckeln (Tab war inaktiv).
  // Rueckgabe: Ereignisse seit dem letzten Aufruf.
  function update(state, deltaSeconds, rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const dt = clamp(num(deltaSeconds, 0), 0, 0.5);
    if (dt <= 0) {
      return [];
    }
    syncBaseLock(state);
    state.time += dt;

    // Wetter fortschreiben.
    if (state.time >= state.weather.endsAt) {
      rollWeather(state, random);
    }

    // Drohnen kreisen — das Wetter beeinflusst das Bahn-Tempo.
    const orbitWeather = findWeather(state.weather.type);
    for (const sat of state.satellites) {
      sat.angle += sat.speed * orbitWeather.satSpeedMul * dt;
    }
    updateLaser(state, random);
    updateClosures(state, random);

    const waitDuration = (car) => {
      if (!car.waiting && !car.trafficWaiting) {
        return 0;
      }
      const since = car.waiting ? num(car.waitStartedAt, state.time) : num(car.trafficWaitingSince, state.time);
      return Math.max(0, state.time - since);
    };
    const orderedCars = [...state.cars].sort((a, b) => waitDuration(b) - waitDuration(a) || a.id.localeCompare(b.id));
    for (const car of orderedCars) {
      updateCar(state, car, dt, random);
    }

    // Gegenverkehr einmalig pro Begegnung melden.
    const encounter = findOncomingEncounter(state);
    const encounterKey = encounter ? `${encounter.key}:${encounter.carIds.join("+")}` : null;
    if (encounterKey && encounterKey !== state.lastEncounterKey) {
      logEvent(state, "encounter", `${encounter.carNames.join(" und ")} kommen sich entgegen — Drohne zielt auf den Treffpunkt, beide werden langsamer!`);
      emit(state, { kind: "encounter", x: encounter.x, z: encounter.z, carIds: encounter.carIds });
    }
    state.lastEncounterKey = encounterKey;

    const events = state.pendingEvents;
    state.pendingEvents = [];
    return events;
  }

  // Spieler-Eingriff: Auto zurueckfunken.
  function recallCar(state, carId) {
    const car = findCar(state, carId);
    if (!car) {
      return { ok: false, reason: "Unbekanntes Auto." };
    }
    if (car.status !== STATUS.OUT) {
      return { ok: false, reason: `${car.name} ist nicht draußen — Rückruf nicht möglich.` };
    }
    becomeReturning(state, car, "per Funk zurückgerufen");
    return { ok: true };
  }

  // Cross-App: Renn-Siegesrausch repariert Schaden an der ganzen Flotte.
  function applyBoost(state, amount) {
    const repair = Math.max(0, num(amount, 0));
    for (const car of state.cars) {
      if (car.status === STATUS.OUT || car.status === STATUS.RETURNING || car.status === STATUS.BROKEN) {
        car.damage = clamp(car.damage - repair, 0, DAMAGE_MAX);
      }
    }
    logEvent(state, "boost", `Siegesrausch: -${repair} Schaden an der ganzen Flotte.`);
    emit(state, { kind: "boost", amount: repair });
  }

  function getSnapshot(state) {
    const weather = findWeather(state.weather.type);
    const activeDownload = getDownloadingCar(state);
    const baseLocked = Boolean(activeDownload || state.baseLocked);
    const downloadCarId = activeDownload ? activeDownload.id : (state.downloadCarId || null);
    const downloadProgress = activeDownload && activeDownload.downloadDuration > 0
      ? clamp(1 - activeDownload.downloadTimer / activeDownload.downloadDuration, 0, 1)
      : 0;
    return {
      time: Math.round(state.time * 10) / 10,
      score: state.score,
      totalDumped: state.totalDumped,
      baseLocked,
      baseLock: baseLocked,
      downloadCarId,
      downloadProgress,
      downloadSecondsLeft: activeDownload ? Math.max(0, Math.ceil(activeDownload.downloadTimer)) : 0,
      garageCapacity: GARAGE_CAPACITY,
      garageOccupied: state.cars.filter((car) => car.status === STATUS.BASE || car.status === STATUS.DOWNLOADING).length,
      download: activeDownload ? {
        carId: activeDownload.id,
        progress: downloadProgress,
        secondsLeft: Math.max(0, Math.ceil(activeDownload.downloadTimer)),
        duration: activeDownload.downloadDuration,
      } : null,
      weather: {
        type: weather.id,
        label: weather.label,
        secondsLeft: Math.max(0, Math.ceil(state.weather.endsAt - state.time)),
        damagePerSec: weather.damagePerSec,
        speedMul: weather.speedMul,
        satSpeedMul: weather.satSpeedMul,
        laserScatterMul: weather.laserScatterMul,
      },
      satellites: state.satellites.map((sat) => ({
        id: sat.id,
        angle: sat.angle,
        speed: sat.speed,
        radius: sat.radius || 46,
        height: sat.height || 30,
        tilt: typeof sat.tilt === "number" ? sat.tilt : 0,
      })),
      laser: state.laser.active
        ? {
            phase: state.laser.active.phase,
            x: state.laser.active.target.x,
            z: state.laser.active.target.z,
            carId: state.laser.active.target.carId,
            secondsLeft: Math.max(0, state.laser.active.endsAt - state.time),
            satIndex: state.laser.active.satIndex,
            encounter: Boolean(state.laser.active.target.encounter),
          }
        : { phase: "idle", secondsLeft: Math.max(0, state.laser.nextAt - state.time) },
      nodes: NODES.map((node) => ({ ...node })),
      edges: EDGES.map((edge) => ({ ...edge })),
      obstacles: OBSTACLES.map((obstacle) => ({ ...obstacle })),
      closures: Object.keys(state.closures || {}).map((key) => {
        const parts = key.split("|");
        return {
          key,
          a: parts[0],
          b: parts[1],
          secondsLeft: Math.max(0, Math.ceil((state.closures[key] || 0) - state.time)),
        };
      }),
      oncoming: (() => {
        const encounter = findOncomingEncounter(state);
        return encounter ? { x: encounter.x, z: encounter.z, carIds: encounter.carIds } : null;
      })(),
      events: state.events.map((event) => ({ ...event })),
      cars: state.cars.map((car) => ({
        id: car.id,
        name: car.name,
        color: car.color,
        status: car.status,
        x: Math.round(car.x * 100) / 100,
        z: Math.round(car.z * 100) / 100,
        heading: car.heading,
        node: car.to,
        nodeName: (findNode(car.to) || {}).name || car.to,
        target: car.target,
        targetName: (findNode(car.target) || {}).name || car.target,
        sensors: [...car.sensors],
        sensorLabels: car.sensors.map((id) => (findSensor(id) || {}).label || id),
        cargo: Math.round(car.cargo * 10) / 10,
        cargoValue: Math.round(car.cargoValue),
        cargoCap: CARGO_CAP,
        damage: Math.round(car.damage * 10) / 10,
        tripTime: Math.round(car.tripTime * 10) / 10,
        tripLimit: TRIP_LIMIT,
        secondsLeft: Math.max(0, Math.ceil(TRIP_LIMIT - car.tripTime)),
        hopsToBase: hopsToBase(car.to),
        sampling: Boolean(car.sampling),
        downloading: car.status === STATUS.DOWNLOADING,
        downloadProgress: car.status === STATUS.DOWNLOADING && car.downloadDuration > 0
          ? clamp(1 - car.downloadTimer / car.downloadDuration, 0, 1)
          : 0,
        downloadSecondsLeft: car.status === STATUS.DOWNLOADING ? Math.max(0, Math.ceil(car.downloadTimer)) : 0,
        downloadDuration: car.status === STATUS.DOWNLOADING ? car.downloadDuration : 0,
        baseLocked: isBaseLocked(state, car),
        baseWaiting: Boolean(car.baseWaiting),
        sampleProgress: clamp(num(car.sampleProgress, 0), 0, 1),
        sampleSecondsLeft: car.sampling ? Math.max(0, Math.ceil(car.sampleDuration - car.sampleElapsed)) : 0,
        sampleDuration: car.sampling ? car.sampleDuration : 0,
        sampleRate: car.sampling ? Math.round(num(car.sampleRate, 0) * 10) / 10 : 0,
        sampleNode: car.sampling ? car.sampleNode : null,
        waiting: Boolean((car.status === STATUS.OUT || car.status === STATUS.RETURNING) && (car.waiting || car.trafficWaiting)),
        trafficWaiting: Boolean((car.status === STATUS.OUT || car.status === STATUS.RETURNING) && car.trafficWaiting),
        trafficBlockerId: car.trafficBlockerId || null,
        repairProgress: car.status === STATUS.BROKEN && car.repairDuration > 0
          ? clamp(1 - car.repairTimer / car.repairDuration, 0, 1)
          : 0,
        repairSecondsLeft: car.status === STATUS.BROKEN ? Math.max(0, Math.ceil(car.repairTimer)) : 0,
        repairDuration: car.status === STATUS.BROKEN ? car.repairDuration : 0,
        respawnProgress: car.status === STATUS.DESTROYED ? clamp(1 - car.respawnTimer / RESPAWN_TIME, 0, 1) : 0,
        serviceTimer: Math.max(0, Math.ceil(car.serviceTimer)),
      })),
    };
  }

  // Persistenz: Punkte und Lieferungen ueberleben Reloads; die Autos
  // starten nach dem Laden frisch an der Basis (Echtzeit-Positionen
  // werden bewusst nicht eingefroren).
  function serializeState(state) {
    return {
      score: state.score,
      totalDumped: state.totalDumped,
      savedAt: Math.round(state.time),
    };
  }

  function restoreState(state, raw) {
    if (!raw || typeof raw !== "object") {
      return;
    }
    state.score = Math.max(0, Math.floor(num(raw.score, 0)));
    state.totalDumped = Math.max(0, Math.floor(num(raw.totalDumped, 0)));
  }

  return {
    STATUS,
    SENSOR_TYPES,
    WEATHER_TYPES,
    NODES,
    EDGES,
    CAR_NAMES,
    CAR_COLORS,
    CAR_SPEED,
    TRIP_LIMIT,
    CARGO_CAP,
    DAMAGE_MAX,
    RETURN_DAMAGE,
    SERVICE_TIME,
    DOWNLOAD_TIME,
    DOWNLOAD_DURATION,
    BASE_QUEUE_PROGRESS,
    BASE_QUEUE_DISTANCE,
    GARAGE_CAPACITY,
    BASE_RADIUS,
    SAMPLE_STOP_DURATION,
    SAMPLE_COOLDOWN,
    SAMPLE_MIN_RATE,
    SAMPLE_MIN_VALUE,
    SAMPLE_MIN_SCORE,
    SAMPLE_TRAFFIC_RADIUS,
    SAMPLE_TRAFFIC_LOOKAHEAD,
    SAMPLE_LASER_RADIUS,
    REPAIR_TIME,
    REPAIR_MIN_SECONDS,
    REPAIR_MAX_SECONDS,
    RESPAWN_TIME,
    NODE_WAIT_UTURN_DELAY,
    UTURN_COOLDOWN,
    LASER_RADIUS,
    LASER_WARNING,
    LASER_FIRING,
    DEPTH_VALUE_PER_HOP,
    findNode,
    findSensor,
    findWeather,
    findCar,
    findEdge,
    edgeKey,
    edgeCurveInfo,
    pointOnEdge,
    carPointOnEdge,
    distanceToRoad,
    findTrafficBlocker,
    groundHeight,
    OBSTACLES,
    ROAD_HALF_WORLD,
    CAR_SLOT_OFFSET,
    NODE_QUEUE_SPACING,
    CAR_FOLLOW_DISTANCE,
    CAR_COLLISION_DISTANCE,
    JUNCTION_CLEARANCE,
    isEdgeClosed,
    isEdgeUnavailable,
    neighbors,
    shortestPath,
    pickNextNode,
    tryStartNextLeg,
    findOncomingEncounter,
    hasOncomingPartner,
    ONCOMING_SLOW_MUL,
    hopsToBase,
    euclid,
    sensorFactor,
    sampleYield,
    evaluateSamplingStop,
    startSamplingIfUseful,
    createState,
    createCar,
    baseParkingSlot,
    queueProgressForBase,
    getDownloadingCar,
    isBaseLocked,
    beginDownload,
    dumpCargo,
    update,
    recallCar,
    applyBoost,
    getSnapshot,
    serializeState,
    restoreState,
    repairDurationForRng,
  };
});
