const test = require("node:test");
const assert = require("node:assert/strict");
const Astronomy = require("astronomy-engine");
const AstroData = require("../astro.js");
const Symbolic = require("../symbolic-astro.js");
const Dynamics = require("../astro-dynamics.js");

const START = new Date("2024-03-15T00:00:00Z");
const HOUR_MS = 3600000;
const DAY_MS = 86400000;

function assertClose(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected} (Toleranz ${tolerance})`);
}

function normalizeLongitude(value) {
  return ((value % 360) + 360) % 360;
}

function longitudeOffset(value) {
  let offset = value;
  while (offset <= -180) offset += 360;
  while (offset > 180) offset -= 360;
  return offset;
}

// Unabhängige Engine-Endpunkte (nicht über astro-dynamics.js)
function engineLongitude(body, date) {
  const vector = Astronomy.GeoVector(body, Astronomy.MakeTime(date), true);
  return normalizeLongitude(Astronomy.Ecliptic(vector).elon);
}

function engineDeclination(body, date, observer) {
  return Astronomy.Equator(body, Astronomy.MakeTime(date), observer, false, true).dec;
}

function engineVelocity(body, date, hours = 3) {
  const halfMs = hours * HOUR_MS;
  const before = engineLongitude(body, new Date(date.getTime() - halfMs));
  const after = engineLongitude(body, new Date(date.getTime() + halfMs));
  return longitudeOffset(after - before) / (2 * hours / 24);
}

function makeSnapshot(date, bodies = AstroData.BODIES) {
  const observer = AstroData.createObserver();
  return {
    time: date,
    observer: {
      latitude: observer.latitude,
      longitude: observer.longitude,
      height: observer.height,
    },
    positions: bodies.map((body) => AstroData.getBodyPosition(body, date, observer)),
  };
}

function findPair(model, body1, body2) {
  return model.pairs.find((pair) => (
    (pair.body1 === body1 && pair.body2 === body2)
    || (pair.body1 === body2 && pair.body2 === body1)
  ));
}

const SNAPSHOT = makeSnapshot(START);
const SNAPSHOT_SUN_MOON = makeSnapshot(START, ["Sun", "Moon"]);
const OBSERVER = AstroData.createObserver();

// Kalender-Eingaben aus echten Engine-Quellen
const CAL_SNAPSHOT = makeSnapshot(START, ["Sun", "Moon", "Mercury"]);
CAL_SNAPSHOT.lunarEclipse = AstroData.getLunarEclipse(START);
CAL_SNAPSHOT.globalSolarEclipse = AstroData.getGlobalSolarEclipse(START);
CAL_SNAPSHOT.localSolarEclipse = AstroData.getLocalSolarEclipse(START, OBSERVER);
const CAL_ASPECT_EVENTS = Dynamics.findNextAspectEvents(CAL_SNAPSHOT, {
  bodies: ["Sun", "Moon"],
  horizonDays: 40,
  aspects: [0, 180],
  maxPerPair: 2,
});
const CAL_INGRESS_EVENTS = Dynamics.findNextIngressEvents(CAL_SNAPSHOT, {
  bodies: ["Moon", "Sun"],
  horizonDays: 40,
});
const CAL_RETRO_MODEL = Dynamics.getRetrogradeModel(CAL_SNAPSHOT, {
  bodies: ["Mercury"],
  horizonDays: 30,
});
const CAL_MOON_INGRESS = CAL_INGRESS_EVENTS.find((event) => event.body === "Moon");
const CAL_INPUT = {
  snapshot: CAL_SNAPSHOT,
  symbolicModel: {
    moon: {
      voidOfCourse: {
        ingress: {
          time: CAL_MOON_INGRESS.time,
          targetLongitude: CAL_MOON_INGRESS.targetLongitude,
          signIndex: CAL_MOON_INGRESS.signIndex,
          sign: CAL_MOON_INGRESS.sign,
        },
      },
    },
  },
  retrogradeModel: CAL_RETRO_MODEL,
  houseModel: {
    houseTransits: [{ time: CAL_MOON_INGRESS.time, body: "Moon", house: 10, detail: "MC-Transit" }],
  },
  aspectEvents: CAL_ASPECT_EVENTS,
  ingressEvents: CAL_INGRESS_EVENTS,
};

test("UMD-API stellt alle oeffentlichen Funktionen bereit", () => {
  for (const name of [
    "getLongitudeVelocity",
    "getRetrogradeModel",
    "getDeclinationAspects",
    "findNextAspectEvents",
    "findNextIngressEvents",
    "createTransitCalendar",
  ]) {
    assert.equal(typeof Dynamics[name], "function", `${name} fehlt`);
  }
  assert.equal(globalThis.AstroDynamics, Dynamics, "UMD-Root root.AstroDynamics");
  assert.equal(typeof Dynamics.normalizeLongitude, "function");
  assert.equal(typeof Dynamics.longitudeOffset, "function");
  assert.equal(Dynamics.DEFAULTS.stationOrb, 0.05);
  assert.match(Dynamics.INTERPRETATION_NOTE, /symbolische Konfiguration/);
});

test("LongitudeVelocity entspricht unabhaengig berechneten Endpunkten", () => {
  const expectedMoon = engineVelocity("Moon", START, 3);
  assertClose(Dynamics.getLongitudeVelocity("Moon", START, { hours: 3 }), expectedMoon, 1e-12, "Mond mit hours=3");
  const expectedMoon6 = engineVelocity("Moon", START, 6);
  assertClose(Dynamics.getLongitudeVelocity("Moon", START, { hours: 6 }), expectedMoon6, 1e-12, "Mond mit hours=6");
  assertClose(
    Dynamics.getLongitudeVelocity("Sun", START),
    Dynamics.getLongitudeVelocity("Sun", START, { hours: 3 }),
    1e-15,
    "Default hours=3",
  );

  const sunVelocity = Dynamics.getLongitudeVelocity("Sun", START);
  assert.ok(sunVelocity > 0.9 && sunVelocity < 1.1, `Sonne plausibel: ${sunVelocity}`);
  const moonVelocity = Dynamics.getLongitudeVelocity("Moon", START);
  assert.ok(moonVelocity > 11 && moonVelocity < 15, `Mond plausibel: ${moonVelocity}`);
  assert.ok(Dynamics.getLongitudeVelocity("Mercury", new Date("2024-04-10T00:00:00Z")) < 0, "Merkur retrograd");

  assert.throws(() => Dynamics.getLongitudeVelocity("Moon", "kein Datum"), TypeError);
  assert.throws(() => Dynamics.getLongitudeVelocity("Moon", START, { hours: 0 }), TypeError);
  assert.throws(() => Dynamics.getLongitudeVelocity("", START), TypeError);
});

test("Retrograde-Phasen folgen der konfigurierbaren stationOrb-Schwelle", () => {
  const sunSnapshot = makeSnapshot(START, ["Sun"]);
  const direct = Dynamics.getRetrogradeModel(sunSnapshot, { bodies: ["Sun"], includeStations: false });
  assert.equal(direct.bodies[0].phase, "direct");
  assert.ok(direct.bodies[0].velocity > 0.05);
  assert.equal(direct.bodies[0].nextStation, null, "includeStations=false");

  const wide = Dynamics.getRetrogradeModel(sunSnapshot, { bodies: ["Sun"], includeStations: false, stationOrb: 2 });
  assert.equal(wide.bodies[0].phase, "stationary", "Betrag <= stationOrb");
  assert.equal(wide.config.stationOrb, 2);

  const velocity = Dynamics.getLongitudeVelocity("Sun", START);
  const exactBoundary = Dynamics.getRetrogradeModel(sunSnapshot, {
    bodies: ["Sun"],
    includeStations: false,
    stationOrb: Math.abs(velocity),
  });
  assert.equal(exactBoundary.bodies[0].phase, "stationary", "Grenze zaehlt als stationary (<=)");
  const belowBoundary = Dynamics.getRetrogradeModel(sunSnapshot, {
    bodies: ["Sun"],
    includeStations: false,
    stationOrb: Math.abs(velocity) - 1e-9,
  });
  assert.equal(belowBoundary.bodies[0].phase, "direct");

  const retroSnapshot = makeSnapshot(new Date("2024-04-10T00:00:00Z"), ["Mercury"]);
  const retro = Dynamics.getRetrogradeModel(retroSnapshot, { bodies: ["Mercury"], includeStations: false });
  assert.equal(retro.bodies[0].phase, "retrograde");
  assert.ok(retro.bodies[0].velocity < -0.05);
  const retroVelocity = Dynamics.getLongitudeVelocity("Mercury", new Date("2024-04-10T00:00:00Z"));
  const retroBoundary = Dynamics.getRetrogradeModel(retroSnapshot, {
    bodies: ["Mercury"],
    includeStations: false,
    stationOrb: Math.abs(retroVelocity),
  });
  assert.equal(retroBoundary.bodies[0].phase, "stationary");
  const retroBelow = Dynamics.getRetrogradeModel(retroSnapshot, {
    bodies: ["Mercury"],
    includeStations: false,
    stationOrb: Math.abs(retroVelocity) - 1e-9,
  });
  assert.equal(retroBelow.bodies[0].phase, "retrograde");

  const position = retroSnapshot.positions[0];
  assertClose(retro.bodies[0].longitude, normalizeLongitude(position.geo.longitude), 1e-9, "Länge aus Snapshot");
  assert.equal(retro.config.interpretation, "symbolic");
  assert.throws(() => Dynamics.getRetrogradeModel({}), TypeError);
});

test("Echte Merkur-Station mit Nullgeschwindigkeit und Phasenwechsel", () => {
  const snapshot = makeSnapshot(START, ["Mercury"]);
  const model = Dynamics.getRetrogradeModel(snapshot, { bodies: ["Mercury"], horizonDays: 30 });
  const entry = model.bodies[0];
  assert.equal(entry.phase, "direct");
  const station = entry.nextStation;
  assert.ok(station, "Station innerhalb 30 Tagen erwartet");
  assert.ok(station.time instanceof Date);
  assert.ok(station.time.getTime() > START.getTime(), "Station liegt in der Zukunft");
  assert.ok(station.time.getTime() <= START.getTime() + 30 * DAY_MS, "Station innerhalb Horizont");
  assert.ok(station.time >= new Date("2024-04-01T00:00:00Z") && station.time <= new Date("2024-04-03T00:00:00Z"),
    `Engine-Referenzfenster: ${station.time.toISOString()}`);

  const velocityAtStation = Dynamics.getLongitudeVelocity("Mercury", station.time);
  assert.ok(Math.abs(velocityAtStation) < 0.001, `Nullgeschwindigkeit: ${velocityAtStation}`);
  assert.ok(station.velocityBefore > 0, `v vorher positiv: ${station.velocityBefore}`);
  assert.ok(station.velocityAfter < 0, `v nachher negativ: ${station.velocityAfter}`);
  assert.equal(station.fromPhase, "direct");
  assert.equal(station.toPhase, "retrograde");
  assert.equal(station.source, "engine");

  // Unabhängige Verifikation mit frischen Engine-Endpunkten
  const before = engineVelocity("Mercury", new Date(station.time.getTime() - 12 * HOUR_MS));
  const after = engineVelocity("Mercury", new Date(station.time.getTime() + 12 * HOUR_MS));
  assert.ok(before > 0 && after < 0, `Unabhaengiger Vorzeichenwechsel: ${before} / ${after}`);
  assertClose(
    longitudeOffset(engineLongitude("Mercury", station.time) - station.longitude),
    0,
    1e-6,
    "Stationslaenge entspricht frischer Engine-Position",
  );

  const shortHorizon = Dynamics.getRetrogradeModel(snapshot, { bodies: ["Mercury"], horizonDays: 5 });
  assert.equal(shortHorizon.bodies[0].nextStation, null, "Kein Station im kurzen Horizont");
  const noStations = Dynamics.getRetrogradeModel(snapshot, { bodies: ["Mercury"], horizonDays: 30, includeStations: false });
  assert.equal(noStations.bodies[0].nextStation, null);
});

test("Deklinationsaspekte: synthetische Parallel/Contra-Parallel-Grenzfaelle", () => {
  const syntheticPosition = (body, dec) => ({ body, geo: { longitude: 0 }, equatorialJ2000: { dec } });
  const synthetic = {
    time: START,
    observer: { latitude: 51.163361, longitude: 10.447683, height: 203 },
    positions: [
      syntheticPosition("Sun", 10),
      syntheticPosition("Moon", 10),
      syntheticPosition("Mars", -10),
      syntheticPosition("Venus", 9.5),
      syntheticPosition("Mercury", 9),
      syntheticPosition("Jupiter", 8.9),
      syntheticPosition("Saturn", -9.5),
      syntheticPosition("Uranus", 0.4),
      syntheticPosition("Neptune", -0.4),
    ],
  };
  const model = Dynamics.getDeclinationAspects(synthetic, { orb: 1, includeTrend: false });
  assert.equal(model.config.orb, 1);
  assert.equal(model.config.interpretation, "symbolic");

  const parallel = findPair(model, "Sun", "Moon");
  assert.equal(parallel.dec1, 10);
  assert.equal(parallel.dec2, 10);
  assert.equal(parallel.difference, 0);
  assert.equal(parallel.sum, 20);
  assert.equal(parallel.parallelOrb, 0);
  assert.equal(parallel.contraParallelOrb, 20);
  assert.equal(parallel.aspect, "Parallel");
  assert.equal(parallel.orb, 0);
  assert.equal(parallel.active, true);
  assert.equal(parallel.applying, null, "includeTrend=false");

  const contra = findPair(model, "Sun", "Mars");
  assert.equal(contra.difference, 20);
  assert.equal(contra.sum, 0);
  assert.equal(contra.contraParallelOrb, 0);
  assert.equal(contra.aspect, "Contra-Parallel");
  assert.equal(contra.active, true);

  const halfOrb = findPair(model, "Sun", "Venus");
  assert.equal(halfOrb.parallelOrb, 0.5);
  assert.equal(halfOrb.aspect, "Parallel");
  assert.equal(halfOrb.active, true);

  const exactBoundary = findPair(model, "Sun", "Mercury");
  assert.equal(exactBoundary.parallelOrb, 1);
  assert.equal(exactBoundary.active, true, "Orb-Grenze zaehlt als aktiv (<=)");
  assert.equal(exactBoundary.aspect, "Parallel");

  const outside = findPair(model, "Sun", "Jupiter");
  assertClose(outside.parallelOrb, 1.1, 1e-12, "ausserhalb");
  assert.equal(outside.aspect, null);
  assert.equal(outside.active, false);
  assertClose(outside.orb, 1.1, 1e-12, "orb bleibt ausweisbar");

  const contraOnly = findPair(model, "Sun", "Saturn");
  assertClose(contraOnly.contraParallelOrb, 0.5, 1e-12, "Summe 0.5");
  assert.equal(contraOnly.aspect, "Contra-Parallel");
  assert.equal(contraOnly.active, true);

  const bothInside = findPair(model, "Uranus", "Neptune");
  assertClose(bothInside.parallelOrb, 0.8, 1e-12, "Differenz 0.8");
  assertClose(bothInside.contraParallelOrb, 0, 1e-12, "Summe 0");
  assert.equal(bothInside.aspect, "Contra-Parallel", "Beide im Orb: kleinerer gewinnt");
  assert.equal(bothInside.orb, 0);

  const expectedActive = model.pairs.filter((pair) => pair.active);
  assert.equal(model.active.length, expectedActive.length);
  assert.ok(model.active.every((pair) => pair.active));
  for (let index = 1; index < model.active.length; index += 1) {
    assert.ok(model.active[index - 1].orb <= model.active[index].orb, "active nach Orb sortiert");
  }

  const filtered = Dynamics.getDeclinationAspects(synthetic, { bodies: ["Sun", "Moon"], includeTrend: false });
  assert.equal(filtered.pairs.length, 1);
  assert.throws(() => Dynamics.getDeclinationAspects({}), TypeError);
});

test("Deklinationsaspekte: echte Snapshot-Deklinationen und +1h-Richtung", () => {
  const trendDate = new Date(START.getTime() + HOUR_MS);
  const model = Dynamics.getDeclinationAspects(SNAPSHOT, { orb: 30, includeTrend: true });
  assert.equal(model.pairs.length, 45);
  assert.equal(model.config.trendHours, 1);

  for (const pair of model.pairs) {
    const dec1 = engineDeclination(pair.body1, START, OBSERVER);
    const dec2 = engineDeclination(pair.body2, START, OBSERVER);
    assertClose(pair.dec1, dec1, 1e-9, `${pair.body1} dec`);
    assertClose(pair.dec2, dec2, 1e-9, `${pair.body2} dec`);
    assertClose(pair.difference, dec1 - dec2, 1e-9, "difference");
    assertClose(pair.sum, dec1 + dec2, 1e-9, "sum");
    assertClose(pair.parallelOrb, Math.abs(dec1 - dec2), 1e-9, "parallelOrb");
    assertClose(pair.contraParallelOrb, Math.abs(dec1 + dec2), 1e-9, "contraParallelOrb");
    assertClose(pair.orb, Math.min(pair.parallelOrb, pair.contraParallelOrb), 1e-12, "orb");
    assert.equal(pair.active, pair.orb <= 30, "active nach konfiguriertem Orb");
    if (!pair.active) {
      assert.equal(pair.aspect, null);
      continue;
    }
    const expectedAspect = pair.parallelOrb <= pair.contraParallelOrb ? "Parallel" : "Contra-Parallel";
    assert.equal(pair.aspect, expectedAspect, "Aspekt aus kleinerem Orb");

    const next1 = engineDeclination(pair.body1, trendDate, OBSERVER);
    const next2 = engineDeclination(pair.body2, trendDate, OBSERVER);
    const expectedNextOrb = pair.aspect === "Parallel" ? Math.abs(next1 - next2) : Math.abs(next1 + next2);
    const currentOrb = pair.aspect === "Parallel" ? pair.parallelOrb : pair.contraParallelOrb;
    assertClose(pair.nextOrb, expectedNextOrb, 1e-9, "nextOrb aus +1h");
    assert.equal(pair.applying, expectedNextOrb < currentOrb, "applying aus echter +1h-Deklination");
  }

  assert.ok(model.pairs.some((pair) => pair.applying === true), "mindestens ein annuernder Aspekt");
  assert.ok(model.pairs.some((pair) => pair.applying === false), "mindestens ein entfernender Aspekt");

  const noTrend = Dynamics.getDeclinationAspects(SNAPSHOT, { orb: 30, includeTrend: false });
  assert.ok(noTrend.pairs.every((pair) => pair.applying === null && pair.nextOrb === null));

  const defaultOrb = Dynamics.getDeclinationAspects(SNAPSHOT);
  assert.equal(defaultOrb.config.orb, 1);
  assert.ok(defaultOrb.active.every((pair) => pair.orb <= 1));
});

test("Aspect-Events sind echte Engine-Treffer mit frischer Position am Ziel", () => {
  const events = Dynamics.findNextAspectEvents(SNAPSHOT_SUN_MOON, {
    bodies: ["Sun", "Moon"],
    horizonDays: 40,
    stepHours: 12,
    aspects: [0, 180],
    maxPerPair: 3,
  });
  assert.equal(events.length, 3);
  const ids = new Set(events.map((event) => event.id));
  assert.equal(ids.size, events.length, "eindeutige ids");

  for (const event of events) {
    assert.equal(event.type, "aspect");
    assert.equal(event.source, "engine");
    assert.deepEqual(event.bodies, ["Sun", "Moon"]);
    assert.ok(event.time.getTime() > START.getTime());
    assert.ok(event.time.getTime() <= START.getTime() + 40 * DAY_MS);
    assert.ok(event.aspectTarget === 0 || event.aspectTarget === 180);
    const relative = engineLongitude(event.body1, event.time) - engineLongitude(event.body2, event.time);
    assertClose(longitudeOffset(relative - event.targetLongitude), 0, 1e-3, "frische relative Laenge am Ziel");
    assert.ok(event.orb < 1e-3, `Orb am Event: ${event.orb}`);
    assert.equal(typeof event.title, "string");
    assert.equal(typeof event.detail, "string");
  }
  for (let index = 1; index < events.length; index += 1) {
    assert.ok(events[index - 1].time <= events[index].time, "nach Zeit sortiert");
  }

  const conjunction = events.find((event) => event.aspectTarget === 0);
  const opposition = events.find((event) => event.aspectTarget === 180 && event.time < conjunction.time);
  assert.equal(conjunction.aspect, "Konjunktion");
  assert.equal(opposition.aspect, "Opposition");
  const expectedNewMoon = Astronomy.SearchMoonPhase(0, Astronomy.MakeTime(START), 40);
  const expectedFullMoon = Astronomy.SearchMoonPhase(180, Astronomy.MakeTime(START), 40);
  assertClose(conjunction.time.getTime(), expectedNewMoon.date.getTime(), 120000, "Konjunktion vs SearchMoonPhase(0)");
  assertClose(opposition.time.getTime(), expectedFullMoon.date.getTime(), 120000, "Opposition vs SearchMoonPhase(180)");

  const squares = Dynamics.findNextAspectEvents(SNAPSHOT_SUN_MOON, {
    bodies: ["Sun", "Moon"],
    horizonDays: 40,
    aspects: [90],
    maxPerPair: 5,
  });
  assert.ok(squares.length >= 1);
  for (const event of squares) {
    assert.equal(event.aspectTarget, 90);
    const relative = engineLongitude(event.body1, event.time) - engineLongitude(event.body2, event.time);
    assertClose(longitudeOffset(relative - event.targetLongitude), 0, 1e-3, "Quadrat-Ziel (90/270)");
  }

  const onePerPair = Dynamics.findNextAspectEvents(SNAPSHOT_SUN_MOON, {
    bodies: ["Sun", "Moon"],
    horizonDays: 40,
    aspects: [0, 60, 90, 120, 180],
    maxPerPair: 1,
  });
  assert.equal(onePerPair.length, 1, "maxPerPair=1");
  const threePerPair = Dynamics.findNextAspectEvents(SNAPSHOT_SUN_MOON, {
    bodies: ["Sun", "Moon"],
    horizonDays: 40,
    aspects: [0, 60, 90, 120, 180],
    maxPerPair: 3,
  });
  assert.equal(threePerPair.length, 3, "maxPerPair=3");

  const noPairs = Dynamics.findNextAspectEvents(SNAPSHOT_SUN_MOON, { bodies: ["Sun"], horizonDays: 40 });
  assert.deepEqual(noPairs, [], "ein Körper ergibt keine Paare");
  assert.throws(() => Dynamics.findNextAspectEvents({}), TypeError);
});

test("Ingress-Events treffen die 30-Grad-Grenze mit frischer Engine-Position", () => {
  const events = Dynamics.findNextIngressEvents(SNAPSHOT_SUN_MOON, {
    bodies: ["Moon", "Sun"],
    horizonDays: 40,
    stepHours: 12,
  });
  assert.equal(events.length, 2);
  const moon = events.find((event) => event.body === "Moon");
  const sun = events.find((event) => event.body === "Sun");
  assert.ok(moon && sun);

  assert.equal(moon.type, "ingress");
  assert.equal(moon.source, "engine");
  assert.deepEqual(moon.bodies, ["Moon"]);
  assert.equal(moon.direction, "forward");
  assert.equal(moon.targetLongitude, 60);
  assert.equal(moon.signIndex, 2);
  assert.equal(moon.sign, "Zwillinge");
  assertClose(longitudeOffset(engineLongitude("Moon", moon.time) - moon.targetLongitude), 0, 1e-3, "Mondlaenge am Ziel");
  const symbolicIngress = Symbolic.getNextMoonIngress(START);
  assertClose(moon.time.getTime(), symbolicIngress.time.getTime(), 60000, "Mond-Ingress vs SymbolicAstro");
  assert.equal(moon.targetLongitude, symbolicIngress.targetLongitude);

  assert.equal(sun.targetLongitude, 0);
  assert.equal(sun.signIndex, 0);
  assert.equal(sun.sign, "Widder");
  assertClose(longitudeOffset(engineLongitude("Sun", sun.time) - sun.targetLongitude), 0, 1e-3, "Sonnenlaenge am Ziel");

  for (const body of ["Moon", "Sun"]) {
    assert.equal(events.filter((event) => event.body === body).length, 1, `nur naechster Ingress je ${body}`);
  }

  const tooShort = Dynamics.findNextIngressEvents(SNAPSHOT_SUN_MOON, { bodies: ["Sun"], horizonDays: 3 });
  assert.deepEqual(tooShort, [], "Sonnen-Ingress liegt ausserhalb 3 Tagen");

  const neptuneSnapshot = makeSnapshot(new Date("2025-08-01T00:00:00Z"), ["Neptune"]);
  const backward = Dynamics.findNextIngressEvents(neptuneSnapshot, { bodies: ["Neptune"], horizonDays: 120 });
  assert.equal(backward.length, 1);
  assert.equal(backward[0].direction, "backward", "ruecklaeufiger Grenzgänger");
  assert.equal(backward[0].targetLongitude, 0);
  assert.equal(backward[0].signIndex, 11);
  assert.equal(backward[0].sign, "Fische");
  assertClose(longitudeOffset(engineLongitude("Neptune", backward[0].time) - 0), 0, 1e-3, "Neptunlaenge am Ziel");
  assert.throws(() => Dynamics.findNextIngressEvents({}), TypeError);
});

test("Transit-Kalender standardisiert Engine-Events und sortiert sie", () => {
  const calendar = Dynamics.createTransitCalendar(CAL_INPUT, { horizonDays: 90, maxEvents: 50 });
  assert.equal(calendar.generatedAt.getTime(), START.getTime(), "generatedAt = snapshot.time");
  assert.deepEqual(calendar.filters, { types: null, bodies: null, horizonDays: 90, maxEvents: 50 });
  assert.ok(calendar.events.length >= 6);

  for (const event of calendar.events) {
    assert.ok(event.time instanceof Date && Number.isFinite(event.time.getTime()), "gueltiges Date");
    assert.equal(typeof event.id, "string");
    assert.ok(event.id.length > 0);
    assert.equal(typeof event.type, "string");
    assert.equal(typeof event.title, "string");
    assert.equal(typeof event.detail, "string");
    assert.equal(typeof event.source, "string");
    assert.ok(Array.isArray(event.bodies) && event.bodies.length > 0, "bodies vorhanden");
    const delta = event.time.getTime() - START.getTime();
    assert.ok(delta >= 0 && delta <= 90 * DAY_MS, "innerhalb Horizont");
  }
  for (let index = 1; index < calendar.events.length; index += 1) {
    assert.ok(calendar.events[index - 1].time <= calendar.events[index].time, "nach Zeit sortiert");
  }

  const station = calendar.events.find((event) => event.type === "station");
  assert.ok(station, "Station aus retrogradeModel uebernommen");
  assert.equal(station.time.getTime(), CAL_RETRO_MODEL.bodies[0].nextStation.time.getTime());
  assert.equal(station.body, "Mercury");
  assert.equal(station.source, "engine");

  const lunar = calendar.events.find((event) => event.type === "eclipse" && event.category === "lunar");
  assert.ok(lunar, "Mondfinsternis aus Snapshot uebernommen");
  assert.equal(lunar.time.getTime(), CAL_SNAPSHOT.lunarEclipse.peak.getTime());
  assert.equal(lunar.source, "engine");
  const globalSolar = calendar.events.find((event) => event.type === "eclipse" && event.category === "global-solar");
  assert.ok(globalSolar, "globale Sonnenfinsternis uebernommen");
  assert.equal(globalSolar.time.getTime(), CAL_SNAPSHOT.globalSolarEclipse.peak.getTime());
  const localSolar = calendar.events.find((event) => event.type === "eclipse" && event.category === "local-solar");
  assert.equal(localSolar, undefined, "lokale Finsternis liegt ausserhalb 90 Tagen");

  assert.ok(calendar.events.some((event) => event.type === "aspect"), "Aspekt-Events uebernommen");
  assert.ok(calendar.events.some((event) => event.type === "ingress" && event.body === "Sun"), "Ingress-Events uebernommen");
  const house = calendar.events.find((event) => event.type === "house");
  assert.ok(house, "Haustransit uebernommen");
  assert.equal(house.time.getTime(), CAL_MOON_INGRESS.time.getTime());
  assert.equal(house.source, "model");

  assert.throws(() => Dynamics.createTransitCalendar({}), TypeError);
  assert.throws(() => Dynamics.createTransitCalendar(CAL_INPUT, { maxEvents: 0 }), TypeError);
});

test("Transit-Kalender dedupliziert und filtert nach Typ, Koerper, Horizont und Limit", () => {
  const base = Dynamics.createTransitCalendar(CAL_INPUT, { horizonDays: 90, maxEvents: 50 });

  const withDuplicate = Dynamics.createTransitCalendar({
    ...CAL_INPUT,
    aspectEvents: [...CAL_ASPECT_EVENTS, CAL_ASPECT_EVENTS[0]],
  }, { horizonDays: 90, maxEvents: 50 });
  assert.equal(withDuplicate.events.length, base.events.length, "Duplikat entfernt");

  const moonIngresses = base.events.filter((event) => (
    event.type === "ingress"
    && event.bodies.includes("Moon")
    && event.targetLongitude === CAL_MOON_INGRESS.targetLongitude
  ));
  assert.equal(moonIngresses.length, 1, "symbolischer Mond-Ingress nicht doppelt");

  const ingressOnly = Dynamics.createTransitCalendar(CAL_INPUT, { types: ["ingress"], horizonDays: 90 });
  assert.ok(ingressOnly.events.length >= 2);
  assert.ok(ingressOnly.events.every((event) => event.type === "ingress"));
  assert.deepEqual(ingressOnly.filters.types, ["ingress"]);

  const eclipsesOnly = Dynamics.createTransitCalendar(CAL_INPUT, { types: ["eclipse"], horizonDays: 90 });
  assert.equal(eclipsesOnly.events.length, 2, "lunar + global, lokal ausserhalb Horizont");

  const mercuryOnly = Dynamics.createTransitCalendar(CAL_INPUT, { bodies: ["Mercury"], horizonDays: 90 });
  assert.equal(mercuryOnly.events.length, 1);
  assert.equal(mercuryOnly.events[0].type, "station");

  const moonOnly = Dynamics.createTransitCalendar(CAL_INPUT, { bodies: ["Moon"], horizonDays: 90 });
  assert.ok(moonOnly.events.length > 0);
  assert.ok(moonOnly.events.every((event) => event.bodies.includes("Moon")));
  assert.ok(!moonOnly.events.some((event) => event.type === "station"), "Merkur-Station herausgefiltert");

  const shortHorizon = Dynamics.createTransitCalendar(CAL_INPUT, { horizonDays: 5 });
  assert.ok(shortHorizon.events.length > 0);
  assert.ok(shortHorizon.events.every((event) => event.time.getTime() - START.getTime() <= 5 * DAY_MS));
  assert.ok(!shortHorizon.events.some((event) => event.type === "station"), "Station ausserhalb 5 Tagen");
  assert.ok(shortHorizon.events.some((event) => event.type === "ingress" && event.body === "Moon"));

  const limited = Dynamics.createTransitCalendar(CAL_INPUT, { horizonDays: 90, maxEvents: 3 });
  assert.equal(limited.events.length, 3);
  assert.deepEqual(
    limited.events.map((event) => event.id),
    base.events.slice(0, 3).map((event) => event.id),
    "Limit schneidet sortierte Liste",
  );
  assert.equal(limited.filters.maxEvents, 3);

  const afterIngress = Dynamics.createTransitCalendar({
    ...CAL_INPUT,
    snapshot: { ...CAL_SNAPSHOT, time: new Date(CAL_MOON_INGRESS.time.getTime() + 60000) },
  }, { horizonDays: 90 });
  assert.ok(!afterIngress.events.some((event) => (
    event.type === "ingress" && event.body === "Moon"
    && Math.abs(event.time.getTime() - CAL_MOON_INGRESS.time.getTime()) < 60000
  )), "Event vor snapshot.time ausgeschlossen");

  const atIngress = Dynamics.createTransitCalendar({
    ...CAL_INPUT,
    snapshot: { ...CAL_SNAPSHOT, time: new Date(CAL_MOON_INGRESS.time) },
  }, { horizonDays: 90 });
  assert.ok(atIngress.events.some((event) => (
    event.type === "ingress" && event.body === "Moon"
    && event.time.getTime() === CAL_MOON_INGRESS.time.getTime()
  )), "Event genau bei snapshot.time zugelassen (0 <= delta)");
});
