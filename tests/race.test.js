const test = require("node:test");
const assert = require("node:assert/strict");
const RaceGame = require("../race.js");

const FULL_TURN = Math.PI * 2;

// update() clamped delta auf 0,25 s (Frame-Logik), daher in Schritten vorruecken.
function advance(state, seconds, step = 0.1) {
  let remaining = seconds;
  while (remaining > 1e-9) {
    const delta = Math.min(step, remaining);
    RaceGame.update(state, delta);
    remaining -= delta;
  }
}

function skipCountdown(state) {
  advance(state, RaceGame.COUNTDOWN_SECONDS + 0.01);
  assert.equal(RaceGame.getSnapshot(state).phase, "running");
}

// Isoliert zwei Schweine fuer Mechanik-Tests: Rest ausgeschieden, KI aus,
// gleiche Bedingungen (Form 1, Tempo 1, Beliebtheit 0, kein Verschleiss,
// keine Aggression/Defense, volle Reserve, keine Status-Effekte).
function isolatePair(state, firstId, secondId) {
  for (const pig of state.pigs) {
    pig.aiTimer = 9999;
    pig.form = 1;
    pig.baseSpeed = 1;
    pig.popularity = 0;
    pig.wear = 0;
    pig.aggression = 0;
    pig.defense = 0;
    pig.stamina = 1;
    pig.spinUntil = 0;
    pig.stunUntil = 0;
    pig.brakeUntil = 0;
    pig.ramReadyAt = 0;
    pig.brakeReadyAt = 0;
    pig.windReadyAt = 0;
    pig.boostUntil = 0;
    if (pig.id !== firstId && pig.id !== secondId) {
      pig.eliminated = true;
      pig.wear = RaceGame.WEAR_MAX;
    }
  }
}

test("startet mit sechs Schweinen im Countdown auf den Spuren 1 bis 6", () => {
  const state = RaceGame.createSimulation({ seed: 7 });
  const snapshot = RaceGame.getSnapshot(state);

  assert.equal(snapshot.phase, "countdown");
  assert.equal(snapshot.raceNumber, 1);
  assert.equal(snapshot.pigs.length, 6);
  assert.deepEqual(snapshot.pigs.map((pig) => pig.lane), [1, 2, 3, 4, 5, 6]);
  // Gestaffelte Startaufstellung: Innenbahn vorne, jede Spur 0.2 rad zurueck.
  assert.deepEqual(snapshot.pigs.map((pig) => pig.progress), [0, -0.2, -0.4, -0.6, -0.8, -1]);
  assert.ok(snapshot.pigs.every((pig) => pig.wear === 0 && !pig.eliminated));
  assert.equal(snapshot.laps, RaceGame.LAPS);
});

test("wechsel nach dem Countdown in die Rennphase", () => {
  const state = RaceGame.createSimulation({ seed: 7 });
  advance(state, RaceGame.COUNTDOWN_SECONDS - 1);
  assert.equal(RaceGame.getSnapshot(state).phase, "countdown");
  advance(state, 1.5);
  assert.equal(RaceGame.getSnapshot(state).phase, "running");
});

test("Innenbahn ist schneller: gleicher Speed, mehr Fortschritt auf Spur 1", () => {
  assert.ok(RaceGame.laneFactor(1) < RaceGame.laneFactor(6));

  const state = RaceGame.createSimulation({ seed: 11 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-6");
  // Weit auseinander, damit keine Behinderung interagiert.
  state.pigs.find((pig) => pig.id === "pig-1").progress = 1;
  state.pigs.find((pig) => pig.id === "pig-6").progress = 4;
  state.pigs.find((pig) => pig.id === "pig-1").lane = 1;
  state.pigs.find((pig) => pig.id === "pig-6").lane = 6;

  RaceGame.update(state, 0.2);
  const snapshot = RaceGame.getSnapshot(state);
  const inner = snapshot.pigs.find((pig) => pig.id === "pig-1");
  const outer = snapshot.pigs.find((pig) => pig.id === "pig-6");  assert.ok(inner.progress - 1 > outer.progress - 4, "Innenbahn holt mehr auf");
});

test("Same-Lane: Turbulenz bremst, Windschatten gibt Bonus mit Tempodeckel", () => {
  const state = RaceGame.createSimulation({ seed: 13 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const behind = state.pigs.find((pig) => pig.id === "pig-1");
  const ahead = state.pigs.find((pig) => pig.id === "pig-2");
  behind.lane = 2;
  ahead.lane = 2;

  // Turbulenz-Zone (0.24 rad Abstand): leichter Verlust fuer den Hintermann.
  behind.progress = 1;
  ahead.progress = 1.24;
  RaceGame.update(state, 0.05);
  let snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-1").hindering, 0.95);
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-2").hindering, 1);

  // Windschatten-Zone (0.1 rad): Bonus, aber Tempodeckel auf Fuehrenden.
  behind.progress = 1;
  ahead.progress = 1.1;
  behind.baseSpeed = 1.2; // schnellerer Hintermann: Deckel wird wirksam
  RaceGame.update(state, 0.05);
  snapshot = RaceGame.getSnapshot(state);
  const behindSnap = snapshot.pigs.find((pig) => pig.id === "pig-1");
  assert.equal(behindSnap.draft, RaceGame.DRAFT_BONUS, "Windschatten-Bonus");
  assert.ok(behindSnap.hindering < 1 && behindSnap.hindering > 0.5, "Tempodeckel statt harter Blockade");
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-2").hindering, 1);
});

test("Seitenkontakt benachbarter Spuren bremst beide und erzeugt Verschleiss", () => {
  const state = RaceGame.createSimulation({ seed: 17 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const first = state.pigs.find((pig) => pig.id === "pig-1");
  const second = state.pigs.find((pig) => pig.id === "pig-2");
  first.lane = 3;
  second.lane = 4;
  first.progress = 2;
  second.progress = 2.05;

  advance(state, 0.5);
  const snapshot = RaceGame.getSnapshot(state);
  const firstSnap = snapshot.pigs.find((pig) => pig.id === "pig-1");
  const secondSnap = snapshot.pigs.find((pig) => pig.id === "pig-2");
  assert.ok(firstSnap.hindering < 1 && secondSnap.hindering < 1);
  assert.ok(firstSnap.wear > 0.5 && secondSnap.wear > 0.5, "Kontaktverschleiss");
});

test("Verschleiss ab 100 fuehrt zum Ausscheiden", () => {
  const state = RaceGame.createSimulation({ seed: 19 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  state.pigs.find((pig) => pig.id === "pig-1").wear = 100;
  state.pigs.find((pig) => pig.id === "pig-1").progress = 1;
  state.pigs.find((pig) => pig.id === "pig-2").progress = 5;

  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  const dropped = snapshot.pigs.find((pig) => pig.id === "pig-1");
  assert.equal(dropped.eliminated, true);
  assert.ok(snapshot.events.some((event) => event.text.includes("scheidet aus")));
});

test("letztes verbleibendes Schwein gewinnt, wenn alle anderen ausscheiden", () => {
  const state = RaceGame.createSimulation({ seed: 23 });
  skipCountdown(state);
  for (const pig of state.pigs) {
    pig.aiTimer = 9999;
    if (pig.id !== "pig-3") {
      pig.eliminated = true;
      pig.wear = RaceGame.WEAR_MAX;
    }
  }
  state.pigs.find((pig) => pig.id === "pig-3").progress = 2;

  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.phase, "finished");
  assert.equal(snapshot.winner, "pig-3");
  assert.equal(snapshot.lastResult.reason, "alle anderen ausgeschieden");
  assert.equal(snapshot.lastResult.places[0].id, "pig-3");
});

test("erster Ueberquerer der Ziellinie gewinnt das Rennen", () => {
  const state = RaceGame.createSimulation({ seed: 29 });
  skipCountdown(state);
  isolatePair(state, "pig-2", "pig-5");
  const runner = state.pigs.find((pig) => pig.id === "pig-2");
  runner.progress = RaceGame.LAPS * FULL_TURN - 0.001;
  runner.lane = 1;
  state.pigs.find((pig) => pig.id === "pig-5").progress = 1;

  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.phase, "finished");
  assert.equal(snapshot.winner, "pig-2");
  assert.equal(snapshot.lastResult.reason, "Ziellinie");
  assert.equal(snapshot.lastResult.places[0].id, "pig-2");
  assert.equal(snapshot.lastResult.places[0].place, 1);
});

test("nach der Finished-Phase startet ein neues Rennen mit frischen Schweinen", () => {
  const state = RaceGame.createSimulation({ seed: 31 });
  skipCountdown(state);
  isolatePair(state, "pig-2", "pig-5");
  state.pigs.find((pig) => pig.id === "pig-2").progress = RaceGame.LAPS * FULL_TURN - 0.001;
  RaceGame.update(state, 0.05);
  assert.equal(RaceGame.getSnapshot(state).phase, "finished");

  advance(state, RaceGame.FINISHED_SECONDS + 0.01);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.phase, "countdown");
  assert.equal(snapshot.raceNumber, 2);
  assert.ok(snapshot.pigs.every((pig) => pig.progress <= 0 && pig.wear === 0 && !pig.eliminated && !pig.finished));
  // Rennen 2: Startspuren rotiert (pig-1 startet jetzt auf Spur 2).
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-1").lane, 2);
  assert.ok(snapshot.lastResult !== null, "Ergebnis des letzten Rennens bleibt sichtbar");
});

test("Spurwechsel nur auf freie Spuren und nicht nach Rennende", () => {
  const state = RaceGame.createSimulation({ seed: 37 });
  const pig = state.pigs.find((candidate) => candidate.id === "pig-1");

  // Spur 0 gibt es nicht.
  assert.equal(RaceGame.commandLane(state, "pig-1", -1).ok, false);
  // Spur 2 ist beim Start durch pig-2 auf gleicher Hoehe belegt.
  const blocked = RaceGame.commandLane(state, "pig-1", 1);
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /belegt/);

  // pig-2 weit voraus fahren lassen, dann ist Spur 2 frei.
  state.pigs.find((candidate) => candidate.id === "pig-2").progress = 3;
  const free = RaceGame.commandLane(state, "pig-1", 1);
  assert.equal(free.ok, true);
  assert.equal(pig.lane, 2);

  // Nach Rennende ist kein Wechsel mehr moeglich.
  state.phase = "finished";
  assert.equal(RaceGame.commandLane(state, "pig-1", -1).ok, false);
});

test("Anfeuern nur waehrend des Rennens, mit Cooldown und Beliebtheits-Boost", () => {
  const state = RaceGame.createSimulation({ seed: 41 });
  assert.equal(RaceGame.commandCheer(state, "pig-1").ok, false, "Countdown: nicht erlaubt");

  skipCountdown(state);
  for (const pig of state.pigs) {
    pig.aiTimer = 9999;
  }
  const cheered = RaceGame.commandCheer(state, "pig-1");
  assert.equal(cheered.ok, true);
  let snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-1").cheerActive, true);

  const again = RaceGame.commandCheer(state, "pig-1");
  assert.equal(again.ok, false);
  assert.match(again.reason, /erst wieder/);

  // Beliebtheit verstaerkt den Boost: pig-1 (0.9) schiebt mehr an als pig-6 (0.2).
  const boostOf = (pig) => 0.1 + pig.popularity * 0.1;
  assert.ok(boostOf(RaceGame.PIGS[0]) > boostOf(RaceGame.PIGS[5]));
});

test("Simulation ist deterministisch bei gleichem Seed", () => {
  const first = RaceGame.createSimulation({ seed: 99 });
  const second = RaceGame.createSimulation({ seed: 99 });
  for (let index = 0; index < 400; index += 1) {
    RaceGame.update(first, 0.1);
    RaceGame.update(second, 0.1);
  }
  assert.deepEqual(RaceGame.getSnapshot(first), RaceGame.getSnapshot(second));
});

test("Windschatten: Hintermann bekommt Tempo-Bonus, Fuehrender Zug", () => {
  const state = RaceGame.createSimulation({ seed: 43 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const behind = state.pigs.find((pig) => pig.id === "pig-1");
  const ahead = state.pigs.find((pig) => pig.id === "pig-2");
  behind.lane = 2;
  ahead.lane = 2;
  behind.progress = 1;
  ahead.progress = 1.1; // 0.1 rad Abstand: Windschatten-Zone
  behind.baseSpeed = 1.2; // schnellerer Hintermann: Tempodeckel wird wirksam

  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  const behindSnap = snapshot.pigs.find((pig) => pig.id === "pig-1");
  const aheadSnap = snapshot.pigs.find((pig) => pig.id === "pig-2");
  assert.equal(behindSnap.draft, RaceGame.DRAFT_BONUS, "Hintermann im Windschatten");
  assert.ok(aheadSnap.draft < 1, "Fuehrender hat Luftwiderstand");
  assert.ok(behindSnap.hindering < 1, "Tempodeckel auf gleicher Spur");
});

test("Rammen: aggressives Schwein rammt, Opfer schleudert oder scheidet aus", () => {
  const state = RaceGame.createSimulation({ seed: 47 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const rammer = state.pigs.find((pig) => pig.id === "pig-1");
  const victim = state.pigs.find((pig) => pig.id === "pig-2");
  rammer.lane = 3;
  victim.lane = 3;
  rammer.progress = 1;
  victim.progress = 1.05; // innerhalb RAM_ANGLE
  rammer.aggression = 1;
  rammer.baseSpeed = 1.25; // schnellerer Verfolger bleibt dank Deckel in Reichweite
  victim.wear = 95; // ein Rammer reicht zum Ausscheiden

  let rammed = false;
  for (let index = 0; index < 600 && !rammed; index += 1) {
    RaceGame.update(state, 0.1);
    rammed = RaceGame.getSnapshot(state).events.some((event) => event.text.includes("rammt"));
  }
  assert.ok(rammed, "Ramming tritt innerhalb von 60 s auf");
  const snapshot = RaceGame.getSnapshot(state);
  assert.ok(snapshot.events.some((event) => event.text.includes("Gelbphase")), "Gelbphase nach dem Vorfall");
  assert.ok(
    snapshot.pigs.find((pig) => pig.id === "pig-2").eliminated
      || snapshot.events.some((event) => event.text.includes("schleudert")),
    "Opfer scheidet aus oder schleudert",
  );
});

test("Ausbremsen: defensiver Fuehrender provoziert Auffahrunfall", () => {
  const state = RaceGame.createSimulation({ seed: 53 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const leader = state.pigs.find((pig) => pig.id === "pig-2");
  const follower = state.pigs.find((pig) => pig.id === "pig-1");
  leader.lane = 4;
  follower.lane = 4;
  leader.progress = 2.05;
  follower.progress = 2; // 0.05 rad Abstand: unter BRAKE_ANGLE
  leader.defense = 1;
  follower.baseSpeed = 1.05; // haelt den Abstand in der Windschatten-Zone

  let braked = false;
  for (let index = 0; index < 1200 && !braked; index += 1) {
    RaceGame.update(state, 0.1);
    braked = RaceGame.getSnapshot(state).events.some((event) => event.text.includes("bremst"));
  }
  assert.ok(braked, "Ausbremsen tritt innerhalb von 120 s auf");
  const snapshot = RaceGame.getSnapshot(state);
  assert.ok(snapshot.events.some((event) => event.text.includes("Auffahrunfall")), "Auffahrunfall bei geringem Abstand");
  assert.ok(snapshot.pigs.find((pig) => pig.id === "pig-1").wear > 0, "Verfolger hat Verschleiss");
});

test("Gelbphase nach Ausscheiden verlangsamt das Feld", () => {
  const state = RaceGame.createSimulation({ seed: 59 });
  skipCountdown(state);
  // Drei aktive Schweine, damit das Rennen nach einem Ausscheiden weiterläuft.
  for (const pig of state.pigs) {
    pig.aiTimer = 9999;
    pig.form = 1;
    pig.baseSpeed = 1;
    pig.popularity = 0;
    pig.aggression = 0;
    pig.defense = 0;
    if (!["pig-1", "pig-2", "pig-3"].includes(pig.id)) {
      pig.eliminated = true;
      pig.wear = RaceGame.WEAR_MAX;
    }
  }
  const dropped = state.pigs.find((pig) => pig.id === "pig-1");
  dropped.wear = 100;
  dropped.progress = 1;
  dropped.lane = 1;
  state.pigs.find((pig) => pig.id === "pig-2").progress = 3;
  state.pigs.find((pig) => pig.id === "pig-2").lane = 3;
  state.pigs.find((pig) => pig.id === "pig-3").progress = 5;
  state.pigs.find((pig) => pig.id === "pig-3").lane = 5;

  RaceGame.update(state, 0.05);
  let snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.cautionActive, true, "Gelbphase aktiv");
  assert.ok(snapshot.cautionLeft > 0);
  assert.ok(snapshot.events.some((event) => event.text.includes("Gelbphase")));
  assert.equal(snapshot.phase, "running", "Rennen läuft mit zwei Schweinen weiter");

  // Naechster Tick: Gelbphase verlangsamt das gesamte Feld.
  RaceGame.update(state, 0.05);
  snapshot = RaceGame.getSnapshot(state);
  for (const id of ["pig-2", "pig-3"]) {
    const pig = snapshot.pigs.find((candidate) => candidate.id === id);
    assert.ok(pig.hindering <= 0.6, `${id} wird durch Gelbphase verlangsamt`);
  }
});

test("Reserve lässt nach und zweiter Wind pusht wieder an", () => {
  const state = RaceGame.createSimulation({ seed: 61 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const pig = state.pigs.find((candidate) => candidate.id === "pig-1");
  pig.stamina = 0.3; // unter der Schwelle fuer den zweiten Wind
  state.pigs.find((candidate) => candidate.id === "pig-2").progress = 5;

  let wind = false;
  for (let index = 0; index < 3000 && !wind; index += 1) {
    RaceGame.update(state, 0.1);
    wind = RaceGame.getSnapshot(state).events.some((event) => event.text.includes("Kraft aus der Reserve"));
  }
  assert.ok(wind, "zweiter Wind tritt irgendwann auf");
  assert.ok(RaceGame.getSnapshot(state).pigs.find((candidate) => candidate.id === "pig-1").stamina > 0.3);
});

test("Kurven sind gefaehrlicher als Geraden", () => {
  assert.equal(RaceGame.inCurve(1.5), true, "Mitte der ersten Kurve");
  assert.equal(RaceGame.inCurve(1.5 + Math.PI), true, "Mitte der zweiten Kurve");
  assert.equal(RaceGame.inCurve(0), false, "Start/Ziel-Gerade");
  assert.equal(RaceGame.inCurve(Math.PI), false, "Gegengerade");
});

test("Rennen sind chaotisch: Rammen, Schleudern oder Gelbphasen kommen vor", () => {
  const state = RaceGame.createSimulation({ seed: 2027 });
  const texts = [];
  let races = 0;
  let lastRaceNumber = 1;
  for (let index = 0; index < 60 * 60 * 20 && races < 8; index += 1) {
    RaceGame.update(state, 0.1);
    const snapshot = RaceGame.getSnapshot(state);
    for (const event of snapshot.events) {
      texts.push(event.text);
    }
    if (snapshot.phase === "finished" && snapshot.raceNumber !== lastRaceNumber) {
      lastRaceNumber = snapshot.raceNumber;
      races += 1;
    }
  }
  assert.ok(races >= 6, `genug Rennen simuliert (${races})`);
  assert.ok(
    texts.some((text) => /rammt|bremst|schleudert|Gelbphase|Auffahrunfall/.test(text)),
    "Chaos-Ereignisse kommen in den Rennen vor",
  );
});

test("ueber viele Rennen scheidet regelmaessig mindestens ein Schwein aus", () => {
  const state = RaceGame.createSimulation({ seed: 2026 });
  let races = 0;
  let racesWithElimination = 0;
  let lastRaceNumber = 1;
  for (let index = 0; index < 60 * 60 * 20 && races < 12; index += 1) {
    RaceGame.update(state, 0.1);
    const snapshot = RaceGame.getSnapshot(state);
    if (snapshot.phase === "finished" && snapshot.raceNumber !== lastRaceNumber) {
      lastRaceNumber = snapshot.raceNumber;
      races += 1;
      if (snapshot.pigs.some((pig) => pig.eliminated)) {
        racesWithElimination += 1;
      }
    }
  }
  assert.ok(races >= 10, `genug Rennen simuliert (${races})`);
  assert.ok(racesWithElimination >= 3, `Ausscheiden kommt vor (${racesWithElimination}/${races})`);
});

test("boostPopularity steigert die Beliebtheit aller Schweine", () => {
  const state = RaceGame.createSimulation({ seed: 7 });
  const before = RaceGame.getSnapshot(state).pigs.map((pig) => pig.popularity);
  assert.equal(RaceGame.boostPopularity(state, 0.05).ok, true);
  const after = RaceGame.getSnapshot(state).pigs.map((pig) => pig.popularity);
  after.forEach((value, index) => {
    assert.ok(value > before[index], `${index}: Popularitaet gestiegen`);
  });
  assert.equal(RaceGame.boostPopularity(state, -1).ok, false);
  assert.equal(RaceGame.boostPopularity(state, Number.NaN).ok, false);
});

test("cautionCount zaehlt Gelbphasen des laufenden Rennens", () => {
  const state = RaceGame.createSimulation({ seed: 59 });
  skipCountdown(state);
  assert.equal(RaceGame.getSnapshot(state).cautionCount, 0);
  for (const pig of state.pigs) {
    pig.aiTimer = 9999;
    pig.form = 1;
    pig.baseSpeed = 1;
    pig.popularity = 0;
    pig.aggression = 0;
    pig.defense = 0;
    if (!["pig-1", "pig-2", "pig-3"].includes(pig.id)) {
      pig.eliminated = true;
      pig.wear = RaceGame.WEAR_MAX;
    }
  }
  const dropped = state.pigs.find((pig) => pig.id === "pig-1");
  dropped.wear = 100;
  dropped.progress = 1;
  dropped.lane = 1;
  RaceGame.update(state, 0.05);
  assert.equal(RaceGame.getSnapshot(state).cautionCount, 1, "eine Gelbphase gecountet");
});

test("Drängel-Duell: aggressiver Angreifer gewinnt die besetzte Innenbahn", () => {
  const state = RaceGame.createSimulation({ seed: 21 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const blocker = state.pigs.find((pig) => pig.id === "pig-1");
  const attacker = state.pigs.find((pig) => pig.id === "pig-2");
  blocker.lane = 2;
  blocker.progress = 1.0;
  attacker.lane = 3;
  attacker.progress = 0.8; // 0.2 rad Abstand < DUEL_WINDOW
  attacker.aggression = 1; // Desire ueber Schwelle, Duellkraft schlaegt Defense immer
  attacker.aiTimer = 0.01; // nur der Angreifer bekommt einen KI-Tick
  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.duelSeq, 1);
  assert.equal(snapshot.lastDuel.attacker, "pig-2");
  assert.equal(snapshot.lastDuel.defender, "pig-1");
  assert.equal(snapshot.lastDuel.attackerWins, true);
  assert.equal(snapshot.lastDuel.lane, 2);
  assert.equal(attacker.lane, 2, "Angreifer zieht auf die Innenbahn");
  assert.ok(blocker.stunUntil > state.time, "Blocker wird gestunnt");
  assert.ok(blocker.wear >= RaceGame.DUEL_WEAR && blocker.wear < RaceGame.DUEL_WEAR + 1, "Blocker erleidet Verschleiss");
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-2").insideBoost, true, "Inside-Boost nach dem Wechsel");
  assert.ok(snapshot.events.some((event) => event.text.includes("drängelt sich innen an")), "Drängel-Event geloggt");
});

test("Drängel-Duell: blockender Verteidiger mit starker Defense schlägt ab", () => {
  const state = RaceGame.createSimulation({ seed: 23 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const blocker = state.pigs.find((pig) => pig.id === "pig-1");
  const attacker = state.pigs.find((pig) => pig.id === "pig-2");
  blocker.lane = 2;
  blocker.progress = 1.0;
  blocker.defense = 1;
  blocker.blockUntil = state.time + 10; // blockt aktiv (BLOCK_BONUS greiftt)
  attacker.lane = 3;
  attacker.progress = 0.8;
  attacker.aggression = 0; // Desire nur ueber Rueckstand: 0.35 + 0.1 = 0.45 >= Schwelle
  attacker.aiTimer = 0.01;
  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.duelSeq, 1);
  assert.equal(snapshot.lastDuel.attackerWins, false);
  assert.equal(attacker.lane, 3, "Angreifer bleibt auf der Aussenbahn");
  assert.ok(attacker.stunUntil > state.time, "Angreifer wird gestunnt");
  assert.ok(attacker.wear >= RaceGame.DUEL_WEAR * 0.6 && attacker.wear < RaceGame.DUEL_WEAR * 0.6 + 1, "Angreifer erleidet Verschleiss");
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-1").blocking, true, "Blocker blockt weiter");
  assert.ok(snapshot.events.some((event) => event.text.includes("drängelt") && event.text.includes("ab")), "Abdräng-Event geloggt");
});

test("Fuehrendes defensives Schwein blockt die Innenbahn", () => {
  const state = RaceGame.createSimulation({ seed: 25 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const leader = state.pigs.find((pig) => pig.id === "pig-1");
  const chaser = state.pigs.find((pig) => pig.id === "pig-2");
  leader.lane = 1;
  leader.progress = 2.0; // fuehrt das Feld an
  leader.defense = 0.6;
  leader.aiTimer = 0.01;
  chaser.progress = 1.0;
  state.craftRngState = 7; // deterministischer Wurf 0.012 < 0.6 -> Event erscheint
  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-1").blocking, true);
  assert.ok(leader.blockUntil > state.time + 2, "Blockdauer aktiv");
  assert.ok(leader.blockReadyAt > state.time + 5, "Block-Cooldown gesetzt");
  assert.ok(snapshot.events.some((event) => event.text.includes("blockt die Innenbahn")), "Block-Event geloggt");
  assert.equal(snapshot.duelSeq, 0, "kein Duell beim reinen Blocken");
});

test("Freie Innenbahn: aggressives Schwein wechselt mit Inside-Boost ohne Duell", () => {
  const state = RaceGame.createSimulation({ seed: 27 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const other = state.pigs.find((pig) => pig.id === "pig-1");
  const mover = state.pigs.find((pig) => pig.id === "pig-2");
  other.lane = 1; // blockiert nicht die Zielspur 2
  other.progress = 1.0;
  mover.lane = 3;
  mover.progress = 0.8;
  mover.aggression = 0.8;
  mover.aiTimer = 0.01;
  RaceGame.update(state, 0.05);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.duelSeq, 0, "kein Duell auf freier Spur");
  assert.equal(mover.lane, 2, "Wechsel auf die freie Spur 2");
  assert.equal(snapshot.pigs.find((pig) => pig.id === "pig-2").insideBoost, true, "Inside-Boost aktiv");
  assert.ok(snapshot.events.some((event) => event.text.includes("wechselt auf Spur 2")), "Wechsel-Event geloggt");
});

test("Kampfsystem (Blocken, Drängeln, Inside-Boost) bleibt deterministisch", () => {
  const first = RaceGame.createSimulation({ seed: 31 });
  const second = RaceGame.createSimulation({ seed: 31 });
  for (const state of [first, second]) {
    for (const pig of state.pigs) {
      pig.aggression = 1;
      pig.defense = 1;
    }
  }
  advance(first, 40);
  advance(second, 40);
  const snapA = RaceGame.getSnapshot(first);
  const snapB = RaceGame.getSnapshot(second);
  assert.deepEqual(snapA, snapB);
  assert.ok(snapA.duelSeq > 0, `Duelle kommen vor (${snapA.duelSeq})`);
  assert.ok(snapA.events.some((event) => /drängelt|blockt die Innenbahn/.test(event.text)), "Kampf-Events sichtbar");
});

test("Rennen gehen ueber 4 Runden und die Siegerehrung dauert 10 Sekunden", () => {
  assert.equal(RaceGame.LAPS, 4);
  assert.equal(RaceGame.FINISHED_SECONDS, 10);
  const state = RaceGame.createSimulation({ seed: 41 });
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.laps, 4);
});

test("Werksreiter und Stufe 0 sind neutral: Faktoren exakt 1.0", () => {
  const state = RaceGame.createSimulation({ seed: 43 });
  skipCountdown(state);
  isolatePair(state, "pig-1", "pig-2");
  const pig = state.pigs.find((candidate) => candidate.id === "pig-1");
  assert.equal(pig.driverId, "driver-neutral");
  assert.equal(pig.training, 0);
  assert.equal(pig.armor, 0);
  assert.equal(pig.tires, 0);
  assert.equal(pig.engine, 0);
  // Vergleichslauf:progress nach fester Zeit mit neutralem Setup.
  const reference = RaceGame.createSimulation({ seed: 43 });
  skipCountdown(reference);
  isolatePair(reference, "pig-1", "pig-2");
  RaceGame.update(state, 0.25);
  RaceGame.update(reference, 0.25);
  assert.equal(
    RaceGame.getSnapshot(state).pigs.find((p) => p.id === "pig-1").progress,
    RaceGame.getSnapshot(reference).pigs.find((p) => p.id === "pig-1").progress,
    "Neutral-Setup veraendert das Grundverhalten nicht",
  );
});

test("setDriver waehlt Fahrer mit Eigenschaften und wirkt auf Tempo", () => {
  const state = RaceGame.createSimulation({ seed: 47 });
  // Waahrend des Countdowns erlaubt.
  const result = RaceGame.setDriver(state, "pig-1", "driver-2"); // Flinkfeder: leicht, ausdauernd
  assert.equal(result.ok, true);
  assert.equal(state.pigs.find((pig) => pig.id === "pig-1").driverId, "driver-2");
  const snapshot = RaceGame.getSnapshot(state);
  const pig = snapshot.pigs.find((p) => p.id === "pig-1");
  assert.equal(pig.driver.name, "Flinkfeder");
  assert.equal(pig.driver.weight, 0.2);

  // Unbekannte Fahrer/Schweine werden abgelehnt.
  assert.equal(RaceGame.setDriver(state, "pig-1", "gibts-nicht").ok, false);
  assert.equal(RaceGame.setDriver(state, "pig-99", "driver-1").ok, false);

  // Waahrend des Rennens wird der Wechsel nur vorgemerkt (Staging):
  // das laufende Rennen behaelt den alten Fahrer, ab dem naechsten
  // Rennen gilt der neue.
  skipCountdown(state);
  const staged = RaceGame.setDriver(state, "pig-1", "driver-1");
  assert.equal(staged.ok, true);
  assert.equal(staged.staged, true);
  assert.equal(staged.activeFromRace, 2);
  assert.equal(state.pigs.find((pig) => pig.id === "pig-1").driverId, "driver-2", "laufendes Rennen unveraendert");
  assert.equal(state.setups["pig-1"].driverId, "driver-1", "Setup vorgemerkt");

  // Leichter Reiter ist schneller: Vergleich mit Werksreiter bei sonst gleichen Bedingungen.
  const heavy = RaceGame.createSimulation({ seed: 47 });
  RaceGame.setDriver(heavy, "pig-1", "driver-1"); // Borat: schwer
  skipCountdown(heavy);
  isolatePair(heavy, "pig-1", "pig-2");
  const light = RaceGame.createSimulation({ seed: 47 });
  RaceGame.setDriver(light, "pig-1", "driver-2"); // Flinkfeder: leicht
  skipCountdown(light);
  isolatePair(light, "pig-1", "pig-2");
  RaceGame.update(heavy, 0.25);
  RaceGame.update(light, 0.25);
  const heavyProgress = RaceGame.getSnapshot(heavy).pigs.find((p) => p.id === "pig-1").progress;
  const lightProgress = RaceGame.getSnapshot(light).pigs.find((p) => p.id === "pig-1").progress;
  assert.ok(lightProgress > heavyProgress, "leichter Fahrer ist schneller als schwerer");
});

test("setModification: Stufen 0..3 und Staging ab dem naechsten Rennen", () => {
  const state = RaceGame.createSimulation({ seed: 53 });
  assert.equal(RaceGame.setModification(state, "pig-1", "training", 2).ok, true);
  assert.equal(state.pigs.find((pig) => pig.id === "pig-1").training, 2);
  assert.equal(RaceGame.setModification(state, "pig-1", "armor", 99).level, RaceGame.MOD_MAX, "gedeckelt auf 3");
  assert.equal(RaceGame.setModification(state, "pig-1", "unsinn", 1).ok, false);
  assert.equal(RaceGame.setModification(state, "pig-99", "training", 1).ok, false);

  // Training macht schneller, Panzerung langsamer (bei sonst gleichen Bedingungen).
  const fast = RaceGame.createSimulation({ seed: 53 });
  RaceGame.setModification(fast, "pig-1", "training", 3);
  skipCountdown(fast);
  isolatePair(fast, "pig-1", "pig-2");
  const slow = RaceGame.createSimulation({ seed: 53 });
  RaceGame.setModification(slow, "pig-1", "armor", 3);
  skipCountdown(slow);
  isolatePair(slow, "pig-1", "pig-2");
  RaceGame.update(fast, 0.25);
  RaceGame.update(slow, 0.25);
  const fastProgress = RaceGame.getSnapshot(fast).pigs.find((p) => p.id === "pig-1").progress;
  const slowProgress = RaceGame.getSnapshot(slow).pigs.find((p) => p.id === "pig-1").progress;
  assert.ok(fastProgress > slowProgress, "Training schneller als Panzerung");

  // Waahrend des Rennens wird die Aenderung nur vorgemerkt (Staging).
  skipCountdown(state);
  const staged = RaceGame.setModification(state, "pig-1", "training", 1);
  assert.equal(staged.ok, true);
  assert.equal(staged.staged, true);
  assert.equal(staged.activeFromRace, 2);
  assert.equal(state.pigs.find((pig) => pig.id === "pig-1").training, 2, "laufendes Rennen unveraendert");
  assert.equal(state.setups["pig-1"].training, 1, "Setup vorgemerkt");
});

test("Panzerung daempft Fremdschaden", () => {
  const armored = RaceGame.createSimulation({ seed: 59 });
  RaceGame.setModification(armored, "pig-1", "armor", 3);
  const bare = RaceGame.createSimulation({ seed: 59 });
  for (const state of [armored, bare]) {
    skipCountdown(state);
    isolatePair(state, "pig-1", "pig-2");
  }
  // Direkter Fremdschaden ueber die oeffentliche Mechanik: Rammen erzwingen.
  for (const state of [armored, bare]) {
    const leader = state.pigs.find((pig) => pig.id === "pig-1");
    const follower = state.pigs.find((pig) => pig.id === "pig-2");
    follower.aggression = 1;
    follower.ramReadyAt = 0;
    leader.progress = 1;
    follower.progress = 1 - 0.05; // in Ram-Reichweite auf gleicher Spur
    follower.lane = leader.lane;
  }
  advance(armored, 3, 0.05);
  advance(bare, 3, 0.05);
  const armoredWear = armored.pigs.find((pig) => pig.id === "pig-1").wear;
  const bareWear = bare.pigs.find((pig) => pig.id === "pig-1").wear;
  assert.ok(bareWear > 0, "ungepanzert nimmt Schaden");
  assert.ok(armoredWear < bareWear, "Panzerung daempft den Schaden");
});

test("Setup (Fahrer, Modifikationen) ueberlebt den Rennen-Wechsel", () => {
  const state = RaceGame.createSimulation({ seed: 61 });
  RaceGame.setDriver(state, "pig-3", "driver-3");
  RaceGame.setModification(state, "pig-3", "training", 2);
  RaceGame.setModification(state, "pig-3", "armor", 1);
  skipCountdown(state);
  isolatePair(state, "pig-2", "pig-5");
  state.pigs.find((pig) => pig.id === "pig-2").progress = RaceGame.LAPS * FULL_TURN - 0.001;
  RaceGame.update(state, 0.05);
  assert.equal(RaceGame.getSnapshot(state).phase, "finished");
  advance(state, RaceGame.FINISHED_SECONDS + 0.01);
  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.phase, "countdown");
  assert.equal(snapshot.raceNumber, 2);
  const pig = snapshot.pigs.find((p) => p.id === "pig-3");
  assert.equal(pig.driverId, "driver-3", "Fahrer bleibt");
  assert.equal(pig.training, 2, "Training bleibt");
  assert.equal(pig.armor, 1, "Panzerung bleibt");
  // Nach der Siegerehrung ist der Umbau wieder erlaubt.
  assert.equal(RaceGame.setDriver(state, "pig-3", "driver-5").ok, true);
});

test("Snapshot enthaelt Fahrer mit Eigenschaften und Modifikations-Stufen", () => {
  const state = RaceGame.createSimulation({ seed: 67 });
  RaceGame.setDriver(state, "pig-4", "driver-4");
  RaceGame.setModification(state, "pig-4", "armor", 2);
  const snapshot = RaceGame.getSnapshot(state);
  const pig = snapshot.pigs.find((p) => p.id === "pig-4");
  assert.equal(pig.driver.name, "Eisenklaue");
  assert.equal(pig.driver.weight, 0.8);
  assert.equal(pig.driver.strength, 0.7);
  assert.equal(pig.driver.combat, 0.8);
  assert.equal(pig.driver.endurance, 0.6);
  assert.equal(pig.armor, 2);
  assert.equal(pig.training, 0);
  assert.equal(pig.tires, 0);
  assert.equal(pig.engine, 0);
  assert.deepEqual(pig.setup, { driverId: "driver-4", training: 0, armor: 2, tires: 0, engine: 0, manual: true, strategyId: null });
  assert.equal(pig.factors.damage, 0.76, "Panzerung 2 daempft Schaden auf 0.76");
  assert.ok(RaceGame.DRIVERS.length >= 6, "Fahrer-Roster vorhanden");
  assert.deepEqual(RaceGame.MOD_KEYS, ["training", "armor", "tires", "engine"]);
});

test("Reifen schonen den Wagen, Motor erhoeht Tempo mit Mehrverschleiss", () => {
  // Reifen: weniger Verschleiss bei sonst gleichen Bedingungen.
  const bare = RaceGame.createSimulation({ seed: 71 });
  const tired = RaceGame.createSimulation({ seed: 71 });
  RaceGame.setModification(tired, "pig-1", "tires", 3);
  for (const state of [bare, tired]) {
    skipCountdown(state);
    isolatePair(state, "pig-1", "pig-2");
  }
  advance(bare, 5, 0.05);
  advance(tired, 5, 0.05);
  const bareWear = bare.pigs.find((pig) => pig.id === "pig-1").wear;
  const tiredWear = tired.pigs.find((pig) => pig.id === "pig-1").wear;
  assert.ok(tiredWear < bareWear, "Reifen reduzieren den Verschleiss");

  // Motor: mehr Tempo, dafuer mehr Verschleiss.
  const stock = RaceGame.createSimulation({ seed: 73 });
  const tuned = RaceGame.createSimulation({ seed: 73 });
  RaceGame.setModification(tuned, "pig-1", "engine", 3);
  for (const state of [stock, tuned]) {
    skipCountdown(state);
    isolatePair(state, "pig-1", "pig-2");
  }
  RaceGame.update(stock, 0.25);
  RaceGame.update(tuned, 0.25);
  const stockSnapshot = RaceGame.getSnapshot(stock).pigs.find((p) => p.id === "pig-1");
  const tunedSnapshot = RaceGame.getSnapshot(tuned).pigs.find((p) => p.id === "pig-1");
  assert.ok(tunedSnapshot.progress > stockSnapshot.progress, "Motor erhoeht das Tempo");
  assert.ok(tunedSnapshot.factors.speed > stockSnapshot.factors.speed, "Tempo-Faktor steigt");
  assert.ok(tunedSnapshot.factors.wearRate > stockSnapshot.factors.wearRate, "Verschleiss-Faktor steigt");
});

test("Vorgemerktes Setup gilt ab dem naechsten Rennen", () => {
  const state = RaceGame.createSimulation({ seed: 79 });
  skipCountdown(state);
  // Waahrend des Rennens umbauen: Fahrer, Training und Reifen vormerken.
  RaceGame.setDriver(state, "pig-1", "driver-3");
  RaceGame.setModification(state, "pig-1", "training", 3);
  RaceGame.setModification(state, "pig-1", "tires", 2);
  const livePig = state.pigs.find((pig) => pig.id === "pig-1");
  assert.equal(livePig.driverId, "driver-neutral", "laufendes Rennen behaelt den Werksreiter");
  assert.equal(livePig.training, 0, "laufendes Rennen behaelt Training 0");
  assert.equal(livePig.tires, 0, "laufendes Rennen behaelt Reifen 0");

  // Rennen beenden und Siegerehrung abwarten.
  isolatePair(state, "pig-2", "pig-5");
  state.pigs.find((pig) => pig.id === "pig-2").progress = RaceGame.LAPS * FULL_TURN - 0.001;
  RaceGame.update(state, 0.05);
  assert.equal(RaceGame.getSnapshot(state).phase, "finished");
  advance(state, RaceGame.FINISHED_SECONDS + 0.01);

  const snapshot = RaceGame.getSnapshot(state);
  assert.equal(snapshot.phase, "countdown");
  assert.equal(snapshot.raceNumber, 2);
  const pig = snapshot.pigs.find((p) => p.id === "pig-1");
  assert.equal(pig.driverId, "driver-3", "neuer Fahrer ab Rennen 2 aktiv");
  assert.equal(pig.training, 3, "Training ab Rennen 2 aktiv");
  assert.equal(pig.tires, 2, "Reifen ab Rennen 2 aktiv");
  assert.deepEqual(pig.setup, { driverId: "driver-3", training: 3, armor: 0, tires: 2, engine: 0, manual: true, strategyId: null });
});

test("Strategien: Definitionen sind vollstaendig und gueltig", () => {
  assert.ok(RaceGame.STRATEGIES.length >= 5, "mindestens fuenf Strategien");
  const ids = new Set();
  for (const strategy of RaceGame.STRATEGIES) {
    assert.ok(strategy.id && strategy.name && strategy.description, "Strategie vollstaendig");
    assert.ok(!ids.has(strategy.id), `doppelte Id ${strategy.id}`);
    ids.add(strategy.id);
    for (const key of RaceGame.MOD_KEYS) {
      const level = strategy.mods[key];
      assert.ok(Number.isInteger(level) && level >= 0 && level <= RaceGame.MOD_MAX, `${strategy.id}.${key} gueltig`);
    }
    assert.ok(Array.isArray(strategy.drivers) && strategy.drivers.length > 0, `${strategy.id} Fahrer-Pool`);
    for (const driverId of strategy.drivers) {
      assert.ok(RaceGame.DRIVERS.some((driver) => driver.id === driverId), `${strategy.id} kennt ${driverId}`);
    }
  }
  assert.ok(RaceGame.findStrategy(RaceGame.STRATEGIES[0].id), "findStrategy findet");
  assert.equal(RaceGame.findStrategy("gibts-nicht"), null, "findStrategy unbekannt -> null");
});

test("autoStrategies: wuerfelt pro Schwein eine Strategie, deterministisch pro Seed", () => {
  const first = RaceGame.createSimulation({ seed: 42, autoStrategies: true });
  const second = RaceGame.createSimulation({ seed: 42, autoStrategies: true });
  const snapA = RaceGame.getSnapshot(first);
  const snapB = RaceGame.getSnapshot(second);
  assert.deepEqual(snapA.pigs.map((pig) => pig.strategyId), snapB.pigs.map((pig) => pig.strategyId), "gleicher Seed, gleiche Wuerfe");
  for (const pig of snapA.pigs) {
    assert.ok(pig.strategyId, `${pig.name} hat eine Strategie`);
    const strategy = RaceGame.findStrategy(pig.strategyId);
    assert.ok(strategy, "Strategie aufloesbar");
    for (const key of RaceGame.MOD_KEYS) {
      assert.equal(pig[key], strategy.mods[key], `${pig.name}.${key} entspricht der Strategie`);
    }
    assert.ok(strategy.drivers.includes(pig.driverId), `${pig.name} Reiter aus dem Pool`);
    assert.equal(pig.setup.manual, false, "gewuerfelt, nicht manuell");
  }
});

test("autoStrategies: wuerfelt bei jedem neuen Rennen neu", () => {
  const state = RaceGame.createSimulation({ seed: 7, autoStrategies: true });
  const firstRoll = RaceGame.getSnapshot(state).pigs.map((pig) => pig.strategyId);
  skipCountdown(state);
  isolatePair(state, "pig-2", "pig-5");
  state.pigs.find((pig) => pig.id === "pig-2").progress = RaceGame.LAPS * FULL_TURN - 0.001;
  RaceGame.update(state, 0.05);
  assert.equal(state.phase, "finished");
  advance(state, RaceGame.FINISHED_SECONDS + 0.01);
  assert.equal(state.raceNumber, 2);
  const secondRoll = RaceGame.getSnapshot(state).pigs.map((pig) => pig.strategyId);
  assert.ok(secondRoll.every(Boolean), "alle Schweine haben wieder eine Strategie");
  assert.notDeepEqual(firstRoll, secondRoll, "neue Wuerfe im neuen Rennen");
});

test("Manuelles Setup hat Vorrang vor dem Strategie-Wurf", () => {
  const state = RaceGame.createSimulation({ seed: 3, autoStrategies: true });
  skipCountdown(state);
  RaceGame.setDriver(state, "pig-1", "driver-2");
  RaceGame.setModification(state, "pig-1", "training", 3);
  assert.equal(state.setups["pig-1"].manual, true, "als manuell markiert");
  assert.equal(state.setups["pig-1"].strategyId, null, "Strategie-Label entfernt");
  isolatePair(state, "pig-2", "pig-5");
  state.pigs.find((pig) => pig.id === "pig-2").progress = RaceGame.LAPS * FULL_TURN - 0.001;
  RaceGame.update(state, 0.05);
  advance(state, RaceGame.FINISHED_SECONDS + 0.01);
  assert.equal(state.raceNumber, 2);
  const snapshot = RaceGame.getSnapshot(state);
  const manual = snapshot.pigs.find((pig) => pig.id === "pig-1");
  assert.equal(manual.training, 3, "manuelles Training bleibt erhalten");
  assert.equal(manual.driverId, "driver-2", "manueller Reiter bleibt erhalten");
  assert.equal(manual.strategyId, null, "kein Strategie-Label bei manuellem Setup");
  const rolled = snapshot.pigs.find((pig) => pig.id === "pig-2");
  assert.ok(rolled.strategyId, "andere Schweine werden weiter gewuerfelt");
});

test("Ohne autoStrategies bleibt alles beim bisherigen Default", () => {
  const state = RaceGame.createSimulation({ seed: 5 });
  const pig = RaceGame.getSnapshot(state).pigs[0];
  assert.equal(pig.training, 0);
  assert.equal(pig.armor, 0);
  assert.equal(pig.strategyId, null);
  assert.equal(pig.setup.manual, false);
});
