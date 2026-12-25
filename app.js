(() => {
  "use strict";

  const elements = {
    card: document.querySelector(".clock-card"),
    clockUnixTimestamp: document.querySelector("#clock-unix-timestamp"),
    clockPrimeCount: document.querySelector("#clock-prime-count"),
    hourHand: document.querySelector("#hour-hand"),
    minuteHand: document.querySelector("#minute-hand"),
    secondHand: document.querySelector("#second-hand"),
    hourMinuteArc: document.querySelector("#hour-minute-arc"),
    minuteSecondArc: document.querySelector("#minute-second-arc"),
    secondHourArc: document.querySelector("#second-hour-arc"),
    hourMinuteArcStart: document.querySelector("#hour-minute-arc-start"),
    hourMinuteArcEnd: document.querySelector("#hour-minute-arc-end"),
    minuteSecondArcStart: document.querySelector("#minute-second-arc-start"),
    minuteSecondArcEnd: document.querySelector("#minute-second-arc-end"),
    secondHourArcStart: document.querySelector("#second-hour-arc-start"),
    secondHourArcEnd: document.querySelector("#second-hour-arc-end"),
    hourMinuteArcValue: document.querySelector("#hour-minute-arc-value"),
    minuteSecondArcValue: document.querySelector("#minute-second-arc-value"),
    secondHourArcValue: document.querySelector("#second-hour-arc-value"),
    speedHour: document.querySelector("#speed-hour"),
    speedMinute: document.querySelector("#speed-minute"),
    speedSecond: document.querySelector("#speed-second"),
    relativeHourMinute: document.querySelector("#relative-hour-minute"),
    relativeMinuteSecond: document.querySelector("#relative-minute-second"),
    relativeSecondHour: document.querySelector("#relative-second-hour"),
    eventHourMinute: document.querySelector("#event-hour-minute"),
    eventMinuteSecond: document.querySelector("#event-minute-second"),
    eventSecondHour: document.querySelector("#event-second-hour"),
    sharedHourMinute: document.querySelector("#shared-hour-minute"),
    sharedMinuteSecond: document.querySelector("#shared-minute-second"),
    sharedSecondHour: document.querySelector("#shared-second-hour"),
    combinedTriangleLine: document.querySelector("#combined-triangle-line"),
    combinedPassageLine: document.querySelector("#combined-passage-line"),
    combinedPrimeLine: document.querySelector("#combined-prime-line"),
    combinedSecondGrid: document.querySelector("#combined-second-grid"),
    combinedTableBody: document.querySelector("#combined-table-body"),
    primeHistoryBody: document.querySelector("#prime-history-body"),
    primeHistoryEmpty: document.querySelector("#prime-history-empty"),
    primeHistoryScroll: document.querySelector("#prime-history-scroll"),
    primeGapArea: document.querySelector("#prime-gap-area"),
    primeGapLine: document.querySelector("#prime-gap-line"),
    primeGapAverageLine: document.querySelector("#prime-gap-average-line"),
    primeGapAverageLabel: document.querySelector("#prime-gap-average-label"),
    primeGapLatestPoint: document.querySelector("#prime-gap-latest-point"),
    primeGapMinPoint: document.querySelector("#prime-gap-min-point"),
    primeGapMaxPoint: document.querySelector("#prime-gap-max-point"),
    primeGapMinTooltip: document.querySelector("#prime-gap-min-tooltip"),
    primeGapMaxTooltip: document.querySelector("#prime-gap-max-tooltip"),
    primeGapLatestTooltip: document.querySelector("#prime-gap-latest-tooltip"),
    primeGapStart: document.querySelector("#prime-gap-start"),
    primeGapEnd: document.querySelector("#prime-gap-end"),
    primeGapLatest: document.querySelector("#prime-gap-latest"),
    primeGapMax: document.querySelector("#prime-gap-max"),
    primeGapChart: document.querySelector("#prime-gap-chart"),
    primeGapEmpty: document.querySelector("#prime-gap-empty"),
    primeGapAverage: document.querySelector("#prime-gap-average"),
    primeGapMinimum: document.querySelector("#prime-gap-minimum"),
    primeGapMaximum: document.querySelector("#prime-gap-maximum"),
    sessionDuration: document.querySelector("#session-duration"),
    primePerHour: document.querySelector("#prime-per-hour"),
    primePerMinute: document.querySelector("#prime-per-minute"),
    passageRateHour: document.querySelector("#passage-rate-hour"),
    passageRateMinute: document.querySelector("#passage-rate-minute"),
    passageRateSecond: document.querySelector("#passage-rate-second"),
    passageMost: document.querySelector("#passage-most"),
    passageLeast: document.querySelector("#passage-least"),
    passageNever: document.querySelector("#passage-never"),
    primeTimeline: document.querySelector("#prime-timeline"),
    astroTimeline: document.querySelector("#astro-timeline"),
    timelineAstroYear: document.querySelector("#timeline-astro-year"),
    astroReference: document.querySelector("#astro-reference"),
    astroQuarterLabel: document.querySelector("#astro-quarter-label"),
    astroQuarterCountdown: document.querySelector("#astro-quarter-countdown"),
    astroNewMoonCountdown: document.querySelector("#astro-new-moon-countdown"),
    astroFullMoonCountdown: document.querySelector("#astro-full-moon-countdown"),
    astroSunRiseCountdown: document.querySelector("#astro-sun-rise-countdown"),
    astroSunSetCountdown: document.querySelector("#astro-sun-set-countdown"),
    astroNoonCountdown: document.querySelector("#astro-noon-countdown"),
    astroDayLength: document.querySelector("#astro-day-length"),
    astroNextAspectLabel: document.querySelector("#astro-next-aspect-label"),
    astroNextAspectCountdown: document.querySelector("#astro-next-aspect-countdown"),
    trendSunAlt: document.querySelector("#trend-sun-alt"),
    trendSunAz: document.querySelector("#trend-sun-az"),
    trendMoonAlt: document.querySelector("#trend-moon-alt"),
    trendMoonAz: document.querySelector("#trend-moon-az"),
    astroPositionsBody: document.querySelector("#astro-positions-body"),
    astroAspectsBody: document.querySelector("#astro-aspects-body"),
    astroMoonBody: document.querySelector("#astro-moon-body"),
    astroRiseSetBody: document.querySelector("#astro-riseset-body"),
    astroEclipseBody: document.querySelector("#astro-eclipse-body"),
    astroTime: document.querySelector("#astro-time"),
    astroError: document.querySelector("#astro-error"),
    omenEventsContent: document.querySelector("#omen-events-content"),
    omenEventsWheel: document.querySelector("#omen-events-wheel-layer"),
    omenPositionsContent: document.querySelector("#omen-positions-content"),
    omenPositionsWheel: document.querySelector("#omen-positions-wheel-layer"),
    omenAspectsContent: document.querySelector("#omen-aspects-content"),
    omenAspectsWheel: document.querySelector("#omen-aspects-wheel-layer"),
    omenMoonContent: document.querySelector("#omen-moon-content"),
    omenMoonWheel: document.querySelector("#omen-moon-wheel-layer"),
    omenRiseSetContent: document.querySelector("#omen-riseset-content"),
    omenRiseSetWheel: document.querySelector("#omen-riseset-wheel-layer"),
    omenEclipseContent: document.querySelector("#omen-eclipse-content"),
    omenEclipseWheel: document.querySelector("#omen-eclipse-wheel-layer"),
    bettingMessage: document.querySelector("#betting-message"),
  };
  const angleFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const speedFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
  const astroFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const distanceFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  const eventFormatter = new Intl.DateTimeFormat("de-DE", {
    timeZone: window.AstroData.LOCATION.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
  const BODY_NAMES = Object.freeze({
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
  const QUARTER_NAMES = Object.freeze(["Neumond", "Erstes Viertel", "Vollmond", "Letztes Viertel"]);
  const ECLIPSE_NAMES = Object.freeze({
    penumbral: "Penumbral",
    partial: "Partiell",
    annular: "Ringförmig",
    total: "Total",
  });

  let displayedTimestamp = null;
  let displayedPrime = false;
  let lastPrimeTimestamp = null;
  let primeCount = 0;
  const primeHistory = [];
  const primeGapSeries = [];
  const primeGapTotals = { count: 0, sum: 0, minimum: null, maximum: null };
  const PRIME_HISTORY_LIMIT = 500;
  const PRIME_GAP_CHART = Object.freeze({ left: 72, right: 620, top: 16, bottom: 152 });
  const combinedSamples = [];
  const combinedTableViews = new Map();
  const passageEvents = [];
  const primeTimelineCountdowns = [];
  const astroTimelineCountdowns = [];
  const astroStaticCountdowns = [];
  const riseSetCountdowns = [];
  const symbolicCountdowns = [];
  const countdownCollections = [
    primeTimelineCountdowns,
    astroTimelineCountdowns,
    astroStaticCountdowns,
    riseSetCountdowns,
    symbolicCountdowns,
  ];
  const sessionStartedAt = Date.now();
  const passageCounts = window.ClockMath.createPassageCounts();
  const battleGame = window.BattleGame.createGame({ seed: Date.now() >>> 0 });
  const battleView = window.BattleView.createBattleView({
    document,
    BattleGame: window.BattleGame,
    formatDecimal: window.Analysis.formatDecimal,
    formatSession: window.Analysis.formatSession,
  });
  const cruiserState = window.CruiserGame.createState();

  // Persistenz: Der Chaos Cruiser ueberlebt Reloads (Zustand in localStorage).
  const CRUISER_STORAGE_KEY = "primetime.cruiser.v1";
  function loadCruiserState() {
    const storage = getBrowserStorage();
    if (!storage) {
      return;
    }
    try {
      const raw = storage.getItem(CRUISER_STORAGE_KEY);
      if (raw) {
        window.CruiserGame.restoreState(cruiserState, JSON.parse(raw));
      }
    } catch (error) {
      // Kaputter Speicherstand: frisch starten.
    }
  }
  function saveCruiserState() {
    const storage = getBrowserStorage();
    if (!storage) {
      return;
    }
    try {
      storage.setItem(CRUISER_STORAGE_KEY, JSON.stringify(window.CruiserGame.serializeState(cruiserState)));
    } catch (error) {
      // Speicher voll oder blockiert: Spiel laeuft im Arbeitsspeicher weiter.
    }
  }
  loadCruiserState();
  window.addEventListener?.("beforeunload", saveCruiserState);

  const cruiserView = window.CruiserView.createCruiserView({
    document,
    // Flotten-Preview: das gewaehlte Auto als rotierendes 3D-Modell (cruiser-3d.js).
    onFleetPreview: (carId, container) => {
      if (!cruiser3D || !cruiser3D.enabled) {
        return;
      }
      if (carId && container && typeof cruiser3D.showFleetCar === "function") {
        cruiser3D.showFleetCar(carId, container);
      } else if (typeof cruiser3D.hideFleetPreview === "function") {
        cruiser3D.hideFleetPreview();
      }
    },
  });

  // 3D-Wasteland (three.js): eigene Frame-Loop, zieht den Snapshot selbst.
  const cruiser3D = window.Cruiser3D
    ? window.Cruiser3D.createCruiser3D({
        container: document.querySelector("#cruiser-stage"),
        getSnapshot: () => window.CruiserGame.getSnapshot(cruiserState),
      })
    : null;

  const ratAimGame = window.RatAim.createSimulation();
  const raceGame = window.RaceGame.createSimulation({ seed: Date.now() >>> 0, autoStrategies: true });
  const shakespeareGame = window.ShakespeareGame.createShakespeareGame();
  const shakespeareView = window.ShakespeareView.createShakespeareView({ document });
  shakespeareView.render(window.ShakespeareGame.getSnapshot(shakespeareGame, Math.floor(Date.now() / 1000)));
  // Gesamtwerk-Puzzle: die Affen schreiben Shakespeares Werk Wort fuer Wort
  // nach. Erkannte Woerter fuellen das naechste offene Puzzle-Teil.
  const shakespeareCorpus = window.ShakespeareCorpusData && window.ShakespeareCorpus
    ? window.ShakespeareCorpus.createCorpus(window.ShakespeareCorpusData)
    : null;
  const shakespeareProgress = shakespeareCorpus
    ? window.ShakespeareCorpus.createProgress(shakespeareCorpus)
    : null;
  const shakespeareCorpusView = shakespeareCorpus && window.ShakespeareCorpusView
    ? window.ShakespeareCorpusView.createCorpusView({
        document,
        Corpus: window.ShakespeareCorpus,
        corpus: shakespeareCorpus,
      })
    : null;
  if (shakespeareCorpusView && shakespeareProgress) {
    shakespeareCorpusView.render(shakespeareProgress);
  }
  // Kill Coin: Nagelbrett mit 3D-Ansicht (three.js), SVG-Fallback ohne WebGL.
  const killCoinGame = window.KillCoinGame.createKillCoinGame();
  const killCoin3D = window.KillCoin3D
    ? window.KillCoin3D.createBoard({
        container: document.querySelector("#killcoin-stage"),
        KillCoinGame: window.KillCoinGame,
      })
    : null;
  if (killCoin3D && killCoin3D.enabled) {
    window.__killCoin3D = killCoin3D; // Debug-Zugriff fuer Verifikation
  }
  const killCoinView = window.KillCoinView.createKillCoinView({
    document,
    board: killCoin3D,
    KillCoinGame: window.KillCoinGame,
  });
  killCoinView.render(window.KillCoinGame.getSnapshot(killCoinGame, Date.now() / 1000));
  let race3D = null;
  const raceView = window.RaceView.createRaceView({
    document,
    RaceGame: window.RaceGame,
    onPreviewShow: (pig, setup, container) => {
      if (race3D && race3D.mountPreview) {
        race3D.mountPreview(container, pig, setup);
      }
    },
    onPreviewUpdate: (pig, setup) => {
      if (race3D && race3D.updatePreview) {
        race3D.updatePreview(pig, setup);
      }
    },
    onPreviewHide: () => {
      if (race3D && race3D.unmountPreview) {
        race3D.unmountPreview();
      }
    },
  });
  let lastRacePhase = null;

  // 3D-Oedlandarena (three.js): die Canvas fuellt den Szenen-Container.
  race3D = window.Race3D
    ? window.Race3D.createStadium({
        container: document.querySelector("#race-scene-panel"),
      })
    : null;
  if (race3D && race3D.enabled) {
    window.__race3D = race3D; // Debug-Zugriff fuer Verifikation
  }

  let lastRacePhaseSeen = null;

  const ratAimView = window.RatAimView.createRatAimView({
    document,
    RatAim: window.RatAim,
    onControls: (patch) => {
      window.RatAim.setControls(ratAimGame, patch);
      renderRatAimView();
    },
    onClearShots: () => {
      window.RatAim.clearShots(ratAimGame);
      renderRatAimView();
    },
    onResetTrigger: () => {
      window.RatAim.resetTrigger(ratAimGame);
      renderRatAimView();
    },
  });
  // 3D-Schussebene (three.js): transparente Canvas ueber der Rat-Aim-Szene.
  const ratAim3D = window.RatAim3D
    ? window.RatAim3D.createOverlay({
        container: document.querySelector(".rat-scene-panel"),
        svg: document.querySelector("#rat-aim-scene"),
        RatAim: window.RatAim,
      })
    : null;
  if (ratAim3D && ratAim3D.enabled) {
    window.__ratAim3D = ratAim3D; // Debug-Zugriff fuer Verifikation
  }
  const astroObserver = window.AstroData.createObserver();
  const astroStore = window.AstroStore.createAstroStore(getBrowserStorage());
  const bettingStore = window.BettingGame.createStore(getBrowserStorage());
  const patchesStore = window.Patches.createStore(getBrowserStorage());
  // Sieben-Zyklus: Zahlen 1-7 der Spiele, Planeten-Woche, Zyklus-Fortschritt.
  const cycleStore = window.CycleGame ? window.CycleGame.createStore(getBrowserStorage()) : null;
  // Slot-Zustand früh deklarieren (wird u.a. von __primeDebug referenziert).
  const slotState = window.SlotMachine.createState();
  // Aktionsprotokoll des SLOT BOT (rechte Spalte der SLOT-BOT-Seite):
  // Kutte, Dreh, Auswahl, Wetten und Abrechnungen landen hier als Liste.
  // kind steuert die Farbcodierung im Log (spin, pick, bet, win, loss, ...).
  const botActionLog = [];
  let lastSeenBotHistoryId = null;
  function logBotAction(text, kind = "info") {
    const stamp = new Date();
    const time = [stamp.getHours(), stamp.getMinutes(), stamp.getSeconds()]
      .map((part) => String(part).padStart(2, "0"))
      .join(":");
    botActionLog.unshift({ time, text, kind });
    if (botActionLog.length > 100) {
      botActionLog.length = 100;
    }
  }
  // Debug-Hook fuer Konsole und Tests.
  window.__primeDebug = {
    bettingStore,
    slotState,
    botActionLog,
    patchesStore,
    cycleStore,
    raceGame,
    ratAimGame,
    shakespeareGame,
    shakespeareCorpus,
    shakespeareProgress,
    killCoinGame,
    cruiserState,
    cruiser3D,
    botStats,
    botOutcome,
    slotPatchBets,
    saveCruiser: saveCruiserState,
    loadCruiser: loadCruiserState,
  };
  const bettingView = window.BettingView.createBettingView({
    document,
    BettingGame: window.BettingGame,
    Patches: window.Patches,
    onSaveStrategy: (payload) => {
      const now = Math.floor(Date.now() / 1000);
      const result = bettingStore.saveStrategy(payload);
      if (!result.ok) {
        showBettingMessage(result.error);
      } else {
        showBettingMessage(`Strategie „${result.strategy.name}“ gespeichert. Aktiv: „${window.BettingGame.getActiveStrategy(bettingStore.getState().bot).name}“.`);
      }
      renderBetting(now, true);
    },
    onDeleteStrategy: (strategyId) => {
      const now = Math.floor(Date.now() / 1000);
      const result = bettingStore.deleteStrategy(strategyId);
      showBettingMessage(result.ok ? "Strategie gelöscht." : result.error);
      renderBetting(now, true);
    },
    onSetActiveStrategy: (strategyId) => {
      const now = Math.floor(Date.now() / 1000);
      if (!bettingStore.setActiveStrategy(strategyId)) {
        showBettingMessage("Unbekannte Strategie.");
      } else {
        const strategy = window.BettingGame.getActiveStrategy(bettingStore.getState().bot);
        showBettingMessage(`Aktive Strategie: „${strategy.name}“. ${window.BettingGame.BOT_NAME} zockt ab jetzt nach ihrem Muster.`);
      }
      renderBetting(now, true);
    },
  });
  const patchLockPanels = new Map();
  const patchBaseClasses = new Map();
  let lastBettingRenderVersion = -1;
  let lastBettingRenderSecond = -1;
  let lastBettingRatShots = null;
  let bettingCarNames = null;
  const bettingPigNames = Object.fromEntries(window.RaceGame.PIGS.map((pig) => [pig.id, pig.name]));
  let previousClockSample = null;
  let previousAstroSample = null;
  let lastDynamicsTimestamp = null;
  let lastBattleFrameAt = null;
  let lastBattleRenderAt = null;
  let lastReinforcementTimestamp = null;
  let latestAstroSnapshot = null;
  let latestSymbolicModel = null;
  let latestExtendedModels = null;
  let lastAstroSvgView = "events";
  let extendedStatus = { kind: "info", text: "Stationen, Haustransite und Kalender über „Engine-Suchen aktualisieren“ starten." };
  let extendedRefreshRunning = false;
  let extendedRefreshAgain = false;
  let extendedRefreshSequence = 0;
  let extendedSettingsRenderPending = false;
  const extendedHeavyCache = {
    key: null,
    generatedAt: null,
    houseModel: null,
    retroModel: null,
    aspectEvents: [],
    ingressEvents: [],
  };
  const astroExtendedView = window.AstroExtendedView.createAstroExtendedView({
    document,
    onHouseSystemChange: (system) => mutateExtendedStore(() => astroStore.setHouseSystem(system)),
    onSettingsChange: changeExtendedSettings,
    onRefreshExtended: refreshExtendedSearches,
  });

  // 3D-Planetenbahnen (three.js) und Konstellations-Deutung aus dem
  // Vorhersagen-Generator. Ohne die Module bleibt der Bahnen-Tab leer.
  const astroOrbits3D = window.AstroOrbits3D
    ? window.AstroOrbits3D.createOrbits({
        container: document.querySelector("#astro-orbits-stage"),
      })
    : null;
  if (astroOrbits3D && astroOrbits3D.enabled) {
    window.__astroOrbits3D = astroOrbits3D; // Debug-Zugriff fuer Verifikation
  }
  const astroFortuneView = window.AstroFortune
    ? window.AstroFortune.createFortuneView({ document })
    : null;
  let astroFortuneCatalog = null;

  function renderAstroOrbits(model) {
    if (astroOrbits3D) {
      astroOrbits3D.render(model);
    }
    if (astroFortuneView && window.AstroFortune) {
      if (!astroFortuneCatalog) {
        astroFortuneCatalog = window.AstroFortune.buildFortuneCatalog();
      }
      astroFortuneView.render(window.AstroFortune.buildDeutung(model, { catalog: astroFortuneCatalog }));
    }
  }

  function renderTimestamp(timestamp) {
    displayedPrime = window.PrimeTimestamp.isPrime(timestamp);
    elements.clockUnixTimestamp.value = String(timestamp);
    elements.card.dataset.prime = String(displayedPrime);
  }

  function updateBattlePrimeTimer(timestamp) {
    battleGame.setPrimeTimer(window.PrimeTimestamp.getNextPrime(timestamp), timestamp);
  }

  function formatSpeed(value) {
    return `${speedFormatter.format(value)}°/s`;
  }

  function formatGap(value) {
    return Number.isFinite(value) ? `${window.Analysis.formatDecimal(value)} s` : "–";
  }

  function isValidDate(date) {
    return date && typeof date.getTime === "function" && Number.isFinite(date.getTime());
  }

  function registerCountdown(output, date, scale, collection, pastValue = null) {
    if (!isValidDate(date)) {
      output.value = "–";
      return;
    }

    collection.push({ output, date, scale, pastValue });
  }

  function createCountdownOutput(date, scale, collection, pastValue = null) {
    const output = document.createElement("output");
    output.className = "timeline-countdown";
    registerCountdown(output, date, scale, collection, pastValue);
    return output;
  }

  function renderCountdowns() {
    const realNow = new Date();
    const needsAstroNow = countdownCollections.some((collection) => (
      collection.some((view) => view.scale === "astro")
    ));
    let astroNow = null;
    let astroAvailable = true;

    if (needsAstroNow) {
      try {
        astroNow = window.AstroData.getAstroDate(realNow);
      } catch {
        astroAvailable = false;
      }
    }

    for (const collection of countdownCollections) {
      for (const view of collection) {
        if (view.scale === "astro" && !astroAvailable) {
          continue;
        }

        const now = view.scale === "real" ? realNow : astroNow;
        const seconds = (view.date - now) / 1000;
        view.output.value = seconds <= 0 && view.pastValue !== null
          ? view.pastValue
          : window.Analysis.formatCountdown(seconds);
      }
    }
  }

  function addTimelineItem(container, label, date, scale, collection) {
    const item = document.createElement("div");
    item.className = "timeline-item";
    const labelSpan = document.createElement("span");
    labelSpan.className = "timeline-label";
    labelSpan.textContent = label;
    labelSpan.title = date.toISOString();
    const time = document.createElement("span");
    time.className = "timeline-time";
    time.textContent = scale === "real"
      ? date.toLocaleTimeString("de-DE", { hour12: false })
      : date.toISOString().slice(0, 16).replace("T", " ");

    item.append(labelSpan, time, createCountdownOutput(date, scale, collection));
    container.append(item);
  }

  function renderPrimeTimeline(timestamp) {
    primeTimelineCountdowns.length = 0;
    elements.primeTimeline.replaceChildren();
    let candidate = timestamp;

    for (let index = 0; index < 3; index += 1) {
      candidate = window.PrimeTimestamp.getNextPrime(candidate);
      addTimelineItem(
        elements.primeTimeline,
        `Prime ${candidate}`,
        new Date(candidate * 1000),
        "real",
        primeTimelineCountdowns,
      );
    }
  }

  function renderSessionStats(timestamp) {
    const elapsedSeconds = Math.max(0, timestamp * 1000 - sessionStartedAt) / 1000;
    const rollingCount = window.Analysis.getRollingCount(primeHistory, timestamp, 60);
    const gaps = primeGapTotals.count === 0
      ? { average: null, minimum: null, maximum: null }
      : {
        average: primeGapTotals.sum / primeGapTotals.count,
        minimum: primeGapTotals.minimum,
        maximum: primeGapTotals.maximum,
      };

    elements.sessionDuration.value = window.Analysis.formatSession(elapsedSeconds);
    elements.primePerHour.value = window.Analysis.formatDecimal(
      window.Analysis.getRate(primeCount, elapsedSeconds, 3600),
    );
    elements.primePerMinute.value = String(rollingCount);
    elements.primeGapAverage.value = formatGap(gaps.average);
    elements.primeGapMinimum.value = formatGap(gaps.minimum);
    elements.primeGapMaximum.value = formatGap(gaps.maximum);
  }

  function renderSpeedConstants() {
    const speeds = window.ClockMath.ANGULAR_SPEEDS;
    elements.speedHour.value = formatSpeed(speeds.hour);
    elements.speedMinute.value = formatSpeed(speeds.minute);
    elements.speedSecond.value = formatSpeed(speeds.second);
    elements.relativeHourMinute.value = formatSpeed(Math.abs(speeds.hour - speeds.minute));
    elements.relativeMinuteSecond.value = formatSpeed(Math.abs(speeds.minute - speeds.second));
    elements.relativeSecondHour.value = formatSpeed(Math.abs(speeds.second - speeds.hour));
  }

  function setupTabSwitcher(tabSelector, viewSelector, targetKey, viewKey, initialView, onSelect = null) {
    const tabs = [...document.querySelectorAll(tabSelector)];
    const views = [...document.querySelectorAll(viewSelector)];
    const select = (name) => {
      for (const tab of tabs) {
        tab.setAttribute("aria-pressed", String(tab.dataset[targetKey] === name));
      }
      for (const view of views) {
        const active = view.dataset[viewKey] === name;
        view.dataset.active = String(active);
        view.setAttribute("aria-hidden", String(!active));
        if (viewKey === "astroView" && active && view.querySelector?.("svg")) {
          lastAstroSvgView = name;
        }
      }
      const stage = views.find((view) => view.dataset[viewKey] === name)?.parentElement;
      if (stage?.classList.contains("visualization-stage")) {
        stage.dataset.activeView = name;
        stage.scrollTop = 0;
      }
      if (typeof onSelect === "function") {
        onSelect(name);
      }
    };

    for (const tab of tabs) {
      tab.addEventListener("click", () => select(tab.dataset[targetKey]));
    }
    select(initialView);
  }

  // Untermenues fuer zusammengelegte Astro-Gruppen: Pro Gruppe mit mehreren
  // Views eine kompakte Pill-Leiste, die genau eine Sektion sichtbar schaltet.
  // So bleiben alle Inhalte erhalten, ohne lange Scrollstrecken. Die Pills
  // toggeln nur das hidden-Attribut; der Tab-Switcher steuert unabhaengig
  // data-active und meldet Wechsel ueber applyAstroSubTabs. Im Test-Harness
  // ohne before()-Support bleibt alles no-op.
  const astroSubTabGroups = [];

  function applyAstroSubTabs() {
    for (const group of astroSubTabGroups) {
      const active = group.views.some((view) => view.dataset.active === "true");
      group.nav.hidden = !active;
    }
  }

  function setupAstroSubTabs() {
    const groups = new Map();
    for (const view of document.querySelectorAll("[data-astro-view]")) {
      const name = view.dataset.astroView;
      if (!groups.has(name)) {
        groups.set(name, []);
      }
      groups.get(name).push(view);
    }
    for (const [name, views] of groups) {
      if (views.length < 2 || typeof views[0].before !== "function") {
        continue;
      }
      const nav = document.createElement("div");
      nav.className = "astro-subtabs";
      nav.setAttribute("role", "group");
      nav.setAttribute("aria-label", "Unteransicht wählen");
      const select = (activeIndex) => {
        views.forEach((view, index) => {
          view.hidden = index !== activeIndex;
          pills[index].setAttribute("aria-pressed", String(index === activeIndex));
        });
      };
      const pills = views.map((view, index) => {
        const pill = document.createElement("button");
        pill.setAttribute("type", "button");
        pill.className = "astro-subtab";
        pill.textContent = view.dataset.subLabel || view.getAttribute("aria-label") || `Ansicht ${index + 1}`;
        pill.addEventListener("click", () => select(index));
        nav.append(pill);
        return pill;
      });
      views[0].before(nav);
      astroSubTabGroups.push({ name, views, nav, select });
      select(0);
    }
    applyAstroSubTabs();
  }

  // Patch-Balken im Wettbuero: ein Chip pro Kuttenpatch. Hover/Fokus zeigt
  // ein Tooltip mit Patch-Bild und Wirkung, Klick aktiviert/deaktiviert
  // (besessene Patches) bzw. verweist auf den Kutten-Shop (fehlende).
  const patchTooltip = {
    root: document.querySelector("#patch-tooltip"),
    image: document.querySelector("#patch-tooltip-image"),
    name: document.querySelector("#patch-tooltip-name"),
    desc: document.querySelector("#patch-tooltip-desc"),
    effect: document.querySelector("#patch-tooltip-effect"),
    market: document.querySelector("#patch-tooltip-market"),
    state: document.querySelector("#patch-tooltip-state"),
    hint: document.querySelector("#patch-tooltip-hint"),
  };
  let patchTooltipPatchId = null;
  let patchTooltipAnchor = null;

  function patchImageSrc(patch) {
    // Cache-Version wie bei den statischen Assets uebernehmen.
    const script = document.querySelector('script[src^="patches.js"]');
    const src = script && typeof script.getAttribute === "function" ? script.getAttribute("src") : "";
    const match = src ? src.match(/\?v=([\w-]+)/) : null;
    return `${patch.image}${match ? `?v=${match[1]}` : ""}`;
  }

  // Tooltip-Texte kommen aus texts.json (leicht uebersetzbar). Bis die Datei
  // geladen ist (oder wenn fetch fehlt) gelten die eingebauten Fallback-Texte.
  let gameTexts = null;

  function loadGameTexts() {
    if (typeof fetch !== "function") {
      return;
    }
    fetch("texts.json", { cache: "no-store" })
      .then((response) => (response && response.ok ? response.json() : null))
      .then((data) => {
        if (data && typeof data === "object" && data.games) {
          gameTexts = data;
        }
      })
      .catch(() => {});
  }

  function gameText(patchId, field, fallback) {
    const games = gameTexts && gameTexts.games;
    const entry = games && typeof games[patchId] === "object" ? games[patchId] : null;
    const value = entry && typeof entry[field] === "string" ? entry[field] : "";
    return value || fallback;
  }

  function tooltipText(key, fallback) {
    const labels = gameTexts && gameTexts.patchTooltip;
    const value = labels && typeof labels[key] === "string" ? labels[key] : "";
    return value || fallback;
  }

  function showPatchTooltip(chip, patch) {
    if (!patchTooltip.root) {
      return;
    }
    patchTooltipPatchId = patch.id;
    patchTooltipAnchor = chip;
    const src = patchImageSrc(patch);
    if (patchTooltip.image) {
      patchTooltip.image.src = src;
      patchTooltip.image.alt = patch.imageAlt || patch.name;
    }
    // Holo- und Glanz-Overlays auf die Alpha-Silhouette des Patches maskieren.
    setStyleVar(patchTooltip.root, "--patch-mask", `url("${src}")`);
    if (patchTooltip.name) {
      patchTooltip.name.textContent = gameText(patch.id, "name", patch.name);
    }
    if (patchTooltip.desc) {
      const description = gameText(patch.id, "description", "");
      patchTooltip.desc.textContent = description;
      patchTooltip.desc.hidden = !description;
    }
    if (patchTooltip.effect) {
      patchTooltip.effect.textContent = `${tooltipText("unlocksLabel", "Spiel")}: ${patch.gameLabel}`;
    }
    if (patchTooltip.market) {
      const titles = window.BettingGame.MARKETS
        .filter((candidate) => candidate.patch === patch.id)
        .map((candidate) => candidate.title);
      patchTooltip.market.textContent = titles.length > 0
        ? `${tooltipText("marketLabel", "Markt")}: ${titles.join(" · ")}`
        : tooltipText("noMarketLabel", "Kein Markt");
    }
    if (patchTooltip.state) {
      const picked = window.SlotMachine.unlockedGameIds(slotState).has(patch.id);
      patchTooltip.state.textContent = picked
        ? tooltipText("statePicked", "Im Dreh aktiv")
        : tooltipText("stateAvailable", "An der Slot Machine freischaltbar");
      patchTooltip.state.dataset.state = picked ? "picked" : "available";
    }
    if (patchTooltip.hint) {
      patchTooltip.hint.textContent = tooltipText("hintPick", "Klick: im Dreh aus-/abwählen");
    }
    patchTooltip.root.hidden = false;
    if (typeof chip.getBoundingClientRect === "function" && patchTooltip.root.style) {
      const rect = chip.getBoundingClientRect();
      const root = patchTooltip.root;
      // Groesseres Tooltip im Viewport halten: horizontal klemmen, bei
      // Platzmangel ueber dem Chip statt darunter anzeigen.
      const tipWidth = root.offsetWidth || 560;
      const tipHeight = root.offsetHeight || 430;
      const viewWidth = (typeof window !== "undefined" && window.innerWidth) || 1440;
      const viewHeight = (typeof window !== "undefined" && window.innerHeight) || 900;
      const left = Math.max(8, Math.min(rect.left, viewWidth - tipWidth - 8));
      let top = rect.bottom + 8;
      if (top + tipHeight > viewHeight - 8) {
        top = Math.max(8, rect.top - tipHeight - 8);
      }
      root.style.position = "fixed";
      root.style.left = `${Math.round(left)}px`;
      root.style.top = `${Math.round(top)}px`;
    }
  }

  function hidePatchTooltip() {
    patchTooltipPatchId = null;
    patchTooltipAnchor = null;
    if (patchTooltip.root) {
      patchTooltip.root.hidden = true;
    }
  }

  if (window.__primeDebug) {
    window.__primeDebug.showPatchTooltip = showPatchTooltip;
    window.__primeDebug.hidePatchTooltip = hidePatchTooltip;
  }

  // 3D-Tilt und Holo-Position des Patch-Tooltips folgen der Maus ueber der Kachel.
  function setStyleVar(element, name, value) {
    if (!element || !element.style) {
      return;
    }
    if (typeof element.style.setProperty === "function") {
      element.style.setProperty(name, value);
    } else {
      element.style[name] = value;
    }
  }

  function tiltPatchTooltip(chip, event) {
    const root = patchTooltip.root;
    if (!root || root.hidden || typeof chip.getBoundingClientRect !== "function") {
      return;
    }
    const rect = chip.getBoundingClientRect();
    const width = rect.width || 1;
    const height = rect.height || 1;
    const clientX = event && Number.isFinite(event.clientX) ? event.clientX : rect.left + width / 2;
    const clientY = event && Number.isFinite(event.clientY) ? event.clientY : rect.top + height / 2;
    const px = Math.max(-1, Math.min(1, ((clientX - rect.left) / width) * 2 - 1));
    const py = Math.max(-1, Math.min(1, ((clientY - rect.top) / height) * 2 - 1));
    setStyleVar(root, "--tilt-y", `${(px * 18).toFixed(1)}deg`);
    setStyleVar(root, "--tilt-x", `${(-py * 12).toFixed(1)}deg`);
    setStyleVar(root, "--holo-x", `${Math.round((px + 1) * 50)}%`);
    setStyleVar(root, "--holo-y", `${Math.round((py + 1) * 50)}%`);
  }

  function resetPatchTilt() {
    const root = patchTooltip.root;
    if (!root) {
      return;
    }
    for (const name of ["--tilt-x", "--tilt-y", "--holo-x", "--holo-y"]) {
      setStyleVar(root, name, "");
    }
  }

  function setupPatchBar() {
    // Tooltip auf den Spiel-Kacheln (delegiert, da die Slot-View sie aufbaut).
    // Der Klick auf eine Kachel laeuft ueber die Slot-View (onTogglePick).
    const games = document.querySelector("#slot-games");
    if (!games || typeof games.addEventListener !== "function") {
      return;
    }
    const tileFrom = (event) => {
      const target = event && event.target;
      return target && typeof target.closest === "function" ? target.closest("[data-slot-game]") : null;
    };
    const patchForTile = (tile) => window.Patches.findPatch(tile.dataset.slotGame);
    games.addEventListener("mouseover", (event) => {
      const tile = tileFrom(event);
      const patch = tile && patchForTile(tile);
      if (patch) {
        showPatchTooltip(tile, patch);
      }
    });
    games.addEventListener("mousemove", (event) => {
      const tile = tileFrom(event);
      if (tile) {
        tiltPatchTooltip(tile, event);
      }
    });
    games.addEventListener("mouseout", (event) => {
      const tile = tileFrom(event);
      if (!tile) {
        return;
      }
      const related = event.relatedTarget;
      if (related && typeof tile.contains === "function" && tile.contains(related)) {
        return;
      }
      resetPatchTilt();
      hidePatchTooltip();
    });
    games.addEventListener("click", (event) => {
      const tile = tileFrom(event);
      const patch = tile && patchForTile(tile);
      if (patch) {
        showPatchTooltip(tile, patch);
      }
    });
    games.addEventListener("focusin", (event) => {
      const tile = tileFrom(event);
      const patch = tile && patchForTile(tile);
      if (patch) {
        showPatchTooltip(tile, patch);
      }
    });
    games.addEventListener("focusout", () => {
      resetPatchTilt();
      hidePatchTooltip();
    });
    window.addEventListener?.("resize", hidePatchTooltip);
    window.addEventListener?.("scroll", hidePatchTooltip, { passive: true });
    syncPatchBar();
  }

  // Die Chip-Leiste ist entfallen (Auswahl laeuft ueber die Spiel-Kacheln);
  // hier wird nur ein sichtbares Patch-Tooltip mit frischem Status gehalten.
  function syncPatchBar() {
    if (!patchTooltipAnchor || !patchTooltipPatchId || !patchTooltip.root || patchTooltip.root.hidden) {
      return;
    }
    const patch = window.Patches.findPatch(patchTooltipPatchId);
    if (patch) {
      showPatchTooltip(patchTooltipAnchor, patch);
    }
  }

  // Patch-Sperren: Jede Minispiel-Seite ist nur spielbar, wenn ihr Patch
  // ueber den Admin-Bereich verteilt wurde. Die Sperre blendet den Seiteninhalt
  // per CSS-Klasse aus und zeigt stattdessen ein Lock-Panel.
  function buildPatchLockPanels() {
    for (const patch of window.Patches.PATCHES) {
      const page = document.querySelector(`[data-page="${patch.game}"]`);
      if (!page) {
        continue;
      }
      patchBaseClasses.set(patch.game, page.className);
      const panel = document.createElement("div");
      panel.className = "patch-lock";
      panel.dataset.lockFor = patch.game;
      const heading = document.createElement("h2");
      heading.textContent = "Aktiviere Patch";
      const text = document.createElement("p");
      const link = document.createElement("a");
      link.setAttribute("href", "#overview");
      link.textContent = "Zum Kutten-Shop";
      panel.append(heading, text, link);
      page.prepend(panel);
      patchLockPanels.set(patch.game, { panel, text, patch });
    }
  }

  // Nav-Links der Spiele: gesperrte Tabs werden ausgegraut und traegen
  // ein "Aktiviere Patch"-Overlay (CSS-Klasse is-patch-locked).
  let navLinkCache = null;

  function navLinkFor(game) {
    if (!navLinkCache) {
      navLinkCache = new Map();
      for (const link of document.querySelectorAll("[data-page-link]")) {
        navLinkCache.set(link.dataset.pageLink, link);
      }
    }
    return navLinkCache.get(game) || null;
  }

  function applyPatchLocks() {
    for (const [game, entry] of patchLockPanels) {
      const page = document.querySelector(`[data-page="${game}"]`);
      if (!page) {
        continue;
      }
      // Wirkung erst bei aktiviertem Patch; Besitz allein reicht nicht.
      const owned = patchesStore.isOwned(entry.patch.id);
      const active = patchesStore.isActive(entry.patch.id);
      const base = patchBaseClasses.get(game) ?? page.className;
      page.className = active ? base : `${base} is-locked`;
      const link = navLinkFor(game);
      if (link) {
        const classes = String(link.className).split(/\s+/).filter(Boolean);
        const locked = classes.includes("is-patch-locked");
        if (!active && !locked) {
          link.className = [...classes, "is-patch-locked"].join(" ");
        } else if (active && locked) {
          link.className = classes.filter((name) => name !== "is-patch-locked").join(" ");
        }
        link.setAttribute("aria-disabled", String(!active));
        link.title = active
          ? ""
          : owned
            ? `Patch „${entry.patch.name}“ aktivieren`
            : `Patch „${entry.patch.name}“ fehlt`;
      }
      entry.text.textContent = active
        ? ""
        : owned
          ? `Patch „${entry.patch.name}“ aktivieren — Klick auf den Chip im Wettbüro`
          : `Patch „${entry.patch.name}“ fehlt`;
    }
  }

  function refreshPatchUI() {
    applyPatchLocks();
    syncPatchBar();
    renderBetting(Math.floor(Date.now() / 1000), true);
  }

  // Patch-Bestand im Sekunden-Tick nachziehen: Aenderungen (Shop-Kauf,
  // Aktivierung, Debug-Eingriff) schreiben sofort auf Seiten- und
  // Tab-Sperren durch.
  let lastOwnedSignature = "";

  function syncPatchOwnership() {
    const signature = window.Patches.PATCHES
      .map((patch) => `${patchesStore.isOwned(patch.id) ? "1" : "0"}${patchesStore.isActive(patch.id) ? "1" : "0"}`)
      .join("");
    if (signature === lastOwnedSignature) {
      return;
    }
    lastOwnedSignature = signature;
    applyPatchLocks();
    syncPatchBar();
  }

  function setupPageRouter() {
    const links = [...document.querySelectorAll("[data-page-link]")];
    const pages = [...document.querySelectorAll("[data-page]")];
    // Gesperrte Tabs oeffnen nicht das Spiel, sondern fuehren zum Kutten-Shop.
    for (const link of links) {
      link.addEventListener("click", (event) => {
        if (!String(link.className).split(/\s+/).includes("is-patch-locked")) {
          return;
        }
        if (event && typeof event.preventDefault === "function") {
          event.preventDefault();
        }
        window.location.hash = "#overview";
        const shop = document.querySelector("#betting-admin");
        if (shop) {
          shop.open = true;
        }
      });
    }
    const titles = {
      overview: "SLOT BOT – LEG WORK",
      strategies: "Wettstrategien – LEG WORK",
      report: "Report – LEG WORK",
      primetime: "Primetime – Uhr, Battle und Stats",
      astro: "Astro – LEG WORK",
      traffic: "Chaos Cruiser – LEG WORK",
      "rat-aim": "Rat-Aim – LEG WORK",
      race: "Motoradschweine – LEG WORK",
      shakespeare: "Shakespeare Monkey – LEG WORK",
      killcoin: "Nagelbrett – LEG WORK",
    };
    // Unter-Tabs der SLOT-BOT-Seite: der Bot selbst, Wettstrategien, Report.
    const slotTabButtons = [...document.querySelectorAll("[data-slot-tab]")];
    const slotTabPanels = [...document.querySelectorAll("[data-slot-tab-panel]")];
    const selectSlotTab = (name) => {
      for (const button of slotTabButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.slotTab === name));
      }
      for (const panel of slotTabPanels) {
        const selected = panel.dataset.slotTabPanel === name;
        panel.hidden = !selected;
        panel.setAttribute("aria-hidden", String(!selected));
      }
    };
    const select = () => {
      const requested = window.location?.hash?.slice(1) || "overview";
      const known = Object.hasOwn(titles, requested) ? requested : "overview";
      // Wettstrategien und Report sind Unter-Tabs von overview, keine eigene Seite.
      const active = known === "strategies" || known === "report" ? "overview" : known;
      const slotTab = known === "strategies" || known === "report" ? known : "slotbot";
      for (const link of links) {
        link.setAttribute("aria-current", link.dataset.pageLink === active ? "page" : "false");
      }
      for (const page of pages) {
        const selected = page.dataset.page === active;
        page.hidden = !selected;
        page.setAttribute("aria-hidden", String(!selected));
      }
      selectSlotTab(slotTab);
      document.body.dataset.activePage = active;
      document.body.dataset.activeSlotTab = slotTab;
      document.title = titles[known];
      window.scrollTo?.(0, 0);
      const activeLink = links.find((link) => link.dataset.pageLink === active);
      activeLink?.scrollIntoView?.({ block: "nearest", inline: "center" });
      applyPatchLocks();
    };

    for (const button of slotTabButtons) {
      button.addEventListener("click", () => {
        const target = button.dataset.slotTab === "slotbot" ? "#overview" : `#${button.dataset.slotTab}`;
        if (window.location.hash === target) {
          select();
        } else {
          window.location.hash = target;
        }
      });
    }

    window.addEventListener?.("hashchange", select);
    select();
  }

  function createHistoryCell(className, text) {
    const cell = document.createElement("td");
    cell.className = className;
    cell.textContent = text;
    return cell;
  }

  function renderPrimeGapVisualization() {
    const latestEntry = primeGapSeries[primeGapSeries.length - 1];
    const latestGap = latestEntry ? latestEntry.gap : null;
    elements.primeGapLatest.value = latestGap === null ? "–" : `+${latestGap} s`;
    elements.primeGapEmpty.hidden = primeGapSeries.length > 0;

    if (!latestEntry) {
      elements.primeGapLine.setAttribute("d", "");
      elements.primeGapArea.setAttribute("d", "");
      elements.primeGapAverageLine.setAttribute("visibility", "hidden");
      elements.primeGapLatestPoint.setAttribute("visibility", "hidden");
      elements.primeGapMinPoint.setAttribute("visibility", "hidden");
      elements.primeGapMaxPoint.setAttribute("visibility", "hidden");
      elements.primeGapMax.textContent = "max –";
      elements.primeGapAverageLabel.textContent = "Ø –";
      elements.primeGapStart.textContent = "";
      elements.primeGapEnd.textContent = "neu";
      elements.primeGapChart.setAttribute("aria-label", "Noch keine Prime-Abstände");
      return;
    }

    const { left, right, top, bottom } = PRIME_GAP_CHART;
    const firstEntry = primeGapSeries[0];
    const timeRange = Math.max(1, latestEntry.timestamp - firstEntry.timestamp);
    const scaleMaximum = Math.max(1, primeGapTotals.maximum * 1.15);
    const average = primeGapTotals.sum / primeGapTotals.count;
    const xFor = (entry) => primeGapSeries.length === 1
      ? right
      : left + (entry.timestamp - firstEntry.timestamp) / timeRange * (right - left);
    const yFor = (gap) => bottom - gap / scaleMaximum * (bottom - top);
    const points = primeGapSeries.map((entry) => ({
      x: xFor(entry),
      y: yFor(entry.gap),
      entry,
    }));
    const linePath = points.map((point, index) => (
      `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${point.y.toFixed(2)}`
    )).join(" ");
    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    const averageY = yFor(average);
    const maximumY = yFor(primeGapTotals.maximum);
    const labelY = (y) => Math.max(top + 9, Math.min(bottom - 4, y + 3));
    const timeLabel = (entry) => new Date(entry.timestamp * 1000).toLocaleTimeString("de-DE", { hour12: false });
    const minimumEntry = primeGapSeries.reduce((best, entry) => entry.gap < best.gap ? entry : best);
    const maximumEntry = primeGapSeries.reduce((best, entry) => entry.gap > best.gap ? entry : best);
    const hasRange = primeGapTotals.minimum !== primeGapTotals.maximum;

    elements.primeGapLine.setAttribute("d", linePath);
    elements.primeGapArea.setAttribute("d", points.length > 1
      ? `${linePath} L${lastPoint.x.toFixed(2)},${bottom} L${firstPoint.x.toFixed(2)},${bottom} Z`
      : "");
    elements.primeGapAverageLine.setAttribute("y1", String(averageY));
    elements.primeGapAverageLine.setAttribute("y2", String(averageY));
    elements.primeGapAverageLine.setAttribute("visibility", "visible");
    elements.primeGapAverageLabel.textContent = `Ø ${formatGap(average)}`;
    elements.primeGapAverageLabel.setAttribute("y", String(labelY(averageY)));
    elements.primeGapMax.textContent = `max ${primeGapTotals.maximum} s`;
    elements.primeGapMax.setAttribute("y", String(labelY(maximumY)));
    elements.primeGapStart.textContent = timeLabel(firstEntry);
    elements.primeGapEnd.textContent = timeLabel(latestEntry);

    setCirclePosition(elements.primeGapLatestPoint, lastPoint);
    setCirclePosition(elements.primeGapMinPoint, points.find((point) => point.entry === minimumEntry));
    setCirclePosition(elements.primeGapMaxPoint, points.find((point) => point.entry === maximumEntry));
    elements.primeGapLatestPoint.setAttribute("visibility", "visible");
    elements.primeGapMinPoint.setAttribute("visibility", hasRange ? "visible" : "hidden");
    elements.primeGapMaxPoint.setAttribute("visibility", hasRange ? "visible" : "hidden");
    elements.primeGapMinTooltip.textContent = `Min ${minimumEntry.gap} s · ${timeLabel(minimumEntry)}`;
    elements.primeGapMaxTooltip.textContent = `Max ${maximumEntry.gap} s · ${timeLabel(maximumEntry)}`;
    elements.primeGapLatestTooltip.textContent = `+${latestGap} s · ${timeLabel(latestEntry)}`;
    elements.primeGapChart.setAttribute(
      "aria-label",
      `${primeGapSeries.length} Prime-Abstände in Sekunden. Ältere links, neueste rechts. Minimum ${primeGapTotals.minimum}, Maximum ${primeGapTotals.maximum}, Durchschnitt ${average}, letzter Abstand ${latestGap} Sekunden.`,
    );
  }

  function createPrimeHistoryRow(entry) {
    const row = document.createElement("tr");
    row.dataset.timestamp = String(entry.timestamp);
    row.append(
      createHistoryCell("prime-history-timestamp", String(entry.timestamp)),
      createHistoryCell(
        "prime-history-time",
        new Date(entry.timestamp * 1000).toLocaleTimeString("de-DE", { hour12: false }),
      ),
      createHistoryCell(
        "prime-history-gap",
        entry.gap === null ? "–" : `+${entry.gap} s`,
      ),
    );
    return row;
  }

  function finishPrimeHistoryRender() {
    elements.primeHistoryEmpty.hidden = primeHistory.length > 0;
    renderPrimeGapVisualization();
    elements.primeHistoryScroll.scrollTop = 0;
  }

  function renderPrimeHistory() {
    elements.primeHistoryBody.replaceChildren(...primeHistory.map(createPrimeHistoryRow));
    finishPrimeHistoryRender();
  }

  function renderLatestPrimeHistoryEntry() {
    elements.primeHistoryBody.prepend(createPrimeHistoryRow(primeHistory[0]));
    if (elements.primeHistoryBody.children.length > PRIME_HISTORY_LIMIT) {
      elements.primeHistoryBody.deleteRow(-1);
    }

    finishPrimeHistoryRender();
  }

  function recordPrime(timestamp) {
    const previousTimestamp = primeHistory.length > 0 ? primeHistory[0].timestamp : null;
    const gap = previousTimestamp === null ? null : timestamp - previousTimestamp;

    if (gap !== null) {
      primeGapTotals.count += 1;
      primeGapTotals.sum += gap;
      primeGapTotals.minimum = primeGapTotals.minimum === null
        ? gap
        : Math.min(primeGapTotals.minimum, gap);
      primeGapTotals.maximum = primeGapTotals.maximum === null
        ? gap
        : Math.max(primeGapTotals.maximum, gap);
      primeGapSeries.push({ timestamp, gap });
    }

    primeHistory.unshift({ timestamp, gap });
    if (primeHistory.length > PRIME_HISTORY_LIMIT) {
      primeHistory.length = PRIME_HISTORY_LIMIT;
    }

    lastPrimeTimestamp = timestamp;
    primeCount += 1;
    elements.clockPrimeCount.value = String(primeCount);
    renderLatestPrimeHistoryEntry();
  }

  // ---------------------------------------------------------- Sieben-Zyklus

  let lastCycleSig = "";
  let lastCycleReportSig = "";
  let lastRulingKey = "";
  let ratShotSeen = 0;
  let ratShotAcc = 0;

  function activePageKey() {
    return document.body && document.body.dataset ? document.body.dataset.activePage || "" : "";
  }

  // Runde abgeschlossen: fuellt den Pip nur, wenn das Spiel erwartet wird
  // und seine eigene Seite aktiv ist. Voller Zyklus -> Gratis-Dreh.
  function cycleHook(key) {
    if (!cycleStore || activePageKey() !== key) {
      return;
    }
    const result = cycleStore.register(key);
    if (!result.filled) {
      return;
    }
    renderCycleTracker();
    if (result.completed) {
      const bonus = cycleStore.getState().bonusSpins;
      slotView.setMessage(`Sieben-Zyklus voll! ${bonus} Gratis-Dreh${bonus === 1 ? "" : "e"} gutgeschrieben — der Zyklus beginnt von vorn.`);
      logBotAction(`Sieben-Zyklus vollendet (${cycleStore.getState().completed}x) — Gratis-Dreh gutgeschrieben.`, "cycle");
    }
  }

  function renderCycleReport() {
    if (!cycleStore || !window.CycleGame) {
      return;
    }
    const container = document.querySelector("#cycle-report");
    if (!container) {
      return;
    }
    const state = cycleStore.getState();
    const expected = cycleStore.expected();
    const ruling = window.CycleGame.rulingGame(new Date());
    const games = window.CycleGame.CYCLE_GAMES;
    const sig = `${state.progress}|${state.bonusSpins}|${state.completed}|${ruling ? ruling.key : ""}`;
    if (sig === lastCycleReportSig) {
      return;
    }
    lastCycleReportSig = sig;
    const element = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) {
        node.setAttribute("class", className);
      }
      if (text !== undefined) {
        node.textContent = text;
      }
      return node;
    };
    document.querySelector("#cycle-report-completed").textContent = String(state.completed);
    document.querySelector("#cycle-report-bonus").textContent = String(state.bonusSpins);
    document.querySelector("#cycle-report-progress").textContent = `${state.progress} / ${games.length}`;
    const progressBar = document.querySelector("#cycle-report-progressbar");
    progressBar.setAttribute("aria-valuenow", String(state.progress));
    progressBar.setAttribute("aria-valuetext", `${state.progress} von ${games.length} Stationen abgeschlossen`);
    document.querySelector("#cycle-report-progress-fill").style.setProperty("width", `${state.progress / games.length * 100}%`);
    const nextOut = document.querySelector("#cycle-report-next");
    nextOut.setAttribute("class", `cycle-report-fact is-next${expected ? ` planet-${expected.planet.toLowerCase()}` : ""}`);
    nextOut.textContent = expected
      ? `Nächste Station: ${expected.number} · ${expected.glyph} ${expected.label} — ${expected.hook}`
      : "Alle Stationen abgeschlossen";
    const rulingOut = document.querySelector("#cycle-report-ruling");
    rulingOut.setAttribute("class", `cycle-report-fact${ruling ? ` planet-${ruling.planet.toLowerCase()}` : ""}`);
    rulingOut.textContent = ruling
      ? `Tagesherrscher: ${ruling.glyph} ${ruling.planetDe} · ${ruling.weekdayDe} · ${ruling.label}`
      : "";
    const steps = games.map((game, index) => {
      const complete = index < state.progress;
      const next = Boolean(expected && expected.key === game.key);
      const status = complete ? "complete" : (next ? "next" : "open");
      const statusLabel = complete ? "Abgeschlossen" : (next ? "Als Nächstes" : "Noch offen");
      const item = element("li", `cycle-report-step is-${status} planet-${game.planet.toLowerCase()}`);
      item.dataset.cycleGame = game.key;
      item.dataset.status = status;
      const link = element("a", "cycle-report-step-link");
      link.setAttribute("href", `#${game.key}`);
      link.setAttribute("aria-label", `Station ${game.number}: ${game.label}, ${statusLabel}. Spiel öffnen`);
      if (next) {
        link.setAttribute("aria-current", "step");
      }
      const marker = element("span", "cycle-report-step-marker");
      marker.append(
        element("span", "cycle-report-step-number", String(game.number)),
        element("span", "cycle-report-step-glyph", game.glyph),
      );
      const body = element("span", "cycle-report-step-body");
      const title = element("span", "cycle-report-step-title");
      title.append(
        element("strong", null, game.label),
        element("span", `cycle-report-step-state is-${status}`, statusLabel),
      );
      body.append(
        title,
        element("span", "cycle-report-step-meta", `${game.planetDe} · ${game.signGlyph}\uFE0E ${game.sign} · ${game.weekdayDe}`),
        element("span", "cycle-report-step-hook", `Runde abschließen: ${game.hook}`),
      );
      link.append(marker, body);
      item.appendChild(link);
      return item;
    });
    document.querySelector("#cycle-report-steps").replaceChildren(...steps);
  }

  function renderCycleTracker() {
    renderCycleReport();
    if (!cycleStore || !window.CycleGame) {
      return;
    }
    const state = cycleStore.getState();
    const sig = `${state.progress}|${state.bonusSpins}|${state.completed}`;
    if (sig === lastCycleSig) {
      return;
    }
    lastCycleSig = sig;
    const expected = cycleStore.expected();
    const progressOut = document.querySelector("#cycle-progress");
    if (progressOut) {
      progressOut.textContent = `${state.progress}/7`;
    }
    const nextOut = document.querySelector("#cycle-next");
    if (nextOut) {
      const bonusNote = state.bonusSpins > 0 ? ` · ${state.bonusSpins} Gratis-Dreh${state.bonusSpins === 1 ? "" : "e"} bereit` : "";
      nextOut.textContent = expected
        ? `Als Nächstes: ${expected.number} · ${expected.glyph} ${expected.label}${bonusNote}`
        : "";
    }
    const matrix = document.querySelector("#cycle-matrix");
    if (!matrix) {
      return;
    }
    matrix.replaceChildren();
    const games = window.CycleGame.CYCLE_GAMES;
    // 7x7-Matrix Zahl x Sternzeichen: Zeilen = Zyklus-Zahlen 1-7,
    // Spalten = die Herrscher-Sternzeichen der sieben Planeten.
    // Die Diagonale (Zahl mit eigenem Sternzeichen) ist der Zyklus-Pfad.
    for (let row = 0; row < games.length; row += 1) {
      for (let col = 0; col < games.length; col += 1) {
        const rowGame = games[row];
        const colGame = games[col];
        const diagonal = row === col;
        const filled = diagonal && rowGame.number <= state.progress;
        const isNext = diagonal && Boolean(expected && rowGame.key === expected.key);
        const cell = document.createElement("span");
        let cls = "cycle-cell";
        if (diagonal) {
          cls += ` is-diag planet-${rowGame.planet.toLowerCase()}`;
        }
        if (filled) {
          cls += " is-filled";
        }
        if (isNext) {
          cls += " is-next";
        }
        cell.setAttribute("class", cls);
        cell.setAttribute("title", diagonal
          ? `${rowGame.number} · ${rowGame.planetDe} · ${rowGame.sign} ${rowGame.signGlyph} · ${rowGame.weekdayDe} · ${rowGame.label} (Runde: ${rowGame.hook})`
          : `Zahl ${rowGame.number} × Sternzeichen ${colGame.sign} ${colGame.signGlyph}`);
        const number = document.createElement("span");
        number.setAttribute("class", "cycle-cell-number");
        number.textContent = String(rowGame.number);
        const glyph = document.createElement("span");
        glyph.setAttribute("class", "cycle-cell-glyph");
        // U+FE0E erzwingt Text-Praesentation: sonst rendern manche
        // Systeme die Sternzeichen als Farb-Emoji ohne CSS-Farbe.
        glyph.textContent = colGame.signGlyph + "\uFE0E";
        cell.appendChild(number);
        cell.appendChild(glyph);
        matrix.appendChild(cell);
      }
    }
  }

  function renderCycleDay() {
    if (!window.CycleGame) {
      return;
    }
    const ruling = window.CycleGame.rulingGame(new Date());
    if (!ruling || ruling.key === lastRulingKey) {
      return;
    }
    lastRulingKey = ruling.key;
    renderCycleReport();
    const dayOut = document.querySelector("#slot-bot-day");
    if (dayOut) {
      dayOut.setAttribute("class", `slot-bot-day planet-${ruling.planet.toLowerCase()}`);
      dayOut.textContent = `Heute herrscht ${ruling.glyph} ${ruling.planetDe} — ${ruling.label}`;
    }
    for (const game of window.CycleGame.CYCLE_GAMES) {
      const link = document.querySelector(`[data-page-link="${game.key}"]`);
      if (link) {
        link.dataset.ruled = game.key === ruling.key ? "true" : "false";
      }
    }
  }

  // Nav-Glyphen und Nummern vor die Spiel-Links setzen.
  function decorateCycleNav() {
    if (!window.CycleGame) {
      return;
    }
    for (const game of window.CycleGame.CYCLE_GAMES) {
      const link = document.querySelector(`[data-page-link="${game.key}"]`);
      if (!link || link.dataset.planet) {
        continue;
      }
      const label = link.textContent.trim();
      link.dataset.planet = game.planet.toLowerCase();
      if (label) {
        link.setAttribute("aria-label", `${game.number} · ${game.planetDe} · ${label}`);
      }
      const number = document.createElement("span");
      number.setAttribute("class", `nav-cycle-number planet-${game.planet.toLowerCase()}`);
      number.setAttribute("aria-hidden", "true");
      number.textContent = String(game.number);
      const glyph = document.createElement("span");
      glyph.setAttribute("class", `nav-planet planet-${game.planet.toLowerCase()}`);
      glyph.setAttribute("title", `Nr. ${game.number} · ${game.planetDe} · ${game.weekdayDe}`);
      glyph.setAttribute("aria-hidden", "true");
      glyph.textContent = game.glyph + "\uFE0E";
      link.prepend(number, glyph);
    }
  }

  function tick() {
    const timestamp = Math.floor(Date.now() / 1000);

    // Shakespeare Monkey: eigener Takt (8 Buchstaben/s im 200-ms-Intervall),
    // unabhaengig vom Sekunden-Gate und davon, ob Wetten offen sind.
    const shakespeareNow = Date.now() / 1000;
    const wordEvents = window.ShakespeareGame.tick(shakespeareGame, shakespeareNow);
    if (wordEvents.length > 0) {
      for (const event of wordEvents) {
        // Gesamtwerk-Puzzle: jedes erkannte Wort fuellt ein Puzzle-Teil.
        if (shakespeareProgress) {
          window.ShakespeareCorpus.recordWord(shakespeareProgress, shakespeareCorpus, event.word);
        }
        if (bettingStore.hasOpen("shakespeare-word-time")) {
          bettingStore.resolveEvent("shakespeare-word-time", event.at, { word: event.word });
        }
      }
      if (shakespeareCorpusView && shakespeareProgress) {
        shakespeareCorpusView.render(shakespeareProgress);
      }
      cycleHook("shakespeare");
    }
    shakespeareView.render(window.ShakespeareGame.getSnapshot(shakespeareGame, shakespeareNow));

    if (timestamp !== displayedTimestamp) {
      displayedTimestamp = timestamp;
      renderTimestamp(timestamp);
      updateBattlePrimeTimer(timestamp);
      battleGame.updateRadarClock(timestamp);
      spawnTimedReinforcements(timestamp);

      if (displayedPrime && lastPrimeTimestamp !== timestamp) {
        battleGame.triggerPrimeExplosion(timestamp);
        recordPrime(timestamp);
        cycleHook("primetime");
      }

      renderSessionStats(timestamp);
      renderPrimeTimeline(timestamp);
      renderCountdowns();
      renderClock();
      renderCycleDay();
      slotTick(timestamp);


      // Kill Coin: alle 30 s faellt ein Coin; Landungen loesen Wetten aus.
      const coinEvents = window.KillCoinGame.tick(killCoinGame, timestamp);
      for (const event of coinEvents) {
        if (event.type === "land" && bettingStore.hasOpen("killcoin-side")) {
          bettingStore.resolveEvent("killcoin-side", event.at, { side: event.side, coinNumber: event.number });
        }
        if (event.type === "land") {
          cycleHook("killcoin");
        }
      }
      renderKillCoinView();

      syncBetting(timestamp);
      syncPatchOwnership();
    }
    checkWinFireworks();
    scanBotSettlements();
  }

  function showBettingMessage(text) {
    elements.bettingMessage.textContent = text;
    elements.bettingMessage.hidden = text === "";
  }

  // Märkte ohne Patch (patch: null) sind immer freigeschaltet.
  // Märkte ohne Patch (patch: null) sind immer freigeschaltet. Märkte mit
  // Patch brauchen einen aktivierten Patch — Besitz allein reicht nicht.
  function bettingMarketLocked(market) {
    if (market.patch && !patchesStore.isActive(market.patch)) {
      return true;
    }
    // Slot-Gating: nur in der aktuellen Dreh-Runde gewaehlte Spiele sind wettbar.
    return Boolean(market.patch) && !window.SlotMachine.unlockedGameIds(slotState).has(market.patch);
  }

  // Marktspezifische Platzierungsdaten (resolveAt, payload, Live-Quote) fuer
  // eine Auswahl — gemeinsam genutzt von Einzel- und Kombi-Wetten.
  function buildBettingLeg(marketId, selection, now, liveOdds = null) {
    const resolveAt = marketId === "battle-leader"
      ? Math.floor(now / 60) * 60 + 60
      : null;
    if (!bettingCarNames) {
      bettingCarNames = Object.fromEntries(cruiserState.cars.map((car) => [car.id, car.name]));
    }
    const raceBetSnapshot = marketId === "race-winner"
      ? window.RaceGame.getSnapshot(raceGame)
      : null;
    const payload = raceBetSnapshot
      ? { raceNumber: raceBetSnapshot.raceNumber, phase: raceBetSnapshot.phase }
      : null;
    const live = (liveOdds || computeLiveOdds())[marketId];
    const odds = live && Number.isFinite(live[String(selection)]) ? live[String(selection)] : null;
    return { marketId, selection, resolveAt, payload, odds };
  }

  // Gleiches Ranking wie im Battle-Tab: Power, Kills, Spawns, Basisnummer.
  function rankBattleTeams(teams) {
    const spawnedTotal = (team) => team.spawned.fighter + team.spawned.tank + team.spawned.plane;
    return [...teams].sort((first, second) => (
      second.power - first.power
      || second.kills - first.kills
      || spawnedTotal(second) - spawnedTotal(first)
      || first.team - second.team
    ));
  }

  // Live-Quoten: aus dem aktuellen Spielzustand abgeleitete Quoten
  // (Anteilsschema mit 8 % Buchmacher-Marge, geclampt auf 1.05..25).
  function computeLiveOdds() {
    const clamp = window.BettingGame.clampOdds;
    const live = {};
    const shareOdds = (weights) => {
      const entries = Object.entries(weights);
      const total = entries.reduce((sum, [, weight]) => sum + Math.max(0.0001, weight), 0);
      return Object.fromEntries(entries.map(([key, weight]) => [
        key,
        clamp((0.92 * total) / Math.max(0.0001, weight)),
      ]));
    };

    // Primetime (battle-leader) und Motorradschweine (race-winner) haben
    // bewusst keine Live-Quoten: Dort zaehlen nur Base-Nummer bzw. Name,
    // keine Gesundheits-/Speed-Werte aus dem Spielzustand.
    try {
      const snapshot = window.CruiserGame.getSnapshot(cruiserState);
      live["traffic-first"] = shareOdds(Object.fromEntries(snapshot.cars.map((car) => {
        const weight = car.status === "out" || car.status === "returning"
          ? Math.max(0.05, 1 / (1 + car.hopsToBase))
          : 0.01;
        return [car.id, weight];
      })));
    } catch (error) { /* Cruiser noch nicht bereit */ }

    try {
      const rat = window.RatAim.getSnapshot(ratAimGame);
      const shots = rat.shots || [];
      const categories = shots.map((shot) => window.RatAim.shotCategory(shot));
      const total = categories.length + 8;
      // Schaetzer pro Option: Anteil passender Schuesse (Laplace-geglaettet),
      // daraus die Chance, dass einer der naechsten 3 Schüsse passt.
      const chanceIn3 = (rings) => {
        const hits = categories.filter((category) => rings.includes(category)).length;
        const single = (hits + 1) / total;
        return 1 - (1 - single) ** 3;
      };
      live["rat-ring"] = {
        r10: clamp(0.92 / chanceIn3(["10"])),
        r9plus: clamp(0.92 / chanceIn3(["9", "10"])),
        r8plus: clamp(0.92 / chanceIn3(["8", "9", "10"])),
        hit: clamp(0.92 / chanceIn3(["5", "6", "7", "8", "9", "10"])),
        miss: clamp(0.92 / chanceIn3(["miss"])),
      };
    } catch (error) { /* Rat-Aim noch nicht bereit */ }

    return live;
  }

  // --- Doomsday-Slot-Machine ----------------------------------------------
  // Ein Dreh (SPIN_COST Scribs) bestimmt fuer die nächsten drei Runden,
  // wie viele Spiele pro Runde freigeschaltet werden koennen. Der Spieler
  // waehlt die Spiele, der Bot verkabelt sich automatisch auf deren
  // Maerkte. Im SLOT-BOT-Modus halten Bot die Kutte als Pfand und
  // uebernehmen Dreh, Auswahl und Wetten autonom.
  let slot3DRef = null;
  const slotView = window.SlotMachineView.createSlotView({
    document,
    onSpin: () => handleSlotSpin(),
    onTogglePick: (gameId) => handleSlotPick(gameId),
    onToggleSlotBot: () => handleSlotBotToggle(),
    getCableAnchor: () => (slot3DRef && slot3DRef.enabled ? slot3DRef.anchorScreen() : null),
  });

  // 3D-Visualisierung des Einarmigen Banditen (three.js). Ohne WebGL/THREE
  // bleibt die 2D-Ansicht aktiv (No-op-Stub).
  const slotStage = document.querySelector("#slot-stage");
  const slot3D = window.SlotMachine3D && slotStage
    ? window.SlotMachine3D.createSlot3D({ container: slotStage, onLeverPull: () => handleSlotSpin() })
    : null;
  slot3DRef = slot3D;
  if (slot3D && slot3D.enabled) {
    const slotPanel = document.querySelector("#slotmachine-panel");
    if (slotPanel) {
      slotPanel.classList.add("has-3d");
    }
  }
  if (window.__primeDebug) {
    window.__primeDebug.slot3D = slot3D;
  }

  // Test-Helfer: Spielgeld fuer ausgiebiges Testen (auch per URL ?scribs=N).
  // Fuellt das Guthaben auf mindestens 10.000 Scribs auf.
  const slotTestButton = document.querySelector("#slot-test-scribs");
  if (slotTestButton) {
    slotTestButton.addEventListener("click", () => {
      const balance = bettingStore.getState().balance;
      const amount = balance < 10000 ? 10000 - balance : 10000;
      bettingStore.earnScribs(amount);
      slotView.setMessage(balance < 10000
        ? "Guthaben auf 10.000 Scribs aufgefüllt."
        : "+10.000 Test-Scribs gutgeschrieben.");
      renderSlot();
      renderBetting(Math.floor(Date.now() / 1000), true);
    });
  }

  function slotGames() {
    return window.Patches.PATCHES.map((patch) => ({
      id: patch.id,
      name: patch.name,
      image: patchImageSrc(patch),
    }));
  }

  function slotGameIds() {
    return window.Patches.PATCHES.map((patch) => patch.id);
  }

  // Offene Wetten sperren das Zuruecknehmen: Solange auf einem Spiel eine
  // Wette laeuft, bleibt sein Pick stehen; Kutte zurueckholen und neue
  // Drehungen sind gesperrt, bis alle Wetten abgerechnet sind.
  function openBetLock() {
    const state = bettingStore.getState();
    const patchByMarket = new Map();
    for (const market of window.BettingGame.MARKETS) {
      patchByMarket.set(market.id, market.patch || null);
    }
    const patches = new Set();
    let anyOpen = false;
    for (const bet of state.bets) {
      if (bet.status !== "open") {
        continue;
      }
      anyOpen = true;
      const marketIds = bet.kind === "combo" && Array.isArray(bet.legs)
        ? bet.legs.filter((leg) => leg.status === "open").map((leg) => leg.market)
        : [bet.market];
      for (const marketId of marketIds) {
        const patch = patchByMarket.get(marketId);
        if (patch) {
          patches.add(patch);
        }
      }
    }
    return { anyOpen, patches };
  }

  // Feuerwerk fuer gewonnene Wetten (neue History-Eintraege mit result win).
  const fireworks = window.Fireworks
    ? window.Fireworks.createFireworks({ document, window })
    : null;
  if (window.__primeDebug) {
    window.__primeDebug.fireworks = fireworks;
  }
  let lastSeenHistoryId = 0;
  let lastFireworkAt = 0;

  function checkWinFireworks() {
    if (!fireworks || !fireworks.enabled) {
      return;
    }
    const state = bettingStore.getState();
    const now = Date.now();
    for (const entry of state.history) {
      if (entry.id <= lastSeenHistoryId) {
        continue;
      }
      lastSeenHistoryId = entry.id;
      if (entry.result !== "win" || now - lastFireworkAt < 800) {
        continue;
      }
      // Feuerwerk nur auf der SLOT-BOT-Ansicht (Seite overview mit
      // Maschinen-Unter-Tab). Eintraege werden trotzdem als gesehen
      // markiert, damit beim Zurueckkehren nichts nachtraeglich feuert.
      const view = document.body && document.body.dataset ? document.body.dataset : {};
      if (view.activePage !== "overview" || view.activeSlotTab !== "slotbot") {
        continue;
      }
      lastFireworkAt = now;
      const ratio = entry.stake > 0 ? entry.payout / entry.stake : 1;
      const big = ratio >= 5;
      fireworks.burst({ power: big ? 7 : 5, count: big ? 110 : 70 });
      if (big && typeof window.setTimeout === "function") {
        window.setTimeout(() => fireworks.burst({ power: 6, count: 90 }), 160);
        window.setTimeout(() => fireworks.burst({ power: 6, count: 90 }), 320);
      }
    }
  }

  // Protokolliert abgerechnete Bot-Wetten ins Aktionslog.
  // Beim ersten Lauf wird nur der Stand uebernommen, damit alte Historie
  // und Start-Erstattungen das Log nicht fluten.
  function scanBotSettlements() {
    const state = bettingStore.getState();
    if (lastSeenBotHistoryId === null) {
      lastSeenBotHistoryId = state.history.reduce((max, entry) => Math.max(max, entry.id), 0);
      return;
    }
    for (const entry of state.history) {
      if (entry.id <= lastSeenBotHistoryId) {
        continue;
      }
      lastSeenBotHistoryId = entry.id;
      if (!entry.bot) {
        continue;
      }
      const market = window.BettingGame.MARKETS.find((candidate) => candidate.id === entry.market);
      const title = entry.kind === "combo" ? "Kombi" : market ? market.title : entry.market;
      if (entry.result === "win") {
        logBotAction(`Gewinn ${title}: +${entry.payout} Scribs`, "win");
      } else if (entry.result === "loss") {
        logBotAction(`Verlust ${title}: -${entry.stake} Scribs`, "loss");
      } else if (entry.result === "void") {
        logBotAction(`Nichtig ${title}: Einsatz ${entry.stake} Scribs verfallen`, "void");
      } else {
        logBotAction(`Erstattet ${title}: ${entry.stake} Scribs`, "refund");
      }
    }
  }

  // Zocker-Profil des SLOT BOT aus der Wett-Historie. Abgerechnete Wetten
  // stehen in state.history, offene in state.bets. Zeitstempel in Sekunden.
  function botStats(state) {
    const history = Array.isArray(state.history) ? state.history : [];
    let wins = 0;
    let losses = 0;
    let staked = 0;
    let returned = 0;
    let best = 0;
    for (const entry of history) {
      const stake = Number(entry.stake) || 0;
      staked += stake;
      if (entry.result === "win") {
        wins += 1;
        const payout = Number(entry.payout) || 0;
        returned += payout;
        best = Math.max(best, payout - stake);
      } else if (entry.result === "loss") {
        losses += 1;
      } else if (entry.result === "refund") {
        returned += Number(entry.payout) || 0;
      }
    }
    const decided = wins + losses;
    return {
      bets: history.length,
      wins,
      losses,
      rate: decided > 0 ? Math.round((wins / decided) * 100) : null,
      streak: Number(state.streak) || 0,
      best,
      net: returned - staked,
    };
  }

  // Letztes Abrechnungsergebnis, nur wenige Sekunden lang "frisch" —
  // steuert die Stimmung der Zocker-Unit in der View.
  function botOutcome(state) {
    const latest = Array.isArray(state.history) ? state.history[0] : null;
    if (!latest) {
      return null;
    }
    const settledAt = Number(latest.settledAt);
    if (!Number.isFinite(settledAt)) {
      return null;
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    return nowSeconds - settledAt < 6 ? latest.result : null;
  }

  // Wetten und letzte Ergebnisse je Patch fuer die Anzeige unter den
  // Spiel-Karten. Offene Kombi-Wetten zaehlen mit ihren Schenkeln je Patch.
  function slotPatchBets(state) {
    const now = Math.floor(Date.now() / 1000);
    const limit = window.BettingGame.BET_ABORT_SECONDS || 60;
    const byPatch = {};
    const ensure = (patchId) => {
      if (!byPatch[patchId]) {
        byPatch[patchId] = { open: [], result: null };
      }
      return byPatch[patchId];
    };
    const patchOf = (marketId) => {
      const market = window.BettingGame.findMarket(marketId);
      return market && market.patch ? market.patch : null;
    };
    const oddsText = (odds) => (Number.isFinite(Number(odds))
      ? Number(odds).toLocaleString("de-DE", { maximumFractionDigits: 1 })
      : "–");
    const selectionText = (marketId, selection) => {
      const market = window.BettingGame.findMarket(marketId);
      if (!market) {
        return String(selection);
      }
      const option = market.options.find((candidate) => candidate.value === selection);
      if (!option) {
        return String(selection);
      }
      const marketModule = window.BettingGame.getMarketModule(marketId);
      if (marketModule && typeof marketModule.optionLabel === "function") {
        const label = marketModule.optionLabel(option, {});
        if (label) {
          return label;
        }
      }
      return option.label;
    };
    const timerText = (placedAt) => {
      const age = Number.isFinite(placedAt) ? Math.max(0, Math.floor(now - placedAt)) : 0;
      return `${age}s/${limit}s`;
    };
    for (const bet of state.bets) {
      if (bet.status !== "open") {
        continue;
      }
      if (bet.kind === "combo") {
        for (const leg of bet.legs || []) {
          if (leg.status !== "open") {
            continue;
          }
          const patchId = patchOf(leg.market);
          if (!patchId) {
            continue;
          }
          ensure(patchId).open.push({
            text: `Kombi ${bet.stake}@${oddsText(bet.odds)} · ${timerText(bet.placedAt)}`,
            title: `Kombi-Wette · ${selectionText(leg.market, leg.selection)} · Einsatz ${bet.stake} · Quote ${oddsText(bet.odds)} (#${bet.id})`,
          });
        }
        continue;
      }
      const patchId = patchOf(bet.market);
      if (!patchId) {
        continue;
      }
      ensure(patchId).open.push({
        text: `${bet.stake}@${oddsText(bet.odds)} · ${timerText(bet.placedAt)}`,
        title: `${bet.bot ? "Bot · " : ""}${selectionText(bet.market, bet.selection)} · ${bet.stake}@${oddsText(bet.odds)} (#${bet.id})`,
      });
    }
    for (const entry of state.history) {
      if (entry.kind === "combo") {
        continue;
      }
      const patchId = patchOf(entry.market);
      if (!patchId || ensure(patchId).result) {
        continue;
      }
      const resultText = entry.result === "win"
        ? `+${entry.payout}`
        : entry.result === "refund"
          ? `erstattet +${entry.payout}`
          : entry.result === "void"
            ? `nichtig −${entry.stake}`
            : `−${entry.stake}`;
      ensure(patchId).result = {
        text: resultText,
        kind: entry.result === "win" || entry.result === "refund" ? "win" : "loss",
        title: `${entry.bot ? "Bot · " : ""}${selectionText(entry.market, entry.selection)} · ${entry.stake}@${oddsText(entry.odds)} · ${resultText} (#${entry.id})`,
      };
    }
    return byPatch;
  }

  function renderSlot() {
    const state = bettingStore.getState();
    const snapshot = window.SlotMachine.getSnapshot(slotState, Math.floor(Date.now() / 1000));
    const lock = openBetLock();
    slotView.render(snapshot, slotGames(), {
      owned: state.bot.owned,
      active: state.bot.active,
      name: window.BettingGame.BOT_NAME,
      balance: state.balance,
      lockedPatches: [...lock.patches],
      kutteWarning: Boolean(snapshot.slotBot && lock.anyOpen),
      spinLocked: lock.anyOpen,
      bonusSpins: cycleStore ? cycleStore.getState().bonusSpins : 0,
      actions: botActionLog,
      stats: botStats(state),
      outcome: botOutcome(state),
      openCount: state.bets.length,
      patchBets: slotPatchBets(state),
    });
    if (slot3D && slot3D.enabled) {
      slot3D.setState(snapshot, { owned: state.bot.owned, active: state.bot.active });
    }
  }

  // Kabel des Bots folgen der Slot-Auswahl: gewaehlte Spiele bekommen
  // gelegtes und scharfes Kabel, alle anderen werden abgezogen.
  function syncSlotCables() {
    const state = bettingStore.getState();
    if (!state.bot.owned) {
      return;
    }
    const unlocked = window.SlotMachine.unlockedGameIds(slotState);
    for (const market of window.BettingGame.MARKETS) {
      if (!market.patch) {
        continue;
      }
      if (unlocked.has(market.patch)) {
        bettingStore.setCableLaid(market.id, true);
        bettingStore.setCableOn(market.id, true);
      } else {
        bettingStore.setCableLaid(market.id, false);
      }
    }
  }

  function handleSlotSpin() {
    const now = Math.floor(Date.now() / 1000);
    const state = bettingStore.getState();
    // Blockierte Ziehversuche melden den Grund sichtbar zurueck, statt still
    // nichts zu tun (Hebel und Button geben sonst kein Feedback).
    if (slotState.slotBot) {
      const reason = "SLOT BOT hält die Kutte — er dreht allein.";
      slotView.setMessage(reason);
      showBettingMessage(reason);
      return;
    }
    if (openBetLock().anyOpen) {
      const reason = "Es laufen noch Wetten — neu ziehen erst, wenn alle abgerechnet sind.";
      slotView.setMessage(reason);
      showBettingMessage(reason);
      return;
    }
    // Waemhrend eines laufenden Dreh ist Neu-Ziehen erlaubt, solange keine
    // Wetten offen sind (z. B. nach einer Bomben-Runde mit 0 Spielen).
    const respin = slotState.phase === "active";
    const bonusAvailable = Boolean(cycleStore && cycleStore.getState().bonusSpins > 0);
    if (!respin) {
      const check = window.SlotMachine.canSpin(slotState, bonusAvailable ? Infinity : state.balance);
      if (!check.ok) {
        slotView.setMessage(check.reason);
        showBettingMessage(check.reason);
        return;
      }
    } else if (state.balance < window.SlotMachine.SPIN_COST && !bonusAvailable) {
      const reason = `Nicht genug Scribs: Ein Dreh kostet ${window.SlotMachine.SPIN_COST}.`;
      slotView.setMessage(reason);
      showBettingMessage(reason);
      return;
    }
    const freeSpin = cycleStore ? cycleStore.consumeBonus() : false;
    const spent = freeSpin ? { ok: true } : bettingStore.spend(window.SlotMachine.SPIN_COST);
    if (!spent.ok) {
      slotView.setMessage(spent.error);
      showBettingMessage(spent.error);
      return;
    }
    if (freeSpin) {
      logBotAction("Gratis-Dreh aus dem vollendeten Sieben-Zyklus eingelöst.", "cycle");
      renderCycleTracker();
    }
    const result = window.SlotMachine.spin(slotState, now, Math.random);
    if (slot3D && slot3D.enabled) {
      slot3D.spin(result.reels, result.jackpot);
    }
    const counts = result.reels.map((reel) => window.SlotMachine.effectiveCount(reel)).join(" · ");
    slotView.setMessage(result.jackpot
      ? `JACKPOT! Der Totenkopf setzt alle drei Runden auf 7 Spiele.${freeSpin ? " Gratis-Dreh aus dem Sieben-Zyklus eingelöst." : ""}`
      : result.expired
        ? "Alle drei Runden sind Nieten (0 Spiele) — der Dreh ist sofort abgelaufen, zieh neu!"
        : (freeSpin ? "Gratis-Dreh aus dem Sieben-Zyklus eingelöst." : ""));
    if (state.bot.owned) {
      bettingStore.setBotActive(true);
    }
    syncSlotCables();
    renderSlot();
    syncPatchBar();
    renderBetting(now, true);
    showBettingMessage(result.jackpot
      ? `Doomsday-Dreh: JACKPOT! Alle ${window.SlotMachine.MAX_GAMES} Spiele in allen drei Runden frei.`
      : result.expired
        ? `${respin ? "Neu gezogen" : "Doomsday-Dreh"}: ${counts} — alle drei Runden Nieten (0 Spiele), sofort abgelaufen. Zieh neu!`
        : `${respin ? "Neu gezogen" : "Doomsday-Dreh"}: ${counts} Spiele in den nächsten drei Runden — wähle deine Spiele unter „Spiele wählen".${result.skipped > 0 ? " Nieten-Runden (0 Spiele) werden übersprungen." : ""}`);
  }

  function handleSlotPick(gameId) {
    // Bewettete Spiele bleiben verkabelt, bis ihre Wette abgerechnet ist.
    if (window.SlotMachine.roundPicks(slotState).includes(gameId) && openBetLock().patches.has(gameId)) {
      // Karte ist gesperrt, der Tooltip erklaert den Grund — nur noch Schutz.
      return;
    }
    const result = window.SlotMachine.togglePick(slotState, gameId, slotGameIds());
    if (!result.ok) {
      slotView.setMessage(result.reason);
      return;
    }
    slotView.setMessage("");
    syncSlotCables();
    renderSlot();
    syncPatchBar();
    renderBetting(Math.floor(Date.now() / 1000), true);
  }

  // Browser-Popup fuer die Kutte-Warnung (ersetzt den nativen confirm()-Dialog):
  // modaler Dialog im App-Design mit OK/Abbrechen; Klick auf den Hintergrund
  // und Escape brechen ab.
  let kutteConfirmCallback = null;
  let kutteConfirmOverlay = null;
  let kutteConfirmMessage = null;
  let kutteConfirmOk = null;

  function closeKutteConfirm(confirmed) {
    if (kutteConfirmOverlay) {
      kutteConfirmOverlay.hidden = true;
    }
    const callback = kutteConfirmCallback;
    kutteConfirmCallback = null;
    if (callback) {
      callback(confirmed);
    }
  }

  function setupKutteConfirm() {
    const overlay = document.querySelector("#kutte-confirm");
    const messageEl = document.querySelector("#kutte-confirm-message");
    const okButton = document.querySelector("#kutte-confirm-ok");
    const cancelButton = document.querySelector("#kutte-confirm-cancel");
    if (!overlay || !messageEl || !okButton || !cancelButton) {
      return;
    }
    kutteConfirmOverlay = overlay;
    kutteConfirmMessage = messageEl;
    kutteConfirmOk = okButton;
    overlay.hidden = true;
    okButton.addEventListener("click", () => closeKutteConfirm(true));
    cancelButton.addEventListener("click", () => closeKutteConfirm(false));
    overlay.addEventListener("click", (event) => {
      if (event && event.target === overlay) {
        closeKutteConfirm(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event && event.key === "Escape" && kutteConfirmOverlay && !kutteConfirmOverlay.hidden && kutteConfirmCallback) {
        closeKutteConfirm(false);
      }
    });
  }

  function askKutteConfirm(openCount, stakes, callback) {
    if (!kutteConfirmOverlay || !kutteConfirmMessage) {
      // Ohne Dialog-DOM lieber abbrechen als ungefragt Wetten nichtig machen.
      callback(false);
      return;
    }
    const plural = openCount === 1 ? "" : "n";
    kutteConfirmMessage.textContent =
      `Achtung: Es laufen noch ${openCount} offene Wette${plural} mit ${stakes} Scribs Einsatz.\n\n` +
      "Beim Zurückholen der Kutte werden diese Wetten nichtig — die Einsätze sind dann WEG (keine Erstattung).";
    kutteConfirmCallback = callback;
    kutteConfirmOverlay.hidden = false;
    if (kutteConfirmOk && typeof kutteConfirmOk.focus === "function") {
      kutteConfirmOk.focus();
    }
  }

  function handleSlotBotToggle() {
    if (slotState.slotBot) {
      const lock = openBetLock();
      if (lock.anyOpen) {
        // Kutte jederzeit zuruecknehmbar — aber mit Warnung als Browser-Popup:
        // offene Wetten werden nichtig und die Einsaetze verfallen.
        const state = bettingStore.getState();
        const openBets = state.bets.filter((bet) => bet.status === "open");
        const stakes = openBets.reduce((sum, bet) => sum + (Number(bet.stake) || 0), 0);
        askKutteConfirm(openBets.length, stakes, (confirmed) => {
          if (!confirmed) {
            slotView.setMessage("Kutte bleibt beim SLOT BOT — die offenen Wetten laufen weiter.");
            return;
          }
          const voided = bettingStore.voidOpenBets(Math.floor(Date.now() / 1000));
          const plural = voided.length === 1 ? "" : "n";
          logBotAction(`Kutte zurückgeholt: ${voided.length} offene Wette${plural} nichtig, ${stakes} Scribs Einsatz verfallen.`, "mode");
          slotView.setMessage(`Kutte zurückgeholt — ${voided.length} offene Wette${plural} nichtig, die Einsätze (${stakes} Scribs) sind weg.`);
          window.SlotMachine.setSlotBot(slotState, false);
          syncSlotCables();
          renderSlot();
          renderBetting(Math.floor(Date.now() / 1000), true);
        });
        return;
      } else {
        logBotAction("Kutte zurückgegeben — Normal-Modus: du drehst und wählst, der SLOT BOT wettet.", "mode");
        slotView.setMessage("Kutte zurückgeholt — Normal-Modus: du drehst und wählst, der SLOT BOT wettet auf deine Auswahl.");
      }
      window.SlotMachine.setSlotBot(slotState, false);
    } else {
      if (slotState.spins === 0) {
        // Schalter ist ausgeblendet, das Info-Icon erklaert den Grund.
        return;
      }
      window.SlotMachine.setSlotBot(slotState, true);
      bettingStore.setBotActive(true);
      logBotAction("Kutte übernommen — Modus KUTTE: dreht, wählt und wettet jetzt alles allein.", "mode");
    }
    syncSlotCables();
    renderSlot();
    renderBetting(Math.floor(Date.now() / 1000), true);
  }

  // SLOT-BOT-Automatik: dreht bei Ablauf nach und fuellt die Auswahl.
  function slotBotLoop(now) {
    if (!slotState.slotBot) {
      return;
    }
    const state = bettingStore.getState();
    if (slotState.phase !== "active") {
      // Wie beim manuellen Dreh: erst wenn keine Wetten mehr offen sind.
      // Der Sieben-Zyklus wird berücksichtigt: ein gutgeschriebener
      // Gratis-Dreh wird eingelöset, bevor Scribs abgezogen werden.
      if (!openBetLock().anyOpen) {
        const freeSpin = cycleStore ? cycleStore.consumeBonus() : false;
        if (!freeSpin && state.balance < window.SlotMachine.SPIN_COST) {
          return;
        }
        if (freeSpin) {
          logBotAction("Gratis-Dreh aus dem vollendeten Sieben-Zyklus eingelöst.", "cycle");
          renderCycleTracker();
        } else {
          bettingStore.spend(window.SlotMachine.SPIN_COST);
        }
        const botSpin = window.SlotMachine.spin(slotState, now, Math.random);
        if (slot3D && slot3D.enabled) {
          slot3D.spin(botSpin.reels, botSpin.jackpot);
        }
        const reelText = botSpin.reels
          .map((reel) => `${reel.number}${window.SlotMachine.SYMBOL_GLYPHS[reel.symbol] || ""}`)
          .join(" · ");
        logBotAction(`Dreh: ${reelText}${botSpin.jackpot ? " — JACKPOT!" : ""}`, botSpin.jackpot ? "jackpot" : "spin");
        if (botSpin.expired) {
          logBotAction("Alle drei Runden sind Nieten (0 Spiele) — Dreh sofort abgelaufen, dreht neu.", "skip");
        }
        syncSlotCables();
        renderSlot();
        syncPatchBar();
      }
      return;
    }
    if (window.SlotMachine.roundPicks(slotState).length === 0 && window.SlotMachine.roundCount(slotState) > 0) {
      const chosen = window.SlotMachine.autoPick(slotState, slotGameIds(), Math.random);
      if (chosen.length > 0) {
        const names = chosen.map((id) => {
          const game = slotGames().find((entry) => entry.id === id);
          return game ? game.name : id;
        });
        logBotAction(`Wählt Runde ${slotState.roundIndex + 1}: ${names.join(", ")}`, "pick");
      }
      syncSlotCables();
      renderSlot();
      syncPatchBar();
    }
  }

  // Slot-Runden im Sekunden-Tick fortschreiben.
  function slotTick(now) {
    const result = window.SlotMachine.tick(slotState, now);
    if (result.advanced) {
      syncSlotCables();
      syncPatchBar();
      if (result.skipped > 0) {
        logBotAction(result.expired
          ? "Nieten-Runden (0 Spiele) übersprungen — Doomsday-Dreh abgelaufen."
          : `Runde ${result.roundIndex} ist eine Niete (0 Spiele) — übersprungen, weiter mit Runde ${result.roundIndex + 1}.`,
          "skip");
      }
      showBettingMessage(result.expired
        ? "Doomsday-Dreh abgelaufen — drehe neu, um weiterzuspielen."
        : `Slot-Runde ${result.roundIndex + 1} von ${window.SlotMachine.ROUNDS_PER_SPIN} — wähle deine Spiele.${result.skipped > 0 ? " (Nieten-Runde übersprungen)" : ""}`);
    }
    if (slotState.slotBot) {
      slotBotLoop(now);
    }
    renderSlot();
  }

  function renderBetting(now, force = false) {
    const state = bettingStore.getState();
    const second = Math.floor(now);
    if (!force && state.version === lastBettingRenderVersion && second === lastBettingRenderSecond) {
      return;
    }
    lastBettingRenderVersion = state.version;
    lastBettingRenderSecond = second;
    const slotSnapshot = window.SlotMachine.getSnapshot(slotState, now);
    bettingView.render({
      state,
      now,
      context: {
        nextMinuteLabel: window.BettingView.formatClock(Math.floor(now / 60) * 60 + 60),
        carNames: bettingCarNames,
        pigNames: bettingPigNames,
        owned: patchesStore.ownedMap(),
        active: patchesStore.activeMap(),
        patches: window.Patches.PATCHES,
        chain: bettingStore.getChainInfo(),
        balance: state.balance,
        entropyProofs: state.entropyProofs,
        liveOdds: computeLiveOdds(),
        slotUnlocked: Object.fromEntries([...window.SlotMachine.unlockedGameIds(slotState)].map((id) => [id, true])),
        slotPicks: slotSnapshot.phase === "active" ? slotSnapshot.allPicks : [[], [], []],
        slotBotActive: slotState.slotBot,
      },
    });
  }

  function syncBetting(now) {
    if (bettingStore.dueTimeBets("battle-leader", now)) {
      const stats = battleGame.getStats();
      const leader = rankBattleTeams(stats.teams)[0];
      bettingStore.resolveEvent("battle-leader", now, { leaderNumber: leader.number });
    }

    if (bettingStore.hasOpen("traffic-first")) {
      // Rückkehr zur Zentrale wird in processCruiserEvents aufgelöst; hier
      // nur noch der 180-Sekunden-Refund für nie zurückkehrende Autos.
      bettingCarNames = Object.fromEntries(cruiserState.cars.map((car) => [car.id, car.name]));
      bettingStore.tickMarkets(now);
    }

    if (bettingStore.hasOpen("rat-ring")) {
      const snapshot = window.RatAim.getSnapshot(ratAimGame);
      const total = snapshot.trigger.shots;
      if (lastBettingRatShots === null || total < lastBettingRatShots) {
        // Erste Sichtung oder clearShots-Reset: Basis neu setzen.
        lastBettingRatShots = total;
      } else if (total > lastBettingRatShots) {
        // Alle seit dem letzten Tick gefeuerten Schüsse in Reihenfolge
        // auflösen (die Wette läuft über bis zu 3 Schüsse).
        const fresh = snapshot.shots
          .filter((shot) => shot.index > lastBettingRatShots)
          .sort((first, second) => first.index - second.index);
        for (const shot of fresh) {
          bettingStore.resolveEvent("rat-ring", now, { category: window.RatAim.shotCategory(shot) });
        }
        lastBettingRatShots = total;
      }
    } else {
      lastBettingRatShots = null;
    }

    if (bettingStore.hasOpen("race-winner")) {
      const snapshot = window.RaceGame.getSnapshot(raceGame);
      if (lastRacePhase !== null
        && snapshot.phase === "finished"
        && lastRacePhase !== "finished"
        && snapshot.winner) {
        const winnerPig = snapshot.pigs.find((pig) => pig.id === snapshot.winner);
        bettingStore.resolveEvent("race-winner", now, {
          winnerId: snapshot.winner,
          raceNumber: snapshot.raceNumber,
          winnerName: winnerPig ? winnerPig.name : null,
        });
      }
      lastRacePhase = snapshot.phase;
    } else {
      lastRacePhase = null;
    }

    syncBotBets(now);

    // Abbruch nach 60 s: alte offene Wetten werden genullt (Einsatz erstattet).
    const aborted = bettingStore.abortStaleBets(now, window.BettingGame.BET_ABORT_SECONDS);
    if (aborted.length > 0) {
      showBettingMessage(`${aborted.length} offene Wette${aborted.length === 1 ? "" : "n"} nach ${window.BettingGame.BET_ABORT_SECONDS} s abgebrochen — Einsatz erstattet, kein Gewinn, kein Verlust.`);
    }

    renderBetting(now);
  }

  // ---------------------------------------------------------- SLOT BOT

  const botNextAt = new Map();

  // Der Bot wettet automatisch auf allen Maerkten mit scharfem Kabel,
  // sobald die Kategorie frei ist. Einsatz, Auswahl und Takt kommen aus
  // der aktiven Strategie (modierbar im Tab Wettstrategien).
  function syncBotBets(now) {
    const state = bettingStore.getState();
    // Tagesherrscher: der Bot bevorzugt die Maerkte des herrschenden Spiels.
    const ruling = window.CycleGame ? window.CycleGame.rulingGame(new Date()) : null;
    const rulingPatch = ruling ? ruling.patch : null;
    const markets = rulingPatch
      ? [...window.BettingGame.MARKETS].sort((a, b) => (b.patch === rulingPatch ? 1 : 0) - (a.patch === rulingPatch ? 1 : 0))
      : window.BettingGame.MARKETS;
    const bot = state.bot;
    if (!bot || !bot.owned || !bot.active) {
      return;
    }
    // Ohne laufenden Dreh wird nicht gewettet: erst Slot Machine, dann Wetten.
    if (slotState.phase !== "active") {
      return;
    }
    const strategy = window.BettingGame.getActiveStrategy(bot);
    // Kombi-Modus: der Bot versteht Kombi-Wetten. Kandidaten sind scharf
    // verkabelte, freie Maerkte aus paarweise verschiedenen Kategorien.
    if (strategy.comboMode && strategy.comboMode !== "off") {
      const candidates = [];
      const seenCategories = new Set();
      const seenPatches = new Set();
      for (const market of markets) {
        if (!bettingStore.isBotControlled(market.id)) {
          continue;
        }
        if (strategy.markets !== "all" && !strategy.markets.includes(market.id)) {
          continue;
        }
        if (bettingMarketLocked(market)) {
          continue;
        }
        // Pro Spiel nur eine offene Wette — der Bot wartet auf die Abrechnung.
        if (market.patch ? bettingStore.hasOpenPatch(market.patch) : bettingStore.hasOpenCategory(market.category)) {
          continue;
        }
        if (seenCategories.has(market.category) || (market.patch && seenPatches.has(market.patch))) {
          continue;
        }
        if (now < (botNextAt.get(market.id) || 0)) {
          continue;
        }
        seenCategories.add(market.category);
        if (market.patch) {
          seenPatches.add(market.patch);
        }
        candidates.push(market);
      }
      const wantsCombo = strategy.comboMode === "only"
        || (strategy.comboMode === "mix" && Math.random() < 0.5);
      if (wantsCombo && candidates.length >= strategy.comboLegs) {
        const legs = candidates.slice(0, strategy.comboLegs).map((market) => {
          const option = window.BettingGame.botPickFor(market, strategy, Math.random);
          const leg = buildBettingLeg(market.id, option.value, now);
          return {
            marketId: market.id,
            selection: option.value,
            resolveAt: leg.resolveAt,
            payload: leg.payload,
            odds: leg.odds,
            label: option.label,
            title: market.title,
          };
        });
        const stake = window.BettingGame.botStakeFor(bot, strategy, "combo", state.balance, Math.random);
        if (stake >= 1) {
          const result = bettingStore.placeComboBet({
            legs: legs.map(({ marketId, selection, resolveAt, payload, odds }) => ({ marketId, selection, resolveAt, payload, odds })),
            stake,
            placedAt: now,
            origin: "bot",
            strategyId: strategy.id,
          });
          for (const leg of legs) {
            botNextAt.set(leg.marketId, now + strategy.intervalSeconds + Math.floor(Math.random() * 4));
          }
          if (result.ok) {
            logBotAction(`Kombi über ${legs.length} Märkte: ${stake} Scribs — Quote ${result.bet.odds}.`, "bet");
            showBettingMessage(`${window.BettingGame.BOT_NAME} setzt eine ${legs.length}er-Kombi: ${stake} Scribs auf ${legs.map((leg) => `„${leg.label}“ (${leg.title})`).join(" + ")} — Quote ${result.bet.odds}.`);
            renderBetting(now, true);
            return;
          }
        }
      }
      if (strategy.comboMode === "only") {
        return; // Nur-Kombi-Modus: keine Einzelwetten.
      }
    }
    for (const market of markets) {
      if (!bettingStore.isBotControlled(market.id)) {
        continue;
      }
      if (strategy.markets !== "all" && !strategy.markets.includes(market.id)) {
        continue;
      }
      if (bettingMarketLocked(market)) {
        continue;
      }
      // Pro Spiel nur eine offene Wette — der Bot wartet auf die Abrechnung.
      if (market.patch ? bettingStore.hasOpenPatch(market.patch) : bettingStore.hasOpenCategory(market.category)) {
        continue;
      }
      const nextAt = botNextAt.get(market.id) || 0;
      if (now < nextAt) {
        continue;
      }
      const stake = window.BettingGame.botStakeFor(bot, strategy, market.id, state.balance, Math.random);
      if (stake < 1) {
        // Pleite: der Bot pausiert, bis wieder genug Scribs da sind.
        botNextAt.set(market.id, now + 5);
        continue;
      }
      const option = window.BettingGame.botPickFor(market, strategy, Math.random);
      const leg = buildBettingLeg(market.id, option.value, now);
      const result = bettingStore.placeBet({
        marketId: market.id,
        selection: option.value,
        stake,
        placedAt: now,
        resolveAt: leg.resolveAt,
        payload: leg.payload,
        odds: leg.odds,
        origin: "bot",
        strategyId: strategy.id,
      });
      // Naechster Versuch erst nach dem Strategie-Intervall — auch bei
      // Fehlschlag, damit der Bot nicht im Tick-Feuer wettet.
      botNextAt.set(market.id, now + strategy.intervalSeconds + Math.floor(Math.random() * 4));
      if (result.ok) {
        const ruledNote = market.patch === rulingPatch && ruling ? ` — Tagesherrscher ${ruling.glyph} ${ruling.planetDe}!` : "";
        logBotAction(`${stake} Scribs auf „${option.label}“ (${market.title})${ruledNote}`, "bet");
        showBettingMessage(`${window.BettingGame.BOT_NAME} zockt allein: ${stake} Scribs auf „${option.label}“ (${market.title}). Der Bot kennt keine Angst.`);
        renderBetting(now, true);
      }
    }
  }

  function resolveAstroBets() {
    if (!latestSymbolicModel || !bettingStore.hasOpen("astro-voc")) {
      return;
    }
    const voc = latestSymbolicModel.moon ? latestSymbolicModel.moon.voidOfCourse : null;
    if (!voc || typeof voc.active !== "boolean") {
      return;
    }
    const now = Math.floor(Date.now() / 1000);
    bettingStore.resolveEvent("astro-voc", now, { vocActive: voc.active });
    renderBetting(now, true);
  }

  function formatAngle(angle) {
    return `${angleFormatter.format(angle)}°`;
  }

  function setCirclePosition(element, point) {
    element.setAttribute("cx", String(point.x));
    element.setAttribute("cy", String(point.y));
  }

  function renderPassageSummary() {
    const summary = window.ClockMath.getPassageSummary(passageCounts);
    elements.passageMost.textContent = summary.most
      ? `häufig ${summary.most.number} · ${summary.most.count}`
      : "häufig –";
    elements.passageLeast.textContent = summary.least
      ? `selten ${summary.least.number} · ${summary.least.count}`
      : "selten –";
    elements.passageNever.textContent = summary.never.length > 0
      ? `nie ${summary.never.join(", ")}`
      : "nie –";
  }

  function renderPassageRates(timestamp) {
    const minimum = timestamp - 60;
    let retained = 0;
    for (const event of passageEvents) {
      if (event.timestamp > minimum && event.timestamp <= timestamp) {
        passageEvents[retained] = event;
        retained += 1;
      }
    }
    passageEvents.length = retained;

    const totals = { hour: 0, minute: 0, second: 0 };
    for (const event of passageEvents) {
      totals[event.hand] += event.count;
    }

    elements.passageRateHour.value = `${window.Analysis.formatDecimal(totals.hour)}/min`;
    elements.passageRateMinute.value = `${window.Analysis.formatDecimal(totals.minute)}/min`;
    elements.passageRateSecond.value = `${window.Analysis.formatDecimal(totals.second)}/min`;

    return totals;
  }

  function updatePassageCounts(sample) {
    if (previousClockSample) {
      const delta = window.ClockMath.countPassages(previousClockSample, sample);
      const start = previousClockSample.date.getTime() / 1000;
      const end = sample.date.getTime() / 1000;
      const elapsed = Math.max(0, end - start);
      let changed = false;

      for (const hand of ["hour", "minute", "second"]) {
        for (let index = 0; index < 12; index += 1) {
          const count = delta[hand][index];
          passageCounts[hand][index] += count;
          if (count > 0) {
            battleGame.spawn(hand, index, count);
          }
        }

        const total = delta[hand].reduce((sum, count) => sum + count, 0);
        const buckets = Math.min(60, total);
        for (let bucket = 0; bucket < buckets; bucket += 1) {
          const count = Math.floor(total / buckets) + (bucket < total % buckets ? 1 : 0);
          passageEvents.push({
            timestamp: Math.floor(start + elapsed * (bucket + 0.5) / buckets),
            hand,
            count,
          });
        }

        if (total > 0) {
          changed = true;
        }
      }

      if (changed) {
        renderPassageSummary();
      }
    }

    previousClockSample = sample;
  }

  function createCombinedSection(label, title = "") {
    const row = document.createElement("tr");
    row.className = "section-row";
    const header = document.createElement("th");
    header.colSpan = 6;
    header.textContent = label;
    header.title = title;
    row.append(header);
    return row;
  }

  function createCombinedRow(key, label) {
    const row = document.createElement("tr");
    row.dataset.metric = key;
    const header = document.createElement("th");
    header.scope = "row";
    header.textContent = label;
    row.append(header);
    const outputs = {};

    for (const field of ["current", "delta", "average", "minimum", "maximum"]) {
      const cell = document.createElement("td");
      const output = document.createElement("output");
      output.dataset.field = field;
      output.setAttribute("aria-live", "off");
      output.value = "–";
      cell.append(output);
      row.append(cell);
      outputs[field] = output;
    }

    combinedTableViews.set(key, outputs);
    return row;
  }

  function buildCombinedTable() {
    combinedTableViews.clear();
    elements.combinedTableBody.replaceChildren(
      createCombinedSection("Δ je Reihe"),
      createCombinedRow("triangle", "Dreieck"),
      createCombinedRow("passages", "Passagen"),
      createCombinedRow("prime", "Prime"),
      createCombinedSection(
        "Linienabstände · normiert",
        "Jede Reihe wird unabhängig auf 0–100 % normiert. pp = Prozentpunkte.",
      ),
      createCombinedRow("trianglePassages", "Dreieck–Passagen"),
      createCombinedRow("trianglePrime", "Dreieck–Prime"),
      createCombinedRow("passagesPrime", "Passagen–Prime"),
    );
  }

  function formatSeriesValue(key, value) {
    if (!Number.isFinite(value)) {
      return "–";
    }
    if (key === "triangle") {
      return `${window.Analysis.formatDecimal(value * 100)} %`;
    }
    return `${window.Analysis.formatDecimal(value)}/min`;
  }

  function formatPairValue(value, unit) {
    return Number.isFinite(value)
      ? `${window.Analysis.formatDecimal(value * 100)} ${unit}`
      : "–";
  }

  function updateCombinedRow(key, current, stats, formatCurrent, formatDistance) {
    const outputs = combinedTableViews.get(key);
    outputs.current.value = formatCurrent(current);
    for (const field of ["delta", "average", "minimum", "maximum"]) {
      outputs[field].value = formatDistance(stats[field]);
    }
  }

  function renderCombinedVisualization(timestamp, triangle, passageTotals) {
    const passages = passageTotals.hour + passageTotals.minute + passageTotals.second;
    const prime = window.Analysis.getRollingCount(primeHistory, timestamp, 60);
    window.Analysis.pushSample(combinedSamples, { timestamp, triangle, passages, prime }, 60);

    const sampleCount = combinedSamples.length;
    const secondPositions = sampleCount === 1
      ? [50]
      : combinedSamples.map((_, index) => index * 100 / (sampleCount - 1));
    elements.combinedSecondGrid.setAttribute(
      "d",
      secondPositions.map((x) => `M ${x.toFixed(2)} 0 V 36`).join(" "),
    );

    const series = {
      triangle: combinedSamples.map((sample) => sample.triangle),
      passages: combinedSamples.map((sample) => sample.passages),
      prime: combinedSamples.map((sample) => sample.prime),
    };
    const lines = {
      triangle: elements.combinedTriangleLine,
      passages: elements.combinedPassageLine,
      prime: elements.combinedPrimeLine,
    };

    for (const key of Object.keys(series)) {
      lines[key].setAttribute(
        "points",
        window.Analysis.getSparklinePoints(series[key], 100, 36, 3),
      );
      const values = series[key];
      updateCombinedRow(
        key,
        values[values.length - 1],
        window.Analysis.getDistanceStats(values),
        (value) => formatSeriesValue(key, value),
        key === "triangle"
          ? (value) => formatPairValue(value, "pp")
          : (value) => formatSeriesValue(key, value),
      );
    }

    for (const [key, first, second] of [
      ["trianglePassages", "triangle", "passages"],
      ["trianglePrime", "triangle", "prime"],
      ["passagesPrime", "passages", "prime"],
    ]) {
      const values = window.Analysis.getPairDistanceSeries(series[first], series[second]);
      updateCombinedRow(
        key,
        values[values.length - 1],
        window.Analysis.getDistanceStats(values),
        (value) => formatPairValue(value, "%"),
        (value) => formatPairValue(value, "pp"),
      );
    }
  }

  function renderClockDynamics(now, angles, pairs) {
    const timestamp = Math.floor(now.getTime() / 1000);
    if (lastDynamicsTimestamp === timestamp) {
      return;
    }

    lastDynamicsTimestamp = timestamp;
    const definitions = [
      { first: "hour", second: "minute", event: elements.eventHourMinute, shared: elements.sharedHourMinute },
      { first: "minute", second: "second", event: elements.eventMinuteSecond, shared: elements.sharedMinuteSecond },
      { first: "second", second: "hour", event: elements.eventSecondHour, shared: elements.sharedSecondHour },
    ];
    const kindNames = {
      overlap: "Überdeckung",
      perpendicular: "Rechtwinkel",
      opposition: "Opposition",
    };

    for (const definition of definitions) {
      const event = window.ClockMath.getNextAngleEvent(
        angles,
        definition.first,
        definition.second,
      );
      const eventText = `${kindNames[event.kind]} ${formatAngle(event.targetAngle)} ${event.direction} · ${window.Analysis.formatCountdown(event.seconds)}`;
      definition.event.value = eventText;
      definition.event.title = `${eventText} · ${new Date(now.getTime() + event.seconds * 1000).toISOString()}`;

      const shared = window.ClockMath.getNextSharedDirection(
        angles,
        definition.first,
        definition.second,
      );
      definition.shared.value = shared
        ? `${shared.direction} · ${window.Analysis.formatCountdown(shared.seconds)}`
        : "–";
      definition.shared.title = shared
        ? `${shared.direction} · ${new Date(now.getTime() + shared.seconds * 1000).toISOString()}`
        : "";
    }

    const passageTotals = renderPassageRates(timestamp);
    renderCombinedVisualization(
      timestamp,
      window.ClockMath.getHandTriangleRatio(angles),
      passageTotals,
    );
    renderPassageSummary();
  }

  function renderClock() {
    const now = new Date();
    const angles = window.ClockMath.getClockAngles(now);
    const pairs = window.ClockMath.getAnglePairs(angles);
    updatePassageCounts({ date: now, angles });

    elements.clockUnixTimestamp.value = String(Math.floor(now.getTime() / 1000));
    elements.clockPrimeCount.value = String(primeCount);
    elements.hourHand.setAttribute("transform", `rotate(${angles.hour} 100 100)`);
    elements.minuteHand.setAttribute("transform", `rotate(${angles.minute} 100 100)`);
    elements.secondHand.setAttribute("transform", `rotate(${angles.second} 100 100)`);

    const arcs = [
      {
        path: elements.hourMinuteArc,
        startDot: elements.hourMinuteArcStart,
        endDot: elements.hourMinuteArcEnd,
        label: elements.hourMinuteArcValue,
        startAngle: angles.hour,
        endAngle: angles.minute,
        radius: window.ClockMath.ARC_RADII.hourMinute,
        value: pairs.hourMinute,
      },
      {
        path: elements.minuteSecondArc,
        startDot: elements.minuteSecondArcStart,
        endDot: elements.minuteSecondArcEnd,
        label: elements.minuteSecondArcValue,
        startAngle: angles.minute,
        endAngle: angles.second,
        radius: window.ClockMath.ARC_RADII.minuteSecond,
        value: pairs.minuteSecond,
      },
      {
        path: elements.secondHourArc,
        startDot: elements.secondHourArcStart,
        endDot: elements.secondHourArcEnd,
        label: elements.secondHourArcValue,
        startAngle: angles.second,
        endAngle: angles.hour,
        radius: window.ClockMath.ARC_RADII.secondHour,
        value: pairs.secondHour,
      },
    ];

    for (const arc of arcs) {
      const start = window.ClockMath.getPoint(arc.startAngle, arc.radius);
      const end = window.ClockMath.getPoint(arc.endAngle, arc.radius);
      const labelPosition = window.ClockMath.getArcMidpoint(arc.startAngle, arc.endAngle, arc.radius);

      arc.path.setAttribute("d", window.ClockMath.getArcPath(arc.startAngle, arc.endAngle, arc.radius));
      setCirclePosition(arc.startDot, start);
      setCirclePosition(arc.endDot, end);
      arc.label.setAttribute("x", String(labelPosition.x));
      arc.label.setAttribute("y", String(labelPosition.y));
      arc.label.textContent = formatAngle(arc.value);
    }

    renderClockDynamics(now, angles, pairs);
  }

  function formatAstro(value, isDistance = false) {
    if (value === null || !Number.isFinite(value)) {
      return "–";
    }

    return (isDistance ? distanceFormatter : astroFormatter).format(value);
  }

  function formatPercent(value) {
    return value === null || !Number.isFinite(value) ? "–" : `${(value * 100).toFixed(1)} %`;
  }

  function createCell(text, className = "") {
    const cell = document.createElement("td");
    cell.className = className;
    cell.textContent = text;
    return cell;
  }

  function createValueRow(label, value) {
    const row = document.createElement("tr");
    const header = document.createElement("th");
    header.scope = "row";
    header.textContent = label;
    row.append(header, createCell(value));
    return row;
  }

  function createEventCell(date, prefix = "") {
    const cell = document.createElement("td");

    if (!date) {
      cell.textContent = "–";
      return cell;
    }

    if (prefix) {
      const prefixSpan = document.createElement("span");
      prefixSpan.className = "event-prefix";
      prefixSpan.textContent = prefix;
      cell.append(prefixSpan);
    }

    const local = document.createElement("span");
    local.className = "event-local";
    local.textContent = eventFormatter.format(date);
    const utc = document.createElement("span");
    utc.className = "event-utc";
    utc.textContent = date.toISOString();
    cell.title = date.toISOString();
    cell.append(local, utc);
    return cell;
  }

  function createEventRow(label, date, prefix = "") {
    const row = document.createElement("tr");
    const header = document.createElement("th");
    header.scope = "row";
    header.textContent = label;
    row.append(header, createEventCell(date, prefix));
    return row;
  }

  function createTrendCell(value, previousValue, wrap = false) {
    const trend = window.Analysis.getTrend(value, previousValue, wrap);
    const cell = createCell(`${formatAstro(value)}${trend.arrow ? ` ${trend.arrow}` : ""}`, "num");

    if (trend.delta !== null) {
      cell.title = `${trend.delta > 0 ? "+" : ""}${trend.delta.toFixed(2)}°`;
    }

    return cell;
  }

  function renderTrendOutput(output, value, previousValue, wrap = false) {
    const trend = window.Analysis.getTrend(value, previousValue, wrap);
    output.value = `${formatAstro(value)}${trend.arrow ? ` ${trend.arrow}` : ""}`;
    output.title = trend.delta === null
      ? ""
      : `${trend.delta > 0 ? "+" : ""}${trend.delta.toFixed(2)}°`;
  }

  function renderPositions(positions, previousSample = null) {
    elements.astroPositionsBody.replaceChildren();

    for (const position of positions) {
      const row = document.createElement("tr");
      const previous = previousSample
        ? previousSample.positions.find((entry) => entry.body === position.body)
        : null;
      row.dataset.body = position.body;
      row.append(
        createCell(BODY_NAMES[position.body] || position.body, "body-name"),
        createCell(formatAstro(position.geo.longitude), "num"),
        createCell(formatAstro(position.geo.latitude), "num"),
        createCell(formatAstro(position.geo.distanceAu, true), "num"),
        createCell(formatAstro(position.helio.longitude), "num"),
        createCell(formatAstro(position.helio.distanceAu, true), "num"),
        createTrendCell(position.horizontal.altitude, previous?.horizontal.altitude),
        createTrendCell(position.horizontal.azimuth, previous?.horizontal.azimuth, true),
      );
      elements.astroPositionsBody.append(row);
    }
  }

  function renderAspects(aspects) {
    elements.astroAspectsBody.replaceChildren();

    for (const aspect of aspects) {
      const row = document.createElement("tr");
      const aspectCell = createCell(
        `${aspect.aspect} · ${formatAstro(aspect.aspectOrb)}°`,
        aspect.aspectExact ? "aspect-exact" : "aspect-orb",
      );
      aspectCell.title = `Nächster Haupaspekt bei ${aspect.aspectTarget}° · Abweichung ${formatAstro(aspect.aspectOrb)}°`;
      row.dataset.aspect = aspect.aspect;
      row.dataset.aspectExact = String(aspect.aspectExact);
      row.append(
        createCell(`${BODY_NAMES[aspect.body1]}–${BODY_NAMES[aspect.body2]}`, "body-name"),
        createCell(formatAstro(aspect.relativeLongitude), "num"),
        createCell(formatAstro(aspect.skyAngle), "num"),
        aspectCell,
      );
      elements.astroAspectsBody.append(row);
    }
  }

  function renderMoon(moon) {
    elements.astroMoonBody.replaceChildren();
    elements.astroMoonBody.append(
      createValueRow("Phasenwinkel", `${formatAstro(moon.phaseAngle)}°`),
      createValueRow("Ekliptiklänge", `${formatAstro(moon.phaseLongitude)}°`),
      createValueRow("Beleuchtet", formatPercent(moon.illuminatedFraction)),
      createEventRow("Quartal", moon.nextQuarter.time, `${QUARTER_NAMES[moon.nextQuarter.quarter]} · `),
      createEventRow("Neumond", moon.nextNew),
      createEventRow("Vollmond", moon.nextFull),
    );
  }

  function renderRiseSet(entries) {
    elements.astroRiseSetBody.replaceChildren();
    riseSetCountdowns.length = 0;

    for (const entry of entries) {
      const row = document.createElement("tr");
      const nextCell = document.createElement("td");
      row.dataset.body = entry.body;

      if (entry.nextEvent) {
        const prefix = document.createElement("span");
        prefix.className = "event-prefix";
        prefix.textContent = entry.nextEvent.type === "rise" ? "Auf" : "Unter";
        nextCell.append(
          prefix,
          createCountdownOutput(entry.nextEvent.date, "astro", riseSetCountdowns),
        );
      } else {
        nextCell.textContent = "–";
      }

      const durationCell = createCell(
        window.Analysis.formatVisibleDuration(entry.durationSeconds),
        "num",
      );
      if (entry.intervalRise && entry.intervalSet) {
        durationCell.title = `${entry.intervalRise.toISOString()} – ${entry.intervalSet.toISOString()}`;
      }

      row.append(
        createCell(BODY_NAMES[entry.body] || entry.body, "body-name"),
        createEventCell(entry.intervalRise ?? entry.rise),
        createEventCell(entry.intervalSet ?? entry.set),
        nextCell,
        durationCell,
      );
      elements.astroRiseSetBody.append(row);
    }
  }

  function renderEclipses(snapshot) {
    const lunar = snapshot.lunarEclipse;
    const global = snapshot.globalSolarEclipse;
    const local = snapshot.localSolarEclipse;
    const lunarRow = document.createElement("tr");
    const globalRow = document.createElement("tr");
    const localRow = document.createElement("tr");
    const globalInfo = `${Math.round(global.distanceKm)} km${global.latitude === null ? "" : ` · ${global.latitude.toFixed(2)}, ${global.longitude.toFixed(2)}`}`;

    lunarRow.append(
      createCell("Mond"),
      createCell(ECLIPSE_NAMES[lunar.kind] || lunar.kind),
      createEventCell(lunar.peak),
      createCell(`Umbra ${formatPercent(lunar.obscuration)} · ${formatAstro(lunar.sdPartial)}/${formatAstro(lunar.sdTotal)} min`),
    );
    globalRow.append(
      createCell("Sonne global"),
      createCell(ECLIPSE_NAMES[global.kind] || global.kind),
      createEventCell(global.peak),
      createCell(globalInfo),
    );
    localRow.append(
      createCell("Sonne lokal"),
      createCell(ECLIPSE_NAMES[local.kind] || local.kind),
      createEventCell(local.peak?.time, local.peak ? `${formatAstro(local.peak.altitude)}° · ` : ""),
      createCell(local.peak
        ? `${formatPercent(local.obscuration)} · ${local.visibleAtPeak ? "Peak sichtbar" : "Peak unter Horizont"}`
        : `${formatPercent(local.obscuration)} · Kein Peak`),
    );
    elements.astroEclipseBody.replaceChildren(lunarRow, globalRow, localRow);
  }

  function renderAstroOverview(snapshot, previousSample) {
    astroStaticCountdowns.length = 0;
    const quarter = snapshot.moon.nextQuarter;
    const sun = snapshot.riseSet.find((entry) => entry.body === "Sun");
    const nextAspect = snapshot.relativeEvents[0];
    const year = snapshot.time.getUTCFullYear();

    elements.astroReference.textContent = `${year} · UTC`;
    elements.timelineAstroYear.textContent = String(year);
    elements.astroQuarterLabel.textContent = QUARTER_NAMES[quarter.quarter];
    registerCountdown(elements.astroQuarterCountdown, quarter.time, "astro", astroStaticCountdowns);
    registerCountdown(elements.astroNewMoonCountdown, snapshot.moon.nextNew, "astro", astroStaticCountdowns);
    registerCountdown(elements.astroFullMoonCountdown, snapshot.moon.nextFull, "astro", astroStaticCountdowns);
    registerCountdown(elements.astroSunRiseCountdown, sun.rise, "astro", astroStaticCountdowns);
    registerCountdown(elements.astroSunSetCountdown, sun.set, "astro", astroStaticCountdowns);
    registerCountdown(elements.astroNoonCountdown, snapshot.solar.noon.time, "astro", astroStaticCountdowns);
    elements.astroDayLength.value = window.Analysis.formatVisibleDuration(snapshot.solar.dayLengthSeconds);

    if (nextAspect) {
      elements.astroNextAspectLabel.textContent = `${BODY_NAMES[nextAspect.body]} · ${nextAspect.kind} · ${nextAspect.targetRelLon}°`;
      elements.astroNextAspectLabel.title = elements.astroNextAspectLabel.textContent;
      registerCountdown(
        elements.astroNextAspectCountdown,
        nextAspect.time,
        "astro",
        astroStaticCountdowns,
      );
    }

    const previousPositions = previousSample ? previousSample.positions : [];
    for (const [body, altitudeOutput, azimuthOutput] of [
      ["Sun", elements.trendSunAlt, elements.trendSunAz],
      ["Moon", elements.trendMoonAlt, elements.trendMoonAz],
    ]) {
      const current = snapshot.positions.find((entry) => entry.body === body);
      const previous = previousPositions.find((entry) => entry.body === body);
      renderTrendOutput(altitudeOutput, current.horizontal.altitude, previous?.horizontal.altitude);
      renderTrendOutput(azimuthOutput, current.horizontal.azimuth, previous?.horizontal.azimuth, true);
    }
  }

  function renderAstroTimeline(snapshot) {
    astroTimelineCountdowns.length = 0;
    elements.astroTimeline.replaceChildren();
    const events = [];
    const add = (label, date) => {
      if (isValidDate(date)) {
        events.push({ label, date });
      }
    };

    for (const quarter of snapshot.moon.quarters) {
      add(QUARTER_NAMES[quarter.quarter], quarter.time);
    }

    add("Sonnenmittag", snapshot.solar.noon.time);
    const sun = snapshot.riseSet.find((entry) => entry.body === "Sun");
    if (sun.nextEvent) {
      add(sun.nextEvent.type === "rise" ? "Sonne Aufgang" : "Sonne Untergang", sun.nextEvent.date);
    }

    for (const event of snapshot.relativeEvents.slice(0, 3)) {
      add(
        `${BODY_NAMES[event.body]} · ${event.kind} · ${event.targetRelLon}°`,
        event.time,
      );
    }

    add("Mondfinsternis", snapshot.lunarEclipse.peak);
    add("Sonnenfinsternis", snapshot.globalSolarEclipse.peak);
    events.sort((first, second) => first.date - second.date);

    for (const event of events.slice(0, 6)) {
      addTimelineItem(
        elements.astroTimeline,
        event.label,
        event.date,
        "astro",
        astroTimelineCountdowns,
      );
    }
  }

  function createOmenOutput(value, className = "") {
    const output = document.createElement("output");
    output.className = className;
    output.value = String(value);
    return output;
  }

  function createOmenCountdown(date) {
    const output = createCountdownOutput(date, "astro", symbolicCountdowns, "vorbei");
    output.className = "timeline-countdown omen-countdown";
    return output;
  }

  function renderOmenContent(container, view) {
    container.replaceChildren();
    container.dataset.omenView = view.name;
    const stats = document.createElement("div");
    stats.className = "stat-grid omen-stat-grid";

    for (const stat of view.stats) {
      const cell = document.createElement("div");
      const label = document.createElement("span");
      label.textContent = stat.label;
      cell.append(label, createOmenOutput(stat.value));
      stats.append(cell);
    }

    const trigger = document.createElement("div");
    trigger.className = "omen-trigger";
    trigger.dataset.active = String(view.trigger.active);
    trigger.dataset.kind = view.trigger.kind;
    const triggerLabel = document.createElement("span");
    triggerLabel.textContent = "Trigger";
    const triggerDetail = document.createElement("small");
    triggerDetail.textContent = view.trigger.detail;
    trigger.append(
      triggerLabel,
      createOmenOutput(view.trigger.title, "omen-trigger-value"),
      triggerDetail,
    );

    const effect = document.createElement("p");
    effect.className = "omen-effect";
    const effectLabel = document.createElement("strong");
    effectLabel.textContent = "Symbolischer Effekt";
    const effectText = document.createElement("span");
    effectText.textContent = view.effect;
    effect.append(effectLabel, effectText);

    const list = document.createElement("div");
    list.className = "omen-list";
    for (const item of view.items) {
      const row = document.createElement("div");
      row.className = "omen-list-item";
      row.dataset.kind = item.kind || "theme";
      const copy = document.createElement("div");
      copy.className = "omen-item-copy";
      const title = document.createElement("span");
      title.className = "omen-item-title";
      title.textContent = item.title;
      const meta = document.createElement("span");
      meta.className = "omen-item-meta";
      meta.textContent = item.meta;
      copy.append(title, meta);
      row.append(copy);
      if (isValidDate(item.date)) {
        row.append(createOmenCountdown(item.date));
      } else if (item.value) {
        row.append(createOmenOutput(item.value, "omen-item-value"));
      }
      list.append(row);
    }
    if (view.items.length === 0) {
      const empty = document.createElement("p");
      empty.className = "omen-list-empty";
      empty.textContent = "Kein aktiver Trigger im konfigurierten Regelwerk.";
      list.append(empty);
    }

    const note = document.createElement("p");
    note.className = "omen-note";
    note.textContent = view.note;
    container.append(stats, trigger, effect, list, note);
  }

  function createSvgNode(tagName, attributes = {}, text = "") {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tagName);
    for (const [name, value] of Object.entries(attributes)) {
      node.setAttribute(name, String(value));
    }
    if (text) {
      node.textContent = text;
    }
    return node;
  }

  function appendSvg(parent, tagName, attributes = {}, text = "") {
    const node = createSvgNode(tagName, attributes, text);
    parent.append(node);
    return node;
  }

  function getOmenPoint(longitude, radius) {
    const angle = (longitude - 90) * Math.PI / 180;
    return {
      x: 100 + Math.cos(angle) * radius,
      y: 100 + Math.sin(angle) * radius,
    };
  }

  function getSvgPointAttributes(point) {
    return { x: point.x.toFixed(2), y: point.y.toFixed(2) };
  }

  function renderZodiacWheel(layer, positions, options = {}) {
    layer.replaceChildren();
    appendSvg(layer, "circle", { cx: 100, cy: 100, r: 88, class: "omen-zodiac-outer" });
    appendSvg(layer, "circle", { cx: 100, cy: 100, r: 54, class: "omen-zodiac-inner" });

    for (let index = 0; index < 12; index += 1) {
      const inner = getOmenPoint(index * 30, 54);
      const outer = getOmenPoint(index * 30, 88);
      appendSvg(layer, "line", {
        x1: inner.x.toFixed(2),
        y1: inner.y.toFixed(2),
        x2: outer.x.toFixed(2),
        y2: outer.y.toFixed(2),
        class: "omen-zodiac-boundary",
      });
      const label = getOmenPoint(index * 30 + 15, 72);
      appendSvg(layer, "text", {
        ...getSvgPointAttributes(label),
        class: "omen-sign-label",
        "text-anchor": "middle",
        "dominant-baseline": "middle",
      }, window.SymbolicAstro.SIGNS[index].short);
    }

    for (const boundary of options.boundaries || []) {
      const inner = getOmenPoint(boundary.longitude, 48);
      const outer = getOmenPoint(boundary.longitude, 92);
      appendSvg(layer, "line", {
        x1: inner.x.toFixed(2),
        y1: inner.y.toFixed(2),
        x2: outer.x.toFixed(2),
        y2: outer.y.toFixed(2),
        class: "omen-boundary-line",
      });
    }

    const visible = positions.filter(options.filter || (() => true));
    const points = new Map();
    visible.forEach((position, index) => {
      const radius = typeof options.markerRadius === "function"
        ? options.markerRadius(position, index)
        : options.markerRadius ?? 66 - (index % 2) * 8;
      points.set(position.body, getOmenPoint(position.longitude, radius));
    });

    for (const aspect of options.aspects || []) {
      const first = points.get(aspect.body1);
      const second = points.get(aspect.body2);
      if (!first || !second) continue;
      appendSvg(layer, "line", {
        x1: first.x.toFixed(2),
        y1: first.y.toFixed(2),
        x2: second.x.toFixed(2),
        y2: second.y.toFixed(2),
        class: `omen-aspect-line omen-aspect-${aspect.kind}`,
      });
    }

    if (options.shadowBody && points.has(options.shadowBody)) {
      const point = points.get(options.shadowBody);
      appendSvg(layer, "circle", {
        cx: point.x.toFixed(2),
        cy: point.y.toFixed(2),
        r: 11,
        class: "omen-eclipse-shadow",
      });
    }

    visible.forEach((position) => {
      const point = points.get(position.body);
      const group = createSvgNode("g", { class: "omen-body", "data-body": position.body });
      appendSvg(group, "title", {}, `${BODY_NAMES[position.body]} · ${position.sign} · ${formatAstro(position.degreeInSign)}°`);
      appendSvg(group, "circle", {
        cx: point.x.toFixed(2),
        cy: point.y.toFixed(2),
        r: 3.2,
        class: `omen-body-marker omen-element-${position.element.toLowerCase()}`,
      });
      appendSvg(group, "text", {
        x: point.x.toFixed(2),
        y: (point.y - 5).toFixed(2),
        class: "omen-body-label",
        "text-anchor": "middle",
      }, window.SymbolicAstro.BODY_SHORT[position.body]);
      layer.append(group);
    });

    if (Number.isFinite(options.phaseFraction)) {
      const fraction = Math.max(0, Math.min(1, options.phaseFraction));
      appendSvg(layer, "circle", {
        cx: 100,
        cy: 100,
        r: 42,
        pathLength: 100,
        class: "omen-moon-phase-ring",
        "stroke-dasharray": `${(fraction * 100).toFixed(2)} 100`,
        transform: "rotate(-90 100 100)",
      });
    }

    appendSvg(layer, "circle", { cx: 100, cy: 100, r: 32, class: "omen-wheel-center" });
    appendSvg(layer, "text", {
      x: 100,
      y: 94,
      class: "omen-wheel-center-title",
      "text-anchor": "middle",
    }, options.centerTitle || "–");
    appendSvg(layer, "text", {
      x: 100,
      y: 108,
      class: "omen-wheel-center-subtitle",
      "text-anchor": "middle",
    }, options.centerSubtitle || "");
  }

  function renderPlanetaryWheel(layer, hour) {
    layer.replaceChildren();
    if (!hour.available) {
      appendSvg(layer, "text", {
        x: 100,
        y: 100,
        class: "omen-wheel-empty",
        "text-anchor": "middle",
      }, "Keine Stundendaten");
      return;
    }

    appendSvg(layer, "circle", {
      cx: 100,
      cy: 100,
      r: 88,
      class: `omen-hour-ring ${hour.isDay ? "is-day" : "is-night"}`,
    });
    appendSvg(layer, "circle", { cx: 100, cy: 100, r: 54, class: "omen-zodiac-inner" });
    for (let index = 0; index < 12; index += 1) {
      const inner = getOmenPoint(index * 30, 70);
      const outer = getOmenPoint(index * 30, 88);
      appendSvg(layer, "line", {
        x1: inner.x.toFixed(2),
        y1: inner.y.toFixed(2),
        x2: outer.x.toFixed(2),
        y2: outer.y.toFixed(2),
        class: "omen-zodiac-boundary",
      });
      const label = getOmenPoint(index * 30 + 15, 61);
      appendSvg(layer, "text", {
        ...getSvgPointAttributes(label),
        class: "omen-sign-label",
        "text-anchor": "middle",
        "dominant-baseline": "middle",
      }, String(index + 1));
    }

    const handEnd = getOmenPoint(hour.progress * 360, 72);
    appendSvg(layer, "line", {
      x1: 100,
      y1: 100,
      x2: handEnd.x.toFixed(2),
      y2: handEnd.y.toFixed(2),
      class: "omen-hour-hand",
    });
    appendSvg(layer, "circle", {
      cx: handEnd.x.toFixed(2),
      cy: handEnd.y.toFixed(2),
      r: 4,
      class: "omen-hour-marker",
    });
    appendSvg(layer, "circle", { cx: 100, cy: 100, r: 34, class: "omen-wheel-center" });
    appendSvg(layer, "text", {
      x: 100,
      y: 94,
      class: "omen-wheel-center-title",
      "text-anchor": "middle",
    }, BODY_NAMES[hour.ruler]);
    appendSvg(layer, "text", {
      x: 100,
      y: 108,
      class: "omen-wheel-center-subtitle",
      "text-anchor": "middle",
    }, `${hour.hourNumber}/12 · ${hour.dayNight}`);
    appendSvg(layer, "text", { x: 100, y: 9, class: "omen-hour-edge", "text-anchor": "middle" }, "Start / Ende");
  }

  function renderOmenWheels(model) {
    const symbolic = window.SymbolicAstro;
    const sun = model.positions.find((position) => position.body === "Sun");
    renderZodiacWheel(elements.omenEventsWheel, model.positions, {
      centerTitle: model.theme.elementLeaders.join(" + ") || "Balance",
      centerSubtitle: model.theme.modalityLeaders.join(" + ") || "Balance",
    });
    renderZodiacWheel(elements.omenPositionsWheel, model.positions, {
      centerTitle: sun.sign,
      centerSubtitle: `${formatAstro(sun.degreeInSign)}° · ${sun.decanNumber}. Dekan`,
    });
    renderZodiacWheel(elements.omenAspectsWheel, model.positions, {
      aspects: model.activeAspects.filter((aspect) => aspect.patternActive).slice(0, 10),
      centerTitle: `${model.activeAspects.length} Aspekte`,
      centerSubtitle: `${model.patterns.length} Muster`,
    });

    const voc = model.moon.voidOfCourse;
    renderZodiacWheel(elements.omenMoonWheel, [model.moon.position], {
      boundaries: isValidDate(voc.ingress.time) ? [{ longitude: voc.ingress.targetLongitude }] : [],
      phaseFraction: model.moon.illuminatedFraction,
      centerTitle: `${Math.round(model.moon.illuminatedFraction * 100)} %`,
      centerSubtitle: model.moon.phase.name,
      markerRadius: 66,
    });
    renderPlanetaryWheel(elements.omenRiseSetWheel, model.planetaryHour);

    const eclipse = model.eclipses.next;
    if (eclipse) {
      const eclipseSun = symbolic.getZodiacPosition({ body: "Sun", geo: { longitude: eclipse.sunLongitude } });
      const eclipseMoon = symbolic.getZodiacPosition({ body: "Moon", geo: { longitude: eclipse.moonLongitude } });
      renderZodiacWheel(elements.omenEclipseWheel, [eclipseSun, eclipseMoon], {
        shadowBody: "Moon",
        centerTitle: eclipse.sign,
        centerSubtitle: eclipse.eclipseKindName,
        markerRadius: 66,
      });
    } else {
      elements.omenEclipseWheel.replaceChildren();
    }
  }

  function getOmenAspectTitle(aspect) {
    return `${BODY_NAMES[aspect.body1]}–${BODY_NAMES[aspect.body2]} · ${aspect.aspect}`;
  }

  function getOmenDirection(aspect) {
    return aspect.applying ? "annähernd" : aspect.applying === false ? "entfernend" : "Richtung offen";
  }

  function formatOmenTimestamp(date) {
    return isValidDate(date) ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "–";
  }

  function createOmenViews(model, snapshot) {
    const symbolic = window.SymbolicAstro;
    const views = {};
    const sun = model.positions.find((position) => position.body === "Sun");
    const strongest = model.activeAspects[0] || null;
    const hour = model.planetaryHour;
    const voc = model.moon.voidOfCourse;
    const year = snapshot.time.getUTCFullYear();

    const oracleEffect = [
      ...model.theme.elementLeaders.map((element) => symbolic.ELEMENT_MEANINGS[element]),
      ...model.theme.modalityLeaders.map((modality) => symbolic.MODALITY_MEANINGS[modality]),
      strongest?.meaning,
      hour.available ? `${BODY_NAMES[hour.ruler]}-Stunde: ${symbolic.PLANET_MEANINGS[hour.ruler]}.` : null,
    ].filter(Boolean).join(" ");
    views.events = {
      name: "events",
      stats: [
        { label: "Elemente", value: model.theme.elementLeaders.join(" + ") || "Balance" },
        { label: "Modalitäten", value: model.theme.modalityLeaders.join(" + ") || "Balance" },
        { label: "Sonnenherrscher", value: `${BODY_NAMES[sun.ruler]} · ${sun.sign}` },
        { label: "Aktive Aspekte", value: String(model.activeAspects.length) },
      ],
      trigger: strongest ? {
        title: `${getOmenAspectTitle(strongest)} · ${formatAstro(strongest.orb)}°`,
        detail: `${getOmenDirection(strongest)} · ${strongest.meaning}`,
        active: true,
        kind: strongest.kind,
      } : {
        title: model.nextEvent?.label || "Kein Schwellenereignis",
        detail: "Kein Haupaspekt im konfigurierten Orb; der nächste Engine-Termin bleibt der Trigger.",
        active: Boolean(model.nextEvent),
        kind: "event",
      },
      effect: oracleEffect,
      items: [
        model.nextEvent ? {
          title: "Nächster Schwellen Moment",
          meta: `${model.nextEvent.label}${model.nextEvent.frame ? ` · ${model.nextEvent.frame}` : ""}`,
          date: model.nextEvent.date,
          kind: "event",
        } : null,
        hour.available ? {
          title: "Aktuelle planetare Stunde",
          meta: `${BODY_NAMES[hour.ruler]} · ${hour.dayNight} · ${hour.hourNumber}/12`,
          date: hour.hourEnd,
          kind: "hour",
        } : null,
        {
          title: voc.active ? "Void of Course aktiv" : "Mond vor dem Zeichenwechsel",
          meta: voc.nextAspect
            ? `Nächster Aspekt: ${BODY_NAMES[voc.nextAspect.body]} · ${voc.nextAspect.aspect}`
            : `Nächster Ingress: ${voc.ingress.sign || "nicht verfügbar"}`,
          date: voc.nextEvent.time,
          kind: "moon",
        },
      ].filter(Boolean),
      note: `${model.theme.weighting} Alle Countdowns folgen der Astro-UTC-Skala ${year}; Deutungen sind Unterhaltung, keine Ereignisgarantie.`,
    };

    const nearest = [...model.positions].sort((first, second) => (
      first.nearestBoundary.distance - second.nearestBoundary.distance
    ))[0];
    const thresholdCount = model.positions.filter((position) => (
      position.nearestBoundary.distance <= symbolic.BOUNDARY_ORB
    )).length;
    views.positions = {
      name: "positions",
      stats: [
        { label: "Sonnenzeichen", value: `${sun.sign} · ${formatAstro(sun.degreeInSign)}°` },
        { label: "Sonnen-Dekan", value: `${sun.decanNumber}. · ${BODY_NAMES[sun.decanRuler]}` },
        { label: "Grenzen ≤ 1°", value: String(thresholdCount) },
        {
          label: "Stellium",
          value: String(model.patterns.filter((pattern) => pattern.type === "stellium").length),
        },
      ],
      trigger: {
        title: `${BODY_NAMES[nearest.body]} · ${nearest.nearestBoundary.type}grenze · ${formatAstro(nearest.nearestBoundary.distance)}`,
        detail: `${nearest.sign} · ${nearest.decanNumber}. Dekan · Herrscher ${BODY_NAMES[nearest.ruler]}`,
        active: nearest.nearestBoundary.distance <= symbolic.BOUNDARY_ORB,
        kind: "threshold",
      },
      effect: `${BODY_NAMES[nearest.body]} in ${nearest.sign}: ${nearest.signData.meaning}. Dekanherrscher ${BODY_NAMES[nearest.decanRuler]} steht symbolisch für ${symbolic.PLANET_MEANINGS[nearest.decanRuler]}.`,
      items: model.positions.map((position) => ({
        title: `${BODY_NAMES[position.body]} · ${position.sign} ${formatAstro(position.degreeInSign)}°`,
        meta: `${position.decanNumber}. Dekan · ${BODY_NAMES[position.decanRuler]} · ${position.nearestBoundary.type}grenze ${formatAstro(position.nearestBoundary.distance)}`,
        kind: position.element.toLowerCase(),
      })),
      note: "Tropisch und geozentrisch aus ECT-Längen. Zeichen- und Dekanherrscher folgen der traditionellen Triplizität; Grenzabstände sind Winkel, keine Zeitprognosen.",
    };

    const patternItems = model.patterns.map((pattern) => ({
      title: pattern.name,
      meta: `${pattern.bodies.map((body) => BODY_NAMES[body]).join(" · ")}${pattern.maxOrb === null ? "" : ` · max. Orb ${formatAstro(pattern.maxOrb)}°`}`,
      kind: pattern.type === "grandTrine" || pattern.type === "stellium" ? "harmonic" : "tension",
    }));
    const aspectItems = model.activeAspects.slice(0, 8).map((aspect) => ({
      title: getOmenAspectTitle(aspect),
      meta: `Orb ${formatAstro(aspect.orb)}° · ${getOmenDirection(aspect)} · Limit ${formatAstro(aspect.orbLimit)}°`,
      kind: aspect.kind,
    }));
    views.aspects = {
      name: "aspects",
      stats: [
        { label: "Aktive Aspekte", value: String(model.activeAspects.length) },
        { label: "Annähernd", value: String(model.activeAspects.filter((aspect) => aspect.applying).length) },
        { label: "Muster", value: String(model.patterns.length) },
        { label: "Muster-Orb", value: `≤ ${formatAstro(symbolic.PATTERN_ORB)}°` },
      ],
      trigger: strongest ? {
        title: `${getOmenAspectTitle(strongest)} · ${formatAstro(strongest.orb)}°`,
        detail: `${getOmenDirection(strongest)} · Nächste Stundenposition gegengeprüft`,
        active: true,
        kind: strongest.kind,
      } : {
        title: "Kein aktiver Haupaspekt",
        detail: "Alle Paare liegen außerhalb ihrer konfigurierten Orbs.",
        active: false,
        kind: "theme",
      },
      effect: model.patterns.length > 0
        ? model.patterns.slice(0, 3).map((pattern) => `${pattern.name}: ${pattern.meaning}`).join(" ")
        : strongest?.meaning || "Keine Aspekt- oder Musterdeutung ist derzeit im Orb aktiv.",
      items: [...patternItems, ...aspectItems],
      note: `Orb-Regeln: Sonne/Mond 8°, Merkur bis Saturn 6°, Uranus bis Pluto 4°; für Paare gilt der höhere der beiden Werte. Muster maximal ${symbolic.PATTERN_ORB}°. Annähernd/entfernend wird aus der echten Position +1 h abgeleitet.`,
    };

    views.moon = {
      name: "moon",
      stats: [
        { label: "Zeichen / Dekan", value: `${model.moon.position.sign} · ${model.moon.position.decanNumber}.` },
        { label: "Phase", value: model.moon.phase.name },
        { label: "Beleuchtet", value: formatPercent(model.moon.illuminatedFraction) },
        { label: "Void of Course", value: voc.active ? "aktiv" : "nicht aktiv" },
      ],
      trigger: voc.active ? {
        title: `Void of Course bis ${voc.ingress.sign || "Zeichenwechsel"}`,
        detail: "Keiner der fünf Haupaspekte vor dem Ingress; Quinkunx zählt nicht; symbolisch offene Enden.",
        active: true,
        kind: "moon",
      } : voc.nextAspect ? {
        title: `Mond–${BODY_NAMES[voc.nextAspect.body]} · ${voc.nextAspect.aspect}`,
        detail: "Dieser echte Haupaspekt liegt vor dem nächsten Zeichenwechsel.",
        active: true,
        kind: "moon",
      } : {
        title: `Ingress nach ${voc.ingress.sign || "–"}`,
        detail: voc.definition,
        active: isValidDate(voc.ingress.time),
        kind: "moon",
      },
      effect: `${model.moon.phase.meaning} ${voc.active ? "Void of Course wird symbolisch als Pause vor neuen Verbindungen gelesen." : "Der nächste Haupaspekt bleibt als verbindender Gegenimpuls sichtbar."}`,
      items: [
        {
          title: `Zeichenwechsel nach ${voc.ingress.sign || "–"}`,
          meta: `Ziel ${formatAstro(voc.ingress.targetLongitude)}° · ${voc.ingress.frame}`,
          date: voc.ingress.time,
          kind: "moon",
        },
        voc.nextAspect ? {
          title: `Mond–${BODY_NAMES[voc.nextAspect.body]} · ${voc.nextAspect.aspect}`,
          meta: `Exakter Haupaspekt bei ${voc.nextAspect.aspectTarget}°`,
          date: voc.nextAspect.time,
          kind: "moon",
        } : null,
        {
          title: QUARTER_NAMES[model.moon.nextQuarter.quarter],
          meta: "Nächstes Viertel aus dem bestehenden Mondzyklus",
          date: model.moon.nextQuarter.time,
          kind: "moon",
        },
      ].filter(Boolean),
      note: `${voc.definition} Tropischer Tierkreis; bewusst keine sidandrischen Nakshatras ohne externe Ayanamsa-Quelle.`,
    };

    views.riseset = hour.available ? {
      name: "riseset",
      stats: [
        { label: "Herrscher", value: BODY_NAMES[hour.ruler] },
        { label: "Stunde", value: `${hour.hourNumber} / 12` },
        { label: "Abschnitt", value: hour.dayNight },
        { label: "Stundenfortschritt", value: `${Math.round(hour.hourProgress * 100)} %` },
      ],
      trigger: {
        title: `${BODY_NAMES[hour.nextRuler]} ab der nächsten Stundengrenze`,
        detail: `${hour.dayNight} · Tagesherrscher ${BODY_NAMES[hour.dayRuler]} · ${hour.timeZone}`,
        active: true,
        kind: "hour",
      },
      effect: `${BODY_NAMES[hour.ruler]}: ${symbolic.PLANET_MEANINGS[hour.ruler]}. Der nächste Herrscher ${BODY_NAMES[hour.nextRuler]} steht symbolisch für ${symbolic.PLANET_MEANINGS[hour.nextRuler]}.`,
      items: [
        { title: "Aktuelle Stunde begonnen", meta: BODY_NAMES[hour.ruler], value: formatOmenTimestamp(hour.hourStart), kind: "hour" },
        { title: "Nächster Herrscher", meta: BODY_NAMES[hour.nextRuler], date: hour.hourEnd, kind: "hour" },
        { title: `${hour.dayNight}abschnitt begann`, meta: "Echter Sonnenauf- oder -untergang", value: formatOmenTimestamp(hour.start), kind: "hour" },
        { title: `${hour.dayNight}abschnitt endet`, meta: "Nächste echte Sonnengrenze", date: hour.end, kind: "hour" },
      ],
      note: `${hour.definition} Zeitzone für den Wochentag: ${hour.timeZone}.`,
    } : {
      name: "riseset",
      stats: [{ label: "Status", value: "nicht ableitbar" }],
      trigger: { title: "Fehlende Sonnengrenzen", detail: hour.reason, active: false, kind: "hour" },
      effect: "Ohne vollständige Auf- und Untergänge wird keine planetare Stunde erfunden.",
      items: [],
      note: hour.reason,
    };

    const eclipse = model.eclipses.next;
    views.eclipse = eclipse ? {
      name: "eclipse",
      stats: [
        { label: "Nächstes Event", value: eclipse.label },
        { label: "Zeichen am Peak", value: `${eclipse.sign} · ${formatAstro(eclipse.degreeInSign)}°` },
        { label: "Herrscher", value: BODY_NAMES[eclipse.ruler] },
        { label: "Element", value: eclipse.element },
      ],
      trigger: {
        title: `${eclipse.label} · ${eclipse.eclipseKindName}`,
        detail: `${eclipse.sign} · Peak ${eclipse.peak.toISOString()}`,
        active: true,
        kind: "eclipse",
      },
      effect: `${eclipse.meaning}. Finsternisse werden hier symbolisch als Kulminations- und Wandlungsachsen gelesen, nicht als Garantie künftiger Ereignisse.`,
      items: model.eclipses.events.map((event) => ({
        title: `${event.label} · ${event.sign}`,
        meta: `${event.eclipseKindName} · ${BODY_NAMES[event.ruler]}${event.category === "local" ? ` · ${event.visibleAtPeak ? "Peak sichtbar" : "Peak unter Horizont"}` : ""}`,
        date: event.peak,
        kind: "eclipse",
      })),
      note: "Zeichen aus geozentrischer ekliptikaler Länge am jeweils berechneten Peak. Lokale und globale Sonnenfinsternisse bleiben getrennte Engine-Ereignisse; keine Saros-Zuordnung.",
    } : {
      name: "eclipse",
      stats: [{ label: "Status", value: "kein Peak" }],
      trigger: { title: "Kein Finsternis-Peak verfügbar", detail: "Die Engine lieferte keinen auswertbaren Termin.", active: false, kind: "eclipse" },
      effect: "Es wird kein Finsternis-Fokus ohne echten Peak erzeugt.",
      items: [],
      note: "Keine Saros- oder Katalogwerte ergänzt.",
    };

    return views;
  }

  function getBrowserStorage() {
    try {
      return window.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  function mutateExtendedStore(mutator) {
    try {
      mutator();
      renderExtendedAstro();
    } catch (error) {
      extendedStatus = { kind: "error", text: error && error.message ? error.message : String(error) };
      if (latestExtendedModels) {
        astroExtendedView.render({ ...latestExtendedModels, storeState: astroStore.getState(), status: extendedStatus });
      }
    }
  }

  function changeExtendedSettings(patch) {
    try {
      astroStore.updateSettings(patch);
      if (extendedSettingsRenderPending) {
        return;
      }
      extendedSettingsRenderPending = true;
      window.setTimeout(() => {
        extendedSettingsRenderPending = false;
        renderAstronomy();
      }, 0);
    } catch (error) {
      extendedStatus = { kind: "error", text: error && error.message ? error.message : String(error) };
      renderExtendedAstro();
    }
  }

  function getExtendedCacheKey(snapshot, storeState) {
    return JSON.stringify([
      snapshot.time.toISOString().slice(0, 10),
      storeState.houseSystem,
      storeState.settings.calendarHorizon,
      [...storeState.settings.bodies].sort(),
    ]);
  }

  function yieldToBrowser() {
    return new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  function createExtendedCalendar(snapshot, symbolicModel, houseModel, retroModel, storeState, aspectEvents, ingressEvents) {
    const settings = storeState.settings;
    const types = Object.entries(settings.filters)
      .filter(([type, enabled]) => type !== "declination" && enabled)
      .map(([type]) => type);
    const calendarHouseModel = {
      ...houseModel,
      houseTransits: houseModel.houseTransits.map((transit) => ({
        ...transit,
        house: transit.toHouse,
        title: `${BODY_NAMES[transit.body] || transit.body} → Haus ${transit.toHouse}`,
        detail: `Cusp ${transit.targetLongitude.toFixed(3)}° · Haus ${transit.fromHouse} → ${transit.toHouse} · ${transit.direction}`,
      })),
    };
    return window.AstroDynamics.createTransitCalendar({
      snapshot,
      symbolicModel,
      houseModel: calendarHouseModel,
      retrogradeModel: retroModel,
      aspectEvents,
      ingressEvents,
    }, {
      horizonDays: settings.calendarHorizon,
      types: types.length > 0 ? types : ["__none__"],
      bodies: settings.bodies,
      maxEvents: 100,
    });
  }

  function renderExtendedAstro() {
    if (!latestAstroSnapshot || !latestSymbolicModel) {
      return;
    }
    const snapshot = latestAstroSnapshot;
    const symbolicModel = latestSymbolicModel;
    const storeState = astroStore.getState();
    const settings = storeState.settings;
    const cacheKey = getExtendedCacheKey(snapshot, storeState);
    const heavy = extendedHeavyCache.key === cacheKey ? extendedHeavyCache : null;
    const lightHouseModel = window.AstroHouses.createHouseModel(snapshot, {
      system: storeState.houseSystem,
      includeTransits: false,
    });
    const houseModel = {
      ...lightHouseModel,
      houseTransits: heavy
        ? heavy.houseModel.houseTransits.filter((transit) => transit.time > snapshot.time)
        : [],
    };
    const lightRetroModel = window.AstroDynamics.getRetrogradeModel(snapshot, { includeStations: false });
    const retroModel = {
      ...lightRetroModel,
      bodies: lightRetroModel.bodies.map((entry) => {
        const cached = heavy?.retroModel.bodies.find((candidate) => candidate.body === entry.body);
        const nextStation = cached?.nextStation && cached.nextStation.time > snapshot.time
          ? cached.nextStation
          : null;
        return { ...entry, nextStation };
      }),
    };
    const declinationModel = window.AstroDynamics.getDeclinationAspects(snapshot, {
      orb: settings.declinationOrb,
    });
    const dignitiesModel = window.AstroChart.getEssentialDignities(snapshot.positions, {
      isDay: houseModel.arabianParts.isDay,
    });
    const receptionsModel = window.AstroChart.getReceptions(snapshot.positions);
    const shapeModel = window.AstroChart.getChartShape(snapshot.positions);
    const midpointsModel = window.AstroChart.getMidpoints(snapshot.positions, { orb: 1, limit: 40 });
    const calendarModel = createExtendedCalendar(
      snapshot,
      symbolicModel,
      houseModel,
      retroModel,
      storeState,
      heavy?.aspectEvents || [],
      heavy?.ingressEvents || [],
    );
    const status = !heavy && extendedStatus.kind === "success"
      ? { kind: "info", text: "Konfiguration oder Tag geändert – für neue Stationen und Haustransite Engine-Suchen aktualisieren." }
      : extendedStatus;
    latestExtendedModels = {
      snapshot,
      symbolicModel,
      houseModel,
      retroModel,
      declinationModel,
      calendarModel,
      dignitiesModel,
      receptionsModel,
      shapeModel,
      midpointsModel,
      storeState,
      heavyGeneratedAt: heavy?.generatedAt || null,
    };
    astroExtendedView.render({ ...latestExtendedModels, status });
  }

  async function refreshExtendedSearches() {
    if (extendedRefreshRunning) {
      extendedRefreshAgain = true;
      return;
    }
    if (!latestAstroSnapshot || !latestSymbolicModel) {
      extendedStatus = { kind: "error", text: "Noch kein Astro-Snapshot für Engine-Suchen verfügbar." };
      renderExtendedAstro();
      return;
    }
    extendedRefreshRunning = true;
    const sequence = ++extendedRefreshSequence;
    const snapshot = latestAstroSnapshot;
    const symbolicModel = latestSymbolicModel;
    const storeState = astroStore.getState();
    const cacheKey = getExtendedCacheKey(snapshot, storeState);
    const settings = storeState.settings;
    extendedStatus = { kind: "loading", text: "Engine-Suchen laufen: Haustransite, Stationen, Aspekte und Ingress …" };
    renderExtendedAstro();
    try {
      await yieldToBrowser();
      const houseModel = window.AstroHouses.createHouseModel(snapshot, {
        system: storeState.houseSystem,
        includeTransits: true,
        transitHorizonDays: Math.min(35, settings.calendarHorizon),
      });
      await yieldToBrowser();
      const retroModel = window.AstroDynamics.getRetrogradeModel(snapshot, {
        includeStations: true,
        horizonDays: settings.calendarHorizon,
      });
      await yieldToBrowser();
      const aspectEvents = window.AstroDynamics.findNextAspectEvents(snapshot, {
        horizonDays: settings.calendarHorizon,
        bodies: settings.bodies,
      });
      await yieldToBrowser();
      const ingressEvents = window.AstroDynamics.findNextIngressEvents(snapshot, {
        horizonDays: settings.calendarHorizon,
        bodies: settings.bodies,
      });
      if (sequence !== extendedRefreshSequence) {
        return;
      }
      extendedHeavyCache.key = cacheKey;
      extendedHeavyCache.generatedAt = snapshot.time;
      extendedHeavyCache.houseModel = houseModel;
      extendedHeavyCache.retroModel = retroModel;
      extendedHeavyCache.aspectEvents = aspectEvents;
      extendedHeavyCache.ingressEvents = ingressEvents;
      if (cacheKey !== getExtendedCacheKey(latestAstroSnapshot, astroStore.getState())) {
        extendedRefreshAgain = true;
      }
      extendedStatus = {
        kind: "success",
        text: `Suchlauf ${snapshot.time.toISOString().slice(0, 16).replace("T", " ")} UTC · ${aspectEvents.length + ingressEvents.length + retroModel.bodies.filter((entry) => entry.nextStation).length + houseModel.houseTransits.length} Engine-Events.`,
      };
    } catch (error) {
      extendedStatus = { kind: "error", text: `Engine-Suchen fehlgeschlagen: ${error && error.message ? error.message : String(error)}` };
      console.error(error);
    } finally {
      extendedRefreshRunning = false;
      renderExtendedAstro();
      if (extendedRefreshAgain) {
        extendedRefreshAgain = false;
        refreshExtendedSearches();
      }
    }
  }

  function renderSymbolicAstro(snapshot) {
    symbolicCountdowns.length = 0;
    const settings = astroStore.getState().settings;
    const model = window.SymbolicAstro.createSymbolicSnapshot(snapshot, {
      timeZone: window.AstroData.LOCATION.timeZone,
      orbScale: settings.orbScale,
      maxOrb: settings.maxOrb,
    });
    const views = createOmenViews(model, snapshot);

    renderOmenContent(elements.omenEventsContent, views.events);
    renderOmenContent(elements.omenPositionsContent, views.positions);
    renderOmenContent(elements.omenAspectsContent, views.aspects);
    renderOmenContent(elements.omenMoonContent, views.moon);
    renderOmenContent(elements.omenRiseSetContent, views.riseset);
    renderOmenContent(elements.omenEclipseContent, views.eclipse);
    renderOmenWheels(model);
    return model;
  }

  function renderAstronomy() {
    try {
      const astroDate = window.AstroData.getAstroDate(new Date());
      const snapshot = window.AstroData.getAstronomySnapshot(astroDate, astroObserver);
      latestAstroSnapshot = snapshot;
      const previousSample = previousAstroSample;
      renderPositions(snapshot.positions, previousSample);
      renderAstroOverview(snapshot, previousSample);
      renderAspects(snapshot.aspects);
      renderMoon(snapshot.moon);
      renderRiseSet(snapshot.riseSet);
      renderEclipses(snapshot);
      renderAstroTimeline(snapshot);
      const symbolicModel = renderSymbolicAstro(snapshot);
      latestSymbolicModel = symbolicModel;
      renderAstroOrbits(symbolicModel);
      resolveAstroBets();
      renderExtendedAstro();
      previousAstroSample = { time: snapshot.time, positions: snapshot.positions };
      elements.astroTime.textContent = `${snapshot.time.toISOString()} · ${eventFormatter.format(snapshot.time)}`;
      renderCountdowns();
      cycleHook("astro");
      elements.astroError.hidden = true;
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      elements.astroError.textContent = `Astro-Daten nicht verfügbar: ${message}`;
      elements.astroError.hidden = false;
      console.error(error);
    }
  }

  function getActiveAstroSvg() {
    const active = document.querySelector("[data-astro-view][data-active='true']");
    const activeSvg = active?.querySelector?.("svg");
    if (activeSvg) {
      return activeSvg;
    }
    const previous = document.querySelector(`[data-astro-view="${lastAstroSvgView}"]`);
    return previous?.querySelector?.("svg") || null;
  }

  function cloneSvgWithInlineStyles(svg) {
    const clone = svg.cloneNode(true);
    const originals = [svg, ...svg.querySelectorAll("*")];
    const clones = [clone, ...clone.querySelectorAll("*")];
    const properties = [
      "color", "fill", "fill-opacity", "stroke", "stroke-opacity", "stroke-width",
      "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "display",
      "visibility", "font-family", "font-size", "font-weight", "text-anchor",
      "dominant-baseline", "paint-order", "filter",
    ];
    originals.forEach((original, index) => {
      const computed = window.getComputedStyle(original);
      const target = clones[index];
      for (const property of properties) {
        const value = computed.getPropertyValue(property);
        if (value) {
          target.style.setProperty(property, value, computed.getPropertyPriority(property));
        }
      }
    });
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const viewBox = (svg.getAttribute("viewBox") || "0 0 200 200").trim().split(/[ ,]+/).map(Number);
    const width = 1600;
    const height = Math.max(1, Math.round(width * viewBox[3] / viewBox[2]));
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    return { clone, width, height };
  }

  function syncHandLengths() {
    const lengths = window.ClockMath.HAND_LENGTHS;
    elements.hourHand.setAttribute("y2", String(100 - lengths.hour));
    elements.minuteHand.setAttribute("y2", String(100 - lengths.minute));
    elements.secondHand.setAttribute("y2", String(100 - lengths.second));
  }

  function spawnStartingFormation() {
    const count = window.BattleGame.getStartingFighterCount(new Date().getSeconds());
    for (let index = 0; index < 12; index += 1) {
      battleGame.spawn("second", index, count);
      battleGame.spawn("minute", index, 1, true);
      battleGame.spawn("hour", index, 1, true);
    }
  }

  function spawnTimedReinforcements(timestamp) {
    if (lastReinforcementTimestamp === null) {
      lastReinforcementTimestamp = timestamp;
      return;
    }
    const previous = lastReinforcementTimestamp;
    lastReinforcementTimestamp = timestamp;
    if (timestamp <= previous) {
      return;
    }
    const tankInterval = Math.floor(timestamp / 60);
    if (tankInterval > Math.floor(previous / 60)) {
      battleGame.spawn("minute", tankInterval % 12, 1);
    }
    const planeInterval = Math.floor(timestamp / 300);
    if (planeInterval > Math.floor(previous / 300)) {
      battleGame.spawn("hour", planeInterval % 12, 1);
    }
  }

  function renderBattleView() {
    battleView.render(battleGame.getSnapshot());
  }

  function renderCruiserView() {
    cruiserView.render(window.CruiserGame.getSnapshot(cruiserState));
  }

  // Cruiser-"Runden" (20 s Echtzeit) zaehlen fuer die Auto-Verlust-Wette.
  let cruiserRoundClock = 0;
  let cruiserRound = 0;

  // Cruiser-Ereignisse in die anderen Apps einspeisen: Betting
  // (Rueckkehr, Datenmenge, Auto-Verlust) und Rennen-Stimmung.
  function processCruiserEvents(events) {
    const now = Math.floor(Date.now() / 1000);
    for (const event of events) {
      if (event.kind === "dump" && event.amount > 0) {
        bettingCarNames = Object.fromEntries(cruiserState.cars.map((car) => [car.id, car.name]));
        bettingStore.resolveEvent("traffic-first", now, { carIds: [event.carId], labels: bettingCarNames });
        if (bettingStore.hasOpen("cruiser-dump-amount")) {
          bettingStore.resolveEvent("cruiser-dump-amount", now, { amount: event.amount });
        }
        // Cross-App: Cruiser-Daten heizen die Stimmung im Rennen an.
        window.RaceGame.boostPopularity(raceGame, 0.02);
        cycleHook("traffic");
      } else if (event.kind === "loss") {
        if (bettingStore.hasOpen("cruiser-car-loss")) {
          bettingStore.resolveEvent("cruiser-car-loss", now, {
            kind: "loss",
            carId: event.carId,
            carName: event.carName,
          });
        }
      }
    }
  }

  function renderRatAimView() {
    const snapshot = window.RatAim.getSnapshot(ratAimGame);
    ratAimView.render(snapshot);
    if (ratAim3D) {
      ratAim3D.render(snapshot, ratAimView.getShotFrame());
    }
  }

  function renderRaceView() {
    const snapshot = window.RaceGame.getSnapshot(raceGame);
    // Cross-App: Rennende -> Siegesrausch tankt die Cruiser auf.
    if (lastRacePhaseSeen !== null
      && snapshot.phase === "finished"
      && lastRacePhaseSeen !== "finished"
      && snapshot.winner) {
      window.CruiserGame.applyBoost(cruiserState, 10);
      renderCruiserView();
      cycleHook("race");
    }
    lastRacePhaseSeen = snapshot.phase;
    raceView.render(snapshot);
    if (race3D) {
      race3D.render(snapshot);
    }
  }

  function renderKillCoinView() {
    killCoinView.render(window.KillCoinGame.getSnapshot(killCoinGame, Date.now() / 1000));
  }

  function animateClock() {
    const frameAt = Date.now();
    battleGame.updatePrimeClock(frameAt / 1000);
    const delta = lastBattleFrameAt === null
      ? 0
      : Math.max(0, (frameAt - lastBattleFrameAt) / 1000);
    lastBattleFrameAt = frameAt;
    renderClock();
    if (delta > 0) {
      battleGame.update(Math.min(delta, 1));
      window.RatAim.update(ratAimGame, Math.min(delta, 0.25));
      const shotsNow = ratAimGame.totalShots || 0;
      if (shotsNow < ratShotSeen) {
        ratShotSeen = shotsNow;
        ratShotAcc = 0;
      }
      ratShotAcc += shotsNow - ratShotSeen;
      ratShotSeen = shotsNow;
      while (ratShotAcc >= 4) {
        ratShotAcc -= 4;
        cycleHook("rat-aim");
      }
      window.RaceGame.update(raceGame, Math.min(delta, 0.25));
      const cruiserDelta = Math.min(delta, 0.25);
      const cruiserEvents = window.CruiserGame.update(cruiserState, cruiserDelta, Math.random);
      if (cruiserEvents.length > 0) {
        processCruiserEvents(cruiserEvents);
      }
      cruiserRoundClock += cruiserDelta;
      if (cruiserRoundClock >= 20) {
        cruiserRoundClock -= 20;
        cruiserRound += 1;
        if (bettingStore.hasOpen("cruiser-car-loss")) {
          bettingStore.resolveEvent("cruiser-car-loss", Math.floor(frameAt / 1000), { kind: "round", round: cruiserRound });
        }
      }
    }
    if (lastBattleRenderAt === null || frameAt - lastBattleRenderAt >= 80) {
      renderBattleView();
      renderRatAimView();
      renderRaceView();
      renderKillCoinView();
      renderCruiserView();
      syncBetting(Math.floor(frameAt / 1000));
      lastBattleRenderAt = frameAt;
    }
    window.requestAnimationFrame(animateClock);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      tick();
      renderClock();
    }
  });

  buildPatchLockPanels();
  loadGameTexts();
  // Start aufraeumen: Dreh und Picks werden nicht persistiert — zurueckgebliebene
  // Kabel und offene Wetten aus der letzten Session gehoeren zu einem verlorenen Dreh.
  const refundedScribs = bettingStore.refundOpenBets();
  syncSlotCables();
  renderSlot();
  if (refundedScribs > 0) {
    showBettingMessage(`Neustart: Offene Wetten aus der letzten Session erstattet (+${refundedScribs} Scribs). Erst drehen, dann wettet der SLOT BOT.`);
  }
  setupPageRouter();
  setupPatchBar();
  setupKutteConfirm();
  // Prime-Time: zwei Tabs — "Uhr & Stats" (Uhr + alle Stats) und "Battle" (Bot-Kampf).
  setupTabSwitcher(
    "[data-prime-target]",
    "[data-prime-view]",
    "primeTarget",
    "primeView",
    "time",
    (name) => {
      const stage = document.querySelector(".dashboard-stage");
      if (stage) {
        stage.dataset.primeTab = name;
      }
    },
  );
  setupTabSwitcher(
    "[data-astro-target]",
    "[data-astro-view]",
    "astroTarget",
    "astroView",
    "orbits",
    applyAstroSubTabs,
  );
  setupAstroSubTabs();
  renderSpeedConstants();
  syncHandLengths();
  spawnStartingFormation();
  updateBattlePrimeTimer(Math.floor(Date.now() / 1000));
  renderBattleView();
  renderCruiserView();
  renderRatAimView();
  renderRaceView();
  buildCombinedTable();
  renderPassageSummary();
  // Test-Behelf: ?scribs=N in der URL laedt N zusaetzliche Scribs auf das
  // Guthaben (z. B. index.html?scribs=100000) — ohne Wett-Verlaufseintrag,
  // damit sich Wettbuero und Bot mit mehr Kapital testen lassen.
  // Bewusst ohne URLSearchParams geparst (fehlt im Test-Sandbox).
  const scribsSearch = typeof window.location.search === "string" ? window.location.search : "";
  const scribsMatch = /[?&]scribs=(\d+)/.exec(scribsSearch);
  if (scribsMatch) {
    bettingStore.earnScribs(Math.floor(Number(scribsMatch[1])));
  }
  // Test-Sandbox: Bei 0 Scribs beim Laden gibt es automatisch 10.000
  // Spielgeld, damit Wettbuero und Bot weiter getestet werden koennen
  // (der Bot wettet im Dauerbetrieb sonst das Guthaben leer).
  if (bettingStore.getState().balance < 1) {
    bettingStore.earnScribs(10000);
    showBettingMessage("Bei 0 Scribs: 10.000 Spielgeld gutgeschrieben — viel Spaß beim Testen.");
  }
  bettingStore.loadMarkets(Math.floor(Date.now() / 1000));
  syncPatchBar();
  renderSlot();
  syncBetting(Math.floor(Date.now() / 1000));
  tick();
  renderClock();
  renderPrimeHistory();
  renderAstronomy();
  decorateCycleNav();
  renderCycleDay();
  renderCycleTracker();
  window.setInterval(tick, 200);
  window.setInterval(renderAstronomy, 60_000);
  window.setInterval(saveCruiserState, 10_000);
  window.requestAnimationFrame(animateClock);
})();
