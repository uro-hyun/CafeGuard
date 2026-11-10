// 경보음을 Web Audio로 직접 만든다 (별도 음원 파일 불필요).
// 브라우저 정책상 사용자가 한 번 클릭한 뒤에야 소리가 난다.
let ctx = null;
let timer = null;

function beep() {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = 2200;
  gain.gain.value = 0.08;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.2);
}

// 클릭 이벤트 안에서 불러야 브라우저가 소리를 허용한다.
// withBeep이면 켜졌는지 알 수 있게 짧게 한 번 울린다.
export function unlockSound(withBeep = false) {
  ctx ??= new AudioContext();
  const ready = ctx.resume();
  if (withBeep) ready.then(beep);
}

// 개발 중 코드가 바뀌어 이 모듈이 교체되면, 이전 모듈이 켜 둔 반복음은 새 모듈에서 끌 수 없다.
// 교체 직전에 반복음을 멈춰서 "끄기를 눌러도 계속 울리는" 상황을 막는다.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    clearInterval(timer);
    timer = null;
  });
}

export function setAlarmSound(on) {
  if (on && !timer && ctx) {
    beep();
    timer = setInterval(beep, 500);
  } else if (!on && timer) {
    clearInterval(timer);
    timer = null;
  }
}
