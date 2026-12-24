(function attachCruiserDumpAmountMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createCruiserDumpAmountMarket() {
  "use strict";

  // Wettmarkt "Daten pro Dump" (Chaos Cruiser): Wie viele Punkte bringt der
  // naechste Dump in der Zentrale? Durch den Tiefenwert haengen die Werte
  // davon ab, wie tief die Autos fahren — eine Wette auf die Gier der Flotte.

  // Wertebereiche [untere Grenze, obere Grenze) in Punkten.
  const DUMP_RANGES = Object.freeze({
    lt60: Object.freeze([0, 60]),
    "60to99": Object.freeze([60, 100]),
    "100to149": Object.freeze([100, 150]),
    ge150: Object.freeze([150, Number.POSITIVE_INFINITY]),
  });

  const definition = Object.freeze({
    id: "cruiser-dump-amount",
    category: "Cruiser-Daten",
    title: "Daten pro Dump",
    kind: "event",
    game: "traffic",
    gameLabel: "Chaos Cruiser",
    patch: "chaos-cruiser",
    description: "Wie viele Punkte bringt der nächste Dump eines Cruiser-Autos in der Zentrale? Je tiefer die Flotte fährt, desto wertvoller die Beute.",
    meta: "nächster Dump · Punkte",
    options: Object.freeze([
      Object.freeze({ value: "lt60", label: "< 60", odds: 2.0 }),
      Object.freeze({ value: "60to99", label: "60–99", odds: 2.6 }),
      Object.freeze({ value: "100to149", label: "100–149", odds: 3.2 }),
      Object.freeze({ value: "ge150", label: "≥ 150", odds: 4.5 }),
    ]),
  });

  function createResolver(api) {
    return {
      // amount ist der ausgezahlte Punktewert des Dumps.
      onEvent(now, payload) {
        const amount = Number(payload && payload.amount);
        if (!Number.isFinite(amount)) {
          return 0;
        }
        const hit = Object.keys(DUMP_RANGES).find((key) => {
          const [min, max] = DUMP_RANGES[key];
          return amount >= min && amount < max;
        });
        return api.evaluateMarket(
          definition.id,
          now,
          `Dump: ${Math.round(amount)} Punkte`,
          (entry) => (entry.selection === hit ? "win" : "loss"),
        );
      },
    };
  }

  return {
    definition,
    constants: Object.freeze({ DUMP_RANGES }),
    createResolver,
  };
});
