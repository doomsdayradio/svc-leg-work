"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Patches = require("../patches.js");

const texts = JSON.parse(fs.readFileSync(require.resolve("../texts.json"), "utf8"));

test("texts.json: Locale und Tooltip-Labels sind vorhanden", () => {
  assert.equal(texts.locale, "de");
  const labels = texts.patchTooltip;
  assert.ok(labels && typeof labels === "object", "patchTooltip-Block fehlt");
  for (const key of ["unlocksLabel", "marketLabel", "noMarketLabel", "statePicked", "stateAvailable", "hintPick"]) {
    assert.equal(typeof labels[key], "string", `Label ${key} fehlt`);
    assert.ok(labels[key].length > 0, `Label ${key} ist leer`);
  }
});

test("texts.json: Jedes Spiel hat Name und kurze Erklaerung", () => {
  assert.ok(texts.games && typeof texts.games === "object", "games-Block fehlt");
  const ids = Patches.PATCHES.map((patch) => patch.id);
  assert.deepEqual(
    Object.keys(texts.games).sort(),
    [...ids].sort(),
    "games deckt genau die Patch-IDs ab",
  );
  for (const id of ids) {
    const game = texts.games[id];
    assert.equal(typeof game.name, "string", `${id}: Name fehlt`);
    assert.ok(game.name.length > 0, `${id}: Name ist leer`);
    assert.equal(typeof game.description, "string", `${id}: Beschreibung fehlt`);
    assert.ok(game.description.length > 20, `${id}: Beschreibung zu kurz`);
  }
});
