(function attachAstroFortune(root, factory) {
  const symbolic = root.SymbolicAstro || (typeof require === "function" ? require("./symbolic-astro.js") : null);
  const api = factory(symbolic);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.AstroFortune = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroFortuneModule(SymbolicAstro) {
  "use strict";

  // Vorhersagen-Generator fuer das Astro-Dashboard: Aus Satzbausteinen und
  // Bloecken wird ein kombinatorischer Katalog aller moeglichen Ereignisse
  // erzeugt (Planet im Zeichen, Aspekt-Paare, Mondphasen, planeten Stunden,
  // Muster, Void of Course). buildDeutung ruft daraus passend zur aktuellen
  // Konstellation die treffenden Bausteine ab und setzt sie zu einer
  // zusammenhaengenden Deutung zusammen. Alles deterministisch: Gleiche
  // Konstellation, gleiche Deutung.

  if (!SymbolicAstro) {
    throw new Error("AstroFortune benötigt SymbolicAstro.");
  }

  const { BODY_NAMES, SIGNS, ASPECTS, PLANET_MEANINGS, PATTERN_MEANINGS, PHASES, CHALDEAN_ORDER } = SymbolicAstro;

  const BODY_KEYS = Object.freeze(Object.keys(BODY_NAMES));
  const SIGN_NAMES = Object.freeze(SIGNS.map((sign) => sign.name));
  const ELEMENTS = Object.freeze(["Feuer", "Erde", "Luft", "Wasser"]);
  const MODALITIES = Object.freeze(["Kardinal", "Fix", "Wechsel"]);
  const MOON_PHASES = Object.freeze(PHASES);
  const CHALDEAN = Object.freeze(CHALDEAN_ORDER);
  const PATTERN_LABELS = Object.freeze({
    stellium: "Stellium",
    grandTrine: "Großes Trigon",
    tSquare: "T-Quadrat",
    yod: "Yod",
  });

  // Satzbau-Vorlagen: {body} Planet, {meaning} Planetenprinzip, {sign} Zeichen,
  // {signMeaning} Zeichenmotiv, {element}/{modality} Qualitaeten, {aspect}
  // Aspektname, {aspectMeaning} Aspektmotiv, {other} Gegenplanet,
  // {otherMeaning} dessen Prinzip, {phase} Mondphase, {hour} Planetenstunde.
  const SIGN_TEMPLATES = Object.freeze([
    "{body} in {sign} stellt {meaning} in den Dienst von {signMeaning} — {element}, {modality}.",
    "Mit {body} in {sign} zeigt sich {meaning} als {element}-Impuls: {signMeaning}.",
    "{body} durchläuft {sign}: {meaning} trifft auf {signMeaning} ({modality} {element}).",
  ]);
  const ASPECT_TEMPLATES = Object.freeze([
    "{body} {aspect} {other}: {aspectMeaning} So verbinden sich {meaning} und {otherMeaning}.",
    "Die Achse {body}–{other} steht im {aspect}: {aspectMeaning}",
    "{aspect} zwischen {body} und {other} — {aspectMeaning} Darin zeigt sich das Wechselspiel von {meaning} und {otherMeaning}.",
  ]);
  const PHASE_TEMPLATES = Object.freeze([
    "Der Mond in Phase {phase} färbt die Stimmung: {phaseMeaning} Wer auf {element} setzt, findet jetzt Resonanz.",
    "Bei {phase} reagiert das Innere stark auf {element}-Reize — {phaseMeaning}",
    "Die Mondphase {phase} verstärkt {element}-Themen: {phaseMeaning}",
  ]);
  const HOUR_TEMPLATES = Object.freeze([
    "Die planetare Stunde gehört {hour}: {meaning} ist jetzt besonders gut aspectiert.",
    "Unter der Stunde des {hour} trägt {meaning} die nächste Stunde — {modality} Handeln wird belohnt.",
    "{hour} regiert die Stunde: Nutze {meaning} für {modality} Entscheidungen.",
  ]);
  const PATTERN_TEMPLATES = Object.freeze([
    "Das Muster {pattern} bündelt die Kräfte: {meaning}",
    "Ein {pattern} ist aktiv — {meaning} Das gibt der Konstellation ihr Rückgrat.",
    "{pattern} bestimmt das Feld: {meaning}",
  ]);
  const VOC_TEMPLATES = Object.freeze([
    "Der Mond ist void of course: Neue Vorhaben verlieren leichter den Faden, Bestehendes darf reifen.",
    "Void of Course im Mond: Inhaltlich bleibt alles offen — warte mit endgültigen Schlüssen.",
    "Der Mond ohne bestimmten Lauf: Intuition ja, Verbindlichkeit nein — ein Tag für lose Enden.",
  ]);
  const OPENERS = Object.freeze([
    "Die aktuelle Konstellation trägt {element}-Übergewicht bei {modality} Takt.",
    "Im Feld dominiert {element}, der Takt ist {modality}.",
    "{element} führt das Feld, {modality} gibt den Takt vor.",
  ]);
  const CLOSERS = Object.freeze([
    "Als nächstes Schwellenereignis kündigt sich {event} an — halte den Blick darauf.",
    "Der Ausblick: {event}. Was jetzt angelegt wird, zeigt dort seine Wirkung.",
    "Bis {event} bleibt das Fenster offen — nutze es für {element}-Schritte.",
  ]);

  function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, (match, key) => (values[key] !== undefined ? String(values[key]) : match));
  }

  function bodyValues(body) {
    return { body: BODY_NAMES[body] || body, meaning: PLANET_MEANINGS[body] || "" };
  }

  // Kombinatorischer Katalog ALLER moeglichen Vorhersage-Bausteine.
  function buildFortuneCatalog() {
    const catalog = [];
    const push = (key, kind, text, meta = {}) => catalog.push({ key, kind, text, ...meta });

    // Planet im Zeichen: 10 x 12 x 3 Varianten = 360 Bausteine.
    for (const body of BODY_KEYS) {
      for (const sign of SIGNS) {
        SIGN_TEMPLATES.forEach((template, variant) => {
          push(`sign:${body}:${sign.name}:${variant}`, "sign", fill(template, {
            ...bodyValues(body),
            sign: sign.name,
            signMeaning: sign.meaning,
            element: sign.element,
            modality: sign.modality,
          }), { body, sign: sign.name, variant });
        });
      }
    }

    // Aspekt-Paare: 45 Paare x 6 Aspekte x 3 Varianten = 810 Bausteine.
    for (let first = 0; first < BODY_KEYS.length; first += 1) {
      for (let second = first + 1; second < BODY_KEYS.length; second += 1) {
        const bodyA = BODY_KEYS[first];
        const bodyB = BODY_KEYS[second];
        for (const aspect of ASPECTS) {
          ASPECT_TEMPLATES.forEach((template, variant) => {
            push(`aspect:${bodyA}:${bodyB}:${aspect.name}:${variant}`, "aspect", fill(template, {
              ...bodyValues(bodyA),
              other: BODY_NAMES[bodyB],
              otherMeaning: PLANET_MEANINGS[bodyB] || "",
              aspect: aspect.name,
              aspectMeaning: aspect.meaning,
            }), { bodies: [bodyA, bodyB], aspect: aspect.name, variant });
          });
        }
      }
    }

    // Mondphasen x Elemente: 8 x 4 x 3 = 96 Bausteine.
    for (const phase of MOON_PHASES) {
      for (const element of ELEMENTS) {
        PHASE_TEMPLATES.forEach((template, variant) => {
          push(`phase:${phase.name}:${element}:${variant}`, "phase", fill(template, {
            phase: phase.name,
            phaseMeaning: phase.meaning,
            element,
          }), { phase: phase.name, element, variant });
        });
      }
    }

    // Planetenstunden x Modalitaeten: 7 x 3 x 3 = 63 Bausteine.
    for (const hour of CHALDEAN) {
      for (const modality of MODALITIES) {
        HOUR_TEMPLATES.forEach((template, variant) => {
          push(`hour:${hour}:${modality}:${variant}`, "hour", fill(template, {
            hour: BODY_NAMES[hour] || hour,
            ...bodyValues(hour),
            modality,
          }), { hour, modality, variant });
        });
      }
    }

    // Muster x Varianten (Schluessel = Pattern-Typ, Text mit Anzeigenamen).
    for (const [patternType, meaning] of Object.entries(PATTERN_MEANINGS)) {
      const label = PATTERN_LABELS[patternType] || patternType;
      PATTERN_TEMPLATES.forEach((template, variant) => {
        push(`pattern:${patternType}:${variant}`, "pattern", fill(template, { pattern: label, meaning }), { pattern: patternType, variant });
      });
    }

    // Void of Course.
    VOC_TEMPLATES.forEach((template, variant) => {
      push(`voc:${variant}`, "voc", template, { variant });
    });

    return catalog;
  }

  // FNV-1a Hash fuer deterministische Auswahl.
  function hashString(text) {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  function makeRandom(seed) {
    let state = seed | 0;
    return function random() {
      state = (state + 0x6d2b79f5) | 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickVariant(random, variantCount) {
    return Math.floor(random() * variantCount);
  }

  function findCatalogEntry(catalog, prefix, variant) {
    return catalog.find((entry) => entry.key.startsWith(prefix) && entry.key.endsWith(`:${variant}`)) || null;
  }

  // Konstellations-Signatur: gerundete Laengen + aktive Aspekte.
  function constellationSignature(model) {
    const positions = (model.positions || [])
      .map((position) => `${position.body}:${Math.round(position.longitude * 2) / 2}`)
      .join(",");
    const aspects = (model.activeAspects || [])
      .map((aspect) => `${aspect.body1 || aspect.first}:${aspect.body2 || aspect.second}:${aspect.aspect || aspect.name}`)
      .join(",");
    return `${positions}|${aspects}|${model.moon && model.moon.phase ? model.moon.phase.name || model.moon.phase : ""}`;
  }

  // Wählt passend zur Konstellation die treffenden Bausteine aus dem Katalog.
  function matchFortune(catalog, model) {
    const signature = constellationSignature(model);
    const random = makeRandom(hashString(signature));
    const matched = [];

    // 1. Engste aktive Aspekte zuerst (max. 3).
    const activeAspects = [...(model.activeAspects || [])].sort((a, b) => (a.orb || 0) - (b.orb || 0));
    for (const aspect of activeAspects.slice(0, 3)) {
      const bodyA = aspect.body1 || aspect.first || aspect.bodies?.[0];
      const bodyB = aspect.body2 || aspect.second || aspect.bodies?.[1];
      const aspectName = aspect.aspect || aspect.name;
      if (!bodyA || !bodyB || !aspectName) {
        continue;
      }
      const [first, second] = BODY_KEYS.indexOf(bodyA) <= BODY_KEYS.indexOf(bodyB) ? [bodyA, bodyB] : [bodyB, bodyA];
      const variant = pickVariant(random, ASPECT_TEMPLATES.length);
      const entry = findCatalogEntry(catalog, `aspect:${first}:${second}:${aspectName}:`, variant);
      if (entry) {
        matched.push({ ...entry, weight: 3, orb: aspect.orb });
      }
    }

    // 2. Mond: Phase + dominantes Element.
    const phaseName = model.moon && model.moon.phase
      ? (model.moon.phase.name || model.moon.phase)
      : null;
    const theme = model.theme || {};
    const leadElement = Array.isArray(theme.elementLeaders) && theme.elementLeaders.length > 0
      ? theme.elementLeaders[0]
      : ELEMENTS[0];
    if (phaseName) {
      const variant = pickVariant(random, PHASE_TEMPLATES.length);
      const entry = findCatalogEntry(catalog, `phase:${phaseName}:${leadElement}:`, variant)
        || findCatalogEntry(catalog, `phase:${phaseName}:`, variant);
      if (entry) {
        matched.push({ ...entry, weight: 2 });
      }
    }

    // 3. Void of Course.
    if (model.moon && model.moon.voidOfCourse && model.moon.voidOfCourse.active) {
      const variant = pickVariant(random, VOC_TEMPLATES.length);
      const entry = findCatalogEntry(catalog, "voc:", variant);
      if (entry) {
        matched.push({ ...entry, weight: 2 });
      }
    }

    // 4. Planeten in Zeichen: die drei "persoenlichsten" (Sun, Moon, Ascendant-nahe).
    const personalBodies = ["Sun", "Moon", "Mercury", "Venus", "Mars"];
    const positions = model.positions || [];
    for (const body of personalBodies) {
      const position = positions.find((candidate) => candidate.body === body);
      if (!position || !position.sign) {
        continue;
      }
      const variant = pickVariant(random, SIGN_TEMPLATES.length);
      const entry = findCatalogEntry(catalog, `sign:${body}:${position.sign}:`, variant);
      if (entry) {
        matched.push({ ...entry, weight: 1 });
      }
    }

    // 5. Planetenstunde.
    const hourBody = model.planetaryHour && model.planetaryHour.available
      ? model.planetaryHour.ruler
      : null;
    if (hourBody && CHALDEAN.includes(hourBody)) {
      const leadModality = Array.isArray(theme.modalityLeaders) && theme.modalityLeaders.length > 0
        ? theme.modalityLeaders[0]
        : MODALITIES[0];
      const variant = pickVariant(random, HOUR_TEMPLATES.length);
      const entry = findCatalogEntry(catalog, `hour:${hourBody}:${leadModality}:`, variant);
      if (entry) {
        matched.push({ ...entry, weight: 1 });
      }
    }

    // 6. Aspektmuster (Schluessel ist der Pattern-Typ).
    for (const pattern of model.patterns || []) {
      const patternType = pattern.type || pattern.pattern;
      if (!patternType || !PATTERN_MEANINGS[patternType]) {
        continue;
      }
      const variant = pickVariant(random, PATTERN_TEMPLATES.length);
      const entry = findCatalogEntry(catalog, `pattern:${patternType}:`, variant);
      if (entry) {
        matched.push({ ...entry, weight: 2 });
      }
    }

    return { matched, signature, random };
  }

  // Setzt aus den passenden Bausteinen eine zusammenhaengende Deutung.
  function buildDeutung(model, options = {}) {
    const catalog = options.catalog || buildFortuneCatalog();
    const { matched, signature, random } = matchFortune(catalog, model);
    const theme = model.theme || {};
    const leadElement = Array.isArray(theme.elementLeaders) && theme.elementLeaders.length > 0
      ? theme.elementLeaders[0]
      : ELEMENTS[0];
    const leadModality = Array.isArray(theme.modalityLeaders) && theme.modalityLeaders.length > 0
      ? theme.modalityLeaders[0]
      : MODALITIES[0];

    const openerTemplate = OPENERS[pickVariant(random, OPENERS.length)];
    const opener = fill(openerTemplate, {
      element: leadElement,
      modality: leadModality.toLowerCase(),
    });

    // Körper: nach Gewicht sortiert, max. 6 Saetze, Duplikate entfernt.
    const seen = new Set();
    const sentences = [];
    for (const entry of [...matched].sort((a, b) => (b.weight || 0) - (a.weight || 0))) {
      if (seen.has(entry.text) || sentences.length >= (options.maxSentences || 6)) {
        continue;
      }
      seen.add(entry.text);
      sentences.push(entry.text);
    }

    const nextEvent = model.nextEvent
      ? (model.nextEvent.label || model.nextEvent.title || "der nächste Wechsel")
      : "der nächste Zeichenwechsel";
    const closerTemplate = CLOSERS[pickVariant(random, CLOSERS.length)];
    const closer = fill(closerTemplate, { event: nextEvent, element: leadElement });

    const moonPosition = (model.positions || []).find((position) => position.body === "Moon");
    const headline = moonPosition && moonPosition.sign
      ? `Mond im ${moonPosition.sign} · ${leadElement} führt`
      : `${leadElement} führt das Feld`;

    // Grundlage: worauf die Deutung aktuell abliest, damit klar ist,
    // welche Konstellations-Daten die Vorhersage treiben.
    const basisParts = [];
    if (moonPosition && moonPosition.sign) {
      basisParts.push(`Mond im ${moonPosition.sign}`);
    }
    basisParts.push(`${leadElement}/${leadModality} führt`);
    const activeCount = (model.activeAspects || []).length;
    basisParts.push(`${activeCount} ${activeCount === 1 ? "Aspekt" : "Aspekte"} aktiv`);
    const phaseName = model.moon && model.moon.phase
      ? (model.moon.phase.name || model.moon.phase)
      : null;
    if (phaseName) {
      const voc = model.moon.voidOfCourse && model.moon.voidOfCourse.active ? " · VOC" : "";
      basisParts.push(`${phaseName}${voc}`);
    }
    if (model.planetaryHour && model.planetaryHour.available && model.planetaryHour.ruler) {
      basisParts.push(`Stunde: ${model.planetaryHour.ruler}`);
    }
    const patternNames = (model.patterns || []).map((pattern) => pattern.name).filter(Boolean);
    if (patternNames.length > 0) {
      basisParts.push(`Muster: ${patternNames.join(", ")}`);
    }
    const basis = basisParts.join(" · ");

    return {
      headline,
      basis,
      opener,
      sentences,
      closer,
      paragraphs: [opener, sentences.join(" "), closer].filter(Boolean),
      highlights: matched.map((entry) => ({ key: entry.key, kind: entry.kind, text: entry.text })),
      signature,
      catalogSize: catalog.length,
      matchedCount: matched.length,
    };
  }

  // Kleine DOM-View fuer das Deutungs-Panel (nur im Browser genutzt).
  function createFortuneView({ document }) {
    const byId = (id) => document.querySelector(`#${id}`);
    const elements = {
      headline: byId("astro-fortune-headline"),
      body: byId("astro-fortune-body"),
      highlights: byId("astro-fortune-highlights"),
    };

    function render(fortune) {
      if (!fortune) {
        return;
      }
      if (elements.headline) {
        elements.headline.textContent = fortune.headline;
      }
      if (elements.body) {
        elements.body.replaceChildren(...fortune.paragraphs.map((text) => {
          const paragraph = document.createElement("p");
          paragraph.textContent = text;
          return paragraph;
        }));
      }
      if (elements.highlights) {
        elements.highlights.replaceChildren(...fortune.highlights.slice(0, 8).map((entry) => {
          const item = document.createElement("li");
          item.dataset.kind = entry.kind;
          item.textContent = entry.text;
          return item;
        }));
      }
    }

    return { render };
  }

  return {
    MOON_PHASES,
    CHALDEAN,
    SIGN_TEMPLATES,
    ASPECT_TEMPLATES,
    buildFortuneCatalog,
    constellationSignature,
    matchFortune,
    buildDeutung,
    createFortuneView,
    hashString,
  };
});
