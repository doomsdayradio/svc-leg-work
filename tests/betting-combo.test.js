const test = require("node:test");
const assert = require("node:assert/strict");
const BettingGame = require("../betting.js");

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

test("pro Kategorie ist nur eine offene Wette erlaubt bis zur Abrechnung", () => {
  const store = BettingGame.createStore(null);
  const first = store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1000 });
  assert.equal(first.ok, true);

  const second = store.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 1001 });
  assert.equal(second.ok, false);
  assert.equal(second.code, "market-busy");
  assert.match(second.error, /Kategorie „Rat-Aim“/);
  assert.equal(store.getState().balance, 990, "abgelehnte Wette zieht nichts ab");

  // Andere Kategorien bleiben frei.
  assert.equal(store.placeBet({ marketId: "astro-voc", selection: "voc", stake: 10, placedAt: 1001 }).ok, true);

  // Nach der Abrechnung ist die Kategorie wieder frei.
  store.resolveRatRing(1010, "7");
  const third = store.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 1011 });
  assert.equal(third.ok, true);
});

test("placeComboBet validiert Schenkel, Kategorien und Einsatz", () => {
  const store = BettingGame.createStore(null);
  const leg = (marketId, selection) => ({ marketId, selection });

  assert.equal(store.placeComboBet({ legs: [leg("rat-ring", "hit")], stake: 10, placedAt: 1 }).ok, false, "zu wenig Schenkel");
  assert.equal(store.placeComboBet({
    legs: [leg("rat-ring", "hit"), leg("astro-voc", "voc"), leg("race-winner", "pig-1"), leg("battle-leader", 1), leg("traffic-first", "car-1")],
    stake: 10,
    placedAt: 1,
  }).ok, false, "zu viele Schenkel");
  assert.equal(store.placeComboBet({
    legs: [leg("rat-ring", "hit"), leg("rat-ring", "miss")],
    stake: 10,
    placedAt: 1,
  }).ok, false, "doppelte Kategorie");
  assert.equal(store.placeComboBet({
    legs: [leg("rat-ring", "hit"), leg("astro-voc", "unsinn")],
    stake: 10,
    placedAt: 1,
  }).ok, false, "ungueltige Auswahl");
  assert.equal(store.placeComboBet({
    legs: [leg("rat-ring", "hit"), leg("astro-voc", "voc")],
    stake: 100000,
    placedAt: 1,
  }).ok, false, "Einsatz ueber Kontostand");

  // Besetzte Kategorie blockiert die Kombi.
  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1 });
  const busy = store.placeComboBet({
    legs: [leg("rat-ring", "miss"), leg("astro-voc", "voc")],
    stake: 10,
    placedAt: 2,
  });
  assert.equal(busy.ok, false);
  assert.equal(busy.code, "market-busy");
  assert.match(busy.error, /Kategorie „Rat-Aim“/);
});

test("Kombi-Quote ist das Produkt der Schenkelquoten und gedeckelt", () => {
  const store = BettingGame.createStore(null);
  const result = store.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "hit" }, // 1,6
      { marketId: "astro-voc", selection: "voc" }, // 1,9
    ],
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(result.ok, true);
  assert.equal(result.bet.kind, "combo");
  assert.ok(Math.abs(result.bet.odds - 3.04) < 1e-9, "1,6 * 1,9 = 3,04");
  assert.equal(result.bet.chain, 1, "Kombi laeuft ausserhalb des Ketten-Systems");
  assert.equal(store.getState().balance, 990);

  const capped = BettingGame.createStore(null);
  const high = capped.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "r10" }, // 15
      { marketId: "race-winner", selection: "pig-6" }, // 5
      { marketId: "battle-leader", selection: 1 }, // 11
    ],
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(high.ok, true);
  assert.equal(high.bet.odds, BettingGame.COMBO_ODDS_MAX, "Produkt 825 wird auf 250 gedeckelt");
});

test("Kombi gewinnt erst, wenn alle Schenkel gewonnen haben", () => {
  const store = BettingGame.createStore(null);
  store.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "hit" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 10,
    placedAt: 1000,
  });

  assert.equal(store.resolveRatRing(1010, "7"), 0, "Schenkel gewonnen, Kombi noch offen");
  assert.equal(store.getState().bets.length, 1);
  assert.equal(store.getState().bets[0].legs[0].status, "won");
  assert.equal(store.hasOpen("astro-voc"), true, "zweiter Schenkel haelt die Kategorie besetzt");
  assert.equal(store.hasOpenCategory("Astro"), true);
  assert.equal(store.placeBet({ marketId: "astro-voc", selection: "clear", stake: 5, placedAt: 1011 }).code, "market-busy");

  assert.equal(store.resolveAstroVoc(1020, true), 1, "alle Schenkel gewonnen -> Kombi wird abgerechnet");
  const entry = store.getState().history[0];
  assert.equal(entry.kind, "combo");
  assert.equal(entry.result, "win");
  // 10 * 3,04 = 30,4 -> 30 (Streak 0, kein Kettenbonus)
  assert.equal(entry.payout, 30);
  assert.equal(entry.legs.length, 2);
  assert.equal(store.getState().balance, 1000 - 10 + 30);
  assert.equal(store.hasOpen("rat-ring"), false);
  assert.equal(store.hasOpen("astro-voc"), false);
  assert.equal(store.hasOpenCategory("Astro"), false);
});

test("verlorener Schenkel verliert die ganze Kombi sofort", () => {
  const store = BettingGame.createStore(null);
  store.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "hit" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 10,
    placedAt: 1000,
  });

  assert.equal(store.resolveRatRing(1010, "miss"), 0, "Fehlschuss 1/3");
  assert.equal(store.resolveRatRing(1011, "miss"), 0, "Fehlschuss 2/3");
  assert.equal(store.resolveRatRing(1012, "miss"), 1, "dritter Fehlschuss -> hit verliert, Kombi verloren");
  const entry = store.getState().history[0];
  assert.equal(entry.kind, "combo");
  assert.equal(entry.result, "loss");
  assert.equal(entry.payout, 0);
  assert.equal(store.getState().bets.length, 0);
  assert.equal(store.getState().entropyProofs, 1, "verlorene Kombi ist ein Entropie-Beweis");
  assert.equal(store.getState().balance, 990);
  // Der andere Schenkel ist damit ebenfalls von der Kategorie frei.
  assert.equal(store.hasOpen("astro-voc"), false);
  assert.equal(store.resolveAstroVoc(1020, true), 0, "nichts mehr offen");
});

test("Refund auf einem Schenkel erstattet die ganze Kombi", () => {
  const store = BettingGame.createStore(null);
  store.placeComboBet({
    legs: [
      { marketId: "traffic-first", selection: "car-1" },
      { marketId: "rat-ring", selection: "hit" },
    ],
    stake: 10,
    placedAt: 1000,
  });

  assert.equal(store.refundTrafficTimeouts(1000 + 181), 1, "Auto-Schenkel nicht wertbar");
  const entry = store.getState().history[0];
  assert.equal(entry.kind, "combo");
  assert.equal(entry.result, "refund");
  assert.equal(entry.payout, 10);
  assert.equal(store.getState().balance, 1000, "Einsatz voll erstattet");
  assert.equal(store.getState().bets.length, 0);
});

test("Kombi uebersteht das Neuladen im Storage", () => {
  const storage = createMemoryStorage();
  const first = BettingGame.createStore(storage);
  first.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "hit" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 10,
    placedAt: 1000,
  });
  first.resolveRatRing(1010, 7); // erster Schenkel gewonnen

  const second = BettingGame.createStore(storage);
  const bets = second.getState().bets;
  assert.equal(bets.length, 1);
  assert.equal(bets[0].kind, "combo");
  assert.equal(bets[0].legs[0].status, "won", "Schenkelstand persistiert");
  assert.equal(bets[0].legs[1].status, "open");
  assert.equal(second.resolveAstroVoc(1020, true), 1, "Kombi wird nach Reload abgerechnet");
  assert.equal(second.getState().history[0].result, "win");
});

test("Kombi-Schenkel duerfen dasselbe Spiel nicht doppelt belegen", () => {
  const store = BettingGame.createStore(null);
  const duplicate = store.placeComboBet({
    legs: [
      { marketId: "traffic-first", selection: "car-1" },
      { marketId: "cruiser-dump-amount", selection: "lt60" },
    ],
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /doppelt vertreten/);
  assert.equal(store.getState().balance, 1000);

  // Offene Wette auf dem Spiel blockt auch die Kombi ueber einen anderen Cruiser-Markt.
  assert.equal(store.placeBet({ marketId: "traffic-first", selection: "car-2", stake: 10, placedAt: 1000 }).ok, true);
  const busy = store.placeComboBet({
    legs: [
      { marketId: "cruiser-car-loss", selection: "safe" },
      { marketId: "rat-ring", selection: "hit" },
    ],
    stake: 10,
    placedAt: 1001,
  });
  assert.equal(busy.ok, false);
  assert.equal(busy.code, "game-busy");
});

test("abortStaleBets invalidiert offene Kombi-Schenkel und erstattet den Einsatz", () => {
  const store = BettingGame.createStore(null);
  const placed = store.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "hit" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 20,
    placedAt: 1000,
  });
  assert.equal(placed.ok, true);
  assert.equal(store.getState().balance, 980);

  const aborted = store.abortStaleBets(1061);
  assert.equal(aborted.length, 1);
  assert.equal(store.getState().bets.length, 0);
  assert.equal(store.getState().balance, 1000, "Einsatz erstattet");
  const entry = store.getState().history[0];
  assert.equal(entry.kind, "combo");
  assert.equal(entry.result, "refund");
  assert.equal(entry.payout, 20);
  assert.deepEqual(entry.legs.map((leg) => leg.status), ["void", "void"]);
  assert.match(entry.note, /Abbruch/);
});
