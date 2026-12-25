const test = require("node:test");
const assert = require("node:assert/strict");

const SlotMachine = require("../slotmachine.js");

// Zufallsfolge aus einer Liste von Werten (zyklisch), fuer deterministische Drehs.
function sequenceRandom(values) {
  let index = 0;
  return () => {
    const value = values[index % values.length];
    index += 1;
    return value;
  };
}

test("createState startet idle ohne Walzen", () => {
  const state = SlotMachine.createState();
  assert.equal(state.phase, "idle");
  assert.equal(state.reels, null);
  assert.equal(state.slotBot, false);
  assert.equal(state.spins, 0);
  assert.deepEqual(state.picks, [[], [], []]);
});

test("effectiveCount wendet die Symbol-Effekte an", () => {
  assert.equal(SlotMachine.effectiveCount({ number: 5, symbol: "none" }), 5);
  assert.equal(SlotMachine.effectiveCount({ number: 5, symbol: "bombe" }), 0, "Bombe = 0");
  assert.equal(SlotMachine.effectiveCount({ number: 5, symbol: "strahlung" }), 2, "Strahlung halbiert abgerundet");
  assert.equal(SlotMachine.effectiveCount({ number: 1, symbol: "strahlung" }), 0);
  assert.equal(SlotMachine.effectiveCount({ number: 5, symbol: "komet" }), 7, "Komet +2");
  assert.equal(SlotMachine.effectiveCount({ number: 6, symbol: "komet" }), 7, "Komet deckelt auf 7");
  assert.equal(SlotMachine.effectiveCount({ number: 3, symbol: "totenkopf" }), 7, "Totenkopf = 7");
  assert.equal(SlotMachine.effectiveCount(null), 0);
});

test("spin erzeugt drei Walzen und startet Runde 1", () => {
  const state = SlotMachine.createState();
  // Walze 1: Zahl 4 (0.5), kein Symbol (0.5) -> 4 Spiele
  // Walze 2: Zahl 7 (0.99), Bombe (0.70) -> 0 Spiele
  // Walze 3: Zahl 2 (0.2), Komet (0.90) -> 4 Spiele
  const random = sequenceRandom([0.5, 0.5, 0.99, 0.70, 0.2, 0.90]);
  const result = SlotMachine.spin(state, 1000, random);
  assert.equal(result.ok, true);
  assert.equal(result.jackpot, false);
  assert.equal(state.phase, "active");
  assert.equal(state.roundIndex, 0);
  assert.equal(state.roundEndsAt, 1000 + SlotMachine.ROUND_SECONDS);
  assert.equal(state.reels.length, 3);
  assert.equal(SlotMachine.effectiveCount(state.reels[0]), 4);
  assert.equal(SlotMachine.effectiveCount(state.reels[1]), 0, "Bombe auf Walze 2");
  assert.equal(SlotMachine.effectiveCount(state.reels[2]), 4, "2 + Komet = 4");
  assert.equal(state.spins, 1);
});

test("Totenkopf auf einer Walze loest den Jackpot aus (alle Runden 7)", () => {
  const state = SlotMachine.createState();
  // Walze 1: Zahl 3, kein Symbol; Walze 2: Zahl 5, Totenkopf (0.97); Walze 3: Zahl 1, none
  const random = sequenceRandom([0.4, 0.5, 0.7, 0.97, 0.1, 0.5]);
  const result = SlotMachine.spin(state, 1000, random);
  assert.equal(result.jackpot, true);
  assert.equal(state.lastJackpot, true);
  for (const reel of state.reels) {
    assert.equal(reel.symbol, "totenkopf");
    assert.equal(reel.number, 7);
    assert.equal(SlotMachine.effectiveCount(reel), 7);
  }
});

test("canSpin sperrt waehrend aktiver Dreh, bei SLOT BOT und bei zu wenig Scribs", () => {
  const state = SlotMachine.createState();
  assert.equal(SlotMachine.canSpin(state, 1000).ok, true);
  assert.equal(SlotMachine.canSpin(state, 10).ok, false, "zu wenig Scribs");
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  assert.equal(SlotMachine.canSpin(state, 1000).ok, false, "Dreh laeuft");
  const state2 = SlotMachine.createState();
  SlotMachine.setSlotBot(state2, true);
  assert.equal(SlotMachine.canSpin(state2, 1000).ok, false, "SLOT BOT hält die Kutte");
});

test("tick schaltet Runden weiter und laesst den Dreh nach drei Runden ablaufen", () => {
  const state = SlotMachine.createState();
  SlotMachine.spin(state, 0, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  const roundSeconds = SlotMachine.ROUND_SECONDS;
  // Noch innerhalb Runde 1
  const early = SlotMachine.tick(state, roundSeconds - 1);
  assert.equal(early.advanced, false);
  assert.equal(early.expired, false);
  assert.equal(state.roundIndex, 0);
  // Rundenwechsel zu Runde 2
  const second = SlotMachine.tick(state, roundSeconds);
  assert.equal(second.advanced, true);
  assert.equal(state.roundIndex, 1);
  assert.equal(state.roundEndsAt, 2 * roundSeconds);
  // Runde 3
  SlotMachine.tick(state, 2 * roundSeconds);
  assert.equal(state.roundIndex, 2);
  // Ablauf nach Runde 3
  const end = SlotMachine.tick(state, 3 * roundSeconds);
  assert.equal(end.expired, true);
  assert.equal(state.phase, "expired");
  // Spaeteres Tick bleibt expired
  assert.equal(SlotMachine.tick(state, 99 * roundSeconds).expired, true);
});

test("togglePick begrenzt auf die Runden-Zahl und kann abwaehlen", () => {
  const state = SlotMachine.createState();
  // Alle Walzen Zahl 2, kein Symbol -> 2 Spiele pro Runde
  SlotMachine.spin(state, 0, sequenceRandom([0.2, 0.5, 0.2, 0.5, 0.2, 0.5]));
  assert.equal(SlotMachine.roundCount(state), 2);
  const games = ["prime-mate", "astro", "chaos-cruiser"];
  assert.equal(SlotMachine.togglePick(state, "prime-mate", games).ok, true);
  assert.equal(SlotMachine.togglePick(state, "astro", games).ok, true);
  const third = SlotMachine.togglePick(state, "chaos-cruiser", games);
  assert.equal(third.ok, false, "Limit erreicht");
  assert.match(third.reason, /nur 2 Spiele/);
  // Abwaehlen macht Platz
  assert.equal(SlotMachine.togglePick(state, "prime-mate", games).picked, false);
  assert.equal(SlotMachine.togglePick(state, "chaos-cruiser", games).ok, true);
  assert.deepEqual(SlotMachine.roundPicks(state), ["astro", "chaos-cruiser"]);
  // Unbekanntes Spiel
  assert.equal(SlotMachine.togglePick(state, "gibts-nicht", games).ok, false);
});

test("togglePick ist ohne aktiven Dreh und im SLOT-BOT-Modus gesperrt", () => {
  const state = SlotMachine.createState();
  assert.equal(SlotMachine.togglePick(state, "astro", ["astro"]).ok, false, "kein Dreh");
  SlotMachine.spin(state, 0, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  SlotMachine.setSlotBot(state, true);
  const result = SlotMachine.togglePick(state, "astro", ["astro"]);
  assert.equal(result.ok, false);
  assert.match(result.reason, /SLOT BOT/);
});

test("unlockedGameIds liefert die Picks der aktuellen Runde", () => {
  const state = SlotMachine.createState();
  SlotMachine.spin(state, 0, sequenceRandom([0.9, 0.5, 0.9, 0.5, 0.9, 0.5]));
  SlotMachine.togglePick(state, "astro", ["astro", "rat-aim"]);
  SlotMachine.togglePick(state, "rat-aim", ["astro", "rat-aim"]);
  const unlocked = SlotMachine.unlockedGameIds(state);
  assert.equal(unlocked.has("astro"), true);
  assert.equal(unlocked.has("rat-aim"), true);
  assert.equal(unlocked.has("nagelbrett"), false);
  // Nach Rundenwechsel sind die Picks der neuen Runde leer
  SlotMachine.tick(state, SlotMachine.ROUND_SECONDS);
  assert.equal(SlotMachine.unlockedGameIds(state).size, 0);
});

test("autoPick fuellt bis zur Runden-Zahl (SLOT BOT)", () => {
  const state = SlotMachine.createState();
  SlotMachine.setSlotBot(state, true);
  // Walzen: 3, 1, 7 (je ohne Symbol)
  SlotMachine.spin(state, 0, sequenceRandom([0.4, 0.5, 0.1, 0.5, 0.99, 0.5]));
  assert.equal(SlotMachine.roundCount(state), 3);
  const games = ["a", "b", "c", "d", "e", "f", "g"];
  const chosen = SlotMachine.autoPick(state, games, sequenceRandom([0.1, 0.9, 0.3, 0.7, 0.5, 0.2, 0.8]));
  assert.equal(chosen.length, 3);
  assert.equal(SlotMachine.roundPicks(state).length, 3);
  // Zweiter Aufruf: Limit erreicht, nichts mehr
  assert.equal(SlotMachine.autoPick(state, games, Math.random).length, 0);
});

test("getSnapshot liefert alle Anzeige-Werte", () => {
  const state = SlotMachine.createState();
  SlotMachine.spin(state, 100, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  SlotMachine.togglePick(state, "astro", ["astro"]);
  const snap = SlotMachine.getSnapshot(state, 130);
  assert.equal(snap.phase, "active");
  assert.equal(snap.reels.length, 3);
  assert.equal(snap.roundIndex, 0);
  assert.equal(snap.roundsTotal, 3);
  assert.equal(snap.secondsLeft, SlotMachine.ROUND_SECONDS - 30);
  assert.equal(snap.count, 4, "Zahl 4 ohne Symbol");
  assert.deepEqual(snap.picks, ["astro"]);
  assert.equal(snap.slotBot, false);
  assert.equal(snap.spinCost, SlotMachine.SPIN_COST);
  assert.equal(snap.canSpinManual, false, "Dreh laeuft");
  // Nach Ablauf
  SlotMachine.tick(state, 100 + 3 * SlotMachine.ROUND_SECONDS);
  const expired = SlotMachine.getSnapshot(state, 99999);
  assert.equal(expired.phase, "expired");
  assert.equal(expired.canSpinManual, true);
  assert.equal(expired.secondsLeft, 0);
});

test("spin ueberspringt fuehrende Nieten-Runden (0 Spiele)", () => {
  const state = SlotMachine.createState();
  // Walze 1: Bombe -> 0 (Niete), Walze 2: 4, Walze 3: 2
  const random = sequenceRandom([0.5, 0.70, 0.5, 0.5, 0.2, 0.5]);
  const result = SlotMachine.spin(state, 1000, random);
  assert.equal(result.ok, true);
  assert.equal(result.skipped, 1, "eine Nieten-Runde uebersprungen");
  assert.equal(result.expired, false);
  assert.equal(state.phase, "active");
  assert.equal(state.roundIndex, 1, "startet direkt in Runde 2");
  assert.equal(state.roundEndsAt, 1000 + SlotMachine.ROUND_SECONDS, "volle Rundenzeit ab Dreh");
  assert.equal(SlotMachine.roundCount(state), 4);
});

test("spin ueberspringt auch Strahlung auf einer 1 (ergibt 0)", () => {
  const state = SlotMachine.createState();
  // Walze 1: Zahl 1 + Strahlung -> 0, Walze 2+3: 4 ohne Symbol
  const random = sequenceRandom([0.1, 0.80, 0.5, 0.5, 0.5, 0.5]);
  const result = SlotMachine.spin(state, 1000, random);
  assert.equal(SlotMachine.effectiveCount(state.reels[0]), 0);
  assert.equal(result.skipped, 1);
  assert.equal(state.roundIndex, 1);
  assert.equal(state.phase, "active");
});

test("spin mit drei Nieten ist sofort abgelaufen und neu ziehbar", () => {
  const state = SlotMachine.createState();
  // Alle drei Walzen Bombe -> 0 Spiele in allen Runden
  const random = sequenceRandom([0.5, 0.70, 0.5, 0.70, 0.5, 0.70]);
  const result = SlotMachine.spin(state, 1000, random);
  assert.equal(result.skipped, 3);
  assert.equal(result.expired, true);
  assert.equal(state.phase, "expired", "nichts zu spielen — Dreh sofort vorbei");
  assert.equal(SlotMachine.roundCount(state), 0);
  assert.deepEqual(SlotMachine.roundPicks(state), []);
  assert.equal(SlotMachine.canSpin(state, 1000).ok, true, "sofort neu ziehen erlaubt");
  const snapshot = SlotMachine.getSnapshot(state, 1000);
  assert.equal(snapshot.phase, "expired");
  assert.equal(snapshot.secondsLeft, 0);
  // tick bleibt expired und haengt nicht
  assert.equal(SlotMachine.tick(state, 1000 + 99 * SlotMachine.ROUND_SECONDS).expired, true);
});

test("tick ueberspringt Nieten-Runden ohne Wartezeit", () => {
  const state = SlotMachine.createState();
  // Walzen: 4, Bombe (0), 5
  const random = sequenceRandom([0.5, 0.5, 0.5, 0.70, 0.7, 0.5]);
  SlotMachine.spin(state, 0, random);
  const roundSeconds = SlotMachine.ROUND_SECONDS;
  assert.equal(state.roundIndex, 0);
  // Rundenwechsel nach Runde 1: Runde 2 ist eine Niete und faellt aus,
  // es geht sofort mit Runde 3 weiter (volle 60 s ab dem Wechsel).
  const second = SlotMachine.tick(state, roundSeconds);
  assert.equal(second.advanced, true);
  assert.equal(second.skipped, 1);
  assert.equal(second.expired, false);
  assert.equal(state.roundIndex, 2);
  assert.equal(state.roundEndsAt, 2 * roundSeconds);
  assert.equal(SlotMachine.roundCount(state), 5);
  // Innerhalb Runde 3 passiert nichts.
  assert.equal(SlotMachine.tick(state, 2 * roundSeconds - 1).advanced, false);
  // Ablauf nach Runde 3.
  const end = SlotMachine.tick(state, 2 * roundSeconds);
  assert.equal(end.expired, true);
  assert.equal(state.phase, "expired");
});

test("tick ueberspringt Nieten am Ende und laesst den Dreh frueher ablaufen", () => {
  const state = SlotMachine.createState();
  // Walzen: 4, 5, Bombe (0)
  const random = sequenceRandom([0.5, 0.5, 0.7, 0.5, 0.5, 0.70]);
  SlotMachine.spin(state, 0, random);
  const roundSeconds = SlotMachine.ROUND_SECONDS;
  const second = SlotMachine.tick(state, roundSeconds);
  assert.equal(second.skipped, 0);
  assert.equal(state.roundIndex, 1);
  // Nach Runde 2 waere noch die Nieten-Runde 3 — der Dreh endet sofort
  // statt nach weiteren 60 s Wartezeit.
  const end = SlotMachine.tick(state, 2 * roundSeconds);
  assert.equal(end.advanced, true);
  assert.equal(end.skipped, 1);
  assert.equal(end.expired, true);
  assert.equal(state.phase, "expired");
});

test("Konstanten sind vernuenftig", () => {
  assert.equal(SlotMachine.ROUNDS_PER_SPIN, 3);
  assert.equal(SlotMachine.MAX_GAMES, 7);
  assert.ok(SlotMachine.SPIN_COST > 0);
  assert.ok(SlotMachine.ROUND_SECONDS > 0);
  const total = SlotMachine.OVERLAY_WEIGHTS.reduce((sum, entry) => sum + entry.weight, 0);
  assert.equal(total, 100, "Overlay-Gewichte summieren auf 100");
});

test("reelEffectText erklaert die Symbol-Wirkung auf den Roh-Wurf", () => {
  assert.equal(SlotMachine.reelEffectText({ number: 4, symbol: "none" }), "");
  assert.equal(SlotMachine.reelEffectText({ number: 4, symbol: "bombe" }), "Bombe: aus 4 wird 0");
  assert.equal(SlotMachine.reelEffectText({ number: 4, symbol: "strahlung" }), "Strahlung: 4 halbiert = 2");
  assert.equal(SlotMachine.reelEffectText({ number: 4, symbol: "komet" }), "Komet: 4 + 2 = 6");
  assert.equal(SlotMachine.reelEffectText({ number: 7, symbol: "totenkopf" }), "Totenkopf Jackpot: alle Runden 7");
  assert.equal(SlotMachine.reelEffectText(null), "");
});

test("getSnapshot liefert count und effect-Text pro Walze", () => {
  const state = SlotMachine.createState();
  // Walze 1: 4 ohne Symbol; Walze 2: 4 + Bombe; Walze 3: 4 + Strahlung.
  // Gleiche Roh-Zahl auf allen Walzen, verschiedene Wirkung.
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.70, 0.5, 0.80]));
  const snapshot = SlotMachine.getSnapshot(state, 1000);
  assert.equal(snapshot.reels[0].count, 4);
  assert.equal(snapshot.reels[0].effect, "");
  assert.equal(snapshot.reels[1].count, 0);
  assert.equal(snapshot.reels[1].effect, "Bombe: aus 4 wird 0");
  assert.equal(snapshot.reels[2].count, 2);
  assert.equal(snapshot.reels[2].effect, "Strahlung: 4 halbiert = 2");
});
