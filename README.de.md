# @spectershell/dsh-grid-panel

[English](<README.md>) · [简体中文](<README.zh.md>)

Ein DeepSeek-Harness-Plugin, das die Schaltflächen zum Öffnen der Panels in der globalen Seitenleiste in einem responsiven Raster anordnet.

![Geöffnete Seitenleiste mit Logozeile auf Deutsch](<docs/images/sidebar-expanded.de.png>)

## Installation

Erfordert Node.js 22.23.0 oder neuer, pnpm und DSH `>=0.2.1-rc.5 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0`.

```bash
dsh plugin --profile web add @spectershell/dsh-grid-panel
```

Ersetze `web` durch den Namen des Profils, das deine Weboberfläche bereitstellt, falls es anders heißt. Lade die Seite nach der Installation neu.

## Konfiguration

Öffne die Detailseite des Plugins im Plugins-Panel, um das Raster anzupassen. Ab DSH 0.3.0-rc.1 werden gespeicherte Änderungen sofort wirksam, unter DSH 0.2.x beim nächsten Neuladen der Seite.

- `minTileSize` (Standard `76`): minimale Kachelbreite in Pixeln, von 48 bis 160.
- `compactTileSize` (Standard `68`): minimale Kachelbreite bei einer Ansichtsbreite bis 720 px.
- `gap` (Standard `4`): Abstand zwischen den Kacheln in Pixeln, von 0 bis 16.
- `labelAlign` (Standard `middle`): vertikale Ausrichtung der Beschriftung unter dem Symbol. `middle` zentriert den Text im verfügbaren Raum; `top` richtet die ersten Zeilen aneinander aus.

## Entwicklung

Führe einmal `pnpm install` aus und starte danach `pnpm run check` für Typprüfung, Build und Tests. Prüfe Layout-Änderungen zusätzlich in einem laufenden DSH-Host.

## Lizenz

[MIT](<LICENSE>)
