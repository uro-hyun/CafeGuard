import { useState } from "react";
import { saveConfig } from "../api";

// 감지할 태그 보드 고정. 이름(CAFE_GUARD_TAG...)이 같은 다른 기기가 섞이지 않도록
// 지금 보이는 태그 보드의 주소(MAC)만 받게 한다. 게이트는 1초 안에 적용한다.
export default function TagLockPanel({ gateId, config, tags, onSaved }) {
  const [error, setError] = useState(null);
  if (!config) return null;

  const locked = config.tagMacs ?? [];
  const visibleMacs = [...new Set(tags.map((t) => t.mac).filter(Boolean))];
  const nameByMac = Object.fromEntries(tags.map((t) => [t.mac, t.label || t.tagId]));

  const save = async (tagMacs) => {
    setError(null);
    try {
      onSaved(await saveConfig(gateId, { tagMacs }));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="panel tag-lock">
      <h2>감지할 태그</h2>
      {locked.length === 0 ? (
        <>
          <p className="settings-hint">
            지금은 이름이 CAFE_GUARD_TAG로 시작하는 기기를 모두 감지합니다. 내 태그 보드를 켜 둔
            상태에서 고정하면 다른 기기는 무시합니다.
          </p>
          <button
            type="button"
            className="primary"
            disabled={visibleMacs.length === 0}
            onClick={() => save(visibleMacs)}
          >
            {visibleMacs.length === 0
              ? "감지된 태그 없음"
              : `지금 보이는 태그 ${visibleMacs.length}개만 감지`}
          </button>
        </>
      ) : (
        <>
          <ul className="tag-lock-list">
            {locked.map((mac) => (
              <li key={mac}>
                <span className={`dot ${nameByMac[mac] ? "online" : "offline"}`} />
                <strong>{nameByMac[mac] ?? "꺼져 있음"}</strong>
                <code>{mac}</code>
              </li>
            ))}
          </ul>
          <p className="settings-hint">등록된 태그 보드만 감지합니다. 새 태그를 쓰려면 고정을 풀고 다시 고정하세요.</p>
          <button type="button" onClick={() => save([])}>
            고정 해제 (모든 태그 감지)
          </button>
        </>
      )}
      {error && <p className="msg-error">{error}</p>}
    </section>
  );
}
