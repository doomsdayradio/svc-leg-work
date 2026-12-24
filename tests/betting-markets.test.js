const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BettingGame = require("../betting.js");

const MARKET_FILES = [
  "battle-leader",
  "traffic-first",
  "rat-ring",
  "astro-voc",
  "race-winner",
  "shakespeare-word-time",
  "killcoin-side",
  "cruiser-dump-amount",
  "cruiser-car-loss",
];

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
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
  };
}

test("Wettmaerkte: jedes Markt-Modul ist eine eigene, eigenstaendige Datei", () => {
  for (const name of MARKET_FILES) {
    const file = path.join(__dirname, "..", "betting-markets", `${name}.js`);
    assert.ok(fs.existsSync(file), `Modul-Datei fehlt: ${name}`);
    const marketModule = require(file);
    assert.ok(marketModule.definition, `${name}: definition fehlt`);
    assert.equal(marketModule.definition.id, name, `${name}: id passt nicht zum Dateinamen`);
    assert.equal(typeof marketModule.createResolver, "function", `${name}: createResolver fehlt`);
    assert.ok(marketModule.definition.meta, `${name}: meta-Text fuer die View fehlt`);
    assert.ok(Array.isArray(marketModule.definition.options) && marketModule.definition.options.length > 0,
      `${name}: Optionen fehlen`);
  }
});

test("Wettmaerkte: Module kennen keine anderen Maerkte (saubere Trennung)", () => {
  const allIds = [...MARKET_FILES];
  for (const name of MARKET_FILES) {
    const file = path.join(__dirname, "..", "betting-markets", `${name}.js`);
    const source = fs.readFileSync(file, "utf8");
    for (const other of allIds) {
      if (other === name) {
        continue;
      }
      assert.ok(!source.includes(`"${other}"`), `${name} referenziert fremden Markt ${other}`);
    }
    // Auch keine Store-Interna: Module arbeiten nur ueber die api.
    assert.ok(!source.includes("state.bets"), `${name} greift direkt auf Store-Interna zu`);
    assert.ok(!source.includes("require("), `${name} laedt andere Module (Kopplung)`);
  }
});

test("Wettmaerkte: betting.js baut MARKETS aus den Modulen (Registry)", () => {
  assert.equal(BettingGame.MARKETS.length, MARKET_FILES.length, "Markt-Anzahl");
  assert.deepEqual(
    BettingGame.MARKETS.map((market) => market.id).sort(),
    [...MARKET_FILES].sort(),
    "Markt-IDs stammen aus den Modulen",
  );
  for (const name of MARKET_FILES) {
    const marketModule = BettingGame.getMarketModule(name);
    assert.ok(marketModule, `getMarketModule(${name})`);
    assert.equal(marketModule.definition, BettingGame.findMarket(name), "Definition identisch");
  }
  assert.equal(BettingGame.getMarketModule("gibts-nicht"), null);
});

test("Wettmaerkte: Konstanten werden aus den Modulen re-exportiert", () => {
  assert.equal(BettingGame.TRAFFIC_REFUND_SECONDS, 180);
  assert.equal(BettingGame.KILLCOIN_REFUND_SECONDS, 150);
  assert.equal(BettingGame.RAT_RING_SHOTS, 3);
});

test("Wettmaerkte: generischer Dispatcher resolveEvent rechnet ueber Modul-Logik ab", () => {
  const store = BettingGame.createStore(createMemoryStorage());
  // Astro-Markt: Wette auf "voc" platzieren, Event mit vocActive=true -> Gewinn.
  const placed = store.placeBet({ marketId: "astro-voc", selection: "voc", stake: 10, placedAt: 100 });
  assert.equal(placed.ok, true);
  const balanceBefore = store.getState().balance;
  const settled = store.resolveEvent("astro-voc", 160, { vocActive: true });
  assert.equal(settled, 1, "eine Wette abgerechnet");
  const state = store.getState();
  assert.equal(state.bets.length, 0, "Wette ist abgerechnet");
  assert.equal(state.history[0].result, "win");
  assert.equal(state.history[0].note, "Mond ist VOC");
  assert.ok(state.balance > balanceBefore, "Gewinn ausgezahlt");
  // Unbekannter Markt ist ein No-op.
  assert.equal(store.resolveEvent("gibts-nicht", 200, {}), 0);
});

test("Wettmaerkte: tickMarkets und loadMarkets verteilen an alle Module", () => {
  const store = BettingGame.createStore(createMemoryStorage());
  // Traffic-Wette alt genug fuer den Timeout-Refund.
  store.placeBet({ marketId: "traffic-first", selection: "car-1", stake: 10, placedAt: 100 });
  const settled = store.tickMarkets(100 + BettingGame.TRAFFIC_REFUND_SECONDS);
  assert.equal(settled, 1, "Timeout-Refund ueber tickMarkets");
  assert.equal(store.getState().history[0].result, "refund");

  // loadMarkets: faellige Zeit-Markt-Wette wird beim "Neuladen" erstattet.
  const store2 = BettingGame.createStore(createMemoryStorage());
  store2.placeBet({ marketId: "battle-leader", selection: 3, stake: 10, placedAt: 100, resolveAt: 150 });
  const loaded = store2.loadMarkets(200);
  assert.equal(loaded, 1, "Refund ueber loadMarkets");
  assert.equal(store2.getState().history[0].result, "refund");
});

test("Wettmaerkte: View-Hooks kommen aus den Modulen (meta, optionLabel)", () => {
  const traffic = BettingGame.getMarketModule("traffic-first");
  assert.equal(typeof traffic.optionLabel, "function", "traffic-first hat optionLabel-Hook");
  assert.equal(
    traffic.optionLabel({ value: "car-1", label: "Auto 1" }, { carNames: { "car-1": "Rostklaue" } }),
    "Rostklaue",
    "dynamischer Auto-Name",
  );
  assert.equal(traffic.optionLabel({ value: "car-2", label: "Auto 2" }, {}), null, "Fallback ohne Namen");
  const race = BettingGame.getMarketModule("race-winner");
  assert.equal(
    race.optionLabel({ value: "pig-1", label: "1 · Grunzeldra" }, { pigNames: { "pig-1": "Grunzeldra" } }),
    "Grunzeldra",
  );
  // meta: statischer String oder Funktion (battle-leader nutzt Kontext).
  const battle = BettingGame.getMarketModule("battle-leader");
  assert.equal(typeof battle.definition.meta, "function");
  assert.equal(battle.definition.meta({ nextMinuteLabel: "14:32" }), "14:32 Uhr");
  assert.equal(BettingGame.getMarketModule("rat-ring").definition.meta, "nächste 3 Schüsse");
});

test("Wettmaerkte: cruiser-dump-amount wertet die Dump-Menge nach Bereichen aus", () => {
  const store = BettingGame.createStore(createMemoryStorage());
  // Bereichsgrenzen: <60, 60-99, 100-149, >=150.
  const cases = [
    { selection: "lt60", winAmount: 59, loseAmount: 60 },
    { selection: "60to99", winAmount: 60, loseAmount: 100 },
    { selection: "100to149", winAmount: 149, loseAmount: 150 },
    { selection: "ge150", winAmount: 150, loseAmount: 149 },
  ];
  for (const { selection, winAmount, loseAmount } of cases) {
    const winStore = BettingGame.createStore(createMemoryStorage());
    winStore.placeBet({ marketId: "cruiser-dump-amount", selection, stake: 10, placedAt: 100 });
    assert.equal(winStore.resolveEvent("cruiser-dump-amount", 160, { amount: winAmount }), 1);
    assert.equal(winStore.getState().history[0].result, "win", `${selection} bei ${winAmount}`);

    const loseStore = BettingGame.createStore(createMemoryStorage());
    loseStore.placeBet({ marketId: "cruiser-dump-amount", selection, stake: 10, placedAt: 100 });
    assert.equal(loseStore.resolveEvent("cruiser-dump-amount", 160, { amount: loseAmount }), 1);
    assert.equal(loseStore.getState().history[0].result, "loss", `${selection} bei ${loseAmount}`);
  }
  // Ohne offene Wette ist das Event ein No-op.
  assert.equal(store.resolveEvent("cruiser-dump-amount", 160, { amount: 200 }), 0);
});

test("Wettmaerkte: cruiser-car-loss zaehlt Runden herunter und entscheidet bei Verlust sofort", () => {
  // 5 Runden ohne Verlust -> "safe" gewinnt.
  const safeStore = BettingGame.createStore(createMemoryStorage());
  safeStore.placeBet({ marketId: "cruiser-car-loss", selection: "safe", stake: 10, placedAt: 100 });
  for (let round = 1; round <= 4; round += 1) {
    assert.equal(
      safeStore.resolveEvent("cruiser-car-loss", 100 + round, { kind: "round", round }),
      0,
      `Runde ${round} noch offen`,
    );
    assert.equal(safeStore.getState().bets.length, 1);
  }
  assert.equal(safeStore.resolveEvent("cruiser-car-loss", 105, { kind: "round", round: 5 }), 1);
  assert.equal(safeStore.getState().history[0].result, "win");

  // Verlust-Event entscheidet sofort: "loss" gewinnt, "safe" verliert.
  const lossStore = BettingGame.createStore(createMemoryStorage());
  lossStore.placeBet({ marketId: "cruiser-car-loss", selection: "loss", stake: 10, placedAt: 100 });
  assert.equal(
    lossStore.resolveEvent("cruiser-car-loss", 160, { kind: "loss", carId: "car-1", carName: "Rostklaue" }),
    1,
  );
  assert.equal(lossStore.getState().history[0].result, "win");

  const safeLossStore = BettingGame.createStore(createMemoryStorage());
  safeLossStore.placeBet({ marketId: "cruiser-car-loss", selection: "safe", stake: 10, placedAt: 100 });
  safeLossStore.resolveEvent("cruiser-car-loss", 160, { kind: "loss", carId: "car-1" });
  assert.equal(safeLossStore.getState().history[0].result, "loss");

  // Guard: Events zum Platzier-Zeitpunkt (oder davor) zaehlen nicht.
  const guardStore = BettingGame.createStore(createMemoryStorage());
  guardStore.placeBet({ marketId: "cruiser-car-loss", selection: "safe", stake: 10, placedAt: 100 });
  assert.equal(guardStore.resolveEvent("cruiser-car-loss", 100, { kind: "round", round: 1 }), 0);
  assert.equal(guardStore.getState().bets.length, 1, "Wette bleibt offen");
  // Unbekannter Event-Typ ist ein No-op.
  assert.equal(guardStore.resolveEvent("cruiser-car-loss", 160, { kind: "dump" }), 0);
});
