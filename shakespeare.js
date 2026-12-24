(function attachShakespeare(root, factory) {
  if (typeof module === "object" && module.exports) {
    // Node: Wörterbuch direkt mitladen, damit Tests nicht auf die
    // Lade-Reihenfolge angewiesen sind.
    module.exports = factory(require("./shakespeare-woerterbuch.js"));
    return;
  }
  root.ShakespeareGame = factory(root.ShakespeareWoerterbuch || null);
})(typeof globalThis !== "undefined" ? globalThis : this, function createShakespeareModule(externalDict) {
  "use strict";

  // Shakespeare Monkey: Fuenf Affen hämmern im Pentagramm acht Buchstaben
  // pro Sekunde in die Tastatur. Nach jedem Zeichen wird die Kette gegen das
  // Woerterbuch geprueft — nur Suffixe der Kette koennen ein Wort ergeben.
  // Die Zeit zwischen zwei Woertern wird gemessen und ist der Wettgegenstand.
  // Geprueft wird gegen die Vereinigung des eingebauten Ritual-Wortschatzes
  // und des grossen Woerterbuchs (shakespeare-woerterbuch.js).

  const LETTER_INTERVAL = 0.125; // Sekunden pro Buchstabe (8 Buchstaben/s)
  const MIN_WORD_LENGTH = 3;
  const CHAIN_LIMIT = 6000; // sichtbarer Stream-Puffer (bildschirmfüllende Historie)
  const MAX_CATCHUP = 40; // max. Buchstaben pro Tick (gegen Bursts)
  const MONKEY_COUNT = 5; // Affen am Pentagramm (round-robin Tipp-Zuordnung)

  // Haeufigkeitsgewichtete Buchstaben (deutsche Sprachstatistik, A-Z plus
  // Umlaute; Gewichte der Umlaute aus den Häufigkeiten im Shakespeare-Korpus,
  // an E=22 gespiegelt). ß wird als SS geschrieben und braucht keinen eigenen
  // Buchstaben im Pool.
  const LETTER_WEIGHTS = Object.freeze([
    ["E", 22.0], ["N", 13.0], ["I", 10.0], ["S", 9.5], ["R", 9.0], ["A", 8.5],
    ["T", 8.0], ["D", 6.5], ["H", 6.0], ["U", 5.5], ["L", 5.0], ["C", 3.6],
    ["G", 3.4], ["M", 2.8], ["O", 2.8], ["B", 2.0], ["W", 2.0], ["F", 1.7],
    ["K", 1.4], ["Z", 1.1], ["Ü", 0.95], ["P", 0.8], ["Ä", 0.8], ["V", 0.7],
    ["Ö", 0.55], ["J", 0.3], ["Y", 0.2], ["X", 0.1], ["Q", 0.05],
  ]);

  // Woerterbuch: haeufige deutsche Woerter ab 3 Buchstaben plus düstere
  // Ritual-Begriffe. Der Built-in-Schatz bleibt bewusst A-Z (SS-Schreibung);
  // Umlaut-Wörter kommen aus dem grossen Woerterbuch (shakespeare-woerterbuch.js).
  const WORD_SOURCE = `
    und oder aber den dem des der die das ist sind war
    waren sein seine ihre ihr uns euch ihn ihm ihnen wir ich
    sie man ein eine einen einem einer eines kein keine nicht auch
    noch nur schon immer nie oft manche jeder jedes alle alles viel
    wenig mehr meist gross klein lang kurz neu alt jung gut schnell
    langsam stark schwach weich hart warm kalt hell dunkel rot blau gelb
    schwarz weiss grau gehen kommen laufen rennen springen fallen stehen sitzen liegen
    schlafen wachen essen trinken sehen sagen fragen denken wissen glauben hoffen lieben
    hassen sterben leben atmen schreien lachen weinen brennen schliessen schlagen treffen werfen
    fangen halten lassen machen tun geben nehmen bringen holen suchen finden verlieren
    gewinnen zahlen kaufen verkaufen arbeiten spielen lesen schreiben zeichnen singen tanzen siegen
    haus fenster tisch stuhl bett nacht tag morgen abend stunde minute sekunde
    zeit uhr jahr monat woche sonne mond stern himmel welt erde feuer
    wasser luft wind sturm regen schnee eis blitz donner wald baum blatt
    blume gras berg tal fluss see meer strand weg strasse stadt dorf
    land prinz ritter burg turm brunnen schatten licht flamme glut asche rauch
    staub knochen blut seele geist teufel satan fluch segen ritual opfer altar
    kerze kreuz zeichen runen buch stab wort sprache schrift papier feder tinte
    affe tastatur buchstab kette titel theater drama held schurke narr kopf hand
    fuss arm bein aug ohr nase mund zahn haar bart herz haut
    fleisch hund katze maus ratte vogel fisch pferd kuh schwein schaf ziege
    wolf fuchs tiger schlange spinne frosch eule rabe fledermaus tot phantom zombie
    vampir werwolf verflucht verdammt finster wild rasend gierig neidisch stumm taub blind
    lahm krank gesund laut leise mutig feige treu falsch wahr recht unrecht
    reich froh traurig zornig sanft zahm frei gefangen offen geschlossen nah fern
    hier dort oben unten links rechts vorder hinten innen aussen zusammen allein
    paar gruppe herd rudel staat volk imperium ordnung chaos kreis sternbild magie
    zauber hexerei zauberstab zauberbuch grimoire pentakel sigille hat hof hut los mut
    not tor weh zug abt axt bus ruf ehre eil elch ende
    erbe esel fach feld fels fest fett flug gab gabe geld glas
    grab grimm gurke hahn halm hang hase hass heft heil heim hirsch
    hitze hoch holz honig horn hymne insel jagd kaiser kalb kamm kampf
    kanne karte kauf keim kind kino kuss klaue kleid knie knopf knoten
    kohle komma kraft krebs krieg krone kuchen kugel kunst kurs lage lamm
    lauf leder leer leib leid lob loch lohn luchs lust macht magen
    mal mann marke markt mars masse matte maul mehl mein menge messer
    metall moor mutter nadel name narbe nass nebel neck neid nerv
    netz oase ochse ort osten pass pfad pfund pfote post preis punkt
    quelle quirl rache raum reif reihe reis rente rest rinne robe rolle
    ruhe runde saat sack saft sage salon salz samen sand satz schatz
    schiff schlaf schock schule segel seide seil seite senf serie sekt selbst
    signal silber sommer sorte spass spiel spitze stall stein stelle stift still
    stimme stoff stolz strom stufe suche sumpf tanz tasse tat taube tee
    tempel text tier tod toll ton traum treue trick trupp tuch tulpe
    tunnel ufer umweg union unter ursache vater vers vieh waage waffe wagen
    wahl wall wand wange warte weben wein weise wende werk wesen wie
    wiese wille wirt witz wohl wolke wolle wunder wurzel zahl zank ziel
    zins zorn zweck aal aas akt alm amt ast auf aus bar
    bau elf ell fit fix gas gar gen gott grad grob grund
    gurt guss hades halt hauch haupt herr hirn hohn horror hosen hotel
    band bank blick block blond bock boden bogen boje bombe brand braut
    brief brut bud bund butter darm decke deck doch
    rund wird werden wurde habe haben wenn als dann nach von vom zum zur
    mit was wer wes wem wann warum wieso bist dein deine kann kannst muss
    musst soll sollt will willst mag darf gehst geht steht liegt tut gibt
    nimmt sagt sieht glaubt denkt wusste liebt hasst kommt kam tust
  `.trim().split(/\s+/)
    .map((word) => word.toUpperCase())
    .filter((word) => /^[A-Z]{3,12}$/.test(word));

  // Vereinigung: eingebauter Ritual-Wortschatz plus grosses Woerterbuch
  // (31k+ Woerter, z. B. SEI, GLAS, RUND). Ohne externes Wörterbuch
  // (Browser ohne Script-Tag) gilt nur der eingebaute Schatz.
  const EXTERNAL_WORDS = externalDict && Array.isArray(externalDict.WORDS)
    ? externalDict.WORDS
    : [];
  const DICTIONARY = Object.freeze([...new Set([...WORD_SOURCE, ...EXTERNAL_WORDS])]);
  const WORD_SET = new Set(DICTIONARY);
  const MAX_WORD_LENGTH = DICTIONARY.reduce((max, word) => Math.max(max, word.length), MIN_WORD_LENGTH);

  // Kumulative Gewichte fuer den gewichteten Buchstabenwurf.
  const CUMULATIVE_WEIGHTS = [];
  let totalWeight = 0;
  for (const [letter, weight] of LETTER_WEIGHTS) {
    totalWeight += weight;
    CUMULATIVE_WEIGHTS.push([letter, totalWeight]);
  }

  function pickLetter(random) {
    const roll = random() * totalWeight;
    for (const [letter, limit] of CUMULATIVE_WEIGHTS) {
      if (roll < limit) {
        return letter;
      }
    }
    return CUMULATIVE_WEIGHTS[CUMULATIVE_WEIGHTS.length - 1][0];
  }

  function createShakespeareGame(random = Math.random) {
    const state = {
      random,
      startedAt: null,
      lastLetterAt: null,
      letterCount: 0,
      stream: [], // { letter, word, monkey } — word gesetzt, wenn Teil eines gefundenen Worts
      buffer: [], // Suffix-Puffer seit letztem Wort (fuer das Matching)
      lastWord: null, // { word, at, gap, byMonkey }
      wordCount: 0,
      gaps: [], // Sekunden zwischen aufeinanderfolgenden Woertern
      pending: [], // frisch erzeugte Buchstaben seit letztem Snapshot ({ letter, monkey }, fuer Flug-Animation)
      monkeyStats: Array.from({ length: MONKEY_COUNT }, () => ({
        letters: 0, // getippte Buchstaben
        wordLetters: 0, // Buchstaben, die in gefundenen Woertern landeten
        wordsCompleted: 0, // Woerter, deren letzter Buchstabe von diesem Affen kam
        wordsContributed: 0, // Woerter, zu denen dieser Affe mindestens einen Buchstaben beisteuerte
      })),
      wordsSeen: new Map(), // Wort -> Anzahl (fuer verschiedene Woerter)
      umlautHits: 0, // gefundene Woerter mit Ä/Ö/Ü
      recentWords: [], // letzte gefundene Woerter ({ word, gap }), max. 5
      longestWord: null,
    };
    return state;
  }

  // Erkennungs-Kontingent pro Wort: einfache kurze Woerter werden nur eine
  // begrenzte Zahl von Malen erkannt — danach wartet der Stream auf
  // laengere, seltenere Woerter. Lange Woerter (ab 8 Buchstaben) haben
  // kein Limit.
  function wordQuota(word) {
    if (word.length <= 4) {
      return 3;
    }
    if (word.length <= 7) {
      return 10;
    }
    return Infinity;
  }

  // Prueft den Puffer gegen das Woerterbuch: longest Suffix zuerst.
  // Ist beim longest Match das Kontingent erschoepft (wordsSeen), wird
  // null geliefert — kein Fallback auf kuerzere Woerter, der Stream
  // wartet auf ein laengeres Wort.
  function matchWord(buffer, wordsSeen) {
    const maxLength = Math.min(buffer.length, MAX_WORD_LENGTH);
    for (let length = maxLength; length >= MIN_WORD_LENGTH; length -= 1) {
      const candidate = buffer.slice(buffer.length - length).join("");
      if (WORD_SET.has(candidate)) {
        if (wordsSeen && (wordsSeen.get(candidate) || 0) >= wordQuota(candidate)) {
          return null;
        }
        return candidate;
      }
    }
    return null;
  }

  function pushLetter(state, timestamp) {
    // Round-robin: jeder Affe tippt jeden fuenften Buchstaben. Bewusst ohne
    // zusaetzlichen RNG-Wurf, damit die Buchstabenfolge deterministisch bleibt.
    const monkey = state.letterCount % MONKEY_COUNT;
    const letter = pickLetter(state.random);
    state.letterCount += 1;
    state.stream.push({ letter, word: null, monkey });
    if (state.stream.length > CHAIN_LIMIT) {
      state.stream.shift();
    }
    state.buffer.push(letter);
    if (state.buffer.length > MAX_WORD_LENGTH) {
      state.buffer.shift();
    }
    state.pending.push({ letter, monkey });
    state.monkeyStats[monkey].letters += 1;

    const word = matchWord(state.buffer, state.wordsSeen);
    if (!word) {
      return null;
    }
    // Wort gefunden: die letzten `word.length` Stream-Token markieren,
    // Puffer leeren (keine Doppel-Ausloesung), Event mit Zeitmessung.
    const marked = state.stream.slice(state.stream.length - word.length);
    for (const token of marked) {
      token.word = word;
      state.monkeyStats[token.monkey].wordLetters += 1;
    }
    // Jeder Affe, der mindestens einen Buchstaben des Wortes tippte,
    // hat zu diesem Wort beigetragen (Quote siehe View).
    for (const monkey of new Set(marked.map((token) => token.monkey))) {
      state.monkeyStats[monkey].wordsContributed += 1;
    }
    const byMonkey = marked[marked.length - 1].monkey;
    state.monkeyStats[byMonkey].wordsCompleted += 1;
    state.wordsSeen.set(word, (state.wordsSeen.get(word) || 0) + 1);
    if (/[ÄÖÜ]/.test(word)) {
      state.umlautHits += 1;
    }
    if (!state.longestWord || word.length > state.longestWord.length) {
      state.longestWord = word;
    }
    const previousAt = state.lastWord ? state.lastWord.at : state.startedAt;
    const gap = Math.max(0, Math.round((timestamp - previousAt) * 10) / 10);
    const event = { word, at: timestamp, gap, byMonkey };
    state.recentWords.unshift({ word, gap });
    if (state.recentWords.length > 5) {
      state.recentWords.pop();
    }
    state.lastWord = event;
    state.wordCount += 1;
    state.gaps.push(gap);
    state.buffer = [];
    return event;
  }

  // Erzeugt alle LETTER_INTERVAL Sekunden einen Buchstaben; liefert Wort-Events zurueck.
  function tick(state, timestamp) {
    if (!Number.isFinite(timestamp)) {
      return [];
    }
    if (state.startedAt === null) {
      state.startedAt = timestamp;
      state.lastLetterAt = timestamp;
      return [];
    }
    const due = Math.floor((timestamp - state.lastLetterAt) / LETTER_INTERVAL);
    if (due < 1) {
      return [];
    }
    const count = Math.min(due, MAX_CATCHUP);
    const events = [];
    for (let index = 0; index < count; index += 1) {
      state.lastLetterAt += LETTER_INTERVAL;
      const event = pushLetter(state, state.lastLetterAt);
      if (event) {
        events.push(event);
      }
    }
    return events;
  }

  function averageGap(state) {
    if (state.gaps.length === 0) {
      return null;
    }
    const sum = state.gaps.reduce((total, gap) => total + gap, 0);
    return Math.round((sum / state.gaps.length) * 10) / 10;
  }

  function getSnapshot(state, now) {
    const lastAt = state.lastWord ? state.lastWord.at : state.startedAt;
    return {
      stream: state.stream.slice(-CHAIN_LIMIT),
      pending: state.pending.splice(0, state.pending.length),
      lastWord: state.lastWord,
      wordCount: state.wordCount,
      letterCount: state.letterCount,
      averageGap: averageGap(state),
      lastGap: state.lastWord ? state.lastWord.gap : null,
      secondsSinceWord: Number.isFinite(now) && Number.isFinite(lastAt)
        ? Math.max(0, Math.floor(now - lastAt))
        : 0,
      buffer: state.buffer.join(""),
      distinctWords: state.wordsSeen.size,
      longestWord: state.longestWord,
      umlautHits: state.umlautHits,
      recentWords: state.recentWords.map((entry) => ({ ...entry })),
      topWords: [...state.wordsSeen.entries()]
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, 5),
      wordsPerMinute:
        state.startedAt !== null && Number.isFinite(now) && now > state.startedAt
          ? Math.round((state.wordCount / ((now - state.startedAt) / 60)) * 10) / 10
          : null,
      monkeyStats: state.monkeyStats.map((stats) => ({ ...stats })),
    };
  }

  return {
    LETTER_INTERVAL,
    MIN_WORD_LENGTH,
    MAX_WORD_LENGTH,
    CHAIN_LIMIT,
    MONKEY_COUNT,
    LETTER_WEIGHTS,
    DICTIONARY,
    WORD_SET,
    createShakespeareGame,
    tick,
    pushLetter,
    matchWord,
    wordQuota,
    getSnapshot,
    averageGap,
    pickLetter,
  };
});
