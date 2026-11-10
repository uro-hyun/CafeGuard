const mongoose = require("mongoose");

// 게이트별 출입문 감지 설정. 게이트 펌웨어의 FenceConfig와 필드가 같다.
// 신호가 강할수록 태그가 문에 가깝다: warnRssi(주의) < alarmRssi(경보)
const DEFAULT_SETTINGS = {
  armed: true,
  buzzer: true, // 부저 알림: 게이트 보드 부저 켜기/끄기 (대시보드 경보음은 화면마다 따로)
  warnRssi: -65,
  alarmRssi: -58,
  windowSize: 10,
  alarmHoldMs: 0,
  lostMs: 1000,
  // 감지할 태그 보드의 BLE 주소(MAC). 비어 있으면 이름(CAFE_GUARD_TAG...)만 보고 모두 받는다.
  tagMacs: [],
};

const settingsSchema = new mongoose.Schema(
  {
    gateId: { type: String, required: true, unique: true },
    armed: Boolean,
    buzzer: Boolean,
    warnRssi: Number,
    alarmRssi: Number,
    windowSize: Number,
    alarmHoldMs: Number,
    lostMs: Number,
    tagMacs: [String],
  },
  { timestamps: true }
);

module.exports = { Settings: mongoose.model("Settings", settingsSchema), DEFAULT_SETTINGS };
