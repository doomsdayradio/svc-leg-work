const test = require("node:test");
const assert = require("node:assert/strict");
const KillCoinGame = require("../killcoin.js");
const KillCoinView = require("../killcoin-view.js");

// Zufall mit vorgegebener Wertefolge (danach wird der letzte Wert wiederholt).
function seqRandom(values) {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

// Deterministischer LCG fuer Verteilungs-Tests.
function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test("decidePath: eine 50/50-Entscheidung pro Nagelreihe", () => {
  const path = KillCoinGame.decidePath(lcg(42));
  assert.equal(path.decisions.length, KillCoinGame.ROWS);
  for (const decision of path.decisions) {
    assert.ok(decision === "L" || decision === "R");
  }
  assert.ok(path.side === "left" || path.side === "right");
});

test("decidePath: alle links landet links, alle rechts landet rechts", () => {
  const left = KillCoinGame.decidePath(() => 0.1);
  assert.deepEqual(left.decisions, Array(KillCoinGame.ROWS).fill("L"));
  assert.equal(left.side, "left");
  assert.equal(left.wedge, null);

  const right = KillCoinGame.decidePath(() => 0.9);
  assert.deepEqual(right.decisions, Array(KillCoinGame.ROWS).fill("R"));
  assert.equal(right.side, "right");
  assert.equal(right.wedge, null);
});

test("decidePath: ausgeglichener Pfad kippt an der Messerspitze 50/50", () => {
  // Explizit gerade Zeilenzahl (10): 5x R, 5x L -> Endposition exakt in der
  // Mitte. Das Spiel laeuft mit ROWS=11 (ungerade), deshalb rows hier
  // explizit uebergeben.
  const EVEN_ROWS = 10;
  const balanced = Array.from({ length: EVEN_ROWS }, (_, index) => (index % 2 === 0 ? 0.9 : 0.1));
  const wedgeLeft = KillCoinGame.decidePath(seqRandom([...balanced, 0.1]), EVEN_ROWS);
  assert.equal(wedgeLeft.wedge, "L");
  assert.equal(wedgeLeft.side, "left");

  const wedgeRight = KillCoinGame.decidePath(seqRandom([...balanced, 0.9]), EVEN_ROWS);
  assert.equal(wedgeRight.wedge, "R");
  assert.equal(wedgeRight.side, "right");
});

test("decidePath: Langzeitverteilung ist exakt 50/50", () => {
  const random = lcg(1234567);
  const coins = 20000;
  let left = 0;
  for (let index = 0; index < coins; index += 1) {
    if (KillCoinGame.decidePath(random).side === "left") {
      left += 1;
    }
  }
  const share = left / coins;
  assert.ok(share > 0.49 && share < 0.51, `Links-Anteil ${share} ausserhalb 49-51 %`);
});

test("pathWaypoints: Start oben, Nagelkontakte, Behaelter unten", () => {
  const path = KillCoinGame.decidePath(() => 0.1); // alle links
  const points = KillCoinGame.pathWaypoints(path);
  // 1 Start + ROWS Nagelkontakte + Austritt + Behaelterboden.
  assert.equal(points.length, KillCoinGame.ROWS + 3);
  assert.deepEqual(points[0], { x: 0, y: -1.2 });
  // Reihe r wird bei x = -r/2 getroffen (immer links abprallend).
  assert.deepEqual(points[1], { x: 0, y: 0 });
  assert.deepEqual(points[2], { x: -0.5, y: 1 });
  assert.deepEqual(points[KillCoinGame.ROWS], { x: -(KillCoinGame.ROWS - 1) / 2, y: KillCoinGame.ROWS - 1 });
  // Austritt nach der letzten Reihe: x = rights - ROWS/2 (hier: alle links).
  assert.deepEqual(points[KillCoinGame.ROWS + 1], { x: -KillCoinGame.ROWS / 2, y: KillCoinGame.ROWS });
  // Behaelterboden auf der linken Seite.
  const last = points[points.length - 1];
  assert.equal(last.y, KillCoinGame.ROWS + 1.4);
  assert.ok(last.x < 0);
});

test("pathWaypoints: Mittiger Austritt kippt in den Behaelter der Wedge-Seite", () => {
  // Explizit gerade Zeilenzahl (10), damit der Austritt exakt mittig liegt.
  const EVEN_ROWS = 10;
  const balanced = Array.from({ length: EVEN_ROWS }, (_, index) => (index % 2 === 0 ? 0.9 : 0.1));
  const left = KillCoinGame.pathWaypoints(KillCoinGame.decidePath(seqRandom([...balanced, 0.1]), EVEN_ROWS));
  assert.deepEqual(left[left.length - 2], { x: 0, y: EVEN_ROWS });
  assert.equal(left[left.length - 1].x, -1);

  const right = KillCoinGame.pathWaypoints(KillCoinGame.decidePath(seqRandom([...balanced, 0.9]), EVEN_ROWS));
  assert.equal(right[right.length - 1].x, 1);
});

test("decidePath: bei ungerader Zeilenzahl (ROWS=11) ist die exakte Mitte nicht erreichbar", () => {
  assert.equal(KillCoinGame.ROWS % 2, 1, "ROWS ist ungerade");
  const random = lcg(987654321);
  for (let index = 0; index < 500; index += 1) {
    const path = KillCoinGame.decidePath(random);
    assert.equal(path.wedge, null, "kein Wedge bei ungerader Zeilenzahl");
    assert.ok(path.side === "left" || path.side === "right");
    const points = KillCoinGame.pathWaypoints(path);
    const exit = points[points.length - 2];
    assert.notEqual(exit.x, 0, "Austritt liegt nie exakt mittig");
  }
});

test("samplePath: Endpunkte, ballistischer Bogen und Positionsstetigkeit", () => {
  const waypoints = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }];
  const start = KillCoinGame.samplePath(waypoints, 0);
  assert.equal(start.x, 0);
  assert.equal(start.y, 0);
  assert.equal(start.done, false);

  const end = KillCoinGame.samplePath(waypoints, 1);
  assert.ok(Math.abs(end.x - 2) < 1e-9, `end.x=${end.x}`);
  assert.ok(Math.abs(end.y - 2) < 1e-9, `end.y=${end.y}`);
  assert.equal(end.done, true);

  // Unterwegs liegt der Coin auf der Ballistik (freier Fall aus der Ruhe im
  // ersten Segment): x linear, y quadratisch in der lokalen Zeit.
  const mid = KillCoinGame.samplePath(waypoints, 0.25);
  assert.equal(mid.segment, 0);
  assert.ok(mid.u > 0 && mid.u < 1);
  assert.ok(Math.abs(mid.x - mid.u) < 1e-9, "x linear im Segment");
  assert.ok(mid.y > 0 && mid.y < 1, `y=${mid.y} zwischen den Wegpunkten`);
  assert.ok(mid.speed > 0, "Geschwindigkeit wird gemeldet");
  assert.equal(mid.dirX, 1, "Flugrichtung rechts");

  // Positionsstetigkeit an der Segmentgrenze (kein Teleportieren am Nagel —
  // nur die Geschwindigkeit aendert sich dort sprunghaft, wie beim Aufprall).
  const table = KillCoinGame.segmentPhysics(waypoints);
  assert.ok(table.total > 0);
  const boundary = table.segments[0].t / table.total;
  const before = KillCoinGame.samplePath(waypoints, boundary - 0.001);
  const after = KillCoinGame.samplePath(waypoints, boundary + 0.001);
  assert.ok(Math.abs(before.y - after.y) < 0.05, `Sprung y ${before.y} -> ${after.y}`);
  assert.ok(Math.abs(before.x - after.x) < 0.05, `Sprung x ${before.x} -> ${after.x}`);

  // Clipping ausserhalb 0..1.
  assert.equal(KillCoinGame.samplePath(waypoints, -5).done, false);
  assert.equal(KillCoinGame.samplePath(waypoints, 99).done, true);
});

test("segmentPhysics: Hüpfer dauern laenger als freier Fall, frontale Treffer kosten mehr", () => {
  // Freier Fall ueber eine Reihe aus der Ruhe.
  const free = KillCoinGame.segmentPhysics([{ x: 0, y: 0 }, { x: 0, y: 1 }]);
  assert.ok(free.segments[0].t > 0);
  assert.equal(free.segments[0].hopV, 0, "Start aus der Ruhe");

  // Gleiche Fallhoehe, aber mit Hüpfer nach dem ersten Kontakt: das Segment
  // dauert spuerbar laenger (der Coin steigt erst und wird dabei langsamer).
  const hopping = KillCoinGame.segmentPhysics([
    { x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 2 }, { x: 1.5, y: 3 },
  ]);
  assert.ok(hopping.segments[1].hopV > 0, "nach dem ersten Kontakt huepft der Coin");
  assert.ok(hopping.segments[1].t > free.segments[0].t,
    "Hüpfer-Segment dauert laenger als freier Fall");

  // Streifender Treffer (Richtung behaelt) vs. frontaler Treffer (Richtungs-
  // umkehr): der frontale Kontakt hat den groesseren Ablenkwinkel und laesst
  // weniger Hüpfer uebrig.
  const glancing = KillCoinGame.segmentPhysics([
    { x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 2 }, { x: 1.5, y: 3 },
  ]);
  const frontal = KillCoinGame.segmentPhysics([
    { x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 2 }, { x: -0.5, y: 3 },
  ]);
  assert.ok(glancing.segments[0].deflect < frontal.segments[0].deflect,
    "Richtungsuumkehr hat groesseren Ablenkwinkel");
  assert.ok(glancing.segments[1].hopV > frontal.segments[1].hopV,
    "streifender Treffer huepft hoeher als frontaler");
});

test("FALL_SECONDS ist flotter (6 s) und die Normierung haelt landsAt stabil", () => {
  assert.equal(KillCoinGame.FALL_SECONDS, 6);
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  KillCoinGame.tick(state, 1000);
  assert.equal(state.activeCoin.landsAt, 1000 + 6);
  // samplePath endet exakt am letzten Wegpunkt (Normierung auf FALL_SECONDS).
  const coin = state.activeCoin;
  const end = KillCoinGame.samplePath(coin.waypoints, 1);
  const last = coin.waypoints[coin.waypoints.length - 1];
  assert.ok(Math.abs(end.x - last.x) < 1e-9 && Math.abs(end.y - last.y) < 1e-9,
    "Endposition trifft den Behaelter exakt");
  // Unterwegs variiert das Tempo: die Segmentdauern sind nicht alle gleich.
  const table = KillCoinGame.segmentPhysics(coin.waypoints);
  const durations = table.segments.map((segment) => segment.t);
  const min = Math.min(...durations);
  const max = Math.max(...durations);
  assert.ok(max > min * 1.15, `Tempo variiert (${min.toFixed(3)}..${max.toFixed(3)} s)`);
});

test("tick: Initialisierung spawnt den ersten Coin sofort", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  const events = KillCoinGame.tick(state, 1000);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "spawn");
  assert.equal(events[0].at, 1000);
  assert.equal(events[0].number, 1);
  assert.equal(events[0].side, "left");
  assert.equal(state.activeCoin.landsAt, 1000 + KillCoinGame.FALL_SECONDS);
  assert.equal(state.nextSpawnAt, 1000 + KillCoinGame.COIN_INTERVAL);
});

test("tick: Coin landet nach der Falldauer und erzeugt Statistiken", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  KillCoinGame.tick(state, 1000);
  assert.deepEqual(KillCoinGame.tick(state, 1005), []);
  const events = KillCoinGame.tick(state, 1006);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "land");
  assert.equal(events[0].at, 1006);
  assert.equal(events[0].side, "left");
  assert.equal(state.activeCoin, null);
  assert.equal(state.leftCount, 1);
  assert.equal(state.rightCount, 0);
  assert.equal(state.results.length, 1);
  assert.deepEqual(state.results[0], { number: 1, side: "left", at: 1006 });
  assert.equal(state.streakSide, "left");
  assert.equal(state.streakCount, 1);
});

test("tick: neuer Coin alle 30 Sekunden im Raster", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  KillCoinGame.tick(state, 1000); // Spawn #1 bei 1000
  KillCoinGame.tick(state, 1006); // Landung #1
  const spawn2 = KillCoinGame.tick(state, 1030);
  assert.equal(spawn2.length, 1);
  assert.equal(spawn2[0].type, "spawn");
  assert.equal(spawn2[0].number, 2);
  assert.equal(spawn2[0].at, 1030);
  KillCoinGame.tick(state, 1036); // Landung #2
  const spawn3 = KillCoinGame.tick(state, 1060);
  assert.equal(spawn3[0].number, 3);
  assert.equal(spawn3[0].at, 1060);
});

test("tick: nach langer Abwesenheit kein Burst, ein Coin startet sofort", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  KillCoinGame.tick(state, 1000); // Spawn #1
  // Tab war 1000 s weg: Landung #1 und genau ein neuer Spawn jetzt.
  const events = KillCoinGame.tick(state, 2000);
  const types = events.map((event) => event.type);
  assert.deepEqual(types, ["land", "spawn"]);
  const spawn = events.find((event) => event.type === "spawn");
  assert.equal(spawn.at, 2000);
  assert.equal(state.nextSpawnAt, 2000 + KillCoinGame.COIN_INTERVAL);
  assert.equal(state.coinNumber, 2);
});

test("tick: Serien zaehlen gleiche Seiten in Folge", () => {
  // Coin 1+2 links (je ROWSx 0.1), Coin 3 rechts (ROWSx 0.9), danach weiter
  // rechts (seqRandom wiederholt den letzten Wert).
  const values = [
    ...Array(KillCoinGame.ROWS).fill(0.1),
    ...Array(KillCoinGame.ROWS).fill(0.1),
    ...Array(KillCoinGame.ROWS).fill(0.9),
  ];
  const state = KillCoinGame.createKillCoinGame(seqRandom(values));
  let time = 1000;
  KillCoinGame.tick(state, time);
  for (let coin = 1; coin <= 3; coin += 1) {
    time += KillCoinGame.FALL_SECONDS;
    KillCoinGame.tick(state, time); // Landung
    time = state.nextSpawnAt;
    KillCoinGame.tick(state, time); // naechster Spawn
  }
  assert.equal(state.leftCount, 2);
  assert.equal(state.rightCount, 1);
  assert.equal(state.streakSide, "right");
  assert.equal(state.streakCount, 1);
  assert.deepEqual(state.results.map((result) => result.side), ["right", "left", "left"]);
});

test("getSnapshot: leerer Zustand vor dem ersten Tick", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  const snapshot = KillCoinGame.getSnapshot(state, 1000);
  assert.equal(snapshot.phase, "idle");
  assert.equal(snapshot.activeCoin, null);
  assert.equal(snapshot.total, 0);
  assert.equal(snapshot.leftShare, null);
  assert.equal(snapshot.nextCoinIn, null);
  assert.equal(snapshot.lastResult, null);
});

test("getSnapshot: fallender Coin mit Progress und Countdown", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  KillCoinGame.tick(state, 1000);
  const snapshot = KillCoinGame.getSnapshot(state, 1003);
  assert.equal(snapshot.phase, "falling");
  assert.equal(snapshot.activeCoin.number, 1);
  assert.equal(snapshot.activeCoin.progress, 0.5);
  assert.equal(snapshot.activeCoin.side, "left");
  assert.equal(snapshot.activeCoin.waypoints.length, KillCoinGame.ROWS + 3);
  assert.equal(snapshot.nextCoinIn, KillCoinGame.COIN_INTERVAL - 3);
});

test("View: Countdown bleibt während des Coin-Falls sichtbar", () => {
  const nodes = {
    "#killcoin-stage": {},
    "#killcoin-countdown": { hidden: true },
    "#killcoin-countdown-label": { textContent: "" },
    "#killcoin-countdown-value": { textContent: "" },
    "#killcoin-countdown-fill": { style: {} },
  };
  const document = { querySelector: (selector) => nodes[selector] || null };
  const view = KillCoinView.createKillCoinView({ document });
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  KillCoinGame.tick(state, 1000);

  view.render(KillCoinGame.getSnapshot(state, 1003));
  assert.equal(nodes["#killcoin-countdown"].hidden, false);
  assert.equal(nodes["#killcoin-countdown-value"].textContent, "27 s");

  KillCoinGame.tick(state, 1006);
  view.render(KillCoinGame.getSnapshot(state, 1006));
  assert.equal(nodes["#killcoin-countdown"].hidden, false);
  assert.equal(nodes["#killcoin-countdown-value"].textContent, "24 s");
});

test("getSnapshot: nach Landung zaehlen Anteile und Historie", () => {
  const values = [...Array(8).fill(0.1), ...Array(8).fill(0.9)];
  const state = KillCoinGame.createKillCoinGame(seqRandom(values));
  KillCoinGame.tick(state, 1000);
  KillCoinGame.tick(state, 1006); // Landung #1 links
  KillCoinGame.tick(state, 1030); // Spawn #2 rechts
  KillCoinGame.tick(state, 1036); // Landung #2 rechts
  const snapshot = KillCoinGame.getSnapshot(state, 1040);
  assert.equal(snapshot.phase, "idle");
  assert.equal(snapshot.total, 2);
  assert.equal(snapshot.leftCount, 1);
  assert.equal(snapshot.rightCount, 1);
  assert.equal(snapshot.leftShare, 0.5);
  assert.equal(snapshot.lastResult.number, 2);
  assert.equal(snapshot.lastResult.side, "right");
  assert.equal(snapshot.results.length, 2);
  assert.equal(snapshot.streakSide, "right");
  assert.equal(snapshot.streakCount, 1);
  assert.equal(snapshot.nextCoinIn, 1060 - 1040);
});

test("tick: jeder gelandete Coin bleibt in der landed-Liste liegen", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  assert.deepEqual(state.landed, []);
  KillCoinGame.tick(state, 1000); // Spawn #1
  KillCoinGame.tick(state, 1006); // Landung #1
  KillCoinGame.tick(state, 1030); // Spawn #2
  KillCoinGame.tick(state, 1036); // Landung #2
  assert.equal(state.landed.length, 2);
  assert.deepEqual(state.landed[0], { number: 1, side: "left", at: 1006 });
  assert.deepEqual(state.landed[1], { number: 2, side: "left", at: 1036 });

  const snapshot = KillCoinGame.getSnapshot(state, 1040);
  assert.equal(snapshot.landed.length, 2);
  assert.equal(snapshot.landed[1].number, 2);
  // Snapshot-Kopie ist unabhaengig vom Zustand.
  snapshot.landed.push({ number: 99, side: "right", at: 1 });
  assert.equal(state.landed.length, 2);
});

test("landed-Liste ist auf LANDED_LIMIT gedeckelt (aelteste fliegen raus)", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  let time = 1000;
  for (let coin = 1; coin <= KillCoinGame.LANDED_LIMIT + 5; coin += 1) {
    KillCoinGame.tick(state, time); // Spawn
    time += KillCoinGame.FALL_SECONDS;
    KillCoinGame.tick(state, time); // Landung
    time = state.nextSpawnAt;
  }
  assert.equal(state.landed.length, KillCoinGame.LANDED_LIMIT);
  assert.equal(state.landed[0].number, 6, "die fuenf aeltesten sind raus");
  assert.equal(state.landed[state.landed.length - 1].number, KillCoinGame.LANDED_LIMIT + 5);
  // Statistiken zaehlen trotzdem alles.
  assert.equal(state.leftCount, KillCoinGame.LANDED_LIMIT + 5);
});

test("stackLayout: Saeulen zu je STACK_SIZE, dann neue Saeule daneben", () => {
  assert.equal(KillCoinGame.STACK_SIZE, 10);
  const landed = [];
  for (let number = 1; number <= 25; number += 1) {
    landed.push({ number, side: number % 2 === 0 ? "right" : "left", at: number });
  }
  const slots = KillCoinGame.stackLayout(landed);
  assert.equal(slots.length, 25);

  // Linke Seite: Coins 1,3,5,...,25 (13 Stueck) -> Saeule 0 Level 0-9,
  // Saeule 1 Level 0-2.
  const left = slots.filter((slot) => slot.side === "left");
  assert.equal(left.length, 13);
  assert.deepEqual(
    left.map((slot) => [slot.column, slot.level]),
    [
      [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
      [0, 5], [0, 6], [0, 7], [0, 8], [0, 9],
      [1, 0], [1, 1], [1, 2],
    ],
  );
  assert.equal(left[0].number, 1);
  assert.equal(left[12].number, 25);

  // Rechte Seite zaehlt unabhaengig: 12 Stueck -> Saeule 0 voll, Saeule 1 mit 2.
  const right = slots.filter((slot) => slot.side === "right");
  assert.equal(right.length, 12);
  assert.deepEqual([right[10].column, right[10].level], [1, 0]);
  assert.deepEqual([right[11].column, right[11].level], [1, 1]);
});

test("stackLayout: robuste Eingabe und eigene stackSize", () => {
  assert.deepEqual(KillCoinGame.stackLayout([]), []);
  assert.deepEqual(KillCoinGame.stackLayout(null), []);
  const slots = KillCoinGame.stackLayout([
    { number: 1, side: "links" }, // ungueltige Seite fliegt raus
    null,
    { number: 2, side: "left" },
    { number: 3, side: "left" },
    { number: 4, side: "left" },
  ], 2);
  assert.equal(slots.length, 3);
  assert.deepEqual(slots.map((slot) => [slot.column, slot.level]), [[0, 0], [0, 1], [1, 0]]);
});

test("nailBend: krumme Naegel sind spiegel-symmetrisch, Mitte und Reihe 0 gerade", () => {
  let crooked = 0;
  for (let row = 0; row < KillCoinGame.ROWS; row += 1) {
    for (let index = 0; index <= row; index += 1) {
      const bend = KillCoinGame.nailBend(row, index);
      assert.ok(bend === -1 || bend === 0 || bend === 1, `ungueltige Biegung ${bend}`);
      assert.equal(bend + 0, -KillCoinGame.nailBend(row, row - index) + 0, `Symmetrie (${row},${index})`);
      if (bend !== 0) {
        crooked += 1;
      }
    }
    if (row % 2 === 0) {
      assert.equal(KillCoinGame.nailBend(row, row / 2), 0, `Mittelnagel Reihe ${row} gerade`);
    }
  }
  assert.equal(KillCoinGame.nailBend(0, 0), 0, "erste Reihe gerade");
  assert.ok(crooked > 0, "mindestens ein krummer Nagel vorhanden");
});

test("krumme Naegel lenken 66/33 in ihre Bierichtung", () => {
  // Ersten krummen Nagel finden.
  let target = null;
  for (let row = 1; row < KillCoinGame.ROWS && !target; row += 1) {
    for (let index = 0; index <= row; index += 1) {
      const bend = KillCoinGame.nailBend(row, index);
      if (bend !== 0) {
        target = { row, index, bend };
        break;
      }
    }
  }
  assert.ok(target, "krummer Nagel vorhanden");
  const { row, index, bend } = target;
  // Steering: genau `index` Rechts-Entscheidungen vor der Zielreihe, damit
  // der Coin den Nagel (row, index) trifft. 0.9/0.1 liegen ausserhalb der
  // Bias-Fenster und sind daher deterministisch.
  const steering = [...Array(index).fill(0.9), ...Array(row - index).fill(0.1)];
  const withBend = bend > 0 ? "R" : "L";
  // Wert 0.5 liegt in beiden Bias-Fenstern -> Entscheidung folgt der Biegung.
  const path = KillCoinGame.decidePath(seqRandom([...steering, 0.5]));
  assert.equal(path.decisions[row], withBend, "0.5 folgt der Bierichtung");
  // Statistik: 4000 Wuerfe am Nagel -> Anteil mit der Biegung ~0.66.
  const random = lcg(987654321);
  const trials = 4000;
  let withCount = 0;
  for (let trial = 0; trial < trials; trial += 1) {
    const trialPath = KillCoinGame.decidePath(seqRandom([...steering, random()]));
    if (trialPath.decisions[row] === withBend) {
      withCount += 1;
    }
  }
  const share = withCount / trials;
  assert.ok(share > 0.63 && share < 0.69, `Bias-Anteil ${share} ausserhalb 63-69 %`);
});

test("Nagel-Statistik: leerer Zustand hat keine Kontakte", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  const snap = KillCoinGame.getSnapshot(state, 1000);
  assert.equal(snap.nailStats.totals.hits, 0);
  assert.equal(snap.nailStats.matchShare, null);
  assert.deepEqual(snap.nailStats.nails, []);
});

test("Nagel-Statistik: alle Links treffen in jeder Reihe Nagel 0 und passen zum Ziel", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.1);
  KillCoinGame.tick(state, 1000); // Spawn #1
  KillCoinGame.tick(state, 1006); // Landung #1 (links)
  const snap = KillCoinGame.getSnapshot(state, 1010);
  assert.equal(snap.nailStats.totals.hits, KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.left, KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.right, 0);
  assert.equal(snap.nailStats.totals.match, KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.mismatch, 0);
  assert.equal(snap.nailStats.matchShare, 1);
  assert.equal(snap.nailStats.nails.length, KillCoinGame.ROWS);
  for (const entry of snap.nailStats.nails) {
    assert.equal(entry.index, 0, `Reihe ${entry.row} trifft Nagel 0`);
    assert.equal(entry.hits, 1);
    assert.equal(entry.left, 1);
    assert.equal(entry.right, 0);
    assert.equal(entry.match, 1);
    assert.equal(entry.mismatch, 0);
    assert.equal(entry.bend, KillCoinGame.nailBend(entry.row, 0));
  }
});

test("Nagel-Statistik: alle Rechts — Nagelindex waechst pro Reihe", () => {
  const state = KillCoinGame.createKillCoinGame(() => 0.9);
  KillCoinGame.tick(state, 1000);
  KillCoinGame.tick(state, 1006); // Landung #1 (rechts)
  const snap = KillCoinGame.getSnapshot(state, 1010);
  assert.equal(snap.nailStats.totals.right, KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.left, 0);
  assert.equal(snap.nailStats.totals.match, KillCoinGame.ROWS);
  snap.nailStats.nails.forEach((entry, row) => {
    assert.equal(entry.row, row);
    assert.equal(entry.index, row, `Reihe ${row} trifft Nagel ${row}`);
    assert.equal(entry.right, 1);
  });
});

test("Nagel-Statistik: zwei Coins akkumulieren, Mittelnagel der Reihe 0 doppelt", () => {
  const values = [...Array(11).fill(0.1), ...Array(11).fill(0.9)];
  let i = 0;
  const state = KillCoinGame.createKillCoinGame(() => values[i++ % values.length]);
  KillCoinGame.tick(state, 1000); // Spawn #1 (alle L)
  KillCoinGame.tick(state, 1006); // Landung #1 links
  KillCoinGame.tick(state, 1030); // Spawn #2 (alle R)
  KillCoinGame.tick(state, 1036); // Landung #2 rechts
  const snap = KillCoinGame.getSnapshot(state, 1040);
  assert.equal(snap.nailStats.totals.hits, 2 * KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.left, KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.right, KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.match, 2 * KillCoinGame.ROWS);
  assert.equal(snap.nailStats.totals.mismatch, 0);
  assert.equal(snap.nailStats.matchShare, 1);
  // 11 + 11 Kontakte auf 21 verschiedene Naegel (Reihe 0 / Nagel 0 doppelt).
  assert.equal(snap.nailStats.nails.length, 2 * KillCoinGame.ROWS - 1);
  const shared = snap.nailStats.nails.find((entry) => entry.row === 0 && entry.index === 0);
  assert.ok(shared, "Geteilter Nagel vorhanden");
  assert.equal(shared.hits, 2);
  assert.equal(shared.left, 1);
  assert.equal(shared.right, 1);
  assert.equal(shared.match, 2);
  for (const entry of snap.nailStats.nails) {
    assert.equal(entry.hits, entry.left + entry.right, "L+R = Treffer");
    assert.equal(entry.hits, entry.match + entry.mismatch, "Match+Mismatch = Treffer");
  }
});

test("Nagel-Statistik: stimmt mit manuell aus decidePath abgeleiteten Werten ueberein", () => {
  const values = [0.1, 0.9, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6, 0.15, 0.85, 0.25, 0.75, 0.35, 0.65, 0.45, 0.55, 0.05, 0.95, 0.22, 0.78, 0.33, 0.66];
  let i = 0;
  const state = KillCoinGame.createKillCoinGame(() => values[i++ % values.length]);
  // Erwartung aus decidePath mit identischer Zufallsfolge ableiten.
  let j = 0;
  const expected = KillCoinGame.decidePath(() => values[j++ % values.length]);
  KillCoinGame.tick(state, 1000); // Spawn verbraucht ROWS Zufallswerte
  KillCoinGame.tick(state, 1006); // Landung
  const snap = KillCoinGame.getSnapshot(state, 1010);
  const expectedNails = new Map();
  let rights = 0;
  for (let row = 0; row < expected.decisions.length; row += 1) {
    const key = `${row}:${rights}`;
    const dir = expected.decisions[row];
    const entry = expectedNails.get(key) || { hits: 0, left: 0, right: 0, match: 0, mismatch: 0 };
    entry.hits += 1;
    if (dir === "R") {
      entry.right += 1;
    } else {
      entry.left += 1;
    }
    if ((dir === "R") === (expected.side === "right")) {
      entry.match += 1;
    } else {
      entry.mismatch += 1;
    }
    expectedNails.set(key, entry);
    if (dir === "R") {
      rights += 1;
    }
  }
  assert.equal(snap.nailStats.totals.hits, expected.decisions.length);
  assert.equal(snap.nailStats.nails.length, expectedNails.size);
  for (const entry of snap.nailStats.nails) {
    const exp = expectedNails.get(`${entry.row}:${entry.index}`);
    assert.ok(exp, `Nagel ${entry.row}:${entry.index} erwartet`);
    assert.equal(entry.hits, exp.hits);
    assert.equal(entry.left, exp.left);
    assert.equal(entry.right, exp.right);
    assert.equal(entry.match, exp.match);
    assert.equal(entry.mismatch, exp.mismatch);
    assert.equal(entry.bend, KillCoinGame.nailBend(entry.row, entry.index));
  }
  const totalMatch = [...expectedNails.values()].reduce((sum, entry) => sum + entry.match, 0);
  assert.equal(snap.nailStats.totals.match, totalMatch);
  assert.equal(snap.nailStats.matchShare, totalMatch / expected.decisions.length);
});
