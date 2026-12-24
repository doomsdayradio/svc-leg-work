const test = require("node:test");
const assert = require("node:assert/strict");
const Patches = require("../patches.js");

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    dump() {
      return Object.fromEntries(data);
    },
  };
}

test("sieben Patches decken alle Minispiele ab", () => {
  assert.equal(Patches.PATCHES.length, 7);
  assert.deepEqual(
    Patches.PATCHES.map((patch) => patch.id),
    ["prime-mate", "astro", "chaos-cruiser", "rat-aim", "schweinerei", "shakespeare", "nagelbrett"],
  );
  assert.equal(Patches.patchForGame("primetime"), "prime-mate");
  assert.equal(Patches.patchForGame("race"), "schweinerei");
  assert.equal(Patches.patchForGame("shakespeare"), "shakespeare");
  assert.equal(Patches.patchForGame("killcoin"), "nagelbrett");
  assert.equal(Patches.patchForGame("gibts-nicht"), null);
  assert.equal(Patches.findPatch("schweinerei").gameLabel, "Motoradschweine");
  assert.equal(Patches.findPatch("nagelbrett").gameLabel, "Nagelbrett");
  assert.equal(Patches.findPatch("nagelbrett").image, "nagelbrett-kuttenpatch.png");
  assert.equal(Patches.findPatch("unbekannt"), null);
});

test("Frischstart: alle Patches standardmaessig im Besitz und aktiviert", () => {
  // Ohne Backend (Storage blockiert) wie mit leerem Storage.
  for (const store of [Patches.createStore(null), Patches.createStore(createMemoryStorage())]) {
    for (const patch of Patches.PATCHES) {
      assert.equal(store.isOwned(patch.id), true, `${patch.id} standardmaessig im Besitz`);
      assert.equal(store.isActive(patch.id), true, `${patch.id} standardmaessig aktiviert`);
    }
  }
});

test("Load erzwingt alle Patches owned+active und ueberschreibt gespeicherte Deaktivierungen", () => {
  const storage = createMemoryStorage();
  const first = Patches.createStore(storage);
  assert.ok(Patches.PATCHES.every((patch) => first.isOwned(patch.id) && first.isActive(patch.id)));
  assert.ok(storage.dump()[Patches.STORAGE_KEY], "Default wird gespeichert");

  // Gespeicherter Stand wird gelesen, aber beim Load ueberschrieben:
  // Kauf und Aktivierung sind entfallen, der Doomsday-Dreh steuert die
  // Freischaltung. setAllOwned wirkt nur innerhalb der Session.
  first.setAllOwned(false);
  assert.ok(Patches.PATCHES.every((patch) => !first.isOwned(patch.id) && !first.isActive(patch.id)),
    "setAllOwned wirkt in der laufenden Session");
  assert.equal(storage.dump()[Patches.STORAGE_KEY], "[]", "Entzug wird persistiert");

  // Neustart: der Load erzwingt wieder alle Patches owned+active.
  const second = Patches.createStore(storage);
  assert.ok(Patches.PATCHES.every((patch) => second.isOwned(patch.id) && second.isActive(patch.id)),
    "Load ueberschreibt gespeicherte Deaktivierungen");
});

test("setOwned verteilt und entzieht Patches, unbekannte IDs werden abgelehnt", () => {
  const store = Patches.createStore(null);
  store.setAllOwned(false); // Ausgangsbasis: entzogener Bestand
  assert.equal(store.setOwned("prime-mate", true), true);
  assert.equal(store.isOwned("prime-mate"), true);
  assert.equal(store.setOwned("prime-mate", false), true);
  assert.equal(store.isOwned("prime-mate"), false);
  assert.equal(store.setOwned("gibts-nicht", true), false);
  assert.equal(store.isOwned("gibts-nicht"), false);
});

test("setAllOwned verteilt oder entzieht alle Patches", () => {
  const store = Patches.createStore(null);
  store.setAllOwned(true);
  assert.ok(Patches.PATCHES.every((patch) => store.isOwned(patch.id)));
  store.setAllOwned(false);
  assert.ok(Patches.PATCHES.every((patch) => !store.isOwned(patch.id)));
});

test("Session-Aenderungen werden persistiert, der Load erzwingt beim Neustart alle Patches", () => {
  // Vorbelegter leerer Stand simuliert einen bestehenden Spielstand.
  const storage = createMemoryStorage({
    [Patches.STORAGE_KEY]: "[]",
    [Patches.ACTIVE_STORAGE_KEY]: "[]",
  });
  const first = Patches.createStore(storage);
  // Der Load hat trotz leerem Save alle Patches aktiviert und persistiert.
  assert.ok(Patches.PATCHES.every((patch) => first.isOwned(patch.id) && first.isActive(patch.id)));
  assert.deepEqual(
    JSON.parse(storage.dump()[Patches.STORAGE_KEY]).sort(),
    Patches.PATCHES.map((patch) => patch.id).sort(),
  );

  // Session-Aenderungen ueber setOwned/setActive werden persistiert ...
  first.setOwned("rat-aim", false);
  first.setActive("schweinerei", false);
  assert.equal(first.isOwned("rat-aim"), false);
  assert.equal(first.isActive("rat-aim"), false, "Besitzverlust nimmt die Aktivierung mit");
  assert.equal(first.isActive("schweinerei"), false);
  assert.equal(first.isOwned("schweinerei"), true, "Deaktivieren behaelt den Besitz");
  assert.ok(!JSON.parse(storage.dump()[Patches.STORAGE_KEY]).includes("rat-aim"));

  // ... aber ein Neustart ueberschreibt sie wieder (Doomsday-Dreh steuert).
  const second = Patches.createStore(storage);
  assert.ok(Patches.PATCHES.every((patch) => second.isOwned(patch.id) && second.isActive(patch.id)));
});

test("kaputter Storage-Eintrag zaehlt als Frischstart (Default: alle Patches)", () => {
  const storage = createMemoryStorage({ [Patches.STORAGE_KEY]: "{kaputt" });
  const store = Patches.createStore(storage);
  assert.ok(Patches.PATCHES.every((patch) => store.isOwned(patch.id) && store.isActive(patch.id)));
});

test("unbekannte IDs im Storage werden ignoriert", () => {
  const storage = createMemoryStorage({
    [Patches.STORAGE_KEY]: JSON.stringify(["prime-mate", "hacker-patch", 42]),
  });
  const store = Patches.createStore(storage);
  assert.equal(store.isOwned("prime-mate"), true);
  assert.equal(store.isOwned("hacker-patch"), false);
  assert.equal(Object.keys(store.ownedMap()).length, 7);
});

test("priceFor gibt Entropie-Beweise als Rabatt (max. 50 %)", () => {
  const patch = Patches.findPatch("prime-mate");
  assert.equal(patch.price, 120);
  assert.equal(Patches.priceFor(patch, 0), 120);
  assert.equal(Patches.priceFor(patch, 3), 90, "3 Beweise = 30 Scribs Rabatt");
  assert.equal(Patches.priceFor(patch, 100), 60, "Rabatt ist auf 50 % gedeckelt");
  assert.equal(Patches.priceFor(null, 5), 0);
  assert.ok(Patches.PATCHES.every((candidate) => candidate.price > 0), "jeder Patch hat einen Preis");
});

test("Aktivierung: nur besessene Patches lassen sich aktivieren", () => {
  const store = Patches.createStore(null);
  store.setAllOwned(false); // Ausgangsbasis: entzogener Bestand
  assert.equal(store.isActive("prime-mate"), false);
  assert.equal(store.setActive("prime-mate", true), false, "ohne Besitz nicht aktivierbar");
  assert.equal(store.isActive("prime-mate"), false);
  assert.equal(store.setActive("gibts-nicht", true), false);

  store.setOwned("prime-mate", true);
  assert.equal(store.isActive("prime-mate"), false, "Kauf aktiviert nicht automatisch");
  assert.equal(store.setActive("prime-mate", true), true);
  assert.equal(store.isActive("prime-mate"), true);
  assert.equal(store.setActive("prime-mate", false), true);
  assert.equal(store.isActive("prime-mate"), false);
  assert.equal(store.isOwned("prime-mate"), true, "Deaktivieren behaelt Besitz");
});

test("Besitzverlust nimmt die Aktivierung mit, setAllActive respektiert Besitz", () => {
  const store = Patches.createStore(null);
  store.setAllOwned(false); // Ausgangsbasis: entzogener Bestand
  store.setOwned("astro", true);
  store.setActive("astro", true);
  assert.equal(store.isActive("astro"), true);
  store.setOwned("astro", false);
  assert.equal(store.isActive("astro"), false, "Entzug deaktiviert mit");

  store.setAllOwned(true);
  assert.ok(Patches.PATCHES.every((patch) => !store.isActive(patch.id)), "setAllOwned aktiviert nicht");
  store.setAllActive(true);
  assert.ok(Patches.PATCHES.every((patch) => store.isActive(patch.id)));
  store.setAllOwned(false);
  assert.ok(Patches.PATCHES.every((patch) => !store.isActive(patch.id)), "Reset leert Aktivierung");
});

test("Auch partieller Save wird beim Load auf alle Patches owned+active erweitert", () => {
  const storage = createMemoryStorage({
    [Patches.STORAGE_KEY]: JSON.stringify(["rat-aim"]),
    [Patches.ACTIVE_STORAGE_KEY]: JSON.stringify(["rat-aim"]),
  });
  const store = Patches.createStore(storage);
  assert.ok(Patches.PATCHES.every((patch) => store.isOwned(patch.id) && store.isActive(patch.id)));
  assert.deepEqual(store.activeMap(), {
    "prime-mate": true,
    astro: true,
    "chaos-cruiser": true,
    "rat-aim": true,
    schweinerei: true,
    shakespeare: true,
    nagelbrett: true,
  });
  // Der erweiterte Bestand wird sofort zurueckpersistiert.
  assert.deepEqual(
    JSON.parse(storage.dump()[Patches.ACTIVE_STORAGE_KEY]).sort(),
    Patches.PATCHES.map((patch) => patch.id).sort(),
  );
});
