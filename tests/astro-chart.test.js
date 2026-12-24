const test = require("node:test");
const assert = require("node:assert/strict");
const AstroData = require("../astro.js");
const Symbolic = require("../symbolic-astro.js");
const AstroChart = require("../astro-chart.js");

function position(body, longitude, dec = null) {
  return {
    body,
    geo: { longitude },
    ...(dec === null ? {} : { equatorialJ2000: { dec } }),
  };
}

function assertClose(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected} (Toleranz ${tolerance})`);
}

function norm(value) {
  return ((value % 360) + 360) % 360;
}

test("Offene Tabellen: Domicil, Exaltation mit Grad, Detriment/Fall als Gegenzeichen, Triplizität, Reception, Form-Schwellen", () => {
  // Klassische Exaltationsgrade
  assert.deepEqual(AstroChart.DIGNITY_TABLES.Sun.exaltation, { sign: 0, degree: 19 });
  assert.deepEqual(AstroChart.DIGNITY_TABLES.Moon.exaltation, { sign: 1, degree: 3 });
  assert.deepEqual(AstroChart.DIGNITY_TABLES.Mercury.exaltation, { sign: 5, degree: 15 });
  assert.deepEqual(AstroChart.DIGNITY_TABLES.Venus.exaltation, { sign: 11, degree: 27 });
  assert.deepEqual(AstroChart.DIGNITY_TABLES.Mars.exaltation, { sign: 9, degree: 28 });
  assert.deepEqual(AstroChart.DIGNITY_TABLES.Jupiter.exaltation, { sign: 3, degree: 15 });
  assert.deepEqual(AstroChart.DIGNITY_TABLES.Saturn.exaltation, { sign: 6, degree: 21 });
  assert.deepEqual([...AstroChart.DIGNITY_TABLES.Sun.domicile], [4]);
  assert.deepEqual([...AstroChart.DIGNITY_TABLES.Saturn.domicile], [9, 10]);
  assert.deepEqual([...AstroChart.DIGNITY_TABLES.Mercury.domicile], [2, 5]);

  // Detriment = Gegenzeichen des Domicils, Fall = Gegenzeichen der Exaltation (gleicher Grad)
  for (const [body, table] of Object.entries(AstroChart.DIGNITY_TABLES)) {
    assert.equal(table.detriment.length, table.domicile.length, `${body}: Detriment-Anzahl`);
    for (const sign of table.domicile) {
      assert.ok(table.detriment.includes((sign + 6) % 12), `${body}: Detriment zu Domicil ${sign}`);
    }
    assert.equal(table.fall.sign, (table.exaltation.sign + 6) % 12, `${body}: Fall gegen Exaltation`);
    assert.equal(table.fall.degree, table.exaltation.degree, `${body}: Fallgrad = Exaltationsgrad`);
  }

  // Reception: klassische Herrscher für alle 12 Zeichen
  assert.equal(AstroChart.RECEPTION_RULERS.length, 12);
  assert.equal(AstroChart.RECEPTION_RULERS[0], "Mars");
  assert.equal(AstroChart.RECEPTION_RULERS[7], "Mars", "Skorpion klassisch Mars");
  assert.equal(AstroChart.RECEPTION_RULERS[10], "Saturn", "Wassermann klassisch Saturn");
  assert.equal(AstroChart.RECEPTION_RULERS[11], "Jupiter", "Fische klassisch Jupiter");

  // Triplizität: Tages-/Nacht-/partizipierende Herrscher mit Varianten-Hinweis
  assert.equal(AstroChart.TRIPLICITY_TABLES.Feuer.day, "Sun");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Feuer.night, "Jupiter");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Feuer.participating, "Saturn");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Erde.day, "Venus");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Erde.night, "Moon");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Erde.participating, "Mars");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Luft.day, "Saturn");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Luft.night, "Mercury");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Wasser.day, "Venus");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Wasser.night, "Mars");
  assert.equal(AstroChart.TRIPLICITY_TABLES.Wasser.participating, "Moon");
  for (const table of Object.values(AstroChart.TRIPLICITY_TABLES)) {
    assert.match(table.variant, /Varianten/);
  }

  // Chartform-Schwellen offen sichtbar
  for (const key of ["bundleCoverage", "minBodies", "seesawMinGap", "seesawMaxImbalance", "locomotiveMinGap", "bowlMinGap", "clusterOrb"]) {
    assert.ok(Number.isFinite(AstroChart.CHART_SHAPE_DEFAULTS[key]), key);
  }
});

test("Klassische Würden: Domicil, Exaltation mit exaktem Grad, Detriment und Fall", () => {
  const sunLeo = AstroChart.getEssentialDignities([position("Sun", 120)], { isDay: true });
  const leo = sunLeo.entries[0];
  assert.equal(leo.sign, "Löwe");
  assert.equal(leo.signIndex, 4);
  assert.equal(leo.domicile.active, true);
  assert.equal(leo.domicile.ruler, "Sun");
  assert.ok(leo.labels.includes("Domicil"));

  const sunAries19 = AstroChart.getEssentialDignities([position("Sun", 19)], { isDay: true }).entries[0];
  assert.equal(sunAries19.exaltation.active, true);
  assert.equal(sunAries19.exaltation.sign, "Widder");
  assert.equal(sunAries19.exaltation.degree, 19);
  assertClose(sunAries19.exaltation.orb, 0, 1e-9, "Exaltationsorb");
  assert.equal(sunAries19.exaltation.exact, true);
  assert.ok(sunAries19.labels.includes("Exaltation exakt"));

  const sunAries20 = AstroChart.getEssentialDignities([position("Sun", 20)], { isDay: true }).entries[0];
  assert.equal(sunAries20.exaltation.active, true);
  assertClose(sunAries20.exaltation.orb, 1, 1e-9, "Orb 1 Grad neben exakt");
  assert.equal(sunAries20.exaltation.exact, true, "Default exaltationOrb = 1");

  const sunAries22 = AstroChart.getEssentialDignities([position("Sun", 22)], { isDay: true, exaltationOrb: 0.5 }).entries[0];
  assert.equal(sunAries22.exaltation.exact, false);
  assert.ok(sunAries22.labels.includes("Exaltation"));

  // Detriment: Sonne in Wassermann (Gegenzeichen von Löwe)
  const sunAquarius = AstroChart.getEssentialDignities([position("Sun", 300)], { isDay: true }).entries[0];
  assert.equal(sunAquarius.detriment.active, true);
  assert.equal(sunAquarius.domicile.active, false);
  assert.ok(sunAquarius.labels.includes("Detriment"));

  // Fall: Sonne in Waage 19 (Gegenzeichen der Exaltation Widder 19)
  const sunLibra19 = AstroChart.getEssentialDignities([position("Sun", 199)], { isDay: true }).entries[0];
  assert.equal(sunLibra19.fall.active, true);
  assert.equal(sunLibra19.fall.sign, "Waage");
  assert.equal(sunLibra19.fall.degree, 19);
  assertClose(sunLibra19.fall.orb, 0, 1e-9, "Fallorb");
  assert.ok(sunLibra19.labels.includes("Fall exakt"));

  // Saturn: Fall in Widder 21, Detriment in Krebs
  const saturnAries21 = AstroChart.getEssentialDignities([position("Saturn", 21)], { isDay: true }).entries[0];
  assert.equal(saturnAries21.fall.active, true);
  assertClose(saturnAries21.fall.orb, 0, 1e-9, "Saturn-Fallorb");
  const saturnCancer = AstroChart.getEssentialDignities([position("Saturn", 100)], { isDay: true }).entries[0];
  assert.equal(saturnCancer.detriment.active, true);

  // Merkur beidseitig: Domicil Zwillinge/Jungfrau, Detriment Schütze/Fische
  assert.equal(AstroChart.getEssentialDignities([position("Mercury", 65)], { isDay: true }).entries[0].domicile.active, true);
  assert.equal(AstroChart.getEssentialDignities([position("Mercury", 160)], { isDay: true }).entries[0].domicile.active, true);
  assert.equal(AstroChart.getEssentialDignities([position("Mercury", 250)], { isDay: true }).entries[0].detriment.active, true);
  assert.equal(AstroChart.getEssentialDignities([position("Mercury", 340)], { isDay: true }).entries[0].detriment.active, true);

  // config zeigt komplette Tabellen und Symbolik-Hinweis
  assert.equal(sunLeo.config.dignityTables, AstroChart.DIGNITY_TABLES);
  assert.equal(sunLeo.config.triplicityTables, AstroChart.TRIPLICITY_TABLES);
  assert.equal(sunLeo.config.receptionRulers, AstroChart.RECEPTION_RULERS);
  assert.match(sunLeo.config.symbolik, /symbolische Konfiguration/);
  assert.match(sunLeo.config.derivation, /Gegenzeichen/);
});

test("Triplizität folgt isDay: Tages-, Nacht- und partizipierender Herrscher", () => {
  const day = AstroChart.getEssentialDignities([
    position("Sun", 10),
    position("Jupiter", 10),
    position("Saturn", 10),
    position("Venus", 40),
    position("Moon", 40),
    position("Mars", 40),
  ], { isDay: true });
  const byBody = Object.fromEntries(day.entries.map((entry) => [entry.body, entry]));
  assert.equal(byBody.Sun.triplicity.active, true);
  assert.equal(byBody.Sun.triplicity.level, "day");
  assert.equal(byBody.Sun.triplicity.ruler, "Sun");
  assert.equal(byBody.Jupiter.triplicity.active, false, "Jupiter ist Nachtherrscher des Feuers, am Tag inaktiv");
  assert.equal(byBody.Jupiter.triplicity.ruler, "Sun");
  assert.equal(byBody.Saturn.triplicity.active, true);
  assert.equal(byBody.Saturn.triplicity.level, "participating");
  assert.equal(byBody.Venus.triplicity.level, "day", "Venus Tagherrscherin der Erde");
  assert.equal(byBody.Moon.triplicity.active, false, "Mond Nachtherrscher der Erde am Tag inaktiv");
  assert.equal(byBody.Mars.triplicity.level, "participating");
  assert.ok(day.entries.every((entry) => entry.labels.some((label) => label.startsWith("Triplizität")) === entry.triplicity.active));

  const night = AstroChart.getEssentialDignities([
    position("Sun", 10),
    position("Jupiter", 10),
    position("Saturn", 10),
    position("Moon", 40),
    position("Venus", 40),
  ], { isDay: false });
  const nightByBody = Object.fromEntries(night.entries.map((entry) => [entry.body, entry]));
  assert.equal(night.config.isDay, false);
  assert.equal(nightByBody.Sun.triplicity.active, false);
  assert.equal(nightByBody.Sun.triplicity.ruler, "Jupiter");
  assert.equal(nightByBody.Jupiter.triplicity.active, true);
  assert.equal(nightByBody.Jupiter.triplicity.level, "night");
  assert.equal(nightByBody.Saturn.triplicity.level, "participating", "partizipierend gilt Tag und Nacht");
  assert.equal(nightByBody.Moon.triplicity.level, "night");
  assert.equal(nightByBody.Venus.triplicity.active, false, "Venus Tagherrscherin in der Nacht inaktiv");
});

test("Outer Planets erhalten ehrlich null statt erfundener Würden", () => {
  const result = AstroChart.getEssentialDignities([
    position("Uranus", 15),
    position("Neptune", 200),
    position("Pluto", 290),
  ], { isDay: true });
  for (const entry of result.entries) {
    assert.equal(entry.classical, false, entry.body);
    assert.equal(entry.domicile.active, false);
    assert.equal(entry.exaltation.active, false);
    assert.equal(entry.exaltation.sign, null);
    assert.equal(entry.exaltation.degree, null);
    assert.equal(entry.exaltation.orb, null);
    assert.equal(entry.triplicity.active, false);
    assert.equal(entry.triplicity.level, null);
    assert.equal(entry.triplicity.ruler, null);
    assert.equal(entry.detriment.active, false);
    assert.equal(entry.fall.active, false);
    assert.equal(entry.fall.sign, null);
    assert.ok(entry.labels.some((label) => /keine klassische Würdenzuordnung/.test(label)), entry.body);
  }
  assert.equal(result.entries[0].domicile.ruler, "Mars", "Uranus in Widder → Zeichenherrscher Mars bleibt ehrlich sichtbar");
  assert.match(result.config.outerRule, /keine klassische Würdenzuordnung/);
});

test("Rezeptionen: gegenseitige Reception, Herrscherketten, Zyklen und sauberes Ende", () => {
  const result = AstroChart.getReceptions([
    position("Sun", 100),
    position("Moon", 130),
    position("Mars", 10),
    position("Uranus", 40),
    position("Venus", 70),
  ]);
  assert.equal(result.mutual.length, 1);
  const mutual = result.mutual[0];
  assert.equal(mutual.body1, "Sun");
  assert.equal(mutual.body2, "Moon");
  assert.equal(mutual.body1Sign, "Krebs");
  assert.equal(mutual.body2Sign, "Löwe");
  assert.equal(mutual.ruler1, "Moon");
  assert.equal(mutual.ruler2, "Sun");

  const chains = Object.fromEntries(result.chains.map((chain) => [chain.body, chain]));
  const sunChain = chains.Sun;
  assert.equal(sunChain.closed, true);
  assert.equal(sunChain.mutual, true);
  assert.deepEqual(sunChain.steps.map((step) => step.body), ["Sun", "Moon"]);
  assert.deepEqual(sunChain.steps.map((step) => step.ruler), ["Moon", "Sun"]);
  assert.equal(sunChain.steps[0].sign, "Krebs");

  const marsChain = chains.Mars;
  assert.equal(marsChain.closed, true, "eigener Herrscher → Selbstzyklus");
  assert.equal(marsChain.mutual, false);
  assert.equal(marsChain.steps.length, 1);
  assert.equal(marsChain.steps[0].ruler, "Mars");

  const uranusChain = chains.Uranus;
  assert.equal(uranusChain.closed, false);
  assert.deepEqual(uranusChain.steps.map((step) => step.body), ["Uranus", "Venus"]);
  assert.match(uranusChain.endReason, /Mercury/);

  // 3er-Zyklus: Sun → Moon → Jupiter → Sun
  const cycle = AstroChart.getReceptions([
    position("Sun", 100),
    position("Moon", 250),
    position("Jupiter", 130),
  ]);
  const sunCycle = cycle.chains.find((chain) => chain.body === "Sun");
  assert.equal(sunCycle.closed, true);
  assert.equal(sunCycle.mutual, false, "Zykluslänge 3 ist keine gegenseitige Reception");
  assert.deepEqual(sunCycle.steps.map((step) => step.body), ["Sun", "Moon", "Jupiter"]);

  // maxSteps begrenzt die Kette
  const limited = AstroChart.getReceptions([
    position("Sun", 100),
    position("Moon", 250),
    position("Jupiter", 130),
  ], { maxSteps: 2 });
  const limitedChain = limited.chains.find((chain) => chain.body === "Sun");
  assert.equal(limitedChain.steps.length, 2);
  assert.equal(limitedChain.closed, false);
  assert.equal(result.config.maxSteps, 10);
  assert.match(result.config.rule, /Skorpion Mars, Wassermann Saturn, Fische Jupiter/);
  assert.match(result.config.symbolik, /symbolische Konfiguration/);
});

test("Chartformen: jede genannte Form synthetisch auslösbar", () => {
  const bundle = AstroChart.getChartShape([
    position("Sun", 0), position("Moon", 10), position("Mercury", 20), position("Venus", 25),
  ]);
  assert.equal(bundle.type, "bundle");
  assertClose(bundle.coverage, 25, 1e-9, "Bundle-Coverage");
  assertClose(bundle.largestGap, 335, 1e-9, "Bundle größte Lücke");
  assertClose(bundle.coverage + bundle.largestGap, 360, 1e-9, "Coverage + Lücke = 360");
  assertClose(bundle.gaps.reduce((sum, gap) => sum + gap.size, 0), 360, 1e-9, "Lücken summieren zu 360");
  assert.equal(bundle.thresholds.bundleCoverage, 30);

  const bowl = AstroChart.getChartShape([
    position("Sun", 0), position("Moon", 10), position("Mercury", 20),
    position("Venus", 100), position("Mars", 170),
  ]);
  assert.equal(bowl.type, "bowl");
  assertClose(bowl.largestGap, 190, 1e-9, "Bowl größte Lücke");
  assertClose(bowl.coverage, 170, 1e-9, "Bowl-Coverage");
  assert.ok(bowl.clusters.length >= 2);
  assert.ok(bowl.clusters.every((cluster) => Array.isArray(cluster.bodies)));
  assert.match(bowl.description, /Bowl/);

  const seesaw = AstroChart.getChartShape([
    position("Sun", 0), position("Moon", 10), position("Venus", 180), position("Mars", 190),
  ]);
  assert.equal(seesaw.type, "seesaw");
  assertClose(seesaw.largestGap, 170, 1e-9, "Seesaw größte Lücke");
  assert.equal(seesaw.clusters.length, 2);

  const locomotive = AstroChart.getChartShape([
    position("Sun", 0), position("Moon", 10), position("Mercury", 20),
    position("Venus", 150), position("Mars", 180), position("Jupiter", 210),
    position("Saturn", 240), position("Uranus", 270), position("Neptune", 300), position("Pluto", 330),
  ]);
  assert.equal(locomotive.type, "locomotive");
  assert.deepEqual(locomotive.leader, ["Sun", "Moon", "Mercury"]);
  assertClose(locomotive.largestGap, 130, 1e-9, "Locomotive-Lücke nach dem Führer");

  const balancePositions = [
    position("Sun", 0), position("Moon", 60), position("Mercury", 120),
    position("Venus", 180), position("Mars", 240), position("Jupiter", 300),
  ];
  const balance = AstroChart.getChartShape(balancePositions);
  assert.equal(balance.type, "balance");
  assert.match(balance.description, /Balance/);

  assert.equal(AstroChart.getChartShape([]).type, "unstaged");
  assert.equal(AstroChart.getChartShape([position("Sun", 5)]).type, "unstaged");

  // Offene Schwellen überschreibbar, Defaults bleiben unverändert
  const forced = AstroChart.getChartShape(balancePositions, { thresholds: { bundleCoverage: 300 } });
  assert.equal(forced.type, "bundle");
  assert.equal(forced.thresholds.bundleCoverage, 300);
  assert.equal(AstroChart.CHART_SHAPE_DEFAULTS.bundleCoverage, 30);
});

test("Midpoints: kürzerer Bogen über 0/360, Gegenachse, Kontakte, Sortierung und Limit", () => {
  const result = AstroChart.getMidpoints([
    position("Sun", 359),
    position("Moon", 1),
    position("Venus", 180.4),
    position("Mars", 90),
  ]);
  assert.equal(result.orb, 1, "Default-Orb 1");
  assert.equal(result.midpoints.length, 6, "4 Körper → 6 Paare");
  const sunMoon = result.midpoints.find((m) => m.body1 === "Sun" && m.body2 === "Moon");
  assertClose(sunMoon.longitude, 0, 1e-9, "359/1-Mittelpunkt ist 0, nicht 180");
  assertClose(sunMoon.opposite, 180, 1e-9, "Gegenachse");
  assert.notEqual(sunMoon.longitude, 180, "kein falscher arithmetischer 0/360-Mittelwert");
  const axes = sunMoon.contacts.map((contact) => `${contact.body}:${contact.axis}`);
  assert.ok(axes.includes("Sun:midpoint"), "Sun kontaktiert den Mittelpunkt (Orb 1)");
  assert.ok(axes.includes("Moon:midpoint"));
  assert.ok(axes.includes("Venus:opposite"), "Venus 180,4 kontaktiert die Gegenachse 180");
  const venusContact = sunMoon.contacts.find((contact) => contact.body === "Venus");
  assert.equal(venusContact.axis, "opposite");
  assertClose(venusContact.orb, 0.4, 1e-9, "Venus-Orb");
  assert.ok(!axes.includes("Mars:midpoint") && !axes.includes("Mars:opposite"), "Mars 90 außerhalb Orb");
  assert.match(result.config.midpointDefinition, /359/);
  assert.match(result.config.symbolik, /symbolische Konfiguration/);

  // Oppositionsachse: Mittelpunkt 90, Gegenachse 270
  const opposition = AstroChart.getMidpoints([
    position("Sun", 0), position("Moon", 180), position("Venus", 90), position("Mars", 270),
  ]);
  const pair = opposition.midpoints.find((m) => m.body1 === "Sun" && m.body2 === "Moon");
  assertClose(pair.longitude, 90, 1e-9, "Mittelpunkt 0/180 = 90");
  assertClose(pair.opposite, 270, 1e-9, "Gegenachse 270");
  const oppositeContact = pair.contacts.find((contact) => contact.axis === "opposite");
  assert.equal(oppositeContact.body, "Mars");
  assertClose(oppositeContact.orb, 0, 1e-9, "Mars exakt auf der Gegenachse");
  const midpointContact = pair.contacts.find((contact) => contact.axis === "midpoint");
  assert.equal(midpointContact.body, "Venus");

  // Kürzerer Bogen auch rückwärts über 0
  const backward = AstroChart.getMidpoints([position("Sun", 10), position("Moon", 350)]);
  assertClose(backward.midpoints[0].longitude, 0, 1e-9, "10/350-Mittelpunkt ist 0");

  // 10 Körper → 45 Paare
  const ten = Array.from({ length: 10 }, (_, index) => position(`B${index}`, index * 33));
  const many = AstroChart.getMidpoints(ten);
  assert.equal(many.midpoints.length, 45);
  assert.equal(many.config.pairCount, 45);

  // Sortierung nach kleinstem Kontakt-Orb + Limit
  const sorted = AstroChart.getMidpoints([
    position("Sun", 0), position("Moon", 2), position("Venus", 100), position("Mars", 220),
  ], { sortBy: "contactOrb", limit: 2, orb: 1 });
  assert.equal(sorted.midpoints.length, 2);
  assert.equal(sorted.midpoints[0].body1, "Sun");
  assert.equal(sorted.midpoints[0].body2, "Moon");
  assertClose(sorted.midpoints[0].minContactOrb, 1, 1e-9, "einziger Kontakt-Orb");
  assert.equal(sorted.config.returnedCount, 2);
  assert.equal(sorted.config.pairCount, 6);

  const byLongitude = AstroChart.getMidpoints([
    position("Sun", 0), position("Moon", 2), position("Venus", 100),
  ], { sortBy: "longitude" });
  assert.ok(byLongitude.midpoints.every((m, index, arr) => index === 0 || arr[index - 1].longitude <= m.longitude));
});

test("Echte Snapshot-Daten: alle Regeln gegen astronomy-engine-Positionen ohne erfundene Referenzen", () => {
  const date = new Date("2026-06-15T12:00:00Z");
  const snapshot = AstroData.getAstronomySnapshot(date);
  const positions = snapshot.positions;

  // Würden gegen die echten Längen
  const dignities = AstroChart.getEssentialDignities(positions, { isDay: true });
  assert.equal(dignities.entries.length, positions.length);
  for (const entry of dignities.entries) {
    const source = positions.find((p) => p.body === entry.body);
    const longitude = norm(source.geo.longitude);
    assertClose(entry.longitude, longitude, 1e-9, `${entry.body} Länge`);
    assert.equal(entry.signIndex, Math.floor(longitude / 30) % 12, `${entry.body} Zeichenindex`);
    assert.equal(entry.sign, Symbolic.getZodiacPosition(source).sign, `${entry.body} Zeichenname`);
    const table = AstroChart.DIGNITY_TABLES[entry.body];
    if (table) {
      assert.equal(entry.classical, true);
      assert.equal(entry.domicile.active, table.domicile.includes(entry.signIndex), `${entry.body} Domicil`);
      assert.equal(entry.detriment.active, table.detriment.includes(entry.signIndex), `${entry.body} Detriment`);
      assert.equal(entry.exaltation.active, entry.signIndex === table.exaltation.sign, `${entry.body} Exaltation`);
      assert.equal(entry.fall.active, entry.signIndex === table.fall.sign, `${entry.body} Fall`);
    } else {
      assert.equal(entry.classical, false, `${entry.body} outer`);
      assert.equal(entry.exaltation.sign, null);
    }
  }

  // Rezeptionen gegen echte Zeichenherrscher
  const receptions = AstroChart.getReceptions(positions);
  assert.equal(receptions.chains.length, positions.length);
  for (const chain of receptions.chains) {
    assert.ok(chain.steps.length <= 10, "max. 10 Schritte");
    for (const step of chain.steps) {
      assert.equal(step.ruler, AstroChart.RECEPTION_RULERS[step.signIndex], "Schritt-Herrscher");
    }
  }
  for (const mutual of receptions.mutual) {
    assert.equal(mutual.ruler1, mutual.body2);
    assert.equal(mutual.ruler2, mutual.body1);
    const first = positions.find((p) => p.body === mutual.body1);
    const second = positions.find((p) => p.body === mutual.body2);
    assert.equal(AstroChart.RECEPTION_RULERS[Math.floor(norm(first.geo.longitude) / 30) % 12], mutual.body2);
    assert.equal(AstroChart.RECEPTION_RULERS[Math.floor(norm(second.geo.longitude) / 30) % 12], mutual.body1);
  }

  // Chartform aus echten Längen
  const shape = AstroChart.getChartShape(positions);
  assert.ok(["bundle", "seesaw", "locomotive", "bowl", "balance"].includes(shape.type));
  assertClose(shape.coverage + shape.largestGap, 360, 1e-9, "Coverage + größte Lücke");
  assertClose(shape.gaps.reduce((sum, gap) => sum + gap.size, 0), 360, 1e-9, "Lückensumme");

  // Midpoints: 45 Paare, ein Paar unabhängig nachgerechnet
  const midpoints = AstroChart.getMidpoints(positions);
  assert.equal(midpoints.midpoints.length, 45);
  const first = positions[0];
  const second = positions[1];
  const l1 = norm(first.geo.longitude);
  const l2 = norm(second.geo.longitude);
  let offset = l2 - l1;
  while (offset <= -180) offset += 360;
  while (offset > 180) offset -= 360;
  const expectedMid = norm(l1 + offset / 2);
  const pair = midpoints.midpoints.find((m) => m.body1 === first.body && m.body2 === second.body);
  assertClose(pair.longitude, expectedMid, 1e-9, "Midpoint unabhängig nachgerechnet");
  assertClose(pair.opposite, norm(expectedMid + 180), 1e-9, "Gegenachse");
  assert.ok(pair.contacts.every((contact) => contact.orb <= midpoints.orb + 1e-9));
  assert.ok(midpoints.midpoints.every((m) => m.longitude >= 0 && m.longitude < 360));

});

test("UMD: root.AstroChart und module.exports liefern dieselbe API; SymbolicAstro-Positionen werden akzeptiert", () => {
  assert.strictEqual(globalThis.AstroChart, AstroChart);
  for (const name of [
    "getEssentialDignities", "getReceptions", "getChartShape",
    "getMidpoints",
  ]) {
    assert.equal(typeof AstroChart[name], "function", name);
  }
  for (const name of ["DIGNITY_TABLES", "TRIPLICITY_TABLES", "RECEPTION_RULERS", "CHART_SHAPE_DEFAULTS"]) {
    assert.ok(AstroChart[name], name);
  }

  // Bereits aufbereitete getZodiacPosition-Ergebnisse (signIndex/sign/degreeInSign/ruler)
  const zodiac = Symbolic.getZodiacPosition(position("Sun", 125));
  const entry = AstroChart.getEssentialDignities([zodiac], { isDay: true }).entries[0];
  assert.equal(entry.sign, "Löwe");
  assert.equal(entry.signIndex, 4);
  assertClose(entry.degreeInSign, 5, 1e-9, "Grad im Zeichen");
  assert.equal(entry.domicile.active, true);

  // Reine Längen (number) werden ebenfalls akzeptiert
  const shape = AstroChart.getChartShape([0, 10, 20, 25]);
  assert.equal(shape.type, "bundle");
});
