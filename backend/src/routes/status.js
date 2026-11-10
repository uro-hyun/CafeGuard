const express = require("express");
const { updateGate, listGates } = require("../liveStatus");
const { addEvent, getTagLabels } = require("../repository");
const { diffPresence } = require("../tagPresence");

const router = express.Router();

// 게이트 → 서버: 현재 태그 상태 보고 (매초)
router.post("/", (req, res) => {
  const { gateId, link, armed, buzzer, warnRssi, alarmRssi, windowSize, uptimeMs, wifiRssi, tags } =
    req.body ?? {};
  if (typeof gateId !== "string" || !Array.isArray(tags)) {
    return res.status(400).json({ error: "gateId(string)와 tags(array)가 필요합니다" });
  }
  // warnRssi/alarmRssi/windowSize: 게이트가 실제로 적용 중인 감도 (대시보드의 반영 확인용)
  // link: "usb"(시리얼 브리지 경유) 또는 "wifi"
  updateGate({ gateId, link, armed, buzzer, warnRssi, alarmRssi, windowSize, uptimeMs, wifiRssi, tags });
  res.json({ ok: true });

  // 태그가 새로 보이거나 사라졌으면 이벤트 기록에 남긴다 (응답은 이미 보냈으므로 실패해도 게이트에 영향 없음)
  const { connected, disconnected } = diffPresence(gateId, tags);
  const changes = [
    ...connected.map(([tagId, rssi]) => ({ tagId, rssi, reason: "TAG_CONNECTED" })),
    ...disconnected.map(([tagId, rssi]) => ({ tagId, rssi, reason: "TAG_DISCONNECTED" })),
  ];
  for (const c of changes) {
    console.log(`[presence] ${gateId}/${c.tagId} ${c.reason === "TAG_CONNECTED" ? "연결" : "연결 해제"}`);
    addEvent({ gateId, kind: "CONNECTION", ...c }).catch((err) =>
      console.error("[presence] 이벤트 저장 실패:", err.message),
    );
  }
});

// 대시보드 → 서버: 모든 게이트의 실시간 상태 (태그 별칭 포함)
router.get("/", async (req, res) => {
  const labels = await getTagLabels();
  const gates = listGates().map((g) => ({
    ...g,
    tags: g.tags.map((t) => ({ ...t, label: labels[t.tagId] ?? "" })),
  }));
  res.json({ gates, serverTime: Date.now() });
});

module.exports = router;
