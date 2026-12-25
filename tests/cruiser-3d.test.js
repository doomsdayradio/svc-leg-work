const test = require("node:test");
const assert = require("node:assert/strict");
const Cruiser3D = require("../cruiser-3d.js");

test("createCruiser3D liefert ohne THREE einen No-op-Stub", () => {
  assert.equal(typeof THREE, "undefined");
  const cruiser = Cruiser3D.createCruiser3D({
    container: { appendChild() {} },
    getSnapshot: () => ({}),
  });
  assert.equal(cruiser.enabled, false);
  assert.doesNotThrow(() => cruiser.dispose());
  assert.equal(cruiser.debug(), null);
});

test("createCruiser3D liefert ohne Container oder Snapshot-Getter einen Stub", () => {
  assert.equal(Cruiser3D.createCruiser3D({}).enabled, false);
  assert.equal(Cruiser3D.createCruiser3D().enabled, false);
  assert.equal(Cruiser3D.createCruiser3D({ container: {} }).enabled, false);
});

test("Lambert-Materialien verwenden keine nicht unterstützten flatShading-Optionen", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.doesNotMatch(source, /new THREE\.MeshLambertMaterial\(\{[^}]*flatShading/);
});

test("WEATHER_VISUALS deckt alle Wettertypes ab", () => {
  const CruiserGame = require("../cruiser.js");
  for (const weather of CruiserGame.WEATHER_TYPES) {
    const visual = Cruiser3D.WEATHER_VISUALS[weather.id];
    assert.ok(visual, `Visual fuer ${weather.id}`);
    assert.ok(typeof visual.fog === "number");
    assert.ok(typeof visual.density === "number");
    assert.ok(typeof visual.particle === "number");
  }
});

test("3D-Modul hat eigene Frame-Loop und keinen Klick-Rueckruf mehr", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.doesNotMatch(source, /onCarClick/);
  assert.doesNotMatch(source, /pointerdown/);
  assert.match(source, /requestAnimationFrame\(frame\)/);
  assert.match(source, /getSnapshot\(\)/);
  // Bewusst ohne outputEncoding-Zuweisung (r128-Konvention des Projekts).
  assert.doesNotMatch(source, /renderer\.outputEncoding\s*=/);
});

test("app.js verdrahtet die 3D-Szene mit Snapshot-Getter ohne Klick-Rueckruf", () => {
  const fs = require("node:fs");
  const app = fs.readFileSync(require.resolve("../app.js"), "utf8");
  assert.match(app, /window\.Cruiser3D\.createCruiser3D\(/);
  assert.match(app, /getSnapshot: \(\) => window\.CruiserGame\.getSnapshot\(cruiserState\)/);
  assert.match(app, /window\.CruiserGame\.update\(cruiserState, cruiserDelta, Math\.random\)/);
  assert.match(app, /processCruiserEvents\(cruiserEvents\)/);
  assert.doesNotMatch(app, /onCarClick/);
  assert.doesNotMatch(app, /onRecallCar/);
  // Das alte Runden-Intervall ist entfernt.
  assert.doesNotMatch(app, /playCruiserRound/);
  assert.doesNotMatch(app, /cruiserAuto/);
});

test("Nebel-Fog ist entschaerft und Scheinwerfer sind verdrahtet", () => {
  // Regression: Die Nebel-Dichte darf nicht wieder zur grauen Wand werden.
  assert.ok(Cruiser3D.WEATHER_VISUALS.fog.density < 0.02, "Nebel-Dichte unter 0.02");
  for (const weather of Object.keys(Cruiser3D.WEATHER_VISUALS)) {
    assert.ok(typeof Cruiser3D.WEATHER_VISUALS[weather].beam === "number", `beam fuer ${weather}`);
  }
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.match(source, /new THREE\.SpotLight\(/);
  assert.match(source, /ConeGeometry\(/);
  assert.match(source, /emissiveIntensity/);
});

test("Drohnen fliegen auf eigenen geneigten Bahnen ohne Bobbing", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  // Bahnparameter kommen aus dem Snapshot, nicht mehr aus Konstanten allein.
  assert.match(source, /sat\.radius/);
  assert.match(source, /sat\.tilt/);
  // Alter Doppel-Frequenz-Bob und das Taumeln sind entfernt.
  assert.doesNotMatch(source, /Math\.sin\(angle \* 2\)/);
  assert.doesNotMatch(source, /rotation\.z \+= delta/);
});

test("Kamera umrundet die Mitte, Horizont geht im Wetter auf", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  // Langsame 360-Grad-Umrundung statt festem Schwenk (mit Debug-Orbit-Hook).
  assert.match(source, /const orbitAngle = orbitOverride !== null \? orbitOverride : elapsed \* 0\.04;/);
  assert.match(source, /const orbitCam = \{ radius: 96, height: 54 \};/);
  assert.match(source, /Math\.sin\(orbitAngle\) \* orbitCam\.radius \* fit/);
  assert.match(source, /Math\.cos\(orbitAngle\) \* orbitCam\.radius \* fit/);
  // Naehere, flachere Kamera mit Aspect-Fit fuer schmale Buehnen.
  assert.match(source, /const fit = Math\.max\(1, 1\.5 \/ Math\.max\(0\.4, camera\.aspect\)\);/);
  // Hintergrund folgt der Nebelfarbe, Boden reicht bis in den Nebel,
  // Bergkette saugt den Horizont auf.
  assert.match(source, /scene\.background = new THREE\.Color\(WEATHER_VISUALS\.clear\.fog\)/);
  assert.match(source, /scene\.background\.copy\(weather\.fogColor\)/);
  assert.match(source, /PlaneGeometry\(1200, 1200, 200, 200\)/);
  assert.match(source, /mountainMaterial/);
  assert.match(source, /PerspectiveCamera\(50, 1, 0\.1, 1500\)/);
});

test("Gelaende, Kurven, Sperren und weiche Scheinwerfer sind verdrahtet", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.match(source, /groundHeight/);
  assert.match(source, /pointOnEdge/);
  assert.match(source, /drapeGeometry/);
  assert.match(source, /terrainDiscGeometry/);
  assert.match(source, /updateClosures/);
  assert.match(source, /CanvasTexture/);
  assert.match(source, /rotation\.order = "YXZ"/);
  // Der harte Kegelkoerper an den Scheinwerfern ist entfernt (Bergkegel bleiben).
  assert.doesNotMatch(source, /ConeGeometry\(2\.6/);
  // Hindernisse: Builder, Update und Snapshot-Verdrahtung.
  assert.match(source, /buildObstacles\(snapshot\)/);
  assert.match(source, /updateObstacles\(delta\)/);
  assert.match(source, /snapshot\.obstacles \|\| \[\]/);
  assert.match(source, /TorusGeometry/);
  assert.match(source, /PointLight/);
  assert.match(source, /HALF_WIDTH = 4\.0/);
});

test("Wasteland-Details: strassenfreie Streuung, Graffiti und schwarzer Auspuff", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.match(source, /function scenerySpot\(/);
  assert.match(source, /game\.distanceToRoad\(x, z\)/);
  assert.match(source, /roadDistance > roadHalf \+ objectRadius \+ 1\.4/);
  assert.match(source, /index < 16; index \+= 1/);
  assert.match(source, /index < 85; index \+= 1/);
  assert.match(source, /const graffitiText = "Doomsday Radio"/);
  assert.match(source, /new THREE\.CanvasTexture\(graffitiCanvas\)/);
  assert.match(source, /color: 0x090909/);
  assert.match(source, /index < 14; index \+= 1/);
  assert.match(source, /baseDish\.rotation\.y \+= delta \* 0\.35/);
  assert.match(source, /terrainDiscGeometry\(node\.x, node\.z, 4\.75/);
});

test("Große Garage und Download-Balken über dem Auto sind verdrahtet", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.match(source, /RingGeometry\(15\.5, 17\.5/);
  assert.match(source, /garageDoors/);
  assert.match(source, /ZENTRALE GESPERRT/);
  assert.match(source, /downloadMarker/);
  assert.match(source, /updateDownloadMarker\(visual, car, groundY\)/);
  assert.match(source, /car\.downloadProgress/);
  assert.match(source, /downloadTexture\.needsUpdate = true/);
  assert.match(source, /downloadMarkers:/);
  const view = fs.readFileSync(require.resolve("../cruiser-view.js"), "utf8");
  assert.match(view, /downloading: "Daten-Download"/);
  assert.match(view, /car\.downloadProgress/);
});

test("Kaputte Autos zeigen Reparatur-Symbol und Sekunden-Countdown über dem Fahrzeug", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.match(source, /repairMarker/);
  assert.match(source, /updateRepairMarker\(visual, car, groundY\)/);
  assert.match(source, /🔧/);
  assert.match(source, /REPARATUR/);
  assert.match(source, /car\.repairSecondsLeft/);
  assert.match(source, /repairTexture\.needsUpdate = true/);
  assert.match(source, /repairMarkers:/);
  const view = fs.readFileSync(require.resolve("../cruiser-view.js"), "utf8");
  assert.match(view, /car\.repairSecondsLeft/);
});

test("Sammelnde Autos zeigen einen Loading-Ring mit Datenfortschritt über dem Fahrzeug", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../cruiser-3d.js"), "utf8");
  assert.match(source, /loadingMarker/);
  assert.match(source, /updateLoadingMarker\(visual, car, groundY\)/);
  assert.match(source, /car\.sampleProgress/);
  assert.match(source, /DATEN-LOAD/);
  assert.match(source, /ctx\.arc\(/);
  assert.match(source, /loadingTexture\.needsUpdate = true/);
  assert.match(source, /loadingMarkers:/);
  const view = fs.readFileSync(require.resolve("../cruiser-view.js"), "utf8");
  assert.match(view, /car\.sampling/);
  assert.match(view, /car\.sampleSecondsLeft/);
  assert.match(view, /Daten-Load/);
});
