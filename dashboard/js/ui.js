/**
 * DOM rendering utilities: theme toggle, unit formatting, stats, alerts, modals, toast, exports.
 */
export class DashboardUI {
  constructor() {
    this.el = {
      headerStatus: document.getElementById('headerStatus'),
      headerStatusText: document.getElementById('headerStatusText'),
      demoBtn: document.getElementById('demoBtn'),
      demoBtnText: document.getElementById('demoBtnText'),
      connectBtnText: document.getElementById('connectBtnText'),
      iconSun: document.getElementById('iconSun'),
      iconMoon: document.getElementById('iconMoon'),
      unitCBtn: document.getElementById('unitCBtn'),
      unitFBtn: document.getElementById('unitFBtn'),
      kpiPowerLabel: document.getElementById('kpiPowerLabel'),
      kpiEffLabel: document.getElementById('kpiEffLabel'),
      statPowerKey: document.getElementById('statPowerKey'),
      statEffKey: document.getElementById('statEffKey'),
      kpiPower: document.getElementById('kpiPower'),
      kpiPowerPeak: document.getElementById('kpiPowerPeak'),
      powerStatus: document.getElementById('powerStatus'),
      powerStatusText: document.getElementById('powerStatusText'),
      kpiEfficiency: document.getElementById('kpiEfficiency'),
      kpiEffDelta: document.getElementById('kpiEffDelta'),
      effStatus: document.getElementById('effStatus'),
      effStatusText: document.getElementById('effStatusText'),
      kpiAzimuth: document.getElementById('kpiAzimuth'),
      kpiElevationNote: document.getElementById('kpiElevationNote'),
      trackStatus: document.getElementById('trackStatus'),
      trackStatusText: document.getElementById('trackStatusText'),
      stripElectrical: document.getElementById('stripElectrical'),
      stripTemp: document.getElementById('stripTemp'),
      stripDiff: document.getElementById('stripDiff'),
      statPowerAvg: document.getElementById('statPowerAvg'),
      statPowerRange: document.getElementById('statPowerRange'),
      statEffAvg: document.getElementById('statEffAvg'),
      statEffRange: document.getElementById('statEffRange'),
      statLdrAvg: document.getElementById('statLdrAvg'),
      statLdrRange: document.getElementById('statLdrRange'),
      statSamples: document.getElementById('statSamples'),
      statWindow: document.getElementById('statWindow'),
      deviceNodeLabel: document.getElementById('deviceNodeLabel'),
      devHealth: document.getElementById('devHealth'),
      devLastUpdate: document.getElementById('devLastUpdate'),
      devEffInline: document.getElementById('devEffInline'),
      devLdrInline: document.getElementById('devLdrInline'),
      effBarFill: document.getElementById('effBarFill'),
      ldrBarFill: document.getElementById('ldrBarFill'),
      autoModeBtn: document.getElementById('autoModeBtn'),
      manualModeBtn: document.getElementById('manualModeBtn'),
      manualSliders: document.getElementById('manualSliders'),
      azSlider: document.getElementById('azSlider'),
      elSlider: document.getElementById('elSlider'),
      azSliderVal: document.getElementById('azSliderVal'),
      elSliderVal: document.getElementById('elSliderVal'),
      simControls: document.getElementById('simControls'),
      pauseBtn: document.getElementById('pauseBtn'),
      centerBtn: document.getElementById('centerBtn'),
      startBtn: document.getElementById('startBtn'),
      stopBtn: document.getElementById('stopBtn'),
      serialNotice: document.getElementById('serialNotice'),
      alertsList: document.getElementById('alertsList'),
      alertsEmpty: document.getElementById('alertsEmpty'),
      serialLog: document.getElementById('serialLog'),
      serialEmpty: document.getElementById('serialEmpty'),
      toastRegion: document.getElementById('toastRegion'),
    };
    this.syncThemeIcons();
  }

  toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('solar-dash-theme', next);
    this.syncThemeIcons();
    return next;
  }

  syncThemeIcons() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    if (this.el.iconSun) this.el.iconSun.toggleAttribute('hidden', isLight);
    if (this.el.iconMoon) this.el.iconMoon.toggleAttribute('hidden', !isLight);
  }

  setUnit(unit) {
    this.el.unitCBtn.setAttribute('aria-pressed', String(unit === 'C'));
    this.el.unitFBtn.setAttribute('aria-pressed', String(unit === 'F'));
  }

  setSource(source) {
    if (source === 'connected') {
      this.el.headerStatus.dataset.tone = 'nominal';
      this.el.headerStatusText.textContent = 'ONLINE';
      this.el.devHealth.textContent = 'NOMINAL';
      this.el.devHealth.style.color = 'var(--status-nominal)';
      this.el.deviceNodeLabel.textContent = 'ARDUINO_UNO (usb)';
      this.el.connectBtnText.textContent = 'Disconnect';
      this.el.demoBtn.setAttribute('aria-pressed', 'false');
      this.el.demoBtn.classList.remove('btn-demo-active');
      this.el.demoBtnText.textContent = 'Start Demo';
      this.el.simControls.hidden = true;
      this.el.serialNotice.dataset.tone = 'nominal';
      this.el.serialNotice.textContent = 'USB Serial Connected (9600 baud)';
    } else if (source === 'demo') {
      this.el.headerStatus.dataset.tone = 'warn';
      this.el.headerStatusText.textContent = 'DEMO';
      this.el.devHealth.textContent = 'DEMO';
      this.el.devHealth.style.color = 'var(--status-warn)';
      this.el.deviceNodeLabel.textContent = 'SOLAR_DEMO (virtual)';
      this.el.connectBtnText.textContent = 'Connect USB';
      this.el.demoBtn.setAttribute('aria-pressed', 'true');
      this.el.demoBtn.classList.add('btn-demo-active');
      this.el.demoBtnText.textContent = 'Stop Demo';
      this.el.simControls.hidden = false;
      this.el.serialNotice.dataset.tone = 'warn';
      this.el.serialNotice.textContent = 'Demo Active — Connect USB for live Arduino';
    } else {
      this.el.headerStatus.dataset.tone = 'danger';
      this.el.headerStatusText.textContent = 'OFFLINE';
      this.el.devHealth.textContent = 'OFFLINE';
      this.el.devHealth.style.color = 'var(--status-danger)';
      this.el.deviceNodeLabel.textContent = 'ARDUINO_UNO (offline)';
      this.el.connectBtnText.textContent = 'Connect USB';
      this.el.demoBtn.setAttribute('aria-pressed', 'false');
      this.el.demoBtn.classList.remove('btn-demo-active');
      this.el.demoBtnText.textContent = 'Start Demo';
      this.el.simControls.hidden = true;
      this.el.serialNotice.dataset.tone = 'warn';
      this.el.serialNotice.textContent = 'Browser Serial: Ready to connect Arduino';
    }
  }

  updateMetrics(m, peakPower, unit, thresholds) {
    const estSuffix = m.hasRealPower ? '' : ' (Est.)';
    if (this.el.kpiPowerLabel) this.el.kpiPowerLabel.textContent = m.hasRealPower ? 'Power Output' : 'Power Output (Est.)';
    if (this.el.kpiEffLabel) this.el.kpiEffLabel.textContent = 'Light Index (Est.)';

    this.el.kpiPower.textContent = m.power.toFixed(1);
    this.el.kpiPowerPeak.textContent = `Peak ${peakPower.toFixed(1)} W${estSuffix}`;
    const isOffline = m.source === 'offline';

    this._setStatus(
      this.el.powerStatus,
      this.el.powerStatusText,
      isOffline
        ? ['info', 'IDLE']
        : m.stopped
          ? ['danger', 'STOPPED']
          : !m.active
            ? ['warn', 'SLEEP']
            : !m.hasRealPower
              ? ['warn', 'ESTIMATED']
              : m.power >= 12
                ? ['nominal', 'MEASURED']
                : ['warn', 'LOW LIGHT'],
    );

    this.el.kpiEfficiency.textContent = String(m.efficiency);
    const delta = typeof m.effDeltaPct === 'number' ? m.effDeltaPct : 0;
    const deltaText = delta >= 0 ? `+${delta}%` : `${delta}%`;
    this.el.kpiEffDelta.textContent = `vs fixed model ${deltaText}`;
    this._setStatus(
      this.el.effStatus,
      this.el.effStatusText,
      isOffline
        ? ['info', 'IDLE']
        : m.stopped
          ? ['danger', 'STOPPED']
          : !m.active
            ? ['warn', 'SLEEP']
            : m.efficiency >= thresholds.lowEff
              ? ['nominal', 'NORMAL']
              : ['warn', 'LOW LIGHT'],
    );

    this.el.kpiAzimuth.textContent = String(Math.round(m.azimuth));
    this.el.kpiElevationNote.textContent = `EL ${Math.round(m.elevation)}°`;
    this._setStatus(
      this.el.trackStatus,
      this.el.trackStatusText,
      isOffline
        ? ['info', 'IDLE']
        : m.stopped
          ? ['danger', 'STOPPED']
          : !m.active
            ? ['warn', 'SLEEP']
            : m.mode === 'manual'
              ? ['info', 'MANUAL']
              : m.tracking
                ? ['warn', 'TRACKING']
                : ['nominal', 'LOCKED'],
    );

    if (m.hasRealPower && m.voltage !== null && m.current !== null) {
      this.el.stripElectrical.textContent = `${m.voltage.toFixed(1)} V · ${m.current.toFixed(2)} A`;
    } else {
      this.el.stripElectrical.textContent = 'No V/I sensor (LDR est.)';
    }

    if (m.temp > 0) {
      const displayTemp = unit === 'F' ? m.temp * 1.8 + 32 : m.temp;
      this.el.stripTemp.textContent = `${displayTemp.toFixed(1)} °${unit}`;
    } else {
      this.el.stripTemp.textContent = `-- °${unit} (no DHT)`;
    }
    this.el.stripDiff.textContent = `H ${signed(m.hDiff)} · V ${signed(m.vDiff)}`;

    // Device info inline bars
    this.el.devEffInline.textContent = `${m.efficiency}%`;
    this.el.effBarFill.style.transform = `scaleX(${Math.min(1, m.efficiency / 100).toFixed(3)})`;
    this.el.effBarFill.classList.toggle('amber', m.efficiency < thresholds.lowEff);

    const ldrRatio = Math.min(1, m.avgLight / 1023);
    this.el.devLdrInline.textContent = `${Math.round(m.avgLight)}`;
    this.el.ldrBarFill.style.transform = `scaleX(${ldrRatio.toFixed(3)})`;
  }

  updateStats(rows, windowLabel, hasRealPower = false) {
    if (this.el.statPowerKey) this.el.statPowerKey.textContent = hasRealPower ? 'Power Avg' : 'Power Avg (Est.)';
    if (this.el.statEffKey) this.el.statEffKey.textContent = 'Light Avg (Est.)';
    this.el.statSamples.textContent = String(rows.length);
    this.el.statWindow.textContent = windowLabel;

    if (!rows.length) {
      this.el.statPowerAvg.textContent = '0.0 W';
      this.el.statPowerRange.textContent = 'Min 0.0 / Max 0.0';
      this.el.statEffAvg.textContent = '0 %';
      this.el.statEffRange.textContent = 'Min 0 / Max 0';
      this.el.statLdrAvg.textContent = '0 ADC';
      this.el.statLdrRange.textContent = 'Min 0 / Max 0';
      return;
    }

    const pStats = calcStats(rows.map((r) => r.power));
    const eStats = calcStats(rows.map((r) => r.efficiency));
    const lStats = calcStats(rows.map((r) => r.avgLight));

    this.el.statPowerAvg.textContent = `${pStats.avg.toFixed(1)} W`;
    this.el.statPowerRange.textContent = `Min ${pStats.min.toFixed(1)} / Max ${pStats.max.toFixed(1)}`;
    this.el.statEffAvg.textContent = `${Math.round(eStats.avg)} %`;
    this.el.statEffRange.textContent = `Min ${Math.round(eStats.min)} / Max ${Math.round(eStats.max)}`;
    this.el.statLdrAvg.textContent = `${Math.round(lStats.avg)} ADC`;
    this.el.statLdrRange.textContent = `Min ${Math.round(lStats.min)} / Max ${Math.round(lStats.max)}`;
  }

  updateControls({ mode, azimuth, elevation, paused, stopped = false }) {
    const isManual = mode === 'manual';
    this.el.autoModeBtn.setAttribute('aria-pressed', String(!isManual));
    this.el.manualModeBtn.setAttribute('aria-pressed', String(isManual));
    this.el.manualSliders.dataset.disabled = String(!isManual || stopped);

    if (document.activeElement !== this.el.azSlider) this.el.azSlider.value = String(Math.round(azimuth));
    if (document.activeElement !== this.el.elSlider) this.el.elSlider.value = String(Math.round(elevation));
    this.el.azSliderVal.textContent = `${Math.round(azimuth)}°`;
    this.el.elSliderVal.textContent = `${Math.round(elevation)}°`;

    if (this.el.centerBtn) this.el.centerBtn.disabled = stopped;
    if (this.el.startBtn) this.el.startBtn.disabled = !stopped;
    if (this.el.stopBtn) this.el.stopBtn.disabled = stopped;

    this.el.pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  }

  setLastUpdateText(text) {
    this.el.devLastUpdate.textContent = text;
  }

  addAlert(level, message) {
    if (this.el.alertsEmpty) this.el.alertsEmpty.hidden = true;

    const row = document.createElement('div');
    row.className = 'alert-row';

    const lvl = document.createElement('span');
    lvl.className = 'alert-lvl';
    lvl.dataset.lvl = level;
    lvl.textContent = level === 'error' ? 'ERROR' : level === 'warn' ? 'WARN' : 'INFO';

    const msg = document.createElement('span');
    msg.className = 'alert-msg';
    msg.textContent = message;

    const ts = document.createElement('span');
    ts.className = 'alert-ts';
    ts.textContent = new Date().toLocaleTimeString([], { hour12: false });

    row.append(lvl, msg, ts);
    this.el.alertsList.prepend(row);

    while (this.el.alertsList.querySelectorAll('.alert-row').length > 30) {
      const rows = this.el.alertsList.querySelectorAll('.alert-row');
      rows[rows.length - 1].remove();
    }
  }

  clearAlerts() {
    this.el.alertsList.querySelectorAll('.alert-row').forEach((n) => n.remove());
    if (this.el.alertsEmpty) this.el.alertsEmpty.hidden = false;
  }

  appendSerial(dir, text) {
    if (!this.el.serialLog) return;
    if (this.el.serialEmpty) this.el.serialEmpty.hidden = true;

    const line = document.createElement('div');
    line.className = 'serial-line';

    const ts = document.createElement('span');
    ts.className = 'serial-ts';
    ts.textContent = new Date().toLocaleTimeString([], { hour12: false });

    const badge = document.createElement('span');
    badge.className = 'serial-dir';
    badge.dataset.dir = dir;
    badge.textContent = dir === 'tx' ? 'TX →' : 'RX ←';

    const payload = document.createElement('span');
    payload.className = 'serial-payload';
    payload.textContent = text;

    line.append(ts, badge, payload);
    this.el.serialLog.appendChild(line);

    while (this.el.serialLog.querySelectorAll('.serial-line').length > 60) {
      this.el.serialLog.querySelector('.serial-line')?.remove();
    }
    this.el.serialLog.scrollTop = this.el.serialLog.scrollHeight;
  }

  clearSerialLog() {
    if (!this.el.serialLog) return;
    this.el.serialLog.querySelectorAll('.serial-line').forEach((n) => n.remove());
    if (this.el.serialEmpty) this.el.serialEmpty.hidden = false;
  }

  _setStatus(wrap, textEl, [tone, label]) {
    wrap.dataset.tone = tone;
    textEl.textContent = label;
  }

  toast(message) {
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    this.el.toastRegion.appendChild(node);
    requestAnimationFrame(() => node.classList.add('show'));
    window.setTimeout(() => {
      node.classList.remove('show');
      window.setTimeout(() => node.remove(), 220);
    }, 2600);
  }

  downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
}

function calcStats(values) {
  let min = values[0];
  let max = values[0];
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return { min, max, avg: sum / values.length };
}

function signed(n) {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : String(r);
}
