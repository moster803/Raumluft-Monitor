/**
 * simulation.js – Wertegenerator für simulierte Raumluftwerte
 * ===========================================================
 *
 * Es wird NICHTS gemessen. Alle Werte entstehen aus einem geglätteten
 * Zufallspfad (Random Walk) innerhalb eines festen Schwankungsbereichs.
 *
 * Bausteine (einzeln wiederverwendbar):
 *
 *   SmoothedRandomWalk   Eine einzelne Zeitreihe ohne Sprünge.
 *   statusOf()           Ordnet einem Wert anhand der Ampel-Bänder einen Status zu.
 *   worstStatus()        Ermittelt den Gesamtstatus aus mehreren Einzelstatus.
 *   greenRange()         Liefert den grünen Bereich einer Messgröße.
 *   validateMetrics()    Prüft, ob die Konfiguration in sich stimmig ist.
 *   AirQualitySimulator  Verwaltet alle Räume × Messgrößen inkl. Verlauf und Takt.
 *
 * Das Modul hat keine Abhängigkeit zum DOM und funktioniert auch in Node.js.
 */

import { STATUS_SEVERITY } from './config.js';

/* ------------------------------------------------------------------------ */
/* Hilfsfunktionen                                                          */
/* ------------------------------------------------------------------------ */

/** Begrenzt `value` auf den Bereich [min, max]. */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Normalverteilte Zufallszahl (Mittelwert 0, Standardabweichung 1)
 * nach dem Box-Muller-Verfahren. Ergibt natürlichere Schwankungen als
 * gleichverteilte Zufallszahlen.
 */
export function gaussian(random = Math.random) {
  let u = 0;
  while (u === 0) u = random(); // 0 vermeiden, sonst log(0)
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Zufällige Zahl zwischen min und max. */
export function randomBetween(min, max, random = Math.random) {
  return min + (max - min) * random();
}

/* ------------------------------------------------------------------------ */
/* Geglätteter Random Walk                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Erzeugt eine ruhige, realistisch wirkende Zeitreihe.
 *
 * Funktionsweise pro Schritt:
 *   1. Ein unsichtbarer Zielwert bewegt sich mit einer "Geschwindigkeit",
 *      die selbst nur träge zufällig schwankt (Trägheit). Dadurch entstehen
 *      sanfte Wellen statt eines zittrigen Zickzacks.
 *   2. Eine schwache Rückstellkraft zieht das Ziel zum Grundwert zurück,
 *      damit die Reihe nicht dauerhaft am Rand klebt.
 *   3. Verlässt das Ziel den Bereich, wird es an der Grenze gespiegelt.
 *   4. Der sichtbare Wert folgt dem Ziel nur anteilig (exponentielle
 *      Glättung). So entstehen weiche Übergänge statt Sprünge.
 *
 * Weil der sichtbare Wert immer zwischen altem Wert und Ziel liegt und
 * beide im Bereich sind, verlässt er [min, max] garantiert nie.
 */
export class SmoothedRandomWalk {
  /**
   * @param {object} options
   * @param {number} options.min         Untergrenze des Schwankungsbereichs
   * @param {number} options.max         Obergrenze des Schwankungsbereichs
   * @param {number} [options.base]      Grundwert, um den die Reihe pendelt
   * @param {number} [options.volatility=0.025] Schrittweite als Anteil von (max - min)
   * @param {number} [options.smoothing=0.2]   0…1, Anteil der Annäherung an das Ziel
   * @param {number} [options.reversion=0.015] 0…1, Zug zurück zum Grundwert
   * @param {number} [options.inertia=0.9]     0…1, Trägheit der Bewegung (0 = reiner Random Walk)
   * @param {() => number} [options.random=Math.random] Zufallsquelle (für Tests austauschbar)
   */
  constructor({
    min,
    max,
    base = (min + max) / 2,
    volatility = 0.025,
    smoothing = 0.2,
    reversion = 0.015,
    inertia = 0.9,
    random = Math.random,
  }) {
    if (!(max >= min)) throw new RangeError('SmoothedRandomWalk: max muss >= min sein');
    this.min = min;
    this.max = max;
    this.base = clamp(base, min, max);
    this.volatility = volatility;
    this.smoothing = smoothing;
    this.reversion = reversion;
    this.inertia = inertia;
    this.velocity = 0;
    this.random = random;

    // Start leicht zufällig um den Grundwert, damit nicht alle Räume gleich beginnen.
    const span = max - min;
    const start = clamp(this.base + gaussian(random) * span * 0.1, min, max);
    this.target = start;
    this.value = start;
  }

  /** Führt einen Schritt aus und gibt den neuen Wert zurück. */
  step() {
    const span = this.max - this.min;
    if (span === 0) return this.value;

    // 1. Träge Zufallsbewegung: neue Geschwindigkeit = alte (gedämpft) + Zufall
    const noise = gaussian(this.random) * this.volatility * span;
    this.velocity = this.velocity * this.inertia + noise * (1 - this.inertia);
    let target = this.target + this.velocity;
    target += (this.base - target) * this.reversion; // 2. Rückstellkraft

    // 3. An den Grenzen spiegeln (statt nur abschneiden), damit die Kurve
    //    nicht an der Grenze "klebt"; die Bewegungsrichtung kehrt sich um.
    if (target > this.max) {
      target = this.max - (target - this.max);
      this.velocity = -Math.abs(this.velocity);
    }
    if (target < this.min) {
      target = this.min + (this.min - target);
      this.velocity = Math.abs(this.velocity);
    }
    this.target = clamp(target, this.min, this.max);

    // 4. Glättung
    this.value += (this.target - this.value) * this.smoothing;
    this.value = clamp(this.value, this.min, this.max);
    return this.value;
  }
}

/* ------------------------------------------------------------------------ */
/* Bewertung (Ampel)                                                        */
/* ------------------------------------------------------------------------ */

/**
 * Liefert den Status ('good' | 'moderate' | 'poor') eines Werts.
 * @param {{bands: {upTo:number, status:string}[]}} metric
 * @param {number} value
 */
export function statusOf(metric, value) {
  for (const band of metric.bands) {
    if (value < band.upTo) return band.status;
  }
  return metric.bands[metric.bands.length - 1].status;
}

/** Ermittelt den schlechtesten Status einer Liste (für den Gesamtstatus). */
export function worstStatus(statuses) {
  let worst = 'good';
  for (const s of statuses) {
    if ((STATUS_SEVERITY[s] ?? 0) > STATUS_SEVERITY[worst]) worst = s;
  }
  return worst;
}

/**
 * Wandelt die Bänder in Bereiche mit Unter- und Obergrenze um.
 * Das erste Band beginnt bei -Infinity.
 * @returns {{from:number, to:number, status:string}[]}
 */
export function bandRanges(metric) {
  let from = -Infinity;
  return metric.bands.map((band) => {
    const range = { from, to: band.upTo, status: band.status };
    from = band.upTo;
    return range;
  });
}

/** Liefert den (ersten) grünen Bereich einer Messgröße als {from, to}. */
export function greenRange(metric) {
  return bandRanges(metric).find((r) => r.status === 'good') ?? null;
}

/**
 * Prüft die Konfiguration und gibt eine Liste von Warnungen zurück.
 * Insbesondere: Der Schwankungsbereich muss komplett im grünen Bereich liegen.
 */
export function validateMetrics(metrics, rooms = []) {
  const warnings = [];
  for (const m of metrics) {
    const green = greenRange(m);
    if (!green) {
      warnings.push(`${m.id}: kein grünes Band definiert`);
      continue;
    }
    if (m.sim.min < green.from || m.sim.max >= green.to) {
      warnings.push(
        `${m.id}: Schwankungsbereich ${m.sim.min}–${m.sim.max} liegt nicht ` +
          `vollständig im grünen Bereich ${green.from}–${green.to}`,
      );
    }
    if (m.bands[m.bands.length - 1].upTo !== Infinity) {
      warnings.push(`${m.id}: letztes Band braucht upTo: Infinity`);
    }
  }
  for (const room of rooms) {
    for (const id of Object.keys(room.base ?? {})) {
      if (!metrics.some((m) => m.id === id)) {
        warnings.push(`Raum ${room.id}: unbekannte Messgröße "${id}"`);
      }
    }
  }
  return warnings;
}

/* ------------------------------------------------------------------------ */
/* Simulator für alle Räume                                                 */
/* ------------------------------------------------------------------------ */

/**
 * Simuliert alle Messgrößen für alle Räume gleichzeitig.
 *
 * - Alle Räume laufen parallel, damit beim Raumwechsel ein lückenloser
 *   Verlauf vorhanden ist.
 * - Beim Erzeugen wird die letzte Stunde vorberechnet (Verlauf ist sofort gefüllt).
 * - War die App im Hintergrund (Timer pausiert), werden die fehlenden
 *   Schritte beim nächsten Takt nachgeholt.
 *
 * Verwendung:
 *   const sim = new AirQualitySimulator({ metrics, rooms, timing, simulation });
 *   const off = sim.subscribe((time) => { ... sim.getCurrent('kueche') ... });
 *   sim.start();
 */
export class AirQualitySimulator {
  /**
   * @param {object} options
   * @param {object[]} options.metrics      Messgrößen (siehe config.js)
   * @param {object[]} options.rooms        Räume (siehe config.js)
   * @param {object}   options.timing       { tickMinMs, tickMaxMs, historyMs }
   * @param {object}   [options.simulation] { smoothing, reversion, inertia }
   * @param {number}   [options.now=Date.now()]
   */
  constructor({ metrics, rooms, timing, simulation = {}, now = Date.now() }) {
    this.metrics = metrics;
    this.rooms = rooms;
    this.timing = timing;
    this.listeners = new Set();
    this.timer = null;

    /** series[roomId][metricId] = { walk, history: [{t, v}] } */
    this.series = {};
    for (const room of rooms) {
      this.series[room.id] = {};
      for (const metric of metrics) {
        const base = room.base?.[metric.id] ?? metric.sim.base;
        this.series[room.id][metric.id] = {
          walk: new SmoothedRandomWalk({
            ...metric.sim,
            base,
            smoothing: simulation.smoothing,
            reversion: simulation.reversion,
            inertia: simulation.inertia,
          }),
          history: [],
        };
      }
    }

    // Letzte Stunde vorberechnen.
    this.lastTime = now - timing.historyMs;
    this.advanceTo(now);
  }

  /** Mittlerer Abstand zwischen zwei Schritten. */
  get averageStepMs() {
    return (this.timing.tickMinMs + this.timing.tickMaxMs) / 2;
  }

  /**
   * Rechnet die Simulation bis zum Zeitpunkt `time` weiter.
   * Lücken (z. B. nach dem Aufwachen aus dem Hintergrund) werden mit
   * Zwischenschritten gefüllt, maximal für die Länge des Verlaufs.
   */
  advanceTo(time) {
    const { historyMs, tickMaxMs } = this.timing;
    let t = Math.max(this.lastTime, time - historyMs);
    while (time - t > tickMaxMs) {
      t += this.averageStepMs;
      this.#stepAll(t);
    }
    this.#stepAll(time);
    this.lastTime = time;
  }

  /** Ein Schritt für alle Reihen; ältere Verlaufswerte werden verworfen. */
  #stepAll(time) {
    const cutoff = time - this.timing.historyMs;
    for (const room of Object.values(this.series)) {
      for (const s of Object.values(room)) {
        s.history.push({ t: time, v: s.walk.step() });
        // Ältere Einträge vorne entfernen (Liste ist zeitlich sortiert).
        let drop = 0;
        while (drop < s.history.length && s.history[drop].t < cutoff) drop++;
        if (drop) s.history.splice(0, drop);
      }
    }
  }

  /** Startet den Takt (zufälliger Abstand zwischen tickMinMs und tickMaxMs). */
  start() {
    if (this.timer) return;
    const schedule = () => {
      const delay = randomBetween(this.timing.tickMinMs, this.timing.tickMaxMs);
      this.timer = setTimeout(() => {
        this.tick();
        schedule();
      }, delay);
    };
    schedule();
  }

  /** Hält den Takt an. */
  stop() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** Führt sofort einen Schritt aus und benachrichtigt alle Abonnenten. */
  tick(time = Date.now()) {
    this.advanceTo(time);
    for (const fn of this.listeners) fn(time);
  }

  /**
   * Meldet eine Funktion an, die nach jedem Schritt aufgerufen wird.
   * @returns {() => void} Funktion zum Abmelden
   */
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Aktuelle Werte eines Raums.
   * @returns {{ time:number, values: Record<string, number> }}
   */
  getCurrent(roomId) {
    const room = this.series[roomId];
    const values = {};
    for (const [id, s] of Object.entries(room)) values[id] = s.walk.value;
    return { time: this.lastTime, values };
  }

  /** Verlauf einer Messgröße in einem Raum als Liste von {t, v}. */
  getHistory(roomId, metricId) {
    return this.series[roomId][metricId].history;
  }
}
