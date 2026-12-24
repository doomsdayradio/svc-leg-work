(function attachAstroChart(root, factory) {
  let symbolic = root.SymbolicAstro || null;
  if (!symbolic && typeof require === "function") {
    try {
      symbolic = require("./symbolic-astro.js");
    } catch (error) {
      symbolic = null;
    }
  }
  const api = factory(symbolic);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.AstroChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroChart(SymbolicAstro) {
  "use strict";

  const SYMBOLIC_HINT = "Offene symbolische Konfiguration: Würden, Rezeptionen, Chartformen, Midpoints, Synastry und Alarmregeln sind traditionelle Deutungskonventionen, keine naturwissenschaftlich messbaren Himmelsgrößen. Himmelspositionen stammen ausschließlich aus den übergebenen Snapshot-Daten (z. B. astronomy-engine via AstroData); dieses Modul ruft keine Engine selbst auf und erfindet keine Referenzdaten.";

  const FALLBACK_SIGN_NAMES = Object.freeze([
    "Widder", "Stier", "Zwillinge", "Krebs", "Löwe", "Jungfrau",
    "Waage", "Skorpion", "Schütze", "Steinbock", "Wassermann", "Fische",
  ]);
  const SIGN_NAMES = Object.freeze(FALLBACK_SIGN_NAMES.map((fallback, index) => {
    const signs = SymbolicAstro && Array.isArray(SymbolicAstro.SIGNS) ? SymbolicAstro.SIGNS : null;
    const match = signs && signs[index] && typeof signs[index].name === "string" ? signs[index].name : null;
    return match || fallback;
  }));
  const SIGN_ELEMENTS = Object.freeze([
    "Feuer", "Erde", "Luft", "Wasser", "Feuer", "Erde",
    "Luft", "Wasser", "Feuer", "Erde", "Luft", "Wasser",
  ]);
  const CLASSICAL_BODIES = Object.freeze(["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"]);

  // Klassische Zeichenherrscher für alle 12 Zeichen (Skorpion Mars, Wassermann Saturn, Fische Jupiter).
  const RECEPTION_RULERS = Object.freeze([
    "Mars", "Venus", "Mercury", "Moon", "Sun", "Mercury",
    "Venus", "Mars", "Jupiter", "Saturn", "Saturn", "Jupiter",
  ]);

  // Offene traditionelle Würdentafeln für die klassischen sieben.
  // detriment = Gegenzeichen des Domicils, fall = Gegenzeichen der Exaltation (gleicher Grad).
  const DIGNITY_TABLES = Object.freeze({
    Sun: Object.freeze({
      domicile: Object.freeze([4]),
      exaltation: Object.freeze({ sign: 0, degree: 19 }),
      detriment: Object.freeze([10]),
      fall: Object.freeze({ sign: 6, degree: 19 }),
    }),
    Moon: Object.freeze({
      domicile: Object.freeze([3]),
      exaltation: Object.freeze({ sign: 1, degree: 3 }),
      detriment: Object.freeze([9]),
      fall: Object.freeze({ sign: 7, degree: 3 }),
    }),
    Mercury: Object.freeze({
      domicile: Object.freeze([2, 5]),
      exaltation: Object.freeze({ sign: 5, degree: 15 }),
      detriment: Object.freeze([8, 11]),
      fall: Object.freeze({ sign: 11, degree: 15 }),
    }),
    Venus: Object.freeze({
      domicile: Object.freeze([1, 6]),
      exaltation: Object.freeze({ sign: 11, degree: 27 }),
      detriment: Object.freeze([7, 0]),
      fall: Object.freeze({ sign: 5, degree: 27 }),
    }),
    Mars: Object.freeze({
      domicile: Object.freeze([0, 7]),
      exaltation: Object.freeze({ sign: 9, degree: 28 }),
      detriment: Object.freeze([6, 1]),
      fall: Object.freeze({ sign: 3, degree: 28 }),
    }),
    Jupiter: Object.freeze({
      domicile: Object.freeze([8, 11]),
      exaltation: Object.freeze({ sign: 3, degree: 15 }),
      detriment: Object.freeze([2, 5]),
      fall: Object.freeze({ sign: 9, degree: 15 }),
    }),
    Saturn: Object.freeze({
      domicile: Object.freeze([9, 10]),
      exaltation: Object.freeze({ sign: 6, degree: 21 }),
      detriment: Object.freeze([3, 4]),
      fall: Object.freeze({ sign: 0, degree: 21 }),
    }),
  });

  // Triplizität je Element: Tages-, Nacht- und partizipierender Herrscher (Lilly-Tradition, Varianten vermerkt).
  const TRIPLICITY_TABLES = Object.freeze({
    Feuer: Object.freeze({
      day: "Sun",
      night: "Jupiter",
      participating: "Saturn",
      variant: "Varianten überliefert (teilweise Venus statt Saturn als partizipierender Herrscher); diese Tabelle folgt der Lilly-Tradition.",
    }),
    Erde: Object.freeze({
      day: "Venus",
      night: "Moon",
      participating: "Mars",
      variant: "Varianten überliefert (teilweise Jupiter statt Mars partizipierend); diese Tabelle folgt der Lilly-Tradition.",
    }),
    Luft: Object.freeze({
      day: "Saturn",
      night: "Mercury",
      participating: "Jupiter",
      variant: "Varianten überliefert (teilweise Venus statt Jupiter partizipierend); diese Tabelle folgt der Lilly-Tradition.",
    }),
    Wasser: Object.freeze({
      day: "Venus",
      night: "Mars",
      participating: "Moon",
      variant: "Varianten überliefert (teilweise Merkur statt Mond partizipierend); diese Tabelle folgt der Lilly-Tradition.",
    }),
  });

  // Offene Schwellen für die Chartformen; per options.thresholds überschreibbar.
  const CHART_SHAPE_DEFAULTS = Object.freeze({
    bundleCoverage: 30,
    minBodies: 3,
    seesawMinGap: 75,
    seesawMaxImbalance: 45,
    locomotiveMinGap: 60,
    locomotiveClusterOrb: 15,
    locomotiveClusterSpread: 30,
    locomotiveMinClusterSize: 2,
    locomotiveTrailSpread: 90,
    locomotiveMaxTrailGap: 45,
    bowlMinGap: 150,
    clusterOrb: 30,
  });

  const FALLBACK_ASPECTS = Object.freeze([
    Object.freeze({ name: "Konjunktion", angle: 0 }),
    Object.freeze({ name: "Sextil", angle: 60 }),
    Object.freeze({ name: "Quadrat", angle: 90 }),
    Object.freeze({ name: "Trigon", angle: 120 }),
    Object.freeze({ name: "Quinkunx", angle: 150 }),
    Object.freeze({ name: "Opposition", angle: 180 }),
  ]);
  const MAJOR_ASPECTS = Object.freeze(FALLBACK_ASPECTS.map((fallback) => {
    const aspects = SymbolicAstro && Array.isArray(SymbolicAstro.ASPECTS) ? SymbolicAstro.ASPECTS : null;
    const match = aspects ? aspects.find((aspect) => aspect.angle === fallback.angle) : null;
    return Object.freeze({
      name: match && typeof match.name === "string" ? match.name : fallback.name,
      angle: fallback.angle,
    });
  }));

  function normalizeLongitude(value) {
    return ((value % 360) + 360) % 360;
  }

  function longitudeOffset(value) {
    let offset = value;
    while (offset <= -180) offset += 360;
    while (offset > 180) offset -= 360;
    return offset;
  }

  function circularDistance(first, second) {
    const diff = Math.abs(normalizeLongitude(first) - normalizeLongitude(second));
    return Math.min(diff, 360 - diff);
  }

  function signName(signIndex) {
    return SIGN_NAMES[((signIndex % 12) + 12) % 12];
  }

  function buildPosition({ body, longitude, dec, signIndex, sign, degreeInSign, ruler }) {
    const normalized = normalizeLongitude(longitude);
    const index = signIndex !== null ? signIndex : Math.floor(normalized / 30) % 12;
    return {
      body,
      longitude: normalized,
      dec,
      signIndex: index,
      sign: sign || signName(index),
      degreeInSign: degreeInSign !== null ? degreeInSign : normalized - index * 30,
      ruler: ruler || RECEPTION_RULERS[index],
    };
  }

  // Akzeptiert {body, geo.longitude, equatorialJ2000?.dec}, reine Längen (number)
  // und bereits aufbereitete getZodiacPosition-Ergebnisse (longitude/signIndex/sign/degreeInSign/ruler).
  function normalizePosition(position) {
    if (typeof position === "number" && Number.isFinite(position)) {
      return buildPosition({ body: null, longitude: position, dec: null, signIndex: null, sign: null, degreeInSign: null, ruler: null });
    }
    const source = position && typeof position === "object" ? position : {};
    const directLongitude = Number.isFinite(source.longitude) ? source.longitude : null;
    const geoLongitude = source.geo && Number.isFinite(source.geo.longitude) ? source.geo.longitude : null;
    let longitude = directLongitude !== null ? directLongitude : geoLongitude;
    const signIndex = Number.isInteger(source.signIndex) && source.signIndex >= 0 && source.signIndex < 12
      ? source.signIndex
      : null;
    const degreeInSign = Number.isFinite(source.degreeInSign) ? source.degreeInSign : null;
    if (longitude === null && signIndex !== null && degreeInSign !== null) {
      longitude = signIndex * 30 + degreeInSign;
    }
    if (longitude === null) {
      throw new TypeError("AstroChart: Position ohne ekliptikale Länge (geo.longitude, longitude oder signIndex+degreeInSign erwartet).");
    }
    const dec = source.equatorialJ2000 && Number.isFinite(source.equatorialJ2000.dec)
      ? source.equatorialJ2000.dec
      : Number.isFinite(source.dec) ? source.dec : null;
    return buildPosition({
      body: typeof source.body === "string" ? source.body : null,
      longitude,
      dec,
      signIndex,
      sign: typeof source.sign === "string" ? source.sign : null,
      degreeInSign,
      ruler: typeof source.ruler === "string" ? source.ruler : null,
    });
  }

  function getEssentialDignities(positions, options = {}) {
    const isDay = options.isDay !== false;
    const exaltationOrb = Number.isFinite(options.exaltationOrb) ? options.exaltationOrb : 1;
    const list = Array.isArray(positions) ? positions : [];

    const entries = list.map((position) => {
      const p = normalizePosition(position);
      const table = DIGNITY_TABLES[p.body] || null;
      const signRuler = RECEPTION_RULERS[p.signIndex];
      const element = SIGN_ELEMENTS[p.signIndex];
      const triplicityTable = TRIPLICITY_TABLES[element];
      const labels = [];
      let domicile;
      let exaltation;
      let triplicity;
      let detriment;
      let fall;

      if (table) {
        const domicileActive = table.domicile.includes(p.signIndex);
        domicile = { active: domicileActive, ruler: signRuler };
        if (domicileActive) labels.push("Domicil");

        const inExaltation = p.signIndex === table.exaltation.sign;
        const exaltationOrbValue = inExaltation ? Math.abs(p.degreeInSign - table.exaltation.degree) : null;
        exaltation = {
          active: inExaltation,
          sign: signName(table.exaltation.sign),
          signIndex: table.exaltation.sign,
          degree: table.exaltation.degree,
          orb: exaltationOrbValue,
          exact: inExaltation && exaltationOrbValue <= exaltationOrb,
        };
        if (inExaltation) {
          labels.push(exaltationOrbValue <= exaltationOrb ? "Exaltation exakt" : "Exaltation");
        }

        const sectRuler = isDay ? triplicityTable.day : triplicityTable.night;
        let level = null;
        if (p.body === sectRuler) {
          level = isDay ? "day" : "night";
        } else if (p.body === triplicityTable.participating) {
          level = "participating";
        }
        triplicity = {
          active: level !== null,
          level,
          ruler: sectRuler,
          participating: triplicityTable.participating,
          element,
        };
        if (level !== null) {
          labels.push(`Triplizität ${level === "day" ? "Tag" : level === "night" ? "Nacht" : "partizipierend"}`);
        }

        const detrimentActive = table.detriment.includes(p.signIndex);
        detriment = { active: detrimentActive, signs: table.detriment.map(signName) };
        if (detrimentActive) labels.push("Detriment");

        const inFall = p.signIndex === table.fall.sign;
        const fallOrbValue = inFall ? Math.abs(p.degreeInSign - table.fall.degree) : null;
        fall = {
          active: inFall,
          sign: signName(table.fall.sign),
          signIndex: table.fall.sign,
          degree: table.fall.degree,
          orb: fallOrbValue,
          exact: inFall && fallOrbValue <= exaltationOrb,
        };
        if (inFall) {
          labels.push(fallOrbValue <= exaltationOrb ? "Fall exakt" : "Fall");
        }
      } else {
        // Outer Planets (und unbekannte Körper): ehrlich null statt erfundener traditioneller Werte.
        domicile = { active: false, ruler: signRuler };
        exaltation = { active: false, sign: null, signIndex: null, degree: null, orb: null, exact: false };
        triplicity = { active: false, level: null, ruler: null, participating: null, element };
        detriment = { active: false, signs: [] };
        fall = { active: false, sign: null, signIndex: null, degree: null, orb: null, exact: false };
        labels.push("keine klassische Würdenzuordnung");
      }

      if (labels.length === 0) {
        labels.push("keine aktive klassische Würde");
      }

      return {
        body: p.body,
        longitude: p.longitude,
        signIndex: p.signIndex,
        sign: p.sign,
        degreeInSign: p.degreeInSign,
        classical: Boolean(table),
        domicile,
        exaltation,
        triplicity,
        detriment,
        fall,
        labels,
      };
    });

    return {
      entries,
      config: {
        dignityTables: DIGNITY_TABLES,
        triplicityTables: TRIPLICITY_TABLES,
        receptionRulers: RECEPTION_RULERS,
        classicalBodies: CLASSICAL_BODIES,
        isDay,
        exaltationOrb,
        derivation: "Detriment ist das Gegenzeichen des Domicils, Fall das Gegenzeichen der Exaltation bei gleichem Grad; Exaltation trägt Zeichen und exakten Grad.",
        triplicityVariantHint: "Triplizität ist mit Varianten überliefert; die Tabelle nennt je Element Tages-, Nacht- und partizipierenden Herrscher (Lilly-Tradition). isDay steuert Tag-/Nachtherrscher, der partizipierende Herrscher gilt in beiden Sekten.",
        outerRule: "Uranus, Neptun und Pluto erhalten keine klassische Würdenzuordnung (null/false) statt erfundener traditioneller Werte.",
        symbolik: SYMBOLIC_HINT,
      },
    };
  }

  function getReceptions(positions, options = {}) {
    const maxSteps = Number.isInteger(options.maxSteps) && options.maxSteps > 0 ? options.maxSteps : 10;
    const normalized = (Array.isArray(positions) ? positions : []).map(normalizePosition);
    const byBody = new Map();
    for (const p of normalized) {
      if (p.body !== null && !byBody.has(p.body)) {
        byBody.set(p.body, p);
      }
    }

    const mutual = [];
    for (let first = 0; first < normalized.length; first += 1) {
      for (let second = first + 1; second < normalized.length; second += 1) {
        const a = normalized[first];
        const b = normalized[second];
        if (a.body === null || b.body === null || a.body === b.body) continue;
        const rulerA = RECEPTION_RULERS[a.signIndex];
        const rulerB = RECEPTION_RULERS[b.signIndex];
        if (rulerA === b.body && rulerB === a.body) {
          mutual.push({
            body1: a.body,
            body2: b.body,
            body1Sign: a.sign,
            body2Sign: b.sign,
            body1SignIndex: a.signIndex,
            body2SignIndex: b.signIndex,
            ruler1: rulerA,
            ruler2: rulerB,
          });
        }
      }
    }

    const chains = normalized.map((start) => {
      const steps = [];
      const seen = new Map();
      let current = start;
      let closed = false;
      let mutualReception = false;
      let endReason = `Maximale Kettenlänge ${maxSteps} erreicht`;

      for (let step = 0; step < maxSteps; step += 1) {
        if (seen.has(current.body)) {
          const cycleStart = seen.get(current.body);
          closed = current.body === start.body;
          const cycleLength = steps.length - cycleStart;
          mutualReception = closed && cycleLength === 2;
          endReason = closed
            ? "Kette läuft in sich selbst zurück (geschlossener Zyklus)"
            : `Kette trifft bereits besuchten Körper ${String(current.body)}`;
          break;
        }
        seen.set(current.body, steps.length);
        const ruler = RECEPTION_RULERS[current.signIndex];
        steps.push({
          body: current.body,
          signIndex: current.signIndex,
          sign: current.sign,
          ruler,
        });
        const next = byBody.get(ruler);
        if (!next) {
          endReason = `Herrscher ${ruler} ist nicht in den Positionen enthalten – Kette endet sauber`;
          break;
        }
        current = next;
      }

      return {
        body: start.body,
        steps,
        closed,
        mutual: mutualReception,
        endReason,
      };
    });

    return {
      mutual,
      chains,
      config: {
        receptionRulers: RECEPTION_RULERS,
        signNames: SIGN_NAMES,
        maxSteps,
        rule: "Die Kette folgt dem klassischen Herrscher des besetzten Zeichens (Skorpion Mars, Wassermann Saturn, Fische Jupiter) und endet bei Wiederholung, fehlendem Herrscher in den Positionen oder nach max. 10 Schritten. Outer Planets haben keine eigene klassische Herrschaft und erscheinen nur als Kettenstart; endet die Kette an einem fehlenden Herrscher, wird sie sauber beendet (closed: false).",
        mutualRule: "Gegenseitige Reception: A steht im Zeichen von B und B im Zeichen von A (klassische Herrscher). Ketten mit closed:true und Zykluslänge 2 gelten als mutual.",
        symbolik: SYMBOLIC_HINT,
      },
    };
  }

  function getChartShape(positions, options = {}) {
    const thresholds = Object.freeze({
      ...CHART_SHAPE_DEFAULTS,
      ...(options && typeof options === "object" && options.thresholds ? options.thresholds : {}),
    });
    const normalized = (Array.isArray(positions) ? positions : []).map(normalizePosition);
    const n = normalized.length;

    if (n < 2) {
      return {
        type: "unstaged",
        name: "Unbestimmt",
        coverage: null,
        largestGap: null,
        gaps: [],
        clusters: [],
        leader: null,
        thresholds,
        description: n === 0
          ? "Keine Positionen übergeben – keine Chartform bestimmbar (unstaged)."
          : "Nur eine Position übergeben – keine Chartform bestimmbar (unstaged).",
        rules: "Deterministische Prüfordnung: Bundle → Seesaw → Locomotive → Bowl → Balance (Fallback); unstaged bei weniger als zwei Positionen.",
      };
    }

    const sorted = normalized
      .map((position, index) => ({ position, index }))
      .sort((a, b) => a.position.longitude - b.position.longitude || a.index - b.index);
    const longitudes = sorted.map((entry) => entry.position.longitude);
    const gaps = [];
    for (let i = 0; i < n; i += 1) {
      const from = longitudes[i];
      const to = longitudes[(i + 1) % n];
      let size = to - from;
      if (size < 0) size += 360;
      if (size === 0 && i === n - 1) size = 360;
      gaps.push({ from, to, size });
    }
    const largestGap = Math.max(...gaps.map((gap) => gap.size));
    const coverage = 360 - largestGap;

    // Cluster: an Lücken > clusterOrb geschnitten, Umbruch bei 0/360 wird zusammengeführt.
    const clusters = [];
    {
      const runs = [];
      let run = [0];
      for (let i = 0; i < n - 1; i += 1) {
        if (gaps[i].size > thresholds.clusterOrb) {
          runs.push(run);
          run = [];
        }
        run.push(i + 1);
      }
      runs.push(run);
      if (runs.length > 1 && gaps[n - 1].size <= thresholds.clusterOrb) {
        const first = runs.shift();
        runs[runs.length - 1] = runs[runs.length - 1].concat(first);
      }
      for (const indices of runs) {
        const members = indices.map((i) => sorted[i].position);
        let spread = 0;
        for (let k = 0; k < indices.length - 1; k += 1) {
          spread += gaps[indices[k]].size;
        }
        clusters.push({
          bodies: members.map((member) => member.body),
          longitudes: members.map((member) => member.longitude),
          count: members.length,
          spread,
        });
      }
    }

    // Locomotive: eine Lücke >= locomotiveMinGap trennt einen engen Führer-Cluster
    // von einem Rest, der weit genug spannt und nicht zu große interne Lücken hat.
    function findLocomotive() {
      for (let k = 0; k < n; k += 1) {
        const gapSize = gaps[k].size;
        if (gapSize < thresholds.locomotiveMinGap) continue;
        const next = (k + 1) % n;
        const runA = [k];
        let cursor = k;
        while (runA.length < n) {
          const prev = (cursor - 1 + n) % n;
          if (gaps[prev].size > thresholds.locomotiveClusterOrb) break;
          runA.unshift(prev);
          cursor = prev;
        }
        const runB = [next];
        cursor = next;
        while (runB.length < n) {
          const ahead = (cursor + 1) % n;
          if (gaps[cursor].size > thresholds.locomotiveClusterOrb) break;
          runB.push(ahead);
          cursor = ahead;
        }
        for (const engine of [runA, runB]) {
          if (engine.length < thresholds.locomotiveMinClusterSize || engine.length >= n) continue;
          const engineSet = new Set(engine);
          let engineSpread = 0;
          const boundary = [];
          const restInternal = [];
          for (let i = 0; i < n; i += 1) {
            const aIn = engineSet.has(i);
            const bIn = engineSet.has((i + 1) % n);
            if (aIn && bIn) engineSpread += gaps[i].size;
            else if (aIn !== bIn) boundary.push(i);
            else restInternal.push(gaps[i].size);
          }
          if (engineSpread > thresholds.locomotiveClusterSpread) continue;
          const other = boundary.find((index) => index !== k);
          if (other === undefined) continue;
          const restSpan = 360 - gapSize - gaps[other].size - engineSpread;
          if (restSpan < thresholds.locomotiveTrailSpread) continue;
          if (restInternal.some((size) => size > thresholds.locomotiveMaxTrailGap)) continue;
          return { engine, gapIndex: k, gapSize, engineSpread, restSpan };
        }
      }
      return null;
    }

    const sortedGapSizes = gaps.map((gap) => gap.size).sort((a, b) => b - a);
    const g1 = sortedGapSizes[0];
    const g2 = sortedGapSizes[1];
    const g3 = sortedGapSizes[2];
    const locomotive = n >= thresholds.minBodies ? findLocomotive() : null;

    let type = "balance";
    let name = "Balance";
    let leader = null;
    let description = "";

    if (coverage <= thresholds.bundleCoverage) {
      type = "bundle";
      name = "Bundle";
      description = `Bundle: Alle ${n} Körper liegen im minimalen Überdeckungsbogen von ${coverage.toFixed(2)}° (Schwelle <= ${thresholds.bundleCoverage}°).`;
    } else if (
      n >= thresholds.minBodies
      && g1 >= thresholds.seesawMinGap
      && g2 >= thresholds.seesawMinGap
      && (g3 === undefined || g3 < thresholds.seesawMinGap)
      && Math.abs(g1 - g2) <= thresholds.seesawMaxImbalance
    ) {
      type = "seesaw";
      name = "Seesaw";
      description = `Seesaw: Genau zwei große Lücken (${g1.toFixed(2)}° und ${g2.toFixed(2)}°, Differenz ${Math.abs(g1 - g2).toFixed(2)}° <= ${thresholds.seesawMaxImbalance}°) balancieren zwei Körpergruppen.`;
    } else if (locomotive) {
      type = "locomotive";
      name = "Locomotive";
      leader = locomotive.engine.map((index) => sorted[index].position.body);
      description = `Locomotive: Führer-Cluster [${leader.map((body) => String(body)).join(", ")}] (Streuung ${locomotive.engineSpread.toFixed(2)}°) gefolgt von einer Lücke von ${locomotive.gapSize.toFixed(2)}°; der Rest spannt ${locomotive.restSpan.toFixed(2)}° mit internen Lücken <= ${thresholds.locomotiveMaxTrailGap}°.`;
    } else if (n >= thresholds.minBodies && g1 >= thresholds.bowlMinGap) {
      type = "bowl";
      name = "Bowl";
      description = `Bowl: Größte Lücke ${g1.toFixed(2)}° >= ${thresholds.bowlMinGap}° – alle Körper liegen im Überdeckungsbogen von ${coverage.toFixed(2)}°.`;
    } else {
      type = "balance";
      name = "Balance";
      description = `Balance: Keine der offenen Schwellen greift (Bundle <= ${thresholds.bundleCoverage}°, Seesaw ab ${thresholds.seesawMinGap}°, Locomotive ab ${thresholds.locomotiveMinGap}°, Bowl ab ${thresholds.bowlMinGap}°) – gleichmäßige Verteilung (Fallback).`;
    }

    return {
      type,
      name,
      coverage,
      largestGap,
      gaps,
      clusters,
      leader,
      thresholds,
      description,
      rules: "Deterministische Prüfordnung: Bundle → Seesaw → Locomotive → Bowl → Balance (Fallback); unstaged bei weniger als zwei Positionen. Alle Schwellen stehen offen in CHART_SHAPE_DEFAULTS und können per options.thresholds überschrieben werden. Coverage = 360 - größte Lücke (minimaler Überdeckungsbogen).",
    };
  }

  function getMidpoints(positions, options = {}) {
    const orb = Number.isFinite(options.orb) ? options.orb : 1;
    const sortBy = typeof options.sortBy === "string" ? options.sortBy : "contactOrb";
    const limit = Number.isInteger(options.limit) && options.limit >= 0 ? options.limit : null;
    const normalized = (Array.isArray(positions) ? positions : []).map(normalizePosition);
    const midpoints = [];

    for (let first = 0; first < normalized.length; first += 1) {
      for (let second = first + 1; second < normalized.length; second += 1) {
        const a = normalized[first];
        const b = normalized[second];
        // Kürzerer Bogen: longitudeOffset statt arithmetischem Mittelwert (359°/1° → 0°, nicht 180°).
        const midpoint = normalizeLongitude(a.longitude + longitudeOffset(b.longitude - a.longitude) / 2);
        const opposite = normalizeLongitude(midpoint + 180);
        const contacts = [];
        for (const candidate of normalized) {
          const midpointOrb = circularDistance(candidate.longitude, midpoint);
          const oppositeOrb = circularDistance(candidate.longitude, opposite);
          if (midpointOrb <= orb) {
            contacts.push({ body: candidate.body, axis: "midpoint", orb: midpointOrb });
          }
          if (oppositeOrb <= orb) {
            contacts.push({ body: candidate.body, axis: "opposite", orb: oppositeOrb });
          }
        }
        contacts.sort((x, y) => (
          x.orb - y.orb
          || x.axis.localeCompare(y.axis)
          || String(x.body).localeCompare(String(y.body))
        ));
        midpoints.push({
          body1: a.body,
          body2: b.body,
          longitude: midpoint,
          opposite,
          contacts,
          minContactOrb: contacts.length > 0 ? contacts[0].orb : null,
        });
      }
    }

    const sortedMidpoints = [...midpoints];
    if (sortBy === "contactOrb") {
      sortedMidpoints.sort((x, y) => {
        const xOrb = x.minContactOrb === null ? Infinity : x.minContactOrb;
        const yOrb = y.minContactOrb === null ? Infinity : y.minContactOrb;
        return xOrb - yOrb || x.longitude - y.longitude;
      });
    } else if (sortBy === "longitude") {
      sortedMidpoints.sort((x, y) => x.longitude - y.longitude);
    }

    const limited = limit === null ? sortedMidpoints : sortedMidpoints.slice(0, limit);

    return {
      orb,
      midpoints: limited,
      config: {
        orb,
        sortBy,
        limit,
        pairCount: midpoints.length,
        returnedCount: limited.length,
        midpointDefinition: "Mittelpunkt auf dem kürzeren Bogen zwischen body1 und body2 (zirkulär über longitudeOffset, kein arithmetischer Mittelwert – 359°/1° ergibt 0°, nicht 180°).",
        oppositeDefinition: "Gegenachse = Mittelpunkt + 180° (mod 360).",
        contactDefinition: `Alle übergebenen Körper (einschließlich der Paarörper) innerhalb von ${orb}° auf den Mittelpunkt (axis "midpoint") oder die Gegenachse (axis "opposite").`,
        sortDefinition: "sortBy 'contactOrb' (Standard): aufsteigend nach kleinstem Kontakt-Orb, Midpoints ohne Kontakt zuletzt; 'longitude': nach Länge; 'pair': Paarreihenfolge. limit kürzt die Liste.",
        symbolik: SYMBOLIC_HINT,
      },
    };
  }


  return {
    SIGN_NAMES,
    SIGN_ELEMENTS,
    CLASSICAL_BODIES,
    DIGNITY_TABLES,
    TRIPLICITY_TABLES,
    RECEPTION_RULERS,
    CHART_SHAPE_DEFAULTS,
    MAJOR_ASPECTS,
    SYMBOLIC_HINT,
    normalizeLongitude,
    longitudeOffset,
    circularDistance,
    normalizePosition,
    getEssentialDignities,
    getReceptions,
    getChartShape,
    getMidpoints,
  };
});
