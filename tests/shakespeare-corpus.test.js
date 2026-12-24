const test = require("node:test");
const assert = require("node:assert/strict");
const Corpus = require("../shakespeare-corpus.js");
const CorpusData = require("../shakespeare-corpus-data.js");

// Kleiner synthetischer Korpus:
// Wörter: und(0), der(1), die(2)
// Szene 0 (Werk A, Akt 1, Szene 1): und x1, der x1  -> 2 Teile
// Szene 1 (Werk A, Akt 2, Szene 1): und x2, die x1  -> 3 Teile
function syntheticData() {
  return {
    WORDS: "und der die",
    SCENES: ["0 1", "0:2 2"],
    WORKS: [{ title: "Werk A", acts: [[0], [1]] }],
  };
}

test("Corpus-Parsing: Wörter, Szenen, Werke und Vorkommen", () => {
  const corpus = Corpus.createCorpus(syntheticData());
  assert.deepEqual(corpus.words, ["und", "der", "die"]);
  assert.equal(corpus.wordIndex.get("UND"), 0, "Lookup ueber Grossbuchstaben");
  assert.equal(corpus.scenes.length, 2);
  assert.equal(corpus.scenes[0].workIdx, 0);
  assert.equal(corpus.scenes[0].actIdx, 0);
  assert.equal(corpus.scenes[1].actIdx, 1);
  assert.deepEqual(corpus.scenes[1].entries, [[0, 2], [2, 1]]);
  assert.equal(corpus.scenes[1].pieces, 3);
  assert.equal(corpus.works[0].title, "Werk A");
  assert.equal(corpus.works[0].pieces, 5);
  assert.equal(corpus.totalPieces, 5);
  // Vorkommen in kanonischer Reihenfolge
  assert.deepEqual(corpus.occurrences[0], [[0, 1], [1, 2]]);
  assert.deepEqual(corpus.occurrences[1], [[0, 1]]);
  assert.deepEqual(corpus.occurrences[2], [[1, 1]]);
});

test("Corpus-Parsing: Cache liefert bei gleichen Daten dasselbe Objekt", () => {
  const data = syntheticData();
  const first = Corpus.createCorpus(data);
  const second = Corpus.createCorpus(data);
  assert.equal(first, second, "Parse-Cache greift");
});

test("recordWord: fuellt das erste offene Vorkommen in Reihenfolge", () => {
  const corpus = Corpus.createCorpus(syntheticData());
  const progress = Corpus.createProgress(corpus);

  // 1. UND -> Szene 0 (dort braucht es 1x)
  const first = Corpus.recordWord(progress, corpus, "UND");
  assert.equal(first.status, "filled");
  assert.equal(first.sceneIdx, 0);
  assert.equal(first.filled, 1);
  assert.equal(first.required, 1);
  assert.equal(progress.totalFilled, 1);
  assert.equal(progress.sceneFilled[0], 1);
  assert.equal(progress.workFilled[0], 1);

  // 2. UND -> Szene 0 ist voll, weiter zu Szene 1 (dort 2x noetig)
  const second = Corpus.recordWord(progress, corpus, "UND");
  assert.equal(second.sceneIdx, 1);
  assert.equal(second.filled, 1);
  assert.equal(second.required, 2);
  assert.equal(second.sceneComplete, false);

  // 3. UND -> Szene 1 zweites Vorkommen
  const third = Corpus.recordWord(progress, corpus, "UND");
  assert.equal(third.sceneIdx, 1);
  assert.equal(third.filled, 2);
  assert.equal(progress.totalFilled, 3);

  // 4. UND -> alle Vorkommen voll -> complete + Extra zaehlen
  const fourth = Corpus.recordWord(progress, corpus, "UND");
  assert.equal(fourth.status, "complete");
  assert.equal(progress.extras, 1);
  assert.equal(progress.totalFilled, 3, "Extras zaehlen nicht zum Fortschritt");
});

test("recordWord: unbekannte Wörter liefern null", () => {
  const corpus = Corpus.createCorpus(syntheticData());
  const progress = Corpus.createProgress(corpus);
  assert.equal(Corpus.recordWord(progress, corpus, "PENTAKEL"), null);
  assert.equal(progress.totalFilled, 0);
});

test("recordWord: Szenen-Abschluss wird erkannt", () => {
  const corpus = Corpus.createCorpus(syntheticData());
  const progress = Corpus.createProgress(corpus);
  Corpus.recordWord(progress, corpus, "UND"); // Szene 0: und
  const derEvent = Corpus.recordWord(progress, corpus, "DER");
  assert.equal(derEvent.sceneIdx, 0);
  assert.equal(derEvent.sceneComplete, true, "Szene 0 nach und+der vollstaendig");
  assert.equal(progress.sceneFilled[0], 2);
});

test("Fortschritt: Prozent, Formatierung und Overview", () => {
  const corpus = Corpus.createCorpus(syntheticData());
  const progress = Corpus.createProgress(corpus);
  Corpus.recordWord(progress, corpus, "UND");

  assert.equal(Corpus.percent(1, 5), 20);
  assert.equal(Corpus.formatPercent(20), "20,000000 %");
  assert.equal(Corpus.formatPercent(0.000154), "0,000154 %");
  assert.equal(Corpus.formatCount(647914), "647.914");
  assert.equal(Corpus.formatCount(0), "0");

  const overview = Corpus.getOverview(progress, corpus);
  assert.equal(overview.totalFilled, 1);
  assert.equal(overview.totalPieces, 5);
  assert.equal(overview.percent, 20);
  assert.equal(overview.works.length, 1);
  assert.equal(overview.works[0].filled, 1);
  assert.equal(overview.works[0].pieces, 5);
  assert.equal(overview.works[0].scenes.length, 2);
  assert.equal(overview.works[0].scenes[0].filled, 1);
  assert.equal(overview.works[0].scenes[1].filled, 0);

  // filledInScene
  assert.equal(Corpus.filledInScene(progress, 0, 0), 1);
  assert.equal(Corpus.filledInScene(progress, 0, 1), 0);
  assert.equal(Corpus.filledInScene(progress, 1, 0), 0);
});

test("Echter Korpus: 38 Werke, 792 Szenen, 719.295 Puzzle-Teile", () => {
  const corpus = Corpus.createCorpus(CorpusData);
  assert.equal(corpus.works.length, 38);
  assert.equal(corpus.scenes.length, 792);
  assert.equal(corpus.words.length, 40857);
  assert.equal(corpus.totalPieces, 719295);
  assert.equal(corpus.works[0].title, "Der Sturm");
  assert.equal(corpus.works[37].title, "Perikles");
  assert.ok(corpus.works.every((work) => work.pieces > 0), "jedes Werk hat Teile");

  // Ein echtes Wort schreiben
  const progress = Corpus.createProgress(corpus);
  const event = Corpus.recordWord(progress, corpus, "UND");
  assert.equal(event.status, "filled");
  assert.equal(progress.totalFilled, 1);
  const overview = Corpus.getOverview(progress, corpus);
  assert.ok(overview.percent > 0 && overview.percent < 0.001, "winziger Anfangsfortschritt");
  assert.match(Corpus.formatPercent(overview.percent), /^0,0001\d\d %$/);
});
