const test = require("node:test");
const assert = require("node:assert/strict");
const SymbolicAstro = require("../symbolic-astro.js");
const AstroFortune = require("../astro-fortune.js");

function fakeModel(overrides = {}) {
  return {
    positions: [
      { body: "Sun", longitude: 15.5, sign: "Widder", signData: SymbolicAstro.SIGNS[0], element: "Feuer", modality: "Kardinal" },
      { body: "Moon", longitude: 44.2, sign: "Stier", signData: SymbolicAstro.SIGNS[1], element: "Erde", modality: "Fix" },
      { body: "Mars", longitude: 105.1, sign: "Krebs", signData: SymbolicAstro.SIGNS[3], element: "Wasser", modality: "Kardinal" },
      { body: "Venus", longitude: 22.1, sign: "Widder", signData: SymbolicAstro.SIGNS[0], element: "Feuer", modality: "Kardinal" },
    ],
    activeAspects: [
      { body1: "Sun", body2: "Moon", aspect: "Sextil", orb: 1.2, active: true },
      { body1: "Sun", body2: "Mars", aspect: "Quadrat", orb: 0.4, active: true },
    ],
    patterns: [{ type: "stellium", name: "Stellium", bodies: ["Sun", "Moon", "Venus"] }],
    theme: { elementLeaders: ["Feuer"], modalityLeaders: ["Kardinal"] },
    moon: {
      phase: { index: 0, name: "Neumond", meaning: "Symbolischer Neuanfang." },
      voidOfCourse: { active: true },
    },
    planetaryHour: { available: true, ruler: "Mars" },
    nextEvent: { label: "Vollmond", date: new Date(0) },
    ...overrides,
  };
}

test("Katalog enthaelt ueber tausend kombinatorische Vorhersage-Bausteine", () => {
  const catalog = AstroFortune.buildFortuneCatalog();
  assert.ok(catalog.length > 1000, `Kataloggroesse ${catalog.length}`);
  const kinds = new Set(catalog.map((entry) => entry.kind));
  for (const kind of ["sign", "aspect", "phase", "hour", "pattern", "voc"]) {
    assert.ok(kinds.has(kind), `Art ${kind} vorhanden`);
  }
  const keys = new Set(catalog.map((entry) => entry.key));
  assert.equal(keys.size, catalog.length, "Keys sind eindeutig");
  // 10 Planeten x 12 Zeichen x 3 Varianten = 360 Zeichen-Bausteine.
  assert.equal(catalog.filter((entry) => entry.kind === "sign").length, 360);
  // 45 Paare x 6 Aspekte x 3 Varianten = 810 Aspekt-Bausteine.
  assert.equal(catalog.filter((entry) => entry.kind === "aspect").length, 810);
  for (const entry of catalog) {
    assert.ok(entry.text.length > 20, `Text gefuellt: ${entry.key}`);
    assert.doesNotMatch(entry.text, /\{\w+\}/, `keine Platzhalter uebrig: ${entry.key}`);
  }
});

test("matchFortune ruft passende Bausteine zur Konstellation ab", () => {
  const catalog = AstroFortune.buildFortuneCatalog();
  const { matched } = AstroFortune.matchFortune(catalog, fakeModel());
  const kinds = matched.map((entry) => entry.kind);
  assert.ok(kinds.includes("aspect"), "aktive Aspekte gematcht");
  assert.ok(kinds.includes("phase"), "Mondphase gematcht");
  assert.ok(kinds.includes("voc"), "Void of Course gematcht");
  assert.ok(kinds.includes("sign"), "Planeten im Zeichen gematcht");
  assert.ok(kinds.includes("hour"), "Planetenstunde gematcht");
  assert.ok(kinds.includes("pattern"), "Muster gematcht");
  // Der engste Aspekt (Orb 0,4) hat das hoechste Gewicht.
  const aspects = matched.filter((entry) => entry.kind === "aspect");
  assert.equal(aspects[0].orb, 0.4);
  assert.match(aspects[0].key, /Quadrat/);
});

test("matchFortune ignoriert inaktive Aspekte und nicht verfuegbare Stunden", () => {
  const catalog = AstroFortune.buildFortuneCatalog();
  const model = fakeModel({
    activeAspects: [],
    planetaryHour: { available: false },
    moon: { phase: { index: 4, name: "Vollmond", meaning: "Kulmination." }, voidOfCourse: { active: false } },
    patterns: [],
  });
  const { matched } = AstroFortune.matchFortune(catalog, model);
  assert.equal(matched.filter((entry) => entry.kind === "aspect").length, 0);
  assert.equal(matched.filter((entry) => entry.kind === "hour").length, 0);
  assert.equal(matched.filter((entry) => entry.kind === "voc").length, 0);
  assert.equal(matched.filter((entry) => entry.kind === "pattern").length, 0);
  assert.ok(matched.some((entry) => entry.kind === "phase" && entry.key.includes("Vollmond")));
});

test("buildDeutung ist deterministisch und setzt eine zusammenhaengende Deutung", () => {
  const catalog = AstroFortune.buildFortuneCatalog();
  const model = fakeModel();
  const first = AstroFortune.buildDeutung(model, { catalog });
  const second = AstroFortune.buildDeutung(model, { catalog });
  assert.deepEqual(first, second, "gleiche Konstellation -> gleiche Deutung");
  assert.ok(first.headline.length > 0);
  assert.equal(first.paragraphs.length, 3, "Einstieg, Koerper, Ausblick");
  assert.ok(first.sentences.length >= 3, "mehrere Baustein-Saetze");
  assert.ok(first.paragraphs[1].includes(first.sentences[0]));
  assert.match(first.paragraphs[2], /Vollmond/, "Ausblick nutzt das naechste Ereignis");
  assert.ok(first.catalogSize > 1000);
  assert.ok(first.matchedCount > 0);
  assert.ok(first.signature.length > 0);
});

test("veraenderte Konstellation erzeugt eine andere Signatur und Deutung", () => {
  const catalog = AstroFortune.buildFortuneCatalog();
  const first = AstroFortune.buildDeutung(fakeModel(), { catalog });
  const shifted = fakeModel({
    positions: fakeModel().positions.map((position) => ({ ...position, longitude: (position.longitude + 137) % 360 })),
    activeAspects: [{ body1: "Moon", body2: "Venus", aspect: "Trigon", orb: 0.8, active: true }],
  });
  // Zeichen-Namen muessen zur verschobenen Laenge passen.
  for (const position of shifted.positions) {
    const signIndex = Math.floor(position.longitude / 30) % 12;
    position.sign = SymbolicAstro.SIGNS[signIndex].name;
    position.signData = SymbolicAstro.SIGNS[signIndex];
  }
  const second = AstroFortune.buildDeutung(shifted, { catalog });
  assert.notEqual(first.signature, second.signature);
  assert.notDeepEqual(first.paragraphs, second.paragraphs);
});

test("buildDeutung bleibt bei leerem Modell stabil", () => {
  const fortune = AstroFortune.buildDeutung({
    positions: [],
    activeAspects: [],
    patterns: [],
    theme: { elementLeaders: [], modalityLeaders: [] },
    moon: {},
    planetaryHour: { available: false },
    nextEvent: null,
  });
  assert.equal(fortune.sentences.length, 0);
  assert.equal(fortune.paragraphs.length, 2, "nur Einstieg und Ausblick");
  assert.match(fortune.paragraphs[1], /Zeichenwechsel/);
});

test("hashString streut deterministisch", () => {
  assert.equal(AstroFortune.hashString("abc"), AstroFortune.hashString("abc"));
  assert.notEqual(AstroFortune.hashString("abc"), AstroFortune.hashString("abd"));
});
