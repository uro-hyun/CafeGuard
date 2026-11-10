import { useEffect, useRef, useState } from "react";
import { getConfig, getEvents, getStatus, saveConfig } from "./api";
import { setAlarmSound, unlockSound } from "./alarmSound";
import { usePolling } from "./usePolling";
import TagCard from "./components/TagCard";
import SettingsPanel from "./components/SettingsPanel";
import EventLog from "./components/EventLog";
import "./App.css";

const DEFAULT_GATE_ID = "gate-01";

function App() {
  const { data: status, error: statusError } = usePolling(getStatus, 1000);
  const { data: events } = usePolling(getEvents, 2000);

  const gates = status?.gates ?? [];
  const [selectedGateId, setSelectedGateId] = useState(null);
  const gateId = selectedGateId ?? gates[0]?.gateId ?? DEFAULT_GATE_ID;
  const gate = gates.find((g) => g.gateId === gateId);
  const tags = gate?.tags ?? [];

  // 설정은 어느 게이트 것인지 함께 저장해서, 게이트가 바뀌면 다시 불러온다
  const [loadedConfig, setLoadedConfig] = useState({ gateId: null, value: null });
  const config = loadedConfig.gateId === gateId ? loadedConfig.value : null;
  const setConfig = (value) => setLoadedConfig({ gateId, value });

  // 백엔드가 늦게 켜지거나 잠시 꺼져도 설정을 받을 때까지 3초마다 다시 시도한다
  useEffect(() => {
    if (config) return;
    let cancelled = false;
    let timer;
    const load = () =>
      getConfig(gateId)
        .then((value) => !cancelled && setLoadedConfig({ gateId, value }))
        .catch(() => {
          if (!cancelled) timer = setTimeout(load, 3000);
        });
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [gateId, config]);

  // 태그 보드가 새로 감지되면 잠깐 알림을 띄운다. 첫 로딩 때 이미 있던 태그는 알리지 않는다.
  const [toasts, setToasts] = useState([]);
  const knownTags = useRef(null);
  useEffect(() => {
    if (!status) return;
    const current = new Map(
      gates.flatMap((g) => g.tags.map((t) => [`${g.gateId}/${t.tagId}`, t.label || t.tagId])),
    );
    const prev = knownTags.current;
    knownTags.current = current;
    if (!prev) return;
    const added = [...current].filter(([key]) => !prev.has(key));
    if (added.length === 0) return;
    const now = Date.now();
    const fresh = added.map(([key, name], i) => ({ id: `${key}-${now}-${i}`, name }));
    setToasts((list) => [...list, ...fresh]);
    // 1초마다 상태가 갱신되므로 정리 함수로 취소하지 않고 각 알림이 5초 뒤 스스로 사라지게 둔다
    setTimeout(() => setToasts((list) => list.filter((t) => !fresh.includes(t))), 5000);
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  // 경보음 켜기/끄기는 서버 설정(buzzer)에 저장되어 게이트 부저와 대시보드 소리를 함께 제어한다.
  const buzzerOn = config?.buzzer ?? true;
  // 브라우저는 사용자가 한 번 클릭해야 소리를 낼 수 있으므로, 화면 첫 클릭 때 오디오를 준비한다.
  const [audioReady, setAudioReady] = useState(false);
  useEffect(() => {
    if (audioReady) return;
    const unlock = () => {
      unlockSound();
      setAudioReady(true);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, [audioReady]);
  const soundOn = buzzerOn && audioReady;
  const [muted, setMuted] = useState(false);
  const alarmTags = gate?.online ? tags.filter((t) => t.state === "ALARM") : [];
  const alarming = alarmTags.length > 0;

  // 경보가 끝나면 음소거를 풀어서 다음 경보는 다시 울리게 한다
  const [prevAlarming, setPrevAlarming] = useState(alarming);
  if (alarming !== prevAlarming) {
    setPrevAlarming(alarming);
    if (!alarming) setMuted(false);
  }

  useEffect(() => {
    setAlarmSound(alarming && soundOn && !muted);
    document.title = alarming ? "🚨 경보 - CafeGuard" : "CafeGuard";
  }, [alarming, soundOn, muted]);

  useEffect(() => () => setAlarmSound(false), []);

  // 경보음 켜기 ↔ 끄기 토글. 서버에 저장하면 게이트 부저도 1초 안에 따라 켜지거나 꺼진다.
  // 켤 때는 음소거도 풀고 확인음을 한 번 울린다.
  const toggleSound = async () => {
    const next = !buzzerOn;
    if (next) {
      unlockSound(true);
      setAudioReady(true);
      setMuted(false);
    }
    setConfig(await saveConfig(gateId, { buzzer: next }));
  };

  const toggleArmed = async () => {
    setConfig(await saveConfig(gateId, { armed: !config.armed }));
  };

  const labels = Object.fromEntries(
    gates.flatMap((g) => g.tags.map((t) => [t.tagId, t.label])),
  );

  return (
    <div className={`app ${alarming ? "alarming" : ""}`}>
      {alarming && (
        <div className="alarm-banner" role="alert">
          <strong>🚨 도난 경보</strong>
          <span>
            {alarmTags.map((t) => t.label || t.tagId).join(", ")} 이(가) 출입문에
            접근했습니다
          </span>
          {soundOn && !muted && (
            <button onClick={() => setMuted(true)}>소리 끄기</button>
          )}
        </div>
      )}

      {toasts.length > 0 && (
        <div className="toasts" role="status">
          {toasts.map((t) => (
            <div key={t.id} className="toast">
              <strong>📡 태그 연결됨</strong>
              <span>{t.name} 이(가) 게이트에 감지되었습니다</span>
            </div>
          ))}
        </div>
      )}

      <header className="topbar">
        <div>
          <h1>CafeGuard</h1>
          <p>BLE 출입문 게이트 소지품 보호 대시보드</p>
        </div>
        <div className="topbar-actions">
          {gates.length > 1 && (
            <select
              value={gateId}
              onChange={(e) => setSelectedGateId(e.target.value)}
            >
              {gates.map((g) => (
                <option key={g.gateId} value={g.gateId}>
                  {g.gateId}
                </option>
              ))}
            </select>
          )}
          {config && (
            <button
              className={`sound-toggle ${buzzerOn ? "on" : ""}`}
              onClick={toggleSound}
              aria-pressed={buzzerOn}
              title="게이트 부저와 이 화면의 경보음을 함께 켜고 끕니다"
            >
              {buzzerOn ? "🔕 경보음 끄기" : "🔔 경보음 켜기"}
            </button>
          )}
          {config && (
            <button
              className={`arm-toggle ${config.armed ? "armed" : ""}`}
              onClick={toggleArmed}
            >
              {config.armed ? "경계 중" : "경계 해제됨"}
            </button>
          )}
        </div>
      </header>

      <section className="gate-status">
        <span className={`dot ${gate?.online ? "online" : "offline"}`} />
        {statusError ? (
          <span>{statusError.message}</span>
        ) : gate ? (
          <span>
            {gate.gateId}{" "}
            {gate.online
              ? "온라인"
              : `오프라인 (${Math.round(gate.lastReportAgoMs / 1000)}초 전 마지막 보고)`}
            {gate.online &&
              ` · Wi-Fi ${gate.wifiRssi} dBm · 태그 ${tags.length}개`}
          </span>
        ) : (
          <span>게이트 보드의 보고를 기다리는 중...</span>
        )}
      </section>

      <main className="layout">
        <section className="tags">
          {tags.length === 0 ? (
            <div className="panel empty">
              출입문 근처에 감지된 태그가 없습니다.
            </div>
          ) : (
            tags.map((t) => <TagCard key={t.tagId} tag={t} config={config} />)
          )}
        </section>
        <aside className="side">
          <SettingsPanel gateId={gateId} config={config} onSaved={setConfig} />
          <EventLog events={events} labels={labels} />
        </aside>
      </main>
    </div>
  );
}

export default App;
