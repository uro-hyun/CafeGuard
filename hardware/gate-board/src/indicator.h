#pragma once
#include "tag_tracker.h"

// LED 3색과 부저로 현재 상태를 표시한다.
//   태그 없음: 초록 LED 천천히 깜빡임 (동작 중 표시)
//   정상 (태그가 멀리 있음): 초록 LED 켜짐
//   주의 (태그가 다가오는 중): 노란 LED 켜짐
//   경보 (태그가 출입문 바로 앞): 빨간 LED 점멸 + 부저 단속음
namespace indicator {
void begin();
void update(TagState worst, int tagCount, uint32_t now);
}
