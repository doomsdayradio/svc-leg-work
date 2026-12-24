(function attachKillCoin(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.KillCoinGame = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createKillCoinModule() {
  "use strict";

  // Doomsday Kill Coin: Alle 30 Sekunden faellt ein Coin von oben durch ein
  // Nagelbrett (Galton-Brett). An geraden Naegeln entscheidet der Zufall
  // 50/50, ob der Coin links oder rechts abprallt; krumme Naegel lenken
  // 66/33 in ihre Bierichtung (spiegelsymmetrisch verteilt, damit die
  // Langzeitverteilung 50/50 bleibt). Unten stehen zwei Behaelter; landet
  // der Coin exakt in der Mitte, kippt die Messerspitze noch einmal 50/50.
  // Die Landeseite ist der Wettgegenstand.

  const COIN_INTERVAL = 30; // Sekunden zwischen zwei Coins
  const FALL_SECONDS = 6; // Falldauer von oben bis in den Behaelter (flotter)
  const ROWS = 11; // Nagelreihen (Reihe r hat r+1 Naegel) — ungerade: die exakte Mitte ist nicht
  // erreichbar, die Messerspitze (Wedge) kippt nur bei gerader Zeilenzahl
  // (decidePath mit explizitem rows-Argument). Die Brettbreite bleibt über
  // den Rand-Parameter in den Views konstant (1.2 statt 1.7).
  const HISTORY_LIMIT = 24; // sichtbare letzte Landungen
  const LANDED_LIMIT = 120; // gemerkte Landungen fuer die Stapel in den Behaeltern
  const STACK_SIZE = 10; // Coins pro Stapel-Saeule, dann beginnt eine neue

  // Stapel-Layout fuer liegende Coins: Pro Seite stapeln sich die Coins
  // flach in Saeulen zu je STACK_SIZE Stueck (level 0 = unterste Lage);
  // der elfte Coin einer Seite beginnt eine neue Saeule daneben.
  // Reine Funktion — von 3D-View und SVG-Fallback gemeinsam genutzt.
  // `landed` ist aelteste zuerst; die Views uebergeben typischerweise den
  // juengsten Ausschnitt pro Seite.
  function stackLayout(landed, stackSize = STACK_SIZE) {
    const size = Math.max(1, Math.floor(Number(stackSize) || STACK_SIZE));
    const counters = { left: 0, right: 0 };
    const slots = [];
    if (!Array.isArray(landed)) {
      return slots;
    }
    for (const coin of landed) {
      if (!coin || (coin.side !== "left" && coin.side !== "right")) {
        continue;
      }
      const index = counters[coin.side];
      counters[coin.side] = index + 1;
      slots.push({
        number: coin.number,
        side: coin.side,
        column: Math.floor(index / size),
        level: index % size,
      });
    }
    return slots;
  }

  function createKillCoinGame(random = Math.random) {
    return {
      random,
      startedAt: null,
      nextSpawnAt: null,
      coinNumber: 0,
      activeCoin: null,
      results: [], // neueste zuerst: { number, side, at }
      landed: [], // aelteste zuerst: { number, side, at } — bleibt liegen
      leftCount: 0,
      rightCount: 0,
      streakSide: null,
      streakCount: 0,
      nailStats: {
        nails: {}, // Key "reihe:index" -> { row, index, hits, left, right, match, mismatch }
        totals: { hits: 0, left: 0, right: 0, match: 0, mismatch: 0 },
      },
    };
  }

  // Krumme Naegel: feste Bretteigenschaften (deterministischer Hash, kein
  // Laufzeit-Zufall). Etwa CROOKED_RATIO aller Naegel sind krumm und lenken
  // den Coin mit CROOKED_BIAS Wahrscheinlichkeit in ihre Bierichtung.
  const CROOKED_BIAS = 0.66;
  const CROOKED_RATIO = 0.28;

  function nailHash(row, key) {
    let h = (Math.imul(row + 1, 73856093) ^ Math.imul(key + 1, 19349663) ^ 0x5eed1234) | 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  // Biegung eines Nagels: 0 = gerade, +1 = nach rechts, -1 = nach links.
  // Spiegel-symmetrisch zur Brettachse (der Nagel mit gespiegeltem Index
  // biegt entgegengesetzt), Mittelnaegel und die erste Reihe bleiben gerade —
  // so bleibt die Langzeitverteilung exakt 50/50.
  function nailBend(row, index) {
    if (row < 1 || !Number.isInteger(index) || index < 0 || index > row) {
      return 0;
    }
    const mirror = row - index;
    if (index === mirror) {
      return 0;
    }
    const key = Math.min(index, mirror);
    if (nailHash(row, key) >= CROOKED_RATIO) {
      return 0;
    }
    const bend = nailHash(row + 101, key) < 0.5 ? -1 : 1;
    return index < mirror ? bend : -bend;
  }

  // Pfad eines Coins: pro Reihe eine Entscheidung am getroffenen Nagel.
  // Gerade Naegel 50/50, krumme 66/33 in ihre Bierichtung. Die Schwellen
  // liegen symmetrisch um 0.5, damit extreme Zufallswerte (0.1/0.9) ihre
  // Richtung behalten. Die Endposition nach allen Reihen bestimmt die Seite;
  // bei exakter Mitte kippt die Messerspitze (Wedge) noch einmal 50/50.
  function decidePath(random, rows = ROWS) {
    const decisions = [];
    let rights = 0;
    for (let row = 0; row < rows; row += 1) {
      // Getroffener Nagel in dieser Reihe: Index = bisherige Rechts-Zahl.
      const bend = nailBend(row, rights);
      const threshold = bend > 0 ? 1 - CROOKED_BIAS : bend < 0 ? CROOKED_BIAS : 0.5;
      const right = random() >= threshold;
      decisions.push(right ? "R" : "L");
      if (right) {
        rights += 1;
      }
    }
    const balance = rights - rows / 2;
    let wedge = null;
    let side = null;
    if (balance > 0) {
      side = "right";
    } else if (balance < 0) {
      side = "left";
    } else {
      wedge = random() < 0.5 ? "L" : "R";
      side = wedge === "L" ? "left" : "right";
    }
    return { decisions, wedge, side };
  }

  // Wegpunkte in Brett-Einheiten: x in Nagel-Abstaenden (0 = Mitte),
  // y in Reihen (0 = erste Nagelreihe, waechst nach unten). Der Coin
  // startet ueber der ersten Reihe und endet am Boden des Behaelters.
  function pathWaypoints(path) {
    const rows = path.decisions.length;
    const points = [{ x: 0, y: -1.2 }];
    let rights = 0;
    for (let row = 0; row < rows; row += 1) {
      // Nagel, den der Coin in dieser Reihe trifft (vor der Entscheidung).
      points.push({ x: rights - row / 2, y: row });
      if (path.decisions[row] === "R") {
        rights += 1;
      }
    }
    const finalX = rights - rows / 2;
    points.push({ x: finalX, y: rows });
    const binX = finalX === 0 ? (path.side === "left" ? -1 : 1) : finalX;
    points.push({ x: binX, y: rows + 1.4 });
    return points;
  }

  // Physik-Modell: Der Coin faellt ballistisch. Pro Segment (Nagelkontakt zu
  // Nagelkontakt) gilt dy = vy0*t + 0.5*g*t^2 mit der Hochgeschwindigkeit
  // vy0 zu Segmentbeginn (negativ = nach oben). Lange Faelle werden schneller,
  // hohe Huepfer langsamer (der Coin steigt erst, wird langsamer, faellt dann).
  // Am Nagelkontakt haengt der Energieverlust vom Ablenkwinkel ab: frontale
  // Treffer (grosse Richtungsaenderung) kosten viel Energie und lassen den
  // Coin flach weiterdribbeln, streifende Treffer behalten Tempo und Hüpfer.
  // x laeuft linear (konstante Horizontalgeschwindigkeit zwischen Kontakten —
  // ohne Luftreibung ist das der reale Fall). Reine Funktionen — von 3D-View
  // und SVG-Fallback gemeinsam genutzt.
  const GRAVITY = 60; // Brett-Einheiten/s^2 (1 Einheit = 1 Nagelreihe)
  const RESTITUTION = 0.8; // Grunddaempfung pro Nagelkontakt
  const IMPACT_LOSS = 1.1; // zusaetzlicher Energieverlust mit dem Ablenkwinkel
  const HOP_SHARE_BASE = 0.75; // Hop-Anteil der Ausgangsgeschwindigkeit
  const HOP_SHARE_SLOPE = 1.2; // ...reduziert sich deutlich mit dem Ablenkwinkel
  const MAX_HOP_ROWS = 0.45; // sichtbare Obergrenze des Huepfers (in Reihen)

  // Ballistik-Tabelle fuer einen Pfad: pro Segment Dauer t sowie Anfangs- und
  // Endgeschwindigkeit. hopV ist die Hochgeschwindigkeit zu Segmentbeginn,
  // deflect der Ablenkwinkel am Kontakt am Segmentende (0 = streifend).
  function segmentPhysics(waypoints, gravity = GRAVITY) {
    const segments = [];
    let hopV = 0; // Start: freier Fall aus der Ruhe ueber der ersten Reihe
    for (let index = 0; index < waypoints.length - 1; index += 1) {
      const from = waypoints[index];
      const to = waypoints[index + 1];
      const dx = to.x - from.x;
      const dy = Math.max(0.0001, to.y - from.y);
      const vy0 = -hopV;
      // dy = vy0*t + 0.5*g*t^2 nach t aufgeloest (positive Wurzel).
      const t = (hopV + Math.sqrt(hopV * hopV + 2 * gravity * dy)) / gravity;
      const vy1 = vy0 + gravity * t;
      const vx = dx / t;
      const segment = { t, vy0, vy1, vx, dx, dy, hopV, deflect: 0 };
      // Kontakt am Segmentende: der Ablenkwinkel zwischen ein- und ausgehender
      // Richtung bestimmt Energieverlust und Hoehe des naechsten Huepfers.
      const next = waypoints[index + 2];
      if (next) {
        const ndx = next.x - to.x;
        const ndy = Math.max(0.0001, next.y - to.y);
        const inLen = Math.hypot(vx, vy1);
        const outLen = Math.hypot(ndx, ndy);
        const cosDeflect = inLen > 0 && outLen > 0
          ? Math.min(1, Math.max(-1, (vx * ndx + vy1 * ndy) / (inLen * outLen)))
          : 1;
        const deflect = Math.acos(cosDeflect);
        segment.deflect = deflect;
        const keep = Math.max(0.15, 1 - IMPACT_LOSS * (deflect / Math.PI));
        const vOut = inLen * Math.sqrt(keep) * RESTITUTION;
        const hopShare = Math.max(0.12, HOP_SHARE_BASE - HOP_SHARE_SLOPE * (deflect / Math.PI));
        hopV = Math.min(vOut * hopShare, Math.sqrt(2 * gravity * MAX_HOP_ROWS));
      }
      segments.push(segment);
    }
    const total = segments.reduce((sum, segment) => sum + segment.t, 0);
    return { segments, total };
  }

  // Physik-Tabellen werden pro Wegpunkt-Array gecacht und auf FALL_SECONDS
  // normiert (Zeitfaktor s: Zeiten *s, Geschwindigkeiten /s, Gravitation
  // /s^2) — landsAt und die Wett-Timer bleiben dadurch unveraendert stabil,
  // waehrend das relative Tempo-Gefüge (schnelle Faelle, langsame Kontakte)
  // erhalten bleibt.
  const physicsCache = new WeakMap();
  function physicsFor(waypoints) {
    let table = physicsCache.get(waypoints);
    if (!table) {
      const raw = segmentPhysics(waypoints);
      const scale = raw.total > 0 ? FALL_SECONDS / raw.total : 1;
      let start = 0;
      table = {
        total: FALL_SECONDS,
        gravity: GRAVITY / (scale * scale),
        segments: raw.segments.map((segment) => {
          const scaled = {
            t: segment.t * scale,
            vy0: segment.vy0 / scale,
            vx: segment.vx / scale,
            dx: segment.dx,
            start,
          };
          start += scaled.t;
          return scaled;
        }),
      };
      physicsCache.set(waypoints, table);
    }
    return table;
  }

  // Position auf dem Pfad bei progress 0..1 (linear in der Zeit). y folgt der
  // Ballistik inklusive Hüpfer-Bogen (hop bleibt 0 — der Bogen steckt in y),
  // speed meldet die aktuelle Geschwindigkeit fuer Views (z. B. Halo).
  // hopHeight bleibt als Parameter fuer Aufruf-Kompatibilitaet bestehen.
  function samplePath(waypoints, progress, hopHeight = 0.18) {
    const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
    if (!Array.isArray(waypoints) || waypoints.length < 2) {
      const only = Array.isArray(waypoints) && waypoints.length === 1 ? waypoints[0] : { x: 0, y: 0 };
      return { x: only.x, y: only.y, hop: 0, dirX: 0, speed: 0, segment: 0, u: 0, done: clamped >= 1 };
    }
    const table = physicsFor(waypoints);
    const time = clamped * table.total;
    let index = table.segments.length - 1;
    for (let candidate = 0; candidate < table.segments.length; candidate += 1) {
      const segment = table.segments[candidate];
      if (time < segment.start + segment.t) {
        index = candidate;
        break;
      }
    }
    const segment = table.segments[index];
    const localT = Math.min(segment.t, Math.max(0, time - segment.start));
    const u = segment.t > 0 ? localT / segment.t : 0;
    const from = waypoints[index];
    const to = waypoints[index + 1];
    const vy = segment.vy0 + table.gravity * localT;
    return {
      x: from.x + (to.x - from.x) * u,
      y: from.y + segment.vy0 * localT + 0.5 * table.gravity * localT * localT,
      hop: 0,
      dirX: segment.dx === 0 ? 0 : Math.sign(segment.dx),
      speed: Math.hypot(segment.vx, vy),
      segment: index,
      u,
      done: clamped >= 1,
    };
  }

  // Nagel-Statistik: Pro gelandetem Coin wird jeder Nagelkontakt erfasst —
  // welcher Nagel (Reihe/Index) wie oft getroffen wurde, wie oft er nach
  // links/rechts abgelenkt hat und ob die Ablenkrichtung mit der akhir
  // Landeseite uebereinstimmte ("Richtung = Ziel"). Der getroffene Nagel in
  // Reihe r ist der Index = Zahl der bisherigen Rechts-Entscheidungen
  // (identisch zu decidePath/pathWaypoints).
  function trackNailStats(state, coin) {
    const stats = state.nailStats;
    const landedRight = coin.side === "right";
    let rights = 0;
    for (let row = 0; row < coin.decisions.length; row += 1) {
      const index = rights;
      const dir = coin.decisions[row];
      const key = `${row}:${index}`;
      let entry = stats.nails[key];
      if (!entry) {
        entry = { row, index, hits: 0, left: 0, right: 0, match: 0, mismatch: 0 };
        stats.nails[key] = entry;
      }
      const deflectRight = dir === "R";
      entry.hits += 1;
      stats.totals.hits += 1;
      if (deflectRight) {
        entry.right += 1;
        stats.totals.right += 1;
      } else {
        entry.left += 1;
        stats.totals.left += 1;
      }
      if (deflectRight === landedRight) {
        entry.match += 1;
        stats.totals.match += 1;
      } else {
        entry.mismatch += 1;
        stats.totals.mismatch += 1;
      }
      if (deflectRight) {
        rights += 1;
      }
    }
  }

  function spawnCoin(state, spawnedAt) {
    const path = decidePath(state.random);
    state.coinNumber += 1;
    state.activeCoin = {
      number: state.coinNumber,
      spawnedAt,
      landsAt: spawnedAt + FALL_SECONDS,
      decisions: path.decisions,
      wedge: path.wedge,
      side: path.side,
      waypoints: pathWaypoints(path),
    };
    return { type: "spawn", at: spawnedAt, number: state.coinNumber, side: path.side };
  }

  function landCoin(state) {
    const coin = state.activeCoin;
    state.activeCoin = null;
    trackNailStats(state, coin);
    const result = { number: coin.number, side: coin.side, at: coin.landsAt };
    state.results.unshift(result);
    if (state.results.length > HISTORY_LIMIT) {
      state.results.length = HISTORY_LIMIT;
    }
    // Jeder gelandete Coin bleibt liegen und stapelt sich im Behaelter.
    state.landed.push({ number: coin.number, side: coin.side, at: coin.landsAt });
    if (state.landed.length > LANDED_LIMIT) {
      state.landed.splice(0, state.landed.length - LANDED_LIMIT);
    }
    if (coin.side === "left") {
      state.leftCount += 1;
    } else {
      state.rightCount += 1;
    }
    if (state.streakSide === coin.side) {
      state.streakCount += 1;
    } else {
      state.streakSide = coin.side;
      state.streakCount = 1;
    }
    return { type: "land", at: coin.landsAt, number: coin.number, side: coin.side };
  }

  // Sekunden-Tick: laesst faellige Coins landen und spawnt neue im
  // 30-Sekunden-Raster. Nach langer Abwesenheit werden verpasste Coins
  // uebersprungen (kein Burst), stattdessen startet einer sofort.
  function tick(state, timestamp) {
    if (!Number.isFinite(timestamp)) {
      return [];
    }
    const events = [];
    if (state.startedAt === null) {
      state.startedAt = timestamp;
      state.nextSpawnAt = timestamp;
    }
    if (state.activeCoin && timestamp >= state.activeCoin.landsAt) {
      events.push(landCoin(state));
    }
    if (timestamp >= state.nextSpawnAt) {
      let spawnedAt = state.nextSpawnAt;
      if (timestamp - spawnedAt >= COIN_INTERVAL) {
        spawnedAt = timestamp;
      }
      state.nextSpawnAt = spawnedAt + COIN_INTERVAL;
      events.push(spawnCoin(state, spawnedAt));
    }
    return events;
  }

  function getSnapshot(state, now) {
    const active = state.activeCoin;
    const total = state.leftCount + state.rightCount;
    const hasNow = Number.isFinite(now);
    return {
      coinNumber: state.coinNumber,
      phase: active ? "falling" : "idle",
      activeCoin: active
        ? {
            number: active.number,
            spawnedAt: active.spawnedAt,
            landsAt: active.landsAt,
            decisions: active.decisions.slice(),
            wedge: active.wedge,
            side: active.side,
            waypoints: active.waypoints,
            progress: hasNow
              ? Math.min(1, Math.max(0, (now - active.spawnedAt) / FALL_SECONDS))
              : 0,
          }
        : null,
      lastResult: state.results.length > 0 ? state.results[0] : null,
      results: state.results.slice(),
      landed: state.landed.map((coin) => ({ ...coin })),
      total,
      leftCount: state.leftCount,
      rightCount: state.rightCount,
      leftShare: total > 0 ? state.leftCount / total : null,
      streakSide: state.streakSide,
      streakCount: state.streakCount,
      nailStats: {
        totals: { ...state.nailStats.totals },
        matchShare: state.nailStats.totals.hits > 0
          ? state.nailStats.totals.match / state.nailStats.totals.hits
          : null,
        nails: Object.values(state.nailStats.nails)
          .map((entry) => ({ ...entry, bend: nailBend(entry.row, entry.index) }))
          .sort((a, b) => a.row - b.row || a.index - b.index),
      },
      nextCoinIn: hasNow && Number.isFinite(state.nextSpawnAt)
        ? Math.max(0, state.nextSpawnAt - now)
        : null,
    };
  }

  return {
    COIN_INTERVAL,
    FALL_SECONDS,
    GRAVITY,
    ROWS,
    CROOKED_BIAS,
    CROOKED_RATIO,
    nailBend,
    HISTORY_LIMIT,
    LANDED_LIMIT,
    STACK_SIZE,
    createKillCoinGame,
    decidePath,
    pathWaypoints,
    segmentPhysics,
    samplePath,
    stackLayout,
    tick,
    getSnapshot,
  };
});
