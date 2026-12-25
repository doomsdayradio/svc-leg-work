const test = require("node:test");
const assert = require("node:assert/strict");
const CruiserGame = require("../cruiser.js");

// Deterministische Zufallsfolge: konstante Werte oder zyklische Sequenz.
function constant(value) {
  return () => value;
}

function sequence(values) {
  let index = 0;
  return () => values[index++ % values.length];
}

// Simuliert Sekunden in kleinen Schritten und sammelt alle Ereignisse.
function run(state, seconds, rng, dt = 0.1) {
  const events = [];
  let elapsed = 0;
  while (elapsed < seconds) {
    events.push(...CruiserGame.update(state, dt, rng));
    elapsed += dt;
  }
  return events;
}

function car(state, id = "car-1") {
  return CruiserGame.findCar(state, id);
}

function isolateCar(state, keepId) {
  for (const other of state.cars) {
    if (other.id === keepId) {
      continue;
    }
    other.status = CruiserGame.STATUS.DESTROYED;
    other.respawnTimer = 999;
    other.x = 1000;
    other.z = 1000;
  }
}

function prepareSamplingCar(state, keepId = "car-1") {
  isolateCar(state, keepId);
  const target = car(state, keepId);
  target.status = CruiserGame.STATUS.OUT;
  target.from = "base";
  target.to = "wild";
  target.target = "ruine";
  target.progress = 1;
  target.sensors = ["radio"];
  target.tripTime = 5;
  const point = CruiserGame.carPointOnEdge(target, target.from, target.to, 1);
  target.x = point.x;
  target.z = point.z;
  target.heading = point.heading;
  state.weather = { type: "clear", endsAt: 999 };
  state.laser.nextAt = 999;
  state.nextClosureAt = 999;
  return target;
}

test("createState: drei Autos an der Basis, klares Wetter", () => {
  const state = CruiserGame.createState();
  assert.equal(state.cars.length, 3);
  assert.deepEqual(state.cars.map((c) => c.name), ["Rostfalle", "Staubteufel", "Chromschwein"]);
  for (const c of state.cars) {
    assert.equal(c.status, "base");
    assert.ok(Math.abs(Math.hypot(c.x, c.z) - 12) < 1e-9, "eigener Parkplatz ausserhalb der Fahrspuren");
    assert.ok(CruiserGame.distanceToRoad(c.x, c.z) > CruiserGame.ROAD_HALF_WORLD);
  }
  assert.equal(new Set(state.cars.map((c) => `${c.x}|${c.z}`)).size, 3, "kein ueberlappender Parkplatz");
  assert.equal(state.weather.type, "clear");
  assert.equal(state.score, 0);
});

test("Bot schickt die Autos nach der Service-Zeit automatisch los", () => {
  const state = CruiserGame.createState();
  const events = run(state, 7, constant(0.5));
  const departs = events.filter((event) => event.kind === "depart");
  assert.equal(departs.length, 3, "alle drei Autos ruecken aus");
  for (const c of state.cars) {
    assert.equal(c.status, "out");
    assert.equal(c.sensors.length, 2, "zwei Sensoren auto-ausgeruestet");
    assert.ok(c.tripTime >= 0);
  }
});

test("Autos sammeln keine Daten waehrend der Fahrt", () => {
  const state = CruiserGame.createState();
  const target = prepareSamplingCar(state);
  target.progress = 0.25;
  const point = CruiserGame.carPointOnEdge(target, target.from, target.to, target.progress);
  target.x = point.x;
  target.z = point.z;
  CruiserGame.update(state, 0.5, constant(0.5));
  assert.equal(target.cargo, 0);
  assert.equal(target.cargoValue, 0);
  assert.equal(target.sampling, false);
  assert.ok(target.distanceDriven > 0, "Das Auto ist tatsächlich gefahren");
});

test("Sammelstopp lädt Daten im Stillstand mit sichtbarem Fortschritt", () => {
  const state = CruiserGame.createState();
  const target = prepareSamplingCar(state);
  assert.equal(CruiserGame.startSamplingIfUseful(state, target), true);
  const x = target.x;
  const z = target.z;
  const distanceDriven = target.distanceDriven;
  const events = CruiserGame.update(state, 0.5, constant(0.5));
  assert.equal(target.sampling, true);
  assert.equal(target.x, x);
  assert.equal(target.z, z);
  assert.equal(target.distanceDriven, distanceDriven);
  assert.ok(target.cargo > 0, "Nur der Stopp erzeugt Daten");
  const snapshot = CruiserGame.getSnapshot(state).cars.find((entry) => entry.id === target.id);
  assert.ok(snapshot.sampleProgress > 0 && snapshot.sampleProgress < 1);
  assert.ok(snapshot.sampleSecondsLeft > 0);
  assert.equal(snapshot.sampleRate, 2.4);
  events.push(...run(state, 3, constant(0.5)));
  const complete = events.find((event) => event.kind === "sampleComplete");
  assert.ok(complete, "Der Stopp wird regulär abgeschlossen");
  assert.ok(complete.amount > 0);
  assert.equal(target.sampling, false);
  assert.ok(Math.abs(target.cargo - complete.amount) < 1e-9, "Die anschließende Fahrt sammelt nicht weiter");
});

test("Sammel-KI wägt Wetter, Verkehr, Laser und Deadline ab", () => {
  const weatherState = CruiserGame.createState();
  const weatherCar = prepareSamplingCar(weatherState);
  weatherCar.from = "gravel";
  weatherCar.to = "fog";
  weatherCar.sensors = ["visibility"];
  const weatherPoint = CruiserGame.carPointOnEdge(weatherCar, weatherCar.from, weatherCar.to, 1);
  weatherCar.x = weatherPoint.x;
  weatherCar.z = weatherPoint.z;
  weatherState.weather.type = "acid";
  assert.equal(CruiserGame.evaluateSamplingStop(weatherState, weatherCar).shouldStop, false, "Säureregen lohnt nicht");
  weatherState.weather.type = "fog";
  assert.equal(CruiserGame.evaluateSamplingStop(weatherState, weatherCar).shouldStop, true, "Nebel steigert den Sichtsensor-Ertrag");

  const state = CruiserGame.createState();
  const target = prepareSamplingCar(state);
  const approaching = state.cars[1];
  approaching.status = CruiserGame.STATUS.OUT;
  approaching.from = "base";
  approaching.to = "wild";
  approaching.progress = 0.5;
  approaching.x = target.x;
  approaching.z = target.z + 20;
  assert.equal(CruiserGame.evaluateSamplingStop(state, target).reason, "traffic", "Eintreffender Verkehr hat Vorrang");
  approaching.status = CruiserGame.STATUS.DESTROYED;
  approaching.x = 1000;
  approaching.z = 1000;
  state.laser.active = {
    satIndex: 0,
    target: { x: target.x, z: target.z, carId: target.id },
    phase: "warning",
    endsAt: state.time + 5,
  };
  assert.equal(CruiserGame.evaluateSamplingStop(state, target).reason, "laser");
  state.laser.active = null;
  target.tripTime = CruiserGame.TRIP_LIMIT - 10;
  assert.equal(CruiserGame.evaluateSamplingStop(state, target).reason, "deadline");
});

test("Lasergefahr bricht den Daten-Load ab und die Weiterfahrt sammelt nicht", () => {
  const state = CruiserGame.createState();
  const target = prepareSamplingCar(state);
  CruiserGame.startSamplingIfUseful(state, target);
  CruiserGame.update(state, 0.5, constant(0.5));
  assert.ok(target.cargo > 0);
  state.laser.active = {
    satIndex: 0,
    target: { x: target.x, z: target.z, carId: target.id },
    phase: "warning",
    endsAt: state.time + 5,
  };
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  const abort = events.find((event) => event.kind === "sampleAbort");
  assert.ok(abort);
  assert.equal(abort.reason, "laser");
  assert.equal(target.sampling, false);
  const cargo = target.cargo;
  CruiserGame.update(state, 0.5, constant(0.5));
  assert.equal(target.cargo, cargo);
});

test("sensorFactor: Zonen und Terrain steuern die Ausbeute", () => {
  assert.equal(CruiserGame.sensorFactor("radio", "mast1", "road"), 0, "Mast stoert Funk");
  assert.equal(CruiserGame.sensorFactor("radio", "ruine", "road"), 1, "Ruine liefert Funk");
  assert.equal(CruiserGame.sensorFactor("radiation", "rad1", "road"), 1);
  assert.equal(CruiserGame.sensorFactor("radiation", "wild", "road"), 0.15);
  assert.equal(CruiserGame.sensorFactor("tire", "wild", "gravel"), 1);
  assert.equal(CruiserGame.sensorFactor("tire", "wild", "road"), 0.4);
  assert.equal(CruiserGame.sensorFactor("visibility", "fog", "road"), 1);
  assert.equal(CruiserGame.sensorFactor("visibility", "wild", "road"), 0.4);
});

test("Wetter wechselt nach Ablauf und wird als Ereignis gemeldet", () => {
  const state = CruiserGame.createState();
  state.weather.endsAt = 0;
  const events = CruiserGame.update(state, 0.1, constant(0));
  const weather = events.find((event) => event.kind === "weather");
  assert.ok(weather, "Wetter-Ereignis");
  assert.equal(weather.weather, "sandstorm");
  assert.equal(state.weather.type, "sandstorm");
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.weather.label, "Sandsturm");
  assert.ok(snapshot.weather.secondsLeft > 0);
});

test("Säureregen schadet unterwegs befindlichen Autos", () => {
  const state = CruiserGame.createState();
  state.weather = { type: "acid", endsAt: 999 };
  run(state, 7, constant(0.5)); // Autos ruecken aus
  const target = state.cars.find((c) => c.status === "out");
  assert.ok(target, "Auto unterwegs");
  const before = target.damage;
  run(state, 2, constant(0.5));
  assert.ok(target.damage > before, "Saeure macht Schaden");
});

test("Drohnen-Laser: Warnung, dann Einschlag mit Schaden im Radius", () => {
  const state = CruiserGame.createState();
  const target = car(state);
  target.status = "out";
  target.x = -70;
  target.z = 45;
  target.from = "sand";
  target.to = "rad2";
  target.progress = 0.5;
  target.sensors = ["radiation"];
  target.tripTime = 5;
  // Laser direkt auf die Warngphase kurz vor dem Ende setzen.
  state.laser.active = {
    satIndex: 0,
    target: { x: -70, z: 45, carId: null },
    phase: "warning",
    endsAt: state.time + 0.05,
  };
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  const fired = events.find((event) => event.kind === "laserFired");
  assert.ok(fired, "Laser feuert");
  assert.ok(fired.hits.some((hit) => hit.carId === "car-1"), "Auto im Radius getroffen");
  assert.ok(target.damage > 0, "Schaden angekommen");
  assert.equal(state.laser.active.phase, "firing");
});

test("Laser-Warnung wird angekündigt, wenn der Countdown ablaeuft", () => {
  const state = CruiserGame.createState();
  state.laser.nextAt = 0;
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  const warning = events.find((event) => event.kind === "laserWarning");
  assert.ok(warning, "Warnung emitted");
  assert.equal(state.laser.active.phase, "warning");
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.laser.phase, "warning");
  assert.ok(snapshot.laser.secondsLeft > 0);
});

test("Laser kann ein Auto zerstoeren (Loss-Ereignis) oder kaputt machen", () => {
  // Zerstoerung: rng < 0.25
  const doomed = CruiserGame.createState();
  const victim = car(doomed);
  victim.status = "out";
  victim.x = 0;
  victim.z = -45;
  victim.damage = 95;
  victim.tripTime = 5;
  doomed.laser.active = {
    satIndex: 0,
    target: { x: 0, z: -45, carId: null },
    phase: "warning",
    endsAt: doomed.time + 0.05,
  };
  const events = CruiserGame.update(doomed, 0.1, constant(0.1));
  assert.equal(victim.status, "destroyed");
  assert.ok(events.some((event) => event.kind === "loss" && event.carId === "car-1"));

  // Kaputt (Reparatur): rng >= 0.25
  const broken = CruiserGame.createState();
  const patient = car(broken);
  patient.status = "out";
  patient.x = 0;
  patient.z = -45;
  patient.damage = 95;
  patient.tripTime = 5;
  broken.laser.active = {
    satIndex: 0,
    target: { x: 0, z: -45, carId: null },
    phase: "warning",
    endsAt: broken.time + 0.05,
  };
  CruiserGame.update(broken, 0.1, constant(0.5));
  assert.equal(patient.status, "broken");
  assert.ok(patient.repairTimer > 0, "Reparatur laeuft");
});

test("Kaputtes Auto wird repariert und kehrt mit der Ladung zurueck", () => {
  const state = CruiserGame.createState();
  const patient = car(state);
  patient.status = "broken";
  patient.repairTimer = 0.05;
  patient.cargo = 30;
  patient.cargoValue = 50;
  patient.damage = 100;
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  assert.equal(patient.status, "returning");
  assert.equal(patient.damage, 25, "Reparatur stellt Schaden wieder her");
  assert.equal(patient.cargo, 30, "Ladung bleibt erhalten");
  assert.ok(events.some((event) => event.kind === "repair"));
});

test("Zerstoertes Auto wird nach der Respawn-Zeit neu gebaut", () => {
  const state = CruiserGame.createState();
  const victim = car(state);
  victim.status = "destroyed";
  victim.respawnTimer = 0.05;
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  assert.equal(victim.status, "base");
  assert.equal(victim.damage, 0);
  assert.ok(events.some((event) => event.kind === "spawn"));
});

test("Deadline: zu spaete Rueckkehr laesst die Daten verfallen", () => {
  const state = CruiserGame.createState();
  const late = car(state);
  late.status = "out";
  late.from = "wild";
  late.to = "rad1";
  late.progress = 0.5;
  late.tripTime = CruiserGame.TRIP_LIMIT - 0.05;
  late.cargo = 40;
  late.cargoValue = 60;
  late.sensors = ["radio"];
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  const timeout = events.find((event) => event.kind === "timeout");
  assert.ok(timeout, "Timeout-Ereignis");
  assert.equal(timeout.lost, 60);
  assert.equal(late.cargo, 0, "Ladung verfallen");
  assert.equal(late.status, "returning", "Auto kehrt leer zurueck");
});

test("Bot kehrt bei voller Ladung, hohem Schaden und nahender Deadline zurueck", () => {
  const full = CruiserGame.createState();
  const a = car(full);
  a.status = "out";
  a.from = "wild";
  a.to = "rad1";
  a.progress = 0.5;
  a.tripTime = 10;
  a.cargo = CruiserGame.CARGO_CAP;
  a.sensors = ["radio"];
  CruiserGame.update(full, 0.1, constant(0.5));
  assert.equal(a.status, "returning", "Laderaum voll");

  const damaged = CruiserGame.createState();
  const b = car(damaged);
  b.status = "out";
  b.from = "wild";
  b.to = "rad1";
  b.progress = 0.5;
  b.tripTime = 10;
  b.damage = CruiserGame.RETURN_DAMAGE;
  b.sensors = ["radio"];
  CruiserGame.update(damaged, 0.1, constant(0.5));
  assert.equal(b.status, "returning", "Schaden zu hoch");

  const late = CruiserGame.createState();
  const c = car(late);
  c.status = "out";
  c.from = "wild";
  c.to = "rad1";
  c.progress = 0.5;
  c.tripTime = CruiserGame.TRIP_LIMIT - 10;
  c.sensors = ["radio"];
  CruiserGame.update(late, 0.1, constant(0.5));
  assert.equal(c.status, "returning", "Deadline naehert sich");
});

test("Rueckkehr an der Basis lädt Daten zunächst in der Garage und schreibt Punkte erst nach dem Download gut", () => {
  const state = CruiserGame.createState();
  const home = car(state);
  home.status = "returning";
  home.from = "wild";
  home.to = "base";
  home.progress = 0.9;
  home.tripTime = 10;
  home.cargo = 50;
  home.cargoValue = 80;
  home.sensors = ["radio"];
  isolateCar(state, home.id);
  const events = CruiserGame.update(state, 0.5, constant(0.5));
  assert.ok(events.some((event) => event.kind === "downloadStart"), "Download startet");
  assert.equal(home.status, CruiserGame.STATUS.DOWNLOADING);
  assert.equal(state.score, 0, "Punkte erst nach Abschluss");
  assert.ok(home.cargo > 0, "Ladung bleibt während des Downloads erhalten");
  for (let index = 0; index < 30 && home.status === CruiserGame.STATUS.DOWNLOADING; index += 1) {
    events.push(...CruiserGame.update(state, 0.1, constant(0.5)));
  }
  const dump = events.find((event) => event.kind === "dump");
  assert.ok(dump, "Dump-Ereignis nach dem Download");
  assert.equal(dump.carId, "car-1");
  assert.ok(dump.amount >= 80, "Tiefenwert wird gutgeschrieben");
  assert.ok(state.score >= 80, "Punkte erhoeht");
  assert.equal(state.totalDumped, 1);
  assert.equal(home.status, "base");
  assert.equal(home.cargo, 0);
  assert.equal(state.baseLocked, false);
});

test("Garage: nur ein Auto lädt, andere Rückkehrer warten außerhalb der gesperrten Zentrale", () => {
  const state = CruiserGame.createState();
  const [first, second, third] = state.cars;
  state.weather.endsAt = 999;
  state.laser.nextAt = 999;
  state.nextClosureAt = 999;
  Object.assign(first, {
    status: CruiserGame.STATUS.RETURNING,
    from: "wild",
    to: "base",
    progress: 0.99,
    cargo: 50,
    cargoValue: 80,
    tripTime: 10,
    sensors: ["radio"],
  });
  Object.assign(second, {
    status: CruiserGame.STATUS.RETURNING,
    from: "sand",
    to: "base",
    progress: 0.99,
    cargo: 40,
    cargoValue: 60,
    tripTime: 10,
    sensors: ["radio"],
  });
  Object.assign(third, { status: CruiserGame.STATUS.DESTROYED, respawnTimer: 999, x: 1000, z: 1000 });
  CruiserGame.update(state, 0.1, constant(0.5));
  assert.equal(first.status, CruiserGame.STATUS.DOWNLOADING);
  assert.equal(second.status, CruiserGame.STATUS.RETURNING);
  assert.equal(second.baseWaiting, true);
  assert.equal(state.baseLocked, true);
  assert.equal(state.downloadCarId, first.id);
  assert.ok(Math.hypot(second.x, second.z) > CruiserGame.BASE_RADIUS, "Warteposition liegt außerhalb der Zentrale");
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.baseLocked, true);
  assert.equal(snapshot.downloadCarId, first.id);
  assert.equal(snapshot.garageCapacity, 3);
  assert.equal(snapshot.cars.find((entry) => entry.id === first.id).downloading, true);
  assert.equal(snapshot.cars.find((entry) => entry.id === second.id).baseLocked, true);
  for (let index = 0; index < 5; index += 1) {
    CruiserGame.update(state, 0.1, constant(0.5));
    assert.ok(state.cars.filter((entry) => entry.status === CruiserGame.STATUS.DOWNLOADING).length <= 1);
    assert.equal(second.status, CruiserGame.STATUS.RETURNING);
  }
  assert.ok(CruiserGame.getSnapshot(state).cars.find((entry) => entry.id === first.id).downloadProgress > 0);
  assert.equal(state.score, 0, "kein zweiter Download und keine vorzeitige Gutschrift");
});

test("recallCar funkt ein unterwegs befindliches Auto zurueck", () => {
  const state = CruiserGame.createState();
  const target = car(state);
  target.status = "out";
  target.from = "wild";
  target.to = "rad1";
  target.progress = 0.5;
  target.tripTime = 10;
  const result = CruiserGame.recallCar(state, "car-1");
  assert.equal(result.ok, true);
  assert.equal(target.status, "returning");
  // Ereignis bleibt bis zum naechsten Update erhalten.
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  assert.ok(events.some((event) => event.kind === "return"));

  const again = CruiserGame.recallCar(state, "car-1");
  assert.equal(again.ok, false, "kehrendes Auto nicht noch einmal zurueckrufbar");
  assert.equal(CruiserGame.recallCar(state, "car-99").ok, false, "unbekanntes Auto");
});

test("applyBoost repariert Schaden an der Flotte (Cross-App)", () => {
  const state = CruiserGame.createState();
  const target = car(state);
  target.status = "out";
  target.damage = 50;
  CruiserGame.applyBoost(state, 10);
  assert.equal(target.damage, 40);
});

test("Serialize/Restore: Punkte und Lieferungen ueberleben", () => {
  const state = CruiserGame.createState();
  state.score = 500;
  state.totalDumped = 7;
  const raw = CruiserGame.serializeState(state);
  const fresh = CruiserGame.createState();
  CruiserGame.restoreState(fresh, JSON.parse(JSON.stringify(raw)));
  assert.equal(fresh.score, 500);
  assert.equal(fresh.totalDumped, 7);
  // Defensive Restore mit Altformat/Muell.
  const other = CruiserGame.createState();
  assert.doesNotThrow(() => CruiserGame.restoreState(other, null));
  assert.doesNotThrow(() => CruiserGame.restoreState(other, { score: "vocab" }));
  assert.equal(other.score, 0);
});

test("getSnapshot liefert alles fuer View und 3D", () => {
  const state = CruiserGame.createState();
  run(state, 7, constant(0.5));
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.cars.length, 3);
  assert.ok(snapshot.weather.label.length > 0);
  assert.equal(snapshot.laser.phase, "idle");
  assert.ok(snapshot.laser.secondsLeft >= 0);
  assert.equal(snapshot.nodes.length, CruiserGame.NODES.length);
  assert.equal(snapshot.edges.length, CruiserGame.EDGES.length);
  const first = snapshot.cars[0];
  assert.ok(typeof first.x === "number" && typeof first.z === "number");
  assert.ok(typeof first.heading === "number");
  assert.ok(first.secondsLeft >= 0 && first.secondsLeft <= CruiserGame.TRIP_LIMIT);
  assert.ok(typeof first.hopsToBase === "number");
  assert.ok(Array.isArray(first.sensorLabels));
  assert.equal(first.cargoCap, CruiserGame.CARGO_CAP);
  assert.equal(first.tripLimit, CruiserGame.TRIP_LIMIT);
});

test("update mit dt=0 tut nichts und gibt keine Ereignisse", () => {
  const state = CruiserGame.createState();
  assert.deepEqual(CruiserGame.update(state, 0, constant(0.5)), []);
  assert.equal(state.time, 0);
});

test("Langlauf: die Flotte liefert regelmaessig Daten ab ohne einzugreifen", () => {
  const state = CruiserGame.createState();
  // 3 Minuten Simulation mit wechselnder Zufallsfolge.
  const rng = sequence([0.1, 0.4, 0.7, 0.2, 0.9, 0.3, 0.6, 0.8]);
  const events = run(state, 180, rng, 0.25);
  const dumps = events.filter((event) => event.kind === "dump" && event.amount > 0);
  assert.ok(dumps.length > 0, "mindestens eine erfolgreiche Lieferung in 3 Minuten");
  assert.ok(state.score > 0, "Punkte entstanden");
  assert.ok(state.totalDumped >= 1);
  // Kein Auto haengt dauerhaft in einem kaputten Zustand fest.
  for (const c of state.cars) {
    assert.notEqual(c.status, "destroyed", "Respawn funktioniert");
  }
});

test("Drohnen haben eigene Umlaufbahnen mit eigenem Tempo", () => {
  const state = CruiserGame.createState();
  assert.equal(state.satellites.length, 2);
  const [sat1, sat2] = state.satellites;
  assert.notEqual(sat1.radius, sat2.radius, "unterschiedliche Bahnradien");
  assert.notEqual(sat1.height, sat2.height, "unterschiedliche Bahnhoehen");
  assert.notEqual(sat1.tilt, sat2.tilt, "unterschiedliche Bahnneigungen");
  assert.notEqual(sat1.speed, sat2.speed, "unterschiedliche Tempi");
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.satellites.length, 2);
  for (const sat of snapshot.satellites) {
    assert.ok(typeof sat.radius === "number" && sat.radius > 0);
    assert.ok(typeof sat.height === "number" && sat.height > 0);
    assert.ok(typeof sat.tilt === "number");
    assert.ok(typeof sat.speed === "number");
  }
});

test("Wetter beeinflusst das Tempo der Drohnenbahnen", () => {
  const state = CruiserGame.createState();
  state.weather = { type: "sandstorm", endsAt: 999 }; // satSpeedMul 0.7
  const sat = state.satellites[0];
  const before = sat.angle;
  CruiserGame.update(state, 0.1, constant(0.5));
  const moved = sat.angle - before;
  const expected = sat.speed * 0.7 * 0.1;
  assert.ok(Math.abs(moved - expected) < 1e-9, `Bahn-Tempo skaliert mit Wetter (${moved} vs ${expected})`);
});

test("Nebel streut die Laser-Ziele staerker als klares Wetter", () => {
  function targetWith(weatherType) {
    const state = CruiserGame.createState();
    state.weather = { type: weatherType, endsAt: 999 };
    const target = car(state);
    target.status = "out";
    target.from = "base";
    target.to = "wild";
    target.progress = 0.5;
    target.x = 10;
    target.z = 10;
    state.laser.nextAt = 0;
    // rng: 0.1 (Auto-Chance), 0 (Auto-Wahl), 0.9/0.1 (Streu-Offsets)
    const events = CruiserGame.update(state, 0.1, sequence([0.1, 0, 0.9, 0.1]));
    const warning = events.find((event) => event.kind === "laserWarning");
    assert.ok(warning, "Laser-Warnung emitted");
    return warning;
  }
  const clear = targetWith("clear");
  const fog = targetWith("fog");
  const clearDist = Math.hypot(clear.x - 10, clear.z - 10);
  const fogDist = Math.hypot(fog.x - 10, fog.z - 10);
  assert.ok(clearDist <= 14, `klar: Ziel bleibt im Treffradius (${clearDist})`);
  assert.ok(fogDist > 14, `Nebel: Ziel streut aus dem Treffradius (${fogDist})`);
  assert.ok(fogDist > clearDist, "Nebel streut staerker");
});

test("Schlechtes Wetter verhindert die Auto-Zielerfassung haeufiger", () => {
  function carTargeted(weatherType) {
    const state = CruiserGame.createState();
    state.weather = { type: weatherType, endsAt: 999 };
    const target = car(state);
    target.status = "out";
    target.from = "base";
    target.to = "wild";
    target.progress = 0.5;
    state.laser.nextAt = 0;
    // rng 0.2: bei Klar (Chance 0.35) wird das Auto Ziel, im Nebel (0.146) nicht.
    const events = CruiserGame.update(state, 0.1, sequence([0.2, 0, 0.5, 0.5]));
    const warning = events.find((event) => event.kind === "laserWarning");
    return Boolean(warning && warning.carId);
  }
  assert.equal(carTargeted("clear"), true);
  assert.equal(carTargeted("fog"), false);
});

test("Snapshot meldet Wetter-Faktoren fuer Autos, Sats und Laser", () => {
  const state = CruiserGame.createState();
  state.weather = { type: "fog", endsAt: 999 };
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.weather.speedMul, 0.75);
  assert.equal(snapshot.weather.satSpeedMul, 1);
  assert.equal(snapshot.weather.laserScatterMul, 2.4);
});

test("Strassennetz: drei Korridore, alle Knoten erreichbar", () => {
  const edgeIds = new Set(CruiserGame.EDGES.map((e) => [e.a, e.b].sort().join("|")));
  for (const required of ["base|wild", "rad1|wild", "rad2|sand", "base|pass", "pass|rad1",
    "base|mast1", "mast1|ruine", "fog|gravel", "fog|rad2"]) {
    assert.ok(edgeIds.has(required), `Kante ${required} fehlt`);
  }
  for (const node of CruiserGame.NODES) {
    if (node.id === "base") {
      continue;
    }
    assert.ok(CruiserGame.hopsToBase(node.id) >= 1, `${node.id} von der Basis erreichbar`);
  }
  // Nebelbruch liegt tief (3 Hops) — hoechster Wertfaktor der Karte.
  assert.equal(CruiserGame.hopsToBase("fog"), 3);
  assert.equal(CruiserGame.hopsToBase("rad1"), 2);
  assert.equal(CruiserGame.hopsToBase("rad2"), 2);
});

test("Mast-Abkuerzung ist kuerzer, aber fuer Funkrauschen taub", () => {
  const viaMast = CruiserGame.euclid("base", "mast1") + CruiserGame.euclid("mast1", "ruine");
  const viaWild = CruiserGame.euclid("base", "wild") + CruiserGame.euclid("wild", "ruine");
  assert.ok(viaMast < viaWild, `Mast-Route (${viaMast}) kuerzer als Wild-Route (${viaWild})`);
  // Aber die Anfahrt zum Mast liefert fuer Funkrauschen nichts.
  assert.equal(CruiserGame.sensorFactor("radio", "mast1", "road"), 0);
  assert.equal(CruiserGame.sensorFactor("radio", "ruine", "road"), 1);
  assert.equal(CruiserGame.sensorFactor("radio", "wild", "road"), 1);
});

test("Ost-Korridor: Nadeloehr schnell, Nord-Umweg reifenfreundlich", () => {
  const viaPass = CruiserGame.euclid("base", "pass") + CruiserGame.euclid("pass", "rad1");
  const viaWild = CruiserGame.euclid("base", "wild") + CruiserGame.euclid("wild", "rad1");
  assert.ok(viaPass < viaWild, `Nadeloehr (${viaPass}) schneller als Umweg (${viaWild})`);
  // Der Umweg wild—rad1 hat Sand-Terrain: Reifensensor vollgas.
  const detour = CruiserGame.EDGES.find((e) => [e.a, e.b].sort().join("|") === "rad1|wild");
  assert.equal(detour.terrain, "sand");
  assert.equal(CruiserGame.sensorFactor("tire", "rad1", detour.terrain), 1);
  // Und das Ziel ist Strahlungszone: Zerfallsmesser vollgas.
  assert.equal(CruiserGame.sensorFactor("radiation", "rad1", "road"), 1);
});

test("Glutkessel hat zwei Anfahrten mit unterschiedlicher Sensor-Synergie", () => {
  // Ueber Sandsenke: Reifen-Korridor (Sand-Terrain auf sand—rad2).
  const sandLeg = CruiserGame.EDGES.find((e) => [e.a, e.b].sort().join("|") === "rad2|sand");
  assert.equal(sandLeg.terrain, "sand");
  assert.equal(CruiserGame.sensorFactor("tire", "rad2", sandLeg.terrain), 1);
  // Ueber Funkruine: Funk-Korridor (Ziel ruins auf sand—ruine).
  const ruineLeg = CruiserGame.EDGES.find((e) => [e.a, e.b].sort().join("|") === "ruine|sand");
  assert.equal(CruiserGame.sensorFactor("radio", "ruine", ruineLeg.terrain), 1);
  // Ziel selbst ist Strahlungszone.
  assert.equal(CruiserGame.sensorFactor("radiation", "rad2", "road"), 1);
});

test("edgeCurveInfo: deterministische, symmetrische Kurven statt Geraden", () => {
  const CruiserGame = require("../cruiser.js");
  const info = CruiserGame.edgeCurveInfo("base", "wild");
  const again = CruiserGame.edgeCurveInfo("base", "wild");
  assert.deepEqual(info.points, again.points, "deterministisch (Cache)");
  assert.equal(info.a < info.b, true, "kanonische Richtung (sortiert)");
  // Endpunkte treffen die Knoten.
  const nodeA = CruiserGame.findNode(info.a);
  const nodeB = CruiserGame.findNode(info.b);
  const first = info.points[0];
  const last = info.points[info.points.length - 1];
  assert.ok(Math.abs(first.x - nodeA.x) < 1e-9 && Math.abs(first.z - nodeA.z) < 1e-9);
  assert.ok(Math.abs(last.x - nodeB.x) < 1e-9 && Math.abs(last.z - nodeB.z) < 1e-9);
  // Die Kurve weicht von der Geraden ab (nicht gradlinig).
  const direct = CruiserGame.euclid(info.a, info.b);
  assert.ok(info.length > direct, "Kurve ist laenger als die Luftlinie");
  let maxDeviation = 0;
  for (const point of info.points) {
    const t = Math.hypot(point.x - nodeA.x, point.z - nodeA.z) / direct;
    const lerpX = nodeA.x + (nodeB.x - nodeA.x) * t;
    const lerpZ = nodeA.z + (nodeB.z - nodeA.z) * t;
    maxDeviation = Math.max(maxDeviation, Math.hypot(point.x - lerpX, point.z - lerpZ));
  }
  assert.ok(maxDeviation > 1.5, `spuerbare Kurve (Abweichung ${maxDeviation.toFixed(2)})`);
  // Symmetrie: Rueckrichtung nutzt dieselbe Kurve rückwärts.
  const forward = CruiserGame.pointOnEdge(info.a, info.b, 0.3);
  const backward = CruiserGame.pointOnEdge(info.b, info.a, 0.7);
  assert.ok(Math.abs(forward.x - backward.x) < 1e-9 && Math.abs(forward.z - backward.z) < 1e-9,
    "gleiche Kurve in beide Richtungen");
});

test("Hindernisse: die gesamte Strassenbreite bleibt frei", () => {
  const CruiserGame = require("../cruiser.js");
  assert.ok(CruiserGame.OBSTACLES.length >= 10, "genuegend Hindernisse");
  for (const obstacle of CruiserGame.OBSTACLES) {
    for (const node of CruiserGame.NODES) {
      const d = Math.hypot(node.x - obstacle.x, node.z - obstacle.z);
      assert.ok(d >= 6, `${obstacle.id} zu nah an Knoten ${node.id} (${d.toFixed(2)})`);
    }
    const distance = CruiserGame.distanceToRoad(obstacle.x, obstacle.z);
    const required = obstacle.r + CruiserGame.ROAD_HALF_WORLD + 0.8;
    assert.ok(distance >= required,
      `${obstacle.id} steht auf der Fahrbahn (${distance.toFixed(2)} < ${required.toFixed(2)})`);
  }
});

test("getSnapshot enthaelt die Hindernisse fuer die 3D-Szene", () => {
  const CruiserGame = require("../cruiser.js");
  const state = CruiserGame.createState();
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.obstacles.length, CruiserGame.OBSTACLES.length);
  assert.ok(snapshot.obstacles.every((o) => typeof o.x === "number" && typeof o.z === "number" && typeof o.type === "string" && typeof o.r === "number"));
});

test("pointOnEdge: Endpunkte, Richtung und Bogenlaengen-Parameter", () => {
  const CruiserGame = require("../cruiser.js");
  const start = CruiserGame.pointOnEdge("base", "pass", 0);
  const nodeBase = CruiserGame.findNode("base");
  assert.ok(Math.abs(start.x - nodeBase.x) < 1e-9 && Math.abs(start.z - nodeBase.z) < 1e-9, "t=0 am Startknoten");
  const end = CruiserGame.pointOnEdge("base", "pass", 1);
  const nodePass = CruiserGame.findNode("pass");
  assert.ok(Math.abs(end.x - nodePass.x) < 1e-9 && Math.abs(end.z - nodePass.z) < 1e-9, "t=1 am Zielknoten");
  // Rueckrichtung: t=0 startet am anderen Knoten.
  const reverseStart = CruiserGame.pointOnEdge("pass", "base", 0);
  assert.ok(Math.abs(reverseStart.x - nodePass.x) < 1e-9, "Rueckfahrt startet am Pass");
  // Heading zeigt grob vom Start zum Ziel.
  const mid = CruiserGame.pointOnEdge("base", "pass", 0.5);
  const dx = nodePass.x - nodeBase.x;
  const dz = nodePass.z - nodeBase.z;
  const dot = Math.cos(mid.heading) * dx + Math.sin(mid.heading) * dz;
  assert.ok(dot > 0, "Kurs zeigt zum Ziel");
});

test("groundHeight: ausgepraegte Huegel und Taeler mit weichem Rand", () => {
  const CruiserGame = require("../cruiser.js");
  let maxAbs = 0;
  for (let x = -120; x <= 120; x += 7) {
    for (let z = -120; z <= 120; z += 7) {
      const h = CruiserGame.groundHeight(x, z);
      maxAbs = Math.max(maxAbs, Math.abs(h));
      // Glattheit: kleiner Schritt -> kleine Hoehenaenderung.
      const h2 = CruiserGame.groundHeight(x + 0.5, z);
      assert.ok(Math.abs(h2 - h) < 0.35, `sanfter Gradient bei ${x},${z}`);
    }
  }
  assert.ok(maxAbs > 5 && maxAbs < 10, `ausgepraegte Erhebungen und Senken (max ${maxAbs.toFixed(2)})`);
  assert.equal(CruiserGame.groundHeight(500, 500), 0, "ausserhalb der Area flach");
  assert.equal(CruiserGame.groundHeight(0, 0), CruiserGame.groundHeight(0, 0), "deterministisch");
});

test("Strassensperren: erscheinen, laufen ab und erzwingen Umleitungen", () => {
  const CruiserGame = require("../cruiser.js");
  const state = CruiserGame.createState();
  let seed = 42;
  const rng = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  // 120 Sekunden simulieren: Sperren muessen auftauchen und wieder verschwinden.
  let sawClosure = false;
  let sawClosureEnd = false;
  const kinds = new Set();
  for (let step = 0; step < 240; step += 1) {
    const events = CruiserGame.update(state, 0.5, rng);
    for (const event of events) {
      kinds.add(event.kind);
      if (event.kind === "closure") {
        sawClosure = true;
      }
      if (event.kind === "closure-end") {
        sawClosureEnd = true;
      }
    }
  }
  assert.ok(sawClosure, "mindestens eine Strassensperre verhaengt");
  assert.ok(sawClosureEnd, "Sperren laufen wieder ab");
  assert.ok(kinds.has("closure"), "Closure-Events werden emittiert");
  // Snapshot exponiert aktive Sperren mit Restzeit.
  const snapshot = CruiserGame.getSnapshot(state);
  assert.ok(Array.isArray(snapshot.closures), "Snapshot enthaelt closures-Array");
  for (const closure of snapshot.closures) {
    assert.ok(closure.secondsLeft >= 0 && closure.a && closure.b, "Sperre mit Endpunkten und Restzeit");
  }
  // Routing meidet gesperrte Kanten.
  const key = CruiserGame.edgeKey("base", "pass");
  state.closures[key] = state.time + 60;
  assert.equal(CruiserGame.isEdgeClosed(state, key), true);
  const blocked = CruiserGame.shortestPath("base", "rad1", (k) => CruiserGame.isEdgeClosed(state, k));
  const open = CruiserGame.shortestPath("base", "rad1");
  assert.ok(blocked.length >= open.length, "Umleitung ist nicht kuerzer");
  const usesBlockedEdge = blocked.some((node, index) => index > 0
    && CruiserGame.edgeKey(blocked[index - 1], node) === key);
  assert.equal(usesBlockedEdge, false, "Route nutzt die gesperrte Kante nicht");
  // Wenn alles gesperrt ist, faellt das Routing auf den Normalfall zurueck.
  for (const edge of CruiserGame.EDGES) {
    state.closures[CruiserGame.edgeKey(edge.a, edge.b)] = state.time + 60;
  }
  const desperate = CruiserGame.shortestPath("base", "rad1", (k) => CruiserGame.isEdgeClosed(state, k));
  assert.ok(Array.isArray(desperate), "Routing bleibt funktionsfaehig");
});

test("Regel: Kein U-Turn — pickNextNode waehlt nie die Ankunfts-Kante", () => {
  const state = CruiserGame.createState();
  const car = state.cars[0];
  car.status = CruiserGame.STATUS.OUT;
  car.from = "wild";
  car.to = "ruine";
  car.sensors = ["tire"];
  let seed = 5;
  const rng = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 50; i += 1) {
    const next = CruiserGame.pickNextNode(state, car, rng, "wild");
    assert.notEqual(next, "wild", "niemals zurueck nach wild");
    assert.ok(next === null || CruiserGame.neighbors("ruine").some((o) => o.node === next),
      `gueltiger Nachbar: ${next}`);
  }
});

test("Regel: Warten statt U-Turn, wenn alle Alternativen gesperrt sind", () => {
  const state = CruiserGame.createState();
  const car = state.cars[0];
  car.status = CruiserGame.STATUS.OUT;
  car.from = "wild";
  car.to = "ruine";
  car.sensors = [];
  for (const option of CruiserGame.neighbors("ruine")) {
    if (option.node !== "wild") {
      state.closures[CruiserGame.edgeKey("ruine", option.node)] = state.time + 60;
    }
  }
  const rng = () => 0.5;
  assert.equal(CruiserGame.pickNextNode(state, car, rng, "wild"), null, "kein Weg -> null");
  const started = CruiserGame.tryStartNextLeg(state, car, rng);
  assert.equal(started, false, "Etappe startet nicht");
  assert.equal(car.waiting, true, "Auto wartet");
  assert.equal(car.from, "wild", "Ankunfts-Kante bleibt fuer die Regel erhalten");
  // Sperren aufheben -> Weiterfahrt, weiterhin ohne U-Turn.
  state.closures = {};
  const resumed = CruiserGame.tryStartNextLeg(state, car, rng);
  assert.equal(resumed, true, "weiterfahren nach Oeffnen");
  assert.equal(car.waiting, false);
  assert.notEqual(car.to, "wild", "auch beim Start kein U-Turn");
});

test("Regel: Returning faehrt ohne U-Turn nach Hause", () => {
  const state = CruiserGame.createState();
  const car = state.cars[0];
  car.status = CruiserGame.STATUS.RETURNING;
  car.from = "base";
  car.to = "pass"; // Direktweg waere pass->base = U-Turn
  car.sensors = [];
  const next = CruiserGame.pickNextNode(state, car, () => 0.3, "base");
  assert.notEqual(next, "base", "kein U-Turn auf der Ankunfts-Kante");
  assert.ok(["rad1", "gravel", "mast2"].includes(next), `Alternativroute: ${next}`);
});

test("Gegenverkehr: Treffpunkt, Partner-Erkennung und Vorbeifahrt", () => {
  const state = CruiserGame.createState();
  const [a, b, c] = state.cars;
  a.status = CruiserGame.STATUS.OUT;
  a.from = "base"; a.to = "wild"; a.progress = 0.2;
  b.status = CruiserGame.STATUS.OUT;
  b.from = "wild"; b.to = "base"; b.progress = 0.3;
  c.status = CruiserGame.STATUS.BASE;
  const encounter = CruiserGame.findOncomingEncounter(state);
  assert.ok(encounter, "Begegnung erkannt");
  assert.deepEqual(encounter.carIds, [a.id, b.id]);
  assert.ok(encounter.z < 0 && encounter.z > -45, `Treffpunkt auf der Kante: z=${encounter.z}`);
  assert.equal(CruiserGame.hasOncomingPartner(state, a), true);
  assert.equal(CruiserGame.hasOncomingPartner(state, b), true);
  assert.equal(CruiserGame.hasOncomingPartner(state, c), false);
  // Vorbeifahrt beendet den Gegenverkehr.
  a.progress = 0.8;
  b.progress = 0.5;
  assert.equal(CruiserGame.findOncomingEncounter(state), null, "nach Vorbeifahrt keiner mehr");
  assert.equal(CruiserGame.hasOncomingPartner(state, a), false);
});

test("Gegenverkehr bremst die Autos (Faktor 0.6)", () => {
  const rng = () => 0.5;
  const solo = CruiserGame.createState();
  const soloCar = solo.cars[0];
  soloCar.status = CruiserGame.STATUS.OUT;
  soloCar.from = "base"; soloCar.to = "wild"; soloCar.progress = 0.2;
  CruiserGame.update(solo, 0.1, rng);
  const soloDelta = soloCar.progress - 0.2;
  const pair = CruiserGame.createState();
  const [pa, pb] = pair.cars;
  pa.status = CruiserGame.STATUS.OUT;
  pa.from = "base"; pa.to = "wild"; pa.progress = 0.2;
  pb.status = CruiserGame.STATUS.OUT;
  pb.from = "wild"; pb.to = "base"; pb.progress = 0.3;
  CruiserGame.update(pair, 0.1, rng);
  const pairDelta = pa.progress - 0.2;
  const ratio = pairDelta / soloDelta;
  assert.ok(ratio > 0.5 && ratio < 0.7, `Bremsverhaeltnis ${ratio.toFixed(2)} ~ 0.6`);
});

test("Laser zielt bei Gegenverkehr sofort auf den Treffpunkt", () => {
  const state = CruiserGame.createState();
  const [a, b] = state.cars;
  a.status = CruiserGame.STATUS.OUT;
  a.from = "base"; a.to = "wild"; a.progress = 0.2;
  b.status = CruiserGame.STATUS.OUT;
  b.from = "wild"; b.to = "base"; b.progress = 0.3;
  state.laser.nextAt = 999; // waere eigentlich noch lange nicht faellig
  CruiserGame.update(state, 0.1, () => 0.5);
  assert.ok(state.laser.active, "Laser trotz späterem nextAt sofort aktiv");
  assert.equal(state.laser.active.target.encounter, true, "Treffpunkt als Ziel");
  assert.ok(state.laser.active.target.z < 0 && state.laser.active.target.z > -45,
    `Ziel auf der Kante: z=${state.laser.active.target.z}`);
  const snapshot = CruiserGame.getSnapshot(state);
  assert.equal(snapshot.laser.encounter, true, "Snapshot meldet Encounter-Ziel");
  assert.ok(snapshot.oncoming, "Snapshot enthaelt oncoming");
});

test("Regel: Auch die Abfahrt von der Basis meidete Ankunfts-Kante", () => {
  const state = CruiserGame.createState();
  const car = state.cars[0];
  // Auto kommt von "sand" an der Basis an und liefert ab.
  car.status = CruiserGame.STATUS.RETURNING;
  car.from = "sand";
  car.to = "base";
  car.progress = 1;
  car.cargo = 50;
  car.cargoValue = 120;
  isolateCar(state, car.id);
  const rng = () => 0.4;
  CruiserGame.update(state, 0.1, rng); // Ankunft -> Download in der Garage
  assert.equal(car.status, CruiserGame.STATUS.DOWNLOADING, "lädt zunächst in der Garage");
  assert.equal(car.arrivedFrom, "sand", "Ankunfts-Kante gemerkt");
  // Service ablaufen lassen -> Abfahrt.
  for (let i = 0; i < 80; i += 1) {
    CruiserGame.update(state, 0.1, rng);
    if (car.status === CruiserGame.STATUS.OUT) {
      break;
    }
  }
  assert.equal(car.status, CruiserGame.STATUS.OUT, "wieder unterwegs");
  assert.notEqual(car.to, "sand", "erste Etappe nicht zurueck nach sand");
});

test("Fahrspuren: Gegenverkehr und Knoten haben ausreichenden Abstand", () => {
  const state = CruiserGame.createState();
  const [first, second] = state.cars;
  const forward = CruiserGame.carPointOnEdge(first, "base", "wild", 0.45);
  const backward = CruiserGame.carPointOnEdge(second, "wild", "base", 0.55);
  const distance = Math.hypot(forward.x - backward.x, forward.z - backward.z);
  assert.ok(distance >= CruiserGame.CAR_COLLISION_DISTANCE, `Spurabstand ${distance.toFixed(2)}`);
  const points = state.cars.map((car) => CruiserGame.carPointOnEdge(car, "base", "wild", 0));
  for (let firstIndex = 0; firstIndex < points.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < points.length; secondIndex += 1) {
      const nodeDistance = Math.hypot(
        points[firstIndex].x - points[secondIndex].x,
        points[firstIndex].z - points[secondIndex].z,
      );
      assert.ok(nodeDistance >= CruiserGame.CAR_COLLISION_DISTANCE, `Knotenabstand ${nodeDistance.toFixed(2)}`);
    }
  }
});

test("Gegenverkehr: getrennte Richtspuren lassen beide ohne Blockade vorbei", () => {
  const state = CruiserGame.createState();
  state.weather.endsAt = 999;
  state.laser.nextAt = 999;
  state.nextClosureAt = 999;
  const [first, second] = state.cars;
  first.status = CruiserGame.STATUS.OUT;
  first.from = "base";
  first.to = "wild";
  first.progress = 0.48;
  second.status = CruiserGame.STATUS.OUT;
  second.from = "wild";
  second.to = "base";
  second.progress = 0.48;
  for (const car of [first, second]) {
    const point = CruiserGame.carPointOnEdge(car, car.from, car.to, car.progress);
    car.x = point.x;
    car.z = point.z;
    car.heading = point.heading;
  }
  const initial = [first.progress, second.progress];
  CruiserGame.update(state, 0.05, () => 0.5);
  assert.equal(first.trafficWaiting, false);
  assert.equal(second.trafficWaiting, false);
  assert.ok(first.progress > initial[0]);
  assert.ok(second.progress > initial[1]);
  assert.equal(CruiserGame.getSnapshot(state).cars[1].waiting, false);
  let passed = false;
  let minimumDistance = Infinity;
  for (let index = 0; index < 80; index += 1) {
    CruiserGame.update(state, 0.05, () => 0.5);
    minimumDistance = Math.min(minimumDistance, Math.hypot(first.x - second.x, first.z - second.z));
    if (first.from !== "base" || first.to !== "wild"
      || second.from !== "wild" || second.to !== "base"
      || first.progress + second.progress >= 1) {
      passed = true;
      break;
    }
  }
  assert.equal(passed, true, "beide Autos fahren aneinander vorbei");
  assert.ok(minimumDistance >= 2.9, `Mindestabstand ${minimumDistance}`);
});

test("Flotten-Langlauf: keine Fahrzeugkollisionen und weiterhin Lieferungen", () => {
  const state = CruiserGame.createState();
  let seed = 7;
  const rng = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  let minimumDistance = Infinity;
  let dumps = 0;
  for (let step = 0; step < 1800; step += 1) {
    const events = CruiserGame.update(state, 0.1, rng);
    dumps += events.filter((event) => event.kind === "dump" && event.amount > 0).length;
    const moving = state.cars.filter((car) => car.status === CruiserGame.STATUS.OUT
      || car.status === CruiserGame.STATUS.RETURNING);
    for (let first = 0; first < moving.length; first += 1) {
      for (let second = first + 1; second < moving.length; second += 1) {
        const distance = Math.hypot(
          moving[first].x - moving[second].x,
          moving[first].z - moving[second].z,
        );
        minimumDistance = Math.min(minimumDistance, distance);
      }
    }
  }
  assert.ok(minimumDistance >= 2.9, `kleinster Fahrzeugabstand ${minimumDistance.toFixed(2)}`);
  assert.ok(dumps > 0, "trotz Vorfahrtregeln werden Daten geliefert");
});

test("Reparatur dauert zufaellig 15 bis 30 Sekunden und liefert einen Countdown", () => {
  assert.equal(CruiserGame.repairDurationForRng(() => 0), 15);
  assert.equal(CruiserGame.repairDurationForRng(() => 1), 30);
  assert.equal(CruiserGame.repairDurationForRng(() => 0.5), 22.5);
  const state = CruiserGame.createState();
  const patient = car(state);
  patient.status = CruiserGame.STATUS.OUT;
  patient.x = 0;
  patient.z = -45;
  patient.damage = 95;
  patient.tripTime = 5;
  state.laser.active = {
    satIndex: 0,
    target: { x: 0, z: -45, carId: patient.id },
    phase: "warning",
    endsAt: state.time + 0.05,
  };
  const events = CruiserGame.update(state, 0.1, constant(0.5));
  assert.equal(patient.status, CruiserGame.STATUS.BROKEN);
  assert.equal(patient.repairDuration, 22.5);
  assert.ok(events.some((event) => event.kind === "broken" && event.secondsLeft === 23));
  const snapshot = CruiserGame.getSnapshot(state).cars.find((entry) => entry.id === patient.id);
  assert.equal(snapshot.repairSecondsLeft, 23);
  assert.equal(snapshot.repairDuration, 22.5);
  assert.ok(snapshot.repairProgress >= 0 && snapshot.repairProgress < 0.02);
});

test("Werkstatt-Regel: nur ein Auto gleichzeitig kaputt, andere fahren schadensbegrenzt zurück", () => {
  const state = CruiserGame.createState();
  const [broken, returning] = state.cars;
  broken.status = CruiserGame.STATUS.BROKEN;
  broken.repairTimer = 20;
  broken.repairDuration = 20;
  broken.x = 1000;
  broken.z = 1000;
  returning.status = CruiserGame.STATUS.OUT;
  returning.from = "wild";
  returning.to = "rad1";
  returning.progress = 0.5;
  returning.x = 0;
  returning.z = -45;
  returning.damage = 95;
  returning.tripTime = 5;
  state.laser.active = {
    satIndex: 0,
    target: { x: 0, z: -45, carId: returning.id },
    phase: "warning",
    endsAt: state.time + 0.05,
  };
  CruiserGame.update(state, 0.1, constant(0.5));
  assert.equal(returning.status, CruiserGame.STATUS.RETURNING);
  assert.equal(returning.damage, CruiserGame.RETURN_DAMAGE);
  assert.equal(state.cars.filter((entry) => entry.status === CruiserGame.STATUS.BROKEN
    || entry.status === CruiserGame.STATUS.DESTROYED).length, 1);
  assert.ok(broken.repairTimer < 20, "bestehende Reparatur wird nicht neu gestartet");
});

test("Gestaffelte Basisdienste lassen frühestens nach einer Sekunde ein Auto fahren", () => {
  const state = CruiserGame.createState();
  state.weather.endsAt = 999;
  state.laser.nextAt = 999;
  state.nextClosureAt = 999;
  run(state, 1.1, constant(0.5));
  assert.ok(state.cars.some((entry) => entry.status === CruiserGame.STATUS.OUT
    || entry.status === CruiserGame.STATUS.RETURNING));
});

test("Anti-Deadlock: 15 Langläufe bleiben kollisionsfrei und in Bewegung", () => {
  let sawReroute = false;
  let sawTrafficWait = false;
  for (const seedValue of [1, 2, 3, 4, 5, 6, 7, 11, 22, 33, 42, 44, 55, 99, 12345]) {
    const state = CruiserGame.createState();
    let seed = seedValue;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const waits = new Map();
    let zeroActive = 0;
    let zeroMoving = 0;
    let maxZeroActive = 0;
    let maxZeroMoving = 0;
    let maxWait = 0;
    let maxUnavailable = 0;
    let minimumDistance = Infinity;
    let dumps = 0;
    for (let step = 0; step < 3000; step += 1) {
      const events = CruiserGame.update(state, 0.1, rng);
      dumps += events.filter((event) => event.kind === "dump" && event.amount > 0).length;
      sawReroute = sawReroute || events.some((event) => event.kind === "reroute");
      sawTrafficWait = sawTrafficWait || state.cars.some((entry) => entry.trafficWaiting);
      const operational = state.cars.filter((entry) => entry.status === CruiserGame.STATUS.OUT
        || entry.status === CruiserGame.STATUS.RETURNING);
      const moving = operational.filter((entry) => !entry.waiting && !entry.trafficWaiting);
      if (state.time > 5) {
        zeroActive = operational.length === 0 ? zeroActive + 0.1 : 0;
        zeroMoving = moving.length === 0 ? zeroMoving + 0.1 : 0;
        maxZeroActive = Math.max(maxZeroActive, zeroActive);
        maxZeroMoving = Math.max(maxZeroMoving, zeroMoving);
      }
      maxUnavailable = Math.max(maxUnavailable, state.cars.filter((entry) => entry.status === CruiserGame.STATUS.BROKEN
        || entry.status === CruiserGame.STATUS.DESTROYED).length);
      for (const entry of operational) {
        const blocker = CruiserGame.findCar(state, entry.trafficBlockerId);
        const blockedByTraffic = !blocker || blocker.status === CruiserGame.STATUS.OUT
          || blocker.status === CruiserGame.STATUS.RETURNING;
        if ((entry.waiting || entry.trafficWaiting) && blockedByTraffic) {
          waits.set(entry.id, (waits.get(entry.id) || 0) + 0.1);
          maxWait = Math.max(maxWait, waits.get(entry.id));
        } else {
          waits.set(entry.id, 0);
        }
      }
      for (let first = 0; first < operational.length; first += 1) {
        for (let second = first + 1; second < operational.length; second += 1) {
          minimumDistance = Math.min(minimumDistance, Math.hypot(
            operational[first].x - operational[second].x,
            operational[first].z - operational[second].z,
          ));
        }
      }
    }
    assert.ok(maxZeroActive <= 3, `Seed ${seedValue}: aktive Flotte fehlt ${maxZeroActive}s`);
    assert.ok(maxZeroMoving <= 3, `Seed ${seedValue}: keine Bewegung für ${maxZeroMoving}s`);
    assert.ok(maxWait <= 4.5, `Seed ${seedValue}: Einzelwartezeit ${maxWait}s`);
    assert.ok(maxUnavailable <= 1, `Seed ${seedValue}: zu viele Werkstattautos`);
    assert.ok(!Number.isFinite(minimumDistance) || minimumDistance >= 2.9,
      `Seed ${seedValue}: Mindestabstand ${minimumDistance}`);
    assert.ok(dumps > 0, `Seed ${seedValue}: keine Lieferung`);
  }
  assert.equal(sawReroute, true, "Anti-Deadlock-Routenwechsel werden tatsächlich genutzt");
  assert.equal(sawTrafficWait, true, "Kreuzungswartezeiten werden tatsächlich genutzt");
});
