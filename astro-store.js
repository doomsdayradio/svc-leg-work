(function attachAstroStore(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.AstroStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAstroStoreModule() {
  "use strict";

  const STORAGE_KEY = "primetime.astro.extended.v1";
  const MAX_DATE_MS = 8.64e15;
  const HOUSE_SYSTEMS = Object.freeze(["placidus", "whole-sign", "equal"]);
  const FILTER_KEYS = Object.freeze(["aspect", "ingress", "station", "eclipse", "house", "declination"]);
  const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function clampNumber(value, minimum, maximum, fallback) {
    if (!isFiniteNumber(value)) {
      return fallback;
    }
    return clamp(value, minimum, maximum);
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)
      || Object.prototype.toString.call(value) !== "[object Object]") {
      return false;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype === null) {
      return true;
    }
    const constructor = Object.getOwnPropertyDescriptor(prototype, "constructor")?.value;
    return typeof constructor === "function" && constructor.name === "Object";
  }

  function isDateValue(value) {
    return value !== null && typeof value === "object"
      && Object.prototype.toString.call(value) === "[object Date]"
      && typeof value.getTime === "function";
  }

  // Tiefe Kopie ueber eigene Schluessel; blockierte Schluessel (__proto__/constructor/prototype)
  // sowie undefined und Functions werden nicht uebernommen (Schutz vor Prototype-Pollution).
  function deepCopy(value) {
    if (value === null || typeof value !== "object") {
      return value;
    }
    if (isDateValue(value)) {
      return new Date(value.getTime());
    }
    if (Array.isArray(value)) {
      return value.map((entry) => deepCopy(entry));
    }
    const copy = {};
    for (const key of Object.keys(value)) {
      if (BLOCKED_KEYS.has(key)) {
        continue;
      }
      const entry = value[key];
      if (entry === undefined || typeof entry === "function") {
        continue;
      }
      copy[key] = deepCopy(entry);
    }
    return copy;
  }

  function deepFreeze(value) {
    if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
      for (const key of Object.keys(value)) {
        deepFreeze(value[key]);
      }
      Object.freeze(value);
    }
    return value;
  }

  // Akzeptiert ISO-Strings und endliche Millisekunden; ungueltige Werte werden zu null.
  let idCounter = 0;

  // now darf eine Funktion sein, die Millisekunden oder ein Date liefert.
  const DEFAULT_STATE = deepFreeze({
    version: 1,
    houseSystem: "placidus",
    settings: {
      orbScale: 1,
      maxOrb: 8,
      declinationOrb: 1,
      calendarHorizon: 90,
      filters: {
        aspect: true,
        ingress: true,
        station: true,
        eclipse: true,
        house: true,
        declination: true,
      },
      bodies: [], // leer = alle
    },
  });

  function sanitizeHouseSystem(value) {
    return HOUSE_SYSTEMS.includes(value) ? value : DEFAULT_STATE.houseSystem;
  }

  // Nur bekannte Boolean-Keys werden uebernommen.
  function sanitizeFilters(raw) {
    const filters = { ...DEFAULT_STATE.settings.filters };
    if (!isPlainObject(raw)) {
      return filters;
    }
    for (const key of FILTER_KEYS) {
      if (typeof raw[key] === "boolean") {
        filters[key] = raw[key];
      }
    }
    return filters;
  }

  // Eindeutige, nichtleere Strings; ein leeres Array bedeutet "alle Koerper".
  function sanitizeBodies(raw, fallback) {
    if (!Array.isArray(raw)) {
      return [...fallback];
    }
    const seen = new Set();
    const bodies = [];
    for (const entry of raw) {
      if (typeof entry !== "string") {
        continue;
      }
      const trimmed = entry.trim();
      if (trimmed === "" || seen.has(trimmed)) {
        continue;
      }
      seen.add(trimmed);
      bodies.push(trimmed);
    }
    return bodies;
  }

  function sanitizeSettings(raw) {
    const defaults = DEFAULT_STATE.settings;
    const source = isPlainObject(raw) ? raw : {};
    return {
      orbScale: clampNumber(source.orbScale, 0.25, 2, defaults.orbScale),
      maxOrb: clampNumber(source.maxOrb, 0.5, 15, defaults.maxOrb),
      declinationOrb: clampNumber(source.declinationOrb, 0.1, 10, defaults.declinationOrb),
      calendarHorizon: clampNumber(source.calendarHorizon, 1, 400, defaults.calendarHorizon),
      filters: sanitizeFilters(source.filters),
      bodies: sanitizeBodies(source.bodies, defaults.bodies),
    };
  }

  // Bekannte Werte werden mit Defaults gemergt; falsche Typen fallen auf Defaults zurueck.
  function sanitizeState(raw) {
    const state = deepCopy(DEFAULT_STATE);
    if (!isPlainObject(raw)) {
      return state;
    }
    state.version = 1;
    state.houseSystem = sanitizeHouseSystem(raw.houseSystem);
    state.settings = sanitizeSettings(raw.settings);
    return state;
  }

  function createMemoryStorage() {
    const data = new Map();
    return {
      getItem(key) {
        return data.has(key) ? data.get(key) : null;
      },
      setItem(key, value) {
        data.set(key, String(value));
      },
      removeItem(key) {
        data.delete(key);
      },
    };
  }

  function isStorageLike(value) {
    return Boolean(value)
      && typeof value.getItem === "function"
      && typeof value.setItem === "function"
      && typeof value.removeItem === "function";
  }

  // Ohne injizierten (oder mit defektem) Storage gilt ein fluechtiger Memory-Fallback.
  function resolveStorage(candidate) {
    return isStorageLike(candidate) ? candidate : createMemoryStorage();
  }

  function createAstroStore(storage, options) {
    const settings = isPlainObject(options) ? options : {};
    const key = typeof settings.key === "string" && settings.key !== "" ? settings.key : STORAGE_KEY;
    let backend = resolveStorage(storage);

    function load() {
      let raw = null;
      try {
        raw = backend.getItem(key);
      } catch (error) {
        backend = createMemoryStorage();
        raw = null;
      }
      if (typeof raw !== "string" || raw === "") {
        return deepCopy(DEFAULT_STATE);
      }
      let parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        return deepCopy(DEFAULT_STATE);
      }
      return sanitizeState(parsed);
    }

    let state = load();

    function persist() {
      const serialized = JSON.stringify(state);
      try {
        backend.setItem(key, serialized);
      } catch (error) {
        // Defekter Storage (z. B. Quota) degradiert auf den fluechtigen Memory-Fallback.
        backend = createMemoryStorage();
        try {
          backend.setItem(key, serialized);
        } catch (ignored) {
          // Auch der Fallback darf eine Mutation niemals abbrechen.
        }
      }
    }

    function getState() {
      return deepCopy(state);
    }

    function updateSettings(patch) {
      if (isPlainObject(patch)) {
        const target = state.settings;
        if (isFiniteNumber(patch.orbScale)) {
          target.orbScale = clamp(patch.orbScale, 0.25, 2);
        }
        if (isFiniteNumber(patch.maxOrb)) {
          target.maxOrb = clamp(patch.maxOrb, 0.5, 15);
        }
        if (isFiniteNumber(patch.declinationOrb)) {
          target.declinationOrb = clamp(patch.declinationOrb, 0.1, 10);
        }
        if (isFiniteNumber(patch.calendarHorizon)) {
          target.calendarHorizon = clamp(patch.calendarHorizon, 1, 400);
        }
        if (isPlainObject(patch.filters)) {
          for (const filterKey of FILTER_KEYS) {
            if (typeof patch.filters[filterKey] === "boolean") {
              target.filters[filterKey] = patch.filters[filterKey];
            }
          }
        }
        if (Array.isArray(patch.bodies)) {
          target.bodies = sanitizeBodies(patch.bodies, target.bodies);
        }
      }
      persist();
      return getState();
    }

    function setHouseSystem(system) {
      if (!HOUSE_SYSTEMS.includes(system)) {
        throw new Error(`Unbekanntes Haus-System: ${String(system)}`);
      }
      state.houseSystem = system;
      persist();
      return getState();
    }

    function resetAll() {
      state = deepCopy(DEFAULT_STATE);
      persist();
      return getState();
    }

    return {
      getState,
      updateSettings,
      setHouseSystem,
      resetAll,
    };
  }

  // Pretty-JSON-Export; Date-Objekte in state/extra werden ueber die JSON-Standard-
  // Serialisierung (toJSON) zu ISO-Strings. Functions/undefined werden nicht ergaenzt.
  return {
    DEFAULT_STATE,
    createAstroStore,
  };
});
