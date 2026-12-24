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
    dump() {
      return Object.fromEntries(data);
    },
  };
}

test("startet mit 1000 Scribs und neun Wettmärkten, einer pro Kategorie", () => {
  const store = BettingGame.createStore(null);
  const state = store.getState();

  assert.equal(state.balance, BettingGame.START_BALANCE);
  assert.equal(state.balance, 1000);
  assert.deepEqual(state.bets, []);
  assert.deepEqual(state.history, []);
  assert.equal(BettingGame.MARKETS.length, 9);
  assert.deepEqual(
    BettingGame.MARKETS.map((market) => market.id),
    ["battle-leader", "traffic-first", "rat-ring", "astro-voc", "race-winner", "shakespeare-word-time", "killcoin-side", "cruiser-dump-amount", "cruiser-car-loss"],
  );
  // Genau ein Markt pro Kategorie, jeder mit mehreren Auswahlmöglichkeiten.
  const categories = BettingGame.MARKETS.map((market) => market.category);
  assert.equal(new Set(categories).size, 9);
  for (const market of BettingGame.MARKETS) {
    assert.ok(market.options.length >= 2, `${market.id} hat mehrere Optionen`);
  }
  assert.equal(BettingGame.findMarket("battle-leader").options.length, 12);
  assert.equal(BettingGame.findMarket("race-winner").options.length, 6);
  assert.equal(BettingGame.findMarket("shakespeare-word-time").options.length, 5);
  assert.equal(BettingGame.findMarket("shakespeare-word-time").patch, "shakespeare");
  assert.equal(BettingGame.findMarket("killcoin-side").options.length, 2);
  assert.equal(BettingGame.findMarket("killcoin-side").patch, "nagelbrett");
  // Nur Base-Nummer / Name / Zeit ohne Quoten-Annotation an den Buttons.
  assert.deepEqual(
    BettingGame.MARKETS.filter((market) => market.hideOptionOdds).map((market) => market.id),
    ["battle-leader", "race-winner", "shakespeare-word-time"],
  );
});

test("platziert eine Wette und zieht den Einsatz ab", () => {
  const store = BettingGame.createStore(null);
  const result = store.placeBet({
    marketId: "battle-leader",
    selection: 7,
    stake: 10,
    placedAt: 1000,
    resolveAt: 1020,
  });

  assert.equal(result.ok, true);
  assert.equal(result.bet.id, 1);
  assert.equal(result.bet.odds, 11);
  assert.equal(store.getState().balance, 990);
  assert.equal(store.getState().bets.length, 1);
  assert.equal(store.hasOpen("battle-leader"), true);
  assert.equal(store.hasOpen("rat-ring"), false);
  assert.equal(store.hasOpenCategory("Prime-Time"), true);
  assert.equal(store.hasOpenCategory("Rat-Aim"), false);
});

test("lehnt ungültige Einsätze und Auswahlen ab", () => {
  const store = BettingGame.createStore(null);

  assert.equal(store.placeBet({ marketId: "battle-leader", selection: 7, stake: 0, placedAt: 1 }).ok, false);
  assert.equal(store.placeBet({ marketId: "battle-leader", selection: 7, stake: 1.5, placedAt: 1 }).ok, false);
  assert.equal(store.placeBet({ marketId: "battle-leader", selection: 7, stake: 1001, placedAt: 1 }).ok, false);
  assert.equal(store.placeBet({ marketId: "battle-leader", selection: 13, stake: 10, placedAt: 1 }).ok, false);
  assert.equal(store.placeBet({ marketId: "gibts-nicht", selection: 1, stake: 10, placedAt: 1 }).ok, false);
  assert.equal(store.placeBet({ marketId: "rat-ring", selection: "vielleicht", stake: 10, placedAt: 1 }).ok, false);

  assert.equal(store.getState().balance, 1000);
  assert.equal(store.getState().bets.length, 0);
});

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

test("zahlt Gewinne mit gerundeter Quote aus und verbucht Verluste", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "battle-leader", selection: 3, stake: 10, placedAt: 1000, resolveAt: 1020 });
  store.placeBet({ marketId: "astro-voc", selection: "voc", stake: 20, placedAt: 1000 });

  const settled = store.resolveBattleLeaders(1020, 3);
  assert.equal(settled, 1);
  store.resolveAstroVoc(1021, false); // Mond nicht VOC -> Wette verloren

  // 10 * 11 = 110 Gewinn, 20 Einsatz verloren: 1000 - 30 + 110 = 1080
  assert.equal(store.getState().balance, 1080);
  assert.equal(store.getState().bets.length, 0);
  assert.equal(store.getState().history.length, 2);
  const win = store.getState().history.find((entry) => entry.selection === 3);
  const loss = store.getState().history.find((entry) => entry.selection === "voc");
  assert.equal(win.result, "win");
  assert.equal(win.payout, 110);
  assert.equal(loss.result, "loss");
  assert.equal(loss.payout, 0);
});

test("rundet krumme Quoten auf ganze Scribs", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "traffic-first", selection: "car-2", stake: 15, placedAt: 1000 });

  store.resolveTrafficArrivals(1010, ["car-2"]);

  // 15 * 2,8 = 42
  assert.equal(store.getState().balance, 1000 - 15 + 42);
  assert.equal(store.getState().history[0].result, "win");
});

test("löst Rat-Ring-Wetten ueber bis zu drei Schuesse auf", () => {
  const store = BettingGame.createStore(null);
  // miss-Wette: gewinnt sofort beim ersten Daneben-Schuss.
  store.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 1000 });
  assert.equal(store.resolveRatRing(1010, "7"), 0, "Treffer zaehlt als Fehlschuss 1/3");
  assert.equal(store.resolveRatRing(1011, "8"), 0, "Fehlschuss 2/3");
  assert.equal(store.getState().bets.length, 1, "Wette laeuft noch");
  assert.equal(store.resolveRatRing(1012, "miss"), 1, "Daneben -> miss gewinnt sofort");
  const win = store.getState().history[0];
  assert.equal(win.result, "win");
  assert.equal(win.payout, 13, "round(10 * 1,3)");

  // hit-Wette: verliert nach drei Schuessen ohne Ring-Treffer.
  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1020 });
  assert.equal(store.resolveRatRing(1021, "miss"), 0);
  assert.equal(store.resolveRatRing(1022, "miss"), 0);
  assert.equal(store.resolveRatRing(1023, "miss"), 1, "dritter Fehlschuss -> Verlust");
  assert.equal(store.getState().history[0].result, "loss");
  assert.equal(store.getState().entropyProofs, 1);

  // r10-Wette: gewinnt nur bei einem 10er.
  store.placeBet({ marketId: "rat-ring", selection: "r10", stake: 10, placedAt: 1030 });
  assert.equal(store.resolveRatRing(1031, "9"), 0, "9er zaehlt nicht fuer r10");
  assert.equal(store.resolveRatRing(1032, "10"), 1, "10er gewinnt");
  assert.equal(store.getState().history[0].payout, 150, "round(10 * 15)");
  assert.equal(store.resolveRatRing(1033, "5"), 0, "keine offenen Ring-Wetten mehr");
});

test("erstattet Auto-Wetten nach 180 Sekunden ohne Ankunft", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "traffic-first", selection: "car-1", stake: 25, placedAt: 1000 });

  assert.equal(store.refundTrafficTimeouts(1179), 0);
  assert.equal(store.getState().bets.length, 1);
  assert.equal(store.refundTrafficTimeouts(1180), 1);
  assert.equal(store.getState().bets.length, 0);
  assert.equal(store.getState().balance, 1000);
  assert.equal(store.getState().history[0].result, "refund");
  assert.equal(store.getState().history[0].payout, 25);
});

test("löst Astro-VOC-Wetten mit dem nächsten Update auf", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1000 });
  store.placeBet({ marketId: "astro-voc", selection: "clear", stake: 10, placedAt: 1000 });

  store.resolveAstroVoc(1060, false);

  const clear = store.getState().history.find((entry) => entry.selection === "clear");
  assert.equal(clear.result, "win");
  // Zweite gleichzeitig offene Wette: Kette 2 -> x1,20 auf round(10 * 1,9) = 19 -> 23.
  assert.equal(clear.payout, 23);
  assert.equal(clear.chain, 2);
});

test("erstattet verpasste Zeit-Märkte nach dem Neuladen", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "battle-leader", selection: 1, stake: 10, placedAt: 1000, resolveAt: 1020 });
  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1000 });

  assert.equal(store.refundOverdue(1060), 1);
  // Zwei Einsaetze à 10 abgezogen (980), Erstattung der Battle-Wette (+10).
  assert.equal(store.getState().balance, 990);
  const refunded = store.getState().history[0];
  assert.equal(refunded.result, "refund");
  assert.match(refunded.note, /Abwesenheit/);
  // Ereignis-Wetten bleiben offen.
  assert.equal(store.getState().bets.length, 1);
  assert.equal(store.getState().bets[0].market, "rat-ring");
});

test("löst Rennen-Sieger-Wetten mit dem Rennausgang auf", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "race-winner", selection: "pig-1", stake: 10, placedAt: 1000 });

  store.resolveRaceWinner(1060, "pig-1", 3, "Grunzeldra");

  const winner = store.getState().history[0];
  assert.equal(winner.result, "win");
  assert.equal(winner.payout, 26);
  assert.match(winner.note, /Rennen #3: Sieger Grunzeldra/);
  assert.equal(store.getState().balance, 1000 - 10 + 26);
});

test("persistiert Kontostand, offene Wetten und Verlauf im Storage", () => {
  const storage = createMemoryStorage();
  const first = BettingGame.createStore(storage);
  first.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1000 });
  first.resolveRatRing(1010, "7");
  first.placeBet({ marketId: "battle-leader", selection: 9, stake: 5, placedAt: 1010, resolveAt: 1020 });

  const raw = storage.dump()[BettingGame.STORAGE_KEY];
  assert.ok(raw, "Storage-Eintrag vorhanden");

  const second = BettingGame.createStore(storage);
  assert.equal(second.getState().balance, first.getState().balance);
  assert.equal(second.getState().bets.length, 1);
  assert.equal(second.getState().bets[0].selection, 9);
  assert.equal(second.getState().history.length, 1);
  assert.equal(second.getState().nextId, 3);
});

test("startet bei kaputtem Storage-Eintrag frisch", () => {
  const storage = createMemoryStorage({ [BettingGame.STORAGE_KEY]: "{kaputt" });
  const store = BettingGame.createStore(storage);

  assert.equal(store.getState().balance, 1000);
  assert.deepEqual(store.getState().bets, []);
});

test("verwirft Altbestaende auf entfernte Maerkte und erstattet den Einsatz", () => {
  const storage = createMemoryStorage({
    [BettingGame.STORAGE_KEY]: JSON.stringify({
      balance: 500,
      bets: [
        { id: 1, market: "rat-shot", selection: "hit", odds: 1.8, stake: 10, placedAt: 1, status: "open" },
        { id: 2, market: "rat-ring", selection: "hit", odds: 1.7, stake: 5, placedAt: 1, status: "open" },
      ],
      history: [],
      nextId: 3,
    }),
  });
  const store = BettingGame.createStore(storage);

  assert.equal(store.getState().bets.length, 1, "nur die Wette auf einen bestehenden Markt bleibt");
  assert.equal(store.getState().bets[0].market, "rat-ring");
  assert.equal(store.getState().balance, 510, "Einsatz der entfernten Wette erstattet");
});

test("begrenzt den Verlauf auf 2000 Eintraege", () => {
  const store = BettingGame.createStore(null);
  for (let index = 0; index < 2050; index += 1) {
    store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 1, placedAt: index });
    store.resolveRatRing(index, "7");
  }

  assert.equal(store.getState().history.length, 2000);
  assert.ok(store.getState().streak >= 5, "Serie laeuft und ist im Multiplikator gedeckelt");
  assert.ok(store.getState().balance > 1000, "Gewinnserie zahlt sich aus");
});

test("Ketten-Multiplikator waechst quadratisch und ist gedeckelt", () => {
  assert.equal(BettingGame.chainMultiplier(1), 1);
  assert.ok(Math.abs(BettingGame.chainMultiplier(2) - 1.2) < 1e-9);
  assert.ok(Math.abs(BettingGame.chainMultiplier(3) - 1.5) < 1e-9);
  assert.ok(Math.abs(BettingGame.chainMultiplier(4) - 1.9) < 1e-9);
  assert.ok(Math.abs(BettingGame.chainMultiplier(5) - 2.4) < 1e-9);
  assert.ok(Math.abs(BettingGame.chainMultiplier(6) - 3.0) < 1e-9);
  assert.equal(BettingGame.chainMultiplier(99), BettingGame.chainMultiplier(BettingGame.CHAIN_MAX));
});

test("placeBet speichert Kette und Crossover auf der Wette", () => {
  const store = BettingGame.createStore(null);
  const first = store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 5, placedAt: 1 });
  assert.equal(first.bet.chain, 1);
  assert.equal(first.bet.crossover, false);

  const second = store.placeBet({ marketId: "astro-voc", selection: "voc", stake: 5, placedAt: 2 });
  assert.equal(second.bet.chain, 2, "zweite offene Wette = Kette 2");
  assert.equal(second.bet.crossover, false, "erst zwei Kategorien");

  const third = store.placeBet({ marketId: "race-winner", selection: "pig-1", stake: 5, placedAt: 3 });
  assert.equal(third.bet.chain, 3);
  assert.equal(third.bet.crossover, true, "drei Kategorien loesen Crossover aus");
});

test("Kette, Crossover und Serie verstaerken den Gewinn erheblich", () => {
  const store = BettingGame.createStore(null);
  // Drei Wetten in drei Kategorien offen, dann gewinnt die dritte.
  store.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 1 });
  store.placeBet({ marketId: "astro-voc", selection: "clear", stake: 10, placedAt: 2 });
  store.placeBet({ marketId: "race-winner", selection: "pig-1", stake: 10, placedAt: 3 });

  // Erst die beiden anderen verlieren (Serie bleibt 0), dann gewinnt die Kette-3-Wette.
  store.resolveRatRing(10, "7"); // Fehlschuss 1/3
  store.resolveRatRing(10.5, "8"); // Fehlschuss 2/3
  store.resolveRatRing(10.7, "9"); // Fehlschuss 3/3 -> miss verliert
  store.resolveAstroVoc(11, true); // VOC -> clear verliert
  store.resolveRaceWinner(12, "pig-1", 1, "Grunzeldra");

  const entry = store.getState().history.find((e) => e.market === "race-winner");
  assert.equal(entry.result, "win");
  assert.equal(entry.chain, 3);
  assert.equal(entry.crossover, true);
  // Basis: round(10 * 2,6) = 26. Mit Kette 3 (x1,5) und Crossover (x1,25):
  // round(26 * 1,5 * 1,25) = round(48,75) = 49.
  assert.equal(entry.payout, 49);
  assert.equal(entry.bonus, 49 - 26);
});

test("Gewinnserie erhoeht folgende Gewinne und Verlust setzt sie zurueck", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1 });
  store.resolveRatRing(2, "7");
  const first = store.getState().history[0];
  assert.equal(first.payout, 16, "erster Gewinn ohne Serie: round(10 * 1,6)");
  assert.equal(store.getState().streak, 1);

  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 3 });
  store.resolveRatRing(4, "7");
  const second = store.getState().history[0];
  assert.equal(second.payout, 18, "Serie 1: round(16 * 1,1) = 18");
  assert.equal(second.streak, 1);

  store.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 5 });
  store.resolveRatRing(6, "7"); // Fehlschuss 1/3
  store.resolveRatRing(6.5, "8"); // Fehlschuss 2/3
  store.resolveRatRing(6.7, "9"); // Fehlschuss 3/3 -> miss verliert
  assert.equal(store.getState().streak, 0, "Verlust setzt die Serie zurueck");

  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 7 });
  store.resolveRatRing(8, "7");
  assert.equal(store.getState().history[0].payout, 16, "nach Reset wieder ohne Serien-Bonus");
});

test("Refund laesst die Serie unveraendert und zahlt nur den Einsatz", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1 });
  store.resolveRatRing(2, "7");
  assert.equal(store.getState().streak, 1);

  store.placeBet({ marketId: "traffic-first", selection: "car-1", stake: 10, placedAt: 3 });
  store.refundTrafficTimeouts(3 + 181);
  const entry = store.getState().history[0];
  assert.equal(entry.result, "refund");
  assert.equal(entry.payout, 10);
  assert.equal(entry.bonus, 0);
  assert.equal(store.getState().streak, 1, "Refund bricht die Serie nicht");
});

test("getChainInfo meldet offene Kette, Kategorien und Serien-Multiplikatoren", () => {
  const store = BettingGame.createStore(null);
  let info = store.getChainInfo();
  assert.equal(info.openCount, 0);
  assert.equal(info.nextChain, 1);
  assert.equal(info.nextChainMultiplier, 1);

  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 5, placedAt: 1 });
  store.placeBet({ marketId: "astro-voc", selection: "voc", stake: 5, placedAt: 2 });
  info = store.getChainInfo();
  assert.equal(info.openCount, 2);
  assert.equal(info.categories, 2);
  assert.equal(info.nextChain, 3);
  assert.ok(Math.abs(info.nextChainMultiplier - 1.5) < 1e-9);
  assert.equal(info.crossoverReady, true, "eine weitere Kategorie wuerde Crossover ausloesen");
});

test("alte Saetze ohne Ketten-Felder zahlen ohne Bonus", () => {
  const store = BettingGame.createStore(null);
  const result = store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1 });
  // Simulierter Altbestand: Kette/Crossover fehlen.
  delete store.getState().bets[0].chain;
  delete store.getState().bets[0].crossover;
  store.resolveRatRing(2, "7");
  const entry = store.getState().history[0];
  assert.equal(entry.payout, 16, "Altbestand: round(10 * 1,6) ohne Ketten-Bonus");
  assert.equal(entry.chain, 1);
  assert.equal(result.ok, true);
});

test("verlorene Wetten zaehlen als Entropie-Beweise", () => {
  const store = BettingGame.createStore(null);
  assert.equal(store.getState().entropyProofs, 0);

  // Verlust: nicht vorhersehbar -> Entropie-Beweis.
  store.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 1 });
  store.resolveRatRing(2, "7"); // Fehlschuss 1/3
  store.resolveRatRing(2.5, "8"); // Fehlschuss 2/3
  store.resolveRatRing(2.7, "9"); // Fehlschuss 3/3 -> "miss" verliert
  assert.equal(store.getState().entropyProofs, 1);
  assert.equal(store.getState().history[0].result, "loss");

  // Gewinn und Refund zaehlen nicht.
  store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 3 });
  store.resolveRatRing(4, "7");
  assert.equal(store.getState().entropyProofs, 1);

  store.placeBet({ marketId: "traffic-first", selection: "car-1", stake: 10, placedAt: 5 });
  store.refundTrafficTimeouts(5 + 181);
  assert.equal(store.getState().entropyProofs, 1);

  // Persistenz: Der Zaehler ueberlebt das Neuladen.
  const storage = createMemoryStorage();
  const first = BettingGame.createStore(storage);
  first.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 1 });
  first.resolveRatRing(2, "7");
  first.resolveRatRing(2.5, "8");
  first.resolveRatRing(2.7, "9");
  const second = BettingGame.createStore(storage);
  assert.equal(second.getState().entropyProofs, 1);

  // Altbestand ohne Feld startet bei 0.
  const legacy = createMemoryStorage({
    [BettingGame.STORAGE_KEY]: JSON.stringify({ balance: 500, bets: [], history: [], nextId: 1 }),
  });
  const legacyStore = BettingGame.createStore(legacy);
  assert.equal(legacyStore.getState().entropyProofs, 0);
});

test("spend zieht Scribs ab und lehnt ungueltige Betraege ab", () => {
  const store = BettingGame.createStore(null);
  assert.equal(store.spend(300).ok, true);
  assert.equal(store.getState().balance, 700);
  assert.equal(store.spend(701).ok, false, "zu teuer");
  assert.equal(store.spend(0).ok, false);
  assert.equal(store.spend(-5).ok, false);
  assert.equal(store.getState().balance, 700, "Kontostand unveraendert bei Fehlern");
});

test("placeBet akzeptiert Live-Quoten als Override", () => {
  const store = BettingGame.createStore(null);
  const live = store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1000, odds: 3.33 });
  assert.equal(live.ok, true);
  assert.equal(live.bet.odds, 3.33);
  const fallback = store.placeBet({ marketId: "astro-voc", selection: "voc", stake: 10, placedAt: 1000 });
  assert.equal(fallback.bet.odds, 1.9, "ohne Override gilt die statische Quote");
});

test("clampOdds begrenzt Quoten auf 1.05..25", () => {
  assert.equal(BettingGame.clampOdds(0.5), 1.05);
  assert.equal(BettingGame.clampOdds(100), 25);
  assert.equal(BettingGame.clampOdds(2.346), 2.35);
  assert.equal(BettingGame.clampOdds(Number.NaN), 1.05);
});

test("Rennen-Wetten waehrend der Finished-Phase gelten fuer das naechste Rennen", () => {
  const store = BettingGame.createStore(null);
  // Platziert während Rennen 3 läuft (Phase running): gilt fuer Rennen 3.
  store.placeBet({ marketId: "race-winner", selection: "pig-2", stake: 10, placedAt: 1000, payload: { raceNumber: 3, phase: "running" } });
  // Finish von Rennen 3: die Running-Wette wird abgerechnet.
  assert.equal(store.resolveRaceWinner(1060, "pig-2", 3, "Quan"), 1);
  assert.equal(store.getState().history[0].result, "win");

  // Platziert während der Finished-Phase von Rennen 3: gilt erst fuer Rennen 4.
  store.placeBet({ marketId: "race-winner", selection: "pig-5", stake: 10, placedAt: 1061, payload: { raceNumber: 3, phase: "finished" } });
  assert.equal(store.resolveRaceWinner(1061, "pig-1", 3, "Anderer"), 0, "Finished-Wette noch nicht faellig");

  // Finish von Rennen 4: die Finished-Wette wird jetzt abgerechnet.
  assert.equal(store.resolveRaceWinner(1120, "pig-5", 4, "Schweinchen"), 1);
  assert.equal(store.getState().bets.filter((bet) => bet.status === "open").length, 0, "keine Wette bleibt haengen");
});

test("Rennen-Wetten ohne Payload werden weiterhin mit dem naechsten Finish abgerechnet", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "race-winner", selection: "pig-1", stake: 10, placedAt: 1000 });
  assert.equal(store.resolveRaceWinner(1060, "pig-1", 7), 1);
  assert.equal(store.getState().bets.filter((bet) => bet.status === "open").length, 0);
});

test("earnScribs zahlt Punkte ein ohne Wett-Verlaufseintrag", () => {
  const store = BettingGame.createStore(null);
  const credit = store.earnScribs(45);
  assert.equal(credit.ok, true);
  assert.equal(credit.balance, 1045);
  assert.equal(store.getState().balance, 1045);
  assert.equal(store.getState().history.length, 0, "kein Wett-Eintrag");
  assert.equal(store.getState().bets.length, 0);

  assert.equal(store.earnScribs(0).ok, false);
  assert.equal(store.earnScribs(-5).ok, false);
  assert.equal(store.earnScribs("unsinn").ok, false);
  assert.equal(store.getState().balance, 1045, "unveraendert bei Fehlern");
});

test("earnScribs persistiert den Kontostand", () => {
  const storage = createMemoryStorage();
  const first = BettingGame.createStore(storage);
  first.earnScribs(30);
  const second = BettingGame.createStore(storage);
  assert.equal(second.getState().balance, 1030);
});

test("Kill Coin: Landung rechnet Wetten ab, alte Wetten werden erstattet", () => {
  const store = BettingGame.createStore(null);

  // Gewinn: Auswahl entspricht der Landeseite.
  const bet = store.placeBet({
    marketId: "killcoin-side",
    selection: "left",
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(bet.ok, true);
  assert.equal(bet.bet.odds, 1.9);
  assert.equal(store.getState().balance, 990);
  assert.equal(store.resolveKillCoin(1008, "left", 1), 1);
  assert.equal(store.getState().balance, 990 + Math.round(10 * 1.9));
  assert.equal(store.getState().history[0].result, "win");
  assert.match(store.getState().history[0].note, /Coin #1: Links/);
  assert.equal(store.hasOpen("killcoin-side"), false);

  // Verlust: andere Seite gelandet.
  store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 10, placedAt: 2000 });
  assert.equal(store.resolveKillCoin(2008, "right", 2), 1);
  assert.equal(store.getState().history[0].result, "loss");
  assert.match(store.getState().history[0].note, /Coin #2: Rechts/);

  // Refund: Wette aus einer unterbrochenen Sitzung (zu alt).
  store.placeBet({ marketId: "killcoin-side", selection: "right", stake: 10, placedAt: 3000 });
  const late = 3000 + BettingGame.KILLCOIN_REFUND_SECONDS + 1;
  assert.equal(store.resolveKillCoin(late, "right", 3), 1);
  assert.equal(store.getState().history[0].result, "refund");

  // Ohne offene Wette passiert nichts.
  assert.equal(store.resolveKillCoin(late + 30, "left", 4), 0);
});

test("pro Spiel (Patch) ist nur eine offene Wette erlaubt", () => {
  const store = BettingGame.createStore(null);
  const first = store.placeBet({ marketId: "traffic-first", selection: "car-1", stake: 10, placedAt: 1000 });
  assert.equal(first.ok, true);
  assert.equal(store.hasOpenPatch("chaos-cruiser"), true);
  assert.equal(store.hasOpenPatch("nagelbrett"), false);

  // Gleiche Spiel blockt alle seine Maerkte, obwohl die Kategorien frei waeren.
  const second = store.placeBet({ marketId: "cruiser-dump-amount", selection: "lt60", stake: 10, placedAt: 1001 });
  assert.equal(second.ok, false);
  assert.equal(second.code, "game-busy");
  assert.match(second.error, /Chaos Cruiser/);
  const third = store.placeBet({ marketId: "cruiser-car-loss", selection: "loss", stake: 10, placedAt: 1001 });
  assert.equal(third.ok, false);
  assert.equal(third.code, "game-busy");
  assert.equal(store.getState().balance, 990, "abgelehnte Wetten ziehen nichts ab");

  // Andere Spiele bleiben frei.
  assert.equal(store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 10, placedAt: 1001 }).ok, true);

  // Nach dem Abbruch ist das Spiel wieder frei (Kill-Coin-Wette ist erst 60 s alt).
  store.abortStaleBets(1061);
  assert.equal(store.hasOpenPatch("chaos-cruiser"), false);
  assert.equal(store.placeBet({ marketId: "cruiser-dump-amount", selection: "lt60", stake: 10, placedAt: 1062 }).ok, true);
});

test("abortStaleBets bricht offene Wetten nach 60 Sekunden ab und erstattet den Einsatz", () => {
  const store = BettingGame.createStore(null);
  const placed = store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 25, placedAt: 1000 });
  assert.equal(placed.ok, true);
  assert.equal(store.getState().balance, 975);

  assert.deepEqual(store.abortStaleBets(1059), [], "59 s: noch nicht faellig");
  assert.deepEqual(store.abortStaleBets(1060), [], "genau 60 s: Grenze ist exklusiv");
  assert.equal(store.getState().bets.length, 1);

  const aborted = store.abortStaleBets(1061);
  assert.equal(aborted.length, 1);
  assert.equal(aborted[0].market, "killcoin-side");
  assert.equal(aborted[0].stake, 25);
  assert.equal(aborted[0].bot, false);
  assert.equal(store.getState().bets.length, 0, "keine offenen Wetten mehr");
  assert.equal(store.getState().balance, 1000, "Einsatz erstattet, kein Gewinn, kein Verlust");
  assert.equal(store.getState().history[0].result, "refund");
  assert.equal(store.getState().history[0].payout, 25);
  assert.match(store.getState().history[0].note, /Abbruch nach 60 s/);
  assert.equal(store.hasOpenPatch("nagelbrett"), false);

  assert.deepEqual(store.abortStaleBets(1062), [], "nichts mehr offen");
});

test("BET_ABORT_SECONDS betraegt 60 Sekunden", () => {
  assert.equal(BettingGame.BET_ABORT_SECONDS, 60);
});

test("voidOpenBets macht offene Wetten nichtig — Einsatz verfällt ohne Erstattung", () => {
  const store = BettingGame.createStore(null);
  const placed = store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 25, placedAt: 1000 });
  assert.equal(placed.ok, true);
  assert.equal(store.getState().balance, 975);

  const voided = store.voidOpenBets(1005);
  assert.equal(voided.length, 1);
  assert.equal(voided[0].market, "killcoin-side");
  assert.equal(voided[0].stake, 25);
  assert.equal(store.getState().bets.length, 0, "keine offenen Wetten mehr");
  assert.equal(store.getState().balance, 975, "Einsatz verfallen — keine Erstattung");
  const entry = store.getState().history[0];
  assert.equal(entry.result, "void");
  assert.equal(entry.payout, 0);
  assert.match(entry.note, /verfallen/);
  assert.equal(store.getState().streak, 0, "Serie unverändert");
  assert.equal(store.getState().entropyProofs, 0, "kein Entropie-Beweis");

  assert.deepEqual(store.voidOpenBets(1006), [], "nichts mehr offen");
});

test("Void laesst Gewinnserie und Entropie-Beweise unangetastet", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 10, placedAt: 1000, origin: "bot" });
  store.resolveKillCoin(1001, "left", 1);
  assert.equal(store.getState().streak, 1, "Gewinnserie aufgebaut");

  store.placeBet({ marketId: "killcoin-side", selection: "right", stake: 10, placedAt: 1002, origin: "bot" });
  store.voidOpenBets(1003);
  assert.equal(store.getState().streak, 1, "Serie bleibt bestehen");
  assert.equal(store.getState().entropyProofs, 0, "kein Entropie-Beweis");
});

test("voidOpenBets invalidiert Kombi-Schenkel und zaehlt im Report als nichtig", () => {
  const store = BettingGame.createStore(null);
  const placed = store.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "hit" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 20,
    placedAt: 1000,
    origin: "bot",
  });
  assert.equal(placed.ok, true);

  const voided = store.voidOpenBets(1005);
  assert.equal(voided.length, 1);
  const entry = store.getState().history[0];
  assert.equal(entry.result, "void");
  assert.deepEqual(entry.legs.map((leg) => leg.status), ["void", "void"]);

  const report = BettingGame.buildReport(store.getState(), "category");
  const row = report.find((candidate) => candidate.key === "Kombi");
  assert.ok(row, "Kombi-Zeile im Report");
  assert.equal(row.voids, 1);
  assert.equal(row.refunds, 0, "nicht als Refund gezaehlt");
  assert.equal(row.returned, 0);
  assert.equal(row.net, -20, "Einsatz verfallen");
});
