(function attachCruiserCarLossMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createCruiserCarLossMarket() {
  "use strict";

  // Wettmarkt "Auto-Verlust in 5 Runden" (Chaos Cruiser): Geht innerhalb der
  // naechsten fuenf Cruiser-Runden ein Auto verloren (ueberfallen, kaputt,
  // liegen geblieben)? Zustandsvoll wie ein Countdown: jede Runde ohne
  // Verlust verringert den Zaehler (entry.payload.roundsLeft); ein Verlust
  // entscheidet sofort.

  const LOSS_ROUNDS = 5;

  const definition = Object.freeze({
    id: "cruiser-car-loss",
    category: "Cruiser-Risiko",
    title: "Auto-Verlust in 5 Runden",
    kind: "event",
    game: "traffic",
    gameLabel: "Chaos Cruiser",
    patch: "chaos-cruiser",
    description: "Geht innerhalb der nächsten 5 Cruiser-Runden ein Auto verloren (überfallen, kaputt oder liegen geblieben)? Die Flotte fahren lassen und auf das Wasteland wetten.",
    meta: "nächste 5 Runden",
    options: Object.freeze([
      Object.freeze({ value: "loss", label: "Ja, ein Auto geht verloren", odds: 2.4 }),
      Object.freeze({ value: "safe", label: "Nein, alle überleben", odds: 1.6 }),
    ]),
  });

  function createResolver(api) {
    return {
      // payload.kind: "loss" (ein Auto ging verloren) oder "round"
      // (eine Cruiser-Runde ist vergangen).
      onEvent(now, payload) {
        const kind = payload && payload.kind;
        if (kind === "loss") {
          const carName = (payload && (payload.carName || payload.carId)) || "Ein Auto";
          return api.evaluateMarket(
            definition.id,
            now,
            `Verlust: ${carName}`,
            (entry) => (entry.selection === "loss" ? "win" : "loss"),
          );
        }
        if (kind !== "round") {
          return 0;
        }
        return api.evaluateMarket(
          definition.id,
          now,
          `${LOSS_ROUNDS} Runden ohne Verlust`,
          (entry) => {
            if (now <= entry.placedAt) {
              return null;
            }
            if (!entry.payload || typeof entry.payload !== "object") {
              entry.payload = {};
            }
            if (!Number.isFinite(entry.payload.roundsLeft)) {
              entry.payload.roundsLeft = LOSS_ROUNDS;
            }
            entry.payload.roundsLeft -= 1;
            if (entry.payload.roundsLeft > 0) {
              return "pending";
            }
            return entry.selection === "safe" ? "win" : "loss";
          },
        );
      },
    };
  }

  return {
    definition,
    constants: Object.freeze({ LOSS_ROUNDS }),
    createResolver,
  };
});
