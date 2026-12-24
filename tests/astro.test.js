const test = require("node:test");
const assert = require("node:assert/strict");
const Astronomy = require("astronomy-engine");
const AstroData = require("../astro.js");

function assertClose(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected} (Toleranz ${tolerance})`);
}

function assertTimeClose(actual, expected, toleranceMs, message) {
  assert.ok(actual instanceof Date, `${message}: kein Date`);
  assertClose(actual.getTime(), new Date(expected).getTime(), toleranceMs, message);
}

test("Positionen entsprechen den dokumentierten Demo-Referenzwerten", () => {
  const date = new Date("2018-11-30T17:55:07.234Z");
  const observer = new Astronomy.Observer(45.6, -90.7, 0);
  const expected = {
    Sun: [16.43, -21.68, 180.91, 22.72],
    Moon: [11.30, 7.81, 266.73, 14.07],
    Jupiter: [16.19, -20.43, 184.62, 23.84],
  };

  for (const [body, values] of Object.entries(expected)) {
    const position = AstroData.getBodyPosition(body, date, observer);
    assert.equal(Number(position.equatorialJ2000.ra.toFixed(2)), values[0], `${body} RA`);
    assert.equal(Number(position.equatorialJ2000.dec.toFixed(2)), values[1], `${body} Dec`);
    assert.equal(Number(position.horizontal.azimuth.toFixed(2)), values[2], `${body} Az`);
    assert.equal(Number(position.horizontal.altitude.toFixed(2)), values[3], `${body} Alt`);
    assert.equal(position.geo.frame, "ECT");
    assert.equal(position.equatorialJ2000.frame, "EQJ");
  }

  const sun = AstroData.getBodyPosition(Astronomy.Body.Sun, date, observer);
  assert.equal(sun.helio.longitude, null);
  assert.equal(sun.helio.distanceAu, null);
});

test("Rise/Set entspricht den dokumentierten Demo-Referenzwerten", () => {
  const date = new Date("2018-11-30T17:55:07.234Z");
  const observer = new Astronomy.Observer(45.6, -90.7, 0);
  const sun = AstroData.getRiseSet(Astronomy.Body.Sun, date, observer, 300);
  const moon = AstroData.getRiseSet(Astronomy.Body.Moon, date, observer, 300);

  assertTimeClose(sun.rise, "2018-12-01T13:22:51.098Z", 1000, "Sunrise");
  assertTimeClose(sun.set, "2018-11-30T22:21:03.106Z", 1000, "Sunset");
  assertTimeClose(moon.rise, "2018-12-01T06:49:32.983Z", 1000, "Moonrise");
  assertTimeClose(moon.set, "2018-11-30T19:22:02.735Z", 1000, "Moonset");
});

test("Mondphase und Quartalszeiten entsprechen den Referenzwerten", () => {
  const moon = AstroData.getMoonData(new Date("2019-06-15T09:15:32.987Z"));

  assertClose(moon.phaseLongitude, 156.101, 0.001, "Ekliptikale Phasenlänge");
  assertClose(moon.phaseAngle, 24.133, 0.001, "Phasenwinkel");
  assertClose(moon.illuminatedFraction, 0.96, 0.005, "Beleuchtung");
  assert.equal(moon.nextQuarter.quarter, 2);
  assertTimeClose(moon.nextQuarter.time, "2019-06-17T08:31:18Z", 1000, "Vollmond");
  assertTimeClose(moon.nextNew, "2019-07-02T19:16:47Z", 1000, "Neumond");
  assertTimeClose(moon.nextFull, "2019-06-17T08:31:18Z", 1000, "Nächster Vollmond");
});

test("Lunarfinsternis entspricht dem dokumentierten Issue-78-Referenzfall", () => {
  const eclipse = AstroData.getLunarEclipse(new Date("2020-12-19T00:00:00Z"));

  assert.equal(eclipse.kind, Astronomy.EclipseKind.Total);
  assertTimeClose(eclipse.peak, "2021-05-26T11:18:42Z", 40_000, "Mondfinsternis-Peak");
});

test("Globale und lokale Sonnenfinsternisse entsprechen den Referenzfällen", () => {
  const global = AstroData.getGlobalSolarEclipse(new Date("2023-10-14T00:00:00Z"));
  assert.equal(global.kind, Astronomy.EclipseKind.Annular);
  assertClose(global.obscuration, 0.90638, 0.0000904, "Globale Obskuration");
  assertTimeClose(global.peak, "2023-10-14T17:55:00Z", 86_400_000, "Globaler Peak");

  const observer = new Astronomy.Observer(25.29, -104.1383, 0);
  const local = AstroData.getLocalSolarEclipse(new Date("2024-04-08T00:00:00Z"), observer);
  assert.equal(local.kind, Astronomy.EclipseKind.Total);
  assert.equal(local.obscuration, 1);
  assertTimeClose(local.peak.time, "2024-04-08T18:17:00Z", 86_400_000, "Lokaler Peak");
});

test("Konjunktion und Opposition nutzen ekliptikale Länge, der Himmelwinkel bleibt separat", () => {
  const conjunction = AstroData.getPairAspect(
    Astronomy.Body.Moon,
    Astronomy.Body.Sun,
    new Date("2019-07-02T19:16:47Z"),
  );
  const opposition = AstroData.getPairAspect(
    Astronomy.Body.Moon,
    Astronomy.Body.Sun,
    new Date("2019-06-17T08:31:18Z"),
  );

  assert.equal(conjunction.aspect, "Konjunktion");
  assert.equal(conjunction.aspectTarget, 0);
  assert.equal(conjunction.aspectExact, true);
  assert.ok(conjunction.aspectOrb <= 1);
  assert.equal(opposition.aspect, "Opposition");
  assert.equal(opposition.aspectTarget, 180);
  assert.equal(opposition.aspectExact, true);
  assert.ok(opposition.aspectOrb <= 1);
  assertClose(
    conjunction.skyAngle,
    Astronomy.AngleFromSun(Astronomy.Body.Moon, new Date("2019-07-02T19:16:47Z")),
    1e-9,
    "3D-Himmelwinkel",
  );
  const time = Astronomy.MakeTime(new Date("2019-07-02T19:16:47Z"));
  const moonVector = Astronomy.GeoVector(Astronomy.Body.Moon, time, true);
  const sunVector = Astronomy.GeoVector(Astronomy.Body.Sun, time, true);
  const expectedLongitude = ((Astronomy.Ecliptic(moonVector).elon - Astronomy.Ecliptic(sunVector).elon) % 360 + 360) % 360;
  assertClose(conjunction.relativeLongitude, expectedLongitude, 1e-9, "Länge mit Aberration");
  assert.match(conjunction.longitudeDefinition, /Geozentrische ekliptikale Längendifferenz/);
  assert.match(conjunction.longitudeDefinition, /mit Aberration/);
  assert.match(conjunction.skyDefinition, /mit Aberration/);
});

test("berechnet nächsten Haupaspekt und Orb für nicht exakte Paare", () => {
  const aspect = AstroData.getPairAspect(
    Astronomy.Body.Sun,
    Astronomy.Body.Moon,
    new Date("2221-12-18T12:43:40.758Z"),
  );
  const expectedOrb = 60 - (360 - aspect.relativeLongitude);

  assert.equal(aspect.aspect, "Sextil");
  assert.equal(aspect.aspectTarget, 60);
  assertClose(aspect.aspectOrb, expectedOrb, 1e-9, "Sextil-Orb");
  assert.equal(aspect.aspectExact, false);
  assert.ok(aspect.aspectOrb > 1);
});

test("Snapshot verwendet UTC und den gewählten Mittelpunkt Deutschlands", () => {
  const date = new Date("2026-12-18T12:43:40.758Z");
  const snapshot = AstroData.getAstronomySnapshot(date);

  assert.equal(snapshot.time.toISOString(), date.toISOString());
  assert.equal(snapshot.observer.latitude, 51.163361);
  assert.equal(snapshot.observer.longitude, 10.447683);
  assert.equal(snapshot.observer.height, 203);
  assert.equal(AstroData.LOCATION.timeZone, "Europe/Berlin");
  assert.equal(snapshot.positions.length, AstroData.BODIES.length);
  assert.equal(snapshot.riseSet.length, AstroData.BODIES.length);
  assert.equal(snapshot.aspects.length, AstroData.PAIRS.length);
  assert.equal(AstroData.PAIRS.length, 45);
  assert.equal(new Set(AstroData.PAIRS.map((pair) => pair.join("–"))).size, 45);
  assert.ok(snapshot.moon.nextQuarter.time instanceof Date);
  assert.ok(snapshot.lunarEclipse.peak instanceof Date);
  assert.ok(snapshot.globalSolarEclipse.peak instanceof Date);
  assert.ok(snapshot.localSolarEclipse.peak.time instanceof Date);
});

test("Astro-Datum folgt der UTC-Jahreszuordnung 2026 zu 2221 und komprimiert Schalttage", () => {
  const date = new Date("2026-12-18T12:43:40.758Z");
  const astroDate = AstroData.getAstroDate(date);

  assert.equal(astroDate.toISOString(), "2221-12-18T12:43:40.758Z");
  assert.equal(
    AstroData.getAstroDate(new Date("2026-12-31T23:59:59.999Z")).toISOString(),
    "2221-12-31T23:59:59.999Z",
  );
  assert.equal(
    AstroData.getAstroDate(new Date("2027-01-01T00:00:00.000Z")).toISOString(),
    "2222-01-01T00:00:00.000Z",
  );
  assert.equal(AstroData.getAstroDate(new Date("2028-06-01T12:00:00Z")).getUTCFullYear(), 2223);
  assert.equal(
    AstroData.getAstroDate(new Date("2028-02-28T12:00:00Z")).toISOString(),
    "2223-02-28T06:00:00.000Z",
  );
  assert.equal(
    AstroData.getAstroDate(new Date("2028-02-29T12:00:00Z")).toISOString(),
    "2223-02-28T18:00:00.000Z",
  );

  const snapshot = AstroData.getAstronomySnapshot(astroDate);
  assert.equal(snapshot.time.toISOString(), astroDate.toISOString());
  assert.ok(snapshot.positions.every((position) => Number.isFinite(position.geo.longitude)));
  assert.equal(snapshot.relativeEvents.length, 16);
  assert.ok(snapshot.solar.noon.time instanceof Date);
  assert.ok(snapshot.riseSet.every((entry) => Object.hasOwn(entry, "durationSeconds")));
  assert.ok(snapshot.relativeEvents.every((event, index, events) => (
    index === 0 || events[index - 1].time <= event.time
  )));
});

test("Schalttag-Kompression bleibt an allen Tagesgrenzen monoton", () => {
  const inputs = [
    "2028-02-27T23:59:59.999Z",
    "2028-02-28T00:00:00.000Z",
    "2028-02-28T23:59:59.999Z",
    "2028-02-29T00:00:00.000Z",
    "2028-02-29T23:59:59.999Z",
    "2028-03-01T00:00:00.000Z",
  ];
  const mapped = inputs.map((input) => AstroData.getAstroDate(new Date(input)));

  assert.deepEqual(mapped.map((date) => date.toISOString()), [
    "2223-02-27T23:59:59.999Z",
    "2223-02-28T00:00:00.000Z",
    "2223-02-28T11:59:59.999Z",
    "2223-02-28T12:00:00.000Z",
    "2223-02-28T23:59:59.999Z",
    "2223-03-01T00:00:00.000Z",
  ]);
  for (let index = 1; index < mapped.length; index += 1) {
    assert.ok(mapped[index] >= mapped[index - 1], `${inputs[index]} darf nicht zurückspringen`);
  }
  assert.equal(
    AstroData.getAstroDate(new Date("2027-02-28T12:00:00Z")).toISOString(),
    "2222-02-28T12:00:00.000Z",
    "Nicht-Schaltjahre bleiben unverändert",
  );
  assert.match(AstroData.ACCURACY.time, /halber Geschwindigkeit/);
});

test("Relative-Longitude-Ereignis entspricht der dokumentierten Referenz und bleibt heliozentrisch", () => {
  const event = AstroData.getNextRelativeLongitudeEvent(
    Astronomy.Body.Jupiter,
    0,
    new Date("2026-01-01T00:00:00Z"),
  );

  assertTimeClose(event.time, "2026-01-10T08:29:31.660Z", 1000, "Jupiter-Opposition");
  assert.equal(event.kind, "Opposition");
  assert.equal(event.frame, "heliozentrisch");
  assert.equal(
    AstroData.getNextRelativeLongitudeEvent(Astronomy.Body.Jupiter, 180, new Date("2026-01-01T00:00:00Z")).kind,
    "Konjunktion",
  );
  assert.equal(
    AstroData.getNextRelativeLongitudeEvent(Astronomy.Body.Venus, 180, new Date("2026-01-01T00:00:00Z")).kind,
    "Obere Konjunktion",
  );
  assert.throws(
    () => AstroData.getNextRelativeLongitudeEvent(Astronomy.Body.Moon, 0, new Date("2026-01-01T00:00:00Z")),
    /planet/,
  );
});

test("Sonnenmittag verwendet die dokumentierte Kulminationssuche", () => {
  const transit = AstroData.getNextTransit(
    Astronomy.Body.Sun,
    new Date("2026-06-15T00:00:00Z"),
  );

  assertTimeClose(transit.time, "2026-06-15T11:18:42Z", 1000, "Sonnenmittag");
  assertClose(transit.altitude, 62.163, 0.01, "Kulminationshöhe");
  assertClose(transit.azimuth, 180, 0.001, "Kulminationsazimut");
  assert.equal(transit.frame, "topozentrisch");
});

test("Mondquartale lassen sich als Countdown-Kette fortsetzen", () => {
  const quarters = AstroData.getMoonQuarterCountdown(new Date("2026-01-01T00:00:00Z"), 2);

  assert.equal(quarters.length, 2);
  assert.equal(quarters[0].quarter, 2);
  assertTimeClose(quarters[0].time, "2026-01-03T10:03:26Z", 1000, "Vollmond");
  assert.equal(quarters[1].quarter, 3);
  assertTimeClose(quarters[1].time, "2026-01-10T15:49:02Z", 1000, "Letztes Viertel");
});

test("Sichtbarkeitsdauer startet am Aufgang und behandelt Polarnacht mit null", () => {
  const period = AstroData.getVisibilityPeriod(
    Astronomy.Body.Sun,
    new Date("2026-06-15T00:00:00Z"),
  );

  assert.ok(period.rise instanceof Date);
  assert.ok(period.set instanceof Date);
  assert.ok(period.durationSeconds > 0);
  assert.ok(period.intervalSet > period.intervalRise);
  assertClose(
    period.durationSeconds,
    (period.intervalSet - period.intervalRise) / 1000,
    0.001,
    "Dauer des angezeigten Intervalls",
  );
  assert.ok(period.nextEvent.date instanceof Date);

  const polarObserver = new Astronomy.Observer(78.2, 15.6, 0);
  const polar = AstroData.getVisibilityPeriod(
    Astronomy.Body.Sun,
    new Date("2026-12-01T00:00:00Z"),
    polarObserver,
    1,
  );
  assert.equal(polar.rise, null);
  assert.equal(polar.durationSeconds, null);
  assert.equal(polar.currentlyUp, false);
});
