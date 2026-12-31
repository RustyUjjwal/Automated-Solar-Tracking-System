/**
 * Historical Telemetry Chart.js controller with glowing gradient area chart,
 * timeframe filtering (30s / 1m / 5m / 15m / All), and metric switching.
 */
export class TelemetryCharts {
  constructor() {
    this.canvas = document.getElementById('telemetryChart');
    this.emptyEl = document.getElementById('chartEmpty');
    this.subtitleEl = document.getElementById('chartSubtitle');
    this.metric = 'power';
    this.rangeSec = 300; // 'all' or seconds
    this.available = typeof window !== 'undefined' && typeof window.Chart !== 'undefined';
    this.chart = null;

    if (!this.available || !this.canvas) {
      if (this.emptyEl) {
        this.emptyEl.hidden = false;
        this.emptyEl.textContent = 'Chart library unavailable offline. Numeric telemetry remains live.';
      }
      return;
    }

    this._createChart();
  }

  _tokens() {
    const style = getComputedStyle(document.documentElement);
    return {
      line1: style.getPropertyValue('--chart-line-1').trim() || '#38bdf8',
      fill1: style.getPropertyValue('--chart-fill-1').trim() || 'rgba(56, 189, 248, 0.16)',
      line2: style.getPropertyValue('--chart-line-2').trim() || '#22c55e',
      line3: style.getPropertyValue('--chart-line-3').trim() || '#f59e0b',
      line4: style.getPropertyValue('--chart-line-4').trim() || '#a78bfa',
      grid: style.getPropertyValue('--chart-grid').trim() || 'rgba(148,163,184,0.1)',
      tick: style.getPropertyValue('--chart-tick').trim() || '#64748b',
      isDark: document.documentElement.getAttribute('data-theme') !== 'light',
    };
  }

  _gradient(ctx, colorHex) {
    const area = ctx.chart?.chartArea;
    const h = area ? area.bottom - area.top : 260;
    const grad = ctx.chart.ctx.createLinearGradient(0, area ? area.top : 0, 0, (area ? area.top : 0) + h);
    const alphaTop = document.documentElement.getAttribute('data-theme') === 'light' ? 0.22 : 0.26;
    grad.addColorStop(0, hexToRgba(colorHex, alphaTop));
    grad.addColorStop(1, hexToRgba(colorHex, 0.0));
    return grad;
  }

  _createChart() {
    const t = this._tokens();
    this.chart = new window.Chart(this.canvas, {
      type: 'line',
      data: { labels: [], datasets: [] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 180 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: false,
            position: 'bottom',
            labels: {
              color: t.tick,
              boxWidth: 10,
              boxHeight: 2,
              padding: 12,
              font: { family: '"Plus Jakarta Sans", sans-serif', size: 11 },
            },
          },
          tooltip: {
            backgroundColor: t.isDark ? '#0f172a' : '#0f172a',
            borderColor: t.isDark ? '#334155' : '#1e293b',
            borderWidth: 1,
            padding: 10,
            cornerRadius: 6,
            titleFont: { family: '"IBM Plex Mono", monospace', size: 11 },
            bodyFont: { family: '"IBM Plex Mono", monospace', size: 11 },
            displayColors: true,
          },
        },
        elements: {
          line: { tension: 0.34, borderWidth: 2 },
          point: { radius: 0, hoverRadius: 4, hitRadius: 12 },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: t.tick,
              maxTicksLimit: 8,
              maxRotation: 0,
              font: { family: '"IBM Plex Mono", monospace', size: 10.5 },
            },
          },
          y: {
            beginAtZero: false,
            grid: { color: t.grid },
            ticks: {
              color: t.tick,
              maxTicksLimit: 6,
              font: { family: '"IBM Plex Mono", monospace', size: 10.5 },
            },
            title: {
              display: true,
              text: 'W',
              color: t.tick,
              font: { family: '"IBM Plex Mono", monospace', size: 10.5 },
            },
          },
        },
      },
    });
  }

  setMetric(metric) {
    this.metric = metric;
  }

  setRange(range) {
    this.rangeSec = range === 'all' ? 'all' : Number(range);
  }

  render(allHistory, hasRealPower = false) {
    if (!this.available || !this.chart) return { filtered: allHistory };

    const now = Date.now();
    const filtered =
      this.rangeSec === 'all'
        ? allHistory
        : allHistory.filter((row) => now - row.ts <= this.rangeSec * 1000);

    const rows = filtered.length ? filtered : [];
    if (this.emptyEl) this.emptyEl.hidden = rows.length > 0;

    const labels = rows.map((r) => formatTime(r.ts));
    const t = this._tokens();

    let datasets = [];
    let yTitle = '';
    let showLegend = false;
    let subtitle = '';
    let yMin = undefined;
    let yMax = undefined;

    if (this.metric === 'power') {
      subtitle = hasRealPower
        ? 'Measured Power Output (W) vs Time'
        : 'Estimated Power Output (W, derived from LDR — no V/I sensor)';
      yTitle = hasRealPower ? 'Watts (W)' : 'Est. Watts (W)';
      yMin = 0;
      datasets = [
        {
          label: hasRealPower ? 'Power (W)' : 'Est. Power (W)',
          data: rows.map((r) => r.power),
          borderColor: t.line1,
          backgroundColor: (ctx) => this._gradient(ctx, t.line1),
          fill: true,
        },
      ];
    } else if (this.metric === 'compare') {
      subtitle = hasRealPower
        ? 'Measured Tracked vs Geometric Fixed-Mount Model (W)'
        : 'LDR-Estimated Tracked vs Geometric Fixed-Mount Model (W)';
      yTitle = hasRealPower ? 'Watts (W)' : 'Est. Watts (W)';
      yMin = 0;
      showLegend = true;
      datasets = [
        {
          label: hasRealPower ? 'Tracked Panel (W)' : 'Tracked Est. (W)',
          data: rows.map((r) => r.power),
          borderColor: t.line1,
          backgroundColor: (ctx) => this._gradient(ctx, t.line1),
          fill: true,
        },
        {
          label: 'Fixed Model (90°/45°)',
          data: rows.map((r) => r.fixedPower),
          borderColor: t.line3,
          borderDash: [5, 4],
          fill: false,
        },
      ];
    } else if (this.metric === 'efficiency') {
      subtitle = 'Light Index (%, average LDR / 1023 — not measured PV efficiency)';
      yTitle = 'Light Index (%)';
      yMin = 0;
      yMax = 100;
      datasets = [
        {
          label: 'Light Index (%)',
          data: rows.map((r) => r.efficiency),
          borderColor: t.line1,
          backgroundColor: (ctx) => this._gradient(ctx, t.line1),
          fill: true,
        },
      ];
    } else if (this.metric === 'angles') {
      subtitle = 'Azimuth & Elevation Servo Angles (°)';
      yTitle = 'Degrees (°)';
      yMin = 0;
      yMax = 180;
      showLegend = true;
      datasets = [
        { label: 'Azimuth (°)', data: rows.map((r) => r.azimuth), borderColor: t.line1, fill: false },
        { label: 'Elevation (°)', data: rows.map((r) => r.elevation), borderColor: t.line3, fill: false },
      ];
    } else if (this.metric === 'ldr') {
      subtitle = '4-Quadrant LDR Readings (A0–A3)';
      yTitle = 'ADC (0–1023)';
      yMin = 0;
      yMax = 1023;
      showLegend = true;
      datasets = [
        { label: 'TL (A0)', data: rows.map((r) => r.ldr_tl), borderColor: t.line1, fill: false },
        { label: 'TR (A1)', data: rows.map((r) => r.ldr_tr), borderColor: t.line2, fill: false },
        { label: 'BL (A2)', data: rows.map((r) => r.ldr_bl), borderColor: t.line3, fill: false },
        { label: 'BR (A3)', data: rows.map((r) => r.ldr_br), borderColor: t.line4, fill: false },
      ];
    } else {
      subtitle = 'Differential Axis Imbalance (ADC Counts)';
      yTitle = 'Error (ADC)';
      showLegend = true;
      datasets = [
        { label: 'H Error (R − L)', data: rows.map((r) => r.hDiff), borderColor: t.line1, fill: false },
        { label: 'V Error (T − B)', data: rows.map((r) => r.vDiff), borderColor: t.line3, fill: false },
      ];
    }

    if (this.subtitleEl) this.subtitleEl.textContent = subtitle;

    this.chart.data.labels = labels;
    this.chart.data.datasets = datasets;
    this.chart.options.plugins.legend.display = showLegend;
    this.chart.options.plugins.legend.labels.color = t.tick;
    this.chart.options.scales.x.ticks.color = t.tick;
    this.chart.options.scales.y.ticks.color = t.tick;
    this.chart.options.scales.y.grid.color = t.grid;
    this.chart.options.scales.y.title.text = yTitle;
    this.chart.options.scales.y.title.color = t.tick;
    this.chart.options.scales.y.min = yMin;
    this.chart.options.scales.y.max = yMax;

    this.chart.update('none');
    return { filtered: rows };
  }
}

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
