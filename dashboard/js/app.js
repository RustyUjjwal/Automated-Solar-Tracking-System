/**
 * Main controller wiring Demo mode, Web Serial hardware transport, charts, visualizer, and UI.
 */
import { SerialManager } from './serial.js';
import { SolarSimulator } from './simulator.js';
import { TelemetryCharts } from './charts.js';
import { SolarVisualizer } from './visualizer.js';
import { DashboardUI } from './ui.js';

const H_MIN = 20;
const H_MAX = 160;
const V_MIN = 30;
const V_MAX = 150;
const USB_HISTORY_KEY = 'solar-dash-history-usb';

class SolarTelemetryApp {
  constructor() {
    this.ui = new DashboardUI();
    this.viz = new SolarVisualizer();
    this.charts = new TelemetryCharts();

    this.source = 'offline'; // 'offline' | 'demo' | 'connected'
    this.paused = false;
    this.unit = 'C';
    this.lastUpdateTs = null;
    this.peakPower = 0;
    this.history = [];
    this.lastTempAlertTs = 0;

    this.thresholds = loadJson('solar-dash-thresholds', {
      deadband: 25,
      lowEff: 40,
      highTemp: 45,
    });

    this.state = {
      source: 'offline',
      mode: 'automatic',
      active: false,
      stopped: false,
      tracking: false,
      azimuth: 90,
      elevation: 90,
      ldr_tl: 0,
      ldr_tr: 0,
      ldr_bl: 0,
      ldr_br: 0,
      avgLight: 0,
      hDiff: 0,
      vDiff: 0,
      hasRealPower: false,
      voltage: null,
      current: null,
      power: 0,
      fixedPower: 0,
      effDeltaPct: 0,
      efficiency: 0,
      temp: 0,
    };

    this.serial = new SerialManager({
      onData: (line) => this.ingestRaw(line),
      onStatus: (msg) => this.ui.addAlert('info', msg),
      onError: (err) => this.ui.addAlert('error', `Serial error: ${err.message}`),
      onDisconnect: () => {
        this.source = 'offline';
        this.state.source = 'offline';
        this.state.active = false;
        this.ui.setSource('offline');
        this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
        this.ui.updateControls({ ...this.state, paused: this.paused });
        this.ui.addAlert('warn', 'Arduino USB serial disconnected.');
      },
    });

    this.sim = new SolarSimulator({
      onFrame: (line) => this.ingestRaw(line),
    });

    this.sim.setDeadband(this.thresholds.deadband);
    this._bindEvents();
    this._startAgeTicker();

    // Stay idle on launch until the user clicks Start Demo or connects USB hardware
    this.ui.setSource('offline');
    this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
    this.ui.updateControls({ ...this.state, paused: this.paused });
    this.viz.update({ ...this.state, showSun: false });
    this._refreshChartAndStats();
  }

  _bindEvents() {
    // Theme toggle
    document.getElementById('themeBtn').addEventListener('click', () => {
      this.ui.toggleTheme();
      this.charts.render(this.history, this.state.hasRealPower);
    });

    // Temperature units (°C / °F)
    document.getElementById('unitCBtn').addEventListener('click', () => {
      this.unit = 'C';
      this.ui.setUnit('C');
      this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
    });
    document.getElementById('unitFBtn').addEventListener('click', () => {
      this.unit = 'F';
      this.ui.setUnit('F');
      this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
    });

    // Header actions: Demo & Connect USB
    document.getElementById('demoBtn').addEventListener('click', () => {
      if (this.source === 'demo') this.stopDemo();
      else this.startDemo();
    });
    document.getElementById('connectBtn').addEventListener('click', () => this.toggleSerial());

    // Timeframe tabs
    document.querySelectorAll('[data-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
        this.charts.setRange(btn.dataset.range);
        this._refreshChartAndStats();
      });
    });

    // Metric series tabs
    document.querySelectorAll('[data-metric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-metric]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
        this.charts.setMetric(btn.dataset.metric);
        this._refreshChartAndStats();
      });
    });

    // Sampling interval selector
    document.getElementById('intervalSelect').addEventListener('change', (e) => {
      const ms = Number(e.target.value);
      this.sim.setIntervalMs(ms);
      this.ui.toast(`Sampling interval set to ${ms < 1000 ? `${ms} ms` : `${ms / 1000}s`}`);
    });

    // Tracking mode buttons
    document.getElementById('autoModeBtn').addEventListener('click', () => {
      this.state.mode = 'automatic';
      this.sendCommand('AUTO');
      this.ui.updateControls({ ...this.state, paused: this.paused });
    });
    document.getElementById('manualModeBtn').addEventListener('click', () => {
      this.state.mode = 'manual';
      this.sendCommand('MANUAL');
      this.ui.updateControls({ ...this.state, paused: this.paused });
    });

    // Manual servo sliders (clamped to firmware mechanical limits)
    document.getElementById('azSlider').addEventListener('input', (e) => {
      if (this.state.stopped) return;
      const val = clamp(Number(e.target.value), H_MIN, H_MAX);
      this.state.azimuth = val;
      document.getElementById('azSliderVal').textContent = `${val}°`;
      this.viz.update({
        ...this.state,
        sunAz: this.sim.state.sunAz,
        showSun: this.source === 'demo',
      });
      if (this.state.mode === 'manual') this.sendCommand(`H${val}`, true);
    });
    document.getElementById('elSlider').addEventListener('input', (e) => {
      if (this.state.stopped) return;
      const val = clamp(Number(e.target.value), V_MIN, V_MAX);
      this.state.elevation = val;
      document.getElementById('elSliderVal').textContent = `${val}°`;
      this.viz.update({
        ...this.state,
        sunAz: this.sim.state.sunAz,
        showSun: this.source === 'demo',
      });
      if (this.state.mode === 'manual') this.sendCommand(`V${val}`, true);
    });

    // Demo sun sliders
    document.getElementById('sunAzSlider').addEventListener('input', (e) => {
      const val = clamp(Number(e.target.value), H_MIN, H_MAX);
      document.getElementById('sunAzVal').textContent = `${val}°`;
      this.sim.setSun({ sunAz: val });
      this.viz.update({ ...this.state, sunAz: val, showSun: this.source === 'demo' });
    });
    document.getElementById('sunElSlider').addEventListener('input', (e) => {
      const val = clamp(Number(e.target.value), V_MIN, V_MAX);
      document.getElementById('sunElVal').textContent = `${val}°`;
      this.sim.setSun({ sunEl: val });
    });

    // Pause / Resume collection
    document.getElementById('pauseBtn').addEventListener('click', () => {
      this.paused = !this.paused;
      this.ui.updateControls({ ...this.state, paused: this.paused });
      this.ui.toast(this.paused ? 'Data collection paused' : 'Data collection resumed');
    });

    // Hardware actions
    document.getElementById('centerBtn').addEventListener('click', () => {
      if (this.state.stopped) {
        this.ui.toast('System is stopped — press Start first');
        return;
      }
      this.state.azimuth = 90;
      this.state.elevation = 90;
      this.sendCommand('CENTER');
      this.ui.updateControls({ ...this.state, paused: this.paused });
      this.viz.update({ ...this.state, sunAz: this.sim.state.sunAz, showSun: this.source === 'demo' });
      this.ui.toast('Center command sent (90° / 90°)');
    });
    document.getElementById('startBtn').addEventListener('click', () => {
      this.state.stopped = false;
      this.state.active = true;
      this.state.mode = 'automatic';
      this.sendCommand('START');
      this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
      this.ui.updateControls({ ...this.state, paused: this.paused });
      this.ui.toast('Start command (START) sent');
    });
    document.getElementById('stopBtn').addEventListener('click', () => {
      this.state.stopped = true;
      this.state.active = false;
      this.state.tracking = false;
      this.sendCommand('STOP');
      this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
      this.ui.updateControls({ ...this.state, paused: this.paused });
      this.ui.addAlert('error', 'Software stop (STOP) sent — press Start to resume.');
      this.ui.toast('Software stop sent');
    });

    // Clear & reset controls
    document.getElementById('clearHistoryBtn').addEventListener('click', () => {
      this.clearHistory({ clearSavedUsb: this.source === 'connected' });
    });
    document.getElementById('sidebarClearHistoryBtn').addEventListener('click', () => {
      this.clearHistory({ clearSavedUsb: true });
    });
    document.getElementById('resetAllBtn').addEventListener('click', () => {
      this.resetAll();
    });
    document.getElementById('clearAlertsBtn').addEventListener('click', () => {
      this.ui.clearAlerts();
    });

    // Serial Monitor drawer toggle & command form
    const toggleSerialBtn = document.getElementById('toggleSerialBtn');
    const serialBody = document.getElementById('serialBody');
    const clearSerialBtn = document.getElementById('clearSerialBtn');
    toggleSerialBtn.addEventListener('click', () => {
      const open = serialBody.hidden;
      serialBody.hidden = !open;
      clearSerialBtn.hidden = !open;
      toggleSerialBtn.textContent = open ? 'Collapse' : 'Expand';
      toggleSerialBtn.setAttribute('aria-expanded', String(open));
    });
    clearSerialBtn.addEventListener('click', () => this.ui.clearSerialLog());
    document.getElementById('serialForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('serialInput');
      const cmd = input.value.trim().toUpperCase();
      if (!cmd) return;
      this.sendCommand(cmd);
      input.value = '';
    });

    // Exports
    document.getElementById('exportJsonBtn').addEventListener('click', () => {
      if (!this.history.length) return this.ui.toast('No history to export');
      const name = `solar-telemetry-${timestampSlug()}.json`;
      this.ui.downloadFile(name, JSON.stringify(this.history, null, 2), 'application/json');
      this.ui.toast(`Exported ${this.history.length} samples to JSON`);
    });
    document.getElementById('exportCsvBtn').addEventListener('click', () => {
      if (!this.history.length) return this.ui.toast('No history to export');
      const keys = ['ts', 'source', 'azimuth', 'elevation', 'ldr_tl', 'ldr_tr', 'ldr_bl', 'ldr_br', 'hDiff', 'vDiff', 'hasRealPower', 'power', 'fixedPower', 'voltage', 'current', 'efficiency', 'temp', 'mode', 'active', 'stopped'];
      const lines = [keys.join(',')];
      for (const row of this.history) {
        lines.push(keys.map((k) => {
          if (k === 'ts') return new Date(row.ts).toISOString();
          return row[k] === null || row[k] === undefined ? '' : row[k];
        }).join(','));
      }
      const name = `solar-telemetry-${timestampSlug()}.csv`;
      this.ui.downloadFile(name, lines.join('\n'), 'text/csv;charset=utf-8;');
      this.ui.toast(`Exported ${this.history.length} samples to CSV`);
    });

    // Modals: Thresholds & Hardware Guide
    const threshModal = document.getElementById('thresholdsModal');
    const guideModal = document.getElementById('guideModal');

    document.getElementById('thresholdsBtn').addEventListener('click', () => {
      document.getElementById('deadbandInput').value = String(this.thresholds.deadband);
      document.getElementById('lowEffInput').value = String(this.thresholds.lowEff);
      document.getElementById('highTempInput').value = String(this.thresholds.highTemp);
      threshModal.hidden = false;
    });
    document.getElementById('threshCancelBtn').addEventListener('click', () => {
      threshModal.hidden = true;
    });
    document.getElementById('threshSaveBtn').addEventListener('click', () => {
      this.thresholds.deadband = clamp(Number(document.getElementById('deadbandInput').value) || 25, 5, 100);
      this.thresholds.lowEff = clamp(Number(document.getElementById('lowEffInput').value) || 40, 10, 90);
      this.thresholds.highTemp = clamp(Number(document.getElementById('highTempInput').value) || 45, 20, 80);
      saveJson('solar-dash-thresholds', this.thresholds);
      this.sim.setDeadband(this.thresholds.deadband);
      threshModal.hidden = true;
      this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);

      if (this.source === 'connected') {
        this.sendCommand(`TOL${this.thresholds.deadband}`, true);
        this.ui.addAlert('info', `Thresholds saved locally. Sent TOL${this.thresholds.deadband} (awaiting Arduino confirmation).`);
      } else if (this.source === 'demo') {
        this.sendCommand(`TOL${this.thresholds.deadband}`, true);
      } else {
        this.ui.addAlert('info', `Thresholds saved locally (deadband ±${this.thresholds.deadband} ADC). Connect USB to send TOL command.`);
      }
    });
    threshModal.addEventListener('click', (e) => {
      if (e.target === threshModal) threshModal.hidden = true;
    });

    document.getElementById('guideBtn').addEventListener('click', () => {
      guideModal.hidden = false;
    });
    document.getElementById('guideCloseBtn').addEventListener('click', () => {
      guideModal.hidden = true;
    });
    document.getElementById('guideCloseXBtn')?.addEventListener('click', () => {
      guideModal.hidden = true;
    });
    guideModal.addEventListener('click', (e) => {
      if (e.target === guideModal) guideModal.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        threshModal.hidden = true;
        guideModal.hidden = true;
      }
    });
  }

  async startDemo() {
    if (this.source === 'connected') await this.serial.disconnect();
    this.source = 'demo';
    this.paused = false;
    this.state.stopped = false;
    this.ui.setSource('demo');

    // Fresh demo history (never mixes with saved USB hardware recordings)
    this.history = [];
    this.peakPower = 0;
    const seeded = this.sim.seedHistory(32);
    for (const pkt of seeded) {
      this._processPacket(pkt, pkt.ts, false);
    }
    this._refreshChartAndStats();
    this.sim.start();
  }

  stopDemo() {
    this.sim.stop();
    this.source = 'offline';
    this.state.source = 'offline';
    this.state.active = false;
    this.state.tracking = false;
    this.ui.setSource('offline');
    this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
    this.ui.updateControls({ ...this.state, paused: this.paused });
    this.viz.update({ ...this.state, showSun: false });
  }

  clearHistory({ clearSavedUsb = false } = {}) {
    this.history = [];
    this.peakPower = 0;
    if (clearSavedUsb) {
      localStorage.removeItem(USB_HISTORY_KEY);
    }
    this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
    this._refreshChartAndStats();
    this.ui.toast(clearSavedUsb ? 'History & saved USB data cleared' : 'Chart history cleared');
  }

  resetAll() {
    this.history = [];
    this.peakPower = 0;
    this.lastTempAlertTs = 0;
    localStorage.removeItem(USB_HISTORY_KEY);
    localStorage.removeItem('solar-dash-thresholds');
    this.thresholds = { deadband: 25, lowEff: 40, highTemp: 45 };
    this.sim.setDeadband(this.thresholds.deadband);

    this.ui.clearAlerts();
    this.ui.clearSerialLog();

    if (this.source === 'offline') {
      this.lastUpdateTs = null;
      this.ui.setLastUpdateText('Never');
      this.state = {
        source: 'offline',
        mode: 'automatic',
        active: false,
        stopped: false,
        tracking: false,
        azimuth: 90,
        elevation: 90,
        ldr_tl: 0,
        ldr_tr: 0,
        ldr_bl: 0,
        ldr_br: 0,
        avgLight: 0,
        hDiff: 0,
        vDiff: 0,
        hasRealPower: false,
        voltage: null,
        current: null,
        power: 0,
        fixedPower: 0,
        effDeltaPct: 0,
        efficiency: 0,
        temp: 0,
      };
      this.viz.update({ ...this.state, showSun: false });
    }

    this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
    this.ui.updateControls({ ...this.state, paused: this.paused });
    this._refreshChartAndStats();
    this.ui.toast('Session data and saved history reset');
  }

  async toggleSerial() {
    if (this.source === 'connected') {
      await this.serial.disconnect();
      return;
    }

    if (!SerialManager.isSupported()) {
      document.getElementById('guideModal').hidden = false;
      this.ui.addAlert('warn', 'Web Serial API not supported in this browser.');
      return;
    }

    if (this.source === 'demo') {
      this.sim.stop();
    }

    try {
      await this.serial.connect(9600);
      this.source = 'connected';
      this.paused = false;
      this.state.stopped = false;
      // Load only previously saved USB hardware history, never demo samples
      const savedUsb = loadJson(USB_HISTORY_KEY, []);
      this.history = Array.isArray(savedUsb)
        ? savedUsb.filter((r) => r && r.source === 'connected').slice(-300)
        : [];
      this.peakPower = this.history.reduce((max, r) => Math.max(max, Number(r.power) || 0), 0);
      this.ui.setSource('connected');
      this._refreshChartAndStats();
      this.ui.toast('Connected to Arduino via USB Serial');
    } catch (err) {
      if (err?.name !== 'NotFoundError') {
        this.ui.addAlert('error', `USB connection failed: ${err.message}`);
      }
      if (this.source === 'demo') this.sim.start();
    }
  }

  sendCommand(cmd, quiet = false) {
    if (this.source === 'connected') {
      this.serial.write(cmd);
      this.ui.appendSerial('tx', cmd);
      if (!quiet) this.ui.addAlert('info', `Sent command: ${cmd}`);
    } else if (this.source === 'demo') {
      this.sim.sendCommand(cmd);
      this.ui.appendSerial('tx', cmd);
    } else if (!quiet) {
      this.ui.toast('Start Demo or connect USB first');
    }
  }

  ingestRaw(rawJson) {
    this.ui.appendSerial('rx', rawJson);
    let data;
    try {
      data = JSON.parse(rawJson);
    } catch {
      return;
    }
    if (data.error) {
      this.ui.addAlert('error', data.error);
      return;
    }
    if (typeof data.tol === 'number' && data.status && typeof data.hPos === 'undefined') {
      this.thresholds.deadband = clamp(data.tol, 5, 100);
      saveJson('solar-dash-thresholds', this.thresholds);
      this.ui.addAlert('info', `Confirmed: ${data.status}`);
      return;
    }
    if (data.status && typeof data.hPos === 'undefined') {
      this.ui.addAlert('info', data.status);
      return;
    }
    this._processPacket(data, Date.now(), true);
  }

  _processPacket(data, ts, live) {
    const tl = Number(data.ldr_tl) || 0;
    const tr = Number(data.ldr_tr) || 0;
    const bl = Number(data.ldr_bl) || 0;
    const br = Number(data.ldr_br) || 0;
    const avgLight = (tl + tr + bl + br) / 4;
    const hDiff = (tr + br) / 2 - (tl + bl) / 2;
    const vDiff = (tl + tr) / 2 - (bl + br) / 2;

    const hasRealPower = typeof data.voltage === 'number' && typeof data.current === 'number';
    const voltage = hasRealPower ? Number(data.voltage.toFixed(1)) : null;
    const current = hasRealPower ? Number(data.current.toFixed(2)) : null;
    // Without a V/I sensor, power is strictly an uncalibrated estimate derived from LDR ADC level
    const power = hasRealPower
      ? Number((voltage * current).toFixed(1))
      : Number(((avgLight / 1023) * 40).toFixed(1));
    // Light index (0-100%) from average LDR reading, not measured PV conversion efficiency
    const efficiency = Math.round((avgLight / 1023) * 100);

    const az = Number(data.hPos) || 0;
    const el = Number(data.vPos) || 0;

    // Transparent geometric cosine model comparing current orientation against a fixed south-facing 90°/45° mount
    // (no artificial cap forcing the tracker ahead; can be 0% or negative if aimed worse than fixed)
    const fixedCos =
      Math.max(0, Math.cos(((az - 90) * Math.PI) / 180)) *
      Math.max(0, Math.cos(((el - 45) * Math.PI) / 180));
    const fixedPower = Number((power * fixedCos).toFixed(1));
    const effDeltaPct = fixedPower > 0.1
      ? Math.round(((power - fixedPower) / fixedPower) * 100)
      : 0;

    this.peakPower = Math.max(this.peakPower, power);
    this.lastUpdateTs = ts;

    this.state = {
      source: this.source,
      mode: data.manual ? 'manual' : 'automatic',
      active: Boolean(data.active),
      stopped: Boolean(data.stopped),
      tracking: Boolean(data.tracking),
      azimuth: az,
      elevation: el,
      ldr_tl: tl,
      ldr_tr: tr,
      ldr_bl: bl,
      ldr_br: br,
      avgLight,
      hDiff,
      vDiff,
      hasRealPower,
      voltage,
      current,
      power,
      fixedPower,
      effDeltaPct,
      efficiency,
      temp: Number(data.temp) || 0,
    };

    if (!this.paused) {
      this.history.push({ ts, ...this.state });
      if (this.history.length > 300) this.history.shift();
      // Persist only real USB hardware history separately so reloads never blend demo + hardware data
      if (this.source === 'connected') {
        saveJson(USB_HISTORY_KEY, this.history);
      }
    }

    this.ui.updateMetrics(this.state, this.peakPower, this.unit, this.thresholds);
    this.ui.updateControls({ ...this.state, paused: this.paused });
    this.viz.update({
      ...this.state,
      sunAz: this.sim.state.sunAz,
      showSun: this.source === 'demo',
    });

    if (live) {
      this._refreshChartAndStats();
      if (this.state.temp > 0 && this.state.temp >= this.thresholds.highTemp && ts - this.lastTempAlertTs > 15000) {
        this.lastTempAlertTs = ts;
        this.ui.addAlert('warn', `High temperature warning: ${this.state.temp.toFixed(1)} °C`);
      }
    }
  }

  _refreshChartAndStats() {
    const { filtered } = this.charts.render(this.history, this.state.hasRealPower);
    const label =
      this.charts.rangeSec === 'all'
        ? 'Full session'
        : `Last ${this.charts.rangeSec >= 60 ? `${this.charts.rangeSec / 60}m` : `${this.charts.rangeSec}s`}`;
    this.ui.updateStats(filtered, label, this.state.hasRealPower);
  }

  _startAgeTicker() {
    window.setInterval(() => {
      if (!this.lastUpdateTs) {
        this.ui.setLastUpdateText('Never');
        return;
      }
      const sec = Math.max(0, Math.floor((Date.now() - this.lastUpdateTs) / 1000));
      this.ui.setLastUpdateText(sec === 0 ? 'Just now' : `${sec}s ago`);
    }, 1000);
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function timestampSlug() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

document.addEventListener('DOMContentLoaded', () => {
  window.solarDashboard = new SolarTelemetryApp();
});
