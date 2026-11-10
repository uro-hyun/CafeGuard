// 경보음을 Web Audio로 직접 만든다 (별도 음원 파일 불필요).
// 브라우저 정책상 사용자가 한 번 클릭한 뒤에야 소리가 난다.
//
// 오디오 장치와 반복 타이머는 window에 하나만 둔다. 개발 중 코드가 바뀌어 이 모듈이 다시
// 불려도 이전 반복음을 같은 자리에서 찾아 끌 수 있어서 "끄기를 눌러도 계속 울리는" 일이 없다.
const audio = (window.__cafeguardAudio ??= { ctx: null, timer: null });

function beep() {
  const { ctx } = audio;
  if (!ctx) return;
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
  audio.ctx ??= new AudioContext();
  const ready = audio.ctx.resume();
  if (withBeep) ready.then(beep);
}

export function setAlarmSound(on) {
  if (on && !audio.timer && audio.ctx) {
    beep();
    audio.timer = setInterval(beep, 500);
  } else if (!on && audio.timer) {
    clearInterval(audio.timer);
    audio.timer = null;
  }
}
