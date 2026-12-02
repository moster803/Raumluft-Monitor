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

## Auf dem iPhone zum Home-Bildschirm hinzufügen

1. Die App in **Safari** öffnen (siehe „Auf das iPhone bringen“ unten).
2. Unten auf das **Teilen-Symbol** tippen (Quadrat mit Pfeil nach oben).
3. Nach unten scrollen und **„Zum Home-Bildschirm“** wählen.
4. Den Namen („Raumluft“) bei Bedarf anpassen und auf **„Hinzufügen“** tippen.
5. Die App startet ab jetzt vom Home-Bildschirm im Vollbild, ohne Safari-Leisten.

### Auf das iPhone bringen

- **Zum Ausprobieren im WLAN:** Am Rechner `python3 -m http.server 8000` starten,
  die IP-Adresse des Rechners nachsehen (z. B. `192.168.178.20`) und auf dem iPhone
  `http://192.168.178.20:8000` öffnen. Hinzufügen zum Home-Bildschirm funktioniert so,
  **Offline-Betrieb aber nicht**: Safari erlaubt Service Worker nur über HTTPS
  (oder `localhost`).
- **Für vollen Offline-Betrieb:** Den Ordner auf einen HTTPS-Host legen, z. B.
  GitHub Pages, Netlify oder Cloudflare Pages. Alle Pfade sind relativ, die App
  läuft also auch in einem Unterordner. Einmal online öffnen, zum Home-Bildschirm
  hinzufügen – danach startet sie auch im Flugmodus.

## Aufbau

```
index.html            Seitengerüst mit drei Ansichten (Messung, Übersicht, Info)
manifest.json         PWA-Manifest (Name, Farben, Icons, Hochformat)
sw.js                 Service Worker: speichert alle Dateien für den Offline-Betrieb
css/styles.css        Gestaltung, Design-Tokens oben in :root
js/config.js          ALLE Werte: Messgrößen, Ampel-Grenzen, Schwankungsbereiche, Messort, Zeiten
js/simulation.js      Wertegenerator (geglätteter Random Walk), Ampel-Bewertung, Verlauf
js/ui.js              Rendering: Karten, Balken, Zusammenfassung, Liniendiagramm, Menü
js/app.js             Start, Messvorgang, Navigation, Service-Worker-Registrierung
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
