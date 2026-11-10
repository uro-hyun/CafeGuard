#pragma once
#include "tag_tracker.h"

// 백엔드 통신을 별도 FreeRTOS 태스크에서 처리한다 (LED/부저/상태 판정 loop가 멈추지 않게).
// config.h의 USE_WIFI로 방식을 고른다.
//   USB(기본): 시리얼로 "@POST ..." 줄을 보내고 "@CONFIG ..." 줄을 받는다 (PC의 serial-bridge.js가 중계)
//   Wi-Fi    : SERVER_URL로 직접 HTTP 요청
// 보내는 내용은 같다:
//   POST /api/status         매초 태그 상태 보고
//   POST /api/alert          상태 전이 이벤트 전송
//   (설정)                   대시보드에서 바꾼 감지 설정 받기
namespace net {
void begin();
void queueEvent(const TagEvent& e);
}
