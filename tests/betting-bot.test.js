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

function armCable(store, marketId = "rat-ring") {
  assert.equal(store.setCableLaid(marketId, true), true);
  assert.equal(store.setCableOn(marketId, true), true);
}

// Erwartungswert fuer einen frischen Bot-Zustand (mit Default-Strategie).
// Der SLOT BOT ist fest Teil der Slot machine: immer owned und aktiv.
function assertFreshBot(bot) {
  assert.equal(bot.owned, true);
  assert.equal(bot.active, true);
  assert.deepEqual(bot.cables, {});
  assert.equal(bot.strategies.length, 1);
  assert.deepEqual(bot.strategies[0], BettingGame.DEFAULT_STRATEGY);
  assert.equal(bot.activeStrategyId, "default");
  assert.deepEqual(bot.streaks, {});
}

test("frischer Zustand hat den SLOT BOT scharf, aber keine Kabel", () => {
  const store = BettingGame.createStore(null);
  assertFreshBot(store.getState().bot);
  assert.equal(store.isBotControlled("rat-ring"), false);
});

test("Kabel brauchen ein gelegtes Kabel zum Scharfschalten", () => {
  const store = BettingGame.createStore(null);
  assert.equal(store.setCableOn("rat-ring", true), false, "ohne Kabel kein Scharfschalten");
  assert.equal(store.setCableLaid("rat-ring", true), true);
  assert.equal(store.setCableOn("rat-ring", true), true);
  assert.equal(store.setCableLaid("unsinn", true), false, "unbekannter Markt");
});

test("isCableLive verlangt gelegtes und scharfes Kabel", () => {
  const store = BettingGame.createStore(null);
  assert.equal(store.isBotControlled("rat-ring"), false, "kein Kabel");

  store.setCableLaid("rat-ring", true);
  store.setCableOn("rat-ring", true);
  assert.equal(store.isBotControlled("rat-ring"), true);
  assert.equal(store.isBotControlled("astro-voc"), false, "anderer Markt ohne Kabel");

  store.setCableOn("rat-ring", false);
  assert.equal(store.isBotControlled("rat-ring"), false, "Kabel entsichert");

  store.setCableOn("rat-ring", true);
  store.setBotActive(false);
  assert.equal(store.isBotControlled("rat-ring"), false, "Bot pausiert");

  store.setBotActive(true);
  store.setCableLaid("rat-ring", false);
  assert.equal(store.isBotControlled("rat-ring"), false, "Kabel gezogen");
  assert.deepEqual(store.getState().bot.cables, {}, "ziehen raeumt das Kabel weg");
});

test("scharfes Kabel sperrt manuelle Einzelwetten, der Bot darf selbst", () => {
  const store = BettingGame.createStore(null);
  armCable(store, "rat-ring");

  const manual = store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 1000 });
  assert.equal(manual.ok, false);
  assert.equal(manual.code, "bot-controlled");
  assert.match(manual.error, /SLOT BOT/);
  assert.equal(store.getState().balance, 1000, "abgelehnte Wette zieht nichts ab");

  const botBet = store.placeBet({ marketId: "rat-ring", selection: "miss", stake: 10, placedAt: 1000, origin: "bot" });
  assert.equal(botBet.ok, true);
  assert.equal(botBet.bet.bot, true);
  assert.equal(store.getState().balance, 990);

  // Andere Maerkte bleiben manuell bespielbar.
  assert.equal(store.placeBet({ marketId: "astro-voc", selection: "voc", stake: 10, placedAt: 1000 }).ok, true);
});

test("scharfes Kabel sperrt Kombi-Wetten mit diesem Markt", () => {
  const store = BettingGame.createStore(null);
  armCable(store, "rat-ring");

  const combo = store.placeComboBet({
    legs: [
      { marketId: "rat-ring", selection: "hit" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(combo.ok, false);
  assert.equal(combo.code, "bot-controlled");

  // Kombi ohne den bot-kontrollierten Markt funktioniert weiter.
  const free = store.placeComboBet({
    legs: [
      { marketId: "astro-voc", selection: "voc" },
      { marketId: "killcoin-side", selection: "left" },
    ],
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(free.ok, true);
});

test("Bot-Wetten tragen das Bot-Flag in offene Liste und History", () => {
  const store = BettingGame.createStore(null);
  armCable(store, "killcoin-side");
  const placed = store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 5, placedAt: 1000, origin: "bot" });
  assert.equal(placed.ok, true);
  assert.equal(store.getState().bets[0].bot, true);

  store.resolveKillCoin(1010, "left", 1);
  const entry = store.getState().history[0];
  assert.equal(entry.bot, true);
  assert.equal(entry.result, "win");
});

test("Bot-Zustand ueberlebt den Reload und Altbestaende bekommen Defaults", () => {
  const storage = createMemoryStorage();
  const first = BettingGame.createStore(storage);
  armCable(first, "astro-voc");
  first.setCableLaid("rat-ring", true); // gelegt, aber nicht scharf

  const second = BettingGame.createStore(storage);
  const bot = second.getState().bot;
  assert.equal(bot.owned, true);
  assert.equal(bot.active, true);
  assert.deepEqual(bot.cables["astro-voc"], { laid: true, on: true });
  assert.deepEqual(bot.cables["rat-ring"], { laid: true, on: false });
  assert.equal(second.isBotControlled("astro-voc"), true);
  assert.equal(second.isBotControlled("rat-ring"), false);

  // Altbestand ohne bot-Feld laedt mit Defaults statt zu crashe.
  const legacy = createMemoryStorage({
    [BettingGame.STORAGE_KEY]: JSON.stringify({
      balance: 500,
      bets: [],
      history: [],
      nextId: 3,
      streak: 2,
      entropyProofs: 1,
    }),
  });
  const legacyStore = BettingGame.createStore(legacy);
  assertFreshBot(legacyStore.getState().bot);
  assert.equal(legacyStore.getState().balance, 500);
});

test("manipulierter Bot-Zustand wird beim Laden bereinigt", () => {
  const storage = createMemoryStorage({
    [BettingGame.STORAGE_KEY]: JSON.stringify({
      balance: 1000,
      bets: [],
      history: [],
      nextId: 1,
      bot: {
        owned: "ja",
        active: true,
        cables: {
          "rat-ring": { laid: true, on: true },
          "gibts-nicht": { laid: true, on: true },
          "astro-voc": { laid: false, on: true },
          mist: "kein objekt",
        },
      },
    }),
  });
  const store = BettingGame.createStore(storage);
  const bot = store.getState().bot;
  assert.equal(bot.owned, true);
  assert.equal(bot.active, true);
  assert.deepEqual(bot.cables["rat-ring"], { laid: true, on: true });
  assert.equal(bot.cables["gibts-nicht"], undefined, "unbekannte Maerkte fliegen raus");
  assert.deepEqual(bot.cables["astro-voc"], { laid: false, on: false }, "aus ist aus, auch wenn on luegt");
  assert.equal(bot.cables.mist, undefined);

  // Besitz und Schalter werden beim Laden erzwungen (Bot ist Teil der Slot machine).
  const orphanStorage = createMemoryStorage({
    [BettingGame.STORAGE_KEY]: JSON.stringify({
      balance: 1000,
      bets: [],
      history: [],
      nextId: 1,
      bot: { owned: false, active: false, cables: { "rat-ring": { laid: true, on: true } } },
    }),
  });
  const orphan = BettingGame.createStore(orphanStorage);
  assert.equal(orphan.getState().bot.owned, true);
  assert.equal(orphan.getState().bot.active, true);
  assert.equal(orphan.isBotControlled("rat-ring"), true);
});

test("isCableLive und sanitizeBot sind als reine Helfer exportiert", () => {
  assert.equal(BettingGame.isCableLive(null, "rat-ring"), false);
  assert.equal(BettingGame.isCableLive({ owned: true, active: true, cables: { "rat-ring": { laid: true, on: true } } }, "rat-ring"), true);
  assert.equal(BettingGame.isCableLive({ owned: true, active: true, cables: {} }, "rat-ring"), false);
  assertFreshBot(BettingGame.sanitizeBot(null));
});

// ---------------------------------------------------------------- Strategien

test("Default-Strategie existiert und getActiveStrategy faellt darauf zurueck", () => {
  const store = BettingGame.createStore(null);
  const bot = store.getState().bot;
  assert.equal(bot.strategies.length, 1);
  assert.equal(bot.strategies[0].id, "default");
  assert.equal(bot.strategies[0].name, "Zufalls-Zockel");
  assert.equal(BettingGame.getActiveStrategy(bot).id, "default");
  assert.equal(BettingGame.getActiveStrategy(null).id, "default");
  assert.equal(BettingGame.getActiveStrategy({ strategies: [], activeStrategyId: "weg" }).id, "default");
});

test("saveStrategy legt an, aktualisiert und validiert", () => {
  const store = BettingGame.createStore(null);
  assert.equal(store.saveStrategy({ name: "" }).ok, false, "Name Pflicht");
  assert.equal(store.saveStrategy({}).ok, false);

  const created = store.saveStrategy({
    name: "Favoritenjäger",
    stakeMode: "fixed",
    stakeValue: 20,
    pickMode: "favorite",
    intervalSeconds: 3,
    markets: ["killcoin-side", "gibts-nicht"],
  });
  assert.equal(created.ok, true);
  assert.equal(created.strategy.name, "Favoritenjäger");
  assert.equal(created.strategy.stakeMode, "fixed");
  assert.deepEqual(created.strategy.markets, ["killcoin-side"], "unbekannte Maerkte fliegen raus");
  assert.equal(store.getState().bot.strategies.length, 2);

  // Update ueber id
  const updated = store.saveStrategy({ id: created.strategy.id, name: "Favoritenjäger 2", stakeMode: "percent", stakeValue: 5 });
  assert.equal(updated.ok, true);
  assert.equal(updated.strategy.name, "Favoritenjäger 2");
  assert.equal(updated.strategy.stakeMode, "percent");
  assert.equal(store.getState().bot.strategies.length, 2, "kein Duplikat");

  // Ungueltige Werte werden bereinigt
  const wild = store.saveStrategy({ name: "Wild", stakeMode: "quatsch", intervalSeconds: 999999, stakeValue: -5 });
  assert.equal(wild.strategy.stakeMode, "random", "unbekannter Modus -> Default");
  assert.equal(wild.strategy.intervalSeconds, 3600, "Intervall geclampt");
  assert.equal(wild.strategy.stakeValue, 1, "Negativwert geclampt");
});

test("deleteStrategy und setActiveStrategy", () => {
  const store = BettingGame.createStore(null);
  const created = store.saveStrategy({ name: "Zweitstrategie" });
  assert.equal(store.setActiveStrategy(created.strategy.id), true);
  assert.equal(store.getState().bot.activeStrategyId, created.strategy.id);
  assert.equal(store.setActiveStrategy("gibts-nicht"), false);

  assert.equal(store.deleteStrategy("default").ok, false, "Default bleibt");
  assert.equal(store.deleteStrategy(created.strategy.id).ok, true);
  assert.equal(store.getState().bot.activeStrategyId, "default", "aktiver Loesch fallback auf Default");
  assert.equal(store.getState().bot.strategies.length, 1);
  assert.equal(store.deleteStrategy(created.strategy.id).ok, false, "schon weg");
});

test("Strategien ueberleben den Reload, Altbestaende bekommen die Default-Strategie", () => {
  const storage = createMemoryStorage();
  const first = BettingGame.createStore(storage);
  const created = first.saveStrategy({ name: "Percent-Strategie", stakeMode: "percent", stakeValue: 10 });
  first.setActiveStrategy(created.strategy.id);

  const second = BettingGame.createStore(storage);
  const bot = second.getState().bot;
  assert.equal(bot.strategies.length, 2);
  assert.equal(bot.activeStrategyId, created.strategy.id);
  assert.equal(BettingGame.getActiveStrategy(bot).name, "Percent-Strategie");

  // Altbestand ohne Strategien-Feld
  const legacy = createMemoryStorage({
    [BettingGame.STORAGE_KEY]: JSON.stringify({
      balance: 500, bets: [], history: [], nextId: 1,
      bot: { owned: true, active: true, cables: { "rat-ring": { laid: true, on: true } } },
    }),
  });
  const legacyBot = BettingGame.createStore(legacy).getState().bot;
  assert.equal(legacyBot.strategies.length, 1);
  assert.equal(legacyBot.strategies[0].id, "default");
  assert.equal(legacyBot.activeStrategyId, "default");
});

// ------------------------------------------------------------ Stake & Pick

test("botStakeFor: fixed, random, percent, martingale und Pleite", () => {
  const bot = { streaks: {} };
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "fixed", stakeValue: 42 }, "rat-ring", 1000), 42);
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "fixed", stakeValue: 42 }, "rat-ring", 30), 30, "Cap am Kontostand");
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "random", stakeMin: 5, stakeMax: 25 }, "rat-ring", 1000, () => 0), 5);
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "random", stakeMin: 5, stakeMax: 25 }, "rat-ring", 1000, () => 0.99999), 25);
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "percent", stakeValue: 10 }, "rat-ring", 500), 50);
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "martingale", stakeValue: 5 }, "rat-ring", 1000), 5, "Streak 0");
  bot.streaks["rat-ring"] = 3;
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "martingale", stakeValue: 5 }, "rat-ring", 1000), 40, "5 * 2^3");
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "martingale", stakeValue: 5 }, "rat-ring", 30), 30, "Cap am Kontostand");
  assert.equal(BettingGame.botStakeFor(bot, { stakeMode: "fixed", stakeValue: 10 }, "rat-ring", 0), 0, "Pleite");
});

test("botPickFor: random, favorite, underdog", () => {
  const market = BettingGame.findMarket("shakespeare-word-time");
  assert.equal(BettingGame.botPickFor(market, { pickMode: "favorite" }).value, "lt05", "niedrigste Quote 3.0");
  assert.equal(BettingGame.botPickFor(market, { pickMode: "underdog" }).value, "gt3", "hoechste Quote 8.3");
  assert.equal(BettingGame.botPickFor(market, { pickMode: "random" }, () => 0).value, "lt05");
  assert.equal(BettingGame.botPickFor(market, { pickMode: "random" }, () => 0.99999).value, "gt3");
});

test("Martingale-Streaks: Verlust erhoeht, Gewinn setzt zurueck, History traegt strategyId", () => {
  const store = BettingGame.createStore(null);
  armCable(store, "killcoin-side");
  const bot = store.getState().bot;

  const placed = store.placeBet({
    marketId: "killcoin-side", selection: "left", stake: 5, placedAt: 1000, origin: "bot", strategyId: "default",
  });
  assert.equal(placed.ok, true);
  assert.equal(placed.bet.strategyId, "default");

  store.resolveKillCoin(1030, "right", 1); // Verlust
  assert.equal(store.getState().bot.streaks["killcoin-side"], 1);
  assert.equal(BettingGame.botStakeFor(store.getState().bot, { stakeMode: "martingale", stakeValue: 5 }, "killcoin-side", 1000), 10);

  const historyEntry = store.getState().history[0];
  assert.equal(historyEntry.bot, true);
  assert.equal(historyEntry.strategyId, "default");
  assert.equal(historyEntry.result, "loss");

  store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 10, placedAt: 1100, origin: "bot", strategyId: "default" });
  store.resolveKillCoin(1130, "left", 2); // Gewinn
  assert.equal(store.getState().bot.streaks["killcoin-side"], undefined, "Gewinn setzt Streak zurueck");

  // Manuelle Wette traegt keine Strategie
  store.setCableOn("killcoin-side", false);
  store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 5, placedAt: 1200 });
  store.resolveKillCoin(1230, "left", 3);
  assert.equal(store.getState().history[0].strategyId, null);
});

// ------------------------------------------------------------------ Reports

function settleBotBet(store, { marketId, selection, stake, placedAt, resolvedAt, result, strategyId = "default" }) {
  const placed = store.placeBet({ marketId, selection, stake, placedAt, origin: "bot", strategyId });
  assert.equal(placed.ok, true);
  if (marketId === "killcoin-side") {
    store.resolveKillCoin(resolvedAt, result === "win" ? selection : (selection === "left" ? "right" : "left"), 1);
  }
}

test("buildReport: Strategie-Dimension trennt Bot-Strategien und Manuell", () => {
  const store = BettingGame.createStore(null);
  const custom = store.saveStrategy({ name: "Meine Strategie" });
  // Bot-Wette auf Default-Strategie: Gewinn 5 * 2 (killcoin Quote 2)
  settleBotBet(store, { marketId: "killcoin-side", selection: "left", stake: 5, placedAt: 1000, resolvedAt: 1030, result: "win" });
  // Bot-Wette auf eigener Strategie: Verlust
  settleBotBet(store, { marketId: "killcoin-side", selection: "left", stake: 10, placedAt: 2000, resolvedAt: 2030, result: "loss", strategyId: custom.strategy.id });
  // Manuelle Wette: Verlust (Kabel dafuer kurz entsichern)
  store.setCableOn("killcoin-side", false);
  store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 7, placedAt: 3000 });
  store.resolveKillCoin(3030, "right", 2);

  const rows = BettingGame.buildReport(store.getState(), "strategy");
  assert.equal(rows.length, 3);
  const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
  assert.equal(byKey.default.label, "Zufalls-Zockel");
  assert.equal(byKey.default.wins, 1);
  assert.equal(byKey.default.net, 10 - 5, "Gewinn 10 ausbezahlt, 5 einsetzen");
  assert.equal(byKey[custom.strategy.id].label, "Meine Strategie");
  assert.equal(byKey[custom.strategy.id].losses, 1);
  assert.equal(byKey[custom.strategy.id].net, -10);
  assert.equal(byKey.manual.label, "Manuell");
  assert.equal(byKey.manual.net, -7);
  // Kategorien-Aufschluesselung pro Strategie-Zeile
  assert.equal(byKey.default.categories[0].name, "Nagelbrett");
  // Sortierung: netto absteigend
  assert.equal(rows[0].key, "default");
});

test("buildReport: Kategoriendimension gruppiert nach Modus", () => {
  const store = BettingGame.createStore(null);
  settleBotBet(store, { marketId: "killcoin-side", selection: "left", stake: 5, placedAt: 1000, resolvedAt: 1030, result: "win" });
  // Zweite Kategorie: Rat-Aim-Verlust (drei Fehlschuesse -> hit verliert).
  const placed = store.placeBet({ marketId: "rat-ring", selection: "hit", stake: 10, placedAt: 2000, origin: "bot", strategyId: "default" });
  assert.equal(placed.ok, true);
  store.resolveRatRing(2010, "miss");
  store.resolveRatRing(2011, "miss");
  store.resolveRatRing(2012, "miss");
  const rows = BettingGame.buildReport(store.getState(), "category");
  assert.equal(rows.length, 2);
  const byLabel = Object.fromEntries(rows.map((row) => [row.label, row]));
  assert.equal(byLabel.Nagelbrett.bets, 1);
  assert.equal(byLabel["Rat-Aim"].bets, 1);
  assert.equal(byLabel["Rat-Aim"].net, -10);
});

test("buildReport: Zeitdimensionen Tag/Woche/Monat/Jahr", () => {
  const store = BettingGame.createStore(null);
  // Lokale Zeitkonstruktion, damit der Test zeitzonenunabhaengig bleibt:
  // Mo 21.12.2026 und Mi 23.12.2026 (gleiche ISO-Woche), Mo 28.12.2026 (naechste Woche).
  const monday = new Date(2026, 11, 21, 10, 0, 0).getTime() / 1000;
  const wednesday = new Date(2026, 11, 23, 10, 0, 0).getTime() / 1000;
  const nextMonday = new Date(2026, 11, 28, 10, 0, 0).getTime() / 1000;
  settleBotBet(store, { marketId: "killcoin-side", selection: "left", stake: 5, placedAt: monday - 30, resolvedAt: monday, result: "win" });
  settleBotBet(store, { marketId: "killcoin-side", selection: "left", stake: 5, placedAt: wednesday - 30, resolvedAt: wednesday, result: "loss" });
  settleBotBet(store, { marketId: "killcoin-side", selection: "left", stake: 5, placedAt: nextMonday - 30, resolvedAt: nextMonday, result: "win" });

  const days = BettingGame.buildReport(store.getState(), "day");
  assert.equal(days.length, 3, "drei verschiedene Tage");
  assert.equal(days[0].key > days[1].key, true, "neueste zuerst");

  const weeks = BettingGame.buildReport(store.getState(), "week");
  assert.equal(weeks.length, 2, "zwei ISO-Wochen");
  const weekTotals = Object.fromEntries(weeks.map((row) => [row.key, row.bets]));
  assert.deepEqual(Object.values(weekTotals).sort(), [1, 2], "eine Woche mit 2, eine mit 1 Wette");

  const months = BettingGame.buildReport(store.getState(), "month");
  assert.equal(months.length, 1);
  assert.equal(months[0].bets, 3);
  assert.equal(months[0].net, 5, "2 Gewinne a +5, 1 Verlust -5");

  const years = BettingGame.buildReport(store.getState(), "year");
  assert.equal(years.length, 1);
  assert.equal(years[0].key, "2026");
  assert.equal(years[0].wins, 2);
  assert.equal(years[0].losses, 1);
  assert.equal(years[0].winRate, 2 / 3);

  // Unbekannte Dimension faellt auf Strategie zurueck
  assert.equal(BettingGame.buildReport(store.getState(), "quatsch")[0].key !== undefined, true);
});

// ------------------------------------------------------------------- Kombi

test("Kombi-Strategie: Defaults, Validierung und Sanitize", () => {
  assert.equal(BettingGame.DEFAULT_STRATEGY.comboMode, "off", "Default zockt keine Kombi");
  assert.equal(BettingGame.DEFAULT_STRATEGY.comboLegs, 2);
  const only = BettingGame.sanitizeStrategy({ name: "Kombi-Fan", comboMode: "only", comboLegs: 9 });
  assert.equal(only.comboMode, "only");
  assert.equal(only.comboLegs, 4, "Schenkel auf Maximum geclampt");
  const wild = BettingGame.sanitizeStrategy({ name: "X", comboMode: "quatsch", comboLegs: 1 });
  assert.equal(wild.comboMode, "off", "unbekannter Modus -> Default");
  assert.equal(wild.comboLegs, 2, "unter Minimum -> Minimum");
  const alt = BettingGame.sanitizeStrategy({ name: "Alt", stakeMode: "fixed" });
  assert.equal(alt.comboMode, "off", "Alt-Strategie ohne Kombi-Felder");
  assert.equal(alt.comboLegs, 2);
});

test("Bot-Kombi: origin bot darf auf scharfen Kabeln, traegt Flag + strategyId", () => {
  const store = BettingGame.createStore(null);
  armCable(store, "killcoin-side");
  assert.equal(store.setCableLaid("astro-voc", true), true);
  assert.equal(store.setCableOn("astro-voc", true), true);

  // Manuell bleibt gesperrt (Bestandsschutz)
  const manual = store.placeComboBet({
    legs: [
      { marketId: "killcoin-side", selection: "left" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(manual.ok, false);
  assert.equal(manual.code, "bot-controlled");

  // Der Bot selbst darf
  const botCombo = store.placeComboBet({
    legs: [
      { marketId: "killcoin-side", selection: "left" },
      { marketId: "astro-voc", selection: "voc" },
    ],
    stake: 10,
    placedAt: 1000,
    origin: "bot",
    strategyId: "default",
  });
  assert.equal(botCombo.ok, true);
  assert.equal(botCombo.bet.kind, "combo");
  assert.equal(botCombo.bet.bot, true);
  assert.equal(botCombo.bet.strategyId, "default");
});

test("Bot-Kombi: Abrechnung, Martingale-Streak und Report", () => {
  const store = BettingGame.createStore(null);
  armCable(store, "killcoin-side");
  store.setCableLaid("rat-ring", true);
  store.setCableOn("rat-ring", true);

  const placed = store.placeComboBet({
    legs: [
      { marketId: "killcoin-side", selection: "left" },
      { marketId: "rat-ring", selection: "hit" },
    ],
    stake: 10,
    placedAt: 1000,
    origin: "bot",
    strategyId: "default",
  });
  assert.equal(placed.ok, true);

  // Erster Schenkel gewinnt, zweiter verliert -> die Kombi verliert.
  store.resolveKillCoin(1030, "left", 1);
  assert.equal(store.getState().bets.length, 1, "Kombi noch offen");
  store.resolveRatRing(1040, "miss"); // Fehlschuss 1/3
  store.resolveRatRing(1041, "miss"); // Fehlschuss 2/3
  store.resolveRatRing(1042, "miss"); // dritter Fehlschuss -> hit verliert, Kombi verloren
  assert.equal(store.getState().bets.length, 0);
  const entry = store.getState().history[0];
  assert.equal(entry.kind, "combo");
  assert.equal(entry.bot, true);
  assert.equal(entry.strategyId, "default");
  assert.equal(entry.result, "loss");
  assert.equal(store.getState().bot.streaks.combo, 1, "Kombi-Verlust zaehlt fuer Martingale");
  assert.equal(
    BettingGame.botStakeFor(store.getState().bot, { stakeMode: "martingale", stakeValue: 5 }, "combo", 1000),
    10,
    "Martingale verdoppelt auch bei Kombi",
  );

  // Report: eigene Kategorie "Kombi" und Zuordnung zur Strategie
  const kombiRow = BettingGame.buildReport(store.getState(), "category").find((row) => row.label === "Kombi");
  assert.ok(kombiRow, "Kombi-Kategorie vorhanden");
  assert.equal(kombiRow.losses, 1);
  assert.equal(kombiRow.net, -10);
  const defaultRow = BettingGame.buildReport(store.getState(), "strategy").find((row) => row.key === "default");
  assert.equal(defaultRow.bets, 1);
  assert.equal(defaultRow.net, -10);

  // Gewinn setzt den Kombi-Streak zurueck
  const win = store.placeComboBet({
    legs: [
      { marketId: "killcoin-side", selection: "left" },
      { marketId: "rat-ring", selection: "hit" },
    ],
    stake: 10,
    placedAt: 2000,
    origin: "bot",
    strategyId: "default",
  });
  assert.equal(win.ok, true);
  store.resolveKillCoin(2030, "left", 2);
  store.resolveRatRing(2040, "7"); // Ring-Treffer -> hit gewinnt, Kombi gewonnen
  assert.equal(store.getState().history[0].result, "win");
  assert.equal(store.getState().bot.streaks.combo, undefined, "Kombi-Gewinn setzt Streak zurueck");
});
