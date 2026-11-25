// NBeta firmware. The badge only captures (SRD 1.2): button, green LED, announcement,
// microSD, Bluetooth transfer. Consent is decided in the cloud; the badge never uploads by itself.
//
// FR1  one press starts, next press stops          FR2  LED on for the whole recording
// FR3  announcement within 1 s, captured in audio   FR4  one timestamped file per recording
// FR5  double press: stop, delete, LED off, "Recording deleted", all < 1 s (NFR2)
// FR10 bonds with one phone                         FR11 transfer on request, resumable by offset
// FR12 deletes a file only after the phone's CRC-32 matches the file on the card

#include <Arduino.h>
#include <NimBLEDevice.h>
#include <Preferences.h>
#include <SD.h>
#include <SPI.h>
#include <driver/i2s.h>
#include <time.h>

#include <vector>

#include "adpcm.h"
#include "config.h"
#include "crc32.h"
#include "wav.h"

extern const uint8_t announce_start[] asm("_binary_data_announce_pcm_start");
extern const uint8_t announce_end[] asm("_binary_data_announce_pcm_end");
extern const uint8_t deleted_start[] asm("_binary_data_deleted_pcm_start");
extern const uint8_t deleted_end[] asm("_binary_data_deleted_pcm_end");

// ---------------------------------------------------------------- state

enum class RecState : uint8_t { Idle, Recording, Stopping, Deleting };

static volatile RecState recState = RecState::Idle;
static SemaphoreHandle_t sdLock;
static TaskHandle_t recTaskHandle, playTaskHandle, workerHandle;
static QueueHandle_t cmdQueue;
static Preferences prefs;

static File recFile;
static String recBase;  // e.g. "NB_20261125_184200_0007" (no dir, no extension)
static uint32_t recSamples = 0, recDataBytes = 0, recStartMillis = 0;
static int64_t recStartEpochMs = 0;

static uint32_t bootId = 0;
static bool timeSynced = false;
static int64_t epochAtSync = 0;
static uint32_t millisAtSync = 0;
static uint32_t declinedOnBadge = 0;  // double presses this boot, reported in STAT (R5)

static volatile const uint8_t* playPtr = nullptr;
static volatile const uint8_t* playEnd = nullptr;
static volatile bool playAbort = false;

static bool sdOk = false;

// BLE
static NimBLEServer* server;
static NimBLECharacteristic *chTx, *chData;
static volatile uint16_t connHandle = BLE_HS_CONN_HANDLE_NONE;
static volatile bool abortTransfer = false;
static uint32_t pairingUntil = 0;

// ---------------------------------------------------------------- helpers

static int64_t nowEpochMs() { return timeSynced ? epochAtSync + (int64_t)(millis() - millisAtSync) : 0; }

static void led(bool on) { digitalWrite(PIN_LED, on ? HIGH : LOW); }

static int batteryPct() {
  uint32_t mv = analogReadMilliVolts(PIN_BATT) * 2;  // 1:2 divider
  if (mv < 1000) return -1;                           // not wired (USB power)
  int pct = (int)((mv - 3300) * 100 / (4200 - 3300));
  return pct < 0 ? 0 : pct > 100 ? 100 : pct;
}

static String metaPath(const String& base) { return String(REC_DIR) + "/" + base + ".txt"; }
static String wavPath(const String& base) { return String(REC_DIR) + "/" + base + ".wav"; }

static String timestampedBase(int64_t epochMs, uint32_t seq) {
  char b[48];
  if (epochMs > 0) {
    time_t t = (time_t)(epochMs / 1000);
    struct tm tm;
    gmtime_r(&t, &tm);
    snprintf(b, sizeof b, "NB_%04d%02d%02d_%02d%02d%02d_%04u", tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday, tm.tm_hour,
             tm.tm_min, tm.tm_sec, (unsigned)seq);
  } else {
    snprintf(b, sizeof b, "NB_unsynced_b%u_%04u", (unsigned)bootId, (unsigned)seq);
  }
  return String(b);
}

static void writeMeta(const String& base, int64_t startMs, uint32_t startMillis, uint32_t samples) {
  File m = SD.open(metaPath(base), FILE_WRITE);
  if (!m) return;
  m.printf("start=%lld\nboot=%u\nms=%u\nsamples=%u\n", (long long)startMs, (unsigned)bootId, (unsigned)startMillis,
           (unsigned)samples);
  m.close();
}

struct Meta {
  int64_t start = 0;
  uint32_t boot = 0, ms = 0, samples = 0;
};

static Meta readMeta(const String& base) {
  Meta r;
  File m = SD.open(metaPath(base), FILE_READ);
  if (!m) return r;
  while (m.available()) {
    String line = m.readStringUntil('\n');
    int eq = line.indexOf('=');
    if (eq < 0) continue;
    String k = line.substring(0, eq), v = line.substring(eq + 1);
    if (k == "start") r.start = atoll(v.c_str());
    else if (k == "boot") r.boot = v.toInt();
    else if (k == "ms") r.ms = v.toInt();
    else if (k == "samples") r.samples = v.toInt();
  }
  m.close();
  return r;
}

// ---------------------------------------------------------------- BLE output

static void sendLine(const String& s) {
  if (connHandle == BLE_HS_CONN_HANDLE_NONE) return;
  chTx->setValue((const uint8_t*)s.c_str(), s.length());
  chTx->notify();
}

static String statusLine() {
  int files = 0;
  if (sdOk && xSemaphoreTake(sdLock, pdMS_TO_TICKS(200))) {
    File dir = SD.open(REC_DIR);
    for (File f = dir.openNextFile(); f; f = dir.openNextFile()) {
      String n = f.name();
      if (n.endsWith(".wav") && !(recState != RecState::Idle && n.startsWith(recBase))) files++;
      f.close();
    }
    dir.close();
    xSemaphoreGive(sdLock);
  }
  char b[128];
  snprintf(b, sizeof b, "S rec=%d files=%d batt=%d sync=%d sd=%d declined=%u v=%s", recState == RecState::Recording ? 1 : 0,
           files, batteryPct(), timeSynced ? 1 : 0, sdOk ? 1 : 0, (unsigned)declinedOnBadge, FW_VERSION);
  return String(b);
}

// Data notification with real backpressure: wait for a free mbuf instead of dropping.
static bool sendData(const uint8_t* p, size_t n) {
  for (int tries = 0; tries < 500; tries++) {
    if (connHandle == BLE_HS_CONN_HANDLE_NONE || abortTransfer) return false;
    struct os_mbuf* om = ble_hs_mbuf_from_flat(p, n);
    if (!om) {
      vTaskDelay(pdMS_TO_TICKS(2));
      continue;
    }
    int rc = ble_gattc_notify_custom(connHandle, chData->getHandle(), om);  // consumes om
    if (rc == 0) return true;
    if (rc != BLE_HS_ENOMEM && rc != BLE_HS_EBUSY) return false;
    vTaskDelay(pdMS_TO_TICKS(2));
  }
  return false;
}

// ---------------------------------------------------------------- audio

static void setupMic() {
  i2s_config_t c = {};
  c.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX | I2S_MODE_PDM);
  c.sample_rate = SAMPLE_RATE;
  c.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT;
  c.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT;
  c.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  c.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  c.dma_buf_count = 16;  // 16 x 512 samples = 0.5 s of slack for slow SD writes
  c.dma_buf_len = 512;
  i2s_driver_install(I2S_NUM_0, &c, 0, nullptr);
  i2s_pin_config_t p = {};
  p.mck_io_num = I2S_PIN_NO_CHANGE;
  p.bck_io_num = I2S_PIN_NO_CHANGE;
  p.ws_io_num = PIN_MIC_CLK;
  p.data_out_num = I2S_PIN_NO_CHANGE;
  p.data_in_num = PIN_MIC_DATA;
  i2s_set_pin(I2S_NUM_0, &p);
  i2s_stop(I2S_NUM_0);
}

static void setupSpeaker() {
  i2s_config_t c = {};
  c.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX);
  c.sample_rate = SAMPLE_RATE;
  c.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT;
  c.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT;
  c.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  c.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  c.dma_buf_count = 6;
  c.dma_buf_len = 256;
  c.tx_desc_auto_clear = true;
  i2s_driver_install(I2S_NUM_1, &c, 0, nullptr);
  i2s_pin_config_t p = {};
  p.mck_io_num = I2S_PIN_NO_CHANGE;
  p.bck_io_num = PIN_AMP_BCLK;
  p.ws_io_num = PIN_AMP_LRC;
  p.data_out_num = PIN_AMP_DIN;
  p.data_in_num = I2S_PIN_NO_CHANGE;
  i2s_set_pin(I2S_NUM_1, &p);
}

static void play(const uint8_t* start, const uint8_t* end) {
  playAbort = true;  // cut whatever is playing
  playPtr = start;
  playEnd = end;
  playAbort = false;
  xTaskNotifyGive(playTaskHandle);
}

static void playTask(void*) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    digitalWrite(PIN_AMP_SD, HIGH);
    while (!playAbort && playPtr < playEnd) {
      size_t n = min((size_t)1024, (size_t)(playEnd - playPtr)), w = 0;
      i2s_write(I2S_NUM_1, (const void*)playPtr, n, &w, pdMS_TO_TICKS(100));
      playPtr += w;
    }
    i2s_zero_dma_buffer(I2S_NUM_1);
    vTaskDelay(pdMS_TO_TICKS(30));
    if (playPtr >= playEnd || playAbort) digitalWrite(PIN_AMP_SD, LOW);
  }
}

// Records until state leaves Recording. Encodes ADPCM blocks and writes 4 KB at a time.
static void recTask(void*) {
  static int16_t pcm[adpcm::SAMPLES_PER_BLOCK];
  static uint8_t out[4096];
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    adpcm::State st;
    size_t outLen = 0, have = 0;
    int16_t last = 0;
    i2s_zero_dma_buffer(I2S_NUM_0);
    i2s_start(I2S_NUM_0);

    auto flush = [&]() {
      if (!outLen) return;
      xSemaphoreTake(sdLock, portMAX_DELAY);
      recFile.write(out, outLen);
      xSemaphoreGive(sdLock);
      recDataBytes += outLen;
      outLen = 0;
    };
    auto emitBlock = [&]() {
      adpcm::encodeBlock(st, pcm, out + outLen);
      outLen += adpcm::BLOCK_BYTES;
      if (outLen + adpcm::BLOCK_BYTES > sizeof out) flush();
      have = 0;
    };

    while (recState == RecState::Recording) {
      size_t bytes = 0;
      i2s_read(I2S_NUM_0, pcm + have, (adpcm::SAMPLES_PER_BLOCK - have) * 2, &bytes, pdMS_TO_TICKS(100));
      size_t got = bytes / 2;
      for (size_t i = have; i < have + got; i++) {
        int32_t v = (int32_t)pcm[i] * MIC_GAIN;
        pcm[i] = (int16_t)(v > 32767 ? 32767 : v < -32768 ? -32768 : v);
      }
      have += got;
      recSamples += got;
      if (got) last = pcm[have - 1];
      if (have == (size_t)adpcm::SAMPLES_PER_BLOCK) emitBlock();
    }
    i2s_stop(I2S_NUM_0);

    xSemaphoreTake(sdLock, portMAX_DELAY);
    if (recState == RecState::Deleting) {
      // FR5: nothing kept. Close and remove both files.
      recFile.close();
      SD.remove(wavPath(recBase));
      SD.remove(metaPath(recBase));
      xSemaphoreGive(sdLock);
    } else {
      xSemaphoreGive(sdLock);
      if (have) {  // pad the last block with the last sample
        for (size_t i = have; i < (size_t)adpcm::SAMPLES_PER_BLOCK; i++) pcm[i] = last;
        emitBlock();
      }
      flush();
      uint8_t h[wav::HEADER_BYTES];
      wav::header(h, SAMPLE_RATE, recDataBytes, recSamples);
      xSemaphoreTake(sdLock, portMAX_DELAY);
      recFile.seek(0);
      recFile.write(h, sizeof h);
      recFile.close();
      writeMeta(recBase, recStartEpochMs, recStartMillis, recSamples);
      xSemaphoreGive(sdLock);
    }
    recState = RecState::Idle;
    sendLine(statusLine());
  }
}

// ---------------------------------------------------------------- recording control

static void startRecording() {
  if (!sdOk) {  // no card: refuse loudly rather than pretend (blink 3x)
    for (int i = 0; i < 3; i++) { led(true); delay(120); led(false); delay(120); }
    return;
  }
  abortTransfer = true;  // capture has priority over Bluetooth transfer
  uint32_t seq = prefs.getUInt("seq", 0) + 1;
  prefs.putUInt("seq", seq);
  recStartMillis = millis();
  recStartEpochMs = nowEpochMs();
  recBase = timestampedBase(recStartEpochMs, seq);
  recSamples = recDataBytes = 0;

  xSemaphoreTake(sdLock, portMAX_DELAY);
  recFile = SD.open(wavPath(recBase), FILE_WRITE);
  bool ok = (bool)recFile;
  if (ok) {
    uint8_t h[wav::HEADER_BYTES] = {0};
    recFile.write(h, sizeof h);  // patched on stop
  }
  xSemaphoreGive(sdLock);
  if (!ok) return;

  recState = RecState::Recording;
  led(true);                                // FR2
  xTaskNotifyGive(recTaskHandle);           // capture starts now...
  play(announce_start, announce_end);       // ...and the announcement plays into it (FR3)
  sendLine(statusLine());
}

static void stopRecording() {
  if (recState != RecState::Recording) return;
  recState = RecState::Stopping;
  led(false);
  playAbort = true;
}

static void deleteRecording() {
  if (recState != RecState::Recording) return;
  recState = RecState::Deleting;
  led(false);
  play(deleted_start, deleted_end);  // FR5 "Recording deleted"
  declinedOnBadge++;
}

// ---------------------------------------------------------------- BLE

class ServerCB : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* s, ble_gap_conn_desc* desc) override {
    // FR10: one phone. Once bonded, other phones are refused unless pairing mode is open.
    bool bonded = NimBLEDevice::isBonded(NimBLEAddress(desc->peer_id_addr));
    bool open = NimBLEDevice::getNumBonds() == 0 || millis() < pairingUntil;
    if (!bonded && !open) {
      s->disconnect(desc->conn_handle);
      return;
    }
    connHandle = desc->conn_handle;
    s->updateConnParams(desc->conn_handle, 6, 12, 0, 400);  // 7.5-15 ms interval for throughput
  }
  void onDisconnect(NimBLEServer*) override {
    connHandle = BLE_HS_CONN_HANDLE_NONE;
    abortTransfer = true;
    NimBLEDevice::startAdvertising();
  }
  void onAuthenticationComplete(ble_gap_conn_desc* desc) override {
    if (!desc->sec_state.encrypted) server->disconnect(desc->conn_handle);
    else pairingUntil = 0;
  }
};

class CtrlCB : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* c) override {
    std::string v = c->getValue();
    if (v.empty() || v.size() > 200) return;
    char* msg = strdup(v.c_str());
    if (v.rfind("ABORT", 0) == 0) abortTransfer = true;
    if (xQueueSend(cmdQueue, &msg, 0) != pdTRUE) free(msg);
  }
};

static void cmdTime(const String& arg) {
  int64_t ms = atoll(arg.c_str());
  if (ms < 1700000000000LL) return sendLine("X time");
  epochAtSync = ms;
  millisAtSync = millis();
  timeSynced = true;
  // Give files recorded earlier in this boot their real timestamp (FR4).
  std::vector<String> fix;
  xSemaphoreTake(sdLock, portMAX_DELAY);
  File dir = SD.open(REC_DIR);
  for (File f = dir.openNextFile(); f; f = dir.openNextFile()) {
    String n = f.name();
    f.close();
    if (n.startsWith("NB_unsynced_") && n.endsWith(".wav")) fix.push_back(n.substring(0, n.length() - 4));
  }
  dir.close();
  for (auto& base : fix) {
    if (recState != RecState::Idle && base == recBase) continue;
    Meta m = readMeta(base);
    if (m.boot != bootId || m.start != 0) continue;
    int64_t start = epochAtSync - (int64_t)(millisAtSync - m.ms);
    uint32_t seq = (uint32_t)base.substring(base.lastIndexOf('_') + 1).toInt();
    String nb = timestampedBase(start, seq);
    SD.rename(wavPath(base), wavPath(nb));
    SD.remove(metaPath(base));
    writeMeta(nb, start, m.ms, m.samples);
  }
  xSemaphoreGive(sdLock);
  sendLine("T ok");
}

static void cmdList() {
  std::vector<String> lines;
  xSemaphoreTake(sdLock, portMAX_DELAY);
  File dir = SD.open(REC_DIR);
  for (File f = dir.openNextFile(); f; f = dir.openNextFile()) {
    String n = f.name();
    size_t size = f.size();
    f.close();
    if (!n.endsWith(".wav")) continue;
    String base = n.substring(0, n.length() - 4);
    if (recState != RecState::Idle && base == recBase) continue;  // still recording
    Meta m = readMeta(base);
    char b[160];
    snprintf(b, sizeof b, "F %s %u %lld %u", n.c_str(), (unsigned)size, (long long)m.start, (unsigned)(m.samples / SAMPLE_RATE));
    lines.push_back(String(b));
  }
  dir.close();
  xSemaphoreGive(sdLock);
  for (auto& l : lines) sendLine(l);
  sendLine("E " + String((int)lines.size()));
}

// GET <name> <offset> <len>: stream [offset, offset+len) as data notifications, then "W <name> <end> <size>".
static void cmdGet(const String& name, uint32_t offset, uint32_t len) {
  if (recState != RecState::Idle) return sendLine("X busy " + name);
  abortTransfer = false;
  uint16_t mtu = server->getPeerMTU(connHandle);
  size_t chunk = (mtu > 23 ? mtu : 23) - 3 - 4;
  if (chunk > 500) chunk = 500;
  uint8_t buf[504];

  xSemaphoreTake(sdLock, portMAX_DELAY);
  File f = SD.open(String(REC_DIR) + "/" + name, FILE_READ);
  uint32_t size = f ? f.size() : 0;
  xSemaphoreGive(sdLock);
  if (!f) return sendLine("X missing " + name);

  uint32_t pos = offset, end = min(size, offset + len);
  while (pos < end && !abortTransfer && recState == RecState::Idle) {
    size_t n = min((uint32_t)chunk, end - pos);
    xSemaphoreTake(sdLock, portMAX_DELAY);
    f.seek(pos);
    size_t r = f.read(buf + 4, n);
    xSemaphoreGive(sdLock);
    if (r == 0) break;
    memcpy(buf, &pos, 4);  // little endian on ESP32
    if (!sendData(buf, r + 4)) break;
    pos += r;
  }
  xSemaphoreTake(sdLock, portMAX_DELAY);
  f.close();
  xSemaphoreGive(sdLock);
  sendLine("W " + name + " " + String(pos) + " " + String(size));
}

// ACK <name> <crc32 hex>: FR12. Delete only when the phone's CRC matches the card.
static void cmdAck(const String& name, const String& crcHex) {
  if (recState != RecState::Idle) return sendLine("X busy " + name);
  uint32_t want = strtoul(crcHex.c_str(), nullptr, 16);
  static uint8_t buf[4096];
  uint32_t crc = 0;
  bool ok = false;
  xSemaphoreTake(sdLock, portMAX_DELAY);
  File f = SD.open(String(REC_DIR) + "/" + name, FILE_READ);
  if (f) {
    for (size_t r; (r = f.read(buf, sizeof buf)) > 0;) crc = crc32_update(crc, buf, r);
    f.close();
    ok = crc == want;
    if (ok) {
      SD.remove(String(REC_DIR) + "/" + name);
      SD.remove(metaPath(name.substring(0, name.length() - 4)));
    }
  }
  xSemaphoreGive(sdLock);
  sendLine(ok ? "D " + name : "X crc " + name);
}

static void workerTask(void*) {
  for (;;) {
    char* raw = nullptr;
    if (xQueueReceive(cmdQueue, &raw, portMAX_DELAY) != pdTRUE) continue;
    String cmd(raw);
    free(raw);
    cmd.trim();
    int sp1 = cmd.indexOf(' ');
    String op = sp1 < 0 ? cmd : cmd.substring(0, sp1);
    String rest = sp1 < 0 ? "" : cmd.substring(sp1 + 1);
    if (op == "STAT") sendLine(statusLine());
    else if (op == "TIME") cmdTime(rest);
    else if (op == "LIST") cmdList();
    else if (op == "ABORT") sendLine("A ok");
    else if (op == "GET" || op == "ACK") {
      int a = rest.indexOf(' ');
      String name = rest.substring(0, a);
      if (name.indexOf('/') >= 0 || !name.endsWith(".wav")) { sendLine("X name"); continue; }
      if (op == "ACK") cmdAck(name, rest.substring(a + 1));
      else {
        int b = rest.indexOf(' ', a + 1);
        cmdGet(name, strtoul(rest.substring(a + 1, b).c_str(), nullptr, 10), strtoul(rest.substring(b + 1).c_str(), nullptr, 10));
      }
    } else sendLine("X unknown");
  }
}

static void setupBle() {
  NimBLEDevice::init(DEVICE_NAME);
  NimBLEDevice::setPower(ESP_PWR_LVL_P9);
  NimBLEDevice::setMTU(517);
  NimBLEDevice::setSecurityAuth(true, false, true);  // bonding, Just Works, LE Secure Connections
  NimBLEDevice::setSecurityIOCap(BLE_HS_IO_NO_INPUT_OUTPUT);
  server = NimBLEDevice::createServer();
  server->setCallbacks(new ServerCB());
  NimBLEService* svc = server->createService(SVC_UUID);
  NimBLECharacteristic* ctrl =
      svc->createCharacteristic(CTRL_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_ENC | NIMBLE_PROPERTY::WRITE_NR);
  ctrl->setCallbacks(new CtrlCB());
  chTx = svc->createCharacteristic(TX_UUID, NIMBLE_PROPERTY::NOTIFY | NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::READ_ENC);
  chData = svc->createCharacteristic(DATA_UUID, NIMBLE_PROPERTY::NOTIFY);
  svc->start();
  NimBLEAdvertising* adv = NimBLEDevice::getAdvertising();
  adv->addServiceUUID(SVC_UUID);
  adv->setScanResponse(true);
  adv->start();
}

// ---------------------------------------------------------------- button

static void handleButton() {
  static bool lastLevel = HIGH, stable = HIGH;
  static uint32_t changedAt = 0, pressedAt = 0, pendingSince = 0;
  static bool pendingStop = false, swallowRelease = false;

  bool level = digitalRead(PIN_BUTTON);
  uint32_t now = millis();
  if (level != lastLevel) { lastLevel = level; changedAt = now; }
  if (now - changedAt >= DEBOUNCE_MS && level != stable) {
    stable = level;
    if (stable == LOW) {  // pressed
      pressedAt = now;
      if (recState == RecState::Recording && pendingStop && now - pendingSince <= DOUBLE_PRESS_MS) {
        pendingStop = false;
        swallowRelease = true;  // this press's release must not start a new recording
        deleteRecording();      // FR5: second press inside the window
      }
    } else {  // released
      uint32_t held = now - pressedAt;
      if (swallowRelease) {
        swallowRelease = false;
      } else if (recState == RecState::Idle && held >= PAIRING_HOLD_MS) {
        NimBLEDevice::deleteAllBonds();
        pairingUntil = now + PAIRING_WINDOW_MS;
        for (int i = 0; i < 6; i++) { led(i % 2 == 0); delay(150); }
        led(false);
      } else if (recState == RecState::Idle && held < PAIRING_HOLD_MS) {
        startRecording();  // FR1
      } else if (recState == RecState::Recording && !pendingStop) {
        pendingStop = true;
        pendingSince = now;
      }
    }
  }
  // FR1: single press stops once the double-press window has passed.
  if (pendingStop && recState == RecState::Recording && now - pendingSince > DOUBLE_PRESS_MS && stable == HIGH) {
    pendingStop = false;
    stopRecording();
  }
  if (recState != RecState::Recording) pendingStop = false;
}

// ---------------------------------------------------------------- setup / loop

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_AMP_SD, OUTPUT);
  digitalWrite(PIN_AMP_SD, LOW);
  led(false);
  analogSetPinAttenuation(PIN_BATT, ADC_11db);

  prefs.begin("nbeta", false);
  bootId = prefs.getUInt("boot", 0) + 1;
  prefs.putUInt("boot", bootId);

  sdLock = xSemaphoreCreateMutex();
  cmdQueue = xQueueCreate(8, sizeof(char*));
  sdOk = SD.begin(PIN_SD_CS, SPI, 20000000);
  if (sdOk && !SD.exists(REC_DIR)) SD.mkdir(REC_DIR);

  setupMic();
  setupSpeaker();
  xTaskCreatePinnedToCore(recTask, "rec", 6144, nullptr, 5, &recTaskHandle, 1);
  xTaskCreatePinnedToCore(playTask, "play", 3072, nullptr, 4, &playTaskHandle, 1);
  setupBle();
  xTaskCreatePinnedToCore(workerTask, "ble", 8192, nullptr, 2, &workerHandle, 0);
  Serial.printf("NBeta %s boot %u sd=%d\n", FW_VERSION, (unsigned)bootId, sdOk);
}

void loop() {
  handleButton();
  // Pairing window: slow blink while idle so the user can see it.
  if (recState == RecState::Idle && pairingUntil && millis() < pairingUntil) led((millis() / 500) % 2);
  else if (recState == RecState::Idle && pairingUntil && millis() >= pairingUntil) { pairingUntil = 0; led(false); }
  delay(5);
}
