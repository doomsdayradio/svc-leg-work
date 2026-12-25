# LEG WORK

**Looper Entropy Generator Work** — schickt Doomsday Radio verschlüsselt und manipulationssicher über den Stack. Jeder Beitrag aus der Wasteland wird mit **Scribs** belohnt.

Der **SLOT BOT** ist der Kern: Am Hebel der Slot-Machine drehst du Symbole für Kutten-Patches, schaltest Spiele frei und lässt den Bot auf sie wetten.

## Die 7 Spiele

| Spiel | Was passiert |
|---|---|
| **Prime-Mate** | Primzahlen-Uhr, die explodiert — zwölf Teams mit nummerierten Basen treten im Battle an. |
| **Nagelbrett** | Totenkopf-Coin fällt übers Nagelbrett — links oder rechts. |
| **Chaos Cruiser** | Autos würfeln durch die Ödland-Arena und funken Daten zur Zentrale — oder bleiben liegen. |
| **Rat-Aim** | Ratten rennen im Ring — Treffer innerhalb von drei Schüssen zählen. |
| **Motoradschweine** | Schweine ziehen Streitwagen durch die Arena: vier Runden, dann Siegerehrung. |
| **Shakespeare Monkey** | Affen hämmern Wörter auf Tastaturen — jedes Wort füllt das Gesamtwerk-Puzzle. |
| **Astro** | Live-Himmel über dem Ödland: Mondphasen, Aspekte und Void-of-Course. |

Dazu gibt es ein **Wettbüro** mit neun Märkten (z. B. Battle-Leader, Race-Winner, Killcoin-Side) und Wettstrategien für den Bot.

## Starten

Das Projekt ist eine statische Web-App — **kein Build nötig**. Einfach die Dateien serven:

```bash
npx serve .
# oder
python3 -m http.server 8080
```

Dann `http://localhost:8080` im Browser öffnen.

## Entwickeln

```bash
npm install        # einzige Dependency: astronomy-engine
npm test           # alle Tests (node --test)
npm run check      # Syntax-Check aller JS-Dateien
```

## Technik

- Vanilla JS, keine Framework-Abhängigkeiten
- [Three.js](three.min.js) für 3D-Visualisierungen (lokal eingebunden)
- [astronomy-engine](https://github.com/cosinekitty/astronomy) für Astro-Berechnungen
- Tests mit dem eingebauten `node:test`-Runner
