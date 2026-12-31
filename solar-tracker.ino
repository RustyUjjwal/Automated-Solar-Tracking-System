#include <Servo.h>
#include <LiquidCrystal.h>

// Set to 1 for single-axis (A0/A1, D9) or 2 for dual-axis (A0-A3, D9/D10)
#define TRACKING_MODE 2
#define ENABLE_LCD true
#define DEBUG_MODE true

#define LDR_TOP_LEFT A0
#define LDR_TOP_RIGHT A1
#define LDR_BOTTOM_LEFT A2
#define LDR_BOTTOM_RIGHT A3

// Optional: set to true only if an external V/I divider or INA219 is wired and implemented
#define ENABLE_POWER_SENSOR false
#define VOLTAGE_SENSOR_PIN A4
#define CURRENT_SENSOR_PIN A5

// Power MG995/high-torque servos from a separate regulated 5V (>=2A) supply with common GND
#define SERVO_HORIZONTAL 9
#define SERVO_VERTICAL 10
#define EMERGENCY_STOP_PIN 8
#define STATUS_LED_PIN 13

// 16x2 Parallel HD44780 LCD (4-bit mode)
#define LCD_RS 12
#define LCD_ENABLE 11
#define LCD_D4 5
#define LCD_D5 4
#define LCD_D6 3
#define LCD_D7 2

#define DEFAULT_TOLERANCE 25
#define SERVO_STEP 2
#define UPDATE_INTERVAL 500UL
#define MOVEMENT_DELAY 100UL
#define COOLDOWN_DURATION 5000UL

#define HORIZONTAL_MIN 20
#define HORIZONTAL_MAX 160
#define VERTICAL_MIN 30
#define VERTICAL_MAX 150

#define MAX_CONTINUOUS_MOVES 50
// Dual-threshold hysteresis prevents rapid oscillation at dusk/dawn
#define NIGHT_SLEEP_THRESHOLD 50
#define NIGHT_WAKE_THRESHOLD 80

Servo horizontalServo;
Servo verticalServo;

int horizontalPos = 90;
int verticalPos = 90;

bool systemActive = true;    // false while asleep in night mode
bool manualMode = false;
bool userStopped = false;    // set by STOP, cleared only by START; blocks ALL motion
bool emergencyStop = false;
bool isTracking = false;
unsigned long lastUpdate = 0;
unsigned long lastMovement = 0;
unsigned long cooldownUntil = 0;
bool inCooldown = false;
int tolerance = DEFAULT_TOLERANCE;
int continuousMovements = 0;

int ldrReadings[4] = {0, 0, 0, 0};
int avgTop = 0;
int avgBottom = 0;
int avgLeft = 0;
int avgRight = 0;

#if ENABLE_LCD
LiquidCrystal lcd(LCD_RS, LCD_ENABLE, LCD_D4, LCD_D5, LCD_D6, LCD_D7);
#endif

void setup() {
  Serial.begin(9600);
  Serial.println(F("Solar Tracker v2.3 Initialized"));

  pinMode(EMERGENCY_STOP_PIN, INPUT_PULLUP);
  pinMode(STATUS_LED_PIN, OUTPUT);
  digitalWrite(STATUS_LED_PIN, HIGH);

  horizontalServo.attach(SERVO_HORIZONTAL);
  if (TRACKING_MODE == 2) {
    verticalServo.attach(SERVO_VERTICAL);
  }

  horizontalServo.write(horizontalPos);
  if (TRACKING_MODE == 2) {
    verticalServo.write(verticalPos);
  }

  #if ENABLE_LCD
  lcd.begin(16, 2);
  lcd.print(F("Solar Tracker"));
  lcd.setCursor(0, 1);
  lcd.print(F("USB Serial Ready"));
  delay(1500);
  lcd.clear();
  #endif

  lastUpdate = millis();
}

void loop() {
  if (digitalRead(EMERGENCY_STOP_PIN) == LOW) {
    if (!emergencyStop) {
      emergencyStop = true;
      handleEmergencyStop();
    }
    return;
  } else {
    emergencyStop = false;
  }

  if (Serial.available()) {
    handleSerialCommands();
  }

  unsigned long now = millis();

  if (inCooldown && (long)(now - cooldownUntil) >= 0) {
    inCooldown = false;
    continuousMovements = 0;
  }

  if (now - lastUpdate >= UPDATE_INTERVAL) {
    readSensors();

    checkDayNightMode();

    if (systemActive && !userStopped && !manualMode && !emergencyStop && !inCooldown) {
      if (now - lastMovement >= MOVEMENT_DELAY) {
        performTracking(now);
      }
    } else {
      isTracking = false;
    }

    #if ENABLE_LCD
    updateLCD(now);
    #endif

    sendJSONData();

    lastUpdate = now;
    digitalWrite(STATUS_LED_PIN, !digitalRead(STATUS_LED_PIN));
  }
}

void sendJSONData() {
  String json = "{";
  json += "\"hPos\":" + String(horizontalPos) + ",";
  json += "\"vPos\":" + String(verticalPos) + ",";
  json += "\"ldr_tl\":" + String(ldrReadings[0]) + ",";
  json += "\"ldr_tr\":" + String(ldrReadings[1]) + ",";
  json += "\"ldr_bl\":" + String(ldrReadings[2]) + ",";
  json += "\"ldr_br\":" + String(ldrReadings[3]) + ",";
  json += "\"temp\":0,";
  json += "\"active\":" + String(systemActive && !userStopped ? "true" : "false") + ",";
  json += "\"stopped\":" + String(userStopped ? "true" : "false") + ",";
  json += "\"manual\":" + String(manualMode ? "true" : "false") + ",";
  json += "\"tracking\":" + String(isTracking ? "true" : "false") + ",";
  json += "\"tol\":" + String(tolerance);

  #if ENABLE_POWER_SENSOR
  float voltage = (analogRead(VOLTAGE_SENSOR_PIN) / 1023.0f) * 25.0f;
  float current = abs(((analogRead(CURRENT_SENSOR_PIN) / 1023.0f) * 5.0f - 2.5f) / 0.185f);
  json += ",\"voltage\":" + String(voltage, 2);
  json += ",\"current\":" + String(current, 2);
  #endif

  json += "}";

  Serial.println(json);
}

void readSensors() {
  ldrReadings[0] = analogRead(LDR_TOP_LEFT);
  ldrReadings[1] = analogRead(LDR_TOP_RIGHT);
  if (TRACKING_MODE == 2) {
    ldrReadings[2] = analogRead(LDR_BOTTOM_LEFT);
    ldrReadings[3] = analogRead(LDR_BOTTOM_RIGHT);
  } else {
    // Single axis uses only A0 and A1
    ldrReadings[2] = ldrReadings[0];
    ldrReadings[3] = ldrReadings[1];
  }

  avgTop = (ldrReadings[0] + ldrReadings[1]) / 2;
  avgBottom = (ldrReadings[2] + ldrReadings[3]) / 2;
  avgLeft = (ldrReadings[0] + ldrReadings[2]) / 2;
  avgRight = (ldrReadings[1] + ldrReadings[3]) / 2;
}

void checkDayNightMode() {
  int totalLight = ldrReadings[0] + ldrReadings[1] + ldrReadings[2] + ldrReadings[3];
  int avgLight = totalLight / 4;

  if (systemActive && avgLight < NIGHT_SLEEP_THRESHOLD) {
    systemActive = false;
    isTracking = false;
    // Do not move servos if the user explicitly commanded STOP
    if (!userStopped && !emergencyStop) {
      moveToRestPosition();
    }
  } else if (!systemActive && avgLight > NIGHT_WAKE_THRESHOLD) {
    systemActive = true;
  }
}

void performTracking(unsigned long now) {
  bool moved = false;
  isTracking = false;

  int horizontalDiff = avgRight - avgLeft;
  if (abs(horizontalDiff) > tolerance) {
    if (avgRight > avgLeft && horizontalPos > HORIZONTAL_MIN) {
      horizontalPos -= SERVO_STEP;
      moved = true;
    } else if (avgLeft > avgRight && horizontalPos < HORIZONTAL_MAX) {
      horizontalPos += SERVO_STEP;
      moved = true;
    }
    horizontalPos = constrain(horizontalPos, HORIZONTAL_MIN, HORIZONTAL_MAX);
    if (moved) horizontalServo.write(horizontalPos);
  }

  if (TRACKING_MODE == 2) {
    int verticalDiff = avgTop - avgBottom;
    if (abs(verticalDiff) > tolerance) {
      bool vMoved = false;
      if (avgTop > avgBottom && verticalPos < VERTICAL_MAX) {
        verticalPos += SERVO_STEP;
        vMoved = true;
      } else if (avgBottom > avgTop && verticalPos > VERTICAL_MIN) {
        verticalPos -= SERVO_STEP;
        vMoved = true;
      }
      verticalPos = constrain(verticalPos, VERTICAL_MIN, VERTICAL_MAX);
      if (vMoved) {
        verticalServo.write(verticalPos);
        moved = true;
      }
    }
  }

  isTracking = moved;

  if (moved) {
    lastMovement = now;
    continuousMovements++;
    if (continuousMovements >= MAX_CONTINUOUS_MOVES) {
      // Non-blocking cooldown so emergency stop and serial remain responsive
      inCooldown = true;
      cooldownUntil = now + COOLDOWN_DURATION;
    }
  } else if (now - lastMovement > 10000UL) {
    continuousMovements = 0;
  }
}

void moveToRestPosition() {
  horizontalPos = constrain(90, HORIZONTAL_MIN, HORIZONTAL_MAX);
  verticalPos = constrain(45, VERTICAL_MIN, VERTICAL_MAX);
  horizontalServo.write(horizontalPos);
  if (TRACKING_MODE == 2) {
    verticalServo.write(verticalPos);
  }
}

#if ENABLE_LCD
void updateLCD(unsigned long now) {
  static unsigned long lastLCDUpdate = 0;
  if (now - lastLCDUpdate < 2000UL) return;

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(F("H:"));
  lcd.print(horizontalPos);
  if (TRACKING_MODE == 2) {
    lcd.print(F(" V:"));
    lcd.print(verticalPos);
  }

  lcd.setCursor(11, 0);
  if (userStopped) lcd.print(F("STOP"));
  else if (inCooldown) lcd.print(F("WAIT"));
  else if (!systemActive) lcd.print(F("SLEEP"));
  else if (manualMode) lcd.print(F("MAN"));
  else if (isTracking) lcd.print(F("TRACK"));
  else lcd.print(F("AUTO"));

  lcd.setCursor(0, 1);
  lcd.print(F("T:"));
  lcd.print(avgTop);
  lcd.print(F(" B:"));
  lcd.print(avgBottom);

  lastLCDUpdate = now;
}
#endif

void handleSerialCommands() {
  String command = Serial.readStringUntil('\n');
  command.trim();
  command.toUpperCase();

  if (command == F("STOP")) {
    userStopped = true;
    isTracking = false;
    Serial.println(F("{\"status\":\"System stopped (send START to resume)\"}"));
    return;
  }

  if (command == F("START")) {
    userStopped = false;
    inCooldown = false;
    continuousMovements = 0;
    manualMode = false;
    Serial.println(F("{\"status\":\"System started\"}"));
    return;
  }

  if (command.startsWith(F("TOL"))) {
    int nextTol = command.substring(3).toInt();
    if (nextTol >= 5 && nextTol <= 100) {
      tolerance = nextTol;
      Serial.print(F("{\"status\":\"Deadband set to "));
      Serial.print(tolerance);
      Serial.print(F("\",\"tol\":"));
      Serial.print(tolerance);
      Serial.println(F("}"));
    } else {
      Serial.println(F("{\"error\":\"TOL must be between 5 and 100\"}"));
    }
    return;
  }

  if (command == F("AUTO")) {
    manualMode = false;
    return;
  }

  if (command == F("MANUAL")) {
    manualMode = true;
    return;
  }

  // Block all servo motion commands while stopped
  if (userStopped) {
    Serial.println(F("{\"status\":\"Ignored while stopped; send START first\"}"));
    return;
  }

  if (command.startsWith(F("H"))) {
    if (manualMode) {
      int angle = command.substring(1).toInt();
      if (angle >= HORIZONTAL_MIN && angle <= HORIZONTAL_MAX) {
        horizontalPos = angle;
        horizontalServo.write(horizontalPos);
      } else {
        Serial.println(F("{\"error\":\"H angle out of range (20-160)\"}"));
      }
    }
  } else if (command.startsWith(F("V")) && TRACKING_MODE == 2) {
    if (manualMode) {
      int angle = command.substring(1).toInt();
      if (angle >= VERTICAL_MIN && angle <= VERTICAL_MAX) {
        verticalPos = angle;
        verticalServo.write(verticalPos);
      } else {
        Serial.println(F("{\"error\":\"V angle out of range (30-150)\"}"));
      }
    }
  } else if (command == F("CENTER")) {
    horizontalPos = constrain(90, HORIZONTAL_MIN, HORIZONTAL_MAX);
    verticalPos = constrain(90, VERTICAL_MIN, VERTICAL_MAX);
    horizontalServo.write(horizontalPos);
    if (TRACKING_MODE == 2) verticalServo.write(verticalPos);
  }
}

void handleEmergencyStop() {
  horizontalServo.detach();
  if (TRACKING_MODE == 2) {
    verticalServo.detach();
  }
  isTracking = false;

  Serial.println(F("{\"error\":\"EMERGENCY STOP ACTIVATED\"}"));

  while (digitalRead(EMERGENCY_STOP_PIN) == LOW) {
    digitalWrite(STATUS_LED_PIN, !digitalRead(STATUS_LED_PIN));
    delay(100);
  }

  horizontalServo.attach(SERVO_HORIZONTAL);
  if (TRACKING_MODE == 2) {
    verticalServo.attach(SERVO_VERTICAL);
  }
  emergencyStop = false;
  Serial.println(F("{\"status\":\"Emergency stop released\"}"));
}
