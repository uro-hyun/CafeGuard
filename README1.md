# 실행 방법 (USB 연결)

게이트 보드는 USB 케이블로 PC와 통신한다. 와이파이·IP가 바뀌어도 상관없다.

1. 게이트 보드를 PC에 USB로 꽂는다.
2. 아래 세 개를 각각 실행한다. VS Code에서는 `Ctrl+Shift+B` 한 번으로 셋 다 켜진다.

```bash
cd backend && npm run dev       # 서버 (5000번 포트)
cd frontend && npm run dev      # 관제 화면 (http://localhost:5173)
cd backend && npm run bridge    # USB 시리얼 브리지 (게이트 ↔ 서버 중계)
```

- 브리지는 게이트 보드의 COM 포트를 자동으로 찾는다. 직접 지정하려면 `npm run bridge -- COM9`.
- `[rssi]` 로그가 너무 많으면 `npm run bridge -- --quiet`.
- **펌웨어를 업로드할 때는 브리지를 먼저 끈다 (Ctrl+C).** COM 포트를 한 프로그램만 쓸 수 있기 때문이다.

## 원리

- 게이트 → PC: 게이트가 시리얼로 `@POST /api/status {json}` 한 줄을 보내면 브리지가 서버에 그대로 POST 한다.
- PC → 게이트: 브리지가 1초마다 서버 설정을 받아 `@CONFIG {json}` 한 줄로 게이트에 보낸다.
- 와이파이로 돌아가려면 `hardware/gate-board/include/config.h`에서 `USE_WIFI = true`로 바꾸고,
  `secrets.h`의 `SERVER_URL`을 PC IP로 맞춘 뒤 다시 업로드한다.
