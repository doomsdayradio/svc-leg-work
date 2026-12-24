(function attachAnalysis(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.Analysis = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createAnalysis() {
  "use strict";

  const decimalFormatter = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function formatDecimal(value) {
    return Number.isFinite(value) ? decimalFormatter.format(value) : "–";
  }

  function formatCountdown(seconds) {
    if (!Number.isFinite(seconds)) {
      return "–";
    }

    if (seconds <= 0) {
      return "jetzt";
    }

    const total = Math.ceil(seconds);
    if (total < 60) {
      return `${total}s`;
    }

    if (total < 3600) {
      return `${Math.floor(total / 60)}m ${pad(total % 60)}s`;
    }

    if (total < 86400) {
      return `${Math.floor(total / 3600)}h ${pad(Math.floor((total % 3600) / 60))}m`;
    }

    return `${Math.floor(total / 86400)}d ${Math.floor((total % 86400) / 3600)}h`;
  }

  function formatSession(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return "–";
    }

    const total = Math.floor(seconds);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainder = total % 60;
    const time = `${pad(hours)}:${pad(minutes)}:${pad(remainder)}`;

    return days > 0 ? `${days}d ${time}` : time;
  }

  function formatVisibleDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return "–";
    }

    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return `${hours}h ${pad(minutes)}m`;
  }

  function getPrimeGapStats(history) {
    const gaps = history
      .map((entry) => entry.gap)
      .filter((gap) => Number.isFinite(gap));

    if (gaps.length === 0) {
      return { average: null, minimum: null, maximum: null, count: 0 };
    }

    return {
      average: gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length,
      minimum: Math.min(...gaps),
      maximum: Math.max(...gaps),
      count: gaps.length,
    };
  }

  function getRate(count, elapsedSeconds, unitSeconds = 60) {
    if (!Number.isFinite(count) || !Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
      return 0;
    }

    return count * unitSeconds / elapsedSeconds;
  }

  function getRollingCount(history, timestamp, windowSeconds = 60) {
    const minimum = timestamp - windowSeconds;
    return history.filter((entry) => entry.timestamp > minimum && entry.timestamp <= timestamp).length;
  }

  function normalizeValues(values) {
    if (values.length === 0) {
      return [];
    }

    const safeValues = values.map((value) => Number.isFinite(value) ? value : 0);
    const minimum = Math.min(...safeValues);
    const maximum = Math.max(...safeValues);
    const range = maximum - minimum;
    return safeValues.map((value) => range === 0 ? 0.5 : (value - minimum) / range);
  }

  function getSparklinePoints(values, width = 100, height = 24, padding = 2) {
    const normalizedValues = normalizeValues(values);
    if (normalizedValues.length === 0) {
      return "";
    }

    const pointAt = (normalized, x) => {
      const y = height - padding - normalized * (height - 2 * padding);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    };

    if (normalizedValues.length === 1) {
      return `${pointAt(normalizedValues[0], 0)} ${pointAt(normalizedValues[0], width)}`;
    }

    return normalizedValues
      .map((value, index) => pointAt(value, index * width / (normalizedValues.length - 1)))
      .join(" ");
  }

  function getPairDistanceSeries(firstValues, secondValues) {
    const first = normalizeValues(firstValues);
    const second = normalizeValues(secondValues);
    const length = Math.min(first.length, second.length);
    return Array.from({ length }, (_, index) => Math.abs(first[index] - second[index]));
  }

  function getDistanceStats(values) {
    const distances = [];
    for (let index = 1; index < values.length; index += 1) {
      if (Number.isFinite(values[index]) && Number.isFinite(values[index - 1])) {
        distances.push(Math.abs(values[index] - values[index - 1]));
      }
    }

    if (distances.length === 0) {
      return { delta: null, average: null, minimum: null, maximum: null, count: 0 };
    }

    return {
      delta: distances[distances.length - 1],
      average: distances.reduce((sum, value) => sum + value, 0) / distances.length,
      minimum: Math.min(...distances),
      maximum: Math.max(...distances),
      count: distances.length,
    };
  }

  function getPassageHandShares(counts) {
    const shares = {};
    for (const hand of ["hour", "minute", "second"]) {
      const total = counts[hand].reduce((sum, count) => sum + count, 0);
      shares[hand] = counts[hand].map((count) => total > 0 ? count / total : 0);
    }
    return shares;
  }

  function getPassageDistribution(counts) {
    const hands = ["hour", "minute", "second"];
    const totals = Array.from({ length: 12 }, (_, index) => ({
      number: index === 0 ? 12 : index,
      count: hands.reduce((sum, hand) => sum + counts[hand][index], 0),
    }));
    const values = totals.map((entry) => entry.count);
    const sortedValues = [...values].sort((first, second) => first - second);
    const total = values.reduce((sum, value) => sum + value, 0);
    const maximum = Math.max(...values);
    const minimum = Math.min(...values);
    let entropy = 0;

    if (total > 0) {
      for (const value of values) {
        if (value > 0) {
          const probability = value / total;
          entropy -= probability * Math.log(probability);
        }
      }
      entropy /= Math.log(values.length);
    }

    const middle = Math.floor(values.length / 2);
    const median = values.length % 2 === 0
      ? (sortedValues[middle - 1] + sortedValues[middle]) / 2
      : sortedValues[middle];

    return {
      total,
      entropy,
      active: values.filter((value) => value > 0).length,
      dominance: total > 0 ? maximum / total : 0,
      median,
      spread: maximum - minimum,
      average: total / values.length,
      totals,
      sorted: [...totals].sort((first, second) => first.count - second.count || first.number - second.number),
    };
  }

  function getLorenzPoints(totals, width = 100, height = 36, padding = 3) {
    const total = totals.reduce((sum, value) => sum + value, 0);
    if (totals.length === 0 || total <= 0) {
      return "";
    }

    const sorted = [...totals].sort((first, second) => first - second);
    let cumulative = 0;
    const points = [{ x: 0, y: 0 }];
    for (const [index, value] of sorted.entries()) {
      cumulative += value;
      points.push({ x: (index + 1) / sorted.length, y: cumulative / total });
    }

    return points.map((point) => {
      const x = padding + point.x * (width - 2 * padding);
      const y = height - padding - point.y * (height - 2 * padding);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(" ");
  }

  function getTrend(current, previous, wrap = false) {
    if (!Number.isFinite(current) || !Number.isFinite(previous)) {
      return { arrow: "", delta: null };
    }

    let delta = current - previous;
    if (wrap) {
      delta = ((delta + 540) % 360) - 180;
    }

    const arrow = delta > 0.005 ? "▲" : delta < -0.005 ? "▼" : "→";
    return { arrow, delta };
  }

  function pushSample(history, value, maximumLength = 60) {
    history.push(value);
    if (history.length > maximumLength) {
      history.splice(0, history.length - maximumLength);
    }
    return history;
  }

  return {
    formatDecimal,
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
  };
});
