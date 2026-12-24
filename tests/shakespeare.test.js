const test = require("node:test");
const assert = require("node:assert/strict");
const ShakespeareGame = require("../shakespeare.js");
const BettingGame = require("../betting.js");

// Baut eine RNG-Folge, die der Reihe nach die gewünschten Buchstaben liefert
// (Mitte des kumulativen Gewichtsfensters des Buchstabens).
function riggedRandom(letters) {
  const cumulative = [];
  let total = 0;
  for (const [letter, weight] of ShakespeareGame.LETTER_WEIGHTS) {
    total += weight;
    cumulative.push([letter, total]);
  }
  const valueFor = (letter) => {
    const index = cumulative.findIndex(([name]) => name === letter);
    assert.ok(index >= 0, `Unbekannter Buchstabe ${letter}`);
    const previous = index === 0 ? 0 : cumulative[index - 1][1];
    const limit = cumulative[index][1];
    return (previous + limit) / 2 / total;
  };
  const queue = [...letters];
  return () => (queue.length > 0 ? valueFor(queue.shift()) : 0.5);
}

// Initialisiert das Spiel auf startedAt = 0, ohne Buchstaben zu erzeugen.
function freshGame(letters) {
  const state = ShakespeareGame.createShakespeareGame(riggedRandom(letters));
  ShakespeareGame.tick(state, 0);
  return state;
}

test("Wörterbuch: A-Z plus Ä/Ö/Ü, 3 bis 16 Buchstaben, dedupliziert, Ritual-Begriffe dabei", () => {
  assert.equal(ShakespeareGame.MIN_WORD_LENGTH, 3);
  assert.ok(ShakespeareGame.DICTIONARY.length > 40000, "grosses Woerterbuch eingebunden");
  assert.equal(new Set(ShakespeareGame.DICTIONARY).size, ShakespeareGame.DICTIONARY.length);
  for (const word of ShakespeareGame.DICTIONARY) {
    assert.match(word, /^[A-ZÄÖÜ]{3,16}$/);
  }
  assert.ok(ShakespeareGame.WORD_SET.has("UND"));
  assert.ok(ShakespeareGame.WORD_SET.has("TEUFEL"));
  assert.ok(ShakespeareGame.WORD_SET.has("PENTAKEL"), "Ritual-Begriff aus dem Built-in-Schatz");
  assert.ok(ShakespeareGame.WORD_SET.has("HUND"));
  assert.ok(ShakespeareGame.WORD_SET.has("SEI"), "SEI aus dem grossen Woerterbuch");
  assert.ok(ShakespeareGame.WORD_SET.has("KÖNIG"), "Umlaut-Wort aus dem grossen Woerterbuch");
  assert.ok(ShakespeareGame.WORD_SET.has("GROSS"), "ß wird als SS geschrieben");
  assert.equal(ShakespeareGame.WORD_SET.has("HUN"), false);
});

test("pickLetter: gewichteter Wurf ist mit rigged RNG deterministisch", () => {
  assert.equal(ShakespeareGame.pickLetter(() => 0), "E");
  assert.equal(ShakespeareGame.pickLetter(() => 0.9999999), "Q");
  const random = riggedRandom(["U", "N", "D"]);
  assert.equal(ShakespeareGame.pickLetter(random), "U");
  assert.equal(ShakespeareGame.pickLetter(random), "N");
  assert.equal(ShakespeareGame.pickLetter(random), "D");
});

test("tick: acht Buchstaben pro Sekunde, Catch-up auf vierzig begrenzt", () => {
  // Dauer-E ist wortfrei (kein Wörterbuch-Wort besteht nur aus E).
  const state = ShakespeareGame.createShakespeareGame(() => 0);
  assert.deepEqual(ShakespeareGame.tick(state, 100), []);
  assert.equal(state.startedAt, 100);
  assert.equal(state.letterCount, 0);

  assert.deepEqual(ShakespeareGame.tick(state, 100.1), [], "unter 0,125 s: noch nichts");
  assert.equal(state.letterCount, 0);

  assert.deepEqual(ShakespeareGame.tick(state, 100.125), []);
  assert.equal(state.letterCount, 1, "nach 0,125 s ein Buchstabe");

  ShakespeareGame.tick(state, 101);
  assert.equal(state.letterCount, 8, "volle Sekunde: acht Buchstaben");

  ShakespeareGame.tick(state, 200);
  assert.equal(state.letterCount, 48, "Catch-up auf MAX_CATCHUP begrenzt");

  assert.deepEqual(ShakespeareGame.tick(state, Number.NaN), []);
  assert.equal(ShakespeareGame.tick(Object.assign({}, state, { startedAt: null }), 5).length, 0);
});

test("Suffix-Matching: langes Wort schlägt kürzeres Suffix, Event mit Gap", () => {
  const state = freshGame(["X", "H", "U", "N", "D"]);
  assert.equal(ShakespeareGame.pushLetter(state, 1), null);
  assert.equal(ShakespeareGame.pushLetter(state, 2), null);
  assert.equal(ShakespeareGame.pushLetter(state, 3), null);
  assert.equal(ShakespeareGame.pushLetter(state, 4), null, "HUN ist kein Wort");
  const event = ShakespeareGame.pushLetter(state, 5);
  assert.ok(event, "HUND wird gefunden");
  assert.equal(event.word, "HUND", "longest Suffix zuerst, nicht UND");
  assert.equal(event.at, 5);
  assert.equal(event.gap, 5, "Gap ab Spielstart");
  assert.equal(state.wordCount, 1);
  // Die letzten vier Stream-Token tragen die Wort-Markierung, das X davor nicht.
  const marked = state.stream.slice(-4);
  assert.ok(marked.every((token) => token.word === "HUND"));
  assert.equal(state.stream[0].letter, "X");
  assert.equal(state.stream[0].word, null);
});

test("Wort-Event: Puffer-Reset verhindert Doppel-Auslösung, Gap-Kette stimmt", () => {
  const state = freshGame(["U", "N", "D", "U", "N", "D"]);
  const first = ShakespeareGame.pushLetter(state, 1);
  assert.equal(first, null);
  ShakespeareGame.pushLetter(state, 2);
  const second = ShakespeareGame.pushLetter(state, 3);
  assert.equal(second.word, "UND");
  assert.equal(second.gap, 3);
  assert.deepEqual(state.buffer, [], "Puffer nach Wort geleert");

  // Gleiche Buchstaben wiederholen loest ein zweites, eigenstaendiges Wort aus.
  ShakespeareGame.pushLetter(state, 10);
  ShakespeareGame.pushLetter(state, 11);
  const third = ShakespeareGame.pushLetter(state, 12);
  assert.equal(third.word, "UND");
  assert.equal(third.gap, 9, "Gap ab letztem Wort (12 - 3)");
  assert.equal(state.wordCount, 2);
  assert.equal(ShakespeareGame.averageGap(state), 6);
});

test("MIN_WORD_LENGTH: zwei Buchstaben lösen nie ein Wort aus", () => {
  assert.equal(ShakespeareGame.matchWord(["U", "N"]), null);
  assert.equal(ShakespeareGame.matchWord(["X", "U", "N"]), null, "Suffix UN zu kurz, XUN kein Wort");
  assert.equal(ShakespeareGame.matchWord(["T", "E", "U", "F", "E", "L"]), "TEUFEL");
  assert.equal(ShakespeareGame.matchWord([]), null);
  for (const word of ShakespeareGame.DICTIONARY) {
    assert.ok(word.length >= ShakespeareGame.MIN_WORD_LENGTH);
  }
});

test("Snapshot: Form, pending wird geleert, Chain-Limit eingehalten", () => {
  const state = freshGame(["U", "N", "D"]);
  ShakespeareGame.pushLetter(state, 1);
  ShakespeareGame.pushLetter(state, 2);
  ShakespeareGame.pushLetter(state, 3);

  const snapshot = ShakespeareGame.getSnapshot(state, 5);
  assert.equal(snapshot.wordCount, 1);
  assert.equal(snapshot.letterCount, 3);
  assert.equal(snapshot.lastWord.word, "UND");
  assert.equal(snapshot.lastGap, 3);
  assert.equal(snapshot.averageGap, 3);
  assert.equal(snapshot.secondsSinceWord, 2, "5 - 3");
  assert.equal(snapshot.buffer, "");
  assert.deepEqual(snapshot.pending, [
    { letter: "U", monkey: 0 },
    { letter: "N", monkey: 1 },
    { letter: "D", monkey: 2 },
  ]);
  assert.equal(snapshot.stream.length, 3);
  assert.ok(snapshot.stream.every((token) => token.word === "UND"));
  assert.equal(snapshot.umlautHits, 0);
  assert.deepEqual(snapshot.topWords, [["UND", 1]]);
  assert.deepEqual(snapshot.recentWords, [{ word: "UND", gap: 3 }]);
  assert.equal(snapshot.wordsPerMinute, 12, "1 Wort in 5 s seit Spielstart");

  const drained = ShakespeareGame.getSnapshot(state, 5);
  assert.deepEqual(drained.pending, [], "pending wird beim Snapshot geleert");

  // Chain-Limit: wortfreie Buchstaben (Dauer-E) kappen den Stream.
  const long = ShakespeareGame.createShakespeareGame(() => 0);
  ShakespeareGame.tick(long, 0);
  const overflow = ShakespeareGame.CHAIN_LIMIT + 60;
  for (let index = 1; index <= overflow; index += 1) {
    ShakespeareGame.pushLetter(long, index);
  }
  assert.equal(long.letterCount, overflow);
  assert.equal(long.stream.length, ShakespeareGame.CHAIN_LIMIT);
  assert.equal(ShakespeareGame.getSnapshot(long, overflow + 1).stream.length, ShakespeareGame.CHAIN_LIMIT);
});

test("Betting: resolveShakespeareWord gewinnt je nach vergangener Zeit", () => {
  const store = BettingGame.createStore(null);
  const placed = store.placeBet({
    marketId: "shakespeare-word-time",
    selection: "2to3",
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(placed.ok, true);
  assert.equal(store.getState().balance, 990);
  assert.equal(store.hasOpen("shakespeare-word-time"), true);

  // Kategorie-Sperre: keine zweite Wette, solange diese offen ist.
  const blocked = store.placeBet({
    marketId: "shakespeare-word-time",
    selection: "lt05",
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "market-busy");

  const settled = store.resolveShakespeareWord(1002.5, "UND");
  assert.equal(settled, 1, "elapsed 2,5 s liegt in 2to3");
  const history = store.getState().history;
  assert.equal(history.length, 1);
  assert.equal(history[0].result, "win");
  assert.equal(history[0].payout, Math.round(10 * 7.4));
  assert.match(history[0].note, /UND/);
  assert.equal(store.getState().balance, 990 + Math.round(10 * 7.4));
  assert.equal(store.hasOpen("shakespeare-word-time"), false, "Kategorie nach Abrechnung wieder frei");
});

test("Betting: Range-Grenzen (untere inklusive, obere exklusive)", () => {
  const cases = [
    { selection: "lt05", elapsed: 0.4, result: "win" },
    { selection: "lt05", elapsed: 0.5, result: "loss" },
    { selection: "05to1", elapsed: 0.5, result: "win" },
    { selection: "05to1", elapsed: 1, result: "loss" },
    { selection: "2to3", elapsed: 2, result: "win" },
    { selection: "2to3", elapsed: 3, result: "loss" },
    { selection: "gt3", elapsed: 3, result: "win" },
    { selection: "gt3", elapsed: 70, result: "win" },
  ];
  for (const { selection, elapsed, result } of cases) {
    const store = BettingGame.createStore(null);
    const placed = store.placeBet({
      marketId: "shakespeare-word-time",
      selection,
      stake: 10,
      placedAt: 1000,
    });
    assert.equal(placed.ok, true);
    store.resolveShakespeareWord(1000 + elapsed, "UND");
    const entry = store.getState().history[0];
    assert.equal(entry.result, result, `${selection} bei ${elapsed}s`);
    if (result === "loss") {
      assert.equal(store.getState().entropyProofs, 1, "Verlust zaehlt als Entropie-Beweis");
    }
  }
});

test("Betting: unterbrochene Sitzung über 75 s wird erstattet", () => {
  const store = BettingGame.createStore(null);
  store.placeBet({
    marketId: "shakespeare-word-time",
    selection: "gt3",
    stake: 25,
    placedAt: 1000,
  });
  assert.equal(store.getState().balance, 975);
  const settled = store.resolveShakespeareWord(1076, "UND");
  assert.equal(settled, 1);
  const entry = store.getState().history[0];
  assert.equal(entry.result, "refund", "elapsed 76 s > 75 s: Refund statt Gewinn");
  assert.equal(entry.payout, 25);
  assert.equal(store.getState().balance, 1000, "Einsatz zurückerstattet");
});

test("Betting: Kombi-Schenkel auf den Shakespeare-Markt wird mit abgerechnet", () => {
  const store = BettingGame.createStore(null);
  // Zweiter Markt fuer die Kombi: killcoin-side (eigene Kategorie).
  const combo = store.placeComboBet({
    legs: [
      { marketId: "shakespeare-word-time", selection: "lt05" },
      { marketId: "killcoin-side", selection: "left" },
    ],
    stake: 10,
    placedAt: 1000,
  });
  assert.equal(combo.ok, true);
  assert.equal(store.getState().balance, 990);

  // Shakespeare-Schenkel gewinnt (elapsed 0,25 s), Kombi bleibt offen.
  store.resolveShakespeareWord(1000.25, "UND");
  const open = store.getState().bets.find((bet) => bet.kind === "combo");
  assert.ok(open, "Kombi noch offen");
  assert.equal(open.legs.find((leg) => leg.market === "shakespeare-word-time").status, "won");
  assert.equal(open.legs.find((leg) => leg.market === "killcoin-side").status, "open");
});

test("Wörterbuch: häufige Wörter wie RUND schlagen kürzere Suffixe (Regression)", () => {
  // Regression: Vorher fehlte RUND im Wörterbuch, sodass bei "...RUND" nur
  // UND gefunden wurde. Lange Suffixe muessen immer zuerst geprüft werden.
  assert.ok(ShakespeareGame.WORD_SET.has("RUND"));
  assert.ok(ShakespeareGame.WORD_SET.has("WIRD"));
  assert.ok(ShakespeareGame.WORD_SET.has("WENN"));
  assert.equal(ShakespeareGame.matchWord(["R", "U", "N", "D"]), "RUND");
  assert.equal(ShakespeareGame.matchWord(["U", "N", "D"]), "UND");
  assert.equal(ShakespeareGame.matchWord(["X", "R", "U", "N", "D"]), "RUND");
});

test("Wörterbuch: SEI und andere Woerterbuch-Woerter werden erkannt (Regression)", () => {
  // Regression: SEI kam im Buchstabenstrom vor, wurde aber vom kleinen
  // Built-in-Wörterbuch nicht erkannt. Das grosse Wörterbuch kennt es.
  assert.equal(ShakespeareGame.matchWord(["S", "E", "I"]), "SEI");
  assert.equal(ShakespeareGame.matchWord(["G", "L", "A", "S"]), "GLAS");
  assert.equal(ShakespeareGame.matchWord(["X", "S", "E", "I"]), "SEI", "Suffix-Matching");

  // Auch im laufenden Spiel: S, E, I als Buchstabenfolge loest ein Wort-Event aus.
  const state = freshGame(["S", "E", "I"]);
  assert.equal(ShakespeareGame.pushLetter(state, 1), null);
  assert.equal(ShakespeareGame.pushLetter(state, 2), null);
  const event = ShakespeareGame.pushLetter(state, 3);
  assert.ok(event, "SEI wird beim Tippen gefunden");
  assert.equal(event.word, "SEI");
  assert.equal(state.wordCount, 1);
});

test("Umlaut-Wörter: KÖNIG wird getippt, erkannt und als Umlaut-Treffer gezählt", () => {
  const state = freshGame(["K", "Ö", "N", "I", "G"]);
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(ShakespeareGame.pushLetter(state, index), null);
  }
  const event = ShakespeareGame.pushLetter(state, 5);
  assert.ok(event, "KÖNIG wird gefunden");
  assert.equal(event.word, "KÖNIG");
  const snapshot = ShakespeareGame.getSnapshot(state, 6);
  assert.equal(snapshot.umlautHits, 1);
  assert.deepEqual(snapshot.topWords, [["KÖNIG", 1]]);
  assert.equal(snapshot.longestWord, "KÖNIG");
});

test("Affen-Beiträge: Round-robin-Tippzuordnung und Statistik pro Affe", () => {
  const state = freshGame(["U", "N", "D", "E", "E", "E"]);
  const first = ShakespeareGame.pushLetter(state, 1);
  assert.equal(first, null);
  ShakespeareGame.pushLetter(state, 2);
  const event = ShakespeareGame.pushLetter(state, 3);
  assert.equal(event.word, "UND");
  assert.equal(event.byMonkey, 2, "D kam von Affe III (Index 2)");

  // Drei weitere Buchstaben (E) fuellen die Round-robin-Reihe auf.
  ShakespeareGame.pushLetter(state, 4);
  ShakespeareGame.pushLetter(state, 5);
  ShakespeareGame.pushLetter(state, 6);

  const snapshot = ShakespeareGame.getSnapshot(state, 6);
  assert.deepEqual(
    snapshot.monkeyStats.map((stats) => stats.letters),
    [2, 1, 1, 1, 1],
    "Affe I tippt den 1. und 6. Buchstaben",
  );
  assert.deepEqual(
    snapshot.monkeyStats.map((stats) => stats.wordLetters),
    [1, 1, 1, 0, 0],
    "U, N, D landeten im Wort UND",
  );
  assert.deepEqual(
    snapshot.monkeyStats.map((stats) => stats.wordsCompleted),
    [0, 0, 1, 0, 0],
    "Nur Affe III vollendete ein Wort",
  );
  assert.deepEqual(
    snapshot.monkeyStats.map((stats) => stats.wordsContributed),
    [1, 1, 1, 0, 0],
    "Affen I-III trugen je einen Buchstaben zu UND bei",
  );
  assert.equal(snapshot.distinctWords, 1);
  assert.equal(snapshot.longestWord, "UND");
  assert.equal(snapshot.stream[0].monkey, 0, "Stream-Token tragen ihren Affen");
});

test("Wort-Kontingent: kurze Woerter 3x, mittlere 10x, lange ohne Limit", () => {
  assert.equal(ShakespeareGame.wordQuota("SEE"), 3);
  assert.equal(ShakespeareGame.wordQuota("HUND"), 3);
  assert.equal(ShakespeareGame.wordQuota("TEUFEL"), 10);
  assert.equal(ShakespeareGame.wordQuota("KÖNIG"), 10);
  assert.equal(ShakespeareGame.wordQuota("PENTAKEL"), Infinity);

  // matchWord mit Seen-Map: erschoepftes Kontingent -> null, kein Fallback
  assert.equal(ShakespeareGame.matchWord(["U", "N", "D"], new Map([["UND", 3]])), null);
  assert.equal(ShakespeareGame.matchWord(["U", "N", "D"], new Map([["UND", 2]])), "UND");
  assert.equal(ShakespeareGame.matchWord(["U", "N", "D"]), "UND", "ohne Seen-Map unveraendert");
  // SEIN erschoepft, Suffix EIN haette Kontingent -> trotzdem null (warten auf Laengeres)
  assert.equal(ShakespeareGame.matchWord(["S", "E", "I", "N"], new Map([["SEIN", 3]])), null);
});

test("Kontingent im Spiel: SEE wird nur dreimal erkannt, Puffer wartet danach", () => {
  const letters = [];
  for (let round = 0; round < 4; round += 1) {
    letters.push("S", "E", "E");
  }
  const state = freshGame(letters);
  const events = [];
  for (let index = 1; index <= letters.length; index += 1) {
    const event = ShakespeareGame.pushLetter(state, index);
    if (event) {
      events.push(event.word);
    }
  }
  assert.deepEqual(events, ["SEE", "SEE", "SEE"]);
  assert.equal(state.wordCount, 3);
  assert.equal(state.wordsSeen.get("SEE"), 3);
  assert.deepEqual(state.buffer, ["S", "E", "E"], "kein Puffer-Reset beim uebersprungenen Wort");
});

test("Kontingent im Spiel: mittleres Wort 10x, langes Wort ohne Limit", () => {
  const teufel = [];
  for (let round = 0; round < 11; round += 1) {
    teufel.push("T", "E", "U", "F", "E", "L");
  }
  const mid = freshGame(teufel);
  let midEvents = 0;
  for (let index = 1; index <= teufel.length; index += 1) {
    if (ShakespeareGame.pushLetter(mid, index)) {
      midEvents += 1;
    }
  }
  assert.equal(midEvents, 10, "TEUFEL (6 Buchstaben) nur zehn Mal");
  assert.equal(mid.wordsSeen.get("TEUFEL"), 10);

  const pentakel = [];
  for (let round = 0; round < 12; round += 1) {
    pentakel.push("P", "E", "N", "T", "A", "K", "E", "L");
  }
  const long = freshGame(pentakel);
  let longEvents = 0;
  for (let index = 1; index <= pentakel.length; index += 1) {
    if (ShakespeareGame.pushLetter(long, index)) {
      longEvents += 1;
    }
  }
  assert.equal(longEvents, 12, "PENTAKEL (8 Buchstaben) ohne Limit");
});

test("Cyber-Affen: organische Anatomie und Hardware-Implantate sind verdrahtet", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../shakespeare-view.js"), "utf8");
  assert.match(source, /MONKEY_FUR/);
  assert.match(source, /buildOrganicHand/);
  assert.match(source, /buildEye/);
  assert.match(source, /buildEar/);
  assert.match(source, /buildImplantPort/);
  assert.match(source, /buildChestUnit/);
  assert.match(source, /buildFoot/);
  assert.match(source, /buildTail/);
  assert.match(source, /cyber-face/);
  assert.match(source, /cyber-eyelid/);
  assert.match(source, /cyber-fur-tuft/);
  assert.match(source, /cyber-breathe/);
  const css = fs.readFileSync(require.resolve("../shakespeare.css"), "utf8");
  assert.match(css, /var\(--fur/);
  assert.match(css, /@keyframes monkey-blink/);
  assert.match(css, /@keyframes monkey-breathe/);
  assert.match(css, /@keyframes ear-twitch/);
  assert.match(css, /@keyframes tail-sway/);
});
