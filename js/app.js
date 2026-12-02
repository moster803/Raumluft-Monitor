/**
 * app.js – Start und Ablauf des Raumluft-Monitors
 * ================================================
 *
 * Verbindet Konfiguration, Simulation und Oberfläche:
 *   1. Konfiguration prüfen, Simulation anlegen (letzte Stunde wird vorberechnet)
 *   2. Messvorgang mit Fortschrittsring zeigen (ca. 4 Sekunden)
 *   3. Hauptansicht zeigen und den Takt der Simulation starten
 *   4. Verlaufsdiagramm und "Neu messen" steuern
 *   5. Service Worker für den Offline-Betrieb registrieren
 */

import {
  METRICS,
  ROOMS,
  TIMING,
  SIMULATION,
  CALIBRATION_STEPS,
  DEFAULTS,
} from './config.js';
import { AirQualitySimulator, statusOf, worstStatus, validateMetrics } from './simulation.js';
import { MonitorUI } from './ui.js';

/* ------------------------------------------------------------------------ */
/* Zustand                                                                  */
/* ------------------------------------------------------------------------ */

const STORAGE_KEY = 'raumluft-monitor:settings';

/** Gespeicherte Einstellungen lesen (localStorage kann gesperrt sein). */
function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
}

function saveSettings() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ chartMetric: state.chartMetric }),
    );
  } catch {
    /* ohne Speicher geht es auch */
  }
}

const saved = loadSettings();
const state = {
  /** Es gibt nur einen Messort (siehe ROOMS in config.js). */
  room: ROOMS[0].id,
  chartMetric: METRICS.some((m) => m.id === saved.chartMetric)
    ? saved.chartMetric
    : DEFAULTS.chartMetric,
  measuring: false,
};

const metricById = (id) => METRICS.find((m) => m.id === id);

/* ------------------------------------------------------------------------ */
/* Initialisierung                                                          */
/* ------------------------------------------------------------------------ */

// Konfiguration prüfen – Fehler landen in der Entwicklerkonsole.
for (const warning of validateMetrics(METRICS, ROOMS)) console.warn('[config]', warning);

const ui = new MonitorUI(document);
const simulator = new AirQualitySimulator({
  metrics: METRICS,
  rooms: ROOMS,
  timing: TIMING,
  simulation: SIMULATION,
});

ui.renderMetricCards(METRICS, (id) => {
  selectChartMetric(id);
  ui.scrollToChart();
});
ui.renderChartPicker(METRICS, state.chartMetric, selectChartMetric);
ui.onRemeasure(() => runMeasurement());
simulator.subscribe(render);

/* ------------------------------------------------------------------------ */
/* Rendering                                                                */
/* ------------------------------------------------------------------------ */

/** Zeichnet Karten, Zusammenfassung und Verlauf. */
function render() {
  const { time, values } = simulator.getCurrent(state.room);
  const statuses = {};
  for (const metric of METRICS) statuses[metric.id] = statusOf(metric, values[metric.id]);
  const overall = worstStatus(Object.values(statuses));

  ui.updateValues(values, statuses, overall, time);
  renderChart(time);
}

function renderChart(time = simulator.lastTime) {
  const metric = metricById(state.chartMetric);
  ui.renderChart(metric, simulator.getHistory(state.room, metric.id), time, TIMING.historyMs);
}

/* ------------------------------------------------------------------------ */
/* Interaktion                                                              */
/* ------------------------------------------------------------------------ */

function selectChartMetric(id) {
  state.chartMetric = id;
  ui.setChartMetric(metricById(id));
  saveSettings();
  renderChart();
}

/* ------------------------------------------------------------------------ */
/* Messvorgang                                                              */
/* ------------------------------------------------------------------------ */

/**
 * Zeigt den simulierten Messvorgang mit Fortschrittsring.
 * @returns {Promise<void>} erfüllt, sobald die Messung abgeschlossen ist
 */
function runMeasurement() {
  if (state.measuring) return Promise.resolve();
  state.measuring = true;
  simulator.stop();
  ui.showView('measure');

  return new Promise((resolve) => {
    let startTime = null; // wird im ersten Frame gesetzt (gleiche Zeitbasis wie rAF)
    const frame = (now) => {
      startTime ??= now;
      const linear = Math.min(1, Math.max(0, (now - startTime) / TIMING.calibrationMs));
      // sanftes Ein- und Auslaufen des Rings
      const eased = linear < 0.5 ? 2 * linear * linear : 1 - (-2 * linear + 2) ** 2 / 2;
      const step = [...CALIBRATION_STEPS].reverse().find((s) => linear >= s.from);
      ui.setMeasureProgress(eased, step.text);

      if (linear < 1) {
        requestAnimationFrame(frame);
        return;
      }
      // kurze Pause bei 100 %, dann Ergebnis zeigen
      setTimeout(() => {
        state.measuring = false;
        simulator.tick(); // frischer Messwert zum Abschluss
        ui.showView('main');
        simulator.start();
        resolve();
      }, 350);
    };
    requestAnimationFrame(frame);
  });
}

/* ------------------------------------------------------------------------ */
/* Hintergrund / Vordergrund                                                */
/* ------------------------------------------------------------------------ */

// Im Hintergrund pausieren; beim Zurückkehren holt die Simulation die
// verpasste Zeit nach, sodass der Verlauf keine Lücke hat.
document.addEventListener('visibilitychange', () => {
  if (state.measuring) return;
  if (document.hidden) {
    simulator.stop();
  } else {
    simulator.tick();
    simulator.start();
  }
});

/* ------------------------------------------------------------------------ */
/* Service Worker                                                           */
/* ------------------------------------------------------------------------ */

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker konnte nicht registriert werden:', err);
    });
  });
}

/* ------------------------------------------------------------------------ */
/* Los geht's                                                               */
/* ------------------------------------------------------------------------ */

render();
runMeasurement();
