const mongoose = require("mongoose");

// 게이트별 출입문 감지 설정. 게이트 펌웨어의 FenceConfig와 필드가 같다.
// 신호가 강할수록 태그가 문에 가깝다: warnRssi(주의) < alarmRssi(경보)
const DEFAULT_SETTINGS = {
  armed: true,
  buzzer: true, // 경보음(게이트 부저 + 대시보드 소리) 켜기/끄기
  warnRssi: -65,
  alarmRssi: -58,
  windowSize: 10,
  alarmHoldMs: 0,
  lostMs: 1000,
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
  },
  { timestamps: true }
);

module.exports = { Settings: mongoose.model("Settings", settingsSchema), DEFAULT_SETTINGS };
