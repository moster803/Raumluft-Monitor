/**
 * ui.js – Darstellung des Raumluft-Monitors
 * ==========================================
 *
 * Dieses Modul kümmert sich ausschließlich um das Rendering. Es kennt keine
 * Timer und erzeugt keine Werte – es bekommt Daten von app.js und zeichnet sie.
 *
 * Wiederverwendbare Einzelteile (exportiert):
 *   formatNumber()     Zahl im deutschen Format, z. B. 0,025
 *   formatTime()       Uhrzeit, z. B. 14:05:09
 *   formatGreenRange() Grüner Bereich als Text, z. B. "unter 1.000 ppm"
 *   createRangeBar() / updateRangeBar()  Kleiner Balken mit Ampel-Zonen
 *   downsample()       Verlauf auf eine feste Anzahl Punkte verdichten
 *   renderLineChart()  Einfaches SVG-Liniendiagramm mit Touch-Crosshair
 *
 * Die Klasse MonitorUI verbindet diese Teile mit dem HTML aus index.html.
 */

import { STATUS_TEXT } from './config.js';
import { bandRanges, greenRange, statusOf } from './simulation.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LOCALE = 'de-DE';

/* ------------------------------------------------------------------------ */
/* Formatierung                                                             */
/* ------------------------------------------------------------------------ */

const numberFormats = new Map();

/** Formatiert eine Zahl mit fester Anzahl Nachkommastellen (deutsch). */
export function formatNumber(value, decimals = 0) {
  if (!numberFormats.has(decimals)) {
    numberFormats.set(
      decimals,
      new Intl.NumberFormat(LOCALE, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }),
    );
  }
  // +0 verhindert die Anzeige von "-0"
  const rounded = Number(value.toFixed(decimals)) + 0;
  return numberFormats.get(decimals).format(rounded);
}

/** Formatiert eine Uhrzeit, optional mit Sekunden. */
export function formatTime(time, withSeconds = true) {
  return new Date(time).toLocaleTimeString(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
  });
}

/** Nachkommastellen für Grenzwerte: so wenige wie möglich. */
function boundDecimals(n) {
  const s = String(n);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

/** Beschreibt den grünen Bereich einer Messgröße als kurzen Text. */
export function formatGreenRange(metric) {
  const g = greenRange(metric);
  if (!g) return '';
  const f = (n) => formatNumber(n, boundDecimals(n));
  const unit = metric.unit; // davor steht ein geschütztes Leerzeichen (kein Umbruch)
  if (g.from === -Infinity || g.from <= metric.scale[0]) return `unter ${f(g.to)}\u00a0${unit}`;
  if (g.to === Infinity) return `ab ${f(g.from)}\u00a0${unit}`;
  return `${f(g.from)} bis ${f(g.to)}\u00a0${unit}`;
}

/* ------------------------------------------------------------------------ */
/* DOM-Helfer                                                               */
/* ------------------------------------------------------------------------ */

/** Erzeugt ein Element mit Klassen, Attributen und Kindern. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child != null) el.append(child);
  }
  return el;
}

/**
 * Scrollt eine waagerechte Chip-Leiste so, dass `chip` sichtbar ist –
 * ohne die Seite senkrecht zu bewegen (anders als scrollIntoView).
 */
function revealChip(container, chip) {
  if (!container.clientWidth) return; // Leiste ist gerade unsichtbar
  const pad = parseFloat(getComputedStyle(container).paddingLeft) || 0;
  const left =
    chip.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
  const right = left + chip.offsetWidth;
  if (left - pad < container.scrollLeft) {
    container.scrollLeft = left - pad;
  } else if (right + pad > container.scrollLeft + container.clientWidth) {
    container.scrollLeft = right + pad - container.clientWidth;
  }
}

/** Erzeugt ein SVG-Element. */
function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

/** Kleine Symbole für den Gesamtstatus (Farbe nie als einziges Merkmal). */
const STATUS_ICONS = {
  good: '<path d="M7 12.5l3.2 3.2L17 9" />',
  moderate: '<path d="M12 7v6" /><path d="M12 16.5v.5" />',
  poor: '<path d="M12 4l9 16H3z" /><path d="M12 10v4" /><path d="M12 17v.5" />',
};

function statusIconSVG(status) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${STATUS_ICONS[status]}</svg>`;
}

/* ------------------------------------------------------------------------ */
/* Balken mit Ampel-Zonen                                                   */
/* ------------------------------------------------------------------------ */

/**
 * Erzeugt einen Balken, der den Anzeigebereich (`metric.scale`) mit dezent
 * eingefärbten Ampel-Zonen zeigt, plus einen Marker für den aktuellen Wert.
 */
export function createRangeBar(metric) {
  const [lo, hi] = metric.scale;
  const pct = (v) => ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100;

  const track = h('span', { class: 'range__track' });
  for (const r of bandRanges(metric)) {
    const left = pct(r.from);
    const right = pct(r.to);
    if (right - left <= 0) continue;
    track.append(
      h('span', {
        class: `range__zone range__zone--${r.status}`,
        style: `left:${left}%;width:${right - left}%`,
      }),
    );
  }
  const marker = h('span', { class: 'range__marker' });
  const bar = h('span', { class: 'range', 'aria-hidden': 'true' }, track, marker);
  bar._pct = pct;
  return bar;
}

/** Setzt den Marker eines mit createRangeBar() erzeugten Balkens. */
export function updateRangeBar(bar, value) {
  bar.lastChild.style.left = `${bar._pct(value)}%`;
}

/* ------------------------------------------------------------------------ */
/* Liniendiagramm                                                           */
/* ------------------------------------------------------------------------ */

/**
 * Verdichtet eine Zeitreihe [{t, v}] auf `buckets` gleich breite Zeitfenster
 * im Bereich [start, end] (Mittelwert je Fenster). Leere Fenster entfallen.
 */
export function downsample(points, start, end, buckets = 120) {
  const width = (end - start) / buckets;
  const sums = new Array(buckets).fill(0);
  const counts = new Array(buckets).fill(0);
  for (const p of points) {
    if (p.t < start || p.t > end) continue;
    const i = Math.min(buckets - 1, Math.floor((p.t - start) / width));
    sums[i] += p.v;
    counts[i] += 1;
  }
  const out = [];
  for (let i = 0; i < buckets; i++) {
    if (counts[i]) out.push({ t: start + (i + 0.5) * width, v: sums[i] / counts[i] });
  }
  // Letzten echten Punkt anhängen, damit die Linie genau beim aktuellen Wert endet.
  const last = points[points.length - 1];
  if (last && last.t <= end) out.push(last);
  return out;
}

/**
 * Zeichnet ein einfaches Liniendiagramm in `container`.
 *
 * Das SVG wird verzerrt auf die Containergröße gestreckt (Linienbreite bleibt
 * dank `vector-effect` konstant). Beschriftungen, Punkt und Tooltip sind
 * HTML-Elemente, damit die Schrift nie verzerrt oder zu klein wird.
 *
 * @param {HTMLElement} container
 * @param {{t:number, v:number}[]} points  zeitlich sortiert
 * @param {object} opts
 * @param {number} opts.start, opts.end     Zeitbereich der x-Achse
 * @param {number} opts.min, opts.max       Wertebereich der y-Achse
 * @param {(v:number)=>string} opts.formatValue
 * @param {(t:number)=>string} opts.formatTime
 * @param {string[]} opts.xLabels           Beschriftungen links, Mitte, rechts
 */
export function renderLineChart(container, points, opts) {
  const W = 1000;
  const H = 300;
  const x = (t) => ((t - opts.start) / (opts.end - opts.start)) * W;
  const y = (v) => H - ((v - opts.min) / (opts.max - opts.min)) * H;

  // Gerüst nur einmal aufbauen, danach nur Pfade aktualisieren.
  if (!container._chart) {
    const plot = svg('svg', {
      viewBox: `0 0 ${W} ${H}`,
      preserveAspectRatio: 'none',
      class: 'chart__svg',
      'aria-hidden': 'true',
    });
    const grid = svg('g', { class: 'chart__grid' });
    for (const gy of [0, H / 2, H]) {
      grid.append(
        svg('line', { x1: 0, x2: W, y1: gy, y2: gy, 'vector-effect': 'non-scaling-stroke' }),
      );
    }
    const defs = svg('defs');
    const gradient = svg('linearGradient', { id: 'chart-fill', x1: 0, x2: 0, y1: 0, y2: 1 });
    gradient.append(
      svg('stop', { offset: '0%', class: 'chart__fill-stop-top' }),
      svg('stop', { offset: '100%', class: 'chart__fill-stop-bottom' }),
    );
    defs.append(gradient);
    const area = svg('path', { class: 'chart__area', fill: 'url(#chart-fill)' });
    const line = svg('path', { class: 'chart__line', 'vector-effect': 'non-scaling-stroke' });
    const cross = svg('line', {
      class: 'chart__cross',
      y1: 0,
      y2: H,
      'vector-effect': 'non-scaling-stroke',
    });
    plot.append(defs, grid, area, line, cross);

    const plotWrap = h('div', { class: 'chart__plot' }, plot);
    const dot = h('span', { class: 'chart__dot' });
    const hoverDot = h('span', { class: 'chart__dot chart__dot--hover', hidden: true });
    const tooltip = h('div', { class: 'chart__tooltip', hidden: true });
    plotWrap.append(dot, hoverDot, tooltip);

    const yTop = h('span', { class: 'chart__ylabel chart__ylabel--top' });
    const yBottom = h('span', { class: 'chart__ylabel chart__ylabel--bottom' });
    plotWrap.append(yTop, yBottom);

    const xAxis = h('div', { class: 'chart__xaxis', 'aria-hidden': 'true' });
    const xs = [h('span'), h('span'), h('span')];
    xAxis.append(...xs);

    container.replaceChildren(plotWrap, xAxis);
    container._chart = { plotWrap, area, line, cross, dot, hoverDot, tooltip, yTop, yBottom, xs };

    // Crosshair + Tooltip bei Maus- oder Fingerbewegung
    const hide = () => {
      const c = container._chart;
      c.cross.style.display = 'none';
      c.hoverDot.hidden = true;
      c.tooltip.hidden = true;
    };
    const show = (event) => {
      const c = container._chart;
      const { points: pts, opts: o } = c.state;
      if (!pts.length) return;
      const rect = plotWrap.getBoundingClientRect();
      const fx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const t = o.start + fx * (o.end - o.start);
      // nächstgelegenen Punkt suchen
      let best = pts[0];
      for (const p of pts) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
      const px = (x(best.t) / W) * 100;
      const py = (y(best.v) / H) * 100;
      c.cross.setAttribute('x1', x(best.t));
      c.cross.setAttribute('x2', x(best.t));
      c.cross.style.display = '';
      c.hoverDot.hidden = false;
      c.hoverDot.style.left = `${px}%`;
      c.hoverDot.style.top = `${py}%`;
      c.tooltip.hidden = false;
      c.tooltip.innerHTML = `<strong>${o.formatValue(best.v)}</strong><span>${o.formatTime(best.t)}</span>`;
      // Tooltip links oder rechts vom Punkt, damit er nicht abgeschnitten wird
      c.tooltip.style.left = `${px}%`;
      c.tooltip.dataset.side = px > 55 ? 'left' : 'right';
    };
    plotWrap.addEventListener('pointerdown', show);
    plotWrap.addEventListener('pointermove', show);
    plotWrap.addEventListener('pointerleave', hide);
    plotWrap.addEventListener('pointercancel', hide);
    plotWrap.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') hide();
    });
    hide();
  }

  const c = container._chart;
  c.state = { points, opts };

  if (points.length) {
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    c.line.setAttribute('d', d);
    const first = points[0];
    const last = points[points.length - 1];
    c.area.setAttribute('d', `${d}L${x(last.t).toFixed(1)},${H}L${x(first.t).toFixed(1)},${H}Z`);
    c.dot.hidden = false;
    c.dot.style.left = `${(x(last.t) / W) * 100}%`;
    c.dot.style.top = `${(y(last.v) / H) * 100}%`;
  } else {
    c.line.removeAttribute('d');
    c.area.removeAttribute('d');
    c.dot.hidden = true;
  }

  c.yTop.textContent = opts.formatValue(opts.max);
  c.yBottom.textContent = opts.formatValue(opts.min);
  opts.xLabels.forEach((label, i) => {
    c.xs[i].textContent = label;
  });
}

/* ------------------------------------------------------------------------ */
/* MonitorUI – verbindet alles mit index.html                               */
/* ------------------------------------------------------------------------ */

export class MonitorUI {
  constructor(root = document) {
    const $ = (sel) => root.querySelector(sel);
    this.el = {
      views: {
        measure: $('#view-measure'),
        main: $('#view-main'),
        info: $('#view-info'),
      },
      measureRing: $('#measure-ring-bar'),
      measurePercent: $('#measure-percent'),
      measureText: $('#measure-text'),
      measureProgress: $('#measure-progress'),
      roomTitle: $('#room-title'),
      rooms: $('#rooms'),
      summary: $('#summary'),
      summaryIcon: $('#summary-icon'),
      summaryTitle: $('#summary-title'),
      summaryDetail: $('#summary-detail'),
      summaryTime: $('#summary-time'),
      metrics: $('#metrics'),
      chartPicker: $('#chart-picker'),
      chartTitle: $('#chart-title'),
      chart: $('#chart'),
      chartStats: $('#chart-stats'),
      chartCard: $('#chart-card'),
      infoRanges: $('#info-ranges'),
      infoVersion: $('#info-version'),
      menuButton: $('#menu-button'),
      menu: $('#menu'),
    };
    /** metricId -> { card, number, pill, pillText, bar } */
    this.cards = new Map();
    this.lastOverall = null;
  }

  /* ---------- Ansichten ---------- */

  /** Zeigt genau eine Ansicht: 'measure' | 'main' | 'info'. */
  showView(name) {
    for (const [key, view] of Object.entries(this.el.views)) {
      view.hidden = key !== name;
    }
    if (name !== 'measure') window.scrollTo(0, 0);
    // Aktive Chips sichtbar machen (ging nicht, solange die Ansicht verborgen war)
    for (const bar of [this.el.rooms, this.el.chartPicker]) {
      const active = bar.querySelector('[aria-selected="true"], [aria-pressed="true"]');
      if (active) revealChip(bar, active);
    }
    // Fokus für Screenreader/Tastatur auf die Überschrift der neuen Ansicht setzen
    const heading = this.el.views[name].querySelector('h1');
    heading?.focus({ preventScroll: true });
  }

  /* ---------- Messvorgang ---------- */

  /**
   * Aktualisiert den Fortschrittsring.
   * @param {number} fraction 0…1
   * @param {string} text     Statuszeile unter dem Ring
   */
  setMeasureProgress(fraction, text) {
    const circle = this.el.measureRing;
    const circumference = 2 * Math.PI * Number(circle.getAttribute('r'));
    circle.style.strokeDasharray = `${circumference}`;
    circle.style.strokeDashoffset = `${circumference * (1 - fraction)}`;
    const percent = Math.round(fraction * 100);
    this.el.measurePercent.textContent = String(percent);
    this.el.measureProgress.setAttribute('aria-valuenow', String(percent));
    if (this.el.measureText.textContent !== text) {
      // kurzer Überblendeffekt beim Textwechsel
      this.el.measureText.classList.remove('is-changing');
      void this.el.measureText.offsetWidth;
      this.el.measureText.classList.add('is-changing');
      this.el.measureText.textContent = text;
    }
  }

  /* ---------- Raumauswahl ---------- */

  renderRooms(rooms, activeId, onSelect) {
    this.el.rooms.replaceChildren(
      ...rooms.map((room) => {
        const btn = h('button', {
          type: 'button',
          class: 'chip',
          role: 'tab',
          'data-room': room.id,
          text: room.name,
        });
        btn.addEventListener('click', () => onSelect(room.id));
        return btn;
      }),
    );
    this.setActiveRoom(rooms.find((r) => r.id === activeId));
  }

  setActiveRoom(room) {
    this.el.roomTitle.textContent = room.name;
    for (const btn of this.el.rooms.children) {
      const active = btn.dataset.room === room.id;
      btn.setAttribute('aria-selected', String(active));
      if (active) revealChip(this.el.rooms, btn);
    }
  }

  /* ---------- Messwert-Karten ---------- */

  renderMetricCards(metrics, onSelect) {
    this.cards.clear();
    const cards = metrics.map((metric) => {
      const number = h('span', { class: 'metric__number', text: '–' });
      const pillText = h('span', { class: 'pill__text', text: '' });
      const pill = h('span', { class: 'pill' }, h('span', { class: 'pill__dot' }), pillText);
      const bar = createRangeBar(metric);

      const card = h(
        'button',
        { type: 'button', class: 'metric card', 'data-metric': metric.id },
        h(
          'span',
          { class: 'metric__head' },
          h(
            'span',
            { class: 'metric__name' },
            metric.name,
            metric.symbol ? h('span', { class: 'metric__symbol', text: metric.symbol }) : null,
          ),
          pill,
        ),
        h('span', { class: 'metric__value' }, number, h('span', { class: 'metric__unit', text: metric.unit })),
        bar,
        h('span', { class: 'metric__norm', text: `Grüner Bereich: ${formatGreenRange(metric)}` }),
      );
      card.addEventListener('click', () => onSelect(metric.id));
      this.cards.set(metric.id, { card, number, pill, pillText, bar, metric });
      return card;
    });
    this.el.metrics.replaceChildren(...cards);
  }

  /**
   * Aktualisiert Karten und Zusammenfassung.
   * @param {Record<string, number>} values   aktuelle Werte je Messgröße
   * @param {Record<string, string>} statuses Status je Messgröße
   * @param {string} overall                  Gesamtstatus
   * @param {number} time                     Zeitpunkt der Messung
   */
  updateValues(values, statuses, overall, time) {
    for (const [id, c] of this.cards) {
      const value = values[id];
      const status = statuses[id];
      const text = formatNumber(value, c.metric.decimals);
      if (c.number.textContent !== text) c.number.textContent = text;
      c.card.dataset.status = status;
      c.pillText.textContent = STATUS_TEXT[status].label;
      updateRangeBar(c.bar, value);
      c.card.setAttribute(
        'aria-label',
        `${c.metric.name}: ${text} ${c.metric.unit}, ${STATUS_TEXT[status].label}. Verlauf anzeigen`,
      );
    }
    this.updateSummary(values, statuses, overall, time);
  }

  updateSummary(values, statuses, overall, time) {
    const { summary, summaryIcon, summaryTitle, summaryDetail, summaryTime } = this.el;
    if (overall !== this.lastOverall) {
      summary.dataset.status = overall;
      summaryIcon.innerHTML = statusIconSVG(overall);
      summaryTitle.textContent = STATUS_TEXT[overall].summary;
      this.lastOverall = overall;
    }
    const all = Object.values(statuses);
    const good = all.filter((s) => s === 'good').length;
    summaryDetail.textContent =
      good === all.length
        ? `Alle ${all.length} Werte liegen im grünen Bereich.`
        : `${good} von ${all.length} Werten im grünen Bereich. ${STATUS_TEXT[overall].detail}`;
    summaryTime.textContent = `${formatTime(time)} Uhr`;
    summaryTime.setAttribute('datetime', new Date(time).toISOString());
  }

  /* ---------- Verlauf ---------- */

  renderChartPicker(metrics, activeId, onSelect) {
    this.el.chartPicker.replaceChildren(
      ...metrics.map((metric) => {
        const btn = h('button', {
          type: 'button',
          class: 'chip chip--small',
          'data-metric': metric.id,
          text: metric.symbol || metric.name,
          'aria-label': metric.name,
        });
        btn.addEventListener('click', () => onSelect(metric.id));
        return btn;
      }),
    );
    this.setChartMetric(metrics.find((m) => m.id === activeId));
  }

  setChartMetric(metric) {
    this.el.chartTitle.textContent = metric.name;
    for (const btn of this.el.chartPicker.children) {
      const active = btn.dataset.metric === metric.id;
      btn.setAttribute('aria-pressed', String(active));
      if (active) revealChip(this.el.chartPicker, btn);
    }
  }

  /** Scrollt sanft zum Verlaufsdiagramm. */
  scrollToChart() {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.el.chartCard.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  /**
   * Zeichnet den Verlauf der letzten Stunde für eine Messgröße.
   * @param {object} metric
   * @param {{t:number, v:number}[]} history
   * @param {number} now
   * @param {number} spanMs  Länge des Zeitfensters
   */
  renderChart(metric, history, now, spanMs) {
    const start = now - spanMs;
    const points = downsample(history, start, now, 120);
    const fmt = (v) => `${formatNumber(v, metric.decimals)}\u00a0${metric.unit}`;

    // y-Bereich: Datenbereich mit etwas Luft, aber nie kleiner als eine
    // Mindestspanne – sonst würde kleinstes Rauschen riesig aussehen.
    let lo = Infinity;
    let hi = -Infinity;
    let sum = 0;
    for (const p of history) {
      if (p.t < start) continue;
      lo = Math.min(lo, p.v);
      hi = Math.max(hi, p.v);
    }
    for (const p of points) sum += p.v;
    const minSpan = Math.max((metric.sim.max - metric.sim.min) * 0.6, 3 * 10 ** -metric.decimals);
    const mid = (lo + hi) / 2;
    const half = Math.max(hi - lo, minSpan) / 2 * 1.15;
    let yMin = mid - half;
    let yMax = mid + half;
    if (yMin < metric.scale[0]) {
      yMax += metric.scale[0] - yMin;
      yMin = metric.scale[0];
    }

    renderLineChart(this.el.chart, points, {
      start,
      end: now,
      min: yMin,
      max: yMax,
      formatValue: fmt,
      formatTime: (t) => `${formatTime(t, false)} Uhr`,
      xLabels: [`vor ${Math.round(spanMs / 60000)} Min.`, `vor ${Math.round(spanMs / 120000)} Min.`, 'jetzt'],
    });

    if (!points.length) {
      this.el.chartStats.textContent = '';
      return;
    }
    const allGreen = statusOf(metric, lo) === 'good' && statusOf(metric, hi) === 'good';
    const avg = sum / points.length;
    this.el.chartStats.innerHTML = `
      <span><span class="stat__label">Tief</span> ${fmt(lo)}</span>
      <span><span class="stat__label">Mittel</span> ${fmt(avg)}</span>
      <span><span class="stat__label">Hoch</span> ${fmt(hi)}</span>
      <span class="stat__note" data-status="${allGreen ? 'good' : 'moderate'}">${
        allGreen ? 'Durchgehend im grünen Bereich' : 'Zeitweise außerhalb des grünen Bereichs'
      }</span>`;
  }

  /* ---------- Info-Seite ---------- */

  renderInfo(metrics, version) {
    const rows = metrics.map((m) =>
      h(
        'li',
        { class: 'norm' },
        h(
          'span',
          { class: 'norm__head' },
          h('span', { class: 'norm__name', text: m.name }),
          h('span', { class: 'norm__range', text: formatGreenRange(m) }),
        ),
        h('span', { class: 'norm__info', text: m.info }),
      ),
    );
    this.el.infoRanges.replaceChildren(...rows);
    this.el.infoVersion.textContent = version;
  }

  /* ---------- Menü ---------- */

  /**
   * Verdrahtet das kleine Menü oben rechts.
   * @param {(action:string)=>void} onAction  'home' | 'info' | 'remeasure'
   */
  initMenu(onAction) {
    const { menuButton, menu } = this.el;
    const open = () => {
      menu.hidden = false;
      menuButton.setAttribute('aria-expanded', 'true');
      menu.querySelector('button')?.focus();
    };
    const close = (focusButton = false) => {
      menu.hidden = true;
      menuButton.setAttribute('aria-expanded', 'false');
      if (focusButton) menuButton.focus();
    };
    menuButton.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.hidden ? open() : close();
    });
    menu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-action]');
      if (!item) return;
      close();
      onAction(item.dataset.action);
    });
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !menu.contains(e.target)) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) close(true);
    });
    this.closeMenu = () => close();
  }
}
