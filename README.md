# LEG WORK

Mit **LEG WORK** (Looper Entropy Generator Work) trägst du zur verschlüsselten Übertragung von Doomsday Radio bei und verdienst Scribs.

Am **SLOT BOT** sammelst du Kutten-Patches, schaltest sieben Spiele frei und lässt den Bot auf neun Märkten wetten.

## Lokal starten

Im Projektordner `npx serve . -l 8080` ausführen und [localhost:8080](http://localhost:8080) öffnen. Dafür ist kein Build nötig.

## Prüfen und bauen (Node.js 22)

```bash
npm ci --ignore-scripts
npm run check
npm test
npm run build
```

## Veröffentlichen

Bei jedem Push auf `main` oder manuell auf diesem Branch prüft und baut [GitHub Actions](.github/workflows/publish-bunny-s3.yml) die Website. Anschließend lädt der Workflow `dist/` nach `s3://<Content-Zone>/leg-work/` hoch. Start und Ergebnis meldet er über ntfy.
