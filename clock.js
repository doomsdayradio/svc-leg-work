(function attachClockMath(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.ClockMath = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createClockMath() {
  "use strict";

  const HAND_LENGTHS = Object.freeze({ hour: 42, minute: 62, second: 74 });
  const ARC_RADII = Object.freeze({
    hourMinute: HAND_LENGTHS.hour,
    minuteSecond: HAND_LENGTHS.minute,
    secondHour: 30,
  });
  const CARDINAL_DIRECTIONS = Object.freeze([
    Object.freeze({ short: "N", name: "Nord" }),
    Object.freeze({ short: "NO", name: "Nordost" }),
    Object.freeze({ short: "O", name: "Ost" }),
    Object.freeze({ short: "SO", name: "Südost" }),
    Object.freeze({ short: "S", name: "Süd" }),
    Object.freeze({ short: "SW", name: "Südwest" }),
    Object.freeze({ short: "W", name: "West" }),
    Object.freeze({ short: "NW", name: "Nordwest" }),
  ]);
  const REVOLUTION_SECONDS = Object.freeze({ hour: 43200, minute: 3600, second: 60 });
  const ANGULAR_SPEEDS = Object.freeze({
    hour: 360 / REVOLUTION_SECONDS.hour,
    minute: 360 / REVOLUTION_SECONDS.minute,
    second: 360 / REVOLUTION_SECONDS.second,
  });
  const HAND_NAMES = Object.freeze(["hour", "minute", "second"]);
  const CLOCK_NUMBERS = Object.freeze([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const ANGLE_EVENT_TARGETS = Object.freeze([
    Object.freeze({ kind: "overlap", targetAngle: 0 }),
    Object.freeze({ kind: "perpendicular", targetAngle: 90 }),
    Object.freeze({ kind: "opposition", targetAngle: 180 }),
    Object.freeze({ kind: "perpendicular", targetAngle: 270 }),
  ]);
  const SECTOR_DEGREES = 45;
  const SECTOR_BOUNDARY_OFFSET = SECTOR_DEGREES / 2;
  const CROSSING_GROUP_EPSILON = 1e-9;

  function normalizeAngle(angle) {
    return ((angle % 360) + 360) % 360;
  }

  function getClockAngles(date) {
    const seconds = date.getSeconds() + date.getMilliseconds() / 1000;
    const minutes = date.getMinutes() + seconds / 60;
    const hours = (date.getHours() % 12) + minutes / 60;

    return {
      hour: normalizeAngle(hours * 30),
      minute: normalizeAngle(minutes * 6),
      second: normalizeAngle(seconds * 6),
    };
  }

  function getSmallerAngle(first, second) {
    const difference = Math.abs(normalizeAngle(first) - normalizeAngle(second));
    return Math.min(difference, 360 - difference);
  }

  function getAnglePairs(angles) {
    return {
      hourMinute: getSmallerAngle(angles.hour, angles.minute),
      minuteSecond: getSmallerAngle(angles.minute, angles.second),
      secondHour: getSmallerAngle(angles.second, angles.hour),
    };
  }

  function getHandTriangleRatio(angles) {
    const points = [angles.hour, angles.minute, angles.second].map((angle) => getPoint(angle, 1));
    const area = Math.abs(
      points[0].x * (points[1].y - points[2].y)
      + points[1].x * (points[2].y - points[0].y)
      + points[2].x * (points[0].y - points[1].y)
    ) / 2;
    const maximumArea = 3 * Math.sqrt(3) / 4;
    return Math.min(1, area / maximumArea);
  }

  function getSectorIndex(angle) {
    return Math.round(normalizeAngle(angle) / SECTOR_DEGREES) % CARDINAL_DIRECTIONS.length;
  }

  function getCardinalDirection(angle) {
    return CARDINAL_DIRECTIONS[getSectorIndex(angle)];
  }

  function formatCoordinate(value) {
    return String(Number(value.toFixed(3)));
  }

  function getPoint(angle, radius) {
    const radians = normalizeAngle(angle) * Math.PI / 180;
    return {
      x: 100 + radius * Math.sin(radians),
      y: 100 - radius * Math.cos(radians),
    };
  }

  function getArcPath(startAngle, endAngle, radius) {
    const clockwiseAngle = normalizeAngle(endAngle - startAngle);

    if (clockwiseAngle === 0) {
      return "";
    }

    const sweep = clockwiseAngle <= 180 ? 1 : 0;
    const start = getPoint(startAngle, radius);
    const end = getPoint(endAngle, radius);

    return `M ${formatCoordinate(start.x)} ${formatCoordinate(start.y)} A ${radius} ${radius} 0 0 ${sweep} ${formatCoordinate(end.x)} ${formatCoordinate(end.y)}`;
  }

  function getArcMidpoint(startAngle, endAngle, radius) {
    const clockwiseAngle = normalizeAngle(endAngle - startAngle);

    if (clockwiseAngle === 0) {
      return getPoint(startAngle, radius);
    }

    const middleAngle = clockwiseAngle <= 180
      ? startAngle + clockwiseAngle / 2
      : startAngle - (360 - clockwiseAngle) / 2;

    return getPoint(middleAngle, radius);
  }

  function assertHandPair(angles, first, second) {
    if (angles === null || typeof angles !== "object") {
      throw new TypeError("angles muss ein Objekt mit Zeigerwinkeln sein.");
    }

    for (const hand of [first, second]) {
      if (!HAND_NAMES.includes(hand)) {
        throw new TypeError(`Unbekannter Zeiger: ${String(hand)}.`);
      }

      if (!Number.isFinite(angles[hand])) {
        throw new TypeError(`Winkel für Zeiger ${hand} fehlt oder ist nicht endlich.`);
      }
    }
  }

  function getNextAngleEvent(angles, first, second) {
    assertHandPair(angles, first, second);

    const relativeAngle = normalizeAngle(normalizeAngle(angles[second]) - normalizeAngle(angles[first]));
    const relativeSpeed = ANGULAR_SPEEDS[second] - ANGULAR_SPEEDS[first];
    let best = null;

    for (const { kind, targetAngle } of ANGLE_EVENT_TARGETS) {
      let seconds;

      if (relativeSpeed === 0) {
        if (relativeAngle !== targetAngle) {
          continue;
        }

        seconds = 0;
      } else if (relativeSpeed > 0) {
        seconds = normalizeAngle(targetAngle - relativeAngle) / relativeSpeed;
      } else {
        seconds = normalizeAngle(relativeAngle - targetAngle) / -relativeSpeed;
      }

      if (best === null || seconds < best.seconds) {
        best = { kind, targetAngle, seconds };
      }
    }

    if (best === null) {
      return null;
    }

    return {
      kind: best.kind,
      targetAngle: best.targetAngle,
      seconds: best.seconds,
      direction: getCardinalDirection(best.targetAngle).short,
    };
  }

  function gcd(a, b) {
    let x = a;
    let y = b;

    while (y !== 0) {
      const rest = x % y;
      x = y;
      y = rest;
    }

    return x;
  }

  function lcm(a, b) {
    return (a / gcd(a, b)) * b;
  }

  function collectSectorCrossings(startAngle, speed, horizon, hand, crossings) {
    const boundaryIndex = Math.ceil((startAngle - SECTOR_BOUNDARY_OFFSET) / SECTOR_DEGREES);
    let boundary = SECTOR_BOUNDARY_OFFSET + SECTOR_DEGREES * boundaryIndex;

    if (boundary <= startAngle) {
      boundary += SECTOR_DEGREES;
    }

    const distance = boundary - startAngle;

    for (let lap = 0; ; lap += 1) {
      const time = (distance + SECTOR_DEGREES * lap) / speed;

      if (time > horizon) {
        break;
      }

      crossings.push({ time, hand });
    }
  }

  function getNextSharedDirection(angles, first, second) {
    assertHandPair(angles, first, second);

    const firstAngle = normalizeAngle(angles[first]);
    const secondAngle = normalizeAngle(angles[second]);
    let firstSector = getSectorIndex(firstAngle);
    let secondSector = getSectorIndex(secondAngle);

    if (firstSector === secondSector) {
      return {
        seconds: 0,
        direction: CARDINAL_DIRECTIONS[firstSector].short,
        index: firstSector,
      };
    }

    const horizon = lcm(REVOLUTION_SECONDS[first], REVOLUTION_SECONDS[second]);
    const crossings = [];

    collectSectorCrossings(firstAngle, ANGULAR_SPEEDS[first], horizon, 0, crossings);
    collectSectorCrossings(secondAngle, ANGULAR_SPEEDS[second], horizon, 1, crossings);
    crossings.sort((a, b) => a.time - b.time);

    let cursor = 0;

    while (cursor < crossings.length) {
      const time = crossings[cursor].time;
      let next = cursor;

      while (next < crossings.length && crossings[next].time - time <= CROSSING_GROUP_EPSILON) {
        if (crossings[next].hand === 0) {
          firstSector = (firstSector + 1) % CARDINAL_DIRECTIONS.length;
        } else {
          secondSector = (secondSector + 1) % CARDINAL_DIRECTIONS.length;
        }

        next += 1;
      }

      if (firstSector === secondSector) {
        return {
          seconds: time,
          direction: CARDINAL_DIRECTIONS[firstSector].short,
          index: firstSector,
        };
      }

      cursor = next;
    }

    return null;
  }

  function createPassageCounts() {
    return {
      hour: Array(12).fill(0),
      minute: Array(12).fill(0),
      second: Array(12).fill(0),
    };
  }

  function countPassages(previousSample, currentSample) {
    const counts = createPassageCounts();
    const elapsedSeconds = (currentSample.date.getTime() - previousSample.date.getTime()) / 1000;

    if (elapsedSeconds <= 0) {
      return counts;
    }

    for (const hand of ["hour", "minute", "second"]) {
      const travel = elapsedSeconds * 360 / REVOLUTION_SECONDS[hand];
      const expectedAngle = normalizeAngle(previousSample.angles[hand] + travel);

      if (getSmallerAngle(expectedAngle, currentSample.angles[hand]) > 0.0001) {
        continue;
      }

      for (let index = 0; index < 12; index += 1) {
        const markerAngle = index * 30;
        let distance = normalizeAngle(markerAngle - previousSample.angles[hand]);

        if (distance === 0) {
          distance = 360;
        }

        if (travel >= distance) {
          counts[hand][index] = Math.floor((travel - distance) / 360) + 1;
        }
      }
    }

    return counts;
  }

  function getPassageSummary(passageCounts) {
    const totals = {};

    for (let index = 0; index < CLOCK_NUMBERS.length; index += 1) {
      const number = CLOCK_NUMBERS[index];
      let total = 0;

      for (const hand of HAND_NAMES) {
        const counts = passageCounts !== null && typeof passageCounts === "object" && Array.isArray(passageCounts[hand])
          ? passageCounts[hand]
          : [];
        const value = Number(counts[index]);

        if (Number.isFinite(value)) {
          total += value;
        }
      }

      totals[number] = total;
    }

    let most = null;
    let least = null;
    const never = [];

    for (const number of CLOCK_NUMBERS) {
      const count = totals[number];

      if (count === 0) {
        never.push(number);
        continue;
      }

      if (most === null || count > most.count) {
        most = { number, count };
      }

      if (least === null || count < least.count) {
        least = { number, count };
      }
    }

    return { totals, most, least, never };
  }

  return {
    HAND_LENGTHS,
    ARC_RADII,
    ANGULAR_SPEEDS,
    getClockAngles,
    getSmallerAngle,
    getAnglePairs,
    getHandTriangleRatio,
    getCardinalDirection,
    getPoint,
    getArcPath,
    getArcMidpoint,
    createPassageCounts,
    countPassages,
    getNextAngleEvent,
    getNextSharedDirection,
    getPassageSummary,
  };
});
