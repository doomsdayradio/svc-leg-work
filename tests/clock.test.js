const test = require("node:test");
const assert = require("node:assert/strict");
const {
  HAND_LENGTHS,
  ARC_RADII,
  ANGULAR_SPEEDS,
  getClockAngles,
  getSmallerAngle,
  getAnglePairs,
  getHandTriangleRatio,
  getCardinalDirection,
  getPoint,
  getArcPath,
  getArcMidpoint,
  createPassageCounts,
  countPassages,
  getNextAngleEvent,
  getNextSharedDirection,
  getPassageSummary,
} = require("../clock.js");

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} != ${expected}`);
}

function assertAngles(actual, expected) {
  for (const key of Object.keys(expected)) {
    assertClose(actual[key], expected[key], key);
  }
}

test("setzt alle Zeiger um 0 und 12 Uhr auf null Grad", () => {
  for (const hour of [0, 12]) {
    const angles = getClockAngles(new Date(2026, 0, 1, hour, 0, 0, 0));
    assertAngles(angles, { hour: 0, minute: 0, second: 0 });
    assertAngles(getAnglePairs(angles), { hourMinute: 0, minuteSecond: 0, secondHour: 0 });
  }
});

test("berücksichtigt Minuten, Sekunden und Millisekunden in allen Zeigern", () => {
  const angles = getClockAngles(new Date(2026, 0, 1, 3, 15, 30, 500));

  assertAngles(angles, { hour: 97.75416666666666, minute: 93.05, second: 183 });
  assertAngles(getAnglePairs(angles), {
    hourMinute: 4.704166666666663,
    minuteSecond: 89.95,
    secondHour: 85.24583333333334,
  });
});

test("berechnet die Zwischenwinkel an einer halben Stunde", () => {
  const angles = getClockAngles(new Date(2026, 0, 1, 6, 30, 0, 0));

  assertAngles(angles, { hour: 195, minute: 180, second: 0 });
  assertAngles(getAnglePairs(angles), { hourMinute: 15, minuteSecond: 180, secondHour: 165 });
});

test("verwendet stets den kleineren Winkel und berücksichtigt den 360-Grad-Umbruch", () => {
  assert.equal(getSmallerAngle(350, 10), 20);
  assert.equal(getSmallerAngle(-10, 10), 20);
  assert.equal(getSmallerAngle(0, 180), 180);
  assert.equal(getSmallerAngle(90, 270), 180);
  assert.equal(getSmallerAngle(725, 5), 0);
});

test("berechnet die normierte Dreiecksfläche der drei Zeiger", () => {
  assertClose(getHandTriangleRatio({ hour: 0, minute: 0, second: 0 }), 0, "zusammenfallende Zeiger");
  assertClose(getHandTriangleRatio({ hour: 0, minute: 0, second: 180 }), 0, "kollineare Zeiger");
  assertClose(getHandTriangleRatio({ hour: 0, minute: 120, second: 240 }), 1, "gleichseitig");
  assertClose(getHandTriangleRatio({ hour: 10, minute: 130, second: 250 }), 1, "rotationsinvariant");
  assertClose(
    getHandTriangleRatio({ hour: 0, minute: 90, second: 180 }),
    4 / (3 * Math.sqrt(3)),
    "rechtwinkliges Dreieck",
  );
});

test("ordnet Gradwerte den acht Himmelsrichtungen zu", () => {
  const expected = [
    [0, "N"], [45, "NO"], [90, "O"], [135, "SO"],
    [180, "S"], [225, "SW"], [270, "W"], [315, "NW"], [359, "N"],
  ];

  for (const [angle, short] of expected) {
    assert.equal(getCardinalDirection(angle).short, short);
  }

  assert.equal(getCardinalDirection(22.5).short, "NO");
  assert.equal(getCardinalDirection(337.5).short, "N");
  assert.equal(getCardinalDirection(135).name, "Südost");
});

test("zeichnet einen Bogen im Uhrzeigersinn zwischen zwei Zeigern", () => {
  assert.equal(getArcPath(0, 90, 50), "M 100 50 A 50 50 0 0 1 150 100");
});

test("zeichnet bei mehr als 180 Grad den kürzeren Gegenweg", () => {
  assert.equal(getArcPath(90, 0, 50), "M 150 100 A 50 50 0 0 0 100 50");
  assert.match(getArcPath(350, 10, 50), / A 50 50 0 0 1 /);
  assert.equal(getArcPath(350, 10, 50), getArcPath(-10, 10, 50));
});

test("behandelt identische und gegenüberliegende Zeiger korrekt", () => {
  assert.equal(getArcPath(20, 20, 30), "");
  assert.equal(getArcPath(0, 360, 30), "");
  assert.equal(getArcPath(0, 180, 50), "M 100 50 A 50 50 0 0 1 100 150");
});

test("legt jeden Bogenradius auf oder innerhalb beider beteiligter Zeiger", () => {
  assert.ok(ARC_RADII.hourMinute <= Math.min(HAND_LENGTHS.hour, HAND_LENGTHS.minute));
  assert.ok(ARC_RADII.minuteSecond <= Math.min(HAND_LENGTHS.minute, HAND_LENGTHS.second));
  assert.ok(ARC_RADII.secondHour <= Math.min(HAND_LENGTHS.second, HAND_LENGTHS.hour));
  assert.deepEqual(getPoint(90, HAND_LENGTHS.hour), { x: 142, y: 100 });
});

test("positioniert Bogenwerte auf dem kürzeren Bogen", () => {
  const clockwise = getArcMidpoint(0, 90, 50);
  const counterclockwise = getArcMidpoint(90, 0, 50);
  const wrapped = getArcMidpoint(350, 10, 50);

  assertClose(clockwise.x, 135.35533905932738, "x im Uhrzeigersinn");
  assertClose(clockwise.y, 64.64466094067262, "y im Uhrzeigersinn");
  assertClose(counterclockwise.x, clockwise.x, "x gegen den Uhrzeigersinn");
  assertClose(counterclockwise.y, clockwise.y, "y gegen den Uhrzeigersinn");
  assertClose(wrapped.x, 100, "x am 360-Grad-Umbruch");
  assertClose(wrapped.y, 50, "y am 360-Grad-Umbruch");
});

function sample(date) {
  return { date, angles: getClockAngles(date) };
}

test("zählt Passagen an Zahlenmarken einschließlich der Endgrenze", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const counts = countPassages(sample(start), sample(new Date(start.getTime() + 10_000)));

  assert.equal(counts.second[1], 1);
  assert.equal(counts.second[2], 1);
  assert.equal(counts.second[3], 0);
  assert.equal(counts.second[0], 0);
  assert.ok(counts.hour.every((count) => count === 0));
  assert.ok(counts.minute.every((count) => count === 0));
});

test("zählt mehrere volle Umdrehungen zwischen zwei Frames", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const counts = countPassages(sample(start), sample(new Date(start.getTime() + 3_600_000)));

  assert.equal(counts.hour[1], 1);
  assert.ok(counts.minute.every((count) => count === 1));
  assert.ok(counts.second.every((count) => count === 60));
  assert.equal(counts.second[0], 60, "12 wird pro Umdrehung genau einmal gezählt");
});

test("ignoriert inkonsistente Zeitsprünge und initialisiert leere Zähler", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const previous = sample(start);
  const current = { date: new Date(start.getTime() + 10_000), angles: { ...previous.angles } };
  const counts = countPassages(previous, current);

  assert.deepEqual(counts, createPassageCounts());
  assert.deepEqual(countPassages(previous, previous), createPassageCounts());
});

test("nennt exakte Winkelgeschwindigkeiten in Grad pro Sekunde", () => {
  assert.equal(ANGULAR_SPEEDS.hour, 1 / 120);
  assert.equal(ANGULAR_SPEEDS.minute, 1 / 10);
  assert.equal(ANGULAR_SPEEDS.second, 6);
  assert.equal(ANGULAR_SPEEDS.hour, 360 / 43200);
  assert.equal(ANGULAR_SPEEDS.minute, 360 / 3600);
  assert.equal(ANGULAR_SPEEDS.second, 360 / 60);
  assert.ok(Object.isFrozen(ANGULAR_SPEEDS));
});

test("meldet aktuell exakt vorliegende Winkelereignisse mit seconds 0", () => {
  const cases = [
    [{ hour: 0, minute: 0, second: 0 }, "hour", "minute", "overlap", 0, "N"],
    [{ hour: 0, minute: 90, second: 0 }, "hour", "minute", "perpendicular", 90, "O"],
    [{ hour: 0, minute: 270, second: 0 }, "hour", "minute", "perpendicular", 270, "W"],
    [{ hour: 0, minute: 180, second: 0 }, "hour", "minute", "opposition", 180, "S"],
    [{ hour: 90, minute: 0, second: 0 }, "hour", "minute", "perpendicular", 270, "W"],
    [{ hour: 0, minute: 30, second: 30 }, "minute", "second", "overlap", 0, "N"],
    [{ hour: 0, minute: 0, second: 180 }, "minute", "second", "opposition", 180, "S"],
    [{ hour: 42, minute: 0, second: 0 }, "hour", "hour", "overlap", 0, "N"],
  ];

  for (const [angles, first, second, kind, targetAngle, direction] of cases) {
    const event = getNextAngleEvent(angles, first, second);

    assert.equal(event.kind, kind, `${first}/${second} kind`);
    assert.equal(event.targetAngle, targetAngle, `${first}/${second} targetAngle`);
    assert.equal(event.seconds, 0, `${first}/${second} seconds`);
    assert.equal(event.direction, direction, `${first}/${second} direction`);
  }
});

test("berechnet das früheste künftige Winkelereignis analytisch", () => {
  const perpendicular = getNextAngleEvent({ hour: 0, minute: 30, second: 0 }, "hour", "minute");
  assert.equal(perpendicular.kind, "perpendicular");
  assert.equal(perpendicular.targetAngle, 90);
  assertClose(perpendicular.seconds, 7200 / 11, "Minutenzeiger holt 60° auf");
  assert.equal(perpendicular.direction, "O");

  const overlap = getNextAngleEvent({ hour: 0, minute: 350, second: 0 }, "hour", "minute");
  assert.equal(overlap.kind, "overlap");
  assert.equal(overlap.targetAngle, 0);
  assertClose(overlap.seconds, 1200 / 11, "Minutenzeiger holt 10° auf");
  assert.equal(overlap.direction, "N");

  const swapped = getNextAngleEvent({ hour: 30, minute: 0, second: 0 }, "minute", "hour");
  assert.equal(swapped.kind, "overlap");
  assert.equal(swapped.targetAngle, 0);
  assertClose(swapped.seconds, 3600 / 11, "negative Relativgeschwindigkeit");

  const fast = getNextAngleEvent({ hour: 0, minute: 0, second: 10 }, "minute", "second");
  assert.equal(fast.kind, "perpendicular");
  assert.equal(fast.targetAngle, 90);
  assertClose(fast.seconds, 80 / 5.9, "Sekundenzeiger gegen Minutenzeiger");
  assert.equal(fast.direction, "O");
});

test("stimmt Winkelereignisse mit einer unabhängigen Crossing-Simulation ab", () => {
  const configs = [
    [{ hour: 12, minute: 200, second: 33 }, "hour", "minute"],
    [{ hour: 0, minute: 0, second: 100 }, "minute", "second"],
    [{ hour: 350, minute: 10, second: 0 }, "second", "hour"],
    [{ hour: 5, minute: 0, second: 355 }, "hour", "second"],
    [{ hour: 97.75416666666666, minute: 93.05, second: 183 }, "hour", "minute"],
  ];
  const targets = [0, 90, 180, 270];

  for (const [angles, first, second] of configs) {
    const event = getNextAngleEvent(angles, first, second);
    const relativeSpeed = ANGULAR_SPEEDS[second] - ANGULAR_SPEEDS[first];
    const start = angles[second] - angles[first];

    assert.ok(event.seconds >= 0, "seconds darf nicht negativ sein");
    assert.equal(event.direction, getCardinalDirection(event.targetAngle).short, "Richtung zum Zielwinkel");

    // Zielwinkel muss zur gemeldeten Zeit exakt erreicht werden
    const reached = ((start + relativeSpeed * event.seconds) % 360 + 360) % 360;
    const distance = Math.min(
      Math.abs(reached - event.targetAngle),
      360 - Math.abs(reached - event.targetAngle),
    );
    assert.ok(distance < 1e-6, `Zielwinkel erreicht (Abstand ${distance})`);

    // Unabhängige Simulation: erstes Überschreiten eines Zielwinkels am
    // unwrapped Relativwinkel, höchstens 30° pro Schritt (Ziele liegen 90° auseinander)
    const step = 30 / Math.abs(relativeSpeed);
    let previous = targets.map((target) => Math.floor((start - target) / 360));
    let simulated = null;

    for (let t = step; t <= event.seconds + step; t += step) {
      const unwrapped = start + relativeSpeed * t;

      for (let index = 0; index < targets.length; index += 1) {
        if (Math.floor((unwrapped - targets[index]) / 360) !== previous[index]) {
          simulated = { time: t, target: targets[index] };
          break;
        }
      }

      if (simulated) {
        break;
      }

      previous = targets.map((target) => Math.floor((unwrapped - target) / 360));
    }

    assert.ok(simulated, "Simulation findet ein Ereignis");
    assert.equal(simulated.target, event.targetAngle, "simulierter Zielwinkel");
    assert.ok(
      Math.abs(simulated.time - event.seconds) <= step + 1e-9,
      `simulierte Zeit ${simulated.time} vs. ${event.seconds}`,
    );
  }
});

test("validiert Zeigerpaar und Winkel der Ereignisfunktionen", () => {
  const angles = { hour: 0, minute: 0, second: 0 };

  assert.throws(() => getNextAngleEvent(angles, "hour", "degree"), TypeError);
  assert.throws(() => getNextAngleEvent(angles, "hour"), TypeError);
  assert.throws(() => getNextAngleEvent(null, "hour", "minute"), TypeError);
  assert.throws(() => getNextAngleEvent({ hour: 0 }, "hour", "minute"), TypeError);
  assert.throws(() => getNextAngleEvent({ hour: Number.NaN, minute: 0, second: 0 }, "hour", "minute"), TypeError);
  assert.throws(() => getNextSharedDirection(angles, "minute", "minut"), TypeError);
  assert.throws(() => getNextSharedDirection(undefined, "hour", "minute"), TypeError);
  assert.throws(() => getNextSharedDirection({ hour: 0, minute: Number.POSITIVE_INFINITY, second: 0 }, "hour", "minute"), TypeError);
});

test("meldet aktuell gemeinsame Richtungssektoren mit seconds 0", () => {
  assert.deepEqual(
    getNextSharedDirection({ hour: 0, minute: 10, second: 0 }, "hour", "minute"),
    { seconds: 0, direction: "N", index: 0 },
  );
  assert.deepEqual(
    getNextSharedDirection({ hour: 100, minute: 110, second: 0 }, "hour", "minute"),
    { seconds: 0, direction: "O", index: 2 },
  );
  assert.deepEqual(
    getNextSharedDirection({ hour: 42, minute: 0, second: 0 }, "hour", "hour"),
    { seconds: 0, direction: "NO", index: 1 },
  );
});

test("berechnet den nächsten gemeinsamen Richtungssektor über Sektorgrenzen", () => {
  // Minutenzeiger bei 0°, Sekundenzeiger bei 30°: Der Sekundenzeiger erreicht
  // den Nord-Sektor (ab 337,5°) nach 307,5° bei 6°/s, der Minutenzeiger bleibt
  // bis 225 s im Nord-Sektor.
  const result = getNextSharedDirection({ hour: 0, minute: 0, second: 30 }, "minute", "second");
  assert.equal(result.direction, "N");
  assert.equal(result.index, 0);
  assertClose(result.seconds, 51.25, "Sekunden bis zum gemeinsamen Nord-Sektor");

  // Sekundenzeiger exakt auf der Sektorgrenze 22,5° (zählt bereits zum Nordost-Sektor)
  const boundary = getNextSharedDirection({ hour: 0, minute: 0, second: 22.5 }, "minute", "second");
  assert.equal(boundary.direction, "N");
  assert.equal(boundary.index, 0);
  assertClose(boundary.seconds, 52.5, "Sekunden ab der Sektorgrenze");
});

test("prüft gemeinsame Richtungssektoren gegen die Zeigerbewegung", () => {
  const configs = [
    [{ hour: 12, minute: 200, second: 0 }, "hour", "minute"],
    [{ hour: 0, minute: 0, second: 100 }, "minute", "second"],
    [{ hour: 37.5, minute: 123.75, second: 0 }, "hour", "minute"],
    [{ hour: 5, minute: 0, second: 355 }, "hour", "second"],
  ];

  for (const [angles, first, second] of configs) {
    const result = getNextSharedDirection(angles, first, second);

    assert.ok(result.seconds >= 0, "seconds darf nicht negativ sein");

    const firstAngle = angles[first] + ANGULAR_SPEEDS[first] * result.seconds;
    const secondAngle = angles[second] + ANGULAR_SPEEDS[second] * result.seconds;

    assert.equal(getCardinalDirection(firstAngle).short, result.direction, `${first} Richtung`);
    assert.equal(getCardinalDirection(secondAngle).short, result.direction, `${second} Richtung`);
    assert.equal(getCardinalDirection(firstAngle).short, getCardinalDirection(secondAngle).short, "gemeinsamer Sektor");

    if (result.seconds > 0.01) {
      const beforeFirst = angles[first] + ANGULAR_SPEEDS[first] * (result.seconds - 0.001);
      const beforeSecond = angles[second] + ANGULAR_SPEEDS[second] * (result.seconds - 0.001);

      assert.notEqual(
        getCardinalDirection(beforeFirst).short,
        getCardinalDirection(beforeSecond).short,
        "kurz davor noch verschiedene Sektoren",
      );
    }
  }
});

test("findet keinen früheren gemeinsamen Sektor als gemeldet", () => {
  const configs = [
    [{ hour: 0, minute: 0, second: 100 }, "minute", "second", 0.01],
    [{ hour: 12, minute: 200, second: 0 }, "hour", "minute", 0.05],
  ];

  for (const [angles, first, second, step] of configs) {
    const result = getNextSharedDirection(angles, first, second);

    for (let t = 0; t < result.seconds - step; t += step) {
      const firstAngle = angles[first] + ANGULAR_SPEEDS[first] * t;
      const secondAngle = angles[second] + ANGULAR_SPEEDS[second] * t;

      assert.notEqual(
        getCardinalDirection(firstAngle).short,
        getCardinalDirection(secondAngle).short,
        `gemeinsamer Sektor schon bei t=${t}`,
      );
    }
  }
});

test("fasst leere Passagen-Zähler zusammen", () => {
  const summary = getPassageSummary(createPassageCounts());

  for (const number of [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    assert.equal(summary.totals[number], 0, `totals[${number}]`);
  }

  assert.equal(summary.most, null);
  assert.equal(summary.least, null);
  assert.deepEqual(summary.never, [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test("bildet Index 0 auf Zahl 12 ab und summiert über alle Zeiger", () => {
  const counts = createPassageCounts();
  counts.hour[0] = 5;
  counts.minute[0] = 3;
  counts.second[1] = 2;
  counts.hour[1] = 2;

  const summary = getPassageSummary(counts);

  assert.equal(summary.totals[12], 8);
  assert.equal(summary.totals[1], 4);
  assert.equal(summary.totals[2], 0);
  assert.deepEqual(summary.most, { number: 12, count: 8 });
  assert.deepEqual(summary.least, { number: 1, count: 4 });
  assert.deepEqual(summary.never, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test("entscheidet Gleichstand deterministisch in Uhr-Reihenfolge", () => {
  const counts = createPassageCounts();
  counts.hour[0] = 5;
  counts.hour[1] = 5;
  counts.minute[2] = 3;

  const summary = getPassageSummary(counts);

  assert.deepEqual(summary.most, { number: 12, count: 5 }, "12 steht in Uhr-Reihenfolge vor 1");
  assert.deepEqual(summary.least, { number: 2, count: 3 });
  assert.deepEqual(summary.never, [3, 4, 5, 6, 7, 8, 9, 10, 11]);

  const tiedLeast = createPassageCounts();
  tiedLeast.second[0] = 2;
  tiedLeast.second[1] = 2;
  tiedLeast.second[5] = 7;

  const leastSummary = getPassageSummary(tiedLeast);

  assert.deepEqual(leastSummary.most, { number: 5, count: 7 });
  assert.deepEqual(leastSummary.least, { number: 12, count: 2 }, "12 steht in Uhr-Reihenfolge vor 1");
});

test("ignoriert Nullen bei der seltesten Zahl und listet nie passierte Zahlen", () => {
  const counts = createPassageCounts();
  counts.second[11] = 4;
  counts.second[5] = 4;

  const summary = getPassageSummary(counts);

  assert.deepEqual(summary.most, { number: 5, count: 4 }, "5 steht in Uhr-Reihenfolge vor 11");
  assert.deepEqual(summary.least, { number: 5, count: 4 });
  assert.deepEqual(summary.never, [12, 1, 2, 3, 4, 6, 7, 8, 9, 10]);
});

test("wertet die Zähler aus countPassages aus", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const counts = countPassages(sample(start), sample(new Date(start.getTime() + 10_000)));
  const summary = getPassageSummary(counts);

  assert.equal(summary.totals[1], 1);
  assert.equal(summary.totals[2], 1);
  assert.equal(summary.totals[12], 0);
  assert.deepEqual(summary.most, { number: 1, count: 1 });
  assert.deepEqual(summary.least, { number: 1, count: 1 });
  assert.deepEqual(summary.never, [12, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});
