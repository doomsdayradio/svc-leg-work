(function attachSlotMachine(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.SlotMachine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createSlotMachineModule() {
  "use strict";

  // Slot-Machine „Doomsday-Dreh" (Hauptseite/Wettbüro):
  // Ein Dreh kostest Scribs und bestimmt für die nächsten drei Runden,
  // wie viele Spiele (Patches) pro Runde freigeschaltet werden können.
  // Jede Walze zeigt eine Zahl 1-7 plus optional ein Doomsday-Symbol
  // als Modifikator: Bombe (0 Spiele), Strahlung (halbiert), Komet (+2,
  // max. 7), Totenkopf (Jackpot: alle drei Runden 7). Der Spieler wählt
  // pro Runde bis zur Walzen-Zahl Spiele aus; der Bot verkabelt sich
  // automatisch auf deren Wettmärkte. Im SLOT-BOT-Modus hält der Bot
  // die Kutte als Pfand und dreht/wählt/wettet autonom.
  // Runden mit 0 freischaltbaren Spielen (Bombe oder Strahlung auf einer
  // 1) sind Nieten und werden uebersprungen, statt auf ihre Ablaufzeit
  // zu warten; sind alle drei Runden Nieten, ist der Dreh sofort vorbei.
  // Reines Logik-Modul ohne DOM — die View kommt aus slotmachine-view.js.

  const SPIN_COST = 50;
  const ROUND_SECONDS = 60;
  const ROUNDS_PER_SPIN = 3;
  const MAX_GAMES = 7;

  const SYMBOLS = Object.freeze({
    NONE: "none",
    BOMB: "bombe",
    RADIATION: "strahlung",
    COMET: "komet",
    SKULL: "totenkopf",
  });

  const SYMBOL_LABELS = Object.freeze({
    none: "",
    bombe: "Bombe",
    strahlung: "Strahlung",
    komet: "Komet",
    totenkopf: "Totenkopf",
  });

  const SYMBOL_GLYPHS = Object.freeze({
    none: "",
    bombe: "✸",
    strahlung: "☢",
    komet: "☄",
    totenkopf: "☠",
  });

  // Overlay-Wahrscheinlichkeiten je Walze (Summe 100).
  const OVERLAY_WEIGHTS = Object.freeze([
    Object.freeze({ symbol: SYMBOLS.NONE, weight: 65 }),
    Object.freeze({ symbol: SYMBOLS.BOMB, weight: 12 }),
    Object.freeze({ symbol: SYMBOLS.RADIATION, weight: 10 }),
    Object.freeze({ symbol: SYMBOLS.COMET, weight: 9 }),
    Object.freeze({ symbol: SYMBOLS.SKULL, weight: 4 }),
  ]);

  function createState() {
    return {
      phase: "idle", // idle | active | expired
      reels: null, // [{ number, symbol }] x3
      roundIndex: 0,
      roundEndsAt: 0,
      picks: [[], [], []], // gameIds je Runde
      slotBot: false, // SLOT BOT hält die Kutte als Pfand
      lastJackpot: false,
      spins: 0,
    };
  }

  function rollOverlay(random) {
    const total = OVERLAY_WEIGHTS.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = random() * total;
    for (const entry of OVERLAY_WEIGHTS) {
      roll -= entry.weight;
      if (roll < 0) {
        return entry.symbol;
      }
    }
    return SYMBOLS.NONE;
  }

  function rollReel(random) {
    const number = 1 + Math.floor(random() * MAX_GAMES);
    const symbol = rollOverlay(random);
    return { number, symbol };
  }

  // Wirksame Anzahl freigeschalteter Spiele einer Walze.
  function effectiveCount(reel) {
    if (!reel) {
      return 0;
    }
    switch (reel.symbol) {
      case SYMBOLS.BOMB:
        return 0;
      case SYMBOLS.RADIATION:
        return Math.floor(reel.number / 2);
      case SYMBOLS.COMET:
        return Math.min(MAX_GAMES, reel.number + 2);
      case SYMBOLS.SKULL:
        return MAX_GAMES;
      default:
        return Math.max(0, Math.min(MAX_GAMES, reel.number));
    }
  }

  // Rueckt roundIndex auf die naechste spielbare Runde vor (Nieten-Runden
  // mit 0 Spielen ueberspringen) und gibt die Zahl der uebersprungenen
  // Runden zurueck. Ab ROUNDS_PER_SPIN sind alle Runden Nieten.
  function skipUnplayableRounds(state) {
    let skipped = 0;
    while (
      state.roundIndex < ROUNDS_PER_SPIN &&
      (!state.reels || effectiveCount(state.reels[state.roundIndex]) === 0)
    ) {
      state.roundIndex += 1;
      skipped += 1;
    }
    return skipped;
  }

  // Erklaertext fuer die Ergebnis-Spalte: was das Symbol aus dem Roh-Wurf
  // macht. Ohne Symbol ist die Zahl bereits die wirksame Anzahl.
  function reelEffectText(reel) {
    if (!reel) {
      return "";
    }
    const count = effectiveCount(reel);
    switch (reel.symbol) {
      case SYMBOLS.BOMB:
        return `Bombe: aus ${reel.number} wird 0`;
      case SYMBOLS.RADIATION:
        return `Strahlung: ${reel.number} halbiert = ${count}`;
      case SYMBOLS.COMET:
        return `Komet: ${reel.number} + 2 = ${count}`;
      case SYMBOLS.SKULL:
        return "Totenkopf Jackpot: alle Runden 7";
      default:
        return "";
    }
  }

  function canSpin(state, balance) {
    if (!state || state.phase === "active") {
      return { ok: false, reason: "Es läuft noch ein Dreh — warte auf die drei Runden." };
    }
    if (state.slotBot) {
      return { ok: false, reason: "Der SLOT BOT hält die Kutte — manuelle Drehungen sind gesperrt." };
    }
    if (balance < SPIN_COST) {
      return { ok: false, reason: `Nicht genug Scribs: Ein Dreh kostet ${SPIN_COST}.` };
    }
    return { ok: true };
  }

  // Neuer Dreh. Die Scribs zahlt der Aufrufer (bettingStore.spend) VORher.
  function spin(state, now, random = Math.random) {
    const reels = [rollReel(random), rollReel(random), rollReel(random)];
    const jackpot = reels.some((reel) => reel.symbol === SYMBOLS.SKULL);
    if (jackpot) {
      // Jackpot: Totenkopf auf einer Walze setzt alle drei Runden auf 7.
      for (const reel of reels) {
        reel.number = MAX_GAMES;
        reel.symbol = SYMBOLS.SKULL;
      }
    }
    state.phase = "active";
    state.reels = reels;
    state.roundIndex = 0;
    state.roundEndsAt = now + ROUND_SECONDS;
    state.picks = [[], [], []];
    state.lastJackpot = jackpot;
    state.spins += 1;
    const skipped = skipUnplayableRounds(state);
    if (state.roundIndex >= ROUNDS_PER_SPIN) {
      // Alle drei Runden sind Nieten — nichts zu spielen, Dreh sofort vorbei.
      state.phase = "expired";
      state.roundEndsAt = now;
    }
    return { ok: true, reels, jackpot, skipped, expired: state.phase === "expired" };
  }

  // Runden-Fortschritt. Muss vor allen Lese-Zugriffen mit der aktuellen
  // Zeit aufgerufen werden. Gibt zurueck, ob eine Runde weitergeschaltet
  // wurde und ob der Dreh abgelaufen ist.
  function tick(state, now) {
    if (!state || state.phase !== "active") {
      return { advanced: false, expired: Boolean(state && state.phase === "expired") };
    }
    let advanced = false;
    let skipped = 0;
    while (state.phase === "active" && now >= state.roundEndsAt) {
      state.roundIndex += 1;
      advanced = true;
      skipped += skipUnplayableRounds(state);
      if (state.roundIndex >= ROUNDS_PER_SPIN) {
        state.phase = "expired";
        break;
      }
      state.roundEndsAt += ROUND_SECONDS;
    }
    return { advanced, expired: state.phase === "expired", roundIndex: state.roundIndex, skipped };
  }

  function roundCount(state) {
    if (!state || state.phase !== "active" || !state.reels) {
      return 0;
    }
    return effectiveCount(state.reels[state.roundIndex]);
  }

  function roundPicks(state) {
    if (!state || state.phase !== "active") {
      return [];
    }
    return state.picks[state.roundIndex] || [];
  }

  // Spiel in der aktuellen Runde auswaehlen/abwaehlen (max. roundCount).
  function togglePick(state, gameId, validGameIds) {
    if (!state || state.phase !== "active") {
      return { ok: false, reason: "Kein aktiver Dreh." };
    }
    if (state.slotBot) {
      return { ok: false, reason: "Der SLOT BOT hält die Kutte — die Auswahl macht er selbst." };
    }
    if (Array.isArray(validGameIds) && !validGameIds.includes(gameId)) {
      return { ok: false, reason: "Unbekanntes Spiel." };
    }
    const picks = state.picks[state.roundIndex];
    const index = picks.indexOf(gameId);
    if (index >= 0) {
      picks.splice(index, 1);
      return { ok: true, picked: false };
    }
    const count = roundCount(state);
    if (picks.length >= count) {
      return { ok: false, reason: `Diese Runde erlaubt nur ${count} Spiel${count === 1 ? "" : "e"}.` };
    }
    picks.push(gameId);
    return { ok: true, picked: true };
  }

  // Menge der in der aktuellen Runde freigeschalteten Spiele (Patch-IDs).
  function unlockedGameIds(state) {
    return new Set(roundPicks(state));
  }

  function setSlotBot(state, active) {
    if (!state) {
      return false;
    }
    state.slotBot = Boolean(active);
    return true;
  }

  // SLOT BOT: waehlt zufaellig bis zur Runden-Zahl Spiele (für autonome Runden).
  function autoPick(state, gameIds, random = Math.random) {
    if (!state || state.phase !== "active" || !Array.isArray(gameIds) || gameIds.length === 0) {
      return [];
    }
    const count = roundCount(state);
    const picks = state.picks[state.roundIndex];
    const pool = gameIds.filter((id) => !picks.includes(id));
    // Fisher-Yates auf einer Kopie
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const take = Math.max(0, count - picks.length);
    const chosen = shuffled.slice(0, take);
    picks.push(...chosen);
    return chosen;
  }

  // View-Snapshot mit allen Anzeige-Werten.
  function getSnapshot(state, now) {
    const safeNow = Number.isFinite(now) ? now : 0;
    const reels = (state.reels || []).map((reel) => ({
      number: reel.number,
      symbol: reel.symbol,
      symbolLabel: SYMBOL_LABELS[reel.symbol] || "",
      glyph: SYMBOL_GLYPHS[reel.symbol] || "",
      count: effectiveCount(reel),
      effect: reelEffectText(reel),
    }));
    const active = state.phase === "active";
    return {
      phase: state.phase,
      reels,
      jackpot: state.lastJackpot,
      roundIndex: state.roundIndex,
      roundsTotal: ROUNDS_PER_SPIN,
      roundEndsAt: state.roundEndsAt,
      secondsLeft: active ? Math.max(0, Math.ceil(state.roundEndsAt - safeNow)) : 0,
      roundSeconds: ROUND_SECONDS,
      count: roundCount(state),
      picks: roundPicks(state).slice(),
      allPicks: state.picks.map((picks) => picks.slice()),
      slotBot: state.slotBot,
      spins: state.spins,
      spinCost: SPIN_COST,
      canSpinManual: canSpin(state, Infinity).ok,
    };
  }

  return {
    createState,
    spin,
    tick,
    canSpin,
    effectiveCount,
    reelEffectText,
    roundCount,
    roundPicks,
    togglePick,
    unlockedGameIds,
    setSlotBot,
    autoPick,
    getSnapshot,
    SPIN_COST,
    ROUND_SECONDS,
    ROUNDS_PER_SPIN,
    MAX_GAMES,
    SYMBOLS,
    SYMBOL_LABELS,
    SYMBOL_GLYPHS,
    OVERLAY_WEIGHTS,
  };
});
