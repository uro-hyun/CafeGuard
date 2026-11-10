#pragma once
#include <Arduino.h>

// ───────── 동작 방식 ─────────
// 게이트 보드를 출입문에 두고, 태그(소지품)가 문 가까이 오면 경보를 울린다.
//   멀리 있음/안 보임 → 정상, 다가오는 중 → 주의, 문 바로 앞 → 경보(부저)

// ───────── 기기 식별 ─────────
constexpr const char* GATE_ID = "gate-01";                  // 서버에서 이 게이트를 구분하는 ID
constexpr const char* TAG_NAME_PREFIX = "CAFE_GUARD_TAG";   // 이 이름으로 시작하는 BLE 기기만 태그로 인식
constexpr int TAG_ID_LEN = 24;                              // 태그 이름 최대 길이 (+1 널문자 포함)

// ───────── 핀 배치 (NodeMCU-32S) ─────────
constexpr int PIN_BUZZER = 25;
constexpr int PIN_LED_GREEN = 26;
constexpr int PIN_LED_YELLOW = 27;
constexpr int PIN_LED_RED = 33;

// 패시브 부저면 true (PWM 톤 출력), 액티브 부저면 false (HIGH/LOW로 켜고 끔)
constexpr bool BUZZER_PASSIVE = false;
// 부저가 LOW일 때 울리는 모듈이면 true
constexpr bool BUZZER_ACTIVE_LOW = false;
constexpr int BUZZER_FREQ_HZ = 2700;

// ───────── 추적/필터 한도 ─────────
constexpr int MAX_TAGS = 8;           // 동시에 추적할 최대 태그 수
constexpr int MAX_WINDOW = 20;        // 이동 평균 창 크기 최대값
constexpr int MIN_SAMPLES = 3;        // 이만큼 샘플이 모여야 상태를 판정 (첫 패킷 한 번으로 경보 방지)
constexpr int SPIKE_CLAMP_DB = 10;    // 1차 필터: 한 번에 이만큼 넘게 튀는 값은 잘라낸다
constexpr int HYSTERESIS_DB = 2;      // 상태 해제 시 임계값보다 이만큼 더 약해야 함 (깜빡임 방지)
constexpr uint32_t FORGET_MS = 30000; // 이 시간 동안 안 보이는 태그는 목록에서 삭제

// ───────── 서버 연결 방식 ─────────
// false: USB 케이블(시리얼)로 PC와 통신한다. PC에서 backend/scripts/serial-bridge.js가 서버로 중계.
//        와이파이 대역·IP가 바뀌어도 상관없고, Wi-Fi를 켜지 않아 부팅 시 전원 부족 재부팅도 줄어든다.
// true : Wi-Fi로 secrets.h의 SERVER_URL에 직접 HTTP 요청을 보낸다.
constexpr bool USE_WIFI = false;

// ───────── 통신 주기 ─────────
constexpr uint32_t STATUS_INTERVAL_MS = 1000;
constexpr uint32_t CONFIG_INTERVAL_MS = 1000;  // 대시보드에서 바꾼 설정(경보음 끄기 등)이 1초 안에 반영되도록
constexpr uint32_t HTTP_TIMEOUT_MS = 2000;

// ───────── 게이트 감지 설정 (서버 대시보드에서 바꿀 수 있음) ─────────
struct FenceConfig {
  bool armed = true;            // 경계 모드. false면 경보(부저)를 울리지 않는다
  bool buzzer = true;           // 경보음. false면 경보 상태여도 부저는 조용히 (LED만 점멸)
  int warnRssi = -65;           // 이보다 강하면 주의 (다가오는 중)
  int alarmRssi = -58;          // 이보다 강한 상태가 alarmHoldMs 동안 이어지면 경보
  uint8_t windowSize = 10;      // 이동 평균에 쓰는 최근 샘플 수 N (주변 2.4GHz 기기 간섭으로 튀는 값을 고르게)
  uint32_t alarmHoldMs = 0;     // 강한 신호가 이만큼 지속돼야 경보 (0 = 즉시, 튐은 필터·MIN_SAMPLES로 거름)
  uint32_t lostMs = 1000;       // 신호가 이만큼 끊기면 멀어진 것으로 보고 정상으로 복귀
};
