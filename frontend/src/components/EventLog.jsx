const STATE_TEXT = { NORMAL: "정상", WARNING: "주의", ALARM: "경보" };
const REASON_TEXT = {
  TAG_APPROACH: "태그 다가오는 중",
  TAG_NEAR: "태그 접근 (부저 ON)",
  TAG_AWAY: "태그 멀어짐",
};
// 서버가 기록하는 태그 연결/연결 해제 이벤트
const CONNECTION_TEXT = {
  TAG_CONNECTED: { title: "📡 태그 연결됨", cls: "conn-on" },
  TAG_DISCONNECTED: { title: "🔌 태그 연결 해제", cls: "conn-off" },
};

function EventBody({ e }) {
  const conn = e.kind === "CONNECTION" ? CONNECTION_TEXT[e.reason] : null;
  if (conn) {
    return (
      <>
        <span className="event-change">
          <strong>{conn.title}</strong>
        </span>
        {e.rssi != null && (
          <span className="event-reason">
            {e.reason === "TAG_DISCONNECTED" ? "마지막 신호" : "신호"} {e.rssi} dBm
          </span>
        )}
      </>
    );
  }
  return (
    <>
      <span className="event-change">
        {STATE_TEXT[e.from]} → <strong>{STATE_TEXT[e.to]}</strong>
      </span>
      <span className="event-reason">
        {REASON_TEXT[e.reason] ?? e.reason}
        {e.rssi != null && ` · ${e.rssi} dBm`}
      </span>
    </>
  );
}

function eventClass(e) {
  if (e.kind === "CONNECTION") return CONNECTION_TEXT[e.reason]?.cls ?? "";
  return `state-${(e.to ?? "").toLowerCase()}`;
}

export default function EventLog({ events, labels }) {
  return (
    <section className="panel events">
      <h2>이벤트 기록</h2>
      {!events?.length ? (
        <p className="empty">아직 감지되지 않음.</p>
      ) : (
        <ul>
          {events.map((e) => (
            <li key={e._id} className={`event ${eventClass(e)}`}>
              <time>{new Date(e.createdAt).toLocaleTimeString("ko-KR")}</time>
              <span className="event-tag">{labels[e.tagId] || e.tagId}</span>
              <EventBody e={e} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
