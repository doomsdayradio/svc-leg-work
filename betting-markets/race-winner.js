(function attachRaceWinnerMarket(root, factory) {
  const marketModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = marketModule;
  } else {
    (root.BettingMarketModules = root.BettingMarketModules || []).push(marketModule);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createRaceWinnerMarket() {
  "use strict";

  // Wettmarkt "Sieger der Motoradschweine" (Rennen): Welches Schwein
  // gewinnt das nächste Rennen? Eine Wette gilt für das erste Rennen, das
  // nach ihrer Platzierung beendet wird; wurde sie während der
  // Finished-Phase platziert, zählt erst das darauffolgende.

  const definition = Object.freeze({
    id: "race-winner",
    category: "Motoradschweine",
    title: "Sieger der Motoradschweine",
    kind: "event",
    game: "race",
    gameLabel: "Motoradschweine",
    patch: "schweinerei",
    description: "Welches Motoradschwein gewinnt das nächste Rennen in der Arena? Vier Runden, innen ist die Bahn kürzer, im Windschatten spart man Kraft.",
    hideOptionOdds: true,
    meta: "Rennausgang",
    options: Object.freeze([
      Object.freeze({ value: "pig-1", label: "1 · Grunzeldra", odds: 2.6 }),
      Object.freeze({ value: "pig-2", label: "2 · Speckberg", odds: 4 }),
      Object.freeze({ value: "pig-3", label: "3 · Rüsselgewalt", odds: 3.4 }),
      Object.freeze({ value: "pig-4", label: "4 · Kotelett", odds: 4.5 }),
      Object.freeze({ value: "pig-5", label: "5 · Schweinwerfer", odds: 3.8 }),
      Object.freeze({ value: "pig-6", label: "6 · Mastvieh", odds: 5 }),
    ]),
  });

  // Dynamische Options-Labels: die Schwein-Namen kommen aus dem Rennen.
  function optionLabel(option, context) {
    if (context && context.pigNames && context.pigNames[option.value]) {
      return context.pigNames[option.value];
    }
    return null;
  }

  // Eine Wette ist faellig fuer das erste Rennen, das nach ihrer
  // Platzierung beendet wird. Wetten ohne Payload (Bestand) werden mit dem
  // nächsten Finish abgerechnet.
  function raceBetDue(entry, raceNumber) {
    if (!entry.payload || !Number.isFinite(entry.payload.raceNumber)) {
      return true;
    }
    const target = entry.payload.raceNumber + (entry.payload.phase === "finished" ? 1 : 0);
    return raceNumber >= target;
  }

  function createResolver(api) {
    return {
      // winnerId ist das siegreiche Motoradschwein.
      onEvent(now, payload) {
        const winnerId = payload && payload.winnerId;
        const raceNumber = payload && payload.raceNumber;
        const winnerName = (payload && payload.winnerName) || null;
        return api.evaluateMarket(
          definition.id,
          now,
          `Rennen #${raceNumber}: Sieger ${winnerName || winnerId}`,
          (entry) => {
            if (!raceBetDue(entry, raceNumber)) {
              return null;
            }
            return entry.selection === winnerId ? "win" : "loss";
          },
        );
      },
    };
  }

  return { definition, optionLabel, createResolver };
});
