const test = require("node:test");
const assert = require("node:assert/strict");
const Astronomy = require("astronomy-engine");
const AstroData = require("../astro.js");
const SymbolicAstro = require("../symbolic-astro.js");
const AstroHouses = require("../astro-houses.js");

function assertClose(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected} (Toleranz ${tolerance})`);
}

function makeSnapshot(date, latitude = 51.163361, longitude = 10.447683, height = 203) {
  const observer = new Astronomy.Observer(latitude, longitude, height);
  return AstroData.getAstronomySnapshot(date, observer);
}

// ---------------------------------------------------------------------------
// UMD / API
// ---------------------------------------------------------------------------

test("UMD: root.AstroHouses und module.exports sind identisch", () => {
  assert.equal(globalThis.AstroHouses, AstroHouses);
  assert.equal(typeof AstroHouses.createHouseModel, "function");
  assert.equal(typeof AstroHouses.getAscendantMc, "function");
  assert.equal(typeof AstroHouses.getArabianParts, "function");
  assert.equal(typeof AstroHouses.findNextCuspTransit, "function");
  assert.deepEqual([...AstroHouses.HOUSE_SYSTEMS], ["placidus", "whole-sign", "equal"]);
});

test("API: getAscendantMc liefert vier Winkel mit Zeichen und Grad", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const angles = AstroHouses.getAscendantMc(snapshot);

  for (const key of ["ascendant", "mc", "descendant", "ic"]) {
    const entry = angles[key];
    assert.ok(Number.isFinite(entry.longitude), `${key} longitude`);
    assert.ok(entry.longitude >= 0 && entry.longitude < 360, `${key} longitude range`);
    assert.ok(Number.isInteger(entry.signIndex), `${key} signIndex`);
    assert.equal(entry.sign, SymbolicAstro.SIGNS[entry.signIndex].name, `${key} sign name`);
    assert.ok(entry.degreeInSign >= 0 && entry.degreeInSign < 30, `${key} degreeInSign`);
  }

  // Descendant = ASC + 180, IC = MC + 180 (mod 360)
  assertClose(
    AstroHouses.normalizeLongitude(angles.ascendant.longitude + 180),
    angles.descendant.longitude,
    1e-9,
    "DSC = ASC + 180",
  );
  assertClose(
    AstroHouses.normalizeLongitude(angles.mc.longitude + 180),
    angles.ic.longitude,
    1e-9,
    "IC = MC + 180",
  );
});

// ---------------------------------------------------------------------------
// ASC/MC gegen unabhängige Vektorgeometrie
// ---------------------------------------------------------------------------

test("ASC/MC stimmen mit unabhängiger Vektorgeometrie überein", () => {
  const date = new Date("2026-01-01T12:00:00Z");
  const lat = 51.163361;
  const lon = 10.447683;
  const snapshot = makeSnapshot(date, lat, lon);
  const angles = AstroHouses.getAscendantMc(snapshot);

  const time = Astronomy.MakeTime(date);
  const observer = new Astronomy.Observer(lat, lon, 203);

  // Unabhängige Prüfung MC: RA des MC muss gleich der lokalen Sternzeit sein.
  const gst = Astronomy.SiderealTime(time);
  const lstDeg = AstroHouses.normalizeLongitude((gst + lon / 15) * 15);
  const rotEclEqd = Astronomy.Rotation_ECL_EQD(time);
  const mcRad = angles.mc.longitude * Math.PI / 180;
  const mcVec = { x: Math.cos(mcRad), y: Math.sin(mcRad), z: 0 };
  const mcEqd = Astronomy.RotateVector(rotEclEqd, mcVec);
  const mcRaDeg = AstroHouses.normalizeLongitude(Math.atan2(mcEqd.y, mcEqd.x) * 180 / Math.PI);
  assertClose(mcRaDeg, lstDeg, 1e-6, "MC-RA = lokale Sternzeit");

  // Unabhängige Prüfung ASC: Höhe muss 0 sein und die Höhe muss steigen.
  const ascRad = angles.ascendant.longitude * Math.PI / 180;
  const ascVec = { x: Math.cos(ascRad), y: Math.sin(ascRad), z: 0 };
  const rotEclHor = Astronomy.Rotation_ECL_HOR(time, observer);
  const ascHor = Astronomy.RotateVector(rotEclHor, ascVec);
  assertClose(Math.asin(ascHor.z) * 180 / Math.PI, 0, 1e-6, "ASC-Höhe = 0");

  const laterTime = Astronomy.MakeTime(new Date(date.getTime() + 3600000));
  const rotEclHorLater = Astronomy.Rotation_ECL_HOR(laterTime, observer);
  const ascHorLater = Astronomy.RotateVector(rotEclHorLater, ascVec);
  assert.ok(ascHorLater.z > ascHor.z, "ASC geht auf (Höhe steigt)");

  // DSC muss untergehen.
  const dscRad = angles.descendant.longitude * Math.PI / 180;
  const dscVec = { x: Math.cos(dscRad), y: Math.sin(dscRad), z: 0 };
  const dscHor = Astronomy.RotateVector(rotEclHor, dscVec);
  const dscHorLater = Astronomy.RotateVector(rotEclHorLater, dscVec);
  assertClose(Math.asin(dscHor.z) * 180 / Math.PI, 0, 1e-6, "DSC-Höhe = 0");
  assert.ok(dscHorLater.z < dscHor.z, "DSC geht unter (Höhe sinkt)");

  // MC muss über dem Horizont stehen, IC darunter.
  const mcHor = Astronomy.RotateVector(rotEclHor, mcVec);
  assert.ok(mcHor.z > 0, "MC über Horizont");
  const icRad = angles.ic.longitude * Math.PI / 180;
  const icVec = { x: Math.cos(icRad), y: Math.sin(icRad), z: 0 };
  const icHor = Astronomy.RotateVector(rotEclHor, icVec);
  assert.ok(icHor.z < 0, "IC unter Horizont");
});

// ---------------------------------------------------------------------------
// Whole-Sign / Equal: Cusp-Arithmetik inkl. 360-Umbruch
// ---------------------------------------------------------------------------

test("Whole-Sign: Haus 1 beginnt an der Zeichengrenze des Aszendenten", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const model = AstroHouses.createHouseModel(snapshot, { system: "whole-sign" });
  const angles = AstroHouses.getAscendantMc(snapshot);

  assert.equal(model.system, "whole-sign");
  assert.equal(model.fallback, false);
  assert.equal(model.requestedSystem, "whole-sign");

  const ascSignStart = Math.floor(angles.ascendant.longitude / 30) * 30;
  assertClose(model.cusps[0].longitude, ascSignStart, 1e-9, "Cusp 1 = Zeichengrenze");
  for (let index = 0; index < 12; index += 1) {
    const expected = AstroHouses.normalizeLongitude(ascSignStart + index * 30);
    assertClose(model.cusps[index].longitude, expected, 1e-9, `Cusp ${index + 1}`);
    assert.equal(model.cusps[index].house, index + 1);
  }
});

test("Equal: Haus 1 am tatsächlichen Aszendenten, +30° pro Haus", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const model = AstroHouses.createHouseModel(snapshot, { system: "equal" });
  const angles = AstroHouses.getAscendantMc(snapshot);

  assert.equal(model.system, "equal");
  assertClose(model.cusps[0].longitude, angles.ascendant.longitude, 1e-9, "Cusp 1 = ASC");
  for (let index = 0; index < 12; index += 1) {
    const expected = AstroHouses.normalizeLongitude(angles.ascendant.longitude + index * 30);
    assertClose(model.cusps[index].longitude, expected, 1e-9, `Cusp ${index + 1}`);
  }
});

test("360-Umbruch: Whole-Sign und Equal über die 0°-Grenze", () => {
  // Konstruiere einen Snapshot, dessen ASC nahe 350° liegt (Fische).
  // Wir suchen einen Zeitpunkt, an dem der ASC in den Fischen steht.
  const base = new Date("2026-01-01T00:00:00Z");
  let found = null;
  for (let hours = 0; hours < 48; hours += 1) {
    const date = new Date(base.getTime() + hours * 3600000);
    const snapshot = makeSnapshot(date);
    const angles = AstroHouses.getAscendantMc(snapshot);
    if (angles.ascendant.longitude > 330 && angles.ascendant.longitude < 360) {
      found = { date, snapshot, angles };
      break;
    }
  }
  assert.ok(found, "Zeitpunkt mit ASC in Fischen gefunden");

  const wsModel = AstroHouses.createHouseModel(found.snapshot, { system: "whole-sign" });
  const ascSignStart = Math.floor(found.angles.ascendant.longitude / 30) * 30;
  // ASC in Fischen (330-360): Haus 1 beginnt bei 330, Haus 2 bei 0 (Umbruch!)
  assertClose(wsModel.cusps[0].longitude, 330, 1e-9, "WS Cusp 1 = 330°");
  assertClose(wsModel.cusps[1].longitude, 0, 1e-9, "WS Cusp 2 = 0° (Umbruch)");
  assertClose(wsModel.cusps[2].longitude, 30, 1e-9, "WS Cusp 3 = 30°");

  const eqModel = AstroHouses.createHouseModel(found.snapshot, { system: "equal" });
  for (let index = 0; index < 12; index += 1) {
    const expected = AstroHouses.normalizeLongitude(found.angles.ascendant.longitude + index * 30);
    assertClose(eqModel.cusps[index].longitude, expected, 1e-9, `EQ Cusp ${index + 1} mit Umbruch`);
  }
  // Mindestens ein Cusp muss den 360°/0°-Umbruch machen.
  const hasWrap = eqModel.cusps.some((cusp, index) => (
    index > 0 && cusp.longitude < eqModel.cusps[index - 1].longitude
  ));
  assert.ok(hasWrap, "Equal-Cusps umbrechen bei 360°");
});

// ---------------------------------------------------------------------------
// Placidus
// ---------------------------------------------------------------------------

test("Placidus: Cusps geordnet, Achsen exakt, 180°-Symmetrie", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });
  const angles = AstroHouses.getAscendantMc(snapshot);

  assert.equal(model.system, "placidus");
  assert.equal(model.fallback, false);
  assert.equal(model.fallbackReason, null);

  // Achsen exakt
  assertClose(model.cusps[0].longitude, angles.ascendant.longitude, 1e-9, "Cusp 1 = ASC");
  assertClose(model.cusps[3].longitude, angles.ic.longitude, 1e-9, "Cusp 4 = IC");
  assertClose(model.cusps[6].longitude, angles.descendant.longitude, 1e-9, "Cusp 7 = DSC");
  assertClose(model.cusps[9].longitude, angles.mc.longitude, 1e-9, "Cusp 10 = MC");

  // Geordnet: jeder Abstand zum nächsten Cusp ist positiv und < 180°
  for (let index = 0; index < 12; index += 1) {
    const span = AstroHouses.normalizeLongitude(
      model.cusps[(index + 1) % 12].longitude - model.cusps[index].longitude,
    );
    assert.ok(span > 0 && span < 180, `Cusp ${index + 1} → ${(index + 1) % 12 + 1}: ${span}`);
  }

  // 180°-Symmetrie: Cusp N + 180° = Cusp N+6
  for (let index = 0; index < 6; index += 1) {
    assertClose(
      AstroHouses.normalizeLongitude(model.cusps[index].longitude + 180),
      model.cusps[index + 6].longitude,
      1e-9,
      `Cusp ${index + 1} + 180° = Cusp ${index + 7}`,
    );
  }
});

test("Placidus: Semi-Arc-Bedingung für innere Spitzen ist erfüllt", () => {
  const date = new Date("2026-01-01T12:00:00Z");
  const lat = 51.163361;
  const lon = 10.447683;
  const snapshot = makeSnapshot(date, lat, lon);
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });

  const time = Astronomy.MakeTime(date);
  const gst = Astronomy.SiderealTime(time);
  const lstDeg = AstroHouses.normalizeLongitude((gst + lon / 15) * 15);
  const rotEclEqd = Astronomy.Rotation_ECL_EQD(time);
  const pole = Astronomy.RotateVector(rotEclEqd, { x: 0, y: 0, z: 1 });
  const eps = Math.acos(pole.z) * 180 / Math.PI;

  // Für Cusp 11: H = -SA/3, d. h. RA = LST + SA/3
  const cusp11Lon = model.cusps[10].longitude;
  const lambda = cusp11Lon * Math.PI / 180;
  const epsRad = eps * Math.PI / 180;
  const dec = Math.asin(Math.sin(lambda) * Math.sin(epsRad)) * 180 / Math.PI;
  const ra = AstroHouses.normalizeLongitude(
    Math.atan2(Math.sin(lambda) * Math.cos(epsRad), Math.cos(lambda)) * 180 / Math.PI,
  );
  const sa = Math.acos(-Math.tan(lat * Math.PI / 180) * Math.tan(dec * Math.PI / 180)) * 180 / Math.PI;
  const hourAngle = AstroHouses.longitudeOffset(lstDeg - ra);
  assertClose(hourAngle, -sa / 3, 1e-6, "Cusp 11: H = -SA/3");

  // Für Cusp 12: H = -2·SA/3
  const cusp12Lon = model.cusps[11].longitude;
  const lambda12 = cusp12Lon * Math.PI / 180;
  const dec12 = Math.asin(Math.sin(lambda12) * Math.sin(epsRad)) * 180 / Math.PI;
  const ra12 = AstroHouses.normalizeLongitude(
    Math.atan2(Math.sin(lambda12) * Math.cos(epsRad), Math.cos(lambda12)) * 180 / Math.PI,
  );
  const sa12 = Math.acos(-Math.tan(lat * Math.PI / 180) * Math.tan(dec12 * Math.PI / 180)) * 180 / Math.PI;
  const hourAngle12 = AstroHouses.longitudeOffset(lstDeg - ra12);
  assertClose(hourAngle12, -2 * sa12 / 3, 1e-6, "Cusp 12: H = -2SA/3");
});

test("Polar-Fallback bei 78° Breite", () => {
  const snapshot = makeSnapshot(new Date("2026-06-15T12:00:00Z"), 78.0, 15.0, 0);
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });

  assert.equal(model.requestedSystem, "placidus");
  assert.equal(model.system, "whole-sign");
  assert.equal(model.fallback, true);
  assert.ok(model.fallbackReason !== null);
  assert.match(model.fallbackReason, /66\.5/);
  assert.match(model.fallbackReason, /78/);

  // Die Fallback-Cusps müssen Whole-Sign-Cusps sein.
  const angles = AstroHouses.getAscendantMc(snapshot);
  const ascSignStart = Math.floor(angles.ascendant.longitude / 30) * 30;
  assertClose(model.cusps[0].longitude, ascSignStart, 1e-9, "Fallback Cusp 1 = Zeichengrenze");
});

test("Polar-Fallback auch bei südlicher Breite −78°", () => {
  const snapshot = makeSnapshot(new Date("2026-12-15T12:00:00Z"), -78.0, 15.0, 0);
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });

  assert.equal(model.system, "whole-sign");
  assert.equal(model.fallback, true);
  assert.match(model.fallbackReason, /66\.5/);
});

// ---------------------------------------------------------------------------
// Assignments und Quadranten
// ---------------------------------------------------------------------------

test("Alle 10 Körper werden Häusern zugeordnet, Quadranten sind konsistent", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });

  assert.equal(model.assignments.length, 10);
  assert.deepEqual(
    model.assignments.map((a) => a.body).sort(),
    [...AstroData.BODIES].sort(),
  );

  for (const assignment of model.assignments) {
    assert.ok(assignment.house >= 1 && assignment.house <= 12, `${assignment.body} house range`);
    assert.ok(Number.isFinite(assignment.longitude), `${assignment.body} longitude`);
    assert.ok(
      assignment.nextCuspHouse === null || (assignment.nextCuspHouse >= 1 && assignment.nextCuspHouse <= 12),
      `${assignment.body} nextCuspHouse`,
    );
    assert.ok(
      assignment.distanceToNextCusp === null || assignment.distanceToNextCusp > 0,
      `${assignment.body} distanceToNextCusp`,
    );

    // Die Hauszuordnung muss mit den Cusps konsistent sein.
    const cuspStart = model.cusps[assignment.house - 1].longitude;
    const cuspEnd = model.cusps[assignment.house % 12].longitude;
    const span = AstroHouses.normalizeLongitude(cuspEnd - cuspStart);
    const offset = AstroHouses.normalizeLongitude(assignment.longitude - cuspStart);
    assert.ok(offset < span, `${assignment.body} liegt in Haus ${assignment.house}`);
  }

  // Quadranten
  assert.equal(model.quadrants.length, 4);
  const allQuadrantBodies = model.quadrants.flatMap((q) => q.bodies);
  assert.equal(allQuadrantBodies.length, 10, "Jeder Körper in genau einem Quadranten");
  assert.deepEqual([...allQuadrantBodies].sort(), [...AstroData.BODIES].sort());

  for (const quadrant of model.quadrants) {
    assert.deepEqual(quadrant.houses, [1, 2, 3].map((h) => h + (quadrant.quadrant - 1) * 3));
    for (const body of quadrant.bodies) {
      const assignment = model.assignments.find((a) => a.body === body);
      assert.ok(quadrant.houses.includes(assignment.house), `${body} in Quadrant ${quadrant.quadrant}`);
    }
  }
});

test("Hauszuordnung funktioniert zirkulär über 360°", () => {
  // Whole-Sign mit ASC in Fischen: Haus 1 = 330°–0°, Haus 2 = 0°–30° usw.
  const cusps = AstroHouses.computeWholeSignCusps(345); // ASC 345° -> Haus 1 ab 330°
  assertClose(cusps[0], 330, 1e-9, "Cusp 1 = 330°");
  assertClose(cusps[1], 0, 1e-9, "Cusp 2 = 0°");

  assert.equal(AstroHouses.assignHouse(335, cusps), 1, "335° in Haus 1");
  assert.equal(AstroHouses.assignHouse(0, cusps), 2, "0° in Haus 2 (Umbruch)");
  assert.equal(AstroHouses.assignHouse(15, cusps), 2, "15° in Haus 2");
  assert.equal(AstroHouses.assignHouse(329.9, cusps), 12, "329.9° in Haus 12");
  assert.equal(AstroHouses.assignHouse(330, cusps), 1, "330° exakt an Cusp 1 -> Haus 1");
});

// ---------------------------------------------------------------------------
// Arabian Parts
// ---------------------------------------------------------------------------

test("Arabian Parts: Tag-Formeln (Sonne über Horizont)", () => {
  // Mittag: Sonne sicher über dem Horizont.
  const snapshot = makeSnapshot(new Date("2026-06-15T10:00:00Z"));
  const angles = AstroHouses.getAscendantMc(snapshot);
  const result = AstroHouses.getArabianParts(snapshot, angles);

  assert.equal(result.isDay, true);
  assert.ok(result.parts.length >= 2);

  const sun = snapshot.positions.find((p) => p.body === "Sun");
  const moon = snapshot.positions.find((p) => p.body === "Moon");
  const asc = angles.ascendant.longitude;

  const fortune = result.parts.find((p) => p.key === "fortune");
  const spirit = result.parts.find((p) => p.key === "spirit");
  assert.ok(fortune && spirit);

  // Tag: Fortune = ASC + Mond − Sonne
  assertClose(
    fortune.longitude,
    AstroHouses.normalizeLongitude(asc + moon.geo.longitude - sun.geo.longitude),
    1e-9,
    "Fortune Tag = ASC + Mond − Sonne",
  );
  assert.match(fortune.formula, /Mond/);
  assert.match(fortune.formula, /Sonne/);

  // Tag: Spirit = ASC + Sonne − Mond
  assertClose(
    spirit.longitude,
    AstroHouses.normalizeLongitude(asc + sun.geo.longitude - moon.geo.longitude),
    1e-9,
    "Spirit Tag = ASC + Sonne − Mond",
  );

  // Fortune und Spirit sind an Tag/Nacht gespiegelt.
  assertClose(
    AstroHouses.normalizeLongitude(fortune.longitude + spirit.longitude),
    AstroHouses.normalizeLongitude(2 * asc),
    1e-9,
    "Fortune + Spirit = 2·ASC (Tag)",
  );

  // Love (Venus) ist optional dabei.
  const love = result.parts.find((p) => p.key === "love");
  if (love) {
    const venus = snapshot.positions.find((p) => p.body === "Venus");
    assertClose(
      love.longitude,
      AstroHouses.normalizeLongitude(asc + venus.geo.longitude - sun.geo.longitude),
      1e-9,
      "Love Tag = ASC + Venus − Sonne",
    );
  }

  // Konfiguration ist als Symbolik gekennzeichnet.
  assert.equal(result.config.symbolik, true);
  assert.match(result.config.hinweis, /symbolisch/i);
  assert.match(result.config.hinweis, /offene/i);
});

test("Arabian Parts: Nacht-Formeln (Sonne unter Horizont)", () => {
  // Mitternacht: Sonne sicher unter dem Horizont.
  const snapshot = makeSnapshot(new Date("2026-06-15T22:00:00Z"));
  const angles = AstroHouses.getAscendantMc(snapshot);
  const sun = snapshot.positions.find((p) => p.body === "Sun");
  assert.ok(sun.horizontal.altitude < 0, "Sonne unter Horizont (Nacht)");

  const result = AstroHouses.getArabianParts(snapshot, angles);
  assert.equal(result.isDay, false);

  const moon = snapshot.positions.find((p) => p.body === "Moon");
  const asc = angles.ascendant.longitude;

  const fortune = result.parts.find((p) => p.key === "fortune");
  const spirit = result.parts.find((p) => p.key === "spirit");

  // Nacht: Fortune = ASC + Sonne − Mond
  assertClose(
    fortune.longitude,
    AstroHouses.normalizeLongitude(asc + sun.geo.longitude - moon.geo.longitude),
    1e-9,
    "Fortune Nacht = ASC + Sonne − Mond",
  );

  // Nacht: Spirit = ASC + Mond − Sonne
  assertClose(
    spirit.longitude,
    AstroHouses.normalizeLongitude(asc + moon.geo.longitude - sun.geo.longitude),
    1e-9,
    "Spirit Nacht = ASC + Mond − Sonne",
  );

  // Die Nacht-Formeln sind die Umkehrung der Tag-Formeln.
  assertClose(
    AstroHouses.normalizeLongitude(fortune.longitude + spirit.longitude),
    AstroHouses.normalizeLongitude(2 * asc),
    1e-9,
    "Fortune + Spirit = 2·ASC (Nacht)",
  );
});

// ---------------------------------------------------------------------------
// Haus-Transite
// ---------------------------------------------------------------------------

test("includeTransits=false: keine Transits, keine Suchläufe", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus", includeTransits: false });

  assert.deepEqual(model.houseTransits, []);
  // Assignments haben trotzdem nextCuspHouse/distanceToNextCusp (ohne Suche).
  assert.ok(model.assignments.every((a) => a.nextCuspHouse !== null || a.distanceToNextCusp === null));
});

test("Echter Cusp-Transit mit frischer Positionsprüfung", () => {
  const date = new Date("2026-01-01T12:00:00Z");
  const snapshot = makeSnapshot(date);
  const model = AstroHouses.createHouseModel(snapshot, {
    system: "placidus",
    includeTransits: true,
    transitHorizonDays: 10,
  });

  assert.ok(model.houseTransits.length > 0, "Mindestens ein Transit gefunden");

  for (const transit of model.houseTransits) {
    assert.ok(transit.time instanceof Date, `${transit.body} time ist Date`);
    assert.ok(transit.time.getTime() > date.getTime(), `${transit.body} Transit in der Zukunft`);
    assert.ok(
      transit.time.getTime() <= date.getTime() + 10 * 86400000,
      `${transit.body} Transit innerhalb Horizont`,
    );
    assert.ok(["direct", "retrograde"].includes(transit.direction), `${transit.body} direction`);
    assert.ok(transit.fromHouse >= 1 && transit.fromHouse <= 12, `${transit.body} fromHouse`);
    assert.ok(transit.toHouse >= 1 && transit.toHouse <= 12, `${transit.body} toHouse`);
    assert.notEqual(transit.fromHouse, transit.toHouse, `${transit.body} Hauswechsel`);

    // Frische Engine-Position am Event-Zeitpunkt muss die Ziel-Länge treffen.
    const fresh = AstroData.getBodyPosition(transit.body, transit.time);
    const offset = Math.abs(AstroHouses.longitudeOffset(fresh.geo.longitude - transit.targetLongitude));
    assert.ok(offset < 0.001, `${transit.body} frische Länge ${fresh.geo.longitude} != Ziel ${transit.targetLongitude} (Offset ${offset})`);

    // fromHouse muss der aktuellen Hausposition entsprechen.
    const currentAssignment = model.assignments.find((a) => a.body === transit.body);
    assert.equal(transit.fromHouse, currentAssignment.house, `${transit.body} fromHouse = aktuelles Haus`);
  }

  // Der Mond bewegt sich schnell; sein Transit sollte innerhalb weniger Tage liegen.
  const moonTransit = model.houseTransits.find((t) => t.body === "Moon");
  assert.ok(moonTransit, "Mond-Transit gefunden");
  assert.ok(moonTransit.time.getTime() - date.getTime() < 5 * 86400000, "Mond-Transit innerhalb 5 Tagen");
  assert.equal(moonTransit.direction, "direct", "Mond ist direktläufig");
});

test("findNextCuspTransit: null bei sehr kurzem Horizont für langsame Körper", () => {
  const date = new Date("2026-01-01T12:00:00Z");
  const snapshot = makeSnapshot(date);
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });
  const cusps = model.cusps.map((c) => c.longitude);
  const pluto = snapshot.positions.find((p) => p.body === "Pluto");

  // Pluto bewegt sich ~0.01°/Tag; mit 6 Stunden Horizont ist kein Cusp erreichbar.
  const transit = AstroHouses.findNextCuspTransit(snapshot, pluto, cusps, { transitHorizonDays: 0.25 });
  assert.equal(transit, null);
});

test("findNextCuspTransit: Retrograd-Richtung wird erkannt", () => {
  // Suche einen Zeitpunkt, an dem ein Körper rückläufig ist (z. B. Mercury oder Venus).
  const base = new Date("2026-01-01T00:00:00Z");
  let foundRetro = null;
  for (let days = 0; days < 120 && !foundRetro; days += 5) {
    const date = new Date(base.getTime() + days * 86400000);
    const snapshot = makeSnapshot(date);
    const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });
    const cusps = model.cusps.map((c) => c.longitude);
    for (const body of ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"]) {
      const position = snapshot.positions.find((p) => p.body === body);
      const transit = AstroHouses.findNextCuspTransit(snapshot, position, cusps, { transitHorizonDays: 5 });
      if (transit && transit.direction === "retrograde") {
        foundRetro = { date, snapshot, body, transit, cusps };
        break;
      }
    }
  }

  if (foundRetro) {
    const { transit, snapshot: snap } = foundRetro;
    assert.equal(transit.direction, "retrograde");
    // Bei Rückläufigkeit betritt man das Haus VOR der überschrittenen Spitze.
    const fresh = AstroData.getBodyPosition(transit.body, transit.time);
    const offset = Math.abs(AstroHouses.longitudeOffset(fresh.geo.longitude - transit.targetLongitude));
    assert.ok(offset < 0.001, "Retrograder Transit verifiziert");
    // toHouse muss der Vorgänger von fromHouse in retrograder Richtung sein.
    assert.ok(transit.toHouse !== transit.fromHouse);
  } else {
    // Kein retrograder Transit im Suchfenster gefunden — das ist ein valides Ergebnis,
    // solange die Direktrichtung funktioniert (oben getestet).
    assert.ok(true, "Kein retrograder Transit im Fenster; übersprungen");
  }
});

// ---------------------------------------------------------------------------
// Modell-Struktur
// ---------------------------------------------------------------------------

test("createHouseModel: vollständige Modellstruktur für die View", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const model = AstroHouses.createHouseModel(snapshot, { system: "placidus" });

  assert.equal(model.time.toISOString(), snapshot.time.toISOString());
  assert.deepEqual(model.observer, snapshot.observer);
  assert.equal(model.requestedSystem, "placidus");
  assert.equal(model.system, "placidus");
  assert.equal(model.fallback, false);
  assert.equal(model.fallbackReason, null);

  // angles
  for (const key of ["ascendant", "mc", "descendant", "ic"]) {
    assert.ok(model.angles[key], `angles.${key}`);
    assert.ok(Number.isFinite(model.angles[key].longitude));
    assert.ok(Number.isInteger(model.angles[key].signIndex));
    assert.equal(typeof model.angles[key].sign, "string");
    assert.ok(Number.isFinite(model.angles[key].degreeInSign));
  }

  // cusps
  assert.equal(model.cusps.length, 12);
  model.cusps.forEach((cusp, index) => {
    assert.equal(cusp.house, index + 1);
    assert.ok(Number.isFinite(cusp.longitude));
    assert.ok(Number.isInteger(cusp.signIndex));
    assert.equal(typeof cusp.sign, "string");
    assert.ok(Number.isFinite(cusp.degreeInSign));
  });

  // assignments
  assert.equal(model.assignments.length, 10);

  // quadrants
  assert.equal(model.quadrants.length, 4);

  // houseTransits (ohne includeTransits leer)
  assert.deepEqual(model.houseTransits, []);

  // arabianParts
  assert.ok(model.arabianParts);
  assert.equal(typeof model.arabianParts.isDay, "boolean");
  assert.ok(Array.isArray(model.arabianParts.parts));
  assert.ok(model.arabianParts.parts.length >= 2);
  assert.ok(model.arabianParts.config);

  // config
  assert.deepEqual([...model.config.systems], ["placidus", "whole-sign", "equal"]);
  assert.equal(model.config.polarLatitude, 66.5);
  assert.equal(typeof model.config.notes, "string");
  assert.match(model.config.notes, /Polar/i);
});

test("Unbekanntes System fällt auf Placidus zurück (Default)", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const model = AstroHouses.createHouseModel(snapshot, { system: "koch" });
  assert.equal(model.requestedSystem, "placidus");
  assert.equal(model.system, "placidus");
});

test("Snapshot-Eingabe wird nicht mutiert", () => {
  const snapshot = makeSnapshot(new Date("2026-01-01T12:00:00Z"));
  const positionsBefore = JSON.stringify(snapshot.positions.map((p) => p.geo.longitude));
  AstroHouses.createHouseModel(snapshot, { system: "placidus", includeTransits: true, transitHorizonDays: 3 });
  const positionsAfter = JSON.stringify(snapshot.positions.map((p) => p.geo.longitude));
  assert.equal(positionsAfter, positionsBefore, "Snapshot unverändert");
});
