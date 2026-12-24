(function attachBettingGame(root, factory) {
  // Wettmarkt-Module: jeder Markt lebt in eigener Datei unter
  // betting-markets/ (Definition + Auflösungslogik + Konstanten).
  // Im Browser registrieren sich die Module selbst in
  // root.BettingMarketModules (Script-Reihenfolge vor betting.js),
  // in Node werden sie hier per require geladen.
  const marketModules = typeof module === "object" && module.exports
    ? [
        require("./betting-markets/battle-leader.js"),
        require("./betting-markets/traffic-first.js"),
        require("./betting-markets/rat-ring.js"),
        require("./betting-markets/astro-voc.js"),
        require("./betting-markets/race-winner.js"),
        require("./betting-markets/shakespeare-word-time.js"),
        require("./betting-markets/killcoin-side.js"),
        require("./betting-markets/cruiser-dump-amount.js"),
        require("./betting-markets/cruiser-car-loss.js"),
      ]
    : (root.BettingMarketModules || []);
  const api = factory(marketModules);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.BettingGame = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBettingGameModule(marketModules) {
  "use strict";

  const STORAGE_KEY = "primetime.betting.v1";
  const START_BALANCE = 1000;
  // Offene Wetten werden nach dieser Zeit genullt (Einsatz erstattet,
  // kein Gewinn, kein Verlust).
  const BET_ABORT_SECONDS = 60;
  const HISTORY_LIMIT = 2000; // genug Verlauf fuer Tages-/Wochen-/Monatsreports

  // Ketteneffekte: Mehrere gleichzeitig offene Wetten erhoehen den Gewinn
  // erheblich. Die Kette wird beim Platzieren fest auf der Wette gespeichert.
  const CHAIN_MAX = 6;
  const CHAIN_LINEAR = 0.15;
  const CHAIN_QUADRATIC = 0.05;
  const CROSSOVER_CATEGORIES = 3;
  const CROSSOVER_BONUS = 1.25;
  const STREAK_STEP = 0.1;
  const STREAK_MAX = 5;

  // Ketten-Multiplikator: 1 offen -> x1, 2 -> x1.20, 3 -> x1.50,
  // 4 -> x1.90, 5 -> x2.40, 6 -> x3.00 (quadratisch, gedeckelt).
  function chainMultiplier(chain) {
    const steps = Math.min(Math.max(Math.round(Number(chain) || 1), 1), CHAIN_MAX) - 1;
    return 1 + CHAIN_LINEAR * steps + CHAIN_QUADRATIC * steps * steps;
  }

  // Gewinnserien-Multiplikator: jeder Gewinn in Folge +10 %, max. +50 %.
  function streakMultiplier(streak) {
    const wins = Math.min(Math.max(Math.round(Number(streak) || 0), 0), STREAK_MAX);
    return 1 + STREAK_STEP * wins;
  }

  // Quoten sind fest hinterlegt; der Gewinn ist round(Einsatz * Quote).
  // Live-Quoten koennen beim Platzieren uebergeben werden (odds-Override).
  const ODDS_MIN = 1.05;
  const ODDS_MAX = 25;

  // Kombinationswetten: 2-4 Schenkel aus verschiedenen Maerkten, Quote ist
  // das Produkt der Einzelquoten. Kombi-Wetten laufen ausserhalb des
  // Ketten-Systems (chain 1, kein Crossover) und werden alles-oder-nichts
  // abgerechnet: Ein verlorener Schenkel verliert die ganze Kombi, ein
  // nicht wertbarer Schenkel (Refund) erstattet den gesamten Einsatz.
  const COMBO_MIN_LEGS = 2;
  const COMBO_MAX_LEGS = 4;
  const COMBO_ODDS_MAX = 250;

  // SLOT BOT: fest in die Slot machine integrierter Wett-Bot (kein Kauf
  // mehr). Er wettet automatisch auf allen Märkten, zu denen die Spiel-
  // Auswahl ein Kabel gelegt UND scharf geschaltet hat. Auf solchen
  // Märkten sind manuelle Wetten (Einzel und Kombi) gesperrt. Wie er
  // wettet, bestimmt die aktive Strategie — modierbar, speicherbar,
  // mit Gewinn/Verlust-Reports.
  const BOT_NAME = "SLOT BOT";

  // Strategie-Modell: Einsatz- und Auswahlverhalten des Bots.
  // stakeMode: "random" (stakeMin..stakeMax), "fixed" (stakeValue),
  // "percent" (stakeValue % vom Kontostand), "martingale" (stakeValue als
  // Basis, verdoppelt sich pro Verlustserie am Markt).
  // pickMode: "random", "favorite" (niedrigste Quote), "underdog" (höchste Quote).
  const STAKE_MODES = Object.freeze(["random", "fixed", "percent", "martingale"]);
  const PICK_MODES = Object.freeze(["random", "favorite", "underdog"]);
  // comboMode: "off" (nur Einzelwetten), "mix" (gelegentlich Kombi statt Einzel),
  // "only" (ausschliesslich Kombi-Wetten). comboLegs: 2-4 Schenkel.
  const COMBO_MODES = Object.freeze(["off", "mix", "only"]);
  const DEFAULT_STRATEGY = Object.freeze({
    id: "default",
    name: "Zufalls-Zockel",
    stakeMode: "random",
    stakeValue: 10,
    stakeMin: 5,
    stakeMax: 25,
    pickMode: "random",
    intervalSeconds: 6,
    markets: "all",
    comboMode: "off",
    comboLegs: 2,
  });

  function clampInt(value, min, max, fallback) {
    const numeric = Math.round(Number(value));
    if (!Number.isFinite(numeric)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, numeric));
  }

  // Robust gegen Altbestände und manipulierte Speicherinhalte.
  function sanitizeStrategy(raw, id, fallback = DEFAULT_STRATEGY) {
    const source = raw && typeof raw === "object" ? raw : {};
    const name = typeof source.name === "string" ? source.name.trim().slice(0, 40) : "";
    const markets = source.markets === "all"
      ? "all"
      : Array.isArray(source.markets)
        ? source.markets.filter((marketId) => findMarket(marketId))
        : fallback.markets;
    return {
      id: typeof id === "string" && id ? id : (typeof source.id === "string" && source.id ? source.id : fallback.id),
      name: name || fallback.name,
      stakeMode: STAKE_MODES.includes(source.stakeMode) ? source.stakeMode : fallback.stakeMode,
      stakeValue: clampInt(source.stakeValue, 1, 100000, fallback.stakeValue),
      stakeMin: clampInt(source.stakeMin, 1, 100000, fallback.stakeMin),
      stakeMax: clampInt(source.stakeMax, 1, 100000, fallback.stakeMax),
      pickMode: PICK_MODES.includes(source.pickMode) ? source.pickMode : fallback.pickMode,
      intervalSeconds: clampInt(source.intervalSeconds, 1, 3600, fallback.intervalSeconds),
      markets: markets === "all" || markets.length > 0 ? markets : fallback.markets,
      comboMode: COMBO_MODES.includes(source.comboMode) ? source.comboMode : fallback.comboMode,
      comboLegs: clampInt(source.comboLegs, COMBO_MIN_LEGS, COMBO_MAX_LEGS, fallback.comboLegs),
    };
  }

  function freshBot() {
    // Der Bot ist seit dem SLOT-BOT-Umbau fest Teil der Slot machine:
    // immer vorhanden und scharf — kein Kauf, kein Hauptschalter im UI.
    return {
      owned: true,
      active: true,
      cables: {},
      strategies: [{ ...DEFAULT_STRATEGY }],
      activeStrategyId: DEFAULT_STRATEGY.id,
      streaks: {},
      strategyCounter: 1,
    };
  }

  // Robust gegen Altbestände und manipulierte Speicherinhalte.
  function sanitizeBot(raw) {
    const bot = freshBot();
    if (!raw || typeof raw !== "object") {
      return bot;
    }
    // Besitz und Schalter werden erzwungen — alte Speicherstände mit
    // owned=false werden beim Laden aktiviert.
    bot.owned = true;
    bot.active = true;
    if (raw.cables && typeof raw.cables === "object") {
      for (const [marketId, cable] of Object.entries(raw.cables)) {
        if (!findMarket(marketId) || !cable || typeof cable !== "object") {
          continue;
        }
        const laid = Boolean(cable.laid);
        bot.cables[marketId] = { laid, on: laid && Boolean(cable.on) };
      }
    }
    // Strategien: Altbestände ohne Strategien bekommen die Default-Strategie.
    if (Array.isArray(raw.strategies)) {
      bot.strategies = raw.strategies.map((entry, index) => sanitizeStrategy(
        entry,
        entry && typeof entry.id === "string" ? entry.id : `import-${index}`,
      ));
    }
    // Die Default-Strategie muss immer existieren, IDs eindeutig bleiben.
    if (!bot.strategies.some((strategy) => strategy.id === DEFAULT_STRATEGY.id)) {
      bot.strategies.unshift({ ...DEFAULT_STRATEGY });
    }
    const seenIds = new Set();
    bot.strategies = bot.strategies.filter((strategy) => {
      if (seenIds.has(strategy.id)) {
        return false;
      }
      seenIds.add(strategy.id);
      return true;
    });
    bot.activeStrategyId = bot.strategies.some((strategy) => strategy.id === raw.activeStrategyId)
      ? raw.activeStrategyId
      : DEFAULT_STRATEGY.id;
    if (raw.streaks && typeof raw.streaks === "object") {
      for (const [marketId, value] of Object.entries(raw.streaks)) {
        if (findMarket(marketId) && Number.isFinite(value) && value > 0) {
          bot.streaks[marketId] = Math.min(Math.floor(value), 10);
        }
      }
    }
    bot.strategyCounter = Number.isInteger(raw.strategyCounter) && raw.strategyCounter > 0
      ? raw.strategyCounter
      : bot.strategies.length;
    return bot;
  }

  function findStrategy(bot, strategyId) {
    if (!bot || !Array.isArray(bot.strategies)) {
      return null;
    }
    return bot.strategies.find((strategy) => strategy.id === strategyId) || null;
  }

  // Aktive Strategie des Bots (Fallback: Default).
  function getActiveStrategy(bot) {
    return findStrategy(bot, bot && bot.activeStrategyId) || { ...DEFAULT_STRATEGY };
  }

  // Einsatz nach Strategie. Martingale verdoppelt pro Verlustserie am Markt
  // (Streak steht in bot.streaks, wird beim Abrechnen gepflegt).
  function botStakeFor(bot, strategy, marketId, balance, random = Math.random) {
    const strat = strategy || getActiveStrategy(bot);
    const cap = Math.max(0, Math.floor(Number(balance) || 0));
    if (cap < 1) {
      return 0;
    }
    let stake;
    switch (strat.stakeMode) {
      case "fixed":
        stake = strat.stakeValue;
        break;
      case "percent":
        stake = Math.round(cap * (strat.stakeValue / 100));
        break;
      case "martingale": {
        const streak = Math.min(((bot && bot.streaks && bot.streaks[marketId]) || 0), 10);
        stake = strat.stakeValue * (2 ** streak);
        break;
      }
      case "random":
      default: {
        const min = Math.min(strat.stakeMin, strat.stakeMax);
        const max = Math.max(strat.stakeMin, strat.stakeMax);
        stake = min + Math.floor(random() * (max - min + 1));
        break;
      }
    }
    return Math.max(1, Math.min(cap, Math.round(stake)));
  }

  // Auswahl nach Strategie: Zufall, Quote-Favorit oder Außenseiter.
  function botPickFor(market, strategy, random = Math.random) {
    const strat = strategy || DEFAULT_STRATEGY;
    const options = market.options;
    if (strat.pickMode === "favorite") {
      return options.reduce((best, option) => (option.odds < best.odds ? option : best), options[0]);
    }
    if (strat.pickMode === "underdog") {
      return options.reduce((best, option) => (option.odds > best.odds ? option : best), options[0]);
    }
    return options[Math.floor(random() * options.length)];
  }

  // ------------------------------------------------ Gewinn/Verlust-Reports

  const REPORT_DIMENSIONS = Object.freeze(["strategy", "category", "day", "week", "month", "year"]);

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function dayKey(timestamp) {
    const date = new Date(timestamp * 1000);
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  // ISO-Woche (Montag bis Sonntag) als Schluessel "JJJJ-Www".
  function weekKey(timestamp) {
    const date = new Date(timestamp * 1000);
    const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const dayNr = (target.getDay() + 6) % 7; // Montag = 0
    target.setDate(target.getDate() - dayNr + 3); // Donnerstag dieser Woche
    const firstThursday = new Date(target.getFullYear(), 0, 4);
    const firstDayNr = (firstThursday.getDay() + 6) % 7;
    firstThursday.setDate(firstThursday.getDate() - firstDayNr + 3);
    const week = 1 + Math.round((target - firstThursday) / (7 * 86400000));
    return `${target.getFullYear()}-W${pad2(week)}`;
  }

  function monthKey(timestamp) {
    const date = new Date(timestamp * 1000);
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
  }

  function yearKey(timestamp) {
    return String(new Date(timestamp * 1000).getFullYear());
  }

  // Gewinn/Verlust-Report ueber die History. dimension:
  // "strategy" (pro Strategie, Manuell als eigene Zeile), "category" (pro Modus),
  // "day"/"week"/"month"/"year" (Zeitbucket, neueste zuerst).
  // Jede Zeile enthaelt zusaetzlich die Aufschluesselung nach Kategorien.
  function buildReport(state, dimension = "strategy") {
    const dim = REPORT_DIMENSIONS.includes(dimension) ? dimension : "strategy";
    const rows = new Map();
    const ensure = (key, label) => {
      if (!rows.has(key)) {
        rows.set(key, {
          key, label, bets: 0, wins: 0, losses: 0, refunds: 0, voids: 0, staked: 0, returned: 0, categories: new Map(),
        });
      }
      return rows.get(key);
    };
    const bump = (bucket) => {
      bucket.bets += 1;
      return bucket;
    };
    const history = state && Array.isArray(state.history) ? state.history : [];
    for (const entry of history) {
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const market = findMarket(entry.market);
      const category = entry.kind === "combo"
        ? "Kombi"
        : (market ? market.category : (entry.market || "Unbekannt"));
      const settledAt = Number.isFinite(entry.settledAt) ? entry.settledAt : entry.placedAt;
      let key;
      let label;
      if (dim === "strategy") {
        if (entry.bot) {
          const strategy = findStrategy(state.bot, entry.strategyId);
          key = strategy ? strategy.id : "unknown";
          label = strategy ? strategy.name : "Gelöschte Strategie";
        } else {
          key = "manual";
          label = "Manuell";
        }
      } else if (dim === "category") {
        key = category;
        label = category;
      } else if (dim === "day") {
        key = dayKey(settledAt);
        label = key;
      } else if (dim === "week") {
        key = weekKey(settledAt);
        label = key;
      } else if (dim === "month") {
        key = monthKey(settledAt);
        label = key;
      } else {
        key = yearKey(settledAt);
        label = key;
      }
      const row = ensure(key, label);
      const cat = row.categories.get(category) || { bets: 0, wins: 0, losses: 0, refunds: 0, voids: 0, staked: 0, returned: 0 };
      row.categories.set(category, cat);
      for (const bucket of [row, cat]) {
        bump(bucket);
        if (entry.result === "win") {
          bucket.wins += 1;
        } else if (entry.result === "loss") {
          bucket.losses += 1;
        } else if (entry.result === "void") {
          bucket.voids += 1;
        } else {
          bucket.refunds += 1;
        }
        bucket.staked += Number(entry.stake) || 0;
        bucket.returned += Number(entry.payout) || 0;
      }
    }
    const finalize = (bucket) => ({
      bets: bucket.bets,
      wins: bucket.wins,
      losses: bucket.losses,
      refunds: bucket.refunds,
      voids: bucket.voids,
      staked: bucket.staked,
      returned: bucket.returned,
      net: bucket.returned - bucket.staked,
      winRate: bucket.wins + bucket.losses > 0 ? bucket.wins / (bucket.wins + bucket.losses) : null,
    });
    const list = [...rows.values()].map((row) => ({
      key: row.key,
      label: row.label,
      ...finalize(row),
      categories: [...row.categories.entries()].map(([name, cat]) => ({ name, ...finalize(cat) })),
    }));
    if (dim === "day" || dim === "week" || dim === "month" || dim === "year") {
      list.sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
    } else {
      list.sort((a, b) => b.net - a.net || (a.label < b.label ? -1 : 1));
    }
    return list;
  }

  // Kabel live = Bot besitzt + Hauptschalter an + Kabel gelegt + scharf.
  function isCableLive(bot, marketId) {
    if (!bot || !bot.owned || !bot.active) {
      return false;
    }
    const cable = bot.cables ? bot.cables[marketId] : null;
    return Boolean(cable && cable.laid && cable.on);
  }

  function clampOdds(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return ODDS_MIN;
    }
    return Math.min(ODDS_MAX, Math.max(ODDS_MIN, Math.round(numeric * 100) / 100));
  }
  // Wettangebot: genau ein Markt pro Kategorie, jeder mit mehreren
  // Auswahlmöglichkeiten. Pro Kategorie läuft immer nur eine Wette
  // (Einzelwette oder Kombi-Schenkel), bis sie abgerechnet ist.
  // Wettangebot: die Markt-Definitionen kommen aus den eigenstaendigen
  // Modulen unter betting-markets/ (ein Markt pro Datei: Definition,
  // Aufloesungslogik, Konstanten, View-Hooks). Der Kern hier kennt nur
  // noch die Registry und die generische Abrechnungs-Mechanik.
  const marketRegistry = new Map();
  for (const marketModule of marketModules || []) {
    const definition = marketModule && marketModule.definition;
    if (!definition || typeof definition.id !== "string") {
      continue;
    }
    if (marketRegistry.has(definition.id)) {
      throw new Error(`Doppelter Wettmarkt: ${definition.id}`);
    }
    marketRegistry.set(definition.id, marketModule);
  }
  const MARKETS = Object.freeze([...marketRegistry.values()].map((marketModule) => marketModule.definition));

  // Zugriff auf ein Markt-Modul (fuer View-Hooks wie optionLabel/meta).
  function getMarketModule(marketId) {
    return marketRegistry.get(marketId) || null;
  }

  // Markt-eigene Konstanten kommen aus den Modulen (Re-Exports unten).
  function marketConstants(marketId) {
    const marketModule = marketRegistry.get(marketId);
    return (marketModule && marketModule.constants) || {};
  }


  function findMarket(marketId) {
    return MARKETS.find((market) => market.id === marketId) || null;
  }

  function findOption(market, selection) {
    return market.options.find((option) => option.value === selection) || null;
  }

  function freshState() {
    return {
      balance: START_BALANCE,
      bets: [],
      history: [],
      nextId: 1,
      version: 0,
      streak: 0,
      entropyProofs: 0,
      bot: freshBot(),
    };
  }

  function isValidState(value) {
    return Boolean(value)
      && typeof value === "object"
      && Number.isFinite(value.balance)
      && value.balance >= 0
      && Array.isArray(value.bets)
      && Array.isArray(value.history)
      && Number.isInteger(value.nextId)
      && value.nextId > 0;
  }

  function createStore(storage) {
    const backend = storage
      && typeof storage.getItem === "function"
      && typeof storage.setItem === "function"
      ? storage
      : null;
    let state = freshState();

    function persist() {
      if (!backend) {
        return;
      }
      try {
        backend.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (error) {
        // Speicher voll oder blockiert: das Spiel laeuft im Arbeitsspeicher weiter.
      }
    }

    function load() {
      if (!backend) {
        return;
      }
      try {
        const raw = backend.getItem(STORAGE_KEY);
        if (!raw) {
          return;
        }
        const parsed = JSON.parse(raw);
        if (isValidState(parsed)) {
          // Altbestaende auf entfernte Maerkte werden verworfen und der
          // Einsatz erstattet, damit keine Wette unerreichbar offen bleibt.
          const kept = [];
          let refund = 0;
          for (const bet of parsed.bets) {
            if (!bet || bet.status !== "open") {
              continue;
            }
            const known = bet.kind === "combo"
              ? Array.isArray(bet.legs) && bet.legs.length > 0
                  && bet.legs.every((leg) => leg && findMarket(leg.market))
              : Boolean(findMarket(bet.market));
            if (known) {
              kept.push(bet);
            } else if (Number.isFinite(bet.stake)) {
              refund += bet.stake;
            }
          }
          state = {
            balance: parsed.balance + refund,
            bets: kept,
            history: Array.isArray(parsed.history) ? parsed.history.slice(0, HISTORY_LIMIT) : [],
            nextId: parsed.nextId,
            version: 0,
            streak: Number.isFinite(parsed.streak) && parsed.streak >= 0 ? Math.floor(parsed.streak) : 0,
            entropyProofs: Number.isFinite(parsed.entropyProofs) && parsed.entropyProofs >= 0
              ? Math.floor(parsed.entropyProofs)
              : 0,
            bot: sanitizeBot(parsed.bot),
          };
        }
      } catch (error) {
        state = freshState();
      }
    }

    // Offene Wetten erstatten und entfernen.Beim Start nach einem Reload
    // gehoeren sie zu einem Slot-Dreh, der nicht persistiert wurde.
    // Abbruch alter offener Wetten: Nach BET_ABORT_SECONDS werden offene
    // Wetten genullt — Einsatz erstattet, kein Gewinn, kein Verlust.
    function abortStaleBets(now, maxAgeSeconds = BET_ABORT_SECONDS) {
      if (!Number.isFinite(now)) {
        return [];
      }
      const stale = state.bets.filter((bet) => bet.status === "open"
        && Number.isFinite(bet.placedAt) && now - bet.placedAt > maxAgeSeconds);
      const aborted = [];
      for (const bet of stale) {
        if (bet.kind === "combo") {
          for (const leg of bet.legs) {
            if (leg.status === "open") {
              leg.status = "void";
            }
          }
        }
        settle(bet, "refund", now, `Abbruch nach ${maxAgeSeconds} s`);
        aborted.push({ id: bet.id, market: bet.market, stake: bet.stake, bot: Boolean(bet.bot) });
      }
      if (aborted.length > 0) {
        touch();
      }
      return aborted;
    }

    // Alle offenen Wetten nichtig machen (Kutte zurueckgenommen):
    // kein Gewinn, keine Erstattung — der Einsatz verfällt.
    function voidOpenBets(now, note = "Kutte zurückgenommen — Einsatz verfallen") {
      if (!Number.isFinite(now)) {
        return [];
      }
      const open = state.bets.filter((bet) => bet.status === "open");
      const voided = [];
      for (const bet of open) {
        if (bet.kind === "combo") {
          for (const leg of bet.legs) {
            if (leg.status === "open") {
              leg.status = "void";
            }
          }
        }
        settle(bet, "void", now, note);
        voided.push({ id: bet.id, market: bet.market, stake: bet.stake, bot: Boolean(bet.bot) });
      }
      if (voided.length > 0) {
        touch();
      }
      return voided;
    }

    function refundOpenBets() {
      const open = state.bets.filter((bet) => bet.status === "open");
      if (open.length === 0) {
        return 0;
      }
      let refund = 0;
      for (const bet of open) {
        refund += Number.isFinite(bet.stake) ? bet.stake : 0;
      }
      state.balance += refund;
      state.bets = state.bets.filter((bet) => bet.status !== "open");
      touch();
      return refund;
    }

    function getState() {
      return state;
    }

    function touch() {
      state.version += 1;
      persist();
    }

    function placeBet({ marketId, selection, stake, placedAt, resolveAt = null, payload = null, odds: oddsOverride = null, origin = "manual", strategyId = null }) {
      const market = findMarket(marketId);
      if (!market) {
        return { ok: false, error: "Unbekannter Wettmarkt." };
      }
      // Lebendes Bot-Kabel: nur der Bot selbst darf hier noch wetten.
      if (origin !== "bot" && isCableLive(state.bot, marketId)) {
        return {
          ok: false,
          code: "bot-controlled",
          error: `${BOT_NAME} hat an „${market.title}“ ein scharfes Kabel — manuelle Wetten sind hier aus.`,
        };
      }
      const option = findOption(market, selection);
      if (!option) {
        return { ok: false, error: "Ungültige Auswahl für diesen Markt." };
      }
      const odds = Number.isFinite(Number(oddsOverride)) && Number(oddsOverride) > 1
        ? clampOdds(oddsOverride)
        : option.odds;
      if (!Number.isInteger(stake) || stake < 1) {
        return { ok: false, error: "Der Einsatz muss eine ganze Zahl ab 1 Scrib sein." };
      }
      if (stake > state.balance) {
        return { ok: false, error: `Nicht genug Scribs: Kontostand ${state.balance}.` };
      }
      if (!Number.isFinite(placedAt)) {
        return { ok: false, error: "Ungültiger Zeitpunkt." };
      }
      // Pro Kategorie ist immer nur eine offene Wette erlaubt (Einzelwette
      // oder Kombi-Schenkel): Erst nach der Abrechnung ist sie wieder frei.
      if (hasOpenCategory(market.category)) {
        return {
          ok: false,
          code: "market-busy",
          error: `In der Kategorie „${market.category}“ läuft bereits eine Wette. Erst nach der Abrechnung ist sie wieder frei.`,
        };
      }
      // Pro Spiel (Patch) ist immer nur eine offene Wette erlaubt.
      if (market.patch && hasOpenPatch(market.patch)) {
        return {
          ok: false,
          code: "game-busy",
          error: `Auf „${market.gameLabel || market.title}“ läuft bereits eine Wette. Erst nach der Abrechnung ist das Spiel wieder frei.`,
        };
      }

      state.balance -= stake;
      // Ketteneffekte: Kettenlaenge und Crossover werden beim Platzieren
      // fest auf der Wette gespeichert (alte Saetze ohne Felder zaehlen als Kette 1).
      const openCategories = new Set(
        state.bets.map((openBet) => {
          const openMarket = findMarket(openBet.market);
          return openMarket ? openMarket.category : openBet.market;
        }),
      );
      openCategories.add(market.category);
      const bet = {
        id: state.nextId,
        market: marketId,
        selection,
        odds,
        stake,
        placedAt,
        resolveAt: Number.isFinite(resolveAt) ? resolveAt : null,
        payload: payload && typeof payload === "object" ? { ...payload } : null,
        status: "open",
        chain: Math.min(state.bets.length + 1, CHAIN_MAX),
        crossover: openCategories.size >= CROSSOVER_CATEGORIES,
        bot: origin === "bot",
        strategyId: origin === "bot" && typeof strategyId === "string" ? strategyId : null,
      };
      state.nextId += 1;
      state.bets.push(bet);
      touch();
      return { ok: true, bet: { ...bet } };
    }

    // Kombinationswette: legs = [{ marketId, selection, resolveAt, payload, odds }]
    // mit 2-4 Schenkeln aus paarweise verschiedenen Kategorien.
    function placeComboBet({ legs, stake, placedAt, origin = "manual", strategyId = null }) {
      if (!Number.isFinite(placedAt)) {
        return { ok: false, error: "Ungültiger Zeitpunkt." };
      }
      if (!Array.isArray(legs) || legs.length < COMBO_MIN_LEGS || legs.length > COMBO_MAX_LEGS) {
        return { ok: false, error: `Eine Kombi braucht ${COMBO_MIN_LEGS} bis ${COMBO_MAX_LEGS} Schenkel.` };
      }
      const seen = new Set();
      const seenPatches = new Set();
      const builtLegs = [];
      for (const leg of legs) {
        const market = leg && findMarket(leg.marketId);
        if (!market) {
          return { ok: false, error: "Unbekannter Wettmarkt in der Kombi." };
        }
        if (origin !== "bot" && isCableLive(state.bot, market.id)) {
          return {
            ok: false,
            code: "bot-controlled",
            error: `${BOT_NAME} hat an „${market.title}“ ein scharfes Kabel — der Markt ist für Kombi-Wetten gesperrt.`,
          };
        }
        if (seen.has(market.category)) {
          return { ok: false, error: `Kategorie „${market.category}“ ist in der Kombi doppelt vertreten.` };
        }
        const option = findOption(market, leg.selection);
        if (!option) {
          return { ok: false, error: `Ungültige Auswahl für „${market.title}“.` };
        }
        if (hasOpenCategory(market.category)) {
          return {
            ok: false,
            code: "market-busy",
            error: `In der Kategorie „${market.category}“ läuft bereits eine Wette. Erst nach der Abrechnung ist sie wieder frei.`,
          };
        }
        if (market.patch && seenPatches.has(market.patch)) {
          return { ok: false, error: `Spiel „${market.gameLabel || market.patch}“ ist in der Kombi doppelt vertreten.` };
        }
        if (market.patch && hasOpenPatch(market.patch)) {
          return {
            ok: false,
            code: "game-busy",
            error: `Auf „${market.gameLabel || market.title}“ läuft bereits eine Wette. Erst nach der Abrechnung ist das Spiel wieder frei.`,
          };
        }
        const odds = Number.isFinite(Number(leg.odds)) && Number(leg.odds) > 1
          ? clampOdds(leg.odds)
          : option.odds;
        seen.add(market.category);
        if (market.patch) {
          seenPatches.add(market.patch);
        }
        builtLegs.push({
          market: market.id,
          selection: leg.selection,
          odds,
          placedAt,
          resolveAt: Number.isFinite(leg.resolveAt) ? leg.resolveAt : null,
          payload: leg.payload && typeof leg.payload === "object" ? { ...leg.payload } : null,
          status: "open",
        });
      }
      if (!Number.isInteger(stake) || stake < 1) {
        return { ok: false, error: "Der Einsatz muss eine ganze Zahl ab 1 Scrib sein." };
      }
      if (stake > state.balance) {
        return { ok: false, error: `Nicht genug Scribs: Kontostand ${state.balance}.` };
      }

      const comboOdds = Math.min(COMBO_ODDS_MAX, Math.max(ODDS_MIN,
        Math.round(builtLegs.reduce((product, leg) => product * leg.odds, 1) * 100) / 100));
      state.balance -= stake;
      const bet = {
        id: state.nextId,
        kind: "combo",
        legs: builtLegs,
        odds: comboOdds,
        stake,
        placedAt,
        status: "open",
        chain: 1,
        crossover: false,
        bot: origin === "bot",
        strategyId: origin === "bot" && typeof strategyId === "string" ? strategyId : null,
      };
      state.nextId += 1;
      state.bets.push(bet);
      touch();
      return { ok: true, bet: { ...bet, legs: builtLegs.map((leg) => ({ ...leg })) } };
    }

    function settle(bet, result, settledAt, note = "") {
      const streakBefore = state.streak;
      let payout = 0;
      let bonus = 0;
      if (result === "win") {
        // Ketteneffekte: Ketten-Multiplikator, Crossover-Bonus und
        // Gewinnserien-Multiplikator verstaerken den Gewinn erheblich.
        const base = bet.stake * bet.odds;
        const multiplier = chainMultiplier(bet.chain || 1)
          * (bet.crossover ? CROSSOVER_BONUS : 1)
          * streakMultiplier(streakBefore);
        payout = Math.round(base * multiplier);
        bonus = payout - Math.round(base);
        state.streak = streakBefore + 1;
      } else if (result === "refund") {
        payout = bet.stake;
      } else if (result === "void") {
        // Nichtig (z. B. Kutte zurueckgenommen): der Einsatz verfällt,
        // es gibt keine Erstattung — aber auch keinen Verlust fuer
        // Gewinnserie und Entropie-Beweise.
        payout = 0;
      } else {
        state.streak = 0;
        // Pointe: Eine verlorene Wette ist ein Entropie-Beweis. Das Ergebnis
        // war nicht vorhersehbar - genau das spricht fuer echte Zufaelligkeit.
        state.entropyProofs += 1;
      }
      state.balance += payout;
      // Martingale-Streaks des Bots pflegen: Verlust erhoeht die Serie,
      // Gewinn/Refund setzt sie zurueck. Kombi-Wetten laufen unter "combo".
      const streakKey = bet.kind === "combo" ? "combo" : bet.market;
      if (bet.bot && streakKey && state.bot) {
        if (!state.bot.streaks || typeof state.bot.streaks !== "object") {
          state.bot.streaks = {};
        }
        if (result === "loss") {
          state.bot.streaks[streakKey] = Math.min((state.bot.streaks[streakKey] || 0) + 1, 10);
        } else {
          delete state.bot.streaks[streakKey];
        }
      }
      state.bets = state.bets.filter((candidate) => candidate.id !== bet.id);
      state.history.unshift({
        id: bet.id,
        kind: bet.kind === "combo" ? "combo" : "single",
        market: bet.market,
        selection: bet.selection,
        bot: Boolean(bet.bot),
        strategyId: bet.strategyId || null,
        legs: bet.kind === "combo"
          ? bet.legs.map((leg) => ({
              market: leg.market,
              selection: leg.selection,
              odds: leg.odds,
              status: leg.status,
            }))
          : undefined,
        odds: bet.odds,
        stake: bet.stake,
        result,
        payout,
        bonus,
        chain: bet.chain || 1,
        crossover: Boolean(bet.crossover),
        streak: streakBefore,
        placedAt: bet.placedAt,
        settledAt,
        note,
      });
      if (state.history.length > HISTORY_LIMIT) {
        state.history.length = HISTORY_LIMIT;
      }
    }

    // Generischer Abrechnungs-Helfer fuer die Markt-Module: wertet alle
    // offenen Eintraege EINES Markts aus (Einzelwetten und offene
    // Kombi-Schenkel). decide(entry) darf den Entry veraendern und gibt
    // zurueck: null = nichts tun, "pending" = Zustand geaendert ohne
    // Abrechnung (z. B. Phase gestartet, Schuss-Zaehler erhoeht),
    // "win"/"loss"/"refund" = abrechnen. Schenkel gewinnen einzeln; ein
    // verlorener Schenkel verliert die ganze Kombi, ein Refund erstattet
    // sie komplett; die Kombi gewinnt, sobald alle Schenkel gewonnen haben.
    function evaluateMarket(marketId, now, note, decide) {
      let changed = false;
      let settledCount = 0;
      for (const bet of [...state.bets]) {
        if (bet.kind === "combo") {
          if (bet.status !== "open") {
            continue;
          }
          for (const leg of bet.legs) {
            if (leg.market !== marketId || leg.status !== "open") {
              continue;
            }
            const result = decide(leg);
            if (!result) {
              continue;
            }
            changed = true;
            if (result === "pending") {
              continue;
            }
            if (result === "win") {
              leg.status = "won";
              if (bet.legs.every((candidate) => candidate.status === "won")) {
                settle(bet, "win", now, note);
                settledCount += 1;
              }
            } else if (result === "refund") {
              settle(bet, "refund", now, note);
              settledCount += 1;
            } else {
              leg.status = "lost";
              settle(bet, "loss", now, note);
              settledCount += 1;
            }
          }
        } else if (bet.market === marketId && bet.status === "open") {
          const result = decide(bet);
          if (!result) {
            continue;
          }
          changed = true;
          if (result === "pending") {
            continue;
          }
          settle(bet, result, now, note);
          settledCount += 1;
        }
      }
      if (changed) {
        touch();
      }
      return settledCount;
    }

    // Offene Beteiligung an einem Markt: Einzelwette oder offener Kombi-Schenkel.
    function hasOpen(marketId) {
      return state.bets.some((bet) => (bet.kind === "combo"
        ? bet.status === "open" && bet.legs.some((leg) => leg.market === marketId && leg.status === "open")
        : bet.market === marketId));
    }

    // Offene Beteiligung an einer Kategorie: Einzelwette oder offener
    // Kombi-Schenkel auf dem Markt der Kategorie.
    function hasOpenCategory(category) {
      const categoryOf = (marketId) => {
        const market = findMarket(marketId);
        return market ? market.category : null;
      };
      return state.bets.some((bet) => (bet.kind === "combo"
        ? bet.status === "open" && bet.legs.some((leg) => leg.status === "open"
            && categoryOf(leg.market) === category)
        : categoryOf(bet.market) === category));
    }

    // Offene Beteiligung an einem Spiel (Patch): Einzelwette oder offener
    // Kombi-Schenkel auf einem Markt des Patches. Pro Spiel ist immer nur
    // eine offene Wette erlaubt — sie muss erst durchlaufen.
    function hasOpenPatch(patchId) {
      const patchOf = (marketId) => {
        const market = findMarket(marketId);
        return market ? market.patch : null;
      };
      return state.bets.some((bet) => (bet.kind === "combo"
        ? bet.status === "open" && bet.legs.some((leg) => leg.status === "open"
            && patchOf(leg.market) === patchId)
        : patchOf(bet.market) === patchId));
    }

    // Scribs einzahlen (z. B. Song-Entropie-Punkte im Mixer). Erzeugt
    // bewusst keinen Wett-Verlaufseintrag — das ist kein Wettergebnis.
    function earnScribs(amount) {
      const value = Math.floor(Number(amount));
      if (!Number.isFinite(value) || value < 1) {
        return { ok: false, error: "Ungültiger Betrag." };
      }
      state.balance += value;
      touch();
      return { ok: true, balance: state.balance };
    }

    // Scribs ausgeben (z. B. für den Kutten-Shop). Zieht den Betrag vom
    // Kontostand ab und persistiert.
    function spend(amount) {
      const value = Math.floor(Number(amount));
      if (!Number.isFinite(value) || value < 1) {
        return { ok: false, error: "Ungültiger Betrag." };
      }
      if (value > state.balance) {
        return { ok: false, error: `Nicht genug Scribs: Kontostand ${state.balance}.` };
      }
      state.balance -= value;
      touch();
      return { ok: true, balance: state.balance };
    }

    // Ketten-Info fuer die UI: offene Einzelwetten, Kategorien, Serie und die
    // Multiplikatoren, die die naechste Einzelwette beziehungsweise ein Gewinn
    // aktuell haette. Kombi-Wetten laufen ausserhalb des Ketten-Systems.
    function getChainInfo() {
      const singles = state.bets.filter((bet) => bet.kind !== "combo");
      const categories = new Set(
        singles.map((bet) => {
          const market = findMarket(bet.market);
          return market ? market.category : bet.market;
        }),
      );
      const nextChain = Math.min(singles.length + 1, CHAIN_MAX);
      return {
        openCount: singles.length,
        comboCount: state.bets.length - singles.length,
        categories: categories.size,
        streak: state.streak,
        nextChain,
        nextChainMultiplier: chainMultiplier(nextChain),
        streakMultiplier: streakMultiplier(state.streak),
        crossoverReady: categories.size >= CROSSOVER_CATEGORIES - 1,
      };
    }

    // ---------------------------------------------------------- SLOT BOT

    // Hauptschalter (nur noch API — im UI ist er entfallen).
    function setBotActive(value) {
      state.bot.active = Boolean(value);
      touch();
      return true;
    }

    // Kabel legen (true) oder ziehen (false). Ziehen schaltet ab.
    function setCableLaid(marketId, laid) {
      if (!findMarket(marketId)) {
        return false;
      }
      if (laid) {
        const cable = state.bot.cables[marketId] || { laid: false, on: false };
        cable.laid = true;
        state.bot.cables[marketId] = cable;
      } else {
        delete state.bot.cables[marketId];
      }
      touch();
      return true;
    }

    // Kabel scharf schalten (true) oder abschalten (false). Nur bei
    // gelegtem Kabel.
    function setCableOn(marketId, on) {
      const cable = state.bot.cables[marketId];
      if (!cable || !cable.laid) {
        return false;
      }
      cable.on = Boolean(on);
      touch();
      return true;
    }

    function isBotControlled(marketId) {
      return isCableLive(state.bot, marketId);
    }

    // Strategie anlegen oder aktualisieren (ueber id). Neue Strategien
    // brauchen einen Namen; die Default-Strategie ist immer editierbar.
    function saveStrategy(raw) {
      const existing = raw && typeof raw.id === "string"
        ? state.bot.strategies.find((strategy) => strategy.id === raw.id)
        : null;
      if (existing) {
        const updated = sanitizeStrategy({ ...raw, id: existing.id }, existing.id, existing);
        Object.assign(existing, updated);
        touch();
        return { ok: true, strategy: { ...existing } };
      }
      if (!raw || typeof raw.name !== "string" || !raw.name.trim()) {
        return { ok: false, error: "Die Strategie braucht einen Namen." };
      }
      state.bot.strategyCounter += 1;
      const id = `strategy-${state.bot.strategyCounter}`;
      const strategy = sanitizeStrategy({ ...raw, id }, id);
      state.bot.strategies.push(strategy);
      touch();
      return { ok: true, strategy: { ...strategy } };
    }

    function deleteStrategy(id) {
      if (id === DEFAULT_STRATEGY.id) {
        return { ok: false, error: "Die Standard-Strategie kann nicht gelöscht werden." };
      }
      const index = state.bot.strategies.findIndex((strategy) => strategy.id === id);
      if (index < 0) {
        return { ok: false, error: "Unbekannte Strategie." };
      }
      state.bot.strategies.splice(index, 1);
      if (state.bot.activeStrategyId === id) {
        state.bot.activeStrategyId = DEFAULT_STRATEGY.id;
      }
      touch();
      return { ok: true };
    }

    function setActiveStrategy(id) {
      if (!findStrategy(state.bot, id)) {
        return false;
      }
      state.bot.activeStrategyId = id;
      touch();
      return true;
    }

    function dueTimeBets(marketId, now) {
      return state.bets.some((bet) => (bet.kind === "combo"
        ? bet.status === "open" && bet.legs.some((leg) => leg.market === marketId
            && leg.status === "open" && Number.isFinite(leg.resolveAt) && leg.resolveAt <= now)
        : bet.market === marketId && Number.isFinite(bet.resolveAt) && bet.resolveAt <= now));
    }

    // ---------------------------------------------------------------
    // Markt-Resolver: jedes Modul unter betting-markets/ bekommt pro Store
    // seinen Resolver mit dem generischen evaluateMarket als einziger
    // Kern-Abhaengigkeit. Die Module kennen weder andere Maerkte noch
    // Store-Interna.
    const marketResolvers = new Map();
    const resolverApi = Object.freeze({ evaluateMarket });
    for (const [marketId, marketModule] of marketRegistry) {
      if (typeof marketModule.createResolver === "function") {
        marketResolvers.set(marketId, marketModule.createResolver(resolverApi));
      }
    }

    // Generische Dispatcher: Spiele melden Ereignisse an genau einen Markt,
    // ohne dessen interne Logik zu kennen.
    function resolveEvent(marketId, now, payload) {
      const resolver = marketResolvers.get(marketId);
      if (!resolver || typeof resolver.onEvent !== "function") {
        return 0;
      }
      return resolver.onEvent(now, payload || {});
    }

    function tickMarket(marketId, now, payload) {
      const resolver = marketResolvers.get(marketId);
      if (!resolver || typeof resolver.onTick !== "function") {
        return 0;
      }
      return resolver.onTick(now, payload || {});
    }

    // Zeitgesteuerte Aufgaben ALLER Maerkte (z. B. Timeout-Refunds).
    function tickMarkets(now) {
      let settledCount = 0;
      for (const [marketId, resolver] of marketResolvers) {
        if (typeof resolver.onTick === "function") {
          settledCount += resolver.onTick(now, {});
        }
      }
      return settledCount;
    }

    // Aufgaben nach einem Neuladen (z. B. Refunds nicht rekonstruierbarer
    // Maerkte) — ebenfalls ueber alle Markt-Module verteilt.
    function loadMarkets(now) {
      let settledCount = 0;
      for (const [marketId, resolver] of marketResolvers) {
        if (typeof resolver.onLoad === "function") {
          settledCount += resolver.onLoad(now);
        }
      }
      return settledCount;
    }

    // -------------------------------------------------- Kompatibilitaets-API
    // Die alten, namentlichen Resolver bleiben als duenne Delegates auf die
    // Markt-Module erhalten (bestehende Aufrufer und Tests bleiben gueltig).
    function resolveBattleLeaders(now, leaderNumber) {
      return resolveEvent("battle-leader", now, { leaderNumber });
    }

    function resolveTrafficArrivals(now, carIds, labels = null) {
      return resolveEvent("traffic-first", now, { carIds, labels });
    }

    function refundTrafficTimeouts(now, maxAgeSeconds = marketConstants("traffic-first").TRAFFIC_REFUND_SECONDS) {
      return tickMarket("traffic-first", now, { maxAgeSeconds });
    }

    function resolveRatRing(now, category) {
      return resolveEvent("rat-ring", now, { category });
    }

    function resolveAstroVoc(now, vocActive) {
      return resolveEvent("astro-voc", now, { vocActive });
    }

    function resolveRaceWinner(now, winnerId, raceNumber, winnerName = null) {
      return resolveEvent("race-winner", now, { winnerId, raceNumber, winnerName });
    }

    function resolveShakespeareWord(now, word) {
      return resolveEvent("shakespeare-word-time", now, { word });
    }

    function resolveKillCoin(now, side, coinNumber) {
      return resolveEvent("killcoin-side", now, { side, coinNumber });
    }

    function refundOverdue(now) {
      return loadMarkets(now);
    }

    load();

    return {
      getState,
      hasOpen,
      hasOpenCategory,
      hasOpenPatch,
      abortStaleBets,
      voidOpenBets,
      spend,
      earnScribs,
      dueTimeBets,
      placeBet,
      placeComboBet,
      getChainInfo,
      setBotActive,
      setCableLaid,
      setCableOn,
      isBotControlled,
      saveStrategy,
      deleteStrategy,
      setActiveStrategy,
      resolveBattleLeaders,
      resolveTrafficArrivals,
      refundTrafficTimeouts,
      resolveRatRing,
      resolveAstroVoc,
      resolveRaceWinner,
      resolveShakespeareWord,
      resolveKillCoin,
      refundOverdue,
      resolveEvent,
      tickMarket,
      tickMarkets,
      loadMarkets,
      refundOpenBets,
    };
  }

  return {
    STORAGE_KEY,
    START_BALANCE,
    BET_ABORT_SECONDS,
    // Markt-eigene Konstanten werden aus den Modulen re-exportiert.
    TRAFFIC_REFUND_SECONDS: marketConstants("traffic-first").TRAFFIC_REFUND_SECONDS,
    KILLCOIN_REFUND_SECONDS: marketConstants("killcoin-side").KILLCOIN_REFUND_SECONDS,
    RAT_RING_SHOTS: marketConstants("rat-ring").RAT_RING_SHOTS,
    CHAIN_MAX,
    CROSSOVER_CATEGORIES,
    CROSSOVER_BONUS,
    ODDS_MIN,
    ODDS_MAX,
    COMBO_MIN_LEGS,
    COMBO_MAX_LEGS,
    COMBO_ODDS_MAX,
    BOT_NAME,
    DEFAULT_STRATEGY,
    STAKE_MODES,
    PICK_MODES,
    COMBO_MODES,
    REPORT_DIMENSIONS,
    MARKETS,
    getMarketModule,
    findMarket,
    createStore,
    clampOdds,
    chainMultiplier,
    streakMultiplier,
    isCableLive,
    sanitizeBot,
    sanitizeStrategy,
    findStrategy,
    getActiveStrategy,
    botStakeFor,
    botPickFor,
    buildReport,
  };
});
