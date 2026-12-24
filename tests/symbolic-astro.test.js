const test = require("node:test");
const assert = require("node:assert/strict");
const Astronomy = require("astronomy-engine");
const AstroData = require("../astro.js");
const Symbolic = require("../symbolic-astro.js");

function position(body, longitude) {
  return { body, geo: { longitude } };
}

function assertClose(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected}`);
}

function assertTimeClose(actual, expected, toleranceMs, message) {
  assert.ok(actual instanceof Date, `${message}: kein Date`);
  assertClose(actual.getTime(), new Date(expected).getTime(), toleranceMs, message);
}

test("Zeichen, Grade und Dekane folgen den tropischen Längengrenzen", () => {
  const aries = Symbolic.getZodiacPosition(0);
  assert.equal(aries.sign, "Widder");
  assert.equal(aries.degreeInSign, 0);
  assert.equal(aries.decanNumber, 1);
  assert.equal(aries.decanRuler, "Mars");
  assert.equal(aries.nextDecan.distance, 10);
  assert.equal(aries.nextSign.distance, 30);

  const lateAries = Symbolic.getZodiacPosition(29.999);
  assert.equal(lateAries.sign, "Widder");
  assert.equal(lateAries.decanNumber, 3);
  assert.equal(lateAries.decanRuler, "Venus");
  assertClose(lateAries.nextSign.distance, 0.001, 1e-9, "Rest bis Stier");

  const taurus = Symbolic.getZodiacPosition(30);
  assert.equal(taurus.sign, "Stier");
  assert.equal(taurus.decanNumber, 1);
  assert.equal(taurus.decanRuler, "Mercury");
  assert.equal(Symbolic.getZodiacPosition(359.999).sign, "Fische");
  assert.equal(Symbolic.getZodiacPosition(120).ruler, "Sun");
  assert.equal(Symbolic.getZodiacPosition(210).ruler, "Mars", "traditioneller Skorpion-Herrscher");
});

test("Elemente und Modalitäten zählen gleich und nennen alle Gleichstände", () => {
  const theme = Symbolic.getDominantTheme([
    position("Sun", 0),
    position("Moon", 30),
    position("Mercury", 60),
    position("Venus", 90),
  ]);

  assert.deepEqual(theme.elementLeaders, ["Feuer", "Erde", "Luft", "Wasser"]);
  assert.deepEqual(theme.modalityLeaders, ["Kardinal"]);
  assert.deepEqual(theme.elements, { Feuer: 1, Erde: 1, Luft: 1, Wasser: 1 });
  assert.deepEqual(theme.modalities, { Kardinal: 2, Fix: 1, Wechsel: 1 });
});

test("Aspekte behandeln 0/360-Umbruch, Quinkunx und konfigurierte Orbs", () => {
  const conjunction = Symbolic.getAspectBetween(position("Sun", 359), position("Moon", 1));
  assert.equal(conjunction.aspect, "Konjunktion");
  assert.equal(conjunction.aspectTarget, 0);
  assertClose(conjunction.orb, 2, 1e-9, "Konjunktions-Orb");
  assert.equal(conjunction.active, true);

  const quincunx = Symbolic.getAspectBetween(position("Mercury", 0), position("Venus", 150));
  assert.equal(quincunx.aspect, "Quinkunx");
  assert.equal(quincunx.aspectTarget, 150);
  assert.equal(quincunx.orb, 0);
  assert.equal(quincunx.active, true);

  const outer = Symbolic.getAspectBetween(position("Uranus", 0), position("Neptune", 5));
  assert.equal(outer.orbLimit, 4);
  assert.equal(outer.active, false);
  assert.equal(outer.patternActive, true);

  const mixed = Symbolic.getAspectBetween(position("Sun", 0), position("Pluto", 7));
  assert.equal(mixed.orbLimit, 8, "Für Paare gilt der höhere Körper-Orb");
  assert.equal(mixed.active, true);
});

test("erkennt Großes Trigon, T-Quadrat, Yod und Stellium aus synthetischen Winkeln", () => {
  const trine = Symbolic.detectAspectPatterns([
    position("Sun", 0),
    position("Moon", 120),
    position("Mercury", 240),
  ]);
  assert.ok(trine.some((pattern) => pattern.type === "grandTrine"));

  for (const [positions, expectedApex] of [
    [[position("Sun", 0), position("Moon", 180), position("Mercury", 90)], "Mercury"],
    [[position("Sun", 0), position("Moon", 90), position("Mercury", 180)], "Moon"],
    [[position("Sun", 90), position("Moon", 0), position("Mercury", 180)], "Sun"],
  ]) {
    const square = Symbolic.detectAspectPatterns(positions).find((pattern) => pattern.type === "tSquare");
    assert.ok(square, "T-Quadrat gefunden");
    assert.equal(square.apex, expectedApex);
  }

  const yod = Symbolic.detectAspectPatterns([
    position("Sun", 0),
    position("Moon", 60),
    position("Mercury", 210),
  ]).find((pattern) => pattern.type === "yod");
  assert.ok(yod, "Yod gefunden");
  assert.equal(yod.apex, "Mercury");

  const stellium = Symbolic.detectAspectPatterns([
    position("Sun", 0),
    position("Moon", 10),
    position("Mercury", 20),
  ]).find((pattern) => pattern.type === "stellium");
  assert.ok(stellium, "Stellium gefunden");
  assert.equal(stellium.sign, "Widder");
  assert.equal(stellium.bodies.length, 3);
});

test("Mondphasen nutzen acht eindeutige 45-Grad-Sektoren", () => {
  assert.equal(Symbolic.getMoonPhase(0).name, "Neumond");
  assert.equal(Symbolic.getMoonPhase(22.49).name, "Neumond");
  assert.equal(Symbolic.getMoonPhase(22.5).name, "Zunehmende Sichel");
  assert.equal(Symbolic.getMoonPhase(90).name, "Erstes Viertel");
  assert.equal(Symbolic.getMoonPhase(180).name, "Vollmond");
  assert.equal(Symbolic.getMoonPhase(270).name, "Letztes Viertel");
  assert.equal(Symbolic.getMoonPhase(337.5).name, "Neumond");
});

test("Mond-Ingress ist ein echter Engine-Zero-Crossing an der nächsten Zeichengrenze", () => {
  const date = new Date("2026-01-01T00:00:00Z");
  const ingress = Symbolic.getNextMoonIngress(date);

  assert.ok(ingress.time instanceof Date);
  assert.ok(ingress.time > date);
  assert.ok(ingress.time.getTime() - date.getTime() <= 3 * 86400000);
  const moon = AstroData.getBodyPosition(Astronomy.Body.Moon, ingress.time);
  assertClose(Math.abs(Symbolic.longitudeOffset(moon.geo.longitude - ingress.targetLongitude)), 0, 0.0001, "Länge am Ingress");
  assert.equal(ingress.sign, Symbolic.SIGNS[Math.floor(ingress.targetLongitude / 30) % 12].name);
});

test("Void-of-Course und nächster Mondaspekt werden am echten Himmel verifiziert", () => {
  const date = new Date("2026-01-01T00:00:00Z");
  const ingress = Symbolic.getNextMoonIngress(date);
  const voc = Symbolic.getMoonVoidOfCourse(date, ingress);

  assert.equal(voc.available, true);
  assert.match(voc.definition, /fünf Haupaspekte/);
  assert.match(voc.definition, /Quinkunx.*ausdrücklich nicht/);
  assert.equal(voc.ingress.time.toISOString(), ingress.time.toISOString());
  if (voc.nextAspect) {
    assert.equal(voc.active, false);
    assert.ok(voc.nextAspect.time > date);
    assert.ok(voc.nextAspect.time < ingress.time);
    const moon = AstroData.getBodyPosition(Astronomy.Body.Moon, voc.nextAspect.time);
    const other = AstroData.getBodyPosition(voc.nextAspect.body, voc.nextAspect.time);
    const aspect = Symbolic.getAspectBetween(moon, other);
    assert.equal(aspect.aspectTarget, voc.nextAspect.aspectTarget);
    assertClose(aspect.orb, 0, 0.0001, "Orb am gefundenen Mondaspekt");
    assert.equal(voc.nextEvent.type, "aspect");
  } else {
    assert.equal(voc.active, true);
    assert.equal(voc.nextEvent.type, "ingress");
    assert.equal(voc.nextEvent.time.toISOString(), ingress.time.toISOString());
  }
});

test("planetare Stunden verwenden echte Sonnengrenzen und chaldäische Herrscher", () => {
  const date = new Date("2026-06-15T12:00:00Z");
  const observer = AstroData.createObserver();
  const hour = Symbolic.getPlanetaryHour(date, observer);
  const time = Astronomy.MakeTime(date);
  const previousRise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, 1, time, -3);
  const previousSet = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, -1, time, -3);
  const nextRise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, 1, time, 3);
  const nextSet = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, -1, time, 3);
  const isDay = previousRise.ut > previousSet.ut;

  assert.equal(hour.available, true);
  assert.equal(hour.isDay, isDay);
  assert.equal(hour.start.toISOString(), (isDay ? previousRise.date : previousSet.date).toISOString());
  assert.equal(hour.end.toISOString(), (isDay ? nextSet.date : nextRise.date).toISOString());
  assert.ok(hour.hourStart <= date && date < hour.hourEnd);
  assert.equal(hour.weekdayIndex, 1, "Montag am Sonnenaufgang");
  assert.equal(hour.dayRuler, "Moon");
  assert.equal(hour.ruler, "Mercury");
  assert.equal(hour.nextRuler, "Moon");
  assertClose(hour.progress, (date - hour.start) / (hour.end - hour.start), 1e-12, "Segmentfortschritt");

  const polar = Symbolic.getPlanetaryHour(
    new Date("2026-12-01T12:00:00Z"),
    new Astronomy.Observer(78.2, 15.6, 0),
  );
  assert.equal(polar.available, false);
  assert.equal(polar.hourEnd, null);
});

test("vollständiger 2221-Snapshot bleibt mit Engine-Referenzen nachvollziehbar", () => {
  const date = new Date("2221-12-18T12:43:40.758Z");
  const snapshot = AstroData.getAstronomySnapshot(date);
  const model = Symbolic.createSymbolicSnapshot(snapshot);

  assert.equal(model.time.toISOString(), date.toISOString());
  assert.equal(model.positions.length, 10);
  assert.equal(model.aspects.length, 45);
  assert.equal(snapshot.positions[0].sign, undefined, "Eingabe wird nicht mutiert");
  assert.ok(model.activeAspects.every((aspect, index, aspects) => (
    aspect.active && (index === 0 || aspects[index - 1].orb <= aspect.orb)
  )));
  assert.ok(model.aspects.every((aspect) => aspect.applying === (aspect.nextOrb < aspect.orb)));
  assert.deepEqual(model.theme.elementLeaders, ["Luft"]);
  assert.deepEqual(model.theme.modalityLeaders, ["Wechsel"]);
  assert.equal(model.moon.position.sign, "Wassermann");
  assert.equal(model.moon.phase.name, "Zunehmende Sichel");
  assertTimeClose(model.moon.voidOfCourse.ingress.time, "2221-12-20T10:49:08.110Z", 1500, "Mond-Ingress");
  assert.equal(model.moon.voidOfCourse.active, false);
  assert.equal(model.moon.voidOfCourse.nextAspect.body, "Pluto");
  assert.equal(model.moon.voidOfCourse.nextAspect.aspect, "Trigon");
  assertTimeClose(model.moon.voidOfCourse.nextAspect.time, "2221-12-18T18:33:03.063Z", 1500, "Nächster Mondaspekt");
  assert.equal(model.planetaryHour.ruler, "Sun");
  assert.equal(model.planetaryHour.hourNumber, 9);
  assertTimeClose(model.planetaryHour.start, "2221-12-18T07:17:07.171Z", 1500, "Sonnenaufgang");
  assertTimeClose(model.planetaryHour.end, "2221-12-18T15:11:15.661Z", 1500, "Sonnenuntergang");
  assert.equal(model.eclipses.next.label, "Sonne lokal");
  assert.equal(model.eclipses.next.eclipseKindName, "Partiell");
  assert.equal(model.eclipses.next.sign, "Wassermann");
  assertTimeClose(model.eclipses.next.peak, "2222-02-12T08:52:31.917Z", 1500, "Lokaler Finsternis-Peak");
  assert.equal(model.nextEvent.label, "Sonnenuntergang");
  assertTimeClose(model.nextEvent.date, "2221-12-18T15:11:15.661Z", 1500, "Nächstes Schwellenereignis");
  for (const eclipse of model.eclipses.events) {
    const expected = eclipse.category === "lunar"
      ? AstroData.getBodyPosition(Astronomy.Body.Moon, eclipse.peak)
      : AstroData.getBodyPosition(Astronomy.Body.Sun, eclipse.peak);
    assert.equal(eclipse.sign, Symbolic.getZodiacPosition(expected).sign);
  }
});

test("eigene Orb-Skalierung und maxOrb verändern Aktivierung und Mustergrenzen", () => {
  const narrow = Symbolic.getAspectBetween(
    position("Sun", 0),
    position("Moon", 7),
    { orbScale: 0.5, maxOrb: 3 },
  );
  assert.equal(narrow.baseOrbLimit, 8);
  assert.equal(narrow.orbLimit, 3);
  assert.equal(narrow.patternOrb, 3);
  assert.equal(narrow.active, false);
  assert.equal(narrow.patternActive, false);

  const wide = Symbolic.getAspectBetween(
    position("Sun", 0),
    position("Moon", 7),
    { orbScale: 2, maxOrb: 10 },
  );
  assert.equal(wide.orbLimit, 10);
  assert.equal(wide.patternOrb, 10);
  assert.equal(wide.active, true);
  assert.equal(wide.patternActive, true);

  const pairs = Symbolic.buildPairAspects(
    [position("Sun", 0), position("Moon", 7)],
    null,
    { orbScale: 2, maxOrb: 10 },
  );
  assert.equal(pairs[0].active, true);
  assert.equal(pairs[0].orbLimit, 10);
});
