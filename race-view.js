(function attachRaceView(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.RaceView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRaceViewModule() {
  "use strict";

  // DOM-View fuer das Motorradschweine-Rennen: HUD, Sub-Tabs (Arena plus
  // ein Tab pro Schwein mit echter 3D-Preview des Hybrid-Rennscheins im
  // Vollbild, rechts eingeblendete Strategie-Anzeige mit allen fuenf
  // Einstellungen und getrennten Stats-Bloecken fuer Schwein, Maschine und
  // Reiter), Siegerehrung und Ereignis-Protokoll. Die Einstellungen wuerfelt
  // die Simulation pro Rennen zufaellig (Strategien) — die View zeigt nur,
  // was gewaehlt wurde, ohne manuelle Controls.
  // Die Rennszene und die Designer-Preview rendert race-3d.js (three.js).

  const decimalFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  const factorFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const DRIVER_STAT_LABELS = Object.freeze({
    weight: "Gewicht",
    strength: "Stärke",
    combat: "Kampf",
    endurance: "Ausdauer",
  });

  function createRaceView({ document, RaceGame, onPreviewShow, onPreviewUpdate, onPreviewHide }) {
    const byId = (id) => document.querySelector(`#${id}`);
    const elements = {
      phase: byId("race-phase"),
      countdown: byId("race-countdown"),
      raceNumber: byId("race-number"),
      winner: byId("race-winner"),
      flag: byId("race-flag"),
      message: byId("race-message"),
      tabs: byId("race-tabs"),
      panels: byId("race-panels"),
      arenaPanel: document.querySelector('[data-race-panel="arena"]'),
      protokollPanel: document.querySelector('[data-race-panel="protokoll"]'),
      events: byId("race-events"),
    };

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

    // --- Tabs und Panels aufbauen ----------------------------------------

    const tabs = [];
    const panels = new Map(); // tabName -> panel element
    const pigParts = new Map(); // pigId -> parts

    let currentTab = "arena";
    let lastSnapshot = null;

    function selectTab(name) {
      currentTab = name;
      for (const tab of tabs) {
        tab.button.setAttribute("aria-selected", String(tab.name === name));
      }
      for (const [panelName, panel] of panels) {
        panel.hidden = panelName !== name;
      }
      syncPreview();
    }

    function pigDescriptor(parts) {
      return { id: parts.roster.id, name: parts.roster.name, color: parts.roster.color, index: parts.index };
    }

    function currentSetup(parts) {
      const pig = lastSnapshot ? lastSnapshot.pigs.find((candidate) => candidate.id === parts.roster.id) : null;
      const setup = pig && pig.setup ? pig.setup : { driverId: "driver-neutral", training: 0, armor: 0, tires: 0, engine: 0 };
      const driver = RaceGame.DRIVERS.find((candidate) => candidate.id === setup.driverId) || RaceGame.DRIVERS[0];
      return {
        training: setup.training || 0,
        armor: setup.armor || 0,
        tires: setup.tires || 0,
        engine: setup.engine || 0,
        driver,
      };
    }

    function syncPreview() {
      const parts = pigParts.get(currentTab);
      if (!parts || !parts.previewWrap) {
        if (onPreviewHide) {
          onPreviewHide();
        }
        return;
      }
      if (onPreviewShow) {
        onPreviewShow(pigDescriptor(parts), currentSetup(parts), parts.previewWrap);
      }
    }

    function buildTabs() {
      const arenaTab = el("button", "race-tab", "Arena");
      arenaTab.type = "button";
      arenaTab.dataset.raceTab = "arena";
      arenaTab.setAttribute("role", "tab");
      arenaTab.addEventListener("click", () => selectTab("arena"));
      elements.tabs.append(arenaTab);
      tabs.push({ name: "arena", button: arenaTab });
      if (elements.arenaPanel) {
        panels.set("arena", elements.arenaPanel);
      }

      const protokollTab = el("button", "race-tab", "Protokoll");
      protokollTab.type = "button";
      protokollTab.dataset.raceTab = "protokoll";
      protokollTab.setAttribute("role", "tab");
      protokollTab.addEventListener("click", () => selectTab("protokoll"));
      elements.tabs.append(protokollTab);
      tabs.push({ name: "protokoll", button: protokollTab });
      if (elements.protokollPanel) {
        panels.set("protokoll", elements.protokollPanel);
      }

      for (const [index, roster] of RaceGame.PIGS.entries()) {
        const name = roster.id;
        const tab = el("button", "race-tab race-pig-tab", `${index + 1} · ${roster.name}`);
        tab.type = "button";
        tab.dataset.raceTab = name;
        tab.dataset.number = String(index + 1);
        tab.setAttribute("role", "tab");
        tab.addEventListener("click", () => selectTab(name));
        elements.tabs.append(tab);
        tabs.push({ name, button: tab });

        const panel = el("section", "race-panel race-pig-panel");
        panel.dataset.racePanel = name;
        panel.setAttribute("role", "tabpanel");
        panel.setAttribute("aria-label", `Rennschein ${index + 1} ${roster.name}`);
        panel.hidden = true;
        elements.panels.append(panel);
        panels.set(name, panel);
        buildPigPanel(panel, roster, index);
      }
      selectTab("arena");
    }

    function buildPigPanel(panel, roster, index) {
      const parts = { roster, index };

      const head = el("div", "race-pig-panel-head");
      parts.number = el("span", "race-pig-number", String(index + 1));
      parts.name = el("span", "race-pig-name", roster.name);
      parts.status = el("output", "race-pig-status");
      head.append(parts.number, parts.name, parts.status);
      panel.append(head);

      // Buehne: Schwein links im Vollbild, rechts blendet die Stats-Leiste
      // mit Strategie, allen fuenf Einstellungen und den Stats-Bloecken ein.
      const stage = el("div", "race-pig-stage");

      // Echter 3D-Preview des konkreten Rennscheins (race-3d.js) im Vollbild.
      const previewWrap = el("div", "race-preview-wrap");
      previewWrap.dataset.pig = roster.id;
      parts.previewWrap = previewWrap;
      stage.append(previewWrap);

      const side = el("div", "race-pig-side");

      // Strategie: die Simulation wuerfelt pro Rennen eine Kombination.
      const strategyBox = el("div", "race-strategy-box");
      strategyBox.append(el("h3", "race-stat-title", "Strategie · zufällig gewürfelt"));
      parts.strategyName = el("output", "race-strategy-name");
      strategyBox.append(parts.strategyName);
      parts.strategyDesc = el("p", "race-strategy-desc");
      strategyBox.append(parts.strategyDesc);
      side.append(strategyBox);

      // Alle fuenf Einstellungen direkt sichtbar — nur Anzeige dessen, was
      // gewaehlt wurde (keine manuellen Controls mehr).
      const setupList = el("div", "race-setup-list");
      parts.setupValues = {};
      parts.setupRows = {};
      const setupDefs = [
        { key: "training", label: "1 · Training" },
        { key: "armor", label: "2 · Panzerung" },
        { key: "tires", label: "3 · Reifen" },
        { key: "engine", label: "4 · Motor" },
        { key: "driver", label: "5 · Reiter" },
      ];
      for (const def of setupDefs) {
        const row = el("div", "race-setup-item");
        row.dataset.setup = def.key;
        row.append(el("span", "race-setup-label", def.label));
        const value = el("output", "race-setup-value");
        row.append(value);
        setupList.append(row);
        parts.setupRows[def.key] = row;
        parts.setupValues[def.key] = value;
      }
      side.append(setupList);

      // Stats: drei getrennte Bloecke (Schwein, Streitwagen, Reiter).
      const statsGrid = el("div", "race-stats-grid");
      const readout = (key, label, target) => {
        const wrap = el("div", "race-readout");
        wrap.append(el("span", "", label));
        const output = el("output", "");
        wrap.append(output);
        target.append(wrap);
        parts[key] = output;
      };

      const pigBlock = el("div", "race-stat-block");
      pigBlock.append(el("h3", "race-stat-title", "Schwein"));
      const pigReadouts = el("div", "race-pig-readouts");
      readout("speed", "Tempo", pigReadouts);
      readout("stamina", "Reserve", pigReadouts);
      readout("popularity", "Beliebtheit", pigReadouts);
      readout("aggression", "Aggression", pigReadouts);
      readout("defense", "Abwehr", pigReadouts);
      pigBlock.append(pigReadouts);
      const wearRow = el("div", "race-wear-row");
      wearRow.append(el("span", "", "Verschleiß "));
      parts.wearValue = el("output", "");
      wearRow.append(parts.wearValue);
      parts.wearBar = document.createElement("progress");
      parts.wearBar.max = 100;
      parts.wearBar.value = 0;
      wearRow.append(parts.wearBar);
      pigBlock.append(wearRow);
      statsGrid.append(pigBlock);

      const wagonBlock = el("div", "race-stat-block");
      wagonBlock.append(el("h3", "race-stat-title", "Maschine (Hybrid)"));
      const wagonReadouts = el("div", "race-pig-readouts");
      readout("wagonLevels", "Stufen (aktiv)", wagonReadouts);
      readout("wagonFactors", "Faktoren", wagonReadouts);
      readout("wagonDraft", "Windschatten", wagonReadouts);
      wagonBlock.append(wagonReadouts);
      statsGrid.append(wagonBlock);

      const driverBlock = el("div", "race-stat-block");
      driverBlock.append(el("h3", "race-stat-title", "Reiter"));
      parts.driverName = el("output", "race-driver-name");
      driverBlock.append(parts.driverName);
      parts.driverStats = el("output", "race-driver-stats");
      driverBlock.append(parts.driverStats);
      statsGrid.append(driverBlock);

      side.append(statsGrid);
      stage.append(side);
      panel.append(stage);

      pigParts.set(roster.id, parts);
    }

    buildTabs();

    // --- Render ------------------------------------------------------------

    function render(snapshot) {
      lastSnapshot = snapshot;
      const phaseText = snapshot.phase === "countdown"
        ? "Startvorbereitung"
        : snapshot.phase === "running"
          ? snapshot.cautionActive
            ? "Gelbphase! Feld sammelt sich"
            : "Rennen läuft"
          : "Siegerehrung";
      elements.phase.value = phaseText;
      elements.flag.value = snapshot.cautionActive ? "GELB" : "Grün";
      elements.flag.dataset.active = String(snapshot.cautionActive);
      elements.countdown.value = snapshot.phase === "countdown"
        ? `Start in ${decimalFormatter.format(snapshot.countdownLeft)} s`
        : snapshot.phase === "finished"
          ? `Neues Rennen in ${decimalFormatter.format(snapshot.finishedLeft)} s`
          : `Rennen #${snapshot.raceNumber} · ${snapshot.laps} Runden`;
      elements.raceNumber.value = String(snapshot.raceNumber);
      const winnerPig = snapshot.winner
        ? snapshot.pigs.find((pig) => pig.id === snapshot.winner)
        : null;
      elements.winner.value = winnerPig
        ? `Sieger: ${winnerPig.name}`
        : snapshot.lastResult
          ? `Letztes Rennen: ${snapshot.lastResult.winnerName}`
          : "Noch kein Sieger";
      elements.winner.dataset.active = winnerPig ? "true" : "false";

      // Tabs tragen Nummer und Live-Status.
      for (const tab of tabs) {
        if (tab.name === "arena" || tab.name === "protokoll") {
          continue;
        }
        const pig = snapshot.pigs.find((candidate) => candidate.id === tab.name);
        if (pig) {
          tab.button.dataset.status = pig.eliminated
            ? "out"
            : pig.finished
              ? "finished"
              : snapshot.phase;
          tab.button.dataset.position = String(pig.position);
        }
      }

      // Schweine-Panels synchronisieren. Die Controls zeigen das
      // vorgemerkte Setup (gilt ab dem naechsten Rennen), die Stats-Bloecke
      // die aktiven Werte des laufenden Rennens.
      for (const pig of snapshot.pigs) {
        const parts = pigParts.get(pig.id);
        if (!parts) {
          continue;
        }
        parts.status.value = pig.eliminated
          ? "ausgeschieden"
          : pig.finished
            ? `${pig.place}. Platz im Ziel`
            : `Spur ${pig.lane}${pig.lane === 1 ? " (Innenbahn)" : ""} · Runde ${pig.lap}/${snapshot.laps} · ${pig.position}. Platz`;

        // Strategie und gewaehlte Einstellungen direkt anzeigen (nur Anzeige:
        // die Simulation wuerfelt die Einstellungen pro Rennen zufaellig).
        const strategy = pig.strategyId ? RaceGame.findStrategy(pig.strategyId) : null;
        parts.strategyName.value = strategy ? strategy.name : "Individuelles Setup";
        parts.strategyDesc.textContent = strategy
          ? strategy.description
          : "Manuell zusammengestelltes Setup ohne Strategie.";
        for (const key of RaceGame.MOD_KEYS) {
          const level = pig[key];
          parts.setupValues[key].value = `${level} / ${RaceGame.MOD_MAX}`;
          parts.setupRows[key].dataset.level = String(level);
        }
        parts.setupValues.driver.value = pig.driver.name;

        // Stats-Block Schwein.
        parts.speed.value = decimalFormatter.format(pig.speed);
        parts.stamina.value = `${Math.round(pig.stamina * 100)} %`;
        parts.popularity.value = `${Math.round(pig.popularity * 100)} %`;
        parts.aggression.value = `${Math.round(pig.aggression * 100)} %`;
        parts.defense.value = `${Math.round(pig.defense * 100)} %`;
        parts.wearValue.value = `${decimalFormatter.format(pig.wear)} %`;
        parts.wearBar.value = Math.round(pig.wear);

        // Stats-Block Streitwagen (aktive Stufen und Faktoren).
        parts.wagonLevels.value = RaceGame.MOD_KEYS
          .map((key) => `${RaceGame.MOD_LABELS[key]} ${pig[key]}`)
          .join(" · ");
        parts.wagonFactors.value = `Tempo ×${factorFormatter.format(pig.factors.speed)}`
          + ` · Verschleiß ×${factorFormatter.format(pig.factors.wearRate)}`
          + ` · Schaden ×${factorFormatter.format(pig.factors.damage)}`;
        parts.wagonDraft.value = `×${factorFormatter.format(pig.draft)}`
          + ` · Behinderung ×${factorFormatter.format(pig.hindering)}`;

        // Stats-Block Reiter.
        parts.driverName.value = pig.driver.name;
        parts.driverStats.value = Object.entries(DRIVER_STAT_LABELS)
          .map(([key, label]) => `${label} ${Math.round(pig.driver[key] * 100)} %`)
          .join(" · ");

      }

      const items = snapshot.events.map((event) => {
        const item = document.createElement("li");
        item.textContent = event.text;
        return item;
      });
      if (items.length === 0) {
        const empty = document.createElement("li");
        empty.className = "race-events-empty";
        empty.textContent = "Noch keine Rennenereignisse.";
        items.push(empty);
      }
      elements.events.replaceChildren(...items);

      // 3D-Preview des aktiven Schweine-Tabs mit dem vorgemerkten Setup syncen.
      const activeParts = pigParts.get(currentTab);
      if (activeParts && onPreviewUpdate) {
        onPreviewUpdate(pigDescriptor(activeParts), currentSetup(activeParts));
      }
    }

    function setMessage(text) {
      elements.message.textContent = text;
      elements.message.hidden = text === "";
    }

    return { render, setMessage, selectTab };
  }

  return { createRaceView };
});
