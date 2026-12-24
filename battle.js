(function attachBattleGame(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.BattleGame = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBattleGameModule() {
  "use strict";

  const CENTER = Object.freeze({ x: 100, y: 100 });
  const ARENA_RADIUS = 98;
  const BASE_RADIUS = 78;
  const BASE_MAX_HP = 90;
  const BASE_REGEN = 0.05;
  const BASE_RANGE = 30;
  const BASE_DAMAGE = 1;
  const BASE_INTERVAL = 1.5;
  const BASE_ACCURACY = 0.4;
  const LANE_WIDTH = 20;
  const OPPOSITE_BONUS = 60;
  const EFFECT_LIMIT = 160;
  const RULES = Object.freeze({
    baseRegenDelay: 3,
    squadSize: 3,
    squadRadius: 16,
    focusAccuracyBonus: 0.15,
    flankDamageBonus: 0.25,
    reinforcementFighters: 2,
    reinforcementInterval: 10,
  });
  const TEAM_COLORS = Object.freeze([
    "#ff6b6b", "#ffa94d", "#ffd43b", "#a9e34b", "#51cf66", "#38d9a9",
    "#22b8cf", "#4dabf7", "#748ffc", "#9775fa", "#da77f2", "#f783ac",
  ]);
  const UNIT_TYPES = Object.freeze({
    fighter: Object.freeze({
      label: "Bot", maxHp: 72, speed: 24, damage: 1, damageToBase: 5, attackInterval: 1.2,
      range: 12, aggro: 65, accuracy: 0.82, evasion: 0.8, armor: 0, radius: 2.4, limit: 8,
    }),
    tank: Object.freeze({
      label: "Panzer", maxHp: 150, speed: 7, damage: 18, attackInterval: 1.8,
      range: 14, aggro: 55, accuracy: 0.72, evasion: 0.9, armor: 0.25, radius: 4, limit: 3,
      shieldMaxHp: 60, shieldRegenDelay: 3, shieldRegen: 3,
    }),
    plane: Object.freeze({
      label: "Flugzeug", maxHp: 48, speed: 46, damage: 9, attackInterval: 1.1,
      range: 16, aggro: 85, accuracy: 0.78, evasion: 0.35, armor: 0, radius: 3, limit: 2,
    }),
  });
  const PRIME_BLAST = Object.freeze({
    arenaRadius: ARENA_RADIUS,
    innerRadiusRatio: 0.2,
    outerRadiusRatio: 0.4,
    innerRadius: ARENA_RADIUS * 0.2,
    outerRadius: ARENA_RADIUS * 0.4,
    damageRatio: 1.05,
    outerDamageRatio: 0.5,
    damage: Math.round(UNIT_TYPES.fighter.maxHp * 1.05 * 10) / 10,
    outerDamage: Math.round(UNIT_TYPES.fighter.maxHp * 1.05 * 0.5 * 10) / 10,
    wallRadius: 10,
    wallClearance: 1,
    wallVoltage: 10000,
    duration: 1.15,
  });
  const RADAR = Object.freeze({
    rotationSeconds: 5,
    fuseSeconds: 2.5,
    healthLifetimeSeconds: 10,
    clockWindowSeconds: 15,
    dropRadius: 3,
    minimumRadius: 20,
    maximumRadius: 90,
    maximumHealthDrops: 24,
    avoidMargin: 4,
    waveIntervalSeconds: 2.5,
  });
  const RADAR_WAVE = Object.freeze(["bomb", "health", "health", "health", "bomb", "health"]);
  const RADAR_DEPLOY_LIMITS = Object.freeze({ bomb: 1, health: 2 });
  const RADAR_BLAST = Object.freeze({
    innerRadius: PRIME_BLAST.innerRadius,
    outerRadius: PRIME_BLAST.outerRadius,
    damage: PRIME_BLAST.damage / 2,
    outerDamage: PRIME_BLAST.outerDamage / 2,
    baseDamageRatio: 0.25,
    duration: PRIME_BLAST.duration,
  });
  const HAND_TYPES = Object.freeze({ second: "fighter", minute: "tank", hour: "plane" });

  function mulberry32(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6d2b79f5;
      let result = value;
      result = Math.imul(result ^ (result >>> 15), result | 1);
      result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  function normalizeTeam(index) {
    return ((Number(index) % 12) + 12) % 12;
  }

  function teamNumber(index) {
    return index === 0 ? 12 : index;
  }

  function getStartingFighterCount(seconds) {
    const normalized = Number.isFinite(seconds) ? ((seconds % 60) + 60) % 60 : 0;
    return Math.min(5, 3 + Math.floor(normalized / 15));
  }

  function getBlastDamage(distanceFromCenter, blast) {
    if (!Number.isFinite(distanceFromCenter) || distanceFromCenter < 0) {
      return 0;
    }
    if (distanceFromCenter <= blast.innerRadius) {
      return blast.damage;
    }
    if (distanceFromCenter <= blast.outerRadius) {
      return blast.outerDamage;
    }
    return 0;
  }

  function getPrimeBlastDamage(distanceFromCenter) {
    return getBlastDamage(distanceFromCenter, PRIME_BLAST);
  }

  function getRadarBlastDamage(distanceFromCenter) {
    return getBlastDamage(distanceFromCenter, RADAR_BLAST);
  }

  function modulo(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
  }

  function digitSum(value) {
    return String(Math.abs(Math.trunc(value))).split("")
      .reduce((sum, digit) => sum + Number(digit), 0);
  }

  function getRadarClockEvent(timestamp) {
    if (!Number.isSafeInteger(timestamp)) {
      throw new TypeError("timestamp muss eine sichere Ganzzahl sein.");
    }
    const windowStart = timestamp - modulo(timestamp, RADAR.clockWindowSeconds);
    const seconds = modulo(windowStart, 60);
    const minutes = modulo(Math.floor(windowStart / 60), 60);
    const hours = modulo(Math.floor(windowStart / 3600), 24);
    const clockSum = hours + minutes + seconds + digitSum(windowStart);
    const sequence = Math.floor(windowStart / RADAR.clockWindowSeconds);
    const offset = modulo(clockSum, 11);
    const kind = modulo(clockSum + sequence, 2) === 0 ? "bomb" : "health";
    const angle = modulo(clockSum * 37 + sequence * 53, 360) * Math.PI / 180;
    const radius = RADAR.minimumRadius + modulo(clockSum * 11 + sequence * 17, 71);
    return {
      due: modulo(timestamp, RADAR.clockWindowSeconds) === offset,
      kind,
      x: CENTER.x + Math.sin(angle) * radius,
      y: CENTER.y - Math.cos(angle) * radius,
      clockSum,
      offset,
      windowStart,
    };
  }

  function normalizeRadarPosition(position) {
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) {
      throw new TypeError("Radar-Position benötigt endliche x- und y-Werte.");
    }
    const dx = position.x - CENTER.x;
    const dy = position.y - CENTER.y;
    const radius = Math.hypot(dx, dy);
    const normalizedRadius = Math.max(RADAR.minimumRadius, Math.min(RADAR.maximumRadius, radius));
    const directionX = radius > 0.001 ? dx / radius : 1;
    const directionY = radius > 0.001 ? dy / radius : 0;
    return {
      x: CENTER.x + directionX * normalizedRadius,
      y: CENTER.y + directionY * normalizedRadius,
    };
  }

  function oppositeTeam(index) {
    return normalizeTeam(index + 6);
  }

  function basePosition(index) {
    const angle = normalizeTeam(index) * Math.PI / 6;
    return {
      x: CENTER.x + BASE_RADIUS * Math.sin(angle),
      y: CENTER.y - BASE_RADIUS * Math.cos(angle),
    };
  }

  function distance(first, second) {
    return Math.hypot(first.x - second.x, first.y - second.y);
  }

  function distanceToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) {
      return distance(point, start);
    }
    const projection = Math.max(0, Math.min(1,
      ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
    return Math.hypot(point.x - (start.x + dx * projection), point.y - (start.y + dy * projection));
  }

  function isShotBlockedByPrimeWall(origin, destination) {
    return distanceToSegment(CENTER, origin, destination) <= PRIME_BLAST.wallRadius;
  }

  function clampToArena(unit) {
    const dx = unit.x - CENTER.x;
    const dy = unit.y - CENTER.y;
    const radius = Math.hypot(dx, dy);
    if (radius > 94) {
      unit.x = CENTER.x + dx / radius * 94;
      unit.y = CENTER.y + dy / radius * 94;
    }
    const wallDx = unit.x - CENTER.x;
    const wallDy = unit.y - CENTER.y;
    const wallDistance = Math.hypot(wallDx, wallDy);
    const minimumWallDistance = PRIME_BLAST.wallRadius + PRIME_BLAST.wallClearance
      + UNIT_TYPES[unit.type].radius;
    if (wallDistance < minimumWallDistance) {
      const directionX = wallDistance > 0.001 ? wallDx / wallDistance : 1;
      const directionY = wallDistance > 0.001 ? wallDy / wallDistance : 0;
      unit.x = CENTER.x + directionX * minimumWallDistance;
      unit.y = CENTER.y + directionY * minimumWallDistance;
    }
  }

  function avoidPrimeWall(unit, moveX, moveY, definition, position, target) {
    const routeRadius = PRIME_BLAST.wallRadius + PRIME_BLAST.wallClearance + definition.radius + 4;
    if (distanceToSegment(CENTER, unit, position) > routeRadius) {
      return { x: moveX, y: moveY };
    }
    const dx = unit.x - CENTER.x;
    const dy = unit.y - CENTER.y;
    const radius = Math.max(0.001, Math.hypot(dx, dy));
    const radialX = dx / radius;
    const radialY = dy / radius;
    const targetTeam = target.ref.team;
    const direction = unit.team === targetTeam
      ? 1
      : (unit.team < targetTeam ? 1 : -1);
    const tangentX = -radialY * direction;
    const tangentY = radialX * direction;
    if (radius <= routeRadius + 0.75) {
      const steeredX = tangentX + radialX * 0.12;
      const steeredY = tangentY + radialY * 0.12;
      const length = Math.max(0.001, Math.hypot(steeredX, steeredY));
      return { x: steeredX / length, y: steeredY / length };
    }
    const angle = Math.atan2(dy, dx);
    const tangentOffset = Math.acos(Math.min(1, routeRadius / radius));
    const waypointAngle = angle + direction * tangentOffset;
    const waypointX = CENTER.x + Math.cos(waypointAngle) * routeRadius;
    const waypointY = CENTER.y + Math.sin(waypointAngle) * routeRadius;
    const routeX = waypointX - unit.x;
    const routeY = waypointY - unit.y;
    const length = Math.max(0.001, Math.hypot(routeX, routeY));
    return { x: routeX / length, y: routeY / length };
  }

  function createBase(team) {
    return {
      team,
      number: teamNumber(team),
      hp: BASE_MAX_HP,
      maxHp: BASE_MAX_HP,
      destroyed: false,
      points: 0,
      shieldDown: 0,
      lastAttacked: -99,
      lastRecovery: -99,
      cooldown: 0,
      towerAngle: 0,
      damageDealt: 0,
      damageTaken: 0,
      regeneration: 0,
      shieldRestore: 0,
      reinforcementHealing: 0,
      reinforcementWaves: 0,
      lastReinforcement: -99,
      fighterDeployed: false,
      kills: 0,
      losses: 0,
      breaches: 0,
      shots: 0,
      hits: 0,
      squadShots: 0,
      squadBlocked: 0,
      focusShots: 0,
      flankingHits: 0,
      primeWallBlocked: 0,
      spawned: { fighter: 0, tank: 0, plane: 0 },
      recycled: { fighter: 0, tank: 0, plane: 0 },
    };
  }

  function createGame(options = {}) {
    const random = options.random || mulberry32(options.seed ?? 1);
    const state = {
      time: 0,
      nextId: 1,
      units: [],
      bases: Array.from({ length: 12 }, (_, index) => createBase(index)),
      events: [],
      tracers: [],
      effects: [],
      killSeq: 0,
      killFeed: [],
      radarDrops: [],
      radar: {
        angle: 0,
        revolution: 0,
        pending: [],
        lastDeployRevolution: { bomb: -1, health: -1 },
        deployCounts: { bomb: 0, health: 0 },
        lastWaveWindowStart: null,
        lastClockTimestamp: null,
      },
      prime: {
        currentTimestamp: null,
        nextPrime: null,
        lastExplosionTimestamp: null,
        explosions: 0,
      },
      totals: {
        primeExplosions: 0,
        primeHits: 0,
        primeKills: 0,
        primeDamage: 0,
        radarExplosions: 0,
        radarHits: 0,
        radarBaseHits: 0,
        radarKills: 0,
        radarDamage: 0,
        radarBaseDamage: 0,
        radarBombsDeployed: 0,
        radarHealthDeployed: 0,
        radarHealthPacks: 0,
        radarHealthHealing: 0,
        primeWallBlocked: 0,
        shots: 0,
        hits: 0,
        kills: 0,
        damage: 0,
        baseDamage: 0,
        baseDestructions: 0,
        baseExplosionDamage: 0,
        baseExplosionKills: 0,
        breaches: 0,
        regeneration: 0,
        shieldRestore: 0,
        reinforcementHealing: 0,
        reinforcementWaves: 0,
        healing: 0,
        squadShots: 0,
        squadBlocked: 0,
        focusShots: 0,
        flankingHits: 0,
        recycled: 0,
        spawned: { fighter: 0, tank: 0, plane: 0 },
      },
    };

    function log(kind, team, text) {
      const normalizedTeam = Number.isInteger(team) ? normalizeTeam(team) : null;
      state.events.unshift({
        id: state.nextId++,
        time: state.time,
        kind,
        team: normalizedTeam,
        number: normalizedTeam === null ? null : teamNumber(normalizedTeam),
        text,
      });
      state.events.length = Math.min(state.events.length, 7);
    }

    // Team-Kills in ihrer tatsaechlichen Reihenfolge festhalten, damit der
    // Wettmarkt "Erster Kill" auch bei Mehrfach-Kills pro Frame korrekt
    // abrechnet. Teamlose Kills (Radar, Prime-Zentrum) zaehlen nicht.
    // total ist der totals.kills-Stand direkt nach diesem Kill (von der
    // Aufrufstelle uebergeben, damit Mehrfach-Kills im selben Blast
    // unterschiedene Werte erhalten) und dient als Payload-Vergleich.
    function recordTeamKill(team, total) {
      state.killSeq += 1;
      state.killFeed.push({ seq: state.killSeq, team: teamNumber(team), total });
      if (state.killFeed.length > 64) {
        state.killFeed.splice(0, state.killFeed.length - 64);
      }
    }

    function addEffect(kind, position, team, life, size = 1, sourceTeam = team, extra = {}) {
      const id = state.nextId++;
      state.effects.push({
        id,
        kind,
        x: position.x,
        y: position.y,
        team,
        sourceTeam,
        life,
        maxLife: life,
        size,
        phase: id * 2.399963229728653,
        ...extra,
      });
      if (state.effects.length > EFFECT_LIMIT) {
        state.effects.splice(0, state.effects.length - EFFECT_LIMIT);
      }
    }

    function scheduleRadarDrop(kind, position, scheduledDeployAt = null) {
      if (kind !== "bomb" && kind !== "health") {
        throw new TypeError(`Unbekannter Radar-Drop: ${kind}`);
      }
      const normalized = normalizeRadarPosition(position);
      const nextDeployAt = (Math.floor((state.time + 1e-9) / RADAR.rotationSeconds) + 1)
        * RADAR.rotationSeconds;
      const deployAt = Number.isFinite(scheduledDeployAt)
        ? Math.max(nextDeployAt, scheduledDeployAt)
        : nextDeployAt;
      const drop = {
        id: state.nextId++,
        kind,
        x: normalized.x,
        y: normalized.y,
        deployAt,
        explodeAt: null,
        expiresAt: null,
      };
      state.radar.pending.push(drop);
      return { ...drop };
    }

    function getRadarWavePosition(event, index) {
      const baseAngle = Math.atan2(event.x - CENTER.x, CENTER.y - event.y);
      const angle = baseAngle + index * Math.PI * 2 / RADAR_WAVE.length;
      const sequence = Math.floor(event.windowStart / RADAR.clockWindowSeconds);
      const radius = RADAR.minimumRadius + modulo(
        event.clockSum * 11 + modulo(sequence, 71) * 17 + index * 19,
        RADAR.maximumRadius - RADAR.minimumRadius + 1,
      );
      return {
        x: CENTER.x + Math.sin(angle) * radius,
        y: CENTER.y - Math.cos(angle) * radius,
      };
    }

    function scheduleRadarWave(event) {
      if (state.radar.lastWaveWindowStart !== null
        && event.windowStart <= state.radar.lastWaveWindowStart) {
        return [];
      }
      state.radar.lastWaveWindowStart = event.windowStart;
      const firstDeployAt = (Math.floor((state.time + 1e-9) / RADAR.rotationSeconds) + 1)
        * RADAR.rotationSeconds;
      return RADAR_WAVE.map((kind, index) => scheduleRadarDrop(
        kind,
        getRadarWavePosition(event, index),
        firstDeployAt + index * RADAR.waveIntervalSeconds,
      ));
    }

    function updateRadarClock(timestamp) {
      if (!Number.isSafeInteger(timestamp)
        || (state.radar.lastClockTimestamp !== null && timestamp <= state.radar.lastClockTimestamp)) {
        return null;
      }
      const previous = state.radar.lastClockTimestamp;
      state.radar.lastClockTimestamp = timestamp;
      if (previous === null) {
        const event = getRadarClockEvent(timestamp);
        if (!event.due) {
          return null;
        }
        scheduleRadarWave(event);
        return event;
      }

      let latest = null;
      const firstWindow = Math.max(
        Math.floor((previous + 1) / RADAR.clockWindowSeconds) * RADAR.clockWindowSeconds,
        Math.floor((timestamp - 300) / RADAR.clockWindowSeconds) * RADAR.clockWindowSeconds,
      );
      for (let windowStart = firstWindow; windowStart <= timestamp; windowStart += RADAR.clockWindowSeconds) {
        const probe = getRadarClockEvent(windowStart);
        const dueTimestamp = windowStart + probe.offset;
        if (dueTimestamp <= previous || dueTimestamp > timestamp) {
          continue;
        }
        latest = getRadarClockEvent(dueTimestamp);
      }
      if (latest) {
        scheduleRadarWave(latest);
      }
      return latest;
    }

    function reserveRadarDeploy(kind, revolution) {
      if (state.radar.lastDeployRevolution[kind] !== revolution) {
        state.radar.lastDeployRevolution[kind] = revolution;
        state.radar.deployCounts[kind] = 0;
      }
      if (state.radar.deployCounts[kind] >= RADAR_DEPLOY_LIMITS[kind]) {
        return false;
      }
      state.radar.deployCounts[kind] += 1;
      return true;
    }

    function deployRadarDrop(drop) {
      drop.explodeAt = drop.kind === "bomb" ? drop.deployAt + RADAR.fuseSeconds : null;
      drop.expiresAt = drop.kind === "health" ? drop.deployAt + RADAR.healthLifetimeSeconds : null;
      if (drop.kind === "health") {
        const healthDrops = state.radarDrops.filter((candidate) => candidate.kind === "health");
        if (healthDrops.length >= RADAR.maximumHealthDrops) {
          state.radarDrops.splice(state.radarDrops.indexOf(healthDrops[0]), 1);
        }
      }
      state.radarDrops.push(drop);
      if (drop.kind === "bomb") {
        state.totals.radarBombsDeployed += 1;
        log("radar", null, `Radar-Bombe revealed · Zündung in ${RADAR.fuseSeconds} s`);
      } else {
        state.totals.radarHealthDeployed += 1;
        log("health", null, "Radar Health-Paket revealed");
      }
    }

    function destroyHealthDropsInBlast(position, blast) {
      const destroyedIds = new Set(state.radarDrops
        .filter((drop) => drop.kind === "health" && distance(position, drop) <= blast.outerRadius)
        .map((drop) => drop.id));
      if (destroyedIds.size > 0) {
        state.radarDrops = state.radarDrops.filter((drop) => !destroyedIds.has(drop.id));
      }
      return destroyedIds;
    }

    function triggerRadarExplosion(drop) {
      destroyHealthDropsInBlast(drop, RADAR_BLAST);
      let kills = 0;
      let damageTotal = 0;
      let hits = 0;
      let baseHits = 0;
      let baseDamageTotal = 0;
      for (const unit of state.units) {
        if (unit.dead) {
          continue;
        }
        const damage = getRadarBlastDamage(distance(drop, unit));
        if (damage <= 0) {
          continue;
        }
        const damageResult = applyDamageToUnit(unit, damage, false);
        const actualDamage = damageResult.totalDamage;
        hits += 1;
        damageTotal += actualDamage;
        state.totals.damage += actualDamage;
        state.totals.radarDamage += actualDamage;
        if (damageResult.shieldBroken) {
          addEffect("breach", unit, unit.team, 0.65, 1.2);
          log("breach", unit.team, `Team ${teamNumber(unit.team)}: Panzerhülle dauerhaft zerstört`);
        }
        if (unit.hp <= 0) {
          unit.dead = true;
          kills += 1;
          state.bases[unit.team].losses += 1;
          addEffect(
            "explosion",
            unit,
            unit.team,
            0.72,
            unit.type === "tank" ? 1.8 : unit.type === "plane" ? 1.35 : 1.1,
          );
        }
      }
      for (const base of state.bases) {
        if (base.destroyed) {
          continue;
        }
        const origin = basePosition(base.team);
        const damage = getRadarBlastDamage(distance(drop, origin)) * RADAR_BLAST.baseDamageRatio;
        if (damage <= 0) {
          continue;
        }
        const attackerTeam = oppositeTeam(base.team);
        const attackerBase = state.bases[attackerTeam];
        const actualDamage = Math.min(base.hp, damage);
        base.hp = Math.max(0, base.hp - damage);
        base.lastAttacked = state.time;
        base.damageTaken += actualDamage;
        attackerBase.damageDealt += actualDamage;
        baseHits += 1;
        baseDamageTotal += actualDamage;
        damageTotal += actualDamage;
        state.totals.damage += actualDamage;
        state.totals.baseDamage += actualDamage;
        state.totals.radarBaseDamage += actualDamage;
        if (base.hp <= 0) {
          destroyBase(base, attackerTeam);
        }
      }
      state.units = state.units.filter((unit) => !unit.dead);
      state.totals.kills += kills;
      state.totals.radarExplosions += 1;
      state.totals.radarHits += hits;
      state.totals.radarBaseHits += baseHits;
      state.totals.radarKills += kills;
      addEffect("radar-blast", drop, 0, RADAR_BLAST.duration, 1, 0, {
        innerRadius: RADAR_BLAST.innerRadius,
        outerRadius: RADAR_BLAST.outerRadius,
      });
      log(
        "radar",
        null,
        `Radar-Explosion: ${hits} Figuren + ${baseHits} Basen getroffen · ${kills} eliminiert · ${Math.round(damageTotal)} Schaden (${Math.round(baseDamageTotal)} an Basen)`,
      );
    }

    function collectHealthDrops(drops) {
      const remaining = [];
      for (const drop of drops) {
        if (drop.kind !== "health") {
          remaining.push(drop);
          continue;
        }
        let recipient = null;
        let bestDistance = RADAR.dropRadius + UNIT_TYPES.fighter.radius;
        for (const unit of state.units) {
          if (unit.dead || unit.type !== "fighter" || unit.hp >= unit.maxHp) {
            continue;
          }
          const candidateDistance = distance(drop, unit);
          if (candidateDistance <= bestDistance) {
            recipient = unit;
            bestDistance = candidateDistance;
          }
        }
        if (!recipient) {
          remaining.push(drop);
          continue;
        }
        const healed = recipient.maxHp - recipient.hp;
        recipient.hp = recipient.maxHp;
        state.totals.radarHealthPacks += 1;
        state.totals.radarHealthHealing += healed;
        addEffect("shield", recipient, recipient.team, 0.65, 1.2);
        log(
          "health",
          recipient.team,
          `Team ${teamNumber(recipient.team)}: Health-Paket · +${Math.round(healed)} HP`,
        );
      }
      return remaining;
    }

    function updateRadar() {
      const revolution = Math.floor((state.time + 1e-9) / RADAR.rotationSeconds);
      state.radar.revolution = revolution;
      const cycleTime = modulo(state.time, RADAR.rotationSeconds);
      const angle = cycleTime < 1e-9 || RADAR.rotationSeconds - cycleTime < 1e-9
        ? 0
        : cycleTime / RADAR.rotationSeconds * 360;
      state.radar.angle = Math.round(angle * 1e6) / 1e6;
      const pending = state.radar.pending;
      state.radar.pending = [];
      for (const drop of pending) {
        if (drop.deployAt > state.time + 1e-9) {
          state.radar.pending.push(drop);
          continue;
        }
        if (!reserveRadarDeploy(drop.kind, revolution)) {
          drop.deployAt += RADAR.rotationSeconds;
          state.radar.pending.push(drop);
          continue;
        }
        deployRadarDrop(drop);
      }

      const remaining = [];
      for (const drop of [...state.radarDrops]) {
        if (!state.radarDrops.includes(drop)) {
          continue;
        }
        if (drop.kind === "health" && drop.expiresAt <= state.time + 1e-9) {
          continue;
        }
        if (drop.kind === "bomb" && drop.explodeAt <= state.time + 1e-9) {
          triggerRadarExplosion(drop);
        } else {
          remaining.push(drop);
        }
      }
      const activeDropIds = new Set(state.radarDrops.map((drop) => drop.id));
      state.radarDrops = collectHealthDrops(remaining.filter((drop) => activeDropIds.has(drop.id)));
    }

    function setPrimeTimer(nextPrime, currentTimestamp) {
      if (!Number.isSafeInteger(nextPrime) || !Number.isFinite(currentTimestamp)) {
        return;
      }
      state.prime.nextPrime = nextPrime;
      state.prime.currentTimestamp = currentTimestamp;
    }

    function updatePrimeClock(currentTimestamp) {
      if (Number.isFinite(currentTimestamp)) {
        state.prime.currentTimestamp = currentTimestamp;
      }
    }

    function createUnit(team, type) {
      const definition = UNIT_TYPES[type];
      const position = basePosition(team);
      const angle = random() * Math.PI * 2;
      const spread = random() * 8;
      return {
        id: state.nextId++,
        team,
        type,
        hp: definition.maxHp,
        maxHp: definition.maxHp,
        x: position.x + Math.cos(angle) * spread,
        y: position.y + Math.sin(angle) * spread,
        cooldown: random() * definition.attackInterval,
        retarget: 0,
        target: null,
        waitingForSquad: type === "fighter",
        avoidingBombId: null,
        phase: random() * Math.PI * 2,
        strafe: random() < 0.5 ? -1 : 1,
        heading: angle * 180 / Math.PI + 90,
        ...(definition.shieldMaxHp ? {
          shieldHp: definition.shieldMaxHp,
          maxShieldHp: definition.shieldMaxHp,
          shieldDestroyed: false,
          lastShieldAttacked: -99,
          shieldRegeneration: 0,
        } : {}),
        kills: 0,
        dead: false,
      };
    }

    function spawn(hand, index, count = 1, silent = false) {
      const type = HAND_TYPES[hand];
      if (!type) {
        throw new Error(`Unbekannter Zeiger: ${hand}`);
      }
      const amount = Math.max(0, Math.floor(count));
      if (amount === 0) {
        return;
      }

      const team = normalizeTeam(index);
      const base = state.bases[team];
      if (base.destroyed) {
        return;
      }
      const definition = UNIT_TYPES[type];
      if (type === "fighter") {
        if (!base.fighterDeployed) {
          base.lastReinforcement = state.time;
        }
        base.fighterDeployed = true;
      }
      const existing = state.units
        .filter((unit) => unit.team === team && unit.type === type)
        .sort((first, second) => first.id - second.id);
      const overflow = Math.max(0, existing.length + amount - definition.limit);
      const recycledExisting = Math.min(overflow, existing.length);
      const recycledNew = overflow - recycledExisting;
      const recycledIds = new Set(existing.slice(0, recycledExisting).map((unit) => unit.id));

      if (recycledIds.size > 0) {
        state.units = state.units.filter((unit) => !recycledIds.has(unit.id));
      }

      base.spawned[type] += amount;
      base.recycled[type] += overflow;
      state.totals.spawned[type] += amount;
      state.totals.recycled += overflow;
      if (overflow > 0 && type !== "fighter" && !silent) {
        log("recycle", team, `Team ${base.number}: ${overflow} ${definition.label}-Einheit(en) recycelt`);
      }

      for (let indexInBatch = 0; indexInBatch < amount - recycledNew; indexInBatch += 1) {
        state.units.push(createUnit(team, type));
      }
      if (type !== "fighter" && !silent) {
        log("spawn", team, `Team ${base.number}: ${definition.label} eingetroffen`);
      }
    }

    function targetPosition(target) {
      return target.kind === "base" ? basePosition(target.ref.team) : target.ref;
    }

    function targetValid(target) {
      if (!target) {
        return false;
      }
      return target.kind === "base"
        ? !target.ref.destroyed && target.ref.shieldDown <= 0
        : !target.ref.dead;
    }

    function findBaseTarget(unit) {
      const oppositeBase = state.bases[oppositeTeam(unit.team)];
      return !oppositeBase.destroyed && oppositeBase.shieldDown <= 0
        ? { kind: "base", ref: oppositeBase }
        : null;
    }

    function findTarget(unit) {
      const definition = UNIT_TYPES[unit.type];
      if (!canEngageUnits(unit)) {
        return findBaseTarget(unit);
      }
      const start = basePosition(unit.team);
      const opposite = oppositeTeam(unit.team);
      const end = basePosition(opposite);
      const axisX = end.x - start.x;
      const axisY = end.y - start.y;
      const lengthSquared = axisX * axisX + axisY * axisY;
      const unitProjection = ((unit.x - start.x) * axisX + (unit.y - start.y) * axisY) / lengthSquared;
      let bestUnit = null;
      let bestScore = Infinity;

      for (const candidate of state.units) {
        if (candidate.dead || candidate.team === unit.team) {
          continue;
        }
        const isOpposite = candidate.team === opposite;
        const projection = ((candidate.x - start.x) * axisX + (candidate.y - start.y) * axisY) / lengthSquared;
        const clampedProjection = Math.max(0, Math.min(1, projection));
        const pathX = start.x + axisX * clampedProjection;
        const pathY = start.y + axisY * clampedProjection;
        const pathDistance = Math.hypot(candidate.x - pathX, candidate.y - pathY);
        const candidateDistance = distance(unit, candidate);
        const onPath = pathDistance <= LANE_WIDTH
          && projection >= unitProjection - 0.08
          && projection <= 1.08
          && candidateDistance <= definition.aggro;
        if (!isOpposite && !onPath) {
          continue;
        }
        const score = candidateDistance + pathDistance * 0.35
          - (isOpposite ? OPPOSITE_BONUS : 0) - (onPath ? 4 : 0);
        if (score < bestScore) {
          bestUnit = candidate;
          bestScore = score;
        }
      }
      if (bestUnit) {
        return { kind: "unit", ref: bestUnit };
      }

      return findBaseTarget(unit);
    }

    function countSquad(unit) {
      let count = 0;
      for (const candidate of state.units) {
        if (!candidate.dead && candidate.type === "fighter" && candidate.team === unit.team
          && distance(unit, candidate) <= RULES.squadRadius) {
          count += 1;
        }
      }
      return count;
    }

    function canEngageUnits(unit) {
      return unit.type !== "fighter" || countSquad(unit) >= RULES.squadSize;
    }

    function countFocus(unit, target) {
      let count = 0;
      for (const candidate of state.units) {
        if (!candidate.dead && candidate.type === "fighter" && candidate.team === unit.team
          && distance(unit, candidate) <= RULES.squadRadius
          && candidate.target && candidate.target.kind === "unit" && candidate.target.ref === target) {
          count += 1;
        }
      }
      return count;
    }

    function isFlanking(attacker, target) {
      const forwardAngle = (target.heading - 90) * Math.PI / 180;
      const forwardX = Math.cos(forwardAngle);
      const forwardY = Math.sin(forwardAngle);
      const dx = attacker.x - target.x;
      const dy = attacker.y - target.y;
      const length = Math.max(0.001, Math.hypot(dx, dy));
      return (forwardX * dx + forwardY * dy) / length < -0.35;
    }

    function recordTactic(field, team) {
      state.bases[team][field] += 1;
      state.totals[field] += 1;
    }

    function recordShot(team, hit) {
      state.bases[team].shots += 1;
      state.totals.shots += 1;
      if (hit) {
        state.bases[team].hits += 1;
        state.totals.hits += 1;
      }
    }

    function hasActiveShield(unit) {
      return unit.type === "tank" && !unit.shieldDestroyed && unit.shieldHp > 0;
    }

    function applyDamageToUnit(unit, rawDamage, applyArmor = true) {
      let remainingDamage = rawDamage;
      let shieldDamage = 0;
      let shieldBroken = false;
      if (hasActiveShield(unit)) {
        unit.lastShieldAttacked = state.time;
        shieldDamage = Math.min(unit.shieldHp, remainingDamage);
        unit.shieldHp = Math.max(0, unit.shieldHp - remainingDamage);
        remainingDamage -= shieldDamage;
        if (unit.shieldHp === 0) {
          unit.shieldDestroyed = true;
          shieldBroken = true;
        }
      }
      const armor = applyArmor ? UNIT_TYPES[unit.type].armor : 0;
      const hpDamage = remainingDamage * (1 - armor);
      const actualHpDamage = Math.min(unit.hp, hpDamage);
      unit.hp = Math.max(0, unit.hp - hpDamage);
      return {
        shieldDamage,
        hpDamage: actualHpDamage,
        totalDamage: shieldDamage + actualHpDamage,
        shieldBroken,
      };
    }

    function destroyBase(base, attackerTeam) {
      if (base.destroyed) {
        return null;
      }
      base.destroyed = true;
      base.hp = 0;
      base.shieldDown = 0;
      const attackerBase = state.bases[attackerTeam];
      attackerBase.points += 1;
      state.totals.baseDestructions += 1;
      const origin = basePosition(base.team);
      destroyHealthDropsInBlast(origin, PRIME_BLAST);
      let hits = 0;
      let kills = 0;
      let damageTotal = 0;

      for (const unit of state.units) {
        if (unit.dead) {
          continue;
        }
        const damage = getPrimeBlastDamage(distance(origin, unit));
        if (damage <= 0) {
          continue;
        }
        const damageResult = applyDamageToUnit(unit, damage, false);
        const actualDamage = damageResult.totalDamage;
        hits += 1;
        damageTotal += actualDamage;
        attackerBase.damageDealt += actualDamage;
        state.totals.damage += actualDamage;
        state.totals.baseExplosionDamage += actualDamage;
        if (damageResult.shieldBroken) {
          addEffect("breach", unit, unit.team, 0.65, 1.2, attackerTeam);
          log("breach", unit.team, `Team ${teamNumber(unit.team)}: Panzerhülle dauerhaft zerstört`);
        }
        if (unit.hp <= 0) {
          unit.dead = true;
          kills += 1;
          recordTeamKill(attackerTeam, state.totals.kills + kills);
          state.bases[unit.team].losses += 1;
          addEffect(
            "explosion",
            unit,
            unit.team,
            0.72,
            unit.type === "tank" ? 1.8 : unit.type === "plane" ? 1.35 : 1.1,
            attackerTeam,
          );
        }
      }

      attackerBase.kills += kills;
      state.totals.kills += kills;
      state.totals.baseExplosionKills += kills;
      addEffect("prime-blast", origin, base.team, PRIME_BLAST.duration, 1, attackerTeam, {
        innerRadius: PRIME_BLAST.innerRadius,
        outerRadius: PRIME_BLAST.outerRadius,
      });
      log(
        "base-destroyed",
        attackerTeam,
        `Team ${attackerBase.number} zerstört Team ${base.number} · +1 Punkt · ${hits} getroffen · ${kills} eliminiert`,
      );
      return {
        base: base.team,
        attacker: attackerTeam,
        points: attackerBase.points,
        hits,
        kills,
        damage: damageTotal,
      };
    }

    function fire(attacker, target, baseAttack = false) {
      const team = attacker.team;
      const definition = baseAttack ? {
        damage: BASE_DAMAGE,
        accuracy: BASE_ACCURACY,
      } : UNIT_TYPES[attacker.type];
      const targetUnit = target.kind === "unit" ? target.ref : null;
      const targetBase = target.kind === "base" ? target.ref : null;
      if (targetBase && targetBase.destroyed) {
        return;
      }
      const origin = baseAttack ? basePosition(team) : attacker;
      const destination = targetPosition(target);
      if (isShotBlockedByPrimeWall(origin, destination)) {
        state.bases[team].primeWallBlocked += 1;
        state.totals.primeWallBlocked += 1;
        return;
      }
      const squadSize = !baseAttack && attacker.type === "fighter" ? countSquad(attacker) : null;
      if (squadSize !== null && squadSize < RULES.squadSize) {
        recordTactic("squadBlocked", team);
        return;
      }
      const focus = Boolean(targetUnit && squadSize !== null && squadSize >= RULES.squadSize
        && countFocus(attacker, targetUnit) >= RULES.squadSize);
      const flanking = Boolean(!baseAttack && targetUnit && isFlanking(attacker, targetUnit));
      if (squadSize !== null) {
        recordTactic("squadShots", team);
      }
      if (focus) {
        recordTactic("focusShots", team);
      }
      if (targetBase) {
        targetBase.lastAttacked = state.time;
      }
      if (targetUnit && hasActiveShield(targetUnit)) {
        targetUnit.lastShieldAttacked = state.time;
      }
      const evasion = targetUnit ? UNIT_TYPES[targetUnit.type].evasion : 1;
      const accuracy = definition.accuracy * (focus ? 1 + RULES.focusAccuracyBonus : 1);
      const hitChance = Math.max(0.05, Math.min(0.95, accuracy * evasion));
      const hit = random() < hitChance;
      recordShot(team, hit);
      state.tracers.push({
        id: state.nextId++,
        x1: origin.x,
        y1: origin.y,
        x2: destination.x,
        y2: destination.y,
        team,
        type: baseAttack ? "base" : attacker.type,
        hit,
        focus,
        flanking,
        life: 0.28,
        maxLife: 0.28,
      });
      if (state.tracers.length > 80) {
        state.tracers.splice(0, state.tracers.length - 80);
      }
      addEffect(
        "muzzle",
        origin,
        team,
        baseAttack ? 0.22 : 0.18,
        baseAttack ? 1.2 : attacker.type === "tank" ? 1.5 : 1,
      );
      if (!hit) {
        return;
      }

      addEffect(
        "impact",
        destination,
        targetUnit ? targetUnit.team : targetBase.team,
        flanking ? 0.38 : 0.28,
        flanking ? 1.35 : focus ? 1.2 : 1,
        team,
      );
      if (flanking) {
        recordTactic("flankingHits", team);
      }
      const damage = targetBase && definition.damageToBase ? definition.damageToBase : definition.damage;
      const rawDamage = damage * (0.85 + random() * 0.3)
        * (flanking ? 1 + RULES.flankDamageBonus : 1);
      const attackerBase = state.bases[team];
      if (targetBase) {
        const actualDamage = Math.min(targetBase.hp, rawDamage);
        targetBase.hp = Math.max(0, targetBase.hp - rawDamage);
        targetBase.damageTaken += actualDamage;
        attackerBase.damageDealt += actualDamage;
        state.totals.damage += actualDamage;
        state.totals.baseDamage += actualDamage;
        if (targetBase.hp <= 0) {
          destroyBase(targetBase, team);
        }
        return;
      }

      const damageResult = applyDamageToUnit(targetUnit, rawDamage);
      attackerBase.damageDealt += damageResult.totalDamage;
      state.totals.damage += damageResult.totalDamage;
      if (damageResult.shieldBroken) {
        addEffect("breach", targetUnit, targetUnit.team, 0.65, 1.2, team);
        log("breach", targetUnit.team, `Team ${teamNumber(targetUnit.team)}: Panzerhülle dauerhaft zerstört`);
      }
      if (targetUnit.hp <= 0 && !targetUnit.dead) {
        targetUnit.dead = true;
        attackerBase.kills += 1;
        recordTeamKill(team, state.totals.kills + 1);
        state.bases[targetUnit.team].losses += 1;
        state.totals.kills += 1;
        if (!baseAttack) {
          attacker.kills += 1;
        }
        addEffect(
          "explosion",
          targetUnit,
          targetUnit.team,
          0.72,
          targetUnit.type === "tank" ? 1.8 : targetUnit.type === "plane" ? 1.35 : 1.1,
          team,
        );
        log(
          "kill",
          team,
          `Team ${teamNumber(team)} eliminiert Team ${teamNumber(targetUnit.team)} · ${UNIT_TYPES[targetUnit.type].label}`,
        );
      }
    }

    function triggerPrimeExplosion(timestamp) {
      if (!Number.isSafeInteger(timestamp) || state.prime.lastExplosionTimestamp === timestamp) {
        return null;
      }
      state.prime.lastExplosionTimestamp = timestamp;
      state.prime.explosions += 1;
      state.totals.primeExplosions += 1;
      const hits = [];
      let kills = 0;
      let damageTotal = 0;
      destroyHealthDropsInBlast(CENTER, PRIME_BLAST);

      for (const unit of state.units) {
        if (unit.dead) {
          continue;
        }
        const distanceFromCenter = distance(CENTER, unit);
        const damage = getPrimeBlastDamage(distanceFromCenter);
        if (damage <= 0) {
          continue;
        }
        const damageResult = applyDamageToUnit(unit, damage, false);
        const actualDamage = damageResult.totalDamage;
        if (damageResult.shieldBroken) {
          addEffect("breach", unit, unit.team, 0.65, 1.2);
          log("breach", unit.team, `Team ${teamNumber(unit.team)}: Panzerhülle dauerhaft zerstört`);
        }
        state.totals.damage += actualDamage;
        state.totals.primeDamage += actualDamage;
        damageTotal += actualDamage;
        const hit = {
          id: unit.id,
          team: unit.team,
          distance: distanceFromCenter,
          damage: actualDamage,
          killed: false,
        };
        hits.push(hit);

        if (unit.hp <= 0) {
          unit.dead = true;
          hit.killed = true;
          kills += 1;
          state.bases[unit.team].losses += 1;
          addEffect(
            "explosion",
            unit,
            unit.team,
            0.72,
            unit.type === "tank" ? 1.8 : unit.type === "plane" ? 1.35 : 1.1,
          );
        }
      }

      state.units = state.units.filter((unit) => !unit.dead);
      state.totals.kills += kills;
      state.totals.primeKills += kills;
      state.totals.primeHits += hits.length;
      addEffect("prime-blast", CENTER, 2, PRIME_BLAST.duration, 1, 1, {
        innerRadius: PRIME_BLAST.innerRadius,
        outerRadius: PRIME_BLAST.outerRadius,
      });
      const result = {
        timestamp,
        innerRadius: PRIME_BLAST.innerRadius,
        outerRadius: PRIME_BLAST.outerRadius,
        hits,
        kills,
        damage: damageTotal,
      };
      log(
        "prime",
        null,
        `Primzahl ${timestamp}: ${hits.length} Figuren getroffen · ${kills} eliminiert · ${Math.round(damageTotal)} Schaden`,
      );
      return result;
    }

    function updateBase(base, delta) {
      base.cooldown -= delta;
      if (base.destroyed) {
        return;
      }
      const lastPressure = Math.max(base.lastAttacked, base.lastRecovery);
      if (state.time - lastPressure >= RULES.baseRegenDelay
        && base.hp >= base.maxHp * 0.5 && base.hp < base.maxHp) {
        const healed = Math.min(base.maxHp - base.hp, BASE_REGEN * delta);
        base.hp += healed;
        base.regeneration += healed;
        state.totals.regeneration += healed;
        state.totals.healing += healed;
      }
    }

    function updateUnitShield(unit, delta) {
      if (unit.type !== "tank" || unit.shieldDestroyed || unit.shieldHp <= 0
        || unit.shieldHp >= unit.maxShieldHp) {
        return;
      }
      const definition = UNIT_TYPES[unit.type];
      if (state.time - unit.lastShieldAttacked < definition.shieldRegenDelay) {
        return;
      }
      const previousShieldHp = unit.shieldHp;
      const healed = Math.min(unit.maxShieldHp - unit.shieldHp, definition.shieldRegen * delta);
      unit.shieldHp += healed;
      unit.shieldRegeneration += healed;
      if (previousShieldHp < unit.maxShieldHp && unit.shieldHp === unit.maxShieldHp) {
        addEffect("shield", unit, unit.team, 0.65, 1);
        log("shield", unit.team, `Team ${teamNumber(unit.team)}: Panzerhülle vollständig regeneriert`);
      }
    }

    function moveUnitTowardPosition(unit, position, delta, definition, targetTeam) {
      const dx = position.x - unit.x;
      const dy = position.y - unit.y;
      const targetDistance = Math.max(0.001, Math.hypot(dx, dy));
      let moveX = dx / targetDistance;
      let moveY = dy / targetDistance;
      const avoidance = avoidPrimeWall(unit, moveX, moveY, definition, position, {
        ref: { team: targetTeam },
      });
      moveX = avoidance.x;
      moveY = avoidance.y;
      const moveLength = Math.max(0.001, Math.hypot(moveX, moveY));
      unit.x += moveX / moveLength * definition.speed * delta;
      unit.y += moveY / moveLength * definition.speed * delta;
      unit.heading = Math.atan2(moveY, moveX) * 180 / Math.PI + 90;
      clampToArena(unit);
    }

    function findNearestRadarDrop(unit, kind) {
      let nearest = null;
      let bestDistance = Infinity;
      for (const drop of state.radarDrops) {
        if (drop.kind !== kind) {
          continue;
        }
        const candidateDistance = distance(unit, drop);
        if (candidateDistance < bestDistance) {
          nearest = drop;
          bestDistance = candidateDistance;
        }
      }
      return nearest;
    }

    function avoidRadarBomb(unit, delta, definition) {
      if (unit.type !== "fighter") {
        return false;
      }
      let bomb = unit.avoidingBombId === null
        ? null
        : state.radarDrops.find((drop) => drop.id === unit.avoidingBombId) || null;
      if (unit.avoidingBombId !== null && !bomb) {
        unit.avoidingBombId = null;
      }
      if (!bomb) {
        bomb = findNearestRadarDrop(unit, "bomb");
      }
      if (!bomb) {
        return false;
      }
      const bombDistance = distance(unit, bomb);
      const avoidanceRadius = RADAR_BLAST.outerRadius + definition.radius + RADAR.avoidMargin;
      if (unit.avoidingBombId !== bomb.id && bombDistance >= avoidanceRadius) {
        return false;
      }

      const directionX = bombDistance > 0.001 ? (unit.x - bomb.x) / bombDistance : Math.cos(unit.phase);
      const directionY = bombDistance > 0.001 ? (unit.y - bomb.y) / bombDistance : Math.sin(unit.phase);
      const arenaX = unit.x - CENTER.x;
      const arenaY = unit.y - CENTER.y;
      const arenaDistance = Math.max(0.001, Math.hypot(arenaX, arenaY));
      const outwardX = arenaX / arenaDistance;
      const outwardY = arenaY / arenaDistance;
      const outwardPressure = directionX * outwardX + directionY * outwardY;
      const tangentDirection = (-outwardY * directionX + outwardX * directionY) >= 0 ? 1 : -1;
      const tangent = arenaDistance > 85 && outwardPressure > 0 ? 1.5 * tangentDirection : 0;
      unit.avoidingBombId = bomb.id;
      unit.target = null;
      unit.retarget = 0;
      moveUnitTowardPosition(unit, {
        x: unit.x + (directionX - outwardY * tangent) * 10,
        y: unit.y + (directionY + outwardX * tangent) * 10,
      }, delta, definition, unit.team);
      return true;
    }

    function seekHealthDrop(unit, delta, definition) {
      if (unit.type !== "fighter" || unit.hp >= unit.maxHp) {
        return false;
      }
      const health = findNearestRadarDrop(unit, "health");
      if (!health) {
        return false;
      }
      unit.target = null;
      unit.retarget = 0;
      moveUnitTowardPosition(unit, health, delta, definition, unit.team);
      return true;
    }

    function updateFighterStaging(unit, delta, definition) {
      if (unit.type !== "fighter" || !unit.waitingForSquad) {
        return false;
      }
      if (state.bases[unit.team].destroyed) {
        unit.waitingForSquad = false;
        return false;
      }
      const waiting = state.units.filter((candidate) => !candidate.dead
        && candidate.team === unit.team && candidate.type === "fighter" && candidate.waitingForSquad
        && distance(candidate, basePosition(candidate.team)) <= RULES.squadRadius);
      if (waiting.length >= RULES.squadSize) {
        for (const candidate of waiting) {
          candidate.waitingForSquad = false;
          candidate.retarget = 0;
        }
        if (waiting.includes(unit)) {
          return false;
        }
      }

      unit.target = null;
      const ownBase = basePosition(unit.team);
      if (distance(unit, ownBase) > RULES.squadRadius) {
        moveUnitTowardPosition(unit, ownBase, delta, definition, unit.team);
        return true;
      }
      const enemyBase = basePosition(oppositeTeam(unit.team));
      unit.heading = Math.atan2(enemyBase.y - unit.y, enemyBase.x - unit.x) * 180 / Math.PI + 90;
      return true;
    }

    function updateUnit(unit, delta) {
      updateUnitShield(unit, delta);
      const definition = UNIT_TYPES[unit.type];
      if (avoidRadarBomb(unit, delta, definition)) {
        return;
      }
      if (seekHealthDrop(unit, delta, definition)) {
        return;
      }
      if (updateFighterStaging(unit, delta, definition)) {
        return;
      }
      unit.cooldown -= delta;
      unit.retarget -= delta;
      if (unit.retarget <= 0 || !targetValid(unit.target)) {
        unit.target = findTarget(unit);
        unit.retarget = 0.35 + random() * 0.25;
      }
      if (unit.target && unit.target.kind === "unit" && !canEngageUnits(unit)) {
        unit.target = findBaseTarget(unit);
      }
      if (!unit.target) {
        return;
      }

      const position = targetPosition(unit.target);
      const dx = position.x - unit.x;
      const dy = position.y - unit.y;
      const targetDistance = Math.max(0.001, Math.hypot(dx, dy));
      unit.heading = Math.atan2(dy, dx) * 180 / Math.PI + 90;
      const shotBlocked = isShotBlockedByPrimeWall(unit, position);
      if (targetDistance <= definition.range && shotBlocked && unit.cooldown <= 0) {
        state.bases[unit.team].primeWallBlocked += 1;
        state.totals.primeWallBlocked += 1;
        unit.cooldown = definition.attackInterval * (0.85 + random() * 0.3);
      }
      if (targetDistance <= definition.range && !shotBlocked) {
        if (unit.cooldown <= 0) {
          fire(unit, unit.target);
          unit.cooldown = definition.attackInterval * (0.85 + random() * 0.3);
        }
        return;
      }

      const strafe = Math.sin(state.time * 1.7 + unit.phase) * 0.45 * unit.strafe;
      let moveX = dx / targetDistance - dy / targetDistance * strafe;
      let moveY = dy / targetDistance + dx / targetDistance * strafe;
      const avoidance = avoidPrimeWall(unit, moveX, moveY, definition, position, unit.target);
      moveX = avoidance.x;
      moveY = avoidance.y;
      const moveLength = Math.max(0.001, Math.hypot(moveX, moveY));
      unit.x += moveX / moveLength * definition.speed * delta;
      unit.y += moveY / moveLength * definition.speed * delta;
      unit.heading = Math.atan2(moveY, moveX) * 180 / Math.PI + 90;
      clampToArena(unit);
    }

    function separateUnits(delta) {
      const strength = Math.min(1, delta * 8);
      for (let firstIndex = 0; firstIndex < state.units.length; firstIndex += 1) {
        const first = state.units[firstIndex];
        for (let secondIndex = firstIndex + 1; secondIndex < state.units.length; secondIndex += 1) {
          const second = state.units[secondIndex];
          const dx = second.x - first.x;
          const dy = second.y - first.y;
          const currentDistance = Math.max(0.001, Math.hypot(dx, dy));
          const minimum = (UNIT_TYPES[first.type].radius + UNIT_TYPES[second.type].radius) * 1.5;
          if (currentDistance >= minimum) {
            continue;
          }
          const push = (minimum - currentDistance) * 0.08 * strength;
          const moveX = dx / currentDistance * push;
          const moveY = dy / currentDistance * push;
          first.x -= moveX;
          first.y -= moveY;
          second.x += moveX;
          second.y += moveY;
          clampToArena(first);
          clampToArena(second);
        }
      }
    }

    function updateReinforcements() {
      for (const base of state.bases) {
        if (base.destroyed || !base.fighterDeployed) {
          continue;
        }
        const activeFighters = state.units.filter((unit) => !unit.dead
          && unit.team === base.team && unit.type === "fighter").length;
        if (activeFighters >= RULES.squadSize) {
          base.lastReinforcement = state.time;
          continue;
        }
        const wipedOut = activeFighters === 0;
        if (!wipedOut && state.time - base.lastReinforcement < RULES.reinforcementInterval) {
          continue;
        }

        const amount = wipedOut ? RULES.reinforcementFighters : RULES.squadSize - activeFighters;
        spawn("second", base.team, amount);
        base.lastReinforcement = state.time;
        base.reinforcementWaves += 1;
        state.totals.reinforcementWaves += 1;
        const oppositeBase = state.bases[oppositeTeam(base.team)];
        const oppositeUnderFire = state.time - oppositeBase.lastAttacked < RULES.baseRegenDelay;
        const healed = wipedOut && !oppositeBase.destroyed && !oppositeUnderFire
          ? Math.max(0, oppositeBase.maxHp - oppositeBase.hp)
          : 0;
        if (healed > 0) {
          oppositeBase.hp = oppositeBase.maxHp;
          oppositeBase.lastRecovery = state.time;
          oppositeBase.reinforcementHealing += healed;
          state.totals.reinforcementHealing += healed;
          state.totals.healing += healed;
          addEffect("shield", basePosition(oppositeBase.team), oppositeBase.team, 0.65, 1.5, base.team);
        }
        addEffect("shield", basePosition(base.team), base.team, 0.65, 1.2);
        log(
          "reinforcement",
          base.team,
          `Team ${base.number}: ${amount} Ersatz-Bot${amount === 1 ? "" : "s"}${healed > 0 ? ` · Team ${oppositeBase.number} voll geheilt` : ""}`,
        );
      }
    }

    function step(delta) {
      state.time += delta;
      updateRadar();
      for (const tracer of state.tracers) {
        tracer.life -= delta;
      }
      state.tracers = state.tracers.filter((tracer) => tracer.life > 0);
      for (const effect of state.effects) {
        effect.life -= delta;
      }
      state.effects = state.effects.filter((effect) => effect.life > 0);
      for (const unit of state.units) {
        if (!unit.dead) {
          updateUnit(unit, delta);
        }
      }
      state.units = state.units.filter((unit) => !unit.dead);
      updateReinforcements();

      for (const base of state.bases) {
        if (base.destroyed || base.shieldDown > 0) {
          continue;
        }
        let target = null;
        let bestDistance = BASE_RANGE;
        const origin = basePosition(base.team);
        for (const unit of state.units) {
          if (unit.team === base.team) {
            continue;
          }
          const candidateDistance = distance(origin, unit);
          if (candidateDistance <= bestDistance) {
            target = unit;
            bestDistance = candidateDistance;
          }
        }
        if (target) {
          base.towerAngle = Math.atan2(target.y - origin.y, target.x - origin.x) * 180 / Math.PI + 90;
          if (base.cooldown > 0) {
            continue;
          }
          fire(base, { kind: "unit", ref: target }, true);
          base.cooldown = BASE_INTERVAL;
        }
      }
      for (const base of state.bases) {
        updateBase(base, delta);
      }
      separateUnits(delta);
    }

    function update(deltaSeconds) {
      if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
        return;
      }
      const total = Math.min(deltaSeconds, 5);
      const steps = Math.max(1, Math.ceil(total / 0.25));
      const delta = total / steps;
      for (let index = 0; index < steps; index += 1) {
        step(delta);
      }
    }

    function getStats() {
      const teams = state.bases.map((base) => {
        const units = state.units.filter((unit) => unit.team === base.team);
        const active = { fighter: 0, tank: 0, plane: 0 };
        for (const unit of units) {
          active[unit.type] += 1;
        }
        const unitHp = units.reduce((sum, unit) => sum + unit.hp, 0);
        return {
          team: base.team,
          number: base.number,
          baseHp: base.hp,
          maxBaseHp: base.maxHp,
          destroyed: base.destroyed,
          points: base.points,
          shieldDown: base.shieldDown,
          active,
          activeTotal: units.length,
          unitHp,
          kills: base.kills,
          losses: base.losses,
          damageDealt: base.damageDealt,
          damageTaken: base.damageTaken,
          breaches: base.breaches,
          regeneration: base.regeneration,
          shieldRestore: base.shieldRestore,
          reinforcementHealing: base.reinforcementHealing,
          reinforcementWaves: base.reinforcementWaves,
          healing: base.regeneration + base.shieldRestore + base.reinforcementHealing,
          squadShots: base.squadShots,
          squadBlocked: base.squadBlocked,
          focusShots: base.focusShots,
          flankingHits: base.flankingHits,
          primeWallBlocked: base.primeWallBlocked,
          spawned: { ...base.spawned },
          recycled: { ...base.recycled },
          shots: base.shots,
          hits: base.hits,
          accuracy: base.shots > 0 ? base.hits / base.shots : 0,
          power: base.hp + unitHp,
        };
      });
      const ranked = [...teams].sort((first, second) => second.power - first.power || first.team - second.team);
      const leader = ranked[0].power === ranked[1].power ? null : ranked[0];
      const averageBaseHp = teams.reduce((sum, team) => sum + team.baseHp, 0) / teams.length;
      return {
        time: state.time,
        teams,
        leader,
        totals: {
          ...state.totals,
          spawned: { ...state.totals.spawned },
          active: state.units.length,
          accuracy: state.totals.shots > 0 ? state.totals.hits / state.totals.shots : 0,
          averageBaseHp,
        },
        events: state.events.map((event) => ({ ...event })),
      };
    }

    function getPrimeSnapshot() {
      const { currentTimestamp, nextPrime, lastExplosionTimestamp, explosions } = state.prime;
      return {
        currentTimestamp,
        nextPrime,
        lastExplosionTimestamp,
        explosions,
        secondsRemaining: currentTimestamp === null || nextPrime === null
          ? null
          : Math.max(0, nextPrime - currentTimestamp),
      };
    }

    function getRadarSnapshot() {
      return {
        angle: state.radar.angle,
        revolution: state.radar.revolution,
        drops: state.radarDrops.map((drop) => ({
          ...drop,
          remaining: drop.kind === "bomb"
            ? Math.max(0, Math.round((drop.explodeAt - state.time) * 1e6) / 1e6)
            : drop.kind === "health"
              ? Math.max(0, Math.round((drop.expiresAt - state.time) * 1e6) / 1e6)
              : null,
        })),
      };
    }

    function getSnapshot() {
      return {
        units: state.units.map((unit) => ({
          ...unit,
          target: unit.target ? { kind: unit.target.kind, team: unit.target.ref.team } : null,
          squadSize: unit.type === "fighter" ? countSquad(unit) : null,
        })),
        bases: state.bases.map((base) => ({
          team: base.team,
          number: base.number,
          hp: base.hp,
          maxHp: base.maxHp,
          destroyed: base.destroyed,
          points: base.points,
          shieldDown: base.shieldDown,
          towerAngle: base.towerAngle,
          lastAttacked: base.lastAttacked,
          lastRecovery: base.lastRecovery,
          regeneration: base.regeneration,
          shieldRestore: base.shieldRestore,
          reinforcementHealing: base.reinforcementHealing,
          reinforcementWaves: base.reinforcementWaves,
          healing: base.regeneration + base.shieldRestore + base.reinforcementHealing,
          ...basePosition(base.team),
        })),
        tracers: state.tracers.map((tracer) => ({ ...tracer })),
        effects: state.effects.map((effect) => ({ ...effect })),
        killSeq: state.killSeq,
        killFeed: state.killFeed.slice(-32).map((entry) => ({ ...entry })),
        prime: getPrimeSnapshot(),
        radar: getRadarSnapshot(),
        stats: getStats(),
      };
    }

    return {
      spawn,
      update,
      getStats,
      getSnapshot,
      setPrimeTimer,
      updatePrimeClock,
      triggerPrimeExplosion,
      scheduleRadarDrop,
      updateRadarClock,
    };
  }

  return {
    UNIT_TYPES,
    HAND_TYPES,
    RULES,
    TEAM_COLORS,
    BASE_MAX_HP,
    PRIME_BLAST,
    RADAR,
    RADAR_WAVE,
    RADAR_DEPLOY_LIMITS,
    RADAR_BLAST,
    basePosition,
    teamNumber,
    getStartingFighterCount,
    getPrimeBlastDamage,
    getRadarBlastDamage,
    getRadarClockEvent,
    isShotBlockedByPrimeWall,
    oppositeTeam,
    mulberry32,
    createGame,
  };
});
