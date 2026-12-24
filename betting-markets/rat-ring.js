(function attachRatRingMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createRatRingMarket() {
  "use strict";

  // Wettmarkt "Treffer in 3 Schüssen" (Rat-Aim): Gewinn, sobald einer der
  // nächsten 3 Schüsse in einem der gewählten Ringe landet; nach 3 Schüssen
  // ohne Treffer verloren. Zustandsvoll: der Schuss-Zähler steht in
  // entry.payload.seen und überlebt Reloads.

  const RAT_RING_SHOTS = 3;

  const definition = Object.freeze({
    id: "rat-ring",
    category: "Rat-Aim",
    title: "Treffer in 3 Schüssen",
    kind: "event",
    game: "rat-aim",
    gameLabel: "Rat-Aim",
    patch: "rat-aim",
    description: "Gewinn, sobald einer der nächsten 3 Schüsse in einem der gewählten Ringe landet. Landen 3 Schüsse in Folge außerhalb der gewählten Ringe, ist die Wette verloren.",
    meta: "nächste 3 Schüsse",
    options: Object.freeze([
      Object.freeze({ value: "r10", label: "Nur der 10er", rings: Object.freeze([10]), odds: 15 }),
      Object.freeze({ value: "r9plus", label: "9er oder 10er", rings: Object.freeze([9, 10]), odds: 6.5 }),
      Object.freeze({ value: "r8plus", label: "8er oder besser", rings: Object.freeze([8, 9, 10]), odds: 3.4 }),
      Object.freeze({ value: "hit", label: "Treffer (5-10)", rings: Object.freeze([5, 6, 7, 8, 9, 10]), odds: 1.6 }),
      Object.freeze({ value: "miss", label: "Daneben", rings: Object.freeze(["miss"]), odds: 1.3 }),
    ]),
  });

  function createResolver(api) {
    return {
      // category ist die Ring-Kategorie des Schusses ("10".."5" oder "miss").
      onEvent(now, payload) {
        const category = payload && payload.category;
        const note = category === "miss" ? "Schuss daneben" : `Schuss in Ring ${category}`;
        return api.evaluateMarket(definition.id, now, note, (entry) => {
          const option = definition.options.find((candidate) => candidate.value === entry.selection);
          const rings = option && Array.isArray(option.rings) ? option.rings.map(String) : [];
          if (!entry.payload || typeof entry.payload !== "object") {
            entry.payload = {};
          }
          if (rings.includes(String(category))) {
            return "win";
          }
          entry.payload.seen = (Number.isFinite(entry.payload.seen) ? entry.payload.seen : 0) + 1;
          // "pending": Zähler erhöht, aber noch keine Abrechnung.
          return entry.payload.seen >= RAT_RING_SHOTS ? "loss" : "pending";
        });
      },
    };
  }

  return {
    definition,
    constants: Object.freeze({ RAT_RING_SHOTS }),
    createResolver,
  };
});
