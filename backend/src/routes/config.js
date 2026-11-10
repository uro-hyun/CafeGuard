const express = require("express");
const { getSettings, saveSettings } = require("../repository");

const router = express.Router();

// 게이트 펌웨어의 MAX_TAGS와 같다
const MAX_TAG_MACS = 8;
const MAC_RE = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;

// 필드별 허용 범위 [최소, 최대]
const RANGES = {
  warnRssi: [-100, -30],
  alarmRssi: [-100, -30],
  windowSize: [1, 20],
  alarmHoldMs: [0, 10000],
  lostMs: [300, 30000],
};

function validate(body, current) {
  const values = {};
  if (body.armed !== undefined) {
    if (typeof body.armed !== "boolean") return { error: "armed는 true/false여야 합니다" };
    values.armed = body.armed;
  }
  if (body.buzzer !== undefined) {
    if (typeof body.buzzer !== "boolean") return { error: "buzzer는 true/false여야 합니다" };
    values.buzzer = body.buzzer;
  }
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (body[key] === undefined) continue;
    const n = Number(body[key]);
    if (!Number.isInteger(n) || n < min || n > max) return { error: `${key}는 ${min}~${max} 사이 정수여야 합니다` };
    values[key] = n;
  }
  if (body.tagMacs !== undefined) {
    const macs = body.tagMacs;
    if (!Array.isArray(macs) || macs.length > MAX_TAG_MACS) return { error: `tagMacs는 최대 ${MAX_TAG_MACS}개의 배열이어야 합니다` };
    const normalized = macs.map((m) => String(m).trim().toLowerCase());
    if (!normalized.every((m) => MAC_RE.test(m))) return { error: "tagMacs에 올바르지 않은 MAC 주소가 있습니다 (예: 7c:4f:ad:c0:7c:0a)" };
    values.tagMacs = [...new Set(normalized)];
  }
  const merged = { ...current, ...values };
  // 출입문 게이트: 신호가 강할수록 가까우므로 경보 임계값이 주의 임계값보다 높아야 한다
  if (merged.alarmRssi <= merged.warnRssi) return { error: "경보 임계값(alarmRssi)은 주의 임계값(warnRssi)보다 높아야 합니다" };
  return { values };
}

// 게이트·대시보드 → 서버: 감지 설정 조회
router.get("/:gateId", async (req, res) => {
  res.json(await getSettings(req.params.gateId));
});

// 대시보드 → 서버: 감지 설정 변경 (게이트는 1초 안에 가져가 적용)
router.put("/:gateId", async (req, res) => {
  const current = await getSettings(req.params.gateId);
  const { values, error } = validate(req.body ?? {}, current);
  if (error) return res.status(400).json({ error });
  res.json(await saveSettings(req.params.gateId, values));
});

module.exports = router;
