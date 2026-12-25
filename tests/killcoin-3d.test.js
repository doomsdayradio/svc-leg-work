const test = require("node:test");
const assert = require("node:assert/strict");
const KillCoin3D = require("../killcoin-3d.js");
const KillCoinGame = require("../killcoin.js");

test("createBoard liefert ohne THREE einen No-op-Stub", () => {
  // In node ist THREE nicht definiert.
  assert.equal(typeof THREE, "undefined");
  const board = KillCoin3D.createBoard({
    container: { appendChild() {} },
    KillCoinGame,
  });
  assert.equal(board.enabled, false);
  assert.doesNotThrow(() => board.render({ activeCoin: null }));
  assert.doesNotThrow(() => board.dispose());
});

test("createBoard liefert ohne Container oder Spiel-Logik einen Stub", () => {
  assert.equal(KillCoin3D.createBoard({ KillCoinGame }).enabled, false);
  assert.equal(KillCoin3D.createBoard({ container: { appendChild() {} } }).enabled, false);
  assert.equal(KillCoin3D.createBoard().enabled, false);
});

test("boardYtoWorld bildet Brett-y auf Welt-y ab (waechst nach unten)", () => {
  assert.equal(KillCoin3D.boardYtoWorld(0), KillCoin3D.BOARD_TOP_Y);
  assert.equal(
    KillCoin3D.boardYtoWorld(1),
    KillCoin3D.BOARD_TOP_Y - KillCoin3D.ROW_HEIGHT,
  );
  assert.ok(KillCoin3D.boardYtoWorld(8) < KillCoin3D.boardYtoWorld(0));
});

test("exportierte Konstanten sind plausibel", () => {
  assert.ok(KillCoin3D.SPACING > 0);
  assert.ok(KillCoin3D.ROW_HEIGHT > 0);
  assert.ok(KillCoin3D.COIN_RADIUS > 0);
  assert.ok(KillCoin3D.BOARD_TOP_Y > 0);
});

test("Nagelbrett: 3D-Countdown wird während des Falls nicht ausgeblendet", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../killcoin-3d.js"), "utf8");
  const updateCountdown = source.match(/function updateCountdown\(now\) \{[\s\S]*?\n    \}/);
  assert.ok(updateCountdown);
  assert.doesNotMatch(updateCountdown[0], /activeCoin|visible = false/);
  assert.match(updateCountdown[0], /countdownPlane\.visible = true/);
});

test("Nagelbrett: Perspektive per Ziehen drehbar (reine Sicht)", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../killcoin-3d.js"), "utf8");
  assert.match(source, /YAW_LIMIT/);
  assert.match(source, /applyCameraYaw/);
  assert.match(source, /addEventListener\("pointerdown", onPointerDown\)/);
  assert.match(source, /getYaw/);
  // Die Spiel-Logik bleibt unangetastet: kein Zugriff auf KillCoinGame-Zustand.
  assert.doesNotMatch(source, /KillCoinGame\.tick/);
});
