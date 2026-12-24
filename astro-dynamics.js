(function attachAstroDynamics(root, factory) {
  const astronomy = root.Astronomy || (typeof require === "function" ? require("astronomy-engine") : null);
  const astroData = root.AstroData || (typeof require === "function" ? require("./astro.js") : null);
  let symbolic = root.SymbolicAstro || null;
  if (!symbolic && typeof require === "function") {
    try {
      symbolic = require("./symbolic-astro.js");
    } catch (error) {
      symbolic = null;
    }
  }
  const api = factory(astronomy, astroData, symbolic);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.AstroDynamics = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroDynamics(Astronomy, AstroData, SymbolicAstro) {
  "use strict";

  if (!Astronomy) {
    throw new Error("AstroDynamics benötigt die Astronomy Engine.");
  }
  if (!AstroData) {
    throw new Error("AstroDynamics benötigt AstroData (astro.js).");
  }

  const DEFAULT_VELOCITY_HOURS = 3;
  const DEFAULT_STATION_ORB = 0.05;
  const DEFAULT_STATION_HORIZON_DAYS = 400;
  const DEFAULT_STATION_STEP_DAYS = 1;
  const DEFAULT_STATION_VERIFY_HOURS = 12;
  const DEFAULT_VERIFY_TOLERANCE = 0.001;
  const DEFAULT_MAX_SAMPLES_PER_BODY = 5000;
  const DEFAULT_DECLINATION_ORB = 1;
  const DEFAULT_TREND_HOURS = 1;
  const DEFAULT_ASPECT_HORIZON_DAYS = 45;
  const DEFAULT_STEP_HOURS = 12;
  const DEFAULT_ASPECT_ANGLES = Object.freeze([0, 60, 90, 120, 180]);
  const DEFAULT_MAX_PER_PAIR = 1;
  const DEFAULT_MAX_REFINEMENTS = 2000;
  const DEFAULT_INGRESS_HORIZON_DAYS = 400;
  const DEFAULT_CALENDAR_HORIZON_DAYS = 90;
  const DEFAULT_MAX_EVENTS = 50;
  const SEARCH_OPTIONS = Object.freeze({ dt_tolerance_seconds: 0.05 });
  const INTERPRETATION_NOTE = "Deutungsregeln (Phasen, Aspekte, Stationen) sind eine offene symbolische Konfiguration, keine Vorhersage.";
  const FALLBACK_BODY_NAMES = Object.freeze({
    Sun: "Sonne",
    Moon: "Mond",
    Mercury: "Merkur",
    Venus: "Venus",
    Mars: "Mars",
    Jupiter: "Jupiter",
    Saturn: "Saturn",
    Uranus: "Uranus",
    Neptune: "Neptun",
    Pluto: "Pluto",
  });
  const FALLBACK_SIGN_NAMES = Object.freeze([
    "Widder", "Stier", "Zwillinge", "Krebs", "Löwe", "Jungfrau",
    "Waage", "Skorpion", "Schütze", "Steinbock", "Wassermann", "Fische",
  ]);
  const FALLBACK_ASPECT_NAMES = Object.freeze({
    0: "Konjunktion",
    60: "Sextil",
    90: "Quadrat",
    120: "Trigon",
    180: "Opposition",
  });

  function normalizeLongitude(value) {
    return ((value % 360) + 360) % 360;
  }

  function longitudeOffset(value) {
    let offset = value;
    while (offset <= -180) offset += 360;
    while (offset > 180) offset -= 360;
    return offset;
  }

  function isValidDate(date) {
    return Boolean(date) && typeof date.getTime === "function" && Number.isFinite(date.getTime());
  }

  function assertPositiveNumber(value, name) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new TypeError(`${name} muss eine positive endliche Zahl sein.`);
    }
  }

  function asTime(date) {
    return Astronomy.MakeTime(date);
  }

  function getBodyName(body) {
    const symbolicNames = SymbolicAstro && SymbolicAstro.BODY_NAMES;
    return (symbolicNames && symbolicNames[body]) || FALLBACK_BODY_NAMES[body] || String(body);
  }

  function getSignName(signIndex) {
    const symbolicSigns = SymbolicAstro && SymbolicAstro.SIGNS;
    if (symbolicSigns && symbolicSigns[signIndex] && symbolicSigns[signIndex].name) {
      return symbolicSigns[signIndex].name;
    }
    return FALLBACK_SIGN_NAMES[signIndex] ?? `Zeichen ${signIndex}`;
  }

  function getAspectName(angle) {
    const symbolicAspects = SymbolicAstro && SymbolicAstro.ASPECTS;
    if (Array.isArray(symbolicAspects)) {
      const found = symbolicAspects.find((entry) => entry.angle === angle);
      if (found) return found.name;
    }
    return FALLBACK_ASPECT_NAMES[angle] ?? `${angle}°`;
  }

  function formatLongitude(value) {
    return Number.isFinite(value) ? `${value.toFixed(4)}°` : "–";
  }

  function getLongitudeAt(body, date) {
    return normalizeLongitude(Astronomy.Ecliptic(Astronomy.GeoVector(body, asTime(date), true)).elon);
  }

  function createObserverFromSnapshot(snapshot) {
    const observer = snapshot && snapshot.observer;
    if (observer && Number.isFinite(observer.latitude) && Number.isFinite(observer.longitude)) {
      return new Astronomy.Observer(observer.latitude, observer.longitude, observer.height ?? 0);
    }
    return AstroData.createObserver();
  }

  function getDeclinationAt(body, date, observer) {
    return AstroData.getBodyPosition(body, date, observer).equatorialJ2000.dec;
  }

  function getSnapshotBodies(snapshot, bodies) {
    if (Array.isArray(bodies) && bodies.length > 0) return [...bodies];
    return (snapshot.positions ?? []).map((position) => position.body);
  }

  function getLongitudeVelocity(body, date, options = {}) {
    if (typeof body !== "string" || body.length === 0) {
      throw new TypeError("getLongitudeVelocity benötigt einen Körpernamen.");
    }
    if (!isValidDate(date)) {
      throw new TypeError("getLongitudeVelocity benötigt ein gültiges Datum.");
    }
    const hours = options.hours ?? DEFAULT_VELOCITY_HOURS;
    assertPositiveNumber(hours, "hours");
    const halfMs = hours * 3600000;
    const before = getLongitudeAt(body, new Date(date.getTime() - halfMs));
    const after = getLongitudeAt(body, new Date(date.getTime() + halfMs));
    return longitudeOffset(after - before) / (2 * hours / 24);
  }

  function refineStation(body, bracketStart, bracketEnd, velocityAt, options) {
    // Astronomy.Search findet nur aufsteigende Nullstellen; absteigende Kreuzungen
    // werden durch Negation der Zielfunktion behandelt.
    const raw = (time) => velocityAt(time.date);
    const target = options.ascending ? raw : (time) => -raw(time);
    let found = null;
    try {
      found = Astronomy.Search(target, asTime(bracketStart), asTime(bracketEnd), SEARCH_OPTIONS);
    } catch (error) {
      return null;
    }
    if (!found || !isValidDate(found.date)) return null;
    const time = found.date;
    const verifyMs = options.verifyHours * 3600000;
    const velocityBefore = velocityAt(new Date(time.getTime() - verifyMs));
    const velocityAfter = velocityAt(new Date(time.getTime() + verifyMs));
    const velocityAtStation = velocityAt(time);
    const signChange = (velocityBefore > 0 && velocityAfter < 0) || (velocityBefore < 0 && velocityAfter > 0);
    if (!signChange || Math.abs(velocityAtStation) > options.verifyTolerance) return null;
    return {
      time,
      fromPhase: velocityBefore > 0 ? "direct" : "retrograde",
      toPhase: velocityAfter > 0 ? "direct" : "retrograde",
      longitude: getLongitudeAt(body, time),
      velocityBefore,
      velocityAfter,
      source: "engine",
    };
  }

  function findNextStation(body, startDate, options) {
    const stepMs = options.stepDays * 86400000;
    const endMs = startDate.getTime() + options.horizonDays * 86400000;
    const velocityAt = (date) => getLongitudeVelocity(body, date, { hours: options.velocityHours });
    let previousTime = startDate;
    let previousVelocity = velocityAt(startDate);
    let samples = 1;
    for (let timeMs = startDate.getTime() + stepMs; timeMs <= endMs && samples < options.maxSamples; timeMs += stepMs) {
      samples += 1;
      const currentTime = new Date(timeMs);
      const currentVelocity = velocityAt(currentTime);
      const crosses = (previousVelocity > 0 && currentVelocity <= 0)
        || (previousVelocity < 0 && currentVelocity >= 0);
      if (crosses) {
        const station = refineStation(body, previousTime, currentTime, velocityAt, {
          ascending: previousVelocity < 0,
          verifyHours: options.verifyHours,
          verifyTolerance: options.verifyTolerance,
        });
        if (station) return station;
      }
      previousTime = currentTime;
      previousVelocity = currentVelocity;
    }
    return null;
  }

  function getRetrogradeModel(snapshot, options = {}) {
    if (!snapshot || !isValidDate(snapshot.time)) {
      throw new TypeError("getRetrogradeModel benötigt einen Snapshot mit gültiger time.");
    }
    const stationOrb = options.stationOrb ?? DEFAULT_STATION_ORB;
    if (!Number.isFinite(stationOrb) || stationOrb < 0) {
      throw new TypeError("stationOrb muss eine nicht-negative endliche Zahl sein.");
    }
    const includeStations = options.includeStations !== false;
    const horizonDays = options.horizonDays ?? DEFAULT_STATION_HORIZON_DAYS;
    const stepDays = options.stepDays ?? DEFAULT_STATION_STEP_DAYS;
    const velocityHours = options.velocityHours ?? DEFAULT_VELOCITY_HOURS;
    const verifyHours = options.verifyHours ?? DEFAULT_STATION_VERIFY_HOURS;
    const verifyTolerance = options.verifyTolerance ?? DEFAULT_VERIFY_TOLERANCE;
    const maxSamples = options.maxSamplesPerBody ?? DEFAULT_MAX_SAMPLES_PER_BODY;
    assertPositiveNumber(horizonDays, "horizonDays");
    assertPositiveNumber(stepDays, "stepDays");
    assertPositiveNumber(velocityHours, "velocityHours");
    assertPositiveNumber(verifyHours, "verifyHours");
    assertPositiveNumber(maxSamples, "maxSamplesPerBody");
    const bodies = getSnapshotBodies(snapshot, options.bodies);
    const entries = bodies.map((body) => {
      const position = (snapshot.positions ?? []).find((candidate) => candidate.body === body);
      const longitude = position && position.geo && Number.isFinite(position.geo.longitude)
        ? normalizeLongitude(position.geo.longitude)
        : getLongitudeAt(body, snapshot.time);
      const velocity = getLongitudeVelocity(body, snapshot.time, { hours: velocityHours });
      const phase = velocity > stationOrb
        ? "direct"
        : velocity < -stationOrb ? "retrograde" : "stationary";
      const nextStation = includeStations
        ? findNextStation(body, snapshot.time, {
          horizonDays,
          stepDays,
          velocityHours,
          verifyHours,
          verifyTolerance,
          maxSamples,
        })
        : null;
      return { body, longitude, velocity, phase, nextStation };
    });

    return {
      time: snapshot.time,
      bodies: entries,
      config: {
        stationOrb,
        includeStations,
        horizonDays,
        stepDays,
        velocityHours,
        verifyHours,
        verifyTolerance,
        maxSamplesPerBody: maxSamples,
        velocityDefinition: "Zentrale Differenz geozentrischer ekliptikaler Längen (ECT, mit Aberration) über +/- velocityHours Stunden, in Grad/Tag.",
        stationDefinition: "Echte Nullstelle der Längengeschwindigkeit: grobe Suche mit stepDays, Verfeinerung mit Astronomy.Search, Verifikation über Vorzeichenwechsel und frische Geschwindigkeit am Event.",
        interpretation: "symbolic",
        interpretationNote: INTERPRETATION_NOTE,
      },
    };
  }

  function getDeclinationAspects(snapshot, options = {}) {
    if (!snapshot || !isValidDate(snapshot.time)) {
      throw new TypeError("getDeclinationAspects benötigt einen Snapshot mit gültiger time.");
    }
    const orbLimit = options.orb ?? DEFAULT_DECLINATION_ORB;
    if (!Number.isFinite(orbLimit) || orbLimit < 0) {
      throw new TypeError("orb muss eine nicht-negative endliche Zahl sein.");
    }
    const includeTrend = options.includeTrend !== false;
    const trendHours = options.trendHours ?? DEFAULT_TREND_HOURS;
    assertPositiveNumber(trendHours, "trendHours");
    const bodies = getSnapshotBodies(snapshot, options.bodies);
    const positions = (snapshot.positions ?? []).filter((position) => (
      bodies.includes(position.body)
      && position.equatorialJ2000
      && Number.isFinite(position.equatorialJ2000.dec)
    ));
    const observer = includeTrend ? createObserverFromSnapshot(snapshot) : null;
    const trendDate = includeTrend ? new Date(snapshot.time.getTime() + trendHours * 3600000) : null;
    const trendCache = new Map();
    const trendDeclination = (body) => {
      if (!trendCache.has(body)) {
        try {
          trendCache.set(body, getDeclinationAt(body, trendDate, observer));
        } catch (error) {
          trendCache.set(body, null);
        }
      }
      return trendCache.get(body);
    };
    const pairs = [];

    for (let first = 0; first < positions.length; first += 1) {
      for (let second = first + 1; second < positions.length; second += 1) {
        const position1 = positions[first];
        const position2 = positions[second];
        const dec1 = position1.equatorialJ2000.dec;
        const dec2 = position2.equatorialJ2000.dec;
        const difference = dec1 - dec2;
        const sum = dec1 + dec2;
        const parallelOrb = Math.abs(difference);
        const contraParallelOrb = Math.abs(sum);
        const orb = Math.min(parallelOrb, contraParallelOrb);
        const active = orb <= orbLimit;
        const aspect = !active
          ? null
          : parallelOrb <= contraParallelOrb ? "Parallel" : "Contra-Parallel";
        let applying = null;
        let nextOrb = null;
        if (includeTrend && active) {
          const next1 = trendDeclination(position1.body);
          const next2 = trendDeclination(position2.body);
          if (Number.isFinite(next1) && Number.isFinite(next2)) {
            nextOrb = aspect === "Parallel" ? Math.abs(next1 - next2) : Math.abs(next1 + next2);
            const currentOrb = aspect === "Parallel" ? parallelOrb : contraParallelOrb;
            applying = nextOrb < currentOrb;
          }
        }
        pairs.push({
          body1: position1.body,
          body2: position2.body,
          dec1,
          dec2,
          difference,
          sum,
          parallelOrb,
          contraParallelOrb,
          aspect,
          orb,
          active,
          applying,
          nextOrb,
        });
      }
    }

    const active = pairs
      .filter((pair) => pair.active)
      .sort((first, second) => first.orb - second.orb);

    return {
      time: snapshot.time,
      pairs,
      active,
      config: {
        orb: orbLimit,
        includeTrend,
        trendHours,
        bodies: positions.map((position) => position.body),
        definition: "Parallel: |dec1-dec2| <= orb; Contra-Parallel: |dec1+dec2| <= orb; sind beide innerhalb des Orbs, gilt der kleinere. Deklinationen aus equatorialJ2000 (EQJ, topozentrisch). Längenaspekte werden nicht vermischt.",
        trendDefinition: `applying vergleicht den Orb des aktiven Aspekts mit der echten Deklination ${trendHours} h später (annähernd, wenn der Orb kleiner wird).`,
        interpretation: "symbolic",
        interpretationNote: INTERPRETATION_NOTE,
      },
    };
  }

  function createSampleTimes(startMs, endMs, stepMs) {
    const times = [startMs];
    for (let timeMs = startMs + stepMs; timeMs < endMs; timeMs += stepMs) {
      times.push(timeMs);
    }
    if (times[times.length - 1] !== endMs) times.push(endMs);
    return times;
  }

  function createLongitudeSampler(bodies, times) {
    const cache = new Map();
    return (body) => {
      if (!cache.has(body)) {
        cache.set(body, times.map((timeMs) => getLongitudeAt(body, new Date(timeMs))));
      }
      return cache.get(body);
    };
  }

  function refineAspectEvent(body1, body2, angle, target, bracketStart, bracketEnd, ascending, startMs, endMs, verifyTolerance) {
    const offsetFunction = (time) => longitudeOffset(
      getLongitudeAt(body1, time.date) - getLongitudeAt(body2, time.date) - target,
    );
    const searchFunction = ascending ? offsetFunction : (time) => -offsetFunction(time);
    let found = null;
    try {
      found = Astronomy.Search(searchFunction, asTime(bracketStart), asTime(bracketEnd), SEARCH_OPTIONS);
    } catch (error) {
      return null;
    }
    if (!found || !isValidDate(found.date)) return null;
    const time = found.date;
    if (time.getTime() <= startMs || time.getTime() > endMs) return null;
    const orb = Math.abs(offsetFunction(found));
    if (orb > verifyTolerance) return null;
    const name = getAspectName(angle);
    return {
      id: `aspect:${body1}:${body2}:${angle}:${time.toISOString()}`,
      type: "aspect",
      time,
      body1,
      body2,
      bodies: [body1, body2],
      aspect: name,
      aspectTarget: angle,
      targetLongitude: normalizeLongitude(target),
      orb,
      title: `${name} ${getBodyName(body1)}–${getBodyName(body2)}`,
      detail: `Exakter geozentrischer Längenaspekt (ECT, mit Aberration): relative Länge ${formatLongitude(normalizeLongitude(target))} entspricht ${name} (${angle}°), Orb ${orb.toExponential(2)}°.`,
      source: "engine",
    };
  }

  function findNextAspectEvents(snapshot, options = {}) {
    if (!snapshot || !isValidDate(snapshot.time)) {
      throw new TypeError("findNextAspectEvents benötigt einen Snapshot mit gültiger time.");
    }
    const horizonDays = options.horizonDays ?? DEFAULT_ASPECT_HORIZON_DAYS;
    const stepHours = options.stepHours ?? DEFAULT_STEP_HOURS;
    const aspectAngles = Array.isArray(options.aspects) && options.aspects.length > 0
      ? [...options.aspects]
      : [...DEFAULT_ASPECT_ANGLES];
    const maxPerPair = options.maxPerPair ?? DEFAULT_MAX_PER_PAIR;
    const verifyTolerance = options.verifyTolerance ?? DEFAULT_VERIFY_TOLERANCE;
    const maxRefinements = options.maxRefinements ?? DEFAULT_MAX_REFINEMENTS;
    assertPositiveNumber(horizonDays, "horizonDays");
    assertPositiveNumber(stepHours, "stepHours");
    assertPositiveNumber(maxRefinements, "maxRefinements");
    if (!Number.isInteger(maxPerPair) || maxPerPair < 1) {
      throw new TypeError("maxPerPair muss eine positive ganze Zahl sein.");
    }
    const bodies = getSnapshotBodies(snapshot, options.bodies);
    const startMs = snapshot.time.getTime();
    const endMs = startMs + horizonDays * 86400000;
    const times = createSampleTimes(startMs, endMs, stepHours * 3600000);
    const sampleLongitudes = createLongitudeSampler(bodies, times);
    const longitudes = new Map(bodies.map((body) => [body, sampleLongitudes(body)]));
    const events = [];
    let refinements = 0;

    for (let first = 0; first < bodies.length; first += 1) {
      for (let second = first + 1; second < bodies.length; second += 1) {
        const body1 = bodies[first];
        const body2 = bodies[second];
        const longitudes1 = longitudes.get(body1);
        const longitudes2 = longitudes.get(body2);
        const pairEvents = [];
        for (const angle of aspectAngles) {
          const targets = angle === 0 ? [0] : angle === 180 ? [180] : [angle, 360 - angle];
          for (const target of targets) {
            const offsetAt = (index) => longitudeOffset(longitudes1[index] - longitudes2[index] - target);
            let previousOffset = offsetAt(0);
            for (let index = 1; index < times.length && refinements < maxRefinements; index += 1) {
              const currentOffset = offsetAt(index);
              const crossed = (previousOffset < 0 && currentOffset >= 0)
                || (previousOffset > 0 && currentOffset <= 0);
              if (crossed && Math.abs(currentOffset - previousOffset) < 180) {
                refinements += 1;
                const event = refineAspectEvent(
                  body1,
                  body2,
                  angle,
                  target,
                  new Date(times[index - 1]),
                  new Date(times[index]),
                  previousOffset < 0,
                  startMs,
                  endMs,
                  verifyTolerance,
                );
                if (event) pairEvents.push(event);
              }
              previousOffset = currentOffset;
            }
          }
        }
        pairEvents.sort((firstEvent, secondEvent) => firstEvent.time - secondEvent.time);
        events.push(...pairEvents.slice(0, maxPerPair));
      }
    }

    return events.sort((firstEvent, secondEvent) => firstEvent.time - secondEvent.time);
  }

  function findNextIngressForBody(body, longitudes, times, startMs, endMs, verifyTolerance) {
    for (let index = 1; index < times.length; index += 1) {
      const previousLongitude = longitudes[index - 1];
      const currentLongitude = longitudes[index];
      const previousSign = Math.floor(previousLongitude / 30) % 12;
      const currentSign = Math.floor(currentLongitude / 30) % 12;
      const delta = longitudeOffset(currentLongitude - previousLongitude);
      if (previousSign === currentSign || Math.abs(delta) >= 30) continue;
      const direction = delta > 0 ? "forward" : "backward";
      const target = normalizeLongitude((delta > 0 ? currentSign : previousSign) * 30);
      const offsetFunction = (time) => longitudeOffset(getLongitudeAt(body, time.date) - target);
      const ascending = offsetFunction(asTime(new Date(times[index - 1]))) < 0;
      const searchFunction = ascending ? offsetFunction : (time) => -offsetFunction(time);
      let found = null;
      try {
        found = Astronomy.Search(
          searchFunction,
          asTime(new Date(times[index - 1])),
          asTime(new Date(times[index])),
          SEARCH_OPTIONS,
        );
      } catch (error) {
        continue;
      }
      if (!found || !isValidDate(found.date)) continue;
      const time = found.date;
      if (time.getTime() <= startMs || time.getTime() > endMs) continue;
      const orb = Math.abs(offsetFunction(found));
      if (orb > verifyTolerance) continue;
      return {
        id: `ingress:${body}:${target}:${time.toISOString()}`,
        type: "ingress",
        time,
        body,
        bodies: [body],
        signIndex: currentSign,
        sign: getSignName(currentSign),
        targetLongitude: target,
        direction,
        orb,
        title: `${getBodyName(body)}-Ingress in ${getSignName(currentSign)}`,
        detail: `Geozentrische ekliptikale Länge (ECT, mit Aberration) überschreitet ${formatLongitude(target)} ${direction === "forward" ? "aufwärts" : "abwärts"}, Orb ${orb.toExponential(2)}°.`,
        source: "engine",
      };
    }
    return null;
  }

  function findNextIngressEvents(snapshot, options = {}) {
    if (!snapshot || !isValidDate(snapshot.time)) {
      throw new TypeError("findNextIngressEvents benötigt einen Snapshot mit gültiger time.");
    }
    const horizonDays = options.horizonDays ?? DEFAULT_INGRESS_HORIZON_DAYS;
    const stepHours = options.stepHours ?? DEFAULT_STEP_HOURS;
    const verifyTolerance = options.verifyTolerance ?? DEFAULT_VERIFY_TOLERANCE;
    assertPositiveNumber(horizonDays, "horizonDays");
    assertPositiveNumber(stepHours, "stepHours");
    const bodies = getSnapshotBodies(snapshot, options.bodies);
    const startMs = snapshot.time.getTime();
    const endMs = startMs + horizonDays * 86400000;
    const times = createSampleTimes(startMs, endMs, stepHours * 3600000);
    const sampleLongitudes = createLongitudeSampler(bodies, times);
    const events = [];

    for (const body of bodies) {
      const event = findNextIngressForBody(body, sampleLongitudes(body), times, startMs, endMs, verifyTolerance);
      if (event) events.push(event);
    }

    return events.sort((firstEvent, secondEvent) => firstEvent.time - secondEvent.time);
  }

  function standardizeEvent(candidate, fallback) {
    const bodies = Array.isArray(candidate.bodies) && candidate.bodies.length > 0
      ? [...candidate.bodies]
      : candidate.body
        ? [candidate.body]
        : candidate.body1 && candidate.body2 ? [candidate.body1, candidate.body2] : [];
    return {
      ...candidate,
      id: candidate.id ?? `${candidate.type ?? fallback.type}:${bodies.join("+")}:${candidate.time.toISOString()}`,
      type: candidate.type ?? fallback.type,
      time: candidate.time,
      title: candidate.title ?? fallback.title,
      body: candidate.body ?? bodies[0] ?? null,
      bodies,
      detail: candidate.detail ?? "",
      source: candidate.source ?? fallback.source,
    };
  }

  function createTransitCalendar(input, options = {}) {
    if (!input || !input.snapshot || !isValidDate(input.snapshot.time)) {
      throw new TypeError("createTransitCalendar benötigt input.snapshot mit gültiger time.");
    }
    const snapshot = input.snapshot;
    const horizonDays = options.horizonDays ?? DEFAULT_CALENDAR_HORIZON_DAYS;
    const maxEvents = options.maxEvents ?? DEFAULT_MAX_EVENTS;
    if (!Number.isFinite(horizonDays) || horizonDays < 0) {
      throw new TypeError("horizonDays muss eine nicht-negative endliche Zahl sein.");
    }
    if (!Number.isInteger(maxEvents) || maxEvents < 1) {
      throw new TypeError("maxEvents muss eine positive ganze Zahl sein.");
    }
    const startMs = snapshot.time.getTime();
    const horizonMs = horizonDays * 86400000;
    const candidates = [];
    const collect = (event) => {
      if (event && isValidDate(event.time)) candidates.push(event);
    };
    const arrayOf = (value) => (Array.isArray(value) ? value : []);

    for (const raw of arrayOf(input.aspectEvents)) {
      if (!raw || !isValidDate(raw.time)) continue;
      collect(standardizeEvent(raw, {
        type: "aspect",
        source: "engine",
        title: raw.body1 && raw.body2
          ? `${getAspectName(raw.aspectTarget)} ${getBodyName(raw.body1)}–${getBodyName(raw.body2)}`
          : "Längenaspekt",
      }));
    }

    for (const raw of arrayOf(input.ingressEvents)) {
      if (!raw || !isValidDate(raw.time)) continue;
      collect(standardizeEvent(raw, {
        type: "ingress",
        source: "engine",
        title: raw.body ? `${getBodyName(raw.body)}-Ingress${raw.sign ? ` in ${raw.sign}` : ""}` : "Zeichen-Ingress",
      }));
    }

    for (const entry of arrayOf(input.retrogradeModel?.bodies)) {
      const station = entry && entry.nextStation;
      if (!station || !isValidDate(station.time)) continue;
      const velocityText = Number.isFinite(station.velocityBefore) && Number.isFinite(station.velocityAfter)
        ? ` (v davor ${station.velocityBefore.toFixed(4)}, danach ${station.velocityAfter.toFixed(4)} Grad/Tag)`
        : "";
      collect({
        id: `station:${entry.body}:${station.time.toISOString()}`,
        type: "station",
        time: station.time,
        body: entry.body,
        bodies: [entry.body],
        fromPhase: station.fromPhase ?? null,
        toPhase: station.toPhase ?? null,
        longitude: station.longitude ?? null,
        title: `Station ${getBodyName(entry.body)}`,
        detail: `Nullstelle der Längengeschwindigkeit: ${station.fromPhase ?? "?"} → ${station.toPhase ?? "?"} bei ${formatLongitude(station.longitude)}${velocityText}.`,
        source: "engine",
      });
    }

    for (const transit of arrayOf(input.houseModel?.houseTransits)) {
      if (!transit || !isValidDate(transit.time)) continue;
      const bodies = Array.isArray(transit.bodies) && transit.bodies.length > 0
        ? [...transit.bodies]
        : transit.body ? [transit.body] : [];
      collect({
        ...transit,
        id: transit.id ?? `house:${bodies.join("+")}:${transit.house ?? transit.houseNumber ?? "?"}:${transit.time.toISOString()}`,
        type: "house",
        time: transit.time,
        body: transit.body ?? bodies[0] ?? null,
        bodies,
        title: transit.title ?? `Haustransit${transit.house != null ? ` Haus ${transit.house}` : ""}`,
        detail: transit.detail ?? "",
        source: transit.source ?? "model",
      });
    }

    const symbolicMoon = input.symbolicModel && input.symbolicModel.moon;
    const symbolicIngress = symbolicMoon && (symbolicMoon.voidOfCourse?.ingress ?? symbolicMoon.ingress);
    if (symbolicIngress && isValidDate(symbolicIngress.time)) {
      collect({
        id: `ingress:Moon:symbolic:${symbolicIngress.time.toISOString()}`,
        type: "ingress",
        time: symbolicIngress.time,
        body: "Moon",
        bodies: ["Moon"],
        signIndex: symbolicIngress.signIndex ?? null,
        sign: symbolicIngress.sign ?? null,
        targetLongitude: symbolicIngress.targetLongitude ?? null,
        title: `Mond-Ingress${symbolicIngress.sign ? ` in ${symbolicIngress.sign}` : ""} (symbolisch)`,
        detail: "Symbolischer Mond-Ingress aus SymbolicAstro (Engine-Suche, symbolische Deutungskonfiguration).",
        source: "symbolic",
      });
    }

    const addEclipse = (category, eclipse, peak, body, title) => {
      if (!eclipse || !isValidDate(peak)) return;
      collect({
        id: `eclipse:${category}:${peak.toISOString()}`,
        type: "eclipse",
        time: peak,
        body,
        bodies: ["Sun", "Moon"],
        category,
        eclipseKind: eclipse.kind ?? null,
        title,
        detail: `${title} (${eclipse.kind ?? "unbekannt"}${eclipse.obscuration != null ? `, Obskuration ${eclipse.obscuration}` : ""}) aus dem Engine-Snapshot.`,
        source: "engine",
      });
    };
    addEclipse("lunar", snapshot.lunarEclipse, snapshot.lunarEclipse && snapshot.lunarEclipse.peak, "Moon", "Mondfinsternis");
    addEclipse("global-solar", snapshot.globalSolarEclipse, snapshot.globalSolarEclipse && snapshot.globalSolarEclipse.peak, "Sun", "Sonnenfinsternis (global)");
    addEclipse("local-solar", snapshot.localSolarEclipse, snapshot.localSolarEclipse && snapshot.localSolarEclipse.peak && snapshot.localSolarEclipse.peak.time, "Sun", "Sonnenfinsternis (lokal)");

    const inHorizon = candidates.filter((event) => {
      const delta = event.time.getTime() - startMs;
      return delta >= 0 && delta <= horizonMs;
    });
    const seen = new Set();
    const deduped = [];
    for (const event of inHorizon) {
      const key = [
        event.type,
        [...event.bodies].sort().join("+"),
        Math.round(event.time.getTime() / 60000),
        event.category ?? event.targetLongitude ?? event.aspectTarget ?? event.target ?? "",
      ].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(event);
    }

    let filtered = deduped;
    if (Array.isArray(options.types) && options.types.length > 0) {
      const types = new Set(options.types);
      filtered = filtered.filter((event) => types.has(event.type));
    }
    if (Array.isArray(options.bodies) && options.bodies.length > 0) {
      const bodies = new Set(options.bodies);
      filtered = filtered.filter((event) => event.bodies.some((body) => bodies.has(body)));
    }
    filtered.sort((firstEvent, secondEvent) => (
      firstEvent.time - secondEvent.time
      || String(firstEvent.type).localeCompare(String(secondEvent.type))
      || String(firstEvent.id).localeCompare(String(secondEvent.id))
    ));

    return {
      events: filtered.slice(0, maxEvents),
      filters: {
        types: Array.isArray(options.types) ? [...options.types] : null,
        bodies: Array.isArray(options.bodies) ? [...options.bodies] : null,
        horizonDays,
        maxEvents,
      },
      generatedAt: snapshot.time,
    };
  }

  return {
    DEFAULTS: Object.freeze({
      velocityHours: DEFAULT_VELOCITY_HOURS,
      stationOrb: DEFAULT_STATION_ORB,
      stationHorizonDays: DEFAULT_STATION_HORIZON_DAYS,
      stationStepDays: DEFAULT_STATION_STEP_DAYS,
      declinationOrb: DEFAULT_DECLINATION_ORB,
      aspectHorizonDays: DEFAULT_ASPECT_HORIZON_DAYS,
      stepHours: DEFAULT_STEP_HOURS,
      aspectAngles: DEFAULT_ASPECT_ANGLES,
      maxPerPair: DEFAULT_MAX_PER_PAIR,
      ingressHorizonDays: DEFAULT_INGRESS_HORIZON_DAYS,
      calendarHorizonDays: DEFAULT_CALENDAR_HORIZON_DAYS,
      maxEvents: DEFAULT_MAX_EVENTS,
    }),
    INTERPRETATION_NOTE,
    normalizeLongitude,
    longitudeOffset,
    getLongitudeVelocity,
    getRetrogradeModel,
    getDeclinationAspects,
    findNextAspectEvents,
    findNextIngressEvents,
    createTransitCalendar,
  };
});
