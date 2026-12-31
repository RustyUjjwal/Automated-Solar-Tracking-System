# Automated Solar Tracking System

![Arduino](https://img.shields.io/badge/Arduino-UNO%20%7C%20Nano-00979D) ![C++](https://img.shields.io/badge/Firmware-C%2B%2B-00599C) ![JavaScript](https://img.shields.io/badge/Dashboard-JavaScript-F7DF1E) ![Node](https://img.shields.io/badge/Node.js-%3E%3D20-339933) ![Web Serial](https://img.shields.io/badge/Web%20Serial-9600%20baud-4285F4) ![License](https://img.shields.io/badge/License-MIT-green)

**Tags:** `arduino` `solar-tracker` `dual-axis` `ldr` `servo-motor` `embedded-systems` `web-serial` `dashboard` `chartjs` `renewable-energy`

An Arduino-based single-axis / dual-axis solar tracking system with a modular Web Serial telemetry dashboard. The firmware drives pan/tilt servos using four corner LDR photoresistors, a deadband tolerance loop, dual-threshold night hysteresis, and a parallel 16×2 LCD status readout.

> **Important scope note:** This default build communicates over **USB Web Serial** (no onboard Wi-Fi/MQTT). Power and efficiency figures shown without an external current/voltage sensor (such as an INA219) are **uncalibrated estimates derived from LDR ADC readings**, not measured wattmeter data.

## Features
- Single-axis or dual-axis tracking with four LDRs
- Adjustable deadband, night sleep mode, mechanical limits and cooldown
- Emergency stop button plus software `STOP` / `START`
- 16×2 LCD status display
- Browser dashboard with Demo mode, live charts, manual control and CSV/JSON export

## Quick Start
**Try the dashboard without hardware** (Node.js 20 or newer):
```bash
git clone https://github.com/RustyUjjwal/iot-automated-solar-tracking.git
cd iot-automated-solar-tracking
npm install
npm start
```
Open `http://localhost:3000` and click **Start Demo**.

**With hardware:** upload `solar-tracker.ino`, close the Arduino Serial Monitor, then click **Connect USB** in desktop Chrome or Edge.

## Overview

Solar tracking keeps a photovoltaic panel aligned perpendicular to incident sunlight throughout the day. Real energy-gain percentages depend on panel orientation, latitude, weather, servo power draw, and load — measure them with a calibrated voltage/current sensor (e.g. INA219) and a side-by-side fixed reference panel before quoting numeric gains.

![Dual-axis pan-tilt mechanics and 4-quadrant LDR shadow baffle](figures/deviceworking.webp)

## Component List

### Basic Single-Axis System (`#define TRACKING_MODE 1`)
| Component | Quantity | Specifications | Notes |
|-----------|----------|----------------|-------|
| Arduino UNO / Nano | 1 | ATmega328P | Logic & ADC controller |
| Servo Motor | 1 | SG90 (9 g) or MG995 | Azimuth (`D9`, 20–160°) |
| External 5 V Supply | 1 | Regulated 5 V ≥ 1–2 A | Required for servo power (share GND) |
| LDR Sensors | 2 | GL5539 or similar | Wired to `A0`, `A1` |
| Resistors | 2 | 10 kΩ, 1/4 W | Voltage dividers |
| Solar Panel | 1 | 5–10 W prototype | Test load |
| Breadboard & Jumpers | 1 set | Half-size | Prototyping |

### Dual-Axis System (`#define TRACKING_MODE 2`, default)
| Component | Quantity | Specifications | Notes |
|-----------|----------|----------------|-------|
| Arduino UNO / Nano | 1 | ATmega328P | Logic & ADC controller |
| Servo Motors | 2 | MG995 recommended | Azimuth (`D9`, 20–160°), Elevation (`D10`, 30–150°) |
| External 5 V Supply | 1 | Regulated 5 V ≥ 2–3 A | **Do NOT power MG995 servos from Arduino 5 V pin** |
| LDR Sensors | 4 | GL5539 or similar | `A0` (TL), `A1` (TR), `A2` (BL), `A3` (BR) |
| Resistors | 4 | 10 kΩ, 1/4 W | Voltage dividers |
| 16×2 Parallel LCD | 1 | HD44780 (4-bit mode) | Pins `D12` (RS), `D11` (E), `D5–D2` (D4–D7) — enabled by default |
| Emergency Stop Button | 1 | Momentary switch to GND | `D8` (`INPUT_PULLUP`), detaches servos immediately |
| Solar Panel | 1 | 10–20 W demo panel | Test load |

### Optional Add-ons (not implemented in default firmware)
| Component | Status |
|-----------|--------|
| INA219 or Voltage/Current Divider (`A4`/`A5`) | Optional — disabled (`ENABLE_POWER_SENSOR false`); dashboard labels power as estimated until wired and enabled |
| DHT11 Temperature/Humidity Sensor | Not implemented in default firmware (`temp` reports `0`) |
| Rain Sensor | Not implemented in default firmware |
| I²C 16×2 LCD Backpack | Not used by default (firmware uses parallel `LiquidCrystal.h`); switch library if using I²C |
| ESP32 / Wi-Fi Module | Future upgrade for true wireless IoT / MQTT telemetry |

## Hardware Setup & Wiring

### External Servo Power (Critical)
MG995 servos can draw **> 1 A each** under load or stall. Powering them from the Arduino's onboard 5 V regulator will cause voltage brownouts, resets, or regulator damage.

```text
External 5 V (>= 2 A) PSU
  +5 V ───────────────────────► H-Servo VCC (Red) & V-Servo VCC (Red)
  GND  ───────┬───────────────► H-Servo GND (Brown) & V-Servo GND (Brown)
              └───────────────► Arduino GND  (common ground reference!)

Arduino UNO / Nano (powered via USB or VIN)
  D9  ────────────────────────► H-Servo SIG (Orange)   [20°–160°]
  D10 ────────────────────────► V-Servo SIG (Orange)   [30°–150°]
  D8  ────────────────────────► Physical E-Stop Switch ──► GND
  D12, D11, D5, D4, D3, D2 ───► 16×2 Parallel LCD (RS, E, D4–D7)
```

### LDR Divider Wiring
```text
Dual-Axis (TRACKING_MODE 2)
  5V  ── LDR1 (TL) ──┬── A0     10 kΩ ── GND
  5V  ── LDR2 (TR) ──┬── A1     10 kΩ ── GND
  5V  ── LDR3 (BL) ──┬── A2     10 kΩ ── GND
  5V  ── LDR4 (BR) ──┬── A3     10 kΩ ── GND

Single-Axis (TRACKING_MODE 1) uses LDR1 (A0) and LDR2 (A1) only.
```

![Electrical connection diagram and wiring schematic](figures/connectiondia.webp)

<details>
<summary><strong>Board Pinout Reference (Arduino UNO R3 &amp; Nano)</strong></summary>

![Arduino UNO R3 pinout diagram](figures/unopinlayout.webp)
![Arduino Nano pinout diagram](figures/nanopinlayout.webp)

</details>

## Firmware Files & Upload

The firmware is in `solar-tracker.ino`, ready to open in **Arduino IDE**.

### Upload Steps (Arduino IDE)
1. Install Arduino IDE and ensure built-in libraries `Servo` and `LiquidCrystal` are available.
2. Open `solar-tracker.ino`.
3. Set `#define TRACKING_MODE 1` (single-axis) or `2` (dual-axis).
4. Select **Tools → Board → Arduino UNO** (or Nano) and the correct serial **Port**.
5. Click **Upload**.

### Key Firmware Protections
- **Deadband (`TOL<5-100>`)**: Adjustable live over USB serial (default `25` ADC counts); Arduino echoes `{"status":"Deadband set to <n>","tol":<n>}`.
- **Mechanical Limits**: Clamped to `20–160°` (horizontal) and `30–150°` (vertical).
- **Night Hysteresis**: Enters sleep/rest below `50` avg ADC and wakes only above `80` avg ADC to prevent dusk/dawn oscillation.
- **Non-blocking Cooldown**: After `50` continuous moves, pauses tracking for `5 s` via `millis()` without blocking `D8` emergency stop or serial commands.
- **Software `STOP` / `START`**: `STOP` halts **all** motion (auto-tracking, night rest movement, `CENTER`, and manual `H`/`V` commands) until `START` is received.

![Firmware control loop and safety state machine](figures/flowchart.webp)

### Serial Commands (`9600` baud, newline-terminated)
| Command | Action |
|---------|--------|
| `AUTO` | Enable automatic LDR tracking |
| `MANUAL` | Switch to manual servo positioning |
| `H<20-160>` | Set horizontal servo angle (manual mode only, ignored while stopped) |
| `V<30-150>` | Set vertical servo angle (manual mode only, dual-axis, ignored while stopped) |
| `TOL<5-100>` | Update deadband tolerance live and confirm over serial |
| `CENTER` | Move servos to `90° / 90°` (ignored while stopped) |
| `STOP` | Software stop — blocks all servo movement |
| `START` | Resume system from software stop |

![USB Web Serial protocol and command reference](figures/codeworking.webp)

## Web Dashboard Integration

The dashboard is built with modular plain **HTML, CSS, and JavaScript** featuring dark/light themes, historical Chart.js charts, LDR quadrant balance bars, dual-axis SVG compass, and Web Serial USB communication (`9600` baud, Chromium browsers).

### Modular File Structure
```text
dashboard/
├── index.html          # Dashboard layout, KPI row, chart canvas, device panel & modals
├── css/
│   ├── theme.css       # Obsidian dark & crisp light mode CSS variables
│   ├── layout.css      # Top bar & classic operator console (sticky sidebar + main canvas)
│   └── components.css  # Cards, segmented tabs, charts, device table, alerts & modals
└── js/
    ├── app.js          # Main controller wiring Demo mode, Web Serial & controls
    ├── serial.js       # Web Serial API transport & JSON line parser
    ├── simulator.js    # Demo simulator mirroring solar-tracker.ino logic
    ├── charts.js       # Time-filtered Chart.js area chart & metric switcher
    ├── visualizer.js   # LDR quadrant bars & dual-axis SVG compass
    └── ui.js           # Theme toggle, °C/°F units, stats, alerts, toast & exports
```

![End-to-end system architecture and Web Serial telemetry pipeline](figures/workflow.webp)

- **Honest telemetry labeling**: Without `voltage`/`current` fields from hardware, power and light index are labeled as **Est.** (derived from LDR ADC), and the fixed-panel comparison uses a transparent geometric cosine model against a south-facing `90° / 45°` mount.
- **Idle launch & session separation**: The dashboard opens idle until you click **Start Demo** or **Connect USB**, and Demo mode always starts with a fresh buffer so saved USB hardware history is never mixed with simulated readings.

### Running Locally
```bash
npm install
npm start
# Opens at http://localhost:3000
```

## Troubleshooting
| Problem | What to check |
|---------|---------------|
| Panel turns away from the light | Swap `-=` and `+=` for that axis in `performTracking()` |
| Arduino resets when servos move | Use a separate 5 V servo supply with common GND |
| USB connection fails | Close Serial Monitor; use desktop Chrome or Edge |
| Servos do not move | Send `START`, then `AUTO`; check the light level and `D8` switch |

## Future Enhancements
- **True Power Measurement**: Wire an INA219 sensor over I²C and log side-by-side tracked vs fixed reference panel Wh over full-day outdoor tests.
- **Wireless IoT**: Port firmware to an **ESP32** with Wi-Fi / MQTT / WebSocket telemetry for remote browser monitoring without USB.
- **Environmental Sensors**: Implement DHT11 temperature/humidity and rain-sensor stow protection.

## License

Released under the MIT License for educational use.
