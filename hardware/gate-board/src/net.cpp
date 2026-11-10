#include "net.h"

#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFi.h>

#include "ble_scanner.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
// 컴파일러 출력이 한글을 깨뜨리므로 경고 문구는 영어로 둔다
#warning "include/secrets.h not found - copy secrets.example.h to secrets.h and fill in Wi-Fi info"
#include "secrets.example.h"
#endif

namespace {

QueueHandle_t eventQueue;

// ───────── 전송 계층 ─────────
// USB 모드: 한 줄짜리 명령으로 시리얼에 쓴다. PC의 serial-bridge.js가 읽어서 서버로 넘긴다.
//   게이트 → PC : "@POST /api/status {json}"
//   PC → 게이트 : "@CONFIG {json}"   (서버의 감지 설정)
// 일반 로그([rssi], [fsm] 등)와 섞여도 브리지는 '@'로 시작하는 줄만 처리한다.

bool postSerial(const char* path, const JsonDocument& doc) {
  String body;
  serializeJson(doc, body);  // String에 직렬화하면 내용을 덮어쓰므로 따로 만든 뒤 붙인다
  String line = "@POST ";
  line += path;
  line += ' ';
  line += body;
  line += '\n';
  Serial.print(line);  // 한 번에 써야 다른 태스크의 로그와 줄이 섞이지 않는다
  return true;
}

bool postHttp(const char* path, const JsonDocument& doc) {
  String body;
  serializeJson(doc, body);

  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.begin(String(SERVER_URL) + path);
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(body);
  http.end();
  if (code < 200 || code >= 300) {
    Serial.printf("[net] POST %s 실패: %d\n", path, code);
    return false;
  }
  return true;
}

bool postJson(const char* path, const JsonDocument& doc) {
  return USE_WIFI ? postHttp(path, doc) : postSerial(path, doc);
}

// ───────── 보낼 내용 ─────────

bool sendEvent(const TagEvent& e) {
  JsonDocument doc;
  doc["gateId"] = GATE_ID;
  doc["tagId"] = e.id;
  doc["from"] = stateName(e.from);
  doc["to"] = stateName(e.to);
  doc["reason"] = e.reason;
  doc["rssi"] = round(e.rssi * 10) / 10.0;
  return postJson("/api/alert", doc);
}

void sendStatus() {
  TagSnapshot snaps[MAX_TAGS];
  int n = tracker::snapshot(snaps, MAX_TAGS, millis());
  FenceConfig cfg = tracker::getConfig();

  JsonDocument doc;
  doc["gateId"] = GATE_ID;
  doc["link"] = USE_WIFI ? "wifi" : "usb";
  doc["armed"] = cfg.armed;
  doc["buzzer"] = cfg.buzzer;
  // 대시보드가 "게이트에 반영됨"을 확인할 수 있도록 지금 적용 중인 감도도 함께 보낸다
  doc["warnRssi"] = cfg.warnRssi;
  doc["alarmRssi"] = cfg.alarmRssi;
  doc["windowSize"] = cfg.windowSize;
  doc["uptimeMs"] = millis();
  if (USE_WIFI) doc["wifiRssi"] = WiFi.RSSI();
  JsonArray arr = doc["tags"].to<JsonArray>();
  for (int i = 0; i < n; i++) {
    JsonObject o = arr.add<JsonObject>();
    o["tagId"] = snaps[i].id;
    o["mac"] = snaps[i].mac;
    o["rawRssi"] = snaps[i].rawRssi;
    o["rssi"] = round(snaps[i].rssi * 10) / 10.0;
    o["lastSeenAgoMs"] = snaps[i].lastSeenAgoMs;
    o["state"] = stateName(snaps[i].state);
  }
  postJson("/api/status", doc);
}

// ───────── 받은 설정 적용 ─────────

void applyConfig(const JsonDocument& doc) {
  // 서버에 없는 값은 현재 값을 유지한다
  FenceConfig cfg = tracker::getConfig();
  cfg.armed = doc["armed"] | cfg.armed;
  cfg.buzzer = doc["buzzer"] | cfg.buzzer;
  cfg.warnRssi = doc["warnRssi"] | cfg.warnRssi;
  cfg.alarmRssi = doc["alarmRssi"] | cfg.alarmRssi;
  cfg.windowSize = doc["windowSize"] | cfg.windowSize;
  cfg.alarmHoldMs = doc["alarmHoldMs"] | cfg.alarmHoldMs;
  cfg.lostMs = doc["lostMs"] | cfg.lostMs;
  tracker::setConfig(cfg);

  // 등록된 태그 보드 주소만 받도록 스캐너에 넘긴다 (서버에 목록이 없으면 그대로 둔다)
  JsonArrayConst list = doc["tagMacs"].as<JsonArrayConst>();
  if (!list.isNull()) {
    char macs[MAX_TAGS][18];
    int n = 0;
    for (JsonVariantConst v : list) {
      const char* m = v.as<const char*>();
      if (m && n < MAX_TAGS) strlcpy(macs[n++], m, sizeof(macs[0]));
    }
    static int lastCount = -1;
    if (n != lastCount) {
      Serial.printf("[net] 감지 허용 태그 %d개%s\n", n, n == 0 ? " (이름만 확인)" : "");
      lastCount = n;
    }
    ble_scanner::setAllowedMacs(macs, n);
  }
}

void fetchConfigHttp() {
  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.begin(String(SERVER_URL) + "/api/config/" + GATE_ID);
  int code = http.GET();
  if (code != 200) {
    http.end();
    return;
  }
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, http.getStream());
  http.end();
  if (!err) applyConfig(doc);
}

// PC 브리지가 보낸 "@CONFIG {json}" 줄을 읽어 적용한다
void readSerialConfig() {
  static String line;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c != '\n') {
      if (line.length() < 1024) line += c;
      continue;
    }
    if (line.startsWith("@CONFIG ")) {
      JsonDocument doc;
      if (!deserializeJson(doc, line.c_str() + 8)) {
        static bool first = true;
        if (first) Serial.println("[net] PC 브리지 연결됨, 서버 설정 수신");
        first = false;
        applyConfig(doc);
      }
    }
    line = "";
  }
}

// ───────── 통신 태스크 ─────────

void usbTask(void*) {
  Serial.println("[net] USB 시리얼 모드 (PC에서 serial-bridge.js 실행 필요)");
  uint32_t lastStatus = 0;
  TagEvent e;
  for (;;) {
    readSerialConfig();
    while (xQueueReceive(eventQueue, &e, 0) == pdTRUE) sendEvent(e);
    uint32_t now = millis();
    if (now - lastStatus >= STATUS_INTERVAL_MS) {
      lastStatus = now;
      sendStatus();
    }
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}

void wifiTask(void*) {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  uint32_t lastStatus = 0, lastConfig = 0;
  bool wasConnected = false;
  TagEvent pending;
  bool hasPending = false;

  for (;;) {
    bool connected = WiFi.status() == WL_CONNECTED;
    if (connected != wasConnected) {
      wasConnected = connected;
      if (connected) Serial.printf("[net] Wi-Fi 연결됨: %s\n", WiFi.localIP().toString().c_str());
      else Serial.println("[net] Wi-Fi 끊김, 재연결 대기");
    }
    if (!connected) {
      vTaskDelay(pdMS_TO_TICKS(500));
      continue;
    }

    // 이벤트는 전송에 성공할 때까지 붙잡고 있는다 (경보가 유실되지 않도록)
    if (!hasPending) hasPending = xQueueReceive(eventQueue, &pending, 0) == pdTRUE;
    if (hasPending && sendEvent(pending)) hasPending = false;

    uint32_t now = millis();
    if (now - lastConfig >= CONFIG_INTERVAL_MS) {
      lastConfig = now;
      fetchConfigHttp();
    }
    if (now - lastStatus >= STATUS_INTERVAL_MS) {
      lastStatus = now;
      sendStatus();
    }
    vTaskDelay(pdMS_TO_TICKS(hasPending ? 500 : 50));
  }
}

}  // namespace

namespace net {

void begin() {
  eventQueue = xQueueCreate(16, sizeof(TagEvent));
  xTaskCreatePinnedToCore(USE_WIFI ? wifiTask : usbTask, "net", 8192, nullptr, 1, nullptr, 1);
}

void queueEvent(const TagEvent& e) { xQueueSend(eventQueue, &e, 0); }

}  // namespace net
