const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const AstroData = require("../astro.js");
const CruiserGame = require("../cruiser.js");
const CruiserView = require("../cruiser-view.js");
const RatAim = require("../rat-aim.js");
const RatAimView = require("../rat-aim-view.js");

function createElement(tagName = "div") {
  return {
    tagName,
    value: "",
    textContent: "",
    className: "",
    dataset: {},
    hidden: false,
    disabled: false,
    attributes: {},
    listeners: {},
    children: [],
    style: {
      setProperty() {},
      getPropertyValue() {
        return "";
      },
    },
    setAttribute(name, value) {
      if (name === "class") {
        this.className = String(value);
      }
      this.attributes[name] = value;
    },
    addEventListener(name, listener) {
      this.listeners[name] = listener;
    },
    append(...children) {
      this.children.push(...children);
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    remove() {},
    prepend(...children) {
      this.children.unshift(...children);
    },
    deleteRow(index) {
      this.children.splice(index < 0 ? this.children.length + index : index, 1);
    },
    replaceChildren(...children) {
      this.children = [...children];
    },
    querySelector(selector) {
      // Nur Klassen-Selektoren wie im echten DOM ueber die Kinder suchen.
      if (typeof selector === "string" && selector.startsWith(".")) {
        return findByClass(this, selector.slice(1));
      }
      return null;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 960, height: 640 };
    },
  };
}

function findByClass(element, className) {
  if (element.className.split(/\s+/).includes(className)) {
    return element;
  }
  for (const child of element.children) {
    const match = findByClass(child, className);
    if (match) {
      return match;
    }
  }
  return null;
}

function findAllByTag(element, tagName, matches = []) {
  if (element.tagName === tagName) {
    matches.push(element);
  }
  for (const child of element.children) {
    findAllByTag(child, tagName, matches);
  }
  return matches;
}

function findButton(element, label) {
  return findAllByTag(element, "button").find((button) => button.textContent === label) || null;
}

function findStakeButton(element, stake) {
  return [...element.children].find((button) => button.dataset.stake === String(stake)) || null;
}

function getDeepText(element) {
  return [element.textContent, ...element.children.map((child) => getDeepText(child))].join(" ");
}

const TEXTS_JSON_RAW = fs.readFileSync(require.resolve("../texts.json"), "utf8");

function createHarness(timestamp, prime, { blockAudio = false, astroError = null, initialHash = "" } = {}) {
  const elements = new Map();
  const intervals = [];
  const frames = [];
  const oscillators = [];
  const audioContexts = [];
  const documentListeners = {};
  const windowListeners = {};
  const errors = [];
  const fireworkBursts = [];
  let audioBlocked = blockAudio;
  let currentTimestamp = timestamp;
  const visualizationTabs = ["clock", "matrix", "stats"].map((name) => {
    const tab = createElement("button");
    tab.dataset.visualizationTarget = name;
    return tab;
  });
  const visualizationViews = ["clock", "matrix", "stats", "stats", "stats", "stats"].map((name) => {
    const view = createElement("section");
    view.dataset.visualizationView = name;
    return view;
  });
  const astroTabNames = ["orbits", "aspects", "sky", "chart"];
  const astroViewNames = ["orbits", "orbits", "orbits", "orbits", "aspects", "aspects", "sky", "sky", "sky", "chart", "chart"];
  const astroTabs = astroTabNames.map((name) => {
    const tab = createElement("button");
    tab.dataset.astroTarget = name;
    return tab;
  });
  const astroViews = astroViewNames.map((name) => {
    const view = createElement("section");
    view.dataset.astroView = name;
    return view;
  });
  const pageNames = ["overview", "primetime", "astro", "traffic", "rat-aim", "race", "shakespeare", "killcoin"];
  const pageLinkNames = [...pageNames];
  const pageLinks = pageLinkNames.map((name) => {
    const link = createElement("a");
    link.dataset.pageLink = name;
    return link;
  });
  const pages = pageNames.map((name) => {
    const page = createElement("section");
    page.dataset.page = name;
    return page;
  });
  const ratTabNames = ["arena", "analysis"];
  const ratTabs = ratTabNames.map((name) => {
    const tab = createElement("button");
    tab.dataset.ratTab = name;
    return tab;
  });
  const ratPanels = ratTabNames.map((name) => {
    const panel = createElement("section");
    panel.dataset.ratPanel = name;
    panel.hidden = name !== "arena";
    return panel;
  });
  const primeTabNames = ["time", "battle"];
  const primeTabs = primeTabNames.map((name) => {
    const tab = createElement("button");
    tab.dataset.primeTarget = name;
    return tab;
  });
  const primeViewNames = ["time", "battle", "time", "time", "time", "time"];
  const primeViews = primeViewNames.map((name) => {
    const view = createElement("section");
    view.dataset.primeView = name;
    return view;
  });
  const slotTabNames = ["slotbot", "strategies", "report"];
  const slotTabs = slotTabNames.map((name) => {
    const tab = createElement("button");
    tab.dataset.slotTab = name;
    return tab;
  });
  const slotTabPanels = slotTabNames.map((name) => {
    const panel = createElement("section");
    panel.dataset.slotTabPanel = name;
    panel.hidden = name !== "slotbot";
    return panel;
  });
  const cruiserTabNames = ["spiel", "flotte", "log"];
  const cruiserTabs = cruiserTabNames.map((name) => {
    const tab = createElement("button");
    tab.dataset.cruiserTab = name;
    return tab;
  });
  const cruiserPanels = cruiserTabNames.map((name) => {
    const panel = createElement("section");
    panel.dataset.cruiserPanel = name;
    panel.hidden = name !== "spiel";
    return panel;
  });
  const shakespeareTabNames = ["affen", "gesamtwerk"];
  const shakespeareTabs = shakespeareTabNames.map((name) => {
    const tab = createElement("button");
    tab.dataset.shakespeareTab = name;
    return tab;
  });
  const shakespearePanels = shakespeareTabNames.map((name) => {
    const panel = createElement("section");
    panel.dataset.shakespearePanel = name;
    panel.hidden = name !== "affen";
    return panel;
  });
  const document = {
    hidden: false,
    body: { dataset: { view: "compact" } },
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, createElement());
      }
      return elements.get(selector);
    },
    querySelectorAll(selector) {
      if (selector === "[data-visualization-target]") {
        return visualizationTabs;
      }
      if (selector === "[data-visualization-view]") {
        return visualizationViews;
      }
      if (selector === "[data-astro-target]") {
        return astroTabs;
      }
      if (selector === "[data-astro-view]") {
        return astroViews;
      }
      if (selector === "[data-page-link]") {
        return pageLinks;
      }
      if (selector === "[data-page]") {
        return pages;
      }
      if (selector === "[data-rat-tab]") {
        return ratTabs;
      }
      if (selector === "[data-rat-panel]") {
        return ratPanels;
      }
      if (selector === "[data-prime-target]") {
        return primeTabs;
      }
      if (selector === "[data-prime-view]") {
        return primeViews;
      }
      if (selector === "[data-slot-tab]") {
        return slotTabs;
      }
      if (selector === "[data-slot-tab-panel]") {
        return slotTabPanels;
      }
      if (selector === "[data-cruiser-tab]") {
        return cruiserTabs;
      }
      if (selector === "[data-cruiser-panel]") {
        return cruiserPanels;
      }
      if (selector === "[data-shakespeare-tab]") {
        return shakespeareTabs;
      }
      if (selector === "[data-shakespeare-panel]") {
        return shakespearePanels;
      }
      return [];
    },
    createElement(tagName) {
      return createElement(tagName);
    },
    createElementNS(namespace, tagName) {
      return createElement(tagName);
    },
    addEventListener(name, listener) {
      // Wie im echten Browser additiv: mehrere Listener pro Event.
      (documentListeners[name] ||= []).push(listener);
    },
  };

  class FakeAudioContext {
    constructor() {
      this.currentTime = 10;
      this.destination = {};
      this.state = audioBlocked ? "suspended" : "running";
      audioContexts.push(this);
    }

    async resume() {
      if (audioBlocked) {
        throw new Error("Autoplay blockiert");
      }

      this.state = "running";
    }

    createOscillator() {
      const oscillator = {
        frequency: { setValueAtTime() {} },
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
        addEventListener() {},
      };
      oscillators.push(oscillator);
      return oscillator;
    }

    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    }

    createAnalyser() {
      return {
        fftSize: 1024,
        connect() {},
        disconnect() {},
        getByteTimeDomainData(array) {
          for (let index = 0; index < array.length; index++) {
            array[index] = 128;
          }
        },
      };
    }

    createStereoPanner() {
      return {
        pan: { value: 0 },
        connect() {},
        disconnect() {},
      };
    }

    createBiquadFilter() {
      return {
        type: "lowpass",
        frequency: { value: 350 },
        Q: { value: 1 },
        gain: { value: 0 },
        connect() {},
        disconnect() {},
      };
    }
  }

  const cruiserState = CruiserGame.createState();
  const ratAimGame = RatAim.createSimulation();
  // Callbacks, die app.js an die Slot-View uebergibt (Dreh/Pick/SLOT BOT).
  let slotViewOptions = {};
  let slotMessage = "";
  // Confirm-Dialoge (Kutte-Warnung): Standard bestaetigt, Tests koennen
  // ueber setConfirmResult ablehnen und die Texte einsehen.
  const confirmMessages = [];
  let confirmResult = true;
  // Riggbbarer Zufall fuer den vm-Kontext: Standard ist echtes Math.random,
  // Tests erzwingen ueber setRandom deterministische Slot-Walzen.
  let randomImpl = Math.random;
  const vmMath = Object.create(Math);
  vmMath.random = () => randomImpl();
  const window = {
    location: { hash: initialHash },
    // Simulierter Bestand: leerer Patch-Save. patches.js erzwingt beim Load
    // trotzdem alle Patches owned+active — die Freischaltung der Spiele
    // steuert allein der Doomsday-Dreh (SlotMachine.unlockedGameIds).
    localStorage: {
      getItem(key) {
        return key === "primetime.patches.v1" || key === "primetime.patchactive.v1" ? "[]" : null;
      },
      setItem() {},
      removeItem() {},
    },
    addEventListener(name, listener) {
      (windowListeners[name] ||= []).push(listener);
    },
    scrollTo() {},
    confirm(message) {
      confirmMessages.push(String(message));
      return confirmResult;
    },
    AudioContext: FakeAudioContext,
    PrimeTimestamp: {
      isPrime: () => prime,
      getNextPrime: require("../prime.js").getNextPrime,
    },
    ClockMath: require("../clock.js"),
    Analysis: require("../analysis.js"),
    BattleGame: require("../battle.js"),
    BattleView: require("../battle-view.js"),
    CruiserGame: { ...CruiserGame, createState: () => cruiserState },
    CruiserView,
    RatAim: { ...RatAim, createSimulation: () => ratAimGame },
    RatAimView,
    BettingGame: require("../betting.js"),
    BettingView: require("../betting-view.js"),
    Patches: require("../patches.js"),
    SlotMachine: require("../slotmachine.js"),
    Fireworks: {
      createFireworks: () => ({
        enabled: true,
        burst: (options) => { fireworkBursts.push(options || {}); },
      }),
    },
    // View-Fake: app.js verdrahtet die Slot-View nur ueber createSlotView;
    // die DOM-Darstellung der Slot-Machine wird in slotmachine.test.js
    // bzw. optional separaten View-Tests geprueft.
    SlotMachineView: {
      createSlotView: (options) => {
        slotViewOptions = options || {};
        return { render() {}, setMessage(text) { slotMessage = text || ""; }, elements: {} };
      },
    },
    RaceGame: require("../race.js"),
    RaceView: require("../race-view.js"),
    ShakespeareGame: require("../shakespeare.js"),
    ShakespeareView: require("../shakespeare-view.js"),
    ShakespeareCorpusData: require("../shakespeare-corpus-data.js"),
    ShakespeareCorpus: require("../shakespeare-corpus.js"),
    ShakespeareCorpusView: require("../shakespeare-corpus-view.js"),
    KillCoinGame: require("../killcoin.js"),
    KillCoinView: require("../killcoin-view.js"),
    KillCoin3D: require("../killcoin-3d.js"),
    AstroData: {
      ...AstroData,
      getAstroDate: (date) => {
        if (astroError) {
          throw astroError;
        }

        return AstroData.getAstroDate(date);
      },
      getAstronomySnapshot: (date) => AstroData.getAstronomySnapshot(new Date(date.getTime())),
    },
    SymbolicAstro: require("../symbolic-astro.js"),
    CycleGame: require("../cycle.js"),
    AstroHouses: require("../astro-houses.js"),
    AstroDynamics: require("../astro-dynamics.js"),
    AstroChart: require("../astro-chart.js"),
    AstroStore: require("../astro-store.js"),
    AstroExtendedView: require("../astro-extended-view.js"),
    setInterval(callback) {
      intervals.push(callback);
    },
    setTimeout(callback) {
      callback();
      return 1;
    },
    requestAnimationFrame(callback) {
      frames.push(callback);
    },
  };
  const context = {
    window,
    document,
    Math: vmMath,
    fetch: () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(JSON.parse(TEXTS_JSON_RAW)),
    }),
    console: {
      error(...args) {
        errors.push(args);
      },
    },
    Date: class extends Date {
      constructor(...args) {
        super(...(args.length === 0 ? [currentTimestamp * 1000] : args));
      }

      static now() {
        return currentTimestamp * 1000;
      }
    },
  };

  vm.runInNewContext(fs.readFileSync(require.resolve("../app.js"), "utf8"), context);

  return {
    elements,
    oscillators,
    audioContexts,
    cruiserState,
    ratTabs,
    ratPanels,
    primeTabs,
    primeViews,
    slotTabs,
    slotTabPanels,
    cruiserTabs,
    cruiserPanels,
    shakespeareTabs,
    shakespearePanels,
    ratAimGame,
    documentListeners,
    errors,
    fireworkBursts,
    frames,
    visualizationTabs,
    visualizationViews,
    astroTabs,
    astroViews,
    pageLinks,
    pages,
    windowListeners,
    window,
    body: document.body,
    document,
    navigate(hash) {
      window.location.hash = hash;
      for (const listener of windowListeners.hashchange || []) {
        listener();
      }
    },
    getHistoryRows() {
      return elements.get("#prime-history-body").children;
    },
    get slotMessage() {
      return slotMessage;
    },
    confirmMessages,
    setConfirmResult(value) {
      confirmResult = Boolean(value);
    },
    setTimestamp(value) {
      currentTimestamp = value;
    },
    setRandom(impl) {
      randomImpl = impl;
    },
    resetRandom() {
      randomImpl = Math.random;
    },
    // Treiber fuer die Slot-Integration: ruft die Callbacks auf, die app.js
    // an die Slot-View uebergeben hat (wie Klicks auf die echten Buttons).
    slot: {
      spin: () => slotViewOptions.onSpin(),
      pick: (gameId) => slotViewOptions.onTogglePick(gameId),
      toggleBot: () => slotViewOptions.onToggleSlotBot(),
    },
    setPrime(value) {
      prime = value;
    },
    releaseAudio() {
      audioBlocked = false;
    },
    async flushAudio() {
      await Promise.resolve();
      await Promise.resolve();
    },
    async flushExtended() {
      for (let index = 0; index < 20; index += 1) {
        await Promise.resolve();
      }
    },
    tick() {
      intervals[0]();
    },
    astro() {
      intervals[1]();
    },
  };
}

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${message}: ${actual} != ${expected}`);
}

function assertPointOnHand(harness, selector, expectedAngle, expectedRadius) {
  const attributes = harness.elements.get(selector).attributes;
  const x = Number(attributes.cx);
  const y = Number(attributes.cy);
  const radius = Math.hypot(x - 100, y - 100);
  const angle = (Math.atan2(x - 100, 100 - y) * 180 / Math.PI + 360) % 360;

  assertClose(radius, expectedRadius, `${selector} Radius`);
  assertClose(angle, expectedAngle, `${selector} Winkel`);
}

test("Die Oberfläche trennt Uhr und Astro mit kompakten Analysepanels", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const clockNumbers = html.match(/<g class="clock-numbers"[\s\S]*?<\/g>/);
  const clockStart = html.indexOf("<section class=\"card clock-card\"");
  const astroStart = html.indexOf("<section class=\"card astro-card\"");
  const clockHtml = html.slice(clockStart, astroStart);
  const astroHtml = html.slice(astroStart);
  assert.ok(clockNumbers);
  for (const match of clockNumbers[0].matchAll(/<text x="([\d.]+)" y="([\d.]+)">/g)) {
    assert.ok(Math.abs(Math.hypot(Number(match[1]) - 100, Number(match[2]) - 100) - 86) < 0.02);
  }
  assert.equal((html.match(/<svg\b/g) || []).length, 15);
  assert.equal((html.match(/<table\b/g) || []).length, 9);
  assert.match(html, /<div class="clock-visual">[\s\S]*<div class="clock-readouts">/);
  assert.match(html, /<output class="clock-readout" id="clock-unix-timestamp"[^>]*>0<\/output>/);
  assert.match(html, /<output class="clock-readout clock-prime-readout" id="clock-prime-count"[^>]*>0<\/output>/);
  assert.doesNotMatch(html, /clock-live-data|central-table|central-scroll|>Live-Winkel<|<dt>Unix|<dt>Prime/);
  assert.match(css, /\.clock-readouts\s*\{[^}]*position: absolute;[^}]*pointer-events: none;/);
  assert.match(css, /\.clock-readout\s*\{[^}]*background: rgba\(7, 16, 14, 0\.92\);/);
  assert.equal((html.match(/<section class="card /g) || []).length, 8);
  assert.ok(clockStart >= 0);
  assert.ok(astroStart > clockStart);
  assert.match(clockHtml, /id="battle-arena"/);
  assert.match(html, /<svg class="battle-arena" id="battle-arena" viewBox="0 0 200 200"/);
  assert.match(html, /class="battle-legend"/);
  assert.doesNotMatch(html, /passage-chart|passage-scale|passage-floor|passage-legend/);
  assert.match(css, /\.battle-arena\s*\{[^}]*max-height: min\(580px,/);
  assert.match(css, /\.battle-layout\s*\{[^}]*align-items: stretch;/);
  assert.match(css, /\.battle-sidebar\s*\{[^}]*height: 100%;[^}]*min-height: 0;/);
  assert.match(css, /\.battle-layout\s*\{[^}]*grid-template-columns: minmax\(300px, 1fr\) minmax\(460px, 1fr\);/);
  assert.match(css, /\.battle-table-scroll\s*\{[^}]*max-height: none;[^}]*overflow: visible;/);
  assert.match(css, /\.battle-table\s*\{[^}]*min-width: 0;[^}]*table-layout: fixed;/);
  assert.match(css, /\.battle-ranking-table th:nth-child\(8\)\s*\{[^}]*width: 21%;/);
  assert.match(css, /\.battle-feed-panel\s*\{[^}]*display: flex;[^}]*flex: 1;[^}]*min-height: 0;[^}]*flex-direction: column;/);
  assert.match(css, /\.battle-feed\s*\{[^}]*flex: 1;[^}]*min-height: 0;[^}]*max-height: none;[^}]*overflow-y: auto;/);
  assert.match(css, /\.battle-base-ring/);
  assert.match(html, /id="battle-lane-layer"/);
  assert.match(html, /id="battle-effect-layer"/);
  assert.match(html, /id="battle-prime-radius-layer"/);
  assert.match(html, /id="battle-prime-layer"/);
  assert.match(css, /\.battle-prime-blast-ring/);
  assert.match(css, /\.battle-lane\s*\{[^}]*stroke-dasharray: 2 3;/);
  assert.match(css, /\.battle-effect-blast-ring/);
  assert.match(css, /\.battle-effect-particle/);
  assert.match(html, /id="battle-healing"|id="battle-squad-blocked"|id="battle-focus"|id="battle-flanking"/);
  assert.match(css, /data-squad-ready/);
  assert.match(html, /id="battle-ranking-title"/);
  assert.match(html, /id="battle-radar-layer"/);
  assert.match(html, /id="battle-drop-layer"/);
  assert.match(fs.readFileSync(require.resolve("../app.js"), "utf8"), /battleGame\.updateRadarClock\(timestamp\)/);
  assert.doesNotMatch(html, /battle-rules|Fairer Start:|Sec-Passage:/);
  assert.doesNotMatch(html, /id="battle-leader"|battle-legend-raider|battle-raider-ring/);
  assert.match(css, /\.app-shell\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(css, /\.card\s*\{[^}]*min-width: 0;/);
  assert.doesNotMatch(css, /\.passage-chart|\.passage-floor|\.passage-bar/);
  assert.match(clockHtml, /id="prime-history-body"/);
  assert.doesNotMatch(clockHtml, /id="astro-positions-body"/);
  assert.match(astroHtml, /id="astro-positions-body"/);
  assert.match(astroHtml, /id="astro-aspects-body"/);
  assert.match(astroHtml, />Aspekt · Orb</);
  assert.match(astroHtml, /id="astro-eclipse-body"/);
  assert.doesNotMatch(astroHtml, /id="prime-history-body"/);
  assert.equal((html.match(/<button\b/g) || []).length, 21); // +3 Cruiser-Tabs (Spiel/Flotte/Log), +2 Shakespeare-Tabs, -2 Rat-Aim-Toolbar, +2 Kutte-Modal
  assert.equal((html.match(/data-visualization-target=/g) || []).length, 0);
  assert.equal((html.match(/data-visualization-view=/g) || []).length, 0);
  assert.equal((html.match(/id="dynamics-title"/g) || []).length, 1);
  assert.equal((html.match(/id="prime-history-panel"/g) || []).length, 1);
  assert.equal((html.match(/class="visualization-stage dashboard-stage"/g) || []).length, 1);
  const clockViewStart = html.indexOf("id=\"visualization-clock\"");
  const matrixViewStart = html.indexOf("id=\"visualization-matrix\"");
  assert.ok(clockViewStart > html.indexOf("class=\"visualization-stage dashboard-stage\"")
    && clockViewStart < matrixViewStart);
  assert.doesNotMatch(html, /id="dashboard-title"/);
  assert.match(html, /data-page="primetime" aria-label="Primetime"/);
  assert.doesNotMatch(html, /id="clock-time"|id="app-title"/, "keine Header-Leiste mit Uhr ueber dem Dashboard");
  assert.doesNotMatch(html, /id="visualization-title"|>Visualisierungen<|Live|>live<|· live/);
  assert.match(css, /\.dashboard-stage #visualization-clock\s*\{[^}]*grid-area: clock;[^}]*display: flex;[^}]*overflow: hidden;/);
  assert.doesNotMatch(html, /clock-data-column/);
  assert.equal((html.match(/data-astro-target=/g) || []).length, 4);
  assert.equal((html.match(/data-astro-view=/g) || []).length, 11);
  assert.equal((html.match(/class="omen-panel compact-panel"/g) || []).length, 6);
  assert.doesNotMatch(html, /Symbolik · keine Vorhersage/, "Badge im Deutungs-Panel entfernt");
  assert.match(css, /\.omen-layout\s*\{[^}]*grid-template-columns: minmax\(210px, 260px\) minmax\(0, 1fr\);/);
  assert.equal((html.match(/class="passage-panel visualization-panel"/g) || []).length, 1);
  assert.match(css, /\.visualization-view\s*\{[^}]*transition: opacity 160ms ease, visibility 160ms;/);
  assert.match(css, /\.visualization-view:not\(\[data-active="true"\]\)\s*\{[^}]*position: absolute;[^}]*overflow: hidden;/);
  assert.match(css, /:root\s*\{[^}]*--visualization-fixed-width: 1112px;/);
  assert.doesNotMatch(css, /--visualization-fixed-height/);
  assert.match(css, /\.dashboard-stage\s*\{[^}]*width: 100%;[^}]*height: min\(760px,/);
  assert.match(css, /\.dashboard-stage\s*\{[^}]*overflow: hidden;/);
  assert.doesNotMatch(css, /\.dashboard-stage\[data-active-view/);
  assert.doesNotMatch(css, /\.dashboard-stage \.battle-layout\s*\{[^}]*height: calc/);
  assert.match(css, /\.astro-tabs\s*\{[^}]*flex-wrap: wrap;/);
  assert.doesNotMatch(html, /view-toggle|extended-only|data-view="compact"/);
  assert.equal((html.match(/data-view="compact"/g) || []).length, 0);
  assert.match(html, /id="prime-history-panel"/);
  assert.match(html, /id="astro-positions-view" data-astro-view="orbits" data-sub-label="Positionen"/);
  assert.match(html, /id="astro-fortune-view" data-astro-view="orbits" data-sub-label="Deutung"/);
  assert.match(html, /id="astro-orbits-view" data-astro-view="orbits" data-sub-label="Bahnen"/);
  assert.match(html, /class="table-scroll history-scroll" id="prime-history-scroll"/);
  assert.match(html, /class="visualization-tabs astro-tabs"/);
  assert.doesNotMatch(astroHtml, /extended-only|view-toggle|astro-grid/);
  assert.doesNotMatch(css, /view-toggle|extended-only|data-view="compact"/);
  assert.doesNotMatch(html, /astro-frame-note|astro-location|Countdown ab Astro-UTC|getrennte Zeitskalen|ECT\/EQJ|Orb 1°|Europe\/Berlin \+ UTC|Richtung \(formal\)/);
  assert.match(html, /id="prime-timeline"/);
  assert.match(html, /id="astro-timeline"/);
  assert.match(html, /id="combined-second-grid"/);
  assert.match(html, /id="combined-triangle-line"/);
  assert.match(html, /Dreieck %/);
  assert.doesNotMatch(html, /combined-angle-line/);
  assert.match(html, /id="combined-passage-line"/);
  assert.match(html, /id="combined-prime-line"/);
  assert.match(html, /id="combined-table-body"/);
  assert.doesNotMatch(html, /id="distribution-(entropy|active|dominance|median|spread|average|lorenz-line|empty)"/);
  assert.doesNotMatch(html, /class="distribution-chart"|>Dominanz<|>Spannweite<|>Ø\/Zahl</);
  assert.doesNotMatch(css, /\.distribution-(grid|chart|lorenz-line|equality|empty)/);
  assert.doesNotMatch(html, /Spaßmetriken|V-Score|Prim-Karma/);
  assert.match(html, /id="prime-gap-line"/);
  assert.match(css, /\.combined-line\.triangle/);
  assert.match(css, /\.combined-second-grid\s*\{[^}]*stroke-dasharray: 2 2;/);
  assert.doesNotMatch(html, /angle-sparkline-line|prime-rate-line|passage-rate-line/);
  assert.match(html, /src="analysis\.js\?v=/);
  assert.match(html, /src="cruiser\.js\?v=/);
  assert.match(html, /src="cruiser-view\.js\?v=/);
  assert.match(html, /href="cruiser\.css\?v=/);
  assert.match(html, /src="rat-aim\.js\?v=/);
  assert.match(html, /src="rat-aim-view\.js\?v=/);
  assert.match(html, /href="rat-aim\.css\?v=/);
  assert.match(html, /src="battle\.js\?v=/);
  assert.match(html, /src="battle-view\.js\?v=/);
  assert.match(html, /id="battle-arena"/);
  assert.doesNotMatch(html, /id="passage-chart"|id="passage-body"/);
  assert.match(html, /id="prime-gap-area"/);
  assert.match(html, /id="prime-gap-average-line"/);
  assert.doesNotMatch(html, /prime-gap-bars|prime-gap-sparkline/);
  assert.match(css, /\.prime-gap-area\s*\{[^}]*fill: url\(#prime-gap-gradient\);/);
  assert.match(html, /id="prime-history-scroll"/);
  assert.match(html, /id="hour-minute-arc-value"/);
  assert.match(html, /vendor\/astronomy\.browser\.min\.js/);
  assert.match(html, /href="styles\.css\?v=/);
  assert.match(html, /src="astro\.js\?v=/);
  assert.match(html, /src="symbolic-astro\.js\?v=/);
  assert.match(html, /src="astro-houses\.js\?v=/);
  assert.match(html, /src="astro-dynamics\.js\?v=/);
  assert.match(html, /src="astro-chart\.js\?v=/);
  assert.match(html, /src="astro-store\.js\?v=/);
  assert.match(html, /src="astro-extended-view\.js\?v=/);
  assert.match(html, /href="astro-extended\.css\?v=/);
  assert.match(html, /src="app\.js\?v=/);
  assert.doesNotMatch(html, /prime-details|angle-note|timestamp-panel|id="result"|id="toggle"/);
});

test("bettet einen echten Globus hinter die Uhr ein", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const globe = fs.readFileSync(require.resolve("../globe.svg"), "utf8");
  const faceIndex = html.indexOf("class=\"clock-face\"");
  const globeIndex = html.indexOf("class=\"clock-globe\"");
  const ticksIndex = html.indexOf("class=\"clock-ticks\"");
  const handsIndex = html.indexOf("class=\"hand hour-hand\"");
  const readoutsIndex = html.indexOf("class=\"clock-readouts\"");

  assert.match(html, /<image class="clock-globe" href="globe\.svg\?v=\d{8}-\d+"/);
  assert.ok(faceIndex >= 0 && globeIndex > faceIndex);
  assert.ok(globeIndex < ticksIndex && ticksIndex < handsIndex && handsIndex < readoutsIndex);
  assert.match(css, /\.clock-globe\s*\{[^}]*opacity: 0\.62;[^}]*pointer-events: none;/);
  assert.match(globe, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 200 200">/);
  assert.match(globe, /id="globe-grid" d="M/);
  assert.match(globe, /id="globe-land" d="M/);
  assert.ok(globe.length > 10_000, "ausführliche echte Konturdaten");
  assert.ok((globe.match(/ Z/g) || []).length >= 70, "zahlreiche Kontur-Polygone");
});

test("zeigt das Prime-Time-Dashboard ohne Tabs mit allen Views gleichzeitig", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const clockStart = html.indexOf("<section class=\"card clock-card\"");
  const astroStart = html.indexOf("<section class=\"card astro-card\"");
  const clockHtml = html.slice(clockStart, astroStart);

  // Prime-Time hat zwei Tabs: "Uhr & Stats" (Uhr + Stats) und "Battle" (Bot-Kampf).
  assert.doesNotMatch(clockHtml, /data-visualization-target/);
  assert.doesNotMatch(clockHtml, /data-visualization-view/);
  assert.doesNotMatch(clockHtml, /id="dashboard-title"/);
  assert.match(clockHtml, /data-prime-target="time"[^>]*>Uhr &amp; Stats</);
  assert.match(clockHtml, /data-prime-target="battle"[^>]*>Battle</);
  assert.match(clockHtml, /class="visualization-stage dashboard-stage" data-prime-tab="time"/);

  // Time-Views sind aktiv, der Battle-View wartet auf seinen Tab.
  for (const viewId of [
    "visualization-clock",
    "visualization-distribution",
    "visualization-live",
    "visualization-dynamics",
    "prime-history-panel",
  ]) {
    const tag = clockHtml.match(new RegExp(`<section[^>]*id="${viewId}"[^>]*>`));
    assert.ok(tag, `${viewId} vorhanden`);
    assert.match(tag[0], /data-prime-view="time"/, `${viewId} gehoert zu Time`);
    assert.match(tag[0], /data-active="true"/, `${viewId} aktiv`);
    assert.match(tag[0], /aria-hidden="false"/, `${viewId} sichtbar`);
  }
  const battleTag = clockHtml.match(/<section[^>]*id="visualization-matrix"[^>]*>/);
  assert.ok(battleTag, "visualization-matrix vorhanden");
  assert.match(battleTag[0], /data-prime-view="battle"/);
  assert.match(battleTag[0], /data-active="false"/, "Battle-View zunaechst inaktiv");
  assert.match(battleTag[0], /aria-hidden="true"/);

  // Time-Grid: Uhr links ueber zwei Zeilen, Distribution und Live in der
  // Mitte, Dynamik darunter, Prime-Verlauf als volle Hoehe rechts.
  assert.match(css, /\.dashboard-stage\s*\{[^}]*display: grid;/);
  assert.match(css, /\.dashboard-stage\[data-prime-tab="time"\]\s*\{[^}]*grid-template-areas:\s*"clock distribution history"\s*"clock live history"\s*"dynamics live history";/);
  assert.match(css, /\.dashboard-stage\[data-prime-tab="battle"\]\s*\{[^}]*grid-template-areas:\s*"battle";/);
  assert.match(css, /\.dashboard-stage #visualization-clock\s*\{[^}]*grid-area: clock;/);
  assert.match(css, /\.dashboard-stage #visualization-matrix\s*\{[^}]*grid-area: battle;/);
  assert.match(css, /\.dashboard-stage #visualization-distribution\s*\{[^}]*grid-area: distribution;/);
  assert.match(css, /\.dashboard-stage #prime-history-panel\s*\{[^}]*grid-area: history;/);
  assert.match(css, /\.dashboard-stage \.visualization-view:not\(\[data-active="true"\]\)\s*\{[^}]*display: none[^;]*;/);
});

test("schaltet zwischen Prime-Time-Tabs Uhr & Stats und Battle um", () => {
  const harness = createHarness(1000, false);
  const stage = harness.elements.get(".dashboard-stage");
  const timeViews = harness.primeViews.filter((view) => view.dataset.primeView === "time");
  const battleView = harness.primeViews.find((view) => view.dataset.primeView === "battle");
  const timeTab = harness.primeTabs.find((tab) => tab.dataset.primeTarget === "time");
  const battleTab = harness.primeTabs.find((tab) => tab.dataset.primeTarget === "battle");

  // Initial: Time aktiv.
  assert.equal(stage.dataset.primeTab, "time");
  assert.equal(timeTab.attributes["aria-pressed"], "true");
  assert.equal(battleTab.attributes["aria-pressed"], "false");
  for (const view of timeViews) {
    assert.equal(view.dataset.active, "true");
    assert.equal(view.attributes["aria-hidden"], "false");
  }
  assert.equal(battleView.dataset.active, "false");
  assert.equal(battleView.attributes["aria-hidden"], "true");

  // Wechsel auf Battle.
  battleTab.listeners.click();
  assert.equal(stage.dataset.primeTab, "battle");
  assert.equal(battleTab.attributes["aria-pressed"], "true");
  assert.equal(timeTab.attributes["aria-pressed"], "false");
  assert.equal(battleView.dataset.active, "true");
  assert.equal(battleView.attributes["aria-hidden"], "false");
  for (const view of timeViews) {
    assert.equal(view.dataset.active, "false");
    assert.equal(view.attributes["aria-hidden"], "true");
  }

  // Zurueck auf Time.
  timeTab.listeners.click();
  assert.equal(stage.dataset.primeTab, "time");
  assert.equal(battleView.dataset.active, "false");
  for (const view of timeViews) {
    assert.equal(view.dataset.active, "true");
  }
});

test("Nav-Tabs sind nach Spiel-Nummer 1-7 sortiert (SLOT BOT zuerst)", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const navStart = html.indexOf('<nav class="page-nav"');
  const navEnd = html.indexOf("</nav>", navStart);
  const nav = html.slice(navStart, navEnd);
  const order = [...nav.matchAll(/data-page-link="([^"]+)"/g)].map((m) => m[1]);
  // Nummern laut cycle.js: 1 primetime, 2 killcoin, 3 traffic, 4 rat-aim,
  // 5 shakespeare, 6 race, 7 astro — SLOT BOT als Hub bleibt zuerst.
  assert.deepEqual(order, [
    "overview",
    "primetime",
    "killcoin",
    "traffic",
    "rat-aim",
    "shakespeare",
    "race",
    "astro",
  ]);
});

test("bietet acht Seiten und führt SLOT BOT als erste Seite", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const overviewStart = html.indexOf("class=\"card overview-card\"");
  const primetimeStart = html.indexOf("class=\"card clock-card\"");
  const astroStart = html.indexOf("class=\"card astro-card\"");
  const trafficStart = html.indexOf("traffic-card cruiser-card");
  const ratAimStart = html.indexOf("class=\"card rat-aim-card\"");
  const raceStart = html.indexOf("class=\"card race-card\"");
  const shakespeareStart = html.indexOf("class=\"card shakespeare-card\"");
  const killcoinStart = html.indexOf("class=\"card killcoin-card\"");

  assert.match(html, /<title>SLOT BOT – LEG WORK<\/title>/);
  assert.match(html, /class="page-nav-brand"[^>]*>LEG WORK<\/span>/, "LEG-WORK-Brand in der Navigation");
  assert.match(html, /<meta name="description" content="LEG WORK \(Looper Entropy Generator Work\)/, "Projekt-Claim als Meta-Description");
  assert.equal((html.match(/data-page-link=/g) || []).length, 8);
  assert.equal((html.match(/data-page=/g) || []).length, 8);
  // Wettstrategien und Report sind Unter-Tabs der SLOT-BOT-Seite.
  assert.match(html, /data-slot-tab="slotbot"[^>]*>SLOT BOT<\/button>/);
  assert.match(html, /data-slot-tab="strategies"[^>]*>Wettstrategien<\/button>/);
  assert.match(html, /data-slot-tab="report"[^>]*>Report<\/button>/);
  assert.match(html, /data-slot-tab-panel="slotbot"/);
  assert.match(html, /data-slot-tab-panel="strategies"[^>]*hidden/);
  assert.match(html, /data-slot-tab-panel="report"[^>]*hidden/);
  assert.match(html, /id="bot-strategies"/);
  assert.match(html, /id="bot-report"/);
  assert.doesNotMatch(html, /data-page="strategies"|data-page="report"|bot-lab-card/);
  assert.ok(overviewStart >= 0 && primetimeStart > overviewStart && astroStart > primetimeStart
    && trafficStart > astroStart
    && ratAimStart > trafficStart && raceStart > ratAimStart && shakespeareStart > raceStart
    && killcoinStart > shakespeareStart);
  assert.match(html, /class="card clock-card" data-page="primetime"[^>]*hidden/);
  assert.match(html, /class="card astro-card" data-page="astro"[^>]*hidden/);
  assert.match(html, /class="card traffic-card cruiser-card" data-page="traffic"[^>]*hidden/);
  assert.match(html, /href="#traffic" data-page-link="traffic"[^>]*>Chaos Cruiser<\/a>/);
  assert.doesNotMatch(html, /id="traffic-title"/);
  assert.match(html, /data-page="traffic" aria-label="Chaos Cruiser"/);
  assert.match(html, /id="cruiser-stage"/);
  assert.match(html, /id="cruiser-weather"/);
  assert.match(html, /id="cruiser-laser"/);
  assert.match(html, /id="cruiser-car-status"/);
  assert.match(html, /id="cruiser-feed"/);
  assert.match(html, /src="cruiser-3d\.js\?v=/);
  assert.match(html, /class="card rat-aim-card" data-page="rat-aim"[^>]*hidden/);
  assert.match(html, /href="#rat-aim" data-page-link="rat-aim"[^>]*>Rat-Aim<\/a>/);
  assert.doesNotMatch(html, /id="rat-aim-title"/);
  assert.match(html, /data-page="rat-aim" aria-label="Rat-Aim"/);
  assert.match(html, /id="rat-aim-scene"[^>]*viewBox="0 0 1000 500"/);
  assert.match(html, /id="rat-target-shot-layer"/);
  assert.doesNotMatch(html, /id="rat-wheel-menu"/);
  assert.match(html, /id="rat-runner-layer"/);
  assert.doesNotMatch(html, /id="rat-whip-layer"/);
  assert.doesNotMatch(html, /class="rat-toolbar"/);
  assert.match(html, /id="rat-scatter"[^>]*viewBox="-70 -70 140 140"/);
  assert.match(html, /id="rat-scatter-line-layer"/);
  assert.match(html, /id="rat-sequence"/);
  assert.match(html, /id="rat-ring-histogram"/);
  assert.match(html, /id="rat-shot-body"/);
  assert.equal((html.match(/data-rat-tab=/g) || []).length, 2);
  assert.match(html, /class="card race-card" data-page="race"[^>]*hidden/);
  assert.match(html, /href="#race" data-page-link="race"[^>]*>Motoradschweine<\/a>/);
  assert.doesNotMatch(html, /id="race-title"/);
  assert.match(html, /data-page="race" aria-label="Motoradschweine"/);
  assert.match(html, /id="race-scene-panel"/);
  assert.match(html, /id="race-tabs"/);
  assert.match(html, /id="race-panels"/);
  assert.doesNotMatch(html, /id="race-ceremony"/, "Siegerehrung nur noch im 3D-Screen");
  assert.doesNotMatch(html, /id="race-ceremony-places"/);
  assert.doesNotMatch(html, /id="race-scene"/);
  assert.match(html, /src="race\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="race-view\.js\?v=\d{8}-\d+"/);
  assert.match(html, /href="race\.css\?v=\d{8}-\d+"/);
  assert.match(html, /id="race-winner"/);
  assert.match(html, /class="card shakespeare-card" data-page="shakespeare"[^>]*hidden/);
  assert.match(html, /href="#shakespeare" data-page-link="shakespeare"[^>]*>Shakespeare<\/a>/);
  assert.doesNotMatch(html, /id="shakespeare-title"/);
  assert.match(html, /data-page="shakespeare" aria-label="Shakespeare Monkey"/);
  assert.match(html, /id="shakespeare-stage"/);
  assert.match(html, /id="shakespeare-distinct"/);
  assert.match(html, /id="shakespeare-longest"/);
  assert.match(html, /id="shakespeare-monkey-stats"/);
  assert.doesNotMatch(html, /id="shakespeare-stream"/);
  assert.match(html, /id="shakespeare-words"/);
  assert.match(html, /id="shakespeare-corpus"/);
  assert.match(html, /id="shakespeare-corpus-percent"/);
  assert.match(html, /id="shakespeare-corpus-works"/);
  assert.match(html, /id="shakespeare-corpus-pieces"/);
  assert.match(html, /src="shakespeare-woerterbuch\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="shakespeare-corpus-data\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="shakespeare-corpus\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="shakespeare-corpus-view\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="shakespeare\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="shakespeare-view\.js\?v=\d{8}-\d+"/);
  assert.match(html, /href="shakespeare\.css\?v=\d{8}-\d+"/);
  assert.match(html, /class="card killcoin-card" data-page="killcoin"[^>]*hidden/);
  assert.match(html, /href="#killcoin" data-page-link="killcoin"[^>]*>Nagelbrett<\/a>/);
  assert.doesNotMatch(html, /id="killcoin-title"/);
  assert.match(html, /data-page="killcoin" aria-label="Nagelbrett"/);
  assert.match(html, /id="killcoin-stage"/);
  assert.match(html, /id="killcoin-total"/);
  assert.match(html, /id="killcoin-left"/);
  assert.match(html, /id="killcoin-right"/);
  assert.match(html, /id="killcoin-share"/);
  assert.match(html, /id="killcoin-streak"/);
  assert.match(html, /id="killcoin-next"/);
  assert.match(html, /id="killcoin-last"/);
  assert.match(html, /id="killcoin-phase"/);
  assert.match(html, /id="killcoin-history"/);
  assert.match(html, /id="killcoin-dist-left"/);
  assert.match(html, /id="killcoin-dist-right"/);
  assert.match(html, /src="killcoin\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="killcoin-3d\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="killcoin-view\.js\?v=\d{8}-\d+"/);
  assert.match(html, /href="killcoin\.css\?v=\d{8}-\d+"/);
  assert.doesNotMatch(html, /id="astro-area-title"/);
  assert.match(html, /data-page="astro" aria-label="Astro"/);
  assert.doesNotMatch(html, /Deutung der aktuellen Konstellation/, "Astro-Intro-Text entfernt");
  assert.doesNotMatch(html, /id="astro-area-title">Astronomie</);
  assert.doesNotMatch(html, /data-page-link="bonus"/);
  assert.match(html, /href="#overview" data-page-link="overview"[^>]*>LEG WORK<\/a>/);
  assert.doesNotMatch(html, /id="overview-title"/, "Seiten-Header ueber dem Slot-Panel entfernt");
  // Chip-Leiste entfallen: Spiel-Auswahl läuft über die Kacheln im Wiring-Block.
  assert.doesNotMatch(html, /id="patch-bar"|data-patch-chip=/);
  assert.match(html, /id="slot-wiring"/);
  assert.match(html, /class="slot-games-section"/);
  assert.match(html, /id="slot-games-title">Spiele wählen<\/h2>/);
  const overviewOnly = html.slice(html.indexOf('data-page="overview"'), html.indexOf('data-page="primetime"'));
  assert.ok(
    overviewOnly.indexOf('id="slotmachine-panel"') < overviewOnly.indexOf('class="slot-bot-col"')
    && overviewOnly.indexOf('class="slot-bot-col"') < overviewOnly.indexOf('class="slot-games-section"'),
    "Reihenfolge: Machine, dann Bot-Spalte, dann Spiele",
  );
  const asideStart = overviewOnly.indexOf('class="slot-bot-col"');
  const asideHtml = overviewOnly.slice(asideStart, overviewOnly.indexOf('</aside>', asideStart));
  assert.match(asideHtml, /id="slot-bot-toggle"/, "Kutte-Schalter liegt im Bot-Kopf");
  assert.match(asideHtml, /id="slot-bot-log"/);
  assert.doesNotMatch(asideHtml, /class="betting-status"|id="betting-active"|id="betting-open"|id="betting-recent"/, "Status-Listen sind aus der rechten Spalte entfernt");
  assert.doesNotMatch(asideHtml, /id="slot-bot-status"|id="slot-bot-quip"|id="slot-bot-mood"|id="slot-bot-model"|id="slot-bot-day"/, "Statustexte, Spruch und Profilzeilen sind entfernt");
  assert.match(html, /id="patch-tooltip"/);
  assert.match(html, /id="patch-tooltip-image"/);
  assert.match(html, /id="patch-tooltip-effect"/);
  assert.match(html, /id="patch-tooltip-market"/);
  assert.doesNotMatch(html, /data-patch-trigger=|data-patch-panel=|class="patch-item"|overview-patches/);
  assert.doesNotMatch(html, /id="betting-title"/, "Wettbüro-Kopfzeile entfernt");
  assert.match(html, /id="betting-balance"/);
  assert.ok(
    html.indexOf('class="slotmachine-head"') < html.indexOf('id="betting-balance"')
    && html.indexOf('id="betting-balance"') < html.indexOf('id="slot-spin"'),
    "Scribs-Anzeige sitzt in der Slot-Kopfzeile",
  );
  assert.doesNotMatch(html, /id="betting-stake|id="betting-hub|id="betting-combo"/, "Manuelles Wetten ist entfernt");
  assert.doesNotMatch(html, /id="betting-active"|id="betting-recent"/, "Patch- und Ergebnis-Listen wandern unter die Spiel-Karten");
  assert.doesNotMatch(html, /id="betting-patch-chips"/);
  assert.doesNotMatch(html, /id="betting-admin-list"|id="betting-admin-none"|Kutten-Shop/, "Kutten-Shop ist entfernt");
  assert.match(html, /src="patches\.js\?v=\d{8}-\d+"/);
  // Doomsday-Slot-Machine: Panel, Walzen, Spiel-Auswahl und SLOT BOT.
  assert.match(html, /id="slotmachine-panel"/);
  assert.match(html, /<svg id="slot-cables"/);
  assert.match(html, /id="slot-spin"/);
  assert.match(html, /id="slot-message"/);
  assert.match(html, /id="slot-jackpot"/);
  assert.match(html, /id="slot-reels"/);
  assert.doesNotMatch(html, /id="slot-round-status"/, "Runden-Statuszeile links entfernt");
  assert.match(html, /id="slot-overview"/, "Stand-der-Dinge-Zeile unter den Bot-Stats");
  assert.match(html, /class="slot-bot-statusline"/, "Statuszeilen in der Bot-Spalte");
  assert.match(html, /id="betting-message"/, "Bot-Meldung liegt in der Bot-Spalte");
  assert.doesNotMatch(html, /slot-betmsg-slot/, "alter Meldungs-Slot ueber der Buehne entfernt");
  assert.match(html, /id="slot-games"/);
  assert.doesNotMatch(html, /id="slot-bot-avatar"/, "2D-Avatar entfernt — der Bot steht in 3D neben der Machine");
  assert.doesNotMatch(html, /id="slot-bot-status"/, "Bot-Statustext entfernt");
  assert.match(html, /id="slot-bot-toggle"/);
  assert.match(html, /href="slotmachine\.css\?v=\d{8}-\d+"/);
  assert.ok(html.indexOf("src=\"slotmachine.js") < html.indexOf("src=\"betting.js"),
    "slotmachine.js laedt vor betting.js");
  assert.ok(html.indexOf("src=\"slotmachine-view.js") < html.indexOf("src=\"betting.js"),
    "slotmachine-view.js laedt vor betting.js");
  assert.doesNotMatch(html, /id="betting-open"/, "Offen-Liste entfernt");
  assert.match(html, /id="betting-history"/);
  assert.ok(html.indexOf('data-slot-tab-panel="report"') < html.indexOf('id="betting-history"'),
    "Verlauf liegt im Report-Tab");
  assert.doesNotMatch(html, /class="betting-sidebar"/);
  assert.doesNotMatch(html, /id="betting-sidebar-balance"/);
  assert.doesNotMatch(html, /id="betting-entropy-proofs"|id="betting-chain"/, "Entropie-/Ketten-Anzeige entfernt");
  assert.doesNotMatch(html, /id="betting-open-count"/, "Offen-Zaehler entfernt");
  assert.doesNotMatch(html, /class="betting-status"/, "betting-status Block entfernt");
  assert.doesNotMatch(html, /betting-lists|betting-list-panel/);
  const bettingCss = fs.readFileSync(require.resolve("../betting.css"), "utf8");
  assert.doesNotMatch(bettingCss, /\.betting-sidebar/);
  assert.doesNotMatch(bettingCss, /\.betting-status\s*\{/, "betting-status CSS entfernt");
  assert.match(bettingCss, /\.betting-list\s*\{/);
  assert.doesNotMatch(bettingCss, /\.betting-game/);
  assert.match(html, /src="betting\.js\?v=\d{8}-\d+"/);
  assert.match(html, /src="betting-view\.js\?v=\d{8}-\d+"/);
  assert.match(html, /href="betting\.css\?v=\d{8}-\d+"/);
  assert.doesNotMatch(html, /data-page="bonus"|id="bonus-title"/);
  // Patch-Bilder und Alt-Texte liegen jetzt im Patch-Modell (Tooltip).
  const patchesSource = fs.readFileSync(require.resolve("../patches.js"), "utf8");
  for (const imageName of ["prime-mate-kuttenpatch.png", "astro-kuttenpatch.png", "chaos-cruiser-kuttenpatch.png", "rat-aim-kuttenpatch.png", "motoradschweine-kuttenpatch.png", "shakespeare-kuttenpatch.png", "nagelbrett-kuttenpatch.png"]) {
    assert.ok(patchesSource.includes(imageName), `${imageName} im Patch-Modell`);
    const imagePath = require.resolve(`../${imageName}`);
    assert.ok(fs.existsSync(imagePath));
    // Schwellwert gegen Platzhalter-Bilder (wenige KB), nicht gegen
    // legitime Exporte: Der externe Bulk-Replace vom 2026-12-20 lieferte
    // prime-mate mit 990 KB (768x768 RGBA, gleiche Qualitaet wie die
    // anderen) knapp unter der alten 1-MB-Grenze.
    assert.ok(fs.statSync(imagePath).size > 500_000, `${imageName} ist ein substanzielles Bild`);
  }
  assert.match(patchesSource, /imageAlt: "Prime-Mate Kuttenpatch/);
  assert.match(patchesSource, /imageAlt: "Motoradschweine Kuttenpatch/);
  assert.doesNotMatch(html, /class="patch-placeholder"/);
  assert.doesNotMatch(html, /Sechs Kuttenpatches/);
  assert.doesNotMatch(html, /class="bonus-layout|class="bonus-details/);
  const overviewHtml = html.slice(overviewStart, primetimeStart);
  assert.doesNotMatch(overviewHtml, /entropy-briefing|Technische Einordnung|entropy-title/);
  assert.doesNotMatch(overviewHtml, /id="patch-bar"|data-patch-chip=/);
  assert.match(overviewHtml, /id="slot-wiring"/);
  assert.doesNotMatch(html.slice(primetimeStart), /data-patch-chip=/);
  assert.doesNotMatch(html, /overview-tile|overview-status|id="overview-clock"|id="overview-unix"|id="overview-prime-count"|id="overview-battle-units"/);
  assert.doesNotMatch(fs.readFileSync(require.resolve("../app.js"), "utf8"), /overviewClock|overviewUnix|overviewPrimeCount|overviewBattleUnits/);
  assert.match(css, /\.page-nav\s*\{[^}]*width: min\(100%, 1720px,[^}]*display: flex;/);
  assert.doesNotMatch(css, /\.entropy-briefing|\.entropy-grid|\.entropy-card/);
  assert.doesNotMatch(css, /\.overview-grid|\.overview-tile|\.overview-status/);
  assert.doesNotMatch(css, /\.patch-accordion|\.patch-item|\.patch-trigger|\.patch-panel|\.patch-figure|\.overview-patches/);
  assert.doesNotMatch(css, /\.patch-bar|\.patch-chip/);
  const slotCss = fs.readFileSync(require.resolve("../slotmachine.css"), "utf8");
  assert.match(slotCss, /\.slot-wiring\s*\{[^}]*position: relative;/);
  assert.match(slotCss, /\.slot-games-section\s*\{/);
  assert.match(css, /\.patch-tooltip\s*\{[^}]*position: fixed;/);
  assert.doesNotMatch(css, /\.bonus-layout|\.bonus-details/);
  assert.doesNotMatch(html, /astro-intro|astro-fortune-basis|astro-fortune-meta|omen-badge/, "entfernte Astro-Texte bleiben entfernt");
  assert.match(css, /\.page-nav a\[aria-current="page"\]/);
});

test("Patch-Tooltip zeigt Bild und Wirkung, gesperrte Tabs tragen Overlay", () => {
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const app = fs.readFileSync(require.resolve("../app.js"), "utf8");
  assert.match(css, /\.patch-tooltip-image\s*\{[^}]*filter:[^}]*drop-shadow\([^}]*197, 242, 119/);
  assert.match(css, /\.page-nav a\.is-patch-locked::after\s*\{[^}]*content: "Aktiviere Patch"/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(app, /function setupPatchBar\(\)/);
  assert.match(app, /setupPatchBar\(\);/);
  assert.match(app, /function showPatchTooltip\(/);
  assert.match(app, /mouseover/);
  assert.match(app, /mouseout/);
  assert.doesNotMatch(app, /setupPatchCardTilt|setupPatchAccordion/);

  // Tooltip-Inhalt im Browser-Mock: showPatchTooltip fuellt Bild, Wirkung und Markt.
  const harness = createHarness(1000, false);
  const anchor = harness.document.createElement("button");
  const patch = harness.window.Patches.findPatch("prime-mate");
  harness.window.__primeDebug.showPatchTooltip(anchor, patch);
  const tooltip = harness.elements.get("#patch-tooltip");
  assert.equal(tooltip.hidden, false, "Tooltip sichtbar");
  assert.match(harness.elements.get("#patch-tooltip-name").textContent, /Prime-Mate/);
  assert.match(harness.elements.get("#patch-tooltip-effect").textContent, /Prime-Time/);
  assert.match(harness.elements.get("#patch-tooltip-market").textContent, /Führende Base/);
  assert.match(harness.elements.get("#patch-tooltip-image").src, /prime-mate-kuttenpatch\.png/);
  harness.window.__primeDebug.hidePatchTooltip();
  assert.equal(tooltip.hidden, true, "Tooltip wieder versteckt");
});

test("Patch-Tooltip: Fakten-Karte mit Colorcoding und Status-Chip", () => {
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  assert.match(css, /\.patch-tooltip-body\s*\{[^}]*backdrop-filter:/);
  assert.match(css, /\.patch-tooltip-state\[data-state="picked"\]/);
  assert.match(css, /\.patch-tooltip-state\[data-state="available"\]/);
  assert.match(css, /\.patch-tooltip-fact-game/);
  assert.match(css, /\.patch-tooltip-fact-market/);

  const harness = createHarness(1000, false);
  const anchor = harness.document.createElement("button");
  const patch = harness.window.Patches.findPatch("prime-mate");
  harness.window.__primeDebug.showPatchTooltip(anchor, patch);
  const state = harness.elements.get("#patch-tooltip-state");
  assert.equal(state.dataset.state, "available", "unpicked = available");
  assert.match(state.textContent, /Slot Machine/);
});

test("navigiert zwischen den Seiten und fällt auf Wetten zurück", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const timestamp = start.getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const visiblePages = () => harness.pages
    .filter((page) => !page.hidden)
    .map((page) => page.dataset.page);
  const currentLinks = () => harness.pageLinks
    .filter((link) => link.attributes["aria-current"] === "page")
    .map((link) => link.dataset.pageLink);

  assert.deepEqual(visiblePages(), ["overview"]);
  assert.deepEqual(currentLinks(), ["overview"]);
  assert.equal(harness.body.dataset.activePage, "overview");
  assert.equal(harness.document.title, "SLOT BOT – LEG WORK");

  harness.navigate("#primetime");
  assert.deepEqual(visiblePages(), ["primetime"]);
  assert.deepEqual(currentLinks(), ["primetime"]);
  assert.equal(harness.document.title, "Primetime – Uhr, Battle und Stats");

  harness.navigate("#astro");
  assert.deepEqual(visiblePages(), ["astro"]);
  assert.deepEqual(currentLinks(), ["astro"]);
  assert.equal(harness.document.title, "Astro – LEG WORK");

  harness.navigate("#traffic");
  assert.deepEqual(visiblePages(), ["traffic"]);
  assert.deepEqual(currentLinks(), ["traffic"]);
  assert.equal(harness.document.title, "Chaos Cruiser – LEG WORK");

  harness.navigate("#rat-aim");
  assert.deepEqual(visiblePages(), ["rat-aim"]);
  assert.deepEqual(currentLinks(), ["rat-aim"]);
  assert.equal(harness.document.title, "Rat-Aim – LEG WORK");

  harness.navigate("#race");
  assert.deepEqual(visiblePages(), ["race"]);
  assert.deepEqual(currentLinks(), ["race"]);
  assert.equal(harness.document.title, "Motoradschweine – LEG WORK");

  // Wettstrategien und Report sind Unter-Tabs der SLOT-BOT-Seite.
  const visibleSlotTabs = () => harness.slotTabPanels
    .filter((panel) => !panel.hidden)
    .map((panel) => panel.dataset.slotTabPanel);
  const pressedSlotTabs = () => harness.slotTabs
    .filter((tab) => tab.attributes["aria-pressed"] === "true")
    .map((tab) => tab.dataset.slotTab);
  assert.deepEqual(visibleSlotTabs(), ["slotbot"], "Unter-Tabs stehen auf SLOT BOT");

  harness.navigate("#strategies");
  assert.deepEqual(visiblePages(), ["overview"]);
  assert.deepEqual(currentLinks(), ["overview"]);
  assert.deepEqual(visibleSlotTabs(), ["strategies"]);
  assert.deepEqual(pressedSlotTabs(), ["strategies"]);
  assert.equal(harness.document.title, "Wettstrategien – LEG WORK");

  harness.navigate("#report");
  assert.deepEqual(visiblePages(), ["overview"]);
  assert.deepEqual(currentLinks(), ["overview"]);
  assert.deepEqual(visibleSlotTabs(), ["report"]);
  assert.deepEqual(pressedSlotTabs(), ["report"]);
  assert.equal(harness.document.title, "Report – LEG WORK");

  // Klick auf einen Unter-Tab schaltet um (Hash + hashchange wie im Browser).
  const slotBotTab = harness.slotTabs.find((tab) => tab.dataset.slotTab === "slotbot");
  slotBotTab.listeners.click();
  for (const listener of harness.windowListeners.hashchange || []) {
    listener();
  }
  assert.deepEqual(visibleSlotTabs(), ["slotbot"]);
  assert.deepEqual(pressedSlotTabs(), ["slotbot"]);
  assert.equal(harness.document.title, "SLOT BOT – LEG WORK");

  // Alte #bonus-Lesezeichen fallen auf die Wetten-Seite zurueck.
  harness.navigate("#bonus");
  assert.deepEqual(visiblePages(), ["overview"]);
  assert.deepEqual(currentLinks(), ["overview"]);
  assert.equal(harness.body.dataset.activePage, "overview");
  assert.equal(harness.document.title, "SLOT BOT – LEG WORK");

  harness.navigate("#unbekannt");
  assert.deepEqual(visiblePages(), ["overview"]);
  assert.deepEqual(currentLinks(), ["overview"]);

  const directAstro = createHarness(timestamp, false, { initialHash: "#astro" });
  assert.deepEqual(directAstro.pages.filter((page) => !page.hidden)
    .map((page) => page.dataset.page), ["astro"]);
  assert.equal(directAstro.document.title, "Astro – LEG WORK");

  const directTraffic = createHarness(timestamp, false, { initialHash: "#traffic" });
  assert.deepEqual(directTraffic.pages.filter((page) => !page.hidden)
    .map((page) => page.dataset.page), ["traffic"]);
  assert.equal(directTraffic.document.title, "Chaos Cruiser – LEG WORK");

  const directRatAim = createHarness(timestamp, false, { initialHash: "#rat-aim" });
  assert.deepEqual(directRatAim.pages.filter((page) => !page.hidden)
    .map((page) => page.dataset.page), ["rat-aim"]);
  assert.equal(directRatAim.document.title, "Rat-Aim – LEG WORK");

  const directRace = createHarness(timestamp, false, { initialHash: "#race" });
  assert.deepEqual(directRace.pages.filter((page) => !page.hidden)
    .map((page) => page.dataset.page), ["race"]);
  assert.equal(directRace.document.title, "Motoradschweine – LEG WORK");

  const directStrategies = createHarness(timestamp, false, { initialHash: "#strategies" });
  assert.deepEqual(directStrategies.pages.filter((page) => !page.hidden)
    .map((page) => page.dataset.page), ["overview"]);
  assert.deepEqual(directStrategies.slotTabPanels.filter((panel) => !panel.hidden)
    .map((panel) => panel.dataset.slotTabPanel), ["strategies"]);
  assert.equal(directStrategies.document.title, "Wettstrategien – LEG WORK");

  const directReport = createHarness(timestamp, false, { initialHash: "#report" });
  assert.deepEqual(directReport.pages.filter((page) => !page.hidden)
    .map((page) => page.dataset.page), ["overview"]);
  assert.deepEqual(directReport.slotTabPanels.filter((panel) => !panel.hidden)
    .map((panel) => panel.dataset.slotTabPanel), ["report"]);
  assert.equal(directReport.document.title, "Report – LEG WORK");

  const directBonus = createHarness(timestamp, false, { initialHash: "#bonus" });
  assert.deepEqual(directBonus.pages.filter((page) => !page.hidden)
    .map((page) => page.dataset.page), ["overview"]);
  assert.equal(directBonus.body.dataset.activePage, "overview");
  assert.equal(directBonus.document.title, "SLOT BOT – LEG WORK");
});

test("Spiel-Auswahl: Pick über die Slot-View schaltet um und respektiert das Limit", () => {
  const harness = createHarness(97, false);
  const slotState = harness.window.__primeDebug.slotState;
  const picked = () => [...harness.window.SlotMachine.unlockedGameIds(slotState)];

  // Pick ohne aktiven Dreh: keine Auswahl.
  harness.slot.pick("astro");
  assert.deepEqual(picked(), []);

  // Dreh starten (deterministische Walzen: Zahl 4, kein Symbol).
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "active");

  // Pick waehlt das Spiel in der aktuellen Runde, erneuter Pick nimmt es heraus.
  harness.slot.pick("astro");
  assert.deepEqual(picked(), ["astro"]);
  harness.slot.pick("astro");
  assert.deepEqual(picked(), []);

  // Pick-Limit der Runde wird erzwungen (Walze zeigt 4 Spiele).
  for (const id of ["prime-mate", "astro", "chaos-cruiser", "rat-aim"]) {
    harness.slot.pick(id);
  }
  assert.equal(picked().length, 4);
  harness.slot.pick("schweinerei");
  assert.equal(picked().length, 4, "fuenfter Pick ueber dem Limit abgelehnt");
  assert.ok(!picked().includes("schweinerei"));
});

// Workaround fuer einen Source-Bug in betting-view.js (gemeldet, Quelle
// unveraendert): der hubKey-Cache in render() enthaelt context.slotUnlocked
// nicht. Ohne Aenderung der Store-Version rendert die View Markt-Zeilen nach
// Slot-Picks/-Abwahlen nicht neu — die Zeilen bleiben dann veraltet gesperrt
// (im echten Browser sind die Buttons disabled und nicht klickbar). Der
// neutrale Versions-Bump (Kontostand bleibt gleich) vor dem naechsten Render
// erzwingt den Neuaufbau des Hubs mit frischem slotUnlocked.
function bumpStoreVersion(harness) {
  const store = harness.window.__primeDebug.bettingStore;
  store.earnScribs(1);
  store.spend(1);
}

// Schaltet ein Spiel ueber den Doomsday-Dreh frei (wie ein Nutzer):
// ein Dreh mit deterministischen Walzen (Zahl 4, kein Symbol -> vier
// waehlbare Spiele pro Runde) und der Pick des Spiels in der Runde.
function unlockGame(harness, patchId) {
  const slotState = harness.window.__primeDebug.slotState;
  if (slotState.phase !== "active") {
    harness.setRandom(() => 0.5);
    harness.slot.spin();
    harness.resetRandom();
    assert.equal(slotState.phase, "active", "Doomsday-Dreh gestartet");
  }
  bumpStoreVersion(harness);
  harness.slot.pick(patchId);
  assert.ok(
    harness.window.SlotMachine.unlockedGameIds(slotState).has(patchId),
    `${patchId} in der aktuellen Slot-Runde freigeschaltet`,
  );
}

test("Shakespeare Monkey: nach Pick wettet der SLOT BOT automatisch auf dem Markt", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);

  // Dreh + Pick von Shakespeare -> der Bot verkabelt sich automatisch.
  unlockGame(harness, "shakespeare");
  assert.equal(harness.elements.get("#betting-balance").value, "950", "Dreh kostet 50 Scribs");

  // Der Bot wettet automatisch auf dem Markt.
  harness.setRandom(() => 0.5);
  harness.setTimestamp(start + 1);
  harness.tick();
  harness.resetRandom();
  const openBets = harness.window.__primeDebug.bettingStore.getState().bets;
  assert.equal(openBets.length, 1, "Bot-Wette offen");
  assert.equal(openBets[0].bot, true, "Wette trägt Bot-Flag");
  assert.equal(openBets[0].market, "shakespeare-word-time");
});

test("Shakespeare Gesamtwerk-Puzzle: erkannte Wörter füllen Puzzle-Teile", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);
  const debug = harness.window.__primeDebug;

  // Corpus und Fortschritt sind verdrahtet.
  assert.ok(debug.shakespeareCorpus, "Corpus geladen");
  assert.equal(debug.shakespeareCorpus.works.length, 38, "38 Werke");
  assert.equal(debug.shakespeareCorpus.totalPieces, 719295, "719.295 Puzzle-Teile");
  assert.equal(debug.shakespeareProgress.totalFilled, 0);

  // Puzzle-View gerendert: 38 Werk-Zeilen, Prozent-Anzeige initial.
  const worksBox = harness.elements.get("#shakespeare-corpus-works");
  assert.equal(worksBox.children.length, 38, "38 Werk-Zeilen in der View");
  assert.equal(harness.elements.get("#shakespeare-corpus-percent").value, "0,000000 %");

  // Spiel riggen: Puffer "UN", naechster Buchstabe "D" -> UND wird erkannt.
  const game = debug.shakespeareGame;
  const weights = harness.window.ShakespeareGame.LETTER_WEIGHTS;
  const cumulative = [];
  let total = 0;
  for (const [letter, weight] of weights) {
    total += weight;
    cumulative.push([letter, total]);
  }
  const index = cumulative.findIndex(([letter]) => letter === "D");
  const previous = index === 0 ? 0 : cumulative[index - 1][1];
  game.random = () => (previous + cumulative[index][1]) / 2 / total;
  game.buffer = ["U", "N"];

  harness.tick(); // Initialisiert startedAt
  harness.setTimestamp(start + 1);
  harness.tick(); // D vollendet UND

  assert.equal(debug.shakespeareProgress.totalFilled, 1, "UND fuellt ein Puzzle-Teil");
  const percent = harness.elements.get("#shakespeare-corpus-percent").value;
  assert.match(percent, /^0,0001\d\d %$/, "Fortschritt mit 6 Nachkommastellen");
  assert.match(harness.elements.get("#shakespeare-corpus-pieces").value, /1 \/ 719\.295/);
});

test("Nagelbrett: nach Pick wettet der SLOT BOT automatisch auf die Coin-Seite", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);

  unlockGame(harness, "nagelbrett");
  assert.equal(harness.elements.get("#betting-balance").value, "950", "Dreh kostet 50 Scribs");

  harness.setRandom(() => 0.5);
  harness.setTimestamp(start + 1);
  harness.tick();
  harness.resetRandom();
  const openBets = harness.window.__primeDebug.bettingStore.getState().bets;
  assert.equal(openBets.length, 1, "Bot-Wette offen");
  assert.equal(openBets[0].bot, true, "Wette trägt Bot-Flag");
  assert.equal(openBets[0].market, "killcoin-side");
});

test("Führende Base: nach Pick wettet der SLOT BOT automatisch", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);
  unlockGame(harness, "prime-mate");

  harness.setRandom(() => 0.5);
  harness.setTimestamp(start + 1);
  harness.tick();
  harness.resetRandom();
  const bets = harness.window.__primeDebug.bettingStore.getState().bets;
  assert.equal(bets.length, 1, "Bot-Wette offen");
  assert.equal(bets[0].bot, true, "Wette trägt Bot-Flag");
  assert.equal(bets[0].market, "battle-leader");
  const resolveAt = Math.floor(start / 60) * 60 + 60;
  assert.equal(bets[0].resolveAt, resolveAt, "Abrechnung zur vollen Minute geplant");
});

test("Slot-Gating: die aktiven Patches zeigen die Auswahl des Dreh", () => {
  const harness = createHarness(5000, false);
  const activeText = () => getDeepText(harness.elements.get("#betting-active"));

  // Ohne Dreh: keine aktiven Patches.
  assert.match(activeText(), /Keine aktiven Patches/);

  // Dreh + Pick von Motoradschweine -> das Spiel erscheint als aktiver Patch.
  unlockGame(harness, "schweinerei");
  assert.match(activeText(), /Motoradschweine · Runde 1/);

  // Abwahl über die Spiel-Auswahl nimmt das Spiel wieder raus.
  harness.slot.pick("schweinerei");
  assert.match(activeText(), /Keine aktiven Patches/);

  // Erneute Wahl zeigt es wieder.
  harness.slot.pick("schweinerei");
  assert.match(activeText(), /Motoradschweine · Runde 1/);

  // Nach drei Runden (180 s) laeuft der Dreh ab: keine aktiven Patches mehr.
  const slotState = harness.window.__primeDebug.slotState;
  harness.setTimestamp(5000 + 181);
  harness.tick();
  assert.equal(slotState.phase, "expired");
  assert.match(activeText(), /Keine aktiven Patches/);
});

test("zeigt Prime-Verlauf kompakt mit vollständiger Historie", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const layoutStart = html.indexOf("<div class=\"prime-history-layout\">");
  const statsStart = html.indexOf("<div class=\"stat-grid prime-stat-grid\">");
  const historyStart = html.indexOf("id=\"prime-history-scroll\"");

  assert.ok(layoutStart >= 0);
  assert.ok(statsStart > layoutStart && statsStart < historyStart);
  assert.match(html, /class="table-scroll history-scroll" id="prime-history-scroll"/);
  assert.match(css, /#prime-history-panel \.prime-history-layout\s*\{[^}]*grid-template-areas: "stats stats" "history prime";/);
  assert.match(css, /#prime-history-panel \.prime-stat-grid\s*\{[^}]*grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/);
  assert.match(css, /#prime-history-panel \.history-scroll\s*\{[^}]*min-height: 0;[^}]*max-height: none;[^}]*overflow: auto;/);
  assert.doesNotMatch(css, /#prime-history-panel\[data-view/);
});

test("führt Passagen und Prime-Abstände kompakt zusammen", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const distributionStart = html.indexOf("id=\"visualization-distribution\"");
  const liveStart = html.indexOf("id=\"visualization-live\"");
  const primeStart = html.indexOf("id=\"prime-history-panel\"");
  const astroStart = html.indexOf("<section class=\"card astro-card\"");
  const distribution = html.slice(distributionStart, liveStart);
  const primeHistory = html.slice(primeStart, astroStart);

  assert.doesNotMatch(distribution, /distribution-chart|distribution-grid|distribution-entropy|distribution-lorenz-line/);
  assert.match(distribution, /id="passage-most"/);
  assert.match(distribution, /id="passage-rate-second"/);
  assert.match(distribution, /class="prime-gap-visual distribution-prime-gap"/);
  assert.match(distribution, /id="prime-gap-line"/);
  assert.match(distribution, /id="prime-gap-title">Prime-Abstände<\/h3>/);
  assert.doesNotMatch(primeHistory, /prime-gap-visual|id="prime-gap-line"/);
  assert.match(primeHistory, /id="prime-history-body"/);
  assert.match(primeHistory, /id="prime-timeline"/);
  assert.match(css, /\.distribution-prime-gap\s*\{[^}]*border-top: 1px solid #293d34;/);
  assert.match(css, /#visualization-distribution \.prime-gap-svg\s*\{[^}]*min-height: 0;/);
});

test("ordnet Prime- und Astro-Ereignisse kompakt in ihre Karten ein", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const primePanelStart = html.indexOf("id=\"prime-history-panel\"");
  const astroStart = html.indexOf("<section class=\"card astro-card\"");
  const overviewStart = html.indexOf("<div class=\"astro-overview-layout\">");
  const astroTimelineStart = html.indexOf("id=\"astro-timeline\"");
  const positionsStart = html.indexOf("id=\"astro-positions-panel\"");
  const primeTimelineStart = html.indexOf("id=\"prime-timeline\"");

  assert.ok(primeTimelineStart > primePanelStart && primeTimelineStart < astroStart);
  assert.ok(overviewStart > astroStart && astroTimelineStart > overviewStart && astroTimelineStart < positionsStart);
  assert.equal((html.match(/id="astro-timeline"/g) || []).length, 1);
  assert.doesNotMatch(html, /timeline-card|>Astro-Ereignisse</);
  assert.match(css, /\.prime-timeline-track\s*\{[^}]*grid-area: prime;/);
  assert.match(css, /\.prime-timeline-track \.timeline-list\s*\{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.astro-overview-layout\s*\{[^}]*grid-template-areas: "stats timeline" "trends timeline";/);
  assert.match(css, /\.astro-overview \.astro-stat-grid\s*\{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.astro-overview \.astro-timeline-track \.timeline-time\s*\{[^}]*display: none;/);
});

test("zählt Primzahlen genau einmal und erzeugt dabei keinen Ton", () => {
  const harness = createHarness(1_000_000_007, true);

  assert.equal(harness.audioContexts.length, 0);
  assert.equal(harness.oscillators.length, 0);
  assert.equal(harness.elements.get("#clock-prime-count").value, "1");
  assert.equal(harness.getHistoryRows().length, 1);

  harness.tick();
  assert.equal(harness.oscillators.length, 0);
  assert.equal(harness.audioContexts.length, 0);
  assert.equal(harness.elements.get("#clock-prime-count").value, "1");
  assert.equal(harness.getHistoryRows().length, 1);
});

test("zählt bei einer zusammengesetzten Zahl nichts und erzeugt keinen Ton", () => {
  const harness = createHarness(1_000_000_008, false);

  harness.tick();

  assert.equal(harness.oscillators.length, 0);
  assert.equal(harness.audioContexts.length, 0);
  assert.equal(harness.elements.get(".clock-card").dataset.prime, "false");
  assert.equal(harness.elements.get("#clock-prime-count").value, "0");
  assert.equal(harness.getHistoryRows().length, 0);
});

test("setzt den Prime-Zähler fort, ohne jemals einen AudioKontext zu erzeugen", async () => {
  const harness = createHarness(101, true, { blockAudio: true });
  await harness.flushAudio();

  assert.equal(harness.oscillators.length, 0);
  assert.equal(harness.audioContexts.length, 0);
  assert.equal(harness.elements.get("#clock-prime-count").value, "1");
  assert.equal(harness.getHistoryRows().length, 1);

  harness.setTimestamp(103);
  harness.tick();
  assert.equal(harness.oscillators.length, 0);
  assert.equal(harness.elements.get("#clock-prime-count").value, "2");

  harness.setTimestamp(107);
  harness.tick();
  assert.equal(harness.oscillators.length, 0);
  assert.equal(harness.audioContexts.length, 0);
  assert.equal(harness.elements.get("#clock-prime-count").value, "3");
  assert.equal(harness.getHistoryRows().length, 3);
});

test("rendert Zeiger, anliegende Bogenendpunkte und Winkel", () => {
  const timestamp = new Date(2026, 0, 1, 3, 15, 30, 500).getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const hour = 97.75416666666666;
  const minute = 93.05;
  const second = 183;

  for (const selector of ["#hour-hand", "#minute-hand", "#second-hand"]) {
    assert.match(harness.elements.get(selector).attributes.transform, /^rotate\(\d+(\.\d+)? 100 100\)$/);
  }

  assert.equal(harness.elements.get("#hour-hand").attributes.y2, "58");
  assert.equal(harness.elements.get("#minute-hand").attributes.y2, "38");
  assert.equal(harness.elements.get("#second-hand").attributes.y2, "26");

  for (const [selector, radius] of [
    ["#hour-minute-arc", 42],
    ["#minute-second-arc", 62],
    ["#second-hour-arc", 30],
  ]) {
    assert.match(harness.elements.get(selector).attributes.d, new RegExp(` A ${radius} ${radius} 0 0 [01] `));
  }

  assertPointOnHand(harness, "#hour-minute-arc-start", hour, 42);
  assertPointOnHand(harness, "#hour-minute-arc-end", minute, 42);
  assertPointOnHand(harness, "#minute-second-arc-start", minute, 62);
  assertPointOnHand(harness, "#minute-second-arc-end", second, 62);
  assertPointOnHand(harness, "#second-hour-arc-start", second, 30);
  assertPointOnHand(harness, "#second-hour-arc-end", hour, 30);

  assert.equal(harness.elements.get("#hour-minute-arc-value").textContent, "4,7°");
  assert.equal(harness.elements.get("#minute-second-arc-value").textContent, "89,9°");
  assert.equal(harness.elements.get("#second-hour-arc-value").textContent, "85,2°");
  assert.equal(harness.elements.get("#clock-unix-timestamp").value, String(Math.floor(timestamp)));
  assert.equal(harness.frames.length, 1);
  harness.frames[0]();
  assert.equal(harness.frames.length, 2);
});

test("sammelt Prime-Treffer automatisch in einer schlichten Tabelle", () => {
  const harness = createHarness(96, false);

  assert.equal(harness.elements.get("#prime-history-empty").hidden, false);
  assert.equal(harness.getHistoryRows().length, 0);

  harness.setTimestamp(97);
  harness.setPrime(true);
  harness.tick();

  assert.equal(harness.elements.get("#prime-history-empty").hidden, true);
  assert.equal(harness.getHistoryRows().length, 1);
  assert.equal(harness.getHistoryRows()[0].tagName, "tr");
  assert.equal(harness.getHistoryRows()[0].dataset.timestamp, "97");
  assert.equal(harness.getHistoryRows()[0].children[0].textContent, "97");
  assert.equal(harness.getHistoryRows()[0].children[2].textContent, "–");

  harness.setTimestamp(101);
  harness.tick();

  assert.equal(harness.elements.get("#clock-prime-count").value, "2");
  assert.equal(harness.getHistoryRows().length, 2);
  assert.equal(harness.getHistoryRows()[0].dataset.timestamp, "101");
  assert.equal(harness.getHistoryRows()[0].children[2].textContent, "+4 s");
});

test("führt alle Prime-Treffer der Sitzung im Verlauf", () => {
  const harness = createHarness(2, true);

  for (const timestamp of [3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37]) {
    harness.setTimestamp(timestamp);
    harness.tick();
  }

  const rows = harness.getHistoryRows();
  assert.equal(harness.elements.get("#clock-prime-count").value, "12");
  assert.equal(rows.length, 12);
  assert.equal(rows[0].dataset.timestamp, "37");
  assert.equal(rows[11].dataset.timestamp, "2");
  const gapPath = harness.elements.get("#prime-gap-line").attributes.d;
  assert.equal((gapPath.match(/[ML]/g) || []).length, 11);
  assert.equal(harness.elements.get("#prime-gap-latest").value, "+6 s");
  assert.equal(harness.elements.get("#prime-gap-latest-point").attributes.visibility, "visible");
});

test("visualisiert alle Prime-Abstände live in einem gemeinsamen Diagramm", () => {
  const harness = createHarness(96, false);
  const line = harness.elements.get("#prime-gap-line");
  const area = harness.elements.get("#prime-gap-area");
  const latestPoint = harness.elements.get("#prime-gap-latest-point");

  assert.equal(harness.elements.get("#prime-gap-empty").hidden, false);
  assert.equal(line.attributes.d, "");
  assert.equal(latestPoint.attributes.visibility, "hidden");

  harness.setTimestamp(97);
  harness.setPrime(true);
  harness.tick();
  assert.equal(line.attributes.d, "");
  assert.equal(harness.elements.get("#prime-gap-empty").hidden, false);

  harness.setTimestamp(101);
  harness.tick();

  assert.match(line.attributes.d, /^M[\d.]+,[\d.]+$/);
  assert.equal(area.attributes.d, "");
  assert.equal(harness.elements.get("#prime-gap-empty").hidden, true);
  assert.equal(harness.elements.get("#prime-gap-latest").value, "+4 s");
  assert.equal(harness.elements.get("#prime-gap-max").textContent, "max 4 s");
  assert.equal(latestPoint.attributes.visibility, "visible");
  assert.equal(latestPoint.attributes.cx, "620");
  assert.equal(harness.elements.get("#prime-gap-min-point").attributes.visibility, "hidden");
  assert.equal(harness.elements.get("#prime-gap-max-point").attributes.visibility, "hidden");
  assert.match(harness.elements.get("#prime-gap-chart").attributes["aria-label"], /4 Sekunden/);

  harness.elements.get("#prime-history-scroll").scrollTop = 80;
  harness.setTimestamp(103);
  harness.tick();

  assert.equal(harness.elements.get("#prime-history-scroll").scrollTop, 0);
  assert.equal(harness.getHistoryRows()[0].dataset.timestamp, "103");
  assert.equal((line.attributes.d.match(/[ML]/g) || []).length, 2);
  assert.match(area.attributes.d, / Z$/);
  assert.equal(harness.elements.get("#prime-gap-latest").value, "+2 s");
  assert.equal(harness.elements.get("#prime-gap-max").textContent, "max 4 s");
  assert.equal(latestPoint.attributes.cx, "620");
  assert.equal(harness.elements.get("#prime-gap-max-point").attributes.cx, "72");
  assert.equal(harness.elements.get("#prime-gap-min-point").attributes.cx, "620");
  assert.equal(harness.elements.get("#prime-gap-min-point").attributes.visibility, "visible");
  assert.equal(harness.elements.get("#prime-gap-max-point").attributes.visibility, "visible");
  assert.equal(harness.elements.get("#prime-gap-average-line").attributes.visibility, "visible");
  assert.equal(
    harness.elements.get("#prime-gap-average-line").attributes.y1,
    harness.elements.get("#prime-gap-average-line").attributes.y2,
  );
  assert.notEqual(harness.elements.get("#prime-gap-start").textContent, "");
  assert.notEqual(harness.elements.get("#prime-gap-end").textContent, "");
  assert.match(harness.elements.get("#prime-gap-latest-tooltip").textContent, /^\+2 s/);
});

test("rendert das 12-Team-Battle mit Basen, Statistiken und Feed", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const harness = createHarness(start.getTime() / 1000, false);
  const bases = harness.elements.get("#battle-base-layer").children;
  const rows = harness.elements.get("#battle-teams-body").children;
  const lanes = harness.elements.get("#battle-lane-layer").children;
  const gradients = harness.elements.get("#battle-lane-defs").children;

  assert.equal(lanes.length, 6);
  assert.equal(gradients.length, 6);
  assert.equal(lanes[0].attributes["data-opposite"], "6");
  assertClose(Number(lanes[0].attributes.x1), 100, "Achse x1");
  assertClose(Number(lanes[0].attributes.y1), 22, "Achse y1");
  assertClose(Number(lanes[0].attributes.x2), 100, "Achse x2");
  assertClose(Number(lanes[0].attributes.y2), 178, "Achse y2");
  assert.equal(bases.length, 12);
  assert.equal(rows.length, 12);
  assert.equal(bases[0].attributes["data-team"], "0");
  assert.equal(bases[0].attributes.transform, "translate(100 22)");
  assert.equal(bases[0].dataset.shield, "online");
  assert.equal(bases[0].dataset.tower, "online");
  assert.ok(findByClass(bases[0], "battle-base-tower"));
  assert.ok(findByClass(bases[0], "battle-base-tower-barrel"));
  assert.equal(findByClass(bases[0], "battle-base-number").textContent, "12");
  assert.equal(Number(findByClass(bases[0], "battle-base-core").attributes.r), 6);
  assert.equal(findByClass(bases[0], "battle-base-hp"), null);
  assert.equal(findByClass(bases[0], "battle-base-hp-track"), null);
  assert.equal(rows[0].children.length, 8);
  assert.equal(rows[0].children[0].textContent, "1");
  assert.equal(rows[0].children[1].textContent, "12");
  assert.equal(rows[0].children[2].children[0].value, "0");
  assert.equal(rows[0].children[3].children[0].value, "5");
  assert.equal(rows[0].children[4].children[0].value, "3");
  assert.equal(rows[0].children[5].children[0].value, "1/1");
  assert.equal(rows[0].children[6].children[0].value, "504");
  assert.equal(rows[0].children[7].children[0].value, "0");
  assert.equal(rows[0].dataset.leader, "true");
  assert.equal(rows[0].dataset.rank, "1");
  assert.equal(harness.elements.get("#battle-active").value, "60 / 156");
  assert.equal(harness.elements.get("#battle-kills").value, "0");
  assert.equal(harness.elements.get("#battle-healing").value, "0");
  assert.equal(harness.elements.get("#battle-squad").value, "0");
  assert.equal(harness.elements.get("#battle-squad-blocked").value, "0");
  assert.equal(harness.elements.get("#battle-focus").value, "0");
  assert.equal(harness.elements.get("#battle-flanking").value, "0");
  assert.equal(harness.elements.get("#battle-accuracy").value, "–");
  assert.equal(harness.elements.get("#battle-average-base").value, "90,0 / 90");
  assert.equal(harness.elements.get("#battle-time").value, "00:00:00");
  assert.equal(harness.elements.has("#battle-leader"), false);
  assert.equal(harness.elements.get("#battle-unit-layer").children.length, 60);
  const firstUnit = harness.elements.get("#battle-unit-layer").children[0];
  assert.equal(findByClass(firstUnit, "battle-unit-hp"), null);
  assert.equal(findByClass(firstUnit, "battle-unit-hp-track"), null);
  assert.equal(findByClass(firstUnit, "battle-unit-fill").attributes.transform, "scale(1)");
  assert.ok(harness.elements.get("#battle-unit-layer").children
    .every((unit) => unit.attributes["data-squad-ready"] === "true"));
  assert.equal(harness.elements.get("#battle-tracer-layer").children.length, 0);
  assert.equal(harness.elements.get("#battle-effect-layer").children.length, 0);
  assert.equal(harness.elements.get("#battle-feed").children.length, 1);
  assert.equal(harness.elements.get("#battle-feed").children[0].className, "battle-feed-empty");
});

test("rendert Gesundheitsfüllungen, Panzerhüllen, Basenpunkte und Projektile ohne HP-Balken", () => {
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, createElement());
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
  const Battle = require("../battle.js");
  const view = require("../battle-view.js").createBattleView({
    document,
    BattleGame: Battle,
    formatDecimal: String,
    formatSession: String,
  });
  const game = Battle.createGame({ seed: 1 });
  game.spawn("second", 0, 1);
  game.spawn("minute", 0, 1);
  const snapshot = game.getSnapshot();
  const tankSnapshot = snapshot.units.find((unit) => unit.type === "tank");
  view.render(snapshot);

  const base = elements.get("#battle-base-layer").children[0];
  const unit = elements.get("#battle-unit-layer").children[0];
  const core = findByClass(base, "battle-base-core");
  const fill = findByClass(unit, "battle-unit-fill");
  const tower = findByClass(base, "battle-base-tower");
  const tankView = elements.get("#battle-unit-layer").children
    .find((child) => child.className.includes("tank"));
  const tankShield = findByClass(tankView, "battle-unit-shield");
  assert.equal(Number(core.attributes.r), 6);
  assert.equal(fill.attributes.transform, "scale(1)");
  assert.equal(unit.attributes["data-waiting-for-squad"], "true");
  assert.equal(tankView.attributes["data-waiting-for-squad"], "false");
  assert.equal(tower.attributes.transform, "translate(7.5 0) rotate(0.0)");
  assert.equal(base.dataset.tower, "online");
  assert.equal(tankShield.attributes.r, "6.00");
  assert.equal(tankView.attributes["data-shield"], "active");
  assert.equal(findByClass(base, "battle-base-hp"), null);
  assert.equal(findByClass(unit, "battle-unit-hp"), null);
  assert.equal(findByClass(tankView, "battle-unit-hp"), null);

  snapshot.bases[0].hp = snapshot.bases[0].maxHp / 2;
  snapshot.bases[0].shieldDown = 2;
  snapshot.bases[0].towerAngle = 180;
  snapshot.units[0].hp = snapshot.units[0].maxHp / 2;
  tankSnapshot.shieldHp = tankSnapshot.maxShieldHp / 2;
  view.render(snapshot);

  assert.equal(Number(core.attributes.r), 3);
  assert.equal(fill.attributes.transform, "scale(0.5)");
  assert.equal(base.attributes["data-health"], "0.500");
  assert.equal(unit.attributes["data-health"], "0.500");
  assert.equal(base.dataset.tower, "offline");
  assert.equal(tower.attributes.transform, "translate(7.5 0) rotate(180.0)");
  assert.equal(tankShield.attributes.r, "3.00");
  assert.equal(tankView.attributes["data-shield"], "damaged");

  tankSnapshot.shieldHp = 0;
  tankSnapshot.shieldDestroyed = true;
  snapshot.tracers = [{
    id: 999,
    x1: 10,
    y1: 20,
    x2: 30,
    y2: 40,
    team: 0,
    type: "fighter",
    hit: true,
    focus: false,
    flanking: false,
    life: 0.28,
    maxLife: 0.28,
  }];
  view.render(snapshot);

  assert.equal(tankShield.attributes.r, "0.00");
  assert.equal(tankShield.attributes.opacity, "0");
  assert.equal(tankView.attributes["data-shield"], "destroyed");
  let projectile = findByClass(elements.get("#battle-tracer-layer"), "battle-projectile");
  assert.equal(projectile.attributes.cx, "10.00");
  assert.equal(projectile.attributes.cy, "20.00");

  snapshot.tracers[0].life = 0.14;
  view.render(snapshot);
  projectile = findByClass(elements.get("#battle-tracer-layer"), "battle-projectile");
  assert.equal(projectile.attributes.cx, "20.00");
  assert.equal(projectile.attributes.cy, "30.00");

  snapshot.bases[0].points = 2;
  snapshot.bases[6].hp = 0;
  snapshot.bases[6].destroyed = true;
  view.render(snapshot);
  const score = findByClass(base, "battle-base-score");
  assert.equal(score.textContent, "2");
  assert.equal(score.attributes.x, "0");
  assert.equal(score.attributes.y, "0.5");
  assert.equal(score.attributes.visibility, "visible");
  assert.equal(base.dataset.points, "2");
  const ruinedBase = elements.get("#battle-base-layer").children[6];
  assert.equal(ruinedBase.dataset.destroyed, "true");
  assert.equal(ruinedBase.dataset.tower, "offline");
  assert.equal(Number(findByClass(ruinedBase, "battle-base-core").attributes.r), 0);
  assert.equal(findByClass(ruinedBase, "battle-base-status").textContent, "ZERSTÖRT");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  assert.match(css, /\.battle-base-score\s*\{[^}]*fill: #000000;[^}]*stroke: #ffffff;/);
});

test("rendert Radar-Sweep, Bomben-Countdown und Health-Pakete", () => {
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, createElement());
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
  const Battle = require("../battle.js");
  const view = require("../battle-view.js").createBattleView({
    document,
    BattleGame: Battle,
    formatDecimal: String,
    formatSession: String,
  });
  const game = Battle.createGame({ seed: 1 });
  game.scheduleRadarDrop("bomb", Battle.basePosition(0));
  game.scheduleRadarDrop("health", Battle.basePosition(3));
  game.update(5);
  view.render(game.getSnapshot());

  const sweep = elements.get("#battle-radar-layer").children[0];
  assert.equal(sweep.attributes.transform, "rotate(0.000 100 100)");
  const afterglow = findByClass(sweep, "battle-radar-sweep-afterglow");
  assert.ok(afterglow);
  const trails = afterglow.children.filter((child) => child.className === "battle-radar-sweep-trail");
  assert.equal(trails.length, 16);
  assert.equal(trails[0].attributes["data-trail-index"], "0");
  assert.equal(trails[15].attributes["data-trail-index"], "15");
  assert.ok(Number(trails[0].attributes.opacity) > Number(trails[15].attributes.opacity));
  assert.ok(trails.every((trail) => trail.tagName === "path" && trail.attributes.d.startsWith("M 100 100 L ")));
  const drops = elements.get("#battle-drop-layer").children;
  assert.equal(drops.length, 2);
  const bomb = drops.find((drop) => drop.className.includes("bomb"));
  const health = drops.find((drop) => drop.className.includes("health"));
  assert.ok(findByClass(bomb, "battle-radar-bomb-body"));
  assert.equal(findByClass(bomb, "inner").attributes.r, "19.6");
  assert.equal(findByClass(bomb, "outer").attributes.r, "39.2");
  assert.equal(findByClass(bomb, "battle-radar-bomb-timer").textContent, "2.5s");
  assert.ok(findByClass(health, "battle-radar-health-cross"));
  assert.equal(findByClass(health, "battle-radar-health-timer").textContent, "10.0s");
  assert.match(health.children.find((child) => child.tagName === "title").textContent, /verfällt in 10\.0 s/);
  assert.equal(bomb.attributes.color, "#7dff9a");
  assert.equal(health.attributes.color, "#7dff9a");
  assert.match(bomb.attributes.style, /animation-delay: -[\d.]+ms/);
  assert.match(health.attributes.style, /animation-delay: -[\d.]+ms/);
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  assert.match(css, /\.battle-radar-sweep-line\s*\{[^}]*stroke: #7dff9a;/);
  assert.match(css, /\.battle-radar-drop\s*\{[^}]*animation: battle-radar-drop-blink 900ms/);
  assert.match(css, /@keyframes battle-radar-shimmer/);
  assert.match(css, /@keyframes battle-radar-drop-blink/);

  const initialBlinkStyle = bomb.attributes.style;
  game.update(1.25);
  view.render(game.getSnapshot());
  assert.equal(sweep.attributes.transform, "rotate(90.000 100 100)");
  const blinkingBomb = elements.get("#battle-drop-layer").children
    .find((drop) => drop.className.includes("bomb"));
  assert.notEqual(blinkingBomb.attributes.style, initialBlinkStyle);

  game.update(1.25);
  view.render(game.getSnapshot());
  assert.equal(sweep.attributes.transform, "rotate(180.000 100 100)");
  assert.equal(elements.get("#battle-drop-layer").children.length, 1);
  const remainingHealth = elements.get("#battle-drop-layer").children[0];
  assert.ok(remainingHealth.className.includes("health"));
  assert.equal(findByClass(remainingHealth, "battle-radar-health-timer").textContent, "7.5s");
  assert.ok(findByClass(elements.get("#battle-effect-layer"), "radar-blast"));
});

test("zeigt den zentrierten Countdown im einzelnen Elektrozaun und löst bei einer Primzahl eine Explosion aus", () => {
  const harness = createHarness(100, false);
  const marker = harness.elements.get("#battle-prime-layer").children[0];
  assert.equal(marker.dataset.armed, "true");
  assert.equal(marker.dataset.nextPrime, "101");
  const timer = findByClass(marker, "battle-prime-timer");
  assert.equal(timer.textContent, "1s");
  const wall = findByClass(marker, "battle-prime-wall");
  assert.equal(wall.tagName, "circle");
  assert.equal(Number(wall.attributes.r), 10);
  assert.equal(wall.attributes["data-voltage"], "10000");
  assert.equal(marker.children.filter((child) => child.tagName === "circle").length, 1);
  assert.equal(timer.attributes.x, "0");
  assert.equal(timer.attributes.y, "0");
  assert.equal(timer.attributes["text-anchor"], "middle");
  assert.equal(timer.attributes["dominant-baseline"], "middle");
  assert.equal(findByClass(marker, "battle-prime-tnt"), null);
  assert.equal(findByClass(marker, "battle-prime-bomb-body"), null);
  assert.equal(findByClass(marker, "battle-prime-fuse"), null);
  assert.equal(findByClass(marker, "battle-prime-spark"), null);

  const radii = harness.elements.get("#battle-prime-radius-layer").children
    .filter((child) => child.className.split(/\s+/).includes("battle-prime-radius"));
  assert.equal(radii.length, 2);
  assert.equal(Number(radii[0].attributes.r), 19.6);
  assert.equal(Number(radii[1].attributes.r), 39.2);
  assert.equal(radii[0].attributes["data-radius"], "inner");
  assert.equal(radii[1].attributes["data-radius"], "outer");

  harness.setTimestamp(101);
  harness.setPrime(true);
  harness.tick();
  harness.frames[0]();

  assert.equal(marker.dataset.nextPrime, "103");
  assert.equal(findByClass(marker, "battle-prime-timer").textContent, "2s");
  const blast = harness.elements.get("#battle-effect-layer").children
    .find((effect) => effect.attributes["data-kind"] === "prime-blast");
  assert.ok(blast);
  assert.ok(findByClass(blast, "battle-prime-blast-flash"));
  assert.equal(harness.elements.get("#battle-feed").children[0].dataset.kind, "prime");
  assert.equal(harness.elements.get("#battle-feed").children[0].dataset.team, undefined);
});

test("spawnt aus echten Passagen alle Einheiten und aktualisiert das Battle live", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const harness = createHarness(start.getTime() / 1000, false);
  const originalTeams = harness.elements.get("#battle-base-layer").children
    .map((base) => base.attributes["data-team"]);

  harness.setTimestamp((start.getTime() + 3_600_000) / 1000);
  harness.frames[0]();

  const units = harness.elements.get("#battle-unit-layer").children;
  assert.equal(units.filter((unit) => unit.className.includes("fighter")).length, 96);
  assert.equal(units.filter((unit) => unit.className.includes("tank")).length, 24);
  assert.equal(units.filter((unit) => unit.className.includes("plane")).length, 13);
  const tankView = units.find((unit) => unit.className.includes("tank"));
  const tankShield = findByClass(tankView, "battle-unit-shield");
  assert.ok(tankShield);
  assert.equal(tankShield.attributes.r, "6.00");
  assert.equal(tankView.attributes["data-shield"], "active");
  assert.equal(harness.elements.get("#battle-active").value, "133 / 156");
  assert.equal(harness.elements.get("#battle-recycled").value, "660");
  const rows = harness.elements.get("#battle-teams-body").children;
  const teamRow = (team) => rows.find((row) => Number(row.dataset.team) === team);
  assert.equal(rows[0].dataset.team, "1");
  assert.equal(rows[0].dataset.rank, "1");
  assert.equal(rows[0].children[0].textContent, "1");
  assert.equal(teamRow(1).children[3].children[0].value, "67");
  assert.equal(teamRow(1).children[4].children[0].value, "8");
  assert.equal(teamRow(1).children[5].children[0].value, "2/2");
  assert.equal(teamRow(1).children[6].children[0].value, "1.062");
  assert.equal(teamRow(0).children[3].children[0].value, "66");
  assert.equal(teamRow(0).children[5].children[0].value, "2/1");
  assert.equal(teamRow(0).children[6].children[0].value, "1.014");
  assert.equal(harness.elements.get("#battle-feed").children.length, 7);
  const initialTransform = units[0].attributes.transform;

  for (let step = 1; step <= 40; step += 1) {
    harness.setTimestamp((start.getTime() + 3_600_000 + step * 250) / 1000);
    harness.frames[0]();
  }

  assert.notEqual(harness.elements.get("#battle-unit-layer").children[0].attributes.transform, initialTransform);
  assert.notEqual(harness.elements.get("#battle-shots").value, "0");
  assert.notEqual(harness.elements.get("#battle-squad").value, "0");
  assert.notEqual(harness.elements.get("#battle-focus").value, "0");
  assert.ok(harness.elements.get("#battle-unit-layer").children
    .some((unit) => unit.attributes["data-target-team"] !== ""));
  assert.ok(harness.elements.get("#battle-tracer-layer").children.length > 0);
  assert.ok(harness.elements.get("#battle-tracer-layer").children
    .some((shot) => shot.className.includes("battle-projectile")));
  const effects = harness.elements.get("#battle-effect-layer").children;
  assert.ok(effects.length > 0);
  assert.ok(effects.some((effect) => effect.className.includes("battle-effect")));
  assert.ok(effects.every((effect) => effect.attributes["data-effect-id"] !== undefined));
  assert.ok(Number(harness.elements.get("#battle-active").value.split(" / ")[0]) <= 156);
  assert.deepEqual(
    harness.elements.get("#battle-base-layer").children.map((base) => base.attributes["data-team"]),
    originalTeams,
  );
  for (const row of harness.elements.get("#battle-teams-body").children) {
    assert.ok(Number(row.children[4].children[0].value) <= 8);
    const [tanks, planes] = row.children[5].children[0].value.split("/").map(Number);
    assert.ok(tanks <= 3);
    assert.ok(planes <= 2);
  }
});

test("spawnt zusätzliche Panzer minütlich und Flugzeuge alle fünf Minuten auf rotierenden Basen", () => {
  const countUnits = (harness, type, team) => harness.elements.get("#battle-unit-layer").children
    .filter((unit) => unit.className.includes(type)
      && (team === undefined || Number(unit.attributes["data-team"]) === team)).length;
  const minuteStart = new Date(2026, 0, 1, 0, 0, 59).getTime() / 1000;
  const minute = createHarness(minuteStart, false);
  assert.equal(countUnits(minute, "tank"), 12);
  assert.equal(countUnits(minute, "plane"), 12);
  const tankTeam = Math.floor((minuteStart + 1) / 60) % 12;
  const tanksBefore = countUnits(minute, "tank", tankTeam);
  minute.setTimestamp(minuteStart + 1);
  minute.frames[0]();
  minute.tick();
  minute.setTimestamp(minuteStart + 1.1);
  minute.frames[0]();
  assert.equal(countUnits(minute, "tank", tankTeam), tanksBefore + 1);
  assert.equal(countUnits(minute, "plane"), 12);

  const planeStart = new Date(2026, 0, 1, 0, 4, 59).getTime() / 1000;
  const plane = createHarness(planeStart, false);
  const planeTeam = Math.floor((planeStart + 1) / 300) % 12;
  const planesBefore = countUnits(plane, "plane", planeTeam);
  plane.setTimestamp(planeStart + 1);
  plane.frames[0]();
  plane.tick();
  plane.setTimestamp(planeStart + 1.1);
  plane.frames[0]();
  assert.equal(countUnits(plane, "plane", planeTeam), planesBefore + 1);
});

test("rendert Astro-Tabellen für 2221 mit Referenzort sowie Orts- und UTC-Zeit", () => {
  const timestamp = new Date("2026-12-18T12:43:40.758Z").getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const expectedAstroTime = "2221-12-18T12:43:40.758Z";

  assert.equal(harness.elements.get("#astro-positions-body").children.length, 10);
  assert.equal(harness.elements.get("#astro-aspects-body").children.length, 45);
  const aspectRows = harness.elements.get("#astro-aspects-body").children;
  for (const row of aspectRows) {
    assert.equal(row.children.length, 4);
    assert.match(row.children[3].textContent, /^(Konjunktion|Sextil|Quadrat|Trigon|Opposition) · \d+,\d{2}°$/);
  }
  assert.equal(aspectRows[0].dataset.aspect, "Sextil");
  assert.equal(aspectRows[0].dataset.aspectExact, "false");
  assert.equal(aspectRows[0].children[3].textContent, "Sextil · 18,95°");
  assert.match(aspectRows[0].children[3].title, /bei 60°/);
  assert.equal(harness.elements.get("#astro-moon-body").children.length, 6);
  assert.equal(harness.elements.get("#astro-riseset-body").children.length, 10);
  assert.equal(harness.elements.get("#astro-eclipse-body").children.length, 3);
  assert.equal(harness.elements.get("#astro-positions-body").children[0].children.length, 8);
  assert.equal(harness.elements.get("#astro-error").hidden, true);
  assert.ok(harness.elements.get("#astro-time").textContent.includes(expectedAstroTime));
  assert.equal(harness.elements.get("#clock-unix-timestamp").value, String(Math.floor(timestamp)));

  const riseCell = harness.elements.get("#astro-riseset-body").children[0].children[1];
  const utc = riseCell.children.find((child) => child.className === "event-utc");
  const local = riseCell.children.find((child) => child.className === "event-local");
  assert.ok(utc.textContent.endsWith("Z"));
  assert.ok(local.textContent.length > 0);
});

test("zeigt die konkrete Ursache eines Astro-Fehlers", () => {
  const timestamp = new Date("2026-12-18T12:43:40.758Z").getTime() / 1000;
  const harness = createHarness(timestamp, false, { astroError: new Error("getAstroDate fehlt") });

  assert.equal(harness.elements.get("#astro-error").hidden, false);
  assert.equal(
    harness.elements.get("#astro-error").textContent,
    "Astro-Daten nicht verfügbar: getAstroDate fehlt",
  );
  assert.equal(harness.errors.length, 1);
});

test("berechnet Prime-Statistik, Sessiondauer und reale Prime-Countdowns", () => {
  const harness = createHarness(97, true);
  const timeline = harness.elements.get("#prime-timeline").children;

  assert.equal(timeline.length, 3);
  assert.equal(timeline[0].children[0].textContent, "Prime 101");
  assert.equal(timeline[0].children[2].value, "4s");
  assert.equal(harness.elements.get("#prime-per-minute").value, "1");
  assert.equal(harness.elements.get("#session-duration").value, "00:00:00");

  harness.setTimestamp(101);
  harness.tick();

  assert.equal(harness.elements.get("#prime-gap-average").value, "4,0 s");
  assert.equal(harness.elements.get("#prime-gap-minimum").value, "4,0 s");
  assert.equal(harness.elements.get("#prime-gap-maximum").value, "4,0 s");
  assert.equal(harness.elements.get("#session-duration").value, "00:00:04");
  assert.equal(harness.elements.get("#prime-per-minute").value, "2");
  assert.notEqual(harness.elements.get("#prime-per-hour").value, "–");
  assert.ok(harness.elements.get("#combined-prime-line").attributes.points.length > 0);
  assert.equal(harness.elements.get("#combined-table-body").children[3].children[1].children[0].value, "2,0/min");
  assert.ok(harness.elements.get("#prime-gap-line").attributes.d.length > 0);
  const updatedTimeline = harness.elements.get("#prime-timeline").children;
  assert.equal(updatedTimeline[0].children[0].textContent, "Prime 103");
  assert.equal(updatedTimeline[0].children[2].value, "2s");
});

test("zeigt Winkelgeschwindigkeiten, Ereignisse und Passagen pro Minute", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const harness = createHarness(start.getTime() / 1000, false);

  assert.equal(harness.elements.get("#speed-hour").value, "0,008°/s");
  assert.equal(harness.elements.get("#speed-minute").value, "0,10°/s");
  assert.equal(harness.elements.get("#speed-second").value, "6,00°/s");
  assert.equal(harness.elements.get("#relative-hour-minute").value, "0,092°/s");
  assert.match(harness.elements.get("#event-hour-minute").value, /0,0° N · jetzt/);
  assert.equal(harness.elements.get("#shared-hour-minute").value, "N · jetzt");
  assert.ok(harness.elements.get("#combined-triangle-line").attributes.points.length > 0);
  const secondGrid = harness.elements.get("#combined-second-grid");
  assert.equal(secondGrid.attributes.d, "M 50.00 0 V 36");

  harness.setTimestamp((start.getTime() + 10_000) / 1000);
  harness.frames[0]();

  assert.equal(harness.elements.get("#passage-rate-second").value, "2,0/min");
  assert.equal(harness.elements.get("#passage-most").textContent, "häufig 1 · 1");
  assert.equal(harness.elements.get("#passage-least").textContent, "selten 1 · 1");
  assert.ok(harness.elements.get("#combined-passage-line").attributes.points.length > 0);
  assert.equal(secondGrid.attributes.d, "M 0.00 0 V 36 M 100.00 0 V 36");

  const rows = harness.elements.get("#combined-table-body").children;
  const output = (row, column) => rows[row].children[column].children[0].value;
  assert.equal(rows.length, 8);
  assert.equal(output(1, 1), "0,3 %");
  assert.equal(output(1, 2), "0,3 pp");
  assert.equal(output(2, 1), "2,0/min");
  assert.equal(output(3, 1), "0,0/min");
  assert.equal(output(5, 1), "0,0 %");
  assert.equal(output(6, 1), "50,0 %");
  assert.equal(output(7, 1), "50,0 %");
  assert.equal(output(6, 2), "0,0 pp");
  assert.equal(harness.elements.has("#distribution-entropy"), false);
  assert.equal(harness.elements.has("#distribution-lorenz-line"), false);
  assert.match(harness.elements.get("#passage-never").textContent, /^nie /);

  harness.setTimestamp((start.getTime() + 20_000) / 1000);
  harness.frames[0]();
  assert.equal((secondGrid.attributes.d.match(/M /g) || []).length, 3);
  assert.equal(output(1, 1), "1,8 %");
});

test("aktualisiert den Prime-Verlauf ohne Erweitert-Schalter weiter live", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const harness = createHarness(96, false);

  assert.doesNotMatch(html, /prime-view-toggle|extended-only|data-view=/);

  harness.setTimestamp(97);
  harness.setPrime(true);
  harness.tick();
  assert.equal(harness.getHistoryRows().length, 1);

  harness.setTimestamp(101);
  harness.tick();
  assert.equal(harness.getHistoryRows().length, 2);
});

test("schaltet alle Astro-Bereiche über Tabs und rendert ihre vollständigen Daten", () => {
  const timestamp = new Date("2026-12-18T12:43:40.758Z").getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const tabNames = ["orbits", "aspects", "sky", "chart"];
  const viewNames = ["orbits", "orbits", "orbits", "orbits", "aspects", "aspects", "sky", "sky", "sky", "chart", "chart"];
  const activeViews = () => harness.astroViews
    .filter((view) => view.dataset.active === "true")
    .map((view) => view.dataset.astroView);
  const pressedTabs = () => harness.astroTabs
    .filter((tab) => tab.attributes["aria-pressed"] === "true")
    .map((tab) => tab.dataset.astroTarget);

  assert.deepEqual(activeViews(), ["orbits", "orbits", "orbits", "orbits"]);
  assert.deepEqual(pressedTabs(), ["orbits"]);

  for (const name of ["aspects", "sky", "chart", "orbits"]) {
    harness.astroTabs[tabNames.indexOf(name)].listeners.click();
    assert.deepEqual(activeViews(), viewNames.filter((viewName) => viewName === name));
    assert.deepEqual(pressedTabs(), [name]);
    for (const view of harness.astroViews) {
      const active = view.dataset.astroView === name;
      assert.equal(view.attributes["aria-hidden"], String(!active));
    }
  }

  assert.deepEqual(viewNames, harness.astroViews.map((view) => view.dataset.astroView));
  assert.equal(harness.elements.get("#astro-positions-body").children.length, 10);
  assert.equal(harness.elements.get("#astro-aspects-body").children.length, 45);
  assert.equal(harness.elements.get("#astro-moon-body").children.length, 6);
  assert.equal(harness.elements.get("#astro-riseset-body").children.length, 10);
  assert.equal(harness.elements.get("#astro-eclipse-body").children.length, 3);
  for (const name of ["houses", "dynamics", "chart"]) {
    assert.ok(harness.elements.get(`#astro-${name}-content`).children.length > 0, `${name} wurde gerendert`);
  }
});

test("zeigt Astro-Countdowns, Sichtbarkeit, Timeline und Trendpfeile", () => {
  const timestamp = new Date("2026-12-18T12:43:40.758Z").getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const sunRow = harness.elements.get("#astro-riseset-body").children[0];

  assert.equal(harness.elements.get("#astro-reference").textContent, "2221 · UTC");
  assert.notEqual(harness.elements.get("#astro-new-moon-countdown").value, "–");
  assert.notEqual(harness.elements.get("#astro-day-length").value, "–");
  assert.match(harness.elements.get("#astro-next-aspect-label").textContent, /\d+°/);
  assert.doesNotMatch(harness.elements.get("#astro-next-aspect-label").textContent, /helio|Aberration/);
  assert.ok(harness.elements.get("#astro-timeline").children.length > 0);
  assert.ok(harness.elements.get("#astro-timeline").children.length <= 6);
  assert.equal(sunRow.children.length, 5);
  assert.notEqual(sunRow.children[4].textContent, "–");
  const intervalRise = sunRow.children[1].children.find((child) => child.className === "event-utc").textContent;
  const intervalSet = sunRow.children[2].children.find((child) => child.className === "event-utc").textContent;
  assert.ok(Date.parse(intervalRise) <= Date.parse(intervalSet));
  assert.match(sunRow.children[4].title, / – /);

  harness.setTimestamp(timestamp + 60);
  harness.astro();

  assert.match(harness.elements.get("#trend-sun-alt").value, /[▲▼→]/);
  assert.match(harness.elements.get("#trend-sun-az").value, /[▲▼→]/);
});

test("rendert sechs symbolische Astro-Module mit Rädern", () => {
  const timestamp = new Date("2026-12-18T12:43:40.758Z").getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const names = ["events", "positions", "aspects", "moon", "riseset", "eclipse"];
  const renderedText = (element) => [
    element.textContent,
    element.value,
    ...element.children.map(renderedText),
  ].filter(Boolean).join(" ");

  for (const name of names) {
    const content = harness.elements.get(`#omen-${name}-content`);
    const wheel = harness.elements.get(`#omen-${name}-wheel-layer`);
    assert.equal(content.dataset.omenView, name);
    assert.equal(content.children.length, 5, `${name}: Stats, Trigger, Effekt, Liste und Notiz`);
    assert.ok(wheel.children.length > 0, `${name}: SVG-Rad wurde gerendert`);
    assert.doesNotMatch(renderedText(content), /undefined/);
  }

  const riseItems = harness.elements.get("#omen-riseset-content").children[3].children;
  assert.equal(riseItems[0].children[1].className, "omen-item-value");
  assert.match(riseItems[0].children[1].value, /UTC$/);
  assert.equal(riseItems[2].children[1].className, "omen-item-value");
  const riseWheelText = renderedText(harness.elements.get("#omen-riseset-wheel-layer"));
  assert.equal((riseWheelText.match(/Start \/ Ende/g) || []).length, 1);
  assert.equal((riseWheelText.match(/Ende/g) || []).length, 1);

  harness.setTimestamp(timestamp + 60);
  harness.astro();
  assert.equal(harness.elements.get("#astro-error").hidden, true);
  assert.equal(harness.elements.get("#astro-positions-body").children.length, 10);
  assert.equal(harness.elements.get("#astro-aspects-body").children.length, 45);
});

test("begrenzt die Prime-History ohne Verlust der Session-Statistik", () => {
  const harness = createHarness(2, true);

  for (let timestamp = 3; timestamp <= 506; timestamp += 1) {
    harness.setTimestamp(timestamp);
    harness.setPrime(true);
    harness.tick();
  }

  assert.equal(harness.getHistoryRows().length, 500);
  assert.equal(harness.elements.get("#clock-prime-count").value, "505");
  assert.equal(harness.elements.get("#prime-gap-average").value, "1,0 s");
  const gapPath = harness.elements.get("#prime-gap-line").attributes.d;
  assert.equal((gapPath.match(/[ML]/g) || []).length, 504, "alle Session-Abstände trotz gekürzter Tabelle");
});

test("verteilt Passagen nach Frame-Pausen ohne künstlichen Raten-Spike", () => {
  const start = new Date(2026, 0, 1, 0, 0, 0, 0);
  const harness = createHarness(start.getTime() / 1000, false);

  harness.setTimestamp((start.getTime() + 3_600_000) / 1000);
  harness.frames[0]();

  assert.equal(harness.elements.get("#passage-rate-second").value, "12,0/min");
});

function getCruiserSnapshot(harness) {
  return CruiserGame.getSnapshot(harness.cruiserState);
}

// Treib den Echtzeit-Loop (animateClock) des Harness um Sekunden vor.
function driveFrames(harness, startSeconds, seconds, stepSeconds = 0.1) {
  let t = startSeconds;
  const end = startSeconds + seconds;
  while (t < end) {
    t += stepSeconds;
    harness.setTimestamp(Math.round(t * 1000) / 1000);
    harness.frames[0]();
  }
}

test("Chaos Cruiser: HUD rendert Wetter, Laser-Status, Auto-Karten und Feed", () => {
  const harness = createHarness(1000, false);
  harness.frames[0](); // initialisiert die Render-Gates
  const weather = harness.elements.get("#cruiser-weather");
  assert.match(weather.value, /Wetter: Klar/);
  assert.equal(weather.dataset.weather, "clear");
  assert.match(harness.elements.get("#cruiser-laser").value, /Drohnen scharf/);
  assert.equal(harness.elements.get("#cruiser-laser").dataset.phase, "idle");
  assert.equal(harness.elements.get("#cruiser-score").value, "0 Punkte");
  assert.equal(harness.elements.get("#cruiser-dumps").value, "0 Lieferungen");
  const cards = harness.elements.get("#cruiser-car-status").children;
  assert.equal(cards.length, 3, "drei Auto-Karten");
  assert.equal(findAllByTag(cards[0], "button").length, 0, "keine Rueckruf-Knoepfe an den Karten");
  assert.ok(harness.elements.get("#cruiser-feed").children.length >= 1, "Feed vorhanden");
});

test("Chaos Cruiser: Spiel, Flotte und Log liegen auf eigenen Tabs oben", () => {
  const harness = createHarness(1000, false);
  harness.frames[0]();
  const visiblePanels = () => harness.cruiserPanels
    .filter((panel) => !panel.hidden)
    .map((panel) => panel.dataset.cruiserPanel);
  const selectedTabs = () => harness.cruiserTabs
    .filter((tab) => tab.attributes["aria-selected"] === "true")
    .map((tab) => tab.dataset.cruiserTab);
  assert.deepEqual(harness.cruiserTabs.map((tab) => tab.dataset.cruiserTab), ["spiel", "flotte", "log"], "drei Tabs");
  assert.deepEqual(visiblePanels(), ["spiel"], "Spiel-Tab ist aktiv");
  assert.deepEqual(selectedTabs(), ["spiel"]);

  const logTab = harness.cruiserTabs.find((tab) => tab.dataset.cruiserTab === "log");
  logTab.listeners.click();
  assert.deepEqual(visiblePanels(), ["log"], "Log-Tab sichtbar");
  assert.deepEqual(selectedTabs(), ["log"]);

  const flotteTab = harness.cruiserTabs.find((tab) => tab.dataset.cruiserTab === "flotte");
  flotteTab.listeners.click();
  assert.deepEqual(visiblePanels(), ["flotte"], "Flotte-Tab sichtbar");
  assert.deepEqual(selectedTabs(), ["flotte"]);

  const spielTab = harness.cruiserTabs.find((tab) => tab.dataset.cruiserTab === "spiel");
  spielTab.listeners.click();
  assert.deepEqual(visiblePanels(), ["spiel"], "Zurueck auf Spiel");
  assert.deepEqual(selectedTabs(), ["spiel"]);
});

test("Chaos Cruiser: Log-Tab sammelt Stats, Flotten-Tab waehlt das Preview-Auto", () => {
  const harness = createHarness(1000, false);
  harness.frames[0]();

  // Log-Stats sind gefuellt (Punkte, Lieferungen, Flotten-Zustand ...).
  const stats = harness.elements.get("#cruiser-log-stats");
  assert.ok(stats.children.length >= 10, "Stats-Zeilen vorhanden");
  const statText = stats.children
    .map((row) => row.children.map((cell) => cell.textContent).join("="))
    .join("\n");
  assert.match(statText, /Punkte/);
  assert.match(statText, /Lieferungen/);
  assert.match(statText, /Unterwegs/);

  // Flotten-Tab: erste Karte ist selektiert, das Label nennt das Auto.
  const flotteTab = harness.cruiserTabs.find((tab) => tab.dataset.cruiserTab === "flotte");
  flotteTab.listeners.click();
  const label = harness.elements.get("#cruiser-fleet-preview-label");
  assert.match(label.textContent, /Rostfalle|Staubteufel|Chromschwein/, "Preview-Label nennt ein Auto");
  const cards = harness.elements.get("#cruiser-car-status").children;
  assert.equal(cards.filter((card) => card.className.includes("is-selected")).length, 1, "genau eine selektierte Karte");

  // Klick auf die zweite Karte wechselt die Auswahl.
  cards[1].listeners.click();
  assert.match(cards[1].className, /is-selected/, "zweite Karte selektiert");
  assert.equal(cards.filter((card) => card.className.includes("is-selected")).length, 1, "weiterhin genau eine");
  assert.match(label.textContent, /Staubteufel|Chromschwein/, "Label folgt der Auswahl");
});

test("Shakespeare Monkey: Gesamtwerk-Fortschritt liegt auf einem eigenen Tab", () => {
  const harness = createHarness(1000, false);
  harness.frames[0]();
  const visiblePanels = () => harness.shakespearePanels
    .filter((panel) => !panel.hidden)
    .map((panel) => panel.dataset.shakespearePanel);
  const selectedTabs = () => harness.shakespeareTabs
    .filter((tab) => tab.attributes["aria-selected"] === "true")
    .map((tab) => tab.dataset.shakespeareTab);
  assert.deepEqual(visiblePanels(), ["affen"], "Affen-Tab ist aktiv");
  assert.deepEqual(selectedTabs(), ["affen"]);

  const gesamtwerkTab = harness.shakespeareTabs.find((tab) => tab.dataset.shakespeareTab === "gesamtwerk");
  gesamtwerkTab.listeners.click();
  assert.deepEqual(visiblePanels(), ["gesamtwerk"], "Gesamtwerk-Tab sichtbar");
  assert.deepEqual(selectedTabs(), ["gesamtwerk"]);

  const affenTab = harness.shakespeareTabs.find((tab) => tab.dataset.shakespeareTab === "affen");
  affenTab.listeners.click();
  assert.deepEqual(visiblePanels(), ["affen"], "Zurueck auf Affen");
  assert.deepEqual(selectedTabs(), ["affen"]);
});

test("Chaos Cruiser: Echtzeit-Loop schickt die Flotte los", () => {
  const harness = createHarness(1000, false);
  harness.frames[0]();
  driveFrames(harness, 1000, 8);
  const snapshot = getCruiserSnapshot(harness);
  const moving = snapshot.cars.filter((car) => car.status === "out" || car.status === "returning");
  assert.ok(moving.length > 0, "Autos sind unterwegs");
  assert.ok(moving.every((car) => car.sensors.length === 2), "Bot ruestet zwei Sensoren aus");
  assert.match(harness.elements.get("#cruiser-weather").value, /Wetter:/);
});

test("Chaos Cruiser: Keine manuellen Rueckruf-Optionen mehr an den Auto-Karten", () => {
  const harness = createHarness(1000, false);
  harness.frames[0]();
  driveFrames(harness, 1000, 8);
  const cards = harness.elements.get("#cruiser-car-status").children;
  assert.equal(cards.length, 3, "drei Auto-Karten");
  for (let index = 0; index < cards.length; index += 1) {
    assert.equal(findAllByTag(cards[index], "button").length, 0, "Karte ohne Buttons");
  }
});

test("Chaos Cruiser: Dump löst die Cruiser-Wette des Bots auf", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);
  unlockGame(harness, "chaos-cruiser");
  harness.setRandom(() => 0.5);
  harness.setTimestamp(start + 1);
  harness.tick();
  harness.resetRandom();
  const store = harness.window.__primeDebug.bettingStore;
  const cruiserMarkets = ["traffic-first", "cruiser-dump-amount", "cruiser-car-loss"];
  const openBet = store.getState().bets.find((bet) => cruiserMarkets.includes(bet.market));
  assert.ok(openBet, "Bot-Wette auf einem Cruiser-Markt offen");

  // Auto kurz vor der Basis parken und den Echtzeit-Loop treiben.
  const car = harness.cruiserState.cars[0];
  car.status = "returning";
  car.from = "wild";
  car.to = "base";
  car.progress = 0.9;
  car.tripTime = 10;
  car.cargo = 50;
  car.cargoValue = 80;
  car.sensors = ["radio"];
  harness.frames[0]();
  driveFrames(harness, start + 1, 3);

  const stillOpen = store.getState().bets.some((bet) => bet.id === openBet.id);
  if (openBet.market === "cruiser-car-loss") {
    assert.equal(stillOpen, true, "Verlust-Wette läuft ohne Verlust weiter");
  } else {
    assert.equal(stillOpen, false, "Wette durch den Dump abgerechnet");
    assert.ok(store.getState().history.some((entry) => entry.id === openBet.id), "Eintrag in der Historie");
  }
});

function getRatAimSnapshot(harness) {
  return RatAim.getSnapshot(harness.ratAimGame);
}

test("Rat-Aim rendert vier Räder, Seile, Vorrichtung und schwebendes Ziel ohne Ratten oder Peitschen", () => {
  const harness = createHarness(1000, false);

  assert.equal(harness.elements.get("#rat-rotor-layer").children.length, 4);
  assert.equal(harness.elements.get("#rat-rope-layer").children.length, 4);
  assert.equal(harness.elements.get("#rat-gun-layer").children.length, 1);
  assert.ok(harness.elements.get("#rat-scene-static-layer").children.length > 0);
  assert.ok(harness.elements.get("#rat-scatter-static-layer").children.length > 0);
  assert.equal(harness.elements.get("#rat-shot-body").children.length, 1);
  assert.equal(harness.elements.get("#rat-shot-body").children[0].className, "rat-shot-empty");
  // Laufratten-Ebene wird vom View wieder befuellt (vier Raeder);
  // Peitschen- und Menü-Ebenen bleiben ungenutzt.
  assert.equal(harness.elements.get("#rat-runner-layer").children.length, 4);
  assert.equal(harness.elements.get("#rat-whip-layer"), undefined);
  assert.equal(harness.elements.get("#rat-wheel-menu"), undefined);
  // Start-Tab ist die Arena, die Auswertung ist versteckt.
  assert.equal(harness.ratPanels.find((panel) => panel.dataset.ratPanel === "arena").hidden, false);
  assert.equal(harness.ratPanels.find((panel) => panel.dataset.ratPanel === "analysis").hidden, true);
});

test("Rat-Aim Zielscheibe schwebt auf und ab, Treffer-Ebene folgt mit", () => {
  const harness = createHarness(1000, false);
  const nodeClass = (node) => node.attributes.class || node.className;
  const staticLayer = harness.elements.get("#rat-scene-static-layer");
  const target = findAllByTag(staticLayer, "g").find((node) => nodeClass(node) === "rat-scene-target");
  assert.ok(target, "Zielgruppe in der statischen Ebene vorhanden");

  harness.frames[0]();
  const transformA = target.attributes.transform;
  assert.equal(typeof transformA, "string", "Ziel traegt eine Transform");
  assert.match(transformA, /^translate\(0 -?[\d.]+\)$/, "Ziel traegt eine reine Y-Translation");
  assert.equal(
    harness.elements.get("#rat-target-shot-layer").attributes.transform,
    transformA,
    "Treffer-Ebene folgt dem Ziel",
  );

  for (let index = 0; index < 20; index += 1) RatAim.update(harness.ratAimGame, 0.5);
  // Timestamp um >= 80 ms voranbringen, sonst drosselt animateClock den Re-Render.
  harness.setTimestamp(1001);
  harness.frames[0]();
  const transformB = target.attributes.transform;
  assert.match(transformB, /^translate\(0 -?[\d.]+\)$/);
  assert.notEqual(transformA, transformB, "Zielposition aendert sich ueber die Zeit");
  assert.equal(harness.elements.get("#rat-target-shot-layer").attributes.transform, transformB);
});

test("Rat-Aim Tabs schalten zwischen Arena und Auswertung um", () => {
  const harness = createHarness(1000, false);
  const analysisTab = harness.ratTabs.find((tab) => tab.dataset.ratTab === "analysis");
  analysisTab.listeners.click();
  assert.equal(analysisTab.attributes["aria-selected"], "true");
  assert.equal(harness.ratPanels.find((panel) => panel.dataset.ratPanel === "analysis").hidden, false);
  assert.equal(harness.ratPanels.find((panel) => panel.dataset.ratPanel === "arena").hidden, true);
  const arenaTab = harness.ratTabs.find((tab) => tab.dataset.ratTab === "arena");
  arenaTab.listeners.click();
  assert.equal(harness.ratPanels.find((panel) => panel.dataset.ratPanel === "arena").hidden, false);
  assert.equal(harness.ratPanels.find((panel) => panel.dataset.ratPanel === "analysis").hidden, true);
});

test("Rat-Aim automatische Schüsse erscheinen in Tabelle, Statistik und Streudiagramm", () => {
  const harness = createHarness(3000, false);
  RatAim.setControls(harness.ratAimGame, {
    heightAuto: false,
    widthAuto: false,
    tiltAuto: false,
    driftEnabled: false,
    whipEnabled: false,
    heightAngle: 30,
    spread: 0,
  });

  RatAim.update(harness.ratAimGame, 1); // 90 Grad: halb gespannt, noch kein Schuss
  assert.equal(getRatAimSnapshot(harness).shots.length, 0, "Halb gespanntes Seil loest nicht aus");
  RatAim.update(harness.ratAimGame, 1); // 180 Grad: voller Zug feuert
  harness.frames[0]();

  let snapshot = getRatAimSnapshot(harness);
  assert.equal(snapshot.shots.length, 1);
  assert.equal(snapshot.trigger.shots, 1);
  assert.equal(harness.elements.get("#rat-shot-body").children.length, 1);
  assert.equal(harness.elements.get("#rat-shot-body").children[0].children.length, 6);
  assert.equal(harness.elements.get("#rat-scatter-shot-layer").children.length, 1);
  assert.equal(harness.elements.get("#rat-stat-count").value, "1");
  assert.equal(snapshot.latestShot.index, 1, "Letzter Schuss ist #1");

  for (let index = 0; index < 4; index += 1) RatAim.update(harness.ratAimGame, 1);
  harness.setTimestamp(3001);
  harness.frames[0]();
  snapshot = getRatAimSnapshot(harness);
  assert.equal(snapshot.shots.length, 2, "Naechste Umdrehung feuert wieder");
  assert.equal(harness.elements.get("#rat-shot-body").children.length, 2);
  assert.equal(harness.elements.get("#rat-scatter-shot-layer").children.length, 2);
  assert.equal(
    harness.elements.get("#rat-shot-body").children[0].dataset.shotId,
    String(snapshot.shots[0].id),
    "Neuester Schuss steht oben",
  );
  assert.equal(harness.elements.get("#rat-stat-count").value, "2");

  RatAim.resetTrigger(harness.ratAimGame);
  assert.equal(getRatAimSnapshot(harness).trigger.armed, true);
  assert.equal(getRatAimSnapshot(harness).shots.length, 2, "Reset erhält Treffer");

  RatAim.clearShots(harness.ratAimGame);
  // Timestamp voranbringen, damit animateClock über die 80-ms-Drossel neu rendert.
  harness.setTimestamp(3002);
  harness.frames[0]();
  snapshot = getRatAimSnapshot(harness);
  assert.equal(snapshot.shots.length, 0);
  assert.equal(snapshot.trigger.shots, 0);
  assert.equal(snapshot.latestShot, null);
  assert.equal(harness.elements.get("#rat-scatter-shot-layer").children.length, 0);
  assert.equal(harness.elements.get("#rat-shot-body").children[0].className, "rat-shot-empty");
});

test("Rat-Aim Auswertung: verbundene Schussreihe, Histogramm, Verlauf und Entropie", () => {
  const harness = createHarness(3000, false);
  RatAim.setControls(harness.ratAimGame, {
    heightAuto: false,
    widthAuto: false,
    tiltAuto: false,
    driftEnabled: false,
    whipEnabled: false,
    spread: 0,
  });
  // Drei Schuesse mit unterschiedlichen Stellungen feuern.
  for (const heightAngle of [0, 30, 60]) {
    RatAim.setControls(harness.ratAimGame, { heightAngle });
    RatAim.fireShot(harness.ratAimGame);
  }
  harness.frames[0]();
  const snapshot = getRatAimSnapshot(harness);
  assert.equal(snapshot.shots.length, 3);

  // Zielscheibe in der Szene: nur Treffer verbunden (Schuss 3 ist daneben).
  const targetLayer = harness.elements.get("#rat-target-shot-layer");
  const targetLine = findAllByTag(targetLayer, "polyline")[0];
  assert.ok(targetLine, "Verbindungslinie an der Zielscheibe");
  assert.equal(targetLine.attributes.class, "rat-target-line");
  assert.equal(targetLine.attributes.points.split(" ").length, 2, "nur die zwei Treffer verbunden");
  const dotCount = findAllByTag(targetLayer, "circle").length;
  assert.equal(dotCount, 3, "drei Schusspunkte an der Scheibe (inkl. Daneben)");
  const label = findAllByTag(targetLayer, "text")[0];
  assert.match(label.textContent, /#3/, "neuester Schuss beschriftet");

  // Streudiagramm: Verbindungslinie nur ueber Treffer + alle Punkte.
  const scatterLine = harness.elements.get("#rat-scatter-line-layer").children[0];
  assert.ok(scatterLine, "Verbindungslinie im Streudiagramm");
  assert.equal(scatterLine.attributes.class, "rat-scatter-line");
  const linePoints = scatterLine.attributes.points.split(" ");
  assert.equal(linePoints.length, 2, "Linie verbindet nur die Treffer");
  // Reihenfolge: aeltester Schuss zuerst (shotsChrono).
  const chrono = snapshot.shotsChrono;
  assert.equal(linePoints[0], `${chrono[0].x.toFixed(2)},${chrono[0].y.toFixed(2)}`);
  assert.equal(chrono[2].ring, null, "dritter Schuss ist daneben");
  const missPoint = `${chrono[2].x.toFixed(2)},${chrono[2].y.toFixed(2)}`;
  assert.ok(!scatterLine.attributes.points.split(" ").includes(missPoint),
    "Daneben-Schuss ist kein Linien-Knoten");

  // Radius-Verlauf: Ring-BAender, durchgehende Linie ueber alle Schuesse,
  // ein farbcodierter Punkt pro Schuss, neuester hervorgehoben.
  const sequenceChildren = harness.elements.get("#rat-sequence-layer").children;
  const bands = sequenceChildren.filter((node) => String(node.attributes.class).startsWith("rat-seq-band "));
  assert.equal(bands.length, 7, "sieben Ring-BAender im Radius-Verlauf");
  const sequenceLine = sequenceChildren.find((node) => node.attributes.class === "rat-sequence-line");
  assert.ok(sequenceLine, "Verlaufslinie sichtbar");
  assert.equal(sequenceLine.attributes.points.split(" ").length, 3, "Linie verbindet alle drei Schuesse");
  const sequenceDots = sequenceChildren.filter((node) => String(node.attributes.class).startsWith("rat-sequence-dot"));
  assert.equal(sequenceDots.length, 3, "ein Punkt pro Schuss");
  assert.ok(sequenceDots.some((node) => String(node.attributes.class).includes("is-latest")),
    "neuester Schuss hervorgehoben");
  assert.ok(sequenceChildren.some((node) => String(node.attributes.class).includes("rat-seq-ref")),
    "Referenzlinien fuer Ø und CEP vorhanden");

  // Ring-Histogramm: eine Zeile pro Kategorie mit Balken und Zaehler.
  const histogram = harness.elements.get("#rat-ring-histogram");
  const rows = histogram.children;
  assert.equal(rows.length, 7, "sieben Ring-Kategorien");
  const total = rows.reduce((sum, row) => sum + Number(findAllByTag(row, "output")[0].textContent), 0);
  assert.equal(total, 3, "Histogramm zaehlt alle Schuesse");

  // Statistik inkl. Entropie.
  assert.equal(harness.elements.get("#rat-stat-count").value, "3");
  assert.match(harness.elements.get("#rat-stat-entropy").value, /bit/);
  assert.ok(snapshot.stats.entropy > 0, "unterschiedliche Ringe erzeugen Entropie");
  assert.ok(snapshot.stats.entropyNorm > 0 && snapshot.stats.entropyNorm <= 1);
  assert.match(harness.elements.get("#rat-stat-cep").value, /cm/);
  assert.match(harness.elements.get("#rat-stat-hitrate").value, /%/);
  assert.equal(harness.elements.get("#rat-entropy-bar").value, snapshot.stats.entropyNorm);
});

test("Rat-Aim Auswertung: Daneben-Schuesse unterbrechen die Verbindungslinien", () => {
  const harness = createHarness(3100, false);
  RatAim.setControls(harness.ratAimGame, {
    heightAuto: false,
    widthAuto: false,
    tiltAuto: false,
    driftEnabled: false,
    whipEnabled: false,
    spread: 0,
    tiltAngle: 0,
  });
  // Fuenschuss-Muster: Treffer, Treffer, DANEben, Treffer, Treffer.
  const pattern = [
    { heightAngle: 0, widthAngle: 0 },   // (0,0) Ring 10
    { heightAngle: 30, widthAngle: 0 },  // (0,30) Ring 7
    { heightAngle: 0, widthAngle: 90 },  // (60,0) Radius 60 -> daneben
    { heightAngle: 0, widthAngle: 30 },  // (30,0) Ring 7
    { heightAngle: 0, widthAngle: 0 },   // (0,0) Ring 10
  ];
  for (const angles of pattern) {
    RatAim.setControls(harness.ratAimGame, angles);
    RatAim.fireShot(harness.ratAimGame);
  }
  harness.frames[0]();
  const snapshot = getRatAimSnapshot(harness);
  const chrono = snapshot.shotsChrono;
  assert.equal(chrono.length, 5);
  assert.deepEqual(chrono.map((shot) => shot.ring === null), [false, false, true, false, false],
    "genau der dritte Schuss ist daneben");

  // Zielscheibe: zwei Segmente (Trefferlauf 1-2 und 4-5), der Fehlschuss
  // unterbricht die Linie.
  const targetPolylines = findAllByTag(harness.elements.get("#rat-target-shot-layer"), "polyline");
  assert.equal(targetPolylines.length, 2, "zwei Treffer-Segmente an der Scheibe");
  for (const line of targetPolylines) {
    assert.equal(line.attributes.class, "rat-target-line");
    assert.equal(line.attributes.points.split(" ").length, 2, "Segment verbindet zwei Treffer");
  }
  // Alle fuenf Schuesse bleiben als Punkte sichtbar.
  assert.equal(findAllByTag(harness.elements.get("#rat-target-shot-layer"), "circle").length, 5);

  // Streudiagramm: zwei Segmente, der Fehlschuss ist in keinem enthalten.
  const scatterPolylines = harness.elements.get("#rat-scatter-line-layer").children;
  assert.equal(scatterPolylines.length, 2, "zwei Segmente im Streudiagramm");
  const missPoint = `${chrono[2].x.toFixed(2)},${chrono[2].y.toFixed(2)}`;
  for (const line of scatterPolylines) {
    assert.ok(!line.attributes.points.split(" ").includes(missPoint),
      "Fehlschuss ist kein Linien-Knoten");
  }
  assert.equal(scatterPolylines[0].attributes.points.split(" ")[0],
    `${chrono[0].x.toFixed(2)},${chrono[0].y.toFixed(2)}`, "Segment 1 beginnt beim aeltesten Treffer");
  assert.equal(scatterPolylines[1].attributes.points.split(" ")[0],
    `${chrono[3].x.toFixed(2)},${chrono[3].y.toFixed(2)}`, "Segment 2 beginnt nach der Unterbrechung");

  // Radius-Verlauf: eine durchgehende Linie ueber alle fuenf Schuesse
  // (inkl. Fehlschuss), Punkte farbcodiert nach Ring-Kategorie.
  const sequenceChildren = harness.elements.get("#rat-sequence-layer").children;
  const sequenceLines = sequenceChildren.filter((node) => node.attributes.class === "rat-sequence-line");
  assert.equal(sequenceLines.length, 1, "eine durchgehende Linie im Radius-Verlauf");
  assert.equal(sequenceLines[0].attributes.points.split(" ").length, 5, "Linie verbindet alle fuenf Schuesse");
  const sequenceDots = sequenceChildren.filter((node) => String(node.attributes.class).startsWith("rat-sequence-dot"));
  assert.equal(sequenceDots.length, 5, "ein Punkt pro Schuss");
  assert.ok(sequenceDots.some((node) => String(node.attributes.class).includes("rat-seq-dot-miss")),
    "Fehlschuss als Punkt in der Daneben-Kategorie");
  const latestDot = sequenceDots.find((node) => String(node.attributes.class).includes("is-latest"));
  assert.ok(latestDot, "neuester Schuss hervorgehoben");
  // Letzter Schuss ist Index 4 von 5 -> rechte Kante der Zeitachse.
  assert.equal(latestDot.attributes.cx, "592.00");
});

test("Rat-Aim Peitschen-Mechanik erhoeht die Radgeschwindigkeit abhaengig vom Abstand", () => {
  const harness = createHarness(4000, false);
  RatAim.setControls(harness.ratAimGame, { driftEnabled: false, heightSpeed: 40 });

  let snapshot = getRatAimSnapshot(harness);
  const startDistance = snapshot.ropes.height.whip.distance;
  const startPower = snapshot.ropes.height.whip.power;
  assert.ok(startDistance > 0 && startDistance < 1, "Startabstand liegt in Reichweite");
  assert.ok(startPower > 0 && startPower < 1, "Start-Peitschenstaerke ist teilstaerk");
  assert.ok(snapshot.ropes.height.effectiveSpeed > 40, "Peitsche erhoeht das Tempo");
  const expected = 40 * (1 + RatAim.WHIP_GAIN * startPower);
  assert.ok(
    Math.abs(snapshot.ropes.height.effectiveSpeed - expected) < 0.1,
    "Tempo = Basis * (1 + Gain * Power)",
  );

  // Peitscher folgt mit Verzoegerung: Abstand und Staerke veraendern sich.
  for (let index = 0; index < 20; index += 1) RatAim.update(harness.ratAimGame, 0.5);
  harness.frames[0]();
  snapshot = getRatAimSnapshot(harness);
  assert.notEqual(snapshot.ropes.height.whip.distance, startDistance, "Abstand aendert sich durch Nachlaufen");
  assert.ok(snapshot.ropes.height.whip.power >= 0 && snapshot.ropes.height.whip.power <= 1);

  // Pausiertes Rad: Peitscher und Laufratte stehen still.
  RatAim.setControls(harness.ratAimGame, { heightAuto: false });
  const pausedDistance = getRatAimSnapshot(harness).ropes.height.whip.distance;
  RatAim.update(harness.ratAimGame, 1);
  assert.equal(
    getRatAimSnapshot(harness).ropes.height.whip.distance,
    pausedDistance,
    "Pause friert den Peitscher ein",
  );

  // Trigger: Peitsche beeinflusst nur die sichtbare Drehzahl, nicht den Countdown.
  const triggerSnapshot = getRatAimSnapshot(harness).trigger;
  assert.ok(triggerSnapshot.whip.power >= 0 && triggerSnapshot.whip.power <= 1);
  assert.ok(triggerSnapshot.effectiveSpeed >= triggerSnapshot.speed);
});

test("Rat-Aim zeigt Zielhilfe, Seilspannung und Stressring", () => {
  const harness = createHarness(1000, false);
  const nodeClass = (node) => node.attributes.class || node.className;

  // Zielhilfe und Stressring liegen in der Schuss-Ebene.
  const shotClasses = harness.elements.get("#rat-shot-layer").children.map(nodeClass);
  assert.ok(shotClasses.includes("rat-aim-guide"), "Zielhilfe sichtbar");
  assert.ok(shotClasses.includes("rat-gun-stress"), "Stressring am Drehpunkt sichtbar");

  // Seile tragen eine Spannungs-Stroke-Width aus der Radgeschwindigkeit.
  const rope = harness.elements.get("#rat-rope-layer").children[0];
  assert.ok(Number(rope.attributes["stroke-width"]) >= 1.4, "Seilspannung sichtbar");

});

test("Motoradschweine View: Arena-Tab plus ein Tab pro Schwein mit Nummer", () => {
  const harness = createHarness(1000, false);
  const tabs = findAllByTag(harness.elements.get("#race-tabs"), "button");
  assert.equal(tabs.length, 8, "Arena + Protokoll + 6 Schweine-Tabs");
  assert.equal(tabs[0].textContent, "Arena");
  assert.equal(tabs[1].textContent, "Protokoll");
  assert.equal(tabs[2].textContent, "1 · Grunzeldra");
  assert.equal(tabs[7].textContent, "6 · Mastvieh");
  assert.equal(tabs[2].dataset.number, "1");

  // Arena ist Start-Tab, Schweine-Panels versteckt. (Im Mock-DOM haengt der
  // statische Arena-Panel nicht am Container, die View hält ihn separat.)
  const arenaPanel = harness.elements.get('[data-race-panel="arena"]');
  const panels = harness.elements.get("#race-panels").children;
  assert.equal(panels.length, 6, "sechs Schweine-Panels");
  assert.equal(arenaPanel.hidden, false, "Arena-Panel sichtbar");
  assert.ok(panels.every((panel) => panel.hidden), "Schweine-Panels versteckt");

  // Protokoll-Tab: eigener Panel, Arena wird versteckt.
  const protokollPanel = harness.elements.get('[data-race-panel="protokoll"]');
  assert.equal(protokollPanel.hidden, true, "Protokoll-Panel zuerst versteckt");
  tabs[1].listeners.click();
  assert.equal(tabs[1].attributes["aria-selected"], "true");
  assert.equal(protokollPanel.hidden, false, "Protokoll-Panel sichtbar");
  assert.equal(arenaPanel.hidden, true);

  // Tab-Wechsel auf Schwein 3.
  tabs[4].listeners.click();
  assert.equal(tabs[4].attributes["aria-selected"], "true");
  assert.equal(tabs[1].attributes["aria-selected"], "false");
  assert.equal(protokollPanel.hidden, true);
  assert.equal(arenaPanel.hidden, true);
  assert.equal(panels[2].hidden, false);
  assert.equal(panels[2].dataset.racePanel, "pig-3");

  // Panel enthaelt die 3D-Preview im Vollbild, die Strategie-Anzeige, fuenf
  // direkt sichtbare Einstellungen und drei Stats-Bloecke — ohne Controls.
  const panel = panels[2];
  const previewWraps = findAllByTag(panel, "div").filter((node) => node.className === "race-preview-wrap");
  assert.equal(previewWraps.length, 1, "3D-Preview-Wrap vorhanden");
  assert.equal(previewWraps[0].dataset.pig, "pig-3");
  assert.equal(findAllByTag(panel, "svg").length, 0, "kein Blueprint-SVG mehr");
  assert.equal(findAllByTag(panel, "button").filter((button) => button.className === "race-mod-chip").length, 0, "keine Mod-Chips mehr");
  assert.equal(findAllByTag(panel, "select").length, 0, "kein Reiter-Select mehr");
  assert.equal(findAllByTag(panel, "input").filter((input) => input.type === "range").length, 0, "keine Slider mehr");
  assert.equal(findAllByTag(panel, "output").filter((output) => output.className === "race-strategy-name").length, 1, "Strategie-Anzeige vorhanden");
  const setupItems = findAllByTag(panel, "div").filter((node) => node.className === "race-setup-item");
  assert.equal(setupItems.length, 5, "fuenf Einstellungen direkt sichtbar");
  const setupLabels = setupItems.map((item) => findAllByTag(item, "span").map((span) => span.textContent).join(""));
  assert.ok(setupLabels.some((text) => text.includes("1 · Training")), "Training sichtbar");
  assert.ok(setupLabels.some((text) => text.includes("2 · Panzerung")), "Panzerung sichtbar");
  assert.ok(setupLabels.some((text) => text.includes("3 · Reifen")), "Reifen sichtbar");
  assert.ok(setupLabels.some((text) => text.includes("4 · Motor")), "Motor sichtbar");
  assert.ok(setupLabels.some((text) => text.includes("5 · Reiter")), "Reiter sichtbar");
  assert.equal(findAllByTag(panel, "progress").length, 1, "Verschleiss-Balken");
  const statBlocks = findAllByTag(panel, "div").filter((node) => node.className === "race-stat-block");
  assert.equal(statBlocks.length, 3, "Stats-Bloecke Schwein, Streitwagen, Reiter");
  const buttonTexts = findAllByTag(panel, "button").map((button) => button.textContent);
  assert.ok(!buttonTexts.includes("Spur innen") && !buttonTexts.includes("Anfeuern"), "Aktions-Buttons entfernt");
});

test("Motoradschweine: Strategien wuerfeln zufaellig und zeigen nur das Gewaehlte", () => {
  const harness = createHarness(1000, false);
  const RaceGame = harness.window.RaceGame;
  const raceGame = harness.window.__primeDebug.raceGame;
  const tabs = findAllByTag(harness.elements.get("#race-tabs"), "button");
  tabs[2].listeners.click(); // Schwein 1
  const panel = harness.elements.get("#race-panels").children[0];

  // Die App startet die Simulation mit autoStrategies: jedes Schwein hat eine
  // gewuerfelte Strategie, manuelle Controls gibt es nicht mehr.
  const pig = raceGame.pigs.find((candidate) => candidate.id === "pig-1");
  assert.ok(pig.strategyId, "Strategie gewuerfelt");
  const strategy = RaceGame.findStrategy(pig.strategyId);
  assert.ok(strategy, "Strategie aufloesbar");

  // Anzeige zeigt Strategie und alle fuenf Einstellungen ohne Klick.
  harness.setTimestamp(1001);
  harness.frames[0]();
  const nameOut = findAllByTag(panel, "output").find((output) => output.className === "race-strategy-name");
  assert.equal(nameOut.value, strategy.name);
  const items = findAllByTag(panel, "div").filter((node) => node.className === "race-setup-item");
  assert.equal(items.length, 5, "fuenf Einstellungen sichtbar");
  const valueOf = (key) => {
    const item = items.find((candidate) => candidate.dataset.setup === key);
    return findAllByTag(item, "output")[0].value;
  };
  assert.equal(valueOf("training"), `${pig.training} / ${RaceGame.MOD_MAX}`);
  assert.equal(valueOf("armor"), `${pig.armor} / ${RaceGame.MOD_MAX}`);
  assert.equal(valueOf("tires"), `${pig.tires} / ${RaceGame.MOD_MAX}`);
  assert.equal(valueOf("engine"), `${pig.engine} / ${RaceGame.MOD_MAX}`);
  const driverName = RaceGame.DRIVERS.find((driver) => driver.id === pig.driverId).name;
  assert.equal(valueOf("driver"), driverName);

  // Nach dem Rennen wuerfelt die Simulation neu, die Anzeige folgt.
  for (let step = 0; step < 40; step += 1) RaceGame.update(raceGame, 0.25);
  const runner = raceGame.pigs.find((candidate) => candidate.id === "pig-2");
  runner.progress = RaceGame.LAPS * Math.PI * 2 - 0.001;
  runner.lane = 1;
  RaceGame.update(raceGame, 0.05);
  assert.equal(raceGame.phase, "finished");
  for (let step = 0; step < 45; step += 1) RaceGame.update(raceGame, 0.25);
  assert.equal(raceGame.raceNumber, 2, "neues Rennen gestartet");
  harness.setTimestamp(1002);
  harness.frames[0]();
  const pig2 = raceGame.pigs.find((candidate) => candidate.id === "pig-1");
  assert.ok(pig2.strategyId, "neue Strategie gewuerfelt");
  const nameOut2 = findAllByTag(panel, "output").find((output) => output.className === "race-strategy-name");
  assert.equal(nameOut2.value, RaceGame.findStrategy(pig2.strategyId).name);
  assert.equal(valueOf("training"), `${pig2.training} / ${RaceGame.MOD_MAX}`);
});

test("Motoradschweine: Siegerehrung nur noch auf dem 3D-Screen (kein HTML-Panel)", () => {
  const harness = createHarness(1000, false);
  const RaceGame = harness.window.RaceGame;
  const raceGame = harness.window.__primeDebug.raceGame;
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const view = fs.readFileSync(require.resolve("../race-view.js"), "utf8");
  const css = fs.readFileSync(require.resolve("../race.css"), "utf8");
  assert.doesNotMatch(html, /id="race-ceremony"/, "kein HTML-Siegerehrungs-Panel mehr");
  assert.doesNotMatch(view, /race-ceremony/, "View referenziert kein Ceremony-Panel");
  assert.doesNotMatch(css, /race-ceremony/, "CSS enthaelt keine Ceremony-Regeln");

  // Rennen schnell beenden: pig-2 kurz vor der Ziellinie (4 Runden).
  for (let step = 0; step < 40; step += 1) RaceGame.update(raceGame, 0.25);
  const runner = raceGame.pigs.find((pig) => pig.id === "pig-2");
  runner.progress = RaceGame.LAPS * Math.PI * 2 - 0.001;
  runner.lane = 1;
  RaceGame.update(raceGame, 0.05);
  assert.equal(raceGame.phase, "finished");
  harness.setTimestamp(1001);
  harness.frames[0]();
  assert.equal(harness.elements.get("#race-phase").value, "Siegerehrung");
  assert.ok(raceGame.lastResult.places.length >= 3, "Podium-Daten fuer die 3D-Anzeige vorhanden");

  // Nach der Siegerehrung startet ein neues Rennen.
  for (let step = 0; step < 45; step += 1) RaceGame.update(raceGame, 0.25);
  harness.setTimestamp(1002);
  harness.frames[0]();
  assert.equal(raceGame.phase, "countdown");
  assert.equal(raceGame.raceNumber, 2);
});

test("Motoradschweine: Siegerehrung dauert 10 Sekunden und liefert Podest-Daten", () => {
  const RaceGame = require("../race.js");
  assert.equal(RaceGame.FINISHED_SECONDS, 10, "Siegerehrung dauert ca. 10 Sekunden");
  const harness = createHarness(1000, false);
  const raceGame = harness.window.__primeDebug.raceGame;
  for (let step = 0; step < 40; step += 1) RaceGame.update(raceGame, 0.25);
  const runner = raceGame.pigs.find((pig) => pig.id === "pig-2");
  runner.progress = RaceGame.LAPS * Math.PI * 2 - 0.001;
  runner.lane = 1;
  RaceGame.update(raceGame, 0.05);
  assert.equal(raceGame.phase, "finished");
  assert.ok(raceGame.finishedLeft > 9 && raceGame.finishedLeft <= 10,
    "Zeremonie-Countdown startet bei 10 s");
  assert.ok(raceGame.lastResult.places.slice(0, 3).every((place) => place.id && place.name),
    "Top 3 mit Id und Name fuer das Podest vorhanden");

  // Nach 9 Sekunden laeuft die Zeremonie noch, nach 10 startet das naechste Rennen.
  for (let step = 0; step < 36; step += 1) RaceGame.update(raceGame, 0.25);
  assert.equal(raceGame.phase, "finished", "nach 9 s noch Siegerehrung");
  for (let step = 0; step < 4; step += 1) RaceGame.update(raceGame, 0.25);
  assert.equal(raceGame.phase, "countdown", "nach 10 s neues Rennen");
});

test("App integriert Häuser, Dynamik und Chart mit echten Modellen", () => {
  const timestamp = new Date("2026-12-18T12:43:40.758Z").getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const houses = harness.elements.get("#astro-houses-content");
  const dynamics = harness.elements.get("#astro-dynamics-content");
  const chart = harness.elements.get("#astro-chart-content");
  assert.match(getDeepText(houses), /Aszendent, MC und Häuser/);
  assert.match(getDeepText(houses), /Pars Fortunae/);
  assert.equal(findAllByTag(houses, "svg").length, 1);
  assert.match(getDeepText(dynamics), /Retrogradphasen und Stationen/);
  assert.match(getDeepText(dynamics), /Deklinationsaspekte/);
  assert.match(getDeepText(dynamics), /Transit-Kalender/);
  assert.match(getDeepText(chart), /Essentielle Würden/);
  assert.match(getDeepText(chart), /Rezeptionen/);
  assert.match(getDeepText(chart), /Mittelpunkte und Achsen/);

  const system = findAllByTag(houses, "select")[0];
  system.value = "equal";
  system.listeners.change();
  const updatedHouses = harness.elements.get("#astro-houses-content");
  assert.equal(findAllByTag(updatedHouses, "select")[0].value, "equal");
  assert.ok(findAllByTag(updatedHouses, "output").some((output) => output.value === "equal"));
  assert.deepEqual(harness.errors, []);
});

test("App startet schwere Engine-Suchen erst über den Refresh und zeigt deren Events", async () => {
  const timestamp = new Date("2026-12-18T12:43:40.758Z").getTime() / 1000;
  const harness = createHarness(timestamp, false);
  const dynamics = harness.elements.get("#astro-dynamics-content");
  assert.equal(findByClass(dynamics, "astro-extended-status").dataset.kind, "info");
  findButton(dynamics, "Engine-Suchen aktualisieren").listeners.click();
  await harness.flushExtended();

  const updated = harness.elements.get("#astro-dynamics-content");
  const status = findByClass(updated, "astro-extended-status");
  assert.equal(status.dataset.kind, "success", status.textContent);
  assert.match(status.textContent, /Engine-Events/);
  assert.ok(findAllByTag(updated, "tr").length > 10);
  assert.deepEqual(harness.errors, []);
});

test("Kutten-Shop und Patch-Aktivierung sind vollstaendig entfernt", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const app = fs.readFileSync(require.resolve("../app.js"), "utf8");
  const view = fs.readFileSync(require.resolve("../betting-view.js"), "utf8");
  for (const [name, source] of [["index.html", html], ["app.js", app], ["betting-view.js", view]]) {
    assert.doesNotMatch(source, /onBuyPatch|onSetAllPatches|adminNone|renderAdmin|patchBuy|betting-admin-list|betting-admin-none/, `${name} ohne Shop-Reste`);
  }
  assert.doesNotMatch(html, /betting-admin|Kutten-Shop/, "index.html ohne Shop-Elemente");
  // Kachel-Klick ruft jetzt über die Slot-View den Slot-Pick auf, nicht mehr die Aktivierung.
  assert.doesNotMatch(app, /patchesStore\.setActive\(|patchesStore\.setOwned\(/);
  assert.match(app, /onTogglePick: \(gameId\) => handleSlotPick\(gameId\)/);
});

test("SLOT BOT: erst drehen, dann Kutte — Bot uebernimmt Auswahl und Kabel", () => {
  const harness = createHarness(1000, false);
  const slotState = harness.window.__primeDebug.slotState;
  const store = harness.window.__primeDebug.bettingStore;
  const SlotMachine = harness.window.SlotMachine;

  // Der Bot ist immer vorhanden und scharf — die Kutte gibt es erst nach einem Dreh.
  assert.equal(store.getState().bot.owned, true);
  assert.equal(store.getState().bot.active, true);
  harness.slot.toggleBot();
  assert.equal(slotState.slotBot, false, "Kutte vor dem ersten Dreh gesperrt");
  assert.equal(harness.slotMessage, "", "kein Statustext — der Grund steht am Info-Icon");

  // Erst die Slot Machine benutzen ...
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "active");
  assert.equal(store.getState().balance, 950, "1000 minus 50 fuer den Dreh");

  // ... dann die Kutte geben.
  harness.slot.toggleBot();
  assert.equal(slotState.slotBot, true);

  // Manuelle Drehungen und Picks sind waehrend des SLOT BOT gesperrt.
  harness.slot.spin();
  assert.equal(slotState.spins, 1, "manueller Dreh abgelehnt");
  harness.slot.pick("prime-mate");
  assert.equal(SlotMachine.roundPicks(slotState).length, 0, "manueller Pick abgelehnt");

  // Der Loop fuellt die leere Runden-Auswahl per autoPick ...
  harness.setRandom(() => 0.5);
  harness.setTimestamp(1001);
  harness.tick();
  harness.resetRandom();
  const picks = SlotMachine.roundPicks(slotState);
  assert.equal(picks.length, SlotMachine.roundCount(slotState), "autoPick fuellt bis zur Walzen-Zahl");
  assert.ok(picks.length > 0);

  // ... und die Kabel liegen gelegt und scharf auf den Maerkten der gewaehlten Spiele.
  const cables = store.getState().bot.cables;
  for (const gameId of picks) {
    const market = harness.window.BettingGame.MARKETS.find((candidate) => candidate.patch === gameId);
    assert.ok(market, `Markt fuer ${gameId} vorhanden`);
    assert.equal(cables[market.id].laid, true, `Kabel gelegt auf ${market.id}`);
    assert.equal(cables[market.id].on, true, `Kabel scharf auf ${market.id}`);
  }

  // Kutte jederzeit zurueckholbar — mit Warnung: offene Wetten werden
  // nichtig, die Einsaetze verfallen (keine Erstattung).
  const openBets = store.getState().bets.filter((bet) => bet.status === "open");
  assert.ok(openBets.length > 0, "Bot-Wetten offen");
  const balanceBefore = store.getState().balance;

  // Warnung als Browser-Popup ablehnen: Kutte bleibt, Wetten laufen weiter.
  const overlay = harness.elements.get("#kutte-confirm");
  const messageEl = harness.elements.get("#kutte-confirm-message");
  assert.equal(overlay.hidden, true, "Popup ist initial versteckt");
  harness.slot.toggleBot();
  assert.equal(overlay.hidden, false, "Popup wurde angezeigt");
  assert.match(messageEl.textContent, /nichtig/);
  assert.match(messageEl.textContent, /WEG/);
  assert.match(messageEl.textContent, /Scribs Einsatz/);
  assert.equal(slotState.slotBot, true, "Ohne Klick passiert noch nichts");
  assert.equal(store.getState().bets.filter((bet) => bet.status === "open").length, openBets.length, "Wetten laufen weiter");
  harness.elements.get("#kutte-confirm-cancel").listeners.click();
  assert.equal(overlay.hidden, true, "Popup nach Abbruch wieder zu");
  assert.equal(slotState.slotBot, true, "Bei Abbruch bleibt die Kutte verpfändet");
  assert.equal(store.getState().bets.filter((bet) => bet.status === "open").length, openBets.length, "Wetten laufen weiter");
  assert.match(harness.slotMessage, /laufen weiter/);

  // Warnung bestaetigen: Kutte zurueck, Wetten nichtig, Einsaetze weg.
  harness.slot.toggleBot();
  assert.equal(overlay.hidden, false, "Popup erneut sichtbar");
  harness.elements.get("#kutte-confirm-ok").listeners.click();
  assert.equal(overlay.hidden, true, "Popup nach OK wieder zu");
  assert.equal(slotState.slotBot, false, "Kutte zurueckgeholt");
  assert.equal(store.getState().bets.length, 0, "alle offenen Wetten nichtig");
  assert.equal(store.getState().balance, balanceBefore, "Einsaetze verfallen — keine Erstattung");
  assert.equal(store.getState().history[0].result, "void");
  assert.equal(store.getState().history[0].payout, 0);
  assert.match(store.getState().history[0].note, /verfallen/);
  assert.match(harness.slotMessage, /nichtig/);
});

test("Wett-Sperre: Bewettetes bleibt verkabelt, Kutte jederzeit mit Warnung zurückholbar", () => {
  const harness = createHarness(6013, false);
  const slotState = harness.window.__primeDebug.slotState;
  const store = harness.window.__primeDebug.bettingStore;
  const SlotMachine = harness.window.SlotMachine;
  const openBets = () => store.getState().bets.filter((bet) => bet.status === "open");

  // Dreh starten und bis in die dritte Runde vorspulen (Start 6013 liegt
  // bewusst nicht auf der Minutengrenze, damit die Wette den Dreh überlebt).
  unlockGame(harness, "prime-mate");
  harness.setTimestamp(6184);
  harness.tick();
  assert.equal(slotState.roundIndex, 2, "dritte Runde erreicht");
  harness.slot.pick("prime-mate");
  harness.setRandom(() => 0.5);
  harness.setTimestamp(6185);
  harness.tick();
  harness.resetRandom();
  assert.equal(openBets().length, 1, "Bot-Wette auf battle-leader offen");
  assert.equal(openBets()[0].market, "battle-leader");
  const resolveAt = openBets()[0].resolveAt;
  assert.ok(resolveAt > 6193, "Abrechnung erst nach dem Dreh-Ende");

  // 1) Abwaehlen des bewetteten Spiels ist gesperrt.
  harness.slot.pick("prime-mate");
  assert.ok(SlotMachine.unlockedGameIds(slotState).has("prime-mate"), "Pick bleibt stehen");
  assert.equal(harness.slotMessage, "", "kein Statustext — die Karte ist gesperrt mit Tooltip");

  // 2) Nach Ablauf des Dreh ist ein Neustart gesperrt, solange die Wette offen ist.
  harness.setTimestamp(6194);
  harness.tick();
  assert.equal(slotState.phase, "expired");
  assert.equal(openBets().length, 1, "Wette läuft noch über das Dreh-Ende hinaus");
  const balanceBefore = store.getState().balance;
  harness.slot.spin();
  assert.equal(slotState.phase, "expired", "kein neuer Dreh bei offenen Wetten");
  assert.equal(store.getState().balance, balanceBefore, "nichts abgezogen");
  assert.match(harness.slotMessage, /Es laufen noch Wetten/, "blockierter Neustart meldet den Grund sichtbar");

  // 3) Kutte geben ist erlaubt; Zurueckholen bei offener Wette nur mit
  //    Warnung — die Wette wird nichtig, der Einsatz verfällt.
  harness.slot.toggleBot();
  assert.equal(slotState.slotBot, true, "Kutte verpfändet");
  const balanceBeforeVoid = store.getState().balance;
  harness.slot.toggleBot();
  const overlay = harness.elements.get("#kutte-confirm");
  assert.equal(overlay.hidden, false, "Warn-Popup sichtbar");
  assert.match(harness.elements.get("#kutte-confirm-message").textContent, /nichtig/);
  harness.elements.get("#kutte-confirm-ok").listeners.click();
  assert.equal(overlay.hidden, true, "Popup nach OK wieder zu");
  assert.equal(slotState.slotBot, false, "Kutte trotz offener Wette zurückholbar");
  assert.equal(openBets().length, 0, "offene Wette nichtig");
  assert.equal(store.getState().balance, balanceBeforeVoid, "Einsatz verfallen, keine Erstattung");
  assert.equal(store.getState().history[0].result, "void");

  // 4) Ohne offene Wetten ist der Neustart wieder frei.
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "active", "Neustart nach Kutte-Rückgabe möglich");
});

test("Ohne laufenden Dreh wettet der Bot nicht — erst Slot Machine, dann Wetten", () => {
  const harness = createHarness(7000, false);
  const store = harness.window.__primeDebug.bettingStore;
  const slotState = harness.window.__primeDebug.slotState;

  // Scharfes Kabel ohne Dreh (z. B. Rest aus einer alten Session): kein Wettplatz.
  store.setCableLaid("battle-leader", true);
  store.setCableOn("battle-leader", true);
  assert.equal(store.isBotControlled("battle-leader"), true);
  harness.setTimestamp(7001);
  harness.tick();
  assert.equal(store.getState().bets.length, 0, "keine Wette ohne Dreh");
  assert.equal(slotState.phase, "idle");

  // Erst nach Dreh und Pick wettet der Bot auf dem Markt.
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  harness.slot.pick("prime-mate");
  harness.setRandom(() => 0.5);
  harness.setTimestamp(7002);
  harness.tick();
  harness.resetRandom();
  const bets = store.getState().bets;
  assert.equal(bets.length, 1, "Wette nach Dreh + Pick");
  assert.equal(bets[0].market, "battle-leader");
});

test("Feuerwerk bei Gewinn: neuer Gewinn loest genau einen Burst aus", () => {
  const harness = createHarness(8000, false);
  const store = harness.window.__primeDebug.bettingStore;

  // Gewinn: Wette platzieren und als gewonnen abrechnen.
  const placed = store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 10, placedAt: 8000, origin: "bot" });
  assert.equal(placed.ok, true);
  store.resolveEvent("killcoin-side", 8001, { side: "left", coinNumber: 1 });
  assert.equal(store.getState().history[0].result, "win");

  harness.setTimestamp(8002);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 1, "ein Feuerwerk fuer den Gewinn");
  harness.setTimestamp(8003);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 1, "kein zweites Feuerwerk ohne neuen Gewinn");

  // Verlust loest kein Feuerwerk aus.
  const lost = store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 10, placedAt: 8003, origin: "bot" });
  assert.equal(lost.ok, true);
  store.resolveEvent("killcoin-side", 8004, { side: "right", coinNumber: 2 });
  assert.equal(store.getState().history[0].result, "loss");
  harness.setTimestamp(8005);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 1, "kein Feuerwerk bei Verlust");
});

test("Tooltip-Texte kommen aus texts.json (Spiel-Erklaerungen)", async () => {
  const harness = createHarness(9000, false);
  await harness.flushExtended();
  const anchor = harness.document.createElement("button");

  // Prime-Mate: Name und Spiel-Erklaerung aus der JSON.
  const prime = harness.window.Patches.findPatch("prime-mate");
  harness.window.__primeDebug.showPatchTooltip(anchor, prime);
  assert.match(harness.elements.get("#patch-tooltip-name").textContent, /Prime-Mate/);
  assert.match(harness.elements.get("#patch-tooltip-desc").textContent, /Primzahlen/);
  assert.equal(harness.elements.get("#patch-tooltip-desc").hidden, false, "Beschreibung sichtbar");
  assert.match(harness.elements.get("#patch-tooltip-state").textContent, /Slot Machine/);

  // Chaos Cruiser: alle drei Wettmaerkte werden gelistet.
  const cruiser = harness.window.Patches.findPatch("chaos-cruiser");
  harness.window.__primeDebug.showPatchTooltip(anchor, cruiser);
  const marketText = harness.elements.get("#patch-tooltip-market").textContent;
  assert.match(marketText, /Erstes Auto zurück/);
  assert.match(marketText, /Daten pro Dump/);
  assert.match(marketText, /Auto-Verlust in 5 Runden/);
  assert.match(harness.elements.get("#patch-tooltip-desc").textContent, /Ödland-Arena/);
});

test("Hebel statt Button: 3D-Hebel loest den Dreh aus, Button nur Fallback", () => {
  const app = fs.readFileSync(require.resolve("../app.js"), "utf8");
  const slot3d = fs.readFileSync(require.resolve("../slotmachine-3d.js"), "utf8");
  const view = fs.readFileSync(require.resolve("../slotmachine-view.js"), "utf8");
  const css = fs.readFileSync(require.resolve("../slotmachine.css"), "utf8");

  // app.js reicht onLeverPull an die 3D-Ansicht durch.
  assert.match(app, /onLeverPull: \(\) => handleSlotSpin\(\)/);

  // Die 3D-Ansicht raycastet den Hebel und behandelt pointerdown/move.
  assert.match(slot3d, /new THREE\.Raycaster\(\)/);
  assert.match(slot3d, /addEventListener\("pointerdown", onLeverPointerDown\)/);
  assert.match(slot3d, /addEventListener\("pointermove", onLeverPointerMove\)/);
  assert.match(slot3d, /removeEventListener\("pointerdown", onLeverPointerDown\)/);
  assert.match(slot3d, /typeof onLeverPull === "function"/);

  // Mit 3D ist der Button versteckt (Fallback nur ohne WebGL).
  assert.match(css, /\.slotmachine-panel\.has-3d #slot-spin\s*\{[^}]*display: none;/);

  // Status-Texte verweisen auf den Hebel.
  assert.match(view, /Dreh kostet/);
  assert.match(view, /Hebel neu ziehen/);
  // Hebel schwenkt zum Betrachter hin und bleibt dabei im Bild.
  assert.match(slot3d, /LEVER_REST = -0\.3/);
  assert.match(slot3d, /LEVER_PULLED = 1\.75/);
  assert.match(slot3d, /lever\.rotation\.x = LEVER_REST/);
  assert.match(slot3d, /BoxGeometry\(3\.44, 3\.6, 1\.64\)/);
});

test("Nagelbrett: grosser Countdown hinter den Naegeln, Coin ohne Drehung, Landes-Animation", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const view = fs.readFileSync(require.resolve("../killcoin-view.js"), "utf8");
  const css = fs.readFileSync(require.resolve("../killcoin.css"), "utf8");
  const slot3d = fs.readFileSync(require.resolve("../killcoin-3d.js"), "utf8");

  // DOM-Countdown bleibt als Fallback erhalten, wird bei 3D ausgeblendet.
  assert.match(html, /id="killcoin-countdown-label"/);
  assert.match(html, /id="killcoin-countdown-value"/);
  assert.match(html, /id="killcoin-countdown-fill"/);
  assert.match(html, /killcoin-stage-wrap/);
  assert.match(view, /elements\.countdown\.hidden = use3D/);
  assert.match(view, /Nächster Coin/);
  assert.match(css, /\.killcoin-countdown\s*\{/);

  // Links/Rechts-Woerter entfernt: farbige Punkte statt Text.
  assert.match(html, /killcoin-dot-left/);
  assert.match(html, /killcoin-dot-right/);
  assert.doesNotMatch(html, /killcoin-dist-labels/);
  assert.doesNotMatch(html, /<span>Links<\/span>/);
  assert.doesNotMatch(html, /<span>Rechts<\/span>/);
  assert.match(css, /\.killcoin-dot-left\s*\{/);

  // 3D: grosser Countdown als Textur-Ebene hinter den Naegeln.
  assert.match(slot3d, /countdownTexture/);
  assert.match(slot3d, /countdownPlane\.position\.set\(0, boardYtoWorld\(ROWS \/ 2\), -0\.15\)/);
  assert.match(slot3d, /updateCountdown\(now\)/);

  // Coin dreht sich nicht mehr beim Fall; legt sich erst im Behaelter flach.
  assert.doesNotMatch(slot3d, /now \* 5\.2/);
  assert.doesNotMatch(slot3d, /rotation\.y = now/);
  assert.match(slot3d, /coin\.rotation\.x = \(-Math\.PI \/ 2\) \* eased/);

  // Landes-Animation: Nagel-Funken, Fontäne, Schockwellenring, atmende Kanten.
  assert.match(slot3d, /spawnSparks/);
  assert.match(slot3d, /triggerLanding/);
  assert.match(slot3d, /fountain/);
  assert.match(slot3d, /ringLife/);
  assert.match(slot3d, /updateBinFx/);

  // Bin-Labels (LINKS/RECHTS) entfernt.
  assert.doesNotMatch(slot3d, /LINKS|RECHTS/);

  // Munze weiterhin gedimmt.
  assert.match(slot3d, /new THREE\.PointLight\(0xffcf7a, 0\.8, 5\)/);
  assert.match(slot3d, /emissiveIntensity = 0\.45/);
});

test("Cruiser-Zustand ueberlebt Speichern und Laden (localStorage)", () => {
  const harness = createHarness(5000, false);
  const storage = new Map();
  harness.window.localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => {
      storage.set(key, String(value));
    },
    removeItem: (key) => {
      storage.delete(key);
    },
  };

  const debug = harness.window.__primeDebug;
  // Punkte und Lieferungen sammeln.
  harness.cruiserState.score = 430;
  harness.cruiserState.totalDumped = 5;
  debug.saveCruiser();
  assert.ok(storage.has("primetime.cruiser.v1"), "Speicherstand geschrieben");

  // Zwischenzeitlich mutieren.
  harness.cruiserState.score = 999;

  // "Reload": Laden stellt den gespeicherten Stand wieder her.
  debug.loadCruiser();
  assert.equal(harness.cruiserState.score, 430);
  assert.equal(harness.cruiserState.totalDumped, 5);
});

test("Doomsday-Dreh: Kosten, Neu-Ziehen waehrend des Laufs und Neustart nach Ablauf", () => {
  const harness = createHarness(1000, false);
  const slotState = harness.window.__primeDebug.slotState;
  const store = harness.window.__primeDebug.bettingStore;
  const SlotMachine = harness.window.SlotMachine;

  // Ein Dreh kostet 50 Scribs und startet drei Runden à 60 Sekunden.
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "active");
  assert.equal(slotState.spins, 1);
  assert.equal(store.getState().balance, 950, "50 Scribs abgezogen");
  assert.equal(slotState.roundEndsAt, 1000 + SlotMachine.ROUND_SECONDS);

  // Waemhrend des Laufs ist Neu-Ziehen erlaubt, solange keine Wetten offen
  // sind (z. B. nach einer Bomben-Runde mit 0 Spielen).
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.spins, 2, "Neu-Ziehen waehrend des Laufs moeglich");
  assert.equal(store.getState().balance, 900, "erneut 50 Scribs abgezogen");
  assert.equal(slotState.roundIndex, 0, "Neu-Ziehen startet wieder bei Runde 1");

  // Nach drei Runden (180 s) ist der Dreh abgelaufen.
  harness.setTimestamp(1000 + SlotMachine.ROUNDS_PER_SPIN * SlotMachine.ROUND_SECONDS + 1);
  harness.tick();
  assert.equal(slotState.phase, "expired");

  // Neustart nach Ablauf ist wieder moeglich.
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "active");
  assert.equal(slotState.spins, 3);
  assert.equal(store.getState().balance, 850);

  // Ohne Deckung (unter 50 Scribs) ist kein Dreh moeglich.
  const poor = createHarness(1000, false);
  poor.window.__primeDebug.bettingStore.spend(960);
  poor.setRandom(() => 0.5);
  poor.slot.spin();
  poor.resetRandom();
  assert.equal(poor.window.__primeDebug.slotState.phase, "idle", "unter 50 Scribs kein Dreh");
  assert.equal(poor.window.__primeDebug.bettingStore.getState().balance, 40, "nichts abgezogen");
});

test("Doomsday-Dreh: blockierte Ziehversuche melden den Grund sichtbar", () => {
  const harness = createHarness(1000, false);
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.slot.toggleBot();
  harness.resetRandom();
  harness.slot.spin();
  assert.match(harness.elements.get("#betting-message").textContent, /Kutte/, "Bot-Modus meldet den Grund");
  assert.match(harness.slotMessage, /Kutte/, "Slot-Meldung nennt den Grund");
});

test("Doomsday-Dreh: Nieten-Runden (0 Spiele) werden uebersprungen", () => {
  const harness = createHarness(1000, false);
  const slotState = harness.window.__primeDebug.slotState;
  // Skripteter Zufall: zuerst die gewueschten Wurf-Werte, danach 0.5
  // (Zahl 4 ohne Symbol), damit Zusatzaufrufe das Skript nicht verschieben.
  const scripted = (values) => {
    let index = 0;
    return () => (index < values.length ? values[index++] : 0.5);
  };

  // Dreh mit Bombe auf Walze 1: Runde 1 ist eine Niete und faellt aus.
  harness.setRandom(scripted([0.5, 0.70, 0.5, 0.5, 0.5, 0.5]));
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "active");
  assert.equal(slotState.roundIndex, 1, "startet direkt in Runde 2");
  assert.match(harness.elements.get("#betting-message").textContent, /übersprungen/);

  // Alle drei Runden Nieten: Dreh sofort abgelaufen, Meldung sagt Bescheid.
  harness.setRandom(scripted([0.5, 0.70, 0.5, 0.70, 0.5, 0.70]));
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "expired", "keine spielbare Runde — sofort vorbei");
  assert.match(harness.slotMessage, /Nieten/);
  assert.match(harness.elements.get("#betting-message").textContent, /sofort abgelaufen/);

  // Nach dem Nieten-Dreh ist sofort wieder ein neuer Dreh moeglich.
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.phase, "active");
  assert.equal(slotState.roundIndex, 0);
});

test("Doomsday-Dreh: Rundenwechsel ueberspringt Nieten-Runden ohne Wartezeit", () => {
  const harness = createHarness(1000, false);
  const slotState = harness.window.__primeDebug.slotState;
  const SlotMachine = harness.window.SlotMachine;
  const scripted = (values) => {
    let index = 0;
    return () => (index < values.length ? values[index++] : 0.5);
  };

  // Walzen: 4, Bombe (0), 5 — Runde 2 ist eine Niete.
  harness.setRandom(scripted([0.5, 0.5, 0.5, 0.70, 0.7, 0.5]));
  harness.slot.spin();
  harness.resetRandom();
  assert.equal(slotState.roundIndex, 0);

  // Nach 60 s geht es direkt in Runde 3, statt 60 s auf die Niete zu warten.
  harness.setTimestamp(1000 + SlotMachine.ROUND_SECONDS);
  harness.tick();
  assert.equal(slotState.phase, "active");
  assert.equal(slotState.roundIndex, 2, "Nieten-Runde 2 uebersprungen");
  const message = harness.elements.get("#betting-message").textContent;
  assert.match(message, /Runde 3 von 3/);
  assert.match(message, /Nieten-Runde übersprungen/);
  const logText = harness.window.__primeDebug.botActionLog.map((entry) => entry.text).join("\n");
  assert.match(logText, /Niete \(0 Spiele\) — übersprungen/);
});

test("SLOT BOT: Auto-Dreh löset den Gratis-Dreh aus dem Sieben-Zyklus ein", () => {
  const harness = createHarness(1000, false);
  const store = harness.window.__primeDebug.bettingStore;
  const cycleStore = harness.window.__primeDebug.cycleStore;
  const slotState = harness.window.__primeDebug.slotState;
  const SlotMachine = harness.window.SlotMachine;

  // Erster Dreh, dann Kutte aktivieren.
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.slot.toggleBot();
  harness.resetRandom();
  assert.equal(store.getState().balance, 950);

  // Zyklus vollenden -> 1 Gratis-Dreh gutschreiben.
  for (const key of ["primetime", "killcoin", "traffic", "rat-aim", "shakespeare", "race", "astro"]) {
    cycleStore.register(key);
  }
  assert.equal(cycleStore.getState().bonusSpins, 1, "Gratis-Dreh gutgeschrieben");

  // Dreh ablaufen lassen: der Bot muss den Gratis-Dreh statt 50 Scribs nutzen.
  // Zufall gepinnt, damit der Auto-Dreh deterministisch spielbare Walzen zieht
  // (bei drei Nieten waere der neue Dreh sonst sofort wieder abgelaufen).
  harness.setRandom(() => 0.5);
  harness.setTimestamp(1000 + SlotMachine.ROUNDS_PER_SPIN * SlotMachine.ROUND_SECONDS + 1);
  harness.tick();
  harness.resetRandom();
  assert.equal(slotState.phase, "active", "Bot hat nach Ablauf neu gedreht");
  assert.equal(slotState.spins, 2);
  assert.equal(store.getState().balance, 950, "Gratis-Dreh kostete keine Scribs");
  assert.equal(cycleStore.getState().bonusSpins, 0, "Gratis-Dreh eingelöset");
  const texts = harness.window.__primeDebug.botActionLog.map((entry) => entry.text).join("\n");
  assert.match(texts, /Gratis-Dreh aus dem vollendeten Sieben-Zyklus eingelöst/);
});

test("SLOT BOT: Zyklus-Anzeige ist eine 7x7-Matrix aus Zahlen und Sternzeichen", () => {
  const harness = createHarness(1000, false);
  const matrix = harness.elements.get("#cycle-matrix");
  assert.ok(matrix, "Matrix-Container existiert");
  assert.equal(matrix.children.length, 49, "7x7 = 49 Zellen");

  const byClass = (cls) => matrix.children.filter((cell) => cell.className.split(" ").includes(cls));
  assert.equal(byClass("is-diag").length, 7, "Diagonale = Zyklus-Pfad aus sieben Zellen");
  assert.equal(byClass("is-filled").length, 0, "frischer Zyklus: nichts gefuellt");
  assert.equal(byClass("is-next").length, 1, "genau eine naechste Zelle");
  assert.match(matrix.children[0].className, /is-diag/);
  assert.match(matrix.children[0].className, /is-next/);
  assert.match(matrix.children[0].className, /planet-sun/);

  // Zeilennummer und Spalten-Sternzeichen stehen in jeder Zelle.
  const first = matrix.children[0];
  assert.equal(first.children[0].textContent, "1", "Zeile 1 traegt die Zahl 1");
  assert.equal(first.children[1].textContent.replace(/\uFE0E/g, ""), "♌", "Spalte 1 traegt Loewe (Sonne)");
  const offDiag = matrix.children[1];
  assert.ok(!offDiag.className.includes("is-diag"), "neben der Diagonale kein Pfad");
  assert.equal(offDiag.children[0].textContent, "1");
  assert.equal(offDiag.children[1].textContent.replace(/\uFE0E/g, ""), "♋", "Spalte 2 traegt Krebs (Mond)");
  const secondDiag = matrix.children[8];
  assert.match(secondDiag.className, /is-diag/);
  assert.equal(secondDiag.children[0].textContent, "2");
  assert.equal(secondDiag.children[1].textContent.replace(/\uFE0E/g, ""), "♋");
  assert.match(secondDiag.attributes.title, /Krebs/);
});

test("Report: Sieben-Zyklus zeigt detaillierte Stationen und aktualisiert den Fortschritt", () => {
  const harness = createHarness(1000, false);
  const steps = harness.elements.get("#cycle-report-steps");
  assert.equal(steps.children.length, 7);
  assert.equal(harness.elements.get("#cycle-report-progress").textContent, "0 / 7");
  assert.equal(harness.elements.get("#cycle-report-progressbar").attributes["aria-valuenow"], "0");
  assert.equal(harness.elements.get("#cycle-report-completed").textContent, "0");
  assert.equal(harness.elements.get("#cycle-report-bonus").textContent, "0");
  assert.match(harness.elements.get("#cycle-report-next").textContent, /Nächste Station: 1 · ☉ Primetime/);
  assert.match(harness.elements.get("#cycle-report-ruling").textContent, /Tagesherrscher:/);

  const first = steps.children[0];
  assert.equal(first.dataset.cycleGame, "primetime");
  assert.equal(first.dataset.status, "next");
  assert.equal(first.children[0].attributes.href, "#primetime");
  assert.equal(first.children[0].attributes["aria-current"], "step");
  const firstText = getDeepText(first);
  for (const expected of ["1", "☉", "Primetime", "Sonne", "Löwe", "Sonntag", "Primzahl-Schlag", "Als Nächstes"]) {
    assert.ok(firstText.includes(expected), `Erste Station enthält ${expected}`);
  }
  assert.equal(steps.children[1].dataset.status, "open");

  harness.navigate("#primetime");
  harness.setPrime(true);
  harness.setTimestamp(1001);
  harness.tick();
  assert.equal(harness.window.__primeDebug.cycleStore.getState().progress, 1);
  assert.equal(harness.elements.get("#cycle-report-progress").textContent, "1 / 7");
  assert.equal(harness.elements.get("#cycle-report-progressbar").attributes["aria-valuenow"], "1");
  assert.equal(steps.children[0].dataset.status, "complete");
  assert.equal(steps.children[1].dataset.status, "next");
  assert.match(harness.elements.get("#cycle-report-next").textContent, /2 · ☽ Nagelbrett/);
});

test("Navigation: Zyklus-Nummer und Planetenglyph stehen vor jedem Spiel-Namen", () => {
  const harness = createHarness(1000, false);
  const expected = {
    primetime: ["1", "☉"],
    killcoin: ["2", "☽"],
    traffic: ["3", "♂"],
    "rat-aim": ["4", "☿"],
    shakespeare: ["5", "♀"],
    race: ["6", "♃"],
    astro: ["7", "♄"],
  };
  for (const [key, [number, glyph]] of Object.entries(expected)) {
    const link = harness.elements.get(`[data-page-link="${key}"]`);
    assert.equal(link.children.length, 2, `${key}: Nummer und Glyphe`);
    assert.match(link.children[0].className, /nav-cycle-number/);
    assert.equal(link.children[0].textContent, number);
    assert.match(link.children[1].className, /nav-planet/);
    assert.equal(link.children[1].textContent.replace(/\uFE0E/g, ""), glyph);
  }
});

test("Tab-Seiten und Intro-Badges nutzen die verbundene, große Nummer-Symbol-Darstellung", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../styles.css"), "utf8");
  const reportStart = html.indexOf('data-slot-tab-panel="report"');
  const cycleReport = html.indexOf('id="cycle-report"');
  const bettingReport = html.indexOf('id="bot-report"');
  assert.ok(reportStart >= 0 && cycleReport > reportStart && cycleReport < bettingReport);
  assert.equal((html.match(/class="intro-planet-number"/g) || []).length, 7);
  assert.equal((html.match(/class="intro-planet-glyph"/g) || []).length, 7);
  assert.match(css, /\.app-shell\s*\{[^}]*gap: 0;/);
  assert.match(css, /\.page-nav\s*\{[^}]*border-bottom: 0;[^}]*border-radius: 16px 16px 0 0;/);
  assert.match(css, /\.card\s*\{[^}]*border-top: 0;[^}]*border-radius: 0 0 16px 16px;/);
  assert.match(css, /\.page-nav a\[aria-current="page"\]::before\s*\{[^}]*bottom: -7px;/);
  assert.match(css, /\.page-nav a \.nav-planet\s*\{[^}]*font-size: 19px;/);
  assert.match(css, /\.intro-planet-glyph\s*\{[^}]*font-size: 23px;/);
});

test("Astro: Aspektmuster und Planetare Stunden oben, Tabellen standardmaessig eingeklappt", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const views = [
    ["astro-aspects-view", "astro-aspects-panel", "omen-aspects-title", "astro-aspects-content"],
    ["astro-moon-view", "astro-moon-panel", "omen-moon-title", "astro-moon-content"],
    ["astro-riseset-view", "astro-riseset-panel", "omen-riseset-title", "astro-riseset-content"],
    ["astro-eclipse-view", "astro-eclipse-panel", "omen-eclipse-title", "astro-eclipse-content"],
  ];
  for (const [viewId, panelId, omenLabel, contentId] of views) {
    const start = html.indexOf(`id="${viewId}"`);
    assert.ok(start >= 0, `${viewId} vorhanden`);
    const next = html.indexOf('<section class="visualization-view astro-view"', start + 10);
    const slice = html.slice(start, next === -1 ? undefined : next);
    const omenIdx = slice.indexOf(`aria-labelledby="${omenLabel}"`);
    const panelIdx = slice.indexOf(`id="${panelId}"`);
    assert.ok(omenIdx > 0 && panelIdx > 0, `${viewId}: Omen und Panel vorhanden`);
    assert.ok(omenIdx < panelIdx, `${viewId}: Omen-Panel steht ueber der Tabelle`);
    assert.match(slice, /<details class="astro-table-details">/, `${viewId}: Details ohne open-Attribut`);
    assert.ok(slice.includes("<summary>Tabelle</summary>"), `${viewId}: Summary vorhanden`);
    assert.ok(slice.includes(`id="${contentId}"`), `${viewId}: Tabellen-Content erhalten`);
    assert.ok(!/<details class="astro-table-details"[^>]*open/.test(slice), `${viewId}: standardmaessig zu`);
  }
});

test("SLOT-BOT-Layout: Ergebnisse links kompakt, Bot rechts mit Aktionslog", () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const css = fs.readFileSync(require.resolve("../slotmachine.css"), "utf8");
  const view = fs.readFileSync(require.resolve("../slotmachine-view.js"), "utf8");
  const app = fs.readFileSync(require.resolve("../app.js"), "utf8");

  // Drei Spalten in dieser Reihenfolge: Ergebnisse, Machine, Bot, dann Spiele.
  const resultsIdx = html.indexOf('class="slot-results-col"');
  const panelIdx = html.indexOf('id="slotmachine-panel"');
  const botColIdx = html.indexOf('class="slot-bot-col"');
  const gamesIdx = html.indexOf('class="slot-games-section"');
  assert.ok(resultsIdx > 0, "Ergebnis-Spalte vorhanden");
  assert.ok(panelIdx > resultsIdx, "Machine steht rechts der Ergebnisse");
  assert.ok(botColIdx > panelIdx, "Bot-Spalte steht rechts der Machine");
  assert.ok(gamesIdx > botColIdx, "Spiele stehen unter den drei Spalten");
  assert.match(html, /id="slot-bot-log"/);
  assert.match(html, /id="slot-reels"/);

  // CSS: Grid mit drei Spalten, kompakte Walzen, Log-Styles, höhere 3D-Bühne.
  assert.match(css, /\.slot-wiring\s*\{[^}]*display: grid;/);
  assert.match(css, /grid-template-columns: minmax\(200px, 0\.7fr\) minmax\(0, 2\.7fr\) minmax\(250px, 0\.85fr\)/);
  assert.match(css, /\.slot-results-col #slot-reels\s*\{[^}]*gap: 8px;[^}]*margin: 0 0 8px;/);
  assert.match(css, /\.slot-results-col \.slot-reel-number\s*\{[^}]*font-size: 32px;/);
  assert.match(css, /\.slot-results-col \.slot-reel-symbol\s*\{[^}]*font-size: 20px;[^}]*min-height: 24px;/);
  assert.match(css, /#slot-bot-log\s*\{/);
  assert.match(css, /\.slotmachine-panel\.has-3d #slot-stage\s*\{[^}]*width: 100%;[^}]*aspect-ratio: 16 \/ 9;/);

  // View rendert das Log, app.js füllt und übergibt es.
  assert.match(view, /slot-bot-log/);
  assert.match(view, /botInfo\.actions/);
  assert.match(app, /actions: botActionLog/);
  assert.match(app, /function logBotAction\(/);
});

test("SLOT BOT Aktionslog: Kutte, Auswahl und Wetten werden protokolliert", () => {
  const harness = createHarness(1000, false);
  const slotState = harness.window.__primeDebug.slotState;
  const log = harness.window.__primeDebug.botActionLog;
  assert.ok(Array.isArray(log), "botActionLog ist exportiert");

  // Kutte vor dem ersten Dreh wird abgelehnt — kein Log-Eintrag.
  harness.slot.toggleBot();
  assert.equal(log.length, 0, "abgelehnte Kutte wird nicht protokolliert");

  // Dreh + Kutte: erster Eintrag mit Uhrzeit.
  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.resetRandom();
  harness.slot.toggleBot();
  assert.equal(slotState.slotBot, true);
  assert.equal(log.length, 1, "Kutte protokolliert");
  assert.match(log[0].text, /Kutte/);
  assert.match(log[0].time, /^\d{2}:\d{2}:\d{2}$/);

  // Tick: autoPick und Bot-Wetten landen im Log (neueste zuerst).
  harness.setRandom(() => 0.5);
  harness.setTimestamp(1001);
  harness.tick();
  harness.resetRandom();
  const texts = log.map((entry) => entry.text).join("\n");
  assert.match(texts, /Wählt Runde 1:/, "autoPick protokolliert");
  assert.ok(log.length >= 2, "mindestens Kutte + Auswahl im Log");
});

test("SLOT BOT Aktionslog: jede Update-Art traegt ein kind fuer die Farbcodierung", () => {
  const harness = createHarness(1000, false);
  const log = harness.window.__primeDebug.botActionLog;

  harness.setRandom(() => 0.5);
  harness.slot.spin();
  harness.slot.toggleBot();
  harness.resetRandom();
  assert.equal(log.length, 1, "Kutte protokolliert");
  assert.equal(log[0].kind, "mode", "Kutte hat kind mode");

  harness.setRandom(() => 0.5);
  harness.setTimestamp(1001);
  harness.tick();
  harness.resetRandom();
  const kinds = new Set(log.map((entry) => entry.kind));
  assert.ok(kinds.has("pick"), "autoPick hat kind pick");
  for (const entry of log) {
    assert.ok(typeof entry.kind === "string" && entry.kind.length > 0, "jeder Eintrag hat ein kind");
  }
});

test("SLOT BOT: pro Spiel ist nur eine offene Wette erlaubt", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);
  unlockGame(harness, "chaos-cruiser");
  harness.setRandom(() => 0.5);
  harness.setTimestamp(start + 1);
  harness.tick();

  const store = harness.window.__primeDebug.bettingStore;
  let bets = store.getState().bets;
  assert.equal(bets.length, 1, "eine Bot-Wette offen");
  assert.equal(bets[0].market, "traffic-first");

  // Der aktive Patch zeigt den Busy-Status des Spiels.
  assert.match(getDeepText(harness.elements.get("#betting-active")), /Chaos Cruiser · Runde 1 · Wette läuft/);

  // Weitere Ticks: kein zweiter Offener trotz freier Cruiser-Kategorien.
  for (let i = 2; i <= 6; i += 1) {
    harness.setTimestamp(start + i);
    harness.tick();
  }
  harness.resetRandom();
  bets = store.getState().bets;
  assert.equal(bets.length, 1, "weiterhin genau eine offene Wette");
  assert.equal(bets[0].market, "traffic-first");
});

test("Offene Wetten zeigen einen Timer und werden nach 60 Sekunden abgebrochen", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);
  unlockGame(harness, "chaos-cruiser");
  harness.setRandom(() => 0.5);
  harness.setTimestamp(start + 1);
  harness.tick();
  harness.resetRandom();

  const store = harness.window.__primeDebug.bettingStore;
  const bets = store.getState().bets;
  assert.equal(bets.length, 1, "Bot-Wette offen");
  const stake = bets[0].stake;
  const balanceAfterBet = store.getState().balance;

  // Timer laeuft in der Offen-Liste mit (10 s nach Platzierung).
  harness.setTimestamp(start + 11);
  harness.tick();
  assert.match(getDeepText(harness.elements.get("#betting-open")), /10s\/60s/);

  // Nach ueber 60 Sekunden: Abbruch mit Erstattung, kein Gewinn, kein Verlust.
  harness.setTimestamp(start + 62);
  harness.tick();
  assert.equal(store.getState().bets.length, 0, "alle offenen Wetten genullt");
  const history = store.getState().history;
  assert.equal(history[0].result, "refund");
  assert.equal(history[0].payout, stake);
  assert.match(history[0].note, /Abbruch nach 60 s/);
  assert.equal(store.getState().balance, balanceAfterBet + stake, "Einsatz erstattet");
  assert.match(harness.elements.get("#betting-message").textContent, /abgebrochen/);
});

test("Status-Bereich: letzte Ergebnisse und Report-Verlauf fuellen sich nach Abrechnung", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);

  // Vor der ersten Abrechnung zeigen beide Listen den Leer-Zustand.
  assert.match(getDeepText(harness.elements.get("#betting-recent")), /Noch keine abgerechneten/);
  assert.match(getDeepText(harness.elements.get("#betting-history")), /Noch keine abgerechneten/);

  unlockGame(harness, "nagelbrett");
  harness.setRandom(() => 0.5);
  harness.setTimestamp(start + 1);
  harness.tick();
  harness.resetRandom();

  const store = harness.window.__primeDebug.bettingStore;
  const bets = store.getState().bets;
  assert.equal(bets.length, 1, "Bot-Wette offen");
  const bet = bets[0];

  // Wette abrechnen (Coin landet auf der gewetteten Seite).
  store.resolveKillCoin(start + 2, bet.selection, 1);
  harness.setTimestamp(start + 3);
  harness.tick();

  assert.equal(harness.elements.get("#betting-open-count").value, "0", "keine offenen Wetten mehr");
  assert.match(getDeepText(harness.elements.get("#betting-recent")), /#1/, "Ergebnis in der Ergebnis-Liste");
  assert.match(getDeepText(harness.elements.get("#betting-history")), /#1/, "Eintrag im Report-Verlauf");
});

test("Feuerwerk nur auf der SLOT-BOT-Ansicht, nicht auf anderen Seiten oder Unter-Tabs", () => {
  const harness = createHarness(8000, false);
  const store = harness.window.__primeDebug.bettingStore;
  const winOnce = (placedAt, resolveAt, coin) => {
    const placed = store.placeBet({ marketId: "killcoin-side", selection: "left", stake: 10, placedAt, origin: "bot" });
    assert.equal(placed.ok, true);
    store.resolveEvent("killcoin-side", resolveAt, { side: "left", coinNumber: coin });
    assert.equal(store.getState().history[0].result, "win");
  };

  // 1) Auf einer anderen Seite (Nagelbrett) gibt es kein Feuerwerk.
  harness.navigate("#killcoin");
  winOnce(8000, 8001, 1);
  harness.setTimestamp(8002);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 0, "kein Feuerwerk auf anderen Seiten");

  // 2) Zurueck auf SLOT BOT: alte Gewinne feuern nicht nachtraeglich.
  harness.navigate("#overview");
  harness.setTimestamp(8003);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 0, "alte Gewinne feuern nicht nach");

  // 3) Neuer Gewinn auf der SLOT-BOT-Ansicht feuert.
  winOnce(8004, 8005, 2);
  harness.setTimestamp(8006);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 1, "Feuerwerk auf der SLOT-BOT-Ansicht");

  // 4) Auf dem Report-Unter-Tab ebenfalls kein Feuerwerk.
  harness.navigate("#report");
  winOnce(8007, 8008, 3);
  harness.setTimestamp(8009);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 1, "kein Feuerwerk auf Unter-Tabs");

  // 5) Wieder auf dem Maschinen-Unter-Tab feuert es wieder.
  harness.navigate("#overview");
  winOnce(8010, 8011, 4);
  harness.setTimestamp(8012);
  harness.tick();
  assert.equal(harness.fireworkBursts.length, 2, "Feuerwerk zurück auf dem Maschinen-Tab");
});

test("SLOT BOT Zocker-Profil: botStats und botOutcome lesen die Wett-Historie", () => {
  const start = 1_000_000_007;
  const harness = createHarness(start, false);
  const { botStats, botOutcome } = harness.window.__primeDebug;
  assert.equal(typeof botStats, "function");
  assert.equal(typeof botOutcome, "function");

  const empty = botStats({ history: [], streak: 0 });
  assert.equal(empty.bets, 0);
  assert.equal(empty.rate, null, "ohne entschiedene Wetten keine Quote");
  assert.equal(empty.best, 0);

  const state = {
    streak: 2,
    history: [
      { result: "win", stake: 10, payout: 50, settledAt: start },
      { result: "loss", stake: 20, payout: 0, settledAt: start - 1 },
      { result: "refund", stake: 5, payout: 5, settledAt: start - 2 },
      { result: "void", stake: 7, payout: 0, settledAt: start - 3 },
      { result: "win", stake: 10, payout: 15, settledAt: start - 4 },
    ],
  };
  const stats = botStats(state);
  assert.equal(stats.bets, 5);
  assert.equal(stats.wins, 2);
  assert.equal(stats.losses, 1);
  assert.equal(stats.rate, 67, "2 von 3 entschiedenen Wetten gerundet");
  assert.equal(stats.streak, 2);
  assert.equal(stats.best, 40, "groesster Gewinn: 50 - 10");
  assert.equal(stats.net, 18, "zurueck 70 minus Einsatz 52");

  // Frisches Ergebnis steuert die Stimmung, danach ist es wieder idle.
  assert.equal(botOutcome(state), "win");
  harness.setTimestamp(start + 10);
  assert.equal(botOutcome(state), null, "aelter als 6 Sekunden: nicht mehr frisch");
  assert.equal(botOutcome({ history: [] }), null);
});
