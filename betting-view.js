(function attachBettingView(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.BettingView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBettingViewModule() {
  "use strict";

  const oddsFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });

  function formatOdds(value) {
    return Number.isFinite(value) ? oddsFormatter.format(value) : "–";
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function formatClock(timestamp) {
    if (!Number.isFinite(timestamp)) {
      return "–";
    }
    const date = new Date(timestamp * 1000);
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  function createBettingView({ document, BettingGame, Patches, onSaveStrategy, onDeleteStrategy, onSetActiveStrategy }) {
    const byId = (id) => document.querySelector(`#${id}`);
    const elements = {
      balance: byId("betting-balance"),
      chain: byId("betting-chain"),
      openCount: byId("betting-open-count"),
      active: byId("betting-active"),
      open: byId("betting-open"),
      recent: byId("betting-recent"),
      history: byId("betting-history"),
      entropyProofs: byId("betting-entropy-proofs"),
      bettingSection: byId("betting-section"),
      botStrategies: byId("bot-strategies"),
      botReport: byId("bot-report"),
    };
    let lastModel = null;
    let lastActiveSig = null;
    let lastOpenSig = null;
    let lastRecentSig = null;
    let lastHistorySig = null;
    // Bot-Labor: Strategie-Editor + Gewinn/Verlust-Report
    let labBuilt = false;
    let editingStrategyId = null;
    let reportDimension = "strategy";
    let lastStrategiesSig = null;
    let lastReportSig = null;
    const strategyForm = {};
    const reportButtons = new Map();

    // Rotierende Sprüche des Bots, abhängig vom Zustand.

    function optionLabel(market, option, context) {
      // Dynamische Labels (z. B. Auto-/Schwein-Namen) kommen als Hook aus
      // dem Markt-Modul, nicht als Sonderfall hier in der View.
      const marketModule = BettingGame.getMarketModule(market.id);
      if (marketModule && typeof marketModule.optionLabel === "function") {
        const label = marketModule.optionLabel(option, context);
        if (label) {
          return label;
        }
      }
      return option.label;
    }

    function selectionLabel(market, selection, context) {
      const option = market.options.find((candidate) => candidate.value === selection);
      return option ? optionLabel(market, option, context) : String(selection);
    }

    // Timer-Text fuer offene Wetten: vergangene Zeit / Abbruch-Limit.
    // Kurz vor dem 60-s-Abbruch wird zusaetzlich gewarnt.
    function abortTimerText(bet, now) {
      const limit = BettingGame.BET_ABORT_SECONDS || 60;
      const age = Number.isFinite(bet.placedAt) ? Math.max(0, Math.floor(now - bet.placedAt)) : 0;
      const left = Math.max(0, limit - age);
      return left <= 10 ? `${age}s/${limit}s · ABBRUCH in ${left}s` : `${age}s/${limit}s`;
    }

    function openBetText(bet, market, model) {
      const { now, context } = model;
      const label = selectionLabel(market, bet.selection, context);
      const chain = bet.chain > 1 ? ` · K${bet.chain}` : "";
      const crossover = bet.crossover ? " · Cross" : "";
      const botPrefix = bet.bot ? "Bot · " : "";
      const base = `${botPrefix}${label} · ${bet.stake}@${formatOdds(bet.odds)}${chain}${crossover}`;
      let status = "Update";
      if (bet.market === "battle-leader") {
        const remaining = Number.isFinite(bet.resolveAt) ? bet.resolveAt - now : null;
        status = remaining !== null && remaining > 0 ? `${remaining}s` : "…";
      } else if (bet.market === "entropy-duration") {
        status = Number.isFinite(bet.phaseStart)
          ? `Phase ${Math.max(0, now - bet.phaseStart)}s`
          : "Prime…";
      } else if (bet.market === "traffic-first") {
        status = "Rückkehr";
      } else if (bet.market === "rat-ring") {
        const seen = bet.payload && Number.isFinite(bet.payload.seen) ? bet.payload.seen : 0;
        status = `Schuss ${Math.min(seen + 1, 3)}/3`;
      } else if (bet.market === "race-winner") {
        status = "Rennen";
      }
      const timer = abortTimerText(bet, now);
      return `${base} · ${status} · ${timer} (#${bet.id})`;
    }

    function historyText(entry, market, context) {
      const label = selectionLabel(market, entry.selection, context);
      const resultText = entry.result === "win"
        ? `+${entry.payout}`
        : entry.result === "refund"
          ? `erstattet +${entry.payout}`
          : entry.result === "void"
            ? `nichtig −${entry.stake}`
            : `−${entry.stake}`;
      const note = entry.note ? ` · ${entry.note}` : "";
      const botPrefix = entry.bot ? "Bot · " : "";
      return `${botPrefix}${label} · ${entry.stake}@${formatOdds(entry.odds)} · ${resultText}${note} (#${entry.id})`;
    }

    // ---------------------------------------------------------- Kombi-Wette

    function comboLegLabel(leg, context) {
      const market = BettingGame.findMarket(leg.market);
      return market ? selectionLabel(market, leg.selection, context) : String(leg.selection);
    }

    function comboOpenText(bet, model) {
      const legs = bet.legs.map((leg) => {
        const mark = leg.status === "won" ? "✓" : leg.status === "lost" ? "✗" : "…";
        return `${comboLegLabel(leg, model.context)} ${mark}`;
      }).join(" + ");
      const wonCount = bet.legs.filter((leg) => leg.status === "won").length;
      const timer = abortTimerText(bet, model.now);
      return `Kombi ${legs} · ${bet.stake}@${formatOdds(bet.odds)} · ${wonCount}/${bet.legs.length} · ${timer} (#${bet.id})`;
    }

    function comboHistoryText(entry, context) {
      const legs = (entry.legs || []).map((leg) => comboLegLabel(leg, context)).join(" + ");
      const resultText = entry.result === "win"
        ? `+${entry.payout}`
        : entry.result === "refund"
          ? `erstattet +${entry.payout}`
          : entry.result === "void"
            ? `nichtig −${entry.stake}`
            : `−${entry.stake}`;
      return `Kombi ${legs} · ${entry.stake}@${formatOdds(entry.odds)} · ${resultText} (#${entry.id})`;
    }

    // ------------------------------------------------ Bot-Labor: Strategien + Report

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) {
        node.className = className;
      }
      if (text !== undefined && text !== null) {
        node.textContent = String(text);
      }
      return node;
    }

    function describeStrategy(strategy) {
      const stakeText = strategy.stakeMode === "random"
        ? `Einsatz zufällig ${strategy.stakeMin}–${strategy.stakeMax}`
        : strategy.stakeMode === "fixed"
          ? `Einsatz fest ${strategy.stakeValue}`
          : strategy.stakeMode === "percent"
            ? `Einsatz ${strategy.stakeValue} % vom Kontostand`
            : `Martingale ab ${strategy.stakeValue}`;
      const pickText = strategy.pickMode === "favorite"
        ? "Quote-Favorit"
        : strategy.pickMode === "underdog"
          ? "Außenseiter"
          : "Auswahl zufällig";
      const marketText = strategy.markets === "all" ? "alle Märkte" : `${strategy.markets.length} Märkte`;
      const comboText = !strategy.comboMode || strategy.comboMode === "off"
        ? "keine Kombi"
        : strategy.comboMode === "only"
          ? `nur ${strategy.comboLegs}er-Kombi`
          : `mischt ${strategy.comboLegs}er-Kombi bei`;
      return `${stakeText} · ${pickText} · alle ${strategy.intervalSeconds} s · ${marketText} · ${comboText}`;
    }

    function labeledField(text, input) {
      const row = el("label", "bot-strategy-field");
      row.append(el("span", null, text), input);
      return row;
    }

    function resetStrategyForm() {
      editingStrategyId = null;
      strategyForm.name.value = "";
      strategyForm.stakeMode.value = "random";
      strategyForm.stakeValue.value = "10";
      strategyForm.stakeMin.value = "5";
      strategyForm.stakeMax.value = "25";
      strategyForm.pickMode.value = "random";
      strategyForm.interval.value = "6";
      strategyForm.comboMode.value = "off";
      strategyForm.comboLegs.value = "2";
      for (const box of strategyForm.marketChecks.values()) {
        box.checked = true;
      }
      strategyForm.cancel.hidden = true;
      strategyForm.save.textContent = "Strategie speichern";
      lastStrategiesSig = null;
    }

    function fillStrategyForm(strategy) {
      editingStrategyId = strategy.id;
      strategyForm.name.value = strategy.name;
      strategyForm.stakeMode.value = strategy.stakeMode;
      strategyForm.stakeValue.value = String(strategy.stakeValue);
      strategyForm.stakeMin.value = String(strategy.stakeMin);
      strategyForm.stakeMax.value = String(strategy.stakeMax);
      strategyForm.pickMode.value = strategy.pickMode;
      strategyForm.interval.value = String(strategy.intervalSeconds);
      strategyForm.comboMode.value = strategy.comboMode || "off";
      strategyForm.comboLegs.value = String(strategy.comboLegs || 2);
      for (const [marketId, box] of strategyForm.marketChecks) {
        box.checked = strategy.markets === "all" || strategy.markets.includes(marketId);
      }
      strategyForm.cancel.hidden = false;
      strategyForm.save.textContent = "Änderungen speichern";
    }

    function buildStrategyLab() {
      if (labBuilt || !elements.botStrategies || !elements.botReport) {
        return;
      }
      labBuilt = true;

      // --- Strategien ---
      const head = el("div", "bot-lab-head");
      const activeLabel = el("span", "bot-lab-active");
      head.append(el("strong", null, "Wettstrategien"), activeLabel);
      strategyForm.activeLabel = activeLabel;
      strategyForm.list = el("div", "bot-strategy-list");

      const form = el("div", "bot-strategy-form");
      const name = el("input", "bot-strategy-name");
      name.setAttribute("type", "text");
      name.setAttribute("placeholder", "Name der Strategie");
      name.setAttribute("maxlength", "40");
      const stakeMode = el("select", "bot-strategy-select");
      for (const [value, label] of [
        ["random", "Einsatz zufällig (Min–Max)"],
        ["fixed", "Einsatz fest"],
        ["percent", "Einsatz in % vom Kontostand"],
        ["martingale", "Martingale (Verdopplung nach Verlust)"],
      ]) {
        const option = el("option", null, label);
        option.setAttribute("value", value);
        stakeMode.appendChild(option);
      }
      const stakeValue = el("input", "bot-strategy-number");
      stakeValue.setAttribute("type", "number");
      stakeValue.setAttribute("min", "1");
      const stakeMin = el("input", "bot-strategy-number");
      stakeMin.setAttribute("type", "number");
      stakeMin.setAttribute("min", "1");
      const stakeMax = el("input", "bot-strategy-number");
      stakeMax.setAttribute("type", "number");
      stakeMax.setAttribute("min", "1");
      const pickMode = el("select", "bot-strategy-select");
      for (const [value, label] of [
        ["random", "Auswahl zufällig"],
        ["favorite", "Quote-Favorit (niedrigste Quote)"],
        ["underdog", "Außenseiter (höchste Quote)"],
      ]) {
        const option = el("option", null, label);
        option.setAttribute("value", value);
        pickMode.appendChild(option);
      }
      const interval = el("input", "bot-strategy-number");
      interval.setAttribute("type", "number");
      interval.setAttribute("min", "1");
      const comboMode = el("select", "bot-strategy-select");
      for (const [value, label] of [
        ["off", "Kombi: aus (nur Einzelwetten)"],
        ["mix", "Kombi: mischen (gelegentlich Kombi)"],
        ["only", "Kombi: nur Kombi-Wetten"],
      ]) {
        const option = el("option", null, label);
        option.setAttribute("value", value);
        comboMode.appendChild(option);
      }
      const comboLegs = el("input", "bot-strategy-number");
      comboLegs.setAttribute("type", "number");
      comboLegs.setAttribute("min", "2");
      comboLegs.setAttribute("max", "4");
      const marketsBox = el("div", "bot-strategy-markets");
      const marketChecks = new Map();
      for (const market of BettingGame.MARKETS) {
        const label = el("label", "bot-strategy-market");
        const box = el("input");
        box.setAttribute("type", "checkbox");
        box.checked = true;
        label.append(box, el("span", null, market.title));
        marketsBox.appendChild(label);
        marketChecks.set(market.id, box);
      }
      const save = el("button", "bot-strategy-save", "Strategie speichern");
      save.setAttribute("type", "button");
      const cancel = el("button", "bot-strategy-cancel", "Abbrechen");
      cancel.setAttribute("type", "button");
      cancel.hidden = true;
      Object.assign(strategyForm, {
        name, stakeMode, stakeValue, stakeMin, stakeMax, pickMode, interval, comboMode, comboLegs, marketChecks, save, cancel,
      });
      form.append(
        labeledField("Name", name),
        labeledField("Einsatz-Modus", stakeMode),
        labeledField("Einsatzwert (fest / % / Martingale-Basis)", stakeValue),
        labeledField("Zufalls-Min", stakeMin),
        labeledField("Zufalls-Max", stakeMax),
        labeledField("Auswahl-Verhalten", pickMode),
        labeledField("Intervall (Sekunden)", interval),
        labeledField("Kombi-Verhalten", comboMode),
        labeledField("Kombi-Schenkel (2–4)", comboLegs),
        el("div", "bot-strategy-markets-label", "Märkte (alle abhaken = alle)"),
        marketsBox,
      );
      const buttons = el("div", "bot-strategy-form-buttons");
      buttons.append(save, cancel);
      form.append(buttons);

      save.addEventListener("click", () => {
        if (!onSaveStrategy) {
          return;
        }
        const checkedMarkets = [...marketChecks.entries()]
          .filter(([, box]) => box.checked)
          .map(([marketId]) => marketId);
        onSaveStrategy({
          id: editingStrategyId || undefined,
          name: name.value,
          stakeMode: stakeMode.value,
          stakeValue: Number(stakeValue.value),
          stakeMin: Number(stakeMin.value),
          stakeMax: Number(stakeMax.value),
          pickMode: pickMode.value,
          intervalSeconds: Number(interval.value),
          comboMode: comboMode.value,
          comboLegs: Number(comboLegs.value),
          markets: checkedMarkets.length === BettingGame.MARKETS.length ? "all" : checkedMarkets,
        });
        resetStrategyForm();
      });
      cancel.addEventListener("click", () => resetStrategyForm());

      elements.botStrategies.append(head, strategyForm.list, form);
      resetStrategyForm();

      // --- Report ---
      const reportHead = el("div", "bot-lab-head");
      reportHead.append(el("strong", null, "Gewinn/Verlust-Report"));
      const dimRow = el("div", "bot-report-dims");
      for (const [dim, label] of [
        ["strategy", "Strategie"],
        ["category", "Modus"],
        ["day", "Tag"],
        ["week", "Woche"],
        ["month", "Monat"],
        ["year", "Jahr"],
      ]) {
        const button = el("button", "bot-report-dim", label);
        button.setAttribute("type", "button");
        button.addEventListener("click", () => {
          reportDimension = dim;
          lastReportSig = null;
          if (lastModel) {
            renderReport(lastModel);
          }
        });
        dimRow.appendChild(button);
        reportButtons.set(dim, button);
      }
      const tableScroll = el("div", "bot-report-table-scroll");
      const table = el("table", "bot-report-table");
      const thead = el("thead");
      const headRow = el("tr");
      for (const label of ["Gruppe", "Wetten", "S/L/R", "Einsatz", "Auszahlung", "Netto", "Quote"]) {
        headRow.appendChild(el("th", null, label));
      }
      thead.appendChild(headRow);
      const tbody = el("tbody");
      table.append(thead, tbody);
      tableScroll.append(table);
      strategyForm.reportBody = tbody;
      elements.botReport.append(reportHead, dimRow, tableScroll);
    }

    function renderStrategies(model) {
      buildStrategyLab();
      const { state } = model;
      const bot = state.bot || {};
      if (!strategyForm.list) {
        return;
      }
      const strategies = Array.isArray(bot.strategies) ? bot.strategies : [];
      const activeId = bot.activeStrategyId;
      const sig = `${JSON.stringify(strategies)}|${activeId}`;
      if (sig === lastStrategiesSig) {
        return;
      }
      lastStrategiesSig = sig;
      if (strategyForm.activeLabel) {
        strategyForm.activeLabel.textContent = `Aktiv: ${BettingGame.getActiveStrategy(bot).name}`;
      }
      const rows = strategies.map((strategy) => {
        const row = el("div", strategy.id === activeId ? "bot-strategy-row is-active" : "bot-strategy-row");
        const info = el("div", "bot-strategy-info");
        info.append(el("strong", null, strategy.name), el("span", "bot-strategy-desc", describeStrategy(strategy)));
        const actions = el("div", "bot-strategy-actions");
        const activate = el("button", "bot-strategy-activate", strategy.id === activeId ? "Aktiv" : "Aktivieren");
        activate.setAttribute("type", "button");
        activate.disabled = strategy.id === activeId;
        activate.addEventListener("click", () => {
          if (onSetActiveStrategy) {
            onSetActiveStrategy(strategy.id);
          }
        });
        const edit = el("button", "bot-strategy-edit", "Bearbeiten");
        edit.setAttribute("type", "button");
        edit.addEventListener("click", () => fillStrategyForm(strategy));
        actions.append(activate, edit);
        if (strategy.id !== "default") {
          const remove = el("button", "bot-strategy-delete", "Löschen");
          remove.setAttribute("type", "button");
          remove.addEventListener("click", () => {
            if (onDeleteStrategy) {
              onDeleteStrategy(strategy.id);
            }
          });
          actions.append(remove);
        }
        row.append(info, actions);
        return row;
      });
      strategyForm.list.replaceChildren(...rows);
    }

    function renderReport(model) {
      buildStrategyLab();
      const { state } = model;
      const bot = state.bot || {};
      if (!bot.owned || !strategyForm.reportBody) {
        return;
      }
      const history = Array.isArray(state.history) ? state.history : [];
      const sig = `${reportDimension}|${state.version}|${history.length}|${history.length > 0 ? history[0].id : 0}`;
      if (sig === lastReportSig) {
        return;
      }
      lastReportSig = sig;
      for (const [dim, button] of reportButtons) {
        button.className = dim === reportDimension ? "bot-report-dim is-active" : "bot-report-dim";
      }
      const rows = BettingGame.buildReport(state, reportDimension);
      const bodyRows = rows.map((row) => {
        const tr = el("tr");
        const labelCell = el("td", "bot-report-label");
        labelCell.append(el("span", null, row.label));
        if (reportDimension === "strategy" && row.categories && row.categories.length > 1) {
          const sub = row.categories
            .map((cat) => `${cat.name} ${cat.net >= 0 ? "+" : ""}${cat.net}`)
            .join(" · ");
          labelCell.append(el("span", "bot-report-sub", sub));
        }
        tr.append(
          labelCell,
          el("td", null, row.bets),
          el("td", null, `${row.wins}/${row.losses}/${row.refunds}${row.voids ? ` · ${row.voids} nichtig` : ""}`),
          el("td", null, row.staked),
          el("td", null, row.returned),
          el("td", row.net >= 0 ? "bot-report-net is-win" : "bot-report-net is-loss", `${row.net >= 0 ? "+" : ""}${row.net}`),
          el("td", null, row.winRate === null ? "–" : `${Math.round(row.winRate * 100)} %`),
        );
        return tr;
      });
      if (bodyRows.length === 0) {
        const tr = el("tr");
        const cell = el("td", "bot-report-empty", "Noch keine abgerechneten Wetten.");
        cell.setAttribute("colspan", "7");
        tr.appendChild(cell);
        bodyRows.push(tr);
      }
      strategyForm.reportBody.replaceChildren(...bodyRows);
    }

    // Ein Verlaufs-Eintrag als Listenelement (Ergebnisse + Report-Verlauf).
    function historyItem(entry, context) {
      const item = document.createElement("li");
      item.dataset.result = entry.result;
      if (entry.kind === "combo") {
        item.textContent = comboHistoryText(entry, context);
        return item;
      }
      const market = BettingGame.findMarket(entry.market);
      item.textContent = market ? historyText(entry, market, context) : `#${entry.id} · ${entry.market}`;
      return item;
    }

    function emptyItem(text) {
      const item = document.createElement("li");
      item.className = "betting-list-empty";
      item.textContent = text;
      return item;
    }

    // Aktive Patches: die im Dreh gewaehlten Spiele ueber alle drei Runden
    // mit Status (Wette laeuft / verkabelt).
    function renderActivePatches(model) {
      if (!elements.active) {
        return;
      }
      const { state, context } = model;
      const busyPatches = new Set();
      for (const bet of state.bets) {
        if (bet.kind === "combo") {
          for (const leg of bet.legs) {
            if (leg.status !== "open") {
              continue;
            }
            const legMarket = BettingGame.findMarket(leg.market);
            if (legMarket && legMarket.patch) {
              busyPatches.add(legMarket.patch);
            }
          }
        } else {
          const betMarket = BettingGame.findMarket(bet.market);
          if (betMarket && betMarket.patch) {
            busyPatches.add(betMarket.patch);
          }
        }
      }
      const picks = Array.isArray(context.slotPicks) ? context.slotPicks : [[], [], []];
      const items = [];
      picks.forEach((roundPicks, roundIndex) => {
        for (const gameId of roundPicks) {
          const patch = Patches.findPatch(gameId);
          const name = patch ? patch.name : gameId;
          const status = busyPatches.has(gameId) ? "Wette läuft" : "verkabelt";
          const item = document.createElement("li");
          item.textContent = `${name} · Runde ${roundIndex + 1} · ${status}`;
          items.push(item);
        }
      });
      if (items.length === 0) {
        items.push(emptyItem("Keine aktiven Patches — Hebel ziehen und Spiele wählen."));
      }
      const sig = items.map((item) => item.textContent).join("");
      if (sig !== lastActiveSig) {
        lastActiveSig = sig;
        elements.active.replaceChildren(...items);
      }
    }

    function render(model) {
      const { state, context } = model;
      lastModel = model;
      elements.balance.value = String(state.balance);
      if (elements.openCount) {
      elements.openCount.value = String(state.bets.length);
    }
      if (elements.entropyProofs) {
        elements.entropyProofs.value = String(state.entropyProofs || 0);
      }
      if (elements.chain && context.chain) {
        const info = context.chain;
        elements.chain.value = info.openCount > 0 || info.streak > 0
          ? `${info.openCount} offen · ×${formatOdds(info.nextChainMultiplier)}${info.streak > 0 ? ` · Serie ${info.streak}` : ""}`
          : "–";
      }

      renderActivePatches(model);
      renderStrategies(model);
      renderReport(model);

      // Listen nur neu zeichnen, wenn sich der Inhalt wirklich aendert:
      // kein taegliches replaceChildren, kein Scroll-Springen.
      const openItems = state.bets.map((bet) => {
        const item = document.createElement("li");
        if (bet.kind === "combo") {
          item.textContent = comboOpenText(bet, model);
          return item;
        }
        const market = BettingGame.findMarket(bet.market);
        item.textContent = market ? openBetText(bet, market, model) : `#${bet.id} · ${bet.market}`;
        return item;
      });
      if (openItems.length === 0) {
        openItems.push(emptyItem("Keine offenen."));
      }
      const openSig = openItems.map((item) => item.textContent).join("");
      if (elements.open && openSig !== lastOpenSig) {
        lastOpenSig = openSig;
        elements.open.replaceChildren(...openItems);
      }

      // Letzte Ergebnisse kompakt auf der Hauptseite.
      const recentItems = state.history.slice(0, 5).map((entry) => historyItem(entry, context));
      if (recentItems.length === 0) {
        recentItems.push(emptyItem("Noch keine abgerechneten."));
      }
      const recentSig = recentItems.map((item) => `${item.dataset.result}${item.textContent}`).join("");
      if (elements.recent && recentSig !== lastRecentSig) {
        lastRecentSig = recentSig;
        elements.recent.replaceChildren(...recentItems);
      }

      // Vollstaendiger Verlauf im Report-Tab.
      const historyItems = state.history.slice(0, 20).map((entry) => historyItem(entry, context));
      if (historyItems.length === 0) {
        historyItems.push(emptyItem("Noch keine abgerechneten."));
      }
      const historySig = historyItems.map((item) => `${item.dataset.result}${item.textContent}`).join("");
      if (historySig !== lastHistorySig) {
        lastHistorySig = historySig;
        elements.history.replaceChildren(...historyItems);
      }
    }

    return { render };
  }

  return {
    createBettingView,
    formatClock,
    formatOdds,
  };
});
