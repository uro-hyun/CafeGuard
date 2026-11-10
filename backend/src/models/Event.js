const mongoose = require("mongoose");

const STATES = ["NORMAL", "WARNING", "ALARM"];

// 이벤트 종류: STATE = 게이트가 보낸 태그 상태 전이 (경보 로그)
//              CONNECTION = 서버가 상태 보고를 보고 판단한 태그 연결/연결 해제
const KINDS = ["STATE", "CONNECTION"];
const isState = function () {
  return this.kind !== "CONNECTION";
};

const eventSchema = new mongoose.Schema(
  {
    gateId: { type: String, required: true },
    tagId: { type: String, required: true },
    kind: { type: String, enum: KINDS, default: "STATE" },
    from: { type: String, enum: STATES, required: isState },
    to: { type: String, enum: STATES, required: isState },
    reason: { type: String, default: "" },
    rssi: { type: Number },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

eventSchema.index({ createdAt: -1 });

module.exports = { Event: mongoose.model("Event", eventSchema), STATES };
