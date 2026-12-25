(function attachSlotMachineView(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.SlotMachineView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createSlotMachineViewModule() {
  "use strict";

  // View fuer die Doomsday-Slot-Machine auf der Wettbüro-Hauptseite:
  // drei Walzen (Zahl + Doomsday-Symbol), Spiel-Auswahl mit Patch-Bildern
  // und der Bot mit sichtbaren Kabeln zu den ausgewaehlten Spielen plus
  // SLOT-BOT-Schalter (Kutte als Pfand). Darueber eine schlanke
  // "Stand der Dinge"-Zeile; nicht erlaubte Aktionen werden ausgeblendet
  // und durch ein Info-Icon mit Tooltip-Erklaerung ersetzt.
  // Reine Darstellung: alle Aktionen gehen ueber Callbacks an app.js.

  function byId(document, id) {
    return typeof document.querySelector === "function" ? document.querySelector(`#${id}`) : null;
  }

  function el(document, tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = text;
    }
    return node;
  }

  const scribsFormat = new Intl.NumberFormat("de-DE");

  function formatScribs(value) {
    return scribsFormat.format(Math.round(Number(value) || 0));
  }

  function createSlotView(options) {
    const { document, onSpin, onTogglePick, onToggleSlotBot, getCableAnchor } = options || {};
    const elements = {
      panel: byId(document, "slotmachine-panel"),
      stage: byId(document, "slot-stage"),
      wiring: byId(document, "slot-wiring"),
      spin: byId(document, "slot-spin"),
      spinInfo: byId(document, "slot-spin-info"),
      message: byId(document, "slot-message"),
      overview: byId(document, "slot-overview"),
      reels: byId(document, "slot-reels"),
      roundNow: byId(document, "slot-round-now"),
      games: byId(document, "slot-games"),
      gamesInfo: byId(document, "slot-games-info"),
      cables: byId(document, "slot-cables"),
      botToggle: byId(document, "slot-bot-toggle"),
      botToggleInfo: byId(document, "slot-bot-toggle-info"),
      botLog: byId(document, "slot-bot-log"),
      botFace: byId(document, "slot-bot-face"),
      statBets: byId(document, "slot-bot-stat-bets"),
      statRate: byId(document, "slot-bot-stat-rate"),
      statStreak: byId(document, "slot-bot-stat-streak"),
      statBest: byId(document, "slot-bot-stat-best"),
      jackpot: byId(document, "slot-jackpot"),
    };

    const reelBoxes = [];
    const gameButtons = new Map();
    let gamesSignature = "";
    let lastSnapshot = null;
    let lastLogSignature = null;
    let lastGames = [];

    if (elements.spin && onSpin) {
      elements.spin.addEventListener("click", () => onSpin());
    }
    if (elements.botToggle && onToggleSlotBot) {
      elements.botToggle.addEventListener("click", () => onToggleSlotBot());
    }

    function buildReels() {
      if (!elements.reels || reelBoxes.length > 0) {
        return;
      }
      for (let index = 0; index < 3; index += 1) {
        const box = el(document, "div", "slot-reel");
        box.dataset.reel = String(index);
        const round = el(document, "span", "slot-reel-round", "");
        const number = el(document, "span", "slot-reel-number", "?");
        const symbol = el(document, "span", "slot-reel-symbol", "");
        const count = el(document, "span", "slot-reel-count", "");
        const effect = el(document, "span", "slot-reel-effect", "");
        box.append(round, number, symbol, count, effect);
        elements.reels.append(box);
        reelBoxes.push({ box, round, number, symbol, count, effect });
      }
    }

    function buildGames(games) {
      if (!elements.games) {
        return;
      }
      const signature = games.map((game) => game.id).join("|");
      if (signature === gamesSignature) {
        return;
      }
      gamesSignature = signature;
      gameButtons.clear();
      elements.games.replaceChildren();
      for (const game of games) {
        const button = el(document, "button", "slot-game");
        button.type = "button";
        button.dataset.slotGame = game.id;
        const image = el(document, "img", "slot-game-image");
        image.src = game.image;
        image.alt = game.name;
        const name = el(document, "span", "slot-game-name", game.name);
        const plug = el(document, "span", "slot-game-plug", "");
        const bets = el(document, "span", "slot-game-bets", "");
        const result = el(document, "span", "slot-game-result", "");
        button.append(image, name, plug, bets, result);
        button.addEventListener("click", () => {
          if (onTogglePick) {
            onTogglePick(game.id);
          }
        });
        elements.games.append(button);
        gameButtons.set(game.id, { button, plug, bets, result, betSignature: "", resultSignature: "" });
      }
    }

    // Kabel vom Bot zu den ausgewaehlten Spielen als SVG-Linien.
    function renderCables(snapshot) {
      if (!elements.cables || !elements.games) {
        return;
      }
      const svg = elements.cables;
      while (svg.firstChild) {
        svg.removeChild(svg.firstChild);
      }
      // Referenzrahmen: der Wiring-Block (Spiele + Bot), fallback das Panel.
      const host = elements.wiring || elements.panel;
      if (!host || typeof host.getBoundingClientRect !== "function") {
        return;
      }
      const hostRect = host.getBoundingClientRect();
      // Die Kabel entspringen dem Maschinenkorpus (untere Front der
      // 3D-Buehne, Hoehe des Muenzausgaben-Fachs) und laufen zu den
      // Oberkanten der Spiel-Kacheln — nicht der Panel-Unterkante,
      // sonst enden sie in der leeren Flaeche unter dem Geraet.
      const stage = elements.stage || elements.panel;
      if (!stage || typeof stage.getBoundingClientRect !== "function") {
        return;
      }
      const stageRect = stage.getBoundingClientRect();
      // Anker kommt aus der 3D-Projektion (Muenzfach), Fallback ist die
      // untere Buehnenfront — so sitzen die Kabel immer am Korpus.
      const anchor = typeof getCableAnchor === "function" ? getCableAnchor() : null;
      const fromX = stageRect.left - hostRect.left + (anchor ? anchor.x : stageRect.width / 2);
      const fromY = stageRect.top - hostRect.top + (anchor ? anchor.y : stageRect.height * 0.92);
      const picked = new Set(snapshot.picks || []);
      let index = 0;
      for (const [gameId, refs] of gameButtons) {
        index += 1;
        const rect = refs.button.getBoundingClientRect ? refs.button.getBoundingClientRect() : null;
        if (!rect) {
          continue;
        }
        const toX = rect.left - hostRect.left + rect.width / 2;
        const toY = rect.top - hostRect.top;
        const live = picked.has(gameId);
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        const midY = fromY + (toY - fromY) * 0.5;
        path.setAttribute("d", `M ${fromX} ${fromY} C ${fromX} ${midY}, ${toX} ${midY}, ${toX} ${toY}`);
        path.setAttribute("class", live ? "slot-cable is-live" : "slot-cable");
        path.dataset.game = gameId;
        svg.append(path);
      }
      svg.setAttribute("viewBox", `0 0 ${hostRect.width} ${hostRect.height}`);
    }

    // Wette und letztes Ergebnis unter einer Spiel-Karte.
    function renderPatchBets(refs, gameId, patchBets) {
      const info = patchBets && patchBets[gameId] ? patchBets[gameId] : null;
      const open = info && Array.isArray(info.open) ? info.open : [];
      const shown = open.slice(0, 2);
      const betSignature = shown.map((bet) => `${bet.text}|${bet.title}`).join("") + (open.length > 2 ? `+${open.length - 2}` : "");
      if (betSignature !== refs.betSignature) {
        refs.betSignature = betSignature;
        refs.bets.replaceChildren();
        for (const bet of shown) {
          const line = el(document, "span", "slot-game-bet", bet.text);
          line.title = bet.title || bet.text;
          refs.bets.append(line);
        }
        if (open.length > 2) {
          refs.bets.append(el(document, "span", "slot-game-bet", `+${open.length - 2} weitere`));
        }
      }
      const result = info && info.result ? info.result : null;
      const resultSignature = result ? `${result.text}|${result.kind}|${result.title}` : "";
      if (resultSignature !== refs.resultSignature) {
        refs.resultSignature = resultSignature;
        refs.result.textContent = result ? result.text : "";
        refs.result.className = result ? `slot-game-result is-${result.kind}` : "slot-game-result";
        refs.result.title = result ? result.title || result.text : "";
      }
    }

    function render(snapshot, games, botInfo) {
      if (!snapshot) {
        return;
      }
      lastSnapshot = snapshot;
      lastGames = Array.isArray(games) ? games : lastGames;
      buildReels();
      buildGames(lastGames);
      const active = snapshot.phase === "active";
      const bot = botInfo || { owned: true, active: true, name: "SLOT BOT" };
      const balance = botInfo && Number.isFinite(botInfo.balance) ? botInfo.balance : 0;
      const openCount = botInfo && Number.isFinite(botInfo.openCount) ? botInfo.openCount : 0;

      // Walzen
      reelBoxes.forEach((refs, index) => {
        const reel = snapshot.reels[index] || null;
        // Aktuelle Runde auch im Idle markieren (dort wird fuer sie gewaehlt).
        const isCurrent = index === snapshot.roundIndex;
        refs.box.dataset.current = isCurrent ? "true" : "false";
        refs.box.dataset.past = active && index < snapshot.roundIndex ? "true" : "false";
        refs.round.textContent = `Runde ${index + 1}`;
        if (reel) {
          // Grosse Zahl = wirksame Anzahl waehlbarer Spiele, nicht der
          // Roh-Wurf. Der Effekt-Text erklaert, was das Symbol daraus macht.
          refs.number.textContent = String(reel.count);
          refs.symbol.textContent = reel.glyph || "";
          refs.symbol.title = reel.symbolLabel || "";
          const showResult = active || snapshot.phase === "expired";
          const skipped = showResult && reel.count === 0;
          refs.count.textContent = showResult
            ? (skipped ? "Niete · Runde entfällt" : reel.count === 1 ? "Spiel wählbar" : "Spiele wählbar")
            : "";
          refs.effect.textContent = showResult ? (reel.effect || "") : "";
          refs.box.dataset.symbol = reel.symbol;
          refs.box.dataset.skipped = skipped ? "true" : "false";
        } else {
          refs.number.textContent = "?";
          refs.symbol.textContent = "";
          refs.count.textContent = "";
          refs.effect.textContent = "";
          refs.box.dataset.symbol = "none";
        }
      });

      // Aktuelle Runde als Badge im Kopf der Ergebnis-Spalte.
      if (elements.roundNow) {
        const total = snapshot.roundsTotal || 3;
        const no = Math.min((snapshot.roundIndex || 0) + 1, total);
        let label;
        if (active) {
          label = `Runde ${no}/${total} · läuft`;
        } else if (snapshot.phase === "expired") {
          label = `Runde ${total}/${total} · abgelaufen`;
        } else {
          label = `Runde ${no}/${total} · bereit`;
        }
        elements.roundNow.textContent = label;
      }

      // Stand der Dinge: eine schlanke Zeile ueber der Machine.
      if (elements.overview) {
        let base;
        if (active) {
          base = `Runde ${snapshot.roundIndex + 1}/${snapshot.roundsTotal} · ${snapshot.secondsLeft} s · ${snapshot.count} Spiel${snapshot.count === 1 ? "" : "e"} wählbar`;
        } else if (snapshot.phase === "expired") {
          base = "Dreh abgelaufen · Hebel neu ziehen";
        } else {
          base = `Bereit · Dreh kostet ${snapshot.spinCost} Scribs · ${snapshot.roundsTotal} Runden à ${snapshot.roundSeconds}s`;
        }
        const mode = snapshot.slotBot ? "KUTTE" : "NORMAL";
        elements.overview.textContent = `${base} · ${mode} · ${openCount} offen`;
      }

      // Jackpot-Banner
      if (elements.jackpot) {
        elements.jackpot.hidden = !(snapshot.jackpot && (active || snapshot.phase === "expired"));
      }

      // Spin: nicht erlaubte Aktionen ausblenden, Info-Icon mit Grund zeigen.
      // Waemhrend eines laufenden Drehs ist "Neu ziehen" erlaubt, solange
      // keine Wetten offen sind (Re-Spin z. B. nach einer Bomben-Runde).
      if (elements.spin) {
        const spinLocked = Boolean(botInfo && botInfo.spinLocked) && !snapshot.slotBot;
        const bonusAvailable = Boolean(botInfo && botInfo.bonusSpins > 0);
        let hiddenReason = "";
        if (snapshot.slotBot) {
          hiddenReason = "SLOT BOT hält die Kutte und dreht automatisch.";
        } else if (spinLocked) {
          hiddenReason = "Es laufen noch Wetten — neu ziehen erst, wenn alle abgerechnet sind.";
        } else if (balance < snapshot.spinCost && !bonusAvailable) {
          hiddenReason = `Zu wenig Scribs — der Dreh kostet ${snapshot.spinCost} Scribs.`;
        }
        elements.spin.hidden = Boolean(hiddenReason);
        elements.spin.disabled = Boolean(hiddenReason);
        if (elements.spinInfo) {
          elements.spinInfo.hidden = !hiddenReason;
          elements.spinInfo.title = hiddenReason;
        }
        if (!hiddenReason) {
          elements.spin.title = "";
          elements.spin.textContent = active
            ? `Neu ziehen · ${snapshot.spinCost} Scribs`
            : `Drehen · ${snapshot.spinCost} Scribs`;
        }
      }

      // Spiel-Auswahl (bewettete Spiele bleiben bis zur Abrechnung verkabelt)
      const picks = new Set(snapshot.picks || []);
      const lockedPatches = new Set((botInfo && botInfo.lockedPatches) || []);
      for (const [gameId, refs] of gameButtons) {
        const picked = picks.has(gameId);
        const locked = picked && lockedPatches.has(gameId);
        refs.button.dataset.picked = picked ? "true" : "false";
        refs.button.dataset.locked = locked ? "true" : "false";
        refs.button.disabled = snapshot.slotBot || locked || (!active && !picked) || (!picked && picks.size >= snapshot.count);
        refs.plug.textContent = picked ? (locked ? "Wette läuft" : "verkabelt") : "";
        refs.button.title = locked
          ? "Auf diesem Spiel läuft noch eine Wette — abwählen erst nach der Abrechnung."
          : snapshot.slotBot
            ? "SLOT BOT hält die Kutte — er wählt die Spiele allein."
            : !active && !picked
              ? "Noch kein Dreh aktiv — zuerst den Hebel ziehen."
              : "";
        renderPatchBets(refs, gameId, botInfo && botInfo.patchBets);
      }

      // Info-Icon an der Spiel-Auswahl, wenn das Wählen gesperrt ist.
      if (elements.gamesInfo) {
        let pickReason = "";
        if (snapshot.slotBot) {
          pickReason = "SLOT BOT hält die Kutte — er wählt die Spiele allein.";
        } else if (!active) {
          pickReason = snapshot.phase === "expired"
            ? "Dreh abgelaufen — zuerst neu drehen."
            : "Noch kein Dreh aktiv — zuerst den Hebel ziehen.";
        }
        elements.gamesInfo.hidden = !pickReason;
        elements.gamesInfo.title = pickReason;
      }

      // Kutte-Schalter: gesperrt -> ausblenden + Info-Icon mit Grund.
      if (elements.botToggle) {
        const giveLocked = !snapshot.slotBot && snapshot.spins === 0;
        elements.botToggle.hidden = giveLocked;
        if (elements.botToggleInfo) {
          elements.botToggleInfo.hidden = !giveLocked;
          elements.botToggleInfo.title = "Erst an der Slot Machine drehen — dann bekommt der SLOT BOT seine Kutte.";
        }
        if (!giveLocked) {
          const kutteWarning = Boolean(snapshot.slotBot && botInfo && botInfo.kutteWarning);
          elements.botToggle.textContent = snapshot.slotBot ? "Kutte zurückholen" : "Kutte verpfänden · SLOT BOT";
          elements.botToggle.dataset.active = snapshot.slotBot ? "true" : "false";
          elements.botToggle.title = kutteWarning
            ? "Achtung: Offene Wetten werden nichtig — die Einsätze verfallen!"
            : "";
        }
      }

      // Gesicht stimmt auf die Lage ein (Augenfarbe/Blinken via CSS).
      const outcome = botInfo && botInfo.outcome ? botInfo.outcome : null;
      let mood = "idle";
      if (snapshot.slotBot) {
        mood = "kutte";
      } else if (active) {
        mood = "spin";
      } else if (outcome === "win") {
        mood = "win";
      } else if (outcome === "loss" || outcome === "void") {
        mood = "loss";
      }
      if (elements.botFace) {
        elements.botFace.dataset.mood = mood;
      }

      const stats = botInfo && botInfo.stats ? botInfo.stats : null;
      if (stats) {
        if (elements.statBets) {
          elements.statBets.textContent = String(stats.bets);
        }
        if (elements.statRate) {
          elements.statRate.textContent = stats.rate === null ? "–" : stats.rate + " %";
        }
        if (elements.statStreak) {
          elements.statStreak.textContent = stats.streak > 0 ? "+" + stats.streak : "–";
        }
        if (elements.statBest) {
          elements.statBest.textContent = formatScribs(stats.best);
        }
      }

      // Aktionslog des SLOT BOT (rechte Spalte).
      if (elements.botLog) {
        const actions = botInfo && Array.isArray(botInfo.actions) ? botInfo.actions : [];
        const signature = actions.map((entry) => `${entry.time}|${entry.kind || "info"}|${entry.text}`).join("");
        if (signature !== lastLogSignature) {
          lastLogSignature = signature;
          elements.botLog.replaceChildren();
          if (actions.length === 0) {
            elements.botLog.append(el(document, "li", "slot-bot-log-empty", "Noch keine Aktionen."));
          } else {
            for (const entry of actions) {
              const item = el(document, "li", `slot-bot-log-item slot-bot-log-${entry.kind || "info"}`);
              item.append(
                el(document, "span", "slot-bot-log-time", entry.time),
                el(document, "span", "slot-bot-log-text", entry.text),
              );
              elements.botLog.append(item);
            }
          }
        }
      }

      renderCables(snapshot);
    }

    function setMessage(text) {
      if (elements.message) {
        elements.message.textContent = text || "";
        elements.message.hidden = !text;
      }
    }

    return { render, setMessage, elements };
  }

  return { createSlotView };
});
