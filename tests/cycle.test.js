const test = require("node:test");
const assert = require("node:assert/strict");
const CycleGame = require("../cycle.js");

test("Zyklus-Meta: sieben Spiele mit den Zahlen 1-7 in Reihenfolge", () => {
  assert.equal(CycleGame.CYCLE_GAMES.length, 7);
  const numbers = CycleGame.CYCLE_GAMES.map((game) => game.number);
  assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7]);
  const keys = CycleGame.CYCLE_GAMES.map((game) => game.key);
  assert.deepEqual(keys, ["primetime", "killcoin", "traffic", "rat-aim", "shakespeare", "race", "astro"]);
  assert.equal(new Set(keys).size, 7);
  assert.equal(new Set(CycleGame.CYCLE_GAMES.map((game) => game.patch)).size, 7);
  for (const game of CycleGame.CYCLE_GAMES) {
    assert.ok(game.glyph && game.color && game.label && game.hook, `Meta fully bei ${game.key}`);
    assert.match(game.color, /^#[0-9a-f]{6}$/i);
  }
});

test("Zyklus-Meta: Planeten folgen der klassischen Woche (So=Sonne bis Sa=Saturn)", () => {
  const byWeekday = new Map(CycleGame.CYCLE_GAMES.map((game) => [game.weekday, game.planet]));
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((day) => byWeekday.get(day)),
    ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"],
  );
  // Die Zahlen passen zu den Spielen: 1 Uhr, 2 States, 3 Autos, 4 Ratten,
  // 5 Affen, 6 Schweine, 7 klassische Planeten.
  assert.equal(CycleGame.gameByKey("primetime").number, 1);
  assert.equal(CycleGame.gameByKey("killcoin").number, 2);
  assert.equal(CycleGame.gameByKey("traffic").number, 3);
  assert.equal(CycleGame.gameByKey("rat-aim").number, 4);
  assert.equal(CycleGame.gameByKey("shakespeare").number, 5);
  assert.equal(CycleGame.gameByKey("race").number, 6);
  assert.equal(CycleGame.gameByKey("astro").number, 7);
  assert.equal(CycleGame.gameByKey("shakespeare").planet, "Venus", "5 Affen um ein Pentagramm");
  assert.equal(CycleGame.gameByKey("astro").planet, "Saturn", "7. klassischer Planet");
});

test("rulingGame: Tagesherrscher nach Wochentag (getDay 0=Sonntag)", () => {
  // 7.1.2024 war ein Sonntag, 8.1.2024 ein Montag.
  assert.equal(CycleGame.rulingGame(new Date(2024, 0, 7)).key, "primetime");
  assert.equal(CycleGame.rulingGame(new Date(2024, 0, 8)).key, "killcoin");
  assert.equal(CycleGame.rulingGame(new Date(2024, 0, 9)).key, "traffic");
  assert.equal(CycleGame.rulingGame(new Date(2024, 0, 10)).key, "rat-aim");
  assert.equal(CycleGame.rulingGame(new Date(2024, 0, 11)).key, "race", "Donnerstag = Jupiter");
  assert.equal(CycleGame.rulingGame(new Date(2024, 0, 12)).key, "shakespeare", "Freitag = Venus");
  assert.equal(CycleGame.rulingGame(new Date(2024, 0, 13)).key, "astro");
});

test("Store: frischer Zustand, erwartetes Spiel ist Nr. 1", () => {
  const store = CycleGame.createStore(null);
  assert.deepEqual(store.getState(), { progress: 0, bonusSpins: 0, completed: 0 });
  assert.equal(store.expected().key, "primetime");
  assert.equal(store.consumeBonus(), false, "ohne Bonus nichts einzuloesen");
});

test("Register: strikte Reihenfolge 1->7, falsche Spiele fuellen nichts", () => {
  const store = CycleGame.createStore(null);
  assert.deepEqual(store.register("killcoin"), { filled: false, completed: false, game: CycleGame.gameByKey("killcoin") });
  assert.equal(store.getState().progress, 0);
  assert.deepEqual(store.register("gibts-nicht"), { filled: false, completed: false, game: null });

  const first = store.register("primetime");
  assert.equal(first.filled, true);
  assert.equal(first.completed, false);
  assert.equal(store.getState().progress, 1);
  assert.equal(store.expected().key, "killcoin");

  // Wiederholung desselben Spiels zaehlt nicht doppelt.
  assert.equal(store.register("primetime").filled, false);
  assert.equal(store.getState().progress, 1);
});

test("Register: voller Zyklus gibt Gratis-Dreh und beginnt von vorn", () => {
  const store = CycleGame.createStore(null);
  const order = ["primetime", "killcoin", "traffic", "rat-aim", "shakespeare", "race", "astro"];
  let last = null;
  for (const key of order) {
    last = store.register(key);
  }
  assert.equal(last.filled, true);
  assert.equal(last.completed, true);
  assert.equal(last.game.key, "astro");
  assert.deepEqual(store.getState(), { progress: 0, bonusSpins: 1, completed: 1 });
  assert.equal(store.expected().key, "primetime", "Zyklus startet neu bei Nr. 1");

  assert.equal(store.consumeBonus(), true);
  assert.equal(store.consumeBonus(), false, "Bonus ist eingelöst");
  assert.deepEqual(store.getState(), { progress: 0, bonusSpins: 0, completed: 1 });
});

test("Store: Persistenz ueber Storage, Sanitize bei Muell", () => {
  const backend = {
    data: new Map(),
    getItem(key) { return this.data.has(key) ? this.data.get(key) : null; },
    setItem(key, value) { this.data.set(key, String(value)); },
  };
  const store = CycleGame.createStore(backend);
  store.register("primetime");
  store.register("killcoin");

  const reloaded = CycleGame.createStore(backend);
  assert.equal(reloaded.getState().progress, 2);
  assert.equal(reloaded.expected().key, "traffic");

  backend.setItem(CycleGame.STORAGE_KEY, "{kaputt");
  assert.deepEqual(CycleGame.createStore(backend).getState(), { progress: 0, bonusSpins: 0, completed: 0 });

  backend.setItem(CycleGame.STORAGE_KEY, JSON.stringify({ progress: 99, bonusSpins: -3, completed: "x" }));
  const sanitized = CycleGame.createStore(backend).getState();
  assert.equal(sanitized.progress, 6, "progress auf 0..6 begrenzt");
  assert.equal(sanitized.bonusSpins, 0);
  assert.equal(sanitized.completed, 0);
});

test("Zyklus-Meta: jedes Spiel traegt sein klassisches Herrscher-Sternzeichen", () => {
  const expected = {
    primetime: ["Löwe", "♌"],
    killcoin: ["Krebs", "♋"],
    traffic: ["Widder", "♈"],
    "rat-aim": ["Zwillinge", "♊"],
    shakespeare: ["Stier", "♉"],
    race: ["Schütze", "♐"],
    astro: ["Steinbock", "♑"],
  };
  const signs = new Set();
  for (const game of CycleGame.CYCLE_GAMES) {
    const pair = expected[game.key];
    assert.ok(pair, "Sternzeichen-Erwartung fuer " + game.key);
    assert.equal(game.sign, pair[0], "Sternzeichen bei " + game.key);
    assert.equal(game.signGlyph, pair[1], "Glyph bei " + game.key);
    signs.add(game.sign);
  }
  assert.equal(signs.size, 7, "sieben verschiedene Sternzeichen fuer die Matrix-Spalten");
});
