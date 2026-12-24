(function attachKillCoinSideMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createKillCoinSideMarket() {
  "use strict";

  // Wettmarkt "Seite des nächsten Coins" (Nagelbrett): Auf welcher Seite
  // landet der nächste Coin? Alle 30 Sekunden fällt ein Coin durch das
  // Nagelbrett — gerade Naegel entscheiden 50/50 zwischen links und rechts,
  // krumme Naegel lenken 66/33 in ihre Bierichtung (insgesamt 50/50).
  // Wetten aus einer unterbrochenen Sitzung (laenger als
  // 150 s ohne Landung) werden erstattet statt gewertet.

  const KILLCOIN_REFUND_SECONDS = 150;

  const definition = Object.freeze({
    id: "killcoin-side",
    category: "Nagelbrett",
    title: "Seite des nächsten Coins",
    kind: "event",
    game: "killcoin",
    gameLabel: "Nagelbrett",
    patch: "nagelbrett",
    description: "Auf welcher Seite landet der nächste Coin am Nagelbrett? Alle 30 Sekunden fällt ein Coin durch das Nagelbrett — gerade Nägel entscheiden 50/50, krumme lenken 66/33 in ihre Richtung (insgesamt bleibt es 50/50).",
    meta: "nächster Coin · 30s-Raster",
    options: Object.freeze([
      Object.freeze({ value: "left", label: "Links", odds: 1.9 }),
      Object.freeze({ value: "right", label: "Rechts", odds: 1.9 }),
    ]),
  });

  function createResolver(api) {
    return {
      // side ist die Landeseite ("left"/"right") des Coins, der nach der
      // Wette als Nächster landet.
      onEvent(now, payload) {
        const side = payload && payload.side;
        const coinNumber = payload && payload.coinNumber;
        return api.evaluateMarket(
          definition.id,
          now,
          `Coin #${coinNumber}: ${side === "left" ? "Links" : "Rechts"}`,
          (entry) => {
            if (now - entry.placedAt > KILLCOIN_REFUND_SECONDS) {
              return "refund";
            }
            return entry.selection === side ? "win" : "loss";
          },
        );
      },
    };
  }

  return {
    definition,
    constants: Object.freeze({ KILLCOIN_REFUND_SECONDS }),
    createResolver,
  };
});
