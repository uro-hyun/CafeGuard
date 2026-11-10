// 게이트의 상태 보고를 비교해 태그 연결/연결 해제를 판단한다.
// 게이트는 안 보이는 태그도 30초 동안 목록에 남겨 두므로, 대시보드와 같은 기준으로
// 5초 넘게 신호가 없으면 연결이 끊긴 것으로 본다.
const TAG_VISIBLE_MS = 5000;

// gateId → Map(tagId → 마지막으로 본 RSSI)
const present = new Map();

function diffPresence(gateId, tags) {
  const now = new Map(
    tags
      .filter((t) => typeof t?.tagId === "string" && (t.lastSeenAgoMs ?? 0) < TAG_VISIBLE_MS)
      .map((t) => [t.tagId, t.rssi]),
  );
  const prev = present.get(gateId);
  present.set(gateId, now);
  // 서버가 막 켜졌을 때 이미 있던 태그는 새로 연결된 것이 아니므로 기록하지 않는다
  if (!prev) return { connected: [], disconnected: [] };

  const connected = [...now].filter(([id]) => !prev.has(id));
  const disconnected = [...prev].filter(([id]) => !now.has(id));
  return { connected, disconnected };
}

module.exports = { diffPresence, TAG_VISIBLE_MS };
