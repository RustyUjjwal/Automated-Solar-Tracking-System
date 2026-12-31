/**
 * Demo mode simulator mirroring solar-tracker.ino deadband, mechanical limits,
 * dual-threshold night hysteresis, and STOP/START behavior.
 */
const H_MIN = 20;
const H_MAX = 160;
const V_MIN = 30;
const V_MAX = 150;
const NIGHT_SLEEP_THRESHOLD = 50;
const NIGHT_WAKE_THRESHOLD = 80;

export class SolarSimulator {
  constructor({ onFrame } = {}) {
    this.onFrame = onFrame || (() => {});
    this.timer = null;
    this.running = false;
    this.intervalMs = 1000;
    this.tolerance = 25;
    this.step = 2;

    this.state = {
      hPos: 120,
      vPos: 62,
      active: true,
      stopped: false,
      manual: false,
      tracking: false,
      sunAz: 128,
      sunEl: 64,
      temp: 0, // Matches default firmware (no DHT11 enabled)
    };
  }

  seedHistory(count = 32) {
    const now = Date.now();
    const samples = [];
    for (let i = count - 1; i >= 0; i--) {
      const t = (count - 1 - i) / (count - 1);
      const wave = 0.55 + 0.34 * Math.sin(t * Math.PI * 1.45 - 0.5) + (Math.random() - 0.5) * 0.03;
      const clampedWave = clamp(wave, 0.22, 0.92);
      const avgLight = Math.round(clampedWave * 940);
      const az = clamp(Math.round(52 + t * 76), H_MIN, H_MAX);
      const el = clamp(Math.round(38 + Math.sin(t * Math.PI) * 44), V_MIN, V_MAX);
      const hErr = Math.round(Math.sin(t * 6) * 28);
      const vErr = Math.round(Math.cos(t * 5) * 22);

      samples.push({
        ts: now - i * this.intervalMs,
        hPos: az,
        vPos: el,
        ldr_tl: clamp(avgLight + Math.round(-hErr / 2 + vErr / 2), 0, 1023),
        ldr_tr: clamp(avgLight + Math.round(hErr / 2 + vErr / 2), 0, 1023),
        ldr_bl: clamp(avgLight + Math.round(-hErr / 2 - vErr / 2), 0, 1023),
        ldr_br: clamp(avgLight + Math.round(hErr / 2 - vErr / 2), 0, 1023),
        temp: 0,
        active: true,
        stopped: false,
        manual: false,
        tracking: Math.abs(hErr) > this.tolerance || Math.abs(vErr) > this.tolerance,
        tol: this.tolerance,
      });
    }
    const last = samples[samples.length - 1];
    this.state.hPos = last.hPos;
    this.state.vPos = last.vPos;
    this.state.stopped = false;
    this.state.active = true;
    return samples;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.state.stopped = false;
    this.state.active = true;
    this.timer = window.setInterval(() => this._tick(), this.intervalMs);
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
  }

  setIntervalMs(ms) {
    this.intervalMs = Number(ms) || 1000;
    if (this.running) {
      window.clearInterval(this.timer);
      this.timer = window.setInterval(() => this._tick(), this.intervalMs);
    }
  }

  setDeadband(tol) {
    this.tolerance = clamp(Number(tol) || 25, 5, 100);
  }

  setSun({ sunAz, sunEl }) {
    if (typeof sunAz === 'number') this.state.sunAz = clamp(sunAz, H_MIN, H_MAX);
    if (typeof sunEl === 'number') this.state.sunEl = clamp(sunEl, V_MIN, V_MAX);
  }

  sendCommand(raw) {
    const cmd = raw.trim().toUpperCase();
    if (cmd === 'STOP') {
      this.state.stopped = true;
      this.state.tracking = false;
      if (this.running) this.onFrame(JSON.stringify({ status: 'System stopped (send START to resume)' }));
    } else if (cmd === 'START') {
      this.state.stopped = false;
      this.state.manual = false;
      if (this.running) this.onFrame(JSON.stringify({ status: 'System started' }));
    } else if (cmd === 'TOL' || cmd.startsWith('TOL')) {
      const tol = Number.parseInt(cmd.slice(3), 10);
      if (Number.isFinite(tol) && tol >= 5 && tol <= 100) {
        this.tolerance = tol;
        if (this.running) {
          this.onFrame(JSON.stringify({ status: `Deadband set to ${this.tolerance}`, tol: this.tolerance }));
          return;
        }
      } else if (this.running) {
        this.onFrame(JSON.stringify({ error: 'TOL must be between 5 and 100' }));
        return;
      }
    } else if (cmd === 'AUTO') {
      this.state.manual = false;
    } else if (cmd === 'MANUAL') {
      this.state.manual = true;
    } else if (this.state.stopped) {
      if (this.running) this.onFrame(JSON.stringify({ status: 'Ignored while stopped; send START first' }));
      return;
    } else if (cmd === 'CENTER') {
      this.state.hPos = clamp(90, H_MIN, H_MAX);
      this.state.vPos = clamp(90, V_MIN, V_MAX);
    } else if (cmd.startsWith('H') && this.state.manual) {
      const val = Number.parseInt(cmd.slice(1), 10);
      if (Number.isFinite(val)) {
        if (val >= H_MIN && val <= H_MAX) this.state.hPos = val;
        else if (this.running) {
          this.onFrame(JSON.stringify({ error: `H angle out of range (${H_MIN}-${H_MAX})` }));
          return;
        }
      }
    } else if (cmd.startsWith('V') && this.state.manual) {
      const val = Number.parseInt(cmd.slice(1), 10);
      if (Number.isFinite(val)) {
        if (val >= V_MIN && val <= V_MAX) this.state.vPos = val;
        else if (this.running) {
          this.onFrame(JSON.stringify({ error: `V angle out of range (${V_MIN}-${V_MAX})` }));
          return;
        }
      }
    }

    if (this.running) this.onFrame(JSON.stringify(this._packet()));
  }

  _computeLdrs() {
    const s = this.state;
    const hErr = s.sunAz - s.hPos;
    const vErr = s.sunEl - s.vPos;
    const align =
      Math.max(0.25, Math.cos((hErr * Math.PI) / 180)) *
      Math.max(0.25, Math.cos((vErr * Math.PI) / 180));
    const base = 860 * align;
    const hb = clamp(hErr * 4.2, -240, 240);
    const vb = clamp(vErr * 4.2, -240, 240);
    const noise = () => Math.round((Math.random() - 0.5) * 18);

    return {
      tl: clamp(Math.round(base + hb * 0.5 + vb * 0.5 + noise()), 0, 1023),
      tr: clamp(Math.round(base - hb * 0.5 + vb * 0.5 + noise()), 0, 1023),
      bl: clamp(Math.round(base + hb * 0.5 - vb * 0.5 + noise()), 0, 1023),
      br: clamp(Math.round(base - hb * 0.5 - vb * 0.5 + noise()), 0, 1023),
    };
  }

  _tick() {
    const s = this.state;
    const ldr = this._computeLdrs();
    const avgLight = (ldr.tl + ldr.tr + ldr.bl + ldr.br) / 4;
    const avgTop = (ldr.tl + ldr.tr) / 2;
    const avgBottom = (ldr.bl + ldr.br) / 2;
    const avgLeft = (ldr.tl + ldr.bl) / 2;
    const avgRight = (ldr.tr + ldr.br) / 2;

    // Dual-threshold night hysteresis mirroring solar-tracker.ino
    if (s.active && avgLight < NIGHT_SLEEP_THRESHOLD) {
      s.active = false;
      s.tracking = false;
      if (!s.stopped) {
        s.hPos = clamp(90, H_MIN, H_MAX);
        s.vPos = clamp(45, V_MIN, V_MAX);
      }
    } else if (!s.active && avgLight > NIGHT_WAKE_THRESHOLD) {
      s.active = true;
    }

    let moved = false;
    if (s.active && !s.stopped && !s.manual) {
      if (Math.abs(avgRight - avgLeft) > this.tolerance) {
        if (avgRight > avgLeft && s.hPos > H_MIN) {
          s.hPos = Math.max(H_MIN, s.hPos - this.step);
          moved = true;
        } else if (avgLeft > avgRight && s.hPos < H_MAX) {
          s.hPos = Math.min(H_MAX, s.hPos + this.step);
          moved = true;
        }
      }
      if (Math.abs(avgTop - avgBottom) > this.tolerance) {
        if (avgTop > avgBottom && s.vPos < V_MAX) {
          s.vPos = Math.min(V_MAX, s.vPos + this.step);
          moved = true;
        } else if (avgBottom > avgTop && s.vPos > V_MIN) {
          s.vPos = Math.max(V_MIN, s.vPos - this.step);
          moved = true;
        }
      }
    }

    s.tracking = moved;
    this.onFrame(JSON.stringify(this._packet(ldr)));
  }

  _packet(pre) {
    const ldr = pre || this._computeLdrs();
    return {
      hPos: this.state.hPos,
      vPos: this.state.vPos,
      ldr_tl: ldr.tl,
      ldr_tr: ldr.tr,
      ldr_bl: ldr.bl,
      ldr_br: ldr.br,
      temp: 0,
      active: this.state.active && !this.state.stopped,
      stopped: this.state.stopped,
      manual: this.state.manual,
      tracking: this.state.tracking,
      tol: this.tolerance,
    };
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
