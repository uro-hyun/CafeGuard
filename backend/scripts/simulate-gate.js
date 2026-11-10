// 하드웨어 없이 대시보드를 시험하기 위한 가짜 출입문 게이트 보드.
// 태그 2개를 흉내 낸다: CAFE_GUARD_TAG-SIM1은 계속 자리에(멀리) 있고,
// CAFE_GUARD_TAG-SIM2는 40초 주기로 출입문에 다가왔다가 돌아간다.
// 사용법: node scripts/simulate-gate.js [서버주소]   (기본 http://localhost:5000)
const SERVER = process.argv[2] ?? "http://localhost:5000";
const GATE_ID = "gate-01";
const HYSTERESIS_DB = 2;

let config = { armed: true, warnRssi: -70, alarmRssi: -63, alarmHoldMs: 0 };
const tags = [
  { tagId: "CAFE_GUARD_TAG-SIM1", mac: "aa:bb:cc:00:00:01", state: "NORMAL", strongSince: 0, rssi: -82, raw: -82 },
  { tagId: "CAFE_GUARD_TAG-SIM2", mac: "aa:bb:cc:00:00:02", state: "NORMAL", strongSince: 0, rssi: -82, raw: -82 },
];
const start = Date.now();

async function post(path, body) {
  const res = await fetch(SERVER + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error(`POST ${path} → ${res.status}`);
}

// 게이트 펌웨어(tag_tracker.cpp)와 같은 규칙: 신호가 강할수록 문에 가깝다
function nextState(tag, now) {
  if (tag.state === "ALARM" && tag.rssi > config.alarmRssi - HYSTERESIS_DB) return "ALARM";
  if (tag.rssi >= config.alarmRssi) {
    tag.strongSince ||= now;
    if (now - tag.strongSince >= config.alarmHoldMs) return config.armed ? "ALARM" : "WARNING";
    return "WARNING";
  }
  tag.strongSince = 0;
  const warnOff = tag.state === "NORMAL" ? config.warnRssi : config.warnRssi - HYSTERESIS_DB;
  return tag.rssi >= warnOff ? "WARNING" : "NORMAL";
}

const REASON = { ALARM: "TAG_NEAR", WARNING: "TAG_APPROACH", NORMAL: "TAG_AWAY" };

async function tick() {
  const now = Date.now();
  const t = (now - start) / 1000;
  const approach = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 40); // 0(멀리) ~ 1(문 앞)
  const targets = [-82, -85 + 30 * approach];

  for (const [i, tag] of tags.entries()) {
    tag.raw = Math.round(targets[i] + (Math.random() - 0.5) * 8); // 노이즈 섞인 원시값
    tag.rssi = Math.round((tag.rssi * 0.6 + tag.raw * 0.4) * 10) / 10; // 간단한 평활화
    const next = nextState(tag, now);
    if (next !== tag.state) {
      console.log(`${tag.tagId}: ${tag.state} → ${next} (${tag.rssi} dBm)`);
      await post("/api/alert", {
        gateId: GATE_ID,
        tagId: tag.tagId,
        from: tag.state,
        to: next,
        reason: REASON[next],
        rssi: tag.rssi,
      });
      tag.state = next;
    }
  }

  await post("/api/status", {
    gateId: GATE_ID,
    armed: config.armed,
    uptimeMs: now - start,
    wifiRssi: -48,
    tags: tags.map((tag) => ({
      tagId: tag.tagId,
      mac: tag.mac,
      rawRssi: tag.raw,
      rssi: tag.rssi,
      lastSeenAgoMs: 80,
      state: tag.state,
    })),
  });
}

async function refreshConfig() {
  try {
    config = await (await fetch(`${SERVER}/api/config/${GATE_ID}`)).json();
  } catch {
    // 서버가 아직 안 떠 있으면 다음에 다시 시도
  }
}

console.log(`가짜 출입문 게이트 시작 → ${SERVER}`);
refreshConfig();
setInterval(refreshConfig, 5000);
setInterval(() => tick().catch((err) => console.error(err.message)), 1000);
