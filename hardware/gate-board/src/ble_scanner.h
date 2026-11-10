#pragma once
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>

// 주변 BLE 광고를 계속 스캔해서 태그(이름이 TAG_NAME_PREFIX로 시작)의 RSSI를 큐에 넣는다.
// 콜백은 NimBLE 태스크에서 돌기 때문에 처리는 loop()에서 큐를 비우면서 한다.
namespace ble_scanner {
void begin(QueueHandle_t sampleQueue);
// 감지할 태그 보드의 MAC 주소 목록 (소문자 "aa:bb:cc:dd:ee:ff"). count가 0이면 이름만 보고 모두 받는다.
// 이름이 같은 다른 기기(다른 사람의 태그 보드 등)를 걸러내기 위해 서버 설정에서 받아 온다.
void setAllowedMacs(const char (*macs)[18], int count);
}
