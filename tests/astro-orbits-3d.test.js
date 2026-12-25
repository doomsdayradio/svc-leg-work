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

test("wrapAngle nutzt die kurze Richtung und combatEvasionAt blendet weiche Ausweichbewegungen", () => {
  assert.ok(Math.abs(AstroOrbits3D.wrapAngle(3.1 - (-3.1)) - -0.08318530717958694) < 1e-12);
  assert.equal(AstroOrbits3D.wrapAngle(0), 0);
  for (const angle of [-20, -Math.PI, -1, 1, Math.PI, 20]) {
    const wrapped = AstroOrbits3D.wrapAngle(angle);
    assert.ok(wrapped >= -Math.PI && wrapped <= Math.PI);
  }
  const duration = AstroOrbits3D.FIGHT_DURATION;
  for (const time of [-1, 0, duration, duration + 1, NaN, Infinity]) {
    assert.equal(AstroOrbits3D.combatEvasionAt(time), 0);
  }
  assert.equal(AstroOrbits3D.combatEvasionAt(0.8), 1);
  assert.equal(AstroOrbits3D.combatEvasionAt(duration / 2), 1);
  assert.ok(AstroOrbits3D.combatEvasionAt(0.001) < 0.00001);
  assert.ok(AstroOrbits3D.combatEvasionAt(duration - 0.001) < 0.00001);
  assert.equal(AstroOrbits3D.combatEvasionAt(1, NaN), 0);
});

test("Warp-Sprünge wechseln deterministisch die Orbitseite und kehren beim nächsten Sprung zurück", () => {
  assert.equal(AstroOrbits3D.WARP_FIRST_SECONDS, 36);
  assert.equal(AstroOrbits3D.WARP_INTERVAL_SECONDS, 43);
  assert.deepEqual(AstroOrbits3D.warpStateAt(35.99, 0), {
    active: false, count: 0, phase: 0, warped: false,
  });
  assert.deepEqual(AstroOrbits3D.warpStateAt(36, 0), {
    active: true, count: 1, phase: 0, warped: true,
  });
  assert.equal(AstroOrbits3D.warpStateAt(36.5, 0).active, true);
  assert.equal(AstroOrbits3D.warpStateAt(36.9, 0).active, false);
  assert.equal(AstroOrbits3D.warpStateAt(79, 0).count, 2);
  assert.equal(AstroOrbits3D.warpStateAt(79, 0).warped, false);
  assert.equal(AstroOrbits3D.warpStateAt(53, 1).count, 1);
  assert.equal(AstroOrbits3D.warpStateAt(100, 1).count, 2);
  assert.equal(AstroOrbits3D.warpStateAt(NaN, 0).count, 0);
  for (const time of [0, 24.4, 71.5]) {
    const normal = AstroOrbits3D.ufoOrbitPosition(time);
    const once = AstroOrbits3D.warpedUfoOrbitPosition(time, AstroOrbits3D.UFO_ORBIT, 1);
    const twice = AstroOrbits3D.warpedUfoOrbitPosition(time, AstroOrbits3D.UFO_ORBIT, 2);
    const threeTimes = AstroOrbits3D.warpedUfoOrbitPosition(time, AstroOrbits3D.UFO_ORBIT, 3);
    const distance = Math.hypot(normal.x - once.x, normal.y - once.y, normal.z - once.z);
    assert.ok(distance > 10, `Warp bei t=${time} auf die andere Orbitseite`);
    assert.ok(Math.hypot(normal.x - twice.x, normal.y - twice.y, normal.z - twice.z) < 1e-9);
    assert.ok(Math.hypot(once.x - threeTimes.x, once.y - threeTimes.y, once.z - threeTimes.z) < 1e-9);
  }
});

test("Fassrollen und Funksprüche haben ruhige, deterministische Zeitfenster", () => {
  assert.equal(AstroOrbits3D.ufoRollAngleAt(21.99, 0), 0);
  assert.equal(AstroOrbits3D.ufoRollAngleAt(22, 0), 0);
  assert.ok(Math.abs(AstroOrbits3D.ufoRollAngleAt(22.8, 0) - Math.PI) < 1e-12);
  assert.equal(AstroOrbits3D.ufoRollAngleAt(23.6, 0), 0);
  assert.ok(Math.abs(AstroOrbits3D.ufoRollAngleAt(35.8, 1) - Math.PI) < 1e-12);
  let previous = 0;
  for (let step = 0; step < 16; step += 1) {
    const angle = AstroOrbits3D.ufoRollAngleAt(22 + step * 0.1, 0);
    assert.ok(angle >= previous, "Rolle läuft ohne Richtungswechsel durch");
    previous = angle;
  }
  assert.equal(AstroOrbits3D.ufoMessageAt(11.99, 0), null);
  assert.deepEqual(AstroOrbits3D.ufoMessageAt(12, 0), {
    text: "HALLO, ERDE!", cycle: 0, progress: 0,
  });
  assert.equal(AstroOrbits3D.ufoMessageAt(13, 0).text, "HALLO, ERDE!");
  assert.equal(AstroOrbits3D.ufoMessageAt(15.21, 0), null);
  assert.equal(AstroOrbits3D.ufoMessageAt(39, 0).text, "HABT IHR WLAN?");
  assert.equal(AstroOrbits3D.ufoMessageAt(21, 1).text, "NICHT FÜTTERN!");
  assert.equal(AstroOrbits3D.ufoMessageAt(NaN, 0), null);
});

test("Erste Kampfbegegnung bleibt kollisionsfrei und ohne Geschwindigkeitssprünge", () => {
  const start = 24.4;
  const stepSize = 0.05;
  const orbits = [AstroOrbits3D.UFO_ORBIT, AstroOrbits3D.UFO2_ORBIT];
  let minimumDistance = Infinity;
  let maximumSpeed = 0;
  let previous = null;
  for (let step = 0; step <= 110; step += 1) {
    const time = start + step * stepSize;
    const evasion = AstroOrbits3D.combatEvasionAt(time - start);
    const positions = orbits.map((orbit, index) => {
      const point = AstroOrbits3D.ufoOrbitPosition(time, orbit);
      const ahead = AstroOrbits3D.ufoOrbitPosition(time + 0.05, orbit);
      const dx = ahead.x - point.x;
      const dz = ahead.z - point.z;
      const length = Math.hypot(dx, dz) || 1;
      const side = index === 0 ? 1 : -1;
      return {
        x: point.x + (dz / length) * 0.4 * evasion * side,
        y: point.y + Math.sin(time * 1.3 + index * 2.1) * 0.06 + (index === 0 ? 1 : -1) * 1.1 * evasion,
        z: point.z + (-dx / length) * 0.4 * evasion * side,
      };
    });
    const distance = Math.hypot(
      positions[0].x - positions[1].x,
      positions[0].y - positions[1].y,
      positions[0].z - positions[1].z,
    );
    minimumDistance = Math.min(minimumDistance, distance);
    if (previous) {
      for (let index = 0; index < 2; index += 1) {
        const speed = Math.hypot(
          positions[index].x - previous[index].x,
          positions[index].y - previous[index].y,
          positions[index].z - previous[index].z,
        ) / stepSize;
        maximumSpeed = Math.max(maximumSpeed, speed);
      }
    }
    previous = positions;
  }
  assert.ok(minimumDistance > 1.8, `Mindestabstand ${minimumDistance}`);
  assert.ok(maximumSpeed < 4.2, `Maximale Bahngeschwindigkeit ${maximumSpeed}`);
});

test("UFO-Modelle sind kleiner/detailliert und Schilde bleiben konstant blau", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../astro-orbits-3d.js"), "utf8");
  assert.equal(AstroOrbits3D.UFO_MODEL_SCALE, 0.72);
  assert.match(source, /addHullPanels/);
  assert.match(source, /const pilot =/);
  assert.match(source, /const centerFin =/);
  assert.match(source, /const thruster =/);
  assert.match(source, /group\.scale\.setScalar\(UFO_MODEL_SCALE\)/);
  const shieldStart = source.indexOf("function addUfoShield");
  const shieldEnd = source.indexOf("function addHullPanels", shieldStart);
  const shieldSource = source.slice(shieldStart, shieldEnd);
  assert.match(shieldSource, /color: 0x66aaff/);
  assert.match(shieldSource, /opacity: 0\.1/);
  assert.doesNotMatch(shieldSource, /Math\.sin|pulse|emissiveIntensity|opacity\s*=/);
});

test("Kampf folgt der Flugrichtung; Warp und Gimmicks sind in den Render-Loop verdrahtet", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../astro-orbits-3d.js"), "utf8");
  assert.doesNotMatch(source, /combat\.mid|combat\.views|faceX|ct \* 1\.9/);
  assert.match(source, /px - craft\.previous\.x/);
  assert.match(source, /wrapAngle\(targetHeading - craft\.heading\)/);
  assert.match(source, /combatEvasionAt\(t - combat\.t0\)/);
  assert.match(source, /1\.1 \* evasion/);
  assert.match(source, /updateWarpJumps\(elapsed\)/);
  assert.match(source, /spawnRing\(craft\.warpFrom/);
  assert.match(source, /ufoRollAngleAt\(t, craft\.index\)/);
  assert.match(source, /ufoMessageAt\(t, craft\.index\)/);
});
