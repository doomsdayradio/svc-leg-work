(function attachBattleView(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.BattleView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createBattleViewModule() {
  "use strict";

  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  const BASE_CORE_RADIUS = 6;

  function createBattleView(options) {
    const document = options.document;
    const Battle = options.BattleGame;
    const formatDecimal = options.formatDecimal;
    const formatSession = options.formatSession;
    const integerFormatter = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
    const elements = {
      laneDefs: document.querySelector("#battle-lane-defs"),
      laneLayer: document.querySelector("#battle-lane-layer"),
      primeRadiusLayer: document.querySelector("#battle-prime-radius-layer"),
      radarLayer: document.querySelector("#battle-radar-layer"),
      dropLayer: document.querySelector("#battle-drop-layer"),
      baseLayer: document.querySelector("#battle-base-layer"),
      tracerLayer: document.querySelector("#battle-tracer-layer"),
      unitLayer: document.querySelector("#battle-unit-layer"),
      effectLayer: document.querySelector("#battle-effect-layer"),
      primeLayer: document.querySelector("#battle-prime-layer"),
      feed: document.querySelector("#battle-feed"),
      teamsBody: document.querySelector("#battle-teams-body"),
      active: document.querySelector("#battle-active"),
      kills: document.querySelector("#battle-kills"),
      shots: document.querySelector("#battle-shots"),
      accuracy: document.querySelector("#battle-accuracy"),
      damage: document.querySelector("#battle-damage"),
      baseDamage: document.querySelector("#battle-base-damage"),
      breaches: document.querySelector("#battle-breaches"),
      recycled: document.querySelector("#battle-recycled"),
      healing: document.querySelector("#battle-healing"),
      squad: document.querySelector("#battle-squad"),
      squadBlocked: document.querySelector("#battle-squad-blocked"),
      focus: document.querySelector("#battle-focus"),
      flanking: document.querySelector("#battle-flanking"),
      averageBase: document.querySelector("#battle-average-base"),
      time: document.querySelector("#battle-time"),
    };
    const maximumUnits = 12 * Object.values(Battle.UNIT_TYPES)
      .reduce((sum, definition) => sum + definition.limit, 0);
    const baseViews = new Map();
    const unitViews = new Map();
    const teamViews = new Map();
    let lastRankingOrder = null;
    let lastFeedSignature = null;
    let primeMarkerView = null;
    let radarSweepView = null;

    function createSvgElement(tagName, attributes = {}, textContent = "") {
      const element = document.createElementNS(SVG_NAMESPACE, tagName);
      for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, String(value));
      }
      if (textContent) {
        element.textContent = textContent;
      }
      return element;
    }

    function formatInteger(value) {
      return integerFormatter.format(Math.round(value));
    }

    function formatPercent(value) {
      return `${formatDecimal(value * 100)} %`;
    }

    function buildLanes() {
      const gradients = [];
      const lines = [];
      for (let team = 0; team < 6; team += 1) {
        const opposite = Battle.oppositeTeam(team);
        const start = Battle.basePosition(team);
        const end = Battle.basePosition(opposite);
        const gradientId = `battle-lane-gradient-${team}`;
        const gradient = createSvgElement("linearGradient", {
          id: gradientId,
          gradientUnits: "userSpaceOnUse",
          x1: start.x,
          y1: start.y,
          x2: end.x,
          y2: end.y,
        });
        gradient.append(
          createSvgElement("stop", { offset: "0%", "stop-color": Battle.TEAM_COLORS[team] }),
          createSvgElement("stop", { offset: "100%", "stop-color": Battle.TEAM_COLORS[opposite] }),
        );
        gradients.push(gradient);
        lines.push(createSvgElement("line", {
          class: "battle-lane",
          x1: start.x,
          y1: start.y,
          x2: end.x,
          y2: end.y,
          stroke: `url(#${gradientId})`,
          "data-team": team,
          "data-opposite": opposite,
        }));
      }
      elements.laneDefs.replaceChildren(...gradients);
      elements.laneLayer.replaceChildren(...lines);
    }

    function buildPrimeField() {
      const blast = Battle.PRIME_BLAST;
      const radiusNodes = [];
      for (const zone of [
        { name: "inner", radius: blast.innerRadius, ratio: blast.innerRadiusRatio, damage: blast.damage },
        { name: "outer", radius: blast.outerRadius, ratio: blast.outerRadiusRatio, damage: blast.outerDamage },
      ]) {
        const circle = createSvgElement("circle", {
          class: `battle-prime-radius ${zone.name}`,
          cx: 100,
          cy: 100,
          r: zone.radius,
          "data-radius": zone.name,
          "data-radius-ratio": zone.ratio,
        });
        circle.append(createSvgElement(
          "title",
          {},
          `${zone.name === "inner" ? "Innen" : "Außen"}: ${Math.round(zone.ratio * 100)} % · ${zone.damage} Schaden`,
        ));
        const label = createSvgElement("text", {
          class: `battle-prime-radius-label ${zone.name}`,
          x: 100,
          y: 100 - zone.radius - 2,
          "text-anchor": "middle",
          "data-radius-label": zone.name,
        }, `${Math.round(zone.ratio * 100)} %`);
        radiusNodes.push(circle, label);
      }
      elements.primeRadiusLayer.replaceChildren(...radiusNodes);

      const group = createSvgElement("g", {
        class: "battle-prime-marker",
        transform: "translate(100 100)",
        "data-armed": "false",
      });
      const wall = createSvgElement("circle", {
        class: "battle-prime-wall",
        r: blast.wallRadius,
        "data-wall-radius": blast.wallRadius,
        "data-voltage": blast.wallVoltage,
      });
      const timer = createSvgElement("text", {
        class: "battle-prime-timer",
        x: 0,
        y: 0,
        "text-anchor": "middle",
        "dominant-baseline": "middle",
      }, "–");
      const tooltip = createSvgElement("title");
      group.append(wall, timer, tooltip);
      elements.primeLayer.replaceChildren(group);
      primeMarkerView = { group, timer, tooltip };
    }

    function buildRadar() {
      const group = createSvgElement("g", {
        class: "battle-radar-sweep",
        transform: "rotate(0 100 100)",
      });
      const afterglow = createSvgElement("g", {
        class: "battle-radar-sweep-afterglow",
      });
      const segmentCount = 16;
      const segmentAngle = 5;
      const pointAt = (angle) => {
        const radians = angle * Math.PI / 180;
        return {
          x: 100 + 98 * Math.sin(radians),
          y: 100 - 98 * Math.cos(radians),
        };
      };
      for (let index = 0; index < segmentCount; index += 1) {
        const start = pointAt(-(index + 1) * segmentAngle);
        const end = pointAt(-index * segmentAngle);
        afterglow.append(createSvgElement("path", {
          class: "battle-radar-sweep-trail",
          d: `M 100 100 L ${start.x.toFixed(3)} ${start.y.toFixed(3)} A 98 98 0 0 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)} Z`,
          opacity: (0.2 * (1 - index / segmentCount)).toFixed(3),
          "data-trail-index": index,
        }));
      }
      group.append(
        afterglow,
        createSvgElement("line", {
          class: "battle-radar-sweep-line",
          x1: 100,
          y1: 100,
          x2: 100,
          y2: 2,
        }),
        createSvgElement("circle", {
          class: "battle-radar-sweep-tip",
          cx: 100,
          cy: 2,
          r: 1.4,
        }),
      );
      elements.radarLayer.replaceChildren(group);
      radarSweepView = group;
    }

    function renderRadar(radar = { angle: 0, revolution: 0, drops: [] }) {
      if (!radarSweepView) {
        buildRadar();
      }
      radarSweepView.setAttribute("transform", `rotate(${radar.angle.toFixed(3)} 100 100)`);
      radarSweepView.dataset.revolution = String(radar.revolution);
      const rotationMilliseconds = Battle.RADAR.rotationSeconds * 1000;
      const radarMilliseconds = radar.revolution * rotationMilliseconds
        + radar.angle / 360 * rotationMilliseconds;
      const groups = radar.drops.map((drop) => {
        const bomb = drop.kind === "bomb";
        const blinkDelay = (radarMilliseconds + drop.id * 173) % 900;
        const group = createSvgElement("g", {
          class: `battle-radar-drop ${drop.kind}`,
          transform: `translate(${drop.x.toFixed(2)} ${drop.y.toFixed(2)})`,
          color: "#7dff9a",
          style: `animation-delay: -${blinkDelay.toFixed(1)}ms;`,
          "data-drop-id": drop.id,
          "data-kind": drop.kind,
        });
        const tooltip = createSvgElement("title");
        if (bomb) {
          group.append(
            createSvgElement("circle", {
              class: "battle-radar-blast-radius outer",
              r: Battle.RADAR_BLAST.outerRadius,
            }),
            createSvgElement("circle", {
              class: "battle-radar-blast-radius inner",
              r: Battle.RADAR_BLAST.innerRadius,
            }),
            createSvgElement("circle", {
              class: "battle-radar-bomb-body",
              r: Battle.RADAR.dropRadius,
            }),
            createSvgElement("text", {
              class: "battle-radar-bomb-icon",
              x: 0,
              y: 0.4,
              "text-anchor": "middle",
              "dominant-baseline": "middle",
            }, "!"),
            createSvgElement("text", {
              class: "battle-radar-bomb-timer",
              x: 0,
              y: -5,
              "text-anchor": "middle",
            }, `${drop.remaining.toFixed(1)}s`),
          );
          tooltip.textContent = `Radar-Bombe · Zündung in ${drop.remaining.toFixed(1)} s · Innen ${Battle.RADAR_BLAST.damage} Schaden, Außen ${Battle.RADAR_BLAST.outerDamage} · Basen ${Battle.RADAR_BLAST.baseDamageRatio * 100} %`;
        } else {
          group.append(
            createSvgElement("circle", {
              class: "battle-radar-health-body",
              r: Battle.RADAR.dropRadius,
            }),
            createSvgElement("path", {
              class: "battle-radar-health-cross",
              d: "M -1.8 0 H 1.8 M 0 -1.8 V 1.8",
            }),
            createSvgElement("text", {
              class: "battle-radar-health-timer",
              x: 0,
              y: -5,
              "text-anchor": "middle",
              "dominant-baseline": "middle",
            }, `${drop.remaining.toFixed(1)}s`),
          );
          tooltip.textContent = `Radar Health-Paket · heilt einen Bot vollständig · verfällt in ${drop.remaining.toFixed(1)} s oder bei Explosionen im Blast-Radius`;
        }
        group.append(tooltip);
        return group;
      });
      elements.dropLayer.replaceChildren(...groups);
    }

    function renderPrime(prime) {
      if (!primeMarkerView) {
        return;
      }
      const armed = Boolean(prime && Number.isSafeInteger(prime.nextPrime));
      const seconds = prime && Number.isFinite(prime.secondsRemaining)
        ? Math.max(0, Math.ceil(prime.secondsRemaining))
        : null;
      const { group, timer, tooltip } = primeMarkerView;
      group.dataset.armed = String(armed);
      group.dataset.nextPrime = armed ? String(prime.nextPrime) : "";
      group.dataset.secondsRemaining = seconds === null ? "" : String(seconds);
      timer.textContent = seconds === null ? "–" : `${seconds}s`;
      tooltip.textContent = armed
        ? `Nächste Primzahl ${prime.nextPrime} · Explosion in ${seconds} s · ${Battle.PRIME_BLAST.wallVoltage} Volt-Zaun: Berührung verboten · Innen ${Battle.PRIME_BLAST.damage} Schaden, Außen ${Battle.PRIME_BLAST.outerDamage}`
        : "Nächste Primzahl wird berechnet";
    }

    function buildBases(bases) {
      const groups = [];
      for (const base of bases) {
        const color = Battle.TEAM_COLORS[base.team];
        const group = createSvgElement("g", {
          class: "battle-base",
          transform: `translate(${base.x} ${base.y})`,
          "data-team": base.team,
        });
        const shield = createSvgElement("circle", {
          class: "battle-base-shield",
          r: 9,
          stroke: color,
        });
        const ring = createSvgElement("circle", {
          class: "battle-base-ring",
          r: 6.5,
          stroke: color,
        });
        const core = createSvgElement("circle", {
          class: "battle-base-core",
          r: BASE_CORE_RADIUS,
          fill: color,
        });
        const tower = createSvgElement("g", {
          class: "battle-base-tower",
          transform: "translate(7.5 0) rotate(0)",
          color,
        });
        tower.append(
          createSvgElement("rect", {
            class: "battle-base-tower-body",
            x: -1.5,
            y: -2.5,
            width: 3,
            height: 5,
            rx: 0.8,
            fill: "#0d1b17",
            stroke: color,
          }),
          createSvgElement("line", {
            class: "battle-base-tower-barrel",
            x1: 0,
            y1: -2,
            x2: 0,
            y2: -6,
            stroke: color,
          }),
        );
        const number = createSvgElement("text", {
          class: "battle-base-number",
          y: -11,
          "text-anchor": "middle",
          fill: color,
        }, String(base.number));
        const score = createSvgElement("text", {
          class: "battle-base-score",
          x: 0,
          y: 0.5,
          "text-anchor": "middle",
          "dominant-baseline": "central",
          visibility: "hidden",
        }, "0");
        const status = createSvgElement("text", {
          class: "battle-base-status",
          y: 16,
          "text-anchor": "middle",
        });
        const tooltip = createSvgElement("title");
        group.append(shield, ring, core, tower, number, score, status, tooltip);
        groups.push(group);
        baseViews.set(base.team, { group, shield, core, tower, score, status, tooltip });
      }
      elements.baseLayer.replaceChildren(...groups);
    }

    function renderBases(bases) {
      if (baseViews.size === 0) {
        buildBases(bases);
      }
      for (const base of bases) {
        const view = baseViews.get(base.team);
        const destroyed = Boolean(base.destroyed);
        const points = Number.isFinite(base.points) ? base.points : 0;
        const shieldDown = !destroyed && base.shieldDown > 0;
        const towerAngle = Number.isFinite(base.towerAngle) ? base.towerAngle : 0;
        view.group.dataset.destroyed = String(destroyed);
        view.group.dataset.points = String(points);
        view.group.dataset.shield = destroyed ? "destroyed" : shieldDown ? "down" : "online";
        view.group.dataset.tower = destroyed || shieldDown ? "offline" : "online";
        view.tower.setAttribute("transform", `translate(7.5 0) rotate(${towerAngle.toFixed(1)})`);
        const health = Math.max(0, Math.min(1, base.hp / base.maxHp));
        view.core.setAttribute("r", String(BASE_CORE_RADIUS * health));
        view.group.setAttribute("data-health", health.toFixed(3));
        view.score.textContent = String(points);
        view.score.setAttribute("visibility", points > 0 ? "visible" : "hidden");
        view.status.textContent = destroyed ? "ZERSTÖRT" : shieldDown ? `${base.shieldDown.toFixed(1)}s` : "";
        const shieldText = destroyed
          ? " · dauerhaft zerstört"
          : shieldDown ? ` · Schildoffline ${base.shieldDown.toFixed(1)} s` : " · Schild online";
        view.tooltip.textContent = `Team ${base.number}: ${Math.ceil(base.hp)}/${base.maxHp} HP${shieldText} · Geschützturm ${destroyed || shieldDown ? "offline" : "online"} · Punkte ${points} · Heilung ${Math.round(base.healing)}`;
      }
    }

    function createUnitView(unit) {
      const color = Battle.TEAM_COLORS[unit.team];
      const definition = Battle.UNIT_TYPES[unit.type];
      const group = createSvgElement("g", {
        class: `battle-unit ${unit.type}`,
        "data-team": unit.team,
      });
      const tagName = unit.type === "tank" ? "rect" : "path";
      let geometry;
      if (unit.type === "fighter") {
        geometry = { d: "M 0 -3.2 L 2.5 2.6 L 0 1.4 L -2.5 2.6 Z" };
      } else if (unit.type === "tank") {
        geometry = { x: -3.5, y: -3.5, width: 7, height: 7, rx: 1.2 };
      } else {
        geometry = { d: "M 0 -4.5 L 1.2 -1.2 L 4.5 1.8 L 4.5 3 L 1 1.8 L 1 3.8 L 2.2 4.8 L 0 4.2 L -2.2 4.8 L -1 3.8 L -1 1.8 L -4.5 3 L -4.5 1.8 L -1.2 -1.2 Z" };
      }
      const shield = unit.type === "tank" ? createSvgElement("circle", {
        class: "battle-unit-shield",
        r: 6,
        fill: color,
        stroke: color,
        color,
        "fill-opacity": 0.12,
      }) : null;
      const outline = createSvgElement(tagName, {
        ...geometry,
        class: "battle-unit-shape",
        fill: "#0d1b17",
        stroke: color,
      });
      const fill = createSvgElement(tagName, {
        ...geometry,
        class: "battle-unit-fill",
        fill: color,
      });
      const tooltip = createSvgElement("title");
      group.append(outline, fill);
      if (shield) {
        group.append(shield);
      }
      if (unit.type === "tank") {
        group.append(createSvgElement("line", {
          class: "battle-unit-barrel",
          x1: 0,
          y1: -6,
          x2: 0,
          y2: 3,
          stroke: color,
        }));
      }
      group.append(tooltip);
      elements.unitLayer.append(group);
      const view = { group, fill, shield, tooltip, definition };
      unitViews.set(unit.id, view);
      return view;
    }

    function removeUnitView(id) {
      const view = unitViews.get(id);
      if (!view) {
        return;
      }
      unitViews.delete(id);
      const remaining = Array.from(elements.unitLayer.children)
        .filter((child) => child !== view.group);
      elements.unitLayer.replaceChildren(...remaining);
    }

    function renderUnits(units) {
      const activeIds = new Set();
      for (const unit of units) {
        activeIds.add(unit.id);
        const view = unitViews.get(unit.id) || createUnitView(unit);
        view.group.setAttribute(
          "transform",
          `translate(${unit.x.toFixed(2)} ${unit.y.toFixed(2)}) rotate(${unit.heading.toFixed(1)})`,
        );
        const health = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
        view.fill.setAttribute("transform", `scale(${health})`);
        view.group.setAttribute("data-health", health.toFixed(3));
        if (view.shield) {
          const shieldHealth = Math.max(0, Math.min(1, unit.shieldHp / unit.maxShieldHp));
          const destroyed = Boolean(unit.shieldDestroyed);
          view.shield.setAttribute("r", (6 * shieldHealth).toFixed(2));
          view.shield.setAttribute("opacity", destroyed ? "0" : (0.35 + 0.65 * shieldHealth).toFixed(2));
          view.group.setAttribute("data-shield", destroyed ? "destroyed" : shieldHealth < 1 ? "damaged" : "active");
        }
        const shieldText = unit.type === "tank"
          ? ` · Hülle ${Math.ceil(unit.shieldHp)}/${unit.maxShieldHp} HP${unit.shieldDestroyed ? " (dauerhaft zerstört)" : ""}`
          : "";
        const targetText = unit.target
          ? ` · Ziel Team ${Battle.teamNumber(unit.target.team)} (${unit.target.kind === "base" ? "Basis" : "Einheit"})`
          : "";
        const squadText = unit.type === "fighter" ? ` · Gruppe ${unit.squadSize}/${Battle.RULES.squadSize}` : "";
        const waitingText = unit.waitingForSquad ? ` · wartet auf ${Battle.RULES.squadSize}er-Gruppe` : "";
        const squadReady = unit.type !== "fighter" || unit.squadSize >= Battle.RULES.squadSize;
        view.group.setAttribute("data-waiting-for-squad", String(Boolean(unit.waitingForSquad)));
        view.group.setAttribute("data-target-team", unit.target ? String(unit.target.team) : "");
        view.group.setAttribute("data-target-kind", unit.target ? unit.target.kind : "");
        view.group.setAttribute("data-squad-size", unit.type === "fighter" ? String(unit.squadSize) : "");
        view.group.setAttribute("data-squad-ready", String(squadReady));
        view.tooltip.textContent = `Team ${Battle.teamNumber(unit.team)} · ${view.definition.label} · ${Math.ceil(unit.hp)}/${unit.maxHp} HP${shieldText} · ${unit.kills} Kills${squadText}${waitingText}${targetText}`;
      }
      for (const id of unitViews.keys()) {
        if (!activeIds.has(id)) {
          removeUnitView(id);
        }
      }
    }

    function renderTracers(tracers) {
      const shots = tracers.flatMap((tracer) => {
        const color = Battle.TEAM_COLORS[tracer.team];
        const remaining = Math.max(0, tracer.life / tracer.maxLife);
        const progress = 1 - remaining;
        const line = createSvgElement("line", {
          class: `battle-tracer ${tracer.type} ${tracer.hit ? "hit" : "miss"}${tracer.focus ? " focus" : ""}${tracer.flanking ? " flanking" : ""}`,
          x1: tracer.x1.toFixed(2),
          y1: tracer.y1.toFixed(2),
          x2: tracer.x2.toFixed(2),
          y2: tracer.y2.toFixed(2),
          stroke: color,
          color,
          opacity: remaining * (tracer.hit ? 1 : 0.55),
          "data-shot-id": tracer.id,
        });
        const projectile = createSvgElement("circle", {
          class: `battle-projectile ${tracer.type} ${tracer.hit ? "hit" : "miss"}`,
          cx: (tracer.x1 + (tracer.x2 - tracer.x1) * progress).toFixed(2),
          cy: (tracer.y1 + (tracer.y2 - tracer.y1) * progress).toFixed(2),
          r: tracer.type === "tank" || tracer.type === "base" ? 1.25 : 0.85,
          fill: color,
          color,
          opacity: Math.min(1, remaining * 3).toFixed(2),
          "data-shot-id": tracer.id,
        });
        return [line, projectile];
      });
      elements.tracerLayer.replaceChildren(...shots);
    }

    function appendEffectBurst(group, effect, color, progress, count, radius, className) {
      const expansion = 1 - progress;
      for (let index = 0; index < count; index += 1) {
        const angle = effect.phase + index * Math.PI * 2 / count;
        const inner = radius * (0.15 + expansion * 0.25);
        const outer = radius * (0.35 + expansion * 0.65);
        group.append(createSvgElement("line", {
          class: className,
          x1: (Math.cos(angle) * inner).toFixed(2),
          y1: (Math.sin(angle) * inner).toFixed(2),
          x2: (Math.cos(angle) * outer).toFixed(2),
          y2: (Math.sin(angle) * outer).toFixed(2),
          stroke: color,
          opacity: progress.toFixed(2),
        }));
      }
    }

    function renderEffects(effects) {
      const groups = effects.map((effect) => {
        const progress = Math.max(0, Math.min(1, effect.life / effect.maxLife));
        const expansion = 1 - progress;
        const size = effect.size || 1;
        const color = Battle.TEAM_COLORS[effect.team];
        const sourceColor = Battle.TEAM_COLORS[effect.sourceTeam];
        const group = createSvgElement("g", {
          class: `battle-effect ${effect.kind}`,
          transform: `translate(${effect.x.toFixed(2)} ${effect.y.toFixed(2)})`,
          opacity: Math.min(1, progress * 1.8).toFixed(2),
          color: sourceColor,
          "data-effect-id": effect.id,
          "data-kind": effect.kind,
        });

        if (effect.kind === "prime-blast" || effect.kind === "radar-blast") {
          const innerRadius = effect.innerRadius || Battle.PRIME_BLAST.innerRadius;
          const outerRadius = effect.outerRadius || Battle.PRIME_BLAST.outerRadius;
          group.append(
            createSvgElement("circle", {
              class: "battle-prime-blast-flash",
              r: (innerRadius * (0.3 + 0.7 * progress)).toFixed(2),
              fill: "#fff3c4",
              opacity: progress.toFixed(2),
            }),
            createSvgElement("circle", {
              class: "battle-prime-blast-ring inner",
              r: (innerRadius * (0.35 + 0.65 * expansion)).toFixed(2),
              stroke: "#ffd43b",
              "data-radius": "inner",
            }),
            createSvgElement("circle", {
              class: "battle-prime-blast-ring outer",
              r: (outerRadius * (0.35 + 0.65 * expansion)).toFixed(2),
              stroke: "#ff6b6b",
              "data-radius": "outer",
            }),
          );
          appendEffectBurst(group, effect, "#ffd43b", progress, 24, outerRadius * 1.1, "battle-effect-particle prime-particle");
        } else if (effect.kind === "muzzle") {
          group.append(
            createSvgElement("circle", {
              class: "battle-effect-flash",
              r: (1.4 * size * progress).toFixed(2),
              fill: sourceColor,
            }),
            createSvgElement("circle", {
              class: "battle-effect-ring",
              r: ((1.5 + expansion * 3) * size).toFixed(2),
              stroke: sourceColor,
            }),
          );
          appendEffectBurst(group, effect, sourceColor, progress, 4, 3.5 * size, "battle-effect-spark");
        } else if (effect.kind === "impact") {
          group.append(
            createSvgElement("circle", {
              class: "battle-effect-ring",
              r: ((1 + expansion * 4) * size).toFixed(2),
              stroke: sourceColor,
            }),
            createSvgElement("circle", {
              class: "battle-effect-flash",
              r: (1.8 * size * progress).toFixed(2),
              fill: color,
            }),
          );
          appendEffectBurst(group, effect, sourceColor, progress, 6, 5 * size, "battle-effect-spark");
        } else if (effect.kind === "explosion" || effect.kind === "breach") {
          const radius = (effect.kind === "breach" ? 10 : 7) * size;
          group.append(
            createSvgElement("circle", {
              class: "battle-effect-blast-ring",
              r: (2 + expansion * radius).toFixed(2),
              stroke: color,
            }),
            createSvgElement("circle", {
              class: "battle-effect-blast-ring secondary",
              r: (1 + expansion * radius * 0.65).toFixed(2),
              stroke: sourceColor,
            }),
            createSvgElement("circle", {
              class: "battle-effect-blast-core",
              r: Math.max(0.1, 3 * progress * size).toFixed(2),
              fill: sourceColor,
            }),
          );
          appendEffectBurst(
            group,
            effect,
            sourceColor,
            progress,
            effect.kind === "breach" ? 12 : 8,
            radius,
            "battle-effect-particle",
          );
        } else if (effect.kind === "shield") {
          group.append(
            createSvgElement("circle", {
              class: "battle-effect-shield-ring",
              r: ((5 + expansion * 5) * size).toFixed(2),
              stroke: color,
            }),
            createSvgElement("circle", {
              class: "battle-effect-shield-ring secondary",
              r: ((3 + expansion * 3) * size).toFixed(2),
              stroke: sourceColor,
            }),
          );
        }
        return group;
      });
      elements.effectLayer.replaceChildren(...groups);
    }

    function createOutputCell() {
      const cell = document.createElement("td");
      const output = document.createElement("output");
      output.value = "–";
      cell.append(output);
      return { cell, output };
    }

    function spawnedTotal(team) {
      return team.spawned.fighter + team.spawned.tank + team.spawned.plane;
    }

    function rankTeams(teams) {
      return [...teams].sort((first, second) => (
        second.power - first.power
        || second.kills - first.kills
        || spawnedTotal(second) - spawnedTotal(first)
        || first.team - second.team
      ));
    }

    function buildTeams(teams) {
      const rows = [];
      for (const team of rankTeams(teams)) {
        const row = document.createElement("tr");
        row.dataset.team = String(team.team);
        row.setAttribute("style", `--team-color: ${Battle.TEAM_COLORS[team.team]};`);
        const rankCell = document.createElement("td");
        rankCell.className = "battle-rank-cell";
        const header = document.createElement("th");
        header.scope = "row";
        header.textContent = String(team.number);
        row.append(rankCell, header);
        const columns = {};
        for (const name of ["kills", "spawns", "fighter", "heavy", "power", "healing"]) {
          const column = createOutputCell();
          columns[name] = column.output;
          row.append(column.cell);
        }
        rows.push(row);
        teamViews.set(team.team, { row, rankCell, columns });
      }
      elements.teamsBody.replaceChildren(...rows);
    }

    function renderTeams(stats) {
      if (teamViews.size === 0) {
        buildTeams(stats.teams);
      }
      const ranked = rankTeams(stats.teams);
      const order = ranked.map((team) => team.team).join(",");
      if (order !== lastRankingOrder) {
        elements.teamsBody.replaceChildren(...ranked.map((team) => teamViews.get(team.team).row));
        lastRankingOrder = order;
      }
      for (const [index, team] of ranked.entries()) {
        const view = teamViews.get(team.team);
        const { columns } = view;
        const spawns = spawnedTotal(team);
        view.rankCell.textContent = String(index + 1);
        view.row.dataset.rank = String(index + 1);
        view.row.dataset.leader = String(index === 0);
        view.row.dataset.shield = team.shieldDown > 0 ? "down" : "online";
        view.row.title = `Basis ${Math.ceil(team.baseHp)}/${team.maxBaseHp} HP · ${Math.ceil(team.unitHp)} Einheiten-HP`;
        columns.kills.value = String(team.kills);
        columns.kills.title = `${team.losses} Verluste`;
        columns.spawns.value = formatInteger(spawns);
        columns.spawns.title = `${team.spawned.fighter} Bots + ${team.spawned.tank} Panzer + ${team.spawned.plane} Flugzeuge, inklusive Recycling`;
        columns.fighter.value = String(team.active.fighter);
        columns.fighter.title = `${team.activeTotal} aktive Einheiten insgesamt`;
        columns.heavy.value = `${team.active.tank}/${team.active.plane}`;
        columns.heavy.title = `${team.active.tank} Panzer / ${team.active.plane} Flugzeuge`;
        columns.power.value = formatInteger(team.power);
        columns.power.title = `${Math.ceil(team.baseHp)} Basis-HP + ${Math.ceil(team.unitHp)} Einheiten-HP`;
        columns.healing.value = formatInteger(team.healing);
        columns.healing.title = `${formatInteger(team.regeneration)} Regeneration + ${formatInteger(team.shieldRestore)} Schildwiederherstellung + ${formatInteger(team.reinforcementHealing)} Verstärkung`;
      }
    }

    function renderFeed(events) {
      const signature = events.map((event) => event.id).join(",");
      if (signature === lastFeedSignature) {
        return;
      }
      lastFeedSignature = signature;
      if (events.length === 0) {
        const empty = document.createElement("li");
        empty.className = "battle-feed-empty";
        empty.textContent = "Noch keine besonderen Ereignisse. Kills, Schildbrüche, Primzahl-Explosionen und schwere Einheiten erscheinen hier.";
        elements.feed.replaceChildren(empty);
        return;
      }
      const items = events.map((event) => {
        const item = document.createElement("li");
        item.dataset.kind = event.kind;
        if (event.team !== null) {
          item.dataset.team = String(event.team);
        }
        const time = document.createElement("span");
        time.className = "battle-feed-time";
        time.textContent = formatSession(event.time);
        const text = document.createElement("span");
        text.className = "battle-feed-text";
        text.textContent = event.text;
        item.append(time, text);
        return item;
      });
      elements.feed.replaceChildren(...items);
    }

    function renderStats(stats) {
      const totals = stats.totals;
      elements.active.value = `${totals.active} / ${maximumUnits}`;
      elements.kills.value = formatInteger(totals.kills);
      elements.shots.value = formatInteger(totals.shots);
      elements.accuracy.value = totals.shots > 0 ? formatPercent(totals.accuracy) : "–";
      elements.damage.value = formatInteger(totals.damage);
      elements.baseDamage.value = formatInteger(totals.baseDamage);
      elements.breaches.value = formatInteger(totals.breaches);
      elements.recycled.value = formatInteger(totals.recycled);
      elements.healing.value = formatInteger(totals.healing);
      elements.healing.title = `${formatInteger(totals.regeneration)} Regeneration + ${formatInteger(totals.shieldRestore)} Schildwiederherstellung + ${formatInteger(totals.reinforcementHealing)} Verstärkung`;
      elements.squad.value = formatInteger(totals.squadShots);
      elements.squadBlocked.value = formatInteger(totals.squadBlocked);
      elements.focus.value = formatInteger(totals.focusShots);
      elements.flanking.value = formatInteger(totals.flankingHits);
      elements.averageBase.value = `${formatDecimal(totals.averageBaseHp)} / ${Battle.BASE_MAX_HP}`;
      elements.time.value = formatSession(stats.time);
    }

    function render(snapshot) {
      renderRadar(snapshot.radar);
      renderTracers(snapshot.tracers);
      renderBases(snapshot.bases);
      renderUnits(snapshot.units);
      renderEffects(snapshot.effects || []);
      renderPrime(snapshot.prime);
      renderStats(snapshot.stats);
      renderTeams(snapshot.stats);
      renderFeed(snapshot.stats.events);
    }

    buildLanes();
    if (Battle.PRIME_BLAST) {
      buildPrimeField();
    }
    if (Battle.RADAR) {
      buildRadar();
    }
    return { render };
  }

  return { createBattleView };
});
