(function attachRaceGame(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.RaceGame = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRaceGameModule() {
  "use strict";

  // Reine deterministische Spiel-Simulation: Motoradschweine rasen im Kreis
  // durch eine ovale Arena (NASCAR-Logik). Alle Werte sind fiktiv.
  // Faktoren: Innenbahn ist schneller (kuerzere Runde), Windschatten,
  // Blockieren, Seitenkontakt, Rempler, Rammen, Ausbremsen mit
  // Auffahrunfall, Schleudern (besonders in Kurven und bei Verschleiss),
  // Gelbphasen nach schweren Vorfaellen, Reserve/Kraftreserve und
  // zufaellige Pannen. Publikumsbeliebtheit gibt Bonus und verstaerkt
  // das Anfeuern durch den Spieler. Ziel: spannendes, zufaelliges Rennen
  // mit Gluecksspiel-Charakter.

  const LAPS = 4;
  const LANES = 6;
  const COUNTDOWN_SECONDS = 8;
  const FINISHED_SECONDS = 10; // Siegerehrung mit Podium, dann neues Rennen
  const BASE_LAP_SECONDS = 11;
  const LANE_FACTOR_STEP = 0.06;
  const WEAR_MAX = 100;
  const MAX_DELTA_SECONDS = 0.25;
  const EVENT_LIMIT = 12;

  const BLOCK_ANGLE = 0.25; // rad: aeussere Grenze der Same-Lane-Beeinflussung
  const SIDE_ANGLE = 0.18; // rad: Seitenkontakt benachbarter Spuren
  const LANE_CHANGE_CLEARANCE = 0.35; // rad: frei fuer Spurwechsel
  const TURBULENCE_FACTOR = 0.95; // instabile Luft hinter dem Vordermann
  const SIDE_FACTOR = 0.85;
  const CONTACT_WEAR_PER_SECOND = 1.5;
  const REMPLER_CHANCE_PER_SECOND = 0.05;
  const INCIDENT_CHANCE_PER_SECOND = 0.004;
  const CHEER_DURATION = 3;
  const CHEER_COOLDOWN = 8;

  // Windschatten: Hintermann spart Luftwiderstand, Fuehrender hat Zug.
  const DRAFT_ANGLE = 0.22; // rad: Windschatten-Zone hinter dem Vordermann
  const DRAFT_BONUS = 1.03;
  const DRAFT_DRAG = 0.99;
  const DRAFT_CLOSING = 1.05; // Hintermann darf langsam aufschliessen
  const NOSE_TO_TAIL = 0.02; // rad: darunter fahren sie Stoßstange an Stoßstange

  // Rammen: aggressive Schweine stippen den Vordermann an.
  const RAM_ANGLE = 0.09; // rad: Ramming-Reichweite
  const RAM_CHANCE_PER_SECOND = 0.3; // skaliert mit Aggression
  const RAM_COOLDOWN = 1.5;

  // Ausbremsen: defensive Fuehrende bremsen den Verfolger aus.
  const BRAKE_CHANCE_PER_SECOND = 0.12; // skaliert mit Defense
  const BRAKE_ANGLE = 0.06; // rad: darunter gibt es einen Auffahrunfall
  const BRAKE_DURATION = 0.7;
  const BRAKE_HINDERING = 0.55;
  const BRAKE_COOLDOWN = 4;

  // Benommenheit nach Kontakt, Schleudern bei harten Treffern.
  const STUN_DURATION = 0.8;
  const STUN_HINDERING = 0.7;
  const SPIN_MIN = 1.2;
  const SPIN_MAX = 2.2;
  const SPIN_HINDERING = 0.3;
  const SPIN_WEAR_PER_SECOND = 3;

  // Gelbphase: nach schweren Vorfaellen sammelt sich das Feld.
  const CAUTION_SECONDS = 3;
  const CAUTION_HINDERING = 0.6;

  // Reserve: Ausdauer lässt nach, seltener zweiter Wind pusht wieder.
  const STAMINA_DRAIN_PER_SECOND = 0.02;
  const STAMINA_MIN = 0.15;
  const SECOND_WIND_THRESHOLD = 0.45;
  const SECOND_WIND_CHANCE_PER_SECOND = 0.03;
  const SECOND_WIND_DURATION = 2.5;
  const SECOND_WIND_BOOST = 1.08;
  const SECOND_WIND_COOLDOWN = 10;

  // Kurven der Ovalbahn: dort passiert die meisten Unfaelle.
  const CURVE_START = 0.6;
  const CURVE_END = 2.5;
  const CURVE_INCIDENT_FACTOR = 1.5;

  const FULL_TURN = Math.PI * 2;

  // Rennkampf v2: Schweine kaempfen aktiv um die Innenbahn. Eigener
  // RNG-Stream (craftRngState), damit die bestehende Zufallssequenz
  // (Rammen, Pannen, Form) unveraendert bleibt.
  const DESIRE_THRESHOLD = 0.42; // ab dieser Innenbahn-Ambition wird angegriffen
  const BLOCK_DURATION = 2.5; // s: so lange wird die Innenbahn verteidigt
  const BLOCK_COOLDOWN = 6;
  const BLOCK_BONUS = 1.5; // Defense-Multiplikator beim Blocken
  const DUEL_COOLDOWN = 3.5; // s zwischen zwei Drängel-Duellen pro Schwein
  const DUEL_WEAR = 5; // Verschleiss durch einen Zweikampf
  const DUEL_WINDOW = 0.35; // rad: erreichbarer Blocker auf der Zielspur
  const INSIDE_BOOST = 1.06; // kleiner Push nach gelungenem Innenbahn-Wechsel
  const INSIDE_BOOST_DURATION = 1.2;

  const PIGS = Object.freeze([
    Object.freeze({ id: "pig-1", name: "Grunzeldra", color: "#e74c3c", baseSpeed: 1.0, popularity: 0.9, aggression: 0.3, defense: 0.4 }),
    Object.freeze({ id: "pig-2", name: "Speckberg", color: "#3498db", baseSpeed: 1.02, popularity: 0.5, aggression: 0.6, defense: 0.3 }),
    Object.freeze({ id: "pig-3", name: "Rüsselgewalt", color: "#27ae60", baseSpeed: 0.98, popularity: 0.7, aggression: 0.8, defense: 0.6 }),
    Object.freeze({ id: "pig-4", name: "Kotelett", color: "#f1c40f", baseSpeed: 1.01, popularity: 0.3, aggression: 0.4, defense: 0.8 }),
    Object.freeze({ id: "pig-5", name: "Schweinwerfer", color: "#9b59b6", baseSpeed: 0.99, popularity: 0.6, aggression: 0.5, defense: 0.5 }),
    Object.freeze({ id: "pig-6", name: "Mastvieh", color: "#e67e22", baseSpeed: 1.03, popularity: 0.2, aggression: 0.9, defense: 0.2 }),
  ]);

  const INCIDENT_TYPES = Object.freeze([
    "Reifenplatzer",
    "Kettenriss",
    "Sturz in der Kurve",
    "Zündaussetzer",
    "Vergaser versagt",
  ]);

  // Fahrer-Roster: Jedes Schwein hat einen Fahrer mit eigenen Eigenschaften
  // (0..1). Der Werksreiter ist neutral (alle Faktoren exakt 1.0), die
  // Spezialisten verschieben Tempo, Zweikampf, Kampfgeschick und Ausdauer.
  // Gewicht: schwerer = langsamer, aber stabiler in Duellen.
  // Staerke: mehr Angriffsdrang im Drängel-Duell. Kampfgeschick: Rammen,
  // Ausbremsen und kuerzere Benommenheit. Ausdauer: weniger Reserve-Verbrauch.
  const DRIVERS = Object.freeze([
    Object.freeze({ id: "driver-neutral", name: "Werksreiter", weight: 0.5, strength: 0.5, combat: 0.5, endurance: 0.5 }),
    Object.freeze({ id: "driver-1", name: "Borat der Schwere", weight: 0.9, strength: 0.8, combat: 0.3, endurance: 0.4 }),
    Object.freeze({ id: "driver-2", name: "Flinkfeder", weight: 0.2, strength: 0.3, combat: 0.5, endurance: 0.9 }),
    Object.freeze({ id: "driver-3", name: "Kampfeber", weight: 0.6, strength: 0.9, combat: 0.9, endurance: 0.3 }),
    Object.freeze({ id: "driver-4", name: "Eisenklaue", weight: 0.8, strength: 0.7, combat: 0.8, endurance: 0.6 }),
    Object.freeze({ id: "driver-5", name: "Windhauch", weight: 0.3, strength: 0.4, combat: 0.4, endurance: 1.0 }),
    Object.freeze({ id: "driver-6", name: "Schlachti", weight: 0.7, strength: 1.0, combat: 0.6, endurance: 0.5 }),
  ]);

  // Modifikationen pro Schwein (0..3) an festen Blueprint-Stellen:
  // Training und Panzerung am Schwein, Reifen und Motor am Streitwagen.
  // Training/Motor machen schneller, kosten aber Verschleiss; Panzerung
  // daempft Schaden, Reifen schonen Wagen und Pannen — beides kostet Tempo.
  const MOD_KEYS = Object.freeze(["training", "armor", "tires", "engine"]);
  const MOD_MAX = 3;
  const MOD_LABELS = Object.freeze({
    training: "Training",
    armor: "Panzerung",
    tires: "Reifen",
    engine: "Motor",
  });

  // Strategien: interessante Kombinationen aus Modifications-Stufen und
  // Fahrer-Pool. Ist autoStrategies aktiv, wuerfelt resetPigs pro Rennen und
  // Schwein eine Strategie (deterministisch ueber den Rennen-PRNG).
  // Manuell vorgemerkte Setups (setDriver/setModification) haben Vorrang.
  const STRATEGIES = Object.freeze([
    Object.freeze({
      id: "vollgas",
      name: "Vollgas-Kamikaze",
      description: "Training und Motor auf Anschlag, null Schutz: maximales Tempo, aber der Verschleiß frisst den Wagen — wer zuerst ausfällt, hat verloren.",
      mods: Object.freeze({ training: 3, armor: 0, tires: 0, engine: 3 }),
      drivers: Object.freeze(["driver-3", "driver-6"]),
    }),
    Object.freeze({
      id: "panzerwall",
      name: "Panzerwall",
      description: "Volle Panzerung und gute Reifen, dafür kein Tempo: kaum zu rammen und kaum pannenanfällig — gewinnt, wenn die anderen sich selbst schlagen.",
      mods: Object.freeze({ training: 0, armor: 3, tires: 2, engine: 0 }),
      drivers: Object.freeze(["driver-1", "driver-4"]),
    }),
    Object.freeze({
      id: "reifenflüsterer",
      name: "Reifenflüsterer",
      description: "Reifen schonen, leicht trainieren, etwas Panzerung: wenige Pannen und konstante Runden — die sichere Bank im Feld.",
      mods: Object.freeze({ training: 1, armor: 1, tires: 3, engine: 0 }),
      drivers: Object.freeze(["driver-2", "driver-5"]),
    }),
    Object.freeze({
      id: "windschatten",
      name: "Windschatten-Jäger",
      description: "Motor und etwas Training ohne Panzerung: schleppt im Windschatten und sticht auf der Geraden durch, zahlt dafür mit Verschleiß.",
      mods: Object.freeze({ training: 1, armor: 0, tires: 1, engine: 2 }),
      drivers: Object.freeze(["driver-5", "driver-2"]),
    }),
    Object.freeze({
      id: "allround",
      name: "Werks-Allrounder",
      description: "Überall genau eine Stufe: keine große Stärke, keine große Schwäche — kommt mit allem klar und auf alles an.",
      mods: Object.freeze({ training: 1, armor: 1, tires: 1, engine: 1 }),
      drivers: Object.freeze(["driver-neutral", "driver-4"]),
    }),
    Object.freeze({
      id: "motor-tuning",
      name: "Motor-Tuning",
      description: "Drehzahl statt Defensiv: Motor voll, Training hoch, Reifen als einziges Zugeständnis — Verschleiß ist der Preis fürs Tempo.",
      mods: Object.freeze({ training: 2, armor: 0, tires: 1, engine: 3 }),
      drivers: Object.freeze(["driver-6", "driver-3"]),
    }),
    Object.freeze({
      id: "defensiv",
      name: "Defensiv-König",
      description: "Panzerung und Reifen als Schild, minimales Training: duellfest und pannenarm — lässt die Aggressiven vorn einstürzen.",
      mods: Object.freeze({ training: 1, armor: 2, tires: 2, engine: 0 }),
      drivers: Object.freeze(["driver-4", "driver-1"]),
    }),
  ]);

  function findStrategy(strategyId) {
    return STRATEGIES.find((strategy) => strategy.id === strategyId) || null;
  }

  // Wuerfelt ein Setup aus einer zufaelligen Strategie (Rennen-PRNG).
  function rollStrategySetup(state) {
    const strategy = STRATEGIES[Math.floor(nextRandom(state) * STRATEGIES.length) % STRATEGIES.length];
    const driverId = strategy.drivers[Math.floor(nextRandom(state) * strategy.drivers.length) % strategy.drivers.length];
    return {
      driverId,
      training: strategy.mods.training,
      armor: strategy.mods.armor,
      tires: strategy.mods.tires,
      engine: strategy.mods.engine,
      manual: false,
      strategyId: strategy.id,
    };
  }

  const PHASES = Object.freeze({
    COUNTDOWN: "countdown",
    RUNNING: "running",
    FINISHED: "finished",
  });

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function round(value, digits) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }

  // Mulberry32: deterministischer PRNG pro Rennen.
  function nextRandom(state) {
    state.rngState = (state.rngState + 0x6d2b79f5) | 0;
    let t = state.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Separater PRNG fuer den Rennkampf (Mulberry32 wie nextRandom).
  function craftRandom(state) {
    state.craftRngState = (state.craftRngState + 0x6d2b79f5) | 0;
    let t = state.craftRngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function wrapAngle(angle) {
    let result = angle % FULL_TURN;
    if (result > Math.PI) result -= FULL_TURN;
    if (result < -Math.PI) result += FULL_TURN;
    return result;
  }

  // Innenbahn (Spur 1) hat die kuerzeste Runde, ausserhalb wird es laenger.
  function laneFactor(lane) {
    return 1 + (clamp(lane, 1, LANES) - 1) * LANE_FACTOR_STEP;
  }

  // Ovale Bahn: zwei Kurven-Bereiche, auf den Geraden ist es sicherer.
  function inCurve(progress) {
    const phase = ((progress % FULL_TURN) + FULL_TURN) % FULL_TURN;
    const shifted = (phase + Math.PI) % FULL_TURN;
    return (phase >= CURVE_START && phase <= CURVE_END)
      || (shifted >= CURVE_START && shifted <= CURVE_END);
  }

  function logEvent(state, text) {
    state.events.unshift({ time: round(state.time, 2), text });
    if (state.events.length > EVENT_LIMIT) {
      state.events.length = EVENT_LIMIT;
    }
  }

  function findPig(state, pigId) {
    return state.pigs.find((pig) => pig.id === pigId) || null;
  }

  // --- Fahrer und Modifikationen -----------------------------------------

  function findDriver(driverId) {
    return DRIVERS.find((driver) => driver.id === driverId) || DRIVERS[0];
  }

  function driverOf(pig) {
    return findDriver(pig.driverId);
  }

  // Alle Faktoren sind bei Werksreiter und allen Stufen 0 exakt 1.0,
  // damit das Grundverhalten unveraendert bleibt.
  function speedFactor(pig) {
    const driver = driverOf(pig);
    return (1.04 - driver.weight * 0.08)
      * (1 + 0.02 * pig.training)
      * (1 - 0.015 * pig.armor)
      * (1 + 0.015 * pig.engine)
      * (1 - 0.01 * pig.tires);
  }

  function wearRateFactor(pig) {
    return (1 + 0.15 * pig.training)
      * (1 + 0.08 * pig.engine)
      * (1 - 0.07 * pig.tires);
  }

  function damageFactor(pig) {
    return 1 - 0.12 * pig.armor;
  }

  function attackFactor(pig) {
    return 0.7 + driverOf(pig).strength * 0.6;
  }

  function defenseFactor(pig) {
    const driver = driverOf(pig);
    return 0.7 + driver.weight * 0.3 + driver.combat * 0.3;
  }

  function combatFactor(pig) {
    return 0.6 + driverOf(pig).combat * 0.8;
  }

  function staminaDrainFactor(pig) {
    return 1.2 - driverOf(pig).endurance * 0.4;
  }

  function stunFactor(pig) {
    return 1.2 - driverOf(pig).combat * 0.4;
  }

  // Fremdschaden wird durch die Panzerung gedämpft.
  function addWear(pig, amount) {
    pig.wear = clamp(pig.wear + amount * damageFactor(pig), 0, WEAR_MAX);
  }

  function isActive(pig) {
    return !pig.eliminated && !pig.finished;
  }

  function laneIsFree(state, pig, targetLane) {
    if (targetLane < 1 || targetLane > LANES) {
      return false;
    }
    return !state.pigs.some((other) => other.id !== pig.id
      && isActive(other)
      && other.lane === targetLane
      && Math.abs(wrapAngle(other.progress - pig.progress)) < LANE_CHANGE_CLEARANCE);
  }

  function createSimulation(options = {}) {
    const seed = Number.isFinite(options.seed) ? options.seed >>> 0 : 1;
    const state = {
      time: 0,
      seed,
      rngState: seed | 0,
      craftRngState: (seed ^ 0x9e3779b9) | 0,
      duelSeq: 0,
      lastDuel: null,
      raceNumber: 1,
      phase: PHASES.COUNTDOWN,
      countdownLeft: COUNTDOWN_SECONDS,
      finishedLeft: 0,
      cautionUntil: 0,
      cautionCount: 0,
      winner: null,
      finishCounter: 0,
      lastResult: null,
      events: [],
      pigs: [],
      // Strategien wuerfeln die Einstellungen pro Rennen zufaellig, wenn
      // autoStrategies aktiv ist (App); manuell vorgemerkte Setups (manual)
      // haben Vorrang und werden nicht ueberschrieben.
      autoStrategies: Boolean(options.autoStrategies),
      // Fahrer- und Modifikations-Setup pro Schwein, bleibt ueber Rennen
      // hinweg erhalten (resetPigs uebernimmt es in die frischen Schweine).
      // Aenderungen werden hier vorgemerkt und gelten ab dem naechsten Rennen.
      setups: Object.fromEntries(PIGS.map((roster) => [roster.id, {
        driverId: "driver-neutral",
        training: 0,
        armor: 0,
        tires: 0,
        engine: 0,
        manual: false,
        strategyId: null,
      }])),
    };
    resetPigs(state, true);
    logEvent(state, `Rennen #1 startet in ${COUNTDOWN_SECONDS} Sekunden · Innenbahn ist schneller`);
    return state;
  }

  function resetPigs(state, first = false) {
    state.pigs = PIGS.map((roster, index) => {
      // Startspuren rotieren pro Rennen (Chancengleichheit), gestaffelte
      // Startaufstellung wie im echten Rennsport (innen vorne).
      const lane = ((index + state.raceNumber - 1) % LANES) + 1;
      let setup = state.setups[roster.id] || { driverId: "driver-neutral", training: 0, armor: 0, tires: 0, engine: 0, manual: false, strategyId: null };
      if (state.autoStrategies && !setup.manual) {
        // Einstellungen laufen zufaellig: pro Rennen und Schwein eine
        // Strategie wuerfeln (manuelle Setups haben Vorrang).
        setup = rollStrategySetup(state);
        state.setups[roster.id] = setup;
        logEvent(state, `${roster.name}: Strategie „${findStrategy(setup.strategyId).name}“ gewuerfelt.`);
      }
      return {
        id: roster.id,
        name: roster.name,
        color: roster.color,
        baseSpeed: roster.baseSpeed,
        popularity: roster.popularity,
        aggression: roster.aggression,
        defense: roster.defense,
        driverId: setup.driverId,
        training: setup.training,
        armor: setup.armor,
        tires: setup.tires,
        engine: setup.engine,
        strategyId: setup.strategyId || null,
        lane,
        progress: 0 - (lane - 1) * 0.2,
        wear: 0,
        stamina: 1,
        form: 0.86 + nextRandom(state) * 0.28,
        eliminated: false,
        eliminatedAt: null,
        finished: false,
        finishTime: null,
        place: null,
        cheerUntil: 0,
        cheerReadyAt: 0,
        aiTimer: 1 + nextRandom(state) * 3,
        hindering: 1,
        draft: 1,
        speed: 0,
        spinUntil: 0,
        stunUntil: 0,
        brakeUntil: 0,
        ramReadyAt: 0,
        brakeReadyAt: 0,
        windReadyAt: 0,
        boostUntil: 0,
        blockUntil: 0,
        blockReadyAt: 0,
        duelReadyAt: 0,
        insideBoostUntil: 0,
      };
    });
    state.winner = null;
    state.finishCounter = 0;
    state.cautionUntil = 0;
    if (!first) {
      state.phase = PHASES.COUNTDOWN;
      state.countdownLeft = COUNTDOWN_SECONDS;
      state.finishedLeft = 0;
      logEvent(state, `Neues Rennen #${state.raceNumber} · Schweine auf die Plätze`);
    }
  }

  function startNextRace(state) {
    state.raceNumber += 1;
    state.cautionCount = 0;
    state.rngState = (state.seed + state.raceNumber * 7919) | 0;
    state.craftRngState = (state.seed + state.raceNumber * 104729) | 0;
    resetPigs(state);
  }

  function activePigs(state) {
    return state.pigs.filter(isActive);
  }

  // Spurwechsel: nur auf freie Spur, nur waehrend Countdown oder Rennen.
  function commandLane(state, pigId, direction) {
    const pig = findPig(state, pigId);
    if (!pig) {
      return { ok: false, reason: "Unbekanntes Schwein." };
    }
    if (pig.eliminated || pig.finished) {
      return { ok: false, reason: `${pig.name} ist nicht mehr im Rennen.` };
    }
    if (state.phase === PHASES.FINISHED) {
      return { ok: false, reason: "Das Rennen ist bereits entschieden." };
    }
    const step = direction < 0 ? -1 : 1;
    const targetLane = pig.lane + step;
    if (targetLane < 1 || targetLane > LANES) {
      return { ok: false, reason: step < 0 ? "Innenbahn bereits erreicht." : "Außenbahn bereits erreicht." };
    }
    if (!laneIsFree(state, pig, targetLane)) {
      return { ok: false, reason: `Spur ${targetLane} ist gerade belegt.` };
    }
    pig.lane = targetLane;
    logEvent(state, `${pig.name} wechselt auf Spur ${targetLane}${targetLane === 1 ? " (Innenbahn!)" : ""}`);
    return { ok: true, lane: targetLane };
  }

  // Anfeuern: Publikum pusht das Schwein, staerker bei hoher Beliebtheit.
  function commandCheer(state, pigId) {
    const pig = findPig(state, pigId);
    if (!pig) {
      return { ok: false, reason: "Unbekanntes Schwein." };
    }
    if (state.phase !== PHASES.RUNNING) {
      return { ok: false, reason: "Anfeuern nur während des Rennens." };
    }
    if (!isActive(pig)) {
      return { ok: false, reason: `${pig.name} ist nicht mehr im Rennen.` };
    }
    if (state.time < pig.cheerReadyAt) {
      return { ok: false, reason: `Anfeuern erst wieder in ${round(pig.cheerReadyAt - state.time, 1)} s.` };
    }
    pig.cheerUntil = state.time + CHEER_DURATION;
    pig.cheerReadyAt = state.time + CHEER_COOLDOWN;
    logEvent(state, `Publikum feuert ${pig.name} an! (Beliebtheit ${Math.round(pig.popularity * 100)} %)`);
    return { ok: true };
  }

  // Fahrerwahl: wird immer im Setup fuer das naechste Rennen vorgemerkt.
  // Vor dem Start und nach der Siegerehrung uebernimmt das Schwein den
  // Fahrer direkt; waehrend des Rennens bleibt das laufende Rennen
  // unveraendert und der Wechsel gilt ab dem naechsten Rennen.
  function setDriver(state, pigId, driverId) {
    const pig = findPig(state, pigId);
    if (!pig) {
      return { ok: false, reason: "Unbekanntes Schwein." };
    }
    if (!DRIVERS.some((driver) => driver.id === driverId)) {
      return { ok: false, reason: "Unbekannter Fahrer." };
    }
    state.setups[pigId].driverId = driverId;
    state.setups[pigId].manual = true;
    state.setups[pigId].strategyId = null;
    pig.strategyId = null;
    const staged = state.phase === PHASES.RUNNING;
    if (!staged) {
      pig.driverId = driverId;
    }
    const driver = findDriver(driverId);
    logEvent(state, staged
      ? `${pig.name}: ${driver.name} übernimmt ab Rennen #${state.raceNumber + 1} den Streitwagen.`
      : `${pig.name}: ${driver.name} übernimmt den Streitwagen.`);
    return { ok: true, staged, activeFromRace: staged ? state.raceNumber + 1 : state.raceNumber };
  }

  // Modifikation (0..3) mit denselben Staging-Regeln wie die Fahrerwahl.
  function setModification(state, pigId, key, value) {
    const pig = findPig(state, pigId);
    if (!pig) {
      return { ok: false, reason: "Unbekanntes Schwein." };
    }
    if (!MOD_KEYS.includes(key)) {
      return { ok: false, reason: "Unbekannte Modifikation." };
    }
    const level = Math.round(clamp(Number(value) || 0, 0, MOD_MAX));
    state.setups[pigId][key] = level;
    state.setups[pigId].manual = true;
    state.setups[pigId].strategyId = null;
    pig.strategyId = null;
    const staged = state.phase === PHASES.RUNNING;
    if (!staged) {
      pig[key] = level;
    }
    const label = MOD_LABELS[key];
    logEvent(state, staged
      ? `${pig.name}: ${label} auf Stufe ${level} – gilt ab Rennen #${state.raceNumber + 1}.`
      : `${pig.name}: ${label} auf Stufe ${level} gesetzt.`);
    return { ok: true, level, staged, activeFromRace: staged ? state.raceNumber + 1 : state.raceNumber };
  }

  // Gelbphase: nach schweren Vorfaellen verlangsamt sich das Feld und
  // sammelt sich wieder, aggressive Aktionen sind ausgesetzt.
  function triggerCaution(state, reason) {
    if (state.time < state.cautionUntil) {
      return;
    }
    state.cautionUntil = state.time + CAUTION_SECONDS;
    state.cautionCount += 1;
    logEvent(state, `Gelbphase! ${reason} – das Feld sammelt sich.`);
  }

  // Schleudern: kurzzeitig fast ohne Vortrieb, zusaetzlicher Verschleiss.
  function spinOut(state, pig, cause) {
    if (pig.eliminated || state.time < pig.spinUntil) {
      return;
    }
    pig.spinUntil = state.time + SPIN_MIN + nextRandom(state) * (SPIN_MAX - SPIN_MIN);
    addWear(pig, 4 + nextRandom(state) * 6);
    logEvent(state, `${pig.name} schleudert (${cause})!`);
    triggerCaution(state, `${pig.name} schleudert`);
    checkElimination(state, pig);
  }

  // Rammen: der Hintermann stippt den Vordermann an (Aggression skaliert).
  function maybeRam(state, leader, follower, gap, delta) {
    if (follower.aggression <= 0 || state.time < follower.ramReadyAt || gap >= RAM_ANGLE) {
      return;
    }
    if (state.time < follower.spinUntil || state.time < leader.spinUntil) {
      return;
    }
    if (nextRandom(state) >= follower.aggression * RAM_CHANCE_PER_SECOND * combatFactor(follower) * delta) {
      return;
    }
    const damage = 8 + nextRandom(state) * 10;
    addWear(leader, damage);
    addWear(follower, 2 + nextRandom(state) * 4);
    leader.stunUntil = state.time + STUN_DURATION * stunFactor(leader);
    follower.ramReadyAt = state.time + RAM_COOLDOWN;
    logEvent(state, `${follower.name} rammt ${leader.name}!`);
    if (leader.wear > 60 && nextRandom(state) < 0.35) {
      spinOut(state, leader, "Ramming");
    }
    checkElimination(state, leader);
    checkElimination(state, follower);
  }

  // Ausbremsen: der Fuehrende bremst den Verfolger aus; bei geringem
  // Abstand gibt es einen Auffahrunfall.
  function maybeBrakeCheck(state, leader, follower, gap, delta) {
    if (leader.defense <= 0 || state.time < leader.brakeReadyAt) {
      return;
    }
    if (state.time < leader.spinUntil || state.time < follower.spinUntil) {
      return;
    }
    if (nextRandom(state) >= leader.defense * BRAKE_CHANCE_PER_SECOND * combatFactor(leader) * delta) {
      return;
    }
    leader.brakeUntil = state.time + BRAKE_DURATION;
    leader.brakeReadyAt = state.time + BRAKE_COOLDOWN;
    logEvent(state, `${leader.name} bremst ${follower.name} aus!`);
    if (gap < BRAKE_ANGLE) {
      const damage = 10 + nextRandom(state) * 12;
      addWear(follower, damage);
      follower.stunUntil = state.time + 0.6 * stunFactor(follower);
      logEvent(state, `Auffahrunfall: ${follower.name} kracht auf ${leader.name}!`);
      if (follower.wear > 50 && nextRandom(state) < 0.3) {
        spinOut(state, follower, "Auffahrunfall");
      }
      checkElimination(state, follower);
    }
  }

  // Schaetzt die aktuelle Leistung eines Schweins (ohne Behinderungs-
  // faktor und Windschatten) fuer den Tempodeckel auf gleicher Spur.
  function pigPower(pig) {
    const popularityBonus = 1 + pig.popularity * 0.03;
    const wearPenalty = 1 - (pig.wear / WEAR_MAX) * 0.25;
    const staminaFactor = 0.9 + 0.1 * pig.stamina;
    return pig.baseSpeed * pig.form * popularityBonus * wearPenalty * staminaFactor * speedFactor(pig);
  }

  function computeHindering(state, delta) {
    const pigs = activePigs(state);
    const caution = state.time < state.cautionUntil;
    for (const pig of pigs) {
      pig.hindering = 1;
      pig.draft = 1;
    }
    for (let first = 0; first < pigs.length; first += 1) {
      for (let second = first + 1; second < pigs.length; second += 1) {
        const a = pigs[first];
        const b = pigs[second];
        const deltaAngle = wrapAngle(a.progress - b.progress);
        const laneDistance = Math.abs(a.lane - b.lane);

        if (laneDistance === 0) {
          const gap = Math.abs(deltaAngle);
          const leader = deltaAngle > 0 ? a : b;
          const follower = deltaAngle > 0 ? b : a;
          if (gap > 0 && gap < DRAFT_ANGLE) {
            // Windschatten: nahes Auffahren ist schnell, aber der Fuehrende
            // blockiert die Spur (Tempodeckel auf seine Leistung) – dafuer
            // sind Rammen und Ausbremsen aus dieser Position moeglich.
            follower.draft = Math.max(follower.draft, DRAFT_BONUS);
            leader.draft = Math.min(leader.draft, DRAFT_DRAG);
            // Tempodeckel: der Hintermann haelt die Leistung des Fuehrenden,
            // darf aber langsam aufschliessen (Stoßstange an Stoßstange =
            // harter Deckel, kein stilles Ueberholen auf gleicher Spur).
            const followerPower = pigPower(follower);
            if (followerPower > 0) {
              const closing = gap < NOSE_TO_TAIL ? 1 : DRAFT_CLOSING;
              follower.hindering = Math.min(
                follower.hindering,
                clamp((pigPower(leader) * DRAFT_DRAG * closing) / (followerPower * DRAFT_BONUS), 0.3, 1),
              );
            }
            if (!caution) {
              maybeRam(state, leader, follower, gap, delta);
              maybeBrakeCheck(state, leader, follower, gap, delta);
            }
          } else if (gap < BLOCK_ANGLE) {
            // Turbulenz-Zone: instabile Luft hinter dem Vordermann.
            follower.hindering = Math.min(follower.hindering, TURBULENCE_FACTOR);
          }
        } else if (laneDistance === 1 && Math.abs(deltaAngle) < SIDE_ANGLE) {
          // Seite an Seite: beide behindern sich, Verschleiss und Rempler-Gefahr.
          a.hindering *= SIDE_FACTOR;
          b.hindering *= SIDE_FACTOR;
          addWear(a, CONTACT_WEAR_PER_SECOND * delta);
          addWear(b, CONTACT_WEAR_PER_SECOND * delta);
          if (nextRandom(state) < REMPLER_CHANCE_PER_SECOND * delta) {
            const damage = 6 + nextRandom(state) * 8;
            addWear(a, damage);
            addWear(b, damage);
            logEvent(state, `Rempler zwischen ${a.name} und ${b.name}!`);
            if (!caution) {
              // In Kurven und bei Verschleiss schleudern Rempler eher.
              const curve = inCurve(a.progress) || inCurve(b.progress);
              for (const pig of [a, b]) {
                if (pig.wear > 55 && nextRandom(state) < (curve ? 0.2 : 0.08)) {
                  spinOut(state, pig, "Rempler");
                }
              }
            }
          }
        }
      }
    }
    // Status-Effekte: Schleudern, Benommenheit, Ausbremsen, Gelbphase.
    for (const pig of pigs) {
      if (state.time < pig.spinUntil) {
        pig.hindering = Math.min(pig.hindering, SPIN_HINDERING);
      } else if (state.time < pig.stunUntil) {
        pig.hindering = Math.min(pig.hindering, STUN_HINDERING);
      }
      if (state.time < pig.brakeUntil) {
        pig.hindering = Math.min(pig.hindering, BRAKE_HINDERING);
      }
      if (caution) {
        pig.hindering *= CAUTION_HINDERING;
      }
    }
  }

  function maybeIncident(state, pig, delta) {
    if (state.time < state.cautionUntil) {
      return;
    }
    const curve = inCurve(pig.progress);
    const chance = INCIDENT_CHANCE_PER_SECOND * (curve ? CURVE_INCIDENT_FACTOR : 1)
      * (1 - 0.08 * pig.tires) * delta;
    if (nextRandom(state) >= chance) {
      return;
    }
    const type = INCIDENT_TYPES[Math.floor(nextRandom(state) * INCIDENT_TYPES.length)];
    const damage = 18 + nextRandom(state) * 30;
    addWear(pig, damage);
    logEvent(state, `${pig.name}: ${type}! (Verschleiß ${Math.round(pig.wear)} %)`);
    if (damage >= 30) {
      triggerCaution(state, `${pig.name}: ${type}`);
    }
    if (curve && pig.wear > 50 && nextRandom(state) < 0.2) {
      spinOut(state, pig, type);
    }
  }

  function checkElimination(state, pig) {
    if (pig.eliminated || pig.wear < WEAR_MAX) {
      return;
    }
    pig.eliminated = true;
    pig.eliminatedAt = state.time;
    pig.speed = 0;
    logEvent(state, `${pig.name} scheidet aus! (Verschleiß ${WEAR_MAX} %)`);
    triggerCaution(state, `${pig.name} scheidet aus`);
  }

  function rankPigs(state) {
    return [...state.pigs].sort((first, second) => {
      const firstKey = first.finished
        ? 1000 - first.place
        : first.eliminated
          ? -1000
          : first.progress;
      const secondKey = second.finished
        ? 1000 - second.place
        : second.eliminated
          ? -1000
          : second.progress;
      return secondKey - firstKey;
    });
  }

  function endRace(state, winnerId, reason) {
    state.phase = PHASES.FINISHED;
    state.finishedLeft = FINISHED_SECONDS;
    state.winner = winnerId;
    const winner = findPig(state, winnerId);
    if (winner && !winner.finished) {
      winner.finished = true;
      winner.finishTime = state.time;
      winner.place = 1;
      state.finishCounter = Math.max(state.finishCounter, 1);
    }
    // rankPigs sortiert Finisher vor Active vor Ausgeschiedene; der Sieger
    // steht dadurch schon an erster Stelle.
    const places = rankPigs(state).map((pig, index) => ({
      id: pig.id,
      name: pig.name,
      place: index + 1,
      status: pig.eliminated ? "ausgeschieden" : pig.finished ? "im Ziel" : "auf der Strecke",
    }));
    state.lastResult = {
      raceNumber: state.raceNumber,
      winner: winnerId,
      winnerName: winner ? winner.name : winnerId,
      reason,
      places,
    };
    logEvent(state, `Rennen #${state.raceNumber} entschieden: ${winner ? winner.name : winnerId} gewinnt (${reason})`);
  }

  // Erzwungener Spurwechsel fuer gewonnene Drängel-Duelle (der Spieler
  // commandLane bleibt mit seiner Frei-Pruefung unveraendert).
  function forceLaneChange(state, pig, targetLane) {
    if (targetLane < 1 || targetLane > LANES || !isActive(pig)) {
      return false;
    }
    pig.lane = targetLane;
    return true;
  }

  // Naechster aktiver Blocker auf der Zielspur im erreichbaren Fenster.
  function nextBlockerOnLane(state, pig, targetLane) {
    let best = null;
    let bestGap = Infinity;
    for (const other of state.pigs) {
      if (other.id === pig.id || !isActive(other) || other.lane !== targetLane) {
        continue;
      }
      const gap = Math.abs(wrapAngle(other.progress - pig.progress));
      if (gap < DUEL_WINDOW && gap < bestGap) {
        best = other;
        bestGap = gap;
      }
    }
    return best;
  }

  // Gewichtete Zweikampf-Kraft: Tempo, Form, Aggression bzw. Defense,
  // Verschleiss und ein Zufallsanteil (Unterdogs koennen gewinnen).
  function duelPower(state, pig, attacking) {
    const trait = attacking ? pig.aggression : pig.defense;
    const wearFactor = 1 - (pig.wear / WEAR_MAX) * 0.5;
    const staminaFactor = 0.85 + pig.stamina * 0.15;
    return pig.baseSpeed * pig.form * (0.35 + trait) * wearFactor * staminaFactor
      * (attacking ? attackFactor(pig) : defenseFactor(pig))
      * (0.6 + craftRandom(state) * 0.8);
  }

  // Rennkampf v2: Innenbahn-Ambition, Blocken und Drängel-Duelle.
  // Rueckgabe true, wenn eine Kampfaktion den KI-Tick verbraucht hat.
  function tryRaceCraft(state, pig) {
    if (state.time < state.cautionUntil || state.time < pig.duelReadyAt) {
      return false;
    }
    const actives = activePigs(state);
    if (actives.length < 2) {
      return false;
    }
    const behindRatio = actives.filter((other) => other.id !== pig.id && other.progress > pig.progress).length
      / Math.max(1, actives.length - 1);

    // Blocken: fuehrende, defensive Schweine auf der Innenbahn halten zu.
    const leadingInside = pig.lane <= 2 && behindRatio < 0.34 && pig.defense >= 0.5;
    if (leadingInside && state.time >= pig.blockReadyAt) {
      pig.blockUntil = state.time + BLOCK_DURATION;
      pig.blockReadyAt = state.time + BLOCK_COOLDOWN;
      if (craftRandom(state) < 0.6) {
        logEvent(state, `${pig.name} blockt die Innenbahn!`);
      }
      return true;
    }

    // Innenbahn-Ambition: aggressive, frische Schweine hinten wollen nach innen.
    const desire = clamp(
      pig.aggression * 0.55 + behindRatio * 0.35 + (1 - pig.wear / WEAR_MAX) * 0.1,
      0,
      1,
    );
    if (pig.lane <= 1 || desire < DESIRE_THRESHOLD) {
      return false;
    }
    const targetLane = pig.lane - 1;
    const blocker = nextBlockerOnLane(state, pig, targetLane);
    if (!blocker) {
      // Freie Innen-Spur: wechseln, auf 1/2 gibt es den Inside-Boost.
      if (laneIsFree(state, pig, targetLane) && commandLane(state, pig.id, -1).ok) {
        if (targetLane <= 2) {
          pig.insideBoostUntil = state.time + INSIDE_BOOST_DURATION;
        }
        return true;
      }
      return false;
    }

    // Besetzt: gewichtetes Drängel-Duell um die Innenbahn.
    pig.duelReadyAt = state.time + DUEL_COOLDOWN;
    const attack = duelPower(state, pig, true);
    const defense = duelPower(state, blocker, false)
      * (state.time < blocker.blockUntil ? BLOCK_BONUS : 1);
    const attackerWins = attack >= defense;
    state.duelSeq += 1;
    state.lastDuel = {
      seq: state.duelSeq,
      attacker: pig.id,
      defender: blocker.id,
      attackerWins,
      lane: targetLane,
      progress: round(pig.progress, 3),
      time: round(state.time, 2),
    };
    if (attackerWins) {
      forceLaneChange(state, pig, targetLane);
      blocker.stunUntil = Math.max(blocker.stunUntil, state.time + STUN_DURATION * stunFactor(blocker));
      addWear(blocker, DUEL_WEAR);
      pig.insideBoostUntil = state.time + INSIDE_BOOST_DURATION;
      logEvent(state, `${pig.name} drängelt sich innen an ${blocker.name} vorbei!`);
    } else {
      pig.stunUntil = Math.max(pig.stunUntil, state.time + STUN_DURATION * 0.6 * stunFactor(pig));
      addWear(pig, DUEL_WEAR * 0.6);
      logEvent(state, `${blocker.name} drängelt ${pig.name} ab – die Innenbahn bleibt zu!`);
    }
    checkElimination(state, blocker);
    checkElimination(state, pig);
    return true;
  }

  function updateRunning(state, delta) {
    computeHindering(state, delta);

    for (const pig of activePigs(state)) {
      const popularityBonus = 1 + pig.popularity * 0.03;
      const wearPenalty = 1 - (pig.wear / WEAR_MAX) * 0.25;
      const cheerBoost = state.time < pig.cheerUntil ? 1 + 0.1 + pig.popularity * 0.1 : 1;
      const staminaFactor = 0.9 + 0.1 * pig.stamina;
      const windBoost = state.time < pig.boostUntil ? SECOND_WIND_BOOST : 1;
      const insideBoost = state.time < pig.insideBoostUntil ? INSIDE_BOOST : 1;
      const effective = pig.baseSpeed * pig.form * popularityBonus * wearPenalty
        * cheerBoost * pig.hindering * pig.draft * staminaFactor * windBoost * insideBoost
        * speedFactor(pig);
      const angularSpeed = (FULL_TURN / (BASE_LAP_SECONDS * laneFactor(pig.lane))) * effective;
      pig.speed = effective;
      pig.progress += angularSpeed * delta;
      pig.wear = clamp(pig.wear + delta * (0.4 + 0.6 * effective) * wearRateFactor(pig), 0, WEAR_MAX);
      pig.stamina = clamp(pig.stamina - delta * STAMINA_DRAIN_PER_SECOND * effective * staminaDrainFactor(pig), STAMINA_MIN, 1);
      if (state.time < pig.spinUntil) {
        pig.wear = clamp(pig.wear + delta * SPIN_WEAR_PER_SECOND, 0, WEAR_MAX);
      }

      // Kraftreserve: bei niedriger Reserve seltener zweiter Wind.
      if (pig.stamina < SECOND_WIND_THRESHOLD && state.time >= pig.windReadyAt
        && nextRandom(state) < SECOND_WIND_CHANCE_PER_SECOND * delta) {
        pig.stamina = Math.min(1, pig.stamina + 0.5);
        pig.boostUntil = state.time + SECOND_WIND_DURATION;
        pig.windReadyAt = state.time + SECOND_WIND_COOLDOWN;
        logEvent(state, `${pig.name} holt Kraft aus der Reserve!`);
      }

      maybeIncident(state, pig, delta);
      checkElimination(state, pig);

      // KI: Spurwechsel zu schnelleren/freien Spuren.
      pig.aiTimer -= delta;
      if (pig.aiTimer <= 0 && isActive(pig)) {
        pig.aiTimer = 2 + nextRandom(state) * 3;
        if (tryRaceCraft(state, pig)) {
          // Kampfaktion (Innenbahn-Angriff, Drängeln oder Blocken) hat den
          // Tick verbraucht; die klassische Spurwahl entfällt dafür.
        } else {
        const blockedAhead = state.pigs.some((other) => other.id !== pig.id
          && isActive(other)
          && other.lane === pig.lane
          && wrapAngle(other.progress - pig.progress) > 0
          && wrapAngle(other.progress - pig.progress) < BLOCK_ANGLE * 1.5);
        // Risk: manche Schweine bleiben bewusst im Windschatten haengen
        // statt auszuweichen – dort lauern Rammer und Bremsmanover.
        const staysInDraft = blockedAhead && nextRandom(state) < 0.65;
        if (!staysInDraft) {
          const preferences = blockedAhead || pig.lane > 1 ? [-1, 1] : [1, -1];
          for (const direction of preferences) {
            const target = pig.lane + direction;
            if (laneIsFree(state, pig, target) && (blockedAhead || direction === -1 || nextRandom(state) < 0.3)) {
              commandLane(state, pig.id, direction);
              break;
            }
          }
        }
        }
      }

      if (isActive(pig) && pig.progress >= LAPS * FULL_TURN && !pig.finished) {
        pig.finished = true;
        pig.finishTime = state.time;
        state.finishCounter += 1;
        pig.place = state.finishCounter;
        if (pig.place === 1) {
          endRace(state, pig.id, "Ziellinie");
          return;
        }
      }
    }

    const remaining = activePigs(state);
    if (remaining.length === 1 && state.pigs.some((pig) => pig.eliminated)) {
      endRace(state, remaining[0].id, "alle anderen ausgeschieden");
    } else if (remaining.length === 0) {
      // Alle gleichzeitig raus: das Schwein mit der größten Strecke gewinnt.
      const farthest = [...state.pigs].sort((a, b) => b.progress - a.progress)[0];
      endRace(state, farthest.id, "alle ausgeschieden");
    }
  }

  function update(state, delta) {
    const step = clamp(Number.isFinite(delta) ? delta : 0, 0, MAX_DELTA_SECONDS);
    if (step <= 0) {
      return;
    }
    state.time = round(state.time + step, 3);

    if (state.phase === PHASES.COUNTDOWN) {
      state.countdownLeft = round(state.countdownLeft - step, 3);
      if (state.countdownLeft <= 0) {
        state.phase = PHASES.RUNNING;
        state.countdownLeft = 0;
        logEvent(state, `Rennen #${state.raceNumber} läuft!`);
      }
      return;
    }

    if (state.phase === PHASES.RUNNING) {
      updateRunning(state, step);
      return;
    }

    state.finishedLeft = round(state.finishedLeft - step, 3);
    if (state.finishedLeft <= 0) {
      startNextRace(state);
    }
  }

  function getSnapshot(state) {
    const ranked = rankPigs(state);
    const positionById = new Map(ranked.map((pig, index) => [pig.id, index + 1]));
    const cautionActive = state.time < state.cautionUntil;
    return {
      time: round(state.time, 3),
      phase: state.phase,
      raceNumber: state.raceNumber,
      countdownLeft: round(Math.max(0, state.countdownLeft), 2),
      finishedLeft: round(Math.max(0, state.finishedLeft), 2),
      cautionActive,
      cautionCount: state.cautionCount,
      cautionLeft: round(Math.max(0, state.cautionUntil - state.time), 1),
      laps: LAPS,
      lanes: LANES,
      winner: state.winner,
      lastResult: state.lastResult ? JSON.parse(JSON.stringify(state.lastResult)) : null,
      pigs: state.pigs.map((pig) => ({
        id: pig.id,
        name: pig.name,
        color: pig.color,
        lane: pig.lane,
        progress: round(pig.progress, 4),
        lap: clamp(Math.floor(pig.progress / FULL_TURN) + 1, 1, LAPS),
        position: positionById.get(pig.id),
        wear: round(pig.wear, 1),
        stamina: round(pig.stamina, 2),
        popularity: pig.popularity,
        aggression: pig.aggression,
        defense: pig.defense,
        driverId: pig.driverId,
        driver: { ...driverOf(pig) },
        training: pig.training,
        armor: pig.armor,
        tires: pig.tires,
        engine: pig.engine,
        strategyId: pig.strategyId || null,
        // Vorgemerktes Setup (gilt ab dem naechsten Rennen) und die
        // abgeleiteten Faktoren des aktuell aktiven Setups.
        setup: { ...state.setups[pig.id] },
        factors: {
          speed: round(speedFactor(pig), 3),
          wearRate: round(wearRateFactor(pig), 3),
          damage: round(damageFactor(pig), 3),
        },
        speed: round(pig.speed, 3),
        hindering: round(pig.hindering, 2),
        draft: round(pig.draft, 2),
        spinning: state.time < pig.spinUntil,
        eliminated: pig.eliminated,
        finished: pig.finished,
        place: pig.place,
        cheerActive: state.time < pig.cheerUntil,
        cheerReadyIn: round(Math.max(0, pig.cheerReadyAt - state.time), 1),
        blocking: state.time < pig.blockUntil,
        insideBoost: state.time < pig.insideBoostUntil,
      })),
      duelSeq: state.duelSeq,
      lastDuel: state.lastDuel ? { ...state.lastDuel } : null,
      events: state.events.map((event) => ({ ...event })),
    };
  }

  // Cross-App: Abgeschlossene Fahrlinien im Leitstand steigern die
  // Publikumsbeliebtheit aller Schweine minimal.
  function boostPopularity(state, amount) {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      return { ok: false, reason: "Ungültiger Betrag." };
    }
    for (const pig of state.pigs) {
      pig.popularity = clamp(pig.popularity + value, 0, 1);
    }
    logEvent(state, `Fahrlinien-Fieber: Publikum ist heiß auf die Schweine (+${Math.round(value * 100)} % Beliebtheit)`);
    return { ok: true };
  }

  return {
    LAPS,
    LANES,
    COUNTDOWN_SECONDS,
    FINISHED_SECONDS,
    WEAR_MAX,
    CAUTION_SECONDS,
    DRAFT_ANGLE,
    DRAFT_BONUS,
    RAM_ANGLE,
    DESIRE_THRESHOLD,
    BLOCK_DURATION,
    BLOCK_BONUS,
    DUEL_COOLDOWN,
    DUEL_WEAR,
    DUEL_WINDOW,
    INSIDE_BOOST,
    INSIDE_BOOST_DURATION,
    PHASES,
    PIGS,
    DRIVERS,
    MOD_KEYS,
    MOD_MAX,
    MOD_LABELS,
    STRATEGIES,
    findStrategy,
    laneFactor,
    inCurve,
    createSimulation,
    update,
    getSnapshot,
    commandLane,
    commandCheer,
    setDriver,
    setModification,
    boostPopularity,
  };
});
