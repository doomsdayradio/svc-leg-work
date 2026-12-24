(function attachKillCoinView(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.KillCoinView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createKillCoinViewModule() {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const HISTORY_CHIPS = 16;
  const COIN_SIZE = 0.72; // SVG-Fallback: Coin-Durchmesser in Brett-Einheiten
  const FALL_COIN_SIZE = 0.95; // fallender Coin darf groesser wirken
  const MAX_COLUMNS = 6; // Stapel-Saeulen pro Behaelter (SVG-Fallback)
  const COLUMN_PITCH = 0.8; // Achsabstand der Saeulen in Brett-Einheiten
  const LEVEL_PITCH = 0.16; // Lagenhoehe im Stapel in Brett-Einheiten

  function svgElement(document, tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) {
      element.setAttribute(key, String(value));
    }
    return element;
  }

  // SVG-Fallback fuer den Fall, dass kein WebGL/three.js verfuegbar ist:
  // statisches Brett (Naegel, Messerspitze, Behaelter) plus Coin-Bild,
  // das entlang der Wegpunkte wandert. Brett-y waechst nach unten wie
  // die SVG-y-Achse, deshalb 1:1 abbildbar.
  function buildFallbackBoard(document, stage, Game) {
    if (!Game) {
      return null;
    }
    const ROWS = Game.ROWS;
    // Rand 1.2 statt 1.7: bei ROWS=11 bleibt die Brettbreite exakt wie
    // zuvor bei ROWS=10 mit Rand 1.7 (6.7 Brett-Einheiten pro Seite).
    const halfWidth = ROWS / 2 + 1.2;
    const minY = -1.7;
    const maxY = ROWS + 3.9;
    const svg = svgElement(document, "svg", {
      class: "killcoin-svg",
      viewBox: `${-halfWidth} ${minY} ${halfWidth * 2} ${maxY - minY}`,
      role: "img",
      "aria-label": "Nagelbrett: Ein Coin fällt durch Nägel in einen von zwei Behältern",
    });
    svg.appendChild(svgElement(document, "rect", {
      class: "killcoin-plate",
      x: -halfWidth, y: minY, width: halfWidth * 2, height: maxY - minY, rx: 0.3,
    }));
    for (let row = 0; row < ROWS; row += 1) {
      for (let index = 0; index <= row; index += 1) {
        svg.appendChild(svgElement(document, "circle", {
          class: "killcoin-peg",
          cx: index - row / 2, cy: row, r: 0.09,
        }));
      }
    }
    // Messerspitze
    svg.appendChild(svgElement(document, "path", {
      class: "killcoin-wedge",
      d: `M 0 ${ROWS + 0.15} L -0.28 ${ROWS + 0.95} L 0.28 ${ROWS + 0.95} Z`,
    }));
    // Behaelter — hoch genug fuer Stapel aus liegenden Coins
    const binTop = ROWS + 0.95;
    const binBottom = ROWS + 3.4;
    for (const side of ["left", "right"]) {
      const sign = side === "left" ? -1 : 1;
      const innerX = sign * 0.18;
      const outerX = sign * (halfWidth - 0.25);
      svg.appendChild(svgElement(document, "rect", {
        class: `killcoin-bin killcoin-bin-${side}`,
        x: Math.min(innerX, outerX), y: binTop,
        width: Math.abs(outerX - innerX), height: binBottom - binTop,
      }));
    }
    // Layer fuer die liegenden, gestapelten Coins (wird bei Landung neu
    // aufgebaut): flache Ellipsen in Saeulen zu je STACK_SIZE Stueck.
    const restLayer = svgElement(document, "g", { class: "killcoin-rest-layer" });
    svg.appendChild(restLayer);
    const restCap = MAX_COLUMNS * Game.STACK_SIZE;
    let restSig = null;

    function rebuildResting(snapshot) {
      const landed = snapshot && Array.isArray(snapshot.landed) ? snapshot.landed : [];
      const sig = landed.length > 0
        ? `${landed.length}:${landed[landed.length - 1].number}`
        : "0";
      if (sig === restSig) {
        return;
      }
      restSig = sig;
      const perSide = { left: [], right: [] };
      for (const entry of landed) {
        if (entry && (entry.side === "left" || entry.side === "right")) {
          perSide[entry.side].push(entry);
        }
      }
      const nodes = [];
      for (const side of ["left", "right"]) {
        const sign = side === "left" ? -1 : 1;
        const recent = perSide[side].slice(-restCap);
        for (const slot of Game.stackLayout(recent)) {
          nodes.push(svgElement(document, "ellipse", {
            class: `killcoin-rest killcoin-rest-${side}`,
            cx: sign * (0.62 + slot.column * COLUMN_PITCH),
            cy: binBottom - 0.14 - slot.level * LEVEL_PITCH,
            rx: COIN_SIZE / 2,
            ry: 0.07,
          }));
        }
      }
      restLayer.replaceChildren(...nodes);
    }
    const coin = svgElement(document, "image", {
      class: "killcoin-coin",
      href: "killcoin.png",
      width: FALL_COIN_SIZE, height: FALL_COIN_SIZE,
      x: -FALL_COIN_SIZE / 2, y: minY,
      visibility: "hidden",
    });
    svg.appendChild(coin);
    stage.replaceChildren(svg);

    function update(snapshot) {
      rebuildResting(snapshot);
      const active = snapshot && snapshot.activeCoin;
      if (active && active.waypoints) {
        const sample = Game.samplePath(active.waypoints, active.progress);
        coin.setAttribute("x", String(sample.x - FALL_COIN_SIZE / 2));
        coin.setAttribute("y", String(sample.y + sample.hop - FALL_COIN_SIZE / 2));
        coin.setAttribute("visibility", "visible");
      } else {
        // Liegende Coins zeichnet der Stapel-Layer (rebuildResting).
        coin.setAttribute("visibility", "hidden");
      }
    }

    return { update };
  }

  function createKillCoinView(options) {
    const { document, board = null, KillCoinGame = null } = options || {};
    const byId = (id) => document.querySelector(`#${id}`);
    const stage = byId("killcoin-stage");
    const elements = {
      total: byId("killcoin-total"),
      left: byId("killcoin-left"),
      right: byId("killcoin-right"),
      share: byId("killcoin-share"),
      streak: byId("killcoin-streak"),
      next: byId("killcoin-next"),
      countdown: byId("killcoin-countdown"),
      countdownLabel: byId("killcoin-countdown-label"),
      countdownValue: byId("killcoin-countdown-value"),
      countdownFill: byId("killcoin-countdown-fill"),
      last: byId("killcoin-last"),
      phase: byId("killcoin-phase"),
      history: byId("killcoin-history"),
      distLeft: byId("killcoin-dist-left"),
      distRight: byId("killcoin-dist-right"),
      nailGrid: byId("killcoin-nail-grid"),
      nailTotals: byId("killcoin-nail-totals"),
      nailLeft: byId("killcoin-nail-left"),
      nailRight: byId("killcoin-nail-right"),
      nailMatch: byId("killcoin-nail-match"),
    };
    if (!stage) {
      return { render() {} };
    }

    const use3D = Boolean(board && board.enabled);
    const fallback = use3D ? null : buildFallbackBoard(document, stage, KillCoinGame);
    let lastHistorySig = null;

    function renderHistory(snapshot) {
      if (!elements.history) {
        return;
      }
      const results = snapshot.results.slice(0, HISTORY_CHIPS);
      const sig = results.map((result) => `${result.number}${result.side}`).join("|");
      if (sig === lastHistorySig) {
        return;
      }
      lastHistorySig = sig;
      const chips = results.map((result) => {
        const chip = document.createElement("span");
        chip.className = result.side === "left"
          ? "killcoin-chip killcoin-chip-left"
          : "killcoin-chip killcoin-chip-right";
        chip.textContent = result.side === "left" ? "L" : "R";
        chip.title = `Coin #${result.number}`;
        return chip;
      });
      elements.history.replaceChildren(...chips);
    }

    // Nagel-Statistik: Dreiecks-Grid mit einem Cell pro Nagel (Trefferzahl +
    // L/R-Ablenkbalken), dazu Summen und Anteil "Richtung = Ziel". Zellen-
    // Referenzen werden beim Aufbau gemerkt (kein querySelectorAll noetig).
    let nailCells = null;
    let nailSig = null;

    function buildNailGrid(rows) {
      if (!elements.nailGrid || nailCells) {
        return;
      }
      nailCells = [];
      for (let row = 0; row < rows; row += 1) {
        const rowEl = document.createElement("div");
        rowEl.className = "killcoin-nail-row";
        for (let index = 0; index <= row; index += 1) {
          const cell = document.createElement("div");
          cell.className = "killcoin-nail-cell";
          const count = document.createElement("span");
          count.className = "killcoin-nail-count";
          const bar = document.createElement("span");
          bar.className = "killcoin-nail-bar";
          const barLeft = document.createElement("span");
          barLeft.className = "killcoin-nail-bar-left";
          const barRight = document.createElement("span");
          barRight.className = "killcoin-nail-bar-right";
          bar.appendChild(barLeft);
          bar.appendChild(barRight);
          cell.appendChild(count);
          cell.appendChild(bar);
          rowEl.appendChild(cell);
          nailCells.push({ row, index, cell, count, barLeft, barRight });
        }
        elements.nailGrid.appendChild(rowEl);
      }
    }

    function renderNailStats(snapshot) {
      const stats = snapshot.nailStats;
      if (!elements.nailGrid || !stats) {
        return;
      }
      const rows = (KillCoinGame && KillCoinGame.ROWS) || 11;
      buildNailGrid(rows);
      const sig = `${stats.totals.hits}|${stats.nails.map((entry) => entry.hits).join(",")}`;
      if (sig === nailSig) {
        return;
      }
      nailSig = sig;
      const byKey = new Map(stats.nails.map((entry) => [`${entry.row}:${entry.index}`, entry]));
      const maxHits = stats.nails.reduce((max, entry) => Math.max(max, entry.hits), 0);
      for (const ref of nailCells) {
        const entry = byKey.get(`${ref.row}:${ref.index}`);
        const hits = entry ? entry.hits : 0;
        ref.count.textContent = hits > 0 ? String(hits) : "";
        const level = hits === 0 || maxHits === 0 ? 0 : Math.max(1, Math.ceil((hits / maxHits) * 4));
        ref.cell.dataset.level = String(level);
        const left = entry ? entry.left : 0;
        const right = entry ? entry.right : 0;
        ref.barLeft.style.width = hits > 0 ? `${((left / hits) * 100).toFixed(1)}%` : "0%";
        ref.barRight.style.width = hits > 0 ? `${((right / hits) * 100).toFixed(1)}%` : "0%";
        const crooked = Boolean(entry && entry.bend !== 0);
        ref.cell.className = crooked ? "killcoin-nail-cell killcoin-nail-crooked" : "killcoin-nail-cell";
        ref.cell.title = entry
          ? `Reihe ${entry.row + 1}, Nagel ${entry.index + 1} · ${entry.hits} Treffer · L ${entry.left} / R ${entry.right} · Richtung = Ziel: ${Math.round((entry.match / entry.hits) * 100)} %${entry.bend !== 0 ? (entry.bend > 0 ? " · krumm, lenkt rechts" : " · krumm, lenkt links") : " · gerade"}`
          : `Reihe ${ref.row + 1}, Nagel ${ref.index + 1} · noch nie getroffen`;
      }
      if (elements.nailTotals) {
        elements.nailTotals.textContent = stats.totals.hits > 0 ? `${stats.totals.hits} Kontakte` : "–";
      }
      if (elements.nailLeft) {
        elements.nailLeft.textContent = String(stats.totals.left);
      }
      if (elements.nailRight) {
        elements.nailRight.textContent = String(stats.totals.right);
      }
      if (elements.nailMatch) {
        elements.nailMatch.textContent = stats.matchShare === null
          ? "–"
          : `${Math.round(stats.matchShare * 100)} %`;
        elements.nailMatch.title = `${stats.totals.match} von ${stats.totals.hits} Ablenkungen zeigen in die Landeseite`;
      }
    }

    function render(snapshot) {
      // Bei aktiver 3D-Ansicht zeigt die Szene den Countdown gross hinter
      // den Naegeln selbst — das DOM-Overlay bleibt nur als Fallback.
      // Waehrend ein Coin faellt ist der Counter in beiden Varianten aus,
      // sichtbar ist nur der Countdown bis zum naechsten Coin.
      if (elements.countdown) {
        elements.countdown.hidden = use3D || Boolean(snapshot.activeCoin);
      }
      if (elements.total) {
        elements.total.textContent = String(snapshot.total);
      }
      if (elements.left) {
        elements.left.textContent = String(snapshot.leftCount);
      }
      if (elements.right) {
        elements.right.textContent = String(snapshot.rightCount);
      }
      if (elements.share) {
        elements.share.textContent = snapshot.leftShare === null
          ? "–"
          : `${Math.round(snapshot.leftShare * 100)} %`;
      }
      if (elements.streak) {
        elements.streak.textContent = snapshot.streakSide
          ? `×${snapshot.streakCount}`
          : "–";
        elements.streak.dataset.side = snapshot.streakSide || "";
      }
      if (elements.next) {
        elements.next.textContent = snapshot.nextCoinIn === null
          ? "–"
          : `${Math.ceil(snapshot.nextCoinIn)} s`;
      }
      if (elements.countdownValue && elements.countdownLabel) {
        // Nur Countdown bis zum naechsten Coin — waehrend des Falls ist die
        // Anzeige ausgeblendet (siehe elements.countdown.hidden oben).
        const nextIn = snapshot.nextCoinIn;
        const interval = (KillCoinGame && KillCoinGame.COIN_INTERVAL) || 30;
        elements.countdownLabel.textContent = "Nächster Coin";
        elements.countdownValue.textContent = nextIn === null ? "–" : `${Math.ceil(nextIn)} s`;
        if (elements.countdownFill) {
          const fill = nextIn === null ? 0 : Math.max(0, Math.min(1, 1 - nextIn / interval));
          elements.countdownFill.style.width = `${(fill * 100).toFixed(1)}%`;
        }
      }
      if (elements.last) {
        elements.last.textContent = snapshot.lastResult
          ? `#${snapshot.lastResult.number}`
          : "–";
        elements.last.dataset.side = snapshot.lastResult ? snapshot.lastResult.side : "";
      }
      if (elements.phase) {
        elements.phase.textContent = snapshot.activeCoin
          ? `Coin #${snapshot.activeCoin.number} fällt`
          : "Bereit";
      }
      if (elements.distLeft && elements.distRight) {
        const share = snapshot.leftShare === null ? 0.5 : snapshot.leftShare;
        elements.distLeft.style.width = `${(share * 100).toFixed(1)}%`;
        elements.distRight.style.width = `${((1 - share) * 100).toFixed(1)}%`;
      }
      renderHistory(snapshot);
      renderNailStats(snapshot);

      if (use3D) {
        board.render(snapshot);
      } else if (fallback) {
        fallback.update(snapshot);
      }
    }

    return { render };
  }

  return { createKillCoinView, buildFallbackBoard };
});
