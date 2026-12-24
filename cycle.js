(function attachCycle(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.CycleGame = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createCycleModule() {
  "use strict";

  // Der Sieben-Zyklus: Die sieben Spiele tragen zufaellig die Zahlen 1-7
  // (1 Uhr, 2 States, 3 Autos, 4 Ratten, 5 Affen, 6 Schweine, 7 klassische
  // Planeten). Jeder Zahl ist ein Patron-Planet nach klassischer Woche
  // zugeordnet — die Zuordnung deckt sich mit den traditionellen
  // Tagesherrschern (So=Sonne ... Sa=Saturn). Der Zyklus fuellt sich in
  // Reihenfolge 1->7, sobald die Runde des erwarteten Spiels auf dessen
  // eigener Seite abschliesst; ein voller Zyklus schenkt einen Gratis-Dreh.
  //
  // Jedes Spiel traegt zudem sein klassisches Herrscher-Sternzeichen
  // (Sonne->Loewe, Mond->Krebs, Mars->Widder, Merkur->Zwillinge,
  // Venus->Stier, Jupiter->Schuetze, Saturn->Steinbock). Die SLOT-BOT-Anzeige
  // ist eine 7x7-Matrix Zahl x Sternzeichen; ihre Diagonale (Zahl mit
  // eigenem Sternzeichen) ist der Zyklus-Pfad.

  const STORAGE_KEY = "primetime.cycle.v1";

  const CYCLE_GAMES = Object.freeze([
    Object.freeze({
      key: "primetime", patch: "prime-mate", number: 1,
      planet: "Sun", planetDe: "Sonne", glyph: "☉", color: "#ffd27a",
      sign: "Löwe", signGlyph: "♌",
      weekday: 0, weekdayDe: "Sonntag", label: "Primetime",
      hook: "Primzahl-Schlag",
    }),
    Object.freeze({
      key: "killcoin", patch: "nagelbrett", number: 2,
      planet: "Moon", planetDe: "Mond", glyph: "☽", color: "#cfd8dc",
      sign: "Krebs", signGlyph: "♋",
      weekday: 1, weekdayDe: "Montag", label: "Nagelbrett",
      hook: "Coin-Landung",
    }),
    Object.freeze({
      key: "traffic", patch: "chaos-cruiser", number: 3,
      planet: "Mars", planetDe: "Mars", glyph: "♂", color: "#e74c3c",
      sign: "Widder", signGlyph: "♈",
      weekday: 2, weekdayDe: "Dienstag", label: "Chaos Cruiser",
      hook: "Datenlieferung",
    }),
    Object.freeze({
      key: "rat-aim", patch: "rat-aim", number: 4,
      planet: "Mercury", planetDe: "Merkur", glyph: "☿", color: "#b0bec5",
      sign: "Zwillinge", signGlyph: "♊",
      weekday: 3, weekdayDe: "Mittwoch", label: "Rat-Aim",
      hook: "Salve aus vier Schüssen",
    }),
    Object.freeze({
      key: "shakespeare", patch: "shakespeare", number: 5,
      planet: "Venus", planetDe: "Venus", glyph: "♀", color: "#f48fb1",
      sign: "Stier", signGlyph: "♉",
      weekday: 5, weekdayDe: "Freitag", label: "Shakespeare Monkey",
      hook: "Wort-Treffer",
    }),
    Object.freeze({
      key: "race", patch: "schweinerei", number: 6,
      planet: "Jupiter", planetDe: "Jupiter", glyph: "♃", color: "#e67e22",
      sign: "Schütze", signGlyph: "♐",
      weekday: 4, weekdayDe: "Donnerstag", label: "Motoradschweine",
      hook: "Rennende",
    }),
    Object.freeze({
      key: "astro", patch: "astro", number: 7,
      planet: "Saturn", planetDe: "Saturn", glyph: "♄", color: "#f1c40f",
      sign: "Steinbock", signGlyph: "♑",
      weekday: 6, weekdayDe: "Samstag", label: "Astro",
      hook: "Himmelslesung",
    }),
  ]);

  function gameByKey(key) {
    return CYCLE_GAMES.find((game) => game.key === key) || null;
  }

  function gameByPatch(patchId) {
    return CYCLE_GAMES.find((game) => game.patch === patchId) || null;
  }

  // Tagesherrscher nach klassischer Woche: So=Sonne, Mo=Mond, Di=Mars,
  // Mi=Merkur, Do=Jupiter, Fr=Venus, Sa=Saturn (getDay(): 0=Sonntag).
  function rulingGame(date) {
    const day = (date instanceof Date ? date : new Date()).getDay();
    return CYCLE_GAMES.find((game) => game.weekday === day) || null;
  }

  function sanitize(raw) {
    const state = { progress: 0, bonusSpins: 0, completed: 0 };
    if (!raw || typeof raw !== "object") {
      return state;
    }
    const progress = Math.floor(Number(raw.progress) || 0);
    state.progress = Math.min(Math.max(progress, 0), CYCLE_GAMES.length - 1);
    state.bonusSpins = Math.max(0, Math.floor(Number(raw.bonusSpins) || 0));
    state.completed = Math.max(0, Math.floor(Number(raw.completed) || 0));
    return state;
  }

  function createStore(storage) {
    const backend = storage
      && typeof storage.getItem === "function"
      && typeof storage.setItem === "function"
      ? storage
      : null;

    function load() {
      if (!backend) {
        return sanitize(null);
      }
      try {
        const raw = backend.getItem(STORAGE_KEY);
        return sanitize(raw ? JSON.parse(raw) : null);
      } catch (error) {
        return sanitize(null);
      }
    }

    const state = load();

    function save() {
      if (!backend) {
        return;
      }
      try {
        backend.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (error) {
        // Speicher voll oder blockiert: Zyklus läuft einfach im Speicher weiter.
      }
    }

    function getState() {
      return { progress: state.progress, bonusSpins: state.bonusSpins, completed: state.completed };
    }

    // Das Spiel, dessen Runde als Naechstes den Zyklus weiterfuellt.
    function expected() {
      return CYCLE_GAMES[state.progress] || null;
    }

    // Fuellt den Pip des erwarteten Spiels. Andere Spiele aendern nichts —
    // der Zyklus laeuft strikt in Reihenfolge 1->7. Bei vollem Zyklus gibt
    // es einen Gratis-Dreh und der Zyklus beginnt von vorn.
    function register(key) {
      const game = gameByKey(key);
      const exp = expected();
      if (!game || !exp || game.key !== exp.key) {
        return { filled: false, completed: false, game: game || null };
      }
      state.progress += 1;
      if (state.progress >= CYCLE_GAMES.length) {
        state.progress = 0;
        state.completed += 1;
        state.bonusSpins += 1;
        save();
        return { filled: true, completed: true, game };
      }
      save();
      return { filled: true, completed: false, game };
    }

    // Loest einen gutgeschriebenen Gratis-Dreh ein.
    function consumeBonus() {
      if (state.bonusSpins < 1) {
        return false;
      }
      state.bonusSpins -= 1;
      save();
      return true;
    }

    return { getState, expected, register, consumeBonus };
  }

  return {
    STORAGE_KEY,
    CYCLE_GAMES,
    gameByKey,
    gameByPatch,
    rulingGame,
    createStore,
  };
});
