const test = require("node:test");
const assert = require("node:assert/strict");
const AstroStore = require("../astro-store.js");

const STORAGE_KEY = "primetime.astro.extended.v1";

function createFakeStorage(initialEntries = {}) {
  const data = new Map(Object.entries(initialEntries));
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
    has(key) {
      return data.has(key);
    },
    dump() {
      return Object.fromEntries(data);
    },
  };
}

test("UMD-Export stellt module.exports und globalThis.AstroStore mit der oeffentlichen API bereit", () => {
  assert.equal(globalThis.AstroStore, AstroStore);
  assert.equal(typeof AstroStore.createAstroStore, "function");
  assert.equal(typeof AstroStore.DEFAULT_STATE, "object");
});

test("DEFAULT_STATE entspricht der dokumentierten Struktur und ist tief eingefroren", () => {
  assert.deepEqual(AstroStore.DEFAULT_STATE, {
    version: 1,
    houseSystem: "placidus",
    settings: {
      orbScale: 1,
      maxOrb: 8,
      declinationOrb: 1,
      calendarHorizon: 90,
      filters: {
        aspect: true,
        ingress: true,
        station: true,
        eclipse: true,
        house: true,
        declination: true,
      },
      bodies: [],
    },
  });
  assert.ok(Object.isFrozen(AstroStore.DEFAULT_STATE));
  assert.ok(Object.isFrozen(AstroStore.DEFAULT_STATE.settings));
  assert.ok(Object.isFrozen(AstroStore.DEFAULT_STATE.settings.filters));
  assert.ok(Object.isFrozen(AstroStore.DEFAULT_STATE.settings.bodies));
});

test("createAstroStore startet mit Defaults und getState liefert tiefe Kopien", () => {
  const store = AstroStore.createAstroStore();
  const state = store.getState();

  assert.deepEqual(state, AstroStore.DEFAULT_STATE);
  assert.notEqual(state, AstroStore.DEFAULT_STATE);
  assert.notEqual(state.settings, AstroStore.DEFAULT_STATE.settings);

  state.settings.maxOrb = 99;
  state.settings.bodies.push("Sun");
  assert.deepEqual(store.getState(), AstroStore.DEFAULT_STATE, "Mutationen an der Kopie erreichen den Store nicht");

  assert.notEqual(store.getState().settings, store.getState().settings, "Jeder Aufruf liefert eine neue Kopie");
});

test("Ohne Storage gilt ein fluechtiger Memory-Fallback und nichts stuerzt ab", () => {
  const first = AstroStore.createAstroStore();
  const second = AstroStore.createAstroStore();
  first.updateSettings({ maxOrb: 3 });
  assert.equal(first.getState().settings.maxOrb, 3);
  assert.equal(second.getState().settings.maxOrb, 8, "Memory-Fallback ist fluechtig und wird nicht geteilt");

  for (const candidate of [undefined, null, {}, { getItem: 1 }, "storage", 42]) {
    const store = AstroStore.createAstroStore(candidate);
    assert.deepEqual(store.getState(), AstroStore.DEFAULT_STATE);
    store.updateSettings({ maxOrb: 5 });
    assert.equal(store.getState().settings.maxOrb, 5);
  }

  const throwing = {
    getItem() {
      throw new Error("Zugriff verweigert");
    },
    setItem() {
      throw new Error("Quota exceeded");
    },
    removeItem() {
      throw new Error("Zugriff verweigert");
    },
  };
  const degraded = AstroStore.createAstroStore(throwing);
  assert.deepEqual(degraded.getState(), AstroStore.DEFAULT_STATE);
  degraded.updateSettings({ orbScale: 2 });
  assert.equal(degraded.getState().settings.orbScale, 2, "Defekter Storage degradiert auf den Memory-Fallback");
});

test("Persistenz ueber eine neue Store-Instanz mit demselben FakeStorage", () => {
  const storage = createFakeStorage();
  const first = AstroStore.createAstroStore(storage);
  first.updateSettings({ maxOrb: 6, filters: { aspect: false }, bodies: ["Sun", "Moon"] });
  first.setHouseSystem("whole-sign");

  const second = AstroStore.createAstroStore(storage);
  assert.deepEqual(second.getState(), first.getState());

  const stored = storage.dump();
  assert.ok(stored[STORAGE_KEY], "Es wird unter dem Standard-Schluessel gespeichert");
  assert.deepEqual(JSON.parse(stored[STORAGE_KEY]), first.getState(), "Gespeichertes JSON entspricht dem State");

  const customStorage = createFakeStorage();
  const custom = AstroStore.createAstroStore(customStorage, { key: "custom.key" });
  custom.updateSettings({ maxOrb: 4 });
  assert.ok(customStorage.has("custom.key"));
  assert.equal(customStorage.has(STORAGE_KEY), false);
  const reloaded = AstroStore.createAstroStore(customStorage, { key: "custom.key" });
  assert.equal(reloaded.getState().settings.maxOrb, 4);
});

test("Fehlerhaftes JSON und falsche Typen fallen robust auf Defaults zurueck", () => {
  const brokenJson = createFakeStorage({ [STORAGE_KEY]: "{ das ist kein JSON" });
  const brokenStore = AstroStore.createAstroStore(brokenJson);
  assert.deepEqual(brokenStore.getState(), AstroStore.DEFAULT_STATE);
  brokenStore.updateSettings({ maxOrb: 3 });
  assert.equal(
    JSON.parse(brokenJson.dump()[STORAGE_KEY]).settings.maxOrb,
    3,
    "Neue Mutation ueberschreibt den defekten Eintrag",
  );

  const wrongTypes = createFakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: "zwei",
      houseSystem: "topocentric",
      settings: {
        orbScale: 5,
        maxOrb: "acht",
        filters: { aspect: "ja", ingress: false },
        bodies: "Sun",
      },
    }),
  });
  const state = AstroStore.createAstroStore(wrongTypes).getState();
  assert.equal(state.version, 1);
  assert.equal(state.houseSystem, "placidus");
  assert.equal(state.settings.orbScale, 2, "Numerische Ausreisser werden geclampt");
  assert.equal(state.settings.maxOrb, 8, "Falsche Typen werden durch Defaults ersetzt");
  assert.equal(state.settings.filters.aspect, true);
  assert.equal(state.settings.filters.ingress, false);
  assert.deepEqual(state.settings.bodies, []);
});

test("Bekannte Werte werden mit Defaults gemergt, __proto__ wird nicht uebernommen", () => {
  const raw = JSON.parse(`{
    "__proto__": { "polluted": "ja" },
    "settings": { "__proto__": { "polluted": "ja" }, "maxOrb": 4 }
  }`);
  const storage = createFakeStorage({ [STORAGE_KEY]: JSON.stringify(raw) });
  const store = AstroStore.createAstroStore(storage);
  const state = store.getState();

  assert.equal({}.polluted, undefined, "Keine Prototype-Pollution");
  assert.equal(state.polluted, undefined);
  assert.equal(state.settings.polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(state, "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(state.settings, "__proto__"), false);
  assert.equal(state.settings.maxOrb, 4, "Bekannter Wert wird uebernommen");
  assert.equal(state.settings.orbScale, 1, "Fehlende Werte bleiben auf Default");

  store.updateSettings({ maxOrb: 5 });
  assert.equal({}.polluted, undefined, "Auch nach Mutationen keine Pollution");
});

test("updateSettings validiert und clamppt numerische Werte", () => {
  const store = AstroStore.createAstroStore();
  let state = store.updateSettings({ orbScale: 0.1, maxOrb: 0, declinationOrb: 0, calendarHorizon: 0 });
  assert.equal(state.settings.orbScale, 0.25);
  assert.equal(state.settings.maxOrb, 0.5);
  assert.equal(state.settings.declinationOrb, 0.1);
  assert.equal(state.settings.calendarHorizon, 1);

  state = store.updateSettings({ orbScale: 5, maxOrb: 99, declinationOrb: 50, calendarHorizon: 1000 });
  assert.equal(state.settings.orbScale, 2);
  assert.equal(state.settings.maxOrb, 15);
  assert.equal(state.settings.declinationOrb, 10);
  assert.equal(state.settings.calendarHorizon, 400);

  state = store.updateSettings({ orbScale: 1.5, maxOrb: 9, declinationOrb: 2.5, calendarHorizon: 120 });
  assert.equal(state.settings.orbScale, 1.5);
  assert.equal(state.settings.maxOrb, 9);
  assert.equal(state.settings.declinationOrb, 2.5);
  assert.equal(state.settings.calendarHorizon, 120);

  const before = store.getState().settings;
  state = store.updateSettings({ orbScale: "zwei", maxOrb: null, declinationOrb: NaN, calendarHorizon: Infinity });
  assert.deepEqual(state.settings, before, "Ungueltige Typen werden ignoriert");
  assert.deepEqual(store.updateSettings(null).settings, before);
  assert.deepEqual(store.updateSettings("patch").settings, before);
});

test("updateSettings uebernimmt nur bekannte Filter und ein sauberes bodies-Array", () => {
  const store = AstroStore.createAstroStore();
  const state = store.updateSettings({
    filters: { aspect: false, ingress: "ja", unbekannt: true, station: 0 },
    bodies: ["Sun", " Sun ", "", "Moon", 42, null, "Sun", "  "],
  });

  assert.equal(state.settings.filters.aspect, false);
  assert.equal(state.settings.filters.ingress, true, "Nicht-Boolean wird ignoriert");
  assert.equal(state.settings.filters.station, true, "0 ist kein Boolean");
  assert.equal(Object.prototype.hasOwnProperty.call(state.settings.filters, "unbekannt"), false);
  assert.deepEqual(
    Object.keys(state.settings.filters).sort(),
    ["aspect", "declination", "eclipse", "house", "ingress", "station"],
  );
  assert.deepEqual(state.settings.bodies, ["Sun", "Moon"], "Getrimmt, dedupliziert, ohne Leere");

  const unchanged = store.updateSettings({ bodies: "Sun", filters: ["aspect"] });
  assert.deepEqual(unchanged.settings.bodies, ["Sun", "Moon"]);
  assert.equal(unchanged.settings.filters.aspect, false);

  const cleared = store.updateSettings({ bodies: [] });
  assert.deepEqual(cleared.settings.bodies, [], "Leeres Array ist erlaubt (alle Koerper)");
});

test("setHouseSystem akzeptiert nur placidus, whole-sign und equal", () => {
  const store = AstroStore.createAstroStore();
  assert.equal(store.setHouseSystem("whole-sign").houseSystem, "whole-sign");
  assert.equal(store.setHouseSystem("equal").houseSystem, "equal");
  assert.equal(store.setHouseSystem("placidus").houseSystem, "placidus");

  for (const invalid of ["topocentric", "", null, 42, undefined]) {
    assert.throws(() => store.setHouseSystem(invalid), Error);
  }
  assert.equal(store.getState().houseSystem, "placidus", "Fehlversuche aendern nichts");
});

test("resetAll stellt die Defaults wieder her und speichert sie persistent", () => {
  const storage = createFakeStorage();
  const store = AstroStore.createAstroStore(storage);
  store.updateSettings({ maxOrb: 3 });
  store.setHouseSystem("equal");

  const reset = store.resetAll();
  assert.deepEqual(reset, AstroStore.DEFAULT_STATE);
  assert.deepEqual(store.getState(), AstroStore.DEFAULT_STATE);
  assert.deepEqual(
    JSON.parse(storage.dump()[STORAGE_KEY]),
    AstroStore.DEFAULT_STATE,
    "Reset wird persistent gespeichert",
  );

  const reloaded = AstroStore.createAstroStore(storage);
  assert.deepEqual(reloaded.getState(), AstroStore.DEFAULT_STATE);
});

test("Jede Mutation speichert sofort persistent", () => {
  const storage = createFakeStorage();
  const store = AstroStore.createAstroStore(storage);

  const expectStored = () => {
    assert.deepEqual(JSON.parse(storage.dump()[STORAGE_KEY]), store.getState());
  };

  store.updateSettings({ orbScale: 1.5 });
  expectStored();
  store.setHouseSystem("equal");
  expectStored();
  store.updateSettings({ filters: { declination: false }, bodies: ["Sun"] });
  expectStored();
  store.resetAll();
  expectStored();
});
