/*
 * shakespeare-corpus.js — Logik fuer das Shakespeare-Gesamtwerk-Puzzle.
 *
 * Die Affen schreiben durch Zufallstippen das komplette Werk nach: Jedes
 * Wort-Vorkommen im Korpus ist ein Puzzle-Teil. Wird ein Wort im
 * Buchstabenstrom erkannt, fuellt es das erste noch offene Vorkommen
 * dieses Worts (in kanonischer Reihenfolge Werk -> Akt -> Szene).
 *
 * Reine Logik ohne DOM. UMD: window.ShakespeareCorpus im Browser,
 * module.exports unter Node.
 */
(function attachShakespeareCorpus(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.ShakespeareCorpus = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createShakespeareCorpusModule() {
  "use strict";

  const PERCENT_DECIMALS = 6;

  // Parse-Cache: die Daten-Datei wird pro Seite einmal geparst; weitere
  // createCorpus-Aufrufe mit demselben Datenobjekt greifen auf den Cache zu.
  const parseCache = new WeakMap();

  function parseScene(sceneString) {
    const entries = [];
    let pieces = 0;
    if (sceneString) {
      for (const entry of sceneString.split(" ")) {
        if (!entry) {
          continue;
        }
        const parts = entry.split(":");
        const wordIdx = parseInt(parts[0], 36);
        const count = parts.length > 1 ? parseInt(parts[1], 10) : 1;
        entries.push([wordIdx, count]);
        pieces += count;
      }
    }
    return { entries, pieces };
  }

  function createCorpus(data) {
    if (!data || typeof data.WORDS !== "string" || !Array.isArray(data.SCENES) || !Array.isArray(data.WORKS)) {
      throw new Error("Ungültige Corpus-Daten.");
    }
    const cached = parseCache.get(data);
    if (cached) {
      return cached;
    }

    const words = data.WORDS.split(/\s+/).filter(Boolean);
    // Spiel-Events tragen GROSSBUCHSTABEN; der Korpus ist kleingeschrieben.
    const wordIndex = new Map();
    words.forEach((word, index) => wordIndex.set(word.toUpperCase(), index));

    // Szenen flach ablegen und Werke zuordnen.
    const scenes = [];
    const works = data.WORKS.map((work, workIdx) => {
      const sceneIdxs = [];
      work.acts.forEach((act, actIdx) => {
        act.forEach((sceneRef, sceneInAct) => {
          const parsed = parseScene(data.SCENES[sceneRef]);
          scenes.push({
            workIdx,
            actIdx,
            sceneInAct,
            entries: parsed.entries,
            pieces: parsed.pieces,
          });
          sceneIdxs.push(scenes.length - 1);
        });
      });
      return {
        title: work.title,
        sceneIdxs,
        pieces: sceneIdxs.reduce((sum, idx) => sum + scenes[idx].pieces, 0),
      };
    });

    // Vorkommen pro Wort in kanonischer Reihenfolge (Szenen-Reihenfolge).
    const occurrences = words.map(() => []);
    scenes.forEach((scene, sceneIdx) => {
      for (const [wordIdx, count] of scene.entries) {
        occurrences[wordIdx].push([sceneIdx, count]);
      }
    });

    const totalPieces = scenes.reduce((sum, scene) => sum + scene.pieces, 0);

    const corpus = {
      words,
      wordIndex,
      scenes,
      works,
      occurrences,
      totalPieces,
      totalWords: words.length,
    };
    parseCache.set(data, corpus);
    return corpus;
  }

  function createProgress(corpus) {
    return {
      corpus,
      // Wort-Index -> (Szene-Index -> geschriebene Anzahl)
      filled: new Map(),
      // Wort-Index -> naechster Kandidat in der Vorkommen-Liste
      cursors: new Map(),
      totalFilled: 0,
      extras: 0, // Woerter, die ueber die benoetigte Anzahl hinaus geschrieben wurden
      sceneFilled: new Array(corpus.scenes.length).fill(0),
      workFilled: new Array(corpus.works.length).fill(0),
    };
  }

  // Schreibt ein erkanntes Wort in das erste noch offene Vorkommen.
  // Rueckgabe: null (Wort nicht im Korpus), { status: "complete" } (Wort
  // bereits vollstaendig geschrieben) oder { status: "filled", ... }.
  function recordWord(progress, corpus, word) {
    const wordIdx = corpus.wordIndex.get(word);
    if (wordIdx === undefined) {
      return null;
    }
    const occurrences = corpus.occurrences[wordIdx];
    let filledMap = progress.filled.get(wordIdx);
    if (!filledMap) {
      filledMap = new Map();
      progress.filled.set(wordIdx, filledMap);
    }
    let cursor = progress.cursors.get(wordIdx) || 0;
    while (cursor < occurrences.length) {
      const [sceneIdx, required] = occurrences[cursor];
      const filled = filledMap.get(sceneIdx) || 0;
      if (filled < required) {
        filledMap.set(sceneIdx, filled + 1);
        progress.cursors.set(wordIdx, cursor);
        progress.totalFilled += 1;
        progress.sceneFilled[sceneIdx] += 1;
        const scene = corpus.scenes[sceneIdx];
        progress.workFilled[scene.workIdx] += 1;
        return {
          status: "filled",
          word,
          wordIdx,
          sceneIdx,
          workIdx: scene.workIdx,
          actIdx: scene.actIdx,
          sceneInAct: scene.sceneInAct,
          filled: filled + 1,
          required,
          sceneComplete: progress.sceneFilled[sceneIdx] >= scene.pieces,
        };
      }
      cursor += 1;
    }
    progress.cursors.set(wordIdx, cursor);
    progress.extras += 1;
    return { status: "complete", word, wordIdx };
  }

  // Geschriebene Anzahl eines Worts in einer bestimmten Szene.
  function filledInScene(progress, wordIdx, sceneIdx) {
    const filledMap = progress.filled.get(wordIdx);
    return filledMap ? filledMap.get(sceneIdx) || 0 : 0;
  }

  function percent(filled, pieces) {
    if (pieces <= 0) {
      return 0;
    }
    return (filled / pieces) * 100;
  }

  // Deutsches Prozent-Format mit festen Nachkommastellen (Standard: 6 —
  // bei ~648.000 Puzzle-Teilen entspricht eine Stelle etwa einem Teil).
  function formatPercent(value, decimals = PERCENT_DECIMALS) {
    return `${value.toFixed(decimals).replace(".", ",")} %`;
  }

  function formatCount(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  // Gesamtuebersicht fuer die View.
  function getOverview(progress, corpus) {
    return {
      totalFilled: progress.totalFilled,
      totalPieces: corpus.totalPieces,
      extras: progress.extras,
      percent: percent(progress.totalFilled, corpus.totalPieces),
      works: corpus.works.map((work, workIdx) => ({
        title: work.title,
        workIdx,
        filled: progress.workFilled[workIdx],
        pieces: work.pieces,
        percent: percent(progress.workFilled[workIdx], work.pieces),
        scenes: work.sceneIdxs.map((sceneIdx) => {
          const scene = corpus.scenes[sceneIdx];
          return {
            sceneIdx,
            actIdx: scene.actIdx,
            sceneInAct: scene.sceneInAct,
            filled: progress.sceneFilled[sceneIdx],
            pieces: scene.pieces,
            percent: percent(progress.sceneFilled[sceneIdx], scene.pieces),
          };
        }),
      })),
    };
  }

  return {
    PERCENT_DECIMALS,
    createCorpus,
    createProgress,
    recordWord,
    filledInScene,
    percent,
    formatPercent,
    formatCount,
    getOverview,
  };
});
