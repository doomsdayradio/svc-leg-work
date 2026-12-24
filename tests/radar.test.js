const assert = require("node:assert/strict");
const test = require("node:test");
const Battle = require("../battle.js");

function distance(first, second) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

test("radar rotiert in fünf Sekunden und die Radar-Bombe hat halben Schaden", () => {
  assert.equal(Battle.RADAR.rotationSeconds, 5);
  assert.equal(Battle.RADAR.fuseSeconds, 2.5);
  assert.equal(Battle.RADAR_BLAST.innerRadius, Battle.PRIME_BLAST.innerRadius);
  assert.equal(Battle.RADAR_BLAST.outerRadius, Battle.PRIME_BLAST.outerRadius);
  assert.equal(Battle.RADAR_BLAST.damage, Battle.PRIME_BLAST.damage / 2);
  assert.equal(Battle.RADAR_BLAST.outerDamage, Battle.PRIME_BLAST.outerDamage / 2);
  assert.equal(Battle.RADAR_BLAST.baseDamageRatio, 0.25);
  assert.equal(Battle.getRadarBlastDamage(0), 37.8);
  assert.equal(Battle.getRadarBlastDamage(Battle.RADAR_BLAST.innerRadius + 0.01), 18.9);
  assert.equal(Battle.getRadarBlastDamage(Battle.RADAR_BLAST.outerRadius + 0.01), 0);

  const game = Battle.createGame({ seed: 1 });
  game.update(2.5);
  assert.equal(game.getSnapshot().radar.angle, 180);
  game.update(2.5);
  assert.equal(game.getSnapshot().radar.angle, 0);
  assert.equal(game.getSnapshot().radar.revolution, 1);
});

test("Uhrwerte erzeugen genau einen Wellen-Trigger pro Fenster und Abstände von 5 bis 30 Sekunden", () => {
  assert.equal(Battle.RADAR.waveIntervalSeconds, 2.5);
  assert.deepEqual(Battle.RADAR_WAVE, ["bomb", "health", "health", "health", "bomb", "health"]);
  assert.deepEqual(Battle.RADAR_DEPLOY_LIMITS, { bomb: 1, health: 2 });
  const start = 1767225600;
  const deploys = [];
  const windows = new Map();
  for (let timestamp = start; timestamp < start + 2 * 86400; timestamp += 1) {
    const event = Battle.getRadarClockEvent(timestamp);
    const radius = Math.hypot(event.x - 100, event.y - 100);
    assert.ok(radius >= Battle.RADAR.minimumRadius - 1e-8 && radius <= Battle.RADAR.maximumRadius + 1e-8);
    if (!event.due) {
      continue;
    }
    windows.set(event.windowStart, (windows.get(event.windowStart) || 0) + 1);
    deploys.push(event.windowStart + (Math.floor(event.offset / 5) + 1) * 5);
  }

  assert.ok(windows.size > 100);
  assert.ok([...windows.values()].every((count) => count === 1));
  const gaps = deploys.slice(1).map((timestamp, index) => timestamp - deploys[index]);
  assert.ok(Math.min(...gaps) >= 5);
  assert.ok(Math.max(...gaps) <= 30);
});

test("Deploy erfolgt zyklusgenau mit maximal einer Bombe und zwei Health pro Umdrehung", () => {
  const game = Battle.createGame({ seed: 1 });
  game.scheduleRadarDrop("bomb", Battle.basePosition(0));
  game.scheduleRadarDrop("bomb", Battle.basePosition(6));
  game.scheduleRadarDrop("health", Battle.basePosition(3));
  game.scheduleRadarDrop("health", Battle.basePosition(4));
  game.scheduleRadarDrop("health", Battle.basePosition(5));
  game.update(4.9);
  assert.equal(game.getSnapshot().radar.drops.length, 0);

  game.update(0.1);
  let snapshot = game.getSnapshot();
  assert.equal(snapshot.radar.angle, 0);
  assert.equal(snapshot.radar.drops.length, 3);
  assert.equal(snapshot.radar.drops.filter((drop) => drop.kind === "bomb").length, 1);
  assert.equal(snapshot.radar.drops.filter((drop) => drop.kind === "health").length, 2);
  assert.equal(snapshot.radar.drops.find((drop) => drop.kind === "bomb").remaining, 2.5);
  assert.equal(snapshot.stats.totals.radarBombsDeployed, 1);
  assert.equal(snapshot.stats.totals.radarHealthDeployed, 2);

  game.update(2.5);
  snapshot = game.getSnapshot();
  assert.equal(snapshot.radar.angle, 180);
  assert.equal(snapshot.stats.totals.radarExplosions, 1);
  assert.equal(snapshot.radar.drops.some((drop) => drop.kind === "bomb"), false);
  assert.equal(snapshot.radar.drops.filter((drop) => drop.kind === "health").length, 2);
  assert.ok(snapshot.effects.some((effect) => effect.kind === "radar-blast"));

  game.update(2.5);
  snapshot = game.getSnapshot();
  assert.equal(snapshot.radar.angle, 0);
  assert.equal(snapshot.stats.totals.radarBombsDeployed, 2);
  assert.equal(snapshot.stats.totals.radarHealthDeployed, 3);
  assert.equal(snapshot.radar.drops.filter((drop) => drop.kind === "bomb").length, 1);
  assert.equal(snapshot.radar.drops.filter((drop) => drop.kind === "health").length, 3);
});

test("Radar-Drops werden auf den spielfähigen Ring außerhalb des Mittelzauns begrenzt", () => {
  const game = Battle.createGame({ seed: 1 });
  game.scheduleRadarDrop("health", { x: 100, y: 100 });
  game.update(5);
  let drop = game.getSnapshot().radar.drops[0];
  assert.ok(Math.abs(distance(drop, { x: 100, y: 100 }) - Battle.RADAR.minimumRadius) < 1e-8);

  game.scheduleRadarDrop("health", { x: 1000, y: 100 });
  game.update(5);
  drop = game.getSnapshot().radar.drops.at(-1);
  assert.ok(Math.abs(distance(drop, { x: 100, y: 100 }) - Battle.RADAR.maximumRadius) < 1e-8);
  assert.throws(() => game.scheduleRadarDrop("health", { x: Number.NaN, y: 100 }), /endliche/);
  assert.throws(() => game.scheduleRadarDrop("unknown", { x: 100, y: 22 }), /Unbekannter/);
});

test("Bots meiden eine Radar-Bombe und werden durch die Flucht nicht getroffen", () => {
  const game = Battle.createGame({ random: () => 0.5 });
  game.spawn("second", 0, 2);
  const bombPosition = Battle.basePosition(0);
  game.scheduleRadarDrop("bomb", bombPosition);
  game.update(5);
  const bombId = game.getSnapshot().radar.drops.find((drop) => drop.kind === "bomb").id;
  const before = game.getSnapshot().units.map((unit) => ({
    id: unit.id,
    distance: distance(unit, bombPosition),
    avoidingBombId: unit.avoidingBombId,
  }));
  assert.ok(before.every((unit) => unit.avoidingBombId === bombId),
    "wartende Bots aktivieren nachweislich die Bombenvermeidung");

  game.update(0.5);
  const during = game.getSnapshot().units;
  for (const unit of during) {
    const previous = before.find((candidate) => candidate.id === unit.id);
    assert.ok(distance(unit, bombPosition) > previous.distance, "Bot vergrößert den Abstand zur Bombe");
  }

  game.update(2);
  const snapshot = game.getSnapshot();
  assert.equal(snapshot.stats.totals.radarExplosions, 1);
  assert.equal(snapshot.stats.totals.radarHits, 0);
});

test("eine Radar-Explosion verletzt auch schwere Einheiten mit halbem Schaden", () => {
  const game = Battle.createGame({ random: () => 0.5 });
  game.scheduleRadarDrop("bomb", Battle.basePosition(0));
  game.update(4.9);
  game.spawn("minute", 0, 1);
  game.update(2.6);
  const snapshot = game.getSnapshot();
  const tank = snapshot.units.find((unit) => unit.type === "tank");

  assert.equal(snapshot.stats.totals.radarExplosions, 1);
  assert.equal(snapshot.stats.totals.radarHits, 1);
  assert.equal(snapshot.stats.totals.radarDamage, Battle.RADAR_BLAST.damage);
  assert.equal(tank.shieldHp, tank.maxShieldHp - Battle.RADAR_BLAST.damage);
  assert.equal(tank.hp, tank.maxHp);
});

test("Radar-Bomben verursachen reduzierten Basen-Schaden in beiden Blast-Zonen", () => {
  const inner = Battle.createGame({ seed: 1 });
  inner.scheduleRadarDrop("bomb", Battle.basePosition(0));
  inner.update(5);
  inner.update(2.5);
  const innerSnapshot = inner.getSnapshot();
  const innerDamage = Battle.RADAR_BLAST.damage * Battle.RADAR_BLAST.baseDamageRatio;
  assert.ok(Math.abs(innerSnapshot.bases[0].hp - (Battle.BASE_MAX_HP - innerDamage)) < 1e-8);
  assert.equal(innerSnapshot.bases[0].lastAttacked, 7.5);
  assert.equal(innerSnapshot.stats.totals.radarBaseHits, 1);
  assert.equal(innerSnapshot.stats.totals.radarBaseDamage, innerDamage);
  assert.equal(innerSnapshot.stats.totals.baseDamage, innerDamage);
  assert.equal(innerSnapshot.stats.totals.radarDamage, 0, "Basen-Schaden wird separat gebucht");

  const outer = Battle.createGame({ seed: 1 });
  const origin = Battle.basePosition(0);
  outer.scheduleRadarDrop("bomb", {
    x: origin.x,
    y: origin.y + Battle.RADAR_BLAST.innerRadius + 1,
  });
  outer.update(5);
  outer.update(2.5);
  const outerSnapshot = outer.getSnapshot();
  const outerDamage = Battle.RADAR_BLAST.outerDamage * Battle.RADAR_BLAST.baseDamageRatio;
  assert.ok(Math.abs(outerSnapshot.bases[0].hp - (Battle.BASE_MAX_HP - outerDamage)) < 1e-8);
  assert.equal(outerSnapshot.stats.totals.radarBaseHits, 1);
  assert.equal(outerSnapshot.stats.totals.radarBaseDamage, outerDamage);
});

test("wiederholte Radar-Treffer zerstören eine Basis und geben dem Gegenüber einen Punkt", () => {
  const game = Battle.createGame({ seed: 1 });
  for (let index = 0; index < 10; index += 1) {
    game.scheduleRadarDrop("bomb", Battle.basePosition(0));
    game.update(5);
  }
  game.update(2.5);
  const snapshot = game.getSnapshot();
  assert.equal(snapshot.bases[0].hp, 0);
  assert.equal(snapshot.bases[0].destroyed, true);
  assert.equal(snapshot.bases[6].points, 1);
  assert.equal(snapshot.stats.totals.radarExplosions, 10);
  assert.equal(snapshot.stats.totals.radarBaseHits, 10);
  assert.ok(snapshot.stats.totals.radarBaseDamage >= Battle.BASE_MAX_HP);
  assert.equal(snapshot.stats.totals.baseDestructions, 1);
  assert.ok(snapshot.effects.some((effect) => effect.kind === "prime-blast"
    && effect.x === snapshot.bases[0].x && effect.y === snapshot.bases[0].y));
});

test("Health-Pakete heilen einen beschädigten Bot vollständig auf", () => {
  const game = Battle.createGame({ random: () => 0.5 });
  game.spawn("second", 0, 1);
  game.spawn("second", 6, 3);
  let damaged = null;
  for (let step = 0; step < 300 && !damaged; step += 1) {
    game.update(0.1);
    damaged = game.getSnapshot().units.find((unit) => unit.team === 0 && unit.hp < unit.maxHp) || null;
  }
  assert.ok(damaged, "der wartende Bot wird vor dem Health-Drop beschädigt");
  game.scheduleRadarDrop("health", damaged);

  let snapshot = null;
  let hpBeforePickup = damaged.hp;
  for (let step = 0; step < 80; step += 1) {
    const current = game.getSnapshot().units.find((unit) => unit.id === damaged.id);
    hpBeforePickup = current ? current.hp : hpBeforePickup;
    game.update(0.1);
    snapshot = game.getSnapshot();
    if (snapshot.stats.totals.radarHealthPacks > 0) {
      break;
    }
  }
  const healed = snapshot.units.find((unit) => unit.id === damaged.id);
  assert.equal(snapshot.stats.totals.radarHealthPacks, 1);
  assert.equal(snapshot.stats.totals.radarHealthHealing, healed.maxHp - hpBeforePickup);
  assert.ok(snapshot.stats.totals.radarHealthHealing > 0);
  assert.equal(healed.hp, healed.maxHp);
  assert.equal(snapshot.radar.drops.some((drop) => drop.kind === "health"), false);
});

test("ausgerückte Bots bewegen sich aktiv auf Health-Pakete zu", () => {
  const game = Battle.createGame({ random: () => 0 });
  game.spawn("second", 0, 3);
  let damaged = null;
  for (let step = 0; step < 300 && !damaged; step += 1) {
    game.update(0.1);
    damaged = game.getSnapshot().units.find((unit) => unit.hp < unit.maxHp) || null;
  }
  assert.ok(damaged);
  game.scheduleRadarDrop("health", { x: damaged.x + 40, y: damaged.y });

  let snapshot = null;
  for (let step = 0; step < 80; step += 1) {
    game.update(0.1);
    snapshot = game.getSnapshot();
    if (snapshot.radar.drops.some((drop) => drop.kind === "health")) {
      break;
    }
  }
  const health = snapshot.radar.drops.find((drop) => drop.kind === "health");
  assert.ok(health, "das Health-Paket wird revealed");
  const before = Math.min(...snapshot.units.filter((unit) => unit.hp < unit.maxHp)
    .map((unit) => distance(unit, health)));

  game.update(0.5);
  snapshot = game.getSnapshot();
  const remaining = snapshot.radar.drops.find((drop) => drop.kind === "health");
  const after = remaining
    ? Math.min(...snapshot.units.filter((unit) => unit.hp < unit.maxHp)
      .map((unit) => distance(unit, remaining)))
    : 0;
  assert.ok(after < before, "mindestens ein beschädigter Bot verkürzt den Abstand zum Health-Paket");
});

test("Bots fliehen auch am Arenarand seitlich aus der Blast-Zone", () => {
  const game = Battle.createGame({ random: () => 0.75 });
  game.spawn("second", 0, 2);
  const bombPosition = Battle.basePosition(0);
  game.scheduleRadarDrop("bomb", bombPosition);
  game.update(5);
  const bombId = game.getSnapshot().radar.drops[0].id;
  const before = game.getSnapshot().units.map((unit) => distance(unit, bombPosition));
  assert.ok(game.getSnapshot().units.every((unit) => unit.avoidingBombId === bombId));

  game.update(0.5);
  const during = game.getSnapshot().units;
  during.forEach((unit, index) => {
    assert.ok(distance(unit, bombPosition) > before[index]);
    assert.ok(distance(unit, { x: 100, y: 100 }) <= 94 + 1e-8);
  });
  game.update(2);
  assert.equal(game.getStats().totals.radarHits, 0);
});

test("die äußere Radar-Zone verteilt 18,9 Schaden an eine Einheit", () => {
  const control = Battle.createGame({ random: () => 0.5 });
  control.update(4.9);
  control.spawn("minute", 0, 1);
  control.update(2.6);
  const predicted = control.getSnapshot().units[0];

  const game = Battle.createGame({ random: () => 0.5 });
  game.update(4.9);
  game.spawn("minute", 0, 1);
  game.scheduleRadarDrop("bomb", { x: predicted.x, y: predicted.y + 25 });
  game.update(2.6);
  const snapshot = game.getSnapshot();
  const tank = snapshot.units[0];
  assert.equal(snapshot.stats.totals.radarDamage, Battle.RADAR_BLAST.outerDamage);
  assert.equal(tank.shieldHp, tank.maxShieldHp - Battle.RADAR_BLAST.outerDamage);
});

test("Uhr-Ticks erzeugen Wellen mit zwei Bomben und vier Health ohne Duplikate", () => {
  const start = 1767225600;
  const game = Battle.createGame({ seed: 1 });
  game.updateRadarClock(start);
  let due = start;
  while (!Battle.getRadarClockEvent(due).due) {
    due += 1;
  }
  const event = game.updateRadarClock(due);
  assert.equal(event.due, true);
  assert.equal(game.updateRadarClock(due), null);
  for (let index = 0; index < 7; index += 1) {
    game.update(2.5);
  }
  let snapshot = game.getSnapshot();
  assert.equal(snapshot.stats.time, 17.5);
  assert.equal(snapshot.stats.totals.radarBombsDeployed, 2);
  assert.equal(snapshot.stats.totals.radarHealthDeployed, 4);
  assert.equal(snapshot.stats.totals.radarExplosions, 2);
  assert.equal(snapshot.radar.drops.filter((drop) => drop.kind === "health").length, 3,
    "das erste Health-Paket ist bei genau zehn Sekunden bereits verfallen");
  assert.equal(snapshot.radar.drops.some((drop) => drop.kind === "bomb"), false);

  let nextDue = due + 1;
  while (!Battle.getRadarClockEvent(nextDue).due) {
    nextDue += 1;
  }
  game.updateRadarClock(nextDue);
  for (let index = 0; index < 6; index += 1) {
    game.update(2.5);
  }
  snapshot = game.getSnapshot();
  assert.equal(snapshot.stats.time, 32.5);
  assert.equal(snapshot.stats.totals.radarBombsDeployed, 4);
  assert.equal(snapshot.stats.totals.radarHealthDeployed, 8);
  assert.equal(snapshot.stats.totals.radarExplosions, 4);
  assert.equal(game.updateRadarClock(nextDue), null);

  const skipped = Battle.createGame({ seed: 1 });
  skipped.updateRadarClock(start);
  const caughtUp = skipped.updateRadarClock(start + 120);
  assert.ok(caughtUp);
  for (let index = 0; index < 7; index += 1) {
    skipped.update(2.5);
  }
  const caughtSnapshot = skipped.getSnapshot();
  assert.equal(caughtSnapshot.stats.totals.radarBombsDeployed, 2);
  assert.equal(caughtSnapshot.stats.totals.radarHealthDeployed, 4);
  assert.equal(caughtSnapshot.stats.totals.radarExplosions, 2);
  assert.equal(skipped.updateRadarClock(start + 120), null);
  skipped.update(5);
  assert.equal(skipped.getStats().totals.radarBombsDeployed, 2);
  assert.equal(skipped.getStats().totals.radarHealthDeployed, 4);
});

test("Wellen verteilen sechs Drops zeitlich und räumlich gleichmäßig", () => {
  const start = 1767225600;
  const game = Battle.createGame({ seed: 1 });
  game.updateRadarClock(start);
  let due = start;
  while (!Battle.getRadarClockEvent(due).due) {
    due += 1;
  }
  game.updateRadarClock(due);
  const deployed = new Map();
  const seenEffects = new Set();
  const explosionAngles = [];

  for (let index = 0; index < 7; index += 1) {
    game.update(2.5);
    const snapshot = game.getSnapshot();
    for (const drop of snapshot.radar.drops) {
      if (!deployed.has(drop.id)) {
        deployed.set(drop.id, { ...drop, angle: snapshot.radar.angle });
      }
    }
    for (const effect of snapshot.effects) {
      if (effect.kind === "radar-blast" && !seenEffects.has(effect.id)) {
        seenEffects.add(effect.id);
        explosionAngles.push(snapshot.radar.angle);
      }
    }
  }

  const drops = [...deployed.values()].sort((first, second) => first.deployAt - second.deployAt);
  assert.equal(drops.length, 6);
  assert.deepEqual(drops.map((drop) => drop.kind), Battle.RADAR_WAVE);
  assert.deepEqual(drops.map((drop) => drop.deployAt), [5, 7.5, 10, 12.5, 15, 17.5]);
  assert.deepEqual(drops.map((drop) => drop.angle), [0, 180, 0, 180, 0, 180]);
  assert.deepEqual(explosionAngles, [180, 180]);
  for (let index = 1; index < drops.length; index += 1) {
    assert.ok(Math.abs(drops[index].deployAt - drops[index - 1].deployAt
      - Battle.RADAR.waveIntervalSeconds) < 1e-8);
  }

  const angles = drops.map((drop) => (Math.atan2(drop.x - 100, 100 - drop.y) * 180 / Math.PI + 360) % 360)
    .sort((first, second) => first - second);
  const gaps = angles.slice(1).map((angle, index) => angle - angles[index]);
  gaps.push(angles[0] + 360 - angles.at(-1));
  assert.ok(gaps.every((gap) => Math.abs(gap - 60) < 1e-6), `Winkelabstände: ${gaps}`);
  const radii = drops.map((drop) => distance(drop, { x: 100, y: 100 }));
  assert.ok(radii.every((radius) => radius >= Battle.RADAR.minimumRadius
    && radius <= Battle.RADAR.maximumRadius));
  assert.equal(new Set(radii.map((radius) => radius.toFixed(6))).size, 6);
});

test("Health-Pakete verfallen zehn Sekunden nach dem Deploy nicht schon in der Warteschlange", () => {
  const game = Battle.createGame({ seed: 1 });
  game.scheduleRadarDrop("health", Battle.basePosition(0));
  game.update(2.5);
  assert.equal(game.getSnapshot().radar.drops.length, 0);
  game.update(2.5);

  let drop = game.getSnapshot().radar.drops[0];
  assert.equal(Battle.RADAR.healthLifetimeSeconds, 10);
  assert.equal(drop.deployAt, 5);
  assert.equal(drop.expiresAt, 15);
  assert.equal(drop.remaining, 10);

  game.update(5);
  drop = game.getSnapshot().radar.drops[0];
  assert.equal(drop.remaining, 5);
  game.update(4.9);
  assert.equal(game.getSnapshot().radar.drops.length, 1);
  assert.ok(Math.abs(game.getSnapshot().radar.drops[0].remaining - 0.1) < 1e-6);
  game.update(0.1);
  assert.equal(game.getSnapshot().radar.drops.length, 0, "bei genau zehn Sekunden ist das Paket weg");
});

test("Radar-Explosionen zerstören Health-Pakete bis einschließlich Außenradius sofort", () => {
  const origin = Battle.basePosition(0);
  const game = Battle.createGame({ seed: 1 });
  game.scheduleRadarDrop("health", origin);
  game.scheduleRadarDrop("health", {
    x: origin.x,
    y: origin.y + Battle.RADAR_BLAST.outerRadius,
  });
  game.scheduleRadarDrop("bomb", origin);
  game.update(5);
  assert.equal(game.getSnapshot().radar.drops.filter((drop) => drop.kind === "health").length, 2);
  game.update(2.5);
  const snapshot = game.getSnapshot();
  assert.equal(snapshot.stats.totals.radarExplosions, 1);
  assert.equal(snapshot.radar.drops.some((drop) => drop.kind === "health"), false);
  assert.equal(snapshot.stats.totals.radarHealthPacks, 0, "zerstörte Pakete werden nicht mehr eingesammelt");

  const outside = Battle.createGame({ seed: 1 });
  outside.scheduleRadarDrop("health", {
    x: origin.x,
    y: origin.y + Battle.RADAR_BLAST.outerRadius + 1,
  });
  outside.scheduleRadarDrop("bomb", origin);
  outside.update(5);
  outside.update(2.5);
  const remaining = outside.getSnapshot().radar.drops.filter((drop) => drop.kind === "health");
  assert.equal(remaining.length, 1, "außerhalb des Außenradius bleibt das Paket bestehen");
  assert.ok(Math.abs(remaining[0].remaining - 7.5) < 1e-6);
});

test("Prime-Explosionen entfernen Health-Pakete im Radius ohne weiteren Update-Tick", () => {
  const game = Battle.createGame({ seed: 1 });
  const near = game.scheduleRadarDrop("health", { x: 100, y: 80 });
  const far = game.scheduleRadarDrop("health", Battle.basePosition(0));
  game.update(5);
  assert.equal(game.getSnapshot().radar.drops.length, 2);

  game.triggerPrimeExplosion(101);
  const drops = game.getSnapshot().radar.drops;
  assert.equal(drops.some((drop) => drop.id === near.id), false);
  assert.equal(drops.some((drop) => drop.id === far.id), true);
  assert.equal(drops.length, 1);
});
