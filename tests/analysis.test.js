const test = require("node:test");
const assert = require("node:assert/strict");
const {
  formatCountdown,
  formatSession,
  formatVisibleDuration,
  getPrimeGapStats,
  getRate,
  getRollingCount,
  getSparklinePoints,
  getPairDistanceSeries,
  getDistanceStats,
  getPassageHandShares,
  getPassageDistribution,
  getLorenzPoints,
  getTrend,
  pushSample,
} = require("../analysis.js");

test("formatiert Countdowns kompakt und behandelt jetzt sowie ungültige Werte", () => {
  assert.equal(formatCountdown(0), "jetzt");
  assert.equal(formatCountdown(-1), "jetzt");
  assert.equal(formatCountdown(59), "59s");
  assert.equal(formatCountdown(60), "1m 00s");
  assert.equal(formatCountdown(3599), "59m 59s");
  assert.equal(formatCountdown(3600), "1h 00m");
  assert.equal(formatCountdown(86400), "1d 0h");
  assert.equal(formatCountdown(Number.NaN), "–");
});

test("formatiert Sessiondauer und sichtbare Dauer", () => {
  assert.equal(formatSession(0), "00:00:00");
  assert.equal(formatSession(3661), "01:01:01");
  assert.equal(formatSession(90061), "1d 01:01:01");
  assert.equal(formatVisibleDuration(3661), "1h 01m");
  assert.equal(formatVisibleDuration(null), "–");
});

test("berechnet Prime-Abstände über die gesamte Session", () => {
  assert.deepEqual(getPrimeGapStats([]), { average: null, minimum: null, maximum: null, count: 0 });
  assert.deepEqual(
    getPrimeGapStats([{ gap: null }, { gap: 4 }, { gap: 2 }, { gap: 6 }]),
    { average: 4, minimum: 2, maximum: 6, count: 3 },
  );
});

test("berechnet Raten und rollierende Treffer", () => {
  assert.equal(getRate(5, 30), 10);
  assert.equal(getRate(5, 30, 3600), 600);
  assert.equal(getRate(5, 0), 0);
  const history = [{ timestamp: 40 }, { timestamp: 41 }, { timestamp: 100 }];
  assert.equal(getRollingCount(history, 100, 60), 2);
  assert.equal(getRollingCount(history, 101, 60), 1);
});

test("erzeugt Sparkline-Punkte mit konstanter Skala und Einzelwertlinie", () => {
  assert.equal(getSparklinePoints([]), "");
  assert.equal(getSparklinePoints([4]), "0.00,12.00 100.00,12.00");
  assert.equal(getSparklinePoints([0, 10]), "0.00,22.00 100.00,2.00");
  assert.equal(getSparklinePoints([2, 2, 2]), "0.00,12.00 50.00,12.00 100.00,12.00");
});

test("berechnet paarweise Abstände mit unabhängiger Normierung", () => {
  assert.deepEqual(getPairDistanceSeries([0, 5, 10], [0, 0, 10]), [0, 0.5, 0]);
  assert.deepEqual(getPairDistanceSeries([2, 2], [4, 8]), [0.5, 0.5]);
  assert.deepEqual(getPairDistanceSeries([], []), []);
});

test("wertet absolute Abstände aufeinanderfolgender Werte aus", () => {
  assert.deepEqual(
    getDistanceStats([1, 3, 2, 6]),
    { delta: 4, average: 7 / 3, minimum: 1, maximum: 4, count: 3 },
  );
  assert.deepEqual(
    getDistanceStats([1]),
    { delta: null, average: null, minimum: null, maximum: null, count: 0 },
  );
});

test("berechnet die Passagenverteilung ohne vorhandene Daten", () => {
  const counts = {
    hour: Array(12).fill(0),
    minute: Array(12).fill(0),
    second: Array(12).fill(0),
  };
  const distribution = getPassageDistribution(counts);

  assert.equal(distribution.total, 0);
  assert.equal(distribution.entropy, 0);
  assert.equal(distribution.active, 0);
  assert.equal(distribution.dominance, 0);
  assert.equal(distribution.median, 0);
  assert.equal(distribution.spread, 0);
  assert.equal(distribution.average, 0);
  assert.deepEqual(getPassageHandShares(counts), counts);
  assert.equal(getLorenzPoints(distribution.totals.map((entry) => entry.count)), "");
});

test("normiert Passagenanteile unabhängig je Zeiger", () => {
  const counts = {
    hour: Array(12).fill(0),
    minute: Array(12).fill(0),
    second: Array(12).fill(0),
  };
  counts.hour[0] = 2;
  counts.minute[0] = 1;
  counts.second[0] = 3;
  counts.second[1] = 1;

  const shares = getPassageHandShares(counts);

  assert.equal(shares.hour[0], 1);
  assert.equal(shares.minute[0], 1);
  assert.equal(shares.second[0], 0.75);
  assert.equal(shares.second[1], 0.25);
  for (const hand of ["hour", "minute", "second"]) {
    assert.ok(Math.abs(shares[hand].reduce((sum, share) => sum + share, 0) - 1) < 1e-12);
  }
});

test("berechnet Entropie, Dominanz und Lorenz-Kurve aus echten Zählungen", () => {
  const counts = {
    hour: Array(12).fill(1),
    minute: Array(12).fill(1),
    second: Array(12).fill(1),
  };
  const distribution = getPassageDistribution(counts);
  const points = getLorenzPoints(distribution.totals.map((entry) => entry.count));

  assert.equal(distribution.total, 36);
  assert.ok(Math.abs(distribution.entropy - 1) < 1e-12);
  assert.equal(distribution.active, 12);
  assert.ok(Math.abs(distribution.dominance - 1 / 12) < 1e-12);
  assert.equal(distribution.median, 3);
  assert.equal(distribution.spread, 0);
  assert.equal(distribution.average, 3);
  assert.ok(points.startsWith("3.00,33.00"));
  assert.ok(points.endsWith("97.00,3.00"));
});

test("erkennt Trends einschließlich Azimut-Umbruch", () => {
  assert.deepEqual(getTrend(2, 1), { arrow: "▲", delta: 1 });
  assert.deepEqual(getTrend(1, 2), { arrow: "▼", delta: -1 });
  assert.deepEqual(getTrend(1, 1), { arrow: "→", delta: 0 });
  assert.deepEqual(getTrend(10, 350, true), { arrow: "▲", delta: 20 });
  assert.deepEqual(getTrend(350, 10, true), { arrow: "▼", delta: -20 });
  assert.deepEqual(getTrend(null, 1), { arrow: "", delta: null });
});

test("begrenzt Sample-Verläufe auf die gewünschte Länge", () => {
  const history = [];
  for (let value = 0; value < 65; value += 1) {
    pushSample(history, value, 60);
  }
  assert.equal(history.length, 60);
  assert.equal(history[0], 5);
  assert.equal(history[59], 64);
});
