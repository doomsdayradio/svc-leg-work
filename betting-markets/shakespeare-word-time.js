(function attachShakespeareWordTimeMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createShakespeareWordTimeMarket() {
  "use strict";

  // Wettmarkt "Zeit bis zum nächsten Wort" (Shakespeare Monkey): Wie viele
  // Sekunden vergehen ab der Wette, bis die Affen das nächste echte Wort
  // tippen? Gewonnen hat der Zeitbereich, der die verstrichene Zeit
  // enthält. Ueber 75 s ohne Wort wird erstattet (unterbrochene Sitzung).

  // Zeitfenster in Sekunden [untere Grenze, obere Grenze).
  // Verteilung aus Simulation des Buchstabengenerators (400k Buchstaben bei
  // 8 Buchstaben/s mit Umlaut-Pool): Ø 1,4 s ab Wette bis zum nächsten Wort,
  // Bereiche etwa 30/22/26/12/11 %.
  const SHAKESPEARE_RANGES = Object.freeze({
    lt05: Object.freeze([0, 0.5]),
    "05to1": Object.freeze([0.5, 1]),
    "1to2": Object.freeze([1, 2]),
    "2to3": Object.freeze([2, 3]),
    gt3: Object.freeze([3, Number.POSITIVE_INFINITY]),
  });

  const SHAKESPEARE_REFUND_SECONDS = 75;

  const definition = Object.freeze({
    id: "shakespeare-word-time",
    category: "Shakespeare Monkey",
    title: "Zeit bis zum nächsten Wort",
    kind: "event",
    game: "shakespeare",
    gameLabel: "Shakespeare Monkey",
    patch: "shakespeare",
    description: "Wie viele Sekunden vergehen ab der Wette bis die Affen im Pentagramm das nächste echte Wort tippen?",
    hideOptionOdds: true,
    meta: "nächstes Wort · Zeit ab Einsatz",
    options: Object.freeze([
      Object.freeze({ value: "lt05", label: "< 0,5 s", odds: 3.0 }),
      Object.freeze({ value: "05to1", label: "0,5–1 s", odds: 4.0 }),
      Object.freeze({ value: "1to2", label: "1–2 s", odds: 3.5 }),
      Object.freeze({ value: "2to3", label: "2–3 s", odds: 7.4 }),
      Object.freeze({ value: "gt3", label: "> 3 s", odds: 8.3 }),
    ]),
  });

  function createResolver(api) {
    return {
      // word ist das nächste gefundene Wort; die Zeit seit Platzierung
      // entscheidet den Gewinner-Bereich (untere Grenze inklusive, obere
      // exklusive).
      onEvent(now, payload) {
        const word = payload && payload.word;
        return api.evaluateMarket(definition.id, now, `Wort „${word}“`, (entry) => {
          const elapsed = Math.max(0, now - entry.placedAt);
          if (elapsed > SHAKESPEARE_REFUND_SECONDS) {
            return "refund";
          }
          const hit = Object.keys(SHAKESPEARE_RANGES).find((key) => {
            const [min, max] = SHAKESPEARE_RANGES[key];
            return elapsed >= min && elapsed < max;
          });
          return entry.selection === hit ? "win" : "loss";
        });
      },
    };
  }

  return {
    definition,
    constants: Object.freeze({ SHAKESPEARE_RANGES, SHAKESPEARE_REFUND_SECONDS }),
    createResolver,
  };
});
