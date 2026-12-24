(function attachAstroExtendedView(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.AstroExtendedView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroExtendedViewModule() {
  "use strict";

  const BODY_NAMES = Object.freeze({
    Sun: "Sonne",
    Moon: "Mond",
    Mercury: "Merkur",
    Venus: "Venus",
    Mars: "Mars",
    Jupiter: "Jupiter",
    Saturn: "Saturn",
    Uranus: "Uranus",
    Neptune: "Neptun",
    Pluto: "Pluto",
  });
  const BODY_SHORT = Object.freeze({
    Sun: "So",
    Moon: "Mo",
    Mercury: "Me",
    Venus: "Ve",
    Mars: "Ma",
    Jupiter: "Ju",
    Saturn: "Sa",
    Uranus: "Ur",
    Neptune: "Ne",
    Pluto: "Pl",
  });
  const BODIES = Object.freeze(Object.keys(BODY_NAMES));
  const EVENT_TYPES = Object.freeze(["aspect", "ingress", "station", "eclipse", "house"]);
  const EVENT_LABELS = Object.freeze({
    aspect: "Aspekt",
    ingress: "Ingress",
    station: "Station",
    eclipse: "Finsternis",
    house: "Haus",
    declination: "Deklination",
  });
  const NUMBER = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
  const FINE = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const VELOCITY = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

  function normalizeLongitude(value) {
    return ((value % 360) + 360) % 360;
  }

  function formatNumber(value, fine = false) {
    return Number.isFinite(value) ? (fine ? FINE : NUMBER).format(value) : "–";
  }

  function formatSigned(value, digits = 2) {
    if (!Number.isFinite(value)) return "–";
    const formatted = digits === 4 ? VELOCITY.format(Math.abs(value)) : digits === 2 ? FINE.format(Math.abs(value)) : NUMBER.format(Math.abs(value));
    return `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatted}`;
  }

  function isValidDate(date) {
    return date && typeof date.getTime === "function" && Number.isFinite(date.getTime());
  }

  function formatDate(date) {
    return isValidDate(date) ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "–";
  }

  function formatZodiac(value) {
    if (!value || !Number.isFinite(value.longitude)) return "–";
    return `${formatNumber(value.longitude)}° · ${value.sign || "–"} ${formatNumber(value.degreeInSign)}°`;
  }

  function formatCountdown(date, now) {
    if (!isValidDate(date) || !isValidDate(now)) return "–";
    const seconds = (date.getTime() - now.getTime()) / 1000;
    if (seconds <= 0) return "vorbei";
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${days > 0 ? `${days}d ` : ""}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  function element(document, tagName, className = "", text = "") {
    const node = document.createElement(tagName);
    if (className) node.className = className;
    if (text !== "") node.textContent = String(text);
    return node;
  }

  function svgElement(document, tagName, attributes = {}, text = "") {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tagName);
    for (const [name, value] of Object.entries(attributes)) {
      node.setAttribute(name, String(value));
    }
    if (text !== "") node.textContent = String(text);
    return node;
  }

  function panel(document, title, subtitle = "") {
    const section = element(document, "section", "astro-extended-panel");
    const heading = element(document, "div", "astro-extended-heading");
    const titleNode = element(document, "h2", "", title);
    heading.append(titleNode);
    if (subtitle) heading.append(element(document, "span", "astro-meta", subtitle));
    section.append(heading);
    return { section, heading, body: section };
  }

  function button(document, label, onClick) {
    const node = element(document, "button", "", label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  function stats(document, entries) {
    const grid = element(document, "div", "astro-extended-stats");
    for (const entry of entries) {
      const cell = element(document, "div");
      cell.append(element(document, "span", "", entry.label));
      const output = element(document, "output");
      output.value = String(entry.value ?? "–");
      cell.append(output);
      grid.append(cell);
    }
    return grid;
  }

  function table(document, headers, rows, emptyText = "Keine Einträge.") {
    const wrapper = element(document, "div", "astro-extended-table-wrap");
    const tableNode = element(document, "table", "astro-extended-table");
    const head = element(document, "thead");
    const headerRow = element(document, "tr");
    for (const header of headers) {
      const definition = typeof header === "string" ? { label: header } : header;
      const cell = element(document, "th", definition.className || "", definition.label);
      cell.scope = "col";
      headerRow.append(cell);
    }
    head.append(headerRow);
    const body = element(document, "tbody");
    if (rows.length === 0) {
      const row = element(document, "tr");
      const cell = element(document, "td", "astro-extended-empty", emptyText);
      cell.colSpan = headers.length;
      row.append(cell);
      body.append(row);
    } else {
      for (const values of rows) {
        const row = element(document, "tr");
        for (const value of values) {
          const cell = element(document, "td");
          if (value && typeof value === "object" && "tagName" in value) {
            cell.append(value);
          } else {
            cell.textContent = String(value ?? "–");
          }
          row.append(cell);
        }
        body.append(row);
      }
    }
    tableNode.append(head, body);
    wrapper.append(tableNode);
    return wrapper;
  }

  function field(document, label, input) {
    const wrapper = element(document, "label", "astro-extended-field");
    wrapper.append(element(document, "span", "", label), input);
    return wrapper;
  }

  function input(document, type, value, attributes = {}) {
    const node = element(document, "input");
    node.type = type;
    node.value = String(value ?? "");
    for (const [name, attributeValue] of Object.entries(attributes)) {
      node.setAttribute(name, String(attributeValue));
    }
    return node;
  }

  function select(document, options, value, onChange) {
    const node = element(document, "select");
    for (const option of options) {
      const definition = typeof option === "string" ? { value: option, label: option } : option;
      const optionNode = element(document, "option", "", definition.label);
      optionNode.value = String(definition.value);
      node.append(optionNode);
    }
    node.value = String(value ?? "");
    node.addEventListener("change", () => onChange(node.value));
    return node;
  }

  function checkbox(document, label, checked, onChange) {
    const wrapper = element(document, "label", "astro-extended-check");
    const node = input(document, "checkbox", "");
    node.checked = Boolean(checked);
    node.addEventListener("change", () => onChange(Boolean(node.checked)));
    wrapper.append(node, element(document, "span", "", label));
    return wrapper;
  }

  function phaseBadge(document, phase) {
    const labels = { direct: "direkt", retrograde: "retrograd", stationary: "stationär" };
    const badge = element(document, "span", "astro-phase", labels[phase] || phase || "–");
    badge.dataset.phase = phase || "unknown";
    return badge;
  }

  function eventType(document, type) {
    const badge = element(document, "span", "astro-event-type", EVENT_LABELS[type] || type);
    badge.dataset.type = type;
    return badge;
  }

  function point(longitude, radius, center = 200) {
    const angle = (longitude - 90) * Math.PI / 180;
    return {
      x: center + Math.cos(angle) * radius,
      y: center + Math.sin(angle) * radius,
    };
  }

  function createAstroExtendedView(options) {
    const { document } = options;
    const byId = (id) => document.querySelector(`#${id}`);
    const containers = {
      houses: byId("astro-houses-content"),
      dynamics: byId("astro-dynamics-content"),
      chart: byId("astro-chart-content"),
    };
    let current = null;

    function refreshButton() {
      return button(document, "Engine-Suchen aktualisieren", () => {
        if (options.onRefreshExtended) options.onRefreshExtended();
      });
    }

    function buildHouseWheel(model) {
      const svg = svgElement(document, "svg", {
        class: "astro-house-wheel",
        viewBox: "0 0 400 400",
        role: "img",
        "aria-label": "Häuserrad mit Aszendent, MC, Cusps und Körperpositionen",
      });
      svg.append(svgElement(document, "title", {}, "Häuserrad mit Aszendent, MC und aktuellen Häusern"));
      for (const radius of [180, 145, 82]) {
        svg.append(svgElement(document, "circle", { cx: 200, cy: 200, r: radius, class: "astro-house-ring" }));
      }
      const cusps = model.cusps || [];
      cusps.forEach((cusp, index) => {
        const start = point(cusp.longitude, 82);
        const end = point(cusp.longitude, 180);
        svg.append(svgElement(document, "line", {
          x1: start.x,
          y1: start.y,
          x2: end.x,
          y2: end.y,
          class: `astro-house-cusp${cusp.house === 1 || cusp.house === 10 ? " is-angle" : ""}`,
        }));
        const next = cusps[(index + 1) % cusps.length];
        const delta = normalizeLongitude(next.longitude - cusp.longitude);
        const labelPoint = point(cusp.longitude + delta / 2, 163);
        svg.append(svgElement(document, "text", {
          x: labelPoint.x,
          y: labelPoint.y + 3,
          class: "astro-house-label",
        }, String(cusp.house)));
      });
      (model.assignments || []).forEach((assignment, index) => {
        const radius = index % 2 === 0 ? 112 : 96;
        const bodyPoint = point(assignment.longitude, radius);
        const labelPoint = point(assignment.longitude, radius - 12);
        svg.append(
          svgElement(document, "circle", { cx: bodyPoint.x, cy: bodyPoint.y, r: 3.5, class: "astro-house-body-dot" }),
          svgElement(document, "text", { x: labelPoint.x, y: labelPoint.y, class: "astro-house-body-label" }, BODY_SHORT[assignment.body] || assignment.body),
        );
      });
      for (const [key, label] of [["ascendant", "ASC"], ["mc", "MC"]]) {
        const angle = model.angles?.[key];
        if (!angle) continue;
        const labelPoint = point(angle.longitude, 192);
        svg.append(svgElement(document, "text", { x: labelPoint.x, y: labelPoint.y + 3, class: "astro-house-angle-label" }, label));
      }
      return svg;
    }

    function renderHouses() {
      const container = containers.houses;
      container.replaceChildren();
      const model = current.houseModel;
      if (!model) {
        container.append(element(document, "p", "astro-extended-empty", "Häuserdaten noch nicht berechnet."));
        return;
      }
      const storeState = current.storeState;
      const header = panel(document, "Aszendent, MC und Häuser", "Zeit + Ort · tropisch");
      const systemSelect = select(document, [
        { value: "placidus", label: "Placidus" },
        { value: "whole-sign", label: "Ganzzeichen" },
        { value: "equal", label: "Gleiche Häuser" },
      ], storeState.houseSystem, (value) => options.onHouseSystemChange?.(value));
      header.heading.append(field(document, "Häusersystem", systemSelect), refreshButton());
      container.append(header.section);
      container.append(stats(document, [
        { label: "Aszendent", value: formatZodiac(model.angles.ascendant) },
        { label: "MC", value: formatZodiac(model.angles.mc) },
        { label: "System", value: model.system },
        { label: "Polar-Fallback", value: model.fallback ? "aktiv" : "nicht nötig" },
      ]));
      if (model.fallbackReason) container.append(element(document, "p", "astro-extended-note", model.fallbackReason));

      const layout = element(document, "div", "astro-houses-layout");
      const wheelPanel = panel(document, "Häuserrad", "Cusps und Körper");
      wheelPanel.body.append(buildHouseWheel(model));
      const cuspPanel = panel(document, "Hausspitzen", "12 Cusps");
      cuspPanel.body.append(table(document,
        ["Haus", "Cusp · Zeichen"],
        (model.cusps || []).map((cusp) => [cusp.house, formatZodiac(cusp)]),
      ));
      layout.append(wheelPanel.section, cuspPanel.section);
      container.append(layout);

      const transitByBody = new Map((model.houseTransits || []).map((transit) => [transit.body, transit]));
      const assignmentPanel = panel(document, "Häuser-Transite", "aktuelle Hausposition und nächste Cusp");
      assignmentPanel.body.append(table(document,
        ["Körper", "Länge", "Haus", "Nächste Cusp", "Distanz", "Zeit · Richtung"],
        (model.assignments || []).map((assignment) => {
          const transit = transitByBody.get(assignment.body);
          return [
            BODY_NAMES[assignment.body] || assignment.body,
            formatNumber(assignment.longitude) + "°",
            assignment.house,
            assignment.nextCuspHouse,
            `${formatNumber(assignment.distanceToNextCusp)}°`,
            transit ? `${formatDate(transit.time)} · ${transit.direction}` : "Suchen starten",
          ];
        }),
      ));
      container.append(assignmentPanel.section);

      const quadrantPanel = panel(document, "Quadranten", "Häuser 1–3 · 4–6 · 7–9 · 10–12");
      const quadrantGrid = element(document, "div", "astro-quadrant-grid");
      for (const quadrant of model.quadrants || []) {
        const card = element(document, "div", "astro-quadrant-card");
        card.append(
          element(document, "strong", "", `${quadrant.quadrant} · ${quadrant.name}`),
          element(document, "span", "", `Häuser ${quadrant.houses.join(" · ")}`),
          element(document, "span", "", quadrant.bodies.length ? quadrant.bodies.map((body) => BODY_NAMES[body] || body).join(" · ") : "keine Körper"),
        );
        quadrantGrid.append(card);
      }
      quadrantPanel.body.append(quadrantGrid);
      container.append(quadrantPanel.section);

      const parts = model.arabianParts;
      const partsPanel = panel(document, "Arabian Parts", parts?.isDay ? "Tagsformeln" : "Nachtformeln");
      partsPanel.body.append(table(document,
        ["Punkt", "Position", "Formel"],
        (parts?.parts || []).map((part) => [part.name, formatZodiac(part), part.formula]),
        "Keine Arabian Parts konfiguriert."),
      );
      partsPanel.body.append(element(document, "p", "astro-extended-note", "Traditionelle Formula-Varianten sind symbolische Konfiguration, keine gemessenen Himmelsdaten."));
      container.append(partsPanel.section);
    }

    function renderDynamics() {
      const container = containers.dynamics;
      container.replaceChildren();
      const header = panel(document, "Dynamik und Transit-Kalender", "echte Engine-Suchen");
      header.heading.append(refreshButton());
      container.append(header.section);
      if (current.status?.text) {
        const status = element(document, "p", "astro-extended-status", current.status.text);
        status.dataset.kind = current.status.kind || "info";
        container.append(status);
      }

      const retro = current.retroModel;
      const retroPanel = panel(document, "Retrogradphasen und Stationen", retro?.config?.stationOrb ? `Station ≤ ${retro.config.stationOrb}°/Tag` : "Längengeschwindigkeit");
      retroPanel.body.append(table(document,
        ["Körper", "λ", "Geschwindigkeit", "Phase", "Nächste Station"],
        (retro?.bodies || []).map((body) => [
          BODY_NAMES[body.body] || body.body,
          `${formatNumber(body.longitude)}°`,
          `${formatSigned(body.velocity, 4)}°/d`,
          phaseBadge(document, body.phase),
          body.nextStation ? `${formatDate(body.nextStation.time)} · ${body.nextStation.fromPhase} → ${body.nextStation.toPhase}` : "Suchen starten",
        ]),
      ));
      container.append(retroPanel.section);

      const declination = current.declinationModel;
      const declinationRows = (declination?.active || declination?.aspects || []).filter((aspect) => aspect.active);
      const declinationPanel = panel(document, "Deklinationsaspekte", `Parallel und Contra-Parallel · Orb ${declination?.config?.orb ?? current.storeState.settings.declinationOrb}°`);
      declinationPanel.body.append(table(document,
        ["Paar", "δ 1", "δ 2", "Aspekt", "Orb", "Richtung"],
        declinationRows.map((aspect) => [
          `${BODY_NAMES[aspect.body1] || aspect.body1}–${BODY_NAMES[aspect.body2] || aspect.body2}`,
          `${formatSigned(aspect.dec1)}°`,
          `${formatSigned(aspect.dec2)}°`,
          aspect.aspect,
          `${formatNumber(aspect.orb)}°`,
          aspect.applying === true ? "annähernd" : aspect.applying === false ? "entfernend" : "offen",
        ]),
        "Keine Deklinationsaspekte im konfigurierten Orb."),
      );
      container.append(declinationPanel.section);

      const settings = current.storeState.settings;
      const orbPanel = panel(document, "Orbs und Trigger-Filter", "global für alle Astro-Ansichten");
      const orbRow = element(document, "div", "astro-extended-toolbar");
      const orbScale = input(document, "number", settings.orbScale, { min: 0.25, max: 2, step: 0.05 });
      orbScale.addEventListener("change", () => options.onSettingsChange?.({ orbScale: Number(orbScale.value) }));
      const maxOrb = input(document, "number", settings.maxOrb, { min: 0.5, max: 15, step: 0.5 });
      maxOrb.addEventListener("change", () => options.onSettingsChange?.({ maxOrb: Number(maxOrb.value) }));
      const declinationOrb = input(document, "number", settings.declinationOrb, { min: 0.1, max: 10, step: 0.1 });
      declinationOrb.addEventListener("change", () => options.onSettingsChange?.({ declinationOrb: Number(declinationOrb.value) }));
      orbRow.append(
        field(document, "Orb-Skalierung", orbScale),
        field(document, "Maximal-Orb", maxOrb),
        field(document, "Deklinations-Orb", declinationOrb),
      );
      orbPanel.body.append(orbRow);
      const orbFilters = element(document, "div", "astro-extended-filters");
      orbFilters.append(checkbox(document, EVENT_LABELS.declination, settings.filters.declination !== false, (checked) => {
        options.onSettingsChange?.({ filters: { ...settings.filters, declination: checked } });
      }));
      orbPanel.body.append(orbFilters);
      container.append(orbPanel.section);

      const calendarPanel = panel(document, "Transit-Kalender", "Aspekte · Ingress · Stationen · Finsternisse · Häuser");
      const filters = element(document, "div", "astro-extended-filters");
      for (const type of EVENT_TYPES) {
        filters.append(checkbox(document, EVENT_LABELS[type], settings.filters[type] !== false, (checked) => {
          options.onSettingsChange?.({ filters: { ...settings.filters, [type]: checked } });
        }));
      }
      const horizon = input(document, "number", settings.calendarHorizon, { min: 1, max: 400, step: 1 });
      horizon.addEventListener("change", () => options.onSettingsChange?.({ calendarHorizon: Number(horizon.value) }));
      const bodyFilter = select(document, [
        { value: "", label: "Alle Körper" },
        ...BODIES.map((body) => ({ value: body, label: BODY_NAMES[body] })),
      ], settings.bodies[0] || "", (value) => options.onSettingsChange?.({ bodies: value ? [value] : [] }));
      filters.append(field(document, "Horizont (Tage)", horizon), field(document, "Körper", bodyFilter), refreshButton());
      calendarPanel.body.append(filters);
      const events = current.calendarModel?.events || [];
      calendarPanel.body.append(table(document,
        ["Zeit", "Countdown", "Typ", "Ereignis", "Detail"],
        events.map((event) => [
          formatDate(event.time),
          formatCountdown(event.time, current.snapshot.time),
          eventType(document, event.type),
          event.title,
          event.detail || event.source || "Engine",
        ]),
        "Noch keine Kalenderevents. Engine-Suchen aktualisieren."),
      );
      container.append(calendarPanel.section);
    }

    function renderChart() {
      const container = containers.chart;
      container.replaceChildren();
      const shape = current.shapeModel;
      const shapePanel = panel(document, "Chartform", "Arithmetik der vorhandenen Längen");
      if (shape) {
        const card = element(document, "div", "astro-shape-card");
        card.append(
          element(document, "strong", "astro-shape-name", shape.name || shape.type),
          element(document, "span", "", `Überdeckung ${formatNumber(shape.coverage)}° · größte Lücke ${formatNumber(shape.largestGap)}°${shape.leader ? ` · Leader ${(Array.isArray(shape.leader) ? shape.leader : [shape.leader]).map((body) => BODY_NAMES[body] || body).join(", ")}` : ""}`),
          element(document, "span", "", shape.description || ""),
        );
        shapePanel.body.append(card, stats(document, [
          { label: "Typ", value: shape.type },
          { label: "Cluster", value: shape.clusters?.length ?? 0 },
          { label: "Lücken", value: shape.gaps?.length ?? 0 },
          { label: "Symbolik", value: "Regelwerk offen" },
        ]));
      } else {
        shapePanel.body.append(element(document, "p", "astro-extended-empty", "Chartform noch nicht berechnet."));
      }
      container.append(shapePanel.section);

      const dignities = current.dignitiesModel;
      const dignityPanel = panel(document, "Essentielle Würden", "offene traditionelle Symbolik-Tabellen");
      dignityPanel.body.append(table(document,
        ["Körper", "Zeichen", "Domicil", "Exaltation", "Triplizität", "Detriment", "Fall"],
        (dignities?.entries || []).map((entry) => [
          BODY_NAMES[entry.body] || entry.body,
          `${entry.sign} ${formatNumber(entry.degreeInSign)}°`,
          entry.domicile?.active ? entry.domicile.ruler : "–",
          entry.exaltation?.active ? `${entry.exaltation.sign} ${formatNumber(entry.exaltation.degree)}°` : "–",
          entry.triplicity?.active ? `${entry.triplicity.level}: ${entry.triplicity.ruler}` : "–",
          entry.detriment?.active ? "aktiv" : "–",
          entry.fall?.active ? `${entry.fall.sign} ${formatNumber(entry.fall.degree)}°` : "–",
        ]),
      ));
      dignityPanel.body.append(element(document, "p", "astro-extended-note", "Domicil, Exaltation, Triplizität, Detriment und Fall sind traditionelle Zuordnungen und keine physikalischen Messgrößen. Outer Planets ohne klassische Zuordnung bleiben leer."));
      container.append(dignityPanel.section);

      const receptions = current.receptionsModel;
      const receptionPanel = panel(document, "Rezeptionen", "gegenseitige Reception und Herrscherketten");
      const mutualGrid = element(document, "div", "astro-reception-grid");
      for (const mutual of receptions?.mutual || []) {
        const card = element(document, "div", "astro-reception-card");
        card.append(
          element(document, "strong", "", `${BODY_NAMES[mutual.body1] || mutual.body1} ↔ ${BODY_NAMES[mutual.body2] || mutual.body2}`),
          element(document, "span", "", `${mutual.body1Sign} ↔ ${mutual.body2Sign}`),
          element(document, "span", "", `Herrscher ${mutual.ruler1} / ${mutual.ruler2}`),
        );
        mutualGrid.append(card);
      }
      if ((receptions?.mutual || []).length === 0) mutualGrid.append(element(document, "p", "astro-extended-empty", "Keine gegenseitige Reception im klassischen Herrschermodell."));
      receptionPanel.body.append(mutualGrid);
      receptionPanel.body.append(table(document,
        ["Start", "Herrscherkette", "Geschlossen", "Reception"],
        (receptions?.chains || []).map((chain) => [
          BODY_NAMES[chain.body] || chain.body,
          element(document, "span", "astro-chain", chain.steps.map((step) => `${BODY_NAMES[step.body] || step.body} in ${step.sign} → ${step.ruler ? BODY_NAMES[step.ruler] || step.ruler : "–"}`).join(" · ")),
          chain.closed ? "ja" : "nein",
          chain.mutual ? "ja" : "nein",
        ]),
      ));
      container.append(receptionPanel.section);

      const midpoints = current.midpointsModel;
      const midpointPanel = panel(document, "Mittelpunkte und Achsen", `Orb ${midpoints?.orb ?? 1}°`);
      const rows = (midpoints?.midpoints || []).slice(0, 40).map((midpoint) => {
        const contacts = element(document, "div", "astro-contact-list");
        for (const contact of midpoint.contacts || []) {
          contacts.append(element(document, "span", "", `${BODY_NAMES[contact.body] || contact.body} · ${contact.axis === "midpoint" ? "M" : "O"} · ${formatNumber(contact.orb)}°`));
        }
        return [
          `${BODY_NAMES[midpoint.body1] || midpoint.body1}/${BODY_NAMES[midpoint.body2] || midpoint.body2}`,
          `${formatNumber(midpoint.longitude)}°`,
          `${formatNumber(midpoint.opposite)}°`,
          contacts,
        ];
      });
      midpointPanel.body.append(table(document, ["Paar", "Mittelpunkt", "Opposition", "Kontakte"], rows, "Keine Mittelpunktaktivitäten im Orb."));
      container.append(midpointPanel.section);
    }


    function render(model) {
      current = model;
      renderHouses();
      renderDynamics();
      renderChart();
    }

    return {
      render,
      getCurrent: () => current,
    };
  }

  return { createAstroExtendedView };
});
