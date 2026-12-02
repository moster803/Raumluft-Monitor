/**
 * config.js – Zentrale Konfiguration des Raumluft-Monitors
 * ==========================================================
 *
 * Hier stehen ALLE fachlichen Werte an einer Stelle:
 *   - Messgrößen mit Einheit, Anzeigebereich und Ampel-Grenzen
 *   - Schwankungsbereiche der Simulation
 *   - Räume mit ihren leicht unterschiedlichen Grundwerten
 *   - Zeiten (Kalibrierung, Aktualisierungsintervall, Verlaufslänge)
 *   - Texte für die Statusanzeige
 *
 * Die Datei enthält nur Daten, keine Logik. Sie kann daher in anderen
 * Projekten unverändert übernommen oder einfach angepasst werden.
 *
 * WICHTIG: Die Ampel-Grenzen sind grobe Orientierungswerte für dieses
 * Experiment (angelehnt an gängige Empfehlungen, z. B. WHO und Umweltbundesamt).
 * Sie sind keine verbindlichen Grenzwerte.
 */

/** Statusstufen der Ampel. Die Reihenfolge entspricht dem Schweregrad. */
export const STATUS = Object.freeze({
  GOOD: 'good',
  MODERATE: 'moderate',
  POOR: 'poor',
});

/** Schweregrad je Status – wird für den Gesamtstatus verwendet (höchster gewinnt). */
export const STATUS_SEVERITY = Object.freeze({
  good: 0,
  moderate: 1,
  poor: 2,
});

/** Texte zu jeder Statusstufe. */
export const STATUS_TEXT = Object.freeze({
  good: {
    label: 'Gut',
    summary: 'Ihre Luftqualität ist ausgezeichnet',
    detail: 'Alle Werte liegen im grünen Bereich.',
  },
  moderate: {
    label: 'Erhöht',
    summary: 'Ihre Luftqualität ist in Ordnung',
    detail: 'Einzelne Werte sind erhöht. Lüften kann helfen.',
  },
  poor: {
    label: 'Kritisch',
    summary: 'Ihre Luftqualität ist schlecht',
    detail: 'Bitte lüften Sie den Raum.',
  },
});

/** Zeiten in Millisekunden. */
export const TIMING = Object.freeze({
  /** Dauer des Messvorgangs beim Start. */
  calibrationMs: 4000,
  /** Neue Werte kommen in zufälligen Abständen zwischen min und max. */
  tickMinMs: 2000,
  tickMaxMs: 3000,
  /** Wie weit der Verlauf zurückreicht. */
  historyMs: 60 * 60 * 1000,
});

/** Texte, die während des Messvorgangs nacheinander erscheinen. */
export const CALIBRATION_STEPS = Object.freeze([
  { from: 0.0, text: 'Sensoren werden kalibriert' },
  { from: 0.4, text: 'Luftprobe wird analysiert' },
  { from: 0.75, text: 'Werte werden ausgewertet' },
]);

/** Allgemeine Parameter des Zufallsgenerators (siehe simulation.js). */
export const SIMULATION = Object.freeze({
  /**
   * Glättung: Anteil, um den sich der angezeigte Wert pro Schritt dem
   * Zielwert nähert (0 = gar nicht, 1 = sofort). Kleine Werte = ruhige Kurve.
   */
  smoothing: 0.2,
  /** Rückstellkraft: zieht das Ziel pro Schritt leicht zum Grundwert zurück. */
  reversion: 0.015,
  /**
   * Trägheit: wie stark die Bewegungsrichtung von Schritt zu Schritt erhalten
   * bleibt (0 = zittrig, 0.95 = sehr weiche Wellen).
   */
  inertia: 0.9,
});

/**
 * Messgrößen
 * ----------
 * Aufbau eines Eintrags:
 *
 *   id        eindeutiger Schlüssel
 *   name      Anzeigename
 *   symbol    chemisches Zeichen oder Kürzel (optional)
 *   unit      Einheit
 *   decimals  Nachkommastellen in der Anzeige
 *   scale     [min, max] – Bereich des Balkens in der Karte
 *   bands     Ampel-Bereiche, aufsteigend. Ein Band gilt von der Obergrenze
 *             des vorherigen Bands (einschließlich) bis `upTo` (ausschließlich).
 *             Das letzte Band muss `upTo: Infinity` haben.
 *   sim       Simulation: min/max = Schwankungsbereich (muss komplett im
 *             grünen Band liegen), base = typischer Wert, volatility =
 *             Stärke der Zufallsschritte als Anteil von (max - min).
 *   info      kurze Erklärung für die Info-Seite
 */
export const METRICS = Object.freeze([
  {
    id: 'o2',
    name: 'Sauerstoff',
    symbol: 'O₂',
    unit: '%',
    decimals: 1,
    scale: [18.5, 23],
    bands: [
      { upTo: 19.5, status: 'poor' },
      { upTo: 20.5, status: 'moderate' },
      { upTo: 21.5, status: 'good' },
      { upTo: 22.5, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 20.8, max: 21.0, base: 20.9, volatility: 0.03 },
    info: 'Normale Außenluft enthält etwa 20,9 % Sauerstoff.',
  },
  {
    id: 'co',
    name: 'Kohlenmonoxid',
    symbol: 'CO',
    unit: 'ppm',
    decimals: 1,
    scale: [0, 15],
    bands: [
      { upTo: 4, status: 'good' },
      { upTo: 9, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 0, max: 2, base: 0.6, volatility: 0.03 },
    info: 'Geruchloses Gas aus unvollständiger Verbrennung.',
  },
  {
    id: 'co2',
    name: 'Kohlendioxid',
    symbol: 'CO₂',
    unit: 'ppm',
    decimals: 0,
    scale: [400, 2200],
    bands: [
      { upTo: 1000, status: 'good' },
      { upTo: 2000, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 450, max: 700, base: 560, volatility: 0.025 },
    info: 'Steigt durch Atemluft. Ein guter Hinweis, wann gelüftet werden sollte.',
  },
  {
    id: 'ch4',
    name: 'Methan',
    symbol: 'CH₄',
    unit: 'ppm',
    decimals: 0,
    scale: [0, 6000],
    bands: [
      { upTo: 1000, status: 'good' },
      { upTo: 5000, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    // Bleibt durch Rundung auf 0 Nachkommastellen in der Anzeige bei 0 ppm.
    sim: { min: 0, max: 0.4, base: 0.1, volatility: 0.03 },
    info: 'Hauptbestandteil von Erdgas. In Wohnräumen normalerweise nicht vorhanden.',
  },
  {
    id: 'radon',
    name: 'Radon',
    symbol: 'Rn',
    unit: 'Bq/m³',
    decimals: 0,
    scale: [0, 400],
    bands: [
      { upTo: 100, status: 'good' },
      { upTo: 300, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 20, max: 60, base: 38, volatility: 0.025 },
    info: 'Natürliches radioaktives Gas aus dem Boden.',
  },
  {
    id: 'hcho',
    name: 'Formaldehyd',
    symbol: 'HCHO',
    unit: 'ppm',
    decimals: 3,
    scale: [0, 0.2],
    bands: [
      { upTo: 0.08, status: 'good' },
      { upTo: 0.16, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 0.01, max: 0.045, base: 0.022, volatility: 0.025 },
    info: 'Kann aus Möbeln, Klebern und Bodenbelägen ausdünsten.',
  },
  {
    id: 'pm25',
    name: 'Feinstaub',
    symbol: 'PM2.5',
    unit: 'µg/m³',
    decimals: 0,
    scale: [0, 50],
    bands: [
      { upTo: 15, status: 'good' },
      { upTo: 35, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 3, max: 10, base: 5.5, volatility: 0.035 },
    info: 'Sehr kleine Partikel, z. B. vom Kochen, von Kerzen oder von draußen.',
  },
  {
    id: 'humidity',
    name: 'Luftfeuchtigkeit',
    symbol: '',
    unit: '%',
    decimals: 0,
    scale: [20, 80],
    bands: [
      { upTo: 30, status: 'poor' },
      { upTo: 40, status: 'moderate' },
      { upTo: 60, status: 'good' },
      { upTo: 70, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 40, max: 55, base: 47, volatility: 0.025 },
    info: 'Relative Luftfeuchtigkeit. 40 bis 60 % gelten als angenehm.',
  },
  {
    id: 'temperature',
    name: 'Temperatur',
    symbol: '',
    unit: '°C',
    decimals: 1,
    scale: [15, 28],
    bands: [
      { upTo: 17, status: 'poor' },
      { upTo: 19, status: 'moderate' },
      { upTo: 24, status: 'good' },
      { upTo: 26, status: 'moderate' },
      { upTo: Infinity, status: 'poor' },
    ],
    sim: { min: 20, max: 23, base: 21.5, volatility: 0.02 },
    info: 'Raumtemperatur. Zwischen 19 und 24 °C fühlen sich die meisten wohl.',
  },
]);

/**
 * Räume
 * -----
 * `base` überschreibt den Grundwert (`sim.base`) einzelner Messgrößen.
 * Der Wert wird automatisch in den Schwankungsbereich (`sim.min`…`sim.max`)
 * eingepasst, kann also nie aus dem grünen Bereich herausführen.
 */
export const ROOMS = Object.freeze([
  {
    id: 'wohnzimmer',
    name: 'Wohnzimmer',
    base: { co2: 560, temperature: 21.8, humidity: 46 },
  },
  {
    id: 'kueche',
    name: 'Küche',
    base: { co2: 620, co: 1.1, pm25: 8, humidity: 51, temperature: 22.3, hcho: 0.028 },
  },
  {
    id: 'schlafzimmer',
    name: 'Schlafzimmer',
    base: { co2: 650, temperature: 20.4, humidity: 48, pm25: 4 },
  },
  {
    id: 'bad',
    name: 'Bad',
    base: { co2: 520, humidity: 54, temperature: 22.6, radon: 45 },
  },
]);

/** Startwerte der Oberfläche. */
export const DEFAULTS = Object.freeze({
  room: 'wohnzimmer',
  chartMetric: 'co2',
});

/** Version, wird auf der Info-Seite angezeigt. Bei Änderungen auch in sw.js anpassen. */
export const APP_VERSION = '1.0.0';
