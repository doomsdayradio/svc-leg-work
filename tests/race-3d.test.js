const test = require("node:test");
const assert = require("node:assert/strict");
const Race3D = require("../race-3d.js");

const FULL_TURN = Math.PI * 2;

test("laneRadii3D skaliert die 2D-Spuren in Welt-Einheiten", () => {
  const inner = Race3D.laneRadii3D(1);
  assert.ok(Math.abs(inner.rx - 270 * 0.06) < 1e-9);
  assert.ok(Math.abs(inner.rz - 100 * 0.06) < 1e-9);
  // Langgezogenes 400m-Oval: deutlich laenger als breit (Olympia-Bahn).
  assert.ok(inner.rx / inner.rz > 2.5, "Arena ist langgezogen wie eine 400m-Bahn");
  for (let lane = 2; lane <= 6; lane += 1) {
    const radii = Race3D.laneRadii3D(lane);
    const previous = Race3D.laneRadii3D(lane - 1);
    assert.ok(radii.rx > previous.rx, `Spur ${lane} liegt ausserhalb bei rx`);
    assert.ok(radii.rz > previous.rz, `Spur ${lane} liegt ausserhalb bei rz`);
  }
});

test("ovalPoint liegt auf der Ellipse und folgt dem Winkel", () => {
  for (let lane = 1; lane <= 6; lane += 1) {
    const { rx, rz } = Race3D.laneRadii3D(lane);
    for (const angle of [0, 0.7, 1.9, 3.4, 5.5]) {
      const point = Race3D.ovalPoint(lane, angle);
      const ellipse = (point.x / rx) ** 2 + (point.z / rz) ** 2;
      assert.ok(Math.abs(ellipse - 1) < 1e-9, `Spur ${lane}, Winkel ${angle} auf der Ellipse`);
    }
    const start = Race3D.ovalPoint(lane, 0);
    assert.ok(Math.abs(start.x - rx) < 1e-9 && Math.abs(start.z) < 1e-9, "Winkel 0 = Start/Ziel rechts");
    const quarter = Race3D.ovalPoint(lane, Math.PI / 2);
    assert.ok(Math.abs(quarter.x) < 1e-9 && Math.abs(quarter.z - rz) < 1e-9, "Winkel pi/2 = Scheitel");
  }
});

test("tangentYaw zeigt entlang der Fahrtrichtung", () => {
  for (let lane = 1; lane <= 6; lane += 1) {
    const { rx, rz } = Race3D.laneRadii3D(lane);
    for (let step = 0; step < 16; step += 1) {
      const angle = (step / 16) * FULL_TURN;
      const yaw = Race3D.tangentYaw(lane, angle);
      // Lokale +X-Achse nach rotation.y = yaw in Weltkoordinaten.
      const fx = Math.cos(yaw);
      const fz = -Math.sin(yaw);
      // Tangente der Ellipse in Fahrtrichtung (steigender Winkel).
      const tx = -Math.sin(angle) * rx;
      const tz = Math.cos(angle) * rz;
      const cross = fx * tz - fz * tx;
      const dot = fx * tx + fz * tz;
      assert.ok(Math.abs(cross) < 1e-9, `Spur ${lane}, Winkel ${angle}: parallel zur Tangente`);
      assert.ok(dot > 0, `Spur ${lane}, Winkel ${angle}: in Fahrtrichtung, nicht rueckwaerts`);
    }
  }
});

test("createStadium liefert ohne THREE/DOM einen No-op-Stub", () => {
  const stub = Race3D.createStadium({});
  assert.equal(stub.enabled, false);
  assert.doesNotThrow(() => {
    stub.render(null);
    stub.render({ pigs: [] });
    stub.toggle();
    stub.dispose();
  });
  // Auch mit atrappenhaften Containern, aber ohne THREE im Node-Kontext.
  const stub2 = Race3D.createStadium({ container: {}, svg: {} });
  assert.equal(stub2.enabled, false);
});

test("Rennschweine: Charakter-Details und Animation sind verdrahtet", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../race-3d.js"), "utf8");
  assert.match(source, /tailParts/);
  assert.match(source, /snoutDisk/);
  assert.match(source, /monocle/);
  assert.match(source, /fuelTank/);
  assert.match(source, /entry\.eyes/);
  assert.match(source, /entry\.scarf/);
  assert.match(source, /entry\.snoutTip/);
});

test("Roemische Arena: Fassade, Fackeln, Banner, Ruinen und Screen-Animationen sind verdrahtet", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../race-3d.js"), "utf8");
  assert.match(source, /buildRomanFacade/);
  assert.match(source, /addRubblePile/);
  assert.match(source, /torchFlames/);
  assert.match(source, /bannerCloths/);
  assert.match(source, /makeSandTexture/);
  assert.match(source, /addColumnStump/);
  assert.match(source, /dustMotes/);
  assert.match(source, /updateArenaFX/);
  assert.match(source, /drawScreenFX/);
  assert.match(source, /drawBoard\(snapshot, elapsed\)/);
  assert.match(source, /sensorEye/);
  assert.match(source, /onAirMaterial/);
  assert.match(source, /COLOSSEUM ÖDLAND/);
});
