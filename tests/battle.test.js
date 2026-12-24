const assert = require("node:assert/strict");
const test = require("node:test");
const Battle = require("../battle.js");
const Prime = require("../prime.js");

test("bildet Uhrzahlen und Zeiger auf Teams und Einheitentypen ab", () => {
  assert.equal(Battle.HAND_TYPES.second, "fighter");
  assert.equal(Battle.HAND_TYPES.minute, "tank");
  assert.equal(Battle.HAND_TYPES.hour, "plane");
  assert.equal(Battle.teamNumber(0), 12);
  assert.equal(Battle.teamNumber(1), 1);
  assert.equal(Battle.teamNumber(11), 11);
  assert.equal(Battle.oppositeTeam(0), 6);
  assert.equal(Battle.oppositeTeam(1), 7);
  assert.equal(Battle.oppositeTeam(6), 0);
  assert.equal(Battle.oppositeTeam(11), 5);
  assert.equal(Battle.TEAM_COLORS.length, 12);
  assert.deepEqual(Battle.basePosition(0), { x: 100, y: 22 });
  assert.deepEqual(Battle.basePosition(3), { x: 178, y: 100 });

  const game = Battle.createGame({ seed: 1 });
  game.spawn("second", 0, 1);
  game.spawn("minute", 1, 1);
  game.spawn("hour", 2, 1);
  const units = game.getSnapshot().units;
  assert.deepEqual(
    units.map((unit) => [unit.team, unit.type]),
    [[0, "fighter"], [1, "tank"], [2, "plane"]],
  );
  assert.throws(() => game.spawn("unknown", 0, 1), /Unbekannter Zeiger/);
});

test("berechnet eine faire uhrzeitabhängige Startformation für alle Teams", () => {
  assert.equal(Battle.getStartingFighterCount(0), 3);
  assert.equal(Battle.getStartingFighterCount(14), 3);
  assert.equal(Battle.getStartingFighterCount(15), 4);
  assert.equal(Battle.getStartingFighterCount(29), 4);
  assert.equal(Battle.getStartingFighterCount(30), 5);
  assert.equal(Battle.getStartingFighterCount(59), 5);
  assert.equal(Battle.getStartingFighterCount(60), 3);
  assert.equal(Battle.getStartingFighterCount(Number.NaN), 3);
});

test("balanciert Panzer und Flugzeuge gegen schnelle Bot-Kämpfer", () => {
  const { fighter, tank, plane } = Battle.UNIT_TYPES;
  assert.ok(tank.maxHp > fighter.maxHp);
  assert.ok(tank.speed < fighter.speed);
  assert.ok(tank.armor > fighter.armor);
  assert.ok(plane.speed > fighter.speed);
  assert.ok(plane.evasion < fighter.evasion);
  assert.ok(plane.limit <= tank.limit);
  assert.ok(tank.limit <= fighter.limit);
  assert.equal(fighter.evasion, 0.8);
  assert.equal(tank.evasion, 0.9);
  assert.equal(tank.armor, 0.25);
  assert.equal(plane.evasion, 0.35);
  assert.equal(plane.armor, 0);
  assert.equal(tank.shieldMaxHp, 60);
  assert.equal(tank.shieldRegenDelay, 3);
  assert.equal(tank.shieldRegen, 3);
});

test("begrenzt Einheiten pro Team und recycelt Überschuss auch bei großen Sprüngen", () => {
  const game = Battle.createGame({ seed: 2 });
  game.spawn("second", 0, 10);
  let stats = game.getStats();
  assert.equal(stats.teams[0].activeTotal, 8);
  assert.equal(stats.teams[0].spawned.fighter, 10);
  assert.equal(stats.teams[0].recycled.fighter, 2);
  assert.equal(stats.totals.recycled, 2);

  const oldestId = game.getSnapshot().units[0].id;
  game.spawn("second", 0, 1);
  const units = game.getSnapshot().units;
  assert.equal(units.length, 8);
  assert.ok(!units.some((unit) => unit.id === oldestId));

  game.spawn("second", 0, 10_000);
  stats = game.getStats();
  assert.equal(stats.teams[0].activeTotal, 8);
  assert.equal(stats.teams[0].spawned.fighter, 10_011);
  assert.equal(stats.totals.active, 8);

  game.spawn("minute", 0, 5);
  game.spawn("hour", 0, 4);
  stats = game.getStats();
  assert.equal(stats.teams[0].active.fighter, 8);
  assert.equal(stats.teams[0].active.tank, 3);
  assert.equal(stats.teams[0].active.plane, 2);
  assert.equal(stats.teams[0].activeTotal, 13);
});

test("greift jedes Team nach dem gemeinsamen Dreier-Start sein gegenüberliegendes Team an", () => {
  const game = Battle.createGame({ seed: 11 });
  game.spawn("second", 0, 1);
  game.update(0.1);
  assert.equal(game.getSnapshot().units[0].target, null);
  assert.equal(game.getSnapshot().units[0].waitingForSquad, true);

  game.spawn("second", 6, 1);
  game.update(0.1);
  let units = game.getSnapshot().units;
  assert.equal(units.find((unit) => unit.team === 0).target, null);
  assert.equal(units.find((unit) => unit.team === 6).target, null);

  game.spawn("second", 0, 2);
  game.spawn("second", 6, 2);
  game.update(0.5);
  units = game.getSnapshot().units;
  assert.ok(units.some((unit) => unit.team === 0 && unit.target
    && unit.target.kind === "unit" && unit.target.team === 6));
  assert.ok(units.some((unit) => unit.team === 6 && unit.target
    && unit.target.kind === "unit" && unit.target.team === 0));

  game.spawn("second", 1, 1);
  game.update(0.5);
  units = game.getSnapshot().units;
  assert.ok(units.some((unit) => unit.team === 0 && unit.target
    && unit.target.kind === "unit" && unit.target.team === 6));
  assert.equal(units.find((unit) => unit.team === 1).target, null);
  assert.equal(units.find((unit) => unit.team === 1).waitingForSquad, true);
});

test("hält die Paare 9 gegen 3 und 11 gegen 5 als Standardziele", () => {
  const game = Battle.createGame({ seed: 11 });
  game.spawn("second", 9, 3);
  game.spawn("second", 11, 3);
  game.update(0.1);

  const units = game.getSnapshot().units;
  assert.deepEqual(units.find((unit) => unit.team === 9).target, { kind: "base", team: 3 });
  assert.deepEqual(units.find((unit) => unit.team === 11).target, { kind: "base", team: 5 });
});

test("fängt Drittteams auf der Achse ab und hält gleichzeitig Gegenüber-Ziele", () => {
  const game = Battle.createGame({ seed: 7 });
  for (let team = 0; team < 12; team += 1) {
    game.spawn("second", team, 4);
  }
  let sawOpposite = false;
  let sawIntercept = false;

  for (let step = 0; step < 100; step += 1) {
    game.update(0.1);
    for (const unit of game.getSnapshot().units) {
      if (!unit.target || unit.target.kind !== "unit") {
        continue;
      }
      if (unit.target.team === Battle.oppositeTeam(unit.team)) {
        sawOpposite = true;
      } else {
        sawIntercept = true;
      }
    }
  }

  assert.ok(sawOpposite, "die festen Gegenüber-Paare bleiben Ziele");
  assert.ok(sawIntercept, "auch ein anderes Team auf dem Weg wird angegriffen");
});

test("fängt Gegner auf der vorwärts liegenden Achse ab", () => {
  const game = Battle.createGame({ seed: 5 });
  game.spawn("second", 0, 3);
  game.spawn("second", 3, 3);
  let crossedTargets = false;

  for (let step = 0; step < 80; step += 1) {
    game.update(0.1);
    const units = game.getSnapshot().units;
    const first = units.find((unit) => unit.team === 0);
    const second = units.find((unit) => unit.team === 3);
    if (first && second
      && first.target && first.target.kind === "unit" && first.target.team === 3
      && second.target && second.target.kind === "unit" && second.target.team === 0) {
      assert.ok(Math.abs(first.x - 100) <= 20, "Team 12 bleibt auf seiner vertikalen Achse");
      assert.ok(Math.abs(second.y - 100) <= 20, "Team 3 bleibt auf seiner horizontalen Achse");
      crossedTargets = true;
      break;
    }
  }

  assert.ok(crossedTargets, "Teams 12 und 3 binden einander auf ihren kreuzenden Achsen");
});

test("ermittelt Schüsse, Treffer, Kills und Schaden aus echten Gefechten", () => {
  const game = Battle.createGame({ seed: 42 });
  for (let index = 0; index < 4; index += 1) {
    game.spawn("second", 0, 1);
    game.spawn("second", 1, 1);
  }
  for (let step = 0; step < 1200; step += 1) {
    game.update(0.1);
  }
  const stats = game.getStats();
  assert.ok(stats.totals.shots > 0);
  assert.ok(stats.totals.hits > 0);
  assert.ok(stats.totals.kills > 0);
  assert.ok(stats.totals.damage > 0);
  assert.ok(stats.totals.accuracy > 0 && stats.totals.accuracy < 1);
  assert.equal(stats.totals.kills, stats.teams.reduce((sum, team) => sum + team.kills, 0));
});

test("erzeugt sichtbare Schuss-, Treffer- und Zerstörungseffekte mit endlicher Lebensdauer", () => {
  const game = Battle.createGame({ random: () => 0 });
  game.spawn("minute", 0, 1);
  game.spawn("second", 6, 3);
  const seen = new Set();
  let explosion = null;

  for (let step = 0; step < 1200 && !explosion; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    for (const effect of snapshot.effects) {
      seen.add(effect.kind);
      assert.ok(effect.life > 0 && effect.life <= effect.maxLife);
      assert.ok(Number.isFinite(effect.x) && Number.isFinite(effect.y));
      if (effect.kind === "explosion") {
        explosion = effect;
      }
    }
  }

  assert.ok(seen.has("muzzle"));
  assert.ok(seen.has("impact"));
  assert.ok(explosion, "ein zerstörter Kämpfer erzeugt eine Explosion");
  assert.equal(explosion.team, 6);
  assert.equal(explosion.sourceTeam, 0);
  assert.ok(explosion.size > 1);

  const breachGame = Battle.createGame({ random: () => 0 });
  breachGame.spawn("minute", 0, 1);
  let breach = null;
  for (let step = 0; step < 600 && !breach; step += 1) {
    breachGame.update(0.1);
    breach = breachGame.getSnapshot().effects.find((effect) => effect.kind === "breach") || null;
  }
  assert.ok(breach, "ein Schildbruch erzeugt eine eigene Druckwelle");
  assert.ok(breach.size > explosion.size);
});

test("starten Bots erst gemeinsam ab drei an der Basis gespawnten Bots", () => {
  for (const count of [1, 2]) {
    const game = Battle.createGame({ seed: 19 });
    game.spawn("second", 0, count);
    for (let step = 0; step < 10; step += 1) {
      game.update(0.1);
    }

    const ownBase = Battle.basePosition(0);
    for (const unit of game.getSnapshot().units) {
      assert.equal(unit.waitingForSquad, true);
      assert.equal(unit.target, null);
      assert.ok(Math.hypot(unit.x - ownBase.x, unit.y - ownBase.y) <= 10,
        `${count} Bot(s) warten an der eigenen Basis`);
    }
    assert.equal(game.getStats().totals.squadBlocked, 0);

    game.spawn("second", 0, Battle.RULES.squadSize - count);
    const beforeLaunch = new Map(game.getSnapshot().units.map((unit) => [unit.id, { x: unit.x, y: unit.y }]));
    game.update(0.5);
    const launched = game.getSnapshot().units;
    assert.equal(launched.length, Battle.RULES.squadSize);
    for (const unit of launched) {
      const previous = beforeLaunch.get(unit.id);
      assert.equal(unit.waitingForSquad, false);
      assert.deepEqual(unit.target, { kind: "base", team: 6 });
      assert.ok(Math.hypot(unit.x - previous.x, unit.y - previous.y) > 1,
        "alle drei Bots starten gemeinsam zur Gegenüber-Basis");
    }
  }
});

test("zählt für den Dreier-Start nur Bots, die noch an der Basis warten", () => {
  const game = Battle.createGame({ seed: 5 });
  game.spawn("second", 0, 3);
  game.update(1);
  const fieldIds = new Set(game.getSnapshot().units.map((unit) => unit.id));

  game.spawn("second", 0, 1);
  game.update(1);
  let snapshot = game.getSnapshot();
  const waiting = snapshot.units.filter((unit) => unit.waitingForSquad);
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0].target, null);
  assert.ok(snapshot.units.filter((unit) => fieldIds.has(unit.id))
    .every((unit) => !unit.waitingForSquad), "ausgerückte Bots zählen nicht für den Basis-Start");

  game.spawn("second", 0, 2);
  game.update(0.1);
  snapshot = game.getSnapshot();
  assert.ok(snapshot.units.every((unit) => !unit.waitingForSquad));
});

test("bots feuern erst in 3er-Gruppen, erhalten zeitgesteuert Nachschub und bündeln Fokusfeuer", () => {
  assert.equal(Battle.RULES.squadSize, 3);
  assert.equal(Battle.RULES.focusAccuracyBonus, 0.15);
  assert.equal(Battle.RULES.reinforcementInterval, 10);
  const pair = Battle.createGame({ seed: 19 });
  pair.spawn("second", 0, 2);
  pair.spawn("second", 6, 2);
  for (let step = 0; step < 50; step += 1) {
    pair.update(0.1);
  }
  assert.equal(pair.getStats().totals.squadShots, 0);
  assert.equal(pair.getStats().totals.squadBlocked, 0);
  assert.equal(pair.getStats().totals.focusShots, 0);
  assert.ok(pair.getSnapshot().units.every((unit) => unit.waitingForSquad));

  for (let step = 0; step < 60; step += 1) {
    pair.update(0.1);
  }
  const reinforced = pair.getSnapshot();
  assert.equal(reinforced.stats.teams[0].active.fighter, 3);
  assert.equal(reinforced.stats.teams[6].active.fighter, 3);
  assert.equal(reinforced.stats.teams[0].reinforcementWaves, 1);
  assert.equal(reinforced.stats.teams[6].reinforcementWaves, 1);
  assert.ok(reinforced.units.every((unit) => !unit.waitingForSquad));

  const group = Battle.createGame({ seed: 19 });
  group.spawn("second", 0, 3);
  group.spawn("second", 6, 3);
  for (let step = 0; step < 300; step += 1) {
    group.update(0.1);
  }
  assert.ok(group.getStats().totals.squadShots > 0);
  assert.ok(group.getStats().totals.focusShots > 0);
});

test("hält 3er-Gruppen bei der Wandumrundung zusammen", () => {
  for (const seed of [4, 18, 19]) {
    const game = Battle.createGame({ seed });
    game.spawn("second", 0, 3);
    game.spawn("second", 6, 3);
    for (let step = 0; step < 300; step += 1) {
      game.update(0.1);
    }
    assert.ok(game.getStats().totals.squadShots > 0, `Gruppe bleibt bei Seed ${seed} kampffähig`);
  }
});

test("flankenangriffe von hinten werden gezählt und verstärkt", () => {
  assert.equal(Battle.RULES.flankDamageBonus, 0.25);
  const game = Battle.createGame({ seed: 1 });
  game.spawn("second", 0, 3);
  game.spawn("second", 3, 3);
  game.spawn("second", 6, 3);
  for (let step = 0; step < 1200; step += 1) {
    game.update(0.1);
  }
  assert.ok(game.getStats().totals.flankingHits > 0);
});

test("Geschütztürme erfassen nahe Gegner, richten sich aus und verursachen Abwehrschaden", () => {
  const game = Battle.createGame({ random: () => 0 });
  game.spawn("second", 6, 3);
  let snapshot = null;
  let tracer = null;
  for (let step = 0; step < 100 && !tracer; step += 1) {
    game.update(0.1);
    snapshot = game.getSnapshot();
    tracer = snapshot.tracers.find((candidate) => candidate.type === "base" && candidate.team === 0) || null;
  }

  assert.ok(tracer, "der Geschützturm von Team 12 feuert auf herannahende Gegner");
  assert.equal(tracer.hit, true);
  const base = snapshot.bases[0];
  const expectedAngle = Math.atan2(tracer.y2 - base.y, tracer.x2 - base.x) * 180 / Math.PI + 90;
  assert.ok(Math.abs(base.towerAngle - expectedAngle) < 0.01, "der Turm ist auf das Ziel ausgerichtet");
  assert.ok(snapshot.stats.teams[0].shots > 0);
  assert.ok(snapshot.units.some((unit) => unit.hp < unit.maxHp), "der Turmschuss verursacht Schaden");
});

test("Bots verursachen fünf Schaden pro Basistreffer ohne ihren Einheitenschaden zu ändern", () => {
  assert.equal(Battle.UNIT_TYPES.fighter.damage, 1);
  assert.equal(Battle.UNIT_TYPES.fighter.damageToBase, 5);
  const game = Battle.createGame({ random: () => 0.5 });
  game.spawn("second", 0, 3);
  let firstDamage = null;
  for (let step = 0; step < 200 && !firstDamage; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    if (snapshot.stats.totals.baseDamage > 0) {
      firstDamage = snapshot;
    }
  }

  assert.ok(firstDamage, "die Bots treffen die Gegnerbasis");
  assert.equal(firstDamage.stats.totals.baseDamage, 15, "drei Bots verursachen je fünf Schaden");
  assert.equal(firstDamage.bases[6].hp, 75);
  assert.equal(firstDamage.stats.teams[6].damageTaken, 15);
  assert.equal(firstDamage.stats.teams[0].damageDealt, 15);
});

test("basen regenerieren nach drei Sekunden ohne Angriff und buchen Heilung", () => {
  const game = Battle.createGame({ seed: 7 });
  for (let team = 0; team < 12; team += 1) {
    game.spawn("second", team, 3);
  }
  const previous = Array(12).fill(0);
  let firstRegeneration = null;

  for (let second = 1; second <= 400 && !firstRegeneration; second += 1) {
    if (second % 5 === 0) {
      game.spawn("second", (second / 5) % 12, 1);
    }
    if (second % 300 === 0) {
      game.spawn("minute", (second / 300) % 12, 1);
    }
    for (let step = 0; step < 4; step += 1) {
      game.update(0.25);
      const snapshot = game.getSnapshot();
      for (const base of snapshot.bases) {
        if (!firstRegeneration && base.regeneration > previous[base.team]) {
          firstRegeneration = {
            delay: snapshot.stats.time - Math.max(base.lastAttacked, base.lastRecovery),
            hp: base.hp,
            maxHp: base.maxHp,
          };
        }
        previous[base.team] = base.regeneration;
      }
    }
  }

  assert.ok(firstRegeneration, "eine Basis muss im realen Kampfverlauf regenerieren");
  assert.ok(firstRegeneration.delay >= 2.999999 && firstRegeneration.delay <= 3.25);
  assert.ok(firstRegeneration.hp < firstRegeneration.maxHp);
  const totals = game.getStats().totals;
  assert.ok(totals.regeneration > 0);
  assert.ok(Math.abs(totals.healing - totals.regeneration - totals.shieldRestore
    - totals.reinforcementHealing) < 1e-8);
});

test("auch fehlgeschlagene Basisangriffe starten die Heilungspause neu", () => {
  const random = Battle.mulberry32(23);
  let forceMisses = false;
  const game = Battle.createGame({ random: () => forceMisses ? 0.999999 : random() });
  game.spawn("second", 0, 3);
  let firstAttack = null;

  for (let step = 0; step < 400 && firstAttack === null; step += 1) {
    game.update(0.1);
    const base = game.getSnapshot().bases[6];
    if (base.lastAttacked >= 0) {
      firstAttack = base.lastAttacked;
    }
  }
  assert.notEqual(firstAttack, null);

  forceMisses = true;
  const hitsBefore = game.getStats().totals.hits;
  let nextAttack = null;
  for (let step = 0; step < 150 && nextAttack === null; step += 1) {
    game.update(0.1);
    const base = game.getSnapshot().bases[6];
    if (base.lastAttacked > firstAttack) {
      nextAttack = base.lastAttacked;
    }
  }

  assert.ok(nextAttack > firstAttack);
  assert.equal(game.getStats().totals.hits, hitsBefore, "alle erzwungenen Schüsse bleiben Fehlschüsse");
});

test("zerlegt große Delta-Zeiten und ignoriert ungültige Updates", () => {
  const game = Battle.createGame({ seed: 4 });
  game.update(1);
  assert.equal(game.getStats().time, 1);
  game.update(0);
  game.update(-1);
  game.update(Number.NaN);
  assert.equal(game.getStats().time, 1);
  game.update(10);
  assert.equal(game.getStats().time, 6);
});

test("berechnet die Oberhand aus Basis- und Einheiten-HP inklusive Gleichstand", () => {
  const game = Battle.createGame({ seed: 3 });
  assert.equal(game.getStats().leader, null);
  game.spawn("hour", 0, 1);
  assert.equal(game.getStats().leader.number, 12);
  game.spawn("minute", 1, 1);
  assert.equal(game.getStats().leader.number, 1);
  const leader = game.getStats().leader;
  assert.equal(leader.power, leader.baseHp + leader.unitHp);
});

test("spawnt keine Ersatz-Bots für Teams ohne zuvor eingesetzte Kämpfer", () => {
  const game = Battle.createGame({ seed: 1 });
  game.spawn("minute", 0, 1);
  game.update(0.1);
  const stats = game.getStats();
  assert.equal(stats.totals.spawned.fighter, 0);
  assert.equal(stats.totals.reinforcementWaves, 0);
  assert.ok(stats.teams.every((team) => team.active.fighter === 0));
});

test("ersetzt verlorene Bot-Kämpfer durch zwei neue und heilt die Gegenüber-Basis voll", () => {
  assert.equal(Battle.RULES.reinforcementFighters, 2);
  const game = Battle.createGame({ seed: 1 });
  game.spawn("second", 0, 3);
  let damagedBase = null;
  for (let step = 0; step < 2400 && !damagedBase; step += 1) {
    game.update(0.1);
    const base = game.getSnapshot().bases[6];
    if (base.hp <= 60 && base.shieldDown <= 0) {
      damagedBase = base;
    }
  }
  assert.ok(damagedBase, "Team 6 wird vor dem Eliminieren der Bots beschädigt");

  game.spawn("minute", 6, 3);
  game.spawn("hour", 6, 2);
  let reinforcement = null;
  for (let step = 0; step < 1200 && !reinforcement; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    if (snapshot.stats.teams[0].reinforcementWaves > 0) {
      reinforcement = snapshot;
    }
  }

  assert.ok(reinforcement, "der Verlust aller Bots löst die Verstärkung aus");
  const reinforcedTeam = reinforcement.stats.teams[0];
  const healedBase = reinforcement.bases[6];
  assert.equal(reinforcedTeam.active.fighter, 2);
  assert.equal(reinforcedTeam.reinforcementWaves, 1);
  assert.equal(reinforcedTeam.spawned.fighter, 5);
  assert.ok(reinforcement.units.filter((unit) => unit.team === 0)
    .every((unit) => unit.waitingForSquad), "auch Ersatz-Bots warten zunächst an der Basis");
  assert.equal(healedBase.hp, healedBase.maxHp);
  assert.ok(reinforcement.stats.teams[6].reinforcementHealing > 0);
  assert.equal(reinforcement.stats.totals.reinforcementWaves, 1);
  assert.equal(reinforcement.stats.totals.reinforcementHealing,
    reinforcement.stats.teams[6].reinforcementHealing);
  assert.ok(reinforcement.stats.events.some((event) => event.kind === "reinforcement"
    && event.text.includes("2 Ersatz-Bots") && event.text.includes("voll geheilt")));
  const totals = reinforcement.stats.totals;
  assert.ok(Math.abs(totals.healing - totals.regeneration - totals.shieldRestore
    - totals.reinforcementHealing) < 1e-8);

  game.update(0.1);
  assert.equal(game.getStats().teams[0].reinforcementWaves, 1,
    "solange die zwei Ersatz-Bots leben, gibt es keine weitere Welle");
  assert.equal(game.getStats().teams[0].active.fighter, 2);
  assert.ok(game.getSnapshot().units.filter((unit) => unit.team === 0)
    .every((unit) => unit.waitingForSquad));
});

test("hält mit Radar, Prime und echten Passagen Kampf, Basiszerstörungen und Nachschub am Laufen", () => {
  const start = 1767225600;
  const game = Battle.createGame({ seed: 7 });
  for (let team = 0; team < 12; team += 1) {
    game.spawn("second", team, 3);
    game.spawn("minute", team, 1, true);
    game.spawn("hour", team, 1, true);
  }
  let firstDestruction = null;
  let shotsAt600 = 0;
  let killsAt600 = 0;
  let wavesAt600 = 0;

  for (let second = 0; second <= 900; second += 1) {
    const timestamp = start + second;
    game.updateRadarClock(timestamp);
    if (Prime.isPrime(timestamp)) {
      game.triggerPrimeExplosion(timestamp);
    }
    if (second > 0 && second % 5 === 0) {
      game.spawn("second", (second / 5) % 12, 1);
    }
    if (second > 0 && second % 60 === 0) {
      game.spawn("minute", Math.floor(second / 60) % 12, 1);
    }
    if (second > 0 && second % 300 === 0) {
      game.spawn("minute", Math.floor(second / 300) % 12, 1);
      game.spawn("hour", Math.floor(second / 300) % 12, 1);
    }
    if (second > 0) {
      for (let step = 0; step < 4; step += 1) {
        game.update(0.25);
      }
    }

    const stats = game.getStats();
    if (firstDestruction === null && stats.totals.baseDestructions > 0) {
      firstDestruction = second;
    }
    if (second === 600) {
      shotsAt600 = stats.totals.shots;
      killsAt600 = stats.totals.kills;
      wavesAt600 = stats.totals.reinforcementWaves;
    }
    if (second % 60 === 0) {
      for (const base of game.getSnapshot().bases) {
        assert.ok(base.hp >= 0 && base.hp <= base.maxHp);
      }
      for (const team of stats.teams) {
        assert.ok(team.active.fighter <= Battle.UNIT_TYPES.fighter.limit);
        assert.ok(team.active.tank <= Battle.UNIT_TYPES.tank.limit);
        assert.ok(team.active.plane <= Battle.UNIT_TYPES.plane.limit);
      }
    }
  }

  const stats = game.getStats();
  const activeFighters = stats.teams.reduce((sum, team) => sum + team.active.fighter, 0);
  assert.equal(stats.time, 900);
  assert.ok(firstDestruction !== null, "mindestens eine Basis wird im realen Ablauf zerstört");
  assert.ok(stats.totals.baseDestructions < 12, "nicht alle Basen fallen gleichzeitig");
  assert.ok(stats.teams.filter((team) => !team.destroyed).length >= 4);
  assert.ok(stats.totals.radarBaseHits > 0 && stats.totals.radarBaseDamage > 0);
  assert.ok(stats.totals.active >= 30 && activeFighters >= 24,
    "auch nach fünfzehn Minuten sind noch genügend Einheiten im Kampf");
  assert.ok(stats.totals.reinforcementWaves >= 40);
  assert.ok(stats.totals.reinforcementWaves > wavesAt600,
    "auch im letzten Drittel werden noch Bots nachgespawnt");
  assert.ok(stats.totals.shots > shotsAt600 && stats.totals.kills > killsAt600,
    "der Kampf ebbt im letzten Drittel nicht ab");
  assert.ok(stats.totals.baseDamage > stats.totals.regeneration,
    "die Heilung gleicht nicht mehr den gesamten Basis-Schaden aus");
  assert.ok(stats.totals.healing > 0);
  assert.ok(Math.abs(stats.totals.healing - stats.totals.regeneration - stats.totals.shieldRestore
    - stats.totals.reinforcementHealing) < 1e-8);
});

test("zerstört Basen mit der echten Startformation und heilt niemals unter Beschuss", () => {
  const game = Battle.createGame({ seed: 7 });
  for (let team = 0; team < 12; team += 1) {
    game.spawn("second", team, 3);
    game.spawn("minute", team, 1, true);
    game.spawn("hour", team, 1, true);
  }
  assert.equal(game.getStats().totals.active, 60);
  const previousHealing = Array.from({ length: 12 }, () => ({
    regeneration: 0,
    shieldRestore: 0,
    reinforcementHealing: 0,
  }));
  let healingUnderFire = 0;
  let firstDestruction = null;

  for (let second = 1; second <= 700 && !firstDestruction; second += 1) {
    if (second % 5 === 0) {
      game.spawn("second", (second / 5) % 12, 1);
    }
    if (second % 300 === 0) {
      game.spawn("minute", (second / 300) % 12, 1);
    }
    if (second % 60 === 0) {
      game.spawn("minute", Math.floor(second / 60) % 12, 1);
    }
    if (second % 300 === 0) {
      game.spawn("hour", Math.floor(second / 300) % 12, 1);
    }
    for (let step = 0; step < 4 && !firstDestruction; step += 1) {
      game.update(0.25);
      const snapshot = game.getSnapshot();
      for (const base of snapshot.bases) {
        const previous = previousHealing[base.team];
        const underFire = snapshot.stats.time - base.lastAttacked < Battle.RULES.baseRegenDelay;
        if (underFire && (base.regeneration > previous.regeneration
          || base.shieldRestore > previous.shieldRestore
          || base.reinforcementHealing > previous.reinforcementHealing)) {
          healingUnderFire += 1;
        }
        previousHealing[base.team] = {
          regeneration: base.regeneration,
          shieldRestore: base.shieldRestore,
          reinforcementHealing: base.reinforcementHealing,
        };
      }
      if (snapshot.bases.some((base) => base.destroyed)) {
        firstDestruction = snapshot;
      }
    }
  }

  assert.ok(firstDestruction, "die reale Startformation zerstört spätestens nach 700 Sekunden eine Basis");
  assert.equal(healingUnderFire, 0);
  assert.ok(firstDestruction.stats.totals.baseDestructions > 0);
  assert.ok(firstDestruction.stats.totals.baseExplosionDamage > 0);
  assert.equal(firstDestruction.stats.teams.reduce((sum, team) => sum + team.points, 0),
    firstDestruction.stats.totals.baseDestructions);
  assert.ok(firstDestruction.bases.filter((base) => base.destroyed).every((base) => base.hp === 0));
});

test("zerstört Basen bei 0 HP dauerhaft, explodiert wie Prime und vergibt einen Punkt", () => {
  const game = Battle.createGame({ random: () => 0 });
  game.spawn("minute", 0, 1);
  const previousHealing = Array.from({ length: 12 }, () => ({
    regeneration: 0,
    shieldRestore: 0,
    reinforcementHealing: 0,
  }));
  let healingUnderFire = 0;
  let destroyedSnapshot = null;
  for (let step = 0; step < 900 && !destroyedSnapshot; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    for (const base of snapshot.bases) {
      const previous = previousHealing[base.team];
      const underFire = snapshot.stats.time - base.lastAttacked < Battle.RULES.baseRegenDelay;
      if (underFire && (base.regeneration > previous.regeneration
        || base.shieldRestore > previous.shieldRestore
        || base.reinforcementHealing > previous.reinforcementHealing)) {
        healingUnderFire += 1;
      }
      previousHealing[base.team] = {
        regeneration: base.regeneration,
        shieldRestore: base.shieldRestore,
        reinforcementHealing: base.reinforcementHealing,
      };
    }
    if (snapshot.bases[6].destroyed) {
      destroyedSnapshot = snapshot;
    }
  }

  assert.ok(destroyedSnapshot, "der Panzer zerstört die Gegnerbasis im echten Gefecht");
  assert.equal(healingUnderFire, 0, "während Beschuss findet keine Heilung statt");
  const destroyedBase = destroyedSnapshot.bases[6];
  assert.equal(destroyedBase.hp, 0);
  assert.equal(destroyedBase.destroyed, true);
  assert.equal(destroyedBase.shieldRestore, 0);
  assert.equal(destroyedSnapshot.bases[0].points, 1);
  assert.equal(destroyedSnapshot.stats.teams[0].points, 1);
  assert.equal(destroyedSnapshot.stats.totals.baseDestructions, 1);
  assert.ok(destroyedSnapshot.stats.totals.baseExplosionDamage > 0);
  const blast = destroyedSnapshot.effects.find((effect) => effect.kind === "prime-blast");
  assert.ok(blast);
  assert.equal(blast.x, destroyedBase.x);
  assert.equal(blast.y, destroyedBase.y);
  assert.equal(blast.sourceTeam, 0);
  assert.equal(blast.innerRadius, Battle.PRIME_BLAST.innerRadius);
  assert.equal(blast.outerRadius, Battle.PRIME_BLAST.outerRadius);
  assert.ok(destroyedSnapshot.stats.events.some((event) => event.kind === "base-destroyed"
    && event.text.includes("+1 Punkt")));

  const spawnedFighters = destroyedSnapshot.stats.totals.spawned.fighter;
  game.spawn("second", 6, 3);
  game.update(5);
  game.update(5);
  const after = game.getSnapshot();
  assert.equal(after.bases[6].hp, 0, "die Ruine regeneriert nicht");
  assert.equal(after.bases[6].destroyed, true);
  assert.equal(after.bases[6].regeneration, destroyedBase.regeneration);
  assert.equal(after.bases[6].reinforcementHealing, destroyedBase.reinforcementHealing);
  assert.equal(after.bases[0].points, 1, "dieselbe Ruine gibt keinen zweiten Punkt");
  assert.equal(after.stats.totals.baseDestructions, 1);
  assert.equal(after.stats.totals.spawned.fighter, spawnedFighters, "aus einer Ruine spawnen keine Einheiten");
});

test("Panzerhüllen absorbieren normale Schüsse bevor HP-Schaden entsteht", () => {
  const game = Battle.createGame({ random: () => 0 });
  game.spawn("minute", 0, 1);
  game.spawn("minute", 6, 1);
  const initial = game.getSnapshot().units[0];
  assert.equal(initial.shieldHp, 60);
  assert.equal(initial.maxShieldHp, 60);
  assert.equal(initial.shieldDestroyed, false);
  assert.equal(initial.lastShieldAttacked, -99);

  let firstHit = null;
  let broken = null;
  let breakSnapshot = null;
  for (let step = 0; step < 900 && !broken; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    for (const unit of snapshot.units) {
      if (!firstHit && unit.shieldHp < unit.maxShieldHp) {
        firstHit = { ...unit };
      }
      if (unit.shieldDestroyed) {
        broken = { ...unit };
        breakSnapshot = snapshot;
        break;
      }
    }
  }

  assert.ok(firstHit, "ein normaler Schuss trifft zuerst die Hülle");
  assert.equal(firstHit.hp, firstHit.maxHp);
  assert.ok(firstHit.shieldHp > 0 && firstHit.shieldHp < firstHit.maxShieldHp);
  assert.ok(broken, "wiederholte Treffer brechen die Hülle vollständig");
  assert.equal(broken.shieldHp, 0);
  assert.ok(broken.hp < broken.maxHp, "nur der Restschaden erreicht die Panzer-HP");
  assert.ok(breakSnapshot.effects.some((effect) => effect.kind === "breach"));
});

test("berechnet die Prime-Radien und den abgestuften Flächenschaden", () => {
  assert.equal(Battle.PRIME_BLAST.arenaRadius, 98);
  assert.equal(Battle.PRIME_BLAST.innerRadiusRatio, 0.2);
  assert.equal(Battle.PRIME_BLAST.outerRadiusRatio, 0.4);
  assert.equal(Battle.PRIME_BLAST.innerRadius, 19.6);
  assert.equal(Battle.PRIME_BLAST.outerRadius, 39.2);
  assert.equal(Battle.PRIME_BLAST.damageRatio, 1.05);
  assert.equal(Battle.PRIME_BLAST.damage, 75.6);
  assert.equal(Battle.PRIME_BLAST.outerDamage, 37.8);
  assert.equal(Battle.getPrimeBlastDamage(0), 75.6);
  assert.equal(Battle.getPrimeBlastDamage(Battle.PRIME_BLAST.innerRadius), 75.6);
  assert.equal(Battle.getPrimeBlastDamage(Battle.PRIME_BLAST.innerRadius + 0.01), 37.8);
  assert.equal(Battle.getPrimeBlastDamage(Battle.PRIME_BLAST.outerRadius), 37.8);
  assert.equal(Battle.getPrimeBlastDamage(Battle.PRIME_BLAST.outerRadius + 0.01), 0);
  assert.equal(Battle.getPrimeBlastDamage(Number.NaN), 0);
  assert.equal(Battle.getPrimeBlastDamage(-1), 0);
});

test("teilt den Prime-Schaden an alle Figuren in beiden Zonen aus und löst nur einmal aus", () => {
  const game = Battle.createGame({ seed: 7 });
  for (let team = 0; team < 12; team += 1) {
    game.spawn("second", team, 4);
  }
  for (let step = 0; step < 30; step += 1) {
    game.update(0.1);
  }
  const before = new Map(game.getSnapshot().units.map((unit) => [unit.id, unit.hp]));
  const result = game.triggerPrimeExplosion(101);
  const after = game.getSnapshot();
  const afterUnits = new Map(after.units.map((unit) => [unit.id, unit.hp]));

  assert.ok(result.hits.length > 0);
  assert.ok(result.hits.some((hit) => hit.distance <= Battle.PRIME_BLAST.innerRadius));
  assert.ok(result.hits.some((hit) => hit.distance > Battle.PRIME_BLAST.innerRadius
    && hit.distance <= Battle.PRIME_BLAST.outerRadius));
  for (const hit of result.hits) {
    const expectedDamage = Math.min(before.get(hit.id), Battle.getPrimeBlastDamage(hit.distance));
    assert.ok(Math.abs(hit.damage - expectedDamage) < 1e-8);
    if (hit.killed) {
      assert.equal(afterUnits.has(hit.id), false);
    } else {
      assert.ok(Math.abs(afterUnits.get(hit.id) - (before.get(hit.id) - hit.damage)) < 1e-8);
    }
  }
  for (const [id, hp] of before) {
    if (!result.hits.some((hit) => hit.id === id)) {
      assert.equal(afterUnits.get(id), hp, "Einheiten außerhalb des Außenradius bleiben unverändert");
    }
  }
  assert.ok(Math.abs(result.damage - result.hits.reduce((sum, hit) => sum + hit.damage, 0)) < 1e-8);
  assert.equal(after.stats.totals.primeHits, result.hits.length);
  assert.equal(after.stats.totals.primeKills, result.kills);
  assert.ok(Math.abs(after.stats.totals.primeDamage - result.damage) < 1e-8);
  const blast = after.effects.find((effect) => effect.kind === "prime-blast");
  assert.ok(blast);
  assert.equal(blast.innerRadius, Battle.PRIME_BLAST.innerRadius);
  assert.equal(blast.outerRadius, Battle.PRIME_BLAST.outerRadius);
  assert.equal(game.triggerPrimeExplosion(101), null);
  assert.equal(game.getStats().totals.primeExplosions, 1);
});

function advanceTankToBlastDistance(game, maximumDistance) {
  for (let step = 0; step < 300; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    const tank = snapshot.units[0];
    const distance = Math.hypot(tank.x - 100, tank.y - 100);
    if (distance <= maximumDistance) {
      return { snapshot, tank, distance };
    }
  }
  assert.fail(`Panzer erreicht den Radius ${maximumDistance} nicht`);
}

test("regeneriert teilweise beschädigte Panzerhüllen erst nach drei Sekunden", () => {
  const game = Battle.createGame({ seed: 1 });
  game.spawn("minute", 0, 1);
  const { tank: before } = advanceTankToBlastDistance(game, Battle.PRIME_BLAST.outerRadius);
  const result = game.triggerPrimeExplosion(101);
  const damaged = game.getSnapshot().units[0];

  assert.equal(result.hits[0].damage, Battle.PRIME_BLAST.outerDamage);
  assert.equal(damaged.hp, before.hp);
  assert.ok(Math.abs(damaged.shieldHp - (before.maxShieldHp - Battle.PRIME_BLAST.outerDamage)) < 1e-8);
  assert.equal(damaged.shieldDestroyed, false);

  let regenerated = null;
  let regenerationDelay = null;
  for (let step = 0; step < 50 && !regenerated; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    const tank = snapshot.units[0];
    if (tank.shieldHp > damaged.shieldHp) {
      regenerated = tank;
      regenerationDelay = snapshot.stats.time - damaged.lastShieldAttacked;
    }
  }

  assert.ok(regenerated, "die Hülle regeneriert nach der Wartezeit");
  assert.ok(regenerationDelay >= 2.999999 && regenerationDelay <= 3.25);
  assert.equal(regenerated.hp, damaged.hp);
  assert.equal(regenerated.shieldDestroyed, false);
  assert.ok(regenerated.shieldRegeneration > 0);
});

test("verliert vollständig gebrochene Panzerhüllen dauerhaft auch nach Prime-Schaden", () => {
  const game = Battle.createGame({ seed: 1 });
  game.spawn("minute", 0, 1);
  const { tank: before } = advanceTankToBlastDistance(game, Battle.PRIME_BLAST.innerRadius);
  const result = game.triggerPrimeExplosion(101);
  const damaged = game.getSnapshot().units[0];

  assert.ok(Math.abs(result.hits[0].damage - Battle.PRIME_BLAST.damage) < 1e-8);
  assert.equal(damaged.shieldHp, 0);
  assert.equal(damaged.shieldDestroyed, true);
  assert.ok(damaged.hp < before.hp, "nur der Restschaden nach dem Hüllenbruch erreicht die HP");
  const hpAtBreak = damaged.hp;

  for (let step = 0; step < 50; step += 1) {
    game.update(0.1);
  }
  const after = game.getSnapshot().units.find((unit) => unit.id === damaged.id);
  assert.ok(after);
  assert.equal(after.shieldHp, 0);
  assert.equal(after.shieldDestroyed, true);
  assert.equal(after.shieldRegeneration, 0);
  assert.equal(after.hp, hpAtBreak);
});

test("berechnet den Prime-Countdown aus dem bekannten nächsten Prime-Timestamp", () => {
  const game = Battle.createGame({ seed: 1 });
  game.setPrimeTimer(107, 101);
  game.updatePrimeClock(103.25);
  assert.deepEqual(game.getSnapshot().prime, {
    currentTimestamp: 103.25,
    nextPrime: 107,
    lastExplosionTimestamp: null,
    explosions: 0,
    secondsRemaining: 3.75,
  });
});

test("blockiert Schusslinien und hält alle Einheitentypen berührungsfrei vom Prime-Wall fern", () => {
  assert.equal(Battle.PRIME_BLAST.wallRadius, 10);
  assert.equal(Battle.PRIME_BLAST.wallClearance, 1);
  assert.equal(Battle.PRIME_BLAST.wallVoltage, 10000);
  assert.equal(Battle.isShotBlockedByPrimeWall({ x: 80, y: 100 }, { x: 120, y: 100 }), true);
  assert.equal(Battle.isShotBlockedByPrimeWall({ x: 80, y: 80 }, { x: 120, y: 80 }), false);

  const game = Battle.createGame({ seed: 19 });
  for (const team of [0, 6]) {
    game.spawn("second", team, 3);
    game.spawn("minute", team, 2);
    game.spawn("hour", team, 2);
  }
  let minimumClearance = Infinity;
  for (let step = 0; step < 1200; step += 1) {
    game.update(0.1);
    const snapshot = game.getSnapshot();
    for (const unit of snapshot.units) {
      const clearance = Math.hypot(unit.x - 100, unit.y - 100)
        - Battle.PRIME_BLAST.wallRadius - Battle.UNIT_TYPES[unit.type].radius;
      minimumClearance = Math.min(minimumClearance, clearance);
      assert.ok(clearance >= Battle.PRIME_BLAST.wallClearance - 1e-8,
        `${unit.type} berührt die Prime-Wand`);
    }
    for (const tracer of snapshot.tracers) {
      assert.equal(Battle.isShotBlockedByPrimeWall(
        { x: tracer.x1, y: tracer.y1 },
        { x: tracer.x2, y: tracer.y2 },
      ), false, "kein Tracer darf durch die Prime-Wand verlaufen");
    }
  }
  assert.ok(minimumClearance < Battle.PRIME_BLAST.wallClearance + 2,
    "die Einheiten kommen knapp heran und umrunden die Wand tatsächlich");
});

test("Prime-Treffer bleiben trotz der undurchdringlichen Wand in beiden Zonen möglich", () => {
  const game = Battle.createGame({ seed: 7 });
  for (let team = 0; team < 12; team += 1) {
    game.spawn("second", team, 4);
  }
  for (let step = 0; step < 30; step += 1) {
    game.update(0.1);
  }
  for (const unit of game.getSnapshot().units) {
    assert.ok(Math.hypot(unit.x - 100, unit.y - 100)
      >= Battle.PRIME_BLAST.wallRadius + Battle.PRIME_BLAST.wallClearance
      + Battle.UNIT_TYPES[unit.type].radius - 1e-8);
  }
  const result = game.triggerPrimeExplosion(101);
  assert.ok(result.hits.some((hit) => hit.distance <= Battle.PRIME_BLAST.innerRadius));
  assert.ok(result.hits.some((hit) => hit.distance > Battle.PRIME_BLAST.innerRadius
    && hit.distance <= Battle.PRIME_BLAST.outerRadius));
});

test("haelt Team-Kills als geordneten Feed fuer den Erster-Kill-Markt fest", () => {
  const game = Battle.createGame({ seed: 42 });
  for (let index = 0; index < 4; index += 1) {
    game.spawn("second", 0, 1);
    game.spawn("second", 1, 1);
  }
  for (let step = 0; step < 1200; step += 1) {
    game.update(0.1);
  }
  const snapshot = game.getSnapshot();
  const stats = game.getStats();
  assert.ok(snapshot.killSeq > 0, "Team-Kills wurden gefeedet");
  assert.ok(snapshot.killFeed.length > 0 && snapshot.killFeed.length <= 32);
  // Sequenzen streng aufsteigend, Teams als Base-Nummern 1..12.
  for (let index = 1; index < snapshot.killFeed.length; index += 1) {
    assert.ok(snapshot.killFeed[index].seq > snapshot.killFeed[index - 1].seq,
      "Feed-Reihenfolge entspricht der Kill-Reihenfolge");
  }
  for (const entry of snapshot.killFeed) {
    assert.ok(entry.team >= 1 && entry.team <= 12, "Team als Base-Nummer");
    assert.ok(Number.isFinite(entry.total) && entry.total >= 1, "totals-Vergleichswert");
  }
  // Nur zuordenbare Team-Kills zaehlen: killSeq deckt sich mit den Team-Kills.
  assert.equal(snapshot.killSeq, stats.teams.reduce((sum, team) => sum + team.kills, 0));
  assert.ok(snapshot.killSeq <= stats.totals.kills);
  // totals-Vergleichswerte steigen monoton und bleiben unter totals.kills
  // (teamlose Kills aus Radar/Prime erhoehen totals.kills ohne Feed-Eintrag).
  let previousTotal = 0;
  for (const entry of snapshot.killFeed) {
    assert.ok(entry.total > previousTotal, "totals-Vergleichswert steigt monoton");
    assert.ok(entry.total <= stats.totals.kills, "Vergleichswert bleibt im totals-Rahmen");
    previousTotal = entry.total;
  }
});
