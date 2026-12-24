(function attachBattleLeaderMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createBattleLeaderMarket() {
  "use strict";

  // Wettmarkt "Führende Base" (Prime-Time): welcher Base führt zur nächsten
  // vollen Minute? Zeit-Markt: die Auflösung hängt am resolveAt der Wette.
  // Eigenständig entwickelbar: Definition, Meta-Text und Auflösungslogik
  // leben komplett in dieser Datei; der Kern (betting.js) stellt nur das
  // generische evaluateMarket bereit.

  const definition = Object.freeze({
    id: "battle-leader",
    category: "Prime-Time",
    title: "Führende Base",
    kind: "time",
    game: "primetime",
    gameLabel: "Prime-Time",
    patch: "prime-mate",
    description: "Welche Base (1-12) führt zur nächsten vollen Minute? Gewertet wie im Battle-Tab: Power, dann Kills, dann Spawns.",
    hideOptionOdds: true,
    meta: (context) => `${context.nextMinuteLabel} Uhr`,
    options: Object.freeze(Array.from({ length: 12 }, (_, index) => Object.freeze({
      value: index + 1,
      label: `Base ${index + 1}`,
      odds: 11,
    }))),
  });

  function createResolver(api) {
    return {
      // leaderNumber ist die führende Base (1-12) zum Auflösungszeitpunkt.
      onEvent(now, payload) {
        const leaderNumber = payload && payload.leaderNumber;
        return api.evaluateMarket(
          definition.id,
          now,
          `Führende Base: ${leaderNumber}`,
          (entry) => {
            if (!Number.isFinite(entry.resolveAt) || entry.resolveAt > now) {
              return null;
            }
            return entry.selection === leaderNumber ? "win" : "loss";
          },
        );
      },
      // Nach einem Neuladen können verpasste Zeit-Märkte nicht
      // rekonstruiert werden: fällige Wetten werden erstattet.
      onLoad(now) {
        return api.evaluateMarket(
          definition.id,
          now,
          "Auflösung während der Abwesenheit verpasst",
          (entry) => (Number.isFinite(entry.resolveAt) && entry.resolveAt <= now ? "refund" : null),
        );
      },
    };
  }

  return { definition, createResolver };
});
