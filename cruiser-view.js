/*
 * cruiser-view.js — HUD fuer den Chaos Cruiser (Echtzeit-Wasteland).
 *
 * Drei Tabs oben wie bei den anderen Spielen: "Spiel" (Werkzeugleiste mit
 * Wetter, Laser-Status, Punkten und Lieferungen plus 3D-Buehne), "Flotte"
 * (Auto-Karten mit Ladung, Schaden und Restzeit; Klick auf eine Karte zeigt
 * das Auto als rotierendes 3D-Modell aus cruiser-3d.js) und "Log" (grosser
 * Ereignis-Feed mit gesammelten Stats daneben). Die 3D-Szene kommt aus
 * cruiser-3d.js; diese View zeichnet nur das DOM-HUD.
 * UMD: window.CruiserView im Browser, module.exports unter Node.
 */
(function attachCruiserView(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.CruiserView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createCruiserViewModule() {
  "use strict";

  const STATUS_LABELS = Object.freeze({
    base: "An der Basis",
    out: "Unterwegs",
    returning: "Kehrt zurück",
    downloading: "Daten-Download",
    broken: "Kaputt — Reparatur",
    destroyed: "Zerstört — Neuaufbau",
  });

  function createCruiserView(options) {
    const { document, onFleetPreview } = options || {};
    const byId = (id) => (typeof document.querySelector === "function" ? document.querySelector(`#${id}`) : null);
    const elements = {
      weather: byId("cruiser-weather"),
      laser: byId("cruiser-laser"),
      score: byId("cruiser-score"),
      dumps: byId("cruiser-dumps"),
      message: byId("cruiser-message"),
      carStatus: byId("cruiser-car-status"),
      feed: byId("cruiser-feed"),
      fleetPreviewStage: byId("cruiser-fleet-preview-stage"),
      fleetPreviewLabel: byId("cruiser-fleet-preview-label"),
      logStats: byId("cruiser-log-stats"),
      tabs: typeof document.querySelectorAll === "function"
        ? [...document.querySelectorAll("[data-cruiser-tab]")]
        : [],
      panels: typeof document.querySelectorAll === "function"
        ? [...document.querySelectorAll("[data-cruiser-panel]")]
        : [],
    };

    // --- Tabs (Spiel / Flotte / Log) ---

    let activeTab = "spiel";
    let selectedCarId = null;
    let lastSnapshot = null;
    let lastPreviewSig = "";

    function selectTab(name, silent) {
      activeTab = name;
      for (const tab of elements.tabs) {
        tab.setAttribute("aria-selected", String(tab.dataset.cruiserTab === name));
      }
      for (const panel of elements.panels) {
        panel.hidden = panel.dataset.cruiserPanel !== name;
      }
      if (!silent) {
        updateFleetPreview(lastSnapshot);
      }
    }

    for (const tab of elements.tabs) {
      tab.addEventListener("click", () => selectTab(tab.dataset.cruiserTab));
    }
    // Initial still: Preview-Callbacks duerfen erst nach dem App-Init feuern.
    selectTab("spiel", true);

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) {
        node.className = className;
      }
      if (text !== undefined && text !== null) {
        node.textContent = text;
      }
      return node;
    }

    function bar(className) {
      const wrap = el("div", `cruiser-bar ${className}`);
      const fill = el("div", "cruiser-bar-fill");
      wrap.append(fill);
      return { wrap, fill };
    }

    // --- Auto-Karten ---------------------------------------------------------

    const carCards = new Map();

    function buildCarCard(car) {
      const card = el("div", "cruiser-car-card");
      card.dataset.car = car.id;
      card.title = "Klicken zeigt das 3D-Modell dieses Autos.";
      card.addEventListener("click", () => {
        selectedCarId = car.id;
        updateFleetPreview(lastSnapshot);
      });
      // Kopfzeile: Name und Status in einer Zeile.
      const head = el("div", "cruiser-car-head");
      const name = el("span", "cruiser-car-name", car.name);
      const status = el("span", "cruiser-car-state");
      head.append(name, status);
      card.append(head);

      // Eine kompakte Meta-Zeile: Route und Sensoren.
      const meta = el("div", "cruiser-car-meta");
      card.append(meta);

      // Drei Stats in einer Zeile: Label mit Wert ueber einem duennen Balken.
      const stats = el("div", "cruiser-car-stats");
      const bars = {};
      const mkStat = (key, label, className, title) => {
        const cell = el("div", "cruiser-car-stat");
        cell.title = title;
        const line = el("div", "cruiser-car-stat-line");
        line.append(el("span", "cruiser-car-stat-label", label));
        const value = el("output", "cruiser-car-stat-value");
        line.append(value);
        const b = bar(className);
        cell.append(line, b.wrap);
        stats.append(cell);
        bars[key] = { fill: b.fill, value };
      };
      mkStat("cargo", "Daten", "cruiser-cargo-bar", "Geladene Daten und ihr Wert");
      mkStat("damage", "Schaden", "cruiser-damage-bar", "Schaden in Prozent");
      mkStat("deadline", "Rest", "cruiser-deadline-bar", "Restzeit, bis die Daten verfallen");
      card.append(stats);

      const progress = el("div", "cruiser-car-progress");
      const progressLabel = el("output", "cruiser-car-progress-label");
      const progressBar = bar("cruiser-progress-bar");
      progress.append(progressLabel, progressBar.wrap);
      progress.hidden = true;
      card.append(progress);

      return { card, status, meta, bars, progress, progressLabel, progressBar: progressBar.fill };
    }

    function renderCarCard(car) {
      if (!carCards.has(car.id)) {
        carCards.set(car.id, buildCarCard(car));
      }
      const refs = carCards.get(car.id);
      refs.card.dataset.status = car.status;
      refs.card.dataset.sampling = String(Boolean(car.sampling));
      const samplePercent = Math.round((car.sampleProgress || 0) * 100);
      refs.status.textContent = car.sampling
        ? `Daten-Load ${samplePercent}%`
        : STATUS_LABELS[car.status] || car.status;
      const sensorText = car.sensorLabels.length > 0 ? car.sensorLabels.join(" + ") : "keine Sensoren";
      refs.meta.textContent = car.status === "downloading"
        ? `Garage · Zentrale gesperrt · ${car.downloadSecondsLeft}s · ${sensorText}`
        : car.status === "base"
          ? `Doomsday Radio · bereit in ${car.serviceTimer}s · ${sensorText}`
          : `${car.nodeName} → ${car.targetName}${car.baseWaiting ? " · Zentrale gesperrt" : ""} · ${sensorText}`;

      const cargoPct = Math.round((car.cargo / car.cargoCap) * 100);
      refs.bars.cargo.fill.style.setProperty("width", `${cargoPct}%`);
      refs.bars.cargo.value.value = `${Math.round(car.cargo)}/${car.cargoCap} · Wert ${car.cargoValue}`;
      refs.bars.damage.fill.style.setProperty("width", `${Math.round(car.damage)}%`);
      refs.bars.damage.value.value = `${Math.round(car.damage)}%`;
      const deadlinePct = Math.round((car.secondsLeft / car.tripLimit) * 100);
      refs.bars.deadline.fill.style.setProperty("width", `${deadlinePct}%`);
      refs.bars.deadline.value.value = car.status === "out" || car.status === "returning"
        ? `${car.secondsLeft}s`
        : "—";
      refs.card.dataset.deadlineLow = car.secondsLeft <= 20 && (car.status === "out" || car.status === "returning") ? "true" : "false";

      const showProgress = car.sampling || car.status === "broken" || car.status === "destroyed" || car.status === "downloading";
      refs.progress.hidden = !showProgress;
      if (showProgress) {
        if (car.status === "downloading") {
          const downloadPct = Math.round(car.downloadProgress * 100);
          refs.progressLabel.value = `⬇ Daten-Download: ${car.downloadSecondsLeft}s · ${downloadPct} %`;
          refs.progressBar.style.setProperty("width", `${downloadPct}%`);
        } else if (car.sampling) {
          refs.progressLabel.value = `⏳ Daten-Load: ${samplePercent} % · ${car.sampleSecondsLeft}s · ${car.sampleRate} Daten/s`;
          refs.progressBar.style.setProperty("width", `${samplePercent}%`);
        } else if (car.status === "broken") {
          refs.progressLabel.value = `🔧 Reparatur: ${car.repairSecondsLeft}s · ${Math.round(car.repairProgress * 100)} %`;
          refs.progressBar.style.setProperty("width", `${Math.round(car.repairProgress * 100)}%`);
        } else {
          refs.progressLabel.value = `Neuaufbau: ${Math.round(car.respawnProgress * 100)} %`;
          refs.progressBar.style.setProperty("width", `${Math.round(car.respawnProgress * 100)}%`);
        }
      }
    }

    // --- Flotten-Preview (3D-Modell des gewaehlten Autos) -----------------------

    function updateFleetPreview(snapshot) {
      const cars = snapshot && Array.isArray(snapshot.cars) ? snapshot.cars : [];
      const car = cars.find((entry) => entry.id === selectedCarId) || cars[0] || null;
      if (car && car.id !== selectedCarId) {
        selectedCarId = car.id;
      }
      for (const [id, refs] of carCards) {
        refs.card.setAttribute("class", `cruiser-car-card${id === selectedCarId ? " is-selected" : ""}`);
      }
      if (elements.fleetPreviewLabel) {
        elements.fleetPreviewLabel.textContent = car
          ? `${car.name} · ${STATUS_LABELS[car.status] || car.status}`
          : "–";
      }
      const sig = `${activeTab}|${selectedCarId || ""}`;
      if (sig === lastPreviewSig) {
        return;
      }
      const wasFleet = lastPreviewSig.indexOf("flotte|") === 0;
      lastPreviewSig = sig;
      if (typeof onFleetPreview !== "function") {
        return;
      }
      if (activeTab === "flotte" && car) {
        onFleetPreview(car.id, elements.fleetPreviewStage);
      } else if (wasFleet) {
        onFleetPreview(null, null);
      }
    }

    // --- Log-Stats (gesammelte Kennzahlen neben dem Feed) -----------------------

    const logStatRefs = new Map();

    function logStatValue(key, label, title) {
      if (!elements.logStats) {
        return null;
      }
      if (!logStatRefs.has(key)) {
        const row = el("div", "cruiser-log-stat");
        if (title) {
          row.title = title;
        }
        row.append(el("span", "cruiser-log-stat-label", label));
        const value = el("output", "cruiser-log-stat-value");
        row.append(value);
        elements.logStats.append(row);
        logStatRefs.set(key, value);
      }
      return logStatRefs.get(key);
    }

    function renderLogStats(snapshot) {
      if (!elements.logStats) {
        return;
      }
      const events = Array.isArray(snapshot.events) ? snapshot.events : [];
      const cars = Array.isArray(snapshot.cars) ? snapshot.cars : [];
      const count = (kind) => events.filter((event) => event.kind === kind).length;
      const sum = (pick) => cars.reduce((total, car) => total + (Number(pick(car)) || 0), 0);
      const set = (key, label, value, title) => {
        const out = logStatValue(key, label, title);
        if (out) {
          out.textContent = value;
        }
      };
      set("score", "Punkte", String(snapshot.score), "Gesammelte Punkte");
      set("dumps", "Lieferungen", String(snapshot.totalDumped), "Abgelieferte Datenladungen");
      set("events", "Ereignisse", String(events.length), "Eintraege im Log-Puffer");
      set("ev-dump", "· davon Lieferungen", String(count("dump")), "Dump-Ereignisse im Puffer");
      set("ev-loss", "· davon Verluste", String(count("loss") + count("timeout")), "Verlorene Ladungen");
      set("ev-broken", "· davon Pannen", String(count("broken")), "Kaputte Autos");
      set("ev-laser", "· davon Laser", String(count("laserWarning") + count("laserFired")), "Laserwarnungen und Einschlaege");
      set("fleet-out", "Unterwegs", String(cars.filter((car) => car.status === "out" || car.status === "returning").length), "Autos ausserhalb der Basis");
      set("fleet-base", "An der Basis", String(cars.filter((car) => car.status === "base" || car.status === "downloading").length), "Autos in der Garage");
      set("fleet-download", "Download", String(cars.filter((car) => car.status === "downloading").length), "Aktive Daten-Downloads");
      set("fleet-broken", "Kaputt/Zerstoert", String(cars.filter((car) => car.status === "broken" || car.status === "destroyed").length), "Autos in Reparatur oder Neuaufbau");
      const avgDamage = cars.length > 0 ? sum((car) => car.damage) / cars.length : 0;
      set("avg-damage", "Ø Schaden", `${Math.round(avgDamage)} %`, "Mittlerer Schaden der Flotte");
      set("cargo", "Daten an Bord", String(Math.round(sum((car) => car.cargo))), "Geladene Daten aller Autos");
      set("cargo-value", "Wert an Bord", String(Math.round(sum((car) => car.cargoValue))), "Wert der geladenen Daten");
    }

    // --- Feed ------------------------------------------------------------------

    function renderFeed(snapshot) {
      if (!elements.feed) {
        return;
      }
      const items = snapshot.events.slice(0, 60).map((event) => {
        const item = el("li", `cruiser-feed-${event.kind}`);
        item.textContent = `${event.time}s · ${event.text}`;
        return item;
      });
      if (items.length === 0) {
        items.push(el("li", "cruiser-feed-empty", "Die Flotte macht sich gleich auf den Weg."));
      }
      elements.feed.replaceChildren(...items);
    }

    // --- Render ------------------------------------------------------------------

    function render(snapshot) {
      if (!snapshot) {
        return;
      }
      if (elements.weather) {
        const weather = snapshot.weather;
        // Wetter-Effekte auf Autos, Drohnen und Laser kurz anfuehren.
        const effects = [];
        const factor = (value) => String(value).replace(".", ",");
        if (typeof weather.speedMul === "number" && weather.speedMul !== 1) {
          effects.push(`Autos ×${factor(weather.speedMul)}`);
        }
        if (typeof weather.satSpeedMul === "number" && weather.satSpeedMul !== 1) {
          effects.push(`Sats ×${factor(weather.satSpeedMul)}`);
        }
        if (typeof weather.laserScatterMul === "number" && weather.laserScatterMul !== 1) {
          effects.push(`Laser-Streuung ×${factor(weather.laserScatterMul)}`);
        }
        elements.weather.value = `Wetter: ${weather.label} · noch ${weather.secondsLeft}s`
          + (effects.length > 0 ? ` · ${effects.join(" · ")}` : "");
        elements.weather.dataset.weather = weather.type;
      }
      if (elements.laser) {
        const laser = snapshot.laser || { phase: "idle", secondsLeft: 0 };
        if (laser.phase === "warning") {
          elements.laser.value = `LASER-WARNUNG — Einschlag in ${laser.secondsLeft.toFixed(1)}s!`;
        } else if (laser.phase === "firing") {
          elements.laser.value = "Laser-Einschlag!";
        } else {
          elements.laser.value = `Drohnen scharf in ${Math.ceil(laser.secondsLeft)}s`;
        }
        elements.laser.dataset.phase = laser.phase;
      }
      if (elements.score) {
        elements.score.value = `${snapshot.score} Punkte`;
      }
      if (elements.dumps) {
        elements.dumps.value = `${snapshot.totalDumped} Lieferungen${snapshot.baseLocked ? " · ZENTRALE GESPERRT" : ""}`;
      }
      if (elements.carStatus) {
        for (const car of snapshot.cars) {
          renderCarCard(car);
        }
        // Karten in Snapshot-Reihenfolge anordnen.
        const cards = snapshot.cars.map((car) => carCards.get(car.id).card);
        elements.carStatus.replaceChildren(...cards);
      }
      renderFeed(snapshot);
      renderLogStats(snapshot);
      lastSnapshot = snapshot;
      updateFleetPreview(snapshot);
    }

    function setMessage(text) {
      if (elements.message) {
        elements.message.textContent = text || "";
        elements.message.hidden = !text;
      }
    }

    return { render, setMessage };
  }

  return { createCruiserView, STATUS_LABELS };
});
