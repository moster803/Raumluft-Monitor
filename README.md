# Raumluft-Monitor (Simulation)

Ein Design- und Code-Experiment: eine installierbare Web-App (PWA), die wie ein
Raumluft-Monitor aussieht. **Alle Werte sind Zufallswerte, es wird nichts gemessen.**

Reines HTML, CSS und JavaScript (ES-Module), ohne Framework und ohne Build-Schritt.

## Starten

Die App braucht einen lokalen Webserver, weil ES-Module und Service Worker nicht
über `file://` laufen. Im Projektordner:

```bash
python3 -m http.server 8000
```

Dann im Browser `http://localhost:8000` öffnen.

Alternativ zum Beispiel mit Node.js:

```bash
npx serve .
```

## Auf dem iPhone installieren (ohne PC)

Die App liegt auf GitHub Pages. Das iPhone braucht **nur einmal** Internet
(WLAN oder mobile Daten), danach läuft sie komplett offline – auch in einem
Netzwerk ohne Internet und ohne PC.

**Einmalig: GitHub Pages einschalten** (am PC oder im Browser auf dem iPhone)

1. Auf github.com das Repository `Raumluft-Monitor` öffnen.
2. **Settings → Pages**.
3. Unter **Source** „Deploy from a branch“, Branch `main`, Ordner `/ (root)` → **Save**.
4. Nach ein bis zwei Minuten ist die App erreichbar unter
   `https://moster803.github.io/Raumluft-Monitor/`.

**Auf dem iPhone (mit Internet)**

1. Die Adresse oben in **Safari** öffnen und den Messvorgang einmal durchlaufen lassen.
2. Auf das **Teilen-Symbol** tippen (Quadrat mit Pfeil nach oben).
3. **„Zum Home-Bildschirm“** wählen und auf **„Hinzufügen“** tippen.
4. **Wichtig:** Die App jetzt einmal **vom Home-Bildschirm aus** öffnen, solange noch
   Internet da ist. iOS gibt Home-Bildschirm-Apps einen eigenen Speicher – erst bei
   diesem Start legt die App ihre Offline-Kopie dort ab.
5. Zum Prüfen: Flugmodus einschalten, App schließen (nach oben wischen) und neu
   öffnen. Startet sie, ist alles bereit.

Danach ins Netzwerk ohne Internet wechseln – die App braucht keine Verbindung mehr.

**Nach einer Änderung am Code** muss das iPhone die App einmal mit Internet öffnen,
damit es die neue Version lädt (siehe „Nach Änderungen“ unten).

### Zum Entwickeln am PC

Ein lokaler Server reicht (ES-Module und Service Worker laufen nicht über `file://`).
Über die IP-Adresse des PCs lässt sich die App auch im WLAN auf dem iPhone ansehen,
dann aber **nicht offline**: Safari erlaubt Service Worker nur über HTTPS oder
`localhost`.

## Aufbau

```
index.html            Seitengerüst mit zwei Ansichten (Messung, Übersicht)
manifest.json         PWA-Manifest (Name, Farben, Icons, Hochformat)
sw.js                 Service Worker: speichert alle Dateien für den Offline-Betrieb
css/styles.css        Gestaltung, Design-Tokens oben in :root
js/config.js          ALLE Werte: Messgrößen, Ampel-Grenzen, Schwankungsbereiche, Messort, Zeiten
js/simulation.js      Wertegenerator (geglätteter Random Walk), Ampel-Bewertung, Verlauf
js/ui.js              Rendering: Karten, Balken, Zusammenfassung, Liniendiagramm
js/app.js             Start, Messvorgang, "Neu messen", Service-Worker-Registrierung
icons/                App-Icons (SVG-Vorlage + PNGs, inkl. apple-touch-icon)
```

## Werte anpassen

Alles Fachliche steht in `js/config.js`:

- `METRICS`: je Messgröße Einheit, Nachkommastellen, Balkenbereich (`scale`),
  Ampel-Bänder (`bands`) und Simulation (`sim.min`, `sim.max`, `sim.base`, `sim.volatility`).
- `ROOMS`: der Messort (genau einer, da das Gerät nur an einer Stelle misst).
  Der Simulator kann mehrere Orte parallel rechnen, falls man das später braucht.
- `TIMING`: Dauer des Messvorgangs, Takt (2–3 s), Länge des Verlaufs (1 h).
- `SIMULATION`: Glättung, Rückstellkraft und Trägheit des Zufallsgenerators.

Beim Start prüft `validateMetrics()`, ob jeder Schwankungsbereich vollständig im
grünen Bereich liegt. Abweichungen erscheinen als Warnung in der Browser-Konsole.

Die Ampel-Grenzen sind grobe Orientierungswerte für dieses Experiment, keine
amtlichen Grenzwerte.

## Teile wiederverwenden

- `simulation.js` hat keine DOM-Abhängigkeit und läuft auch in Node.js.
  `SmoothedRandomWalk` erzeugt eine einzelne ruhige Zeitreihe:
  ```js
  import { SmoothedRandomWalk } from './js/simulation.js';
  const walk = new SmoothedRandomWalk({ min: 20, max: 23, base: 21.5 });
  setInterval(() => console.log(walk.step().toFixed(1)), 2500);
  ```
- `ui.js` exportiert `renderLineChart()`, `createRangeBar()`, `downsample()`
  und Formatierungshilfen einzeln.

## Nach Änderungen

Der Service Worker liefert Dateien zuerst aus dem Cache. Nach Änderungen
`CACHE_VERSION` in `sw.js` erhöhen (und `APP_VERSION` in `config.js`), damit
Geräte die neue Version laden. Beim Entwickeln hilft in Chrome DevTools unter
*Application → Service Workers* die Option „Update on reload“.
