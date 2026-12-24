(function attachAstroHouses(root, factory) {
  const astronomy = root.Astronomy || (typeof require === "function" ? require("astronomy-engine") : null);
  const astroData = root.AstroData || (typeof require === "function" ? require("./astro.js") : null);
  const symbolicAstro = root.SymbolicAstro || (typeof require === "function" ? require("./symbolic-astro.js") : null);
  const api = factory(astronomy, astroData, symbolicAstro);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.AstroHouses = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroHouses(Astronomy, AstroData, SymbolicAstro) {
  "use strict";

  if (!Astronomy || !AstroData) {
    throw new Error("AstroHouses benötigt Astronomy Engine und AstroData.");
  }

  const HOUSE_SYSTEMS = Object.freeze(["placidus", "whole-sign", "equal"]);
  const POLAR_LATITUDE = 66.5;
  const DEG = Math.PI / 180;
  const SIGN_NAMES = Object.freeze(
    SymbolicAstro && Array.isArray(SymbolicAstro.SIGNS)
      ? SymbolicAstro.SIGNS.map((sign) => sign.name)
      : [
        "Widder", "Stier", "Zwillinge", "Krebs", "Löwe", "Jungfrau",
        "Waage", "Skorpion", "Schütze", "Steinbock", "Wassermann", "Fische",
      ],
  );
  const QUADRANT_NAMES = Object.freeze([
    Object.freeze({ quadrant: 1, name: "I · Selbst und Aufbruch", houses: Object.freeze([1, 2, 3]) }),
    Object.freeze({ quadrant: 2, name: "II · Besitz und Umgebung", houses: Object.freeze([4, 5, 6]) }),
    Object.freeze({ quadrant: 3, name: "III · Beziehung und Ausgleich", houses: Object.freeze([7, 8, 9]) }),
    Object.freeze({ quadrant: 4, name: "IV · Wirken und Berufung", houses: Object.freeze([10, 11, 12]) }),
  ]);
  const ARABIAN_PARTS_CONFIG = Object.freeze({
    symbolik: true,
    hinweis: "Offene symbolische Konfiguration: Die Formeln folgen der klassischen arabischen Teile-Tradition (Pars Fortunae, Pars Spiritus, Pars Amoris). Tag/Nacht wird aus der echten topozentrischen Sonnenhöhe abgeleitet. Die Deutungsregeln sind bewusst offen als Symbolik gekennzeichnet und keine astronomische Aussage.",
    dayRule: "Tag, wenn die topozentrische Sonnenhöhe über dem Horizont liegt (altitude > 0).",
    formulas: Object.freeze({
      fortune: Object.freeze({
        name: "Pars Fortunae",
        day: "ASC + Mond − Sonne",
        night: "ASC + Sonne − Mond",
      }),
      spirit: Object.freeze({
        name: "Pars Spiritus",
        day: "ASC + Sonne − Mond",
        night: "ASC + Mond − Sonne",
      }),
      love: Object.freeze({
        name: "Pars Amoris",
        day: "ASC + Venus − Sonne",
        night: "ASC + Sonne − Venus",
      }),
    }),
    traditionalVariants: "In der Überlieferung existieren abweichende Zuordnungen (z. B. Pars Spiritus mit umgekehrter Tag/Nacht-Regel bei manchen Autoren). Diese Implementierung nutzt die oben dokumentierte Variante und kennzeichnet alle Regeln als symbolische Konfiguration.",
  });
  const DEFAULT_TRANSIT_HORIZON_DAYS = 35;
  const VELOCITY_SAMPLE_HOURS = 6;
  const PLACIDUS_MAX_ITERATIONS = 64;
  const PLACIDUS_TOLERANCE_DEG = 1e-10;

  function normalizeLongitude(value) {
    return ((value % 360) + 360) % 360;
  }

  function longitudeOffset(value) {
    let offset = normalizeLongitude(value);
    if (offset > 180) offset -= 360;
    return offset;
  }

  function asTime(date) {
    return Astronomy.MakeTime(date);
  }

  function isValidDate(date) {
    return date && typeof date.getTime === "function" && Number.isFinite(date.getTime());
  }

  function createObserver(snapshot) {
    return new Astronomy.Observer(
      snapshot.observer.latitude,
      snapshot.observer.longitude,
      snapshot.observer.height,
    );
  }

  function zodiacEntry(longitude) {
    const normalized = normalizeLongitude(longitude);
    const signIndex = Math.floor(normalized / 30) % 12;
    return {
      longitude: normalized,
      signIndex,
      sign: SIGN_NAMES[signIndex],
      degreeInSign: normalized - signIndex * 30,
    };
  }

  function getBodyLongitudeAt(body, time) {
    return normalizeLongitude(Astronomy.Ecliptic(Astronomy.GeoVector(body, time, true)).elon);
  }

  // ---------------------------------------------------------------------------
  // Winkel: Aszendent und MC aus vektorieller Geometrie.
  //
  // Das HOR-Frame der Rotationsmatrizen von Astronomy Engine verwendet
  // x = Nord, y = West, z = Zenit (linkshändig bzgl. der üblichen
  // Ost-Konvention). Die Schnittgeraden werden über Kreuzprodukte der
  // Fläch Normalen bestimmt:
  //   Horizont × Ekliptik  ->  ASC/DSC-Achse
  //   Meridian  × Ekliptik  ->  MC/IC-Achse
  // ---------------------------------------------------------------------------

  function computeAngleLongitudes(time, observer) {
    const rotHorEcl = Astronomy.Rotation_HOR_ECL(time, observer);
    const rotEclHor = Astronomy.Rotation_ECL_HOR(time, observer);

    // --- Horizont ∩ Ekliptik: Zenit-Normale kreuzen mit Ekliptik-Normale ---
    const zenithEcl = Astronomy.RotateVector(rotHorEcl, { x: 0, y: 0, z: 1 });
    const horizonAxis = { x: zenithEcl.y, y: -zenithEcl.x, z: 0 };

    // Aufgang (ASC) vs. Untergang (DSC): ein Stunde später muss die Höhe
    // beim ASC gestiegen sein. Dazu den gleichen ECL-Vektor mit der
    // Rotationsmatrix einer Stunde später ins HOR-Frame drehen.
    const laterTime = Astronomy.MakeTime(new Date(time.date.getTime() + 3600000));
    const rotEclHorLater = Astronomy.Rotation_ECL_HOR(laterTime, observer);

    let ascVector = { x: horizonAxis.x, y: horizonAxis.y, z: 0 };
    const firstHor = Astronomy.RotateVector(rotEclHor, ascVector);
    const firstLater = Astronomy.RotateVector(rotEclHorLater, ascVector);
    if (firstLater.z < firstHor.z) {
      ascVector = { x: -ascVector.x, y: -ascVector.y, z: 0 };
    }
    const ascendant = normalizeLongitude(Math.atan2(ascVector.y, ascVector.x) / DEG);

    // --- Meridian ∩ Ekliptik: Ost-Normale (im HOR-Frame y = West, also
    // Ost = (0,-1,0)) kreuzen mit Ekliptik-Normale ---
    const eastEcl = Astronomy.RotateVector(rotHorEcl, { x: 0, y: -1, z: 0 });
    const meridianAxis = { x: eastEcl.y, y: -eastEcl.x, z: 0 };

    let mcVector = { x: meridianAxis.x, y: meridianAxis.y, z: 0 };
    const mcHor = Astronomy.RotateVector(rotEclHor, mcVector);
    if (mcHor.z < 0) {
      mcVector = { x: -mcVector.x, y: -mcVector.y, z: 0 };
    }
    const mc = normalizeLongitude(Math.atan2(mcVector.y, mcVector.x) / DEG);

    return {
      ascendant,
      mc,
      descendant: normalizeLongitude(ascendant + 180),
      ic: normalizeLongitude(mc + 180),
    };
  }

  function getAscendantMc(snapshot) {
    const time = asTime(snapshot.time);
    const observer = createObserver(snapshot);
    const raw = computeAngleLongitudes(time, observer);
    return {
      ascendant: zodiacEntry(raw.ascendant),
      mc: zodiacEntry(raw.mc),
      descendant: zodiacEntry(raw.descendant),
      ic: zodiacEntry(raw.ic),
    };
  }

  // ---------------------------------------------------------------------------
  // Placidus: iterative Semi-Arc-Berechnung.
  //
  // Für einen Ekliptikpunkt mit Deklination δ und geografischer Breite φ ist
  // der halbe Tagbogen SA = arccos(−tan φ · tan δ). Die inneren Husppitzen
  // werden über ihre Position im Tag- bzw. Nachtbogen definiert:
  //   Spitze 11: Tagbogen-Position 1/3  ->  H = −SA/3
  //   Spitze 12: Tagbogen-Position 1/6  ->  H = −2·SA/3
  //   Spitze  2: Nachtbogen-Position 5/6 -> H = 300° − 2·SA/3
  //   Spitze  3: Nachtbogen-Position 2/3 -> H = 240° − SA/3
  // Die übrigen Spitzen folgen aus der 180°-Symmetrie des Systems.
  // ---------------------------------------------------------------------------

  function eclipticToEquatorial(longitudeDeg, obliquityDeg) {
    const lambda = longitudeDeg * DEG;
    const eps = obliquityDeg * DEG;
    return {
      ra: normalizeLongitude(Math.atan2(Math.sin(lambda) * Math.cos(eps), Math.cos(lambda)) / DEG),
      dec: Math.asin(Math.sin(lambda) * Math.sin(eps)) / DEG,
    };
  }

  function rightAscensionToEclipticLongitude(raDeg, obliquityDeg) {
    const ra = raDeg * DEG;
    const eps = obliquityDeg * DEG;
    return normalizeLongitude(Math.atan2(Math.sin(ra), Math.cos(ra) * Math.cos(eps)) / DEG);
  }

  function semiDiurnalArc(decDeg, latitudeDeg) {
    const argument = -Math.tan(latitudeDeg * DEG) * Math.tan(decDeg * DEG);
    if (!Number.isFinite(argument) || argument < -1 || argument > 1) {
      return null;
    }
    return Math.acos(argument) / DEG;
  }

  function getObliquityDeg(time) {
    const rotEclEqd = Astronomy.Rotation_ECL_EQD(time);
    const pole = Astronomy.RotateVector(rotEclEqd, { x: 0, y: 0, z: 1 });
    return Math.acos(Math.max(-1, Math.min(1, pole.z))) / DEG;
  }

  function solvePlacidusCusp(targetHourAngle, initialLongitude, ctx) {
    let longitude = initialLongitude;
    for (let iteration = 0; iteration < PLACIDUS_MAX_ITERATIONS; iteration += 1) {
      const equatorial = eclipticToEquatorial(longitude, ctx.obliquityDeg);
      const arc = semiDiurnalArc(equatorial.dec, ctx.latitudeDeg);
      if (arc === null) {
        return { longitude: null, reason: `Semi-Arc für Deklination ${equatorial.dec.toFixed(3)}° bei Breite ${ctx.latitudeDeg}° nicht definiert (Polarregion).` };
      }
      const targetRa = normalizeLongitude(ctx.lstDeg - targetHourAngle(arc));
      const nextLongitude = rightAscensionToEclipticLongitude(targetRa, ctx.obliquityDeg);
      if (Math.abs(longitudeOffset(nextLongitude - longitude)) < PLACIDUS_TOLERANCE_DEG) {
        return { longitude: nextLongitude, reason: null };
      }
      longitude = nextLongitude;
    }
    return { longitude: null, reason: `Placidus-Iteration für Startwert ${initialLongitude.toFixed(3)}° konvergiert nicht.` };
  }

  function computePlacidusCusps(time, observer, angles) {
    const latitudeDeg = observer.latitude;
    if (Math.abs(latitudeDeg) >= POLAR_LATITUDE) {
      return {
        cusps: null,
        fallback: true,
        reason: `Placidus ist bei |Breite| ≥ ${POLAR_LATITUDE}° (hier ${latitudeDeg}°) nicht definiert; Rückfall auf Ganze-Zeichen-Häuser.`,
      };
    }

    const gst = Astronomy.SiderealTime(time);
    const lstDeg = normalizeLongitude((gst + observer.longitude / 15) * 15);
    const obliquityDeg = getObliquityDeg(time);
    const ctx = { latitudeDeg, lstDeg, obliquityDeg };

    const asc = angles.ascendant;
    const mc = angles.mc;
    const ic = angles.ic;
    const dsc = angles.descendant;

    // Startwerte: lineare Interpolation in ekliptikaler Länge.
    const spanMcAsc = normalizeLongitude(asc - mc);
    const spanAscIc = normalizeLongitude(ic - asc);
    const guess11 = normalizeLongitude(mc + spanMcAsc / 3);
    const guess12 = normalizeLongitude(mc + (2 * spanMcAsc) / 3);
    const guess2 = normalizeLongitude(asc + spanAscIc / 3);
    const guess3 = normalizeLongitude(asc + (2 * spanAscIc) / 3);

    const cusp11 = solvePlacidusCusp((arc) => -arc / 3, guess11, ctx);
    if (cusp11.longitude === null) return { cusps: null, fallback: true, reason: cusp11.reason };
    const cusp12 = solvePlacidusCusp((arc) => (-2 * arc) / 3, guess12, ctx);
    if (cusp12.longitude === null) return { cusps: null, fallback: true, reason: cusp12.reason };
    const cusp2 = solvePlacidusCusp((arc) => 300 - (2 * arc) / 3, guess2, ctx);
    if (cusp2.longitude === null) return { cusps: null, fallback: true, reason: cusp2.reason };
    const cusp3 = solvePlacidusCusp((arc) => 240 - arc / 3, guess3, ctx);
    if (cusp3.longitude === null) return { cusps: null, fallback: true, reason: cusp3.reason };

    const cusps = [
      asc,
      cusp2.longitude,
      cusp3.longitude,
      ic,
      normalizeLongitude(cusp11.longitude + 180),
      normalizeLongitude(cusp12.longitude + 180),
      dsc,
      normalizeLongitude(cusp2.longitude + 180),
      normalizeLongitude(cusp3.longitude + 180),
      mc,
      cusp11.longitude,
      cusp12.longitude,
    ].map(normalizeLongitude);

    // Plausibilität: aufsteigende Reihenfolge zirkulär prüfen.
    for (let index = 0; index < 12; index += 1) {
      const span = normalizeLongitude(cusps[(index + 1) % 12] - cusps[index]);
      if (!(span > 0 && span < 180)) {
        return {
          cusps: null,
          fallback: true,
          reason: `Placidus-Spitzen sind nicht geordnet (Spitze ${index + 1} → ${(index + 1) % 12 + 1}: ${span.toFixed(3)}°); Rückfall auf Ganze-Zeichen-Häuser.`,
        };
      }
    }

    return { cusps, fallback: false, reason: null };
  }

  function computeWholeSignCusps(ascendantLongitude) {
    const ascSignStart = Math.floor(normalizeLongitude(ascendantLongitude) / 30) * 30;
    return Array.from({ length: 12 }, (_, index) => normalizeLongitude(ascSignStart + index * 30));
  }

  function computeEqualCusps(ascendantLongitude) {
    const asc = normalizeLongitude(ascendantLongitude);
    return Array.from({ length: 12 }, (_, index) => normalizeLongitude(asc + index * 30));
  }

  // ---------------------------------------------------------------------------
  // Hauszuordnung: zirkulär zwischen den Spitzen, auch über 360°.
  // ---------------------------------------------------------------------------

  function assignHouse(longitude, cusps) {
    const lon = normalizeLongitude(longitude);
    for (let index = 0; index < 12; index += 1) {
      const start = cusps[index];
      const end = cusps[(index + 1) % 12];
      const span = normalizeLongitude(end - start);
      const offset = normalizeLongitude(lon - start);
      if (offset < span || (span === 0 && offset === 0)) {
        return index + 1;
      }
    }
    return 1;
  }

  function findNextCuspInfo(longitude, cusps, direction) {
    const lon = normalizeLongitude(longitude);
    let best = null;
    for (let index = 0; index < 12; index += 1) {
      const cuspLon = cusps[index];
      const forward = normalizeLongitude(cuspLon - lon);
      const distance = direction === "retrograde"
        ? normalizeLongitude(lon - cuspLon)
        : forward;
      if (distance <= 1e-12) continue;
      if (!best || distance < best.distanceDegrees) {
        best = {
          cuspHouse: index + 1,
          targetLongitude: cuspLon,
          distanceDegrees: distance,
        };
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Arabian Parts: Tag/Nacht aus echter Sonnen-Horizontalhöhe.
  // ---------------------------------------------------------------------------

  function getArabianParts(snapshot, angles, options = {}) {
    const sunPosition = snapshot.positions.find((position) => position.body === "Sun");
    const moonPosition = snapshot.positions.find((position) => position.body === "Moon");
    const venusPosition = snapshot.positions.find((position) => position.body === "Venus");
    if (!sunPosition || !moonPosition) {
      throw new Error("Arabian Parts benötigen Sonnen- und Mondposition im Snapshot.");
    }
    const isDay = sunPosition.horizontal.altitude > 0;
    const asc = angles.ascendant.longitude;
    const sun = normalizeLongitude(sunPosition.geo.longitude);
    const moon = normalizeLongitude(moonPosition.geo.longitude);
    const venus = venusPosition ? normalizeLongitude(venusPosition.geo.longitude) : null;

    const parts = [];
    const config = ARABIAN_PARTS_CONFIG;

    const fortuneLongitude = isDay
      ? normalizeLongitude(asc + moon - sun)
      : normalizeLongitude(asc + sun - moon);
    parts.push({
      key: "fortune",
      name: config.formulas.fortune.name,
      ...zodiacEntry(fortuneLongitude),
      formula: isDay ? config.formulas.fortune.day : config.formulas.fortune.night,
    });

    const spiritLongitude = isDay
      ? normalizeLongitude(asc + sun - moon)
      : normalizeLongitude(asc + moon - sun);
    parts.push({
      key: "spirit",
      name: config.formulas.spirit.name,
      ...zodiacEntry(spiritLongitude),
      formula: isDay ? config.formulas.spirit.day : config.formulas.spirit.night,
    });

    if (venus !== null) {
      const loveLongitude = isDay
        ? normalizeLongitude(asc + venus - sun)
        : normalizeLongitude(asc + sun - venus);
      parts.push({
        key: "love",
        name: config.formulas.love.name,
        ...zodiacEntry(loveLongitude),
        formula: isDay ? config.formulas.love.day : config.formulas.love.night,
      });
    }

    return {
      isDay,
      parts,
      config: {
        ...config,
        dayRule: config.dayRule,
        sunAltitude: sunPosition.horizontal.altitude,
        requestedVariant: options.variant || "traditional",
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Haus-Transite: echte Zero-Crossing-Suche mit Astronomy.Search.
  // ---------------------------------------------------------------------------

  function computeLongitudeVelocityDegPerDay(body, time, observer) {
    const stepMs = VELOCITY_SAMPLE_HOURS * 3600000;
    const before = getBodyLongitudeAt(body, Astronomy.MakeTime(new Date(time.date.getTime() - stepMs)));
    const after = getBodyLongitudeAt(body, Astronomy.MakeTime(new Date(time.date.getTime() + stepMs)));
    const delta = longitudeOffset(after - before);
    return delta / (2 * VELOCITY_SAMPLE_HOURS / 24);
  }

  function findNextCuspTransit(snapshot, position, cusps, options = {}) {
    const body = position.body;
    const time = asTime(snapshot.time);
    const observer = createObserver(snapshot);
    const horizonDays = options.transitHorizonDays ?? DEFAULT_TRANSIT_HORIZON_DAYS;
    const currentLongitude = normalizeLongitude(position.geo.longitude);
    const velocity = computeLongitudeVelocityDegPerDay(body, time, observer);
    const direction = velocity >= 0 ? "direct" : "retrograde";
    const next = findNextCuspInfo(currentLongitude, cusps, direction);
    if (!next) {
      return null;
    }

    const fromHouse = assignHouse(currentLongitude, cusps);
    // Direkte Bewegung über Spitze N betritt Haus N (das bei Spitze N beginnt);
    // rückläufige Bewegung über Spitze N betritt Haus N−1 (das bei Spitze N endet).
    const toHouse = direction === "direct"
      ? next.cuspHouse
      : (next.cuspHouse === 1 ? 12 : next.cuspHouse - 1);

    const targetLongitude = next.targetLongitude;
    const offsetFn = (t) => longitudeOffset(getBodyLongitudeAt(body, t) - targetLongitude);
    const startTime = time;
    const endTime = Astronomy.MakeTime(new Date(snapshot.time.getTime() + horizonDays * 86400000));

    let event = null;
    try {
      event = Astronomy.Search(offsetFn, startTime, endTime, { dt_tolerance_seconds: 0.5 });
    } catch {
      event = null;
    }
    if (!event) {
      return null;
    }

    // Verifikation mit frischer Engine-Position am Event-Zeitpunkt.
    const eventTime = Astronomy.MakeTime(event.date);
    const verifiedLongitude = getBodyLongitudeAt(body, eventTime);
    const verifiedOffset = Math.abs(longitudeOffset(verifiedLongitude - targetLongitude));
    if (verifiedOffset > 0.01) {
      return null;
    }

    return {
      body,
      fromHouse,
      toHouse,
      targetLongitude,
      time: event.date,
      direction,
      distanceDegrees: next.distanceDegrees,
      velocityDegPerDay: velocity,
    };
  }

  // ---------------------------------------------------------------------------
  // Hauptmodell
  // ---------------------------------------------------------------------------

  function createHouseModel(snapshot, options = {}) {
    if (!snapshot || !isValidDate(snapshot.time) || !snapshot.observer || !Array.isArray(snapshot.positions)) {
      throw new Error("createHouseModel erwartet einen AstroData-Snapshot mit time, observer und positions.");
    }
    const requestedSystem = options.system && HOUSE_SYSTEMS.includes(options.system)
      ? options.system
      : "placidus";
    const includeTransits = options.includeTransits === true;

    const time = asTime(snapshot.time);
    const observer = createObserver(snapshot);
    const rawAngles = computeAngleLongitudes(time, observer);
    const angles = {
      ascendant: zodiacEntry(rawAngles.ascendant),
      mc: zodiacEntry(rawAngles.mc),
      descendant: zodiacEntry(rawAngles.descendant),
      ic: zodiacEntry(rawAngles.ic),
    };

    let system = requestedSystem;
    let fallback = false;
    let fallbackReason = null;
    let cuspLongitudes = null;

    if (requestedSystem === "whole-sign") {
      cuspLongitudes = computeWholeSignCusps(rawAngles.ascendant);
    } else if (requestedSystem === "equal") {
      cuspLongitudes = computeEqualCusps(rawAngles.ascendant);
    } else {
      const placidus = computePlacidusCusps(time, observer, rawAngles);
      if (placidus.fallback) {
        system = "whole-sign";
        fallback = true;
        fallbackReason = placidus.reason;
        cuspLongitudes = computeWholeSignCusps(rawAngles.ascendant);
      } else {
        cuspLongitudes = placidus.cusps;
      }
    }

    const cusps = cuspLongitudes.map((longitude, index) => ({
      house: index + 1,
      ...zodiacEntry(longitude),
    }));

    const assignments = snapshot.positions.map((position) => {
      const longitude = normalizeLongitude(position.geo.longitude);
      const house = assignHouse(longitude, cuspLongitudes);
      const velocity = includeTransits
        ? computeLongitudeVelocityDegPerDay(position.body, time, observer)
        : null;
      const direction = velocity === null ? "direct" : (velocity >= 0 ? "direct" : "retrograde");
      const next = findNextCuspInfo(longitude, cuspLongitudes, direction);
      return {
        body: position.body,
        longitude,
        house,
        nextCuspHouse: next ? next.cuspHouse : null,
        distanceToNextCusp: next ? next.distanceDegrees : null,
      };
    });

    const quadrants = QUADRANT_NAMES.map((quadrant) => ({
      quadrant: quadrant.quadrant,
      name: quadrant.name,
      houses: [...quadrant.houses],
      bodies: assignments
        .filter((assignment) => quadrant.houses.includes(assignment.house))
        .map((assignment) => assignment.body),
    }));

    let houseTransits = [];
    if (includeTransits) {
      for (const position of snapshot.positions) {
        const transit = findNextCuspTransit(snapshot, position, cuspLongitudes, options);
        if (transit) {
          houseTransits.push(transit);
        }
      }
      houseTransits.sort((first, second) => first.time - second.time);
    }

    const arabianParts = getArabianParts(snapshot, angles, options);

    return {
      time: snapshot.time,
      observer: { ...snapshot.observer },
      requestedSystem,
      system,
      fallback,
      fallbackReason,
      angles,
      cusps,
      assignments,
      quadrants,
      houseTransits,
      arabianParts,
      config: {
        systems: HOUSE_SYSTEMS,
        polarLatitude: POLAR_LATITUDE,
        notes: "Häuser, Winkel und Transite werden aus Astronomy-Engine-Daten (SiderealTime, Rotationsmatrizen HOR_ECL/EQD_ECL, GeoVector/Ecliptic, Search) berechnet. Placidus nutzt iterative Semi-Arc-Näherung mit 180°-Symmetrie; bei Polarregion (|Breite| ≥ 66.5°), nicht konvergierender Iteration oder ungültigem Semi-Arc wird auf Ganze-Zeichen-Häuser zurückgefallen und der Grund dokumentiert. Arabian Parts und Quadrantennamen sind offene symbolische Konfiguration, keine astronomische Aussage. Das HOR-Frame der Engine-Rotationsmatrizen verwendet y = West; die Ost/West-Unterscheidung wird über die Höhenänderung berücksichtigt.",
      },
    };
  }

  return {
    HOUSE_SYSTEMS,
    POLAR_LATITUDE,
    SIGN_NAMES,
    QUADRANT_NAMES,
    ARABIAN_PARTS_CONFIG,
    normalizeLongitude,
    longitudeOffset,
    zodiacEntry,
    getAscendantMc,
    getArabianParts,
    findNextCuspTransit,
    createHouseModel,
    assignHouse,
    computeWholeSignCusps,
    computeEqualCusps,
    computePlacidusCusps,
  };
});
