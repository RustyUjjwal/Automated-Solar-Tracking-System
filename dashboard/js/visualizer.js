/**
 * Updates the compact 2x2 LDR quadrant bars and dual-axis hairline SVG compass.
 */
export class SolarVisualizer {
  constructor() {
    this.el = {
      ldrTL: document.getElementById('ldrTL'),
      ldrTR: document.getElementById('ldrTR'),
      ldrBL: document.getElementById('ldrBL'),
      ldrBR: document.getElementById('ldrBR'),
      fillTL: document.getElementById('fillTL'),
      fillTR: document.getElementById('fillTR'),
      fillBL: document.getElementById('fillBL'),
      fillBR: document.getElementById('fillBR'),
      svgAzimuth: document.getElementById('svgAzimuth'),
      svgElevation: document.getElementById('svgElevation'),
      svgSun: document.getElementById('svgSun'),
      svgAzLabel: document.getElementById('svgAzLabel'),
      svgElLabel: document.getElementById('svgElLabel'),
    };
  }

  update({ ldr_tl, ldr_tr, ldr_bl, ldr_br, azimuth, elevation, sunAz = null, showSun = false }) {
    this._bar(this.el.ldrTL, this.el.fillTL, ldr_tl);
    this._bar(this.el.ldrTR, this.el.fillTR, ldr_tr);
    this._bar(this.el.ldrBL, this.el.fillBL, ldr_bl);
    this._bar(this.el.ldrBR, this.el.fillBR, ldr_br);

    const az = clamp(Number(azimuth) || 0, 0, 180);
    const el = clamp(Number(elevation) || 0, 0, 180);

    if (this.el.svgAzimuth) {
      this.el.svgAzimuth.style.transform = `rotate(${az - 90}deg)`;
    }
    if (this.el.svgElevation) {
      this.el.svgElevation.style.transform = `translate(0px, -18px) rotate(${el - 90}deg)`;
    }
    if (this.el.svgAzLabel) this.el.svgAzLabel.textContent = `AZ ${Math.round(az)}°`;
    if (this.el.svgElLabel) this.el.svgElLabel.textContent = `EL ${Math.round(el)}°`;

    if (this.el.svgSun) {
      if (showSun && typeof sunAz === 'number') {
        this.el.svgSun.style.opacity = '1';
        this.el.svgSun.style.transform = `rotate(${clamp(sunAz, 0, 180) - 90}deg)`;
      } else {
        this.el.svgSun.style.opacity = '0';
      }
    }
  }

  _bar(textEl, fillEl, value) {
    const safe = clamp(Math.round(Number(value) || 0), 0, 1023);
    if (textEl) textEl.textContent = String(safe);
    if (fillEl) fillEl.style.transform = `scaleX(${(safe / 1023).toFixed(4)})`;
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
