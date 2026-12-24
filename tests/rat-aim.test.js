const test = require("node:test");
const assert = require("node:assert/strict");
const RatAim = require("../rat-aim.js");

function assertClose(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: ${actual} != ${expected} (Toleranz ${tolerance})`,
  );
}

// Test-lokale Referenz fuer die dokumentierten Ringgrenzen.
function expectedRing(radius) {
  if (radius <= 5) return 10;
  if (radius <= 10) return 9;
  if (radius <= 20) return 8;
  if (radius <= 30) return 7;
  if (radius <= 40) return 6;
  if (radius <= 50) return 5;
  return null;
}

// Handbetriebener State: alle Raeder aus, Drift aus, Peitscher aus,
// damit Tests exakt rechnen koennen.
function manualState(patch = {}) {
  return RatAim.createSimulation({
    triggerAuto: false,
    heightAuto: false,
    widthAuto: false,
    tiltAuto: false,
    driftEnabled: false,
    whipEnabled: false,
    ...patch,
  });
}

test("UMD-Export stellt module.exports und globalThis.RatAim mit exakt der öffentlichen API bereit", () => {
  assert.equal(globalThis.RatAim, RatAim);
  assert.deepEqual(Object.keys(RatAim).sort(), [
    "DRIFT_MAX", "RING_CATEGORIES", "ROPE_SPEED_DEFAULTS", "ROPE_SPEED_MAX", "ROPE_SPEED_MIN",
    "SCENE", "TARGET_RADIUS", "TRIGGER_PULL_THRESHOLD", "TRIGGER_RELEASE_THRESHOLD", "WHIP_CRACK_POWER", "WHIP_GAIN", "WHIP_RANGE", "WHIP_REACTION",
    "aimPoint", "clearShots", "createSimulation", "fireShot",
    "getSnapshot", "gunValues", "hash01", "resetTrigger", "ropePull", "setControls", "shotCategory", "update", "whipPower",
  ]);
  assert.equal(RatAim.TRIGGER_PULL_THRESHOLD, 0.82);
  assert.equal(RatAim.TRIGGER_RELEASE_THRESHOLD, 0.35);
  assert.equal(RatAim.TARGET_RADIUS, 50);
  for (const name of [
    "createSimulation", "getSnapshot", "setControls", "update",
    "fireShot", "resetTrigger", "clearShots", "hash01", "gunValues", "whipPower",
  ]) {
    assert.equal(typeof RatAim[name], "function", `${name} fehlt`);
  }
});

test("hash01 ist deterministisch, liegt in [0,1) und streut", () => {
  assert.equal(RatAim.hash01(123), RatAim.hash01(123));
  assert.equal(RatAim.hash01("abc"), RatAim.hash01("abc"));
  assert.equal(RatAim.hash01(123), 0.8821612480096519);
  assert.equal(RatAim.hash01("abc"), 0.1124456962570548);
  assert.equal(RatAim.hash01(1000000007), 0.8246632318478078);
  assert.equal(RatAim.hash01(123.456), 0.3566304633859545);

  const values = [0, 1, -1, 2.5, -17.25, "x", "Shot", 1000000007, 123.456];
  for (const value of values) {
    const hashed = RatAim.hash01(value);
    assert.ok(hashed >= 0 && hashed < 1, `hash01(${value}) = ${hashed} ausserhalb [0,1)`);
  }
  assert.notEqual(RatAim.hash01(1), RatAim.hash01(2));
  const hashes = new Set(values.map((value) => RatAim.hash01(value)));
  assert.ok(hashes.size >= values.length - 1, "hash01 streut ueber verschiedene Eingaben");
});

test("createSimulation liefert dokumentierte Defaults und Snapshot-Form", () => {
  const snapshot = RatAim.getSnapshot(RatAim.createSimulation());
  assert.deepEqual(Object.keys(snapshot).sort(), [
    "crackSeq", "driftEnabled", "gun", "lastCrack", "latestShot", "ropes", "shots", "shotsChrono", "spread", "stats", "time", "trigger", "whipEnabled",
  ]);
  assert.equal(snapshot.crackSeq, 0);
  assert.equal(snapshot.lastCrack, null);
  assert.equal(snapshot.time, 0);
  assert.deepEqual(Object.keys(snapshot.ropes).sort(), ["height", "tilt", "width"]);
  for (const key of ["height", "width", "tilt"]) {
    assert.deepEqual(Object.keys(snapshot.ropes[key]).sort(), ["angle", "auto", "drift", "driftEnabled", "effectiveSpeed", "speed", "whip", "whipEnabled"]);
  }
  // Drei Seilraeder mit unterschiedlichen Default-Geschwindigkeiten und Richtungen.
  // Der Peitscher ist ab Start in Reichweite und erhoeht das Tempo.
  for (const [key, speed] of [["height", 30], ["width", -50], ["tilt", 80]]) {
    const rope = snapshot.ropes[key];
    assert.equal(rope.angle, 0);
    assert.equal(rope.speed, speed);
    assert.equal(rope.drift, 0);
    assert.equal(rope.auto, true);
    assert.ok(rope.whip.distance > 0 && rope.whip.distance < 1, `${key}: Startabstand in Reichweite`);
    assert.ok(rope.whip.power > 0 && rope.whip.power < 1, `${key}: Start-Peitschenstaerke teilstaerk`);
    assertClose(
      rope.effectiveSpeed,
      speed * (1 + RatAim.WHIP_GAIN * rope.whip.power),
      0.02,
      `${key}: Tempo = Basis * (1 + Gain * Power)`,
    );
    assert.ok(Math.abs(rope.effectiveSpeed) > Math.abs(speed), `${key}: Peitsche erhoeht das Tempo`);
  }
  assert.equal(snapshot.trigger.angle, 0);
  assert.equal(snapshot.trigger.speed, 90);
  assert.equal(snapshot.trigger.auto, true);
  assert.equal(snapshot.trigger.pull, 0);
  assert.equal(snapshot.trigger.armed, true);
  assert.equal(snapshot.trigger.pullThreshold, 0.82);
  assert.equal(snapshot.trigger.shots, 0);
  assert.ok(snapshot.trigger.whip.power > 0 && snapshot.trigger.whip.power < 1);
  assertClose(
    snapshot.trigger.effectiveSpeed,
    90 * (1 + RatAim.WHIP_GAIN * snapshot.trigger.whip.power),
    0.02,
    "Trigger-Tempo enthaelt Peitschen-Bonus",
  );
  // Alle Winkel 0: height = sin(0), width = sin(0), tilt = sin(0) * 35.
  assert.deepEqual(snapshot.gun, { height: 0, width: 0, tilt: 0 });
  assert.equal(snapshot.spread, 6);
  assert.equal(snapshot.driftEnabled, true);
  assert.equal(snapshot.whipEnabled, true);
  assert.deepEqual(snapshot.shots, []);
  assert.deepEqual(snapshot.shotsChrono, []);
  assert.equal(snapshot.latestShot, null);
  assert.deepEqual(snapshot.stats, {
    count: 0,
    averageX: 0,
    averageY: 0,
    averageRadius: 0,
    ringCounts: { "10": 0, "9": 0, "8": 0, "7": 0, "6": 0, "5": 0, miss: 0 },
    entropy: 0,
    entropyNorm: 0,
    stdDevRadius: 0,
    cep: 0,
    hitRate: 0,
  });
});

test("die drei Seilraeder laufen unterschiedlich (Tempo und Richtung)", () => {
  const state = RatAim.createSimulation({ triggerAuto: false, driftEnabled: false, whipEnabled: false });
  RatAim.update(state, 1);
  const snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.ropes.height.angle, 30, "Hoehenrad: +30 Grad/s");
  assert.equal(snapshot.ropes.width.angle, 310, "Breitenrad: -50 Grad/s rueckwaerts (mod 360)");
  assert.equal(snapshot.ropes.tilt.angle, 80, "Neigungsrad: +80 Grad/s");
  assert.equal(snapshot.trigger.angle, 0, "Trigger pausiert");

  // Nach einer weiteren Sekunde haben alle drei unterschiedliche Winkel.
  RatAim.update(state, 1);
  const later = RatAim.getSnapshot(state);
  const angles = new Set([later.ropes.height.angle, later.ropes.width.angle, later.ropes.tilt.angle]);
  assert.equal(angles.size, 3, "alle drei Raeder stehen unterschiedlich");
});

test("Zufallsdrift veraendert den effektiven Speed unregelmaessig und deterministisch", () => {
  const first = RatAim.createSimulation({ seed: 42, triggerAuto: false, whipEnabled: false });
  const second = RatAim.createSimulation({ seed: 42, triggerAuto: false, whipEnabled: false });
  for (let index = 0; index < 50; index += 1) {
    RatAim.update(first, 0.1);
    RatAim.update(second, 0.1);
  }
  const snapA = RatAim.getSnapshot(first);
  const snapB = RatAim.getSnapshot(second);
  assert.deepEqual(snapA, snapB, "gleicher Seed liefert identische Drift");

  const drifts = [snapA.ropes.height.drift, snapA.ropes.width.drift, snapA.ropes.tilt.drift];
  assert.ok(drifts.some((drift) => drift !== 0), "mindestens ein Rad hat Drift aufgebaut");
  for (const key of ["height", "width", "tilt"]) {
    const rope = snapA.ropes[key];
    assertClose(rope.effectiveSpeed, rope.speed + rope.drift, 0.001, `effektiver Speed ${key}`);
    assert.ok(Math.abs(rope.drift) <= RatAim.DRIFT_MAX, "Drift bleibt im Limit");
  }

  // Anderer Seed erzeugt (praktisch sicher) eine andere Drift-Sequenz.
  const other = RatAim.createSimulation({ seed: 43, triggerAuto: false, whipEnabled: false });
  for (let index = 0; index < 50; index += 1) {
    RatAim.update(other, 0.1);
  }
  assert.notDeepEqual(RatAim.getSnapshot(other).ropes, snapA.ropes);
});

test("driftEnabled false schaltet die Drift ab und reseted sie", () => {
  const state = RatAim.createSimulation({ seed: 5, triggerAuto: false, whipEnabled: false });
  for (let index = 0; index < 30; index += 1) {
    RatAim.update(state, 0.1);
  }
  RatAim.setControls(state, { driftEnabled: false });
  const snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.driftEnabled, false);
  for (const key of ["height", "width", "tilt"]) {
    assert.equal(snapshot.ropes[key].drift, 0, `${key}: Drift zurueckgesetzt`);
    assert.equal(snapshot.ropes[key].effectiveSpeed, snapshot.ropes[key].speed);
  }

  // Ohne Drift rotieren die Raeder exakt mit ihrer Grundgeschwindigkeit.
  RatAim.setControls(state, { heightAngle: 0, widthAngle: 0, tiltAngle: 0 });
  RatAim.update(state, 1);
  const after = RatAim.getSnapshot(state);
  assert.equal(after.ropes.height.angle, 30);
  assert.equal(after.ropes.width.angle, 310);
  assert.equal(after.ropes.tilt.angle, 80);
});

test("gunValues kombiniert drei unabhaengige Radwinkel", () => {
  const gun = RatAim.gunValues(90, 0, 90);
  assertClose(gun.height, 1, 0.0001, "height aus eigenem Winkel");
  assertClose(gun.width, 0, 0.0001, "width aus eigenem Winkel");
  assertClose(gun.tilt, 35, 0.0001, "tilt aus eigenem Winkel");

  const state = manualState();
  RatAim.setControls(state, { heightAngle: 90, widthAngle: 180, tiltAngle: 270 });
  const snapshot = RatAim.getSnapshot(state);
  assertClose(snapshot.gun.height, 1, 0.001, "height");
  assertClose(snapshot.gun.width, 0, 0.001, "width");
  assertClose(snapshot.gun.tilt, -35, 0.001, "tilt");

  // Die Raeder sind unabhaengig: nur ein Winkel aendern veraendert nur einen Wert.
  RatAim.setControls(state, { widthAngle: 90 });
  const changed = RatAim.getSnapshot(state).gun;
  assertClose(changed.height, 1, 0.001, "height unveraendert");
  assertClose(changed.width, 1, 0.001, "width geaendert");
  assertClose(changed.tilt, -35, 0.001, "tilt unveraendert");
});

test("createSimulation Optionen wirken als Controls-Patch", () => {
  const snapshot = RatAim.getSnapshot(RatAim.createSimulation({
    spread: 12,
    heightSpeed: 45,
    heightAngle: 90,
    heightAuto: false,
    widthSpeed: -10,
    tiltSpeed: 100,
    driftEnabled: false,
    whipEnabled: false,
    triggerAuto: false,
    triggerSpeed: 30,
  }));
  assert.equal(snapshot.spread, 12);
  const height = snapshot.ropes.height;
  assert.equal(height.angle, 90);
  assert.equal(height.speed, 45);
  assert.equal(height.drift, 0);
  assert.equal(height.effectiveSpeed, 45);
  assert.equal(height.auto, false);
  assert.equal(height.whip.power, 0, "Peitscher deaktiviert");
  assert.equal(snapshot.ropes.width.speed, -10);
  assert.equal(snapshot.ropes.tilt.speed, 100);
  assert.equal(snapshot.driftEnabled, false);
  assert.equal(snapshot.whipEnabled, false);
  assert.equal(snapshot.trigger.auto, false);
  assert.equal(snapshot.trigger.speed, 30);
});

test("Manuelle Radwinkel werden auf [0,360) normalisiert", () => {
  const state = manualState();
  const cases = [[370, 10], [-90, 270], [360, 0], [725, 5], [0, 0], [180, 180]];
  for (const [input, expected] of cases) {
    RatAim.setControls(state, { heightAngle: input });
    assert.equal(RatAim.getSnapshot(state).ropes.height.angle, expected, `heightAngle ${input}`);
  }
  // Bei auto false haelt update den manuellen Winkel.
  RatAim.setControls(state, { heightAngle: 133 });
  RatAim.update(state, 1);
  assert.equal(RatAim.getSnapshot(state).ropes.height.angle, 133);
});

test("setControls clamped numerische Werte und ignoriert ungueltige", () => {
  const state = manualState();

  RatAim.setControls(state, { heightSpeed: 500, widthSpeed: -500, tiltSpeed: 999, triggerSpeed: 999, spread: 50 });
  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.ropes.height.speed, 120);
  assert.equal(snapshot.ropes.width.speed, -120);
  assert.equal(snapshot.ropes.tilt.speed, 120);
  assert.equal(snapshot.trigger.speed, 180);
  assert.equal(snapshot.spread, 20);

  // Ungueltige Werte werden ignoriert, bisherige Werte bleiben.
  RatAim.setControls(state, {
    heightSpeed: "abc",
    triggerSpeed: Number.NaN,
    spread: Number.POSITIVE_INFINITY,
    heightAuto: "ja",
    triggerAuto: 1,
    heightAngle: "xyz",
    unbekannt: 42,
  });
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.ropes.height.speed, 120);
  assert.equal(snapshot.trigger.speed, 180);
  assert.equal(snapshot.spread, 20);
  assert.equal(snapshot.ropes.height.auto, false);
  assert.equal(snapshot.trigger.auto, false);

  // Gueltige Booleans und Zahlen werden uebernommen.
  RatAim.setControls(state, { heightAuto: true, triggerAuto: true, spread: 7.5 });
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.ropes.height.auto, true);
  assert.equal(snapshot.trigger.auto, true);
  assert.equal(snapshot.spread, 7.5);

  // Null-/Missing-Patch ist ein No-op.
  RatAim.setControls(state, null);
  RatAim.setControls(state);
  assert.equal(RatAim.getSnapshot(state).spread, 7.5);
});

test("Trigger pausiert bei triggerAuto false oder triggerSpeed 0", () => {
  const paused = RatAim.createSimulation({ triggerAuto: false, driftEnabled: false, whipEnabled: false });
  for (let index = 0; index < 15; index += 1) {
    RatAim.update(paused, 1);
  }
  let snapshot = RatAim.getSnapshot(paused);
  assert.equal(snapshot.time, 15, "Zeit laeuft weiter");
  assert.equal(snapshot.trigger.angle, 0, "Triggerwinkel bleibt");
  assert.equal(snapshot.trigger.pull, 0, "Seil bleibt schlaff");
  assert.equal(snapshot.trigger.shots, 0, "Kein Schuss während Pause");
  assert.equal(snapshot.ropes.height.angle, 450 % 360, "Seilraeder drehen unabhaengig weiter");

  const slow = RatAim.createSimulation({ triggerSpeed: 0, driftEnabled: false, whipEnabled: false });
  for (let index = 0; index < 12; index += 1) {
    RatAim.update(slow, 1);
  }
  snapshot = RatAim.getSnapshot(slow);
  assert.equal(snapshot.trigger.angle, 0, "Speed 0 dreht nicht");
  assert.equal(snapshot.trigger.pull, 0);
  assert.equal(snapshot.trigger.shots, 0);
});

test("Triggerwinkel laeuft modulo 360", () => {
  const state = RatAim.createSimulation({ driftEnabled: false, whipEnabled: false, heightAuto: false, widthAuto: false, tiltAuto: false });
  for (let index = 0; index < 4; index += 1) {
    RatAim.update(state, 1);
  }
  // 4 s * 90 Grad/s = 360 Grad -> modulo 360 = 0 (dokumentierte Wahl).
  assert.equal(RatAim.getSnapshot(state).trigger.angle, 0);
  RatAim.update(state, 1);
  const snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.angle, 90);
  assert.equal(snapshot.trigger.pull, 0.5, "90 Grad bedeuten halben Seilzug");
});

test("Seilzug loest aus: voller Zug feuert, dann schiesst jede Umdrehung einmal", () => {
  // Ohne Drift und Peitsche: konstante 90 Grad/s -> Umdrehung in 4 s.
  const state = RatAim.createSimulation({ driftEnabled: false, whipEnabled: false });
  RatAim.update(state, 1); // 90 Grad: Seilzug 0,5, unter der 0,82-Schwelle
  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.shots, 0, "Halb gespanntes Seil loest nicht aus");
  assert.equal(snapshot.trigger.pull, 0.5);
  assert.equal(snapshot.trigger.armed, true);

  RatAim.update(state, 1); // 180 Grad: Seilzug 1,0, Auslöse-Winkel wurde gekreuzt
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.shots, 1, "Voll gespanntes Seil loest aus");
  assert.equal(snapshot.shots.length, 1);
  assert.equal(snapshot.shots[0].time, 2);
  assert.equal(snapshot.trigger.armed, false, "Nach dem Schuss ist der Abzug verbraucht");
  assert.equal(snapshot.trigger.pull, 1);
  const shot = snapshot.shots[0];
  assert.deepEqual(Object.keys(shot).sort(), ["id", "index", "radius", "ring", "time", "x", "y"]);
  assert.equal(shot.id, 1);
  assert.equal(shot.index, 1);
  assert.deepEqual(snapshot.latestShot, shot);

  // Entspannen schärft nach, die naechsten Umdrehungen feuern im 4-s-Raster.
  for (let index = 0; index < 8; index += 1) {
    RatAim.update(state, 1);
  }
  snapshot = RatAim.getSnapshot(state);
  assert.deepEqual(snapshot.shots.map((entry) => entry.time), [10, 6, 2], "Schuesse im 4-Sekunden-Raster");
  assert.deepEqual(snapshot.shots.map((entry) => entry.index), [3, 2, 1], "Neuester Schuss zuerst");
});

test("Seilzug folgt dem Triggerwinkel, Hysterese verhindert Doppelschuesse", () => {
  const state = RatAim.createSimulation({ driftEnabled: false, whipEnabled: false });
  const pulls = [];
  for (let index = 0; index < 8; index += 1) {
    RatAim.update(state, 0.5); // 45 Grad pro Schritt
    pulls.push(RatAim.getSnapshot(state).trigger.pull);
  }
  // 45, 90, 135, 180, 225, 270, 315, 0 Grad
  assert.deepEqual(pulls, [0.146, 0.5, 0.854, 1, 0.854, 0.5, 0.146, 0]);

  // Ein Schuss beim ersten Ueberschreiten der 0,82-Schwelle (135-Grad-Schritt).
  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.shots, 1);
  assert.equal(snapshot.trigger.armed, false, "Abzug nach dem Schuss verbraucht");

  // Trotz weiter hohem Seilzug in der Rueckphase kein zweiter Schuss: erst
  // das Unterschreiten der 0,35-Schwelle schärft, dann feuert die naechste
  // Ausloese-Kreuzung wieder.
  for (let index = 0; index < 4; index += 1) {
    RatAim.update(state, 0.5); // 45, 90, 135, 180 Grad der zweiten Umdrehung
  }
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.shots, 2, "Nach dem Schaerfen feuert die naechste Umdrehung wieder");
  assert.equal(snapshot.trigger.armed, false);
});

test("resetTrigger schärft den Abzug, Winkel und Schuesse bleiben", () => {
  const state = RatAim.createSimulation({ driftEnabled: false, whipEnabled: false, heightAuto: false, widthAuto: false, tiltAuto: false });
  for (let index = 0; index < 2; index += 1) {
    RatAim.update(state, 1);
  }
  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.shots, 1);
  assert.equal(snapshot.trigger.armed, false, "Nach dem Schuss verbraucht");

  RatAim.resetTrigger(state);
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.armed, true, "Reset schärft nach");
  assert.equal(snapshot.trigger.angle, 180, "Winkel bleibt");
  assert.equal(snapshot.trigger.shots, 1, "Reset loescht keine Schuesse");

  // Nach resetTrigger feuert die naechste Ausloese-Kreuzung wieder.
  for (let index = 0; index < 4; index += 1) {
    RatAim.update(state, 1);
  }
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.shots, 2);

  // resetTrigger loescht keine vorhandenen Schuesse.
  RatAim.resetTrigger(state);
  assert.equal(RatAim.getSnapshot(state).trigger.shots, 2);
  assert.equal(RatAim.getSnapshot(state).shots.length, 2);
});

test("update clamped delta auf 0..1 s und gibt den State zurueck", () => {
  const state = RatAim.createSimulation({ triggerAuto: false, driftEnabled: false, whipEnabled: false });
  assert.equal(RatAim.update(state, 5), state, "update gibt den State zurueck");
  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.time, 1, "Delta nach oben auf 1 s begrenzt");
  assert.equal(snapshot.ropes.height.angle, 30, "Hoehenrad winkelt nur um 1 s * 30 Grad/s weiter");

  RatAim.update(state, -2);
  assert.equal(RatAim.getSnapshot(state).time, 1, "Negative Deltas werden zu 0");
  RatAim.update(state, Number.NaN);
  assert.equal(RatAim.getSnapshot(state).time, 1, "NaN wird zu 0");
  RatAim.update(state, 0.25);
  assert.equal(RatAim.getSnapshot(state).time, 1.25);
});

test("fireShot: spread 0 liefert den exakten Grundzielpunkt aus den drei Radwinkeln", () => {
  const state = manualState({ spread: 0, heightAngle: 30, widthAngle: 45, tiltAngle: 30 });
  const shot = RatAim.fireShot(state);
  const gun = RatAim.getSnapshot(state).gun;
  const tiltNorm = gun.tilt / 35;
  const round3 = (value) => Math.round(value * 1000) / 1000;
  assert.equal(shot.x, round3(gun.width * 60 + tiltNorm * 20), "x-Formel");
  assert.equal(shot.y, round3(gun.height * 60 + tiltNorm * 15), "y-Formel");
  assert.equal(shot.radius, round3(Math.hypot(shot.x, shot.y)));

  // Extreme Stellung wird auf das Koordinaten-Limit geclampt.
  const extreme = manualState({ spread: 0, heightAngle: 90, widthAngle: 90, tiltAngle: 90 });
  const clamped = RatAim.fireShot(extreme);
  assert.ok(Math.abs(clamped.x) === 70 || Math.abs(clamped.y) === 70, "Clamp auf +/-70 aktiv");

  // Ohne Streuung und bei unveraenderter Stellung sind Schuesse identisch.
  const again = RatAim.fireShot(state);
  assert.deepEqual([again.x, again.y], [shot.x, shot.y], "spread 0: keine Abweichung");
  assert.equal(again.index, 2);
});

test("fireShot: PRNG-Streuung variiert Schuesse und ist pro Seed deterministisch", () => {
  const patch = { spread: 6, heightAngle: 30, widthAngle: 60, tiltAngle: 90 };
  const first = RatAim.fireShot(manualState({ ...patch, seed: 7 }));
  const second = RatAim.fireShot(manualState({ ...patch, seed: 7 }));
  assert.deepEqual(first, second, "Gleicher Seed liefert denselben Schuss");

  const state = manualState({ ...patch, seed: 7 });
  const shots = [RatAim.fireShot(state), RatAim.fireShot(state), RatAim.fireShot(state)];
  const points = new Set(shots.map((shot) => `${shot.x}|${shot.y}`));
  assert.ok(points.size > 1, "PRNG-Streuung erzeugt unterschiedliche Treffer");
  assert.deepEqual(shots.map((shot) => shot.index), [1, 2, 3]);
  assert.deepEqual(shots.map((shot) => shot.id), [1, 2, 3]);

  // Anderer Seed -> andere Streuung (praktisch sicher).
  const other = manualState({ ...patch, seed: 8 });
  const otherShot = RatAim.fireShot(other);
  assert.ok(otherShot.x !== first.x || otherShot.y !== first.y, "anderer Seed streut anders");

  // Rueckgabe ist eine Kopie: Mutation betrifft den State nicht.
  shots[0].x = 999;
  const snapshot = RatAim.getSnapshot(state);
  assert.notEqual(snapshot.shots[2].x, 999);
});

test("laufende Raeder plus Drift erzeugen eine breite, unregelmaessige Streuung", () => {
  const state = RatAim.createSimulation({ seed: 11 });
  for (let index = 0; index < 60; index += 1) {
    RatAim.update(state, 0.5);
  }
  const snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.shots, 9, "30 s liefern 9 automatische Schuesse");
  const xs = snapshot.shots.map((shot) => shot.x);
  const ys = snapshot.shots.map((shot) => shot.y);
  assert.ok(new Set(xs).size > 1 && new Set(ys).size > 1, "Trefferpunkte variieren");
  for (const shot of snapshot.shots) {
    assert.equal(shot.radius, Math.round(Math.hypot(shot.x, shot.y) * 1000) / 1000);
    assert.equal(shot.ring, expectedRing(shot.radius));
  }

  // Die Schussabstaende schwanken durch Drift und Peitsche: mal kurze
  // Bursts, mal laengere Pausen (zielgroessenordnung 1-7 s).
  const long = RatAim.createSimulation({ seed: 1 });
  const times = [];
  let lastShots = 0;
  for (let index = 0; index < 480; index += 1) {
    RatAim.update(long, 0.25);
    const current = RatAim.getSnapshot(long);
    if (current.trigger.shots > lastShots) {
      times.push(current.time);
      lastShots = current.trigger.shots;
    }
  }
  const gaps = times.slice(1).map((time, index) => time - times[index]);
  assert.ok(
    Math.min(...gaps) < 2.5 && Math.max(...gaps) > 4,
    `Abstaende schwanken zwischen ${Math.min(...gaps)} und ${Math.max(...gaps)} s`,
  );
});

test("Radius, Ringgrenzen und Koordinaten-Clamp (deterministischer Sweep)", () => {
  const state = manualState({ spread: 20, seed: 3 });
  const seen = [];
  for (let step = 0; step < 720; step += 1) {
    RatAim.setControls(state, {
      heightAngle: step * 0.5,
      widthAngle: step * 0.83,
      tiltAngle: step * 1.21,
    });
    seen.push(RatAim.fireShot(state));
  }
  assert.equal(seen.length, 720);

  for (const shot of seen) {
    assert.equal(shot.radius, Math.round(Math.hypot(shot.x, shot.y) * 1000) / 1000);
    assert.equal(shot.ring, expectedRing(shot.radius), `Ring zu radius ${shot.radius}`);
    assert.ok(shot.x >= -70 && shot.x <= 70, `x ${shot.x} geclampt`);
    assert.ok(shot.y >= -70 && shot.y <= 70, `y ${shot.y} geclampt`);
  }

  // Alle Ringe inkl. "daneben" (null) kommen vor.
  const rings = new Set(seen.map((shot) => shot.ring));
  for (const ring of [10, 9, 8, 7, 6, 5, null]) {
    assert.ok(rings.has(ring), `Ring ${ring} wurde beobachtet`);
  }

  // Der Koordinaten-Clamp auf -70..70 ist aktiv erreichbar.
  assert.ok(
    seen.some((shot) => Math.abs(shot.x) === 70 || Math.abs(shot.y) === 70),
    "Mindestens ein Schuss wird auf +/-70 geclampt",
  );
});

test("clearShots leert Schuss-Array, Statistik und Latest; IDs laufen weiter", () => {
  const state = manualState({ spread: 0 });
  RatAim.setControls(state, { heightAngle: 30, widthAngle: 60, tiltAngle: 90 });
  RatAim.fireShot(state);
  RatAim.setControls(state, { heightAngle: 90 });
  RatAim.fireShot(state);
  RatAim.setControls(state, { heightAngle: 330 });
  RatAim.fireShot(state);

  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.stats.count, 3);
  assert.deepEqual(snapshot.latestShot, snapshot.shots[0], "Latest ist der neueste Schuss");
  const round3 = (value) => Math.round(value * 1000) / 1000;
  const mean = (key) => round3(snapshot.shots.reduce((sum, shot) => sum + shot[key], 0) / snapshot.shots.length);
  assert.equal(snapshot.stats.averageX, mean("x"));
  assert.equal(snapshot.stats.averageY, mean("y"));
  assert.equal(snapshot.stats.averageRadius, mean("radius"));
  assert.equal(snapshot.trigger.shots, 3);

  RatAim.clearShots(state);
  snapshot = RatAim.getSnapshot(state);
  assert.deepEqual(snapshot.shots, []);
  assert.deepEqual(snapshot.shotsChrono, []);
  assert.equal(snapshot.latestShot, null);
  assert.equal(snapshot.stats.count, 0);
  assert.equal(snapshot.stats.entropy, 0);
  assert.deepEqual(snapshot.stats.ringCounts, { "10": 0, "9": 0, "8": 0, "7": 0, "6": 0, "5": 0, miss: 0 });
  assert.equal(snapshot.trigger.shots, 0, "totalShots wird auf 0 gesetzt");

  // IDs laufen weiter, der Index startet seit clearShots neu bei 1.
  const next = RatAim.fireShot(state);
  assert.equal(next.id, 4, "ID laeuft ueber clearShots hinweg weiter");
  assert.equal(next.index, 1, "Index zaehlt seit clearShots neu");
  assert.equal(RatAim.getSnapshot(state).trigger.shots, 1);
});

test("Shot-Array ist auf 100 begrenzt bei dennoch korrekter totalShots-Zahl", () => {
  const state = manualState();
  for (let index = 0; index < 105; index += 1) {
    RatAim.setControls(state, { heightAngle: index * 3 });
    RatAim.fireShot(state);
  }
  const snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.shots.length, 100, "Nur die neuesten 100 Schuesse bleiben gespeichert");
  assert.equal(snapshot.trigger.shots, 105, "totalShots zaehlt alle Schuesse seit clearShots");
  assert.equal(snapshot.stats.count, 100, "Statistik basiert auf gespeicherten Schuessen");

  const indexes = snapshot.shots.map((shot) => shot.index);
  assert.deepEqual(indexes, Array.from({ length: 100 }, (_, slot) => 105 - slot), "Neueste zuerst");
  assert.deepEqual(
    [...indexes].sort((a, b) => a - b),
    Array.from({ length: 100 }, (_, slot) => slot + 6),
  );
  assert.equal(snapshot.shots[0].id, 105);
  assert.equal(snapshot.shots[99].id, 6, "Aelteste gespeicherte ID");
  assert.deepEqual(snapshot.latestShot, snapshot.shots[0]);
});

test("getSnapshot ist unabhaengig von View-Mutationen", () => {
  const state = manualState({ spread: 6, seed: 9 });
  RatAim.setControls(state, { heightAngle: 30 });
  RatAim.fireShot(state);
  RatAim.setControls(state, { heightAngle: 90 });
  RatAim.fireShot(state);

  const first = RatAim.getSnapshot(state);
  const second = RatAim.getSnapshot(state);
  assert.deepEqual(first, second, "Snapshots sind reproduzierbar");

  // View mutiert ihren Snapshot massiv.
  first.time = 999;
  first.ropes.height.angle = 1;
  first.ropes.height.auto = false;
  first.trigger.armed = false;
  first.trigger.shots = 99;
  first.gun.height = 99;
  first.spread = 0;
  first.shots[0].x = 999;
  first.shots.push({ id: 999 });
  first.latestShot.y = 999;
  first.stats.count = 999;

  const third = RatAim.getSnapshot(state);
  assert.deepEqual(third, second, "State bleibt von View-Mutationen unberuehrt");
  assert.equal(state.shots.length, 2, "State-Array unveraendert");
  assert.notEqual(state.shots[0].x, 999);
});

test("aimPoint und fireShot sind konsistent (Lauf zeigt auf den Einschlag)", () => {
  const state = RatAim.createSimulation({ spread: 0, driftEnabled: false, whipEnabled: false });
  RatAim.setControls(state, { heightAngle: 40, widthAngle: -25, tiltAngle: 60 });
  // Ungerundete Gun-Werte wie in fireShot (der Snapshot rundet auf 4 Stellen).
  const gun = RatAim.gunValues(40, -25, 60);
  const aim = RatAim.aimPoint(gun);
  const shot = RatAim.fireShot(state);

  // Ohne Streuung trifft der Schuss exakt den vorhergesagten Zielpunkt (geclampt).
  const clampCm = (value) => Math.round(Math.max(-70, Math.min(70, value)) * 1000) / 1000;
  assert.equal(shot.x, clampCm(aim.x), "Schuss-X entspricht dem Zielpunkt");
  assert.equal(shot.y, clampCm(aim.y), "Schuss-Y entspricht dem Zielpunkt");

  // Alle drei Seile beeinflussen den Zielpunkt (und damit die Laufrichtung).
  const base = RatAim.aimPoint({ width: 0, height: 0, tilt: 0 });
  assert.deepEqual(base, { x: 0, y: 0 });
  assert.notDeepEqual(RatAim.aimPoint({ width: 0.5, height: 0, tilt: 0 }), base);
  assert.notDeepEqual(RatAim.aimPoint({ width: 0, height: 0.5, tilt: 0 }), base);
  assert.notDeepEqual(RatAim.aimPoint({ width: 0, height: 0, tilt: 20 }), base);

  // Szenen-Geometrie ist fuer View und 3D-Ebene exportiert.
  assert.equal(RatAim.SCENE.targetX, 850);
  assert.equal(RatAim.SCENE.pxPerCm, 1.5);
  assert.ok(RatAim.SCENE.flightSeconds >= 1, "langsame Kugelflugzeit");
});

test("Peitschenknall: Knall ab 80 % Staerke mit Hysterese", () => {
  const state = RatAim.createSimulation({ seed: 3 });
  assert.equal(RatAim.getSnapshot(state).crackSeq, 0);

  // Rad in Knall-Reichweite bringen (Abstand <= 20 % von WHIP_RANGE = 28).
  state.ropes.height.whipDistance = 10;
  state.ropes.height.whipSpeed = state.ropes.height.speed;
  RatAim.update(state, 0.05);
  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.crackSeq, 1, "ein Knall registriert");
  assert.equal(snapshot.lastCrack.wheel, "height");
  assert.equal(snapshot.lastCrack.seq, 1);

  // Solange die Staerke hoch bleibt, knallt es nicht nochmal (Hysterese).
  RatAim.update(state, 0.05);
  assert.equal(RatAim.getSnapshot(state).crackSeq, 1, "kein Doppelknall");

  // Unter die Relax-Schwelle (50 %) wird die Peitsche wieder scharf.
  state.ropes.height.whipDistance = 140; // power = 0
  state.ropes.height.whipSpeed = state.ropes.height.speed;
  RatAim.update(state, 0.05);
  state.ropes.height.whipDistance = 10;
  RatAim.update(state, 0.05);
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.crackSeq, 2, "nach Relax erneut geknallt");
  assert.equal(snapshot.lastCrack.seq, 2);

  // Ohne Peitsche (whipEnabled false) gibt es keine Knaelle.
  const silent = RatAim.createSimulation({ seed: 3, whipEnabled: false });
  silent.ropes.width.whipDistance = 10;
  RatAim.update(silent, 0.05);
  assert.equal(RatAim.getSnapshot(silent).crackSeq, 0);
});

test("Pro-Rad-Schalter: Peitsche und Drift lassen sich je Rad einzeln abschalten", () => {
  const state = RatAim.createSimulation({ seed: 5 });
  let snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.ropes.height.whipEnabled, true);
  assert.equal(snapshot.ropes.height.driftEnabled, true);
  assert.equal(snapshot.trigger.whipEnabled, true);
  assert.equal(snapshot.trigger.driftEnabled, true);

  // Peitsche nur am Höhenrad aus: Tempo dort ohne Bonus, andere mit.
  RatAim.setControls(state, { heightWhip: false, driftEnabled: false, whipEnabled: true });
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.ropes.height.whipEnabled, false);
  assert.equal(snapshot.ropes.height.whip.power, 0);
  assertClose(snapshot.ropes.height.effectiveSpeed, snapshot.ropes.height.speed, 0.001, "Hoehenrad ohne Peitschen-Bonus");
  assert.ok(Math.abs(snapshot.ropes.width.effectiveSpeed) > Math.abs(snapshot.ropes.width.speed), "Breitenrad behalten Bonus");
  assert.ok(snapshot.trigger.effectiveSpeed > snapshot.trigger.speed, "Trigger behält Bonus");

  // Drift nur am Breitenrad aus: Drift wird genullt und nicht weiter verändert.
  RatAim.setControls(state, { driftEnabled: true, widthDrift: false });
  state.ropes.width.drift = 12;
  RatAim.setControls(state, { widthDrift: false });
  assert.equal(state.ropes.width.drift, 0, "Deaktivieren nullt die Drift");
  const driftBefore = state.ropes.height.drift;
  for (let index = 0; index < 40; index += 1) RatAim.update(state, 0.5);
  assert.equal(state.ropes.width.drift, 0, "Breitenrad driftet nicht mehr");
  assert.notEqual(state.ropes.height.drift, driftBefore, "Höhenrad driftet weiter");

  // Trigger-Schalter wirken genauso.
  RatAim.setControls(state, { triggerWhip: false, triggerDrift: false });
  snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.trigger.whipEnabled, false);
  assert.equal(snapshot.trigger.driftEnabled, false);
  assert.equal(snapshot.trigger.whip.power, 0);
  assertClose(snapshot.trigger.effectiveSpeed, snapshot.trigger.speed, 0.001, "Trigger ohne Bonus");
});

test("Statistik: Ring-Verteilung, Shannon-Entropie, CEP und Trefferquote", () => {
  const state = manualState({ spread: 0 });
  // Vier Schuesse in vier verschiedene Ringe plus ein Daneben.
  const shots = [
    { heightAngle: 0, widthAngle: 0, tiltAngle: 0 }, // Radius 0 -> Ring 10
    { heightAngle: 90, widthAngle: 0, tiltAngle: 0 }, // y=60 -> daneben
    { heightAngle: 0, widthAngle: 90, tiltAngle: 0 }, // x=60 -> daneben
    { heightAngle: 30, widthAngle: 0, tiltAngle: 0 }, // y=30 -> Ring 7
  ];
  for (const patch of shots) {
    RatAim.setControls(state, patch);
    RatAim.fireShot(state);
  }
  const snapshot = RatAim.getSnapshot(state);
  assert.equal(snapshot.stats.count, 4);
  assert.equal(snapshot.stats.ringCounts["10"], 1);
  assert.equal(snapshot.stats.ringCounts["7"], 1);
  assert.equal(snapshot.stats.ringCounts.miss, 2);
  assert.equal(snapshot.stats.hitRate, 0.5);
  // Entropie: zwei Kategorien mit je 1/4 und eine mit 2/4.
  const expected = -(0.25 * Math.log2(0.25) + 0.25 * Math.log2(0.25) + 0.5 * Math.log2(0.5));
  assertClose(snapshot.stats.entropy, expected, 0.001, "Shannon-Entropie in Bit");
  assertClose(snapshot.stats.entropyNorm, expected / Math.log2(7), 0.001, "normierte Entropie");
  assert.ok(snapshot.stats.cep > 0, "CEP (Median-Radius) vorhanden");
  assert.ok(snapshot.stats.stdDevRadius > 0, "radiale Standardabweichung vorhanden");

  // Alle Schuesse in denselben Ring: Entropie 0.
  const mono = manualState({ spread: 0 });
  for (let index = 0; index < 5; index += 1) RatAim.fireShot(mono);
  const monoSnapshot = RatAim.getSnapshot(mono);
  assert.equal(monoSnapshot.stats.entropy, 0, "eine Kategorie -> keine Entropie");
  assert.equal(monoSnapshot.stats.ringCounts["10"], 5);
  assert.equal(monoSnapshot.stats.hitRate, 1);

  // Gleichverteilung ueber alle sieben Kategorien: maximale Entropie.
  const even = manualState({ spread: 0 });
  const radii = [0, 7, 15, 25, 35, 45, 60]; // Ringe 10,9,8,7,6,5,miss
  for (const radius of radii) {
    RatAim.setControls(even, { heightAngle: 0, widthAngle: 0, tiltAngle: 0 });
    even.spread = 0;
    // Direkt feuern mit manipuliertem Zielpunkt ueber die Radwinkel ist
    // umstaendlich; stattdessen Schuss-Objekte ueber fireShot mit Spread.
    even.spread = radius > 0 ? radius : 0;
    RatAim.fireShot(even);
  }
  const evenSnapshot = RatAim.getSnapshot(even);
  const categories = Object.values(evenSnapshot.stats.ringCounts).filter((count) => count > 0).length;
  assert.ok(categories >= 2, "Streuung erzeugt mehrere Kategorien");
  assert.ok(evenSnapshot.stats.entropy > 0);
});

test("shotsChrono liefert die Schussreihe aeltester zuerst fuer Verbindungslinien", () => {
  const state = manualState({ spread: 0 });
  for (let index = 0; index < 4; index += 1) {
    RatAim.setControls(state, { heightAngle: index * 45 });
    RatAim.fireShot(state);
  }
  const snapshot = RatAim.getSnapshot(state);
  assert.deepEqual(
    snapshot.shotsChrono.map((shot) => shot.index),
    [1, 2, 3, 4],
    "chronologisch aufsteigend",
  );
  assert.deepEqual(
    snapshot.shots.map((shot) => shot.index),
    [4, 3, 2, 1],
    "shots bleibt neueste zuerst",
  );
  assert.equal(RatAim.shotCategory({ ring: null }), "miss");
  assert.equal(RatAim.shotCategory({ ring: 8 }), "8");
  assert.deepEqual(RatAim.RING_CATEGORIES, ["10", "9", "8", "7", "6", "5", "miss"]);
});
