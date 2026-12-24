(function attachTrafficFirstMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createTrafficFirstMarket() {
  "use strict";

  // Wettmarkt "Erstes Auto zurück" (Chaos Cruiser): welches Auto kehrt nach
  // der Wette zuerst aus dem Wasteland zurück? Ohne Rückkehr binnen
  // 180 Sekunden wird der Einsatz erstattet (onTick).

  const TRAFFIC_REFUND_SECONDS = 180;

  const definition = Object.freeze({
    id: "traffic-first",
    category: "Chaos Cruiser",
    title: "Erstes Auto zurück",
    kind: "event",
    game: "traffic",
    gameLabel: "Chaos Cruiser",
    patch: "chaos-cruiser",
    description: "Welches Auto kehrt nach der Wette zuerst aus dem Wasteland in die Zentrale zurück und dumpt seine Daten? Ohne Rückkehr binnen 180 Sekunden wird der Einsatz erstattet.",
    meta: "erste Rückkehr",
    options: Object.freeze([
      Object.freeze({ value: "car-1", label: "Auto 1", odds: 2.8 }),
      Object.freeze({ value: "car-2", label: "Auto 2", odds: 2.8 }),
      Object.freeze({ value: "car-3", label: "Auto 3", odds: 2.8 }),
    ]),
  });

  // Dynamische Options-Labels: die Auto-Namen kommen aus dem Cruiser-Spiel.
  function optionLabel(option, context) {
    if (context && context.carNames && context.carNames[option.value]) {
      return context.carNames[option.value];
    }
    return null;
  }

  function createResolver(api) {
    return {
      // carIds sind die Autos, die seit der Wette neu im Ziel angekommen sind.
      onEvent(now, payload) {
        const carIds = (payload && payload.carIds) || [];
        const labels = (payload && payload.labels) || null;
        const arrived = new Set(carIds);
        const note = carIds.map((id) => (labels && labels[id]) || id).join(", ");
        return api.evaluateMarket(
          definition.id,
          now,
          `Zuerst im Ziel: ${note}`,
          (entry) => (arrived.has(entry.selection) ? "win" : "loss"),
        );
      },
      // Timeout-Refund für nie zurückkehrende Autos.
      onTick(now, payload) {
        const maxAgeSeconds = payload && Number.isFinite(payload.maxAgeSeconds)
          ? payload.maxAgeSeconds
          : TRAFFIC_REFUND_SECONDS;
        return api.evaluateMarket(
          definition.id,
          now,
          "Keine Ankunft binnen 180 Sekunden",
          (entry) => (now - entry.placedAt >= maxAgeSeconds ? "refund" : null),
        );
      },
    };
  }

  return {
    definition,
    constants: Object.freeze({ TRAFFIC_REFUND_SECONDS }),
    optionLabel,
    createResolver,
  };
});
