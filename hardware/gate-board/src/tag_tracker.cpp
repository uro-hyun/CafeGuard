#include "tag_tracker.h"

#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

namespace {

struct Tag {
  bool used = false;
  char id[TAG_ID_LEN] = {};
  char mac[18] = {};
  RssiFilter filter;
  int lastRaw = -127;
  uint32_t lastSeen = 0;
  uint32_t strongSince = 0;  // alarmRssi 이상으로 강해진 시각 (0 = 해당 없음)
  TagState state = TagState::Normal;
};

Tag tags[MAX_TAGS];
FenceConfig config;
SemaphoreHandle_t mutex;

struct Lock {
  Lock() { xSemaphoreTake(mutex, portMAX_DELAY); }
  ~Lock() { xSemaphoreGive(mutex); }
};

Tag* findOrCreate(const char* id) {
  Tag* freeSlot = nullptr;
  for (auto& t : tags) {
    if (t.used && strcmp(t.id, id) == 0) return &t;
    if (!t.used && !freeSlot) freeSlot = &t;
  }
  if (!freeSlot) return nullptr;
  *freeSlot = Tag();
  freeSlot->used = true;
  strlcpy(freeSlot->id, id, sizeof(freeSlot->id));
  freeSlot->filter.setWindow(config.windowSize);
  return freeSlot;
}

// 현재 신호 상태만 보고 다음 상태와 그 원인을 정한다.
// 출입문 게이트이므로 신호가 강할수록(가까울수록) 위험하다.
TagState nextState(Tag& t, uint32_t now, const char** reason) {
  uint32_t silent = now - t.lastSeen;
  float rssi = t.filter.value();

  // 1) 신호가 끊기면 문에서 멀어진 것으로 본다
  if (silent >= config.lostMs) {
    t.strongSince = 0;
    *reason = "TAG_AWAY";
    return TagState::Normal;
  }

  // 샘플이 충분히 모이기 전에는 판정을 미룬다 (첫 패킷 한 번으로 경보 방지)
  if (t.filter.size() < MIN_SAMPLES) return t.state;

  // 2) 경보 중에는 임계값보다 확실히 약해질 때까지 유지한다 (히스테리시스)
  if (t.state == TagState::Alarm && rssi > config.alarmRssi - HYSTERESIS_DB) {
    *reason = "TAG_NEAR";
    return TagState::Alarm;
  }

  // 3) 경보 임계값보다 강한 상태가 일정 시간 지속되면 경보
  if (rssi >= config.alarmRssi) {
    if (t.strongSince == 0) t.strongSince = now;
    if (now - t.strongSince >= config.alarmHoldMs) {
      *reason = "TAG_NEAR";
      return TagState::Alarm;
    }
    *reason = "TAG_APPROACH";
    return TagState::Warning;
  }
  t.strongSince = 0;

  // 4) 주의 임계값보다 강하면 다가오는 중
  int warnOff = (t.state == TagState::Normal) ? config.warnRssi : config.warnRssi - HYSTERESIS_DB;
  if (rssi >= warnOff) {
    *reason = "TAG_APPROACH";
    return TagState::Warning;
  }

  *reason = "TAG_AWAY";
  return TagState::Normal;
}

}  // namespace

const char* stateName(TagState s) {
  switch (s) {
    case TagState::Normal: return "NORMAL";
    case TagState::Warning: return "WARNING";
    case TagState::Alarm: return "ALARM";
  }
  return "UNKNOWN";
}

namespace tracker {

void begin() { mutex = xSemaphoreCreateMutex(); }

void addSample(const RssiSample& s, uint32_t now) {
  Lock lock;
  Tag* t = findOrCreate(s.id);
  if (!t) return;  // 슬롯이 꽉 참

  // 오래 끊겼다가 다시 잡히면 예전 값은 의미가 없으므로 필터를 비운다
  if (!t->filter.empty() && now - t->lastSeen >= config.lostMs) t->filter.reset();

  // 1차 필터: 직전 평균에서 너무 크게 튄 값은 잘라낸다
  int rssi = s.rssi;
  if (!t->filter.empty()) {
    int avg = (int)t->filter.value();
    rssi = constrain(rssi, avg - SPIKE_CLAMP_DB, avg + SPIKE_CLAMP_DB);
  }
  // 2차 필터: 가중 이동 평균
  t->filter.add(rssi);

  t->lastRaw = s.rssi;
  t->lastSeen = now;
  strlcpy(t->mac, s.mac, sizeof(t->mac));
}

void evaluate(uint32_t now, TransitionHandler onTransition) {
  TagEvent events[MAX_TAGS];
  int eventCount = 0;
  {
    Lock lock;
    for (auto& t : tags) {
      if (!t.used) continue;

      if (t.state == TagState::Normal && now - t.lastSeen >= FORGET_MS) {
        t.used = false;  // 오래 안 보이는 태그는 목록에서 정리
        continue;
      }

      const char* reason = "";
      TagState next = nextState(t, now, &reason);
      if (!config.armed && next == TagState::Alarm) next = TagState::Warning;
      if (next == t.state) continue;

      TagEvent& e = events[eventCount++];
      strlcpy(e.id, t.id, sizeof(e.id));
      e.from = t.state;
      e.to = next;
      e.rssi = t.filter.value();
      strlcpy(e.reason, reason, sizeof(e.reason));
      t.state = next;
    }
  }
  // 핸들러는 잠금 밖에서 호출한다
  for (int i = 0; i < eventCount; i++) onTransition(events[i]);
}

TagState worstState(int* tagCount) {
  Lock lock;
  TagState worst = TagState::Normal;
  int count = 0;
  for (auto& t : tags) {
    if (!t.used) continue;
    count++;
    if (t.state > worst) worst = t.state;
  }
  if (tagCount) *tagCount = count;
  return worst;
}

int snapshot(TagSnapshot* out, int max, uint32_t now) {
  Lock lock;
  int n = 0;
  for (auto& t : tags) {
    if (!t.used || n >= max) continue;
    TagSnapshot& s = out[n++];
    strlcpy(s.id, t.id, sizeof(s.id));
    strlcpy(s.mac, t.mac, sizeof(s.mac));
    s.rawRssi = t.lastRaw;
    s.rssi = t.filter.value();
    s.lastSeenAgoMs = now - t.lastSeen;
    s.state = t.state;
  }
  return n;
}

FenceConfig getConfig() {
  Lock lock;
  return config;
}

void setConfig(const FenceConfig& cfg) {
  Lock lock;
  config = cfg;
  for (auto& t : tags) t.filter.setWindow(cfg.windowSize);
}

}  // namespace tracker
