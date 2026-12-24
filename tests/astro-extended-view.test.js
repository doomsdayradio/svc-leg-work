const test = require("node:test");
const assert = require("node:assert/strict");
const Astronomy = require("astronomy-engine");
const AstroData = require("../astro.js");
const SymbolicAstro = require("../symbolic-astro.js");
const AstroHouses = require("../astro-houses.js");
const AstroDynamics = require("../astro-dynamics.js");
const AstroChart = require("../astro-chart.js");
const AstroStore = require("../astro-store.js");
const AstroExtendedView = require("../astro-extended-view.js");

// ---------------------------------------------------------------------------
// Fake-DOM (Stil wie tests/app.test.js, erweitert um listen-Faehige Listener)
// ---------------------------------------------------------------------------

function createElement(tagName = "div") {
  return {
    tagName,
    value: "",
    textContent: "",
    className: "",
    dataset: {},
    attributes: {},
    listeners: {},
    children: [],
    checked: false,
    type: "",
    setAttribute(name, value) {
      if (name === "class") {
        this.className = String(value);
      }
      this.attributes[name] = String(value);
    },
    addEventListener(name, listener) {
      if (!this.listeners[name]) {
        this.listeners[name] = [];
      }
      this.listeners[name].push(listener);
    },
    append(...children) {
      this.children.push(...children);
    },
    replaceChildren(...children) {
      this.children = [...children];
    },
  };
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children || []) {
    walk(child, visit);
  }
}

function findAll(root, predicate) {
  const matches = [];
  walk(root, (node) => {
    if (predicate(node)) {
      matches.push(node);
    }
  });
  return matches;
}

function findOne(root, predicate) {
  return findAll(root, predicate)[0] || null;
}

// Sammelt textContent und String-Werte (output.value, input.value, ...) des ganzen Baums,
// damit auch [object Object]-Fehler in Stats/Outputs sichtbar werden.
function serialize(node) {
  let text = typeof node.textContent === "string" ? node.textContent : "";
  if (typeof node.value === "string" && node.value !== "") {
    text += node.value;
  }
  for (const child of node.children || []) {
    text += serialize(child);
  }
  return text;
}

function fire(node, name) {
  for (const listener of node.listeners[name] || []) {
    listener();
  }
}

function clickButton(root, label) {
  const node = findOne(root, (candidate) => candidate.tagName === "button" && candidate.textContent === label);
  assert.ok(node, `Button "${label}" muss existieren`);
  fire(node, "click");
  return node;
}

function selectByOptions(root, values) {
  return findOne(root, (node) => node.tagName === "select"
    && node.children.length === values.length
    && node.children.every((option, index) => option.value === values[index]));
}

function findCheckbox(root, label) {
  const wrapper = findOne(root, (node) => node.tagName === "label"
    && node.children.some((child) => child.tagName === "input" && child.type === "checkbox")
    && node.children.some((child) => child.tagName === "span" && child.textContent === label));
  return wrapper ? wrapper.children.find((child) => child.tagName === "input") : null;
}

function tableRows(table) {
  const body = table.children.find((child) => child.tagName === "tbody");
  return body ? body.children : [];
}

function tablesOf(root) {
  return findAll(root, (node) => node.tagName === "table");
}

function createDocument() {
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, createElement("div"));
      }
      return elements.get(selector);
    },
    createElement(tagName) {
      return createElement(tagName);
    },
    createElementNS(namespace, tagName) {
      return createElement(tagName);
    },
  };
  return { document, elements };
}

function createTestStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

const FIXTURE_DATE = new Date("2026-06-15T12:00:00Z");
const SNAPSHOT = AstroData.getAstronomySnapshot(FIXTURE_DATE, AstroData.createObserver());
const POSITIONS = SNAPSHOT.positions.map((position) => SymbolicAstro.getZodiacPosition(position));
const HOUSE_MODEL = AstroHouses.createHouseModel(SNAPSHOT, { system: "placidus", includeTransits: false });
const RETRO_MODEL = AstroDynamics.getRetrogradeModel(SNAPSHOT, { includeStations: false });
const DECLINATION_MODEL = AstroDynamics.getDeclinationAspects(SNAPSHOT, { orb: 1, includeTrend: false });
const INGRESS_EVENTS = AstroDynamics.findNextIngressEvents(SNAPSHOT, { bodies: ["Moon", "Sun"], horizonDays: 40 });
const CALENDAR_MODEL = AstroDynamics.createTransitCalendar(
  { snapshot: SNAPSHOT, retrogradeModel: RETRO_MODEL, houseModel: HOUSE_MODEL, ingressEvents: INGRESS_EVENTS },
  { horizonDays: 90 },
);
const SHAPE_MODEL = AstroChart.getChartShape(POSITIONS);
const DIGNITIES_MODEL = AstroChart.getEssentialDignities(POSITIONS, { isDay: HOUSE_MODEL.arabianParts.isDay });
const RECEPTIONS_MODEL = AstroChart.getReceptions(POSITIONS);
const MIDPOINTS_MODEL = AstroChart.getMidpoints(POSITIONS, { orb: 1 });
function buildModel() {
  const store = AstroStore.createAstroStore(createTestStorage());
  const storeState = store.getState();
  const model = {
    snapshot: SNAPSHOT,
    storeState,
    houseModel: HOUSE_MODEL,
    status: { text: "Engine-Suchen aktuell.", kind: "info" },
    retroModel: RETRO_MODEL,
    declinationModel: DECLINATION_MODEL,
    calendarModel: CALENDAR_MODEL,
    shapeModel: SHAPE_MODEL,
    dignitiesModel: DIGNITIES_MODEL,
    receptionsModel: RECEPTIONS_MODEL,
    midpointsModel: MIDPOINTS_MODEL,
  };
  return { model, store, storeState };
}

function createHarness(model, store) {
  const { document, elements } = createDocument();
  const calls = {
    houseSystem: [],
    settings: [],
    refresh: 0,
  };
  const view = AstroExtendedView.createAstroExtendedView({
    document,
    onHouseSystemChange: (value) => calls.houseSystem.push(value),
    onSettingsChange: (patch) => calls.settings.push(patch),
    onRefreshExtended: () => {
      calls.refresh += 1;
    },
  });
  const containers = {
    houses: elements.get("#astro-houses-content"),
    dynamics: elements.get("#astro-dynamics-content"),
    chart: elements.get("#astro-chart-content"),
  };
  return { view, containers, calls };
}

// ---------------------------------------------------------------------------
// UMD / API
// ---------------------------------------------------------------------------

test("UMD: root.AstroExtendedView und module.exports sind identisch", () => {
  assert.equal(globalThis.AstroExtendedView, AstroExtendedView);
  assert.equal(typeof AstroExtendedView.createAstroExtendedView, "function");
});

// ---------------------------------------------------------------------------
// render(): Häuser
// ---------------------------------------------------------------------------

test("render(): Häuser-Tab mit Rad-SVG, Cusp-Tabelle, Zuordnungen, Quadranten und Arabian Parts", () => {
  const { model, store } = buildModel();
  const { view, containers } = createHarness(model, store);
  view.render(model);

  const houses = containers.houses;
  assert.ok(houses.children.length > 0, "Häuser-Container ist befüllt");

  // Häuserrad-SVG mit Cusps, Körperpunkten und Achsenbeschriftung
  const wheel = findOne(houses, (node) => node.tagName === "svg"
    && node.className.split(/\s+/).includes("astro-house-wheel"));
  assert.ok(wheel, "Häuserrad-SVG vorhanden");
  assert.equal(wheel.attributes.viewBox, "0 0 400 400");
  const cuspLines = findAll(wheel, (node) => node.tagName === "line" && node.className.includes("astro-house-cusp"));
  assert.equal(cuspLines.length, 12, "12 Cusp-Linien");
  const bodyDots = findAll(wheel, (node) => node.tagName === "circle" && node.className.includes("astro-house-body-dot"));
  assert.equal(bodyDots.length, 10, "10 Körperpunkte");
  const houseLabels = findAll(wheel, (node) => node.className.split(/\s+/).includes("astro-house-label"));
  assert.equal(houseLabels.length, 12, "12 Hausnummern");
  const angleLabels = findAll(wheel, (node) => node.className.split(/\s+/).includes("astro-house-angle-label"));
  assert.deepEqual(angleLabels.map((node) => node.textContent), ["ASC", "MC"]);

  // Tabellen: Hausspitzen, Häuser-Transite, Arabian Parts
  const tables = tablesOf(houses);
  assert.equal(tables.length, 3);
  assert.equal(tableRows(tables[0]).length, 12, "12 Cusp-Zeilen");
  assert.equal(tableRows(tables[1]).length, 10, "10 Zuordnungs-Zeilen");
  assert.equal(tableRows(tables[2]).length, model.houseModel.arabianParts.parts.length, "Arabian-Parts-Zeilen");

  // Echte Inhalte statt Platzhalter
  const cuspText = serialize(tables[0]);
  assert.match(cuspText, /°/, "Cusps mit Gradangabe");
  assert.ok(cuspText.includes(model.houseModel.cusps[0].sign), "Cusp-Zeichenname sichtbar");
  const assignmentText = serialize(tables[1]);
  assert.ok(assignmentText.includes("Sonne") && assignmentText.includes("Pluto"), "Körpernamen sichtbar");
  assert.ok(assignmentText.includes("Suchen starten"), "Ohne Transit-Suche ehrlicher Hinweis");
  const partsText = serialize(tables[2]);
  assert.match(partsText, /ASC|Mond|Sonne/, "Arabian-Parts-Formeln sichtbar");
  assert.ok(serialize(houses).includes("symbolische Konfiguration, keine gemessenen Himmelsdaten"), "Symbolik-Hinweis sichtbar");

  // Quadranten und Stats
  const quadrantCards = findAll(houses, (node) => node.className.split(/\s+/).includes("astro-quadrant-card"));
  assert.equal(quadrantCards.length, 4, "4 Quadranten-Karten");
  const outputs = findAll(houses, (node) => node.tagName === "output").map((node) => node.value);
  assert.ok(outputs.some((value) => value.includes("°")), "Aszendent/MC mit Gradangabe in den Stats");
  assert.ok(outputs.includes("placidus"), "System-Stat sichtbar");

  // Häusersystem-Select mit Store-Wert
  const systemSelect = selectByOptions(houses, ["placidus", "whole-sign", "equal"]);
  assert.ok(systemSelect, "Häusersystem-Select vorhanden");
  assert.equal(systemSelect.value, "placidus");
});

// ---------------------------------------------------------------------------
// render(): Dynamik
// ---------------------------------------------------------------------------

test("render(): Dynamik-Tab mit Retrograd-Tabelle, Deklination und echtem Transit-Kalender", () => {
  const { model, store } = buildModel();
  const { view, containers } = createHarness(model, store);
  view.render(model);

  const dynamics = containers.dynamics;
  const status = findOne(dynamics, (node) => node.className.split(/\s+/).includes("astro-extended-status"));
  assert.ok(status, "Statuszeile vorhanden");
  assert.equal(status.textContent, "Engine-Suchen aktuell.");
  assert.equal(status.dataset.kind, "info");

  const tables = tablesOf(dynamics);
  assert.equal(tables.length, 3, "Retro-, Deklinations- und Kalender-Tabelle");

  // Retrograd-Tabelle: 10 echte Körper mit Geschwindigkeit und Phase
  const retroRows = tableRows(tables[0]);
  assert.equal(retroRows.length, 10);
  const retroText = serialize(tables[0]);
  assert.ok(retroText.includes("Sonne") && retroText.includes("Pluto"), "Körpernamen sichtbar");
  assert.match(retroText, /°\/d/, "Geschwindigkeiten in Grad/Tag");
  assert.ok(retroText.includes("Suchen starten"), "Ohne Stations-Suche ehrlicher Hinweis");
  const phaseBadges = findAll(tables[0], (node) => node.className.split(/\s+/).includes("astro-phase"));
  assert.equal(phaseBadges.length, 10);
  for (const badge of phaseBadges) {
    assert.ok(["direct", "retrograde", "stationary"].includes(badge.dataset.phase), `Phase ${badge.dataset.phase}`);
  }

  // Deklinations-Tabelle: echte aktive Paare oder ehrlicher Leer-Hinweis
  const declinationRows = tableRows(tables[1]);
  if (model.declinationModel.active.length === 0) {
    assert.ok(serialize(tables[1]).includes("Keine Deklinationsaspekte"), "Leer-Hinweis bei Orb 1");
  } else {
    assert.equal(declinationRows.length, model.declinationModel.active.length);
    assert.match(serialize(tables[1]), /Parallel/, "Parallel/Contra-Parallel sichtbar");
  }

  // Transit-Kalender: echte Engine-Events (Ingress-Suchen + Finsternisse aus dem Snapshot)
  assert.ok(model.calendarModel.events.length > 0, "Fixture enthaelt echte Kalender-Events");
  assert.ok(model.calendarModel.events.some((event) => event.type === "ingress"), "Mindestens ein Ingress");
  const calendarRows = tableRows(tables[2]);
  assert.equal(calendarRows.length, model.calendarModel.events.length);
  const calendarText = serialize(tables[2]);
  assert.ok(calendarText.includes("Ingress"), "Event-Typ-Badge sichtbar");
  assert.match(calendarText, /\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/, "Formatierte Event-Zeit");
  const typeBadges = findAll(tables[2], (node) => node.className.split(/\s+/).includes("astro-event-type"));
  assert.ok(typeBadges.length > 0, "Typ-Badges vorhanden");

  // Filter-Checkboxen und Horizont-Eingabe
  const checkboxes = findAll(dynamics, (node) => node.tagName === "input" && node.type === "checkbox");
  assert.equal(checkboxes.length, 6, "Fuenf Event-Typ-Filter plus Deklinations-Filter");
  const horizon = findOne(dynamics, (node) => node.tagName === "input" && node.attributes.min === "1" && node.attributes.max === "400");
  assert.ok(horizon, "Horizont-Eingabe vorhanden");
  assert.equal(horizon.value, "90");
});

test("render(): Deklinationstabelle mit weitem Orb zeigt echte Parallel-Zeilen", () => {
  const { model, store } = buildModel();
  const wideDeclination = AstroDynamics.getDeclinationAspects(SNAPSHOT, { orb: 90, includeTrend: false });
  assert.ok(wideDeclination.active.length > 0, "Wie Orb 90 aktive Paare liefert");
  const wideModel = { ...model, declinationModel: wideDeclination };
  const { view, containers } = createHarness(wideModel, store);
  view.render(wideModel);

  const tables = tablesOf(containers.dynamics);
  const rows = tableRows(tables[1]);
  assert.equal(rows.length, wideDeclination.active.length, "Eine Zeile pro aktivem Paar");
  for (const row of rows) {
    const cells = row.children;
    assert.equal(cells.length, 6);
    assert.ok(cells[3].textContent === "Parallel" || cells[3].textContent === "Contra-Parallel", `Aspekt ${cells[3].textContent}`);
    assert.match(cells[4].textContent, /°$/, "Orb mit Gradangabe");
    assert.equal(cells[5].textContent, "offen", "Ohne Trend-Berechnung offen");
  }
  const text = serialize(tables[1]);
  assert.ok(text.includes("–"), "Paarnamen mit Gedankenstrich");
  assert.ok(!text.includes("[object Object]"), "Keine [object Object]-Artefakte");
});

// ---------------------------------------------------------------------------
// render(): Chart
// ---------------------------------------------------------------------------

test("render(): Chart-Tab mit Chartform, Wuerden, Rezeptionen und Midpoints", () => {
  const { model, store } = buildModel();
  const { view, containers } = createHarness(model, store);
  view.render(model);

  const chart = containers.chart;

  // Chartform-Karte aus echten Laengen
  const shapeCard = findOne(chart, (node) => node.className.split(/\s+/).includes("astro-shape-card"));
  assert.ok(shapeCard, "Chartform-Karte vorhanden");
  const shapeText = serialize(shapeCard);
  assert.ok(shapeText.includes(model.shapeModel.name), "Form-Name sichtbar");
  assert.match(shapeText, /Überdeckung/, "Überdeckung sichtbar");
  assert.match(shapeText, /größte Lücke/, "Größte Lücke sichtbar");

  const tables = tablesOf(chart);
  assert.equal(tables.length, 3, "Wuerden-, Ketten- und Midpoint-Tabelle");

  // Essentielle Wuerden: eine Zeile pro Körper, alle Spalten beschriftet
  assert.equal(tableRows(tables[0]).length, 10);
  const dignityText = serialize(tables[0]);
  for (const header of ["Körper", "Zeichen", "Domicil", "Exaltation", "Triplizität", "Detriment", "Fall"]) {
    assert.ok(dignityText.includes(header), `Spalte ${header}`);
  }
  assert.ok(dignityText.includes("Sonne"), "Körpername in Wuerden-Tabelle");
  assert.ok(serialize(chart).includes("keine physikalischen Messgrößen"), "Symbolik-Hinweis sichtbar");

  // Rezeptions-Herrscherketten: eine Zeile pro Körper
  assert.equal(tableRows(tables[1]).length, 10);
  assert.match(serialize(tables[1]), /→/, "Herrscherkette mit Pfeilen");

  // Midpoints: 45 Paare, View begrenzt auf 40 Zeilen
  assert.equal(model.midpointsModel.midpoints.length, 45);
  assert.equal(tableRows(tables[2]).length, 40);
  const midpointText = serialize(tables[2]);
  assert.ok(midpointText.includes("Sonne/Mond"), "Paarname sichtbar");
  assert.match(midpointText, /°/, "Midpoint-Längen mit Gradangabe");
});

// ---------------------------------------------------------------------------
// render(): globale Pruefung
// ---------------------------------------------------------------------------

test("render(): kein Container enthaelt '[object Object]'", () => {
  const { model, store } = buildModel();
  const { view, containers } = createHarness(model, store);
  view.render(model);

  for (const [name, container] of Object.entries(containers)) {
    assert.ok(container.children.length > 0, `${name}-Container ist befüllt`);
    assert.ok(!serialize(container).includes("[object Object]"), `${name} ohne [object Object]`);
  }
});

// ---------------------------------------------------------------------------
// Callbacks
// ---------------------------------------------------------------------------

test("Callback: Häusersystem-Wechsel und Refresh-Button melden sich", () => {
  const { model, store } = buildModel();
  const { view, containers, calls } = createHarness(model, store);
  view.render(model);

  const systemSelect = selectByOptions(containers.houses, ["placidus", "whole-sign", "equal"]);
  assert.ok(systemSelect);
  systemSelect.value = "equal";
  fire(systemSelect, "change");
  assert.deepEqual(calls.houseSystem, ["equal"]);

  const refresh = findOne(containers.houses, (node) => node.tagName === "button" && node.textContent === "Engine-Suchen aktualisieren");
  assert.ok(refresh, "Refresh-Button vorhanden");
  fire(refresh, "click");
  assert.equal(calls.refresh, 1);
});

test("Callback: Event-Filter-Checkbox meldet Settings-Patch", () => {
  const { model, store } = buildModel();
  const { view, containers, calls } = createHarness(model, store);
  view.render(model);

  const aspectCheckbox = findCheckbox(containers.dynamics, "Aspekt");
  assert.ok(aspectCheckbox, "Aspekt-Filter vorhanden");
  assert.equal(aspectCheckbox.checked, true);
  aspectCheckbox.checked = false;
  fire(aspectCheckbox, "change");

  assert.equal(calls.settings.length, 1);
  assert.equal(calls.settings[0].filters.aspect, false);
  assert.equal(calls.settings[0].filters.ingress, true, "Übrige Filter bleiben unverändert");
});
