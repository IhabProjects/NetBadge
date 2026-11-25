// NBeta badge: Seeed Studio XIAO ESP32-S3 Sense (built-in PDM mic + microSD slot).
// Wiring (see firmware/README.md):
//   Button  D0  GPIO1  -> GND (internal pull-up)
//   LED     D4  GPIO5  -> 220 ohm -> green LED -> GND
//   Battery D5  GPIO6  <- 100k/100k divider from BAT+
//   MAX98357A I2S amp: BCLK D1 GPIO2, LRC D2 GPIO3, DIN D3 GPIO4, SD(enable) D7 GPIO44
//   Built-in: PDM mic CLK GPIO42 / DATA GPIO41, microSD SPI (SCK 7, MISO 8, MOSI 9, CS 21)
#pragma once

#define FW_VERSION "1.0.0"
#define DEVICE_NAME "NBeta"

#define PIN_BUTTON 1
#define PIN_LED 5
#define PIN_BATT 6
#define PIN_AMP_BCLK 2
#define PIN_AMP_LRC 3
#define PIN_AMP_DIN 4
#define PIN_AMP_SD 44
#define PIN_MIC_CLK 42
#define PIN_MIC_DATA 41
#define PIN_SD_CS 21

#define SAMPLE_RATE 16000
#define MIC_GAIN 4             // PDM level is low; x4 with clipping
#define DOUBLE_PRESS_MS 400    // second press within this window = stop and delete (FR5)
#define DEBOUNCE_MS 25
#define PAIRING_HOLD_MS 5000   // hold while idle: forget the paired phone and accept a new one (FR10)
#define PAIRING_WINDOW_MS 120000

// BLE GATT. Same UUIDs in client/src/badge/protocol.ts.
#define SVC_UUID "6e420001-b5a3-f393-e0a9-e50e24dc4e42"
#define CTRL_UUID "6e420002-b5a3-f393-e0a9-e50e24dc4e42"  // write (encrypted): text commands
#define TX_UUID "6e420003-b5a3-f393-e0a9-e50e24dc4e42"    // notify: text replies and status
#define DATA_UUID "6e420004-b5a3-f393-e0a9-e50e24dc4e42"  // notify: [u32 LE offset][bytes]

#define REC_DIR "/rec"
