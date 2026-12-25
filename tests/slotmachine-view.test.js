const test = require("node:test");
const assert = require("node:assert/strict");

const SlotMachine = require("../slotmachine.js");
const SlotMachineView = require("../slotmachine-view.js");

// Minimaler Fake-DOM fuer die ECHTE Slot-View (app.test.js nutzt einen View-Fake
// und prueft die DOM-Darstellung der Walzen daher nicht).
function createElement(tag = "div") {
  const node = {
    tagName: String(tag).toUpperCase(),
    className: "",
    textContent: "",
    title: "",
    hidden: false,
    disabled: false,
    dataset: {},
    children: [],
    listeners: {},
    style: {},
    firstChild: null,
    setAttribute(name, value) { node.dataset[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(node.dataset, name) ? node.dataset[name] : null; },
    append(...kids) { for (const kid of kids) { node.children.push(kid); } },
    appendChild(kid) { node.children.push(kid); return kid; },
    removeChild(kid) { node.children = node.children.filter((child) => child !== kid); },
    replaceChildren(...kids) { node.children = [...kids]; },
    addEventListener(type, fn) { (node.listeners[type] = node.listeners[type] || []).push(fn); },
    querySelector() { return null; },
    closest() { return null; },
  };
  return node;
}

function createDocument() {
  const elements = new Map();
  return {
    elements,
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, createElement());
      }
      return elements.get(selector);
    },
    createElement(tag) { return createElement(tag); },
  };
}

function deepText(node) {
  return [node.textContent, ...node.children.map((child) => deepText(child))].join(" ");
}

function sequenceRandom(values) {
  let index = 0;
  return () => {
    const value = values[index % values.length];
    index += 1;
    return value;
  };
}

test("Ergebnis-Spalte: Runde, wirksame Anzahl und Symbol-Erklaerung pro Walze", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });

  const state = SlotMachine.createState();
  // Walze 1 = 4 ohne Symbol, Walze 2 = 4 + Bombe, Walze 3 = 4 + Strahlung:
  // gleicher Roh-Wurf auf allen Walzen, unterschiedliche Wirkung.
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.70, 0.5, 0.80]));
  const snapshot = SlotMachine.getSnapshot(state, 1000);

  view.render(snapshot, [], { owned: false, active: false, balance: 1000, actions: [] });

  const boxes = document.elements.get("#slot-reels").children;
  assert.equal(boxes.length, 3, "drei Walzen-Boxen");
  const texts = boxes.map((box) => deepText(box));
  assert.match(texts[0], /Runde 1/);
  assert.match(texts[1], /Runde 2/);
  assert.match(texts[2], /Runde 3/);
  // Kinder-Reihenfolge: [round, number, symbol, count, effect]
  assert.equal(boxes[0].children[1].textContent, "4", "ohne Symbol: Wurf = wirksam");
  assert.equal(boxes[1].children[1].textContent, "0", "Bombe macht aus 4 eine 0");
  assert.equal(boxes[2].children[1].textContent, "2", "Strahlung halbiert 4 zu 2");
  assert.match(texts[0], /Spiele wählbar/);
  assert.match(texts[1], /Bombe: aus 4 wird 0/);
  assert.match(texts[2], /Strahlung: 4 halbiert = 2/);
});

test("Nieten-Runden (0 Spiele) sind als uebersprungen markiert", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });

  const state = SlotMachine.createState();
  // Walze 1 = 4 ohne Symbol, Walze 2 = 4 + Bombe (0), Walze 3 = 4 + Strahlung (2)
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.70, 0.5, 0.80]));
  const snapshot = SlotMachine.getSnapshot(state, 1000);
  view.render(snapshot, [], { owned: false, active: false, balance: 1000, actions: [] });

  const boxes = document.elements.get("#slot-reels").children;
  assert.equal(boxes[0].dataset.skipped, "false");
  assert.equal(boxes[1].dataset.skipped, "true", "Bomben-Runde ist eine Niete");
  assert.match(deepText(boxes[1]), /Runde entfällt/);
  assert.equal(boxes[2].dataset.skipped, "false");
});

test("Ohne Dreh zeigt die Ergebnis-Spalte Fragezeichen mit Runden-Label", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });

  const state = SlotMachine.createState();
  const snapshot = SlotMachine.getSnapshot(state, 1000);
  view.render(snapshot, [], { owned: false, active: false, balance: 1000, actions: [] });

  const boxes = document.elements.get("#slot-reels").children;
  assert.equal(boxes.length, 3);
  boxes.forEach((box, index) => {
    assert.equal(box.children[1].textContent, "?", `Walze ${index + 1} ohne Dreh`);
    assert.match(deepText(box), new RegExp(`Runde ${index + 1}`));
  });
});

test("Runden-Badge im Kopf der Ergebnis-Spalte folgt der aktuellen Runde", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });
  const state = SlotMachine.createState();

  // Idle: bereit fuer Runde 1/3, erste Walze als aktuelle markiert.
  const idle = SlotMachine.getSnapshot(state, 1000);
  view.render(idle, [], { owned: false, active: false, balance: 1000, actions: [] });
  const badge = document.elements.get("#slot-round-now");
  assert.match(badge.textContent, /Runde 1\/3/);
  assert.match(badge.textContent, /bereit/);
  let boxes = document.elements.get("#slot-reels").children;
  assert.equal(boxes[0].dataset.current, "true", "Idle: Runde 1 ist die aktuelle");
  assert.equal(boxes[1].dataset.current, "false");

  // Aktiver Dreh: Badge meldet "laeuft".
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  const active = SlotMachine.getSnapshot(state, 1001);
  view.render(active, [], { owned: false, active: false, balance: 950, actions: [] });
  assert.match(badge.textContent, /Runde 1\/3/);
  assert.match(badge.textContent, /läuft/);

  // Nach 61 s ist Runde 2 dran: Badge und Markierung folgen.
  SlotMachine.tick(state, 1061);
  const round2 = SlotMachine.getSnapshot(state, 1061);
  view.render(round2, [], { owned: false, active: false, balance: 950, actions: [] });
  assert.match(badge.textContent, /Runde 2\/3/);
  boxes = document.elements.get("#slot-reels").children;
  assert.equal(boxes[0].dataset.current, "false");
  assert.equal(boxes[0].dataset.past, "true");
  assert.equal(boxes[1].dataset.current, "true");
});

test("Stand der Dinge: eine Zeile mit Runde, Modus und offenen Wetten", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });
  const state = SlotMachine.createState();

  // Idle: bereit, NORMAL, keine offenen Wetten.
  const idle = SlotMachine.getSnapshot(state, 1000);
  view.render(idle, [], { owned: true, active: true, balance: 1000, actions: [], openCount: 0 });
  const overview = document.elements.get("#slot-overview");
  assert.match(overview.textContent, /Bereit/);
  assert.match(overview.textContent, /Dreh kostet/);
  assert.match(overview.textContent, /NORMAL/);
  assert.match(overview.textContent, /0 offen/);

  // Aktiver Dreh: Runde x/3, Sekunden, waehlbare Spiele.
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  const active = SlotMachine.getSnapshot(state, 1001);
  view.render(active, [], { owned: true, active: true, balance: 950, actions: [], openCount: 3 });
  assert.match(overview.textContent, /Runde 1\/3/);
  assert.match(overview.textContent, /Spiele wählbar/);
  assert.match(overview.textContent, /3 offen/);

  // KUTTE-Modus wird in der Zeile genannt.
  SlotMachine.setSlotBot(state, true);
  const kutte = SlotMachine.getSnapshot(state, 1001);
  view.render(kutte, [], { owned: true, active: true, balance: 950, actions: [], openCount: 3 });
  assert.match(overview.textContent, /KUTTE/);
});

test("Nicht erlaubte Aktionen: ausblenden plus Info-Icon mit Grund", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });
  const state = SlotMachine.createState();
  const botInfo = { owned: true, active: true, name: "SLOT BOT", balance: 1000, actions: [], openCount: 0 };

  // Idle ohne Dreh: Spin sichtbar, Kutte-Schalter noch gesperrt (spins = 0).
  const idle = SlotMachine.getSnapshot(state, 1000);
  view.render(idle, [], botInfo);
  const spin = document.elements.get("#slot-spin");
  const spinInfo = document.elements.get("#slot-spin-info");
  assert.equal(spin.hidden, false, "Spin-Button sichtbar wenn erlaubt");
  assert.match(spin.textContent, /Drehen · /);
  assert.equal(spinInfo.hidden, true, "kein Info-Icon wenn erlaubt");
  const toggle = document.elements.get("#slot-bot-toggle");
  const toggleInfo = document.elements.get("#slot-bot-toggle-info");
  assert.equal(toggle.hidden, true, "Kutte vor dem ersten Dreh ausgeblendet");
  assert.equal(toggleInfo.hidden, false);
  assert.match(toggleInfo.title, /Erst an der Slot Machine drehen/);
  // Auswahl ohne aktiven Dreh gesperrt -> Info-Icon an den Spielen.
  const gamesInfo = document.elements.get("#slot-games-info");
  assert.equal(gamesInfo.hidden, false);
  assert.match(gamesInfo.title, /Noch kein Dreh aktiv/);

  // Aktiver Dreh ohne offene Wetten: "Neu ziehen" bleibt sichtbar.
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  const active = SlotMachine.getSnapshot(state, 1001);
  view.render(active, [], botInfo);
  assert.equal(spin.hidden, false, "Neu-Ziehen waehrend des Drehs sichtbar");
  assert.match(spin.textContent, /Neu ziehen · /);
  assert.equal(spinInfo.hidden, true, "kein Info-Icon wenn Neu-Ziehen erlaubt");

  // Aktiver Dreh mit offenen Wetten: ausgeblendet mit Grund.
  view.render(active, [], Object.assign({}, botInfo, { spinLocked: true }));
  assert.equal(spin.hidden, true, "Neu-Ziehen bei offenen Wetten ausgeblendet");
  assert.equal(spinInfo.hidden, false);
  assert.match(spinInfo.title, /Es laufen noch Wetten/);
  assert.equal(toggle.hidden, false, "Kutte nach erstem Dreh verfügbar");
  assert.equal(gamesInfo.hidden, true, "Auswahl ist im aktiven Dreh erlaubt");

  // Offene Wetten sperren den Neustart -> Info-Icon mit Grund.
  const expired = Object.assign({}, active, { phase: "expired" });
  view.render(expired, [], Object.assign({}, botInfo, { spinLocked: true }));
  assert.equal(spin.hidden, true);
  assert.match(spinInfo.title, /Es laufen noch Wetten/);

  // KUTTE: Spin und Auswahl gesperrt, Toggle bietet Rueckgabe an.
  SlotMachine.setSlotBot(state, true);
  const kutte = SlotMachine.getSnapshot(state, 1001);
  view.render(kutte, [], Object.assign({}, botInfo, { kutteWarning: true }));
  assert.equal(spin.hidden, true);
  assert.match(spinInfo.title, /Kutte/);
  assert.equal(gamesInfo.hidden, false);
  assert.match(gamesInfo.title, /Kutte/);
  assert.equal(toggle.textContent, "Kutte zurückholen");
  assert.match(toggle.title, /nichtig/);
});

test("Karten: Wette und letztes Ergebnis unter dem jeweiligen Patch", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });
  const state = SlotMachine.createState();
  SlotMachine.spin(state, 1000, sequenceRandom([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
  const snapshot = SlotMachine.getSnapshot(state, 1001);
  const games = [
    { id: "schweinerei", name: "Motoradschweine", image: "pig.png" },
    { id: "astro", name: "Astro", image: "astro.png" },
  ];
  view.render(snapshot, games, {
    owned: true, active: true, balance: 1000, actions: [], openCount: 1,
    patchBets: {
      schweinerei: {
        open: [{ text: "17@5 · 34s/60s", title: "Bot · Mastvieh gewinnt · 17@5 (#320)" }],
        result: { text: "+135", kind: "win", title: "Bot · Mastvieh gewinnt · +135 (#334)" },
      },
    },
  });

  const cards = document.elements.get("#slot-games").children;
  assert.equal(cards.length, 2, "zwei Spiel-Karten");
  // Kinder-Reihenfolge: [image, name, plug, bets, result]
  const pigBets = cards[0].children[3];
  const pigResult = cards[0].children[4];
  assert.equal(pigBets.children.length, 1, "eine Wettszeile unter Motoradschweine");
  assert.equal(pigBets.children[0].textContent, "17@5 · 34s/60s");
  assert.match(pigBets.children[0].title, /Mastvieh/);
  assert.equal(pigResult.textContent, "+135");
  assert.match(pigResult.className, /is-win/);
  assert.match(pigResult.title, /#334/);

  // Astro ohne Wetten bleibt leer.
  assert.equal(cards[1].children[3].children.length, 0);
  assert.equal(cards[1].children[4].textContent, "");

  // Verlust-Ergebnis gets die Verlust-Farbe.
  view.render(snapshot, games, {
    owned: true, active: true, balance: 1000, actions: [], openCount: 0,
    patchBets: {
      schweinerei: { open: [], result: { text: "−21", kind: "loss", title: "Bot · Speckberg · −21 (#401)" } },
    },
  });
  assert.equal(pigBets.children.length, 0, "Wettszeile verschwindet nach Abrechnung");
  assert.equal(pigResult.textContent, "−21");
  assert.match(pigResult.className, /is-loss/);
});

test("Bot-Kopf: Gesicht-Stimmung und Statistiken aus botInfo", () => {
  const document = createDocument();
  const view = SlotMachineView.createSlotView({ document });
  const state = SlotMachine.createState();
  const idle = SlotMachine.getSnapshot(state, 1000);

  // Idle ohne Historie: lauert, Quote und Serie offen.
  view.render(idle, [], {
    owned: true, active: true, name: "SLOT BOT", balance: 1000, actions: [],
    stats: { bets: 0, wins: 0, losses: 0, rate: null, streak: 0, best: 0, net: 0 },
    outcome: null,
  });
  assert.equal(document.elements.get("#slot-bot-face").dataset.mood, "idle");
  assert.equal(document.elements.get("#slot-bot-stat-bets").textContent, "0");
  assert.equal(document.elements.get("#slot-bot-stat-rate").textContent, "–");
  assert.equal(document.elements.get("#slot-bot-stat-streak").textContent, "–");
  assert.equal(document.elements.get("#slot-bot-stat-best").textContent, "0");

  // Frischer Gewinn: Siegerlaecheln und gefuelltes Profil.
  view.render(idle, [], {
    owned: true, active: true, name: "SLOT BOT", balance: 1000, actions: [],
    stats: { bets: 12, wins: 7, losses: 5, rate: 58, streak: 3, best: 1240, net: 320 },
    outcome: "win",
  });
  assert.equal(document.elements.get("#slot-bot-face").dataset.mood, "win");
  assert.equal(document.elements.get("#slot-bot-stat-bets").textContent, "12");
  assert.equal(document.elements.get("#slot-bot-stat-rate").textContent, "58 %");
  assert.equal(document.elements.get("#slot-bot-stat-streak").textContent, "+3");
  assert.equal(document.elements.get("#slot-bot-stat-best").textContent, "1.240");

  // Kutte hat Vorrang vor Gewinn-Stimmung.
  SlotMachine.setSlotBot(state, true);
  const kutte = SlotMachine.getSnapshot(state, 1000);
  view.render(kutte, [], {
    owned: true, active: true, name: "SLOT BOT", balance: 1000, actions: [],
    stats: { bets: 12, wins: 7, losses: 5, rate: 58, streak: 3, best: 1240, net: 320 },
    outcome: "win",
  });
  assert.equal(document.elements.get("#slot-bot-face").dataset.mood, "kutte");
});
