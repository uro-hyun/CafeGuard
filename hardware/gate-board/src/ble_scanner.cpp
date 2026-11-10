#include "ble_scanner.h"

#include <NimBLEDevice.h>

#include "tag_tracker.h"

namespace {

QueueHandle_t queue;

// 허용 MAC 목록. 서버 통신 태스크가 쓰고 NimBLE 태스크가 읽으므로 짧은 임계 구역으로 보호한다.
portMUX_TYPE allowMux = portMUX_INITIALIZER_UNLOCKED;
char allowed[MAX_TAGS][18];
int allowedCount = 0;

bool isAllowed(const char* mac) {
  bool ok = false;
  portENTER_CRITICAL(&allowMux);
  if (allowedCount == 0) ok = true;
  for (int i = 0; i < allowedCount && !ok; i++) ok = strcmp(allowed[i], mac) == 0;
  portEXIT_CRITICAL(&allowMux);
  return ok;
}

class ScanCallbacks : public NimBLEScanCallbacks {
  void onResult(const NimBLEAdvertisedDevice* dev) override {
    if (!dev->haveName()) return;
    const std::string& name = dev->getName();
    if (name.rfind(TAG_NAME_PREFIX, 0) != 0) return;

    RssiSample s;
    strlcpy(s.mac, dev->getAddress().toString().c_str(), sizeof(s.mac));
    if (!isAllowed(s.mac)) return;  // 이름은 맞지만 등록되지 않은 기기
    strlcpy(s.id, name.c_str(), sizeof(s.id));
    s.rssi = dev->getRSSI();
    xQueueSend(queue, &s, 0);  // 큐가 꽉 차면 이번 샘플은 버린다
  }

  void onScanEnd(const NimBLEScanResults&, int reason) override {
    // 무한 스캔이지만 혹시 멈추면 다시 시작
    NimBLEDevice::getScan()->start(0, false, true);
  }
};

ScanCallbacks callbacks;

}  // namespace

namespace ble_scanner {

void begin(QueueHandle_t sampleQueue) {
  queue = sampleQueue;
  NimBLEDevice::init("");
  NimBLEScan* scan = NimBLEDevice::getScan();
  // wantDuplicates=true: 같은 태그의 광고도 매번 받아야 RSSI를 계속 측정할 수 있다
  scan->setScanCallbacks(&callbacks, true);
  scan->setActiveScan(false);  // 이름은 광고 패킷에 들어 있으므로 스캔 응답 요청 불필요
  // Wi-Fi와 안테나를 나눠 쓰므로 창(window)을 간격(interval)보다 작게 둔다 (단위 ms)
  scan->setInterval(100);
  scan->setWindow(70);
  scan->setMaxResults(0);  // 결과를 메모리에 쌓지 않고 콜백만 받는다
  scan->start(0, false, true);
}

void setAllowedMacs(const char (*macs)[18], int count) {
  if (count > MAX_TAGS) count = MAX_TAGS;
  portENTER_CRITICAL(&allowMux);
  for (int i = 0; i < count; i++) strlcpy(allowed[i], macs[i], sizeof(allowed[i]));
  allowedCount = count;
  portEXIT_CRITICAL(&allowMux);
}

}  // namespace ble_scanner
