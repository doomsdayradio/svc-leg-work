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

test("Connection Lost erscheint kurz, deterministisch und nur alle paar Minuten", () => {
  const first = Race3D.CONNECTION_LOST_FIRST_SECONDS;
  const interval = Race3D.CONNECTION_LOST_INTERVAL_SECONDS;
  const duration = Race3D.CONNECTION_LOST_DURATION_SECONDS;
  assert.equal(first, 90);
  assert.equal(interval, 150);
  assert.equal(duration, 2.5);
  assert.equal(Race3D.BOARD_REFRESH_HZ, 4);
  assert.equal(Race3D.CONNECTION_LOST_REFRESH_HZ, 8);
  for (const invalid of [NaN, Infinity, -Infinity, -1]) {
    assert.equal(Race3D.connectionLostAt(invalid), false);
  }
  for (let cycle = 0; cycle < 4; cycle += 1) {
    const start = first + cycle * interval;
    assert.equal(Race3D.connectionLostAt(start - 0.001), false);
    assert.equal(Race3D.connectionLostAt(start), true);
    assert.equal(Race3D.connectionLostAt(start + duration - 0.001), true);
    assert.equal(Race3D.connectionLostAt(start + duration), false);
    assert.equal(Race3D.connectionLostAt(start + interval - 0.001), false);
  }
});

test("Displayfehler bleiben deterministisch auf kleine lokale Bereiche begrenzt", () => {
  assert.equal(Race3D.displayGlitchAt(0), null);
  assert.equal(Race3D.displayGlitchAt(NaN), null);
  const glitch = Race3D.displayGlitchAt(4.25);
  assert.ok(glitch, "bei t=4.25 ist ein lokaler Glitch aktiv");
  assert.deepEqual(Race3D.displayGlitchAt(4.25), glitch);
  assert.equal(glitch.width, 180);
  assert.equal(glitch.height, 6);
  assert.ok(glitch.x >= 0 && glitch.x + glitch.width <= 1024);
  assert.ok(glitch.y >= 0 && glitch.y + glitch.height <= 340);
  assert.ok(Math.abs(glitch.shift) <= 3);
  assert.ok(glitch.width * glitch.height < 1024 * 340 * 0.01);
  const panel = Race3D.CONNECTION_LOST_PANEL;
  assert.deepEqual(panel, { x: 332, y: 112, width: 360, height: 116 });
  assert.ok(panel.x > 0 && panel.y > 0);
  assert.ok(panel.x + panel.width < 1024 && panel.y + panel.height < 340);
  assert.ok(panel.width * panel.height < 1024 * 340 * 0.13);
});

test("Motoradschweine-Display: kein Vollbild-Flackern und dezente Pixelfehler", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../race-3d.js"), "utf8");
  assert.doesNotMatch(source, /elapsed\s*\*\s*31/);
  assert.doesNotMatch(source, /boardScreen\.material\.color\.setScalar/);
  assert.doesNotMatch(source, /Math\.floor\(\(animTime \|\| 0\) \* 20\)/);
  assert.match(source, /time - lastBoardDrawAt < 1 \/ refreshHz/);
  assert.match(source, /boardScreen\.position\.set\(0, 0, 0\.24\)/);
  assert.match(source, /polygonOffsetFactor: -2/);
  assert.match(source, /displayGlitchAt\(t\)/);
  assert.match(source, /drawConnectionLost\(ctx, time\)/);
  assert.match(source, /"Connection Lost"/);
  assert.doesNotMatch(source, /Math\.sin\(time \* 3\.2\) > 0/);
  assert.doesNotMatch(source, /borderPulse/);
  assert.match(source, /boardTexture\.generateMipmaps = false/);
  assert.match(source, /boardTexture\.minFilter = THREE\.LinearFilter/);
  assert.match(source, /boardScreen\.renderOrder = 2/);
  assert.match(source, /drawScreenFX\(ctx, time, snapshot\);\r?\n      if \(connectionLost\)/);
  const fxStart = source.indexOf("function drawScreenFX");
  const fxEnd = source.indexOf("function drawConnectionLost", fxStart);
  const fxSource = source.slice(fxStart, fxEnd);
  assert.doesNotMatch(fxSource, /sweep|createLinearGradient|fillRect\(0, y, 1024/);
  const errorStart = source.indexOf("function drawConnectionLost");
  const errorEnd = source.indexOf("function drawBoard", errorStart);
  const errorSource = source.slice(errorStart, errorEnd);
  assert.doesNotMatch(errorSource, /fillRect\(0, 0, 1024, 340\)|strokeRect\(8, 8/);
  assert.match(errorSource, /ctx\.rect\(x, y, width, height\)/);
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
