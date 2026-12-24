(function attachRatAim(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.RatAim = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRatAimModule() {
  "use strict";

  // WICHTIG: Reine deterministische Spiel-Simulation einer abstrakten
  // Zielscheibe mit VIER Hamsterraedern: drei Seilraeder (Hoehe/gruen,
  // Breite/blau, Neigung/gelb) plus Triggerrad. Jedes Seilrad laeuft
  // unabhängig mit eigener Geschwindigkeit, Richtung und Zufallsdrift,
  // dadurch wackelt die Vorrichtung staendig unvorhersehbar. Alle Werte
  // sind fiktiv und enthalten keine realen Waffen-, Ballistik- oder
  // Ziel-Daten.

  // Trigger über den roten Seilzug: Das Triggerrad wickelt das Seil über
  // eine Umdrehung auf. Seilzug 0 = schlaff, 1 = voll gespannt. Ab dem
  // Auslöse-Schwellwert ist der Abzug betätigt und es wird gefeuert; erst
  // wenn das Seil wieder genug entspannt, schärft der Abzug nach (Hysterese).
  // Der Schusszeitpunkt haengt damit an der Umdrehungszeit 360/EffectiveSpeed:
  // schnelle Phasen feuern in kurzen Abstaenden, langsame lassen Pausen.
  const TRIGGER_PULL_THRESHOLD = 0.82; // Seilzug, ab dem der Abzug auslöst
  const TRIGGER_RELEASE_THRESHOLD = 0.35; // Seilzug, ab dem der Abzug wieder schärft
  const TARGET_RADIUS = 50;

  const MAX_DELTA_SECONDS = 1;
  const SHOT_LIMIT = 100;
  const COORD_LIMIT = 70;

  const ROPE_SPEED_MIN = -120;
  const ROPE_SPEED_MAX = 120;
  const ROPE_SPEED_DEFAULTS = Object.freeze({
    height: 30, // gruenes Seil: langsam vorwaerts
    width: -50, // blaues Seil: rueckwaerts
    tilt: 80, // gelbes Seil: schnell vorwaerts
  });

  const TRIGGER_SPEED_MIN = 0;
  const TRIGGER_SPEED_MAX = 180;
  const TRIGGER_SPEED_DEFAULT = 90;

  const SPREAD_MIN = 0;
  const SPREAD_MAX = 20;
  const SPREAD_DEFAULT = 6;

  const DRIFT_MAX = 30; // zusaetzliche Grad/s durch Zufallsdrift
  const TRIGGER_DRIFT_MAX = 75; // Triggerrad driftet staerker: Bursts und Pausen
  const DRIFT_STEP = 24; // maximale Aenderung pro Drift-Impuls
  const DRIFT_TIMER_MIN = 0.4;
  const DRIFT_TIMER_MAX = 1.2;

  // Peitscher-Ratten: Je Rad läuft eine zweite Ratte hinter der Laufratte
  // her und peitscht sie an. Je geringer der Abstand, desto staerker der
  // Tempo-Bonus. Der Peitscher folgt mit Reaktionsverzoegerung, dadurch
  // schwankt Abstand und Peitschenstaerke staendig (fiktive Mechanik).
  const WHIP_RANGE = 140; // Abstand, ab dem die Peitsche wirkungslos ist
  const WHIP_GAIN = 0.9; // maximaler zusaetzlicher Tempo-Faktor bei Abstand 0
  const WHIP_REACTION = 2.2; // Reaktionsgeschwindigkeit des Peitsachers (1/s)
  const WHIP_START_DISTANCE = 90; // Startabstand Peitscher -> Laufratte

  const TILT_AMPLITUDE = 35;
  const FULL_TURN = 360;
  const ROPE_KEYS = Object.freeze(["height", "width", "tilt"]);

  // Szenen-Geometrie (geteilte Quelle fuer Modell und View, damit Lauf,
  // Flugbahn und Einschlag visuell zusammenpassen). Alle Werte fiktiv.
  const SCENE = Object.freeze({
    pivotBaseX: 555,
    pivotBaseY: 245,
    widthRange: 70, // px seitlicher Versatz pro width-Einheit
    heightRange: 55, // px Hoehenversatz pro height-Einheit
    barrelLength: 130,
    targetX: 850,
    targetY: 245,
    pxPerCm: 1.5,
    flightSeconds: 1.3, // langsame, gut sichtbare Kugel Flugzeit
  });

  // Deterministischer Zielpunkt in cm aus der Vorrichtungsstellung:
  // width/tilt steuern X, height/tilt steuern Y (fiktive Kinematik).
  // fireShot addiert darauf die Streuung; die View richtet den Lauf
  // genau auf diesen Punkt aus, damit Optik und Ergebnis zusammenpassen.
  function aimPoint(gun) {
    const tiltNorm = gun.tilt / TILT_AMPLITUDE; // -1..1
    return {
      x: gun.width * 60 + tiltNorm * 20,
      y: gun.height * 60 + tiltNorm * 15,
    };
  }

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function round(value, digits) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }

  function normalizeAngle(angle) {
    return ((angle % FULL_TURN) + FULL_TURN) % FULL_TURN;
  }

  // Normierter Seilzug des Triggerrads in 0..1 über eine Umdrehung:
  // 0 Grad = schlaff, 180 Grad = voll gespannt (langgezogenes Seil).
  function ropePull(angle) {
    return (1 - Math.cos((angle * Math.PI) / 180)) / 2;
  }

  // Winkel, an denen der Seilzug die Schwellwerte kreuzt.
  const TRIGGER_FIRE_ANGLE = (Math.acos(1 - 2 * TRIGGER_PULL_THRESHOLD) * 180) / Math.PI;
  const TRIGGER_RELEASE_ANGLE = (Math.acos(1 - 2 * TRIGGER_RELEASE_THRESHOLD) * 180) / Math.PI;

  // Deterministischer FNV-1a-Hash mit Murmur3-Finalizer, abgebildet auf [0, 1).
  function hash01(value) {
    const text = String(value);
    let hash = 2166136261 >>> 0;

    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }

    hash ^= hash >>> 16;
    hash = Math.imul(hash, 2246822507);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 3266489909);
    hash ^= hash >>> 16;
    return (hash >>> 0) / 4294967296;
  }

  // Mulberry32: deterministischer PRNG fuer Drift und Schussstreuung.
  function nextRandom(state) {
    state.rngState = (state.rngState + 0x6d2b79f5) | 0;
    let t = state.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Drei unabhaengige Seilwerte aus den drei Seilrad-Winkeln:
  // height/width in -1..1, tilt in -35..35 Grad. Rein fiktive Kinematik.
  function gunValues(heightAngle, widthAngle, tiltAngle) {
    return {
      height: Math.sin((heightAngle * Math.PI) / 180),
      width: Math.sin((widthAngle * Math.PI) / 180),
      tilt: Math.sin((tiltAngle * Math.PI) / 180) * TILT_AMPLITUDE,
    };
  }

  function currentGun(state) {
    return gunValues(state.ropes.height.angle, state.ropes.width.angle, state.ropes.tilt.angle);
  }

  function ringForRadius(radius) {
    if (radius <= 5) {
      return 10;
    }
    if (radius <= 10) {
      return 9;
    }
    if (radius <= 20) {
      return 8;
    }
    if (radius <= 30) {
      return 7;
    }
    if (radius <= 40) {
      return 6;
    }
    if (radius <= TARGET_RADIUS) {
      return 5;
    }
    return null;
  }

  // Peitschenknall: Ab dieser Staerke (1 - Abstand/RANGE) knallt die Peitsche.
  const WHIP_CRACK_POWER = 0.8;
  const WHIP_CRACK_REARM = 0.5;

  function createRopeWheel(key) {
    return {
      angle: 0,
      speed: ROPE_SPEED_DEFAULTS[key],
      auto: true,
      drift: 0,
      driftEnabled: true,
      whipEnabled: true,
      driftTimer: DRIFT_TIMER_MIN + (ROPE_KEYS.indexOf(key) * 0.37) % (DRIFT_TIMER_MAX - DRIFT_TIMER_MIN),
      whipSpeed: ROPE_SPEED_DEFAULTS[key],
      whipDistance: WHIP_START_DISTANCE,
      crackArmed: true,
    };
  }

  function createSimulation(options = {}) {
    const seed = Number.isFinite(options.seed) ? options.seed >>> 0 : 1;
    const state = {
      time: 0,
      rngState: seed | 0,
      ropes: {
        height: createRopeWheel("height"),
        width: createRopeWheel("width"),
        tilt: createRopeWheel("tilt"),
      },
      trigger: {
        angle: 0,
        speed: TRIGGER_SPEED_DEFAULT,
        auto: true,
        armed: true,
        drift: 0,
        driftEnabled: true,
        whipEnabled: true,
        driftTimer: DRIFT_TIMER_MIN + 0.53,
        whipSpeed: TRIGGER_SPEED_DEFAULT,
        whipDistance: WHIP_START_DISTANCE,
        crackArmed: true,
      },
      spread: SPREAD_DEFAULT,
      driftEnabled: true,
      whipEnabled: true,
      shots: [], // neueste zuerst, maximal SHOT_LIMIT Eintraege
      totalShots: 0, // Schuesse seit letztem clearShots (fuer trigger.shots)
      crackSeq: 0,
      lastCrack: null,
      nextShotId: 1, // laeuft bewusst ueber clearShots hinweg weiter
    };

    // options wird als Controls-Patch interpretiert (z. B. { spread: 0 }).
    if (options && typeof options === "object") {
      setControls(state, options);
    }
    return state;
  }

  // Unbekannte Schlüssel und ungueltige Werte werden ignoriert,
  // numerische Werte werden auf ihre Bereiche geclampt.
  function setControls(state, patch) {
    if (!patch || typeof patch !== "object") {
      return;
    }

    for (const key of ROPE_KEYS) {
      const wheel = state.ropes[key];
      const autoKey = `${key}Auto`;
      const speedKey = `${key}Speed`;
      const angleKey = `${key}Angle`;
      if (typeof patch[autoKey] === "boolean") {
        wheel.auto = patch[autoKey];
      }
      if (patch[speedKey] !== undefined) {
        const speed = Number(patch[speedKey]);
        if (Number.isFinite(speed)) {
          wheel.speed = clamp(speed, ROPE_SPEED_MIN, ROPE_SPEED_MAX);
        }
      }
      if (patch[angleKey] !== undefined) {
        const angle = Number(patch[angleKey]);
        if (Number.isFinite(angle)) {
          // Manueller Winkel wird in [0, 360) normalisiert (360 -> 0, -90 -> 270).
          wheel.angle = normalizeAngle(angle);
        }
      }
      if (typeof patch[`${key}Whip`] === "boolean") {
        wheel.whipEnabled = patch[`${key}Whip`];
      }
      if (typeof patch[`${key}Drift`] === "boolean") {
        wheel.driftEnabled = patch[`${key}Drift`];
        if (!wheel.driftEnabled) {
          wheel.drift = 0;
        }
      }
    }

    if (typeof patch.triggerAuto === "boolean") {
      state.trigger.auto = patch.triggerAuto;
    }
    if (patch.triggerAngle !== undefined) {
      const angle = Number(patch.triggerAngle);
      if (Number.isFinite(angle)) {
        state.trigger.angle = normalizeAngle(angle);
      }
    }
    if (typeof patch.triggerWhip === "boolean") {
      state.trigger.whipEnabled = patch.triggerWhip;
    }
    if (typeof patch.triggerDrift === "boolean") {
      state.trigger.driftEnabled = patch.triggerDrift;
      if (!state.trigger.driftEnabled) {
        state.trigger.drift = 0;
      }
    }
    if (patch.triggerSpeed !== undefined) {
      const speed = Number(patch.triggerSpeed);
      if (Number.isFinite(speed)) {
        state.trigger.speed = clamp(speed, TRIGGER_SPEED_MIN, TRIGGER_SPEED_MAX);
      }
    }
    if (patch.spread !== undefined) {
      const spread = Number(patch.spread);
      if (Number.isFinite(spread)) {
        state.spread = clamp(spread, SPREAD_MIN, SPREAD_MAX);
      }
    }
    if (typeof patch.driftEnabled === "boolean") {
      state.driftEnabled = patch.driftEnabled;
      if (!state.driftEnabled) {
        for (const key of ROPE_KEYS) {
          state.ropes[key].drift = 0;
        }
        state.trigger.drift = 0;
      }
    }
    if (typeof patch.whipEnabled === "boolean") {
      state.whipEnabled = patch.whipEnabled;
    }
  }

  // Peitschenstaerke in 0..1, abhaengig vom Abstand des Peitsachers:
  // nah dran = volle Peitsche, ab WHIP_RANGE wirkungslos.
  function whipPower(wheel) {
    return clamp(1 - wheel.whipDistance / WHIP_RANGE, 0, 1);
  }

  function effectiveSpeed(state, wheel) {
    const base = state.driftEnabled && wheel.driftEnabled ? wheel.speed + wheel.drift : wheel.speed;
    const bonus = state.whipEnabled && wheel.whipEnabled ? WHIP_GAIN * whipPower(wheel) : 0;
    return base * (1 + bonus);
  }

  function triggerEffectiveSpeed(state) {
    const base = state.driftEnabled && state.trigger.driftEnabled
      ? state.trigger.speed + state.trigger.drift
      : state.trigger.speed;
    const bonus = state.whipEnabled && state.trigger.whipEnabled
      ? WHIP_GAIN * whipPower(state.trigger)
      : 0;
    return Math.max(0, base * (1 + bonus));
  }

  // Der Peitscher folgt der Laufratte mit Reaktionsverzoegerung: Bei
  // Tempoaenderungen (z. B. Drift-Impulse) waechst oder schrumpft der
  // Abstand, dadurch schwankt die Peitschenstaerke und damit das Tempo.
  // Exponentielle Reaktion: frame-rate-unabhaengig und niemals instant.
  function updateWhip(state, wheel, runnerSpeed, delta, key) {
    const reaction = 1 - Math.exp(-WHIP_REACTION * delta);
    wheel.whipSpeed = round(wheel.whipSpeed + (runnerSpeed - wheel.whipSpeed) * reaction, 6);
    // Abstand waechst, wenn die Laufratte in Laufrichtung schneller ist
    // als der Peitscher (Vorzeichen fuer rueckwaerts laufende Raeder).
    const direction = Math.sign(runnerSpeed) || Math.sign(wheel.speed) || 1;
    wheel.whipDistance = round(
      clamp(wheel.whipDistance + direction * (runnerSpeed - wheel.whipSpeed) * delta, 0, WHIP_RANGE),
      6,
    );
    // Knall-Erkennung mit Hysterese: Ueberschreitet die Staerke die
    // Schwelle, knallt die Peitsche einmal; unter die Relax-Schwelle
    // wird sie wieder scharf.
    const power = whipPower(wheel);
    if (wheel.crackArmed && power >= WHIP_CRACK_POWER) {
      wheel.crackArmed = false;
      state.crackSeq += 1;
      state.lastCrack = { wheel: key, seq: state.crackSeq };
    } else if (!wheel.crackArmed && power <= WHIP_CRACK_REARM) {
      wheel.crackArmed = true;
    }
  }

  // Zufallsdrift: in zufaelligen Abstaenden aendert sich der Drift-Anteil
  // jedes Rads inklusive Triggerrad (Random Walk), dadurch laufen die
  // Raeder unregelmaessig und der Seilzug loest mal in kurzen Abstaenden,
  // mal nach laengeren Pausen aus.
  function updateDrift(state, delta) {
    if (!state.driftEnabled) {
      return;
    }
    const wheels = [...ROPE_KEYS.map((key) => state.ropes[key]), state.trigger];
    for (const wheel of wheels) {
      if (!wheel.auto || !wheel.driftEnabled) {
        continue;
      }
      const driftMax = wheel === state.trigger ? TRIGGER_DRIFT_MAX : DRIFT_MAX;
      wheel.driftTimer = round(wheel.driftTimer - delta, 6);
      if (wheel.driftTimer <= 0) {
        wheel.driftTimer = round(
          DRIFT_TIMER_MIN + nextRandom(state) * (DRIFT_TIMER_MAX - DRIFT_TIMER_MIN),
          6,
        );
        wheel.drift = round(
          clamp(wheel.drift + (nextRandom(state) - 0.5) * DRIFT_STEP, -driftMax, driftMax),
          6,
        );
      }
    }
  }

  // Schuss aus aktueller Vorrichtungsstellung plus PRNG-Streuung.
  // Die Streuung ist eine Glocken-nahe Summe dreier Zufallswerte und
  // skaliert mit spread. spread 0 erzeugt keine Zufallsabweichung.
  function fireShot(state) {
    const index = state.totalShots + 1;
    const id = state.nextShotId;
    const gun = currentGun(state);
    const aim = aimPoint(gun);

    let x = aim.x;
    let y = aim.y;

    if (state.spread > 0) {
      const bellX = (nextRandom(state) + nextRandom(state) + nextRandom(state) - 1.5) / 1.5;
      const bellY = (nextRandom(state) + nextRandom(state) + nextRandom(state) - 1.5) / 1.5;
      x += bellX * state.spread;
      y += bellY * state.spread;
    }

    x = round(clamp(x, -COORD_LIMIT, COORD_LIMIT), 3);
    y = round(clamp(y, -COORD_LIMIT, COORD_LIMIT), 3);

    const radius = round(Math.hypot(x, y), 3);
    const shot = {
      id,
      index,
      time: round(state.time, 3),
      x,
      y,
      radius,
      ring: ringForRadius(radius),
    };

    state.nextShotId += 1;
    state.totalShots += 1;
    state.shots.unshift(shot);
    if (state.shots.length > SHOT_LIMIT) {
      state.shots.length = SHOT_LIMIT; // aeltesten Schuss verwerfen
    }

    return { ...shot };
  }

  function resetTrigger(state) {
    // Abzug wieder scharf machen; der Triggerwinkel bleibt erhalten.
    state.trigger.armed = true;
  }

  function clearShots(state) {
    state.shots = [];
    state.totalShots = 0;
    // nextShotId laeuft weiter, damit IDs eindeutig bleiben.
  }

  function update(state, deltaSeconds) {
    const delta = clamp(Number(deltaSeconds) || 0, 0, MAX_DELTA_SECONDS);
    state.time = round(state.time + delta, 6);

    updateDrift(state, delta);

    for (const key of ROPE_KEYS) {
      const wheel = state.ropes[key];
      if (wheel.auto && delta > 0) {
        const runnerSpeed = effectiveSpeed(state, wheel);
        if (state.whipEnabled && wheel.whipEnabled) {
          updateWhip(state, wheel, runnerSpeed, delta, key);
        }
        wheel.angle = round(
          normalizeAngle(wheel.angle + runnerSpeed * delta),
          6,
        );
      }
    }

    // Triggerwinkel laeuft modulo 360. Der rote Seilzug wickelt sich über
    // die Umdrehung auf: Kreuzt der Winkel den Auslöse-Winkel, während der
    // Abzug scharf ist, wird gefeuert (langgezogenes Seil = Abzug betätigt).
    // Erst das Kreuzen des Entspannungs-Winkels schärft wieder nach.
    // Da delta <= 1 s und die Speed gedeckelt ist, überstreicht ein Update
    // weniger als eine volle Umdrehung: höchstens ein Kreuzer pro Schwellwert.
    if (state.trigger.auto && state.trigger.speed > 0 && delta > 0) {
      const runnerSpeed = triggerEffectiveSpeed(state);
      if (state.whipEnabled && state.trigger.whipEnabled) {
        updateWhip(state, state.trigger, runnerSpeed, delta, "trigger");
      }
      const previousAngle = state.trigger.angle;
      const nextAngle = normalizeAngle(previousAngle + runnerSpeed * delta);
      state.trigger.angle = round(nextAngle, 6);
      const swept = (nextAngle - previousAngle + FULL_TURN) % FULL_TURN;
      const crosses = (target) => {
        const offset = (target - previousAngle + FULL_TURN) % FULL_TURN;
        return offset > 0 && offset <= swept;
      };
      if (!state.trigger.armed && crosses(TRIGGER_RELEASE_ANGLE)) {
        state.trigger.armed = true;
      }
      if (state.trigger.armed && crosses(TRIGGER_FIRE_ANGLE)) {
        state.trigger.armed = false;
        fireShot(state);
      }
    }

    return state;
  }

  function ropeSnapshot(state, key) {
    const wheel = state.ropes[key];
    return {
      angle: round(wheel.angle, 6),
      speed: wheel.speed,
      drift: round(state.driftEnabled && wheel.driftEnabled ? wheel.drift : 0, 6),
      effectiveSpeed: round(effectiveSpeed(state, wheel), 6),
      auto: wheel.auto,
      driftEnabled: wheel.driftEnabled,
      whipEnabled: wheel.whipEnabled,
      whip: {
        distance: round(clamp(wheel.whipDistance / WHIP_RANGE, 0, 1), 3),
        power: round(state.whipEnabled && wheel.whipEnabled ? whipPower(wheel) : 0, 3),
      },
    };
  }

  // Ring-Kategorien fuer Statistik und Entropie (Shannon ueber die Verteilung).
  const RING_CATEGORIES = Object.freeze(["10", "9", "8", "7", "6", "5", "miss"]);

  function shotCategory(shot) {
    return shot.ring === null || shot.ring === undefined ? "miss" : String(shot.ring);
  }

  function getSnapshot(state) {
    const gun = currentGun(state);
    const shots = state.shots.map((shot) => ({ ...shot }));

    const count = shots.length;
    let averageX = 0;
    let averageY = 0;
    let averageRadius = 0;
    const ringCounts = Object.fromEntries(RING_CATEGORIES.map((category) => [category, 0]));
    if (count > 0) {
      let sumX = 0;
      let sumY = 0;
      let sumRadius = 0;
      for (const shot of shots) {
        sumX += shot.x;
        sumY += shot.y;
        sumRadius += shot.radius;
        ringCounts[shotCategory(shot)] += 1;
      }
      averageX = round(sumX / count, 3);
      averageY = round(sumY / count, 3);
      averageRadius = round(sumRadius / count, 3);
    }

    // Shannon-Entropie der Ring-Verteilung in Bit (0 = ein Ring allein,
    // max = log2(7) bei Gleichverteilung ueber alle sieben Kategorien).
    let entropy = 0;
    if (count > 0) {
      for (const category of RING_CATEGORIES) {
        const share = ringCounts[category] / count;
        if (share > 0) {
          entropy -= share * Math.log2(share);
        }
      }
    }
    const entropyNorm = entropy / Math.log2(RING_CATEGORIES.length);

    // Radiale Streuung (Standardabweichung), CEP (Median-Radius: 50 % der
    // Schuesse liegen innerhalb) und Trefferquote.
    let variance = 0;
    const radii = [];
    let hits = 0;
    for (const shot of shots) {
      variance += (shot.radius - averageRadius) ** 2;
      radii.push(shot.radius);
      if (shot.ring !== null) {
        hits += 1;
      }
    }
    const stdDevRadius = count > 0 ? round(Math.sqrt(variance / count), 3) : 0;
    radii.sort((first, second) => first - second);
    const cep = count > 0 ? round(radii[Math.floor((count - 1) / 2)], 3) : 0;
    const hitRate = count > 0 ? round(hits / count, 3) : 0;

    return {
      time: round(state.time, 3),
      ropes: {
        height: ropeSnapshot(state, "height"),
        width: ropeSnapshot(state, "width"),
        tilt: ropeSnapshot(state, "tilt"),
      },
      trigger: {
        angle: round(state.trigger.angle, 6),
        speed: state.trigger.speed,
        effectiveSpeed: round(triggerEffectiveSpeed(state), 6),
        auto: state.trigger.auto,
        drift: round(state.driftEnabled && state.trigger.driftEnabled ? state.trigger.drift : 0, 6),
        driftEnabled: state.trigger.driftEnabled,
        whipEnabled: state.trigger.whipEnabled,
        pull: round(ropePull(state.trigger.angle), 3),
        armed: state.trigger.armed,
        pullThreshold: TRIGGER_PULL_THRESHOLD,
        releaseThreshold: TRIGGER_RELEASE_THRESHOLD,
        shots: state.totalShots,
        whip: {
          distance: round(clamp(state.trigger.whipDistance / WHIP_RANGE, 0, 1), 3),
          power: round(state.whipEnabled && state.trigger.whipEnabled ? whipPower(state.trigger) : 0, 3),
        },
      },
      gun: {
        height: round(gun.height, 4),
        width: round(gun.width, 4),
        tilt: round(gun.tilt, 4),
      },
      spread: state.spread,
      driftEnabled: state.driftEnabled,
      whipEnabled: state.whipEnabled,
      crackSeq: state.crackSeq,
      lastCrack: state.lastCrack ? { ...state.lastCrack } : null,
      shots,
      // Chronologische Reihe (aeltester Schuss zuerst) fuer Verbindungslinien.
      shotsChrono: shots.slice().reverse(),
      latestShot: shots.length > 0 ? { ...shots[0] } : null,
      stats: {
        count,
        averageX,
        averageY,
        averageRadius,
        ringCounts,
        entropy: round(entropy, 4),
        entropyNorm: round(entropyNorm, 4),
        stdDevRadius,
        cep,
        hitRate,
      },
    };
  }

  return {
    TRIGGER_PULL_THRESHOLD,
    TRIGGER_RELEASE_THRESHOLD,
    TARGET_RADIUS,
    SCENE,
    ROPE_SPEED_MIN,
    ROPE_SPEED_MAX,
    ROPE_SPEED_DEFAULTS,
    DRIFT_MAX,
    WHIP_RANGE,
    WHIP_GAIN,
    WHIP_REACTION,
    WHIP_CRACK_POWER,
    RING_CATEGORIES,
    whipPower,
    ropePull,
    aimPoint,
    shotCategory,
    createSimulation,
    getSnapshot,
    setControls,
    update,
    fireShot,
    resetTrigger,
    clearShots,
    hash01,
    gunValues,
  };
});
