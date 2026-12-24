/*
 * shakespeare-corpus-view.js — Puzzle-UI fuer das Shakespeare-Gesamtwerk.
 *
 * Zeigt den Gesamtfortschritt (Prozent mit vielen Nachkommastellen) und
 * eine aufklappbare Puzzle-Ansicht: Werke -> Szenen -> Woerter. Jedes
 * Wort-Vorkommen ist ein Puzzle-Teil; Zellen faerben sich je nach Stand
 * (offen / teilweise / vollstaendig geschrieben).
 * UMD: window.ShakespeareCorpusView im Browser, module.exports unter Node.
 */
(function attachShakespeareCorpusView(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.ShakespeareCorpusView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createShakespeareCorpusViewModule() {
  "use strict";

  function createCorpusView(options) {
    const { document, Corpus, corpus } = options;
    const byId = (id) => document.querySelector(`#${id}`);
    const elements = {
      percent: byId("shakespeare-corpus-percent"),
      fill: byId("shakespeare-corpus-fill"),
      pieces: byId("shakespeare-corpus-pieces"),
      works: byId("shakespeare-corpus-works"),
    };

    const expandedWorks = new Set();
    const expandedScenes = new Set();
    const workRows = [];
    const sceneRows = new Map(); // sceneIdx -> Zeile

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) {
        node.className = className;
      }
      if (text !== undefined) {
        node.textContent = text;
      }
      return node;
    }

    function setBar(fillNode, ratio) {
      const clamped = Math.max(0, Math.min(1, ratio));
      const width = `${(clamped * 100).toFixed(4)}%`;
      if (fillNode.style && typeof fillNode.style.setProperty === "function") {
        fillNode.style.setProperty("width", width);
      } else if (fillNode.style) {
        fillNode.style.width = width;
      }
    }

    // --- Werke (einmal beim Start gebaut) ---
    function buildWorkRows() {
      if (!elements.works) {
        return;
      }
      const rows = corpus.works.map((work, workIdx) => {
        const root = el("div", "corpus-work");
        root.dataset.work = String(workIdx);
        const head = el("button", "corpus-work-head");
        head.type = "button";
        head.setAttribute("aria-expanded", "false");
        const title = el("span", "corpus-work-title", work.title);
        const bar = el("span", "corpus-work-bar");
        const fill = el("span", "corpus-work-fill");
        bar.append(fill);
        const percentNode = el("span", "corpus-work-percent", "0 %");
        const piecesNode = el("span", "corpus-work-pieces", "");
        head.append(title, bar, percentNode, piecesNode);
        const scenesBox = el("div", "corpus-work-scenes");
        scenesBox.hidden = true;
        head.addEventListener("click", () => {
          if (expandedWorks.has(workIdx)) {
            expandedWorks.delete(workIdx);
          } else {
            expandedWorks.add(workIdx);
            buildSceneRows(workIdx);
          }
          scenesBox.hidden = !expandedWorks.has(workIdx);
          head.setAttribute("aria-expanded", String(expandedWorks.has(workIdx)));
        });
        root.append(head, scenesBox);
        return { root, head, fill, percentNode, piecesNode, scenesBox, workIdx };
      });
      elements.works.replaceChildren(...rows.map((row) => row.root));
      workRows.push(...rows);
    }

    // --- Szenen eines Werks (lazy beim Aufklappen) ---
    function buildSceneRows(workIdx) {
      const workRow = workRows[workIdx];
      if (!workRow || workRow.scenesBox.children.length > 0) {
        return;
      }
      const work = corpus.works[workIdx];
      const rows = work.sceneIdxs.map((sceneIdx) => {
        const scene = corpus.scenes[sceneIdx];
        const root = el("div", "corpus-scene");
        root.dataset.scene = String(sceneIdx);
        const head = el("button", "corpus-scene-head");
        head.type = "button";
        head.setAttribute("aria-expanded", "false");
        const label = el("span", "corpus-scene-label", `Akt ${scene.actIdx + 1} · Szene ${scene.sceneInAct + 1}`);
        const bar = el("span", "corpus-scene-bar");
        const fill = el("span", "corpus-scene-fill");
        bar.append(fill);
        const percentNode = el("span", "corpus-scene-percent", "0 %");
        head.append(label, bar, percentNode);
        const wordsBox = el("div", "corpus-scene-words");
        wordsBox.hidden = true;
        head.addEventListener("click", () => {
          if (expandedScenes.has(sceneIdx)) {
            expandedScenes.delete(sceneIdx);
          } else {
            expandedScenes.add(sceneIdx);
            buildWordGrid(sceneIdx);
          }
          wordsBox.hidden = !expandedScenes.has(sceneIdx);
          head.setAttribute("aria-expanded", String(expandedScenes.has(sceneIdx)));
        });
        root.append(head, wordsBox);
        const row = { root, head, fill, percentNode, wordsBox, sceneIdx, cells: null };
        sceneRows.set(sceneIdx, row);
        return row;
      });
      workRow.scenesBox.replaceChildren(...rows.map((row) => row.root));
    }

    // --- Wort-Puzzle einer Szene (lazy beim Aufklappen) ---
    function buildWordGrid(sceneIdx) {
      const row = sceneRows.get(sceneIdx);
      if (!row || row.cells) {
        return;
      }
      const scene = corpus.scenes[sceneIdx];
      const cells = new Map();
      const nodes = scene.entries.map(([wordIdx, count]) => {
        const word = corpus.words[wordIdx].toUpperCase();
        const cell = el("span", "corpus-word", word);
        cell.dataset.word = word;
        cell.dataset.state = "missing";
        cell.title = `${word} — 0/${count}`;
        cells.set(wordIdx, { cell, count });
        return cell;
      });
      row.wordsBox.replaceChildren(...nodes);
      row.cells = cells;
    }

    // --- Rendern ---
    function render(progress) {
      const overview = Corpus.getOverview(progress, corpus);

      if (elements.percent) {
        elements.percent.value = Corpus.formatPercent(overview.percent);
      }
      if (elements.fill) {
        setBar(elements.fill, overview.totalPieces > 0 ? overview.totalFilled / overview.totalPieces : 0);
      }
      if (elements.pieces) {
        const base = `${Corpus.formatCount(overview.totalFilled)} / ${Corpus.formatCount(overview.totalPieces)} Wörter geschrieben`;
        elements.pieces.value = overview.extras > 0
          ? `${base} · ${Corpus.formatCount(overview.extras)} überzählig`
          : base;
      }

      for (const row of workRows) {
        const work = overview.works[row.workIdx];
        setBar(row.fill, work.pieces > 0 ? work.filled / work.pieces : 0);
        row.percentNode.textContent = Corpus.formatPercent(work.percent);
        row.piecesNode.textContent = `${Corpus.formatCount(work.filled)}/${Corpus.formatCount(work.pieces)}`;

        if (expandedWorks.has(row.workIdx)) {
          for (const scene of work.scenes) {
            const sceneRow = sceneRows.get(scene.sceneIdx);
            if (!sceneRow) {
              continue;
            }
            setBar(sceneRow.fill, scene.pieces > 0 ? scene.filled / scene.pieces : 0);
            sceneRow.percentNode.textContent = Corpus.formatPercent(scene.percent);
            if (expandedScenes.has(scene.sceneIdx) && sceneRow.cells) {
              const sceneData = corpus.scenes[scene.sceneIdx];
              for (const [wordIdx, count] of sceneData.entries) {
                const entry = sceneRow.cells.get(wordIdx);
                if (!entry) {
                  continue;
                }
                const filled = Corpus.filledInScene(progress, wordIdx, scene.sceneIdx);
                const state = filled >= count ? "complete" : filled > 0 ? "partial" : "missing";
                if (entry.cell.dataset.state !== state) {
                  entry.cell.dataset.state = state;
                  entry.cell.className = `corpus-word is-${state}`;
                }
                entry.cell.title = `${corpus.words[wordIdx].toUpperCase()} — ${filled}/${count} geschrieben`;
              }
            }
          }
        }
      }
    }

    buildWorkRows();

    return { render };
  }

  return { createCorpusView };
});
