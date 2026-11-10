// USB 시리얼 브리지: 게이트 보드 ↔ 백엔드 서버 중계.
// 와이파이 없이 USB 케이블만으로 관제 화면에 데이터가 올라오게 한다.
//
//   게이트 → PC : "@POST /api/status {json}"  → 서버에 그대로 POST
//   PC → 게이트 : "@CONFIG {json}"             ← 서버의 감지 설정을 1초마다 전달
//   그 밖의 줄([rssi], [fsm] 등)은 게이트의 일반 로그라서 화면에 찍기만 한다.
//
// 실행: node scripts/serial-bridge.js [COM포트] [--quiet]
//   COM포트를 생략하면 게이트 보드(CP210x USB-UART)를 자동으로 찾는다.
//   --quiet 를 주면 [rssi] 줄은 숨긴다.
// 주의: 펌웨어를 업로드할 때는 COM 포트를 비워야 하므로 이 브리지를 먼저 끈다 (Ctrl+C).
const { SerialPort } = require("serialport");
const { ReadlineParser } = require("@serialport/parser-readline");

const SERVER = process.env.SERVER_URL ?? "http://localhost:5000";
const BAUD = 115200;
const CONFIG_INTERVAL_MS = 1000;
const RETRY_MS = 2000;
const GATE_USB_VENDORS = ["10c4", "1a86"]; // Silicon Labs CP210x, WCH CH340

const args = process.argv.slice(2);
const quiet = args.includes("--quiet");
const portArg = args.find((a) => !a.startsWith("--"));

let gateId = "gate-01"; // 첫 상태 보고를 받으면 실제 gateId로 바뀐다
let port = null;
let configTimer = null;
let lastConfigLine = "";
let lastConfigSentAt = 0;

async function findPort() {
  if (portArg) return portArg;
  const ports = await SerialPort.list();
  const gate = ports.find((p) => GATE_USB_VENDORS.includes((p.vendorId ?? "").toLowerCase()));
  return gate?.path ?? null;
}

async function post(path, body) {
  try {
    const res = await fetch(SERVER + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    if (!res.ok) console.warn(`[bridge] POST ${path} 실패: ${res.status}`);
  } catch {
    console.warn(`[bridge] 서버(${SERVER})에 연결할 수 없습니다`);
  }
}

function handleLine(raw) {
  const line = raw.replace(/\r$/, "");
  if (line.startsWith("@POST ")) {
    const rest = line.slice(6);
    const space = rest.indexOf(" ");
    if (space < 0) return;
    const path = rest.slice(0, space);
    const body = rest.slice(space + 1);
    if (path === "/api/status") {
      try {
        gateId = JSON.parse(body).gateId ?? gateId;
      } catch {
        return; // 줄이 깨졌으면 버린다
      }
    } else if (path === "/api/alert") {
      console.log(`[bridge] 이벤트 → ${body}`);
    }
    post(path, body);
    return;
  }
  if (quiet && line.startsWith("[rssi]")) return;
  if (line.trim()) console.log(`[gate] ${line}`);
}

// 서버 설정을 게이트로 보낸다. 바뀌었을 때는 바로, 아니어도 5초마다 한 번 (게이트 재부팅 대비)
async function pushConfig() {
  if (!port?.isOpen) return;
  try {
    const res = await fetch(`${SERVER}/api/config/${encodeURIComponent(gateId)}`);
    if (!res.ok) return;
    const line = `@CONFIG ${JSON.stringify(await res.json())}\n`;
    const now = Date.now();
    if (line !== lastConfigLine || now - lastConfigSentAt >= 5000) {
      port.write(line);
      lastConfigLine = line;
      lastConfigSentAt = now;
    }
  } catch {
    // 서버가 잠깐 꺼져 있으면 다음 주기에 다시 시도
  }
}

async function connect() {
  const path = await findPort();
  if (!path) {
    console.warn(`[bridge] 게이트 보드를 찾지 못했습니다. USB 연결을 확인하세요 (${RETRY_MS / 1000}초 후 재시도)`);
    return setTimeout(connect, RETRY_MS);
  }

  // DTR/RTS를 건드리지 않아야 포트를 열 때 게이트 보드가 리셋되지 않는다
  port = new SerialPort({ path, baudRate: BAUD, autoOpen: false, hupcl: false });
  port.open((err) => {
    if (err) {
      console.warn(`[bridge] ${path} 열기 실패: ${err.message} (다른 프로그램이 쓰는 중일 수 있음)`);
      return setTimeout(connect, RETRY_MS);
    }
    console.log(`[bridge] ${path} 연결됨 → ${SERVER}`);
    lastConfigLine = "";
    configTimer = setInterval(pushConfig, CONFIG_INTERVAL_MS);
    pushConfig();
  });

  port.pipe(new ReadlineParser({ delimiter: "\n" })).on("data", handleLine);
  port.on("close", () => {
    console.warn("[bridge] 게이트 보드 연결이 끊겼습니다. 다시 연결을 기다립니다");
    clearInterval(configTimer);
    setTimeout(connect, RETRY_MS);
  });
  port.on("error", (err) => console.warn(`[bridge] 시리얼 오류: ${err.message}`));
}

process.on("SIGINT", () => {
  console.log("\n[bridge] 종료");
  port?.isOpen ? port.close(() => process.exit(0)) : process.exit(0);
});

console.log("[bridge] CafeGuard USB 시리얼 브리지 시작");
connect();
