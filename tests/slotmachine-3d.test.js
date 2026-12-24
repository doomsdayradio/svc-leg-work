const test = require("node:test");
const assert = require("node:assert/strict");
const SlotMachine3D = require("../slotmachine-3d.js");

test("createSlot3D liefert ohne THREE einen No-op-Stub", () => {
  // In node ist THREE nicht definiert.
  assert.equal(typeof THREE, "undefined");
  const slot = SlotMachine3D.createSlot3D({ container: { appendChild() {} } });
  assert.equal(slot.enabled, false);
  assert.doesNotThrow(() => slot.spin([{ number: 3, symbol: "none" }], false));
  assert.doesNotThrow(() => slot.setState({ phase: "idle" }, { owned: false, active: false }));
  assert.doesNotThrow(() => slot.dispose());
  assert.equal(slot.debug(), null);
});

test("createSlot3D liefert ohne Container einen Stub", () => {
  assert.equal(SlotMachine3D.createSlot3D({}).enabled, false);
  assert.equal(SlotMachine3D.createSlot3D().enabled, false);
});

test("DRUM_FACES hat sieben Zahlen und vier Symbole", () => {
  const faces = SlotMachine3D.DRUM_FACES;
  assert.equal(faces.length, 11);
  const numbers = faces.filter((face) => face.kind === "number").map((face) => face.value);
  assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7]);
  const symbols = faces.filter((face) => face.kind === "symbol").map((face) => face.value);
  assert.deepEqual(symbols, ["bombe", "strahlung", "komet", "totenkopf"]);
});

test("faceIndexForResult bildet Zahlen auf 0-6 ab", () => {
  for (let number = 1; number <= 7; number += 1) {
    assert.equal(SlotMachine3D.faceIndexForResult({ number, symbol: "none" }), number - 1);
  }
});

test("faceIndexForResult bildet Symbole auf 7-10 ab", () => {
  assert.equal(SlotMachine3D.faceIndexForResult({ number: 1, symbol: "bombe" }), 7);
  assert.equal(SlotMachine3D.faceIndexForResult({ number: 1, symbol: "strahlung" }), 8);
  assert.equal(SlotMachine3D.faceIndexForResult({ number: 1, symbol: "komet" }), 9);
  assert.equal(SlotMachine3D.faceIndexForResult({ number: 1, symbol: "totenkopf" }), 10);
});

test("faceIndexForResult ist robust gegenüber ungültigen Eingaben", () => {
  assert.equal(SlotMachine3D.faceIndexForResult(null), 0);
  assert.equal(SlotMachine3D.faceIndexForResult({}), 0);
  assert.equal(SlotMachine3D.faceIndexForResult({ number: 0, symbol: "none" }), 0);
  assert.equal(SlotMachine3D.faceIndexForResult({ number: 99, symbol: "none" }), 6);
  assert.equal(SlotMachine3D.faceIndexForResult({ number: 3, symbol: "unbekannt" }), 2);
});

test("easeOutQuart startet schnell und endet weich", () => {
  assert.equal(SlotMachine3D.easeOutQuart(0), 0);
  assert.equal(SlotMachine3D.easeOutQuart(1), 1);
  assert.ok(SlotMachine3D.easeOutQuart(0.5) > 0.9); // quartisch: frueh sehr schnell
  assert.ok(SlotMachine3D.easeOutQuart(0.25) > SlotMachine3D.easeOutQuart(0.1));
  assert.ok(SlotMachine3D.easeOutQuart(2) === 1); // geclampt
  assert.ok(SlotMachine3D.easeOutQuart(-1) === 0); // geclampt
});
