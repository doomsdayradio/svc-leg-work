const test = require("node:test");
const assert = require("node:assert/strict");
const AstroOrbits3D = require("../astro-orbits-3d.js");

test("longitudeToAngle rechnet Grad in Bogenmass um", () => {
  assert.equal(AstroOrbits3D.longitudeToAngle(0), 0);
  assert.ok(Math.abs(AstroOrbits3D.longitudeToAngle(90) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(AstroOrbits3D.longitudeToAngle(180) - Math.PI) < 1e-12);
  assert.ok(Math.abs(AstroOrbits3D.longitudeToAngle(360) - Math.PI * 2) < 1e-12);
});

test("signIndexForLongitude ordnet Laengen den zwoelf Zeichen zu", () => {
  assert.equal(AstroOrbits3D.signIndexForLongitude(0), 0);
  assert.equal(AstroOrbits3D.signIndexForLongitude(29.9), 0);
  assert.equal(AstroOrbits3D.signIndexForLongitude(30), 1);
  assert.equal(AstroOrbits3D.signIndexForLongitude(359.9), 11);
  assert.equal(AstroOrbits3D.signIndexForLongitude(360), 0, "Wrap auf Widder");
  assert.equal(AstroOrbits3D.signIndexForLongitude(-10), 11, "negative Laengen wrappen");
});

test("orbitRadiusForBody staffelt die Bahnen von Mond innen bis Pluto aussen", () => {
  const order = AstroOrbits3D.BODY_ORDER;
  assert.equal(order[0], "Moon");
  assert.equal(order[order.length - 1], "Pluto");
  for (let index = 1; index < order.length; index += 1) {
    const inner = AstroOrbits3D.orbitRadiusForBody(order[index - 1]);
    const outer = AstroOrbits3D.orbitRadiusForBody(order[index]);
    assert.ok(outer > inner, `${order[index]} liegt ausserhalb von ${order[index - 1]}`);
  }
  assert.equal(AstroOrbits3D.orbitRadiusForBody("Unbekannt"), 4, "Fallback-Radius");
});

test("orbitPoint liegt auf der Bahn und folgt der Laenge", () => {
  const radius = AstroOrbits3D.orbitRadiusForBody("Sun");
  const start = AstroOrbits3D.orbitPoint("Sun", 0);
  assert.ok(Math.abs(start.x - radius) < 1e-12 && Math.abs(start.z) < 1e-12, "0 Grad auf +X");
  const quarter = AstroOrbits3D.orbitPoint("Sun", 90);
  assert.ok(Math.abs(quarter.x) < 1e-12 && Math.abs(quarter.z + radius) < 1e-12, "90 Grad Richtung -Z");
  for (const longitude of [0, 45, 123.4, 200, 359]) {
    const point = AstroOrbits3D.orbitPoint("Mars", longitude);
    const distance = Math.hypot(point.x, point.z);
    assert.ok(Math.abs(distance - AstroOrbits3D.orbitRadiusForBody("Mars")) < 1e-9);
  }
});

test("createOrbits liefert ohne THREE/DOM einen No-op-Stub", () => {
  const stub = AstroOrbits3D.createOrbits({});
  assert.equal(stub.enabled, false);
  assert.doesNotThrow(() => {
    stub.render(null);
    stub.render({ positions: [] });
    stub.dispose();
  });
  assert.equal(stub.debug(), null);
  const stub2 = AstroOrbits3D.createOrbits({ container: {} });
  assert.equal(stub2.enabled, false);
});

test("Tierkreis-Konstanten sind vollstaendig", () => {
  assert.equal(AstroOrbits3D.SIGN_NAMES.length, 12);
  assert.equal(AstroOrbits3D.SIGN_GLYPHS.length, 12);
  assert.equal(AstroOrbits3D.SIGN_NAMES[0], "Widder");
  assert.equal(AstroOrbits3D.SIGN_NAMES[11], "Fische");
  assert.equal(AstroOrbits3D.BODY_ORDER.length, 10);
});

test("aspectStrength bildet den Orb innerhalb des Limits auf 0..1 ab", () => {
  assert.equal(AstroOrbits3D.aspectStrength(0, 8), 1, "exakter Aspekt volle Staerke");
  assert.equal(AstroOrbits3D.aspectStrength(8, 8), 0, "am Limit keine Staerke");
  assert.equal(AstroOrbits3D.aspectStrength(4, 8), 0.5, "halbes Limit halbe Staerke");
  assert.ok(AstroOrbits3D.aspectStrength(2, 4) > AstroOrbits3D.aspectStrength(6, 8),
    "engerer relativer Orb ist staerker");
  // Robust gegen fehlende/kaputte Werte
  assert.equal(AstroOrbits3D.aspectStrength(null, null), 0);
  assert.equal(AstroOrbits3D.aspectStrength(3, 0), 0.625, "Limit 0 faellt auf 8 zurueck");
  assert.equal(AstroOrbits3D.aspectStrength(99, 8), 0, "ueber dem Limit auf 0 geklemmt");
});

test("solveKepler loest die Kepler-Gleichung M = E - e*sin(E)", () => {
  for (const eccentricity of [0, 0.3, 0.55, 0.9]) {
    for (const meanAnomaly of [0, 0.5, 1.7, 3.1, 5.5]) {
      const E = AstroOrbits3D.solveKepler(meanAnomaly, eccentricity);
      const residual = E - eccentricity * Math.sin(E) - meanAnomaly;
      assert.ok(Math.abs(residual) < 1e-9, `M=${meanAnomaly} e=${eccentricity} Rest ${residual}`);
    }
  }
});

test("ufoOrbitPosition: Periapsis innen, Apoapsis aussen, geschlossene inklinierte Bahn", () => {
  const orbit = AstroOrbits3D.UFO_ORBIT;
  const periapsis = orbit.semiMajor * (1 - orbit.eccentricity);
  const apoapsis = orbit.semiMajor * (1 + orbit.eccentricity);
  let minRadius = Infinity;
  let maxRadius = 0;
  let maxAbsY = 0;
  for (let step = 0; step < 400; step += 1) {
    const point = AstroOrbits3D.ufoOrbitPosition((step / 400) * orbit.periodSeconds);
    const radius = Math.hypot(point.x, point.y, point.z);
    minRadius = Math.min(minRadius, radius);
    maxRadius = Math.max(maxRadius, radius);
    maxAbsY = Math.max(maxAbsY, Math.abs(point.y));
  }
  assert.ok(Math.abs(minRadius - periapsis) < 0.05, `Periapsis ${minRadius} ~ ${periapsis}`);
  assert.ok(Math.abs(maxRadius - apoapsis) < 0.05, `Apoapsis ${maxRadius} ~ ${apoapsis}`);
  assert.ok(periapsis < 10, "Periapsis liegt im inneren System (Default-Blick)");
  assert.ok(apoapsis > 30, "Apoapsis liegt weit ausserhalb des Default-Blicks");
  assert.ok(maxAbsY > 3, "Bahn verlaesst spuerbar die Ekliptik-Ebene");
  // Nach einer vollen Periode ist das UFO wieder am Startpunkt.
  const start = AstroOrbits3D.ufoOrbitPosition(0);
  const after = AstroOrbits3D.ufoOrbitPosition(orbit.periodSeconds);
  const distance = Math.hypot(start.x - after.x, start.y - after.y, start.z - after.z);
  assert.ok(distance < 1e-9, `Bahn schliesst sich (Distanz ${distance})`);
  // Kepler-Tempo: am Periapsis schneller als an der Apoapsis.
  const speedAt = (t) => {
    const a = AstroOrbits3D.ufoOrbitPosition(t);
    const b = AstroOrbits3D.ufoOrbitPosition(t + 0.05);
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / 0.05;
  };
  // Periapsis-Zeitpunkt suchen (kleinster Radius) und dort mit Apoapsis vergleichen.
  let periapsisT = 0;
  let best = Infinity;
  for (let step = 0; step < 400; step += 1) {
    const t = (step / 400) * orbit.periodSeconds;
    const p = AstroOrbits3D.ufoOrbitPosition(t);
    const radius = Math.hypot(p.x, p.y, p.z);
    if (radius < best) {
      best = radius;
      periapsisT = t;
    }
  }
  const apoapsisT = (periapsisT + orbit.periodSeconds / 2) % orbit.periodSeconds;
  assert.ok(speedAt(periapsisT) > speedAt(apoapsisT) * 1.5, "am Periapsis schneller als an der Apoapsis");
});

test("Planeten-Atmosphaeren pulsieren nicht mehr in der Groesse", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../astro-orbits-3d.js"), "utf8");
  assert.doesNotMatch(source, /halo\.scale\.setScalar/);
  assert.doesNotMatch(source, /emissiveIntensity = entry\.emissiveBase \* \(0\.85/);
});

test("Erd-Textur nutzt echte Kontinent-Umrisse und bleibt beim Reinzoomen klar", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../astro-orbits-3d.js"), "utf8");
  assert.match(source, /lonLatPath/);
  assert.match(source, /CONTINENT_OUTLINES/);
  assert.match(source, /Nordamerika/);
  assert.match(source, /ZOOM_MIN = 0\.12/);
});

test("UFO2_ORBIT: retrograde Bahn schliesst sich und trifft UFO1 regelmaessig", () => {
  const o2 = AstroOrbits3D.UFO2_ORBIT;
  assert.equal(o2.direction, -1, "zweites UFO fliegt retrograd");
  // Bahn schliesst sich nach einer vollen Periode.
  const start = AstroOrbits3D.ufoOrbitPosition(0, o2);
  const after = AstroOrbits3D.ufoOrbitPosition(o2.periodSeconds, o2);
  const closure = Math.hypot(start.x - after.x, start.y - after.y, start.z - after.z);
  assert.ok(closure < 1e-9, `Bahn schliesst sich (Distanz ${closure})`);
  // Erstes Treffen bei t ca. 24 s, nahe dem Periapsis (inneres System).
  const a = AstroOrbits3D.ufoOrbitPosition(24.4, AstroOrbits3D.UFO_ORBIT);
  const b = AstroOrbits3D.ufoOrbitPosition(24.4, o2);
  const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  assert.ok(dist < AstroOrbits3D.ENCOUNTER_DIST, `Treffen-Distanz ${dist} < ${AstroOrbits3D.ENCOUNTER_DIST}`);
  const radius = Math.hypot(a.x, a.y, a.z);
  assert.ok(radius < 12, `Treffen im inneren System (r=${radius})`);
  // Dazwischen sind die UFOs weit auseinander.
  const c = AstroOrbits3D.ufoOrbitPosition(45, AstroOrbits3D.UFO_ORBIT);
  const d = AstroOrbits3D.ufoOrbitPosition(45, o2);
  assert.ok(Math.hypot(c.x - d.x, c.y - d.y, c.z - d.z) > 20, "bei t=45 weit getrennt");
  // Naechstes Treffen etwa 47 s spaeter (t ca. 71.5).
  const e = AstroOrbits3D.ufoOrbitPosition(71.5, AstroOrbits3D.UFO_ORBIT);
  const f = AstroOrbits3D.ufoOrbitPosition(71.5, o2);
  assert.ok(Math.hypot(e.x - f.x, e.y - f.y, e.z - f.z) < AstroOrbits3D.ENCOUNTER_DIST, "zweites Treffen bei t=71.5");
  // Und ein drittes bei t ca. 124.4.
  const g = AstroOrbits3D.ufoOrbitPosition(124.4, AstroOrbits3D.UFO_ORBIT);
  const h = AstroOrbits3D.ufoOrbitPosition(124.4, o2);
  assert.ok(Math.hypot(g.x - h.x, g.y - h.y, g.z - h.z) < AstroOrbits3D.ENCOUNTER_DIST, "drittes Treffen bei t=124.4");
});

test("Kampf-Konstanten sind sinnvoll gesetzt", () => {
  assert.ok(AstroOrbits3D.ENCOUNTER_DIST > 2 && AstroOrbits3D.ENCOUNTER_DIST < 12, "Begegnungsabstand sinnvoll");
  assert.ok(AstroOrbits3D.FIGHT_DURATION >= 3 && AstroOrbits3D.FIGHT_DURATION <= 10, "Kampf dauert ein paar Sekunden");
});
