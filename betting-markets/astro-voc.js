(function attachAstroVocMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroVocMarket() {
  "use strict";

  // Wettmarkt "Mond Void of Course" (Astro): Ist der Mond beim nächsten
  // Astro-Update (60-Sekunden-Raster) Void of Course? Stateless: jedes
  // Update rechnet alle offenen Wetten dieses Markts ab.

  const definition = Object.freeze({
    id: "astro-voc",
    category: "Astro",
    title: "Mond Void of Course",
    kind: "event",
    game: "astro",
    gameLabel: "Astro",
    patch: "astro",
    description: "Ist der Mond beim nächsten Astro-Update (60-Sekunden-Raster) Void of Course?",
    meta: "nächstes Update",
    options: Object.freeze([
      Object.freeze({ value: "voc", label: "Ja, VOC", odds: 1.9 }),
      Object.freeze({ value: "clear", label: "Nein", odds: 1.9 }),
    ]),
  });

  function createResolver(api) {
    return {
      // vocActive ist der Void-of-Course-Status beim nächsten Update.
      onEvent(now, payload) {
        const vocActive = Boolean(payload && payload.vocActive);
        return api.evaluateMarket(
          definition.id,
          now,
          vocActive ? "Mond ist VOC" : "Mond ist nicht VOC",
          (entry) => ((entry.selection === "voc") === vocActive ? "win" : "loss"),
        );
      },
    };
  }

  return { definition, createResolver };
});
