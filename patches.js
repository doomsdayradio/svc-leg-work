(function attachPatches(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.Patches = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createPatchesModule() {
  "use strict";

  // Patch-Bestand der Kutte: Welche Minispiele freigeschaltet sind, haengt
  // allein davon ab, welche Patches ueber den Admin-Bereich verteilt wurden.
  // Der Bestand wird lokal im Browser persistiert. zusaetzlich gibt es einen
  // Aktivierungs-Zustand: Ein Patch wirkt (Seite + Wettmarkt) erst, wenn er
  // im Patch-Balken des Wettbueeros aktiviert wird.

  const STORAGE_KEY = "primetime.patches.v1";
  const ACTIVE_STORAGE_KEY = "primetime.patchactive.v1";

  const PATCHES = Object.freeze([
    Object.freeze({ id: "prime-mate", name: "Prime-Mate", game: "primetime", gameLabel: "Prime-Time", price: 120, image: "prime-mate-kuttenpatch.png", imageAlt: "Prime-Mate Kuttenpatch mit Gorilla, Primzahlen und dem Schriftzug „Einfache Dinge. Primzahlen.“" }),
    Object.freeze({ id: "astro", name: "Astro", game: "astro", gameLabel: "Astro", price: 180, image: "astro-kuttenpatch.png", imageAlt: "Astro Kuttenpatch mit Teleskop, Tierkreiszeichen und dem Schriftzug „Wissen. Glauben. Sternenstaub.“" }),
    Object.freeze({ id: "chaos-cruiser", name: "Chaos Cruiser", game: "traffic", gameLabel: "Chaos Cruiser", price: 200, image: "chaos-cruiser-kuttenpatch.png", imageAlt: "Chaos Cruiser Kuttenpatch mit Auto, Würfel, Primzahlen und dem Schriftzug „Die Straße würfelt.“" }),
    Object.freeze({ id: "rat-aim", name: "Rat-Aim", game: "rat-aim", gameLabel: "Rat-Aim", price: 260, image: "rat-aim-kuttenpatch.png", imageAlt: "Rat-Aim Kuttenpatch mit Ratten, Hamsterrädern, Pistole, Zielscheibe und dem Schriftzug „Nager. Zufall. Treffer.“" }),
    Object.freeze({ id: "schweinerei", name: "Motoradschweine", game: "race", gameLabel: "Motoradschweine", price: 300, image: "motoradschweine-kuttenpatch.png", imageAlt: "Motoradschweine Kuttenpatch mit Eber in Stachelhelm und Brille auf einem Streitwagen-Motorrad vor der Ödland-Arena und dem Schriftzug „Motoradschweine“." }),
    Object.freeze({ id: "shakespeare", name: "Shakespeare Monkey", game: "shakespeare", gameLabel: "Shakespeare Monkey", price: 320, image: "shakespeare-kuttenpatch.png", imageAlt: "Shakespeare Monkey Kuttenpatch mit zwei brüllenden Cyberpunk-Affen an Tastaturen, Kabeln und gotischem SHAKESPEARE-Schriftzug." }),
    Object.freeze({ id: "nagelbrett", name: "Nagelbrett", game: "killcoin", gameLabel: "Nagelbrett", price: 280, image: "nagelbrett-kuttenpatch.png", imageAlt: "Nagelbrett Kuttenpatch mit Totenkopf-Coin über dem Nagelbrett, blutverschmierten Holzrahmen und gotischem NAGELBRETT-Schriftzug." }),
  ]);

  // Kutten-Shop: Jeder Entropie-Beweis (verlorene Wette) gibt 10 Scribs
  // Rabatt, maximal 50 % des Grundpreises.
  const PROOF_DISCOUNT = 10;
  const MIN_PRICE_FACTOR = 0.5;

  function priceFor(patch, entropyProofs) {
    if (!patch || !Number.isFinite(patch.price)) {
      return 0;
    }
    const proofs = Math.max(0, Math.floor(Number(entropyProofs) || 0));
    const maxDiscount = Math.ceil(patch.price * (1 - MIN_PRICE_FACTOR));
    const discount = Math.min(proofs * PROOF_DISCOUNT, maxDiscount);
    return Math.max(Math.ceil(patch.price * MIN_PRICE_FACTOR), patch.price - discount);
  }

  function findPatch(patchId) {
    return PATCHES.find((patch) => patch.id === patchId) || null;
  }

  function patchForGame(game) {
    const patch = PATCHES.find((candidate) => candidate.game === game);
    return patch ? patch.id : null;
  }

  function createStore(storage) {
    const backend = storage
      && typeof storage.getItem === "function"
      && typeof storage.setItem === "function"
      ? storage
      : null;
    const owned = new Set();
    const active = new Set();

    function persist() {
      if (!backend) {
        return;
      }
      try {
        backend.setItem(STORAGE_KEY, JSON.stringify([...owned]));
        backend.setItem(ACTIVE_STORAGE_KEY, JSON.stringify([...active]));
      } catch (error) {
        // Speicher blockiert: Bestand bleibt im Arbeitsspeicher gueltig.
      }
    }

    function load() {
      let hasSavedOwned = false;
      if (backend) {
        try {
          const raw = backend.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              hasSavedOwned = true;
              for (const id of parsed) {
                if (findPatch(id)) {
                  owned.add(id);
                }
              }
            }
          }
        } catch (error) {
          // Kaputter Eintrag zaehlt nicht als gespeicherter Stand.
          owned.clear();
        }
        try {
          const rawActive = backend.getItem(ACTIVE_STORAGE_KEY);
          if (rawActive) {
            const parsedActive = JSON.parse(rawActive);
            if (Array.isArray(parsedActive)) {
              for (const id of parsedActive) {
                // Aktiv nur, was auch im Besitz ist.
                if (findPatch(id) && owned.has(id)) {
                  active.add(id);
                }
              }
            }
          }
        } catch (error) {
          active.clear();
        }
      }
      // Kauf und Aktivierung sind entfallen: alle Patches gehoeren
      // dauerhaft dazu und sind aktiviert. Gespeicherte Deaktivierungen
      // werden bewusst ueberschrieben — der Doomsday-Dreh steuert
      // die Freischaltung der Spiele.
      for (const patch of PATCHES) {
        owned.add(patch.id);
        active.add(patch.id);
      }
      persist();
    }

    function isOwned(patchId) {
      return owned.has(patchId);
    }

    function isActive(patchId) {
      return active.has(patchId);
    }

    function setOwned(patchId, value) {
      if (!findPatch(patchId)) {
        return false;
      }
      if (value) {
        owned.add(patchId);
      } else {
        owned.delete(patchId);
        active.delete(patchId);
      }
      persist();
      return true;
    }

    // Aktivieren nur im Besitz; Deaktivieren behaelt den Besitz.
    function setActive(patchId, value) {
      if (!findPatch(patchId)) {
        return false;
      }
      if (value) {
        if (!owned.has(patchId)) {
          return false;
        }
        active.add(patchId);
      } else {
        active.delete(patchId);
      }
      persist();
      return true;
    }

    function setAllOwned(value) {
      for (const patch of PATCHES) {
        if (value) {
          owned.add(patch.id);
        } else {
          owned.delete(patch.id);
          active.delete(patch.id);
        }
      }
      persist();
    }

    function setAllActive(value) {
      for (const patch of PATCHES) {
        if (value && owned.has(patch.id)) {
          active.add(patch.id);
        } else {
          active.delete(patch.id);
        }
      }
      persist();
    }

    function ownedMap() {
      const map = {};
      for (const patch of PATCHES) {
        map[patch.id] = owned.has(patch.id);
      }
      return map;
    }

    function activeMap() {
      const map = {};
      for (const patch of PATCHES) {
        map[patch.id] = active.has(patch.id);
      }
      return map;
    }

    load();

    return {
      isOwned,
      isActive,
      setOwned,
      setActive,
      setAllOwned,
      setAllActive,
      ownedMap,
      activeMap,
    };
  }

  return {
    STORAGE_KEY,
    ACTIVE_STORAGE_KEY,
    PATCHES,
    PROOF_DISCOUNT,
    MIN_PRICE_FACTOR,
    priceFor,
    findPatch,
    patchForGame,
    createStore,
  };
});
